import { timingSafeEqual } from 'node:crypto'
import { queryCollection } from '@nuxt/content/server'
import { normalizeHex } from '~~/shared/utils/crypto'

/**
 * 文章锁解锁接口：客户端提交文章路径 + 密码的 SHA-256 摘要，
 * 与文章 frontmatter 中保存的 password 摘要做常量时间比较。
 * 验证通过后返回去除 password 字段的完整文章（正文 + 元数据）。
 */
export default defineEventHandler(async (event) => {
	const body = await readBody<{ path?: unknown, hash?: unknown }>(event).catch(() => null)
	const path = typeof body?.path === 'string' ? body.path : ''
	const hash = typeof body?.hash === 'string' ? body.hash : ''

	if (!path.startsWith('/') || hash.length < 8)
		return { ok: false }

	const stored = await queryCollection(event, 'content')
		.path(path)
		.select('locked', 'password')
		.first()

	if (stored?.locked !== true || typeof stored.password !== 'string')
		return { ok: false }

	const expected = normalizeHex(stored.password)
	const provided = normalizeHex(hash)
	// 必须是 64 位十六进制 SHA-256 摘要，避免 Buffer 长度不一致导致比较异常
	if (!/^[0-9a-f]{64}$/.test(expected) || !/^[0-9a-f]{64}$/.test(provided))
		return { ok: false }

	const expectedBuf = Buffer.from(expected, 'hex')
	const providedBuf = Buffer.from(provided, 'hex')
	if (!timingSafeEqual(expectedBuf, providedBuf))
		return { ok: false }

	const post = await queryCollection(event, 'content').path(path).first()
	if (!post)
		return { ok: false }

	const safe = { ...post } as Record<string, unknown>
	delete safe.password
	return { ok: true, post: safe }
})
