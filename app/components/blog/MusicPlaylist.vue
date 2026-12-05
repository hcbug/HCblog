<script setup lang="ts">
/**
 * 播放器面板里的歌单视图：序号 / 歌名 / 歌手 / 正在播放图标，点击直接切歌。
 */
const musicStore = useMusicStore()
const { songs, currentIdx, playing, status } = storeToRefs(musicStore)
</script>

<template>
<div class="music-playlist">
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
	<ul v-else class="song-list scrollbar-hidden">
		<li v-for="(song, index) in songs" :key="song.id">
			<button
				class="song-row"
				:class="{ active: index === currentIdx }"
				:aria-current="index === currentIdx ? 'true' : undefined"
				:aria-label="`播放 ${song.name} - ${song.artist}`"
				:title="`${song.name} - ${song.artist}`"
				@click="musicStore.playAt(index)"
			>
				<span class="song-index">
					<Icon v-if="index === currentIdx && playing" class="song-playing" name="tabler:volume" />
					<template v-else>{{ index + 1 }}</template>
				</span>
				<span class="song-name">{{ song.name }}</span>
				<span class="song-artist">{{ song.artist }}</span>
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
	color: var(--c-text-3);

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
	background-color: var(--ld-bg-active);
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
	contain-intrinsic-size: 2.1rem auto;

	&:hover {
		background-color: var(--c-bg-soft);
		color: var(--c-text-1);
	}

	&:focus-visible {
		outline: 2px solid var(--c-primary-soft);
		outline-offset: -2px;
	}

	&.active {
		background-color: var(--ld-bg-active);
		color: var(--c-primary);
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

@media (prefers-reduced-motion: reduce) {
	.list-state .spinner {
		animation: none;
	}

	.song-row,
	.retry-btn {
		transition: none;
	}
}
</style>
