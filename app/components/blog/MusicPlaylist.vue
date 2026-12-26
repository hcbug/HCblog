<script setup lang="ts">
/**
 * 播放器面板里的歌单视图：序号 / 歌名 / 歌手 / 正在播放图标，点击直接切歌。
 */
const musicStore = useMusicStore()
const { songs, currentIdx, playing, status } = storeToRefs(musicStore)
const reducedMotion = usePreferredReducedMotion()
const query = ref('')
const list = useTemplateRef<HTMLUListElement>('list')
const rows = computed(() => {
	const key = query.value.trim().toLowerCase()
	return songs.value.map((song, index) => ({ song, index })).filter(({ song }) =>
		!key || [song.name, song.artist, song.album, song.alias].some(value => value?.toLowerCase().includes(key)))
})

function locate(smooth = false) {
	const el = list.value
	const row = el?.querySelector<HTMLElement>('[aria-current="true"]')
	if (el && row) {
		el.scrollTo({
			top: Math.max(0, row.offsetTop - (el.clientHeight - row.offsetHeight) / 2),
			behavior: smooth && reducedMotion.value !== 'reduce' ? 'smooth' : 'auto',
		})
	}
}

let shownIdx = -1
watch([currentIdx, list, query], () => {
	if (query.value) {
		if (list.value)
			list.value.scrollTop = 0
		shownIdx = currentIdx.value
		return
	}
	// 上一首 / 下一首切换时平滑滚到新的当前曲，并播放高亮进入动画
	locate(shownIdx >= 0 && shownIdx !== currentIdx.value)
	shownIdx = currentIdx.value
}, { flush: 'post' })

onMounted(() => {
	nextTick(() => {
		shownIdx = currentIdx.value
		locate(false)
	})
})
</script>

<template>
<div class="music-playlist">
	<div class="queue-heading">
		<strong><Icon name="tabler:playlist" /> 播放列表</strong>
		<span>{{ query ? `${rows.length} / ` : '' }}{{ songs.length }} 首</span>
	</div>
	<label class="queue-search">
		<Icon name="tabler:search" />
		<input v-model="query" type="search" placeholder="搜索歌名 / 歌手" aria-label="搜索歌单" @keydown.esc.stop="query = ''">
	</label>
	<div v-if="status === 'loading' && !songs.length" class="list-state">
		<Icon class="spinner" name="tabler:loader-2" />
		<span>歌单加载中…</span>
	</div>
	<div v-else-if="status === 'error' && !songs.length" class="list-state">
		<p>歌单加载失败</p>
		<button class="retry-btn" @click="musicStore.loadPlaylist(true)">
			<Icon name="tabler:refresh" />
			<span>重新加载</span>
		</button>
	</div>
	<div v-else-if="!songs.length" class="list-state">
		<span>暂无歌曲</span>
	</div>
	<p v-else-if="!rows.length" class="list-state">
		没有匹配的歌曲
	</p>
	<ul v-else ref="list" class="song-list scrollbar-hidden">
		<li v-for="{ song, index } in rows" :key="song.id">
			<button
				class="song-row"
				:class="{ active: index === currentIdx }"
				:aria-current="index === currentIdx ? 'true' : undefined"
				:aria-label="`播放 ${song.name} - ${song.artist}`"
				:title="`${song.name} - ${song.artist}`"
				@click="musicStore.playAt(index)"
			>
				<img v-if="song.pic" :src="song.pic" alt="" loading="lazy" referrerpolicy="no-referrer">
				<span v-else class="song-index">
					<Icon v-if="index === currentIdx && playing" class="song-playing" name="tabler:volume" />
					<template v-else>{{ index + 1 }}</template>
				</span>
				<span class="song-info"><span class="song-name">{{ song.name }}</span>
					<span class="song-artist">{{ song.artist }}</span></span>
				<Icon v-if="index === currentIdx" :name="playing ? 'tabler:volume' : 'tabler:player-pause'" />
			</button>
		</li>
	</ul>
</div>
</template>

<style lang="scss" scoped>
.music-playlist {
	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;
}

.list-state {
	display: flex;
	flex: 1 1 auto;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 0.7rem;
	padding: 1.5rem;
	font-size: 0.82rem;
	color: var(--c-text-2);

	.spinner {
		font-size: 1.5rem;
		animation: music-playlist-spin 0.9s linear infinite;
	}
}

.retry-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.35rem 0.9rem;
	border-radius: 2rem;
	background-color: var(--c-primary-soft);
	font-size: 0.78rem;
	color: var(--c-primary);
	transition: background-color 0.18s, color 0.18s;
	cursor: pointer;

	&:hover {
		background-color: var(--c-bg-soft);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: 2px;
	}
}

.song-list {
	flex: 1 1 auto;
	position: relative;
	overflow-y: auto;
	min-height: 0;
	padding: 0.1rem 0.15rem 0.35rem;
	overscroll-behavior: contain;
}

.song-row {
	display: flex;
	align-items: center;
	gap: 0.45rem;
	overflow: hidden;
	width: 100%;
	padding: 0.42rem 0.45rem;
	border-radius: 0.55rem;
	font-size: 0.82rem;
	text-align: start;
	color: var(--c-text-2);
	transition: background-color 0.15s, color 0.15s;
	cursor: pointer;
	content-visibility: auto;
	contain-intrinsic-size: 2.9rem auto;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: -2px;
	}

	&.active {
		background-color: var(--c-primary-soft);
		color: var(--c-primary);
		animation: song-row-active 0.42s cubic-bezier(0.22, 1, 0.36, 1);
	}
}

.song-index {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 1.5rem;
	font-size: 0.72rem;
	font-variant-numeric: tabular-nums;
	color: var(--c-text-3);
}

.song-row.active .song-index {
	color: var(--c-primary);
}

.song-playing {
	font-size: 0.95rem;
}

.song-name {
	flex: 1 1 auto;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.song-artist {
	flex-shrink: 1;
	overflow: hidden;
	opacity: 0.72;
	max-width: 40%;
	font-size: 0.75rem;
	white-space: nowrap;
	text-overflow: ellipsis;
}

@keyframes music-playlist-spin {
	to {
		transform: rotate(360deg);
	}
}

@keyframes song-row-active {
	0% {
		background-color: transparent;
		transform: translateY(0.2rem);
	}

	100% {
		background-color: var(--c-primary-soft);
		transform: none;
	}
}

@media (prefers-reduced-motion: reduce) {
	.list-state .spinner {
		animation: none;
	}

	.song-row,
	.retry-btn {
		transition: none;
	}

	.song-row.active {
		animation: none;
	}
}

.queue-heading, .queue-search {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	margin: 0.25rem 0.5rem;
	font-size: 0.76rem;
}

.queue-heading {
	justify-content: space-between;
}

.queue-search {
	padding: 0.4rem 0.6rem;
	border: 1px solid color-mix(in srgb, var(--c-text-2) 16%, transparent);
	border-radius: 2rem;
	background: var(--c-bg-soft);
	transition: border-color 0.18s, box-shadow 0.18s;

	&:focus-within {
		border-color: color-mix(in srgb, var(--c-primary) 55%, transparent);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--c-primary) 20%, transparent);
	}

	input {
		width: 100%;
		min-width: 0;
		outline: none;
		background: transparent;
		font: inherit;
		color: inherit;

		&::placeholder {
			opacity: 0.65;
			color: var(--c-text-2);
		}
	}
}

.song-row img {
	width: 2.05rem;
	height: 2.05rem;
	border-radius: 0.45rem;
	object-fit: cover;
}

.song-info {
	display: grid;
	flex: 1;
	gap: 0.12rem;
	min-width: 0;

	.song-name {
		font-weight: 600;
	}

	.song-artist {
		max-width: 100%;
		text-align: start;
	}
}
</style>
