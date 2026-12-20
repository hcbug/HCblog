<script setup lang="ts">
/**
 * 长文本自动滚动（跑马灯）：歌名/歌手过长时不再用省略号，
 * 而是缓慢横向滚动；鼠标悬停时静止，离开后继续（尊重 reduced-motion）。
 */
const props = withDefaults(defineProps<{
	text?: string
	/** 滚动速度（像素/秒） */
	speed?: number
	/** 文字重复之间的间距（px） */
	gap?: number
}>(), {
	text: '',
	speed: 38,
	gap: 40,
})

const rootEl = useTemplateRef<HTMLSpanElement>('root')
const trackEl = useTemplateRef<HTMLSpanElement>('track')
const textEl = useTemplateRef<HTMLSpanElement>('text')

const scrolling = ref(false)
const duration = ref(14)
let distance = 0

function measure() {
	const root = rootEl.value
	const textNode = textEl.value
	if (!root || !textNode)
		return
	// 用布局宽度（offsetWidth）而不是 getBoundingClientRect：
	// 小窗打开时带 scale 入场动画，再打开时 rect 会量到缩小后的宽度，导致误判为「不需要滚动」。
	const textWidth = textNode.offsetWidth
	scrolling.value = textWidth > root.clientWidth + 1
	distance = textWidth + props.gap
	duration.value = Math.max(8, Math.round(distance / Math.max(8, props.speed)))
	if (trackEl.value) {
		trackEl.value.style.setProperty('--marquee-distance', `${distance}px`)
		trackEl.value.style.setProperty('--marquee-gap', `${props.gap}px`)
		trackEl.value.style.setProperty('--marquee-duration', `${duration.value}s`)
	}
}

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
	measure()
	requestAnimationFrame(() => measure())
	resizeObserver = new ResizeObserver(() => measure())
	if (rootEl.value)
		resizeObserver.observe(rootEl.value)
	if (textEl.value)
		resizeObserver.observe(textEl.value)
	if (typeof document !== 'undefined' && 'fonts' in document)
		document.fonts.ready.then(() => measure()).catch(() => {})
})

onBeforeUnmount(() => resizeObserver?.disconnect())

watch(() => props.text, () => nextTick(() => measure()))
</script>

<template>
<span ref="root" class="music-marquee" :class="{ 'is-scrolling': scrolling }">
	<span ref="track" class="marquee-track">
		<span ref="text" class="marquee-text">{{ text }}</span>
		<span v-if="scrolling" class="marquee-text" aria-hidden="true">{{ text }}</span>
	</span>
</span>
</template>

<style lang="scss" scoped>
.music-marquee {
	display: block;
	position: relative;
	overflow: hidden;
	max-width: 100%;
	white-space: nowrap;
}

.marquee-track {
	display: inline-flex;
	gap: var(--marquee-gap, 2.5rem);
	max-width: none;
	vertical-align: top;

	.is-scrolling & {
		animation: marquee-scroll var(--marquee-duration, 14s) linear infinite;
	}

	.music-marquee:hover & {
		animation-play-state: paused;
	}
}

.marquee-text {
	display: inline-block;
	flex-shrink: 0;
}

@keyframes marquee-scroll {
	from {
		transform: translateX(0);
	}

	to {
		transform: translateX(calc(-1 * var(--marquee-distance, 100%)));
	}
}

@media (prefers-reduced-motion: reduce) {
	.marquee-track {
		animation: none !important; /* stylelint-disable-line declaration-no-important */
	}
}
</style>
