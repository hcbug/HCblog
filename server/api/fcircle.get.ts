import type { FeedEntry } from '~/types/feed'
import blogConfig from '~~/blog.config'
import feeds from '~/feeds'
import { createSingleFlight, createTtlCache } from '../utils/ttl-cache'

/**
 * 朋友圈：抓取友链中博客的订阅源最新文章。
 * - 数据源为 app/feeds.ts 中配置了 feed 的友链
 * - 服务端内存缓存 1 天，可用 ?refresh=1 强制刷新
 * - 并发请求只抓取一次；抓取失败时回退到上一次成功的数据（stale）
 * - 客户端另有 localStorage 缓存，见 /fcircle 页面
 */

const CACHE_TTL = 24 * 60 * 60 * 1000
const FEED_TIMEOUT = 5000
const BATCH_SIZE = 10
const MAX_POSTS_PER_SITE = 8
const MAX_FEED_BYTES = 512 * 1024
const MAX_SUMMARY_LENGTH = 160

interface FcirclePost {
	title: string
	link: string
	date: number
	summary?: string
}

interface FcircleSite {
	name: string
	link: string
	avatar: string
	posts: FcirclePost[]
}

interface FcircleStats {
	sites: number
	posts: number
	failed: number
}

interface FcirclePayload {
	sites: FcircleSite[]
	stats: FcircleStats
	generatedAt: number
	stale?: boolean
}

const cache = createTtlCache<FcirclePayload>({ ttl: CACHE_TTL, max: 4 })
const crawlAll = createSingleFlight()
/** 最近一次成功结果，缓存过期或上游全挂时兜底 */
let lastGood: FcirclePayload | null = null

function isHttpUrl(url: string): boolean {
	return /^https?:\/\//i.test(url)
}

function safeFromCodePoint(code: number): string {
	if (!Number.isInteger(code) || code <= 0 || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF))
		return ''
	return String.fromCodePoint(code)
}

function decodeEntities(text: string): string {
	return text
		.replace(/&#(\d+);/g, (_, code: string) => safeFromCodePoint(Number(code)))
		.replace(/&#x([\da-f]+);/gi, (_, code: string) => safeFromCodePoint(Number.parseInt(code, 16)))
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, '\'')
		.replace(/&nbsp;/g, ' ')
}

/** 去标签、去脚本样式、解 CDATA 与实体，得到可安全插入的纯文本 */
function stripHtml(html: string): string {
	if (!html)
		return ''
	const text = html
		.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
		.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
	return decodeEntities(text)
		.replace(/\s+/g, ' ')
		.trim()
}

function parseDate(raw?: string): number {
	if (!raw)
		return 0
	const time = Date.parse(raw)
	return Number.isFinite(time) ? time : 0
}

function makeSummary(raw?: string): string | undefined {
	const text = raw ? stripHtml(raw) : ''
	if (!text)
		return undefined
	return text.length > MAX_SUMMARY_LENGTH
		? `${text.slice(0, MAX_SUMMARY_LENGTH)}…`
		: text
}

/** 轻量 RSS / Atom 解析，避免引入重量级 XML 依赖 */
function parseFeedXml(xml: string): FcirclePost[] {
	const posts: FcirclePost[] = []
	const isAtom = /<feed[\s>]/i.test(xml)

	if (isAtom) {
		const entryRe = /<entry[^>]*>([\s\S]*?)<\/entry>/gi
		for (const match of xml.matchAll(entryRe)) {
			const block = match[1] ?? ''
			const title = stripHtml(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
			const linkMatch = block.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*>/i)
				?? block.match(/<link[^>]*href=["']([^"']+)["'][^>]*>/i)
				?? block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)
			const link = decodeEntities(linkMatch?.[1]?.trim() ?? '')
			const dateRaw = block.match(/<(?:published|updated)[^>]*>([\s\S]*?)<\/(?:published|updated)>/i)?.[1]
			const summaryRaw = block.match(/<(?:summary|content)[^>]*>([\s\S]*?)<\/(?:summary|content)>/i)?.[1]
			if (title && isHttpUrl(link)) {
				posts.push({
					title,
					link,
					date: parseDate(dateRaw),
					summary: makeSummary(summaryRaw),
				})
			}
		}
	}
	else {
		const itemRe = /<item[^>]*>([\s\S]*?)<\/item>/gi
		for (const match of xml.matchAll(itemRe)) {
			const block = match[1] ?? ''
			const title = stripHtml(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
			const link = decodeEntities(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1]?.trim() ?? '')
			const dateRaw = block.match(/<(?:pubDate|dc:date)[^>]*>([\s\S]*?)<\/(?:pubDate|dc:date)>/i)?.[1]
			const summaryRaw = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1]
			if (title && isHttpUrl(link)) {
				posts.push({
					title,
					link,
					date: parseDate(dateRaw),
					summary: makeSummary(summaryRaw),
				})
			}
		}
	}
	return posts
}

async function fetchFeedXml(feedUrl: string): Promise<string | null> {
	try {
		const res = await fetch(feedUrl, {
			headers: { 'user-agent': 'FcircleBot/1.0 (+blog.hcbu.cn)' },
			redirect: 'follow',
			signal: AbortSignal.timeout(FEED_TIMEOUT),
		})
		if (!res.ok)
			return null
		const contentLength = Number(res.headers.get('content-length') ?? 0)
		if (contentLength > MAX_FEED_BYTES)
			return null
		return (await res.text()).slice(0, MAX_FEED_BYTES)
	}
	catch {
		return null
	}
}

async function crawlSite(entry: FeedEntry): Promise<FcircleSite | null> {
	if (!entry.feed || !isHttpUrl(entry.feed))
		return null
	const xml = await fetchFeedXml(entry.feed)
	if (!xml)
		return null
	const posts = parseFeedXml(xml)
		.sort((a, b) => b.date - a.date)
		.slice(0, MAX_POSTS_PER_SITE)
	if (!posts.length)
		return null
	return {
		name: entry.sitenick || entry.title || entry.author || '未知站点',
		link: entry.link,
		avatar: entry.avatar || entry.icon || '',
		posts,
	}
}

/** 可抓取的友链：去重、过滤掉本站与非 http(s) 订阅源 */
function getFeedEntries(): FeedEntry[] {
	const seen = new Set<string>()
	return feeds
		.flatMap(group => group.entries)
		.filter((entry) => {
			if (!entry.feed || !isHttpUrl(entry.feed))
				return false
			if (entry.link?.includes(blogConfig.url))
				return false
			if (seen.has(entry.feed))
				return false
			seen.add(entry.feed)
			return true
		})
}

async function buildPayload(): Promise<FcirclePayload> {
	const entries = getFeedEntries()

	// 分批并发抓取，避免一次打爆所有友链
	const sites: FcircleSite[] = []
	for (let i = 0; i < entries.length; i += BATCH_SIZE) {
		const batch = entries.slice(i, i + BATCH_SIZE)
		const results = await Promise.all(batch.map(entry => crawlSite(entry)))
		sites.push(...results.filter((site): site is FcircleSite => site !== null))
	}

	const payload: FcirclePayload = {
		sites,
		stats: {
			sites: sites.length,
			posts: sites.reduce((sum, site) => sum + site.posts.length, 0),
			failed: entries.length - sites.length,
		},
		generatedAt: Date.now(),
	}

	// 只有抓到内容才落缓存，避免把一次空结果缓存一天
	if (sites.length) {
		lastGood = payload
		cache.set('all', payload)
	}
	return payload
}

export default defineEventHandler(async (event) => {
	const force = getQuery(event).refresh === '1'
	setHeader(event, 'Cache-Control', force
		? 'no-store'
		: 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=3600')

	if (!force) {
		const hit = cache.get('all')
		if (hit)
			return hit
	}

	const payload = await crawlAll('fcircle', buildPayload).catch((e) => {
		console.warn('朋友圈抓取失败', e)
		return null
	})

	if (payload?.sites.length)
		return payload

	// 抓取失败或全部为空：回退到上一次成功的数据
	if (lastGood)
		return { ...lastGood, stale: true }

	return payload ?? {
		sites: [],
		stats: { sites: 0, posts: 0, failed: 0 },
		generatedAt: Date.now(),
	}
})
