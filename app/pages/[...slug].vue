<script setup lang="ts">
import type { ContentCollectionItem } from '@nuxt/content'

const route = useRoute()

const layoutStore = useLayoutStore()
layoutStore.setAside(['toc', 'blog-greeting'])

const { savedHash, unlockByHash } = useArticleUnlock(() => route.path)

// 文章查询：
// - 锁定文章：仅返回元数据（不含正文与密码），避免正文进入 SSR 载荷被直接查看
// - 未锁定文章：直接返回全文
const { data: post } = await useAsyncData(`content:${route.path}`, async () => {
	const locked = await queryCollection('content').path(route.path).select('locked').first()
	if (locked?.locked) {
		return await queryCollection('content')
			.path(route.path)
			.select('title', 'description', 'date', 'updated', 'published', 'author', 'categories', 'tags', 'type', 'image', 'recommend', 'path', 'readingTime', 'locked', 'pin')
			.first()
	}
	return await queryCollection('content').path(route.path).first()
})

// 解锁状态：锁定且尚未解锁时展示锁界面
const isUnlocked = ref(false)
const isLocked = computed(() => post.value?.locked === true && !isUnlocked.value)

const excerpt = computed(() => post.value?.description || '')

if (post.value) {
	useSeoMeta({
		title: post.value.title,
		ogType: 'article',
		ogImage: post.value.image,
		description: post.value.description,
	})
}
else {
	const event = useRequestEvent()
	event && setResponseStatus(event, 404)
	route.meta.title = '404'
	layoutStore.setAside(['blog-log'])
}

// 侧栏：有 meta.aside 时覆盖默认值（setAside 忽略 undefined，保持默认 toc + greeting）
watchEffect(() => {
	const aside = post.value?.meta?.aside as WidgetName[] | undefined
	if (aside)
		layoutStore.setAside(aside)
})

// 自动解锁：此前在本机输入过密码时静默恢复正文
if (import.meta.client) {
	const saved = savedHash()
	if (saved && post.value?.locked) {
		unlockByHash(saved).then((full) => {
			if (full) {
				post.value = full
				isUnlocked.value = true
			}
		}).catch(() => {})
	}
}

function onUnlocked(full: ContentCollectionItem) {
	post.value = full
	isUnlocked.value = true
}
</script>

<template>
<BlogReadingProgress />
<template v-if="post">
	<PostHeader v-bind="post" />

	<PostLock v-if="isLocked" :path="post.path" @unlocked="onUnlocked" />

	<template v-else>
		<PostReaderTools :key="post.path" :path="post.path" :title="post.title" />
		<PostExcerpt v-if="excerpt" :excerpt />
		<!-- 使用 float-in 动画会导致搜索跳转不准确 -->
		<ContentRenderer
			class="article"
			:class="getPostTypeClassName(post?.type, { prefix: 'md' })"
			:value="post"
			tag="article"
		/>

		<PostFooter v-bind="post" />
		<PostRelated :path="post.path" :tags="post.tags" :categories="post.categories" />
		<PostSurround />
	</template>

	<PostComment />
</template>

<ZError
	v-else
	icon="line-md:document-delete-twotone"
	title="内容为空或页面不存在"
/>
</template>
