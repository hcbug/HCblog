export const useReadingStore = defineStore('reading', () => {
	const bookmarks = ref<string[]>([])
	const history = ref<{ path: string, title: string, progress: number }[]>([])
	let loaded = false
	function save() {
		try {
			localStorage.setItem('blog.reading.v1', JSON.stringify({ bookmarks: bookmarks.value, history: history.value }))
		}
		catch {}
	}
	function init() {
		if (loaded || !import.meta.client)
			return
		loaded = true
		try {
			const data = JSON.parse(localStorage.getItem('blog.reading.v1') || '{}')
			if (Array.isArray(data.bookmarks))
				bookmarks.value = data.bookmarks.filter((x: unknown) => typeof x === 'string').slice(0, 500)
			if (Array.isArray(data.history))
				history.value = data.history.filter((x: { path?: unknown, title?: unknown, progress?: unknown }) => typeof x.path === 'string' && typeof x.title === 'string' && typeof x.progress === 'number' && Number.isFinite(x.progress)).slice(0, 50)
		}
		catch {}
	}
	function toggle(path: string) {
		bookmarks.value = bookmarks.value.includes(path) ? bookmarks.value.filter(x => x !== path) : [...bookmarks.value, path]
		save()
	}
	function record(path: string, title: string, progress: number) {
		history.value = [{ path, title, progress: Math.max(0, Math.min(1, progress)) }, ...history.value.filter(x => x.path !== path)].slice(0, 50)
		save()
	}
	function clear() {
		history.value = []
		save()
	}
	return { bookmarks, history, init, toggle, record, clear }
})
