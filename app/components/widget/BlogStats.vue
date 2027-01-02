<script setup lang="ts">
const appConfig = useAppConfig()
const runtimeConfig = useRuntimeConfig()

// 响应头不正确时，stats.value 可能会是字符串，首次属性访问可能为 undefined
const { data: stats } = useFetch('/api/stats')
// 浏览量、访客数、评论总数是实时数据：挂载后再取，避免首屏水合前后数值不一致
interface SiteStats {
	views?: number
	visitors?: number
	comments?: number | null
}
const siteStats = ref<SiteStats | null>(null)
const liveMetrics = useState<{ views: number, visitors: number } | null>('site-metrics', () => null)
// 实时数据只在挂载后展示：懒加载组件可能晚于插件水合，先渲染占位避免水合不一致
const hydrated = ref(false)

onMounted(async () => {
	hydrated.value = true
	try {
		siteStats.value = await $fetch<SiteStats>('/api/site-stats', { timeout: 8000 })
	}
	catch {}
})

const yearlyTip = computed(() => Object
	.entries(stats.value?.annual || {})
	.reverse()
	.map(([year, item]) => `${year}年：${item.posts}篇，${formatNumber(item.words)}字`)
	.join('\n') || '数据获取失败',
)

const runtimeText = computed(() => timeElapse(appConfig.timeEstablished))
const wordCount = computed(() => formatNumber(stats.value?.total?.words) || '--')
const views = computed(() => hydrated.value ? liveMetrics.value?.views ?? siteStats.value?.views : undefined)
const visitors = computed(() => hydrated.value ? liveMetrics.value?.visitors ?? siteStats.value?.visitors : undefined)
const comments = computed(() => hydrated.value ? siteStats.value?.comments : undefined)

function formatCount(value?: number | null) {
	return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-CN') : '--'
}
</script>

<template>
<BlogWidget class="stats-widget" card title="网站统计">
	<template #title>
		<Icon name="ri:line-chart-line" />
		网站统计
	</template>

	<div class="stats-grid">
		<div class="stats-main">
			<div class="stat" :title="`共 ${formatCount(stats?.total?.posts)} 篇文章`">
				<span class="stat-value">{{ formatCount(stats?.total?.posts) }}</span>
				<span class="stat-label">文章数目</span>
			</div>
			<div class="stat" :title="yearlyTip">
				<span class="stat-value">{{ wordCount }}</span>
				<span class="stat-label">文章字数</span>
			</div>
			<div class="stat" :title="`博客于 ${appConfig.timeEstablished} 上线`">
				<span class="stat-value">{{ runtimeText }}</span>
				<span class="stat-label">运营时长</span>
			</div>
			<div class="stat" title="站点最近一次构建更新时间">
				<span class="stat-value"><UtilDate :date="runtimeConfig.public.buildTime" relative /></span>
				<span class="stat-label">上次更新</span>
			</div>
		</div>

		<div class="stats-sub">
			<div class="stat" :title="`累计浏览量 ${formatCount(views)}`">
				<span class="stat-value">{{ formatCount(views) }}</span>
				<span class="stat-label">总浏览量</span>
			</div>
			<div class="stat" :title="`累计访客数 ${formatCount(visitors)}`">
				<span class="stat-value">{{ formatCount(visitors) }}</span>
				<span class="stat-label">总访客数</span>
			</div>
			<div class="stat" :title="`全站评论总数 ${formatCount(comments)}`">
				<span class="stat-value">{{ formatCount(comments) }}</span>
				<span class="stat-label">评论总数</span>
			</div>
		</div>
	</div>
</BlogWidget>
</template>

<style lang="scss" scoped>
.stats-widget :deep(.widget-body.widget-card) {
	overflow: hidden;
	padding: 0;
}

.stats-grid {
	display: flex;
	flex-direction: column;
}

.stats-main {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));

	.stat {
		border-bottom: 1px solid var(--c-border);
	}

	.stat:nth-child(odd) {
		border-inline-end: 1px solid var(--c-border);
	}

	.stat:nth-last-child(-n + 2) {
		border-bottom: 0;
	}
}

.stats-sub {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	border-top: 1px solid var(--c-border);

	.stat {
		align-items: center;
		padding: 0.62rem 0.3rem 0.58rem;
		text-align: center;
	}

	.stat + .stat {
		border-inline-start: 1px solid var(--c-border);
	}

	.stat-value {
		font-size: 0.94rem;
	}
}

.stat {
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
	min-width: 0;
	padding: 0.72rem 0.85rem 0.66rem;
}

.stat-value {
	overflow: hidden;
	height: 1.55em;
	max-width: 100%;
	font-size: 1.04rem;
	font-weight: 650;
	line-height: 1.55;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--c-text-1);
	font-variant-numeric: tabular-nums;
}

.stat-label {
	font-size: 0.72rem;
	line-height: 1.2;
	white-space: nowrap;
	color: var(--c-text-3);
}
</style>
