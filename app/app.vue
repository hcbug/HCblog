<script setup lang="ts">
const layoutStore = useLayoutStore()
const { sidebarCollapsed, collapseReady } = storeToRefs(layoutStore)

// 折叠状态在挂载后才从 localStorage 恢复，避免 SSR 水合时的属性不一致
onMounted(() => layoutStore.restoreCollapsed())
</script>

<template>
<BlogLoading />
<BlogAmbientBackdrop />
<NuxtLoadingIndicator />
<NuxtRouteAnnouncer :style="{ position: 'absolute' }" />
<BlogSkipToContent />
<BlogSidebar />
<div
	id="content"
	:class="{ 'sidebar-collapsed': sidebarCollapsed, 'collapse-ready': collapseReady }"
>
	<main id="main-content">
		<NuxtPage />
		<BlogFooter />
	</main>
	<BlogAside />
</div>
<BlogPanel />
<BlogMusicPlayer />
<BlogBackToTop />
<BikariyaModals />
<BlogToast />
</template>

<!-- eslint-disable-next-line vue/enforce-style-attribute -->
<style lang="scss">
$sidebar-width: 280px;
$collapse-duration: 0.28s;
$collapse-ease: cubic-bezier(0.4, 0, 0.2, 1);

#blog-root {
	display: flex;
	justify-content: center;
	gap: 1rem;
	min-width: 0;
}

// 播放器停靠右侧栏时，把侧栏视口缩短，底部留出胶囊停靠的位置，避免盖住最后一个 widget
@media not (max-width: $breakpoint-widescreen) {
	html.music-docked #blog-aside {
		height: calc(100vh - 6.5rem);
		height: calc(100dvh - 6.5rem);
	}
}

#blog-sidebar, #blog-aside {
	flex: 0 0 $sidebar-width; // 防止搜索框 grow
	position: sticky;
	top: 0;
	height: 100vh;
	height: 100dvh;
	min-width: 0; // 防止搜索框撑开页面
	scrollbar-width: thin;

	@media (max-width: $breakpoint-widescreen) {
		flex-shrink: 0.2;
	}
}

#content {
	display: flex;
	gap: 1rem;

	// 若设置的是 max-width，则内部 main 宽度为 fit-content，可能无法撑满
	// 此时即使设置 flex-grow，也会影响 #sidebar 无法正确 shrink
	width: $breakpoint-widescreen;
	min-width: 0; // 解决父级 flexbox 设置 justify-content: center 时溢出左侧消失的问题

	// 折叠状态恢复完成后再开启过渡，避免首屏播放动画
	&.collapse-ready {
		transition: width $collapse-duration $collapse-ease;
	}

	// 左侧栏收起后，内容区占用释放出的宽度，使主内容随之变宽
	@media not (max-width: $breakpoint-mobile) {
		&.sidebar-collapsed {
			width: $breakpoint-widescreen + $sidebar-width;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		&.collapse-ready {
			transition: none;
		}
	}

	// 此处不建议给内容设置 padding
	> #main-content {
		flex-grow: 1; // 使较小宽度的内容占满

		// overflow: hidden; // 会使一部分元素吸顶失效

		// 使内容正确计算宽度而不横向溢出
		// 也可设置 width: 0 或者 contain: inline-size（兼容性不佳）
		min-width: 0;
	}
}
</style>
