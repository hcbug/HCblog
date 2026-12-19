<script setup lang="ts">
const store = useMusicStore()
const toast = useToast()
const { copy } = useClipboard({ legacy: true })
const { isFullscreen, toggle: toggleFullscreen, isSupported } = useFullscreen()
const lyricQuery = ref('')
const lyricMatches = computed(() => lyricQuery.value.trim() ? store.lrcLines.filter(x => (x.text + (x.trans || '')).toLocaleLowerCase().includes(lyricQuery.value.trim().toLocaleLowerCase())).slice(0, 30) : [])
const current = computed(() => store.currentSong)
const favorite = computed(() => !!current.value && store.favorites.some(x => x.id === current.value?.id))
async function copyLyrics() {
	const text = store.lrcLines.map(x => x.text).filter(Boolean).join('\n')
	if (!text)
		return toast.show('这首歌暂时没有可复制的歌词')
	try {
		await copy(text)
		toast.show('歌词已复制')
	}
	catch { toast.show('复制失败，请检查剪贴板权限') }
}
</script>

<template>
<div class="library-tools">
	<button type="button" :disabled="!current" :aria-pressed="favorite" @click="current && store.toggleFavorite(current)">
		{{ favorite ? '♥ 已收藏' : '♡ 收藏歌曲' }}
	</button>
	<button type="button" @click="copyLyrics">
		复制歌词
	</button>
	<button v-if="isSupported" type="button" @click="toggleFullscreen">
		{{ isFullscreen ? '退出全屏' : '全屏欣赏' }}
	</button>
	<details><summary>快捷键</summary><p>空格 播放 / 暂停 · ← → 快进退 5 秒 · ↑ ↓ 调整音量 · M 静音 · Esc 关闭列表</p></details>
	<details class="lyric-search">
		<summary>查找歌词</summary>
		<input v-model="lyricQuery" type="search" placeholder="输入歌词或译文，点击跳转" aria-label="查找歌词">
		<ul>
			<li v-for="(line, index) in lyricMatches" :key="`${line.time}-${index}`">
				<button type="button" @click="store.seekTo(line.time)">
					{{ line.text }}
				</button>
			</li>
		</ul>
		<p v-if="lyricQuery && !lyricMatches.length">
			没有找到匹配的歌词
		</p>
	</details>
</div>
</template>

<style lang="scss" scoped>
.lyric-search {
	width: 100%;

	input {
		width: 100%;
		margin-block: 0.5rem;
		padding: 0.5rem;
		border-radius: 0.4rem;
		background: #FFFFFF15;
		color: #EEE;
	}

	ul {
		overflow: auto;
		max-height: 10rem;
		list-style: none;
	}
}

.library-tools {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	padding: 0.8rem 1rem;
	color: #EEE;

	button, summary {
		padding: 0.4rem 0.6rem;
		border: 1px solid #FFFFFF30;
		border-radius: 0.5rem;
		cursor: pointer;
	}
	button[aria-pressed="true"] { color: #FFACC7; }

	p {
		font-size: 0.8rem;
		line-height: 1.8;
	}
}
</style>
