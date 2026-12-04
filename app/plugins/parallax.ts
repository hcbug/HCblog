/**
 * 全局图片视差：
 * - `[data-parallax]` 元素按属性值（最大位移 px）视差
 * - 文章正文 `.article img` 与碎碎念正文 `.speak-body img` 自动启用轻量视差（6px）
 * - 插件执行时 body 可能尚未创建：等 DOMContentLoaded 后再初始化，
 *   MutationObserver 观察整个 document，路由切换后的新图片也会被收集
 */
export default defineNuxtPlugin(() => {
	if (import.meta.server)
		return
	if (matchMedia('(prefers-reduced-motion: reduce)').matches)
		return

	const targets = new Set<HTMLElement>()
	/** 已提升为合成层的元素：只在进入视口附近时设置 will-change，离开后释放，避免长页面堆积 GPU 层 */
	const promoted = new WeakSet<HTMLElement>()
	let ticking = false

	function add(el: HTMLElement) {
		if (targets.has(el))
			return
		targets.add(el)
	}

	function collect(root: ParentNode) {
		// 合并成一次查询，减少 DOM 遍历
		root.querySelectorAll<HTMLElement>('[data-parallax], .article img, .speak-body img').forEach(el => add(el))
	}

	function update() {
		ticking = false
		const vh = window.innerHeight
		for (const el of targets) {
			if (!el.isConnected) {
				targets.delete(el)
				continue
			}
			const rect = el.getBoundingClientRect()
			// 视口外很远的元素只维护合成层状态，不做位移计算
			const inRange = rect.bottom >= -160 && rect.top <= vh + 160
			if (inRange !== promoted.has(el)) {
				if (inRange) {
					promoted.add(el)
					el.style.willChange = 'transform'
				}
				else {
					promoted.delete(el)
					el.style.willChange = 'auto'
				}
			}
			if (!inRange)
				continue
			const strength = Number(el.dataset.parallax) || 6
			const center = rect.top + rect.height / 2 - vh / 2
			const ratio = Math.max(-1, Math.min(1, center / (vh / 2 + rect.height / 2)))
			el.style.transform = `translate3d(0, ${(ratio * strength).toFixed(1)}px, 0)`
		}
	}

	function requestUpdate() {
		if (ticking)
			return
		ticking = true
		requestAnimationFrame(update)
	}

	function init() {
		collect(document)
		// 观察整个 document（body 在插件执行时可能尚未创建）
		new MutationObserver((mutations) => {
			for (const mutation of mutations) {
				for (const node of mutation.addedNodes) {
					if (node instanceof HTMLElement && node.isConnected)
						collect(node)
				}
			}
		}).observe(document, { childList: true, subtree: true })

		useEventListener(window, 'scroll', requestUpdate, { passive: true })
		useEventListener(window, 'resize', requestUpdate, { passive: true })
		// 图片加载完成后布局变化，重算一次偏移
		useEventListener(window, 'load', requestUpdate, { passive: true })
		requestUpdate()
	}

	if (document.readyState === 'loading')
		document.addEventListener('DOMContentLoaded', init, { once: true })
	else
		init()
})
