/**
 * 网易云 MV 代理：详情 + 可直接播放的 mp4 地址。
 * - 先查歌曲详情拿 mvid，再查 MV 详情拿清晰度地址（优先 1080/720）
 * - 地址带签名，缓存 15 分钟；统一改成 https 避免混合内容
 */
import { createTtlCache } from '../utils/ttl-cache'

const MV_TTL = 15 * 60 * 1000
const MID_TTL = 30 * 60 * 1000

export interface MvPayload {
	mvid: string
	name: string
	artist: string
	cover?: string
	duration?: number
	/** 最高清晰度直链（兼容旧字段） */
	url?: string
	/** 各清晰度直链：'1080' | '720' | '480' | '240' */
	urls?: Record<string, string>
}

const mvCache = createTtlCache<MvPayload | null>({ ttl: MV_TTL, max: 200 })
const mvidCache = createTtlCache<string | null>({ ttl: MID_TTL, max: 500 })

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

async function fetchJson(url: string, timeout = 6000): Promise<any> {
	const res = await fetch(url, {
		headers: { 'user-agent': UA, 'referer': 'https://music.163.com/' },
		signal: AbortSignal.timeout(timeout),
	})
	if (!res.ok)
		throw new Error(`网易云接口 ${res.status}`)
	return res.json()
}

async function resolveMvid(songId: string): Promise<string | null> {
	const hit = mvidCache.get(songId)
	if (hit !== undefined)
		return hit
	try {
		const json = await fetchJson(`https://music.163.com/api/song/detail/?ids=%5B${songId}%5D`)
		const mvid = json?.songs?.[0]?.mvid ? String(json.songs[0].mvid) : null
		mvidCache.set(songId, mvid)
		return mvid
	}
	catch {
		mvidCache.set(songId, null, 5 * 60 * 1000)
		return null
	}
}

export default defineEventHandler(async (event) => {
	const id = String(getQuery(event).id ?? '')
	if (!/^\d{1,12}$/.test(id))
		throw createError({ statusCode: 400, statusMessage: '非法歌曲 ID' })

	const hit = mvCache.get(id)
	if (hit !== undefined) {
		setHeader(event, 'Cache-Control', 'public, max-age=900')
		return hit ?? { mv: null }
	}

	const mvid = await resolveMvid(id)
	if (!mvid) {
		mvCache.set(id, null)
		return { mv: null }
	}

	try {
		const json = await fetchJson(`https://music.163.com/api/mv/detail?id=${mvid}&type=mp4`)
		const data = json?.data
		if (!data?.id)
			throw new Error('MV 不存在')
		const brs = (data.brs ?? {}) as Record<string, string>
		// 保留全部清晰度：封面联播用 480p 省带宽，全屏放大再换 1080p / 720p
		const urls: Record<string, string> = {}
		for (const quality of ['1080', '720', '480', '240']) {
			const source = brs[quality]
			if (typeof source === 'string' && source)
				urls[quality] = source.replace(/^http:\/\//, 'https://')
		}
		const url = urls['1080'] ?? urls['720'] ?? urls['480'] ?? urls['240']
		const payload: MvPayload = {
			mvid: String(data.id),
			name: data.name?.trim() || '',
			artist: data.artistName?.trim() || '',
			cover: typeof data.cover === 'string' ? data.cover.replace(/^http:\/\//, 'https://') : undefined,
			duration: data.duration ? data.duration / 1000 : undefined,
			url,
			urls,
		}
		mvCache.set(id, payload.url ? payload : null)
		setHeader(event, 'Cache-Control', 'public, max-age=900')
		return payload.url ? payload : { mv: null }
	}
	catch (e) {
		console.warn(`MV 获取失败 songId=${id} mvid=${mvid}`, e)
		mvCache.set(id, null, 5 * 60 * 1000)
		return { mv: null }
	}
})
