<script setup lang="ts">
/**
 * 播放器展开面板（小窗）：封面渐变玻璃卡 + 播放控制 + 歌单。
 * - 宽屏：面板本身显示歌单；歌词是一张同宽同高的独立卡片，从面板右侧（停靠右侧栏时改为左侧）展开；
 * - 窄屏（移动端）：面板内用「歌单 / 歌词」分段标签切换，省出侧边的空间；
 * - 歌词栏与胶囊歌词条共用一个开关，交给 MusicPlayer 统一控制。
 */
const props = defineProps<{
	/** 更多控制浮层是否展开 */
	moreOpen: boolean
	dockRight: boolean
	/** 歌词栏 / 胶囊歌词条是否展开 */
	lyricsOpen: boolean
	/** 小窗是否展开在胶囊下方（胶囊被拖到视口上方时） */
	panelBelow?: boolean
}>()

const emit = defineEmits<{
	close: []
	dismiss: []
	toggleMore: []
	closeMore: []
	toggleLyrics: []
	setLyrics: [open: boolean]
}>()

const wide = useMediaQuery('(min-width: 46rem)')

const router = useRouter()
const musicStore = useMusicStore()
const {
	currentSong,
	playing,
	lrcLines,
	lrcIndex,
	status,
	songs,
	playlistLabel,
	lyricStatus,
	mode,
	volume,
	muted,
} = storeToRefs(musicStore)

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
	return volume.value <= 0.5 ? 'tabler:volume-2' : 'tabler:volume'
})

const volumePercent = computed(() => `${Math.round((muted.value ? 0 : volume.value) * 100)}%`)

function onVolumeInput(event: Event) {
	musicStore.setVolume(Number((event.target as HTMLInputElement).value))
}

/** 打开 /music 沉浸式页面，并把当前播放进度带过去 */
function openImmersive() {
	if (!currentSong.value)
		return
	void router.push('/music')
	emit('close')
}

function setTab(open: boolean) {
	emit('setLyrics', open)
}
</script>

<template>
<section class="music-panel" :class="{ 'has-lyrics': lyricsOpen, 'panel-below': panelBelow }" role="dialog" aria-label="音乐播放器">
	<!-- 封面模糊底 + 随封面变化的渐变纱罩 -->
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
			</div>
		</div>
		<div class="panel-actions">
			<button
				type="button"
				class="icon-btn lyrics-toggle"
				:class="{ active: lyricsOpen }"
				:aria-pressed="lyricsOpen"
				:aria-label="lyricsOpen ? '隐藏歌词' : '显示歌词'"
				:title="lyricsOpen ? '隐藏歌词（胶囊歌词条一起收起）' : '展开歌词（胶囊歌词条一起出现）'"
				@click="emit('toggleLyrics')"
			>
				<Icon name="tabler:music" />
			</button>
			<button type="button" class="icon-btn immersive-btn" aria-label="打开沉浸式歌词页" title="沉浸式歌词页" @click="openImmersive">
				<Icon name="tabler:arrows-maximize" />
			</button>
			<button
				type="button"
				class="icon-btn more-trigger"
				:class="{ active: moreOpen }"
				:aria-expanded="moreOpen"
				aria-label="更多播放设置"
				title="更多控制"
				@click="emit('toggleMore')"
			>
				<Icon name="tabler:dots" />
			</button>
			<button type="button" class="icon-btn" aria-label="收起播放器" title="收起" @click="emit('close')">
				<Icon name="tabler:chevron-down" />
			</button>
			<button
				type="button"
				class="icon-btn dismiss-btn"
				aria-label="关闭音乐播放器（仅本次浏览）"
				title="关闭播放器（仅本次浏览）"
				@click="emit('dismiss')"
			>
				<Icon name="tabler:x" />
			</button>
		</div>
	</header>

	<div v-if="moreOpen" class="more-layer">
		<Transition name="popover" appear>
			<BlogMusicMoreMenu @close="emit('closeMore')" />
		</Transition>
	</div>

	<!-- 进度条 -->
	<BlogMusicProgress class="compact" compact />

	<!-- 播放控制：模式 | 上一首·播放·下一首（居中对称）| 音量 -->
	<div class="panel-controls">
		<button class="ctrl-btn mode-btn" :aria-label="`播放模式：${modeTip}`" :title="modeTip" @click="musicStore.cycleMode()">
			<Icon :name="modeIcon" />
		</button>
		<div class="panel-transport">
			<button class="ctrl-btn" aria-label="上一首" title="上一首" @click="musicStore.step(-1)">
				<Icon name="tabler:player-skip-back-filled" />
			</button>
			<button class="ctrl-btn play-btn" :aria-label="playing ? '暂停' : '播放'" :title="playing ? '暂停' : '播放'" @click="musicStore.togglePlay()">
				<Icon :name="playing ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'" />
			</button>
			<button class="ctrl-btn" aria-label="下一首" title="下一首" @click="musicStore.stepNext()">
				<Icon name="tabler:player-skip-forward-filled" />
			</button>
		</div>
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
				:title="volumePercent"
				aria-label="音量"
				@input="onVolumeInput"
			>
		</div>
	</div>

	<!-- 宽屏：歌单常驻；歌词另起一张同尺寸卡片 -->
	<template v-if="wide">
		<BlogMusicPlaylist class="stage-playlist" />
		<Transition name="lyrics-panel">
			<BlogMusicPanelLyrics
				v-if="lyricsOpen"
				class="panel-lyrics-card"
				:class="{ reverse: props.dockRight }"
				:lines="lrcLines"
				:active-index="lrcIndex"
				:empty-hint="emptyHint"
				@seek="musicStore.seekTo"
			/>
		</Transition>
	</template>

	<!-- 窄屏：歌单 / 歌词 分段标签 -->
	<template v-else>
		<div class="panel-tabs" role="tablist" aria-label="播放列表与歌词">
			<button
				type="button"
				role="tab"
				class="panel-tab"
				:class="{ active: !lyricsOpen }"
				:aria-selected="!lyricsOpen"
				@click="setTab(false)"
			>
				歌单
			</button>
			<button
				type="button"
				role="tab"
				class="panel-tab"
				:class="{ active: lyricsOpen }"
				:aria-selected="lyricsOpen"
				@click="setTab(true)"
			>
				歌词
			</button>
		</div>
		<Transition name="panel-tab" mode="out-in">
			<BlogMusicPlaylist v-if="!lyricsOpen" key="playlist" class="stage-playlist" />
			<BlogMusicPanelLyrics
				v-else
				key="lyrics"
				class="panel-lyrics-inline"
				:lines="lrcLines"
				:active-index="lrcIndex"
				:empty-hint="emptyHint"
				@seek="musicStore.seekTo"
			/>
		</Transition>
	</template>
</section>
</template>

<style lang="scss" scoped>
.music-panel {
	--panel-radius: 1.15rem;

	/* 控制区按小窗实际宽度自适应（手机全宽时用大一号的触控尺寸） */
	container-type: inline-size;
	display: flex;
	flex-direction: column;
	position: absolute;
	overflow: visible;
	inset-inline: var(--panel-inset-start, 0) var(--panel-inset-end, auto);
	bottom: calc(100% + 0.75rem);
	width: var(--panel-width);
	height: min(27.2rem, calc(100vh - 10.5rem), var(--panel-available-h, 100dvh));
	height: min(27.2rem, calc(100dvh - 10.5rem), var(--panel-available-h, 100dvh));
	border: 1px solid var(--c-border);
	border-radius: var(--panel-radius);
	box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	background-color: color-mix(in srgb, var(--c-bg) 88%, transparent);
	backdrop-filter: blur(2.6rem) saturate(1.6);
	transform-origin: var(--panel-origin, bottom left);
	translate: var(--panel-shift-x, 0) 0;
	isolation: isolate;
}

.music-panel.panel-below {
	top: calc(100% + 0.75rem);
	bottom: auto;
}

/* ---------- 封面模糊底 + 封面取色渐变 ---------- */

.panel-backdrop {
	position: absolute;
	overflow: hidden;
	inset: 0;
	border-radius: inherit;
	pointer-events: none;
	z-index: 0;
}

.panel-backdrop-img {
	position: absolute;
	opacity: 0.55;
	inset: -12%;
	width: 124%;
	height: 124%;
	transform: scale(1.12);
	filter: blur(2.4rem) saturate(1.6);
	object-fit: cover;
}

.panel-backdrop-veil {
	position: absolute;
	inset: 0;
	background:
		linear-gradient(
			155deg,
			color-mix(in srgb, var(--cover-a, #4A6AB0) 46%, transparent) 0%,
			color-mix(in srgb, var(--cover-b, #8A5FA8) 34%, transparent) 48%,
			color-mix(in srgb, var(--c-bg) 56%, transparent) 100%
		),
		linear-gradient(
			180deg,
			transparent 0%,
			color-mix(in srgb, var(--c-bg) 38%, transparent) 70%,
			color-mix(in srgb, var(--c-bg) 62%, transparent) 100%
		);
}

/* ---------- 头部 ---------- */

.panel-head {
	display: flex;
	align-items: flex-start;
	gap: 0.45rem;
	position: relative;
	padding: 0.6rem 0.45rem 0.25rem 0.65rem;
	z-index: 1;
}

.now-cover {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	overflow: hidden;
	width: 2.8rem;
	height: 2.8rem;
	border-radius: 0.8rem;
	box-shadow: var(--box-shadow-1);
	background-color: var(--c-bg-3);
	color: var(--c-text-2);

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.iconify {
		font-size: 1.3rem;
	}
}

.now-meta {
	flex: 1 1 auto;
	min-width: 0;
	padding-top: 0.08rem;
}

.now-name {
	overflow: hidden;
	min-width: 0;
	font-size: 0.9rem;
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
	margin-top: 0.08rem;
}

.now-artist {
	flex: 1 1 auto;
	overflow: hidden;
	min-width: 0;
	font-size: 0.72rem;
	line-height: 1.45;
	color: var(--c-text-2);
}

.panel-actions {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0;
	margin-inline-end: -0.2rem;
}

.icon-btn {
	display: grid;
	place-items: center;
	width: 1.55rem;
	height: 1.7rem;
	border-radius: 50%;
	font-size: 0.9rem;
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
		background-color: var(--c-primary-soft);
		color: var(--c-primary);
	}
}

.dismiss-btn:hover {
	background-color: var(--c-error-soft, rgb(221 85 85 / 15%));
	color: var(--c-error, #D55);
}

/* ---------- 更多控制浮层 ---------- */

.more-layer {
	position: absolute;
	inset-inline-end: 0.55rem;
	top: 3.3rem;
	width: max-content;
	max-width: calc(100% - 1.1rem);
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

/* ---------- 播放控制 ---------- */

.panel-controls {
	display: grid;
	grid-template-columns: 1fr auto 1fr;
	align-items: center;
	gap: 0.15rem;
	position: relative;
	padding: 0.2rem 0.5rem 0.4rem;
	z-index: 1;
}

.mode-btn {
	justify-self: start;
}

.panel-transport {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.2rem;
}

.ctrl-btn {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 1.7rem;
	height: 1.7rem;
	border-radius: 50%;
	font-size: 0.98rem;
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
		background-color: var(--c-primary-soft);
		color: var(--c-primary);
	}
}

.play-btn {
	width: 2.45rem;
	height: 2.45rem;
	border-radius: 50%;
	box-shadow: var(--box-shadow-2);
	background-color: var(--c-text-1);
	font-size: 1.24rem;
	color: var(--c-bg);

	&:hover {
		background-color: var(--c-text);
		color: var(--c-bg);
	}
}

/* ---------- 音量（右侧小滑杆） ---------- */

.volume-group {
	display: flex;
	align-items: center;
	justify-self: end;
	gap: 0.1rem;
	min-width: 0;
}

.volume-slider {
	width: 2.15rem;
	height: 0.9rem;
	min-width: 0;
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
				color-mix(in srgb, var(--c-text-2) 24%, transparent) var(--volume-p, 0%)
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
		background-color: color-mix(in srgb, var(--c-text-2) 24%, transparent);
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
	width: 1.45rem;
	height: 1.45rem;
	border-radius: 50%;
	font-size: 0.92rem;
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
}

/* ---------- 歌单 / 歌词 ---------- */

.stage-playlist {
	flex: 1 1 auto;
	position: relative;
	min-height: 0;
	padding: 0 0.35rem 0.45rem;
	z-index: 1;
}

/* 宽屏：歌词卡片与面板等宽等高、右（或左）侧展开 */
@media (min-width: 46rem) {
	.panel-lyrics-card {
		position: absolute;
		inset-block: -1px;
		inset-inline-start: calc(100% + 0.55rem + 1px);
		width: calc(100% + 2px);
		border: 1px solid var(--c-border);
		border-radius: var(--panel-radius);
		box-shadow: var(--box-shadow-3);
		background:
			linear-gradient(
				160deg,
				color-mix(in srgb, var(--cover-a, #4A6AB0) 44%, var(--c-bg)) 0%,
				color-mix(in srgb, var(--cover-b, #8A5FA8) 34%, var(--c-bg)) 52%,
				var(--c-bg) 100%
			);
		backdrop-filter: blur(2.8rem) saturate(1.65);
		z-index: 2;

		&.reverse {
			inset-inline: auto calc(100% + 0.55rem + 1px);
		}
	}
}

.lyrics-panel-enter-active,
.lyrics-panel-leave-active {
	transform-origin: left center;
	transition: opacity 0.3s ease, transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.lyrics-panel-enter-from,
.lyrics-panel-leave-to {
	opacity: 0;
	transform: translateX(-1.1rem) scaleX(0.9);
}

.lyrics-panel-enter-to,
.lyrics-panel-leave-from {
	opacity: 1;
	transform: none;
}

@media (min-width: 46rem) {
	.lyrics-panel-card.reverse {
		transform-origin: right center;
	}

	.lyrics-panel-enter-from.reverse,
	.lyrics-panel-leave-to.reverse {
		transform: translateX(1.1rem) scaleX(0.9);
	}
}

.panel-lyrics-inline {
	flex: 1 1 auto;
	min-height: 0;
	z-index: 1;
}

/* ---------- 窄屏分段标签 ---------- */

.panel-tabs {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 0.2rem;
	position: relative;
	margin: 0.15rem 0.55rem 0.35rem;
	padding: 0.18rem;
	border-radius: 0.8rem;
	background-color: color-mix(in srgb, var(--c-bg-3) 70%, transparent);
	z-index: 1;
}

.panel-tab {
	padding: 0.38rem 0.4rem;
	border-radius: 0.62rem;
	font-size: 0.78rem;
	font-weight: 500;
	color: var(--c-text-2);
	transition: background-color 0.22s ease, color 0.22s ease;
	cursor: pointer;

	&:hover {
		color: var(--c-text-1);
	}

	&.active {
		box-shadow: var(--box-shadow-1);
		background-color: var(--c-primary-soft);
		color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 1px;
	}
}

.panel-tab-enter-active,
.panel-tab-leave-active {
	transition: opacity 0.16s ease, transform 0.2s ease;
}

.panel-tab-enter-from {
	opacity: 0;
	transform: translateY(0.25rem);
}

.panel-tab-leave-to {
	opacity: 0;
	transform: translateY(-0.2rem);
}

/* ---------- 窄屏 ---------- */

@media (max-width: 45.999rem) {
	.music-panel {
		height: min(25.6rem, calc(100vh - 9.5rem), var(--panel-available-h, 100dvh));
		height: min(25.6rem, calc(100dvh - 9.5rem), var(--panel-available-h, 100dvh));
	}

	// 小屏幕用「歌单 / 歌词」标签切换，隐藏重复的歌词开关；但保留进入沉浸页的全屏入口
	.lyrics-toggle {
		display: none;
	}

	.panel-head {
		padding: 0.65rem 0.5rem 0.3rem 0.7rem;
	}
}

@media (max-width: $breakpoint-mobile) {
	.music-panel {
		height: min(30rem, calc(100vh - 9rem), var(--panel-available-h, 100dvh));
		height: min(30rem, calc(100dvh - 9rem), var(--panel-available-h, 100dvh));
	}

	.panel-head {
		gap: 0.5rem;
	}

	.now-name {
		font-size: 0.9rem;
	}

	.now-artist {
		font-size: 0.72rem;
	}

	.panel-actions {
		margin-inline-end: -0.3rem;
	}

	.more-layer {
		inset-inline-end: 0.45rem;
		top: 3.1rem;
		width: max-content;
		max-width: calc(100% - 0.9rem);
	}
}

// 窄面板（默认小窗 16.8rem）：头部按钮收紧一点，给歌名与新增的关闭按钮留出空间
@container (max-width: 18rem) {
	.icon-btn {
		width: 1.35rem;
		height: 1.6rem;
	}
}

/* 小窗本身够宽时（手机全宽）换回更好点按的大号控件；按容器宽度而不是视口判断 */
@container (min-width: 320px) {
	.panel-transport {
		gap: 0.35rem;
	}

	.ctrl-btn {
		width: 2rem;
		height: 2rem;
		font-size: 1.08rem;
	}

	.play-btn {
		width: 2.85rem;
		height: 2.85rem;
		font-size: 1.38rem;
	}

	.volume-group {
		gap: 0.12rem;
	}

	.tool-btn {
		width: 1.75rem;
		height: 1.75rem;
		font-size: 0.98rem;
	}

	.volume-slider {
		width: 2.9rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.lyrics-panel-enter-active,
	.lyrics-panel-leave-active,
	.panel-tab-enter-active,
	.panel-tab-leave-active,
	.popover-enter-active,
	.popover-leave-active {
		transition: opacity 0.2s;
	}

	.lyrics-panel-enter-from,
	.lyrics-panel-leave-to,
	.panel-tab-enter-from,
	.panel-tab-leave-to,
	.popover-enter-from,
	.popover-leave-to {
		transform: none;
	}

	.volume-slider,
	.icon-btn,
	.ctrl-btn,
	.panel-tab {
		transition: none;
	}
}
</style>
