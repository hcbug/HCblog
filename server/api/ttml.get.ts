/**
 * AMLL TTML 逐字歌词代理：按网易云歌曲 ID 从 AMLL TTML DB（含镜像）取词。
 * - 命中缓存 24h，未命中 72h 负缓存，避免反复请求静态源
 * - 只返回 TTML 文本，由前端 app/utils/ttml.ts 解析
 */
import { createTtlCache } from '../utils/ttl-cache'

const POSITIVE_TTL = 24 * 60 * 60 * 1000
const NEGATIVE_TTL = 72 * 60 * 60 * 1000
const cache = createTtlCache<string | null>({ ttl: POSITIVE_TTL, max: 1000 })

const SOURCES: string[] = [
	'https://raw.githubusercontent.com/amll-dev/amll-ttml-db/refs/heads/main/ncm-lyrics/{id}.ttml',
	'https://amll-ttml-db.stevexmh.net/ncm/{id}',
	'https://amlldb.bikonoo.com/ncm-lyrics/{id}.ttml',
	'https://amll.mirror.dimeta.top/api/db/ncm-lyrics/{id}.ttml',
	'https://amll-ttml-db.gbclstudio.cn/ncm-lyrics/{id}.ttml',
]

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export default defineEventHandler(async (event) => {
	const id = String(getQuery(event).id ?? '')
	if (!/^\d{1,12}$/.test(id))
		throw createError({ statusCode: 400, statusMessage: '非法歌曲 ID' })

	const hit = cache.get(id)
	if (hit !== undefined) {
		setHeader(event, 'Cache-Control', `public, max-age=${hit ? POSITIVE_TTL / 1000 : NEGATIVE_TTL / 1000}`)
		if (!hit)
			throw createError({ statusCode: 404, statusMessage: '无 TTML 歌词' })
		return hit
	}

	for (const template of SOURCES) {
		const url = template.replace('{id}', id)
		try {
			const res = await fetch(url, {
				headers: { 'user-agent': UA },
				signal: AbortSignal.timeout(8000),
			})
			if (!res.ok)
				continue
			const text = await res.text()
			if (!text.trim() || !text.includes('<tt') || !text.includes('</tt>'))
				continue
			cache.set(id, text)
			setHeader(event, 'Cache-Control', `public, max-age=${POSITIVE_TTL / 1000}`)
			return text
		}
		catch {
			// 换下一个源
		}
	}

	cache.set(id, null, NEGATIVE_TTL)
	setHeader(event, 'Cache-Control', `public, max-age=${NEGATIVE_TTL / 1000}`)
	throw createError({ statusCode: 404, statusMessage: '无 TTML 歌词' })
})
