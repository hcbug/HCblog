<script setup lang="ts">
/**
 * 进入博客时的整页加载动画：首屏 HTML 即渲染，水合完成后淡出。
 * 用主题主色绘制环形进度，最少停留片刻避免一闪而过，同时不阻塞太久。
 */
const visible = ref(true)
const leaving = ref(false)

let leaveTimer: ReturnType<typeof setTimeout> | undefined
let removeTimer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
	const started = performance.now()
	const MIN_SHOW = 520
	const MAX_FONT_WAIT = 900

	const finish = () => {
		const wait = Math.max(0, MIN_SHOW - (performance.now() - started))
		leaveTimer = setTimeout(() => {
			leaving.value = true
			removeTimer = setTimeout(() => {
				visible.value = false
			}, 380)
		}, wait)
	}

	const fontsReady = typeof document !== 'undefined' ? document.fonts?.ready : undefined
	if (fontsReady) {
		Promise.race([
			fontsReady,
			new Promise(resolve => setTimeout(resolve, MAX_FONT_WAIT)),
		]).then(finish)
	}
	else {
		finish()
	}
})

onBeforeUnmount(() => {
	clearTimeout(leaveTimer)
	clearTimeout(removeTimer)
})
</script>

<template>
<div
	v-if="visible"
	class="blog-loading"
	:class="{ leaving }"
	role="status"
	aria-live="polite"
	aria-label="页面加载中"
>
	<span class="loading-spinner" aria-hidden="true" />
	<p class="loading-text">
		奋力加载中…
	</p>
</div>
</template>

<style lang="scss" scoped>
.blog-loading {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 1.15rem;
	position: fixed;
	inset: 0;
	background-color: var(--c-bg);
	color: var(--c-text-2);
	transition: opacity 0.36s ease, visibility 0.36s ease;
	z-index: 3000;

	&.leaving {
		visibility: hidden;
		opacity: 0;
		pointer-events: none;
	}
}

.loading-spinner {
	width: 2.9rem;
	height: 2.9rem;
	border: 3px solid color-mix(in srgb, var(--c-primary) 20%, transparent);
	border-top-color: var(--c-primary);
	border-radius: 50%;
	box-shadow: 0 0 1.25rem var(--c-primary-soft);
	box-sizing: border-box;
	animation: loading-spin 0.95s linear infinite;
}

.loading-text {
	font-size: 0.92rem;
	font-weight: 500;
	letter-spacing: 0.08em;
	color: var(--c-text-2);
}

@keyframes loading-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (prefers-reduced-motion: reduce) {
	.blog-loading {
		transition: opacity 0.2s ease;
	}

	.loading-spinner {
		animation: none;
	}
}
</style>
