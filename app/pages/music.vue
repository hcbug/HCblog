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
const toolsOpen = ref(false)
const coverVisible = ref(true)
const playlistOpen = ref(false)
const hdrSupported = ref(false)
const toolsAnchor = useTemplateRef<HTMLDivElement>('tools-anchor')
const coverSlotEl = useTemplateRef<HTMLDivElement>('cover-slot')
/** 移动端收起封面时用实测高度做 max-height 过渡，避免内容溢出叠到顶栏 */
const { height: coverSlotHeight } = useElementSize(coverSlotEl)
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
/** 封面里联播 MV（480p、静音、跟歌曲时间轴） */
const mvOn = ref(false)
/** 放大后的全屏 MV 层（同样静音同步，歌曲继续播） */
const mvFull = ref(false)
const mvPayload = ref<MvPayload | null>(null)
const mvLoading = ref(false)
const mvFullVideoEl = useTemplateRef<HTMLVideoElement>('mv-full-video')
/** 页面按 250ms 采样当前播放进度，喂给封面视频与全屏视频做同步 */
const syncSec = ref(0)
let mvSeq = 0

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
const commentVisible = computed(() => hotComments.value.length > 0)

/** 封面里用 480p 省带宽；放大后再换 1080p / 720p */
const mvCoverUrl = computed(() => {
	const urls = mvPayload.value?.urls
	return urls?.['480'] ?? urls?.['720'] ?? urls?.['1080'] ?? urls?.['240'] ?? mvPayload.value?.url ?? ''
})
const mvFullUrl = computed(() => {
	const urls = mvPayload.value?.urls
	return urls?.['1080'] ?? urls?.['720'] ?? urls?.['480'] ?? urls?.['240'] ?? mvPayload.value?.url ?? ''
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

// 顶栏「工具」浮层：点面板外面或按 ESC 收起
onClickOutside(toolsAnchor, () => {
	toolsOpen.value = false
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

// ---------- MV：封面内联静音同步 + 全屏放大 ----------

/** 视频时长和歌曲差得多时按比例映射，避免 MV 自带的片头把整首拖偏 */
function mvTargetTime(el: HTMLVideoElement): number {
	const vDur = Number.isFinite(el.duration) ? el.duration : 0
	const songDur = music.duration
	if (vDur > 2 && songDur > 2 && Math.abs(vDur - songDur) > 2)
		return (syncSec.value / songDur) * vDur
	return syncSec.value
}

function syncFullVideo(force = false) {
	const el = mvFullVideoEl.value
	if (!el || !mvFull.value)
		return
	if (!Number.isFinite(el.duration) || el.duration <= 0)
		return
	const target = Math.max(0, Math.min(mvTargetTime(el), el.duration - 0.06))
	if (force || Math.abs(el.currentTime - target) > 0.35)
		el.currentTime = target
	el.muted = true
	el.volume = 0
	if (music.playing) {
		if (el.paused)
			el.play().catch(() => {})
	}
	else if (!el.paused) {
		el.pause()
	}
}

function resetMv() {
	mvSeq++
	mvOn.value = false
	mvFull.value = false
	mvLoading.value = false
	mvPayload.value = null
	const el = mvFullVideoEl.value
	if (el) {
		el.pause()
		el.removeAttribute('src')
		el.load()
	}
}

/** 打开影音模式：只拉地址，不暂停歌曲；视频静音、跟音频同步 */
async function openMv() {
	const song = currentSong.value
	if (!song?.mvid)
		return
	toolsOpen.value = false
	if (mvPayload.value) {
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
}

/** 放大 MV：全屏层继续静音同步，歌曲不中断 */
async function expandMv() {
	syncSec.value = music.getCurrentTime()
	mvFull.value = true
	await nextTick()
	syncFullVideo(true)
}

function closeMvFull() {
	mvFull.value = false
	syncSec.value = music.getCurrentTime()
}

/** 副歌起点：背景亮一下 */
function onCameraPush() {
	pushPulse.value = true
	clearTimeout(pushTimer)
	pushTimer = setTimeout(() => {
		pushPulse.value = false
	}, 2600)
}

/** 250ms 采样一次进度：视频同步、全屏层同步 */
useIntervalFn(() => {
	if (!mvOn.value && !mvFull.value)
		return
	syncSec.value = music.getCurrentTime()
	syncFullVideo()
}, 250)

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
	toolsOpen.value = false
	playlistOpen.value = true
}

async function share() {
	toolsOpen.value = false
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
		if (mvFull.value) {
			e.preventDefault()
			closeMvFull()
			return
		}
		if (toolsOpen.value) {
			e.preventDefault()
			toolsOpen.value = false
		}
		return
	}
	// 全屏 MV 打开时把空格/方向键留给 video 控件
	if (mvFull.value)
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
	clearTimeout(pushTimer)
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
	toolsOpen.value = false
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
	:class="{ 'is-light': isLight, 'is-cover-hidden': !showCover }"
	:style="{ '--cover-content-h': coverSlotHeight ? `${coverSlotHeight}px` : undefined }"
>
	<BlogMusicStageBackdrop :pic="currentSong?.pic ?? ''" :light="isLight" :pulse="pushPulse" />

	<header class="stage-topbar">
		<button type="button" class="topbar-btn" title="返回" aria-label="返回" @click="goBack">
			<Icon name="tabler:arrow-left" />
		</button>

		<div class="topbar-actions">
			<button
				type="button"
				class="topbar-btn cover-toggle"
				:class="{ active: coverVisible }"
				:aria-pressed="coverVisible"
				:title="coverVisible ? '收起封面，专注歌词' : '显示封面'"
				:aria-label="coverVisible ? '收起封面' : '显示封面'"
				@click="coverVisible = !coverVisible"
			>
				<Icon :name="coverVisible ? 'tabler:photo' : 'tabler:photo-off'" />
			</button>

			<div ref="tools-anchor" class="tools-anchor">
				<button
					type="button"
					class="topbar-btn tools-toggle"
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
					<div v-if="toolsOpen" class="tools-pop">
						<BlogMusicStageTools
							:hdr-supported="hdrSupported"
							@close="toolsOpen = false"
							@share="share"
						/>
					</div>
				</Transition>
			</div>
		</div>
	</header>

	<section class="stage-main" aria-label="播放舞台">
		<section v-if="currentSong" class="stage-cover-col" :aria-hidden="!coverVisible" :inert="!coverVisible || undefined">
			<div ref="cover-slot" class="cover-slot">
				<BlogMusicStageCover
					:name="currentSong.name"
					:artist="currentSong.artist"
					:alias="currentSong.alias"
					:pic="currentSong.pic"
					:playing="playing"
					:has-mv="!!currentSong.mvid"
					:mv-src="mvCoverUrl"
					:mv-on="mvOn && !mvFull"
					:mv-loading="mvLoading"
					:current-time="syncSec"
					:duration="music.duration"
					@play-mv="openMv"
					@close-mv="closeCoverMv"
					@expand-mv="expandMv"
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
					@push="onCameraPush"
				/>
			</div>
		</section>

		<aside v-if="commentVisible && activeComment" class="stage-hot" aria-label="网易云热评">
			<Transition name="hot-fade" mode="out-in">
				<p
					:key="activeComment.id"
					class="hot-text"
					@mouseenter="stopCommentRotation"
					@mouseleave="scheduleCommentRotation"
				>
					{{ activeComment.content }}
				</p>
			</Transition>
		</aside>
	</section>

	<div v-if="currentSong" class="stage-now" :aria-hidden="coverVisible" :inert="coverVisible || undefined">
		<span class="now-cover" aria-hidden="true">
			<img v-if="currentSong.pic" :src="currentSong.pic" alt="" referrerpolicy="no-referrer">
			<Icon v-else name="tabler:music" />
		</span>
		<span class="now-meta">
			<BlogMusicMarquee class="now-name" :text="currentSong.name" :speed="26" />
			<BlogMusicMarquee v-if="currentSong.alias" class="now-alias" :text="`（${currentSong.alias}）`" :speed="22" />
			<span class="now-artist">{{ currentSong.artist }}</span>
		</span>
		<button
			v-if="currentSong.mvid"
			type="button"
			class="now-mv"
			title="播放 MV"
			aria-label="播放 MV"
			@click="openMv"
		>
			<Icon name="tabler:movie" />
		</button>
	</div>

	<h1 v-if="!showCover" class="visually-hidden">
		{{ pageHeading }}
	</h1>

	<BlogMusicStageControls
		:needs-gesture="needsGesture"
		:audio-failed="audioFailed"
		@open-playlist="openPlaylist"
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

	<Teleport to="body">
		<Transition name="mv-layer">
			<div v-if="mvFull" class="mv-layer" role="dialog" aria-modal="true" aria-label="播放 MV" @click.self="closeMvFull">
				<div class="mv-shell">
					<header class="mv-head">
						<div class="mv-info">
							<p class="mv-name">
								{{ mvPayload?.name || currentSong?.name || 'MV' }}
							</p>
							<p class="mv-artist">
								{{ mvPayload?.artist || currentSong?.artist }}
							</p>
						</div>
						<div class="mv-actions">
							<span class="mv-badge">
								<Icon name="tabler:volume-off" />
								MV · 静音同步
							</span>
							<button type="button" class="mv-close" title="关闭 MV" aria-label="关闭 MV" @click="closeMvFull">
								<Icon name="tabler:x" />
							</button>
						</div>
					</header>

					<div class="mv-body">
						<video
							v-if="mvFullUrl"
							ref="mv-full-video"
							class="mv-video"
							:src="mvFullUrl"
							:poster="mvPayload?.cover || currentSong?.pic"
							muted
							playsinline
							preload="auto"
							disablepictureinpicture
							@loadedmetadata="syncFullVideo(true)"
							@canplay="syncFullVideo(true)"
						/>
						<div v-else class="mv-state" role="status">
							<Icon class="mv-spin" name="tabler:loader-2" />
							<p>正在准备 MV…</p>
						</div>
					</div>
				</div>
			</div>
		</Transition>
	</Teleport>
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
	--stage-cover-col: clamp(17.5rem, 27vw, 25rem);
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

// ---------- 顶栏（图标化：左返回 / 中小圆点 / 右图标键） ----------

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

.topbar-actions {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.5rem;
}

.tools-anchor {
	display: inline-flex;
	position: relative;
}

.tools-pop {
	position: absolute;
	inset-block-start: calc(100% + 0.65rem);
	inset-inline-end: 0;
	transform-origin: top right;
	z-index: 40;
}

.tools-pop-enter-active,
.tools-pop-leave-active {
	transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.tools-pop-enter-from,
.tools-pop-leave-to {
	opacity: 0;
	transform: translateY(-0.35rem) scale(0.97);
}

// RTL：浮层挂在逻辑右侧，缩放原点也跟着翻
:global([dir="rtl"]) .tools-pop {
	transform-origin: top left;
}

// ---------- 主体（封面列可动画收起，歌词平滑让位） ----------

.stage-main {
	display: grid;
	flex: 1;
	grid-template-columns: var(--cover-col-w) minmax(0, 1fr);
	gap: var(--cover-gap);
	position: relative;
	min-height: 0;
	padding-inline: var(--stage-pad-x);
	transition:
		grid-template-columns 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		gap 0.45s cubic-bezier(0.22, 1, 0.36, 1);
	z-index: 1;
}

.stage-cover-col {
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: 0;
	min-height: 0;
}

.music-page.is-cover-hidden .stage-cover-col {
	pointer-events: none;
}

.cover-slot {
	width: 100%;
	max-width: min(100%, 25rem);
	transition: opacity 0.35s ease, transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

.music-page.is-cover-hidden .cover-slot {
	opacity: 0;
	transform: translateX(-2.2rem) scale(0.94);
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
	font-size: clamp(1.05rem, 1.5vw, 1.28rem);
}

// ---------- 网易云热评：只留一段话，不显示头像/昵称/点赞 ----------

.stage-hot {
	position: absolute;
	inset-block-end: 0.5rem;
	inset-inline-end: var(--stage-pad-x);
	width: min(22rem, calc(100% - 2rem));
	padding: 0.72rem 1rem 0.78rem;
	border: 1px solid rgb(255 255 255 / 8%);
	border-radius: 1rem;
	box-shadow: 0 1rem 2.4rem rgb(2 4 10 / 38%);
	background: linear-gradient(160deg, rgb(255 255 255 / 7%), rgb(255 255 255 / 3%));
	backdrop-filter: blur(1rem) saturate(1.15);
	font-size: 0.8rem;
	line-height: 1.75;
	color: var(--stage-ink-2);
	pointer-events: auto;
	z-index: 3;

	&::before {
		content: "“";
		position: absolute;
		inset-block-start: -0.42em;
		inset-inline-start: 0.55rem;
		font-family: var(--font-serif, Georgia, serif);
		font-size: 2rem;
		line-height: 1;
		color: rgb(255 255 255 / 20%);
		pointer-events: none;
	}
}

.hot-text {
	display: -webkit-box;
	overflow: hidden;
	font-size: 0.82rem;
	/* stylelint-disable-next-line property-no-vendor-prefix */
	-webkit-line-clamp: 4;
	line-height: 1.75;
	white-space: pre-line;
	text-wrap: pretty;
	color: var(--stage-ink-2);
	/* stylelint-disable-next-line property-no-vendor-prefix */
	-webkit-box-orient: vertical;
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

// ---------- 收起封面后的紧凑歌曲信息（所有断点都会出现） ----------

.stage-now {
	display: flex;
	align-items: center;
	gap: 0.7rem;
	position: relative;
	overflow: hidden;
	opacity: 0;
	max-height: 0;
	margin-inline: var(--stage-pad-x);
	margin-bottom: 0;
	padding: 0;
	border: 0;
	border-radius: 0.9rem;
	background: rgb(255 255 255 / 5%);
	transform: translateY(0.5rem);
	transition:
		max-height 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		padding 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		margin 0.45s cubic-bezier(0.22, 1, 0.36, 1),
		opacity 0.35s ease,
		transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
	pointer-events: none;
	z-index: 2;
}

.music-page.is-cover-hidden .stage-now {
	opacity: 1;
	max-height: 8rem;
	margin-bottom: 0.35rem;
	padding: 0.5rem 0.6rem;
	border: 1px solid rgb(255 255 255 / 8%);
	transform: none;
	pointer-events: auto;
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
	gap: 0.08rem;
	min-width: 0;
}

.now-name {
	width: 100%;
	font-size: 0.86rem;
	font-weight: 600;
	line-height: 1.35;
	color: var(--stage-ink);
}

.now-alias {
	width: 100%;
	font-size: 0.68rem;
	line-height: 1.4;
	color: var(--stage-ink-3);
}

.now-artist {
	overflow: hidden;
	font-size: 0.7rem;
	line-height: 1.35;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink-3);
}

.now-mv {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 2.15rem;
	height: 2.15rem;
	border: 1px solid rgb(255 255 255 / 14%);
	border-radius: 50%;
	background: rgb(255 255 255 / 8%);
	font-size: 1rem;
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
		outline-offset: 2px;
	}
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

// ---------- MV 覆盖层 ----------

.mv-layer {
	display: flex;
	align-items: center;
	justify-content: center;
	position: fixed;
	inset: 0;
	padding: clamp(0.5rem, 1.6vw, 1.6rem);
	background: rgb(2 4 10 / 97%);
	backdrop-filter: blur(1rem);
	z-index: 900;
}

.mv-shell {
	display: flex;
	flex-direction: column;
	gap: 0.7rem;
	width: min(110rem, 100%);
	max-height: 100%;
}

.mv-head {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: space-between;
	gap: 1rem;
	padding-inline: 0.2rem;
}

.mv-info {
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
	min-width: 0;
}

.mv-name {
	overflow: hidden;
	font-size: clamp(0.95rem, 1.3vw, 1.15rem);
	font-weight: 600;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink, #F7F8FF);
}

.mv-artist {
	overflow: hidden;
	font-size: 0.76rem;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.mv-actions {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.6rem;
}

.mv-badge {
	display: inline-flex;
	align-items: center;
	gap: 0.3rem;
	padding: 0.24rem 0.6rem;
	border: 1px solid rgb(255 255 255 / 12%);
	border-radius: 1rem;
	font-size: 0.7rem;
	letter-spacing: 0.04em;
	white-space: nowrap;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));

	.iconify {
		font-size: 0.8rem;
	}
}

.mv-close {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 2.4rem;
	height: 2.4rem;
	border: 1px solid rgb(255 255 255 / 14%);
	border-radius: 50%;
	background: rgb(255 255 255 / 8%);
	backdrop-filter: blur(0.7rem);
	font-size: 1.1rem;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: background-color 0.2s, color 0.2s, transform 0.2s;

	&:hover {
		background: rgb(255 255 255 / 18%);
		color: #FFF;
	}

	&:active {
		transform: scale(0.94);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 3px;
	}
}

.mv-body {
	display: flex;
	flex: 1;
	align-items: center;
	justify-content: center;
	min-height: 0;
}

.mv-video {
	display: block;
	width: 100%;
	max-height: calc(100vh - 5.5rem);
	aspect-ratio: 16 / 9;
	border-radius: 1rem;
	box-shadow: 0 2rem 4rem rgb(0 0 0 / 65%);
	background: #000;
	object-fit: contain;
}

.mv-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.8rem;
	min-height: 12rem;
	padding: 2rem;
	font-size: 0.9rem;
	text-align: center;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));

	.iconify {
		font-size: 2.2rem;
		color: var(--stage-ink-3, rgb(205 210 238 / 46%));
	}

	.mv-spin {
		color: var(--stage-accent, #A8C0FF);
		animation: mv-spin 0.9s linear infinite;
	}
}

.mv-layer-enter-active,
.mv-layer-leave-active {
	transition: opacity 0.3s ease;
}

.mv-layer-enter-from,
.mv-layer-leave-to {
	opacity: 0;
}

.mv-layer-enter-active .mv-shell,
.mv-layer-leave-active .mv-shell {
	transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}

.mv-layer-enter-from .mv-shell,
.mv-layer-leave-to .mv-shell {
	transform: scale(0.96) translateY(0.6rem);
}

@keyframes mv-spin {
	to {
		transform: rotate(360deg);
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
		height: calc(3.6rem + env(safe-area-inset-top));
		padding-block: calc(0.5rem + env(safe-area-inset-top)) 0.5rem;
		padding-inline: var(--stage-pad-x);
		background: linear-gradient(to bottom, rgb(5 7 16 / 42%) 0%, rgb(5 7 16 / 0%) 100%);
	}

	.topbar-btn {
		width: 2.6rem;
		height: 2.6rem;
	}

	.topbar-actions {
		gap: 0.45rem;
	}

	.tools-pop {
		inset-block-start: calc(100% + 0.55rem);
	}

	.stage-main {
		display: flex;
		flex-direction: column;
		gap: 0;
		padding-inline: var(--stage-pad-x);
	}

	.stage-cover-col {
		flex: none;
		max-height: calc(var(--cover-content-h, 22rem) + 1rem);
		padding-block: 0.2rem 0.8rem;
		transition:
			max-height 0.45s cubic-bezier(0.22, 1, 0.36, 1),
			padding 0.45s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.music-page.is-cover-hidden .stage-cover-col {
		max-height: 0;
		padding-block: 0;
	}

	.cover-slot {
		width: min(48vw, 11.5rem);
		margin-inline: auto;
	}

	.music-page.is-cover-hidden .cover-slot {
		transform: translateY(-0.9rem) scale(0.94);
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
		font-size: 1.16rem;
	}

	.stage-hot {
		width: min(19rem, calc(100% - 1.2rem));
		padding: 0.55rem 0.7rem 0.6rem;
	}

	.hot-text {
		font-size: 0.78rem;
		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-line-clamp: 2;
	}

	.music-page.is-cover-hidden .stage-now {
		margin-bottom: 0.25rem;
	}

	.stage-fallback {
		padding: 1.4rem calc(1.2rem + var(--stage-pad-x));
	}

	.mv-layer {
		padding: 0;
		background: #000;
	}

	.mv-shell {
		gap: 0;
		width: 100%;
		height: 100%;
		max-height: none;
	}

	.mv-head {
		position: absolute;
		inset-block-start: 0;
		inset-inline: 0;
		padding: calc(0.7rem + env(safe-area-inset-top)) 1rem 1.6rem;
		background: linear-gradient(to bottom, rgb(0 0 0 / 82%) 0%, rgb(0 0 0 / 0%) 100%);
		z-index: 2;
	}

	.mv-body {
		flex: 1;
		align-items: stretch;
	}

	.mv-video {
		width: 100%;
		height: 100%;
		max-height: none;
		aspect-ratio: auto;
		border-radius: 0;
		box-shadow: none;
		object-fit: contain;
	}
}

@media (max-width: $breakpoint-phone) {
	.cover-slot {
		width: min(46vw, 10.5rem);
	}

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
	.stage-now,
	.stage-cover-col {
		transition: none;
	}

	.stage-main {
		transition: none;
	}

	.stage-hot,
	.hot-fade-enter-active,
	.hot-fade-leave-active,
	.mv-layer,
	.mv-layer-enter-active,
	.mv-layer-leave-active,
	.mv-layer-enter-active .mv-shell,
	.mv-layer-leave-active .mv-shell {
		transition: none;
	}

	.hot-fade-enter-from,
	.hot-fade-leave-to {
		transform: none;
	}

	.mv-layer-enter-from .mv-shell,
	.mv-layer-leave-to .mv-shell {
		transform: none;
	}

	.mv-state .mv-spin {
		animation: none;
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
