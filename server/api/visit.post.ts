export default defineEventHandler(async (event) => {
	const body = await readBody<{ visitorId?: string }>(event).catch(() => null)
	const visitorId = typeof body?.visitorId === 'string' && /^[\w-]{8,80}$/.test(body.visitorId)
		? body.visitorId
		: undefined

	// 计数因人而异，禁止 CDN/浏览器缓存
	setHeader(event, 'Cache-Control', 'no-store')
	return await recordSiteVisit(visitorId)
})
