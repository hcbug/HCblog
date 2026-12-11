<script setup lang="ts">
/**
 * 播放页左侧的封面舞台：大圆角封面卡 + 标题/副标题/歌手。
 * - 歌名/副标题/歌手分别交给 <BlogMusicMarquee>，过长时缓慢横向滚动；
 * - 播放时整张卡轻轻放大并加一层光晕，暂停回弹（纯 transform，不触发重排）；
 * - 有 MV 时封面左下角出现一个图标徽标（无文字），点击由页面打开视频层。
 */
withDefaults(defineProps<{
	name?: string
	artist?: string
	/** 副标题（网易云 alias），以「（副标题）」的形式跟在歌名下 */
	alias?: string
	pic?: string
	playing?: boolean
	/** 是否有 MV 入口 */
	hasMv?: boolean
}>(), {
	name: '',
	artist: '',
	alias: '',
	pic: '',
	playing: false,
	hasMv: false,
})

const emit = defineEmits<{
	playMv: []
}>()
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

		<button
			v-if="hasMv"
			type="button"
			class="cover-mv"
			title="播放 MV"
			aria-label="播放 MV"
			@click="emit('playMv')"
		>
			<Icon name="tabler:movie" />
		</button>
	</div>

	<figcaption class="cover-meta">
		<p class="cover-eyebrow" aria-hidden="true">
			<span class="eyebrow-dot" />
		</p>
		<h1 class="cover-name">
			<BlogMusicMarquee :text="name || '正在加载…'" :speed="30" />
		</h1>
		<BlogMusicMarquee v-if="alias" class="cover-alias" :text="`（${alias}）`" :speed="24" />
		<BlogMusicMarquee class="cover-artist" :text="artist || '—'" :speed="22" />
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
	border-radius: 1.4rem;
	box-shadow:
		inset 0 0 0 1px rgb(255 255 255 / 16%),
		0 1.5rem 3.5rem rgb(3 5 14 / 58%),
		0 0.25rem 0.8rem rgb(3 5 14 / 35%);
	background-color: rgb(255 255 255 / 6%);
	transform-origin: center;
	transition:
		transform 0.55s cubic-bezier(0.22, 1, 0.36, 1),
		box-shadow 0.55s ease;
}

// 播放时的「变大 / 回弹」：只动 transform 与阴影，不参与布局
.stage-cover.playing .cover-frame {
	box-shadow:
		inset 0 0 0 1px rgb(255 255 255 / 22%),
		0 1.9rem 4.2rem rgb(3 5 14 / 62%),
		0 0 3.2rem rgb(140 168 255 / 26%);
	transform: scale(1.028);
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

// MV 入口：图标徽标，不写字
.cover-mv {
	display: grid;
	place-items: center;
	position: absolute;
	inset-block-end: 0.7rem;
	inset-inline-start: 0.7rem;
	width: 2.15rem;
	height: 2.15rem;
	border: 1px solid rgb(255 255 255 / 22%);
	border-radius: 50%;
	box-shadow: 0 0.4rem 1rem rgb(2 4 10 / 45%);
	background: rgb(8 11 20 / 58%);
	backdrop-filter: blur(0.6rem);
	font-size: 1.05rem;
	color: rgb(255 255 255 / 88%);
	transition: background-color 0.2s, transform 0.2s, border-color 0.2s;
	z-index: 2;

	&:hover {
		border-color: rgb(168 192 255 / 55%);
		background: rgb(20 26 44 / 78%);
		color: #FFF;
	}

	&:active {
		transform: scale(0.94);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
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
	gap: 0.22rem;
	width: 100%;
	min-width: 0;
}

.cover-eyebrow {
	display: flex;
	align-items: center;
	min-height: 0.8rem;
	margin-bottom: 0.1rem;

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
	width: 100%;
	min-width: 0;
	font-size: clamp(1.35rem, 1.9vw, 2rem);
	font-weight: 700;
	letter-spacing: 0.005em;
	line-height: 1.22;
	color: var(--stage-ink, #F7F8FF);
}

.cover-alias {
	width: 100%;
	font-size: clamp(0.72rem, 0.9vw, 0.85rem);
	letter-spacing: 0.02em;
	line-height: 1.55;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.cover-artist {
	width: 100%;
	font-size: clamp(0.85rem, 1vw, 1rem);
	line-height: 1.5;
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
		transform: scale(1);
	}
}

@media (prefers-reduced-motion: reduce) {
	.cover-frame {
		transition: none;
	}

	.stage-cover.playing .cover-frame {
		transform: none;
	}

	.stage-cover.playing .cover-frame::after,
	.stage-cover.playing .eyebrow-dot {
		animation: none;
	}
}
</style>
