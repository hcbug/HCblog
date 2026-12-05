<script setup lang="ts">
/**
 * /music —— 可分享的沉浸式播放页。
 *
 * 链接形如 /music?id=<网易云歌曲 id>&start=<秒>：
 * - 打开时带上进度准备歌曲并尝试自动播放，被浏览器拦截就亮出中央播放键；
 * - 歌切歌/暂停时把 id 与 start 写回地址栏（replace，不加历史），方便直接分享；
 * - 整页是覆盖站点的固定暗色舞台，歌词复用共享的 <BlogMusicLyrics>，
 *   播放状态、歌单、设置统统来自 Pinia 的 useMusicStore，不另开一个 audio。
 */
const route = useRoute()
const router = useRouter()
const music = useMusicStore()
const colorMode = useColorMode()
const toast = useToast()
const isMobile = useMediaQuery('(max-width: 768px)')
const { copy, isSupported: clipboardSupported } = useClipboard({ legacy: true })

const { playing, currentSong, currentSec, lrcLines, lrcIndex, wordIndex, lyricStatus, effects, settings } = storeToRefs(music)

const LYRIC_SCALES = [0.94, 1.06, 1.2]
const FONT_LABELS = ['小', '中', '大'] as const

// 初始分享参数只读一次，之后地址栏由页面接管
const initialId = typeof route.query.id === 'string' ? route.query.id : ''
const initialStart = parseStart(route.query.start)

const booting = ref(true)
const bootError = ref(false)
const needsGesture = ref(false)
const audioFailed = ref(false)
const coverVisible = ref(true)
const playlistOpen = ref(false)
const hdrSupported = ref(false)
const lyricScaleIndex = ref(1)
// 先按浅色渲染（与 SSR 一致），挂载后再读真实主题，避免水合类名不一致
const isLight = ref(true)

const hasSong = computed(() => !!currentSong.value)
const lyricScale = computed(() => LYRIC_SCALES[lyricScaleIndex.value] ?? 1)
const showGesture = computed(() => needsGesture.value && hasSong.value && !playlistOpen.value)
const showFallback = computed(() => !booting.value && !hasSong.value)
const pageTitle = computed(() => currentSong.value ? `${currentSong.value.name} - 沉浸式播放` : '沉浸式播放')
const pageDescription = computed(() => currentSong.value
	? `正在听 ${currentSong.value.artist} 的《${currentSong.value.name}》，逐字歌词、情绪特效与沉浸式播放。`
	: '把整块屏幕让给歌词的沉浸式音乐播放器。')

useSeoMeta({
	title: () => pageTitle.value,
	description: () => pageDescription.value,
	ogTitle: () => pageTitle.value,
	ogDescription: () => pageDescription.value,
	ogImage: () => currentSong.value?.pic,
})

useHead({
	meta: [{ name: 'theme-color', content: '#080b14' }],
})

// 页面开着时锁住背景滚动，离开自动恢复
const scrollLock = useScrollLock()

let alive = true
let booted = false
let lastSyncAt = 0
let gestureTimer: ReturnType<typeof setTimeout> | undefined

// ---------- 工具函数 ----------

function parseStart(raw: unknown): number {
	const value = Array.isArray(raw) ? raw[0] : raw
	const seconds = Number.parseFloat(String(value ?? ''))
	if (!Number.isFinite(seconds) || seconds <= 0)
		return 0
	return Math.min(seconds, 6 * 60 * 60)
}

/** 分享/暂停/切歌时同步地址栏，节流 5 秒，避免刷历史 */
function syncQuery(id: string, seconds: number, force = false) {
	if (!import.meta.client)
		return
	const now = Date.now()
	if (!force && now - lastSyncAt < 5000)
		return
	lastSyncAt = now
	const start = seconds > 0 ? seconds.toFixed(2) : '0.00'
	if (route.query.id === id && route.query.start === start)
		return
	router.replace({ query: { id, start } }).catch(() => {})
}

/** 重试/分享时回到的进度：优先当前进度，其次分享链接里的 start */
function resumePoint(): number {
	return currentSec.value > 1 ? currentSec.value : initialStart
}

function clearGestureTimer() {
	clearTimeout(gestureTimer)
	gestureTimer = undefined
}

/** 自动播放被拦截时，延迟亮出播放提示；只有真没加载出音频才给「重试」 */
function scheduleGestureCheck() {
	clearGestureTimer()
	gestureTimer = setTimeout(() => {
		if (!alive || music.playing || !music.hasSong)
			return
		needsGesture.value = true
		// duration 为 0 说明音频元信息都没拿到，多半是直链失效/网络问题
		audioFailed.value = music.duration <= 0
	}, 1200)
}

// ---------- 启动与兜底 ----------

async function boot() {
	booting.value = true
	bootError.value = false
	try {
		if (initialId) {
			const ok = await music.playSongById(initialId, initialStart)
			if (!ok)
				bootError.value = true
		}
		else {
			await music.init()
			if (!music.currentSong && music.songs.length)
				music.playAt(0, false)
		}
	}
	catch {
		bootError.value = true
	}
	if (!alive)
		return
	booting.value = false
	booted = true
	if (!initialId && music.currentSong)
		syncQuery(music.currentSong.id, initialStart, true)
	if (music.hasSong && !music.playing)
		scheduleGestureCheck()
}

async function retryBoot() {
	bootError.value = false
	if (initialId) {
		const ok = await music.playSongById(initialId, resumePoint())
		if (!ok) {
			bootError.value = true
			return
		}
	}
	else {
		await music.loadPlaylist(true)
		if (!music.currentSong && music.songs.length)
			music.playAt(0, false)
	}
	if (!music.playing)
		scheduleGestureCheck()
}

/** 中央播放键：在用户手势里重新播放，顺带兜底音频直链过期的情况 */
function startPlayback() {
	needsGesture.value = false
	if (!music.hasSong) {
		retryBoot()
		return
	}
	music.play()
	clearGestureTimer()
	gestureTimer = setTimeout(() => {
		if (!alive || music.playing)
			return
		needsGesture.value = true
		audioFailed.value = music.duration <= 0
	}, 1600)
}

async function retryAudio() {
	const song = music.currentSong
	needsGesture.value = false
	if (!song) {
		await retryBoot()
		return
	}
	const ok = await music.playSongById(song.id, resumePoint())
	if (!ok)
		toast.show('重试失败，检查一下网络后再试', { icon: 'tabler:alert-triangle' })
	else if (!music.playing)
		scheduleGestureCheck()
}

// ---------- 页面操作 ----------

function goBack() {
	if (!import.meta.client)
		return
	const back = (window.history.state as { back?: string | null } | null)?.back
	if (back)
		router.back()
	else
		router.push('/')
}

function goHome() {
	router.push('/')
}

function cycleFont() {
	lyricScaleIndex.value = (lyricScaleIndex.value + 1) % LYRIC_SCALES.length
	toast.show(`歌词字号：${FONT_LABELS[lyricScaleIndex.value]}`, { icon: 'tabler:letter-case' })
}

async function share() {
	const song = currentSong.value
	if (!song)
		return
	const seconds = currentSec.value
	await router.replace({
		query: { id: song.id, start: seconds > 0 ? seconds.toFixed(2) : '0.00' },
	}).catch(() => {})
	const url = `${window.location.origin}/music?id=${encodeURIComponent(song.id)}&start=${(seconds > 0 ? seconds : 0).toFixed(2)}`
	if (!clipboardSupported.value) {
		toast.show('复制失败，请直接复制地址栏链接分享')
		return
	}
	await copy(url)
	toast.show('播放链接已复制，带上当前进度', { icon: 'tabler:link' })
}

function onKeydown(e: KeyboardEvent) {
	if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey)
		return
	const target = e.target instanceof HTMLElement ? e.target : null
	if (target?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]'))
		return
	if (e.key === ' ' || e.code === 'Space') {
		if (target?.closest('button, a, [role="button"]'))
			return
		e.preventDefault()
		if (playlistOpen.value || !hasSong.value)
			return
		music.togglePlay()
	}
	else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
		if (playlistOpen.value || !hasSong.value)
			return
		e.preventDefault()
		music.seekTo(music.currentSec + (e.key === 'ArrowLeft' ? -5 : 5))
	}
}

useEventListener('keydown', onKeydown)

// ---------- 生命周期 ----------

onMounted(() => {
	scrollLock.value = true
	coverVisible.value = !isMobile.value
	hdrSupported.value = isHdrDisplay()
	isLight.value = colorMode.value !== 'dark'
	boot()
})

onBeforeUnmount(() => {
	alive = false
	clearGestureTimer()
	scrollLock.value = false
	music.persistProgress()
})

// 播放状态变化：收起播放键，暂停时把进度写回地址栏
watch(playing, (value) => {
	if (value) {
		needsGesture.value = false
		audioFailed.value = false
		clearGestureTimer()
		return
	}
	if (!booted || !currentSong.value)
		return
	if (music.duration > 0)
		syncQuery(currentSong.value.id, currentSec.value)
})

// 切歌：地址栏跟着换 id，从头开始
watch(() => currentSong.value?.id, (id) => {
	if (!booted || !id)
		return
	needsGesture.value = false
	syncQuery(id, 0, true)
	if (!music.playing)
		scheduleGestureCheck()
})

// 直接从地址栏换成另一首歌时（例如站内再次点击 /music?id=...）也要能播
watch(() => route.query.id, (raw) => {
	if (!booted)
		return
	const id = Array.isArray(raw) ? raw[0] : raw
	if (typeof id !== 'string' || !id || id === currentSong.value?.id)
		return
	music.playSongById(id, parseStart(route.query.start)).catch(() => {})
	scheduleGestureCheck()
})

// 分享链接里的 start 生效后，某些浏览器处于暂停态不再触发 timeupdate，
// 这里手动补一次歌词索引同步，保证一打开就停在那句歌词上。
let startSyncedSongId = ''
watch(currentSec, (value) => {
	if (music.playing || value <= 0)
		return
	const id = currentSong.value?.id ?? ''
	if (!id || startSyncedSongId === id)
		return
	startSyncedSongId = id
	nextTick(() => {
		if (alive && !music.playing && music.currentSec > 0)
			music.seekTo(music.currentSec)
	})
})

// 播放中每隔 20 秒把进度同步进地址栏（5 秒节流），分享出去就是此刻
useIntervalFn(() => {
	if (!booted || !music.playing || !currentSong.value)
		return
	syncQuery(currentSong.value.id, music.currentSec)
}, 20_000)
</script>

<template>
<div
	class="music-page"
	:class="{ 'is-light': isLight, 'is-cover-hidden': !coverVisible }"
	:style="{ '--lyric-scale': lyricScale }"
>
	<BlogMusicStageBackdrop :pic="currentSong?.pic ?? ''" :light="isLight" />

	<header class="stage-topbar">
		<button type="button" class="topbar-btn" title="返回" aria-label="返回" @click="goBack">
			<Icon name="tabler:arrow-left" />
		</button>

		<p class="topbar-title">
			<span class="topbar-tag">
				<span class="tag-dot" aria-hidden="true" />
				沉浸式播放
			</span>
			<span v-if="currentSong" class="topbar-song">{{ currentSong.name }}</span>
		</p>

		<button
			type="button"
			class="cover-toggle"
			:class="{ active: coverVisible }"
			:aria-pressed="coverVisible"
			:title="coverVisible ? '收起封面，专注歌词' : '显示封面'"
			@click="coverVisible = !coverVisible"
		>
			<Icon name="tabler:photo" />
			<span>封面</span>
		</button>
	</header>

	<section class="stage-main" aria-label="沉浸式播放舞台">
		<section v-if="currentSong && coverVisible" class="stage-cover-col">
			<div class="cover-slot">
				<BlogMusicStageCover
					:name="currentSong.name"
					:artist="currentSong.artist"
					:pic="currentSong.pic"
					:playing="playing"
				/>
			</div>
		</section>

		<section class="stage-lyrics-col">
			<div class="lyrics-slot">
				<BlogMusicStageLyrics
					:lines="lrcLines"
					:effects="effects"
					:active-index="lrcIndex"
					:word-index="wordIndex"
					:hdr="settings.hdr && hdrSupported"
					:effects-enabled="settings.effects"
					:translate="settings.translate"
					:status="lyricStatus"
					:has-song="hasSong"
					:anchor="isMobile ? 0.48 : 0.44"
					@seek="music.seekTo($event)"
				/>
			</div>
			<p class="lyrics-hint">
				轻点歌词跳转 · 空格播放 / 暂停 · ← → 快退快进 5 秒
			</p>
		</section>
	</section>

	<div v-if="currentSong && !coverVisible" class="stage-now">
		<span class="now-cover" aria-hidden="true">
			<img v-if="currentSong.pic" :src="currentSong.pic" alt="" referrerpolicy="no-referrer">
			<Icon v-else name="tabler:music" />
		</span>
		<span class="now-meta">
			<span class="now-name">{{ currentSong.name }}</span>
			<span class="now-artist">{{ currentSong.artist }}</span>
		</span>
		<BlogMusicInfoDots :name="currentSong.name" :artist="currentSong.artist" :playing="playing" align="end" />
	</div>

	<h1 v-if="!coverVisible || !currentSong" class="visually-hidden">
		{{ pageTitle }}
	</h1>

	<BlogMusicStageControls
		:lyric-scale="lyricScaleIndex"
		:hdr-supported="hdrSupported"
		:cover-hidden="!coverVisible"
		@cycle-font="cycleFont"
		@open-playlist="playlistOpen = true"
		@share="share"
	/>

	<Transition name="gesture">
		<div v-if="showGesture" class="stage-gesture">
			<div class="gesture-pill">
				<button type="button" class="gesture-play" aria-label="开始播放" @click="startPlayback">
					<span class="gesture-pulse" aria-hidden="true" />
					<Icon name="tabler:player-play-filled" />
				</button>
				<span class="gesture-copy">
					<span class="gesture-title">点按开始播放</span>
					<span class="gesture-text">浏览器拦截了自动播放，需要你轻轻点一下</span>
				</span>
				<button v-if="audioFailed" type="button" class="gesture-retry" @click="retryAudio">
					重试
				</button>
			</div>
		</div>
	</Transition>

	<Transition name="fallback">
		<div v-if="showFallback" class="stage-fallback" role="status">
			<div class="fallback-icon" aria-hidden="true">
				<Icon :name="bootError ? 'tabler:music-off' : 'tabler:headphones'" />
			</div>
			<p class="fallback-title">
				{{ bootError ? '这首歌暂时加载不出来' : '还没有可播放的歌曲' }}
			</p>
			<p class="fallback-text">
				检查一下网络，或者回到歌单重新挑一首
			</p>
			<div class="fallback-actions">
				<button type="button" class="fallback-btn" @click="retryBoot">
					重新加载
				</button>
				<button type="button" class="fallback-btn ghost" @click="goHome">
					回到首页
				</button>
			</div>
		</div>
	</Transition>

	<BlogMusicStagePlaylist :open="playlistOpen" @close="playlistOpen = false" />
</div>
</template>

<style lang="scss" scoped>
.music-page {
	// 电影感暗色画布：浅色/深色主题下都保持同一块「暗房」
	--stage-ink: #F7F8FF;
	--stage-ink-2: rgb(233 236 255 / 74%);
	--stage-ink-3: rgb(205 210 238 / 46%);
	--stage-line: rgb(255 255 255 / 14%);
	--stage-glass: rgb(255 255 255 / 7%);
	--stage-accent: #A8C0FF;
	--stage-accent-soft: rgb(168 192 255 / 22%);
	--stage-pad-x: clamp(1.75rem, 6.5vw, 8.5rem);
	--stage-cover-col: clamp(18rem, 29vw, 30rem);
	--stage-gap: clamp(2rem, 5vw, 5rem);

	// 覆写主题 token：共用的歌词/三点组件会继承到浅色文字
	--c-text: var(--stage-ink);
	--c-text-1: var(--stage-ink);
	--c-text-2: var(--stage-ink-2);
	--c-text-3: var(--stage-ink-3);
	--c-primary: var(--stage-accent);
	--c-primary-soft: var(--stage-accent-soft);
	--c-border: var(--stage-line);

	display: flex;
	flex-direction: column;
	position: fixed;
	overflow: hidden;
	inset: 0;
	background-color: #080B14;
	color: var(--stage-ink);
	overscroll-behavior: none;
	z-index: 500;
	-webkit-tap-highlight-color: transparent;
}

// ---------- 顶栏 ----------

.stage-topbar {
	display: flex;
	flex: none;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
	position: relative;
	height: clamp(3.4rem, 6.4vh, 4.5rem);
	padding-block: 0.4rem;
	padding-inline: var(--stage-pad-x);
	background: linear-gradient(to bottom, rgb(5 7 16 / 52%) 0%, rgb(5 7 16 / 0%) 100%);
	z-index: 2;
}

.topbar-btn {
	display: grid;
	place-items: center;
	width: 2.45rem;
	height: 2.45rem;
	border: 1px solid rgb(255 255 255 / 14%);
	border-radius: 50%;
	background: rgb(255 255 255 / 8%);
	backdrop-filter: blur(0.75rem);
	font-size: 1.15rem;
	color: var(--stage-ink-2);
	transition: background-color 0.2s, color 0.2s, transform 0.2s;

	&:hover {
		background: rgb(255 255 255 / 16%);
		color: var(--stage-ink);
	}

	&:active {
		transform: scale(0.94);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent);
		outline-offset: 3px;
	}
}

.topbar-title {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.7rem;
	position: absolute;
	inset-inline: 0;
	font-size: 0.75rem;
	pointer-events: none;
}

.topbar-tag {
	display: inline-flex;
	align-items: center;
	gap: 0.45rem;
	letter-spacing: 0.18em;
	color: var(--stage-ink-3);

	.tag-dot {
		width: 0.34rem;
		height: 0.34rem;
		border-radius: 50%;
		box-shadow: 0 0 0.5rem var(--stage-accent);
		background: var(--stage-accent);
	}
}

.topbar-song {
	overflow: hidden;
	max-width: 20rem;
	font-size: 0.8rem;
	letter-spacing: 0.02em;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink-2);
}

.cover-toggle {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.5rem 0.95rem;
	border: 1px solid rgb(255 255 255 / 16%);
	border-radius: 2rem;
	background: rgb(255 255 255 / 9%);
	backdrop-filter: blur(0.75rem);
	font-size: 0.78rem;
	font-weight: 500;
	letter-spacing: 0.08em;
	color: var(--stage-ink-2);
	transition: background-color 0.2s, color 0.2s, border-color 0.2s;

	.iconify {
		font-size: 0.95rem;
	}

	&:hover {
		background: rgb(255 255 255 / 16%);
		color: var(--stage-ink);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent);
		outline-offset: 3px;
	}

	&.active {
		border-color: rgb(168 192 255 / 45%);
		background: rgb(168 192 255 / 16%);
		color: var(--stage-ink);
	}
}

// ---------- 主体 ----------

.stage-main {
	display: grid;
	flex: 1;
	grid-template-columns: var(--stage-cover-col) minmax(0, 1fr);
	gap: var(--stage-gap);
	position: relative;
	min-height: 0;
	padding-inline: var(--stage-pad-x);
	z-index: 1;
}

.music-page.is-cover-hidden .stage-main {
	grid-template-columns: minmax(0, 1fr);
}

.stage-cover-col {
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: 0;
	min-height: 0;
}

.cover-slot {
	width: 100%;
	max-width: min(100%, 30rem);
}

.stage-lyrics-col {
	display: flex;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
	padding-block: clamp(0.5rem, 2vh, 1.5rem) 0;
}

.music-page.is-cover-hidden .stage-lyrics-col {
	width: 100%;
	max-width: 62rem;
	margin-inline: auto;
}

.lyrics-slot {
	flex: 1;
	min-height: 0;
	font-size: calc(clamp(1rem, 1.4vw, 1.2rem) * var(--lyric-scale, 1));
	transition: font-size 0.25s ease;
}

.lyrics-hint {
	flex: none;
	opacity: 0.75;
	padding-block: 0.5rem 0.2rem;
	font-size: 0.7rem;
	letter-spacing: 0.06em;
	text-align: center;
	color: var(--stage-ink-3);
}

// ---------- 收起封面后的紧凑歌曲信息（移动端为主） ----------

.stage-now {
	display: none;
	flex: none;
	align-items: center;
	gap: 0.7rem;
	position: relative;
	margin-inline: 1.05rem;
	padding: 0.45rem 0.55rem;
	border: 1px solid rgb(255 255 255 / 8%);
	border-radius: 0.9rem;
	background: rgb(255 255 255 / 5%);
	z-index: 2;
}

.now-cover {
	display: grid;
	flex: none;
	place-items: center;
	overflow: hidden;
	width: 2.6rem;
	height: 2.6rem;
	border-radius: 0.6rem;
	background: rgb(255 255 255 / 8%);
	font-size: 1.1rem;
	color: var(--stage-ink-3);

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
}

.now-meta {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: 0.05rem;
	min-width: 0;
}

.now-name {
	overflow: hidden;
	font-size: 0.86rem;
	font-weight: 600;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink);
}

.now-artist {
	overflow: hidden;
	font-size: 0.7rem;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink-3);
}

// ---------- 自动播放被拦截时的中央播放键 ----------

// ---------- 自动播放被拦截时的播放提示胶囊 ----------

.stage-gesture {
	display: flex;
	justify-content: center;
	position: absolute;
	inset-block-end: 12.2rem;
	inset-inline: 0;
	padding-inline: 1.1rem;
	pointer-events: none;
	z-index: 20;
}

.gesture-pill {
	display: flex;
	align-items: center;
	gap: 0.85rem;
	max-width: min(30rem, 100%);
	padding: 0.5rem 0.95rem 0.5rem 0.5rem;
	border: 1px solid rgb(255 255 255 / 16%);
	border-radius: 3rem;
	box-shadow: 0 1.2rem 2.8rem rgb(3 5 14 / 52%);
	background: rgb(12 15 26 / 94%);
	pointer-events: auto;
}

.gesture-play {
	display: grid;
	flex: none;
	place-items: center;
	position: relative;
	width: 3.4rem;
	height: 3.4rem;
	border-radius: 50%;
	box-shadow: 0 0.6rem 1.4rem rgb(0 0 0 / 36%);
	background: #F7F8FF;
	font-size: 1.35rem;
	color: #0C1122;
	transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.2s;

	&:hover {
		background: #FFF;
		transform: scale(1.05);
	}

	&:active {
		transform: scale(0.96);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent);
		outline-offset: 3px;
	}

	.iconify {
		margin-inline-start: 0.14em;
	}
}

.gesture-copy {
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
	min-width: 0;
	text-align: start;
}

.gesture-title {
	font-size: 0.9rem;
	font-weight: 600;
	letter-spacing: 0.03em;
	color: var(--stage-ink);
}

.gesture-text {
	font-size: 0.72rem;
	color: var(--stage-ink-3);
}

.gesture-retry {
	flex: none;
	margin-inline-start: 0.3rem;
	padding: 0.42em 0.95em;
	border: 1px solid rgb(255 255 255 / 14%);
	border-radius: 2em;
	background: rgb(255 255 255 / 7%);
	font-size: 0.72rem;
	color: var(--stage-ink-2);
	transition: background-color 0.2s;

	&:hover {
		background: rgb(255 255 255 / 14%);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent);
		outline-offset: 2px;
	}
}

.gesture-pulse {
	position: absolute;
	inset: -0.42rem;
	border: 1px solid rgb(255 255 255 / 38%);
	border-radius: 50%;
	animation: gesture-pulse 2.4s ease-out infinite;
}

.gesture-enter-active,
.gesture-leave-active {
	transition: opacity 0.3s ease;
}

.gesture-enter-from,
.gesture-leave-to {
	opacity: 0;
}

// ---------- 加载/加载失败的整页兜底 ----------

.stage-fallback {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.5rem;
	position: absolute;
	inset: 0;
	padding: 2rem;
	text-align: center;
	z-index: 30;
}

.fallback-icon {
	display: grid;
	place-items: center;
	width: 4.6rem;
	height: 4.6rem;
	margin-bottom: 0.5rem;
	border: 1px solid rgb(255 255 255 / 12%);
	border-radius: 50%;
	background: rgb(255 255 255 / 6%);
	font-size: 1.8rem;
	color: var(--stage-accent);
}

.fallback-title {
	font-size: clamp(1.05rem, 1.6vw, 1.3rem);
	font-weight: 600;
	color: var(--stage-ink);
}

.fallback-text {
	max-width: 22rem;
	font-size: 0.82rem;
	line-height: 1.7;
	color: var(--stage-ink-3);
}

.fallback-actions {
	display: flex;
	gap: 0.6rem;
	margin-top: 0.9rem;
}

.fallback-btn {
	padding: 0.55em 1.4em;
	border: 1px solid rgb(255 255 255 / 16%);
	border-radius: 2em;
	background: #F7F8FF;
	font-size: 0.82rem;
	font-weight: 500;
	color: #0C1122;
	transition: transform 0.2s, background-color 0.2s;

	&:hover {
		transform: translateY(-1px);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent);
		outline-offset: 3px;
	}

	&.ghost {
		background: transparent;
		color: var(--stage-ink-2);

		&:hover {
			background: rgb(255 255 255 / 8%);
			color: var(--stage-ink);
		}
	}
}

.fallback-enter-active,
.fallback-leave-active {
	transition: opacity 0.3s ease;
}

.fallback-enter-from,
.fallback-leave-to {
	opacity: 0;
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

@keyframes gesture-pulse {
	0% {
		opacity: 0.7;
		transform: scale(0.96);
	}

	70% {
		opacity: 0;
		transform: scale(1.35);
	}

	100% {
		opacity: 0;
		transform: scale(1.35);
	}
}

// ---------- 平板/移动端 ----------

@media (max-width: $breakpoint-widescreen) {
	.music-page {
		--stage-gap: clamp(1.5rem, 4vw, 3rem);
	}
}

@media (max-width: $breakpoint-mobile) {
	.music-page {
		--stage-pad-x: 1.05rem;
	}

	.stage-topbar {
		height: calc(3.4rem + env(safe-area-inset-top));
		padding-block: calc(0.5rem + env(safe-area-inset-top)) 0.5rem;
		padding-inline: var(--stage-pad-x);
		background: linear-gradient(to bottom, rgb(5 7 16 / 42%) 0%, rgb(5 7 16 / 0%) 100%);
	}

	.topbar-title {
		display: none;
	}

	.stage-main {
		display: flex;
		flex-direction: column;
		gap: 0;
		padding-inline: var(--stage-pad-x);
	}

	.stage-cover-col {
		flex: none;
		padding-block: 0.2rem 0.8rem;
	}

	.cover-slot {
		width: min(50vw, 12rem);
		margin-inline: auto;
	}

	.stage-lyrics-col {
		flex: 1;
		min-height: 0;
		padding-block: 0.2rem 0;
	}

	.music-page.is-cover-hidden .stage-lyrics-col {
		max-width: none;
	}

	.lyrics-slot {
		font-size: calc(1.14rem * var(--lyric-scale, 1));
	}

	.lyrics-hint {
		display: none;
	}

	.stage-now {
		display: flex;
		margin-inline: var(--stage-pad-x);
		margin-bottom: 0.2rem;
	}

	.stage-gesture {
		inset-block-end: 14rem;
		padding-inline: 0.85rem;
	}

	.gesture-pill {
		gap: 0.65rem;
		padding: 0.42rem 0.7rem 0.42rem 0.42rem;
		border-radius: 2.6rem;
	}

	.gesture-play {
		width: 2.9rem;
		height: 2.9rem;
		font-size: 1.15rem;
	}

	.gesture-title {
		font-size: 0.82rem;
	}

	.gesture-text {
		overflow: hidden;
		max-width: 10.5rem;
		font-size: 0.66rem;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.stage-fallback {
		padding: 1.4rem calc(1.2rem + var(--stage-pad-x));
	}
}

@media (max-width: $breakpoint-phone) {
	.topbar-song {
		display: none;
	}

	.stage-cover-col {
		padding-block: 0.1rem 0.5rem;
	}

	.cover-slot {
		width: min(46vw, 10.5rem);
	}
}

@media (prefers-reduced-motion: reduce) {
	.gesture-play,
	.topbar-btn,
	.cover-toggle,
	.fallback-btn {
		transition: none;
	}

	.gesture-pulse {
		animation: none;
	}

	.lyrics-slot {
		transition: none;
	}
}
</style>
