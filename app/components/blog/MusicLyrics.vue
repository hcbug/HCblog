<script setup lang="ts">
/**
 * 沉浸式歌词舞台：逐字高亮 + 情绪特效 + 弹簧滚动 + 自由滑动。
 *
 * - 逐字填充用「双层背景 + background-clip:text」按当前字时值推进 background-size，
 *   文字本身就是字形蒙版，所以 HDR 填充与原来的字**严格对齐**（不会向下偏移）；
 * - 滚动用 app/utils/spring.ts 的二阶弹簧，换行时带一点拉伸回弹；
 *   用户主动滚动时让出控制权，停手一会儿后自动跟回当前行；
 * - 情绪特效（放大 / 抖动 / 呢喃 / 点题句聚焦 / 唱完消散）由
 *   app/utils/lyric-effects.ts 的标签驱动，可整体关闭；
 * - HDR 只在检测到 HDR 屏幕且开启时生效，浅色主题下改用蓝色 HDR。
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
	/** 小窗/面板里的紧凑排版 */
	compact?: boolean
	/** AI 标出的重点词：[行号][词号] -> vibrato|glow|shimmer|shatter */
	emphasized?: Record<number, Record<number, string>>
}>(), {
	hdr: false,
	effectsEnabled: true,
	translate: true,
	anchor: 0.46,
	compact: false,
	emphasized: undefined,
})

const emit = defineEmits<{
	seek: [time: number]
}>()

const rootEl = useTemplateRef<HTMLDivElement>('root')
const trackEl = useTemplateRef<HTMLDivElement>('track')
const colorMode = useColorMode()
const reducedMotion = usePreferredReducedMotion()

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

const spring = new Spring(0, { stiffness: 120, damping: 21 })
let frame = 0
let lastTime = 0
/** 程序写入 scrollTop 时用于区分「用户滚动」 */
let applying = false
/** 最近一次由弹簧写入的位置：滚动事件异步触发，用它判断是不是外部滚动 */
let lastApplied = 0
/** 用户手动滚动后让出控制权的时间戳 */
let manualUntil = 0
let manualTimer: ReturnType<typeof setTimeout> | undefined
let burstTimer: ReturnType<typeof setTimeout> | undefined

function lineEl(index: number): HTMLElement | null {
	return trackEl.value?.querySelector<HTMLElement>(`.lyric-line[data-line="${index}"]`) ?? null
}

function updatePadding() {
	const root = rootEl.value
	const track = trackEl.value
	if (!root || !track)
		return
	track.style.paddingBlock = `${root.clientHeight * props.anchor}px ${root.clientHeight * (1 - props.anchor)}px`
}

function computeTarget(): number {
	const root = rootEl.value
	if (!root || !props.lines.length)
		return 0
	const index = Math.max(0, Math.min(props.activeIndex, props.lines.length - 1))
	const el = lineEl(index)
	if (!el)
		return 0
	return Math.max(0, el.offsetTop - root.clientHeight * props.anchor + el.offsetHeight / 2)
}

function applyFrame(now: number) {
	frame = requestAnimationFrame(applyFrame)
	const root = rootEl.value
	if (!root)
		return
	if (now < manualUntil) {
		lastTime = 0
		return
	}
	const dt = lastTime ? (now - lastTime) / 1000 : 1 / 60
	lastTime = now
	const moving = spring.step(dt)
	applying = true
	root.scrollTop = spring.value
	lastApplied = root.scrollTop
	applying = false
	if (!moving) {
		cancelAnimationFrame(frame)
		frame = 0
		lastTime = 0
	}
}

function follow(instant = false) {
	updatePadding()
	const target = computeTarget()
	spring.setTarget(target)
	if (instant || reducedMotion.value === 'reduce') {
		spring.snap(target)
		const root = rootEl.value
		if (root) {
			applying = true
			root.scrollTop = target
			lastApplied = root.scrollTop
			applying = false
		}
		return
	}
	if (!frame) {
		lastTime = 0
		frame = requestAnimationFrame(applyFrame)
	}
}

/** 用户开始自己滑动：暂停自动跟随，过一会儿再跟回当前行 */
function releaseFollow() {
	manualUntil = performance.now() + 2600
	clearTimeout(manualTimer)
	manualTimer = setTimeout(() => {
		manualUntil = 0
		follow()
	}, 2680)
}

function onTouchMove() {
	releaseFollow()
}

/** 只有「滚动位置和弹簧目标对不上」才算用户滚动，避免程序滚动被误判 */
function onScroll() {
	if (applying)
		return
	const root = rootEl.value
	if (!root)
		return
	// 小于一行的位移多半是程序滚动触发的滚动事件，不算用户操作
	if (Math.abs(root.scrollTop - lastApplied) <= 6)
		return
	spring.snap(root.scrollTop)
	releaseFollow()
}

watch(() => props.activeIndex, (index, previous) => {
	clearTimeout(manualTimer)
	if (performance.now() >= manualUntil) {
		manualUntil = 0
		follow()
	}
	if (index < 0)
		return
	// 上一行唱完后的「消散」：放在下一行刚开始时播放，此时旧行还在视野里
	if (previous >= 0 && props.effectsEnabled && props.effects[previous]?.dissolve) {
		burstIndex.value = previous
		clearTimeout(burstTimer)
		burstTimer = setTimeout(() => {
			if (burstIndex.value === previous)
				burstIndex.value = -1
		}, 900)
	}
})

watch(() => props.lines, () => {
	manualUntil = 0
	const root = rootEl.value
	if (root) {
		spring.snap(0)
		applying = true
		root.scrollTop = 0
		applying = false
	}
	retargetAfterLines()
}, { flush: 'post' })

function retargetAfterLines() {
	if (props.lines.length)
		nextTick(() => follow(true))
}

function onLineClick(time: number) {
	manualUntil = 0
	emit('seek', time)
	nextTick(() => follow())
}

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
	hdrSupported.value = isHdrDisplay()
	follow(true)
	resizeObserver = new ResizeObserver(() => follow(true))
	if (rootEl.value)
		resizeObserver.observe(rootEl.value)
	if (typeof window !== 'undefined' && 'fonts' in document)
		document.fonts.ready.then(() => follow(true)).catch(() => {})
	useEventListener(rootEl.value, 'wheel', releaseFollow, { passive: true })
	useEventListener(rootEl.value, 'touchstart', releaseFollow, { passive: true })
	useEventListener(rootEl.value, 'touchmove', onTouchMove, { passive: true })
	useEventListener(rootEl.value, 'scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
	resizeObserver?.disconnect()
	clearTimeout(manualTimer)
	clearTimeout(burstTimer)
	if (frame)
		cancelAnimationFrame(frame)
})
</script>

<template>
<div
	ref="root"
	class="music-lyrics scrollbar-hidden"
	:class="{
		'hdr-on': hdrActive,
		'effects-on': effectsEnabled,
		'has-spot': spotActive,
		'is-compact': compact,
	}"
	:style="hdrStyle"
	role="group"
	aria-label="歌词，点击某一行可跳转到对应时间"
>
	<div ref="track" class="lyric-track">
		<p
			v-for="(line, index) in lines"
			:key="`${line.time}-${index}`"
			class="lyric-line"
			:class="[
				`is-${effects[index]?.kind ?? 'normal'}`,
				line.singer ? `align-${line.singer.align}` : '',
				{
					'active': index === activeIndex,
					'past': index < activeIndex,
					'burst': index === burstIndex,
					'is-bg': line.background,
				},
			]"
			:style="line.singer ? { '--singer-color': line.singer.color } : undefined"
			:data-line="index"
			:title="`跳转到 ${formatMusicTime(line.time)}`"
			@click="onLineClick(line.time)"
		>
			<span v-if="line.singer?.name && index === activeIndex" class="singer-chip">
				<i aria-hidden="true" />
				{{ line.singer.name }}
			</span>
			<span class="lyric-text">
				<template v-if="line.words.length">
					<span
						v-for="(word, wi) in line.words"
						:key="wi"
						class="lyric-word"
						:class="[
							{
								sung: index < activeIndex || (index === activeIndex && wi < wordIndex),
								current: index === activeIndex && wi === wordIndex,
							},
							emphasized?.[index]?.[wi] ? `word-em-${emphasized[index][wi]}` : '',
						]"
						:style="{ '--word-dur': `${Math.max(0.12, word.dur)}s` }"
					>{{ word.text }}</span>
				</template>
				<template v-else>{{ line.text }}</template>
			</span>
			<span v-if="line.roma" class="lyric-roma">{{ line.roma }}</span>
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
	--word-base: var(--c-text-2);

	position: relative;
	opacity: var(--line-opacity);
	margin: 0.2em 0;
	padding: 0.28em 0.6em 0.28em 1em;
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
		color 0.3s ease;
	cursor: pointer;

	// 行首的彩色小竖条：按情绪换色，唱到时拉长
	&::before {
		content: "";
		position: absolute;
		opacity: var(--line-bar-opacity, 0.26);
		inset-block: 0.3em;
		inset-inline-start: 0.28em;
		width: 3px;
		border-radius: 2px;
		background: linear-gradient(to bottom, var(--line-accent, var(--singer-color, var(--c-primary))), transparent);
		transform: scaleY(0.72);
		transform-origin: top center;
		transition: opacity 0.3s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
	}

	&:hover {
		opacity: 0.85;
	}

	// 对唱右对齐：竖条翻到行尾，文本右对齐
	&.align-right {
		padding-inline: 0.6em 1em;
		text-align: end;

		&::before {
			inset-inline: auto 0.28em;
		}
	}

	&.align-center {
		padding-inline: 1em;
		text-align: center;

		&::before {
			display: none;
		}
	}

	// 背景人声：小字、更淡，跟随所属主唱行
	&.is-bg {
		--line-opacity: 0.3;
		--line-bar-opacity: 0.12;

		font-size: 0.78em;
		line-height: 1.4;

		&.active {
			--line-opacity: 0.72;

			font-weight: 500;
		}
	}

	// 歌手名胶囊：跟随当前在唱行
	.singer-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35em;
		position: absolute;
		inset-inline-start: 0.9em;
		top: -1.05em;
		padding: 0.12em 0.6em;
		border: 1px solid var(--c-border);
		border-radius: 1em;
		background: var(--ld-bg-blur);
		backdrop-filter: blur(0.4rem);
		font-size: 0.68em;
		font-weight: 500;
		white-space: nowrap;
		color: var(--c-text-2);
		animation: singer-chip-in 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
		pointer-events: none;

		i {
			width: 0.5em;
			height: 0.5em;
			border-radius: 50%;
			box-shadow: 0 0 0.4em var(--singer-color, var(--c-primary));
			background-color: var(--singer-color, var(--c-primary));
		}
	}

	&.active {
		--line-scale: 1.045;
		--line-opacity: 1;
		--line-bar-opacity: 0.95;
		--word-base: var(--c-text-1);

		font-weight: 600;
		color: var(--c-text);

		&::before {
			transform: scaleY(1);
		}
	}

	&.past {
		--line-opacity: 0.2;
		--line-bar-opacity: 0.1;
	}

	.lyric-text {
		position: relative;
	}

	// 逐字：用双层背景做卡拉OK填充，字形本身就是蒙版，HDR 层与文字完全对齐
	.lyric-word {
		position: relative;
		transition: color 0.24s ease;

		&.sung {
			color: var(--c-primary);
		}

		&.current {
			/* stylelint-disable-next-line property-no-vendor-prefix */
			-webkit-background-clip: text;
			background-clip: text;
			background-image:
				linear-gradient(var(--c-primary), var(--c-primary)),
				linear-gradient(var(--word-base), var(--word-base));
			background-repeat: no-repeat;
			background-size: 0% 100%, 100% 100%;
			color: transparent;
			animation: lyric-word-fill var(--word-dur, 0.3s) linear forwards;
			-webkit-text-fill-color: transparent;
		}
	}

	.lyric-roma {
		display: block;
		opacity: 0.72;
		margin-top: 0.06em;
		font-family: var(--font-monospace, ui-monospace, monospace);
		font-size: 0.6em;
		letter-spacing: 0.08em;
		line-height: 1.45;
		color: var(--c-text-3);
		transition: color 0.3s, opacity 0.3s;
	}

	&.active .lyric-roma {
		opacity: 0.92;
	}

	// AI 重点词动效
	.lyric-word.word-em-glow {
		text-shadow: 0 0 0.55em var(--c-primary), 0 0 1.1em var(--c-primary-soft);
	}

	.lyric-word.word-em-vibrato {
		animation: word-vibrato 0.16s ease-in-out infinite alternate;
	}

	.lyric-word.word-em-shimmer {
		text-shadow: 0 0 0.5em var(--c-primary-soft), 0 0 1em var(--c-primary-soft);
		animation: word-shimmer 1.5s ease-in-out infinite;
	}

	.lyric-word.word-em-shatter.sung {
		animation: word-shatter 0.5s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.lyric-trans {
		display: block;
		margin-top: 0.1em;
		font-size: 0.72em;
		line-height: 1.5;
		color: var(--c-text-3);
		transition: color 0.3s;
	}
}

// ---------- 情绪特效 ----------

.effects-on {
	.lyric-line.is-whisper {
		--line-scale: 0.96;
		--line-opacity: 0.2;
		--line-accent: var(--c-text-3);

		font-size: 0.96em;

		&.active {
			--line-scale: 1;
			--line-opacity: 0.86;

			font-weight: 500;
			color: var(--c-text-1);
		}
	}

	.lyric-line.is-emphasis {
		--line-accent: var(--c-accent, #7FD7FF);
	}

	.lyric-line.is-emphasis.active {
		--line-scale: 1.09;

		animation: lyric-emphasis 0.45s ease-in-out 2;
	}

	.lyric-line.is-spot {
		--line-opacity: 0.38;
		--line-accent: var(--c-primary);

		&.active {
			--line-scale: 1.14;
			--line-opacity: 1;

			letter-spacing: 0.02em;
			text-shadow: 0 0 0.55em var(--c-primary-soft), 0 0 1.3em var(--c-primary-soft);
		}
	}

	// 点题句出现时，其它歌词退后（变暗 + 轻微虚化）
	&.has-spot .lyric-line:not(.active) {
		--line-opacity: 0.14;

		transform: scale(0.96);
		filter: blur(0.8px);
	}

	// 唱完消散：下一行开始时旧行还在视野里，能看到它碎开淡出
	.lyric-line.burst {
		animation: lyric-burst 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards;
	}
}

// ---------- HDR 歌词 ----------

.hdr-on {
	.lyric-word.current {
		background-image:
			var(--hdr-fill),
			linear-gradient(var(--word-base), var(--word-base));
	}

	.lyric-line.is-whisper .lyric-word.current {
		background-image:
			var(--hdr-whisper),
			linear-gradient(var(--word-base), var(--word-base));
	}

	.lyric-line.is-spot {
		.lyric-word.sung,
		.lyric-word.current {
			/* stylelint-disable-next-line property-no-vendor-prefix */
			-webkit-background-clip: text;
			background-clip: text;
			background-image:
				var(--hdr-spot),
				linear-gradient(var(--word-base), var(--word-base));
			background-repeat: no-repeat;
			background-size: 100% 100%, 100% 100%;
			color: transparent;
			-webkit-text-fill-color: transparent;
		}
	}
}

// ---------- 小窗紧凑排版 ----------

.music-lyrics.is-compact {
	mask-image: linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent);

	.lyric-line {
		margin: 0.12em 0;
		padding: 0.2em 0.4em 0.2em 0.85em;
		font-size: 0.94em;
		line-height: 1.45;

		&::before {
			inset-inline-start: 0.24em;
			width: 2px;
		}
	}

	.lyric-roma {
		font-size: 0.56em;
		letter-spacing: 0.05em;
	}

	.singer-chip {
		top: -0.95em;
		font-size: 0.62em;
	}

	.lyric-line.is-bg {
		font-size: 0.7em;
	}

	.lyric-line.is-spot.active {
		--line-scale: 1.07;
	}

	.lyric-trans {
		font-size: 0.66em;
	}
}

@keyframes singer-chip-in {
	from {
		opacity: 0;
		transform: translateY(0.3em);
	}

	to {
		opacity: 1;
		transform: translateY(0);
	}
}

@keyframes word-vibrato {
	from {
		transform: translateY(0.04em);
	}

	to {
		transform: translateY(-0.05em);
	}
}

@keyframes word-shimmer {
	0%, 100% {
		opacity: 0.9;
		filter: brightness(1);
	}

	50% {
		opacity: 1;
		filter: brightness(1.35);
	}
}

@keyframes word-shatter {
	0% {
		opacity: 1;
		transform: scale(1);
	}

	40% {
		opacity: 0.9;
		transform: scale(1.12);
	}

	100% {
		opacity: 0.5;
		transform: scale(0.96);
	}
}

@keyframes lyric-word-fill {
	from {
		background-size: 0% 100%, 100% 100%;
	}

	to {
		background-size: 100% 100%, 100% 100%;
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
		transform: scale(var(--line-scale)) translateY(0);
	}

	30% {
		opacity: 0.92;
		transform: scale(1.05) translateY(-0.06em);
	}

	100% {
		opacity: 0.05;
		transform: scale(0.92) translateY(0.16em);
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

	.lyric-word.current {
		background-size: 100% 100%, 100% 100%;
		animation: none;
	}
}
</style>
