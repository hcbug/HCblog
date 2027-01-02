<script setup lang="ts">
/**
 * 全局音乐播放器（悬浮胶囊 + 展开面板），只是 useMusicStore() 的一层视图：
 * - 音频元素、歌单、歌词、时间、设置全部由 app/stores/music.ts 持有，
 *   与 /music 沉浸式页面共用同一个 audio，避免两个音源互相打架；
 * - 胶囊：旋转封面 + 卡拉OK歌词条 + 倒计时点 + 播放键，小胶囊形态（左栏折叠 / 窄屏）
 *   用封面外圈的圆环显示播放进度，底部细线淡出；
 * - 收起左侧栏后胶囊先向左滑出视口、再从右侧滑入停靠在右下角，并折成小胶囊；
 * - 面板：交给 MusicPanel 渲染，内部再拆 MusicPlaylist / MusicMoreMenu；
 * - 高频进度直接绑 store.progress（约 4Hz），由 CSS 过渡补平；逐字填充按音频真实时间逐帧推进当前字的进度变量。
 */

/** 移动端封面环形进度周长（r=18） */
const RING_CIRCUMFERENCE = 2 * Math.PI * 18

const route = useRoute()
const colorMode = useColorMode()
const musicStore = useMusicStore()
const layoutStore = useLayoutStore()
const { sidebarCollapsed, collapseReady } = storeToRefs(layoutStore)

const {
	currentSong,
	currentLine,
	playing,
	lrcLines,
	lyricStatus,
	settings,
	status: playerStatus,
} = storeToRefs(musicStore)

// ---------- 面板 UI 状态（只属于视图，不进 store） ----------
const expanded = ref(false)
const moreOpen = ref(false)
/** 本次浏览会话内关闭播放器（新开标签页后恢复） */
const dismissed = ref(false)

/** 歌词栏与胶囊歌词条共用的唯一开关；宽屏默认展开，窄屏默认收在「歌单」标签 */
const wideViewport = useMediaQuery('(min-width: 46rem)')
const lyricsOpen = ref(true)

const isMusicPage = computed(() => route.path === '/music')
const isLight = ref(true)
watch(colorMode, (value) => {
	isLight.value = value !== 'dark'
})

// ---------- 停靠：左栏收起时滑到右下角 ----------

/** 胶囊实时宽度：停靠位置 = 视口宽 - 胶囊宽 - 右侧留白 */
const capsuleWidth = ref(0)
const capsuleHeight = ref(0)
/** 首帧恢复折叠状态时先不播放滑动动画，避免刷新页面时胶囊横穿屏幕 */
const dockReady = ref(false)

/** 手动拖动后的胶囊位置（视口坐标）；为空时沿用停靠/默认位置 */
const manualPos = ref<{ x: number, y: number } | null>(null)
const dragging = ref(false)
const panelBelow = ref(false)
const panelAvailableH = ref<number | null>(null)
const panelShiftX = ref(0)

const SESSION_DISMISSED_KEY = 'music-player.dismissed'
const POSITION_STORAGE_KEY = 'music-player.position'

/** 左栏收起后，胶囊停靠到右侧栏底部；面板锚点同步翻到右下 */
const docked = computed(() => sidebarCollapsed.value && capsuleWidth.value > 0)
/** 胶囊只在左侧栏收起时折叠：展开歌词条跟着 lyricsOpen 走 */
const stripVisible = computed(() => lyricsOpen.value && !sidebarCollapsed.value)

// ---------- 两段式停靠动画：先朝离开的一侧滑出，换位后再从另一侧滑入 ----------

const DOCK_EXIT_MS = 220
const DOCK_ENTER_MS = 420

/** 真正生效的停靠位置：只有动画中点（胶囊不可见）才切换，避免横穿屏幕 */
const posDocked = ref(false)
/** idle 静止 / exit 正在滑出 / enter 正在滑入 */
const dockPhase = ref<'idle' | 'exit' | 'enter'>('idle')
/** 本轮动画的目标方向（true = 停靠到右下角），决定滑出 / 滑入的边 */
const dockMovingTo = ref(false)
/** 动画途中再次切换时先记下最新目标，等本轮结束再补一段，避免来回瞬移 */
let dockPending: boolean | null = null
let dockExitTimer: ReturnType<typeof setTimeout> | undefined
let dockEnterTimer: ReturnType<typeof setTimeout> | undefined

const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

function clearDockTimers() {
	clearTimeout(dockExitTimer)
	clearTimeout(dockEnterTimer)
}

/** 播放两段式停靠动画；首次恢复 / 减少动效时直接落位 */
function playDockTransition(target: boolean) {
	if (target === posDocked.value && dockPhase.value === 'idle')
		return
	// 还在动画中：记下目标，等这一轮滑入结束后再补，避免中途瞬移
	if (dockPhase.value !== 'idle') {
		dockPending = target
		return
	}
	if (!dockReady.value || prefersReducedMotion.value) {
		posDocked.value = target
		return
	}
	dockMovingTo.value = target
	dockPhase.value = 'exit'
	dockExitTimer = setTimeout(() => {
		// 中点：胶囊已滑出视口，此时才切换 left / bottom 与侧栏让位
		posDocked.value = target
		dockPhase.value = 'enter'
		dockEnterTimer = setTimeout(() => {
			dockPhase.value = 'idle'
			const next = dockPending
			dockPending = null
			if (next !== null && next !== posDocked.value)
				playDockTransition(next)
		}, DOCK_ENTER_MS + 40)
	}, DOCK_EXIT_MS)
}

// 胶囊宽度量到、折叠状态也恢复完成后，才开启停靠动画，避免刷新时先滑一段
watch([collapseReady, capsuleWidth], ([ready, width]) => {
	if (dockReady.value || !ready || !width)
		return
	requestAnimationFrame(() => {
		dockReady.value = true
		posDocked.value = docked.value
	})
})

// 停靠方向变化：面板先收起，滑动动画交给 playDockTransition
watch(docked, (target) => {
	closePanel()
	// 用户手动拖到别处后，不再被停靠逻辑拽回角落
	if (manualPos.value)
		return
	playDockTransition(target)
})

// 停靠右侧栏时给 aside 底部留出位置，避免胶囊盖住侧栏最后一个 widget
watchEffect(() => {
	if (typeof document === 'undefined')
		return
	document.documentElement.classList.toggle('music-docked', posDocked.value && dockReady.value && !manualPos.value)
})

/** 跟随封面提取一组渐变色（面板 / 胶囊 / 歌词卡共用） */
const palette = useCoverPalette(() => currentSong.value?.pic)

/** 面板横向展开方向：手动拖动后按胶囊在视口的左右半区决定，默认跟随停靠方向 */
const panelSide = computed<'left' | 'right'>(() => {
	if (manualPos.value && typeof window !== 'undefined')
		return manualPos.value.x + capsuleWidth.value / 2 > window.innerWidth / 2 ? 'right' : 'left'
	return posDocked.value ? 'right' : 'left'
})

/** 面板定位/缩放锚点随停靠方向/拖动位置翻转 */
const rootStyle = computed(() => {
	const style: Record<string, string> = {
		'--capsule-w': `${capsuleWidth.value}px`,
		'--panel-origin': `${panelBelow.value ? 'top' : 'bottom'} ${panelSide.value}`,
		'--panel-inset-start': panelSide.value === 'right' ? 'auto' : '0',
		'--panel-inset-end': panelSide.value === 'right' ? '0' : 'auto',
		'--panel-shift-x': `${panelShiftX.value}px`,
		// 跟随封面取色，小窗与胶囊共用同一组渐变
		'--cover-a': palette.value.a,
		'--cover-b': palette.value.b,
		'--cover-c': palette.value.c,
	}
	if (panelAvailableH.value !== null)
		style['--panel-available-h'] = `${panelAvailableH.value}px`
	if (manualPos.value) {
		style.insetInlineStart = `${manualPos.value.x}px`
		style.top = `${manualPos.value.y}px`
		style.bottom = 'auto'
		style.insetInlineEnd = 'auto'
	}
	return style
})

// ---------- 胶囊状态 ----------

const rootEl = useTemplateRef<HTMLDivElement>('root')
const stripBox = useTemplateRef<HTMLSpanElement>('strip-box')
const stripLine = useTemplateRef<HTMLSpanElement>('strip-line')
const stripTrans = useTemplateRef<HTMLSpanElement>('strip-trans')

/** 窄屏（与 $breakpoint-widescreen 一致）没有歌词条，环形进度常显 */
const compactViewport = useMediaQuery('(max-width: 1080px)')
/** 小胶囊形态（歌词条收起 / 左右栏都收起 / 窄屏）用封面外圈圆环显示进度 */
const ringVisible = computed(() => !stripVisible.value || compactViewport.value)
/** 圆环进度：不可见时回到满圆，重新出现时从满圆扫到当前进度（反向收起） */
const ringOffset = computed(() => {
	if (!ringVisible.value)
		return RING_CIRCUMFERENCE
	const ratio = Math.min(1, Math.max(0, musicStore.progress))
	return RING_CIRCUMFERENCE * (1 - ratio)
})

/** 胶囊底色复用封面做模糊底，切歌时自动换色 */
const capsuleArtStyle = computed(() => {
	const pic = currentSong.value?.pic
	return pic ? { backgroundImage: `url("${pic}")` } : {}
})

const stripHint = computed(() => {
	if (!currentSong.value) {
		if (playerStatus.value === 'error')
			return '歌单加载失败'
		if (playerStatus.value === 'loading')
			return '歌单加载中…'
		return '来点音乐吧'
	}
	if (lyricStatus.value === 'loading')
		return '歌词加载中…'
	if (!lrcLines.value.length)
		return '纯音乐也动人'
	// 前奏/间奏：不显示“暂无歌词”，交给卡拉OK倒计时点提示
	return ''
})

// ---------- 面板开关 ----------

function closePanel() {
	expanded.value = false
	moreOpen.value = false
}

function togglePanel() {
	if (expanded.value) {
		closePanel()
		return
	}
	expanded.value = true
	refreshPanelPlacement()
}

function toggleMore() {
	moreOpen.value = !moreOpen.value
}

function closeMore() {
	moreOpen.value = false
}

function toggleLyrics() {
	lyricsOpen.value = !lyricsOpen.value
}

// ---------- 拖动胶囊 / 小窗定位 / 本次会话关闭 ----------

function clampCapsulePos(x: number, y: number) {
	if (typeof window === 'undefined')
		return { x, y }
	const width = capsuleWidth.value || rootEl.value?.offsetWidth || 0
	const height = capsuleHeight.value || rootEl.value?.offsetHeight || 0
	const margin = 8
	return {
		x: Math.min(Math.max(margin, x), Math.max(margin, window.innerWidth - width - margin)),
		y: Math.min(Math.max(margin, y), Math.max(margin, window.innerHeight - height - margin)),
	}
}

/**
 * 根据胶囊当前位置决定小窗向上还是向下展开，并把小窗限制在视口内。
 * 默认（未拖动）位置沿用原有向上展开与 CSS 定位，不做额外位移。
 */
function refreshPanelPlacement() {
	if (typeof window === 'undefined' || !manualPos.value) {
		panelBelow.value = false
		panelAvailableH.value = null
		panelShiftX.value = 0
		return
	}
	const rect = rootEl.value?.getBoundingClientRect()
	if (!rect)
		return
	const gap = 12
	const edge = 8
	const maxPanel = Math.min(27.2 * 16, Math.max(160, window.innerHeight - 10.5 * 16))
	const above = rect.top - gap - edge
	const below = window.innerHeight - rect.bottom - gap - edge
	const useBelow = above < maxPanel && below > above
	panelBelow.value = useBelow
	panelAvailableH.value = Math.max(150, Math.min(maxPanel, useBelow ? below : above))

	if (!expanded.value) {
		panelShiftX.value = 0
		return
	}
	nextTick(() => {
		const panelEl = rootEl.value?.querySelector<HTMLElement>('.music-panel')
		const currentRect = rootEl.value?.getBoundingClientRect()
		if (!panelEl || !currentRect || !manualPos.value) {
			panelShiftX.value = 0
			return
		}
		const panelWidth = panelEl.offsetWidth
		const baseLeft = panelSide.value === 'right'
			? currentRect.left + currentRect.width - panelWidth
			: currentRect.left
		const targetLeft = Math.min(Math.max(edge, baseLeft), Math.max(edge, window.innerWidth - panelWidth - edge))
		panelShiftX.value = targetLeft - baseLeft
	})
}

function saveManualPos() {
	if (!manualPos.value || typeof localStorage === 'undefined')
		return
	try {
		localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(manualPos.value))
	}
	catch {}
}

function clampManualPos() {
	if (!manualPos.value)
		return
	manualPos.value = clampCapsulePos(manualPos.value.x, manualPos.value.y)
	refreshPanelPlacement()
}

function dismissPlayer() {
	closePanel()
	musicStore.pause()
	dismissed.value = true
	try {
		sessionStorage.setItem(SESSION_DISMISSED_KEY, '1')
	}
	catch {}
}

interface CapsuleDragState {
	pointerId: number
	startX: number
	startY: number
	originX: number
	originY: number
	moved: boolean
}

const DRAG_THRESHOLD = 4
let capsuleDrag: CapsuleDragState | null = null
let suppressCapsuleClick = false
let suppressClickTimer: ReturnType<typeof setTimeout> | undefined

function onCapsulePointerDown(event: PointerEvent) {
	if (!rootEl.value || (event.pointerType === 'mouse' && event.button !== 0))
		return
	const rect = rootEl.value.getBoundingClientRect()
	capsuleDrag = {
		pointerId: event.pointerId,
		startX: event.clientX,
		startY: event.clientY,
		originX: rect.left,
		originY: rect.top,
		moved: false,
	}
}

function onCapsulePointerMove(event: PointerEvent) {
	const drag = capsuleDrag
	if (!drag || drag.pointerId !== event.pointerId)
		return
	const dx = event.clientX - drag.startX
	const dy = event.clientY - drag.startY
	if (!drag.moved) {
		if (Math.hypot(dx, dy) < DRAG_THRESHOLD)
			return
		drag.moved = true
		dragging.value = true
		closePanel()
		try {
			(event.currentTarget as HTMLElement | null)?.setPointerCapture(event.pointerId)
		}
		catch {}
	}
	event.preventDefault()
	manualPos.value = clampCapsulePos(drag.originX + dx, drag.originY + dy)
}

function endCapsuleDrag(event: PointerEvent) {
	const drag = capsuleDrag
	if (!drag || drag.pointerId !== event.pointerId)
		return
	const moved = drag.moved
	capsuleDrag = null
	dragging.value = false
	try {
		(event.currentTarget as HTMLElement | null)?.releasePointerCapture(event.pointerId)
	}
	catch {}
	if (!moved)
		return
	suppressCapsuleClick = true
	clearTimeout(suppressClickTimer)
	suppressClickTimer = setTimeout(() => {
		suppressCapsuleClick = false
	}, 80)
	saveManualPos()
	refreshPanelPlacement()
}

function onCapsuleClickCapture(event: MouseEvent) {
	if (!suppressCapsuleClick)
		return
	event.preventDefault()
	event.stopPropagation()
}

// ---------- 胶囊歌词条：横向滚动跟随当前字 ----------

let prevStripLine = -1
let stripObserver: ResizeObserver | undefined
let capsuleObserver: ResizeObserver | undefined

function applyTransScroll(box: HTMLElement) {
	const transEl = stripTrans.value
	if (!transEl)
		return
	const overflow = transEl.scrollWidth - box.clientWidth
	if (overflow <= 1) {
		transEl.style.transform = ''
		return
	}
	const line = currentLine.value
	if (!line)
		return
	const last = line.words[line.words.length - 1]
	const lineEnd = last ? last.start + last.dur : line.time + 4
	const frac = Math.min(1, Math.max(0, (musicStore.getCurrentTime() - line.time) / Math.max(0.4, lineEnd - line.time)))
	// 允许少量越界滚动，让行尾最后一个字也能停在左侧舒适的阅读位置
	const overscroll = Math.min(box.clientWidth * 0.2, 40)
	transEl.style.transform = `translateX(${-((overflow + overscroll) * frac).toFixed(1)}px)`
}

/** 当前字停留在可视区左侧 32% 附近，随演唱推进平滑左移 */
function applyStripScroll(wordIndex: number) {
	const lineEl = stripLine.value
	const box = stripBox.value
	if (!lineEl || !box || wordIndex < 0)
		return
	const currentWord = lineEl.querySelectorAll<HTMLElement>('.strip-word')[wordIndex]
	if (!currentWord)
		return
	const boxWidth = box.clientWidth
	const overflow = lineEl.scrollWidth - boxWidth
	const overscroll = Math.min(boxWidth * 0.2, 40)
	if (overflow <= 1) {
		lineEl.style.setProperty('--strip-x', '0px')
	}
	else {
		const anchor = boxWidth * 0.32
		const target = Math.max(0, Math.min(overflow + overscroll, currentWord.offsetLeft + currentWord.offsetWidth / 2 - anchor))
		lineEl.style.setProperty('--strip-x', `${-target}px`)
	}
	applyTransScroll(box)
}

// 正在唱的字：填充进度 = (当前播放时间 - 字起点) / 字时长，逐帧写 CSS 变量；
// 暂停时停住，seek 到字中间也会立刻落到正确进度
let stripFillFrame = 0

function syncStripFill() {
	const word = currentLine.value?.words[musicStore.wordIndex]
	const lineEl = stripLine.value
	if (!word || !lineEl)
		return
	const el = lineEl.querySelector<HTMLElement>('.strip-word.current')
	if (!el)
		return
	const dur = Math.max(0.04, word.dur)
	const ratio = Math.min(1, Math.max(0, (musicStore.getCurrentTime() - word.start) / dur))
	el.style.setProperty('--word-fill', `${(ratio * 100).toFixed(2)}%`)
}

function stopStripFillLoop() {
	if (stripFillFrame)
		cancelAnimationFrame(stripFillFrame)
	stripFillFrame = 0
}

function startStripFillLoop() {
	if (stripFillFrame || typeof window === 'undefined')
		return
	const tick = () => {
		syncStripFill()
		stripFillFrame = requestAnimationFrame(tick)
	}
	stripFillFrame = requestAnimationFrame(tick)
}

watch(playing, (value) => {
	stopStripFillLoop()
	if (value)
		startStripFillLoop()
	else
		nextTick(syncStripFill)
}, { immediate: true })

watch([() => musicStore.lrcIndex, () => musicStore.wordIndex, () => musicStore.currentSec, currentLine], () => {
	nextTick(syncStripFill)
}, { flush: 'post' })

watch(stripLine, () => nextTick(syncStripFill), { flush: 'post' })

watch([() => musicStore.lrcIndex, () => musicStore.wordIndex], ([lineIndex, wordIndex]) => {
	const lineEl = stripLine.value
	if (!lineEl)
		return
	if (lineIndex !== prevStripLine) {
		prevStripLine = lineIndex
		lineEl.style.setProperty('--strip-x', '0px')
		if (stripTrans.value)
			stripTrans.value.style.transform = ''
		// 等新一行渲染完成后再测量位置
		requestAnimationFrame(() => applyStripScroll(wordIndex))
		return
	}
	applyStripScroll(wordIndex)
}, { flush: 'post' })

watch(stripBox, (box) => {
	stripObserver?.disconnect()
	if (!box)
		return
	stripObserver = new ResizeObserver(() => {
		prevStripLine = -1
		applyStripScroll(musicStore.wordIndex)
	})
	stripObserver.observe(box)
}, { flush: 'post' })

// 切换衬线字体后胶囊歌词字宽会变：重新按当前字对齐滚动位置
watch(() => settings.value.serif, () => {
	requestAnimationFrame(() => applyStripScroll(musicStore.wordIndex))
}, { flush: 'post' })

// 胶囊宽度变化（歌词条显隐、切歌换字宽）时同步停靠偏移
watch(rootEl, (el) => {
	capsuleObserver?.disconnect()
	if (!el)
		return
	capsuleObserver = new ResizeObserver(([entry]) => {
		if (entry) {
			capsuleWidth.value = Math.round(entry.contentRect.width)
			capsuleHeight.value = Math.round(entry.contentRect.height)
			if (manualPos.value)
				clampManualPos()
		}
	})
	capsuleObserver.observe(el)
}, { flush: 'post' })

function onViewportResize() {
	clampManualPos()
	refreshPanelPlacement()
}

// ---------- 全局交互：ESC / 点击外部 ----------

function onKeydown(event: KeyboardEvent) {
	if (event.key !== 'Escape' || !expanded.value)
		return
	if (moreOpen.value) {
		moreOpen.value = false
		return
	}
	closePanel()
}

function onPointerDown(event: PointerEvent) {
	if (!expanded.value)
		return
	const target = event.target
	if (rootEl.value && target instanceof Node && rootEl.value.contains(target))
		return
	closePanel()
}

// ---------- 生命周期 ----------

onMounted(() => {
	isLight.value = colorMode.value !== 'dark'
	syncStripFill()
	if (!wideViewport.value)
		lyricsOpen.value = false
	// 本次会话关闭标记与新标签页恢复：关闭只影响当前浏览会话
	try {
		dismissed.value = sessionStorage.getItem(SESSION_DISMISSED_KEY) === '1'
		const saved = JSON.parse(localStorage.getItem(POSITION_STORAGE_KEY) ?? 'null') as { x?: number, y?: number } | null
		const savedX = Number(saved?.x)
		const savedY = Number(saved?.y)
		if (saved && Number.isFinite(savedX) && Number.isFinite(savedY))
			manualPos.value = { x: savedX, y: savedY }
	}
	catch {}
	// /music 页面自己负责初始化，避免两边同时拉歌单
	if (!isMusicPage.value && !dismissed.value)
		void musicStore.init()
	document.addEventListener('keydown', onKeydown)
	document.addEventListener('pointerdown', onPointerDown)
	window.addEventListener('resize', onViewportResize, { passive: true })
})

onBeforeUnmount(() => {
	document.documentElement.classList.remove('music-docked')
	clearDockTimers()
	clearTimeout(suppressClickTimer)
	stopStripFillLoop()
	stripObserver?.disconnect()
	capsuleObserver?.disconnect()
	document.removeEventListener('keydown', onKeydown)
	document.removeEventListener('pointerdown', onPointerDown)
	window.removeEventListener('resize', onViewportResize)
})

// 进出沉浸式页面：离开 /music 后补一次初始化；路由变化时收起面板
watch(isMusicPage, (hidden) => {
	if (hidden) {
		closePanel()
		return
	}
	if (!dismissed.value)
		void musicStore.init()
})

watch(() => route.fullPath, () => closePanel())
</script>

<template>
<div
	v-if="!isMusicPage && !dismissed"
	ref="root"
	class="music-player"
	:class="{
		expanded,
		'docked': posDocked,
		'dock-ready': dockReady,
		'dock-animating': dockPhase !== 'idle',
		'dock-exit-left': dockPhase === 'exit' && dockMovingTo,
		'dock-exit-right': dockPhase === 'exit' && !dockMovingTo,
		'dock-enter-right': dockPhase === 'enter' && dockMovingTo,
		'dock-enter-left': dockPhase === 'enter' && !dockMovingTo,
		'lyric-hidden': !stripVisible,
		'is-dragged': !!manualPos,
		'is-dragging': dragging,
		'is-light': isLight,
	}"
	:style="rootStyle"
>
	<!-- 展开面板 -->
	<Transition name="panel">
		<BlogMusicPanel
			v-if="expanded"
			:more-open="moreOpen"
			:lyrics-open="lyricsOpen"
			:dock-right="posDocked"
			:panel-below="panelBelow"
			@close="closePanel"
			@dismiss="dismissPlayer"
			@toggle-more="toggleMore"
			@close-more="closeMore"
			@toggle-lyrics="toggleLyrics"
			@set-lyrics="lyricsOpen = $event"
		/>
	</Transition>

	<!-- 胶囊：封面 | 歌词条 | 倒计时点 | 播放键 + 底部细进度线 -->
	<div
		class="capsule-area"
		@pointerdown="onCapsulePointerDown"
		@pointermove="onCapsulePointerMove"
		@pointerup="endCapsuleDrag"
		@pointercancel="endCapsuleDrag"
		@click.capture="onCapsuleClickCapture"
	>
		<div class="capsule">
			<div class="capsule-art" :style="capsuleArtStyle" aria-hidden="true" />
			<div class="capsule-veil" aria-hidden="true" />

			<button
				class="capsule-cover"
				:aria-label="expanded ? '收起音乐面板' : '展开音乐面板'"
				:aria-expanded="expanded"
				@click="togglePanel"
			>
				<span class="cover-disc" :class="{ spinning: playing }">
					<img v-if="currentSong?.pic" :src="currentSong.pic" alt="" loading="lazy" referrerpolicy="no-referrer">
					<Icon v-else-if="playerStatus === 'error'" name="tabler:music-off" />
					<Icon v-else name="tabler:music" />
				</span>
				<!-- 小胶囊 / 窄屏：围绕封面的环形播放进度 -->
				<svg class="cover-ring" viewBox="0 0 40 40" aria-hidden="true">
					<circle class="cover-ring-bg" cx="20" cy="20" r="18" />
					<circle
						class="cover-ring-fill"
						cx="20"
						cy="20"
						r="18"
						:stroke-dasharray="RING_CIRCUMFERENCE"
						:stroke-dashoffset="ringOffset"
					/>
				</svg>
			</button>

			<!-- 卡拉OK歌词条：逐字填充 + 横向滚动跟随，点击同样切换面板 -->
			<button
				class="capsule-lyric"
				:aria-label="expanded ? '收起音乐面板' : '展开音乐面板查看歌词'"
				:aria-expanded="expanded"
				:tabindex="stripVisible ? 0 : -1"
				@click="togglePanel"
			>
				<BlogMusicCountdownDots v-if="musicStore.countdown.active" class="capsule-dots" />
				<span v-else-if="currentLine" ref="strip-box" class="strip-box" :class="{ 'effects-on': settings.effects, 'is-serif': settings.serif }">
					<span ref="strip-line" class="strip-line lyric-line active" :class="`fx-${musicStore.currentEffect.kind}`">
						<span :key="musicStore.lrcIndex" class="lyric-anim">
							<template v-if="currentLine.words.length">
								<span
									v-for="(word, wordIndex) in currentLine.words"
									:key="wordIndex"
									class="strip-word lyric-word" :data-text="word.text"
									:class="[
										{ 'sung': wordIndex < musicStore.wordIndex, 'current': wordIndex === musicStore.wordIndex, 'is-long': wordIndex === musicStore.wordIndex && word.dur >= 0.7 },
										settings.effects && musicStore.emphasizedWords[musicStore.lrcIndex]?.[wordIndex] ? `word-fx-${musicStore.emphasizedWords[musicStore.lrcIndex]?.[wordIndex]}` : '',
									]"
									:style="{ '--wi': wordIndex, '--tremble-delay': `${Math.min(1.6, word.dur * 0.38)}s` }"
								>{{ word.text }}</span>
							</template>
							<template v-else>{{ currentLine.text }}</template>
						</span>
					</span>
					<span v-if="settings.translate && currentLine.trans" ref="strip-trans" class="strip-trans">{{ currentLine.trans }}</span>
				</span>
				<span v-else class="strip-empty">{{ stripHint }}</span>
			</button>

			<BlogMusicCountdownDots v-if="musicStore.countdown.active && (!stripVisible || compactViewport)" class="mini-countdown" />
			<button class="capsule-play" :aria-label="playing ? '暂停' : '播放'" @click="musicStore.togglePlay()">
				<Icon :name="playing ? 'tabler:player-pause-filled' : 'tabler:player-play-filled'" />
			</button>
		</div>

		<div class="capsule-progress" aria-hidden="true">
			<div class="capsule-progress-fill" :style="{ transform: `scaleX(${musicStore.progress})` }" />
		</div>
	</div>
</div>
</template>

<style lang="scss" scoped>
@use "../../assets/css/music-effects";

.music-player {
	--panel-width: 16.8rem;
	--capsule-size: 2.5rem;
	--dock-right: calc(min(1rem, 5%) + 0.5rem);
	--dock-lift: calc(min(2rem, 5%) + 3.5rem);

	position: fixed;
	inset-inline-start: min(1rem, 5%);

	// 抬高一截，避免盖住左侧栏底部的主题切换组件
	bottom: calc(min(2rem, 5%) + 5.5rem);
	z-index: 90; // 低于弹窗层，避免盖住侧栏遮罩

	// 首屏恢复折叠状态后再开启位置过渡；两段式停靠动画期间禁用，让中点换位瞬间完成
	&.dock-ready:not(.dock-animating) {
		transition:
			inset-inline-start 0.28s cubic-bezier(0.22, 1, 0.36, 1),
			bottom 0.28s cubic-bezier(0.22, 1, 0.36, 1);
	}

	// 手动拖动后由内联 left/top 定位，不再播放停靠位移动画
	&.is-dragged.dock-ready:not(.dock-animating) {
		transition: none;
	}

	&.is-dragging {
		user-select: none;
	}

	// 左栏收起：胶囊停靠到右下角（让开右下角的 BlogPanel）
	&.docked {
		inset-inline-start: calc(100vw - var(--capsule-w, 20rem) - var(--dock-right));
		bottom: var(--dock-lift);

		// 停靠到右侧栏上方时需要盖住 sticky 侧栏，否则面板会被侧栏内容穿透
		z-index: calc(var(--z-index-popover) + 1);
	}
}

/* ---------- 展开面板的进出动画：像从胶囊里长出来，收起时被吸回去 ---------- */

.panel-enter-active {
	transition:
		opacity 0.26s ease,
		transform 0.42s cubic-bezier(0.34, 1.4, 0.5, 1);
}

.panel-leave-active {
	transition:
		opacity 0.18s ease-in,
		transform 0.22s cubic-bezier(0.5, 0, 0.75, 0.5);
}

.panel-enter-from {
	opacity: 0;
	transform: translateY(1.5rem) scale(0.24);
}

.panel-leave-to {
	opacity: 0;
	transform: translateY(0.9rem) scale(0.55);
}

/* ---------- 停靠动画：朝离开的一侧滑出，中点换位，再从另一侧滑入 ---------- */

.music-player.dock-animating .capsule-area {
	will-change: transform, opacity;
}

.music-player.dock-exit-left .capsule-area {
	animation: capsule-exit-left 0.22s cubic-bezier(0.55, 0, 1, 0.45) forwards;
}

.music-player.dock-exit-right .capsule-area {
	animation: capsule-exit-right 0.22s cubic-bezier(0.55, 0, 1, 0.45) forwards;
}

.music-player.dock-enter-right .capsule-area {
	animation: capsule-enter-right 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.music-player.dock-enter-left .capsule-area {
	animation: capsule-enter-left 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
}

// 滑出 / 滑入都只越过最近的一侧边缘，不做横穿屏幕的长距离位移
@keyframes capsule-exit-left {
	to {
		opacity: 0;
		transform: translateX(calc(-1 * (var(--capsule-w, 20rem) + 2rem)));
	}
}

@keyframes capsule-exit-right {
	to {
		opacity: 0;
		transform: translateX(calc(var(--capsule-w, 20rem) + var(--dock-right, 1rem) + 1rem));
	}
}

@keyframes capsule-enter-right {
	from {
		opacity: 0;
		transform: translateX(calc(var(--capsule-w, 20rem) + var(--dock-right, 1rem) + 1rem));
	}
}

@keyframes capsule-enter-left {
	from {
		opacity: 0;
		transform: translateX(calc(-1 * (var(--capsule-w, 20rem) + 2rem)));
	}
}

/* ---------- 胶囊 ---------- */

.capsule-area {
	width: fit-content;
	touch-action: none;
}

.capsule {
	display: flex;
	align-items: center;
	gap: 0.1rem;
	position: relative;
	overflow: hidden;
	width: fit-content;
	max-width: min(calc(100vw - 2rem), 25rem);
	padding: 0.22rem;
	border: 1px solid var(--c-border);
	border-radius: 2rem;
	box-shadow: var(--box-shadow-1), var(--box-shadow-2);
	background:
		linear-gradient(
			118deg,
			color-mix(in srgb, var(--cover-a, #4A6AB0) 42%, var(--c-bg-a80)) 0%,
			color-mix(in srgb, var(--cover-b, #8A5FA8) 36%, var(--c-bg-a80)) 55%,
			var(--c-bg-a80) 100%
		);
	backdrop-filter: blur(1.7rem) saturate(1.55);
}

.music-player.is-dragging .capsule,
.music-player.is-dragging .capsule * {
	cursor: grabbing;
}

// 封面模糊底 + 主题色薄纱，让胶囊带一点封面的颜色又保证文字可读
.capsule-art {
	position: absolute;
	opacity: 0.5;
	inset: -30%;
	background-position: center;
	background-size: cover;
	filter: blur(1rem) saturate(1.5);
	pointer-events: none;
}

.capsule-veil {
	position: absolute;
	inset: 0;
	background:
		linear-gradient(
			112deg,
			color-mix(in srgb, var(--cover-a, #4A6AB0) 30%, transparent) 0%,
			color-mix(in srgb, var(--cover-b, #8A5FA8) 26%, transparent) 52%,
			color-mix(in srgb, var(--c-bg) 38%, transparent) 100%
		);
	pointer-events: none;
}

// 浅色主题：把封面色彩混进半透明白底，压成更浅的粉彩，深色歌词与主色蓝字才够清楚
.music-player.is-light {
	.capsule {
		background:
			linear-gradient(
				118deg,
				color-mix(in srgb, var(--cover-a, #4A6AB0) 30%, var(--c-bg)) 0%,
				color-mix(in srgb, var(--cover-b, #8A5FA8) 22%, var(--c-bg)) 55%,
				var(--c-bg) 100%
			);
	}

	.capsule-art {
		opacity: 0.22;
	}

	.capsule-veil {
		background:
			linear-gradient(
				112deg,
				color-mix(in srgb, var(--cover-a, #4A6AB0) 16%, transparent) 0%,
				color-mix(in srgb, var(--c-bg) 66%, transparent) 52%,
				color-mix(in srgb, var(--c-bg) 86%, transparent) 100%
			);
	}

	.capsule-progress {
		background-color: color-mix(in srgb, var(--c-text-2) 16%, transparent);
	}
}

.capsule-cover,
.capsule-play {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	position: relative;
	width: var(--capsule-size);
	height: var(--capsule-size);
	padding: 0;
	border-radius: 50%;
	background-color: transparent;
	color: var(--c-text-2);
	transition: color 0.2s, background-color 0.2s;
	cursor: pointer;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 1px;
	}
}

.capsule-cover {
	padding: 0.12rem;

	.cover-disc {
		display: block;
		overflow: hidden;
		width: 100%;
		height: 100%;
		border-radius: 50%;
		background-color: var(--c-bg-3);

		// 动画常驻、用 play-state 暂停：暂停时停在当前角度，恢复播放从原角度继续
		animation: music-spin 14s linear infinite;
		animation-play-state: paused;

		&.spinning {
			animation-play-state: running;
		}

		img {
			display: block;
			width: 100%;
			height: 100%;
			object-fit: cover;
		}

		.iconify {
			width: 100%;
			height: 100%;
			padding: 0.6em;
		}
	}

	// 小胶囊进度环：默认隐去，歌词条收起 / 窄屏时围绕封面显示播放进度
	.cover-ring {
		position: absolute;
		opacity: 0;
		inset: 0;
		width: 100%;
		height: 100%;
		transform: rotate(-90deg) scale(0.72);
		transform-origin: 50% 50%;
		transition:
			opacity 0.26s ease,
			transform 0.42s cubic-bezier(0.34, 1.4, 0.5, 1);
		pointer-events: none;
		fill: none;

		.cover-ring-bg {
			stroke: var(--c-bg-soft);
			stroke-width: 2.5;
		}

		.cover-ring-fill {
			stroke: var(--c-primary);
			stroke-width: 2.5;
			stroke-linecap: round;
			transition: stroke-dashoffset 0.3s linear;
		}
	}
}

// 只剩小胶囊（歌词条收起 / 左右栏都收起）时：圆环缩放淡入，底部细线同步淡出
.music-player.lyric-hidden .capsule-cover .cover-ring {
	opacity: 1;
	transform: rotate(-90deg) scale(1);
}

.capsule-play {
	font-size: 1.1em;
}

// 歌词条：宽度固定，内部横向滚动跟随当前字；关闭时宽度/透明度一起收起
.capsule-lyric {
	display: block;
	position: relative;
	overflow: hidden;
	width: min(13rem, 34vw);
	padding: 0.2em 0.55em;
	border-radius: 1rem;
	background-color: transparent;
	font: inherit;
	text-align: start;
	color: var(--c-text-2);
	transition:
		width 0.36s cubic-bezier(0.22, 1, 0.36, 1),
		padding 0.36s cubic-bezier(0.22, 1, 0.36, 1),
		opacity 0.24s ease,
		background-color 0.2s;
	cursor: pointer;

	&:hover {
		background-color: var(--c-bg-soft);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: -1px;
	}
}

// 收起歌词条（设置关闭 / 左右栏都收起）：胶囊缩成「封面 + 倒计时 + 播放键」
.music-player.lyric-hidden .capsule-lyric {
	opacity: 0;
	width: 0;
	padding-inline: 0;
	pointer-events: none;
}

.strip-box {
	display: block;
	overflow: hidden;
	min-height: 1.2em;
}

// 衬线字体开关同步到胶囊歌词（与小窗/沉浸页保持一致）
.strip-box.is-serif {
	font-family: var(--font-serif, "Noto Serif SC", "Songti SC", serif);
	letter-spacing: 0.015em;
}

.strip-line {
	--strip-base: var(--c-text-1);
	--word-base: var(--strip-base);
	--line-scale: 1;
	--strip-x: 0px;

	display: block;
	position: relative;
	width: max-content;
	padding-block: 0.1em;
	font-size: 0.86em;
	line-height: 1.55;
	white-space: nowrap;
	color: var(--c-text-1);
	transform: translateX(var(--strip-x, 0)) scale(var(--line-scale, 1));
	transform-origin: left center;
	transition: transform 0.45s cubic-bezier(0.33, 1, 0.68, 1);
	isolation: isolate;
	z-index: 0;

	.lyric-anim, .strip-word {
		display: inline-block;
		position: relative;
	}

	.strip-word {
		white-space: pre;
		transition: color 0.2s;
	}

	// 唱过的字：主色
	.strip-word.sung {
		color: var(--c-primary);
	}

	// 正在唱的字：与歌词舞台共用同一套逐字渐变，主色从字内左侧按真实时间向右推进
	.strip-word.current {
		--word-feather: min(var(--word-fill, 0%), 14%, calc(100% - var(--word-fill, 0%)));
		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-background-clip: text;
		background-clip: text;
		background-image:
			linear-gradient(
				90deg,
				var(--c-primary) 0%,
				var(--c-primary) calc(var(--word-fill, 0%) - var(--word-feather)),
				var(--word-base) calc(var(--word-fill, 0%) + var(--word-feather)),
				var(--word-base) 100%
			);
		background-size: 100% 100%;
		color: transparent;
		-webkit-text-fill-color: transparent;
	}
}

.strip-trans {
	display: block;
	opacity: 0.8;
	width: max-content;
	max-width: 100%;
	font-size: 0.72em;
	line-height: 1.45;
	white-space: nowrap;
	transition: transform 0.45s cubic-bezier(0.33, 1, 0.68, 1);
}

.strip-empty {
	display: block;
	overflow: hidden;
	opacity: 0.85;
	font-size: 0.78em;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--c-text-2);
}

// 现代浏览器只裁水平方向：文字纵向完整显示，避免歌词被切掉半截
@supports (overflow: clip) {
	.strip-box {
		overflow: clip visible;
	}
}

.mini-countdown {
	font-size: 1.35rem;
	color: var(--c-primary);
}

.capsule-dots {
	display: flex;
	position: relative;
	width: 100%;
	font-size: 1.65rem;
	color: var(--c-primary);
}

// 胶囊下方的细进度线：宽度随胶囊伸缩，由 CSS 过渡抹平 4Hz 的更新粒度
.capsule-progress {
	overflow: hidden;
	width: 100%;
	height: 3px;
	margin-top: 4px;
	border-radius: 1rem;
	background-color: var(--c-bg-soft);
	transform-origin: inline-start;
	transition:
		opacity 0.24s ease,
		transform 0.32s cubic-bezier(0.33, 1, 0.68, 1);

	.capsule-progress-fill {
		width: 100%;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--c-primary), var(--c-accent, var(--c-primary)));
		transform-origin: inline-start;
		transition: transform 0.3s linear;
	}
}

// 小胶囊形态：底部细线淡出收起，进度交给封面外圈圆环
.music-player.lyric-hidden .capsule-progress {
	opacity: 0;
	transform: scaleX(0.4);
	pointer-events: none;
}

@keyframes music-spin {
	to {
		transform: rotate(360deg);
	}
}

@supports (overflow: clip) {
	.capsule {
		overflow: clip;
	}
}

@media (prefers-reduced-motion: reduce) {
	.effects-on .lyric-line .lyric-anim, .effects-on .lyric-line .lyric-word, .effects-on .lyric-line .lyric-word::before, .effects-on .lyric-line .lyric-word::after {
		animation: none;
	}

	.cover-disc {
		animation: none;
	}

	.music-player.dock-ready:not(.dock-animating) {
		transition: none;
	}

	.cover-ring {
		transition: none;
	}

	.cover-ring-fill {
		transition: none;
	}

	.panel-enter-active,
	.panel-leave-active {
		transition: opacity 0.2s;
	}

	.panel-enter-from,
	.panel-leave-to {
		transform: none;
	}

	.capsule-progress {
		transition: none;
	}

	.capsule-progress-fill {
		transition: opacity 0.2s;
	}

	.capsule-lyric {
		transition: opacity 0.2s;
	}

	.strip-line,
	.strip-trans {
		transition: none;
	}

	.strip-word.current {
		animation: none;
	}
}

@media (max-width: $breakpoint-widescreen) {
	.music-player {
		--panel-width: 16rem;
	}

	// 平板及以下：隐藏歌词条，胶囊只保留封面 + 倒计时 + 播放键
	.capsule-lyric {
		display: none;
	}

	// 底部细线进度隐藏，改为封面外圈常显的环形进度
	.capsule-progress {
		display: none;
	}

	.music-player .capsule-cover .cover-ring {
		opacity: 1;
		transform: rotate(-90deg) scale(1);
	}
}

@media (max-width: $breakpoint-mobile) {
	.music-player {
		--panel-width: min(20rem, calc(100vw - 2rem));
		--capsule-size: 3.4rem;
	}

	// 小屏：不再显示胶囊药丸，改成圆形封面 + 外圈进度环，更省空间
	.capsule {
		overflow: visible;
		padding: 0;
		border: 0;
		border-radius: 50%;
		box-shadow: none;
		background: none;
		backdrop-filter: none;
	}

	.music-player.is-light .capsule {
		background: none;
	}

	.capsule-art,
	.capsule-veil,
	.capsule-lyric,
	.capsule-play,
	.capsule-progress,
	.mini-countdown {
		display: none;
	}

	.capsule-cover {
		padding: 0;
		border: 0;
		box-shadow: var(--box-shadow-1), var(--box-shadow-2);
		background-color: transparent;

		&:hover {
			background-color: transparent;
		}
	}

	// 进度环直接贴住封面外沿，不再隔一圈深色底座/边框
	.capsule-cover .cover-ring {
		inset: -0.32rem;
		width: calc(100% + 0.64rem);
		height: calc(100% + 0.64rem);
	}

	.capsule-cover .cover-ring .cover-ring-bg {
		stroke: color-mix(in srgb, var(--c-bg) 62%, transparent);
		stroke-width: 2.2;
	}

	.capsule-cover .cover-ring .cover-ring-fill {
		stroke-width: 2.2;
	}
}
</style>
