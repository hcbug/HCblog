<script setup lang="ts">
import { isHdrDisplay } from '../../utils/hdr'

const emit = defineEmits<{
	close: []
}>()

const musicStore = useMusicStore()
const { settings } = storeToRefs(musicStore)

const rootEl = useTemplateRef<HTMLDivElement>('menu')

// HDR 只在支持 HDR 的屏幕上才标记为可用；这里只做状态提示，开关本身始终可以切换
const hdrSupported = ref(false)

function toggleTranslate() {
	musicStore.setSetting('translate', !settings.value.translate)
}

function toggleEffects() {
	musicStore.setSetting('effects', !settings.value.effects)
}

function toggleHdr() {
	musicStore.setSetting('hdr', !settings.value.hdr)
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
	<div class="menu-grid">
		<button type="button" class="menu-btn" :class="{ active: settings.phonetic }" :aria-pressed="settings.phonetic" aria-label="显示注音" title="显示注音" @click="musicStore.setSetting('phonetic', !settings.phonetic)">
			<Icon name="tabler:abc" />
		</button>
		<button
			class="menu-btn"
			:class="{ active: settings.translate }"
			:aria-pressed="settings.translate"
			aria-label="翻译歌词"
			:title="settings.translate ? '关闭歌词翻译' : '开启歌词翻译'"
			@click="toggleTranslate"
		>
			<Icon name="tabler:language" />
		</button>
		<button
			class="menu-btn"
			:class="{ active: settings.effects }"
			:aria-pressed="settings.effects"
			aria-label="歌词情绪特效"
			:title="settings.effects ? '关闭歌词情绪特效' : '开启歌词情绪特效'"
			@click="toggleEffects"
		>
			<Icon name="tabler:sparkles" />
		</button>
		<button
			class="menu-btn"
			:class="{ active: settings.hdr && hdrSupported }"
			:aria-pressed="settings.hdr"
			aria-label="HDR 歌词"
			:title="settings.hdr ? '关闭 HDR 歌词' : '开启 HDR 歌词'"
			@click="toggleHdr"
		>
			<Icon name="tabler:brightness-half" />
		</button>
	</div>
</div>
</template>

<style lang="scss" scoped>
.more-menu {
	display: flex;
	flex-direction: column;
	gap: 0.55rem;
	padding: 0.35rem;
	border: 1px solid var(--c-border);
	border-radius: 1rem;
	box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	background-color: var(--ld-bg-card);
	backdrop-filter: blur(0.75rem);
	font-size: 0.8rem;
	color: var(--c-text-2);
}

.menu-grid {
	display: grid;
	grid-template-columns: repeat(4, 1fr);
	gap: 0.2rem;
}

.menu-btn {
	display: grid;
	place-items: center;
	min-height: 2.5rem;
	padding: 0.4rem;
	border-radius: 0.8rem;
	background-color: var(--c-bg-3);
	font-size: 1.15rem;
	color: var(--c-text-2);
	transition: background-color 0.18s, color 0.18s;
	cursor: pointer;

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

@media (prefers-reduced-motion: reduce) {
	.menu-btn {
		transition: none;
	}
}
</style>
