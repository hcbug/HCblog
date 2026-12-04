/**
 * 健康检查：部署后冒烟测试、Nginx/uptime 监控用。
 * 只返回进程级信息，不暴露环境变量、构建路径等内部细节。
 */
export default defineEventHandler((event) => {
	setHeader(event, 'Cache-Control', 'no-store')
	return {
		status: 'ok',
		uptime: Math.round(process.uptime()),
		timestamp: Date.now(),
	}
})
