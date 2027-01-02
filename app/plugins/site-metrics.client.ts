/**
 * 匿名访问计数：进入页面时上报一次（仅匿名随机标识，不记录路径）。
 * 计数结果写入共享 state，博客统计卡片会立即采用。
 */
export default defineNuxtPlugin((nuxtApp) => {
	const metrics = useState<{ views: number, visitors: number } | null>('site-metrics', () => null)
	const VISITOR_KEY = 'hc-visitor-id'
	let memoryId = ''
	let lastPath = ''

	function getVisitorId() {
		try {
			let id = localStorage.getItem(VISITOR_KEY)
			if (!id || !/^[\w-]{8,80}$/.test(id)) {
				id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`)
				localStorage.setItem(VISITOR_KEY, id)
			}
			return id
		}
		catch {
			if (!memoryId)
				memoryId = `mem-${Date.now()}-${Math.random().toString(36).slice(2)}`
			return memoryId
		}
	}

	async function report(path: string) {
		if (path === lastPath)
			return
		lastPath = path
		try {
			const result = await $fetch<{ views: number, visitors: number }>('/api/visit', {
				method: 'POST',
				body: { visitorId: getVisitorId() },
				timeout: 5000,
			})
			if (result && Number.isFinite(result.views))
				metrics.value = { views: result.views, visitors: result.visitors }
		}
		catch {}
	}

	const route = useRoute()
	nuxtApp.hook('app:mounted', () => {
		void report(route.path)
	})
	// 只按页面路径计一次浏览：筛选参数、/music 同步进度等 query 变化不算新页面
	watch(() => route.path, (path) => {
		if (path !== lastPath)
			void report(path)
	})
})
