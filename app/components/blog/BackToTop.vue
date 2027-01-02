<script setup lang="ts">
/**
 * 返回顶部按钮 + 页面滚动进度环。
 * 滚动超过 400px 才出现；环形进度直接改 stroke-dashoffset，不进响应式。
 * 仅文章详情页（pages/[...slug].vue）且正文已渲染时显示进度环，
 * 其它页面只保留圆形返回顶部按钮。
 */
const route = useRoute()
const nuxtApp = useNuxtApp()
const buttonEl = useTemplateRef<HTMLButtonElement>('button')
const ringEl = useTemplateRef<SVGCircleElement>('ring')
let visible = false
let ringVisible = false
let ticking = false

const CIRCUMFERENCE = 2 * Math.PI * 22

/** 当前是否为文章详情路由（pages/[...slug].vue，路由名 slug） */
function isArticleRoute() {
	return route.matched.some(record => record.name === 'slug')
}

/** 文章页且正文已渲染（锁定/404 等没有正文时不显示进度环） */
function shouldShowRing() {
	if (!isArticleRoute())
		return false
	const article = document.querySelector<HTMLElement>('.article:not(.speak-body)')
	return !!article && article.offsetHeight > 0
}

function update() {
	ticking = false
	const scrollY = window.scrollY
	const show = scrollY > 400
	const showRing = shouldShowRing()
	if (show !== visible && buttonEl.value) {
		visible = show
		buttonEl.value.classList.toggle('show', show)
	}
	if (showRing !== ringVisible && buttonEl.value) {
		ringVisible = showRing
		buttonEl.value.classList.toggle('show-ring', showRing)
	}
	if (show && showRing && ringEl.value) {
		const progress = getArticleScrollProgress()
		ringEl.value.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - progress))
	}
}

function requestUpdate() {
	if (ticking)
		return
	ticking = true
	requestAnimationFrame(update)
}

function scrollToTop() {
	window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(() => {
	if (ringEl.value)
		ringEl.value.style.strokeDasharray = String(CIRCUMFERENCE)
	update()
	useEventListener(window, 'scroll', requestUpdate, { passive: true })
	useEventListener(window, 'resize', requestUpdate, { passive: true })
	// 路由切换时页面 DOM 更新不一定触发滚动事件，需主动重新判断是否显示进度环；
	// page:finish 在页面（含异步 setup）渲染完成后触发，避免过早查询不到正文
	watch(() => route.fullPath, requestUpdate, { flush: 'post' })
	const removePageFinishHook = nuxtApp.hook('page:finish', requestUpdate)
	onBeforeUnmount(removePageFinishHook)
})
</script>

<template>
<button
	ref="button"
	class="back-to-top"
	aria-label="返回顶部"
	@click="scrollToTop"
>
	<svg viewBox="0 0 48 48" aria-hidden="true">
		<circle class="ring-bg" cx="24" cy="24" r="22" />
		<circle ref="ring" class="ring-fg" cx="24" cy="24" r="22" />
	</svg>
	<Icon class="arrow" name="tabler:arrow-up" />
</button>
</template>

<style lang="scss" scoped>
.back-to-top {
	display: grid;
	place-items: center;
	position: fixed;
	opacity: 0;
	inset-inline-end: min(1rem, 5%);

	// 抬高到 BlogPanel 之上，避免挡住侧栏/面板组件
	bottom: calc(min(2rem, 5%) + 6.5rem);
	width: 2.6rem;
	height: 2.6rem;
	padding: 0;
	border: 1px solid var(--c-border);
	border-radius: 50%;
	box-shadow: var(--box-shadow-1), var(--box-shadow-2);
	background-color: var(--ld-bg-blur);
	backdrop-filter: blur(0.5rem);
	color: var(--c-text-2);
	transform: translateY(0.8rem);
	transition: opacity 0.25s, transform 0.25s, color 0.2s, box-shadow 0.2s;
	cursor: pointer;
	pointer-events: none;
	z-index: 90;

	&.show {
		opacity: 1;
		transform: none;
		pointer-events: auto;
	}

	&:hover {
		box-shadow: var(--box-shadow-2), var(--box-shadow-3);
		color: var(--c-primary);
	}

	// 非文章页隐藏进度环，仅保留按钮自身的圆形边框与箭头
	&:not(.show-ring) svg {
		display: none;
	}

	svg {
		position: absolute;
		inset: -1px;
		width: calc(100% + 2px);
		height: calc(100% + 2px);
		fill: none;
		transform: rotate(-90deg);

		.ring-bg {
			stroke: var(--c-bg-3);
			stroke-width: 2.5;
		}

		.ring-fg {
			stroke: var(--c-primary);
			stroke-width: 2.5;
			stroke-linecap: round;
			stroke-dashoffset: 138.23; // 全圆周长，初始 0%
		}
	}

	.arrow {
		font-size: 1.2em;
	}
}

// 宽屏时右侧栏在文档流内（z-index 100），按钮需浮在它上方才不会被遮住；
// 窄屏的侧栏是抽屉，按钮继续保持较低层级，抽屉打开时让位
@media not (max-width: $breakpoint-widescreen) {
	.back-to-top {
		z-index: calc(var(--z-index-popover) + 2);
	}
}

@media (prefers-reduced-motion: reduce) {
	.back-to-top {
		transition: opacity 0.25s;
	}
}
</style>
