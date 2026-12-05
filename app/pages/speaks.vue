<script setup lang="ts">
const appConfig = useAppConfig()
useSeoMeta({
	title: '碎碎念',
	description: `${appConfig.title}的碎碎念，随手记录零碎的想法与思考。`,
})

const layoutStore = useLayoutStore()
layoutStore.setAside(['blog-greeting', 'blog-stats', 'blog-log'])

// 碎碎念使用单一文件 content/speaks.md，每个条目以「## 日期」开头，正文位于标题之下
const { data: speakDoc } = await useAsyncData(
	'content:/speaks',
	() => queryCollection('content').path('/speaks').first(),
)

/** MiniMark 节点：`[tag, props, ...children]`，文本节点为字符串 */
type MinimarkNode = string | [string, Record<string, unknown>, ...unknown[]]

interface SpeakEntry {
	date: string
	value: { body: { type: 'minimark', value: MinimarkNode[] } }
}

/** 提取节点内的纯文本 */
function nodeText(node: unknown): string {
	if (typeof node === 'string')
		return node
	if (Array.isArray(node))
		return node.slice(2).map(nodeText).join('')
	return ''
}

const speaks = computed<SpeakEntry[]>(() => {
	const body = speakDoc.value?.body as { type?: string, value?: MinimarkNode[] } | undefined
	const nodes = body?.type === 'minimark' && Array.isArray(body.value) ? body.value : []
	const list: { date: string, children: MinimarkNode[] }[] = []
	let current: { date: string, children: MinimarkNode[] } | null = null

	for (const node of nodes) {
		// 以「## 日期」二级标题作为每一条碎碎念的分隔
		if (Array.isArray(node) && node[0] === 'h2') {
			current = { date: nodeText(node).trim(), children: [] }
			list.push(current)
		}
		else if (current) {
			current.children.push(node)
		}
	}

	return list
		.filter(entry => entry.children.length)
		.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
		.map(entry => ({
			date: entry.date,
			value: { body: { type: 'minimark' as const, value: entry.children } },
		}))
})
</script>

<template>
<div class="mobile-only">
	<BlogHeader to="/" suffix="碎碎念" tag="h1" />
</div>

<section class="speaks-page">
	<header class="page-head text-creative">
		<h2>
			<Icon name="tabler:message-2" />
			碎碎念
		</h2>
		<p class="page-desc">
			一些零碎的想法与思考，随手记在这里，不含入订阅源。
		</p>
	</header>

	<p v-if="!speaks.length" class="hint">
		还没有碎碎念，敬请期待。
	</p>

	<div v-else class="speaks-masonry">
		<article v-for="(speak, index) in speaks" :key="index" class="speak-card card">
			<div class="card-main">
				<ContentRenderer class="speak-body article" :value="speak.value" />
			</div>

			<footer class="card-foot">
				<UtilDate class="speak-time" :date="speak.date" format="date" />
			</footer>
		</article>
	</div>

	<PostComment />
</section>
</template>

<style lang="scss" scoped>
.speaks-page {
	margin: clamp(0.5rem, 1.6vw, 1rem);
}

.page-head {
	padding: 0.5em;

	h2 {
		display: flex;
		align-items: center;
		gap: 0.4em;
		margin-bottom: 0.3em;
		font-size: 1.5em;

		.iconify {
			color: var(--c-primary);
		}
	}

	.page-desc {
		font-size: 0.85em;
		color: var(--c-text-2);
	}
}

.hint {
	padding: 2em 0;
	text-align: center;
	color: var(--c-text-3);
}

.speaks-masonry {
	column-count: 3;
	column-gap: 0.9rem;
	padding: 0.4rem 0 1.5rem;

	@media (max-width: $breakpoint-mobile) {
		column-count: 2;
	}

	@media (max-width: $breakpoint-phone) {
		column-count: 1;
	}
}

.speak-card {
	display: inline-block;
	position: relative;
	width: 100%;
	margin-bottom: 0.9rem;
	padding: 0.9em 1em 0.75em;
	border: 1px solid var(--c-border);
	border-radius: 0.9rem;

	// 只过渡需要的属性，覆盖全局 .card 的 transition: all
	transition:
		transform 0.34s cubic-bezier(0.22, 1, 0.36, 1),
		box-shadow 0.34s ease,
		border-color 0.34s ease;
	will-change: transform;
	break-inside: avoid;

	// 悬停时卡片上沿亮起一条渐变光，代替生硬的位移
	&::before {
		content: "";
		position: absolute;
		opacity: 0;
		inset: 0 12% auto;
		height: 1px;
		border-radius: 1px;
		background: linear-gradient(90deg, transparent, var(--c-primary), transparent);
		transition: opacity 0.34s ease;
		pointer-events: none;
	}

	@media (hover: hover) {
		&:hover {
			border-color: var(--c-primary-soft);
			box-shadow: var(--box-shadow-1), var(--box-shadow-3);
			transform: translateY(-4px);

			&::before {
				opacity: 0.6;
			}
		}
	}

	.card-main {
		// 卡片内复用文章排版：去掉 .article 自带的外边距与段间距，
		// 让文字与卡片上下的距离只由 padding 决定
		:deep(.article) {
			margin: 0;
			font-size: 0.94em;
			line-height: 1.68;

			> * {
				margin: 0;
			}

			> * + * {
				margin-top: 0.55em;
			}

			:where(p, ul, ol, blockquote, figure) {
				margin: 0;
			}

			:where(ul, ol) {
				padding-inline-start: 1.3em;
			}

			img {
				margin: 0.4em auto;
			}
		}
	}

	.card-foot {
		display: flex;
		justify-content: flex-end;
		margin-top: 0.55em;
		padding-top: 0.5em;
		border-top: 1px solid var(--c-border);

		.speak-time {
			font-size: 0.74em;
			font-variant-numeric: tabular-nums;
			letter-spacing: 0.02em;
			color: var(--c-text-3);
		}
	}
}
</style>
