<script setup lang="ts">
/**
 * 全站文章氛围背景：取当前文章封面做超大半径模糊，垫在页面底色之上、正文之下。
 *
 * - 首帧（SSR 与客户端水合）只渲染不可见容器，挂载后再同步封面，避免水合节点不一致；
 * - 页面异步数据就绪后（page:finish）从 Nuxt 数据缓存中取当前文章封面，
 *   客户端切换文章 / 离开文章页时据此淡入淡出，无封面时回退为纯色背景；
 * - /music 页自带沉浸式背景，这一层淡出隐藏。
 */
const route = useRoute()
const nuxtApp = useNuxtApp()

const mounted = ref(false)
const cover = ref('')
const failed = ref(false)

interface ArticleCoverData {
	image?: string
}

/** 从 Nuxt 异步数据缓存中读取当前文章封面 */
function syncCover() {
	if (!mounted.value)
		return
	const data = nuxtApp.payload.data[`content:${route.path}`] as ArticleCoverData | null | undefined
	cover.value = data?.image ?? ''
}

onMounted(() => {
	mounted.value = true
	syncCover()
})

const onPageFinish = () => syncCover()
nuxtApp.hooks.hook('page:finish', onPageFinish)
onScopeDispose(() => nuxtApp.hooks.removeHook('page:finish', onPageFinish))

// 路由变化先淡出，等新页面的数据就绪后再决定是否淡入
watch(() => route.path, () => {
	cover.value = ''
})

watch(cover, () => {
	failed.value = false
})

const visible = computed(() => !!cover.value && !failed.value && route.path !== '/music')
</script>

<template>
<div
	class="ambient-backdrop"
	:class="{ 'is-visible': visible }"
	aria-hidden="true"
>
	<Transition name="ambient-photo">
		<img
			v-if="cover && !failed"
			:key="cover"
			class="ambient-photo"
			:src="cover"
			alt=""
			referrerpolicy="no-referrer"
			decoding="async"
			@error="failed = true"
		>
	</Transition>

	<div class="ambient-wash" />
	<div class="ambient-veil" />
	<div class="ambient-vignette" />
</div>
</template>

<style lang="scss" scoped>
// 固定铺满视口，不参与布局、不拦截点击；z-index -1 位于页面底色之上、正文之下
.ambient-backdrop {
	--ambient-photo-opacity: 0.42;
	--ambient-veil-strength: 76%;
	--ambient-wash-opacity: 0.7;
	--ambient-vignette-color: color-mix(in srgb, var(--c-bg-1) 62%, transparent);
	--ambient-wash-blend: normal;

	contain: strict;
	position: fixed;
	overflow: hidden;
	opacity: 0;
	inset: 0;
	transition: opacity 0.8s ease;
	will-change: opacity;
	pointer-events: none;
	z-index: -1;

	&.is-visible {
		opacity: 1;
	}

	.dark & {
		--ambient-photo-opacity: 0.52;
		--ambient-veil-strength: 85%;
		--ambient-wash-opacity: 0.95;
		--ambient-vignette-color: rgb(2 4 10 / 58%);
		--ambient-wash-blend: screen;
	}
}

.ambient-photo {
	position: absolute;
	opacity: var(--ambient-photo-opacity);
	inset: -12%;
	width: 124%;
	height: 124%;
	filter: blur(80px) saturate(1.5);
	object-fit: cover;
}

.ambient-photo-enter-active,
.ambient-photo-leave-active {
	transition: opacity 0.8s ease;
}

.ambient-photo-enter-from,
.ambient-photo-leave-to {
	opacity: 0;
}

// 2–3 块大范围晕染：浅色主题做柔和色纸，深色主题用 screen 发光
.ambient-wash {
	position: absolute;
	opacity: var(--ambient-wash-opacity);
	inset: 0;
	background:
		radial-gradient(42% 34% at 12% 4%, rgb(96 132 226 / 30%), transparent 72%),
		radial-gradient(38% 30% at 88% 2%, rgb(164 118 216 / 28%), transparent 74%),
		radial-gradient(46% 36% at 68% 98%, rgb(216 158 118 / 22%), transparent 76%);
	mix-blend-mode: var(--ambient-wash-blend);
}

// 纱幕保证正文对比度：浅色主题偏白、深色主题偏黑，均取自页面底色 token
.ambient-veil {
	position: absolute;
	inset: 0;
	background: color-mix(in srgb, var(--c-bg-1) var(--ambient-veil-strength), transparent);
}

// 暗角：四周向页面底色过渡，强化「只照亮中间」的氛围感
.ambient-vignette {
	position: absolute;
	inset: 0;
	background: radial-gradient(120% 86% at 50% 38%, transparent 44%, var(--ambient-vignette-color) 100%);
}

@media (max-width: $breakpoint-mobile) {
	.ambient-photo {
		filter: blur(48px) saturate(1.45);
	}
}

@media (prefers-reduced-motion: reduce) {
	.ambient-backdrop,
	.ambient-photo-enter-active,
	.ambient-photo-leave-active {
		transition-duration: 0.2s;
	}
}
</style>
