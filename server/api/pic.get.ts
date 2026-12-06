/**
 * 网易云封面代理：Meting 的 type=pic 会把图片锁到 90×90，放大后很糊。
 * 这里取到它重定向到的 CDN 地址，把 ?param=90y90 换成更大的尺寸再 302 过去，
 * 浏览器仍然直连 CDN 取图（不额外占服务器带宽），并做长缓存。
 */
import blogConfig from '~~/blog.config'
import { createTtlCache } from '../utils/ttl-cache'

/** CDN 基础地址缓存 7 天：同一张封面的签名地址不会变 */
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000
const cache = createTtlCache<string>({ ttl: CACHE_TTL, max: 2000 })
const MAX_SIZE = 1024

function normalizeBase(base: string) {
	return `${base.replace(/[?#].*$/, '').replace(/\/+$/, '')}/`
}

/** 只接受网易云 CDN，避免上游把请求带到奇怪的地方 */
function isAllowedCdn(url: string) {
	return /^https:\/\/[\w-]+\.music\.126\.net\//.test(url)
}

export default defineEventHandler(async (event) => {
	const query = getQuery(event)
	const id = String(query.id ?? '')
	if (!/^\d{1,20}$/.test(id))
		throw createError({ statusCode: 400, statusMessage: '非法封面 ID' })

	const size = Math.min(MAX_SIZE, Math.max(96, Math.round(Number(query.size) || 600)))

	let base = cache.get(id)
	if (!base) {
		const meting = `${normalizeBase(blogConfig.music.apiBase)}?server=netease&type=pic&id=${id}`
		try {
			const res = await fetch(meting, {
				redirect: 'manual',
				headers: {
					'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
					'referer': 'https://music.163.com/',
				},
				signal: AbortSignal.timeout(8000),
			})
			const location = res.headers.get('location') ?? ''
			if (isAllowedCdn(location)) {
				base = location
				cache.set(id, base)
			}
			else {
				// 上游直接返回图片或返回了未知地址：退回原始地址，至少能显示（只是分辨率低）
				base = meting
			}
		}
		catch {
			base = meting
		}
	}

	const target = base.includes('music.126.net')
		? base.replace(/param=\d+y\d+/, `param=${size}y${size}`)
		: base

	setHeader(event, 'Cache-Control', `public, max-age=${Math.floor(CACHE_TTL / 1000)}`)
	return sendRedirect(event, target, 302)
})
