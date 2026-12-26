/**
 * Meting API 代理：浏览器直连受 CORS 限制且不支持 JSONP，由服务端转发。
 * - type: playlist | song | url | lrc
 * - 内存缓存 1 天；主实例失败时自动切换备用实例（?refresh=1 可强制更新）
 * - ?refresh=1 跳过缓存并返回 no-store，改完歌单可立即生效
 * - type=url 返回带签名的临时地址，必须 no-store，不能进缓存
 * - type=song 用于分享链接（/music?id=）里歌曲不在歌单时的元信息补全
 */
import blogConfig from '~~/blog.config'
import { createTtlCache } from '../utils/ttl-cache'

const CACHE_TTL = 24 * 60 * 60 * 1000
const CACHE_MAX = 100
/** 单次歌单最多取 1000 首，防止构造超大 limit 拖垮上游 */
const MAX_LIMIT = 1000

const cache = createTtlCache<unknown>({ ttl: CACHE_TTL, max: CACHE_MAX })

/** 去掉末尾斜杠和查询串，避免配置漏写 `/` 时拼出 `//?server=` */
function normalizeBase(base: string) {
	return `${base.replace(/[?#].*$/, '').replace(/\/+$/, '')}/`
}

const INSTANCES = [...new Set([
	blogConfig.music.apiBase,
	'https://api.qijieya.cn/meting/',
].map(normalizeBase))]

function cacheHeader(type: string, refresh = false) {
	if (refresh || type === 'url')
		return 'no-store'
	return `public, max-age=${CACHE_TTL / 1000}`
}

export default defineEventHandler(async (event) => {
	const query = getQuery(event)
	const type = String(query.type ?? '')
	const id = String(query.id ?? '')
	const refresh = String(query.refresh ?? '') === '1' || String(query.refresh ?? '') === 'true'
	if (!['playlist', 'song', 'url', 'lrc'].includes(type) || !/^\d{1,12}$/.test(id))
		throw createError({ statusCode: 400, statusMessage: '非法参数' })

	const limit = Math.min(MAX_LIMIT, Math.max(1, Number(query.limit) || 300))
	// 歌单结果与 limit 相关，缓存 key 必须带上，否则先请求 100 首会污染 300 首的结果
	const key = type === 'playlist' ? `${type}:${id}:${limit}` : `${type}:${id}`

	if (!refresh) {
		const hit = cache.get(key)
		if (hit !== undefined) {
			setHeader(event, 'Cache-Control', cacheHeader(type, refresh))
			return hit
		}
	}

	for (const base of INSTANCES) {
		try {
			let url = `${base}?server=netease&type=${type}&id=${id}`
			if (type === 'playlist')
				url += `&limit=${limit}`
			const res = await fetch(url, {
				// type=url 时上游返回 302 重定向，手动取 Location 即可（带签名，不缓存）
				redirect: 'manual',
				headers: {
					'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
					'referer': 'https://music.163.com/',
				},
				signal: AbortSignal.timeout(15_000),
			})

			if (type === 'url') {
				if (res.status >= 300 && res.status < 400) {
					setHeader(event, 'Cache-Control', 'no-store')
					return { url: res.headers.get('location') ?? '' }
				}
				// 少数实例会以 200 + JSON 返回直链
				if (res.ok) {
					const data = await res.json().catch(() => null) as { url?: string } | null
					if (data?.url) {
						setHeader(event, 'Cache-Control', 'no-store')
						return { url: data.url }
					}
				}
				continue
			}

			if (!res.ok)
				continue

			// type=lrc 上游返回纯文本 LRC，统一包装成 { lyric }
			if (type === 'lrc') {
				const text = await res.text()
				if (!text.trim())
					continue
				const payload = { lyric: text }
				cache.set(key, payload)
				setHeader(event, 'Cache-Control', cacheHeader(type, refresh))
				return payload
			}

			const data = await res.json()
			if (type === 'playlist' && !Array.isArray(data))
				continue
			cache.set(key, data)
			setHeader(event, 'Cache-Control', cacheHeader(type, refresh))
			return data
		}
		catch (e) {
			console.warn(`Meting 实例请求失败，切换备用实例: ${base}`, e)
		}
	}

	throw createError({ statusCode: 502, statusMessage: 'Meting 全部实例请求失败' })
})
