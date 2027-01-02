<script setup lang="ts">
/**
 * 文章内嵌音乐播放器（MDC：`::music-embed{id="2114614108" title="晴る (放晴)"}`）。
 *
 * 只是全局 useMusicStore() 的又一层视图：
 * - 不创建新的 <audio>，点击播放 / 拖动进度都交给 store，与悬浮胶囊、/music 页面共享同一音源与进度；
 * - 元数据（歌名、歌手、封面、时长）按歌曲 id 向站内 /api/song 查询，失败时用「网易云歌曲 {id}」与默认图标兜底；
 * - 尚未成为当前歌曲时，按 props.start 与元数据时长展示初始位置；成为当前歌曲后完全跟随 store。
 */
import { formatMusicTime } from '~/stores/music'

const props = withDefaults(defineProps<{
	/** 网易云歌曲 ID（1–12 位数字） */
	id: string
	/** 可选：覆盖显示的歌名（如「晴る (放晴)」）；不传时使用歌曲名 */
	title?: string
	/** 可选：起始播放秒数，默认 0 */
	start?: number
}>(), {
	start: 0,
})

interface SongMeta {
	name: string
	artist: string
	albumPic?: string
	duration?: number
}

const musicStore = useMusicStore()
const { currentSong, playing, currentLine } = storeToRefs(musicStore)

// ---------- 参数校验 ----------

const songId = computed(() => String(props.id ?? '').trim())
const validId = computed(() => /^\d{1,12}$/.test(songId.value))
/** 起始秒数：非法值按 0 处理 */
const startSec = computed(() => {
	const value = Number(props.start)
	return Number.isFinite(value) && value > 0 ? value : 0
})

// ---------- 歌曲元数据 ----------

const meta = ref<SongMeta | null>(null)
const metaLoading = ref(validId.value)
const coverCandidates = ref<string[]>([])
const coverIndex = ref(0)
let metaSeq = 0

/** 从网易云 CDN 封面地址中取出图片 id（与 store 的 extractPicId 一致），优先走站内 /api/pic 代理 */
function extractPicId(url: string | undefined): string | null {
	if (!url)
		return null
	const match = url.match(/\/(\d+)\.(?:jpg|jpeg|png|webp)/i)
	return match?.[1] ?? null
}

async function loadMeta() {
	const id = songId.value
	if (!/^\d{1,12}$/.test(id))
		return
	const seq = ++metaSeq
	metaLoading.value = true
	coverIndex.value = 0
	try {
		const detail = await $fetch<SongMeta | null>('/api/song', {
			params: { id },
			timeout: 8000,
		})
		if (seq !== metaSeq)
			return
		if (!detail?.name) {
			meta.value = null
			coverCandidates.value = []
			return
		}
		meta.value = {
			name: detail.name.trim(),
			artist: detail.artist?.trim() || '未知歌手',
			albumPic: detail.albumPic,
			duration: Number(detail.duration) > 0 ? Number(detail.duration) : undefined,
		}
		const direct = detail.albumPic?.trim() || ''
		const picId = extractPicId(direct)
		const proxy = picId ? `/api/pic?id=${picId}&size=200` : ''
		// 依次尝试：站内代理 → 原始 CDN 地址
		coverCandidates.value = [...new Set([proxy, direct].filter(Boolean))]
	}
	catch {
		if (seq !== metaSeq)
			return
		meta.value = null
		coverCandidates.value = []
	}
	finally {
		if (seq === metaSeq)
			metaLoading.value = false
	}
}

/** 封面加载失败时换下一个候选地址；全部失败则回落到默认图标 */
function onCoverError() {
	if (coverIndex.value < coverCandidates.value.length - 1)
		coverIndex.value += 1
	else
		coverCandidates.value = []
}

onMounted(() => {
	if (validId.value)
		void loadMeta()
})

onBeforeUnmount(() => {
	// 让尚未返回的请求结果失效，避免卸载后写状态
	metaSeq += 1
})

watch(songId, (id, oldId) => {
	if (id === oldId)
		return
	meta.value = null
	coverCandidates.value = []
	coverIndex.value = 0
	if (/^\d{1,12}$/.test(id))
		void loadMeta()
	else
		metaLoading.value = false
})

const coverUrl = computed(() => coverCandidates.value[coverIndex.value] ?? '')

// ---------- 与全局播放器同步 ----------

const isCurrent = computed(() => validId.value && currentSong.value?.id === songId.value)
const lyricText = computed(() => isCurrent.value ? currentLine.value?.text?.trim() ?? '' : '')
const showingLyric = computed(() => lyricText.value.length > 0)

const overrideTitle = computed(() => props.title?.trim() || '')
const displayTitle = computed(() => {
	if (overrideTitle.value)
		return overrideTitle.value
	if (meta.value?.name)
		return meta.value.name
	return validId.value ? `网易云歌曲 ${songId.value}` : '配置有误'
})
const showTitleSkeleton = computed(() => validId.value && metaLoading.value && !meta.value && !overrideTitle.value)
const artistText = computed(() => meta.value?.artist?.trim() || '未知歌手')
const showSubtitleSkeleton = computed(() => validId.value && metaLoading.value && !meta.value && !showingLyric.value)

const metaDuration = computed(() => {
	const value = Number(meta.value?.duration)
	return Number.isFinite(value) && value > 0 ? value : 0
})

/** 当前歌曲优先用 store 的时长；音频元数据未就绪时退回接口时长，避免总时长闪成 00:00 */
const totalDuration = computed(() => {
	if (isCurrent.value && musicStore.duration > 0)
		return musicStore.duration
	return metaDuration.value
})

function clampRatio(value: number): number {
	if (!Number.isFinite(value))
		return 0
	return Math.min(1, Math.max(0, value))
}

const busy = ref(false)
/** 正在等待 playSongById 时先按目标位置展示，避免进度条跳回起点 */
const pendingStart = ref<number | null>(null)

/** 当前显示位置（秒）：当前歌曲跟随 store；否则为 props.start 或正在启动的目标位置 */
const baseSec = computed(() => {
	if (isCurrent.value)
		return musicStore.currentSec
	const target = pendingStart.value ?? startSec.value
	return totalDuration.value > 0 ? Math.min(target, totalDuration.value) : target
})

/** 当前显示进度（0–1）：当前歌曲跟随 store 的 progress，其它情况由位置 / 时长换算 */
const baseRatio = computed(() => {
	if (isCurrent.value && musicStore.duration > 0) {
		const storedProgress = clampRatio(musicStore.progress)
		// progress 与 currentSec 同步维护；若进度暂未刷新则按 currentSec 回退
		if (storedProgress > 0 || musicStore.currentSec <= 0)
			return storedProgress
		return clampRatio(musicStore.currentSec / musicStore.duration)
	}
	return totalDuration.value > 0 ? clampRatio(baseSec.value / totalDuration.value) : 0
})

// ---------- 进度条拖动预览 ----------

const trackEl = useTemplateRef<HTMLDivElement>('track')
const dragPointer = ref<number | null>(null)
const previewRatio = ref<number | null>(null)

const displayRatio = computed(() => previewRatio.value ?? baseRatio.value)
const displaySec = computed(() => previewRatio.value !== null ? previewRatio.value * totalDuration.value : baseSec.value)

/** formatMusicTime 输出 m:ss，这里补零成图例中的 mm:ss（如 04:30） */
function formatEmbedTime(sec: number): string {
	return formatMusicTime(sec).padStart(5, '0')
}

const currentLabel = computed(() => formatEmbedTime(displaySec.value))
const durationLabel = computed(() => formatEmbedTime(totalDuration.value))

const playIcon = computed(() => {
	if (busy.value)
		return 'tabler:loader-2'
	return isCurrent.value && playing.value ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'
})

const playLabel = computed(() => {
	if (busy.value)
		return '正在加载歌曲'
	return isCurrent.value && playing.value ? `暂停播放：${displayTitle.value}` : `播放：${displayTitle.value}`
})

// ---------- 播放 / 定位 ----------

async function startSong(startAt: number) {
	if (busy.value || !validId.value)
		return
	busy.value = true
	const target = Math.max(0, Number.isFinite(startAt) ? startAt : 0)
	pendingStart.value = target
	try {
		// store 内部会初始化播放器；不在歌单里的歌曲会先补全元数据再插入
		await musicStore.playSongById(songId.value, target)
	}
	catch {
		// 播放失败只恢复按钮，不打断阅读
	}
	finally {
		pendingStart.value = null
		busy.value = false
	}
}

function onPlayClick() {
	if (busy.value || !validId.value)
		return
	// 已是当前歌曲：播放 / 暂停完全交给 store（包括从暂停处续播）
	if (isCurrent.value) {
		musicStore.togglePlay()
		return
	}
	void startSong(startSec.value)
}

async function commitSeek(ratio: number) {
	if (busy.value || !validId.value || totalDuration.value <= 0)
		return
	const value = clampRatio(ratio)
	if (isCurrent.value) {
		musicStore.seekToRatio(value)
		return
	}
	// 尚未播放：点击 / 拖动进度条会从目标位置开始播放
	await startSong(value * metaDuration.value)
}

function pointerRatio(e: PointerEvent): number {
	const el = trackEl.value
	if (!el)
		return 0
	const rect = el.getBoundingClientRect()
	if (rect.width <= 0)
		return 0
	return clampRatio((e.clientX - rect.left) / rect.width)
}

function onTrackDown(e: PointerEvent) {
	if (busy.value || dragPointer.value !== null || totalDuration.value <= 0)
		return
	if (e.pointerType === 'mouse' && e.button !== 0)
		return
	dragPointer.value = e.pointerId
	previewRatio.value = pointerRatio(e)
	trackEl.value?.setPointerCapture(e.pointerId)
	e.preventDefault()
}

function onTrackMove(e: PointerEvent) {
	if (dragPointer.value === e.pointerId)
		previewRatio.value = pointerRatio(e)
}

function onTrackUp(e: PointerEvent) {
	if (dragPointer.value !== e.pointerId)
		return
	const value = pointerRatio(e)
	dragPointer.value = null
	previewRatio.value = null
	trackEl.value?.releasePointerCapture?.(e.pointerId)
	void commitSeek(value)
}

function onTrackCancel(e: PointerEvent) {
	if (dragPointer.value !== e.pointerId)
		return
	dragPointer.value = null
	previewRatio.value = null
	trackEl.value?.releasePointerCapture?.(e.pointerId)
}

function onTrackKey(e: KeyboardEvent) {
	if (busy.value || totalDuration.value <= 0)
		return
	let target: number | null = null
	switch (e.key) {
		case 'ArrowLeft':
		case 'ArrowDown':
			target = displaySec.value - 5
			break
		case 'ArrowRight':
		case 'ArrowUp':
			target = displaySec.value + 5
			break
		case 'PageDown':
			target = displaySec.value - 15
			break
		case 'PageUp':
			target = displaySec.value + 15
			break
		case 'Home':
			target = 0
			break
		case 'End':
			target = totalDuration.value
			break
	}
	if (target === null)
		return
	e.preventDefault()
	void commitSeek(target / totalDuration.value)
}
</script>

<template>
<div
	v-if="!validId"
	class="music-embed is-invalid"
	role="group"
	:aria-label="`内嵌音乐播放器：${displayTitle}`"
>
	<Icon name="tabler:alert-triangle" class="error-icon" aria-hidden="true" />
	<span class="error-text" role="alert">音乐播放器配置有误：<code>id</code> 需为 1–12 位数字</span>
</div>

<div
	v-else
	class="music-embed"
	:class="{ 'is-current': isCurrent, 'is-playing': isCurrent && playing }"
	role="group"
	:aria-label="`内嵌音乐播放器：${displayTitle}`"
	:aria-busy="metaLoading || busy || undefined"
>
	<div class="embed-cover" :class="{ 'is-loading': metaLoading && !coverUrl }">
		<img
			v-if="coverUrl"
			class="cover-image"
			:src="coverUrl"
			alt=""
			decoding="async"
			draggable="false"
			@error="onCoverError"
		>
		<Icon v-else name="tabler:music" class="cover-fallback" aria-hidden="true" />
	</div>

	<div class="embed-body">
		<div class="title-row">
			<span v-if="showTitleSkeleton" class="skeleton title-skeleton" aria-hidden="true" />
			<span v-if="showTitleSkeleton" class="visually-hidden">正在加载歌曲信息</span>
			<span v-else class="title" :title="displayTitle">{{ displayTitle }}</span>
		</div>

		<div class="subtitle-row">
			<Transition name="embed-fade" mode="out-in">
				<span v-if="showingLyric" :key="`lyric:${lyricText}`" class="subtitle is-lyric" :title="lyricText">{{ lyricText }}</span>
				<span v-else-if="showSubtitleSkeleton" key="skeleton" class="skeleton subtitle-skeleton" aria-hidden="true" />
				<span v-else :key="`artist:${artistText}`" class="subtitle" :title="artistText">{{ artistText }}</span>
			</Transition>
		</div>

		<div class="progress-row">
			<span class="time current" aria-hidden="true">{{ currentLabel }}</span>
			<div
				ref="track"
				class="progress-track"
				:class="{ 'is-dragging': dragPointer !== null, 'is-disabled': totalDuration <= 0 }"
				role="slider"
				tabindex="0"
				aria-label="播放进度"
				:aria-valuemin="0"
				:aria-valuemax="Math.round(totalDuration)"
				:aria-valuenow="Math.round(displaySec)"
				:aria-valuetext="`${currentLabel} / ${durationLabel}`"
				:aria-disabled="totalDuration <= 0 || busy || undefined"
				@pointerdown="onTrackDown"
				@pointermove="onTrackMove"
				@pointerup="onTrackUp"
				@pointercancel="onTrackCancel"
				@lostpointercapture="onTrackCancel"
				@keydown="onTrackKey"
			>
				<span class="progress-rail" aria-hidden="true">
					<span class="progress-fill" :style="{ transform: `scaleX(${displayRatio})` }" />
				</span>
			</div>
			<span class="time total" aria-hidden="true">{{ durationLabel }}</span>
		</div>
	</div>

	<button
		type="button"
		class="play-button"
		:disabled="busy"
		:aria-label="playLabel"
		:title="playLabel"
		:aria-busy="busy || undefined"
		@click="onPlayClick"
	>
		<Icon :name="playIcon" class="play-icon" :class="{ 'is-spinning': busy }" aria-hidden="true" />
	</button>
</div>
</template>

<style lang="scss" scoped>
.music-embed {
	--embed-cover: 3.75rem;
	--embed-button: 2.5rem;

	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	align-items: center;
	gap: 0.85rem;
	width: 100%;
	min-width: 0;
	max-width: 100%;
	margin-block: 1.2rem;
	padding: 0.8rem 0.9rem;
	border: 1px solid var(--c-border);
	border-radius: 1rem;
	box-shadow: 0 0.45rem 1.1rem -0.85rem rgb(0 0 0 / 38%);
	box-sizing: border-box;
	background-color: var(--c-bg-2);
	background-image: linear-gradient(135deg, color-mix(in srgb, var(--c-primary) 9%, transparent), transparent 58%);
	line-height: 1.4;
	color: var(--c-text);
	transition: border-color 0.25s ease;

	&.is-playing {
		border-color: color-mix(in srgb, var(--c-primary) 42%, var(--c-border));
	}

	&.is-invalid {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.7rem 0.9rem;
		border-style: dashed;
		border-radius: 0.9rem;
		font-size: 0.82rem;
		color: var(--c-text-2);
	}
}

.error-icon {
	flex-shrink: 0;
	font-size: 1.1rem;
	color: var(--c-warning, #D85);
}

.error-text {
	overflow-wrap: anywhere;
	min-width: 0;
	line-height: 1.5;

	code {
		padding: 0.05em 0.3em;
		border-radius: 0.25rem;
		background-color: var(--c-bg-soft);
		font-size: 0.92em;
	}
}

.embed-cover {
	display: grid;
	place-items: center;
	overflow: hidden;
	width: var(--embed-cover);
	height: var(--embed-cover);
	border-radius: 0.6rem;
	box-shadow: 0 0.3rem 0.7rem -0.45rem rgb(0 0 0 / 55%);
	background-color: var(--c-bg-3);
	background-image: linear-gradient(145deg, var(--c-bg-3), var(--c-bg-2));
	color: var(--c-text-3);

	&.is-loading {
		animation: embed-pulse 1.5s ease-in-out infinite;
	}
}

.cover-image {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.cover-fallback {
	font-size: 1.45rem;
}

.embed-body {
	display: flex;
	flex-direction: column;
	gap: 0.28rem;
	min-width: 0;
}

.title-row {
	display: flex;
	align-items: center;
	overflow: hidden;
	min-width: 0;
	min-height: 1.4rem;
}

.title {
	overflow: hidden;
	max-width: 100%;
	font-size: 1rem;
	font-weight: 600;
	letter-spacing: 0.01em;
	line-height: 1.4;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--c-text);
}

.subtitle-row {
	display: flex;
	align-items: center;
	overflow: hidden;
	min-width: 0;
	min-height: 1.2rem;
}

.subtitle {
	overflow: hidden;
	max-width: 100%;
	font-size: 0.8rem;
	line-height: 1.5;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--c-text-2);

	&.is-lyric {
		color: var(--c-text-1);
	}
}

.skeleton {
	display: block;
	border-radius: 0.35rem;
	background-color: var(--c-bg-soft);
	animation: embed-pulse 1.5s ease-in-out infinite;
}

.title-skeleton {
	width: min(58%, 8rem);
	height: 0.95rem;
}

.subtitle-skeleton {
	width: min(40%, 5.5rem);
	height: 0.72rem;
}

.visually-hidden {
	position: absolute;
	overflow: hidden;
	width: 1px;
	height: 1px;
	margin: -1px;
	padding: 0;
	border: 0;
	clip-path: inset(50%);
	white-space: nowrap;
}

.progress-row {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	align-items: center;
	gap: 0.5rem;
	min-width: 0;
	margin-top: 0.05rem;
}

.time {
	min-width: 2.8em;
	font-size: 0.72rem;
	font-weight: 500;
	line-height: 1;
	white-space: nowrap;
	color: var(--c-text-2);
	user-select: none;
	font-variant-numeric: tabular-nums;
}

.time.current {
	text-align: end;
}

.time.total {
	text-align: start;
}

.progress-track {
	display: flex;
	align-items: center;
	position: relative;
	height: 1.2rem;
	min-width: 0;
	border-radius: 0.6rem;
	outline: none;
	cursor: pointer;
	touch-action: none;
	user-select: none;

	&:focus-visible {
		outline: 2px solid var(--c-primary);
		outline-offset: 1px;
	}

	&.is-disabled {
		cursor: default;
	}
}

.progress-rail {
	display: block;
	position: relative;
	overflow: hidden;
	width: 100%;
	height: 4px;
	border-radius: 999px;
	background-color: var(--c-bg-soft);
}

.progress-fill {
	display: block;
	width: 100%;
	height: 100%;
	border-radius: inherit;
	background: linear-gradient(90deg, var(--c-primary), var(--c-accent, var(--c-primary)));
	transform-origin: left center;
	transition: transform 0.28s linear;
}

.progress-track.is-dragging .progress-fill {
	transition: none;
}

.play-button {
	display: grid;
	place-items: center;
	width: var(--embed-button);
	height: var(--embed-button);
	padding: 0;
	border: none;
	border-radius: 50%;
	box-shadow: 0 0.35rem 0.85rem -0.4rem var(--c-primary);
	background-color: var(--c-primary);
	color: var(--c-bg);
	transition:
		transform 0.18s ease,
		filter 0.18s ease,
		box-shadow 0.18s ease;
	cursor: pointer;

	&:hover:not(:disabled) {
		transform: scale(1.06);
		filter: brightness(1.08);
	}

	&:active:not(:disabled) {
		transform: scale(0.95);
	}

	&:focus-visible {
		outline: 2px solid var(--c-text);
		outline-offset: 2px;
	}

	&:disabled {
		cursor: progress;
	}
}

.play-icon {
	font-size: 1.15rem;

	&.is-spinning {
		animation: embed-spin 0.9s linear infinite;
	}
}

.embed-fade-enter-active,
.embed-fade-leave-active {
	transition: opacity 0.18s ease;
}

.embed-fade-enter-from,
.embed-fade-leave-to {
	opacity: 0;
}

@keyframes embed-spin {
	to {
		transform: rotate(360deg);
	}
}

@keyframes embed-pulse {
	50% {
		opacity: 0.45;
	}
}

@media (prefers-reduced-motion: reduce) {
	.music-embed {
		transition: none;
	}

	.play-button {
		transition: none;

		&:hover:not(:disabled),
		&:active:not(:disabled) {
			transform: none;
		}
	}

	.play-icon.is-spinning {
		animation: none;
	}

	.progress-fill {
		transition: none;
	}

	.skeleton,
	.embed-cover.is-loading {
		animation: none;
	}

	.embed-fade-enter-active,
	.embed-fade-leave-active {
		transition: none;
	}
}

@media (max-width: $breakpoint-phone) {
	.music-embed {
		--embed-cover: 3.1rem;
		--embed-button: 2.3rem;

		gap: 0.65rem;
		margin-block: 1rem;
		padding: 0.65rem 0.7rem;
		border-radius: 0.9rem;

		&.is-invalid {
			gap: 0.45rem;
			padding: 0.6rem 0.7rem;
		}
	}

	.title {
		font-size: 0.94rem;
	}

	.subtitle {
		font-size: 0.76rem;
	}

	.time {
		font-size: 0.68rem;
	}

	.progress-row {
		gap: 0.35rem;
	}
}
</style>
