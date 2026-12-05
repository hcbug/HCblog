<script setup lang="ts">
import type { TocLink } from '@nuxt/content'

const [DefineTemplate, ReuseTemplate] = createReusableTemplate({
	props: {
		tocTree: { type: Array as PropType<TocLink[]> },
	},
})

const { toc } = useArticle()
const scrollableEl = useTemplateRef('toc')
const { tocOffsets, activeHeadingId } = useToc(toc, computed(() => scrollableEl.value?.body))

function hasHeading(tocTree: TocLink, heading?: string): boolean {
	return tocTree.id === heading || !!tocTree.children?.some(child => hasHeading(child, heading))
}

/** 阅读进度百分比：以正文为基准（不含评论区），高频更新只改 DOM 文本 */
const percentEl = useTemplateRef<HTMLSpanElement>('percent')
function updateReadPercent() {
	if (!percentEl.value)
		return
	const percent = Math.round(getArticleScrollProgress() * 100)
	percentEl.value.textContent = `${percent}%`
}

/** 挂载后才按实际目录项高度设置最小高度，避免 SSR 与客户端水合不一致 */
const mounted = ref(false)

/** 弹性游标（Elastic Worm）：单条指示器跟随激活的目录项，移动时拉伸、静止时收缩 */
const tocContainerEl = useTemplateRef<HTMLDivElement>('toc-container')
const wormEl = useTemplateRef<HTMLSpanElement>('worm')
const hoveredLink = shallowRef<HTMLAnchorElement | null>(null)
const reducedMotion = usePreferredReducedMotion()

let rafId = 0
let targetTop = 0
let targetHeight = 0
let currentTop = 0
let currentHeight = 0
let velocityTop = 0
let velocityHeight = 0
let lastFrame = 0
let isVisible = false

function getActiveLink() {
	const id = activeHeadingId.value
	const container = tocContainerEl.value
	if (!id || !container)
		return
	for (const link of container.querySelectorAll<HTMLAnchorElement>('a')) {
		if (link.getAttribute('href') === `#${id}`)
			return link
	}
}

function applyWorm() {
	const worm = wormEl.value
	if (!worm)
		return
	worm.style.transform = `translateY(${currentTop.toFixed(2)}px)`
	worm.style.height = `${Math.max(6, currentHeight).toFixed(2)}px`
}

function step(now: number) {
	rafId = 0
	if (!isVisible)
		return

	// 按 60fps 归一化积分；切后台回来时限制最大步长，避免跳变
	const dt = Math.min(Math.max((now - lastFrame) / (1000 / 60), 0.25), 2)
	lastFrame = now

	// 顶部弹簧滞后于目标，形成“被拖着走”的拉伸感
	velocityTop += (targetTop - currentTop) * 0.18 * dt
	velocityTop *= 0.82 ** dt
	currentTop += velocityTop * dt

	// 高度随移动速度拉伸；伸展快、收缩慢，形成“突进与收缩”的手感
	const stretch = Math.min(14, Math.abs(velocityTop) * 5)
	const heightTarget = targetHeight + stretch
	const growing = heightTarget > currentHeight
	velocityHeight += (heightTarget - currentHeight) * (growing ? 0.22 : 0.14) * dt
	velocityHeight *= (growing ? 0.76 : 0.86) ** dt
	currentHeight += velocityHeight * dt
	applyWorm()

	const settled = Math.abs(velocityTop) < 0.1 && Math.abs(targetTop - currentTop) < 0.1
		&& Math.abs(velocityHeight) < 0.1 && Math.abs(heightTarget - currentHeight) < 0.1
	if (settled) {
		currentTop = targetTop
		currentHeight = targetHeight
		velocityTop = 0
		velocityHeight = 0
		applyWorm()
		return
	}

	rafId = requestAnimationFrame(step)
}

function startGlide() {
	if (rafId || !isVisible || reducedMotion.value === 'reduce')
		return
	lastFrame = performance.now()
	rafId = requestAnimationFrame(step)
}

/** 以 .toc 容器为基准测量目标项，内部滚动通过 rect 差值自动抵消 */
function measureWorm() {
	const container = tocContainerEl.value
	const worm = wormEl.value
	if (!container || !worm)
		return

	const link = hoveredLink.value ?? getActiveLink()
	if (!link || !container.contains(link) || !link.offsetHeight) {
		isVisible = false
		worm.classList.remove('show')
		return
	}

	const containerRect = container.getBoundingClientRect()
	const linkRect = link.getBoundingClientRect()
	targetTop = linkRect.top - containerRect.top + container.scrollTop
	targetHeight = linkRect.height

	const appear = !isVisible
	isVisible = true
	worm.classList.add('show')

	// 首次出现或减弱动态效果时直接吸附，不播放过渡
	if (appear || reducedMotion.value === 'reduce') {
		currentTop = targetTop
		currentHeight = targetHeight
		velocityTop = 0
		velocityHeight = 0
		applyWorm()
		return
	}

	startGlide()
}

function onPointerOver(event: PointerEvent) {
	const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href^="#"]')
	hoveredLink.value = link && tocContainerEl.value?.contains(link) ? link : null
}

watch(hoveredLink, measureWorm)
watch(activeHeadingId, measureWorm, { flush: 'post' })
useResizeObserver(tocContainerEl, measureWorm)
useEventListener(() => scrollableEl.value?.body, 'scroll', measureWorm, { passive: true })

onMounted(async () => {
	mounted.value = true
	updateReadPercent()
	useEventListener(window, 'scroll', updateReadPercent, { passive: true })
	useEventListener(window, 'resize', updateReadPercent, { passive: true })
	useEventListener(window, 'resize', measureWorm, { passive: true })
	useEventListener(window, 'load', measureWorm)

	// 等字体与布局稳定后再测量一次，避免首次定位偏移
	await nextTick()
	measureWorm()
	if ('fonts' in document)
		document.fonts.ready.then(measureWorm).catch(() => {})
})

onUnmounted(() => {
	cancelAnimationFrame(rafId)
})
</script>

<template>
<BlogWidget
	ref="toc"
	shrink
	:style="mounted ? { minHeight: `clamp(4rem, ${tocOffsets.length}rem, 20rem)` } : undefined"
>
	<template #title>
		<Icon name="tabler:list-details" />
		文章目录
		<span ref="percent" class="read-percent">0%</span>
	</template>
	<template #action>
		<!-- use <a> for anchor -->
		<a href="#main-content" aria-label="返回开头">
			<Icon name="tabler:arrow-bar-to-up" />
		</a>

		<a href="#twikoo" aria-label="评论区">
			<Icon name="tabler:message-dots" />
		</a>
	</template>

	<!-- 放在顶层会导致 Transition 失效 -->
	<DefineTemplate v-slot="{ tocTree }">
		<ol>
			<li
				v-for="(entry, index) in tocTree"
				:key="index"
				:class="{
					'has-active': hasHeading(entry, activeHeadingId),
					'active': entry.id === activeHeadingId,
				}"
			>
				<!-- 使用 <a> 确保键盘焦点切换 -->
				<a :href="`#${entry?.id}`" :title="entry.text">{{ entry.text }}</a>
				<ReuseTemplate v-if="entry.children" :toc-tree="entry.children" />
			</li>
		</ol>
	</DefineTemplate>

	<div
		v-if="mounted && toc?.links.length"
		ref="toc-container"
		class="toc"
		@pointerover="onPointerOver"
		@pointerleave="hoveredLink = null"
	>
		<span ref="worm" class="toc-worm" aria-hidden="true" />
		<ReuseTemplate :toc-tree="toc.links" />
	</div>
	<p v-else class="no-toc">
		暂无目录信息
	</p>
</BlogWidget>
</template>

<style lang="scss" scoped>
.read-percent {
	margin-inline-start: auto;
	font-size: 0.8em;
	font-variant-numeric: tabular-nums;
	color: var(--c-primary);
}

.toc {
	position: relative;

	&::before {
		content: "";
		position: absolute;
		inset: 0.3rem;
		width: 3px;
		border-radius: 1rem;
		background-color: var(--c-bg-soft);
	}
}

.toc-worm {
	position: absolute;
	opacity: 0;
	inset-inline-start: 0.3rem;
	top: 0;
	width: 3px;
	border-radius: 1rem;
	box-shadow: 0 0 0.3rem var(--c-primary-soft), 0 0 0.6rem var(--c-primary-soft);
	background: linear-gradient(to bottom, var(--c-primary), var(--c-accent, var(--c-primary)));
	transition: opacity 0.2s;
	will-change: transform, height;
	pointer-events: none;

	&.show {
		opacity: 1;
	}
}

ol {
	padding-inline-start: 0.8rem;
}

li {
	opacity: 0.6;
	font-size: 0.94em;
	color: var(--c-text);
	transition: opacity 0.2s;

	&:hover {
		opacity: 0.94;
	}

	&.has-active, &.active {
		opacity: 1;
		font-size: 1em;
	}

	> a {
		display: block;
		overflow: hidden;
		padding: 0.2em 0.5em;
		border-radius: 0.5em;
		white-space: nowrap;
		text-overflow: ellipsis;
		transition: all 0.2s;

		&:hover {
			background-color: var(--c-bg-soft);
		}
	}
}

.no-toc {
	padding: 1em;
	text-align: center;
	color: var(--c-text-3);
}

@media (prefers-reduced-motion: reduce) {
	.toc-worm {
		transition: none;
	}
}
</style>
