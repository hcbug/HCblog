<script setup lang="ts">
/**
 * 沉浸式歌词舞台：逐字高亮 + 13 种情绪演出 + 弹簧滚动 + 自由滑动。
 *
 * - 逐字填充按音频真实时间，把主色从每个字的左侧向右推进（字内渐变），
 *   暂停、拖动进度后仍然对时；唱过只略微抬高、不放大字形；
 * - 滚动用 app/utils/spring.ts 的二阶弹簧，换行时带一点拉伸回弹；
 *   用户主动滚动时让出控制权（此时取消虚化方便看清），停手一会儿后自动跟回当前行；
 * - 行级演出（放大/心跳/波浪/颤音/呐喊/柔光/流光/由虚到实/消散/破碎/约定/聚光灯）
 *   与词级演出（心碎成片、光带扫过、下划线……）由 app/utils/lyric-effects.ts 的
 *   规则产出，AI（/api/lyric-ai）在此基础上二次挑选；可整体关闭；
 * - 唱完的「消散 / 破碎」用持续状态而不是一次性动画，避免旧行闪一下又变回原样；
 * - 注音按「词 / 字」逐项对齐到歌词下方（上下对应），行级罗马音只作为兜底；
 * - 没有官方逐字时间轴的「网易云逐行」会用按字数合成的节奏，同样逐字填充；
 *   前端不区分 AMLL / 网易云逐行，所有歌词一律走同一套逐字演出。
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
	effectsEnabled: true,
	translate: false,
	anchor: 0.46,
	compact: false,
	emphasized: undefined,
})

const emit = defineEmits<{
	seek: [time: number]
}>()

const music = useMusicStore()
const { countdown, currentSec, duration, introGuide, outroComment, settings, playing } = storeToRefs(music)

const rootEl = useTemplateRef<HTMLDivElement>('root')
const trackEl = useTemplateRef<HTMLDivElement>('track')
const colorMode = useColorMode()
const isLight = computed(() => colorMode.value !== 'dark')
const reducedMotion = usePreferredReducedMotion()

/** 用户正在自己滑动：这段时间不虚化，方便逐句看清 */
const freeScroll = ref(false)

const activeEffect = computed(() => props.effects[props.activeIndex])
const spotActive = computed(() => props.effectsEnabled && activeEffect.value?.kind === 'spot')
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

/**
 * 把注音按「词 / 字」对齐到歌词下方：
 * 1. 词上有 pron（自动生成的拼音 / 音标）→ 直接用；
 * 2. 没有词级数据（TTML / 网易云罗马音）→ 按空格切音节，再按字数/词数匹配分配；
 * 3. 实在对不上（音节太少）→ 返回 null，退回整行罗马音。
 */
function buildAnnotation(line: LrcLine): string[] | null {
	const tokens = pronounceOf(line).trim().split(/\s+/).filter(Boolean)
	const words = line.words
	if (!tokens.length || !words.length)
		return null
	if (words.every(word => word.pron !== undefined))
		return words.map(word => word.pron ?? '')
	// 数据错位兜底：音节数远多于词数（例如整条 LRC 罗马音被贴到拆分的短行）时，
	// 不逐词硬塞——长注音会把列宽撑爆导致整句换行；退回整行罗马音可横向滚动查看
	if (tokens.length > words.length * 2.2)
		return null

	const weights = words.map((word) => {
		const han = word.text.match(/\p{Script=Han}/gu)?.length ?? 0
		return han || Math.max(1, word.text.trim().length)
	})
	const total = weights.reduce((sum, value) => sum + value, 0)
	if (!total)
		return null

	// 粤拼等一字一音节的情况：按字数精确切
	if (tokens.length === total) {
		let cursor = 0
		return weights.map((weight) => {
			const start = cursor
			cursor += weight
			return tokens.slice(start, start + weight).join(' ')
		})
	}
	// 词数正好相等：一一对应
	if (tokens.length === words.length)
		return tokens.slice()
	// 太少就不硬凑，退回整行
	if (tokens.length < words.length / 2)
		return null
	// 其余（日语罗马音等）：先保证每个词一个音节，多出来的优先给汉字词、
	// 并从行尾往前分（日语句尾常是多音节汉字词），比按字数硬切更贴近听感。
	const counts: number[] = []
	for (let i = 0; i < words.length; i++) counts.push(1)
	const isHan = words.map(word => /\p{Script=Han}/u.test(word.text))
	if (tokens.length > words.length) {
		const order = words.map((_, index) => index)
			.sort((a, b) => Number(isHan[b]) - Number(isHan[a]) || b - a)
		for (let left = tokens.length - words.length, step = 0; left > 0; left--, step++)
			counts[order[step % order.length]!] += 1
	}
	else {
		// 音节比词少：从汉字词开始分配，至少让有实义的词有注音
		counts.fill(0)
		const order = words.map((_, index) => index)
			.sort((a, b) => Number(isHan[b]) - Number(isHan[a]) || a - b)
		for (let left = tokens.length, step = 0; left > 0; left--, step++)
			counts[order[step % order.length]!] += 1
	}
	let cursor = 0
	return counts.map((count) => {
		const end = cursor + count
		const chunk = tokens.slice(cursor, end).join(' ')
		cursor = end
		return chunk
	})
}

const annotations = computed(() => phoneticOn.value
	? props.lines.map(buildAnnotation)
	: [])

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

// 正在唱的字：填充进度 = (当前播放时间 - 字起点) / 字时长。
// 直接读音频的实时 currentTime 逐帧写 CSS 变量，暂停时停住、seek 到字中间也能立刻对齐。
let wordFillFrame = 0

function syncWordFill() {
	const el = rootEl.value?.querySelector<HTMLElement>('.lyric-word.current')
	const word = props.lines[props.activeIndex]?.words[props.wordIndex]
	if (!el || !word)
		return
	const dur = Math.max(0.04, word.dur)
	const ratio = Math.min(1, Math.max(0, (music.getCurrentTime() - word.start) / dur))
	el.style.setProperty('--word-fill', `${(ratio * 100).toFixed(2)}%`)
}

function stopWordFillLoop() {
	if (wordFillFrame)
		cancelAnimationFrame(wordFillFrame)
	wordFillFrame = 0
}

function startWordFillLoop() {
	if (wordFillFrame || typeof window === 'undefined')
		return
	const tick = () => {
		syncWordFill()
		wordFillFrame = requestAnimationFrame(tick)
	}
	wordFillFrame = requestAnimationFrame(tick)
}

watch(playing, (value) => {
	stopWordFillLoop()
	if (value)
		startWordFillLoop()
	else
		nextTick(syncWordFill)
}, { immediate: true })

watch([() => props.activeIndex, () => props.wordIndex, currentSec], () => {
	nextTick(syncWordFill)
}, { flush: 'post' })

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
const introDots = computed(() => props.activeIndex < 0 && countdown.value.active)
/** 间奏：三点倒计时另起一行，跟在当前句下方（与前奏的浮动三点分开） */
const gapDots = computed(() => countdown.value.active && props.activeIndex >= 0)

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
/** 最近一次程序写入 scrollTop 的时间：滚动事件异步到达，用它区分用户滚动 */
let lastWriteAt = 0
/** 触摸起点：只有真正纵向拖动才算用户滚动，轻点歌词不会让自动跟随暂停 */
let touchStartY: number | null = null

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
	lastWriteAt = performance.now()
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
			lastWriteAt = performance.now()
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

function onTouchStart(event: TouchEvent) {
	touchStartY = event.touches[0]?.clientY ?? null
}

function onTouchMove(event: TouchEvent) {
	const y = event.touches[0]?.clientY
	if (touchStartY == null || y == null)
		return
	if (Math.abs(y - touchStartY) > 8)
		releaseFollow()
}

/** 只有「滚动位置和弹簧目标对不上」才算用户滚动，避免程序滚动被误判 */
function onScroll() {
	if (applying || performance.now() - lastWriteAt < 140)
		return
	const root = rootEl.value
	if (!root)
		return
	if (Math.abs(root.scrollTop - lastApplied) <= 8)
		return
	spring.snap(root.scrollTop)
	releaseFollow()
}

watch(() => props.activeIndex, () => {
	if (performance.now() >= manualUntil) {
		clearTimeout(manualTimer)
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
		lastWriteAt = performance.now()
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
	clearTimeout(manualTimer)
	manualUntil = 0
	freeScroll.value = false
	emit('seek', time)
	nextTick(() => follow())
}

let resizeObserver: ResizeObserver | undefined
let trackResizeObserver: ResizeObserver | undefined

onMounted(() => {
	syncWordFill()
	follow(true)
	// 标签切换 / 小窗重开时，首帧布局可能还没稳定：下一帧再锁一次当前句
	requestAnimationFrame(() => follow(true))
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
	useEventListener(rootEl.value, 'touchstart', onTouchStart, { passive: true })
	useEventListener(rootEl.value, 'touchmove', onTouchMove, { passive: true })
	useEventListener(rootEl.value, 'scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
	stopWordFillLoop()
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
		'effects-on': effectsEnabled,
		'has-spot': spotActive,
		'is-compact': compact,
		'is-free-scroll': freeScroll,
		'is-serif': serifOn,
		'is-light': isLight,
	}"
	:style="{ '--anchor': `${anchor * 100}%` }"
	role="group"
	aria-label="歌词，点击某一行可跳转到对应时间"
>
	<div ref="track" class="lyric-track">
		<template v-for="(line, index) in lines" :key="`${line.time}-${index}`">
			<p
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
							<span v-for="(word, wi) in line.words" :key="wi" :class="annotations[index] ? 'annotated-word' : 'plain-word'">
								<span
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
										'--wi': wi,
										'--tremble-delay': `${Math.min(1.6, word.dur * 0.38)}s`,
									}"
									:data-text="word.text"
								>{{ word.text }}</span>
								<span v-if="annotations[index]" class="syllable" :class="{ lit: index === activeIndex && wi <= wordIndex }">{{ annotations[index]?.[wi] }}</span>
							</span>
						</template>
						<template v-else>{{ line.text }}</template>
					</span>
					<span
						v-if="phoneticOn && !annotations[index] && pronounceOf(line)"
						class="lyric-roma"
						:class="{ 'is-karaoke': !compact && index === activeIndex }"
						:style="index === activeIndex ? { '--karaoke': karaokePercent(index) } : undefined"
					>{{ pronounceOf(line) }}</span>
					<span v-if="translate && line.trans" class="lyric-trans">{{ line.trans }}</span>
				</span>
			</p>
			<!-- 间奏倒计时：另起一行，不挤在歌词/注音里 -->
			<div
				v-if="gapDots && index === activeIndex"
				class="lyric-countdown-row"
				:class="line.singer ? `align-${line.singer.align}` : ''"
				aria-hidden="true"
			>
				<BlogMusicCountdownDots />
			</div>
		</template>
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
@use "../../assets/css/music-effects";

.music-lyrics {
	--fx-sky: #A8C8FF;

	position: relative;
	overflow: hidden auto;
	overflow-anchor: none;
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
	font-size: 1.25em;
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

		// 只陪歌词文字本身，不随行高/放大效果伸出文字上下沿（否则会「穿」出歌词区）
		inset-block: 0.55em;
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
		transform-origin: right center;

		// 右对齐的行贴着列尾，行级/逐行动画若还从左往右放大就会顶出容器被裁
		.lyric-anim {
			transform-origin: right center;
		}

		&::before {
			inset-inline: auto 0.28em;
		}
	}

	&.align-center {
		padding-inline: 1em;
		text-align: center;
		transform-origin: center center;

		.lyric-anim {
			transform-origin: center center;
		}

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
		--line-scale: 1;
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

	// 逐字：唱到的字用字内渐变「填」满并略微抬高；唱过保持抬起，不再放大字形
	.lyric-word {
		display: inline-block;
		position: relative;
		white-space: pre;

		// 颜色不能做过渡：current 的透明字色与 sung 的主色之间插值，会在交接瞬间闪黑/发暗
		transition: translate 0.3s cubic-bezier(0.22, 1, 0.36, 1);
		translate: 0 0;

		&.sung {
			color: var(--c-primary);

			/* 唱过的字保持略微抬高，不回落 */
			translate: 0 -0.075em;
		}

		// 唱到的字：主色从字内左侧向右推进，进度由脚本按音频时间写入 --word-fill；
		// 边界带一小段柔和过渡，但首尾会自动收窄，保证 0% 全底色、100% 全主色
		&.current {
			--word-feather: min(var(--word-fill, 0%), 14%, calc(100% - var(--word-fill, 0%)));
			/* stylelint-disable-next-line property-no-vendor-prefix */
			-webkit-background-clip: text;
			background-clip: text;
			background-image:
				linear-gradient(
					90deg,
					var(--c-primary) 0%,
					var(--c-primary) calc(var(--word-fill, 0%) - var(--word-feather)),
					var(--word-base) calc(var(--word-fill, 0%) + var(--word-feather)),
					var(--word-base) 100%
				);
			background-size: 100% 100%;
			color: transparent;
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
}

// 行内动画（fx-swell / fx-heartbeat）的缩放基点跟随对齐方向；
// 效果样式在 .effects-on 下权重更高，这里带同样前缀才能覆盖
.music-lyrics.effects-on {
	.lyric-line.align-right .lyric-anim {
		transform-origin: right center;
	}

	.lyric-line.align-center .lyric-anim {
		transform-origin: center center;
	}
}

// 间奏三点：独立成行（放在 .lyric-line 之外），风格对齐前奏的浮动三点
.lyric-countdown-row {
	display: flex;
	align-items: center;
	justify-content: flex-start;
	min-height: 1.2em;
	margin: -0.15em 0 0.25em;
	padding-inline: 1.55em 0.6em;
	font-size: 0.72em;
	color: var(--c-primary);
	pointer-events: none;

	&.align-right {
		justify-content: flex-end;
		padding-inline: 0.6em 1.55em;
	}

	&.align-center {
		justify-content: center;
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

// ---------- 注音与歌词「上下对应」 ----------

.annotated-word {
	display: inline-grid;
	justify-items: center;
	padding-inline: 0.04em;
	vertical-align: top;
}

.syllable {
	opacity: 0.66;
	margin-top: 0.08em;
	font-family: var(--font-monospace, ui-monospace, monospace);
	font-size: 0.52em;
	font-weight: 400;
	letter-spacing: 0.02em;
	line-height: 1.35;
	white-space: nowrap;
	color: var(--c-text-3);
	transition: color 0.25s ease, opacity 0.25s ease;

	&.lit {
		opacity: 1;
		color: var(--c-primary);
	}
}

// ---------- 小窗紧凑排版 ----------

.plain-word {
	display: contents;
}

.music-lyrics.is-compact {
	.lyric-intro-dots, .lyric-countdown {
		font-size: 1.55rem;
	}

	.lyric-line.align-right .singer-chip {
		margin-inline-start: auto;
	}

	.lyric-line.align-center .singer-chip {
		margin-inline: auto;
		translate: none;
	}

	.annotated-word {
		display: inline-grid;
		justify-items: center;
		padding-inline: 0.045em;
		vertical-align: top;
	}

	.syllable {
		opacity: 0.68;
		font-size: 0.55em;
		font-weight: 400;
		white-space: nowrap;
	}

	.syllable.lit {
		opacity: 1;
		color: var(--c-primary);
	}

	.lyric-anim {
		display: block;
	}

	.lyric-roma {
		overflow-x: auto;
		white-space: nowrap;
		scrollbar-width: none;
	}

	border-radius: 0.8rem;
	mask-image: linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent);

	.lyric-line {
		--line-opacity: 0.5;

		margin: 0.12em 0;
		padding: 0.2em 0.36em;
		font-size: 1.08em;
		line-height: 1.45;
		filter: blur(0.75px);

		&::before {
			inset-block: 0.38em;
			inset-inline-start: 0;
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
		display: flex;
		position: static;
		width: fit-content;
		margin-bottom: 0.35em;
		font-size: 0.62em;
		translate: none;
	}

	.lyric-line.is-bg {
		font-size: 0.7em;
	}

	// 小窗宽度有限：行级放大/心跳会让长句溢出卡片被裁，改用不改变宽度的演出
	.lyric-line.fx-swell.active .lyric-anim,
	.lyric-line.fx-heartbeat.active .lyric-anim {
		animation: none;
	}

	.lyric-line.fx-spot.active {
		--line-scale: 1;
	}

	.lyric-trans {
		font-size: 0.66em;
	}

	// 悬停到某一句时去掉虚化（与沉浸页一致）
	.lyric-line:hover {
		filter: none;
	}
}

// 小窗手动滑动时：暂停自动跟随期间全部歌词清楚可读（与沉浸页的 is-free-scroll 一致）
.music-lyrics.is-compact.is-free-scroll {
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
}

// 浅色主题：未唱的行、注音与小字翻译原来的灰阶在浅底上太淡，单独提一档；
// 保留和深色一致的未唱行模糊（悬停 / 滑动时同样会清除）
.music-lyrics.is-compact.is-light {
	.lyric-line {
		--line-opacity: 0.7;
	}

	.lyric-line.active {
		--line-opacity: 1;
	}

	.syllable {
		opacity: 0.82;
		color: var(--c-text-2);
	}

	.syllable.lit {
		opacity: 1;
		color: var(--c-primary);
	}

	.lyric-roma {
		opacity: 0.82;
		color: var(--c-text-2);
	}

	.lyric-trans {
		opacity: 0.88;
		color: var(--c-text-2);
	}

	.lyric-line.active .lyric-trans {
		color: var(--c-text-1);
	}
}

// 浅色主题的沉浸页：.music-page 会把舞台文字统一覆写成浅色，但歌手胶囊底色仍是
// 主题的白色（--ld-bg-blur），于是浅字压在浅底上几乎看不见；这里只修沉浸页的芯片，
// 小窗（compact）沿用卡片里的深色字。用主题色相 + 深色墨色，浅底上足够清楚。
.music-lyrics.is-light:not(.is-compact) {
	.singer-chip {
		border-color: hsl(var(--hue-theme) 22% 42% / 26%);
		box-shadow: 0 0.12rem 0.5rem hsl(var(--hue-theme) 30% 40% / 16%);
		background-color: hsl(var(--hue-theme) 40% 99% / 90%);
		text-shadow: none;
		color: hsl(var(--hue-theme) 30% 28%);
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
		animation: none;
	}
}
</style>
