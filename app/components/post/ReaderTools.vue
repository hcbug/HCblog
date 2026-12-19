<script setup lang="ts">
const props = defineProps<{ path: string, title?: string }>()
const reading = useReadingStore()
const toast = useToast()
const { copy } = useClipboard({ legacy: true })
const fontSize = ref(18)
const focus = ref(false)
const resume = ref(0)
const bookmarked = computed(() => reading.bookmarks.includes(props.path))
let timer: ReturnType<typeof setTimeout> | undefined
function record() {
	const height = document.documentElement.scrollHeight - window.innerHeight
	reading.record(props.path, props.title || '未命名文章', height > 0 ? window.scrollY / height : 0)
}
function queueRecord() {
	if (timer)
		clearTimeout(timer)
	timer = setTimeout(record, 500)
}
function continueReading() {
	window.scrollTo({ top: resume.value * (document.documentElement.scrollHeight - window.innerHeight), behavior: 'smooth' })
	resume.value = 0
}
async function share() {
	try {
		await copy(window.location.href)
		toast.show('文章链接已复制')
	}
	catch { toast.show('复制失败，请复制地址栏链接') }
}
watch(fontSize, value => document.documentElement.style.setProperty('--reader-font-size', `${value}px`))
watch(focus, value => document.documentElement.classList.toggle('reader-focus', value))
onMounted(() => {
	reading.init()
	resume.value = reading.history.find(x => x.path === props.path)?.progress || 0
})
useEventListener('scroll', queueRecord, { passive: true })
useEventListener('pagehide', record)
useEventListener('keydown', (event) => {
	if (event.key === 'Escape')
		focus.value = false
})
onBeforeUnmount(() => {
	if (timer)
		clearTimeout(timer)
	record()
	document.documentElement.classList.remove('reader-focus')
	document.documentElement.style.removeProperty('--reader-font-size')
})
</script>

<template>
<nav class="reader-tools" aria-label="阅读工具">
	<button type="button" :aria-pressed="bookmarked" @click="reading.toggle(path)">
		{{ bookmarked ? '已收藏' : '收藏文章' }}
	</button>
	<button type="button" @click="share">
		复制链接
	</button>
	<button type="button" :aria-pressed="focus" @click="focus = !focus">
		{{ focus ? '退出专注' : '专注阅读' }}
	</button>
	<label>字号 <select v-model="fontSize" aria-label="文章字号"><option v-for="size in [16, 18, 20, 22]" :key="size" :value="size">{{ size }}</option></select></label>
	<button v-if="resume > 0.05 && resume < 0.95" type="button" @click="continueReading">
		继续上次阅读 · {{ Math.round(resume * 100) }}%
	</button>
</nav>
</template>

<style lang="scss" scoped>
.reader-tools {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.6rem;
	margin: 1rem;

	button, label {
		padding: 0.45rem 0.75rem;
		border: 1px solid var(--c-border);
		border-radius: 0.6rem;
		background: var(--c-bg-2);
		color: var(--c-text-1);
	}
	button[aria-pressed="true"] { color: var(--c-primary); }
}
:global(.article) { font-size: var(--reader-font-size, 18px); }
:global(html.reader-focus #blog-aside), :global(html.reader-focus #blog-sidebar) { display: none; }

@media (prefers-reduced-motion: reduce) {
	:global(.article-card) {
		transform: none;
		animation: none;
	}
}
</style>
