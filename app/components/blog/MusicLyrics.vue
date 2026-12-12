<script setup lang="ts">
/**
 * 沉浸式歌词舞台：逐字高亮 + 13 种情绪演出 + 弹簧滚动 + 自由滑动。
 *
 * - 逐字填充用「双层背景 + background-clip:text」按当前字时值推进 background-size，
 *   文字本身就是字形蒙版，所以 HDR 填充与原来的字严格对齐（不会向下偏移）；
 * - 滚动用 app/utils/spring.ts 的二阶弹簧，换行时带一点拉伸回弹；
 *   用户主动滚动时让出控制权（此时取消虚化方便看清），停手一会儿后自动跟回当前行；
 * - 行级演出（放大/心跳/波浪/颤音/呐喊/柔光/流光/由虚到实/消散/破碎/约定/聚光灯）
 *   与词级演出（心碎成片、光带扫过、下划线……）由 app/utils/lyric-effects.ts 的
 *   规则产出，AI（/api/lyric-ai）在此基础上二次挑选；可整体关闭；
 * - 唱完的「消散 / 破碎」用持续状态而不是一次性动画，避免旧行闪一下又变回原样；
 * - HDR 只在检测到 HDR 屏幕且开启时生效，浅色主题下改用蓝色 HDR。
 */
import type { LrcLine } from '~/utils/lyric'
import type { LyricEffect, WordEffects } from '~/utils/lyric-effects'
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
	/** 重点词：[行号][词号] -> 特效名 */
	emphasized?: WordEffects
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

const music = useMusicStore()
const { countdown, currentSec, duration, introGuide, outroComment, settings } = storeToRefs(music)

const rootEl = useTemplateRef<HTMLDivElement>('root')
const trackEl = useTemplateRef<HTMLDivElement>('track')
const colorMode = useColorMode()
const reducedMotion = usePreferredReducedMotion()

const hdrSupported = ref(false)
/** 用户正在自己滑动：这段时间不虚化，方便逐句看清 */
const freeScroll = ref(false)

const activeEffect = computed(() => props.effects[props.activeIndex])
const spotActive = computed(() => props.effectsEnabled && activeEffect.value?.kind === 'spot')
const isDark = computed(() => colorMode.value === 'dark')
const hdrActive = computed(() => props.hdr && hdrSupported.value)
/** 注音开关：关掉后整行罗马音/拼音都不显示 */
const phoneticOn = computed(() => settings.value.phonetic)
const serifOn = computed(() => settings.value.serif)

/** 合唱：主唱行被唱到时，跟随它的背景人声行一起亮起来（像一段叠唱） */
const coActive = computed(() => {
	const result = new Set<number>()
	const index = props.activeIndex
	const line = props.lines[index]
	if (!line || !props.effectsEnabled)
		return result
	const ownerTime = line.bgOwnerTime ?? line.time
	props.lines.forEach((item, i) => {
		if (i === index)
			return
		// 同步重叠的合唱行（TTML 里 group/多 agent 会有相同起点的多行）
		if (Math.abs(item.time - line.time) < 0.08)
			result.add(i)
		else if (item.background && (item.bgOwnerTime === ownerTime || item.bgOwnerTime === line.time))
			result.add(i)
		else if (line.singer?.isGroup && item.singer?.isGroup && Math.abs(item.time - line.time) < 0.5)
			result.add(i)
	})
	return result
})

/** 合唱时只给「不同声部」的从行加名字，避免同一歌手重复出现 */
function showChip(index: number, line: LrcLine): boolean {
	if (!line.singer?.name)
		return false
	if (index === props.activeIndex)
		return true
	if (!coActive.value.has(index))
		return false
	return line.singer.name !== props.lines[props.activeIndex]?.singer?.name
}

/** 注音行：优先显示自动生成的拼音，其次 TTML / 网易云的罗马音 */
function pronounceOf(line: LrcLine): string {
	return line.pron ?? line.roma ?? ''
}

/** 注音也做和歌词同步的卡拉OK渐变（按当前行进度扫过整行注音） */
function karaokePercent(index: number): string {
	if (index !== props.activeIndex)
		return '0%'
	const line = props.lines[index]
	if (!line || !line.words.length)
		return '0%'
	const first = line.words[0]!.start
	const last = line.words[line.words.length - 1]!
	const end = Math.max(first + 0.2, last.start + last.dur)
	const ratio = (currentSec.value - first) / (end - first)
	return `${Math.min(100, Math.max(0, ratio * 100)).toFixed(1)}%`
}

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

// 前奏导语与尾奏热评：AI 写的一句短句，只在对应段落出现
const firstLineTime = computed(() => props.lines[0]?.time ?? 0)
const introVisible = computed(() => !props.compact
	&& !!introGuide.value
	&& props.lines.length > 0
	&& props.activeIndex < 0
	&& currentSec.value > 0.6
	&& currentSec.value < firstLineTime.value)
const outroVisible = computed(() => !props.compact
	&& !!outroComment.value
	&& props.lines.length > 0
	&& duration.value > 10
	&& currentSec.value > duration.value - 12)
/** 前奏还没开口：三点倒计时浮在歌词中央 */
const introDots = computed(() => !props.compact && props.activeIndex < 0 && countdown.value.active)
/** 正在唱：三点倒计时跟在当前行文字后面 */
const inlineDots = computed(() => countdown.value.active && props.activeIndex >= 0)

function emphasisClass(lineIndex: number, wordIndex: number): string {
	if (!props.effectsEnabled)
		return ''
	const effect = props.emphasized?.[lineIndex]?.[wordIndex]
	return effect ? `word-fx-${effect}` : ''
}

/** 长音词：唱到它时先亮，拖到一半开始颤 */
function isLongWord(lineIndex: number, wordIndex: number, dur: number): boolean {
	return lineIndex === props.activeIndex && wordIndex === props.wordIndex && dur >= 0.7
}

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

/** 用户开始自己滑动：暂停自动跟随并取消虚化，过一会儿再跟回当前行 */
function releaseFollow() {
	freeScroll.value = true
	manualUntil = performance.now() + 3000
	clearTimeout(manualTimer)
	manualTimer = setTimeout(() => {
		manualUntil = 0
		freeScroll.value = false
		follow()
	}, 3080)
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
	if (Math.abs(root.scrollTop - lastApplied) <= 6)
		return
	spring.snap(root.scrollTop)
	releaseFollow()
}

watch(() => props.activeIndex, () => {
	clearTimeout(manualTimer)
	if (performance.now() >= manualUntil) {
		manualUntil = 0
		freeScroll.value = false
		follow()
	}
})

watch(() => props.lines, () => {
	manualUntil = 0
	freeScroll.value = false
	const root = rootEl.value
	if (root) {
		spring.snap(0)
		applying = true
		root.scrollTop = 0
		applying = false
	}
	retargetAfterLines()
}, { flush: 'post' })

// 翻译 / 注音 / 字体开关会改变每行高度：立刻重新锁定当前句，别让正在唱的那行跑位
watch(
	[() => props.translate, () => props.effectsEnabled, () => settings.value.phonetic, () => settings.value.serif],
	() => nextTick(() => follow(true)),
)

function retargetAfterLines() {
	if (props.lines.length)
		nextTick(() => follow(true))
}

function onLineClick(time: number) {
	manualUntil = 0
	freeScroll.value = false
	emit('seek', time)
	nextTick(() => follow())
}

let resizeObserver: ResizeObserver | undefined
let trackResizeObserver: ResizeObserver | undefined

onMounted(() => {
	hdrSupported.value = isHdrDisplay()
	follow(true)
	resizeObserver = new ResizeObserver(() => follow(true))
	if (rootEl.value)
		resizeObserver.observe(rootEl.value)
	// 翻译 / 注音 / 字体开关会改变歌词总高度，重新把当前句锁回锚点
	trackResizeObserver = new ResizeObserver(() => {
		if (performance.now() >= manualUntil)
			follow(true)
	})
	if (trackEl.value)
		trackResizeObserver.observe(trackEl.value)
	if (typeof window !== 'undefined' && 'fonts' in document)
		document.fonts.ready.then(() => follow(true)).catch(() => {})
	useEventListener(rootEl.value, 'wheel', releaseFollow, { passive: true })
	useEventListener(rootEl.value, 'touchstart', releaseFollow, { passive: true })
	useEventListener(rootEl.value, 'touchmove', onTouchMove, { passive: true })
	useEventListener(rootEl.value, 'scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
	resizeObserver?.disconnect()
	trackResizeObserver?.disconnect()
	clearTimeout(manualTimer)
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
		'is-free-scroll': freeScroll,
		'is-serif': serifOn,
	}"
	:style="{ ...hdrStyle, '--anchor': `${anchor * 100}%` }"
	role="group"
	aria-label="歌词，点击某一行可跳转到对应时间"
>
	<div ref="track" class="lyric-track">
		<p
			v-for="(line, index) in lines"
			:key="`${line.time}-${index}`"
			class="lyric-line"
			:class="[
				`fx-${effects[index]?.kind ?? 'normal'}`,
				line.singer ? `align-${line.singer.align}` : '',
				{
					'active': index === activeIndex,
					'past': index < activeIndex,
					'is-bg': line.background,
					'co-active': coActive.has(index),
				},
			]"
			:style="line.singer ? { '--singer-color': line.singer.color } : undefined"
			:data-line="index"
			:title="`跳转到 ${formatMusicTime(line.time)}`"
			@click="onLineClick(line.time)"
		>
			<span v-if="showChip(index, line)" class="singer-chip">
				<i aria-hidden="true" />
				{{ line.singer!.name }}
			</span>
			<span class="lyric-anim">
				<span class="lyric-text">
					<template v-if="line.words.length">
						<span
							v-for="(word, wi) in line.words"
							:key="wi"
							class="lyric-word"
							:class="[
								{
									'sung': index < activeIndex || (index === activeIndex && wi < wordIndex),
									'current': index === activeIndex && wi === wordIndex,
									'is-long': isLongWord(index, wi, word.dur),
								},
								emphasisClass(index, wi),
							]"
							:style="{
								'--word-dur': `${Math.max(0.12, word.dur)}s`,
								'--wi': wi,
								'--tremble-delay': `${Math.min(1.6, word.dur * 0.38)}s`,
							}"
							:data-text="word.text"
						>{{ word.text }}</span>
					</template>
					<template v-else>{{ line.text }}</template>
				</span>
				<span
					v-if="phoneticOn && pronounceOf(line)"
					class="lyric-roma"
					:class="{ 'is-karaoke': index === activeIndex }"
					:style="index === activeIndex ? { '--karaoke': karaokePercent(index) } : undefined"
				>{{ pronounceOf(line) }}</span>
				<span v-if="translate && line.trans" class="lyric-trans">{{ line.trans }}</span>
				<BlogMusicCountdownDots
					v-if="inlineDots && index === activeIndex"
					class="lyric-countdown"
				/>
			</span>
		</p>
	</div>

	<Transition name="lyric-note">
		<p v-if="introVisible" class="lyric-note is-intro">
			{{ introGuide }}
		</p>
	</Transition>
	<Transition name="lyric-note">
		<p v-if="outroVisible" class="lyric-note is-outro">
			{{ outroComment }}
		</p>
	</Transition>
	<Transition name="lyric-note">
		<BlogMusicCountdownDots v-if="introDots" class="lyric-intro-dots" />
	</Transition>
</div>
</template>

<style lang="scss" scoped>
.music-lyrics {
	--fx-sky: #A8C8FF;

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

// 有笔锋的衬线歌词（中文字体优先 Noto Serif SC）
.music-lyrics.is-serif {
	font-family: var(--font-serif, "Noto Serif SC", "Songti SC", serif);
	letter-spacing: 0.015em;
}

.lyric-line {
	--line-scale: 1;
	--line-opacity: 0.34;
	--word-base: var(--c-text-2);

	position: relative;
	opacity: var(--line-opacity);
	margin: 0.36em 0;
	padding: 0.34em 0.6em 0.34em 1em;
	border-radius: 0.7em;
	font-size: 1.06em;
	line-height: 1.55;
	text-wrap: balance;
	color: var(--c-text-2);
	transform: scale(var(--line-scale));
	transform-origin: left center;
	transition:
		opacity 0.45s ease,
		transform 0.65s cubic-bezier(0.22, 1, 0.36, 1),
		filter 0.45s ease,
		color 0.3s ease;
	cursor: pointer;
	filter: blur(1.4px);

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
		opacity: 0.92;
		filter: none;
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

	// 歌手名胶囊：跟随当前在唱行，右对齐时贴到行尾
	.singer-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35em;
		position: absolute;
		inset-block-start: -2.1em;
		inset-inline-start: 0.9em;
		padding: 0.14em 0.6em;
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
		z-index: 2;

		i {
			width: 0.5em;
			height: 0.5em;
			border-radius: 50%;
			box-shadow: 0 0 0.4em var(--singer-color, var(--c-primary));
			background-color: var(--singer-color, var(--c-primary));
		}
	}

	&.align-right .singer-chip {
		inset-inline: auto 0.9em;
	}

	&.align-center .singer-chip {
		inset-inline: 50%;
		translate: -50% 0;
	}

	&.active {
		--line-scale: 1.02;
		--line-opacity: 1;
		--line-bar-opacity: 0.95;
		--word-base: var(--c-text-1);

		font-weight: 600;
		color: var(--c-text);
		filter: none;

		&::before {
			transform: scaleY(1);
		}
	}

	// 唱过的行保持安静；不再有任何缩放/位移，避免「唱完先缩一下又弹回来」
	&.past {
		--line-opacity: 0.2;
		--line-bar-opacity: 0.1;
	}

	// 合唱：主唱行唱到时，跟随它的背景人声一起亮起来，形成叠唱
	&.co-active {
		--line-opacity: 0.88;

		font-weight: 500;
		filter: none;
	}

	.lyric-anim {
		display: inline-block;
		position: relative;
		max-width: 100%;
	}

	.lyric-text {
		position: relative;
	}

	// 逐字：用双层背景做卡拉OK填充，字形本身就是蒙版，HDR 层与文字完全对齐
	.lyric-word {
		display: inline-block;
		position: relative;
		white-space: pre;
		transition: color 0.24s ease, translate 0.3s cubic-bezier(0.22, 1, 0.36, 1);
		translate: 0 0;

		&.sung {
			color: var(--c-primary);
		}

		// 唱到的字微微抬高：卡拉OK 的“亮起 + 顶一下”
		&.current {
			/* stylelint-disable-next-line property-no-vendor-prefix */
			-webkit-background-clip: text;
			background-clip: text;
			background-image:
				linear-gradient(100deg, #FFF 0%, #E8F1FF 34%, var(--c-primary) 82%),
				linear-gradient(var(--word-base), var(--word-base));
			background-repeat: no-repeat;
			background-size: 0% 100%, 100% 100%;
			color: transparent;
			animation: lyric-word-fill var(--word-dur, 0.3s) linear forwards;
			translate: 0 -0.075em;
			-webkit-text-fill-color: transparent;
		}
	}

	.lyric-roma {
		display: block;
		opacity: 0.72;
		margin-top: 0.08em;
		font-family: var(--font-monospace, ui-monospace, monospace);
		font-size: 0.6em;
		letter-spacing: 0.08em;
		line-height: 1.45;
		text-align: inherit;
		color: var(--c-text-3);
		transition: color 0.3s, opacity 0.3s;
	}

	// 注音与歌词共用同一套卡拉OK渐变：进度按当前行扫过整行注音
	&.active .lyric-roma.is-karaoke {
		--karaoke: 0%;

		opacity: 0.95;

		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-background-clip: text;
		background-clip: text;
		background-image: linear-gradient(90deg, var(--c-primary) var(--karaoke), var(--c-text-3) var(--karaoke));
		color: transparent;
		-webkit-text-fill-color: transparent;
	}

	&.active .lyric-roma {
		opacity: 0.92;
	}

	.lyric-trans {
		display: block;
		margin-top: 0.1em;
		font-size: 0.72em;
		line-height: 1.5;
		color: var(--c-text-3);
		transition: color 0.3s;
	}

	// 间奏三点：另起一行，跟在当前句下方，不挤进歌词文字里
	.lyric-countdown {
		display: flex;
		min-height: 1em;
		margin-top: 0.34em;
		padding-inline-start: 0.1em;
		font-size: 0.62em;
		color: var(--c-primary);
	}

	&.align-right .lyric-countdown {
		justify-content: flex-end;
	}

	&.align-center .lyric-countdown {
		justify-content: center;
	}
}

// ---------- 行级演出 ----------

.effects-on {
	.lyric-line.fx-whisper {
		--line-scale: 0.97;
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

	// 副歌宣言：整行放大到峰值再缓缓回落
	.lyric-line.fx-swell .lyric-anim {
		transform-origin: left center;
	}

	.lyric-line.fx-swell.active .lyric-anim {
		animation: fx-swell 2.6s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	// 怦然心跳：双拍
	.lyric-line.fx-heartbeat.active .lyric-anim {
		animation: fx-heartbeat 1.02s ease-in-out infinite;
	}

	// 波浪：每个词依次跳起来
	.lyric-line.fx-wave.active .lyric-word {
		animation: fx-wave 0.62s cubic-bezier(0.34, 1.56, 0.64, 1) calc(var(--wi, 0) * 0.055s) 1 both;
	}

	.lyric-line.fx-wave.active .lyric-word.current {
		animation:
			lyric-word-fill var(--word-dur, 0.3s) linear forwards,
			fx-wave 0.62s cubic-bezier(0.34, 1.56, 0.64, 1) calc(var(--wi, 0) * 0.055s) 1 both;
	}

	// 呐喊：每个字以不同节奏快速细抖
	.lyric-line.fx-shout.active .lyric-word {
		animation: fx-shout 0.17s steps(2, end) calc(var(--wi, 0) * 0.02s) infinite;
	}

	.lyric-line.fx-shout.active .lyric-word.current {
		animation:
			lyric-word-fill var(--word-dur, 0.3s) linear forwards,
			fx-shout 0.17s steps(2, end) calc(var(--wi, 0) * 0.02s) infinite;
	}

	// 句尾长音：先只放大，唱了一会儿整词才开始起伏
	.lyric-line.fx-longtone.active .lyric-anim {
		text-shadow: 0 0 0.9em rgb(168 192 255 / 32%);
	}

	// 温柔回忆：斜体 + 柔光
	.lyric-line.fx-glow .lyric-anim {
		font-style: italic;
	}

	.lyric-line.fx-glow.active .lyric-anim {
		text-shadow:
			0 0 0.9em rgb(150 190 255 / 45%),
			0 0 1.8em rgb(150 190 255 / 22%);
	}

	.lyric-line.fx-glow .lyric-word.sung {
		color: #C7DAFF;
	}

	// 真实的光：一道光带从左到右扫过
	.lyric-line.fx-shimmer.active .lyric-anim::after {
		content: "";
		position: absolute;
		inset: -0.15em -0.35em;
		border-radius: 0.5em;
		background: linear-gradient(105deg, transparent 36%, rgb(255 255 255 / 26%) 50%, transparent 64%);
		background-repeat: no-repeat;
		background-size: 220% 100%;
		animation: fx-shimmer-sweep 2.4s ease-in-out infinite;
		mix-blend-mode: screen;
		pointer-events: none;
	}

	// 看清 / 看不清：由虚到实
	.lyric-line.fx-focus .lyric-anim {
		opacity: 0.45;
		transition: filter 0.75s ease, opacity 0.75s ease;
		filter: blur(0.32em);
	}

	.lyric-line.fx-focus.active .lyric-anim {
		opacity: 1;
		animation: fx-focus-in 1.05s cubic-bezier(0.22, 1, 0.36, 1) both;
		filter: blur(0);
	}

	// 消散：唱完就淡出并留下空白，状态持续（不会闪回来）
	.lyric-line.fx-dissolve.past .lyric-anim {
		animation: fx-line-dissolve 1.9s ease 0.15s forwards;
	}

	// 破碎：唱完的瞬间碎一下再落下
	.lyric-line.fx-shatter.past .lyric-anim {
		animation: fx-line-shatter 1.15s cubic-bezier(0.4, 0, 0.2, 1) forwards;
	}

	// 没能兑现的约定：先画下划线，唱完再散掉
	.lyric-line.fx-promise .lyric-anim::after {
		content: "";
		position: absolute;
		inset-block-end: -0.14em;
		inset-inline: 0;
		height: 0.09em;
		border-radius: 1em;
		background: currentcolor;
		transform: scaleX(0);
		transform-origin: left center;
		transition: transform 1.2s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.lyric-line.fx-promise.active .lyric-anim::after {
		transform: scaleX(1);
	}

	.lyric-line.fx-promise.past .lyric-anim {
		animation: fx-line-dissolve 2.1s ease 1.2s forwards;
	}

	// 全曲点题句：聚光灯
	.lyric-line.fx-spot {
		--line-opacity: 0.38;
		--line-accent: var(--c-primary);

		&.active {
			--line-scale: 1.12;
			--line-opacity: 1;

			letter-spacing: 0.02em;
			text-shadow:
				0 0 0.55em var(--c-primary-soft),
				0 0 1.25em var(--c-primary-soft),
				0 0 2.2em rgb(255 196 120 / 32%);
		}

		&.active::after {
			content: "";
			position: absolute;
			inset: -42% -10%;
			border-radius: 50%;
			background: radial-gradient(56% 56% at 50% 50%, rgb(255 190 122 / 30%), transparent 72%);
			filter: blur(1.5rem);
			pointer-events: none;
			z-index: -1;
		}
	}

	// 点题句出现时，其它歌词退后（变暗 + 轻微虚化）
	&.has-spot .lyric-line:not(.active) {
		--line-opacity: 0.13;

		filter: blur(1.7px);
	}
}

// 手动滑动时：全部歌词都清楚可读（放在行级演出之后，压过聚光灯的压暗）
.music-lyrics.is-free-scroll {
	.lyric-line,
	.lyric-line.past,
	.lyric-line.is-bg,
	.lyric-line.fx-whisper {
		--line-opacity: 0.66;

		filter: none;
	}

	.lyric-line.active {
		--line-opacity: 1;

		filter: none;
	}

	&.has-spot .lyric-line:not(.active) {
		--line-opacity: 0.66;

		filter: none;
	}

	// 手动翻看时把已经「消散/破碎」的句子恢复出来，否则读不到唱过的歌词
	.lyric-line .lyric-anim {
		opacity: 1;
		transform: none;
		animation: none;
		translate: none;
		filter: none;
	}

	.lyric-word.word-fx-dissolve,
	.lyric-word.word-fx-shatter,
	.lyric-word.word-fx-underline {
		opacity: 1;
		animation: none;
		translate: none;
		filter: none;
	}

	.lyric-word.word-fx-shatter::before,
	.lyric-word.word-fx-shatter::after {
		display: none;
	}
}

// ---------- 词级演出 ----------

// 长音词自动颤音：不看 AI，只要这个词的时值够长，唱到一半就开始起伏
.effects-on .lyric-word.is-long.current {
	animation:
		lyric-word-fill var(--word-dur, 0.3s) linear forwards,
		fx-tremble 0.15s ease-in-out var(--tremble-delay, 0.3s) infinite alternate;
}

.lyric-word {
	&.word-fx-glow {
		text-shadow: 0 0 0.7em rgb(160 195 255 / 55%);
		color: #C9DCFF;
	}

	&.word-fx-glow.sung {
		color: #D7E5FF;
	}

	&.word-fx-shimmer:not(.current) {
		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-background-clip: text;
		background-clip: text;
		background-image: linear-gradient(100deg, currentcolor 22%, #FFF 46%, currentcolor 70%);
		background-size: 250% 100%;
		color: transparent;
		animation: fx-word-shimmer 2.4s linear infinite;
		-webkit-text-fill-color: transparent;
	}

	&.word-fx-shimmer.current {
		text-shadow: 0 0 0.9em #CFE4FF;
	}

	&.word-fx-heartbeat {
		animation: fx-heartbeat-word 0.92s ease-in-out infinite;
	}

	&.current.word-fx-heartbeat {
		animation:
			lyric-word-fill var(--word-dur, 0.3s) linear forwards,
			fx-heartbeat-word 0.92s ease-in-out infinite;
	}

	&.word-fx-wave {
		animation: fx-wave 0.62s cubic-bezier(0.34, 1.56, 0.64, 1) 1 both;
	}

	&.current.word-fx-wave {
		animation:
			lyric-word-fill var(--word-dur, 0.3s) linear forwards,
			fx-wave 0.62s cubic-bezier(0.34, 1.56, 0.64, 1) 1 both;
	}

	&.word-fx-shake {
		animation: fx-tremble 0.16s ease-in-out infinite alternate;
	}

	&.current.word-fx-shake {
		animation:
			lyric-word-fill var(--word-dur, 0.3s) linear forwards,
			fx-tremble 0.16s ease-in-out infinite alternate;
	}

	&.word-fx-focus {
		opacity: 0.55;
		transition: filter 0.7s ease, opacity 0.7s ease;
		filter: blur(0.22em);
	}

	&.word-fx-focus.current,
	&.word-fx-focus.sung {
		opacity: 1;
		filter: blur(0);
	}

	&.word-fx-dissolve.sung {
		animation: fx-word-dissolve 1.9s ease 0.15s forwards;
	}

	&.word-fx-underline {
		position: relative;
	}

	&.word-fx-underline::after {
		content: "";
		position: absolute;
		inset-block-end: -0.05em;
		inset-inline: 0;
		height: 0.07em;
		border-radius: 1em;
		background: currentcolor;
		transform: scaleX(0);
		transform-origin: left center;
		transition: transform 1s cubic-bezier(0.22, 1, 0.36, 1);
	}

	&.word-fx-underline.current::after,
	&.word-fx-underline.sung::after {
		transform: scaleX(1);
	}

	&.word-fx-underline.sung {
		animation: fx-word-dissolve 2.2s ease 1.4s forwards;
	}

	&.word-fx-swell {
		animation: fx-word-swell 1.5s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	&.current.word-fx-swell {
		animation:
			lyric-word-fill var(--word-dur, 0.3s) linear forwards,
			fx-word-swell 1.5s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	// 破碎：整词唱完后碎成几块带字形的碎片落下
	&.word-fx-shatter.sung {
		animation: fx-word-shatter-base 0.95s ease forwards;
	}

	&.word-fx-shatter.sung::before,
	&.word-fx-shatter.sung::after {
		content: attr(data-text);
		position: absolute;
		opacity: 0;
		inset: 0;
		color: var(--c-primary);
		pointer-events: none;
	}

	&.word-fx-shatter.sung::before {
		clip-path: polygon(0 0, 56% 0, 48% 56%, 0 48%);
		animation: fx-shatter-a 1s ease-out forwards;
	}

	&.word-fx-shatter.sung::after {
		clip-path: polygon(56% 0, 100% 0, 100% 52%, 50% 58%);
		animation: fx-shatter-b 1s ease-out forwards;
	}
}

// 词级「持续脉动」只在正在唱的那行里动，避免背景歌词一直抖
.effects-on .lyric-line:not(.active) {
	.lyric-word.word-fx-shimmer,
	.lyric-word.word-fx-heartbeat,
	.lyric-word.word-fx-wave,
	.lyric-word.word-fx-shake,
	.lyric-word.word-fx-swell {
		animation: none;
	}
}

// ---------- 前奏导语 / 尾奏热评 / 前奏倒计时 ----------

.lyric-note {
	position: absolute;
	inset-block-start: calc(var(--anchor, 44%) - 2.6em);
	inset-inline: 1.4em;
	font-size: 0.84em;
	font-style: italic;
	letter-spacing: 0.02em;
	line-height: 1.7;
	text-align: center;
	text-wrap: balance;
	color: var(--c-text-3);
	pointer-events: none;

	&.is-outro {
		inset-block-start: calc(var(--anchor, 44%) - 1.4em);
		color: var(--c-text-2);
	}
}

.lyric-note-enter-active,
.lyric-note-leave-active {
	transition: opacity 0.7s ease, translate 0.7s ease;
}

.lyric-note-enter-from,
.lyric-note-leave-to {
	opacity: 0;
	translate: 0 0.4em;
}

.lyric-intro-dots {
	position: absolute;
	inset-block-start: calc(var(--anchor, 44%) - 1.4em);
	inset-inline-start: 1.3em;
	font-size: 1.2em;
	color: var(--c-primary);
	pointer-events: none;
}

// ---------- HDR 歌词 ----------

.hdr-on {
	.lyric-word.current {
		background-image:
			var(--hdr-fill),
			linear-gradient(var(--word-base), var(--word-base));
	}

	.lyric-line.fx-whisper .lyric-word.current {
		background-image:
			var(--hdr-whisper),
			linear-gradient(var(--word-base), var(--word-base));
	}

	.lyric-line.fx-spot {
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
	border-radius: 0.8rem;

	// 小窗的底是一张被磨砂的封面，颜色偏亮；压一层暗纱保证歌词读得清
	background: linear-gradient(180deg, rgb(8 10 18 / 48%) 0%, rgb(8 10 18 / 18%) 60%, rgb(8 10 18 / 42%) 100%);
	mask-image: linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent);

	.lyric-line {
		--line-opacity: 0.5;

		margin: 0.12em 0;
		padding: 0.2em 0.4em 0.2em 0.85em;
		font-size: 0.94em;
		line-height: 1.45;
		filter: blur(0.75px);

		&::before {
			inset-inline-start: 0.24em;
			width: 2px;
		}

		&.active {
			--line-opacity: 1;

			filter: none;
		}
	}

	.lyric-roma {
		font-size: 0.56em;
		letter-spacing: 0.05em;
	}

	.singer-chip {
		inset-block-start: -1.25em;
		font-size: 0.62em;
	}

	.lyric-line.is-bg {
		font-size: 0.7em;
	}

	.lyric-line.fx-spot.active {
		--line-scale: 1.04;
	}

	.lyric-trans {
		font-size: 0.66em;
	}
}

// ---------- 动画 ----------

@keyframes singer-chip-in {
	from {
		opacity: 0;
	}

	to {
		opacity: 1;
	}
}

@keyframes fx-swell {
	0% {
		transform: scale(1);
	}

	16% {
		transform: scale(1.085);
	}

	52% {
		transform: scale(1.05);
	}

	100% {
		transform: scale(1.015);
	}
}

@keyframes fx-heartbeat {
	0%, 42%, 100% {
		transform: scale(1);
	}

	10% {
		transform: scale(1.07);
	}

	20% {
		transform: scale(1);
	}

	30% {
		transform: scale(1.045);
	}
}

@keyframes fx-heartbeat-word {
	0%, 42%, 100% {
		transform: scale(1);
	}

	10% {
		transform: scale(1.16);
	}

	20% {
		transform: scale(1);
	}

	30% {
		transform: scale(1.1);
	}
}

@keyframes fx-wave {
	0%, 100% {
		translate: 0 0;
	}

	32% {
		translate: 0 -0.22em;
	}

	62% {
		translate: 0 0.05em;
	}
}

@keyframes fx-shout {
	0% {
		rotate: -0.5deg;
		translate: -0.02em 0;
	}

	100% {
		rotate: 0.5deg;
		translate: 0.02em 0;
	}
}

@keyframes fx-tremble {
	from {
		rotate: -0.6deg;
		translate: -0.022em 0;
	}

	to {
		rotate: 0.6deg;
		translate: 0.022em 0;
	}
}

@keyframes fx-shimmer-sweep {
	0% {
		background-position: 120% 0;
	}

	100% {
		background-position: -40% 0;
	}
}

@keyframes fx-word-shimmer {
	0% {
		background-position: 180% 0;
	}

	100% {
		background-position: -80% 0;
	}
}

@keyframes fx-focus-in {
	0% {
		opacity: 0.2;
		filter: blur(8px);
	}

	55% {
		opacity: 0.72;
		filter: blur(1.4px);
	}

	100% {
		opacity: 1;
		filter: blur(0);
	}
}

@keyframes fx-line-dissolve {
	0% {
		opacity: 1;
		translate: 0 0;
		filter: blur(0);
	}

	100% {
		opacity: 0.04;
		translate: 0 -0.35em;
		filter: blur(0.22em);
	}
}

@keyframes fx-line-shatter {
	0% {
		opacity: 1;
		transform: none;
		filter: blur(0);
	}

	14% {
		opacity: 0.95;
		transform: scale(1.1) rotate(-1.2deg);
	}

	34% {
		opacity: 0.8;
		transform: scale(0.98) rotate(1.6deg) translateY(0.08em);
	}

	100% {
		opacity: 0;
		transform: scale(0.9) translateY(0.34em);
		filter: blur(3px);
	}
}

@keyframes fx-word-dissolve {
	to {
		opacity: 0.06;
		translate: 0 -0.42em;
		filter: blur(0.2em);
	}
}

@keyframes fx-word-swell {
	0% {
		transform: scale(1);
	}

	30% {
		transform: scale(1.28);
	}

	100% {
		transform: scale(1.05);
	}
}

@keyframes fx-word-shatter-base {
	0% {
		opacity: 1;
	}

	35% {
		opacity: 0.7;
	}

	100% {
		opacity: 0;
	}
}

@keyframes fx-shatter-a {
	0% {
		opacity: 1;
		rotate: 0deg;
		translate: 0 0;
	}

	100% {
		opacity: 0;
		rotate: -20deg;
		translate: -0.22em 0.75em;
	}
}

@keyframes fx-shatter-b {
	0% {
		opacity: 1;
		rotate: 0deg;
		translate: 0 0;
	}

	100% {
		opacity: 0;
		rotate: 16deg;
		translate: 0.24em 0.9em;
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

@media (prefers-reduced-motion: reduce) {
	.lyric-line {
		transition: opacity 0.2s;
	}

	.effects-on .lyric-line .lyric-anim,
	.effects-on .lyric-line .lyric-word,
	.effects-on .lyric-line .lyric-word::before,
	.effects-on .lyric-line .lyric-word::after {
		animation: none;
	}

	.lyric-word.current {
		background-size: 100% 100%, 100% 100%;
		animation: none;
	}
}
</style>
