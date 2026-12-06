<script setup lang="ts">
/**
 * 卡拉OK式倒计时三点：前奏/间奏把等待时间三等分，每过三分之一灭一个点。
 * 数据来自 useMusicStore().countdown；点熄灭时有一个缩放淡出的过渡。
 */
const musicStore = useMusicStore()
const countdown = computed(() => musicStore.countdown)
const label = computed(() => countdown.value.active
	? `前奏/间奏剩余 ${Math.ceil(countdown.value.remaining)} 秒，${countdown.value.dots} 个点`
	: '')
</script>

<template>
<span
	class="music-countdown"
	:class="{ active: countdown.active }"
	role="img"
	:aria-label="label || undefined"
	:aria-hidden="!countdown.active"
	:title="label || undefined"
>
	<i v-for="dot in 3" :key="dot" :class="{ on: countdown.active && dot <= countdown.dots }" />
</span>
</template>

<style lang="scss" scoped>
.music-countdown {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	gap: 0.26em;
	opacity: 0;
	height: 1em;
	min-width: 1.58em;
	color: currentcolor;
	transition: opacity 0.35s ease;
	pointer-events: none;

	&.active {
		opacity: 1;
	}

	i {
		opacity: 0.14;
		width: 0.3em;
		height: 0.3em;
		border-radius: 50%;
		background-color: currentcolor;
		transform: scale(0.7);
		transition:
			opacity 0.42s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.42s cubic-bezier(0.22, 1, 0.36, 1);

		&.on {
			opacity: 1;
			transform: scale(1);
			animation: countdown-breathe 1.6s ease-in-out infinite;
		}
	}
}

@keyframes countdown-breathe {
	50% {
		opacity: 0.72;
		transform: scale(1.18);
	}
}

@media (prefers-reduced-motion: reduce) {
	.music-countdown i.on {
		animation: none;
	}
}
</style>
