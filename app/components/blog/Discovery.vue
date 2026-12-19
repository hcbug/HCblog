<script setup lang="ts">
import type { ArticleProps } from '~/types/article'

const props = defineProps<{ articles: ArticleProps[] }>()
const reading = useReadingStore()
const router = useRouter()
const tab = ref('recent')
const query = ref('')
const tag = ref('')
const tags = computed(() => [...new Set(props.articles.flatMap(x => x.tags || []))].slice(0, 16))
const results = computed(() => {
	const keyword = query.value.trim().toLocaleLowerCase()
	let rows = props.articles.filter(x => (!tag.value || x.tags?.includes(tag.value)) && (!keyword || `${x.title} ${x.description} ${x.tags?.join(' ')}`.toLocaleLowerCase().includes(keyword)))
	if (tab.value === 'saved')
		rows = rows.filter(x => reading.bookmarks.includes(x.path))
	if (tab.value === 'history')
		return reading.history.map(x => rows.find(a => a.path === x.path)).filter((x): x is ArticleProps => !!x).slice(0, 6)
	return [...rows].sort((a, b) => String(b.updated || b.date).localeCompare(String(a.updated || a.date))).slice(0, 6)
})
function random() {
	const rows = props.articles.filter(x => !x.locked)
	const item = rows[Math.floor(Math.random() * rows.length)]
	if (item)
		router.push(item.path)
}
onMounted(() => reading.init())
</script>

<template>
<section class="discovery card" aria-label="发现文章">
	<header>
		<h2>在这里，慢慢逛</h2><div>
			<NuxtLink to="/music">
				听音乐
			</NuxtLink><NuxtLink to="/speaks">
				碎碎念
			</NuxtLink><NuxtLink to="/fcircle">
				朋友圈
			</NuxtLink><a href="/atom.xml">订阅 RSS</a><button type="button" @click="random">
				随便看看
			</button>
		</div>
	</header>
	<input v-model="query" type="search" placeholder="搜索标题、摘要与标签" aria-label="筛选发现文章">
	<div class="discovery-tabs">
		<button v-for="item in [{ id: 'recent', title: '最近更新' }, { id: 'saved', title: '我的收藏' }, { id: 'history', title: '阅读足迹' }]" :key="item.id" type="button" :aria-pressed="tab === item.id" @click="tab = item.id">
			{{ item.title }}
		</button><button v-if="tab === 'history'" type="button" @click="reading.clear">
			清空足迹
		</button>
	</div>
	<div class="discovery-tags">
		<button type="button" :aria-pressed="!tag" @click="tag = ''">
			全部
		</button><button v-for="name in tags" :key="name" type="button" :aria-pressed="tag === name" @click="tag = tag === name ? '' : name">
			#{{ name }}
		</button>
	</div>
	<ul>
		<li v-for="item in results" :key="item.path">
			<NuxtLink :to="item.path">
				<strong>{{ item.title }}</strong><p>{{ item.description }}</p><small>{{ (item.updated || item.date)?.slice(0, 10) }} · {{ Math.max(1, Math.ceil(item.readingTime?.minutes || 1)) }} 分钟阅读</small>
			</NuxtLink>
		</li>
	</ul>
	<p v-if="!results.length">
		{{ tab === 'saved' ? '还没有收藏文章，阅读时点击「收藏文章」即可加入。' : tab === 'history' ? '阅读文章后，这里会留下足迹。' : '没有找到匹配的文章，试试其他关键词。' }}
	</p>
	<small v-if="tab !== 'recent'">收藏与足迹仅保存在当前浏览器。</small>
</section>
</template>

<style lang="scss" scoped>
.discovery {
	margin: 1rem;
	padding: 1.2rem;
	border-radius: 1rem;

	header > div, .discovery-tabs, .discovery-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 0.65rem;
		margin-block: 0.8rem;
	}

	h2 {
		margin: 0;
		font-size: 1.35rem;
	}

	input {
		width: 100%;
		padding: 0.7rem;
		border: 1px solid var(--c-border);
		border-radius: 0.6rem;
		box-sizing: border-box;
		background: var(--c-bg-2);
		color: var(--c-text-1);
	}

	button {
		padding: 0.25rem 0.5rem;
		border-radius: 0.4rem;
	}

	[aria-pressed="true"] {
		background: var(--c-primary-soft);
		color: var(--c-primary);
	}

	ul {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
		gap: 1rem;
		padding: 0;
		list-style: none;
	}

	li {
		padding: 0.8rem;
		border: 1px solid var(--c-border);
		border-radius: 0.7rem;
	}

	p {
		display: -webkit-box;
		overflow: hidden;
		opacity: 0.8;
		font-size: 0.9rem;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	small { opacity: 0.65; }
}
</style>
