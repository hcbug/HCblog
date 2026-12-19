<script setup lang="ts">
const props = defineProps<{ path: string, tags?: string[], categories?: string[] }>()
const { data: articles } = await useAsyncData('posts:related-index', () => getArticleIndexOptions(), { default: () => [] })
const related = computed(() => articles.value.filter(x => x.path !== props.path).map(item => ({ item, score: (item.tags || []).filter(x => props.tags?.includes(x)).length * 3 + (item.categories || []).filter(x => props.categories?.includes(x)).length })).filter(x => x.score > 0).sort((a, b) => b.score - a.score || String(b.item.date).localeCompare(String(a.item.date))).slice(0, 4))
</script>

<template>
<section v-if="related.length" class="related-posts" aria-label="相关文章">
	<h2>接着读点什么</h2>
	<ul>
		<li v-for="{ item } in related" :key="item.path">
			<NuxtLink :to="item.path">
				<strong>{{ item.title }}</strong><p>{{ item.description }}</p><small>{{ item.date?.slice(0, 10) }}</small>
			</NuxtLink>
		</li>
	</ul>
</section>
</template>

<style lang="scss" scoped>
.related-posts {
	margin: 1.5rem 1rem;
	h2 { font-size: 1.2rem; }

	ul {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: 0.8rem;
		padding: 0;
		list-style: none;
	}

	li {
		padding: 1rem;
		border: 1px solid var(--c-border);
		border-radius: 0.8rem;
		background: var(--c-bg-2);
	}

	p {
		display: -webkit-box;
		overflow: hidden;
		opacity: 0.7;
		font-size: 0.9rem;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}
}
</style>
