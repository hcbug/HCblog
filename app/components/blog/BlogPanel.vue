<script setup lang="ts">
const layoutStore = useLayoutStore()
const { asideWidgets, avoidTargets, asideCollapsed } = storeToRefs(layoutStore)

const panelRef = useTemplateRef('blog-panel')
const { transform } = useAvoidTransform(panelRef, avoidTargets)

// 宽屏（>1080px，同 $breakpoint-widescreen）下 aside 按钮切换折叠，
// 更窄时保持打开抽屉。挂载后再读取视口，避免 SSR 水合不一致。
const isStaticAside = useMediaQuery('not (max-width: 1080px)')
const mounted = ref(false)
onMounted(() => mounted.value = true)

const asideExpanded = computed(() => layoutStore.state === 'aside'
	|| (mounted.value && isStaticAside.value && !asideCollapsed.value))

const asideIcon = computed(() => {
	if (mounted.value && isStaticAside.value)
		return asideCollapsed.value ? 'tabler:layout-sidebar-right-expand' : 'tabler:layout-sidebar-right-collapse'
	return 'tabler:align-right'
})

function toggleAside() {
	if (isStaticAside.value)
		layoutStore.toggleAsideCollapsed()
	else
		layoutStore.toggle('aside')
}
</script>

<template>
<div
	id="blog-panel"
	ref="blog-panel"
	:class="{ 'has-active': layoutStore.state !== 'none' }"
	:style="{ transform }"
>
	<button
		v-if="asideWidgets.length"
		class="toggle-aside"
		:class="{ active: layoutStore.state === 'aside' }"
		:aria-expanded="asideExpanded"
		aria-controls="blog-aside"
		:aria-label="asideExpanded ? '收起侧边栏' : '展开侧边栏'"
		:title="asideExpanded ? '收起侧边栏' : '展开侧边栏'"
		@click="toggleAside"
	>
		<Icon class="rtl-flip" :name="asideIcon" />
	</button>

	<Icon v-show="false" name="tabler:layout-sidebar-filled" />
	<button
		class="toggle-sidebar mobile-only"
		:class="{ active: layoutStore.state === 'sidebar' }"
		aria-label="切换菜单"
		@click="layoutStore.toggle('sidebar')"
	>
		<Icon class="rtl-flip" :name="layoutStore.state === 'sidebar' ? 'tabler:layout-sidebar-filled' : 'tabler:layout-sidebar'" />
	</button>
</div>
</template>

<style lang="scss" scoped>
#blog-panel {
	contain: paint;
	position: fixed;
	inset-inline-end: min(1rem, 5%);
	bottom: min(2rem, 5%);
	border-radius: 0.5rem;
	background-color: var(--c-bg-a50);
	backdrop-filter: blur(0.5rem);
	font-size: 1.4rem;
	transition: transform 0.1s;
	z-index: var(--z-index-popover);

	@media (max-height: $breakpoint-phone) {
		display: flex;
	}

	&.has-active {
		box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	}
}

button {
	display: block;
	padding: 0.5rem;
	transition: all 0.2s;

	&:hover {
		background-color: var(--c-bg-a80);
		color: var(--c-primary);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary);
		outline-offset: -2px;
	}

	&.active {
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
	}
}
</style>
