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
	id: number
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
		.map((entry, index) => ({
			id: index,
			date: entry.date,
			value: { body: { type: 'minimark' as const, value: entry.children } },
		}))
})

// ---------- 瀑布流：按容器宽度决定列数，并按实际高度把每条分配到最短列 ----------

/** 最小列宽 20rem、列间距 0.9rem、最多 3 列；主栏窄时自动降到 2 列或 1 列，避免中文/英文被挤得乱换行 */
const MASONRY_MIN_COL_REM = 20
const MASONRY_GAP_REM = 0.9
const MASONRY_MAX_COLUMNS = 3

const masonryEl = useTemplateRef<HTMLDivElement>('masonryEl')
const layoutReady = ref(false)
const columnCount = ref(1)
/** SSR / 水合阶段全部卡片放在同一列容器里（CSS 回退为多列），挂载后再切成真实瀑布流 */
const columns = ref<SpeakEntry[][]>([speaks.value])

let masonryObserver: ResizeObserver | undefined
let relayoutTimer: ReturnType<typeof setTimeout> | undefined
let lastMasonryWidth = 0

function getMasonryMetrics(el: HTMLElement) {
	const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
	const gap = Number.parseFloat(getComputedStyle(el).columnGap) || rootFont * MASONRY_GAP_REM
	return {
		gap,
		minWidth: rootFont * MASONRY_MIN_COL_REM,
	}
}

function getMasonryColumnCount(width: number, gap: number, minWidth: number, itemCount: number) {
	if (width <= 0 || itemCount <= 0)
		return 1
	const fit = Math.floor((width + gap) / (minWidth + gap))
	return Math.max(1, Math.min(MASONRY_MAX_COLUMNS, fit, itemCount))
}

/** 首次挂载时的临时均匀分配；随后会按实测高度重新分配 */
function splitEvenly(items: SpeakEntry[], count: number) {
	return Array.from({ length: count }, (_, columnIndex) => items.filter((_, index) => index % count === columnIndex))
}

function distributeByHeight(items: SpeakEntry[], heights: Map<number, number>, count: number, gap: number) {
	const buckets = Array.from({ length: count }, () => ({ items: [] as SpeakEntry[], height: 0 }))
	for (const item of items) {
		let target = 0
		for (let i = 1; i < buckets.length; i++) {
			if ((buckets[i]?.height ?? 0) < (buckets[target]?.height ?? 0))
				target = i
		}
		const bucket = buckets[target]!
		bucket.items.push(item)
		bucket.height += (heights.get(item.id) ?? 0) + gap
	}
	return buckets.map(bucket => bucket.items)
}

function isSameColumns(a: SpeakEntry[][], b: SpeakEntry[][]) {
	return a.length === b.length && a.every((column, columnIndex) => {
		const other = b[columnIndex]
		return !!other && column.length === other.length && column.every((item, itemIndex) => item.id === other[itemIndex]?.id)
	})
}

async function relayoutMasonry() {
	const el = masonryEl.value
	if (!el || !layoutReady.value)
		return
	const width = el.clientWidth
	if (width <= 0)
		return

	const { gap, minWidth } = getMasonryMetrics(el)
	const count = getMasonryColumnCount(width, gap, minWidth, speaks.value.length)
	const heights = new Map<number, number>()
	for (const card of el.querySelectorAll<HTMLElement>('.speak-card')) {
		const id = Number(card.dataset.speak)
		if (Number.isFinite(id))
			heights.set(id, card.getBoundingClientRect().height)
	}
	const next = distributeByHeight(speaks.value, heights, count, gap)
	if (columnCount.value === count && isSameColumns(columns.value, next))
		return
	columnCount.value = count
	columns.value = next
	await nextTick()
}

function scheduleRelayout() {
	if (!layoutReady.value)
		return
	clearTimeout(relayoutTimer)
	relayoutTimer = setTimeout(() => {
		relayoutTimer = undefined
		void relayoutMasonry()
	}, 80)
}

onMounted(async () => {
	const el = masonryEl.value
	if (!el)
		return
	const { gap, minWidth } = getMasonryMetrics(el)
	const count = getMasonryColumnCount(el.clientWidth, gap, minWidth, speaks.value.length)
	columnCount.value = count
	columns.value = splitEvenly(speaks.value, count)
	layoutReady.value = true
	await nextTick()
	await relayoutMasonry()

	lastMasonryWidth = Math.round(el.getBoundingClientRect().width)
	masonryObserver = new ResizeObserver(([entry]) => {
		if (!entry)
			return
		const width = Math.round(entry.contentRect.width)
		if (width === lastMasonryWidth)
			return
		lastMasonryWidth = width
		scheduleRelayout()
	})
	masonryObserver.observe(el)
	document.fonts?.ready.then(() => scheduleRelayout())
})

onBeforeUnmount(() => {
	masonryObserver?.disconnect()
	clearTimeout(relayoutTimer)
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

	<div
		v-else
		ref="masonryEl"
		class="speaks-masonry"
		:class="{ 'is-ready': layoutReady }"
		@load.capture="scheduleRelayout"
		@error.capture="scheduleRelayout"
	>
		<div v-for="(column, columnIndex) in columns" :key="columnIndex" class="speak-column">
			<article
				v-for="speak in column"
				:key="speak.id"
				class="speak-card card"
				:data-speak="speak.id"
			>
				<div class="card-main">
					<ContentRenderer class="speak-body article" :value="speak.value" />
				</div>

				<footer class="card-foot">
					<UtilDate class="speak-time" :date="speak.date" format="date" />
				</footer>
			</article>
		</div>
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
	column-gap: 0.9rem;

	// 回退布局（SSR / 未挂载）：卡片放在一个 display:contents 的列容器中，按列宽自适应分栏
	column-width: 20rem;
	padding: 0.4rem 0 1.5rem;

	// 挂载后切成按实测高度分配到最短列的真实瀑布流
	&.is-ready {
		display: flex;
		align-items: flex-start;
		gap: 0.9rem;
		columns: auto auto;
	}
}

.speak-column {
	display: contents;
}

.speaks-masonry.is-ready .speak-column {
	display: flex;
	flex: 1 1 0;
	flex-direction: column;
	gap: 0.9rem;
	min-width: 0;
}

.speaks-masonry.is-ready .speak-card {
	margin-bottom: 0;
}

.speak-card {
	display: block;
	position: relative;
	width: 100%;
	margin-bottom: 0.9rem;
	padding: 0.9em 1em 0.75em;
	border: 1px solid var(--c-border);
	border-radius: 0.9rem;

	// 只过渡需要的属性，覆盖全局 .card 的 transition: all（悬停不再向上位移）
	transition:
		box-shadow 0.34s ease,
		border-color 0.34s ease;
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
