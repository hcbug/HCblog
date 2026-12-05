<script setup lang="ts">
/**
 * 「更多控制」浮层（参考图三）：音量条 + 2x3 工具网格 + 翻译语言行。
 * 翻译 / 歌词特效 / HDR 直接写 store.settings，字号与歌单视图由父组件管理。
 */
import { isHdrDisplay } from '../../utils/hdr'

const props = defineProps<{
	/** 当前字号档位名称 */
	fontLabel: string
	/** 歌单视图是否展开 */
	playlistOpen: boolean
}>()

const emit = defineEmits<{
	close: []
	togglePlaylist: []
	cycleFont: []
}>()

const musicStore = useMusicStore()
const { show: showToast } = useToast()
const { settings, volume, muted } = storeToRefs(musicStore)

const rootEl = useTemplateRef<HTMLDivElement>('menu')

const volumePercent = computed(() => Math.round((muted.value ? 0 : volume.value) * 100))
const muteLabel = computed(() => (muted.value ? '取消静音' : '静音'))

const volumeIcon = computed(() => {
	if (muted.value || volume.value <= 0)
		return 'tabler:volume-off'
	if (volume.value < 0.4)
		return 'tabler:volume'
	return volume.value < 0.75 ? 'tabler:volume-2' : 'tabler:volume-3'
})

// HDR 只在支持 HDR 的屏幕上才标记为可用；这里只做状态提示，开关本身始终可以切换
const hdrSupported = ref(false)

function onVolumeInput(event: Event) {
	musicStore.setVolume(Number((event.target as HTMLInputElement).value))
}

function toggleTranslate() {
	musicStore.setSetting('translate', !settings.value.translate)
}

function toggleEffects() {
	musicStore.setSetting('effects', !settings.value.effects)
}

function toggleHdr() {
	musicStore.setSetting('hdr', !settings.value.hdr)
}

/** 复制当前这句歌词（开启翻译时连同译文一起复制） */
async function copyLyrics() {
	const line = musicStore.currentLine
	if (!line) {
		showToast('暂无歌词可复制', { icon: 'tabler:alert-triangle' })
		return
	}
	const text = settings.value.translate && line.trans
		? `${line.text}\n${line.trans}`
		: line.text
	try {
		await navigator.clipboard.writeText(text)
		showToast('歌词已复制', { icon: 'tabler:circle-check' })
	}
	catch {
		showToast('复制失败，请手动选择歌词', { icon: 'tabler:alert-triangle' })
	}
}

// 点击浮层外部收起（更多按钮自己负责开关，这里不抢它的点击）
function onPointerDown(event: PointerEvent) {
	const target = event.target
	if (!(target instanceof Element))
		return
	if (rootEl.value?.contains(target))
		return
	if (target.closest('.more-trigger'))
		return
	emit('close')
}

onMounted(() => {
	// SSR 阶段没有 window，挂载后再检测 HDR 屏幕
	hdrSupported.value = isHdrDisplay()
	document.addEventListener('pointerdown', onPointerDown)
})

onBeforeUnmount(() => {
	document.removeEventListener('pointerdown', onPointerDown)
})
</script>

<template>
<div
	ref="menu"
	class="more-menu"
	role="dialog"
	aria-label="更多播放设置"
>
	<!-- 音量 -->
	<div class="volume-row">
		<button class="menu-icon-btn" :aria-label="muteLabel" :title="muteLabel" @click="musicStore.toggleMute()">
			<Icon :name="volumeIcon" />
		</button>
		<input
			class="volume-slider"
			type="range"
			min="0"
			max="1"
			step="0.01"
			:value="muted ? 0 : volume"
			aria-label="音量"
			@input="onVolumeInput"
		>
		<span class="volume-value">{{ volumePercent }}%</span>
	</div>

	<!-- 2x3 工具网格 -->
	<div class="menu-grid">
		<button
			class="menu-btn"
			:class="{ active: settings.translate }"
			:aria-pressed="settings.translate"
			aria-label="翻译歌词"
			@click="toggleTranslate"
		>
			<Icon name="tabler:language" />
			<span>翻译</span>
		</button>
		<button class="menu-btn" :aria-label="`切换歌词字号，当前${props.fontLabel}`" @click="emit('cycleFont')">
			<Icon name="tabler:letter-case" />
			<span>字号</span>
		</button>
		<button
			class="menu-btn"
			:class="{ active: settings.effects }"
			:aria-pressed="settings.effects"
			aria-label="歌词情绪特效"
			@click="toggleEffects"
		>
			<Icon name="tabler:sparkles" />
			<span>歌词特效</span>
		</button>
		<button
			class="menu-btn"
			:class="{ active: settings.hdr && hdrSupported }"
			:aria-pressed="settings.hdr"
			aria-label="HDR 歌词"
			@click="toggleHdr"
		>
			<Icon name="tabler:brightness-half" />
			<span>HDR</span>
		</button>
		<button class="menu-btn" aria-label="复制当前歌词" @click="copyLyrics">
			<Icon name="tabler:copy" />
			<span>复制歌词</span>
		</button>
		<button
			class="menu-btn"
			:class="{ active: playlistOpen }"
			:aria-pressed="playlistOpen"
			aria-label="播放列表"
			@click="emit('togglePlaylist')"
		>
			<Icon name="tabler:playlist" />
			<span>播放列表</span>
		</button>
	</div>

	<!-- 翻译语言 -->
	<div class="lang-row" aria-label="翻译语言：简体中文">
		<Icon class="lang-icon" name="tabler:language" />
		<span class="lang-name">翻译语言</span>
		<span class="lang-value">简体中文</span>
		<Icon class="lang-arrow" name="tabler:chevron-right" />
	</div>
</div>
</template>

<style lang="scss" scoped>
.more-menu {
	display: flex;
	flex-direction: column;
	gap: 0.55rem;
	padding: 0.65rem;
	border: 1px solid var(--c-border);
	border-radius: 1rem;
	box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	background-color: var(--ld-bg-card);
	backdrop-filter: blur(0.75rem);
	font-size: 0.8rem;
	color: var(--c-text-2);
}

/* ---------- 音量 ---------- */

.volume-row {
	display: flex;
	align-items: center;
	gap: 0.45rem;
	padding: 0.1rem 0.15rem 0.35rem;
	border-bottom: 1px solid var(--c-border);
}

.menu-icon-btn {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 1.7rem;
	height: 1.7rem;
	border-radius: 50%;
	font-size: 1rem;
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

.volume-slider {
	flex: 1 1 auto;
	height: 0.9rem;
	min-width: 0;
	background: transparent;
	appearance: none;
	cursor: pointer;

	&::-webkit-slider-runnable-track {
		height: 0.22rem;
		border-radius: 1rem;
		background-color: var(--c-bg-soft);
	}

	&::-webkit-slider-thumb {
		width: 0.7rem;
		height: 0.7rem;
		margin-top: -0.24rem;
		border-radius: 50%;
		box-shadow: var(--box-shadow-1);
		background-color: var(--c-primary);
		appearance: none;
	}

	&::-moz-range-track {
		height: 0.22rem;
		border-radius: 1rem;
		background-color: var(--c-bg-soft);
	}

	&::-moz-range-thumb {
		width: 0.7rem;
		height: 0.7rem;
		border: none;
		border-radius: 50%;
		background-color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 2px;
	}
}

.volume-value {
	flex-shrink: 0;
	min-width: 2.5rem;
	font-size: 0.7rem;
	font-variant-numeric: tabular-nums;
	text-align: end;
	color: var(--c-text-2);
}

/* ---------- 工具网格 ---------- */

.menu-grid {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 0.4rem;
}

.menu-btn {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.28rem;
	min-height: 3.4rem;
	padding: 0.35rem 0.15rem;
	border-radius: 0.8rem;
	background-color: var(--c-bg-3);
	font-size: 0.7rem;
	line-height: 1.2;
	color: var(--c-text-2);
	transition: background-color 0.18s, color 0.18s;
	cursor: pointer;

	.iconify {
		font-size: 1.2rem;
	}

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: -1px;
	}

	&.active {
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
	}
}

/* ---------- 翻译语言 ---------- */

.lang-row {
	display: flex;
	align-items: center;
	gap: 0.45rem;
	padding: 0.35rem 0.15rem 0.05rem;
	border-top: 1px solid var(--c-border);
	font-size: 0.76rem;
	color: var(--c-text-2);
}

.lang-icon {
	font-size: 0.95rem;
	color: var(--c-text-2);
}

.lang-name {
	flex: 1 1 auto;
}

.lang-value {
	color: var(--c-text-3);
}

.lang-arrow {
	font-size: 0.9rem;
	color: var(--c-text-3);
}

@media (prefers-reduced-motion: reduce) {
	.menu-icon-btn,
	.menu-btn {
		transition: none;
	}
}
</style>
