<script setup lang="ts">
/**
 * 播放页左侧的封面舞台：大圆角封面卡 + 歌曲名/歌手 + 三点歌曲信息。
 * 桌面端压在左侧一列，移动端点「封面」后也会用它撑起一块视觉重心。
 */
withDefaults(defineProps<{
	name?: string
	artist?: string
	pic?: string
	playing?: boolean
}>(), {
	name: '',
	artist: '',
	pic: '',
	playing: false,
})
</script>

<template>
<figure class="stage-cover" :class="{ playing }">
	<div class="cover-frame">
		<img
			v-if="pic"
			class="cover-img"
			:src="pic"
			:alt="name ? `${name} 封面` : '歌曲封面'"
			decoding="async"
			fetchpriority="high"
			referrerpolicy="no-referrer"
		>
		<div v-else class="cover-fallback" aria-hidden="true">
			<Icon name="tabler:music" />
		</div>
		<span class="cover-gloss" aria-hidden="true" />
	</div>

	<figcaption class="cover-meta">
		<p class="cover-eyebrow">
			<span class="eyebrow-dot" aria-hidden="true" />
			<span>{{ playing ? '正在播放' : '沉浸式播放' }}</span>
		</p>
		<h1 class="cover-name">
			{{ name || '正在加载…' }}
		</h1>
		<p class="cover-artist">
			{{ artist || '—' }}
		</p>
		<BlogMusicCountdownDots class="cover-dots" />
	</figcaption>
</figure>
</template>

<style lang="scss" scoped>
.stage-cover {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: clamp(1rem, 1.8vw, 1.6rem);
	width: 100%;
	min-width: 0;
}

.cover-frame {
	position: relative;
	overflow: hidden;
	width: 100%;
	max-width: 100%;
	aspect-ratio: 1;
	border-radius: 1.35rem;
	box-shadow:
		inset 0 0 0 1px rgb(255 255 255 / 16%),
		0 1.5rem 3.5rem rgb(3 5 14 / 58%),
		0 0.25rem 0.8rem rgb(3 5 14 / 35%);
	background-color: rgb(255 255 255 / 6%);
	transition: transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.6s ease;
}

.cover-img {
	display: block;
	width: 100%;
	height: 100%;
	image-rendering: auto;
	object-fit: cover;
	object-position: center;
}

.cover-fallback {
	display: grid;
	place-items: center;
	width: 100%;
	height: 100%;
	background: linear-gradient(135deg, rgb(108 128 190 / 30%), rgb(150 112 180 / 22%));
	font-size: 3rem;
	color: rgb(255 255 255 / 32%);
}

// 左上角的一层薄高光，让封面看起来像被灯照过
.cover-gloss {
	position: absolute;
	inset: 0;
	background:
		linear-gradient(135deg, rgb(255 255 255 / 22%) 0%, rgb(255 255 255 / 0%) 42%),
		linear-gradient(to top, rgb(4 6 14 / 22%) 0%, rgb(4 6 14 / 0%) 24%);
	pointer-events: none;
}

// 播放时封面外圈轻轻呼吸
.stage-cover.playing .cover-frame::after {
	content: "";
	position: absolute;
	inset: 0;
	border-radius: inherit;
	box-shadow: inset 0 0 0 2px rgb(168 192 255 / 38%), inset 0 0 2.5rem rgb(140 168 255 / 18%);
	animation: cover-breathe 4.6s ease-in-out infinite;
	pointer-events: none;
}

.cover-meta {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 0.25rem;
	width: 100%;
	min-width: 0;
}

.cover-eyebrow {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	margin-bottom: 0.15rem;
	font-size: 0.72rem;
	font-weight: 500;
	letter-spacing: 0.22em;
	text-transform: uppercase;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));

	.eyebrow-dot {
		width: 0.4rem;
		height: 0.4rem;
		border-radius: 50%;
		box-shadow: 0 0 0.5rem var(--stage-accent-soft, rgb(168 192 255 / 22%));
		background-color: var(--stage-accent, #A8C0FF);
	}
}

.stage-cover.playing .eyebrow-dot {
	animation: eyebrow-pulse 1.9s ease-in-out infinite;
}

.cover-name {
	overflow: hidden;
	overflow-wrap: anywhere;
	max-width: 100%;
	font-size: clamp(1.35rem, 1.9vw, 2rem);
	font-weight: 700;
	letter-spacing: 0.005em;
	line-height: 1.22;
	text-wrap: balance;
	color: var(--stage-ink, #F7F8FF);
}

.cover-artist {
	overflow: hidden;
	max-width: 100%;
	font-size: clamp(0.85rem, 1vw, 1rem);
	line-height: 1.5;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
}

.cover-dots {
	display: inline-flex;
	align-items: center;
	min-height: 1em;
	margin-top: 0.45rem;
	font-size: 1.08rem;
	color: var(--stage-accent, #A8C0FF);
}

@keyframes cover-breathe {
	0%, 100% {
		opacity: 0.55;
		transform: scale(0.998);
	}

	50% {
		opacity: 1;
		transform: scale(1);
	}
}

@keyframes eyebrow-pulse {
	0%, 100% {
		opacity: 0.55;
		transform: scale(0.86);
	}

	50% {
		opacity: 1;
		transform: scale(1.05);
	}
}

@media (max-width: $breakpoint-mobile) {
	.stage-cover {
		align-items: center;
		gap: 0.9rem;
		text-align: center;
	}

	.cover-frame {
		border-radius: 1rem;
	}

	.cover-meta {
		align-items: center;
	}

	.cover-name {
		font-size: 1.15rem;
	}

	.cover-eyebrow {
		font-size: 0.62rem;
		letter-spacing: 0.18em;
	}
}

@media (prefers-reduced-motion: reduce) {
	.stage-cover.playing .cover-frame::after,
	.stage-cover.playing .eyebrow-dot {
		animation: none;
	}

	.cover-frame {
		transition: none;
	}
}
</style>
