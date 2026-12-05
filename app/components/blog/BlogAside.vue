<script setup lang="ts">
const layoutStore = useLayoutStore()
const { asideWidgets, asideCollapsed, collapseReady } = storeToRefs(layoutStore)

const { widgets } = useWidgets(asideWidgets)
</script>

<template>
<BlogMask
	:show="layoutStore.state === 'aside'"
	class="widescreen-only"
	@click="layoutStore.close()"
/>

<!-- 不能用 Transition 实现弹出收起动画，因为宽屏状态始终显示 -->
<!-- 如果为空数组则隐藏 -->
<aside
	v-if="asideWidgets?.length"
	id="blog-aside"
	:class="{
		'show': layoutStore.state === 'aside',
		'collapsed': asideCollapsed,
		'collapse-ready': collapseReady,
	}"
>
	<TransitionGroup name="float-in">
		<!-- 更换页面时相同 key 的组件不会更新 -->
		<component :is="widget.comp" v-for="widget in widgets" :key="widget.name" />
	</TransitionGroup>
</aside>
</template>

<style lang="scss" scoped>
#blog-aside {
	display: flex;
	flex-direction: column;
	gap: 1rem;
	overflow: auto;
	padding: 0.5rem;
	z-index: var(--z-index-popover);

	@media (max-width: $breakpoint-widescreen) {
		position: fixed;
		inset-inline-end: 0;
		top: 0;
		width: 320px;
		height: auto;
		max-width: 100%;
		max-height: 100%;
		transform: var(--transform-end-far);
		transition: transform 0.2s;

		// TODO 留 padding-bottom 避让 BlogPanel

		> :deep(.blog-widget) {
			padding: 0.5rem;
			border-radius: 1rem;
			box-shadow: var(--box-shadow-1), var(--box-shadow-2);
			background-color: var(--ld-bg-blur);
			backdrop-filter: blur(0.5rem);
		}

		&.show {
			transform: none;
		}
	}

	// 宽屏：静态侧栏可折叠，只过渡 flex-basis 与 opacity
	@media not (max-width: $breakpoint-widescreen) {
		// 底部留白，避让右下角的 BlogPanel
		padding-block-end: 5rem;

		&.collapse-ready {
			transition: flex-basis 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1);
		}

		&.collapsed {
			flex-basis: 0;
			visibility: hidden; // 收起后不可聚焦
			overflow: hidden;
			opacity: 0;
			padding: 0;

			// 过渡结束后再隐藏，展开时立即可见
			transition: flex-basis 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1), visibility 0s 0.28s;
			pointer-events: none;
		}
	}
}

.float-in-leave-active {
	position: absolute;
}

@media (prefers-reduced-motion: reduce) {
	#blog-aside.collapse-ready {
		transition: none;
	}
}
</style>
