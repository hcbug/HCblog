<script setup lang="ts">
/**
 * 播放列表抽屉：桌面从右侧滑出，移动端从底部升起。
 * 直接读共享歌单，点歌走 store.playAt，不掺杂播放器逻辑。
 */
const props = defineProps<{
	open: boolean
}>()

const emit = defineEmits<{
	close: []
}>()

const store = useMusicStore()
const { songs, playing, status } = storeToRefs(store)

/** 搜索：歌名 / 别名 / 歌手 / 歌曲 id / 序号 */
const libraryTab = ref('all')
const query = ref('')
const sleepMinutes = ref(0)
function setSleep(event: Event) {
	sleepMinutes.value = Number((event.target as HTMLSelectElement).value)
	store.setSleepTimer(sleepMinutes.value)
}
watch(() => store.sleepDeadline, (deadline) => {
	if (!deadline)
		sleepMinutes.value = 0
})
const filteredSongs = computed(() => {
	const keyword = query.value.trim().toLowerCase()
	const source = libraryTab.value === 'favorites' ? store.favorites : libraryTab.value === 'recent' ? store.recentSongs : songs.value
	const rows = source.map(song => ({ song, index: songs.value.findIndex(x => x.id === song.id) }))
	if (!keyword)
		return rows
	return rows.filter(({ song, index }) =>
		song.name.toLowerCase().includes(keyword)
		|| (song.alias ?? '').toLowerCase().includes(keyword)
		|| (song.album ?? '').toLowerCase().includes(keyword)
		|| song.artist.toLowerCase().includes(keyword)
		|| song.id.includes(keyword)
		|| String(index + 1) === keyword,
	)
})

const closeBtn = useTemplateRef<HTMLButtonElement>('closeBtn')
const listEl = useTemplateRef<HTMLDivElement>('playlistBody')
const reducedMotion = usePreferredReducedMotion()
let lastFocused: HTMLElement | null = null

// 上一首 / 下一首：把新的当前曲平滑滚到列表中间（高亮另有进入动画）
watch([() => store.currentSong?.id, libraryTab, query, () => props.open], async () => {
	if (!props.open) {
		return
	}
	await nextTick()
	const el = listEl.value
	const row = el?.querySelector<HTMLElement>('.song-item[aria-current="true"]')
	if (el && row) {
		el.scrollTo({
			top: Math.max(0, row.offsetTop - (el.clientHeight - row.offsetHeight) / 2),
			behavior: reducedMotion.value === 'reduce' ? 'auto' : 'smooth',
		})
	}
}, { flush: 'post' })

watch(() => props.open, async (open) => {
	if (open) {
		lastFocused = document.activeElement as HTMLElement | null
		await nextTick()
		closeBtn.value?.focus()
	}
	else {
		query.value = ''
		if (lastFocused?.isConnected)
			lastFocused.focus()
		lastFocused = null
	}
})

useEventListener('keydown', (e) => {
	if (e.key === 'Tab' && props.open) {
		const panel = closeBtn.value?.closest('aside')
		const nodes = panel?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, summary, a[href]')
		if (nodes?.length) {
			const first = nodes[0]!
			const last = nodes[nodes.length - 1]!
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault()
				last.focus()
			}
			else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault()
				first.focus()
			}
		}
	}
	if (e.key === 'Escape' && props.open) {
		e.stopPropagation()
		emit('close')
	}
})

function pickSong(id: string) {
	void store.playSongById(id)
	emit('close')
}
</script>

<template>
<Transition name="playlist-mask">
	<div v-if="open" class="playlist-mask" @click="emit('close')" />
</Transition>

<Transition name="playlist-panel">
	<aside v-if="open" class="playlist-panel" role="dialog" aria-modal="true" aria-label="播放列表">
		<span class="panel-grab" aria-hidden="true" />

		<header class="playlist-head">
			<p class="head-brand" aria-hidden="true">
				<Icon name="tabler:playlist" />
				<span class="head-title">播放列表</span>
				<span v-if="songs.length" class="head-count">{{ songs.length }}</span>
			</p>
			<button ref="closeBtn" type="button" class="head-close" title="关闭播放列表" aria-label="关闭播放列表" @click="emit('close')">
				<Icon name="tabler:x" />
			</button>
		</header>

		<BlogMusicLibraryTools />
		<small class="library-note">收藏与最近播放仅保存在当前浏览器</small>
		<nav class="library-tabs" aria-label="音乐资料库">
			<button v-for="tab in [{ id: 'all', label: '全部歌曲' }, { id: 'favorites', label: '我的收藏' }, { id: 'recent', label: '最近播放' }]" :key="tab.id" type="button" :aria-pressed="libraryTab === tab.id" @click="libraryTab = tab.id">
				{{ tab.label }}
			</button>
			<button v-if="libraryTab === 'recent'" type="button" @click="store.clearRecentSongs">
				清空
			</button>
		</nav>
		<label class="playlist-search">
			<Icon name="tabler:search" aria-hidden="true" />
			<input
				v-model="query"
				type="search"
				placeholder="搜索歌名、译名、歌手、专辑或 id"
				aria-label="搜索歌曲"
				@keydown.escape.stop="query = ''"
			>
		</label>

		<div class="sleep-controls">
			<label>睡眠定时
				<select aria-label="睡眠定时" :value="sleepMinutes" @change="setSleep">
					<option :value="0">关闭</option>
					<option v-for="minutes in [15, 30, 45, 60, 90]" :key="minutes" :value="minutes">{{ minutes }} 分钟</option>
				</select>
			</label>
			<small v-if="store.sleepDeadline">到 {{ new Date(store.sleepDeadline).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }} 暂停</small>
		</div>
		<div v-if="songs.length || libraryTab !== 'all'" ref="playlistBody" class="playlist-body scrollbar-hidden">
			<button
				v-for="row in filteredSongs"
				:key="row.song.id"
				type="button"
				class="song-item"
				:class="{ current: row.song.id === store.currentSong?.id }"
				:aria-current="row.song.id === store.currentSong?.id ? 'true' : undefined"
				@click="pickSong(row.song.id)"
			>
				<span class="song-index" aria-hidden="true">
					<span v-if="row.song.id === store.currentSong?.id && playing" class="song-eq"><i /><i /><i /></span>
					<span v-else>{{ row.index >= 0 ? row.index + 1 : '♪' }}</span>
				</span>
				<span class="song-cover" aria-hidden="true">
					<img v-if="row.song.pic" :src="row.song.pic" alt="" loading="lazy" referrerpolicy="no-referrer">
					<Icon v-else name="tabler:music" />
				</span>
				<span class="song-meta">
					<span class="song-name">{{ row.song.name }}</span>
					<span class="song-artist">{{ row.song.artist }}</span>
				</span>
				<Icon v-if="row.song.id === store.currentSong?.id" class="song-mark" name="tabler:disc" />
			</button>

			<p v-if="!filteredSongs.length" class="search-empty">
				{{ libraryTab === 'favorites' ? '还没有收藏歌曲，点击上方收藏按钮即可加入' : libraryTab === 'recent' ? '暂无播放记录' : '没有匹配的歌曲' }}
			</p>
		</div>

		<div v-else-if="status === 'loading'" class="playlist-empty">
			<p>歌单加载中…</p>
		</div>

		<div v-else class="playlist-empty">
			<p>{{ status === 'error' ? '歌单暂时没有加载出来' : '歌单还是空的' }}</p>
			<button type="button" class="retry-btn" @click="store.loadPlaylist(true)">
				重试
			</button>
		</div>
	</aside>
</Transition>
</template>

<style lang="scss" scoped>
.library-note {
	padding: 0 1rem;
	font-size: 0.7rem;
	color: #AAA;
}

.library-tabs {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	padding: 0.5rem 1rem;
	color: #DDD;

	button {
		padding: 0.35rem;
		border-radius: 0.4rem;
	}
	[aria-pressed="true"] { background: #FFFFFF20; }
}

.sleep-controls {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	padding: 0.75rem 1rem;
	color: #DDD;

	select {
		margin-inline-start: 0.5rem;
		padding: 0.3rem;
		border-radius: 0.4rem;
		background: #252735;
		color: #EEE;
	}
}

.playlist-mask {
	position: fixed;
	inset: 0;
	background: rgb(4 6 14 / 55%);
	backdrop-filter: blur(0.3rem);
	z-index: 40;
}

.playlist-panel {
	display: flex;
	flex-direction: column;
	position: fixed;
	inset-block: 0;
	inset-inline-end: 0;
	width: min(24rem, 92vw);
	max-height: 100%;
	border-inline-start: 1px solid rgb(255 255 255 / 10%);
	box-shadow: -1.5rem 0 3.5rem rgb(2 4 10 / 48%);
	background: rgb(17 19 27 / 98%);
	z-index: 41;
}

.panel-grab {
	display: none;
}

.playlist-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.8rem;
	padding: 1.1rem 1.1rem 0.8rem;
}

.head-brand {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	font-size: 0.88rem;
	font-weight: 600;
	color: var(--stage-ink, #F7F8FF);

	.iconify {
		font-size: 1.2rem;
		color: var(--stage-accent, #A8C0FF);
	}
}

.head-count {
	padding: 0.12em 0.55em;
	border-radius: 1em;
	background: rgb(255 255 255 / 9%);
	font-size: 0.68rem;
	font-weight: 500;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.playlist-search {
	display: flex;
	flex-shrink: 0;
	align-items: center;
	gap: 0.45rem;
	margin: 0 0.9rem 0.45rem;
	padding: 0.42rem 0.7rem;
	border: 1px solid rgb(255 255 255 / 9%);
	border-radius: 0.7rem;
	background: rgb(255 255 255 / 6%);
	color: var(--stage-ink-3);

	.iconify {
		flex-shrink: 0;
		font-size: 0.95rem;
	}

	input {
		width: 100%;
		border: 0;
		outline: none;
		background: transparent;
		font-size: 0.8rem;
		color: var(--stage-ink, #F7F8FF);

		&::placeholder {
			color: var(--stage-ink-3, rgb(205 210 238 / 46%));
		}

		&::-webkit-search-cancel-button {
			display: none;
		}
	}

	&:focus-within {
		border-color: rgb(168 192 255 / 48%);
	}
}

.search-empty {
	padding: 1.6rem 0;
	font-size: 0.78rem;
	text-align: center;
	color: var(--stage-ink-3);
}

.head-close {
	display: grid;
	place-items: center;
	width: 2.1rem;
	height: 2.1rem;
	border-radius: 50%;
	background: rgb(255 255 255 / 7%);
	font-size: 1.05rem;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: background-color 0.2s, color 0.2s;

	&:hover {
		background: rgb(255 255 255 / 14%);
		color: var(--stage-ink, #F7F8FF);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
}

.playlist-body {
	flex: 1;
	overflow-y: auto;
	min-height: 0;
	padding: 0.2rem 0.6rem calc(0.9rem + env(safe-area-inset-bottom));
	overscroll-behavior: contain;
}

.song-item {
	display: flex;
	align-items: center;
	gap: 0.7rem;
	width: 100%;
	padding: 0.45rem 0.55rem;
	border-radius: 0.8rem;
	text-align: start;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: color 0.1s;

	&:hover {
		background: rgb(255 255 255 / 8%);
		color: var(--stage-ink, #F7F8FF);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: -2px;
	}

	&.current {
		background: rgb(168 192 255 / 14%);
		color: var(--stage-ink, #F7F8FF);
		animation: stage-song-active 0.45s cubic-bezier(0.22, 1, 0.36, 1);

		.song-name {
			color: var(--stage-accent, #A8C0FF);
		}
	}
}

@keyframes stage-song-active {
	0% {
		background: rgb(168 192 255 / 0%);
		transform: translateY(0.25rem);
	}

	100% {
		background: rgb(168 192 255 / 14%);
		transform: none;
	}
}

.song-index {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 1.5rem;
	font-size: 0.72rem;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
	font-variant-numeric: tabular-nums;
}

.song-eq {
	display: flex;
	align-items: flex-end;
	gap: 0.12rem;
	height: 0.8rem;

	i {
		width: 0.14rem;
		border-radius: 1rem;
		background: var(--stage-accent, #A8C0FF);
		animation: eq-bounce 0.9s ease-in-out infinite;

		&:nth-child(1) {
			height: 55%;
		}

		&:nth-child(2) {
			height: 100%;
			animation-delay: 0.18s;
		}

		&:nth-child(3) {
			height: 70%;
			animation-delay: 0.36s;
		}
	}
}

.song-cover {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	overflow: hidden;
	width: 2.35rem;
	height: 2.35rem;
	border-radius: 0.55rem;
	background: rgb(255 255 255 / 8%);
	font-size: 1.05rem;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
}

.song-meta {
	display: flex;
	flex: 1;
	flex-direction: column;
	gap: 0.12rem;
	min-width: 0;
}

.song-name {
	overflow: hidden;
	font-size: 0.86rem;
	font-weight: 500;
	line-height: 1.35;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink, #F7F8FF);
}

.song-artist {
	overflow: hidden;
	font-size: 0.72rem;
	line-height: 1.35;
	white-space: nowrap;
	text-overflow: ellipsis;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.song-mark {
	flex-shrink: 0;
	font-size: 1rem;
	color: var(--stage-accent, #A8C0FF);
	animation: disc-spin 6s linear infinite;
}

.playlist-empty {
	display: flex;
	flex: 1;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.9rem;
	padding: 2rem;
	font-size: 0.86rem;
	text-align: center;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.retry-btn {
	padding: 0.5em 1.3em;
	border: 1px solid rgb(255 255 255 / 16%);
	border-radius: 2em;
	background: rgb(255 255 255 / 8%);
	font-size: 0.8rem;
	color: var(--stage-ink, #F7F8FF);
	transition: background-color 0.2s;

	&:hover {
		background: rgb(255 255 255 / 16%);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
}

.playlist-mask-enter-active,
.playlist-mask-leave-active {
	transition: opacity 0.3s ease;
}

.playlist-mask-enter-from,
.playlist-mask-leave-to {
	opacity: 0;
}

.playlist-panel-enter-active,
.playlist-panel-leave-active {
	transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1);
}

.playlist-panel-enter-from,
.playlist-panel-leave-to {
	transform: translateX(100%);
}

@keyframes eq-bounce {
	0%, 100% {
		transform: scaleY(0.4);
	}

	50% {
		transform: scaleY(1);
	}
}

@keyframes disc-spin {
	to {
		transform: rotate(360deg);
	}
}

@media (max-width: $breakpoint-mobile) {
	.playlist-panel {
		inset-block: auto 0;
		inset-inline: 0;
		width: 100%;
		max-height: 72svh;
		border-inline-start: none;
		border-top: 1px solid rgb(255 255 255 / 10%);
		border-radius: 1.2rem 1.2rem 0 0;
		box-shadow: 0 -1.5rem 3rem rgb(2 4 10 / 48%);
	}

	.panel-grab {
		display: block;
		flex-shrink: 0;
		width: 2.6rem;
		height: 0.28rem;
		margin: 0.6rem auto 0;
		border-radius: 1rem;
		background: rgb(255 255 255 / 22%);
	}

	.playlist-head {
		padding-top: 0.7rem;
	}

	.playlist-panel-enter-from,
	.playlist-panel-leave-to {
		transform: translateY(100%);
	}
}

@media (prefers-reduced-motion: reduce) {
	.song-eq i,
	.song-mark {
		animation: none;
	}

	.song-item.current {
		animation: none;
	}

	.playlist-panel-enter-active,
	.playlist-panel-leave-active {
		transition: opacity 0.2s;
	}

	.playlist-panel-enter-from,
	.playlist-panel-leave-to {
		transform: none;
	}
}
</style>
