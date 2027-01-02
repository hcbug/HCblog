import { createHash } from 'node:crypto'

/**
 * 全站匿名访问计数：
 * - 仅统计全站总浏览量、总访客数（访客用匿名随机标识的哈希去重），不记录访问路径或个人信息
 * - 数据落在 Nitro 的 data 存储（Node 部署下为 .data/kv/site-metrics.json），重启后仍保留
 * - 写入按队列串行，避免并发访问把计数覆盖回旧值
 */

export interface SiteMetricsSummary {
	views: number
	visitors: number
}

interface SiteMetricsRecord {
	views: number
	visitors: string[]
}

const METRICS_KEY = 'site-metrics.json'
const MAX_VISITORS = 100000

let cached: SiteMetricsRecord | null = null
let loading: Promise<SiteMetricsRecord> | null = null
let writeQueue: Promise<unknown> = Promise.resolve()

function metricsStorage() {
	return useStorage('data')
}

function normalizeRecord(raw: unknown): SiteMetricsRecord {
	if (!raw || typeof raw !== 'object')
		return { views: 0, visitors: [] }
	const data = raw as { views?: unknown, visitors?: unknown }
	const views = Number(data.views)
	const visitors = Array.isArray(data.visitors)
		? data.visitors.filter((item): item is string => typeof item === 'string').slice(-MAX_VISITORS)
		: []
	return {
		views: Number.isFinite(views) && views > 0 ? Math.floor(views) : 0,
		visitors,
	}
}

async function loadMetrics(): Promise<SiteMetricsRecord> {
	if (cached)
		return cached
	if (!loading) {
		loading = (async () => {
			try {
				const raw = await metricsStorage().getItem<unknown>(METRICS_KEY)
				// 开发环境的 fs 驱动返回原始字符串；生产环境的 fsLite 对 .json 文件会自动解析成对象
				if (typeof raw === 'string')
					cached = normalizeRecord(raw ? JSON.parse(raw) : null)
				else
					cached = normalizeRecord(raw)
			}
			catch {
				cached = { views: 0, visitors: [] }
			}
			return cached
		})()
	}
	return loading
}

function hashVisitor(visitorId: string) {
	return createHash('sha256').update(visitorId).digest('hex').slice(0, 24)
}

function summarize(record: SiteMetricsRecord): SiteMetricsSummary {
	return { views: record.views, visitors: record.visitors.length }
}

export async function getSiteMetrics(): Promise<SiteMetricsSummary> {
	return summarize(await loadMetrics())
}

export function recordSiteVisit(visitorId?: string): Promise<SiteMetricsSummary> {
	const task = async () => {
		const record = await loadMetrics()
		const next: SiteMetricsRecord = {
			views: record.views + 1,
			visitors: record.visitors,
		}
		if (visitorId) {
			const hash = hashVisitor(visitorId)
			if (!next.visitors.includes(hash)) {
				next.visitors = [...next.visitors, hash]
				if (next.visitors.length > MAX_VISITORS)
					next.visitors = next.visitors.slice(-MAX_VISITORS)
			}
		}
		cached = next
		try {
			await metricsStorage().setItem(METRICS_KEY, JSON.stringify(next))
		}
		catch (e) {
			console.warn('站点访问计数写入失败', e)
		}
		return summarize(next)
	}
	const run = writeQueue.then(task, task)
	writeQueue = run.then(() => undefined, () => undefined)
	return run
}
