<script setup lang="ts">
/**
 * /music —— 可分享的播放页。
 *
 * 链接形如 /music?id=<网易云歌曲 id>&start=<秒>：
 * - 打开时带上进度准备歌曲并尝试自动播放，被浏览器拦截就亮出中央播放键；
 * - 歌切换/暂停时把 id 与 start 写回地址栏（replace，不加历史），方便直接分享；
 * - 整页是覆盖站点的固定暗色舞台，歌词复用共享的 <BlogMusicLyrics>，
 *   播放状态、歌单、设置统统来自 Pinia 的 useMusicStore，不另开一个 audio；
 * - 页面右上 / 右下的补充信息全部图标化：封面切换、工具、热评、MV 入口都不写字。
 */
const route = useRoute()
const router = useRouter()
const music = useMusicStore()
const colorMode = useColorMode()
const toast = useToast()
const requestUrl = useRequestURL()
const isMobile = useMediaQuery('(max-width: 768px)')
const { copy, isSupported: clipboardSupported } = useClipboard({ legacy: true })
/**
 * 封面 / MV 的「播放放大、暂停缩小」跟随播放键点按；切歌瞬间的 playing 抖动不触发。
 * 初值要读取 store：从小窗进入时歌曲已经在播，之后不会再有 playing 变 true 的时机，
 * 否则封面会停在暂停态的小尺寸，要暂停再播放才会弹大。
 */
const coverPlaying = ref(music.playing)
let lastSongSwitchAt = 0
let coverPlayTimer: ReturnType<typeof setTimeout> | undefined

const { playing, currentSong, currentSec, lrcLines, lrcIndex, wordIndex, lyricStatus, effects, settings } = storeToRefs(music)

/** 网易云热评（/api/comment） */
interface HotComment {
	id: string
	content: string
	likes: number
	nickname: string
	avatar?: string
	time?: number
}

interface CommentPayload {
	total: number
	comments: HotComment[]
}

/** 网易云 MV（/api/mv），无 MV 时接口返回 { mv: null } */
interface MvPayload {
	mvid: string
	name: string
	artist: string
	cover?: string
	duration?: number
	url: string
	/** 各清晰度直链：'1080' | '720' | '480' | '240' */
	urls?: Record<string, string>
}

type MvResponse = MvPayload | { mv: null }

// 初始分享参数只读一次，之后地址栏由页面接管
const initialId = typeof route.query.id === 'string' ? route.query.id : ''
const initialStart = parseStart(route.query.start)

const booting = ref(true)
const bootError = ref(false)
/** 自动播放被浏览器拦截：底部播放键脉冲提示，点一下即可开始 */
const needsGesture = ref(false)
/** 音频元信息都没拿到（duration === 0），多半是直链失效/网络问题 */
const audioFailed = ref(false)
const coverVisible = ref(true)
const lyricsVisible = ref(true)
const playlistOpen = ref(false)

// 先按浅色渲染（与 SSR 一致），挂载后再读真实主题，避免水合类名不一致
const isLight = ref(true)
/** 副歌起点：让背景一起亮一下 */
const pushPulse = ref(false)
let pushTimer: ReturnType<typeof setTimeout> | undefined

// ---------- 热评卡片 ----------
const hotComments = ref<HotComment[]>([])
const commentIndex = ref(0)
let commentTimer: ReturnType<typeof setTimeout> | undefined
let commentSeq = 0

// ---------- MV 影音模式 ----------
/** 封面里联播 MV（480p、静音、跟歌曲时间轴），不再提供全屏 */
const mvOn = ref(false)
const mvPayload = ref<MvPayload | null>(null)
const mvLoading = ref(false)
/** 页面按 100ms 采样当前播放进度，喂给封面视频做同步 */
const syncSec = ref(0)
let mvSeq = 0
/** 收起封面前 MV 正在播放：再次显示封面时自动恢复 MV，而不是退回静态封面 */
const resumeMv = ref(false)

const hasSong = computed(() => !!currentSong.value)
const showCover = computed(() => hasSong.value && coverVisible.value)
const showFallback = computed(() => !booting.value && !hasSong.value)
const pageHeading = computed(() => currentSong.value
	? `${currentSong.value.name} - ${currentSong.value.artist}`
	: '音乐播放')
const pageTitle = computed(() => pageHeading.value)
const pageDescription = computed(() => {
	const song = currentSong.value
	if (!song)
		return '把整块屏幕让给歌词的音乐播放页面。'
	const alias = song.alias ? `（${song.alias}）` : ''
	return `正在听 ${song.artist} 的《${song.name}》${alias}，逐字歌词、罗马音与情绪特效。`
})
/** 封面是站内相对的 /api/pic 代理，分享元数据必须还原成绝对地址 */
const ogImage = computed(() => {
	const pic = currentSong.value?.pic
	if (!pic)
		return undefined
	try {
		return new URL(pic, requestUrl.origin).href
	}
	catch {
		return undefined
	}
})

const activeComment = computed(() => hotComments.value[commentIndex.value] ?? null)
const commentVisible = computed(() => settings.value.comments && hotComments.value.length > 0)

/** 点赞数：641 / 4.4万 / 1.2亿 */
function formatLikes(value: number): string {
	const likes = Math.max(0, Math.round(value || 0))
	if (likes >= 100_000_000)
		return `${(likes / 100_000_000).toFixed(1).replace(/\.0$/, '')}亿`
	if (likes >= 10_000)
		return `${(likes / 10_000).toFixed(1).replace(/\.0$/, '')}万`
	return String(likes)
}

/** 影音模式只保留 480p：省流量也最不容易卡 */
const mvCoverUrl = computed(() => {
	const urls = mvPayload.value?.urls
	return urls?.['480'] ?? urls?.['720'] ?? urls?.['1080'] ?? urls?.['240'] ?? mvPayload.value?.url ?? ''
})

useSeoMeta({
	title: () => pageTitle.value,
	description: () => pageDescription.value,
	ogTitle: () => pageTitle.value,
	ogDescription: () => pageDescription.value,
	ogImage: () => ogImage.value,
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

/** 自动播放被拦截时，延迟亮出播放键脉冲；只有真没加载出音频才给「重试」态 */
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
		syncQuery(music.currentSong.id, music.getCurrentTime(), true)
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

// ---------- 热评：加载与轮播 ----------

function stopCommentRotation() {
	clearTimeout(commentTimer)
	commentTimer = undefined
}

function scheduleCommentRotation() {
	stopCommentRotation()
	if (!alive || hotComments.value.length < 2)
		return
	// 每条热评停留 8.5~12 秒，慢慢看，不抢歌词的注意力
	commentTimer = setTimeout(() => {
		if (!alive || !hotComments.value.length)
			return
		commentIndex.value = (commentIndex.value + 1) % hotComments.value.length
		scheduleCommentRotation()
	}, 8500 + Math.round(Math.random() * 3500))
}

async function loadHotComments(id: string) {
	const seq = ++commentSeq
	stopCommentRotation()
	hotComments.value = []
	commentIndex.value = 0
	if (!id)
		return
	try {
		const data = await $fetch<CommentPayload | null>('/api/comment', {
			params: { id },
			timeout: 12_000,
		})
		if (!alive || seq !== commentSeq)
			return
		hotComments.value = (data?.comments ?? []).filter(item => !!item?.content?.trim())
		scheduleCommentRotation()
	}
	catch {
		if (alive && seq === commentSeq)
			hotComments.value = []
	}
}

function resetMv() {
	mvSeq++
	mvOn.value = false
	mvLoading.value = false
	mvPayload.value = null
	resumeMv.value = false
}

/** 打开影音模式：只拉地址，不暂停歌曲；视频静音、跟音频同步 */
function toggleCover() {
	if (coverVisible.value) {
		const resume = mvOn.value
		closeCoverMv()
		resumeMv.value = resume
		coverVisible.value = false
		lyricsVisible.value = true
		return
	}
	restoreCover()
}

/** 重新显示封面；若收起前正在放 MV，则继续放 MV */
function restoreCover() {
	coverVisible.value = true
	if (resumeMv.value) {
		resumeMv.value = false
		void openMv()
	}
}

/** 收起 / 显示歌词列（动画与收起封面一致；至少保留封面或歌词其中之一） */
function toggleLyrics() {
	if (lyricsVisible.value) {
		lyricsVisible.value = false
		if (!coverVisible.value)
			restoreCover()
		return
	}
	lyricsVisible.value = true
}

async function openMv() {
	const song = currentSong.value
	if (!song?.mvid)
		return
	resumeMv.value = false
	if (mvPayload.value) {
		coverVisible.value = true
		mvOn.value = true
		return
	}
	if (mvLoading.value)
		return
	mvLoading.value = true
	const seq = ++mvSeq
	try {
		const data = await $fetch<MvResponse>('/api/mv', {
			params: { id: song.id },
			timeout: 15_000,
		})
		if (!alive || seq !== mvSeq)
			return
		if (!data || !('url' in data) || !data.url) {
			toast.show('这首歌暂时没有可播放的 MV', { icon: 'tabler:video-off' })
			return
		}
		mvPayload.value = data
		coverVisible.value = true
		mvOn.value = true
		syncSec.value = music.getCurrentTime()
	}
	catch {
		if (alive && seq === mvSeq)
			toast.show('MV 加载失败了，稍后再试试', { icon: 'tabler:alert-triangle' })
	}
	finally {
		if (seq === mvSeq)
			mvLoading.value = false
	}
}

/** 从影音模式回到普通封面 */
function closeCoverMv() {
	mvOn.value = false
	resumeMv.value = false
	if (mvLoading.value) {
		mvSeq++
		mvLoading.value = false
	}
}

/** 副歌起点：背景亮一下 */
function onCameraPush() {
	pushPulse.value = true
	clearTimeout(pushTimer)
	pushTimer = setTimeout(() => {
		pushPulse.value = false
	}, 2600)
}

/** 100ms 采样一次进度，喂给封面视频做同步 */
useIntervalFn(() => {
	if (!mvOn.value)
		return
	syncSec.value = music.getCurrentTime()
}, 100)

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

function openPlaylist() {
	playlistOpen.value = true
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
	if (e.key === 'Escape') {
		if (playlistOpen.value) {
			e.preventDefault()
			playlistOpen.value = false
		}
		return
	}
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
	else if (e.key === 'm' || e.key === 'M') {
		music.toggleMute()
	}
	else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
		e.preventDefault()
		music.setVolume(music.volume + (e.key === 'ArrowUp' ? 0.05 : -0.05))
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
	isLight.value = colorMode.value !== 'dark'
	boot()
})

onBeforeUnmount(() => {
	alive = false
	clearGestureTimer()
	clearTimeout(pushTimer)
	clearTimeout(coverPlayTimer)
	stopCommentRotation()
	commentSeq++
	resetMv()
	scrollLock.value = false
	music.persistProgress()
})

// 播放状态变化：收起播放键提示，暂停时把进度写回地址栏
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

// 点播放 / 暂停 → 封面与 MV 弹大 / 缩回；切歌瞬间的 playing 变化不参与
watch(playing, (value) => {
	const elapsed = Date.now() - lastSongSwitchAt
	if (elapsed < 700) {
		clearTimeout(coverPlayTimer)
		coverPlayTimer = setTimeout(() => {
			coverPlaying.value = value
		}, 720 - elapsed)
		return
	}
	clearTimeout(coverPlayTimer)
	coverPlaying.value = value
})

watch(() => currentSong.value?.id, () => {
	lastSongSwitchAt = Date.now()
})

// 元信息一旦加载出来，就不再提示「音频没准备好」
watch(() => music.duration, (value) => {
	if (value > 0)
		audioFailed.value = false
})

// 换歌：热评与 MV 都跟着换；MV 层开着时直接收起
watch(() => currentSong.value?.id, (id) => {
	if (!booted || !id)
		return
	needsGesture.value = false
	audioFailed.value = false
	syncQuery(id, 0, true)
	if (!music.playing)
		scheduleGestureCheck()
})

// 热评 + MV 状态与当前歌曲解耦：即使是从站内播放器切过来的也要加载
watch(() => currentSong.value?.id, (id) => {
	resetMv()
	if (id)
		loadHotComments(id)
}, { immediate: true })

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

// 别名/MV 可能在播放后由 /api/song 静默补全，这里只做兜底刷新（不算新歌）
watch(() => currentSong.value?.mvid, () => {
	if (!currentSong.value?.mvid)
		resetMv()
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
	:class="{ 'is-light': isLight, 'is-cover-hidden': !showCover, 'is-lyrics-hidden': !lyricsVisible }"
>
	<BlogMusicStageBackdrop :pic="currentSong?.pic ?? ''" :light="isLight" :pulse="pushPulse" />

	<header class="stage-topbar">
		<button type="button" class="topbar-btn" title="返回" aria-label="返回" @click="goBack">
			<Icon name="tabler:arrow-left" />
		</button>
		<div v-if="currentSong" class="view-actions">
			<button v-if="currentSong.mvid && (isMobile || !showCover)" type="button" class="topbar-btn" :aria-pressed="mvOn" :disabled="mvLoading" @click="mvOn ? closeCoverMv() : openMv()">
				<Icon name="tabler:movie" />{{ mvLoading ? '载入中' : mvOn ? '关闭 MV' : 'MV' }}
			</button>
			<button v-if="isMobile" type="button" class="topbar-btn" @click="toggleCover">
				<Icon :name="showCover ? 'tabler:microphone' : 'tabler:disc'" />{{ showCover ? '歌词' : '封面' }}
			</button>
		</div>
	</header>

	<section class="stage-main" aria-label="播放舞台">
		<section v-if="currentSong" class="stage-cover-col" :aria-hidden="!coverVisible" :inert="!coverVisible || undefined">
			<div class="cover-slot">
				<BlogMusicStageCover
					:name="currentSong.name"
					:artist="currentSong.artist"
					:alias="currentSong.alias"
					:pic="currentSong.pic"
					:playing="coverPlaying"
					:has-mv="!isMobile && !!currentSong.mvid"
					:mv-src="mvCoverUrl"
					:mv-on="mvOn"
					:mv-loading="mvLoading"
					:current-time="syncSec"
					:duration="music.duration"
					@play-mv="openMv"
					@close-mv="closeCoverMv"
				/>
			</div>

			<BlogMusicStageControls
				v-if="!isMobile && showCover"
				side
				:needs-gesture="needsGesture"
				:audio-failed="audioFailed"
				:cover-visible="coverVisible"
				:lyrics-visible="lyricsVisible"
				@open-playlist="openPlaylist"
				@toggle-cover="toggleCover"
				@toggle-lyrics="toggleLyrics"
				@share="share"
			/>
		</section>

		<section
			v-if="!isMobile || !showCover"
			class="stage-lyrics-col"
			:aria-hidden="!lyricsVisible"
			:inert="!lyricsVisible || undefined"
		>
			<div class="lyrics-slot">
				<BlogMusicStageLyrics
					:lines="lrcLines"
					:effects="effects"
					:active-index="lrcIndex"
					:word-index="wordIndex"
					:effects-enabled="settings.effects"
					:translate="settings.translate"
					:status="lyricStatus"
					:has-song="hasSong"
					:anchor="isMobile ? 0.48 : 0.44"
					@seek="music.seekTo($event)"
					@push="onCameraPush"
				/>
			</div>
		</section>

		<Transition name="hot-panel">
			<aside v-if="commentVisible && activeComment && (!isMobile || !showCover)" class="stage-hot" aria-label="网易云热评">
				<Transition name="hot-fade" mode="out-in">
					<div
						:key="activeComment.id"
						class="hot-item"
						@mouseenter="stopCommentRotation"
						@mouseleave="scheduleCommentRotation"
					>
						<p class="hot-text">
							{{ activeComment.content }}
						</p>
						<p class="hot-meta">
							网易云热评 · {{ formatLikes(activeComment.likes) }} 赞
						</p>
					</div>
				</Transition>
			</aside>
		</Transition>
	</section>

	<h1 v-if="!showCover" class="visually-hidden">
		{{ pageHeading }}
	</h1>

	<BlogMusicStageControls
		v-if="isMobile || !showCover"
		:needs-gesture="needsGesture"
		:audio-failed="audioFailed"
		:cover-visible="coverVisible"
		:lyrics-visible="lyricsVisible"
		@open-playlist="openPlaylist"
		@toggle-cover="toggleCover"
		@toggle-lyrics="toggleLyrics"
		@share="share"
	/>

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

	// 列宽多留 1.5rem 给左右内边距：封面播放时放大到 1.03 倍，不会顶出所在列被 overflow 裁掉
	--stage-cover-col: calc(clamp(17.5rem, 27vw, 25rem) + 1.5rem);
	--stage-gap: clamp(2rem, 5vw, 5rem);
	--cover-col-w: var(--stage-cover-col);
	--cover-gap: var(--stage-gap);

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

.music-page.is-cover-hidden {
	--cover-col-w: 0px;
	--cover-gap: 0px;
}

.music-page.is-lyrics-hidden {
	--cover-gap: 0px;
}

// ---------- 顶栏（图标化：左返回 / 中小圆点 / 右图标键） ----------

.view-actions {
	display: flex;
	gap: 0.5rem;

	.topbar-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		width: auto;
		padding-inline: 0.85rem;
		border-radius: 2rem;
		font-size: 0.88rem;
		font-weight: 600;
	}
}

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
	transition: background-color 0.2s, color 0.2s, transform 0.2s, border-color 0.2s;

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

	&.active {
		border-color: rgb(168 192 255 / 45%);
		background: rgb(168 192 255 / 16%);
		color: var(--stage-ink);
	}
}

// ---------- 主体（封面列可动画收起，歌词平滑让位） ----------

.stage-main {
	display: flex;
	flex: 1;
	align-items: stretch;
	justify-content: flex-start;
	gap: var(--cover-gap);
	position: relative;
	min-height: 0;
	padding-inline: var(--stage-pad-x);
	transition: gap 0.45s cubic-bezier(0.22, 1, 0.36, 1);
	z-index: 1;
}

.stage-cover-col {
	display: flex;
	flex: 0 0 var(--cover-col-w);
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: clamp(0.9rem, 2.4vh, 1.6rem);
	overflow-y: auto;
	min-width: 0;
	min-height: 0;
	padding-block: clamp(0.5rem, 2vh, 1.5rem) 0;
	padding-inline: 0.75rem;
	transition:
		flex-basis 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		flex-grow 0.45s cubic-bezier(0.22, 1, 0.36, 1);
	scrollbar-width: none;
}

.music-page.is-cover-hidden .stage-cover-col {
	padding-inline: 0;
	pointer-events: none;
}

.cover-slot {
	width: 100%;
	max-width: min(100%, 25rem);
	margin-block: auto;
	transition: opacity 0.35s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.music-page.is-cover-hidden .cover-slot {
	opacity: 0;
	transform: translateX(-2.2rem) scale(0.94);
}

.stage-lyrics-col {
	display: flex;
	flex: 1 1 0;
	flex-direction: column;
	overflow: hidden;
	min-width: 0;
	min-height: 0;
	padding-block: clamp(0.5rem, 2vh, 1.5rem) 0;
	transition:
		flex-grow 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		opacity 0.35s ease,
		transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.music-page.is-cover-hidden .stage-lyrics-col {
	max-width: 62rem;
	margin-inline: auto;
}

.music-page.is-lyrics-hidden .stage-cover-col {
	flex-grow: 1;
}

// 收起歌词：与收起封面镜像——歌词列淡出右滑，封面列摊开居中
.music-page.is-lyrics-hidden .stage-lyrics-col {
	flex-grow: 0;
	opacity: 0;
	transform: translateX(2.2rem) scale(0.94);
	pointer-events: none;
}

.lyrics-slot {
	flex: 1;
	min-height: 0;
	font-size: clamp(1.05rem, 1.5vw, 1.28rem);
}

// ---------- 网易云热评：不要毛玻璃盒子，直接一段话 + 点赞数 ----------

.stage-hot {
	position: absolute;
	inset-block-end: 0.7rem;
	inset-inline-end: var(--stage-pad-x);
	width: min(24rem, calc(100% - 2rem));
	text-align: end;
	text-shadow: 0 0.08rem 0.6rem rgb(4 6 16 / 55%);
	pointer-events: auto;
	z-index: 3;
}

.hot-item {
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 0.28rem;
}

.hot-text {
	display: -webkit-box;
	overflow: hidden;
	margin: 0;
	font-size: 0.84rem;
	/* stylelint-disable-next-line property-no-vendor-prefix */
	-webkit-line-clamp: 4;
	line-height: 1.7;
	white-space: pre-line;
	text-wrap: pretty;
	color: var(--stage-ink-2);
	/* stylelint-disable-next-line property-no-vendor-prefix */
	-webkit-box-orient: vertical;

	&::before {
		content: "「";
	}

	&::after {
		content: "」";
	}
}

.hot-meta {
	font-size: 0.68rem;
	letter-spacing: 0.04em;
	color: var(--stage-ink-3);
}

.hot-fade-enter-active,
.hot-fade-leave-active {
	transition: opacity 0.4s ease, transform 0.4s ease;
}

.hot-fade-enter-from {
	opacity: 0;
	transform: translateY(0.35rem);
}

.hot-fade-leave-to {
	opacity: 0;
	transform: translateY(-0.35rem);
}

// 收起 / 展开网易云热评：向工具栏方向淡出缩回，展开时再滑回
.hot-panel-enter-active,
.hot-panel-leave-active {
	transform-origin: right bottom;
	transition: opacity 0.34s ease, transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);
}

.hot-panel-enter-from,
.hot-panel-leave-to {
	opacity: 0;
	transform: translate(0.65rem, 0.7rem) scale(0.92);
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
		height: calc(3.6rem + env(safe-area-inset-top));
		padding-block: calc(0.5rem + env(safe-area-inset-top)) 0.5rem;
		padding-inline: var(--stage-pad-x);
		background: linear-gradient(to bottom, rgb(5 7 16 / 42%) 0%, rgb(5 7 16 / 0%) 100%);
	}

	.topbar-btn {
		width: 2.6rem;
		height: 2.6rem;
	}

	.stage-main {
		display: flex;
		flex-direction: column;
		gap: 0;
		padding-inline: var(--stage-pad-x);
	}

	.stage-cover-col {
		flex: 1;
		overflow-y: auto;
		padding-inline: 0;
	}

	.music-page.is-cover-hidden .stage-cover-col {
		display: none;
	}

	.cover-slot {
		width: min(70vw, 26rem, max(7rem, calc(100dvh - 22rem - env(safe-area-inset-bottom) - env(safe-area-inset-top))));
		margin: auto;
	}

	.stage-lyrics-col {
		flex: 1;
		min-height: 0;
		padding-block: 0.2rem 0;
	}

	.music-page.is-cover-hidden .stage-lyrics-col {
		/* 移动端纵向 flex 下，桌面的 auto 左右外边距会让歌词列收缩成 fit-content，对唱右对齐长句会被裁；这里显式铺满 */
		width: 100%;
		max-width: none;
		margin-inline: 0;
	}

	.lyrics-slot {
		font-size: 1.16rem;
	}

	.stage-hot {
		inset-block-end: 0.4rem;
		width: min(20rem, calc(100% - 1.2rem));
	}

	.hot-text {
		font-size: 0.78rem;
		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-line-clamp: 2;
	}

	.stage-fallback {
		padding: 1.4rem calc(1.2rem + var(--stage-pad-x));
	}
}

@media (max-width: $breakpoint-phone) {
	.stage-hot {
		width: min(18rem, calc(100% - 0.8rem));
	}

	.hot-text {
		font-size: 0.74rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.topbar-btn,
	.fallback-btn,
	.cover-slot,
	.stage-cover-col,
	.stage-lyrics-col {
		transition: none;
	}

	.stage-main {
		transition: none;
	}

	.stage-hot,
	.hot-fade-enter-active,
	.hot-fade-leave-active,
	.hot-panel-enter-active,
	.hot-panel-leave-active {
		transition: none;
	}

	.hot-fade-enter-from,
	.hot-fade-leave-to,
	.hot-panel-enter-from,
	.hot-panel-leave-to {
		transform: none;
	}
}
</style>
