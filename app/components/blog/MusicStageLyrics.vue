<script setup lang="ts">
/**
 * 歌词舞台：包一层加载骨架与「纯音乐也动人」的空状态，
 * 真正的逐字高亮/情绪特效/弹簧滚动复用共享的 <BlogMusicLyrics>。
 */
import type { LyricStatus } from '~/stores/music'
import type { LrcLine } from '~/utils/lyric'
import type { LyricEffect } from '~/utils/lyric-effects'

const props = withDefaults(defineProps<{
	lines: LrcLine[]
	effects: LyricEffect[]
	activeIndex: number
	wordIndex: number
	hdr?: boolean
	effectsEnabled?: boolean
	translate?: boolean
	status?: LyricStatus
	hasSong?: boolean
	anchor?: number
}>(), {
	hdr: false,
	effectsEnabled: true,
	translate: true,
	status: 'idle',
	hasSong: false,
	anchor: 0.44,
})

const emit = defineEmits<{
	seek: [time: number]
	/** 副歌起点：页面收到后让背景同时亮一下 */
	push: []
}>()

const musicStore = useMusicStore()
const { emphasizedWords, lyricsSource, pushLines, aiReady } = storeToRefs(musicStore)

/** 歌词来源标签 */
const sourceLabel = computed(() => ({
	ttml: 'AMLL 逐字',
	yrc: '网易云逐字',
	lrc: '网易云逐行',
	none: '',
})[lyricsSource.value] ?? '')

/** 副歌起点镜头推近 */
const pushing = ref(false)
let pushTimer: ReturnType<typeof setTimeout> | undefined
watch(() => props.activeIndex, (index) => {
	if (index < 0 || !pushLines.value.includes(index))
		return
	emit('push')
	pushing.value = true
	clearTimeout(pushTimer)
	pushTimer = setTimeout(() => {
		pushing.value = false
	}, 2900)
})

onBeforeUnmount(() => clearTimeout(pushTimer))

// 骨架屏的随机宽度，看起来像一行行还没亮起来的歌词
const skeletonWidths = [58, 84, 46, 72, 64, 88, 52, 38]
</script>

<template>
<section class="lyric-stage" :class="{ 'is-pushing': pushing }" aria-label="歌词">
	<span v-if="lines.length && sourceLabel" class="lyric-source" aria-hidden="true">
		{{ sourceLabel }}
		<i v-if="aiReady" class="lyric-ai">AI</i>
	</span>
	<div v-if="lines.length" class="lyric-body">
		<BlogMusicLyrics
			:lines="lines"
			:effects="effects"
			:active-index="activeIndex"
			:word-index="wordIndex"
			:hdr="hdr"
			:effects-enabled="effectsEnabled"
			:translate="translate"
			:emphasized="emphasizedWords"
			:anchor="anchor"
			@seek="emit('seek', $event)"
		/>
	</div>

	<div v-else-if="status === 'loading' || status === 'idle'" class="lyric-skeleton" aria-hidden="true">
		<span
			v-for="(width, index) in skeletonWidths"
			:key="index"
			class="skeleton-line"
			:style="{ width: `${width}%` }"
		/>
		<p class="visually-hidden" role="status">
			歌词加载中…
		</p>
	</div>

	<div v-else class="lyric-empty" role="status">
		<div class="empty-icon" aria-hidden="true">
			<Icon :name="hasSong ? 'tabler:music-heart' : 'tabler:playlist'" />
		</div>
		<p class="empty-title">
			{{ hasSong ? '纯音乐也动人' : '还没有开始播放' }}
		</p>
		<p class="empty-hint">
			{{ hasSong ? '这首歌没有歌词，把耳朵交给旋律吧' : '从右下角的播放列表里挑一首，或者直接按下播放键' }}
		</p>
	</div>
</section>
</template>

<style lang="scss" scoped>
.lyric-stage {
	display: flex;
	flex-direction: column;
	position: relative;
	height: 100%;
	min-height: 0;
}

.lyric-body {
	flex: 1;
	min-height: 0;
}

// 副歌起点：整个歌词镜头往前推一下，背景同时亮一下
.lyric-stage.is-pushing .lyric-body {
	transform-origin: 50% 45%;
	animation: stage-camera 2.9s cubic-bezier(0.22, 1, 0.36, 1);
}

.lyric-stage.is-pushing::after {
	content: "";
	position: absolute;
	inset: -1rem -2rem;
	border-radius: 2rem;
	background: radial-gradient(60% 52% at 50% 45%, rgb(255 255 255 / 9%), transparent 72%);
	animation: stage-flash 2.9s ease;
	pointer-events: none;
}

@keyframes stage-camera {
	0% {
		transform: scale(1);
	}

	16% {
		transform: scale(1.045);
	}

	100% {
		transform: scale(1);
	}
}

@keyframes stage-flash {
	0%, 100% {
		opacity: 0;
	}

	14% {
		opacity: 1;
	}

	60% {
		opacity: 0.25;
	}
}

.lyric-source {
	display: inline-flex;
	align-items: center;
	gap: 0.3em;
	position: absolute;
	inset-block-start: 0.4rem;
	inset-inline-end: 0.5rem;
	padding: 0.12em 0.55em;
	border: 1px solid var(--stage-line, rgb(255 255 255 / 12%));
	border-radius: 1em;
	font-size: 0.66rem;
	letter-spacing: 0.06em;
	color: var(--stage-ink-3, rgb(205 210 238 / 52%));
	pointer-events: none;

	.lyric-ai {
		padding: 0.02em 0.32em;
		border-radius: 0.5em;
		box-shadow: 0 0 0.5em rgb(168 192 255 / 30%);
		background: rgb(168 192 255 / 22%);
		font-style: normal;
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--stage-accent, #A8C0FF);
	}
}

// ---------- 加载骨架 ----------

.lyric-skeleton {
	display: flex;
	flex: 1;
	flex-direction: column;
	justify-content: center;
	gap: 1.15em;
	padding-block: 6% 10%;
	padding-inline: 0.6em;
	font-size: clamp(0.95rem, 1.5vw, 1.25rem);
}

.skeleton-line {
	height: 0.92em;
	border-radius: 0.5em;
	background:
		linear-gradient(
			90deg,
			rgb(255 255 255 / 7%) 25%,
			rgb(255 255 255 / 16%) 37%,
			rgb(255 255 255 / 7%) 63%
		);
	background-size: 400% 100%;
	animation: skeleton-sweep 1.9s ease-in-out infinite;

	&:nth-child(2n) {
		animation-delay: 0.25s;
	}

	&:nth-child(3n) {
		animation-delay: 0.5s;
	}
}

// ---------- 空状态 ----------

.lyric-empty {
	display: flex;
	flex: 1;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.55rem;
	padding: 2rem;
	text-align: center;
}

.empty-icon {
	display: grid;
	place-items: center;
	width: 4.5rem;
	height: 4.5rem;
	margin-bottom: 0.4rem;
	border: 1px solid var(--stage-line, rgb(255 255 255 / 14%));
	border-radius: 50%;
	box-shadow: 0 1rem 2.5rem rgb(4 6 16 / 32%);
	background: radial-gradient(circle, rgb(255 255 255 / 10%), rgb(255 255 255 / 3%));
	font-size: 1.8rem;
	color: var(--stage-accent, #A8C0FF);
}

.empty-title {
	font-size: clamp(1.1rem, 1.5vw, 1.35rem);
	font-weight: 600;
	letter-spacing: 0.04em;
	color: var(--stage-ink, #F7F8FF);
}

.empty-hint {
	max-width: 20rem;
	font-size: 0.86rem;
	line-height: 1.7;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.visually-hidden {
	position: absolute;
	overflow: hidden;
	width: 1px;
	height: 1px;
	margin: -1px;
	padding: 0;
	border: 0;
	clip-path: inset(50%);
	white-space: nowrap;
}

@keyframes skeleton-sweep {
	0% {
		background-position: 100% 0;
	}

	100% {
		background-position: 0 0;
	}
}

@media (prefers-reduced-motion: reduce) {
	.skeleton-line {
		animation: none;
	}
}

@media (max-width: $breakpoint-mobile) {
	.lyric-skeleton {
		gap: 1.05em;
		padding-block: 4% 6%;
	}
}
</style>
