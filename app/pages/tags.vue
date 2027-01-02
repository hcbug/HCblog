<script setup lang="ts">
const appConfig = useAppConfig()
useSeoMeta({
	title: '标签',
	description: `${appConfig.title}的文章标签合集，点击标签查看对应文章。`,
})

const layoutStore = useLayoutStore()
layoutStore.setAside(['blog-stats', 'blog-log'])

const { data: listRaw } = await useAsyncData('posts:tags', () => getArticleIndexOptions(), { default: () => [] })
const { listSorted, isAscending, sortOrder } = useArticleSort(listRaw, { bindDirectionQuery: 'asc', bindOrderQuery: 'sort' })

const tag = useRouteQuery('tag', undefined)
const route = useRoute()
const router = useRouter()

const tags = computed(() => {
	const count = new Map<string, number>()
	for (const item of listSorted.value) {
		for (const name of item.tags ?? [])
			count.set(name, (count.get(name) ?? 0) + 1)
	}
	return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'))
})

const listFiltered = computed(() => {
	const current = tag.value
	if (!current)
		return []
	return listSorted.value.filter(item => item.tags?.includes(current))
})

const { page, totalPages, listPaged } = usePagination(listFiltered, { bindQuery: 'page' })

watch(tag, () => {
	page.value = 1
})

function selectTag(name?: string) {
	router.push({ query: { ...route.query, tag: name || undefined, page: undefined } })
}
</script>

<template>
<BlogHeader class="mobile-only" to="/" suffix="标签" tag="h1" />

<section class="tags-page">
	<header class="page-head text-creative">
		<h2>全部标签</h2>
		<span class="page-count">{{ tags.length }} 个</span>
	</header>

	<PostOrderToggle
		v-model:is-ascending="isAscending"
		v-model:sort-order="sortOrder"
	/>

	<TransitionGroup tag="div" name="float-in" class="tag-cloud" role="tablist" aria-label="标签筛选">
		<button
			key="__all__"
			class="tag-chip"
			:class="{ active: !tag }"
			role="tab"
			:aria-selected="!tag"
			:style="getFixedDelay(0)"
			@click="selectTag()"
		>
			全部
			<span class="chip-count">{{ listSorted.length }}</span>
		</button>
		<button
			v-for="([name, count], index) in tags"
			:key="name"
			class="tag-chip"
			:class="{ active: tag === name }"
			role="tab"
			:aria-selected="tag === name"
			:style="getFixedDelay((index + 1) * 0.03)"
			@click="selectTag(name)"
		>
			{{ name }}
			<span class="chip-count">{{ count }}</span>
		</button>
	</TransitionGroup>

	<template v-if="tag">
		<h3 class="filter-title">
			<Icon name="tabler:tags" />
			标签「{{ tag }}」下的 {{ listFiltered.length }} 篇文章
		</h3>

		<TransitionGroup tag="menu" class="proper-height post-list" name="float-in">
			<PostArticle
				v-for="article, index in listPaged"
				:key="article.path"
				v-bind="article"
				:to="article.path"
				:use-updated="sortOrder === 'updated'"
				:style="getFixedDelay(index * 0.05)"
			/>
		</TransitionGroup>

		<ZPagination v-model="page" sticky avoid :total-pages="totalPages" />
	</template>

	<p v-else class="tag-hint">
		<Icon name="tabler:hand-click" />
		点击任意标签查看对应文章
	</p>
</section>
</template>

<style lang="scss" scoped>
.tags-page {
	margin: 1rem;
}

.page-head {
	display: flex;
	align-items: baseline;
	gap: 0.6em;
	padding: 0.5em;

	.page-count {
		font-size: 0.85em;
		color: var(--c-text-3);
	}
}

.tag-cloud {
	display: flex;
	flex-wrap: wrap;
	gap: 0.6em;
	padding: 1em 0.5em;
}

.tag-chip {
	display: inline-flex;
	align-items: center;
	gap: 0.4em;
	padding: 0.35em 0.9em;
	border: 1px solid var(--c-border);
	border-radius: 2em;
	background-color: var(--c-bg-2);
	font: inherit;
	font-size: 0.9em;
	color: var(--c-text-2);
	transition: all 0.2s;
	animation: float-in 0.2s var(--delay, 0s) backwards;
	cursor: pointer;

	.chip-count {
		opacity: 0.7;
		font-size: 0.8em;
	}

	&:hover {
		border-color: var(--c-primary);
		color: var(--c-primary);
		transform: translateY(-1px);
	}

	&.active {
		border-color: transparent;
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
	}
}

@media (prefers-reduced-motion: reduce) {
	.tag-chip {
		animation: none;
	}
}

.filter-title {
	display: flex;
	align-items: center;
	gap: 0.4em;
	margin: 0.5em;
	font: inherit;
	font-size: 0.95em;
	color: var(--c-text-1);
}

.tag-hint {
	padding: 2em 0;
	text-align: center;
	color: var(--c-text-3);

	.iconify {
		margin-inline-end: 0.4em;
		vertical-align: -0.15em;
	}
}

/* 切换筛选/排序时，离场元素脱离文档流，避免列表跳动 */
.float-in-leave-to {
	position: absolute;
}
</style>
