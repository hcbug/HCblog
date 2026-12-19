<script setup lang="ts">
/**
 * 播放页左侧的封面舞台：大圆角封面卡 + 标题/副标题/歌手。
 * - 歌名/副标题/歌手分别交给 <BlogMusicMarquee>，过长时缓慢横向滚动；
 * - 播放时整张卡轻轻放大并加一层光晕，暂停回弹（纯 transform，不触发重排）；
 * - 有 MV 时封面左下角出现图标徽标；打开影音模式后封面原地播放 MV：
 *   480p、静音、跟着歌曲时间轴走（视频只是画面，声音始终来自音频元素），
 *   右下角给「封面 / 放大」两个小按钮，放大交给页面打开全屏层。
 */
const props = withDefaults(defineProps<{
	name?: string
	artist?: string
	/** 副标题（网易云 alias），以「（副标题）」的形式跟在歌名下 */
	alias?: string
	pic?: string
	playing?: boolean
	/** 是否有 MV 入口 */
	hasMv?: boolean
	/** 影音模式：封面内联播放的视频地址（480p） */
	mvSrc?: string
	/** 是否正在封面里播 MV */
	mvOn?: boolean
	/** 歌曲时间轴（页面按 ~250ms 刻度传入），用于把视频对齐到歌词 */
	currentTime?: number
	/** 歌曲总时长，MV 时长不同时按比例映射 */
	duration?: number
	/** 正在拉取 MV 地址 */
	mvLoading?: boolean
}>(), {
	name: '',
	artist: '',
	alias: '',
	pic: '',
	playing: false,
	hasMv: false,
	mvSrc: '',
	mvOn: false,
	currentTime: 0,
	duration: 0,
	mvLoading: false,
})

const emit = defineEmits<{
	playMv: []
	closeMv: []
}>()

const videoEl = useTemplateRef<HTMLVideoElement>('cover-video')

const music = useMusicStore()
const offset = ref(0)
watch(() => props.mvSrc, () => {
	offset.value = 0
})

function syncVideo(force = false) {
	const el = videoEl.value
	if (!el || !props.mvOn)
		return
	if (!Number.isFinite(el.duration) || el.duration <= 0)
		return
	const time = music.getCurrentTime() + offset.value
	const target = Math.max(0, Math.min(time, el.duration - 0.06))
	const drift = target - el.currentTime
	if (!el.seeking && (force || Math.abs(drift) > (props.playing ? 0.25 : 0.035)))
		el.currentTime = target
	el.playbackRate = props.playing && Math.abs(drift) > 0.04 ? 1 + Math.max(-0.08, Math.min(0.08, drift * 0.5)) : 1
	if (time < 0 || time >= el.duration - 0.06) {
		el.pause()
		return
	}
	el.muted = true
	el.volume = 0
	if (props.playing) {
		if (el.paused)
			el.play().catch(() => {})
	}
	else if (!el.paused) {
		el.pause()
	}
}

watch(
	[() => props.mvOn, () => props.currentTime, () => props.playing, () => props.duration, offset],
	() => syncVideo(),
	{ flush: 'post' },
)

watch(() => props.mvOn, async (on) => {
	if (!on) {
		videoEl.value?.pause()
		return
	}
	await nextTick()
	syncVideo(true)
})
</script>

<template>
<figure class="stage-cover" :class="{ playing, 'is-mv': mvOn }">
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
		<video
			v-if="mvOn && mvSrc"
			ref="cover-video"
			class="cover-video"
			:src="mvSrc"
			muted
			playsinline
			preload="auto"
			disablepictureinpicture
			@loadedmetadata="syncVideo(true)"
			@canplay="syncVideo()"
		/>
		<span class="cover-gloss" aria-hidden="true" />

		<template v-if="mvOn">
			<div class="mv-adjust" @click.stop>
				<button type="button" aria-label="画面后退半秒" @click="offset -= 0.5">
					−
				</button>
				<button type="button" title="重置画面偏移" @click="offset = 0">
					画面 {{ offset.toFixed(1) }}s
				</button>
				<button type="button" aria-label="画面前进半秒" @click="offset += 0.5">
					+
				</button>
			</div>
			<button
				type="button"
				class="cover-chip"
				@click.stop="emit('closeMv')"
			>
				<Icon name="tabler:photo" />
				封面
			</button>
		</template>

		<div v-else-if="mvLoading" class="cover-loading" role="status" aria-label="正在打开 MV">
			<Icon class="cover-spin" name="tabler:loader-2" />
		</div>

		<button
			v-else-if="hasMv"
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
		<h1 class="cover-name">
			<BlogMusicMarquee :text="name || '正在加载…'" :speed="30" />
		</h1>
		<BlogMusicMarquee v-if="alias" class="cover-alias" :text="`（${alias}）`" :speed="24" />
		<BlogMusicMarquee class="cover-artist" :text="artist || '—'" :speed="22" />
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

// 播放时只加强光晕；切歌时封面不再做「逐渐变大」动画
.stage-cover.playing:not(.is-mv) .cover-frame {
	box-shadow:
		inset 0 0 0 1px rgb(255 255 255 / 22%),
		0 1.9rem 4.2rem rgb(3 5 14 / 62%),
		0 0 3.2rem rgb(140 168 255 / 26%);
}

.cover-img,
.cover-video {
	display: block;
	width: 100%;
	height: 100%;
	image-rendering: auto;
	object-position: center;
}

.cover-img {
	transition: filter 0.45s ease, transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
	object-fit: cover;
}

// MV 不裁成正方形：保持 16:9 完整画面，上下用模糊封面补满（图四）
.cover-video {
	position: absolute;
	inset: 0;
	background: transparent;
	object-fit: contain;
	z-index: 1;
}

.stage-cover.is-mv .cover-img {
	transform: scale(1.12);
	filter: blur(1.4rem) brightness(0.48) saturate(1.2);
}

.stage-cover.is-mv .cover-gloss {
	display: none;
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
	z-index: 1;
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

// 影音模式下的小胶囊：回到封面
.cover-chip {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 0.25em;
	position: absolute;
	inset-block-end: 0.7rem;
	inset-inline-start: 0.7rem;
	height: 1.95rem;
	padding-inline: 0.55rem 0.7rem;
	border: 1px solid rgb(255 255 255 / 22%);
	border-radius: 1rem;
	box-shadow: 0 0.4rem 1rem rgb(2 4 10 / 45%);
	background: rgb(8 11 20 / 62%);
	backdrop-filter: blur(0.6rem);
	font-size: 0.7rem;
	letter-spacing: 0.04em;
	color: rgb(255 255 255 / 88%);
	transition: background-color 0.2s, transform 0.2s, border-color 0.2s;
	z-index: 3;

	.iconify {
		font-size: 0.9rem;
	}

	&:hover {
		border-color: rgb(168 192 255 / 55%);
		background: rgb(20 26 44 / 82%);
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

.cover-loading {
	display: grid;
	place-items: center;
	position: absolute;
	inset-block-end: 0.7rem;
	inset-inline-start: 0.7rem;
	width: 2.15rem;
	height: 2.15rem;
	border: 1px solid rgb(255 255 255 / 22%);
	border-radius: 50%;
	background: rgb(8 11 20 / 62%);
	backdrop-filter: blur(0.6rem);
	font-size: 1.05rem;
	color: var(--stage-accent, #A8C0FF);
	z-index: 2;
}

.cover-spin {
	animation: cover-spin 0.9s linear infinite;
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
	z-index: 2;
}

.cover-meta {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 0.22rem;
	width: 100%;
	min-width: 0;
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

@keyframes cover-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (prefers-reduced-motion: reduce) {
	.cover-frame {
		transition: none;
	}

	.stage-cover.playing:not(.is-mv) .cover-frame {
		transform: none;
	}

	.stage-cover.playing .cover-frame::after {
		animation: none;
	}

	.cover-spin {
		animation: none;
	}
}

.mv-adjust {
	display: flex;
	position: absolute;
	inset: 0.6rem 50% auto auto;
	border-radius: 2rem;
	background: #0009;
	white-space: nowrap;
	color: white;
	translate: 50% 0;
	z-index: 4;

	button {
		padding: 0.45rem;
		font-size: 0.8rem;
		color: inherit;
	}
}

@media (max-width: $breakpoint-mobile) {
	.stage-cover {
		align-items: center;
		gap: 1.25rem;
	}

	.cover-meta {
		align-items: center;
		text-align: center;
	}

	.cover-name {
		font-size: 1.25rem;
	}
}
</style>
