<script setup lang="ts">
/**
 * 播放器展开面板：模糊封面底 + 半透明卡片，歌词滚动 / 歌单视图二选一。
 * 歌词直接复用 <BlogMusicLyrics compact>，与沉浸式页面共用弹簧滚动、逐字填充与情绪特效；
 * 所有播放数据都来自 useMusicStore()，这里只负责展示与拖动进度条。
 */
import { formatMusicTime } from '../../stores/music'
import { isHdrDisplay } from '../../utils/hdr'

defineProps<{
	/** 更多控制浮层是否展开 */
	moreOpen: boolean
	/** 中间区域是否显示歌单 */
	playlistOpen: boolean
}>()

const emit = defineEmits<{
	close: []
	toggleMore: []
	closeMore: []
	togglePlaylist: []
}>()

const router = useRouter()
const musicStore = useMusicStore()
const {
	currentSong,
	playing,
	lrcLines,
	lrcIndex,
	wordIndex,
	effects,
	progress,
	progressLabel,
	settings,
	emphasizedWords,
	volume,
	muted,
	status,
	songs,
	playlistLabel,
	lyricStatus,
	mode,
} = storeToRefs(musicStore)

// HDR 歌词：这里只负责检测屏幕能力，逐字填充的 HDR 样式由 <BlogMusicLyrics> 自己处理
const hdrSupported = ref(false)
const hdrActive = computed(() => settings.value.hdr && hdrSupported.value)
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

/** 有歌有词时才交给滚动歌词引擎，否则展示空状态提示 */
const showLyrics = computed(() => !!currentSong.value && lrcLines.value.length > 0)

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

// Tabler 音量图标：volume=双弧（最大）、volume-2=单弧（较小）、volume-off=静音
const volumeIcon = computed(() => {
	if (muted.value || volume.value <= 0)
		return 'tabler:volume-off'
	return volume.value <= 0.5 ? 'tabler:volume-2' : 'tabler:volume'
})

const volumePercent = computed(() => `${Math.round((muted.value ? 0 : volume.value) * 100)}%`)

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

/** 胶囊歌词条显隐（与设置联动） */
function toggleCapsuleLyric() {
	musicStore.setSetting('capsuleLyric', !settings.value.capsuleLyric)
}
</script>

<template>
<section class="music-panel" role="dialog" aria-label="音乐播放器">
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
				<BlogMusicMarquee :text="titleText" :speed="30" />
			</p>
			<div class="now-sub">
				<span class="now-artist" :title="artistText">
					<BlogMusicMarquee :text="artistText" :speed="24" />
				</span>
				<BlogMusicCountdownDots />
			</div>
		</div>
		<div class="panel-actions">
			<button
				class="icon-btn"
				:class="{ active: settings.capsuleLyric }"
				:aria-pressed="settings.capsuleLyric"
				:aria-label="settings.capsuleLyric ? '隐藏胶囊歌词条' : '显示胶囊歌词条'"
				:title="settings.capsuleLyric ? '隐藏胶囊歌词' : '显示胶囊歌词'"
				@click="toggleCapsuleLyric"
			>
				<Icon name="tabler:subtitles" />
			</button>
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

	<!-- 歌词滚动 / 歌单二选一 -->
	<div class="panel-stage">
		<Transition name="panel-view" mode="out-in">
			<BlogMusicPlaylist v-if="playlistOpen" key="playlist" class="stage-playlist" />
			<BlogMusicLyrics
				v-else-if="showLyrics"
				key="lyrics"
				class="stage-lyrics"
				compact
				:lines="lrcLines"
				:effects="effects"
				:active-index="lrcIndex"
				:word-index="wordIndex"
				:hdr="hdrActive"
				:effects-enabled="settings.effects"
				:translate="settings.translate"
				:emphasized="emphasizedWords"
				:anchor="0.5"
				@seek="musicStore.seekTo"
			/>
			<p v-else key="empty" class="lyric-empty">
				{{ emptyHint }}
			</p>
		</Transition>
	</div>

	<!-- 更多控制浮层 -->
	<div v-if="moreOpen" class="more-layer">
		<Transition name="popover" appear>
			<BlogMusicMoreMenu @close="emit('closeMore')" />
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

	<!-- 底部：只剩音量，工具入口统一收进右上角 -->
	<div class="panel-footer">
		<div class="volume-group" :style="{ '--volume-p': volumePercent }">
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
			<span class="volume-value">{{ volumePercent }}</span>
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
	inset-inline: var(--panel-inset-start, 0) var(--panel-inset-end, auto);
	bottom: calc(100% + 0.75rem);
	width: var(--panel-width);
	height: min(34rem, calc(100vh - 10.5rem));
	height: min(34rem, calc(100dvh - 10.5rem));
	border: 1px solid var(--c-border);
	border-radius: var(--panel-radius);
	box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	background-color: var(--c-bg-a80);
	backdrop-filter: blur(1.1rem) saturate(1.15);

	// 伸缩锚点由胶囊停靠方向决定：左下角（默认）/ 右下角（停靠右侧）
	transform-origin: var(--panel-origin, bottom left);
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
			var(--panel-veil, var(--c-bg-a50)) 0%,
			var(--panel-veil, var(--c-bg-a50)) 42%,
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

// 歌名/歌手交给 <BlogMusicMarquee>：超长时缓慢横向滚动，不再省略号截断
.now-name {
	overflow: hidden;
	min-width: 0;
	font-size: 0.95rem;
	font-weight: 650;
	line-height: 1.3;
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
	flex: 1 1 auto;
	overflow: hidden;
	min-width: 0;
	font-size: 0.76rem;
	line-height: 1.45;
	color: var(--c-text-2);
}

.panel-actions {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0;
	margin-inline-end: -0.25rem;
}

.icon-btn {
	display: grid;
	place-items: center;
	width: 1.85rem;
	height: 1.85rem;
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

// 滚动歌词引擎：撑满中间区域，弹簧滚动需要确定高度
.stage-lyrics {
	flex: 1 1 auto;
	min-height: 0;
}

.lyric-empty {
	margin: auto;
	padding: 1rem;
	font-size: 0.82rem;
	line-height: 1.6;
	text-align: center;
	color: var(--c-text-3);
}

/* 歌单视图与歌词视图切换的过渡 */

.panel-view-enter-active,
.panel-view-leave-active {
	transition: opacity 0.18s ease, transform 0.18s ease;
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
	transform-origin: 0 50%;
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

/* ---------- 底部音量 ---------- */

.panel-footer {
	display: flex;
	align-items: center;
	position: relative;
	padding: 0 0.8rem 0.7rem;
	z-index: 1;
}

.volume-group {
	display: flex;
	flex: 1 1 auto;
	align-items: center;
	gap: 0.35rem;
	min-width: 0;
}

.volume-value {
	flex-shrink: 0;
	min-width: 2.2rem;
	font-size: 0.7rem;
	font-variant-numeric: tabular-nums;
	text-align: end;
	color: var(--c-text-3);
}

// 音量滑杆：轨道用主色蓝色按比例填充（--volume-p），滑块只在 hover/focus 时出现
.volume-slider {
	flex: 1 1 auto;
	height: 0.9rem;
	min-width: 3rem;
	max-width: 8rem;
	background: transparent;
	appearance: none;
	cursor: pointer;

	&::-webkit-slider-runnable-track {
		height: 0.22rem;
		border-radius: 1rem;
		background:
			linear-gradient(
				to right,
				var(--c-primary) var(--volume-p, 0%),
				color-mix(in srgb, var(--c-text-3) 32%, transparent) var(--volume-p, 0%)
			);
	}

	&::-webkit-slider-thumb {
		opacity: 0;
		width: 0.7rem;
		height: 0.7rem;
		margin-top: -0.24rem;
		border-radius: 50%;
		box-shadow: var(--box-shadow-1);
		background-color: var(--c-primary);
		transition: opacity 0.18s;
		appearance: none;
	}

	&::-moz-range-track {
		height: 0.22rem;
		border-radius: 1rem;
		background-color: color-mix(in srgb, var(--c-text-3) 32%, transparent);
	}

	&::-moz-range-progress {
		height: 0.22rem;
		border-radius: 1rem;
		background-color: var(--c-primary);
	}

	&::-moz-range-thumb {
		opacity: 0;
		width: 0.7rem;
		height: 0.7rem;
		border: none;
		border-radius: 50%;
		background-color: var(--c-primary);
		transition: opacity 0.18s;
	}

	&:hover,
	&:focus-visible {
		&::-webkit-slider-thumb {
			opacity: 1;
		}

		&::-moz-range-thumb {
			opacity: 1;
		}
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 2px;
	}
}

.tool-btn {
	display: grid;
	flex-shrink: 0;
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
		width: 1.72rem;
		height: 1.72rem;
		font-size: 0.9rem;
	}

	.panel-actions {
		margin-inline-end: -0.35rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.panel-view-enter-active,
	.panel-view-leave-active,
	.popover-enter-active,
	.popover-leave-active {
		transition: opacity 0.2s;
	}

	.panel-view-enter-from,
	.panel-view-leave-to,
	.popover-enter-from,
	.popover-leave-to {
		transform: none;
	}

	.progress-fill,
	.progress-thumb,
	.progress-track,
	.volume-slider {
		transition: none;
	}
}
</style>
