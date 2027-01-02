import type { H3Event } from 'h3'
import { queryCollection } from '@nuxt/content/server'
import blogConfig from '~~/blog.config'
import { createTtlCache } from '../utils/ttl-cache'

/**
 * 博客统计的实时部分：全站浏览量/访客数 + 评论总数。
 * 文章数、字数等由构建时预渲染的 /api/stats 提供；这里只放会变化的数据。
 */
const COMMENT_TTL = 10 * 60 * 1000
const COMMENT_MAX = 4
const commentCache = createTtlCache<number | null>({ ttl: COMMENT_TTL, max: COMMENT_MAX })

async function getCommentTotal(event: H3Event): Promise<number | null> {
	const hit = commentCache.get('total')
	if (hit !== undefined)
		return hit

	try {
		const entries = await queryCollection(event, 'content').select('path').all()
		const urls = new Set<string>(['/', '/link', '/speaks'])
		for (const entry of entries) {
			if (typeof entry.path === 'string' && entry.path && !entry.path.startsWith('/preview'))
				urls.add(entry.path)
		}
		const res = await fetch(blogConfig.twikoo.envId, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				event: 'GET_COMMENTS_COUNT',
				urls: [...urls],
				includeReply: true,
			}),
			signal: AbortSignal.timeout(8000),
		})
		if (!res.ok)
			throw new Error(`Twikoo 评论计数 ${res.status}`)
		const json = await res.json() as { data?: { count?: number }[] }
		const total = (json.data ?? []).reduce((sum, item) => sum + (Number(item.count) || 0), 0)
		commentCache.set('total', total)
		return total
	}
	catch (e) {
		console.warn('评论总数获取失败', e)
		commentCache.set('total', null, 60 * 1000)
		return null
	}
}

export default defineEventHandler(async (event) => {
	const [metrics, comments] = await Promise.all([
		getSiteMetrics(),
		getCommentTotal(event),
	])
	setHeader(event, 'Cache-Control', 'no-store')
	return { ...metrics, comments }
})
