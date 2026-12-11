/**
 * 网易云歌曲详情代理：补全 /music 与播放器需要的副标题（alias）、专辑、MV id。
 * - 官方 detail 接口，30 分钟内存缓存
 * - 失败返回 null，前端自行回退到 Meting 的歌曲信息
 */
import { createTtlCache } from '../utils/ttl-cache'

const SONG_TTL = 30 * 60 * 1000
const cache = createTtlCache<SongDetail | null>({ ttl: SONG_TTL, max: 500 })

export interface SongDetail {
	id: string
	name: string
	artist: string
	alias?: string
	album?: string
	albumPic?: string
	duration?: number
	mvid?: string
}

function normalizePic(url: string | undefined): string | undefined {
	if (!url)
		return undefined
	return url.replace(/^http:\/\//, 'https://').replace(/\?.*$/, '')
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
		const res = await fetch(`https://music.163.com/api/song/detail/?ids=%5B${id}%5D`, {
			headers: {
				'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
				'referer': 'https://music.163.com/',
			},
			signal: AbortSignal.timeout(6000),
		})
		if (!res.ok)
			throw new Error(`网易云歌曲接口 ${res.status}`)
		const json = await res.json() as {
			songs?: {
				id: number
				name?: string
				alias?: string[]
				duration?: number
				mvid?: number
				/** 新版接口用 al/ar，老接口用 album/artists，两种都兼容 */
				al?: { name?: string, picUrl?: string }
				ar?: { name?: string }[]
				album?: { name?: string, picUrl?: string }
				artists?: { name?: string }[]
			}[]
		}
		const song = json.songs?.[0]
		if (!song?.id)
			throw new Error('歌曲不存在')

		const artists = (song.ar ?? song.artists ?? []).map(item => item.name).filter(Boolean)
		const album = song.al ?? song.album
		const detail: SongDetail = {
			id: String(song.id),
			name: song.name?.trim() || `网易云歌曲 ${id}`,
			artist: artists.join(' / ') || '未知歌手',
			alias: song.alias?.find(item => !!item?.trim())?.trim() || undefined,
			album: album?.name?.trim() || undefined,
			albumPic: normalizePic(album?.picUrl),
			duration: song.duration ? song.duration / 1000 : undefined,
			mvid: song.mvid ? String(song.mvid) : undefined,
		}
		cache.set(id, detail)
		setHeader(event, 'Cache-Control', 'public, max-age=1800')
		return detail
	}
	catch (e) {
		console.warn(`歌曲详情获取失败 id=${id}`, e)
		cache.set(id, null, 5 * 60 * 1000)
		return null
	}
})
