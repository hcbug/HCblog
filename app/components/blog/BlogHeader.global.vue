<script setup lang="ts">
withDefaults(defineProps<{
	tag?: string
}>(), {
	tag: 'div',
})
const appConfig = useAppConfig()
</script>

<template>
<UtilLink class="blog-header">
	<!-- 侧栏抬头背景：心电图 + 沿线行走的爱心（固定 viewBox + meet，不会随容器比例变形） -->
	<svg class="ecg-tail" viewBox="0 0 320 96" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
		<path
			class="ecg-line"
			pathLength="100"
			d="M0 56 H92 L104 56 L114 42 L126 80 L139 24 L153 66 L164 50 L176 56 H320"
		/>
		<g class="ecg-heart">
			<path d="M0 4.4 C-3.2 0 -8.4 -1.6 -8.4 -5.8 C-8.4 -9.4 -4.6 -10.6 -2.4 -9.2 C-1.2 -8.4 0 -7.2 0 -7.2 C0 -7.2 1.2 -8.4 2.4 -9.2 C4.6 -10.6 8.4 -9.4 8.4 -5.8 C8.4 -1.6 3.2 0 0 4.4 Z" />
			<animateMotion
				dur="4.6s"
				repeatCount="indefinite"
				path="M0 56 H92 L104 56 L114 42 L126 80 L139 24 L153 66 L164 50 L176 56 H320"
			/>
		</g>
	</svg>

	<NuxtImg
		:src="appConfig.header.logo"
		class="blog-logo round-cobblestone"
		:class="{ circle: appConfig.header.showTitle }"
		:alt="appConfig.title"
	/>

	<div v-if="appConfig.header.showTitle" class="blog-text">
		<component :is="tag" class="header-title">
			<span
				v-for="(char, charIndex) in appConfig.title"
				:key="charIndex"
				class="split-char"
				:style="getFixedDelay((charIndex + 1) * .1)"
				v-text="char"
			/>
		</component>

		<div class="header-subtitle">
			{{ appConfig.header.subtitle }}
		</div>
	</div>
</UtilLink>
</template>

<style lang="scss" scoped>
.blog-header {
	contain: layout;
	display: flex;
	align-items: center;
	gap: 0.5em;
	position: relative;
	margin: clamp(1rem, 2rem, 5vh) 1rem min(1rem, 5vh);
	line-height: 1.4;
	color: var(--c-text);
	user-select: none;
}

.blog-logo {
	height: 3em;

	&.circle {
		width: 3em;
		border-radius: 50%;
		box-shadow: var(--box-shadow-1), var(--box-shadow-3);
	}
}

@font-face {
	font-family: AlimamaFangYuanTi;
	src: url("/fonts/AlimamaFangYuanTi.woff2");
}

.header-title {
	font-family: AlimamaFangYuanTi, "Noto Sans SC", sans-serif;
	font-size: 1.5em;
	font-synthesis: none;
	font-variation-settings: "wght" 600, "BEVL" 100;

	> .split-char {
		animation: 3.14s infinite alternate vf-weight, 2.72s infinite alternate vf-bevel;
		animation-delay: var(--delay);
		animation-play-state: paused;
	}
}

.header-subtitle {
	opacity: 0.5;
	font-size: 0.8em;
}

@keyframes vf-weight {
	0% { font-weight: 600; }
	38.2% { font-weight: 300; }
	100% { font-weight: 900; }
}

@keyframes vf-bevel {
	from { font-variation-settings: "BEVL" 100; }
	to { font-variation-settings: "BEVL" 1; }
}

.ecg-tail {
	position: absolute;
	opacity: 0.34;
	inset: 0;
	width: 100%;
	height: 100%;
	mask-image: linear-gradient(to right, transparent, #000 6%, #000 94%, transparent);
	color: var(--c-primary);
	transition: opacity 1s;
	pointer-events: none;
	z-index: 0;
}

.ecg-line {
	fill: none;
	stroke: currentcolor;
	stroke-width: 2.2;
	stroke-linecap: round;
	stroke-linejoin: round;
	stroke-dasharray: 30 10;
	vector-effect: non-scaling-stroke;
	animation: ecg-dash 3.6s linear infinite;
}

.ecg-heart {
	fill: currentcolor;
	filter: drop-shadow(0 0 4px currentcolor);
}

.blog-header:hover .ecg-tail {
	opacity: 0.62;
}

@keyframes ecg-dash {
	to {
		stroke-dashoffset: -80;
	}
}

@media (prefers-reduced-motion: reduce) {
	.ecg-line {
		animation: none;
	}

	.ecg-heart {
		display: none;
	}
}
</style>
