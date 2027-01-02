<script setup lang="ts">
const emit = defineEmits<{
	close: []
	dismiss: []
}>()

const musicStore = useMusicStore()
const { settings } = storeToRefs(musicStore)

const rootEl = useTemplateRef<HTMLDivElement>('menu')

function toggleTranslate() {
	musicStore.setSetting('translate', !settings.value.translate)
}

function toggleSerif() {
	musicStore.setSetting('serif', !settings.value.serif)
}

function toggleEffects() {
	musicStore.setSetting('effects', !settings.value.effects)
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
			type="button"
			class="menu-btn"
			:class="{ active: settings.serif }"
			:aria-pressed="settings.serif"
			aria-label="衬线歌词"
			:title="settings.serif ? '切换为无衬线歌词' : '切换为有笔锋的衬线歌词'"
			@click="toggleSerif"
		>
			<Icon name="tabler:typography" />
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
	</div>
	<div class="menu-footer">
		<button
			type="button"
			class="menu-dismiss"
			aria-label="关闭播放器（仅本次浏览）"
			title="关闭播放器（仅本次浏览，下次打开页面恢复）"
			@click="emit('dismiss')"
		>
			<Icon name="tabler:power" />
			<span>关闭播放器</span>
		</button>
	</div>
</div>
</template>

<style lang="scss" scoped>
.more-menu {
	display: flex;
	align-items: center;
	gap: 0.06rem;
	padding: 0.26rem;
	border: 1px solid var(--c-border);
	border-radius: 2rem;
	box-shadow: var(--box-shadow-3);
	background-color: var(--ld-bg-card);
	backdrop-filter: blur(0.8rem) saturate(1.15);
	font-size: 0.8rem;
	color: var(--c-text-2);
}

.menu-grid {
	display: flex;
	align-items: center;
	gap: 0.12rem;
}

.menu-btn {
	display: grid;
	place-items: center;
	width: 1.9rem;
	height: 1.9rem;
	padding: 0;
	border-radius: 50%;
	background-color: transparent;
	font-size: 1rem;
	color: var(--c-text-2);
	transition: background-color 0.16s, color 0.16s;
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

.menu-footer {
	display: flex;
	align-items: center;
	align-self: stretch;
	margin-inline-start: 0.06rem;
	padding-inline-start: 0.22rem;
	border-inline-start: 1px solid color-mix(in srgb, var(--c-text-2) 16%, transparent);
}

.menu-dismiss {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 0.25rem;
	padding: 0.34rem 0.55rem;
	border-radius: 1rem;
	font-size: 0.7rem;
	line-height: 1.2;
	white-space: nowrap;
	color: var(--c-text-2);
	transition: background-color 0.16s, color 0.16s;
	cursor: pointer;

	&:hover {
		background-color: color-mix(in srgb, var(--c-error, #D55) 12%, transparent);
		color: var(--c-error, #D55);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 1px;
	}

	.iconify {
		font-size: 0.9rem;
	}
}

// 手机上沿用沉浸页的规则：快捷按钮放大到适合触控的尺寸
@media (max-width: $breakpoint-mobile) {
	.menu-btn {
		width: 2.4rem;
		height: 2.4rem;
	}

	.menu-dismiss {
		min-height: 2.2rem;
		padding-inline: 0.6rem;
		font-size: 0.74rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.menu-btn,
	.menu-dismiss {
		transition: none;
	}
}
</style>
