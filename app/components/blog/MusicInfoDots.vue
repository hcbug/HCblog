<script setup lang="ts">
/**
 * 「歌曲信息」三点：用三个跳动的点代表歌曲名/歌手，
 * 悬停、聚焦或点击时展开为完整信息（来源图七的歌词页设计）。
 */
const props = withDefaults(defineProps<{
	name?: string
	artist?: string
	playing?: boolean
	/** 展开方向：胶囊在歌词右侧用 end，歌词页用 start */
	align?: 'start' | 'end'
}>(), {
	name: '',
	artist: '',
	playing: false,
	align: 'start',
})

const expanded = ref(false)
const label = computed(() => {
	if (!props.name)
		return '歌曲信息'
	return props.artist ? `${props.name} - ${props.artist}` : props.name
})
</script>

<template>
<button
	type="button"
	class="music-dots"
	:class="[`align-${align}`, { playing, expanded, empty: !name }]"
	:aria-expanded="expanded"
	:aria-label="label"
	:title="label"
	@click="expanded = !expanded"
>
	<span class="dots" aria-hidden="true">
		<i /><i /><i />
	</span>
	<span class="dots-info" aria-hidden="true">
		<span class="dots-name">{{ name || '未知歌曲' }}</span>
		<span v-if="artist" class="dots-artist">{{ artist }}</span>
	</span>
</button>
</template>

<style lang="scss" scoped>
.music-dots {
	display: inline-flex;
	align-items: center;
	gap: 0.3em;
	max-width: 100%;
	padding: 0.2em 0.35em;
	border-radius: 1em;
	font: inherit;
	color: var(--c-text-3);
	transition: color 0.2s, background-color 0.2s;
	cursor: pointer;

	&:hover,
	&:focus-visible,
	&.expanded {
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
	}

	&.align-end {
		flex-direction: row-reverse;
	}
}

.dots {
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.22em;
	height: 1em;

	i {
		opacity: 0.5;
		width: 0.26em;
		height: 0.26em;
		border-radius: 50%;
		background-color: currentcolor;
		animation: dot-wave 1.1s ease-in-out infinite;
		animation-play-state: paused;

		&:nth-child(2) {
			animation-delay: 0.16s;
		}

		&:nth-child(3) {
			animation-delay: 0.32s;
		}
	}
}

// 播放时三点依次跳动；暂停时轻轻呼吸
.music-dots.playing .dots i {
	opacity: 0.9;
	animation-play-state: running;
}

.music-dots:not(.playing) .dots i {
	animation: dot-breathe 2.8s ease-in-out infinite;
}

.music-dots.expanded .dots i {
	opacity: 0.55;
	animation-play-state: paused;
}

.dots-info {
	display: flex;
	align-items: baseline;
	gap: 0.35em;
	overflow: hidden;
	opacity: 0;
	max-width: 0;
	white-space: nowrap;
	transition: max-width 0.4s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease;
}

.music-dots:hover .dots-info,
.music-dots:focus-visible .dots-info,
.music-dots.expanded .dots-info {
	opacity: 1;
	max-width: 16rem;
}

.dots-name {
	overflow: hidden;
	font-size: 0.85em;
	text-overflow: ellipsis;
	color: var(--c-text-1);
}

.dots-artist {
	overflow: hidden;
	font-size: 0.75em;
	text-overflow: ellipsis;
	color: var(--c-text-3);
}

@keyframes dot-wave {
	0%, 60%, 100% {
		opacity: 0.45;
		transform: translateY(0);
	}

	30% {
		opacity: 1;
		transform: translateY(-0.32em);
	}
}

@keyframes dot-breathe {
	50% {
		opacity: 0.8;
	}
}

@media (prefers-reduced-motion: reduce) {
	.dots i {
		opacity: 0.7;
		animation: none;
	}

	.dots-info {
		transition: opacity 0.2s;
	}
}
</style>
