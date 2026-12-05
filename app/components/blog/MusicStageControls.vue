<script setup lang="ts">
/**
 * 播放页底部控制条：进度拖拽 + 传输键 + 音量 + 快捷工具。
 * 桌面端控制簇与上方封面列对齐（参考图五），移动端整条铺满（参考图六）。
 */
import { formatMusicTime } from '~/stores/music'

const props = withDefaults(defineProps<{
	/** 歌词字号档位 0/1/2 */
	lyricScale?: number
	/** 当前屏幕是否支持 HDR 亮屏 */
	hdrSupported?: boolean
	/** 封面栏被收起时，控制簇居中放宽 */
	coverHidden?: boolean
}>(), {
	lyricScale: 1,
	hdrSupported: false,
	coverHidden: false,
})

const emit = defineEmits<{
	openPlaylist: []
	cycleFont: []
	share: []
}>()

const store = useMusicStore()
const { playing, currentSec, duration, mode, volume, muted, settings } = storeToRefs(store)

const trackEl = useTemplateRef<HTMLDivElement>('track')
const toolsAnchor = useTemplateRef<HTMLDivElement>('tools-anchor')

const toolsOpen = ref(false)
const dragging = ref(false)
const previewRatio = ref<number | null>(null)

const fontLabels = ['小', '中', '大'] as const

const MODE_META = {
	list: { icon: 'tabler:repeat', label: '列表循环' },
	single: { icon: 'tabler:repeat-once', label: '单曲循环' },
	random: { icon: 'tabler:arrows-shuffle', label: '随机播放' },
} as const

const modeMeta = computed(() => MODE_META[mode.value] ?? MODE_META.list)
const modeTitle = computed(() => `播放模式：${modeMeta.value.label}`)
const fontTitle = computed(() => `歌词字号：${fontLabels[props.lyricScale] ?? '中'}`)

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
const volumePercent = computed(() => `${Math.round(volumeValue.value * 100)}%`)
const volumeIcon = computed(() => {
	if (volumeValue.value <= 0.001)
		return 'tabler:volume-off'
	return volumeValue.value < 0.5 ? 'tabler:volume' : 'tabler:volume-2'
})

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
	toolsOpen.value = false
	emit('openPlaylist')
}

onClickOutside(toolsAnchor, () => {
	toolsOpen.value = false
})

useEventListener('keydown', (e) => {
	if (e.key === 'Escape' && toolsOpen.value) {
		e.stopPropagation()
		toolsOpen.value = false
	}
})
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
					<button type="button" class="transport-btn play-btn" :aria-label="playing ? '暂停' : '播放'" @click="store.togglePlay()">
						<Icon :name="playing ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'" />
					</button>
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
					:title="muted ? '取消静音' : '静音'"
					:aria-label="muted ? '取消静音' : '静音'"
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

			<div class="quick-tools">
				<button
					type="button"
					class="ghost-btn"
					:class="{ active: settings.translate }"
					:aria-pressed="settings.translate"
					title="翻译歌词"
					aria-label="翻译歌词"
					@click="store.setSetting('translate', !settings.translate)"
				>
					<Icon name="tabler:language" />
				</button>
				<button
					type="button"
					class="ghost-btn"
					:class="{ active: settings.effects }"
					:aria-pressed="settings.effects"
					title="歌词情绪特效"
					aria-label="歌词情绪特效"
					@click="store.setSetting('effects', !settings.effects)"
				>
					<Icon name="tabler:sparkles" />
				</button>
				<button
					type="button"
					class="ghost-btn"
					:title="fontTitle"
					:aria-label="fontTitle"
					@click="emit('cycleFont')"
				>
					<Icon name="tabler:letter-case" />
				</button>

				<div ref="tools-anchor" class="tools-anchor">
					<button
						type="button"
						class="ghost-btn more-btn"
						:class="{ active: toolsOpen }"
						aria-haspopup="dialog"
						:aria-expanded="toolsOpen"
						title="更多工具"
						aria-label="更多工具"
						@click="toolsOpen = !toolsOpen"
					>
						<Icon name="tabler:dots" />
					</button>

					<Transition name="tools-pop">
						<div v-if="toolsOpen" class="tools-pop-wrap">
							<BlogMusicStageTools
								:hdr-supported="hdrSupported"
								:lyric-scale="lyricScale"
								@close="toolsOpen = false"
								@cycle-font="emit('cycleFont')"
								@share="emit('share')"
							/>
						</div>
					</Transition>
				</div>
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
	grid-template-columns: var(--stage-cover-col, clamp(19rem, 29vw, 30rem)) minmax(0, 1fr);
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
	box-shadow: 0 0 0.6rem rgb(168 192 255 / 35%);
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
	box-shadow: 0 0 0 0.24rem rgb(255 255 255 / 16%), 0 0.2rem 0.5rem rgb(0 0 0 / 40%);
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
}

// ---------- 工具行 ----------

.utility {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
	margin-top: 0.55rem;
}

.volume-group,
.quick-tools {
	display: flex;
	align-items: center;
}

.volume-group {
	gap: 0.15rem;
	min-width: 0;
}

.quick-tools {
	gap: 0.2rem;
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

	&.active {
		background: rgb(168 192 255 / 14%);
		color: var(--stage-accent, #A8C0FF);
	}
}

.more-btn {
	border: 1px solid rgb(255 255 255 / 22%);
}

.volume-slider {
	width: clamp(4rem, 7vw, 6rem);
	height: 1.4rem;
	background: transparent;
	appearance: none;
	cursor: pointer;

	&::-webkit-slider-runnable-track {
		height: 0.25rem;
		border-radius: 1rem;
		background:
			linear-gradient(
				to right,
				var(--stage-ink, #F7F8FF) var(--volume-p, 60%),
				rgb(255 255 255 / 22%) var(--volume-p, 60%)
			);
	}

	&::-webkit-slider-thumb {
		opacity: 0;
		width: 0.7rem;
		height: 0.7rem;
		margin-top: -0.225rem;
		border: none;
		border-radius: 50%;
		background: var(--stage-ink, #F7F8FF);
		transition: opacity 0.2s;
		appearance: none;
	}

	&:hover::-webkit-slider-thumb,
	&:focus-visible::-webkit-slider-thumb {
		opacity: 1;
	}

	&::-moz-range-track {
		height: 0.25rem;
		border-radius: 1rem;
		background: rgb(255 255 255 / 22%);
	}

	&::-moz-range-progress {
		height: 0.25rem;
		border-radius: 1rem;
		background: var(--stage-ink, #F7F8FF);
	}

	&::-moz-range-thumb {
		width: 0.7rem;
		height: 0.7rem;
		border: none;
		border-radius: 50%;
		background: var(--stage-ink, #F7F8FF);
	}

	&:focus-visible {
		border-radius: 1rem;
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 0.25rem;
	}
}

// ---------- 更多工具浮层 ----------

.tools-anchor {
	display: inline-flex;
	position: relative;
}

.tools-pop-wrap {
	position: absolute;
	inset-block-end: calc(100% + 0.7rem);
	inset-inline-end: 0;
	z-index: 12;
}

.tools-pop-enter-active,
.tools-pop-leave-active {
	transform-origin: bottom right;
	transition: opacity 0.22s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.tools-pop-enter-from,
.tools-pop-leave-to {
	opacity: 0;
	transform: translateY(0.5rem) scale(0.96);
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
		height: 1.45rem;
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
		margin-top: 0.35rem;
	}

	.ghost-btn {
		width: 2.1rem;
		height: 2.1rem;
	}

	.volume-slider {
		width: 3.6rem;
	}

	.tools-pop-wrap {
		inset-inline-end: -0.2rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.progress-fill,
	.progress-thumb,
	.transport-btn,
	.ghost-btn {
		transition: none;
	}

	.tools-pop-enter-active,
	.tools-pop-leave-active {
		transition: opacity 0.15s;
	}

	.tools-pop-enter-from,
	.tools-pop-leave-to {
		transform: none;
	}
}
</style>
