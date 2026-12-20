<script setup lang="ts">
/**
 * 小窗的歌词栏：卡片头部显示「歌词 n / 总数」，
 * 内容直接复用 <BlogMusicLyrics compact> —— 与沉浸页共用逐字填充、弹簧滚动、
 * AI 情绪特效（AMLL）、翻译与注音，避免小窗丢特效或维护第二套简化歌词。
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

const musicStore = useMusicStore()
const { wordIndex, effects, emphasizedWords, settings } = storeToRefs(musicStore)

const countLabel = computed(() => {
	const total = props.lines.length
	if (!total)
		return '0 / 0'
	const current = Math.max(0, Math.min(props.activeIndex + 1, total))
	return `${current} / ${total}`
})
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

	<div v-if="lines.length" class="pl-body">
		<BlogMusicLyrics
			class="pl-lyrics"
			compact
			:lines="lines"
			:effects="effects"
			:active-index="activeIndex"
			:word-index="wordIndex"
			:effects-enabled="settings.effects"
			:translate="settings.translate"
			:emphasized="emphasizedWords"
			:anchor="0.5"
			@seek="emit('seek', $event)"
		/>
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
	position: relative;
	padding: 0.7rem 0.72rem 0.35rem;
	font-size: 0.78rem;
	color: var(--c-text-2);
	z-index: 1;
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

.pl-body {
	flex: 1 1 auto;
	position: relative;
	overflow: hidden;
	min-height: 0;
}

.pl-lyrics {
	height: 100%;
}

.pl-empty {
	margin: auto;
	padding: 1rem;
	font-size: 0.82rem;
	line-height: 1.6;
	text-align: center;
	color: var(--c-text-3);
}
</style>
