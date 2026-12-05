export type LayoutState = 'none' | 'sidebar' | 'aside' | 'search' | 'lightbox'

/** 折叠状态持久化键 */
const COLLAPSE_STORAGE_KEY = 'blog:layout-collapsed'

interface CollapsedState {
	sidebar: boolean
	aside: boolean
}

export const useLayoutStore = defineStore('layout', () => {
	const router = useRouter()

	const state = ref<LayoutState>('none')
	const asideWidgets = ref<WidgetName[]>([])
	const avoidTargets = ref<AvoidTarget[]>([])

	// 宽屏下左右栏的折叠状态：挂载后从 localStorage 恢复，恢复前不播放过渡
	const sidebarCollapsed = ref(false)
	const asideCollapsed = ref(false)
	const collapseReady = ref(false)

	const close = () => state.value = 'none'

	const toggle = (key: LayoutState) => {
		if (state.value === key)
			return close()
		state.value = key
	}

	const setAside = (widgets?: WidgetName[]) => {
		if (widgets)
			asideWidgets.value = widgets
	}

	// 折叠静态侧栏时同步收起抽屉，避免遗留遮罩
	const toggleSidebarCollapsed = () => {
		sidebarCollapsed.value = !sidebarCollapsed.value
		if (sidebarCollapsed.value && state.value === 'sidebar')
			close()
	}

	const toggleAsideCollapsed = () => {
		asideCollapsed.value = !asideCollapsed.value
		if (asideCollapsed.value && state.value === 'aside')
			close()
	}

	/** 从 localStorage 恢复折叠状态；等首帧渲染完成后再开启过渡，避免刷新时播放动画 */
	function restoreCollapsed() {
		if (!import.meta.client)
			return
		try {
			const saved = JSON.parse(localStorage.getItem(COLLAPSE_STORAGE_KEY) || 'null') as CollapsedState | null
			sidebarCollapsed.value = saved?.sidebar === true
			asideCollapsed.value = saved?.aside === true
		}
		catch {}
		requestAnimationFrame(() => requestAnimationFrame(() => {
			collapseReady.value = true
		}))
	}

	watch([sidebarCollapsed, asideCollapsed], () => {
		if (!collapseReady.value)
			return
		try {
			localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify({
				sidebar: sidebarCollapsed.value,
				aside: asideCollapsed.value,
			} satisfies CollapsedState))
		}
		catch {}
	})

	useEventListener('keydown', (e) => {
		if (state.value !== 'none' && e.key === 'Escape') {
			e.preventDefault()
			close()
		}
	})

	router.beforeEach(() => {
		close()
	})

	return {
		state,
		asideWidgets,
		avoidTargets,
		sidebarCollapsed,
		asideCollapsed,
		collapseReady,
		close,
		toggle,
		setAside,
		toggleSidebarCollapsed,
		toggleAsideCollapsed,
		restoreCollapsed,
	}
})
