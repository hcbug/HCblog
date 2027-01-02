<script setup lang="ts">
/**
 * 播放页底部控制条：进度拖拽 + 传输键 + 音量。
 * 自动播放被浏览器拦截时，播放键自带脉冲光环（不写字），点一下即开始；
 * 音频元信息没拿到（duration === 0）时，播放键换成警示图标，点一下就地重新载入当前歌曲。
 * 工具入口不在这里：由页面顶栏右侧的「工具」按钮打开。
 */

const props = withDefaults(defineProps<{
	/** 自动播放被拦截：播放键脉冲提示 */
	needsGesture?: boolean
	/** 音频元信息加载失败（duration === 0）：点播放键重试 */
	audioFailed?: boolean
	/** 封面是否展开（控制条上的封面开关用） */
	coverVisible?: boolean
	/** 歌词是否展开（控制条上的歌词开关用） */
	lyricsVisible?: boolean
	/** 沉浸页桌面：嵌在左列封面下方，而不是整页底部横条 */
	side?: boolean
}>(), {
	needsGesture: false,
	audioFailed: false,
	coverVisible: true,
	lyricsVisible: true,
	side: false,
})

const emit = defineEmits<{
	openPlaylist: []
	toggleCover: []
	toggleLyrics: []
	share: []
}>()

const store = useMusicStore()
const { playing, mode, volume, muted, settings } = storeToRefs(store)
const toast = useToast()

const moreOpen = ref(false)
const tools = useTemplateRef<HTMLElement>('tools')
const moreButton = useTemplateRef<HTMLButtonElement>('moreButton')
onClickOutside(tools, () => {
	moreOpen.value = false
}, { ignore: [moreButton] })
useEventListener('keydown', (event) => {
	if (event.key === 'Escape' && moreOpen.value) {
		moreOpen.value = false
		moreButton.value?.focus()
	}
})

const retrying = ref(false)

const MODE_META = {
	list: { icon: 'tabler:repeat', label: '列表循环' },
	single: { icon: 'tabler:repeat-once', label: '单曲循环' },
	random: { icon: 'tabler:arrows-shuffle', label: '随机播放' },
} as const

const modeMeta = computed(() => MODE_META[mode.value] ?? MODE_META.list)
const modeTitle = computed(() => `播放模式：${modeMeta.value.label}`)

function toggleSetting(key: 'translate' | 'phonetic' | 'serif' | 'effects' | 'comments') {
	store.setSetting(key, !store.settings[key])
}

const showGestureHalo = computed(() => !playing.value && !!store.currentSong && props.needsGesture)
const showAudioFailed = computed(() => !playing.value && props.audioFailed)
const playAria = computed(() => {
	if (showAudioFailed.value)
		return '音频没准备好，点按重试'
	if (showGestureHalo.value)
		return '点按开始播放'
	return playing.value ? '暂停' : '播放'
})
const playTitle = computed(() => playing.value ? '暂停' : '播放')
const playIcon = computed(() => {
	if (retrying.value)
		return 'tabler:loader-2'
	if (showAudioFailed.value)
		return 'tabler:alert-triangle'
	return playing.value ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'
})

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

function onVolumeInput(e: Event) {
	store.setVolume(Number((e.target as HTMLInputElement).value))
}

function openPlaylist() {
	emit('openPlaylist')
}
</script>

<template>
<footer class="stage-controls" :class="{ 'is-side': side }">
	<div class="controls-inner">
		<BlogMusicProgress />

		<div class="transport-row">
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
						:class="{ 'needs-gesture': showGestureHalo, 'is-retrying': retrying, 'is-failed': showAudioFailed }"
						:title="playTitle"
						:aria-label="playAria"
						@click="onPlayClick"
					>
						<Icon :name="playIcon" />
					</button>
				</div>
				<button type="button" class="transport-btn" title="下一首" aria-label="下一首" @click="store.stepNext()">
					<Icon name="tabler:player-skip-forward-filled" />
				</button>
				<button type="button" class="transport-btn" title="播放列表" aria-label="打开播放列表" @click="openPlaylist">
					<Icon name="tabler:playlist" />
				</button>
			</div>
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

			<div class="utility-actions" :class="{ 'more-open': moreOpen }">
				<button
					type="button"
					class="utility-btn"
					:class="{ active: settings.phonetic }"
					:title="settings.phonetic ? '隐藏注音' : '显示注音（拼音/罗马音/音标）'"
					:aria-label="settings.phonetic ? '隐藏注音' : '显示注音'"
					@click="toggleSetting('phonetic')"
				>
					<Icon name="tabler:abc" />
				</button>
				<button
					type="button"
					class="utility-btn"
					:class="{ active: settings.translate }"
					:title="settings.translate ? '隐藏歌词翻译' : '显示歌词翻译'"
					:aria-label="settings.translate ? '隐藏歌词翻译' : '显示歌词翻译'"
					@click="toggleSetting('translate')"
				>
					<Icon name="tabler:language" />
				</button>
				<button
					type="button"
					class="utility-btn"
					:class="{ active: settings.serif }"
					:title="settings.serif ? '切换为无衬线歌词' : '切换为有笔锋的衬线歌词'"
					:aria-label="settings.serif ? '无衬线歌词' : '衬线歌词'"
					@click="toggleSetting('serif')"
				>
					<Icon name="tabler:typography" />
				</button>
				<a
					class="utility-btn"
					:href="store.currentSong ? `https://music.163.com/song?id=${encodeURIComponent(store.currentSong.id)}` : 'https://music.163.com/'"
					target="_blank"
					rel="noopener noreferrer"
					title="在网易云音乐打开"
					aria-label="在网易云音乐打开"
				>
					<Icon name="tabler:brand-netease-music" />
				</a>
				<button ref="moreButton" class="utility-btn more-button" type="button" aria-label="更多播放设置" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
					<Icon name="tabler:dots" />
				</button>

				<!-- 快捷开关浮层：桌面挂在工具行上方；手机从三点按钮左侧滑出，浮在图标之上 -->
				<Transition name="quick-pill">
					<div v-show="moreOpen" ref="tools" class="quick-pill" role="group" aria-label="播放器快捷开关">
						<button
							type="button"
							class="quick-btn cover-toggle"
							:class="{ active: props.coverVisible }"
							:title="props.coverVisible ? '收起封面，专注歌词' : '显示封面'"
							:aria-label="props.coverVisible ? '收起封面' : '显示封面'"
							@click="emit('toggleCover')"
						>
							<Icon :name="props.coverVisible ? 'tabler:photo' : 'tabler:photo-off'" />
						</button>
						<button
							type="button"
							class="quick-btn lyrics-toggle"
							:class="{ active: props.lyricsVisible }"
							:title="props.lyricsVisible ? '收起歌词，专注封面' : '显示歌词'"
							:aria-label="props.lyricsVisible ? '收起歌词' : '显示歌词'"
							:aria-pressed="props.lyricsVisible"
							@click="emit('toggleLyrics')"
						>
							<Icon :name="props.lyricsVisible ? 'tabler:microphone' : 'tabler:microphone-off'" />
						</button>
						<button type="button" class="quick-btn" title="分享带进度的播放链接" aria-label="分享带进度的播放链接" @click="emit('share')">
							<Icon name="tabler:link" />
						</button>
						<button
							type="button"
							class="quick-btn"
							:class="{ active: settings.comments }"
							:title="settings.comments ? '隐藏网易云热评' : '显示网易云热评'"
							:aria-label="settings.comments ? '隐藏网易云热评' : '显示网易云热评'"
							@click="toggleSetting('comments')"
						>
							<Icon name="tabler:message-2" />
						</button>
						<button
							type="button"
							class="quick-btn"
							:class="{ active: settings.effects }"
							:title="settings.effects ? '关闭歌词特效' : '开启歌词特效'"
							:aria-label="settings.effects ? '关闭歌词特效' : '开启歌词特效'"
							@click="toggleSetting('effects')"
						>
							<Icon name="tabler:sparkles" />
						</button>
					</div>
				</Transition>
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
	position: relative;
	width: 100%;
	max-width: 84rem;
	margin-inline: auto;
}

.controls-main {
	width: 100%;
}

.controls-cluster {
	display: flex;
	flex-direction: column;
	gap: clamp(0.7rem, 1.4vh, 1.1rem);
	width: 100%;
	min-width: 0;
}

// ---------- 传输键 ----------

// 播放键居中；右侧是一组快捷开关胶囊（封面 / 歌词 / 分享 / 热评 / 特效）
.transport-row {
	display: flex;
	align-items: center;
	justify-content: center;
	position: relative;
	width: 100%;
	margin-top: clamp(0.5rem, 1.1vh, 0.9rem);
}

.transport {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: clamp(0.9rem, 4.2vw, 2.6rem);
	width: 100%;
}

.quick-pill {
	display: flex;
	align-items: center;
	gap: 0.12rem;
	position: absolute;
	inset-inline-end: 0;
	bottom: calc(100% + 0.55rem);
	padding: 0.26rem;
	border: 1px solid rgb(255 255 255 / 10%);
	border-radius: 2rem;
	box-shadow: 0 0.6rem 1.6rem rgb(0 0 0 / 28%);
	background: rgb(18 21 31 / 72%);
	backdrop-filter: blur(0.8rem) saturate(1.15);
	transform-origin: bottom right;
	transition:
		opacity 0.18s ease,
		translate 0.28s cubic-bezier(0.22, 1, 0.36, 1),
		scale 0.28s cubic-bezier(0.22, 1, 0.36, 1);
	z-index: 6;
}

.quick-pill-enter-from,
.quick-pill-leave-to {
	opacity: 0;
	scale: 0.94;
	translate: 0 0.35rem;
}

.quick-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 0.22rem;
	width: 1.9rem;
	height: 1.9rem;
	border-radius: 50%;
	font-size: 1rem;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
	transition: background-color 0.16s, color 0.16s;

	&:hover {
		background: rgb(255 255 255 / 12%);
		color: var(--stage-ink, #F7F8FF);
	}

	&.active {
		color: var(--stage-accent, #A8C0FF);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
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

	&.is-failed {
		background: rgb(243 198 143 / 92%);
		color: #2A1B08;
	}

	&.is-retrying {
		cursor: progress;

		.iconify {
			animation: play-spin 0.9s linear infinite;
		}
	}
}

// ---------- 工具行（音量 + 注音/翻译/字体） ----------

.utility {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.8rem;
	min-height: 2.2rem;
	margin-top: 0.55rem;
}

.utility-actions {
	display: flex;
	align-items: center;
	gap: 0.2rem;
	position: relative;
}

.utility-btn {
	display: grid;
	place-items: center;
	width: 2.2rem;
	height: 2.2rem;
	border-radius: 50%;
	font-size: 1.05rem;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
	transition: background-color 0.16s, color 0.16s, opacity 0.18s ease;

	&:hover {
		background: rgb(255 255 255 / 9%);
		color: var(--stage-ink, #F7F8FF);
	}

	&.active {
		background: rgb(168 192 255 / 16%);
		color: var(--stage-accent, #A8C0FF);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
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

.more-button {
	display: grid;
}

// 沉浸页桌面：控制区嵌在左列封面下方，不再是整页底部横条
.stage-controls.is-side {
	align-self: center;
	width: 100%;
	max-width: 25rem;
	margin-inline: auto;
	padding: 0.3rem 0 calc(1.1rem + env(safe-area-inset-bottom));
	background: none;
}

.stage-controls.is-side .controls-inner {
	max-width: none;
	margin-inline: 0;
}

.stage-controls.is-side .transport {
	justify-content: space-between;
	gap: clamp(0.3rem, 1.6vw, 1.1rem);
}

.stage-controls.is-side .transport-row {
	margin-top: clamp(0.55rem, 1.2vh, 0.9rem);
}

.stage-controls.is-side .utility {
	gap: 0.5rem;
	margin-top: 0.65rem;
}

.stage-controls.is-side .utility-btn,
.stage-controls.is-side .ghost-btn {
	width: 2rem;
	height: 2rem;
}

.stage-controls.is-side .volume-slider {
	width: clamp(2.6rem, 5vw, 4.5rem);
}

@media (max-width: $breakpoint-mobile) {
	.stage-controls {
		padding: 0 0.8rem calc(0.3rem + env(safe-area-inset-bottom));
		background: linear-gradient(to top, rgb(5 7 16 / 94%) 18%, rgb(5 7 16 / 56%) 68%, rgb(5 7 16 / 0%) 100%);
	}

	.transport {
		gap: clamp(0.45rem, 2.2vw, 1.1rem);
	}

	.transport-row {
		position: static;
		margin-top: 0.25rem;
	}

	.controls-inner {
		position: relative;
	}

	.more-button {
		display: grid;
	}

	.quick-pill {
		justify-content: space-evenly;
		inset-inline: 0 calc(2.5rem + 0.15rem);
		top: 50%;
		bottom: auto;
		padding: 0.18rem;
		box-shadow: 0 0.45rem 1.2rem rgb(0 0 0 / 35%);
		background: rgb(18 21 31 / 94%);
		transform: translateY(-50%);
		transform-origin: right center;

		.cover-toggle,
		.lyrics-toggle {
			display: none;
		}

		.quick-btn:not(.cover-toggle, .lyrics-toggle) {
			height: 2.4rem;
			min-width: 2.4rem;
		}
	}

	.quick-pill-enter-from,
	.quick-pill-leave-to {
		scale: 0.9;
		translate: 0.45rem 0;
	}

	// 三点按钮留在原位；展开的快捷条从它左侧滑出，直接盖在注音/翻译等图标上（图标淡出）
	.utility-actions.more-open {
		.utility-btn:not(.more-button),
		a.utility-btn {
			opacity: 0;
			pointer-events: none;
		}

		.more-button {
			background: rgb(255 255 255 / 10%);
			color: var(--stage-ink, #F7F8FF);
		}
	}

	.utility-actions {
		min-width: 0;
	}

	.volume-group {
		min-width: 0;
	}

	.volume-slider {
		min-width: 0;
		max-width: 12vw;
	}

	.utility-actions {
		gap: 0.1rem;
	}

	.utility-btn {
		width: 2.5rem;
		height: 2.5rem;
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
		margin-top: 0;
	}

	.ghost-btn {
		width: 2.5rem;
		height: 2.5rem;
	}

	.volume-slider {
		width: 4.2rem;
		height: 2.5rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.transport-btn,
	.ghost-btn {
		transition: none;
	}

	.quick-pill {
		transition: opacity 0.2s ease;
	}

	.quick-pill-enter-from,
	.quick-pill-leave-to {
		scale: 1;
		translate: none;
	}

	.play-btn.needs-gesture::after,
	.play-btn.is-retrying .iconify {
		animation: none;
	}

	.play-btn.needs-gesture::after {
		opacity: 0.5;
	}
}
</style>
