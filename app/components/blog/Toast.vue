<script setup lang="ts">
const { toasts } = useToast()
</script>

<template>
<TransitionGroup
	tag="div"
	class="blog-toast-root"
	name="toast"
	role="status"
	aria-live="polite"
>
	<div v-for="item in toasts" :key="item.id" class="blog-toast">
		<Icon v-if="item.icon" :name="item.icon" />
		<span>{{ item.text }}</span>
		<NuxtLink v-if="item.link" :to="item.link.to" class="blog-toast-link">
			{{ item.link.text }}
		</NuxtLink>
	</div>
</TransitionGroup>
</template>

<style lang="scss" scoped>
.blog-toast-root {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 0.5rem;
	position: fixed;
	inset-inline: 0;
	bottom: 12%;
	pointer-events: none;
	z-index: 1000;
}

.blog-toast {
	display: flex;
	align-items: center;
	gap: 0.5em;
	max-width: min(90vw, 32rem);
	padding: 0.6em 1.2em;
	border: 1px solid var(--c-border);
	border-radius: 2em;
	box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	background-color: var(--ld-bg-blur);
	backdrop-filter: blur(0.5rem);
	font-size: 0.9em;
	line-height: 1.4;
	color: var(--c-text-1);

	> .iconify {
		flex-shrink: 0;
		font-size: 1.2em;
		color: var(--c-primary);
	}
}

.blog-toast-link {
	// 根节点为 pointer-events: none，链接需单独恢复鼠标交互（键盘焦点不受影响）
	flex-shrink: 0;
	border-radius: 0.25em;
	font-weight: 600;
	white-space: nowrap;
	color: var(--c-primary);
	transition: opacity 0.15s;
	pointer-events: auto;

	&:hover {
		opacity: 0.75;
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary);
		outline-offset: 2px;
	}
}

.toast-enter-active,
.toast-leave-active {
	transition: opacity 0.25s, transform 0.25s;
}

.toast-enter-from,
.toast-leave-to {
	opacity: 0;
	transform: translateY(0.8em);
}
</style>
