<script setup lang="ts">
/**
 * 播放页底部控制条：进度拖拽 + 传输键 + 音量。
 * 自动播放被浏览器拦截时，播放键自带脉冲光环与「点按开始播放」提示，点一下即开始；
 * 音频元信息没拿到（duration === 0）时，点按播放键会就地重新载入当前歌曲。
 * 工具入口不在这里：由页面顶栏右侧的「工具」按钮打开。
 */
import { formatMusicTime } from '~/stores/music'

const props = withDefaults(defineProps<{
	/** 自动播放被拦截：播放键脉冲提示「点按开始播放」 */
	needsGesture?: boolean
	/** 音频元信息加载失败（duration === 0）：点播放键重试 */
	audioFailed?: boolean
	/** 封面栏被收起时，控制簇居中放宽 */
	coverHidden?: boolean
}>(), {
	needsGesture: false,
	audioFailed: false,
	coverHidden: false,
})

const emit = defineEmits<{
	openPlaylist: []
}>()

const store = useMusicStore()
const { playing, currentSec, duration, mode, volume, muted } = storeToRefs(store)
const toast = useToast()

const trackEl = useTemplateRef<HTMLDivElement>('track')

const retrying = ref(false)
const dragging = ref(false)
const previewRatio = ref<number | null>(null)

const MODE_META = {
	list: { icon: 'tabler:repeat', label: '列表循环' },
	single: { icon: 'tabler:repeat-once', label: '单曲循环' },
	random: { icon: 'tabler:arrows-shuffle', label: '随机播放' },
} as const

const modeMeta = computed(() => MODE_META[mode.value] ?? MODE_META.list)
const modeTitle = computed(() => `播放模式：${modeMeta.value.label}`)

/** 是否该把「点按开始播放」作为播放键的补充说明 */
const showGestureHint = computed(() => props.needsGesture && !playing.value)
const showAudioHint = computed(() => props.audioFailed && !playing.value)
const playDescription = computed(() => {
	if (showAudioHint.value)
		return 'stage-audio-note'
	if (showGestureHint.value)
		return 'stage-gesture-hint'
	return undefined
})
const playTitle = computed(() => showGestureHint.value ? '点按开始播放' : playing.value ? '暂停' : '播放')
const playIcon = computed(() => {
	if (retrying.value)
		return 'tabler:loader-2'
	return playing.value ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'
})

const ratio = computed(() => {
	if (previewRatio.value !== null)
		return previewRatio.value
	if (!duration.value)
		return 0
	return Math.min(1, Math.max(0, currentSec.value / duration.value))
})

const previewSec = computed(() => previewRatio.value !== null
	? previewRatio.value * (duration.value || 0)
	: currentSec.value)

const currentLabel = computed(() => formatMusicTime(previewSec.value))
const durationLabel = computed(() => formatMusicTime(duration.value))

const volumeValue = computed(() => muted.value ? 0 : volume.value)
const volumePercent = computed(() => `${(volumeValue.value * 100).toFixed(2)}%`)
// Tabler：volume 两条弧（响）、volume-2 一条弧（轻）、volume-off 静音
const volumeIcon = computed(() => {
	if (volumeValue.value <= 0.001)
		return 'tabler:volume-off'
	return volumeValue.value <= 0.5 ? 'tabler:volume-2' : 'tabler:volume'
})
const volumeTitle = computed(() => {
	if (volumeValue.value <= 0.001)
		return '取消静音'
	return muted.value ? '取消静音' : '静音'
})

// ---------- 播放键：被拦截就提示，元信息缺失就重载 ----------

async function onPlayClick() {
	if (retrying.value)
		return
	if (playing.value) {
		store.pause()
		return
	}
	const song = store.currentSong
	if (!song)
		return
	// 直链失效时连 duration 都拿不到：点一下就地重新载入，而不是静静地失败
	if (store.duration <= 0) {
		retrying.value = true
		const resume = store.currentSec > 1 ? store.currentSec : 0
		const ok = await store.playSongById(song.id, resume)
		retrying.value = false
		if (!ok)
			toast.show('音频加载失败，检查网络后再试', { icon: 'tabler:alert-triangle' })
		return
	}
	store.play()
}

// ---------- 进度条：拖动预览 + 松手落点 ----------

function pointerRatio(e: PointerEvent): number {
	const el = trackEl.value
	if (!el)
		return 0
	const rect = el.getBoundingClientRect()
	if (rect.width <= 0)
		return 0
	return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
}

function onTrackDown(e: PointerEvent) {
	if (duration.value <= 0)
		return
	if (e.pointerType === 'mouse' && e.button !== 0)
		return
	dragging.value = true
	previewRatio.value = pointerRatio(e)
	trackEl.value?.setPointerCapture(e.pointerId)
	e.preventDefault()
}

function onTrackMove(e: PointerEvent) {
	if (!dragging.value)
		return
	previewRatio.value = pointerRatio(e)
}

function onTrackUp(e: PointerEvent) {
	if (!dragging.value)
		return
	const value = pointerRatio(e)
	dragging.value = false
	previewRatio.value = null
	trackEl.value?.releasePointerCapture?.(e.pointerId)
	store.seekToRatio(value)
}

function onTrackCancel(e: PointerEvent) {
	if (!dragging.value)
		return
	dragging.value = false
	previewRatio.value = null
	trackEl.value?.releasePointerCapture?.(e.pointerId)
}

function onTrackKey(e: KeyboardEvent) {
	const stepSec = 5
	if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
		e.preventDefault()
		store.seekTo(store.currentSec + (e.key === 'ArrowLeft' ? -stepSec : stepSec))
	}
	else if (e.key === 'Home') {
		e.preventDefault()
		store.seekTo(0)
	}
	else if (e.key === 'End') {
		e.preventDefault()
		store.seekTo(store.duration)
	}
}

function onVolumeInput(e: Event) {
	store.setVolume(Number((e.target as HTMLInputElement).value))
}

function openPlaylist() {
	emit('openPlaylist')
}
</script>

<template>
<footer class="stage-controls" :class="{ 'is-wide': coverHidden }">
	<div class="controls-inner">
		<div class="controls-main">
			<div class="controls-cluster">
				<div class="progress-block">
					<div
						ref="track"
						class="progress-track"
						:class="{ dragging }"
						role="slider"
						tabindex="0"
						aria-label="播放进度，左右方向键微调 5 秒"
						aria-valuemin="0"
						:aria-valuemax="Math.round(duration)"
						:aria-valuenow="Math.round(previewSec)"
						:aria-valuetext="`${currentLabel} / ${durationLabel}`"
						@pointerdown="onTrackDown"
						@pointermove="onTrackMove"
						@pointerup="onTrackUp"
						@pointercancel="onTrackCancel"
						@keydown="onTrackKey"
					>
						<span class="progress-rail" aria-hidden="true" />
						<span class="progress-fill" :style="{ transform: `scaleX(${ratio})` }" aria-hidden="true" />
						<span class="progress-thumb" :style="{ insetInlineStart: `${ratio * 100}%` }" aria-hidden="true" />
					</div>
					<div class="progress-meta">
						<span class="time-label">{{ currentLabel }}</span>
						<span class="time-label">{{ durationLabel }}</span>
					</div>
				</div>

				<div class="transport">
					<button type="button" class="transport-btn" :title="modeTitle" aria-label="切换播放模式" @click="store.cycleMode()">
						<Icon :name="modeMeta.icon" />
					</button>
					<button type="button" class="transport-btn" title="上一首" aria-label="上一首" @click="store.step(-1)">
						<Icon name="tabler:player-skip-back-filled" />
					</button>
					<div class="play-wrap">
						<button
							type="button"
							class="transport-btn play-btn"
							:class="{ 'needs-gesture': showGestureHint, 'is-retrying': retrying }"
							:title="playTitle"
							:aria-label="playing ? '暂停' : '播放'"
							:aria-describedby="playDescription"
							@click="onPlayClick"
						>
							<Icon :name="playIcon" />
						</button>
						<p v-if="showAudioHint" id="stage-audio-note" class="play-hint is-warning" role="status">
							<Icon class="hint-icon" name="tabler:alert-triangle" />
							<span>音频没准备好 · 点按重试</span>
						</p>
						<p v-else-if="showGestureHint" id="stage-gesture-hint" class="play-hint" role="status">
							<span class="hint-dot" aria-hidden="true" />
							<span>点按开始播放</span>
						</p>
					</div>
					<button type="button" class="transport-btn" title="下一首" aria-label="下一首" @click="store.stepNext()">
						<Icon name="tabler:player-skip-forward-filled" />
					</button>
					<button type="button" class="transport-btn" title="播放列表" aria-label="打开播放列表" @click="openPlaylist">
						<Icon name="tabler:playlist" />
					</button>
				</div>
			</div>
			<div class="controls-spacer" aria-hidden="true" />
		</div>

		<div class="utility">
			<div class="volume-group">
				<button
					type="button"
					class="ghost-btn"
					:title="volumeTitle"
					:aria-label="volumeTitle"
					@click="store.toggleMute()"
				>
					<Icon :name="volumeIcon" />
				</button>
				<input
					class="volume-slider"
					type="range"
					min="0"
					max="1"
					step="0.02"
					:value="volumeValue"
					:style="{ '--volume-p': volumePercent }"
					aria-label="音量"
					@input="onVolumeInput"
				>
			</div>
		</div>
	</div>
</footer>
</template>

<style lang="scss" scoped>
.stage-controls {
	flex: none;
	position: relative;
	padding: 0.3rem var(--stage-pad-x, clamp(2rem, 6vw, 8rem)) calc(1.1rem + env(safe-area-inset-bottom));
	background: linear-gradient(to top, rgb(5 7 16 / 92%) 10%, rgb(5 7 16 / 48%) 64%, rgb(5 7 16 / 0%) 100%);
	z-index: 3; // 高于背景层，否则会被模糊封面纱幕盖住
}

.controls-inner {
	width: 100%;
}

.controls-main {
	display: grid;
	grid-template-columns: var(--stage-cover-col, clamp(17.5rem, 27vw, 25rem)) minmax(0, 1fr);
	gap: var(--stage-gap, clamp(2rem, 5vw, 5rem));
}

.controls-cluster {
	display: flex;
	flex-direction: column;
	gap: clamp(0.7rem, 1.4vh, 1.1rem);
	min-width: 0;
}

.controls-spacer {
	min-width: 0;
}

// 封面收起时，控制簇居中放宽
.stage-controls.is-wide .controls-main {
	grid-template-columns: minmax(0, 1fr);
}

.stage-controls.is-wide .controls-cluster {
	width: 100%;
	max-width: 32rem;
	margin-inline: auto;
}

// ---------- 进度条 ----------

.progress-block {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
}

.progress-track {
	display: flex;
	align-items: center;
	position: relative;
	height: 1.3rem;
	cursor: pointer;
	touch-action: none;

	&:focus-visible {
		border-radius: 0.5rem;
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 0.35rem;
	}
}

.progress-rail,
.progress-fill {
	position: absolute;
	inset-inline: 0;
	height: 0.3rem;
	border-radius: 1rem;
}

.progress-rail {
	background: rgb(255 255 255 / 22%);
}

.progress-fill {
	box-shadow: 0 0 0.6rem rgb(168 192 255 / 40%);
	background: linear-gradient(90deg, #E6ECFF, #A8C0FF);
	transform-origin: left center;
	transition: transform 0.2s linear;
}

.progress-thumb {
	position: absolute;
	opacity: 0;
	inset-block-start: 50%;
	width: 0.8rem;
	height: 0.8rem;
	border-radius: 50%;
	box-shadow: 0 0 0 0.24rem rgb(168 192 255 / 22%), 0 0.2rem 0.5rem rgb(0 0 0 / 40%);
	background: #FFF;
	transform: translate(-50%, -50%) scale(0.7);
	transition: opacity 0.2s, transform 0.2s;
}

.progress-track:hover .progress-thumb,
.progress-track:focus-visible .progress-thumb,
.progress-track.dragging .progress-thumb {
	opacity: 1;
	transform: translate(-50%, -50%) scale(1);
}

.progress-meta {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-inline: 0.1rem;
	font-size: 0.72rem;
	font-variant-numeric: tabular-nums;
	letter-spacing: 0.02em;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

// ---------- 传输键 ----------

.transport {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
}

.transport-btn {
	display: grid;
	place-items: center;
	width: 2.6rem;
	height: 2.6rem;
	border-radius: 50%;
	font-size: 1.3rem;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: color 0.2s, background-color 0.2s, transform 0.2s;

	&:hover {
		background: rgb(255 255 255 / 8%);
		color: var(--stage-ink, #F7F8FF);
	}

	&:active {
		transform: scale(0.94);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
}

.play-btn {
	position: relative;
	width: 3.9rem;
	height: 3.9rem;
	box-shadow:
		0 0.9rem 2.2rem rgb(0 0 0 / 38%),
		inset 0 -0.12rem 0.25rem rgb(10 16 34 / 14%);
	background: #F7F8FF;
	font-size: 1.5rem;
	color: #0C1122;

	&:hover {
		background: #FFF;
		color: #0C1122;
		transform: translateY(-1px) scale(1.02);
	}

	&:active {
		transform: scale(0.96);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 3px;
	}

	// 自动播放被拦截：一圈向外扩散的光环，把「点这里」这件事交给播放键自己
	&.needs-gesture {
		box-shadow:
			0 0 0 1px rgb(168 192 255 / 55%),
			0 0.9rem 2.2rem rgb(0 0 0 / 38%),
			0 0 2.2rem rgb(168 192 255 / 38%);

		&::after {
			content: "";
			position: absolute;
			inset: -0.42rem;
			border: 1px solid rgb(168 192 255 / 62%);
			border-radius: 50%;
			animation: play-halo 2.2s ease-out infinite;
			pointer-events: none;
		}
	}

	&.is-retrying {
		cursor: progress;

		.iconify {
			animation: play-spin 0.9s linear infinite;
		}
	}
}

// ---------- 工具行（左侧音量 + 右侧轻提示） ----------

.utility {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.8rem;
	min-height: 2.2rem;
	margin-top: 0.55rem;
}

.volume-group {
	display: flex;
	align-items: center;
	gap: 0.15rem;
	min-width: 0;
}

.ghost-btn {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 2.2rem;
	height: 2.2rem;
	border-radius: 50%;
	font-size: 1.1rem;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: background-color 0.2s, color 0.2s, transform 0.2s;

	&:hover {
		background: rgb(255 255 255 / 9%);
		color: var(--stage-ink, #F7F8FF);
	}

	&:active {
		transform: scale(0.93);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
}

// 音量比例用蓝色填充整条轨道，而不是只靠一颗小圆点
.volume-slider {
	width: clamp(4rem, 7vw, 6rem);
	height: 1.4rem;
	background: transparent;
	appearance: none;
	cursor: pointer;

	&::-webkit-slider-runnable-track {
		height: 0.28rem;
		border-radius: 1rem;
		box-shadow: 0 0 0.45rem rgb(168 192 255 / 25%);
		background:
			linear-gradient(
				to right,
				#E6ECFF 0%,
				var(--stage-accent, #A8C0FF) var(--volume-p, 60%),
				rgb(255 255 255 / 20%) var(--volume-p, 60%)
			);
	}

	&::-webkit-slider-thumb {
		opacity: 0;
		width: 0.7rem;
		height: 0.7rem;
		margin-top: -0.21rem;
		border: none;
		border-radius: 50%;
		background: #FFF;
		transition: opacity 0.2s;
		appearance: none;
	}

	&:hover::-webkit-slider-thumb,
	&:focus-visible::-webkit-slider-thumb {
		opacity: 1;
	}

	&::-moz-range-track {
		height: 0.28rem;
		border-radius: 1rem;
		background: rgb(255 255 255 / 20%);
	}

	&::-moz-range-progress {
		height: 0.28rem;
		border-radius: 1rem;
		background: linear-gradient(90deg, #E6ECFF, var(--stage-accent, #A8C0FF));
	}

	&::-moz-range-thumb {
		width: 0.7rem;
		height: 0.7rem;
		border: none;
		border-radius: 50%;
		background: #FFF;
	}

	&:focus-visible {
		border-radius: 1rem;
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 0.25rem;
	}
}

.play-wrap {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	position: relative;
}

.play-hint {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	position: absolute;
	inset-block-start: calc(100% + 0.55rem);
	inset-inline-start: 50%;
	padding: 0.24em 0.72em;
	border: 1px solid rgb(168 192 255 / 26%);
	border-radius: 2em;
	box-shadow: 0 0.5rem 1.4rem rgb(3 5 14 / 46%);
	background: rgb(12 16 30 / 92%);
	font-size: 0.68rem;
	letter-spacing: 0.05em;
	white-space: nowrap;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transform: translateX(-50%);
	pointer-events: none;
	z-index: 4;

	&.is-warning {
		border-color: rgb(243 198 143 / 28%);
		color: #F3C68F;

		.hint-icon {
			font-size: 0.88rem;
		}
	}
}

.hint-dot {
	width: 0.4rem;
	height: 0.4rem;
	border-radius: 50%;
	box-shadow: 0 0 0.6rem rgb(168 192 255 / 85%);
	background: var(--stage-accent, #A8C0FF);
	animation: hint-breathe 1.8s ease-in-out infinite;
}

@keyframes play-halo {
	0% {
		opacity: 0.75;
		transform: scale(0.92);
	}

	70%,
	100% {
		opacity: 0;
		transform: scale(1.28);
	}
}

@keyframes play-spin {
	to {
		transform: rotate(360deg);
	}
}

@keyframes hint-breathe {
	0%,
	100% {
		opacity: 0.55;
		transform: scale(0.85);
	}

	50% {
		opacity: 1;
		transform: scale(1);
	}
}

@media (max-width: $breakpoint-mobile) {
	.stage-controls {
		padding: 0.15rem 1.05rem calc(0.7rem + env(safe-area-inset-bottom));
		background: linear-gradient(to top, rgb(5 7 16 / 94%) 18%, rgb(5 7 16 / 56%) 68%, rgb(5 7 16 / 0%) 100%);
	}

	.controls-main {
		display: block;
	}

	.controls-spacer {
		display: none;
	}

	.controls-cluster,
	.stage-controls.is-wide .controls-cluster {
		width: 100%;
		max-width: none;
	}

	.progress-track {
		height: 2.15rem;
	}

	.progress-rail,
	.progress-fill {
		height: 0.26rem;
	}

	.progress-meta {
		font-size: 0.68rem;
	}

	.transport {
		gap: 0.15rem;
	}

	.transport-btn {
		width: 2.5rem;
		height: 2.5rem;
	}

	.play-btn {
		width: 3.6rem;
		height: 3.6rem;
	}

	.utility {
		gap: 0.6rem;
		min-height: 2.5rem;
		margin-top: 0.3rem;
	}

	.ghost-btn {
		width: 2.5rem;
		height: 2.5rem;
	}

	.volume-slider {
		width: 4.2rem;
		height: 2.5rem;
	}

	.play-hint {
		font-size: 0.64rem;
	}
}

@media (max-width: $breakpoint-phone) {
	.play-hint span:last-child {
		overflow: hidden;
		max-width: 9rem;
		text-overflow: ellipsis;
	}
}

@media (prefers-reduced-motion: reduce) {
	.progress-fill,
	.progress-thumb,
	.transport-btn,
	.ghost-btn {
		transition: none;
	}

	.play-btn.needs-gesture::after,
	.hint-dot,
	.play-btn.is-retrying .iconify {
		animation: none;
	}

	.play-btn.needs-gesture::after {
		opacity: 0.5;
	}
}
</style>
