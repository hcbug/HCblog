<script setup lang="ts">
/**
 * 沉浸式播放页的电影感背景。
 *
 * 取当前封面做超大半径模糊，再叠三块蓝紫/暖色晕染与暗角：
 * 不管站点是浅色还是深色主题，这一层都保持「暗房」的观影氛围，
 * 浅色主题下把纱幕稍微提亮一点，避免整页压得太死。
 */
const props = withDefaults(defineProps<{
	pic?: string
	/** 浅色主题下稍微提亮纱幕，保持两种主题都耐看 */
	light?: boolean
	/** 副歌起点：整块背景跟着亮一下 */
	pulse?: boolean
}>(), {
	pic: '',
	light: false,
	pulse: false,
})

const failed = ref(false)

watch(() => props.pic, () => {
	failed.value = false
})
</script>

<template>
<div class="stage-backdrop" :class="{ 'is-light': light }" aria-hidden="true">
	<div class="backdrop-base" />
	<Transition name="backdrop-photo">
		<img
			v-if="pic && !failed"
			:key="pic"
			class="backdrop-photo"
			:src="pic"
			alt=""
			referrerpolicy="no-referrer"
			@error="failed = true"
		>
	</Transition>
	<div class="backdrop-wash wash-blue" />
	<div class="backdrop-wash wash-violet" />
	<div class="backdrop-wash wash-warm" />
	<div class="backdrop-pulse" :class="{ on: pulse }" />
	<div class="backdrop-veil" />
	<div class="backdrop-vignette" />
</div>
</template>

<style lang="scss" scoped>
.stage-backdrop {
	position: absolute;
	overflow: hidden;
	inset: 0;
	background-color: #080B14;
	pointer-events: none;
}

// 封面加载不出来时的兜底底色：深蓝 → 紫灰的夜景色
.backdrop-base {
	position: absolute;
	inset: 0;
	background:
		radial-gradient(120% 110% at 16% 8%, #223052 0%, transparent 56%),
		radial-gradient(110% 100% at 84% 4%, #3B2B51 0%, transparent 58%),
		#080B14;
}

.backdrop-photo {
	position: absolute;
	opacity: 0.94;
	inset: -10%;
	width: 120%;
	height: 120%;
	transform: scale(1.06);
	filter: blur(64px) saturate(1.8) brightness(0.78);
	object-fit: cover;
}

.backdrop-photo-enter-active,
.backdrop-photo-leave-active {
	transition: opacity 0.9s ease;
}

.backdrop-photo-enter-from,
.backdrop-photo-leave-to {
	opacity: 0;
}

// ---------- 蓝紫晕染 ----------

.backdrop-wash {
	position: absolute;
	border-radius: 50%;
	animation: wash-drift 26s ease-in-out infinite alternate;
	will-change: transform;
	mix-blend-mode: screen;
}

.wash-blue {
	inset-block-start: -22%;
	inset-inline-start: -14%;
	width: 72vw;
	height: 72vw;
	background: radial-gradient(circle, rgb(96 128 218 / 55%) 0%, transparent 62%);
}

.wash-violet {
	inset-block-start: -18%;
	inset-inline-end: -16%;
	width: 66vw;
	height: 66vw;
	background: radial-gradient(circle, rgb(168 118 214 / 48%) 0%, transparent 64%);
	animation-delay: -9s;
}

.wash-warm {
	opacity: 0.8;
	inset-block-end: -30%;
	inset-inline-start: 26%;
	width: 64vw;
	height: 64vw;
	background: radial-gradient(circle, rgb(208 158 128 / 26%) 0%, transparent 66%);
	animation-delay: -16s;
}

// ---------- 副歌起点的背景闪亮 ----------

.backdrop-pulse {
	position: absolute;
	opacity: 0;
	inset: 0;
	background: radial-gradient(70% 60% at 50% 44%, rgb(255 246 230 / 16%), transparent 72%);
	transition: opacity 0.45s ease;
	mix-blend-mode: screen;
}

.backdrop-pulse.on {
	opacity: 1;
}

// ---------- 纱幕与暗角 ----------

.backdrop-veil {
	position: absolute;
	inset: 0;
	background:
		linear-gradient(
			180deg,
			rgb(6 8 18 / 76%) 0%,
			rgb(6 8 18 / 52%) 42%,
			rgb(6 8 18 / 58%) 68%,
			rgb(6 8 18 / 92%) 100%
		);
}

.backdrop-vignette {
	position: absolute;
	inset: 0;
	background: radial-gradient(120% 92% at 50% 42%, transparent 42%, rgb(4 6 14 / 78%) 100%);
}

.is-light {
	// 浅色主题下也保留足够暗的纱幕：这一页是「暗房观影」，
	// 文字始终是浅色，底子一旦提亮就会糊成一片
	.backdrop-veil {
		background:
			linear-gradient(
				180deg,
				rgb(7 9 20 / 72%) 0%,
				rgb(7 9 20 / 46%) 42%,
				rgb(7 9 20 / 54%) 68%,
				rgb(7 9 20 / 90%) 100%
			);
	}

	.backdrop-vignette {
		background: radial-gradient(120% 92% at 50% 42%, transparent 44%, rgb(5 7 16 / 76%) 100%);
	}
}

@keyframes wash-drift {
	from {
		transform: translate3d(0, 0, 0) scale(1);
	}

	to {
		transform: translate3d(4%, -3%, 0) scale(1.08);
	}
}

@media (prefers-reduced-motion: reduce) {
	.backdrop-wash {
		animation: none;
	}

	.backdrop-photo-enter-active,
	.backdrop-photo-leave-active {
		transition: opacity 0.2s;
	}
}

@media (max-width: $breakpoint-mobile) {
	.backdrop-photo {
		filter: blur(48px) saturate(1.55) brightness(0.8);
	}

	.wash-blue,
	.wash-violet {
		width: 130vw;
		height: 130vw;
	}

	.wash-warm {
		width: 120vw;
		height: 120vw;
	}
}
</style>
