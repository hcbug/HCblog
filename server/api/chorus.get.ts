/**
 * 网易云「高潮片段」代理：进度条上标出副歌区间。
 * - 官方 /api/song/chorus?ids=[id] 返回 startTime / endTime（毫秒）
 * - 24 小时缓存；拿不到就返回 null，进度条只画普通轨道
 */
import { createTtlCache } from '../utils/ttl-cache'

const TTL = 24 * 60 * 60 * 1000
const cache = createTtlCache<{ start: number, end: number } | null>({ ttl: TTL, max: 500 })

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export default defineEventHandler(async (event) => {
	const id = String(getQuery(event).id ?? '')
	if (!/^\d{1,12}$/.test(id))
		throw createError({ statusCode: 400, statusMessage: '非法歌曲 ID' })

	const hit = cache.get(id)
	if (hit !== undefined) {
		setHeader(event, 'Cache-Control', 'public, max-age=86400')
		return hit
	}

	try {
		const res = await fetch(`https://music.163.com/api/song/chorus?ids=%5B${id}%5D`, {
			headers: { 'user-agent': UA, 'referer': 'https://music.163.com/' },
			signal: AbortSignal.timeout(6000),
		})
		if (!res.ok)
			throw new Error(`网易云高潮接口 ${res.status}`)
		const json = await res.json() as { chorus?: { startTime?: number, endTime?: number }[] }
		const item = json.chorus?.[0]
		const range = item?.startTime && item?.endTime
			? { start: item.startTime / 1000, end: item.endTime / 1000 }
			: null
		cache.set(id, range)
		setHeader(event, 'Cache-Control', 'public, max-age=86400')
		return range
	}
	catch {
		cache.set(id, null, 10 * 60 * 1000)
		return null
	}
})
