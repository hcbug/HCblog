<script setup lang="ts">
/**
 * 小窗的歌词栏：不做逐字/特效演出，只做一张干净的歌词清单。
 * - 当前行用圆角底高亮，其余行按时间淡淡退后；
 * - 自动把当前行滚到中间；用户自己滚动时先让出控制权，停手几秒后再跟回；
 * - 点击任意一句直接 seek。
 */
import type { LrcLine } from '~/utils/lyric'

const props = withDefaults(defineProps<{
	lines: LrcLine[]
	activeIndex: number
	/** 无歌词时的提示 */
	emptyHint?: string
}>(), {
	emptyHint: '暂无歌词，纯音乐也动人',
})

const emit = defineEmits<{
	seek: [time: number]
}>()

const scroller = useTemplateRef<HTMLDivElement>('scroller')
const reducedMotion = usePreferredReducedMotion()
let manualUntil = 0
let manualTimer: ReturnType<typeof setTimeout> | undefined

const countLabel = computed(() => {
	const total = props.lines.length
	if (!total)
		return '0 / 0'
	const current = Math.max(0, Math.min(props.activeIndex + 1, total))
	return `${current} / ${total}`
})

function scrollToActive(smooth = true) {
	const el = scroller.value
	if (!el)
		return
	const row = el.querySelector<HTMLElement>('.pl-line.active')
	if (!row)
		return
	const target = row.offsetTop - (el.clientHeight - row.offsetHeight) / 2
	el.scrollTo({
		top: Math.max(0, target),
		behavior: smooth && reducedMotion.value !== 'reduce' ? 'smooth' : 'auto',
	})
}

/** 用户正在自己翻歌词：暂停自动跟随，停手 3.2 秒后再回到当前句 */
function releaseFollow() {
	manualUntil = performance.now() + 3000
	clearTimeout(manualTimer)
	manualTimer = setTimeout(() => {
		manualUntil = 0
		scrollToActive(true)
	}, 3100)
}

watch(() => props.activeIndex, () => {
	if (performance.now() >= manualUntil)
		nextTick(() => scrollToActive(true))
}, { flush: 'post' })

watch(() => props.lines, () => {
	manualUntil = 0
	nextTick(() => scrollToActive(false))
}, { flush: 'post' })

onMounted(() => nextTick(() => scrollToActive(false)))
onBeforeUnmount(() => clearTimeout(manualTimer))
</script>

<template>
<section class="panel-lyrics" aria-label="歌词">
	<header class="pl-head">
		<span class="pl-title">
			<Icon name="tabler:music" aria-hidden="true" />
			歌词
		</span>
		<span class="pl-count" aria-hidden="true">{{ countLabel }}</span>
	</header>

	<div
		v-if="lines.length"
		ref="scroller"
		class="pl-scroll scrollbar-hidden"
		@wheel.passive="releaseFollow"
		@touchstart.passive="releaseFollow"
	>
		<ol class="pl-list">
			<li v-for="(line, index) in lines" :key="`${line.time}-${index}`">
				<button
					type="button"
					class="pl-line"
					:class="{ 'active': index === activeIndex, 'past': index < activeIndex, 'is-bg': line.background }"
					:aria-current="index === activeIndex ? 'true' : undefined"
					@click="emit('seek', line.time)"
				>
					{{ line.text }}
				</button>
			</li>
		</ol>
	</div>

	<p v-else class="pl-empty">
		{{ emptyHint }}
	</p>
</section>
</template>

<style lang="scss" scoped>
.panel-lyrics {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	overflow: hidden;
	min-height: 0;
	border-radius: 1.05rem;
}

.pl-head {
	display: flex;
	flex: none;
	align-items: center;
	gap: 0.45rem;
	padding: 0.7rem 0.72rem 0.35rem;
	font-size: 0.78rem;
	color: var(--c-text-2);
}

.pl-title {
	display: inline-flex;
	align-items: center;
	gap: 0.32rem;
	font-weight: 650;
	color: var(--c-text-1);

	.iconify {
		font-size: 0.95rem;
		color: var(--c-primary);
	}
}

.pl-count {
	opacity: 0.55;
	font-size: 0.68rem;
	letter-spacing: 0.02em;
	font-variant-numeric: tabular-nums;
}

.pl-scroll {
	flex: 1 1 auto;
	overflow-y: auto;
	min-height: 0;
	padding: 0.1rem 0.32rem 0.9rem;
	mask-image: linear-gradient(to bottom, transparent, #000 5%, #000 94%, transparent);
	overscroll-behavior: contain;
}

.pl-list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.pl-line {
	display: block;
	opacity: 0.46;
	width: 100%;
	padding: 0.42rem 0.55rem;
	border-radius: 0.6rem;
	font-size: 0.87rem;
	line-height: 1.7;
	text-align: start;
	text-wrap: pretty;
	color: var(--c-text-2);
	transition:
		opacity 0.28s ease,
		color 0.28s ease,
		background-color 0.28s ease,
		transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	cursor: pointer;

	&:hover {
		opacity: 0.82;
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: -2px;
	}

	&.past {
		opacity: 0.28;
	}

	&.active {
		opacity: 1;
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-primary) 20%, transparent);
		background: color-mix(in srgb, var(--c-primary) 17%, transparent);
		font-weight: 600;
		color: var(--c-text-1);
		transform: translateY(-1px);
	}

	&.is-bg {
		padding-inline-start: 1.15rem;
		font-size: 0.78rem;

		&.active {
			opacity: 0.86;
		}
	}
}

.pl-empty {
	margin: auto;
	padding: 1rem;
	font-size: 0.82rem;
	line-height: 1.6;
	text-align: center;
	color: var(--c-text-3);
}

@media (prefers-reduced-motion: reduce) {
	.pl-line {
		transition: opacity 0.2s;
	}
}
</style>
