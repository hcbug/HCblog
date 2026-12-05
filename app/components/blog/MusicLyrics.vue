<script setup lang="ts">
/**
 * 沉浸式歌词舞台：逐字高亮 + 情绪特效 + 弹簧滚动。
 *
 * - 逐字填充用 CSS 动画按当前字时值推 clip-path，天然 60fps，不用逐帧改 DOM；
 * - 弹簧滚动用 app/utils/spring.ts，换行时带一点「拉伸—回弹」；
 * - HDR 只在检测到 HDR 屏幕且用户开启时生效，浅色主题下改用蓝色 HDR，
 *   避免白色 HDR 在 SDR 环境里白字白底看不见；
 * - 特效（放大/抖动/变暗/点题句聚焦）由 app/utils/lyric-effects.ts 的标签驱动。
 */
import type { LrcLine } from '~/utils/lyric'
import type { LyricEffect } from '~/utils/lyric-effects'
import { formatMusicTime } from '~/stores/music'
import { Spring } from '~/utils/spring'

const props = withDefaults(defineProps<{
	lines: LrcLine[]
	effects: LyricEffect[]
	activeIndex: number
	wordIndex: number
	/** 是否启用 HDR 歌词 */
	hdr?: boolean
	/** 是否启用情绪特效 */
	effectsEnabled?: boolean
	/** 是否显示翻译 */
	translate?: boolean
	/** 当前行停在容器的纵向比例 */
	anchor?: number
}>(), {
	hdr: false,
	effectsEnabled: true,
	translate: true,
	anchor: 0.46,
})

const emit = defineEmits<{
	seek: [time: number]
}>()

const rootEl = useTemplateRef<HTMLDivElement>('root')
const trackEl = useTemplateRef<HTMLDivElement>('track')
const colorMode = useColorMode()

const burstIndex = ref(-1)
const hdrSupported = ref(false)

const activeEffect = computed(() => props.effects[props.activeIndex])
const spotActive = computed(() => props.effectsEnabled && activeEffect.value?.kind === 'spot')
const isDark = computed(() => colorMode.value === 'dark')
const hdrActive = computed(() => props.hdr && hdrSupported.value)

const hdrStyle = computed(() => {
	if (!hdrActive.value)
		return {}
	const spotColor = isDark.value ? '#ffffff' : '#4d8bff'
	return {
		'--hdr-fill': `url("${hdrPngDataUrl({ nits: 812, color: '#6aa4ff' })}")`,
		'--hdr-spot': `url("${hdrPngDataUrl({ nits: 4060, color: spotColor })}")`,
		'--hdr-whisper': `url("${hdrPngDataUrl({ nits: 507, color: '#6aa4ff' })}")`,
	}
})

// ---------- 弹簧滚动 ----------

const reduceMotion = typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const spring = new Spring(0, { stiffness: 118, damping: 21 })
let frame = 0
let lastTime = 0
let userHeldUntil = 0

function lineEl(index: number): HTMLElement | null {
	return trackEl.value?.querySelector<HTMLElement>(`.lyric-line[data-line="${index}"]`) ?? null
}

function computeTarget(): number {
	const root = rootEl.value
	const track = trackEl.value
	if (!root || !track)
		return 0
	const index = Math.max(0, Math.min(props.activeIndex, props.lines.length - 1))
	const el = lineEl(index)
	if (!el)
		return 0
	return Math.max(0, el.offsetTop - root.clientHeight * props.anchor + el.offsetHeight / 2)
}

function updatePadding() {
	const root = rootEl.value
	const track = trackEl.value
	if (!root || !track)
		return
	track.style.paddingBlock = `${root.clientHeight * props.anchor}px ${root.clientHeight * (1 - props.anchor)}px`
}

function applyFrame(now: number) {
	frame = requestAnimationFrame(applyFrame)
	const root = rootEl.value
	if (!root)
		return
	const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60
	lastTime = now
	// 用户手动浏览歌词时让出控制权
	if (now < userHeldUntil)
		return
	const moving = spring.step(dt)
	root.scrollTop = spring.value
	if (!moving) {
		cancelAnimationFrame(frame)
		frame = 0
		lastTime = 0
	}
}

function retarget(instant = false) {
	updatePadding()
	const target = computeTarget()
	spring.setTarget(target)
	if (instant || reduceMotion) {
		spring.snap(target)
		if (rootEl.value)
			rootEl.value.scrollTop = target
		return
	}
	if (!frame) {
		lastTime = 0
		frame = requestAnimationFrame(applyFrame)
	}
}

function holdForUsers() {
	userHeldUntil = performance.now() + 2200
}

watch(() => props.activeIndex, (index, previous) => {
	retarget()
	if (index < 0)
		return
	// 上一行唱完后的「消散」：只对允许消散的情绪行播放
	if (previous >= 0 && props.effectsEnabled && props.effects[previous]?.dissolve) {
		burstIndex.value = previous
		setTimeout(() => {
			if (burstIndex.value === previous)
				burstIndex.value = -1
		}, 720)
	}
})

watch(() => props.lines, () => {
	// 歌词换页后重新测量
	if (props.lines.length)
		retarget(true)
}, { flush: 'post' })

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
	hdrSupported.value = isHdrDisplay()
	retarget(true)
	resizeObserver = new ResizeObserver(() => retarget(true))
	if (rootEl.value)
		resizeObserver.observe(rootEl.value)
	if (typeof window !== 'undefined' && 'fonts' in document)
		document.fonts.ready.then(() => retarget(true))
	useEventListener(rootEl.value, 'wheel', holdForUsers, { passive: true })
	useEventListener(rootEl.value, 'touchstart', holdForUsers, { passive: true })
	useEventListener(rootEl.value, 'pointerdown', holdForUsers, { passive: true })
})

onBeforeUnmount(() => {
	resizeObserver?.disconnect()
	if (frame)
		cancelAnimationFrame(frame)
})
</script>

<template>
<div
	ref="root"
	class="music-lyrics scrollbar-hidden"
	:class="{ 'hdr-on': hdrActive, 'effects-on': effectsEnabled, 'has-spot': spotActive }"
	:style="hdrStyle"
>
	<div ref="track" class="lyric-track">
		<p
			v-for="(line, index) in lines"
			:key="`${line.time}-${index}`"
			class="lyric-line"
			:class="[
				`is-${effects[index]?.kind ?? 'normal'}`,
				{
					active: index === activeIndex,
					past: index < activeIndex,
					burst: index === burstIndex,
				},
			]"
			:data-line="index"
			:title="`跳转到 ${formatMusicTime(line.time)}`"
			@click="emit('seek', line.time)"
		>
			<span class="lyric-text">
				<template v-if="line.words.length">
					<span
						v-for="(word, wi) in line.words"
						:key="wi"
						class="lyric-word"
						:class="{
							sung: index < activeIndex || (index === activeIndex && wi < wordIndex),
							current: index === activeIndex && wi === wordIndex,
						}"
						:data-text="word.text"
						:style="{ '--word-dur': `${Math.max(0.12, word.dur)}s` }"
					>{{ word.text }}</span>
				</template>
				<template v-else>{{ line.text }}</template>
			</span>
			<span v-if="translate && line.trans" class="lyric-trans">{{ line.trans }}</span>
		</p>
	</div>
</div>
</template>

<style lang="scss" scoped>
.music-lyrics {
	position: relative;
	overflow: hidden auto;
	height: 100%;
	mask-image: linear-gradient(to bottom, transparent, #000 10%, #000 90%, transparent);
	overscroll-behavior: contain;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}
}

.lyric-track {
	padding-block: 10rem;
}

.lyric-line {
	--line-scale: 1;
	--line-opacity: 0.34;

	opacity: var(--line-opacity);
	margin: 0.2em 0;
	padding: 0.28em 0.6em;
	border-radius: 0.7em;
	font-size: 1.06em;
	line-height: 1.5;
	text-wrap: balance;
	color: var(--c-text-2);
	transform: scale(var(--line-scale));
	transform-origin: left center;
	transition:
		opacity 0.35s ease,
		transform 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		color 0.3s ease,
		filter 0.35s ease;
	cursor: pointer;

	&:hover {
		opacity: 0.85;
	}

	.lyric-text {
		position: relative;
	}

	.lyric-word {
		position: relative;
		transition: color 0.24s ease;

		// 唱过的字：主色
		&.sung {
			color: var(--c-primary);
		}
	}

	// 正在唱的字：用伪元素按字时值动画填充，避免逐帧改 DOM
	.lyric-word.current {
		color: var(--c-text-1);

		&::after {
			content: attr(data-text);
			position: absolute;
			overflow: hidden;
			inset: 0;
			clip-path: inset(0 100% 0 0);
			white-space: pre;
			color: var(--c-primary);
			animation: lyric-word-fill var(--word-dur, 0.3s) linear forwards;
			pointer-events: none;
		}
	}

	.lyric-trans {
		display: block;
		margin-top: 0.1em;
		font-size: 0.72em;
		line-height: 1.5;
		color: var(--c-text-3);
		transition: color 0.3s;
	}

	// ---------- 情绪特效 ----------

	&.active {
		--line-scale: 1.055;
		--line-opacity: 1;

		font-weight: 600;
		color: var(--c-text);
	}

	&.past {
		--line-opacity: 0.2;
	}

	&.is-whisper {
		--line-opacity: 0.22;

		font-size: 0.95em;

		&.active {
			--line-opacity: 0.7;
			--line-scale: 0.985;

			font-weight: 400;
		}
	}

	&.is-emphasis.active {
		--line-scale: 1.075;

		animation: lyric-emphasis 0.42s ease-in-out 2;
	}

	&.is-spot {
		--line-opacity: 0.42;

		&.active {
			--line-scale: 1.12;
			--line-opacity: 1;

			letter-spacing: 0.02em;
			color: var(--c-text);
		}
	}

	&.burst {
		animation: lyric-burst 0.7s cubic-bezier(0.22, 1, 0.36, 1) forwards;
	}
}

.effects-on .lyric-line.is-spot.active {
	text-shadow: 0 0 0.5em var(--c-primary-soft), 0 0 1.2em var(--c-primary-soft);
}

// 点题句出现时，其余歌词退后（变暗 + 轻微模糊）
.effects-on.has-spot .lyric-line:not(.active) {
	--line-opacity: 0.16;

	transform: scale(0.96);
	filter: blur(0.7px);
}

// ---------- HDR 歌词 ----------

.hdr-on {
	.lyric-word.current::after {
		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-background-clip: text;
		background-clip: text;
		background-image: var(--hdr-fill);
		background-repeat: repeat;
		color: transparent;
		-webkit-text-fill-color: transparent;
	}

	.lyric-line.is-whisper .lyric-word.current::after {
		background-image: var(--hdr-whisper);
	}

	.lyric-line.is-spot {
		.lyric-word.sung,
		.lyric-word.current::after {
			/* stylelint-disable-next-line property-no-vendor-prefix */
			-webkit-background-clip: text;
			background-clip: text;
			background-image: var(--hdr-spot);
			background-repeat: repeat;
			color: transparent;
			-webkit-text-fill-color: transparent;
		}
	}
}

@keyframes lyric-word-fill {
	from {
		clip-path: inset(0 100% 0 0);
	}

	to {
		clip-path: inset(0 0 0 0);
	}
}

@keyframes lyric-emphasis {
	0%, 100% {
		transform: scale(var(--line-scale)) translateX(0);
	}

	20% {
		transform: scale(var(--line-scale)) translateX(-0.06em) rotate(-0.4deg);
	}

	55% {
		transform: scale(var(--line-scale)) translateX(0.05em) rotate(0.35deg);
	}

	80% {
		transform: scale(var(--line-scale)) translateX(-0.03em);
	}
}

@keyframes lyric-burst {
	0% {
		opacity: 1;
		filter: blur(0);
	}

	35% {
		opacity: 0.9;
		transform: scale(1.03) translateY(-0.04em);
		filter: blur(0.4px);
	}

	100% {
		opacity: 0.12;
		transform: scale(0.94) translateY(0.06em);
		filter: blur(1.4px);
	}
}

@media (prefers-reduced-motion: reduce) {
	.lyric-line {
		transition: opacity 0.2s;

		&.is-emphasis.active,
		&.burst {
			animation: none;
		}
	}

	.lyric-word.current::after {
		clip-path: inset(0 0 0 0);
		animation: none;
	}
}
</style>
