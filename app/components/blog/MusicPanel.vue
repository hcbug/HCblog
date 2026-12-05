<script setup lang="ts">
/**
 * 播放器展开面板：模糊封面底 + 半透明卡片，歌词预览 / 歌单视图二选一。
 * 所有播放数据都来自 useMusicStore()，这里只负责展示与拖动进度条。
 */
import type { LrcLine } from '../../utils/lyric'
import { formatMusicTime } from '../../stores/music'
import { hdrTextBackground, isHdrDisplay } from '../../utils/hdr'

const props = defineProps<{
	/** 更多控制浮层是否展开 */
	moreOpen: boolean
	/** 中间区域是否显示歌单 */
	playlistOpen: boolean
	/** 歌词字号倍率（由父组件循环切换） */
	fontScale: number
	/** 字号档位名称 */
	fontLabel: string
}>()

const emit = defineEmits<{
	close: []
	toggleMore: []
	closeMore: []
	togglePlaylist: []
	cycleFont: []
}>()

const router = useRouter()
const musicStore = useMusicStore()
const {
	currentSong,
	playing,
	lrcLines,
	lrcIndex,
	wordIndex,
	progress,
	progressLabel,
	settings,
	volume,
	muted,
	status,
	songs,
	playlistLabel,
	lyricStatus,
	mode,
} = storeToRefs(musicStore)

// HDR 歌词：仅在 HDR 屏幕且用户开启时生效；浅色面板改用蓝色 HDR，避免白字白底
const colorMode = useColorMode()
const hdrSupported = ref(false)
const hdrActive = computed(() => settings.value.hdr && hdrSupported.value)
const hdrStyle = computed(() => {
	if (!hdrActive.value)
		return {}
	const color = colorMode.value === 'dark' ? '#ffffff' : '#4d8bff'
	return { '--karaoke-hdr': hdrTextBackground(1015, color) }
})
onMounted(() => {
	hdrSupported.value = isHdrDisplay()
})

// ---------- 文案 ----------

const titleText = computed(() => {
	if (currentSong.value?.name)
		return currentSong.value.name
	if (status.value === 'loading')
		return '歌单加载中…'
	if (status.value === 'error')
		return '歌单加载失败'
	return '音乐播放器'
})

const artistText = computed(() => {
	if (currentSong.value?.artist)
		return currentSong.value.artist
	return songs.value.length ? playlistLabel.value : 'Meting · 网易云'
})

const emptyHint = computed(() => {
	if (!songs.value.length) {
		if (status.value === 'loading')
			return '歌单加载中…'
		if (status.value === 'error')
			return '歌单加载失败，可在播放列表中重试'
	}
	if (!currentSong.value)
		return '选择一首歌开始播放'
	if (lyricStatus.value === 'loading')
		return '歌词加载中…'
	return '暂无歌词，纯音乐也动人'
})

// ---------- 歌词预览（前两行 / 当前行 / 后两行） ----------

interface PreviewLine {
	index: number
	line: LrcLine
	state: 'past' | 'current' | 'future'
	/** 距离当前行的行数，用来做逐级变暗 */
	distance: number
}

const PREVIEW_RADIUS = 2

const previewLines = computed<PreviewLine[]>(() => {
	const lines = lrcLines.value
	if (!lines.length)
		return []
	const index = lrcIndex.value
	// 前奏阶段还没有“当前行”，先把要唱的前几行亮出来
	if (index < 0) {
		return lines.slice(0, PREVIEW_RADIUS + 1).map((line, lineIndex) => ({
			index: lineIndex,
			line,
			state: 'future' as const,
			distance: lineIndex,
		}))
	}
	const start = Math.max(0, index - PREVIEW_RADIUS)
	const end = Math.min(lines.length - 1, index + PREVIEW_RADIUS)
	const items: PreviewLine[] = []
	for (let i = start; i <= end; i++) {
		const line = lines[i]
		if (!line)
			continue
		items.push({
			index: i,
			line,
			state: i < index ? 'past' : i === index ? 'current' : 'future',
			distance: Math.abs(i - index),
		})
	}
	return items
})

/** 换行时整块歌词淡入淡出，key 变化触发过渡 */
const previewKey = computed(() => Math.max(0, lrcIndex.value))

// ---------- 进度条 ----------

const dragging = ref(false)
const dragRatio = ref(0)

const progressRatio = computed(() => {
	const ratio = dragging.value ? dragRatio.value : progress.value
	return Math.min(1, Math.max(0, ratio))
})

const progressPercent = computed(() => Math.round(progressRatio.value * 100))

const timeNow = computed(() => {
	if (dragging.value)
		return formatMusicTime(dragRatio.value * musicStore.duration)
	return progressLabel.value
})

const durationText = computed(() => formatMusicTime(musicStore.duration))

const ariaValueText = computed(() => `${formatMusicTime(progressRatio.value * musicStore.duration)} / ${durationText.value}`)

function ratioFromEvent(event: PointerEvent): number {
	const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
	if (!rect.width)
		return 0
	return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
}

function onProgressDown(event: PointerEvent) {
	const el = event.currentTarget as HTMLElement
	el.setPointerCapture(event.pointerId)
	dragging.value = true
	dragRatio.value = ratioFromEvent(event)
}

function onProgressMove(event: PointerEvent) {
	if (!dragging.value)
		return
	dragRatio.value = ratioFromEvent(event)
}

/** 松手才真正 seek，避免拖动过程频繁打断播放 */
function onProgressUp(event: PointerEvent) {
	if (!dragging.value)
		return
	dragging.value = false
	const el = event.currentTarget as HTMLElement
	if (el.hasPointerCapture(event.pointerId))
		el.releasePointerCapture(event.pointerId)
	musicStore.seekToRatio(dragRatio.value)
}

function onProgressKey(event: KeyboardEvent) {
	const offsets: Record<string, number> = {
		ArrowLeft: -5,
		ArrowDown: -5,
		ArrowRight: 5,
		ArrowUp: 5,
		PageDown: -15,
		PageUp: 15,
	}
	if (event.key === 'Home') {
		event.preventDefault()
		musicStore.seekTo(0)
		return
	}
	if (event.key === 'End') {
		event.preventDefault()
		musicStore.seekTo(musicStore.duration - 0.5)
		return
	}
	const offset = offsets[event.key]
	if (offset === undefined)
		return
	event.preventDefault()
	musicStore.seekTo(musicStore.currentSec + offset)
}

// ---------- 其它控制 ----------

const modeTip = computed(() => ({
	list: '列表循环',
	single: '单曲循环',
	random: '随机播放',
})[mode.value])

const modeIcon = computed(() => {
	if (mode.value === 'single')
		return 'tabler:repeat-once'
	return mode.value === 'random' ? 'tabler:arrows-cross' : 'tabler:repeat'
})

const volumeIcon = computed(() => {
	if (muted.value || volume.value <= 0)
		return 'tabler:volume-off'
	if (volume.value < 0.4)
		return 'tabler:volume'
	return volume.value < 0.75 ? 'tabler:volume-2' : 'tabler:volume-3'
})

function onVolumeInput(event: Event) {
	musicStore.setVolume(Number((event.target as HTMLInputElement).value))
}

/** 打开 /music 沉浸式页面，并把当前播放进度带过去 */
function openImmersive() {
	const song = currentSong.value
	if (!song)
		return
	void router.push(`/music?id=${song.id}&start=${musicStore.currentSec.toFixed(2)}`)
	emit('close')
}
</script>

<template>
<section
	class="music-panel"
	:class="{ 'hdr-on': hdrActive }"
	role="dialog"
	aria-label="音乐播放器"
	:style="{ '--lyrics-scale': props.fontScale, ...hdrStyle }"
>
	<!-- 封面模糊底 + 主题色纱罩 -->
	<div class="panel-backdrop" aria-hidden="true">
		<img v-if="currentSong?.pic" class="panel-backdrop-img" :src="currentSong.pic" alt="" referrerpolicy="no-referrer">
		<div class="panel-backdrop-veil" />
	</div>

	<header class="panel-head">
		<div class="now-cover">
			<img v-if="currentSong?.pic" :src="currentSong.pic" alt="" referrerpolicy="no-referrer">
			<Icon v-else name="tabler:music" />
		</div>
		<div class="now-meta">
			<p class="now-name" :title="titleText">
				{{ titleText }}
			</p>
			<div class="now-sub">
				<span class="now-artist" :title="artistText">{{ artistText }}</span>
				<BlogMusicInfoDots
					:name="currentSong?.name"
					:artist="currentSong?.artist"
					:playing="playing"
				/>
			</div>
		</div>
		<div class="panel-actions">
			<button class="icon-btn" aria-label="打开沉浸式歌词页" title="沉浸式歌词页" @click="openImmersive">
				<Icon name="tabler:arrows-maximize" />
			</button>
			<button
				class="icon-btn more-trigger"
				:class="{ active: moreOpen }"
				:aria-expanded="moreOpen"
				aria-label="更多播放设置"
				title="更多控制"
				@click="emit('toggleMore')"
			>
				<Icon name="tabler:dots" />
			</button>
			<button class="icon-btn" aria-label="收起播放器" title="收起" @click="emit('close')">
				<Icon name="tabler:chevron-down" />
			</button>
		</div>
	</header>

	<!-- 歌词预览 / 歌单二选一 -->
	<div class="panel-stage">
		<Transition name="panel-view" mode="out-in">
			<BlogMusicPlaylist v-if="playlistOpen" key="playlist" class="stage-playlist" />
			<div v-else key="lyrics" class="lyric-preview">
				<Transition v-if="currentSong && previewLines.length" name="line-swap" mode="out-in">
					<div :key="previewKey" class="lyric-lines">
						<p
							v-for="item in previewLines"
							:key="item.index"
							class="preview-line"
							:class="[`is-${item.state}`, { 'is-far': item.distance > 1 }]"
						>
							<span v-if="item.state === 'current'" class="karaoke-line">
								<template v-if="item.line.words.length">
									<span
										v-for="(word, wi) in item.line.words"
										:key="wi"
										class="karaoke-word"
										:class="{ sung: wi < wordIndex, current: wi === wordIndex }"
										:data-text="word.text"
										:style="{ '--word-dur': `${Math.max(0.12, word.dur)}s` }"
									>{{ word.text }}</span>
								</template>
								<template v-else>{{ item.line.text }}</template>
							</span>
							<template v-else>
								{{ item.line.text }}
							</template>
							<span
								v-if="item.state === 'current' && settings.translate && item.line.trans"
								class="preview-trans"
							>{{ item.line.trans }}</span>
						</p>
					</div>
				</Transition>
				<p v-else class="lyric-empty">
					{{ emptyHint }}
				</p>
			</div>
		</Transition>
	</div>

	<!-- 更多控制浮层 -->
	<div v-if="moreOpen" class="more-layer">
		<Transition name="popover" appear>
			<BlogMusicMoreMenu
				:font-label="props.fontLabel"
				:playlist-open="playlistOpen"
				@close="emit('closeMore')"
				@toggle-playlist="emit('togglePlaylist')"
				@cycle-font="emit('cycleFont')"
			/>
		</Transition>
	</div>

	<!-- 进度条 -->
	<div class="panel-progress">
		<div
			class="progress-slider"
			:class="{ dragging }"
			role="slider"
			tabindex="0"
			aria-label="播放进度，左右方向键微调"
			aria-valuemin="0"
			aria-valuemax="100"
			:aria-valuenow="progressPercent"
			:aria-valuetext="ariaValueText"
			@pointerdown="onProgressDown"
			@pointermove="onProgressMove"
			@pointerup="onProgressUp"
			@pointercancel="onProgressUp"
			@keydown="onProgressKey"
		>
			<div class="progress-track">
				<div class="progress-fill" :style="{ transform: `scaleX(${progressRatio})` }" />
				<div class="progress-thumb" :style="{ insetInlineStart: `${progressPercent}%` }" />
			</div>
		</div>
		<div class="time-row">
			<span class="time">{{ timeNow }}</span>
			<span class="time">{{ durationText }}</span>
		</div>
	</div>

	<!-- 播放控制 -->
	<div class="panel-controls">
		<button class="ctrl-btn" :aria-label="`播放模式：${modeTip}`" :title="modeTip" @click="musicStore.cycleMode()">
			<Icon :name="modeIcon" />
		</button>
		<button class="ctrl-btn" aria-label="上一首" title="上一首" @click="musicStore.step(-1)">
			<Icon name="tabler:player-skip-back-filled" />
		</button>
		<button class="ctrl-btn play-btn" :aria-label="playing ? '暂停' : '播放'" @click="musicStore.togglePlay()">
			<Icon :name="playing ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'" />
		</button>
		<button class="ctrl-btn" aria-label="下一首" title="下一首" @click="musicStore.stepNext()">
			<Icon name="tabler:player-skip-forward-filled" />
		</button>
		<button
			class="ctrl-btn"
			:class="{ active: playlistOpen }"
			:aria-pressed="playlistOpen"
			:aria-label="playlistOpen ? '收起播放列表' : '展开播放列表'"
			title="播放列表"
			@click="emit('togglePlaylist')"
		>
			<Icon name="tabler:playlist" />
		</button>
	</div>

	<!-- 底部：音量 + 工具 -->
	<div class="panel-footer">
		<div class="volume-group">
			<button
				class="tool-btn"
				:aria-label="muted ? '取消静音' : '静音'"
				:title="muted ? '取消静音' : '静音'"
				@click="musicStore.toggleMute()"
			>
				<Icon :name="volumeIcon" />
			</button>
			<input
				class="volume-slider"
				type="range"
				min="0"
				max="1"
				step="0.01"
				:value="muted ? 0 : volume"
				aria-label="音量"
				@input="onVolumeInput"
			>
		</div>
		<div class="tool-group">
			<button
				class="tool-btn"
				:class="{ active: settings.translate }"
				:aria-pressed="settings.translate"
				aria-label="翻译歌词"
				title="翻译歌词"
				@click="musicStore.setSetting('translate', !settings.translate)"
			>
				<Icon name="tabler:language" />
			</button>
			<button
				class="tool-btn"
				:aria-label="`歌词字号：${props.fontLabel}`"
				:title="`歌词字号：${props.fontLabel}`"
				@click="emit('cycleFont')"
			>
				<Icon name="tabler:letter-case" />
			</button>
			<button
				class="tool-btn more-trigger"
				:class="{ active: moreOpen }"
				:aria-expanded="moreOpen"
				aria-label="更多播放设置"
				title="更多控制"
				@click="emit('toggleMore')"
			>
				<Icon name="tabler:dots" />
			</button>
		</div>
	</div>
</section>
</template>

<style lang="scss" scoped>
.music-panel {
	--panel-radius: 1.15rem;

	display: flex;
	flex-direction: column;
	position: absolute;
	overflow: hidden;
	inset-inline-start: 0;
	bottom: calc(100% + 0.75rem);
	width: var(--panel-width);
	height: min(34rem, calc(100vh - 10.5rem));
	height: min(34rem, calc(100dvh - 10.5rem));
	border: 1px solid var(--c-border);
	border-radius: var(--panel-radius);
	box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	background-color: var(--c-bg-a80);
	backdrop-filter: blur(1.1rem) saturate(1.15);
	isolation: isolate;
}

/* ---------- 封面模糊底 ---------- */

.panel-backdrop {
	position: absolute;
	overflow: hidden;
	inset: 0;
	pointer-events: none;
	z-index: 0;
}

.panel-backdrop-img {
	opacity: 0.5;
	width: 100%;
	height: 100%;
	transform: scale(1.35);
	filter: blur(1.8rem) saturate(1.45);
	object-fit: cover;
}

.panel-backdrop-veil {
	position: absolute;
	inset: 0;
	background:
		linear-gradient(
			180deg,
			var(--c-bg-a50) 0%,
			var(--c-bg-a50) 42%,
			var(--c-bg-a80) 78%,
			var(--c-bg-a80) 100%
		);
}

/* ---------- 头部 ---------- */

.panel-head {
	display: flex;
	align-items: flex-start;
	gap: 0.6rem;
	position: relative;
	padding: 0.85rem 0.7rem 0.5rem 0.9rem;
	z-index: 1;
}

.now-cover {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	overflow: hidden;
	width: 3.2rem;
	height: 3.2rem;
	border-radius: 0.85rem;
	box-shadow: var(--box-shadow-1);
	background-color: var(--c-bg-3);
	color: var(--c-text-2);

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.iconify {
		font-size: 1.4rem;
	}
}

.now-meta {
	flex: 1 1 auto;
	min-width: 0;
	padding-top: 0.12rem;
}

.now-name {
	overflow: hidden;
	font-size: 0.95rem;
	font-weight: 650;
	line-height: 1.3;
	white-space: nowrap;
	text-overflow: ellipsis;
	text-shadow: 0 1px 0.6rem var(--c-bg-a80);
	color: var(--c-text-1);
}

.now-sub {
	display: flex;
	align-items: center;
	gap: 0.2rem;
	min-width: 0;
	margin-top: 0.1rem;
}

.now-artist {
	overflow: hidden;
	font-size: 0.76rem;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--c-text-2);
}

.panel-actions {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.05rem;
}

.icon-btn {
	display: grid;
	place-items: center;
	width: 1.9rem;
	height: 1.9rem;
	border-radius: 50%;
	font-size: 0.95rem;
	color: var(--c-text-2);
	transition: color 0.18s, background-color 0.18s;
	cursor: pointer;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 1px;
	}

	&.active {
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
	}
}

/* ---------- 中间区域 ---------- */

.panel-stage {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	position: relative;
	min-height: 0;
	padding: 0.1rem 0.75rem 0;
	z-index: 1;
}

.stage-playlist {
	flex: 1 1 auto;
	min-height: 0;
}

.lyric-preview {
	display: flex;
	flex: 1 1 auto;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	padding: 0.1rem 0.15rem;
}

.lyric-lines {
	display: flex;
	flex-direction: column;
	gap: 0.45rem;
	width: 100%;
}

.preview-line {
	overflow: hidden;
	max-height: 3.1em;
	font-size: 0.78rem;
	line-height: 1.5;
	color: var(--c-text-3);
	transition: color 0.25s, opacity 0.25s;

	&.is-past {
		opacity: 0.5;
	}

	&.is-future {
		opacity: 0.72;
	}

	&.is-far {
		opacity: 0.3;
	}

	&.is-current {
		max-height: 3.2em;
		font-size: calc(1.12rem * var(--lyrics-scale, 1));
		font-weight: 600;
		line-height: 1.45;
		text-shadow: 0 1px 0.6rem var(--c-bg-a80);
		color: var(--c-text-1);
	}
}

.karaoke-word {
	position: relative;
	transition: color 0.22s;

	// 唱过的字：主色
	&.sung {
		color: var(--c-primary);
	}

	// 正在唱的字：伪元素按字时值填充，避免逐帧改 DOM
	&.current {
		color: var(--c-text-1);

		&::after {
			content: attr(data-text);
			position: absolute;
			overflow: hidden;
			inset: 0;
			clip-path: inset(0 100% 0 0);
			white-space: pre;
			color: var(--c-primary);
			animation: music-panel-word-fill var(--word-dur, 0.3s) linear forwards;
			pointer-events: none;
		}
	}
}

// HDR 开启时，正在唱的字用 PQ 编码的亮光图片填充
.music-panel.hdr-on .karaoke-word.current::after {
	/* stylelint-disable-next-line property-no-vendor-prefix */
	-webkit-background-clip: text;
	background-clip: text;
	background-image: var(--karaoke-hdr);
	color: transparent;
	-webkit-text-fill-color: transparent;
}

.preview-trans {
	display: block;
	opacity: 0.85;
	margin-top: 0.12em;
	font-size: 0.7em;
	font-weight: 400;
	line-height: 1.45;
	color: var(--c-text-2);
}

.lyric-empty {
	margin: auto;
	padding: 1rem;
	font-size: 0.82rem;
	line-height: 1.6;
	text-align: center;
	color: var(--c-text-3);
}

/* 歌词换行与歌单切换的过渡 */

.line-swap-enter-active,
.line-swap-leave-active,
.panel-view-enter-active,
.panel-view-leave-active {
	transition: opacity 0.18s ease, transform 0.18s ease;
}

.line-swap-enter-from,
.line-swap-leave-to {
	opacity: 0;
	transform: translateY(0.4rem);
}

.panel-view-enter-from,
.panel-view-leave-to {
	opacity: 0;
	transform: translateY(-0.2rem);
}

/* ---------- 更多控制浮层 ---------- */

.more-layer {
	position: absolute;
	inset-inline-end: 0.65rem;
	top: 3.55rem;
	width: min(17.5rem, calc(100% - 1.3rem));
	z-index: 5;
}

.popover-enter-active,
.popover-leave-active {
	transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

.popover-enter-from,
.popover-leave-to {
	opacity: 0;
	transform: translateY(-0.35rem) scale(0.97);
	transform-origin: top right;
}

/* ---------- 进度条 ---------- */

.panel-progress {
	position: relative;
	padding: 0.35rem 0.9rem 0.05rem;
	z-index: 1;
}

.progress-slider {
	display: flex;
	align-items: center;
	height: 1.1rem;
	cursor: pointer;
	touch-action: none;

	&:focus-visible {
		border-radius: 0.5rem;
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 0.15rem;
	}
}

.progress-track {
	position: relative;
	width: 100%;
	height: 0.25rem;
	border-radius: 1rem;
	background-color: color-mix(in srgb, var(--c-text-3) 32%, transparent);
	transition: height 0.15s;
}

.progress-fill {
	position: absolute;
	inset-block: 0;
	inset-inline-start: 0;
	width: 100%;
	border-radius: inherit;
	background: linear-gradient(90deg, var(--c-primary), var(--c-accent, var(--c-primary)));
	transform-origin: inline-start;
	transition: transform 0.2s linear;
	pointer-events: none;
}

.progress-thumb {
	position: absolute;
	inset-block: 50%;
	width: 0.8rem;
	height: 0.8rem;
	border-radius: 50%;
	box-shadow: var(--box-shadow-1);
	background-color: var(--c-text-1);
	transform: translate(-50%, -50%) scale(0);
	transition: transform 0.15s;
	pointer-events: none;
}

.progress-slider:hover,
.progress-slider:focus-visible,
.progress-slider.dragging {
	.progress-track {
		height: 0.35rem;
	}

	.progress-thumb {
		transform: translate(-50%, -50%) scale(1);
	}
}

.time-row {
	display: flex;
	justify-content: space-between;
	padding-top: 0.15rem;

	.time {
		font-size: 0.72rem;
		font-variant-numeric: tabular-nums;
		color: var(--c-text-3);
	}
}

/* ---------- 播放控制 ---------- */

.panel-controls {
	display: flex;
	align-items: center;
	justify-content: space-between;
	position: relative;
	padding: 0.25rem 0.75rem 0.45rem;
	z-index: 1;
}

.ctrl-btn {
	display: grid;
	place-items: center;
	width: 2.2rem;
	height: 2.2rem;
	border-radius: 50%;
	font-size: 1.15rem;
	color: var(--c-text-2);
	transition: color 0.18s, background-color 0.18s, transform 0.12s;
	cursor: pointer;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-text-1);
	}

	&:active {
		transform: scale(0.94);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 1px;
	}

	&.active {
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
	}
}

.play-btn {
	width: 3rem;
	height: 3rem;
	border-radius: 50%;
	box-shadow: var(--box-shadow-2);
	background-color: var(--c-text-1);
	font-size: 1.45rem;
	color: var(--c-bg);

	&:hover {
		background-color: var(--c-text);
		color: var(--c-bg);
	}
}

/* ---------- 底部工具 ---------- */

.panel-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	position: relative;
	padding: 0 0.8rem 0.7rem;
	z-index: 1;
}

.volume-group {
	display: flex;
	flex: 1 1 auto;
	align-items: center;
	gap: 0.3rem;
	min-width: 0;
}

.volume-slider {
	flex: 1 1 auto;
	height: 0.9rem;
	min-width: 3rem;
	max-width: 7rem;
	background: transparent;
	appearance: none;
	cursor: pointer;

	&::-webkit-slider-runnable-track {
		height: 0.22rem;
		border-radius: 1rem;
		background-color: var(--c-bg-soft);
	}

	&::-webkit-slider-thumb {
		width: 0.7rem;
		height: 0.7rem;
		margin-top: -0.24rem;
		border-radius: 50%;
		box-shadow: var(--box-shadow-1);
		background-color: var(--c-primary);
		appearance: none;
	}

	&::-moz-range-track {
		height: 0.22rem;
		border-radius: 1rem;
		background-color: var(--c-bg-soft);
	}

	&::-moz-range-thumb {
		width: 0.7rem;
		height: 0.7rem;
		border: none;
		border-radius: 50%;
		background-color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 2px;
	}
}

.tool-group {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.05rem;
}

.tool-btn {
	display: grid;
	place-items: center;
	width: 2rem;
	height: 2rem;
	border-radius: 50%;
	font-size: 1.05rem;
	color: var(--c-text-2);
	transition: color 0.18s, background-color 0.18s;
	cursor: pointer;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 1px;
	}

	&.active {
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
	}
}

@keyframes music-panel-word-fill {
	from {
		clip-path: inset(0 100% 0 0);
	}

	to {
		clip-path: inset(0 0 0 0);
	}
}

@media (max-width: $breakpoint-mobile) {
	.music-panel {
		height: min(32rem, calc(100vh - 9.5rem));
		height: min(32rem, calc(100dvh - 9.5rem));
	}

	.panel-head {
		padding: 0.75rem 0.6rem 0.45rem 0.75rem;
	}

	.now-cover {
		width: 2.8rem;
		height: 2.8rem;
		border-radius: 0.75rem;
	}

	.panel-stage {
		padding-inline: 0.65rem;
	}

	.panel-progress {
		padding-inline: 0.75rem;
	}

	.panel-controls {
		padding-inline: 0.6rem;
	}

	.panel-footer {
		padding-inline: 0.65rem;
	}

	.ctrl-btn {
		width: 2rem;
		height: 2rem;
		font-size: 1.05rem;
	}

	.play-btn {
		width: 2.7rem;
		height: 2.7rem;
	}

	.more-layer {
		inset-inline-end: 0.5rem;
		top: 3.3rem;
		width: min(17rem, calc(100% - 1rem));
	}
}

@media (max-width: $breakpoint-phone) {
	.panel-head {
		gap: 0.45rem;
	}

	.now-name {
		font-size: 0.88rem;
	}

	.now-artist {
		font-size: 0.72rem;
	}

	.icon-btn {
		width: 1.75rem;
		height: 1.75rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.line-swap-enter-active,
	.line-swap-leave-active,
	.panel-view-enter-active,
	.panel-view-leave-active,
	.popover-enter-active,
	.popover-leave-active {
		transition: opacity 0.2s;
	}

	.progress-fill,
	.progress-thumb,
	.progress-track {
		transition: none;
	}

	.karaoke-word.current::after {
		clip-path: inset(0 0 0 0);
		animation: none;
	}
}
</style>
