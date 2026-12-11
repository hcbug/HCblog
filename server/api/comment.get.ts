/**
 * 网易云热评代理：沉浸式播放页的「热评」卡片用。
 * - 官方 comments 接口，30 分钟内存缓存
 * - 只返回整理后的字段，按点赞数排序
 */
import { createTtlCache } from '../utils/ttl-cache'

const COMMENT_TTL = 30 * 60 * 1000
const cache = createTtlCache<CommentPayload | null>({ ttl: COMMENT_TTL, max: 300 })

export interface HotComment {
	id: string
	content: string
	likes: number
	nickname: string
	avatar?: string
	time?: number
}

export interface CommentPayload {
	total: number
	comments: HotComment[]
}

export default defineEventHandler(async (event) => {
	const id = String(getQuery(event).id ?? '')
	if (!/^\d{1,12}$/.test(id))
		throw createError({ statusCode: 400, statusMessage: '非法歌曲 ID' })

	const hit = cache.get(id)
	if (hit !== undefined) {
		setHeader(event, 'Cache-Control', 'public, max-age=1800')
		return hit
	}

	try {
		const res = await fetch(
			`https://music.163.com/api/v1/resource/comments/R_SO_4_${id}?limit=30&offset=0`,
			{
				headers: {
					'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
					'referer': 'https://music.163.com/',
				},
				signal: AbortSignal.timeout(6000),
			},
		)
		if (!res.ok)
			throw new Error(`网易云评论接口 ${res.status}`)
		const json = await res.json() as {
			total?: number
			hotComments?: {
				commentId: number
				content?: string
				likedCount?: number
				time?: number
				user?: { nickname?: string, avatarUrl?: string }
			}[]
		}

		const comments: HotComment[] = (json.hotComments ?? [])
			.filter(item => item.content?.trim())
			.map(item => ({
				id: String(item.commentId),
				content: item.content!.trim(),
				likes: item.likedCount ?? 0,
				nickname: item.user?.nickname?.trim() || '网易云用户',
				avatar: item.user?.avatarUrl?.replace(/^http:\/\//, 'https://'),
				time: item.time,
			}))
			.sort((a, b) => b.likes - a.likes)

		const payload: CommentPayload = {
			total: json.total ?? comments.length,
			comments,
		}
		cache.set(id, payload)
		setHeader(event, 'Cache-Control', 'public, max-age=1800')
		return payload
	}
	catch (e) {
		console.warn(`热评获取失败 id=${id}`, e)
		cache.set(id, null, 5 * 60 * 1000)
		return null
	}
})
