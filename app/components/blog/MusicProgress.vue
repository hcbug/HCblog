<script setup lang="ts">
import { formatMusicTime } from '~/stores/music'

const props = withDefaults(defineProps<{
	/** 小窗样式：左侧显示「剩余时间」、时间贴边 */
	compact?: boolean
}>(), {
	compact: false,
})

const store = useMusicStore()
const { currentSec, duration, chorusRange } = storeToRefs(store)
const trackEl = useTemplateRef<HTMLDivElement>('track')
const pointer = ref<number | null>(null)
const dragging = computed(() => pointer.value !== null)
const previewRatio = ref<number | null>(null)
/** 进度条上标出网易云高潮（副歌）区间 */
const chorusStyle = computed(() => {
	const range = chorusRange.value
	if (!range || duration.value <= 0)
		return null
	const start = Math.max(0, Math.min(1, range.start / duration.value))
	const end = Math.max(start, Math.min(1, range.end / duration.value))
	if (end - start < 0.01)
		return null
	return {
		insetInlineStart: `${(start * 100).toFixed(2)}%`,
		width: `${((end - start) * 100).toFixed(2)}%`,
	}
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
/** 小窗左侧显示距离结束还有多久 */
const leftLabel = computed(() => props.compact && duration.value > 0
	? `-${formatMusicTime(Math.max(0, (duration.value || 0) - previewSec.value))}`
	: currentLabel.value)
/** 让圆点始终落在轨道内，不会在 0% / 100% 时压到两侧的时间文字 */
const thumbPos = computed(() => `clamp(0.44rem, ${(ratio.value * 100).toFixed(2)}%, calc(100% - 0.44rem))`)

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
	if (!e.isPrimary || dragging.value || duration.value <= 0)
		return
	if (e.pointerType === 'mouse' && e.button !== 0)
		return
	pointer.value = e.pointerId
	previewRatio.value = pointerRatio(e)
	trackEl.value?.setPointerCapture(e.pointerId)
	e.preventDefault()
}

function onTrackMove(e: PointerEvent) {
	if (pointer.value !== e.pointerId)
		return
	previewRatio.value = pointerRatio(e)
}

function onTrackUp(e: PointerEvent) {
	if (pointer.value !== e.pointerId)
		return
	const value = pointerRatio(e)
	pointer.value = null
	previewRatio.value = null
	trackEl.value?.releasePointerCapture?.(e.pointerId)
	store.seekToRatio(value)
}

function onTrackCancel(e: PointerEvent) {
	if (pointer.value !== e.pointerId)
		return
	pointer.value = null
	previewRatio.value = null
	trackEl.value?.releasePointerCapture?.(e.pointerId)
}

function onTrackKey(e: KeyboardEvent) {
	const offsets: Record<string, number> = {
		ArrowLeft: -5,
		ArrowRight: 5,
		ArrowDown: -5,
		ArrowUp: 5,
		PageDown: -15,
		PageUp: 15,
	}
	const offset = offsets[e.key]
	if (typeof offset === 'number') {
		e.preventDefault()
		store.seekTo(store.currentSec + offset)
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
</script>

<template>
<div class="progress-block">
	<span class="time-label current" :class="{ previewing: previewRatio !== null }">{{ leftLabel }}</span>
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
		@lostpointercapture="onTrackCancel"
		@keydown="onTrackKey"
	>
		<span class="progress-rail" aria-hidden="true">
			<span v-if="chorusStyle" class="progress-chorus" :style="chorusStyle" />
		</span>
		<span class="progress-fill" :style="{ transform: `scaleX(${ratio})` }" aria-hidden="true" />
		<span class="progress-thumb" :style="{ insetInlineStart: thumbPos }" aria-hidden="true" />
	</div>
	<span class="time-label total">{{ durationLabel }}</span>
</div>
</template>

<style lang="scss" scoped>
// ---------- 进度条：时间在两侧，轨道居中拉满 ----------

.progress-block {
	display: grid;
	grid-template-columns: 2.9rem minmax(0, 1fr) 2.9rem;
	align-items: center;
	gap: clamp(0.5rem, 1.2vw, 1rem);
}

.time-label {
	font-size: 0.76rem;
	font-weight: 500;
	font-variant-numeric: tabular-nums;
	letter-spacing: 0.04em;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
	user-select: none;

	&.current {
		text-align: end;
		color: var(--stage-ink-2, rgb(233 236 255 / 74%));
		transition: color 0.2s;
	}

	&.current.previewing {
		color: var(--stage-accent, #A8C0FF);
	}

	&.total {
		text-align: start;
	}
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
	height: 0.32rem;
	border-radius: 1rem;
}

.progress-rail {
	overflow: hidden;
	box-shadow: 0 0.18rem 0.55rem rgb(0 0 0 / 30%);
	background: rgb(255 255 255 / 18%);
}

// 网易云标注的副歌区间：轨道上更亮的一段
.progress-chorus {
	position: absolute;
	inset-block: 0;
	border-radius: 1rem;
	box-shadow: 0 0 0.7rem rgb(255 255 255 / 22%);
	background: rgb(255 255 255 / 40%);
}

.progress-fill {
	box-shadow: 0 0 0.6rem rgb(168 192 255 / 40%), 0 0.16rem 0.5rem rgb(0 0 0 / 28%);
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

.progress-track.dragging .progress-fill {
	transition: none;
}

.compact {
	--stage-ink-2: var(--c-text-1);
	--stage-ink-3: var(--c-text-2);

	grid-template-columns: 2.7rem minmax(0, 1fr) 2.7rem;
	gap: 0.3rem;
	position: relative;
	padding: 0 0.65rem;

	.progress-track {
		height: 2.15rem;
	}

	// 小窗跟随站点主题：原来固定用白/浅蓝，浅色主题下轨道和填充几乎看不见
	.progress-rail {
		box-shadow: none;
		background: color-mix(in srgb, var(--c-text-2) 22%, transparent);
	}

	.progress-fill {
		box-shadow: 0 0 0.45rem var(--c-primary-soft);
		background: linear-gradient(90deg, color-mix(in srgb, var(--c-primary) 62%, var(--c-bg)), var(--c-primary));
	}

	.progress-chorus {
		box-shadow: 0 0 0.45rem var(--c-primary-soft);
		background: color-mix(in srgb, var(--c-primary) 26%, transparent);
	}

	.progress-thumb {
		box-shadow: 0 0 0 0.2rem var(--c-bg), 0 0.12rem 0.35rem rgb(0 0 0 / 25%);
		background: var(--c-primary);
	}

	.progress-track:focus-visible {
		outline-color: var(--c-primary);
	}

	.time-label {
		font-size: 0.72rem;
	}

	.time-label.current {
		text-align: start;
	}

	.time-label.current.previewing {
		color: var(--c-primary);
	}

	.time-label.total {
		text-align: end;
	}
}

@media (max-width: $breakpoint-mobile) {
	.progress-block {
		grid-template-columns: 2.6rem minmax(0, 1fr) 2.6rem;
		gap: 0.5rem;
	}

	.progress-track {
		height: 2.15rem;
	}

	.progress-rail,
	.progress-fill {
		height: 0.26rem;
	}

	.time-label {
		font-size: 0.7rem;
	}
}

@media (max-width: $breakpoint-mobile) {
	.progress-block:not(.compact) {
		grid-template-columns: 1fr 1fr;
		gap: 0;

		.progress-track {
			grid-area: 1 / 1 / 2 / -1;
			height: 1.75rem;
		}

		.progress-rail, .progress-fill {
			height: 0.38rem;
		}

		.time-label {
			margin-top: -0.25rem;
			font-weight: 600;
			color: var(--stage-ink, white);
		}

		.current {
			text-align: start;
		}

		.total {
			text-align: end;
		}
	}
}

@media (prefers-reduced-motion: reduce) {
	.progress-fill,
	.progress-thumb,
	.time-label {
		transition: none;
	}
}
</style>
