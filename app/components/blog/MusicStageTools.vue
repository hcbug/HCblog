<script setup lang="ts">
/**
 * 播放页的「播放器工具」浮层（深色圆角面板 + 2×2 宫格）。
 * 由页面顶栏右侧的「工具」按钮打开，全部读写共享 store，页面只管布局。
 */
import type { MusicSettings } from '~/stores/music'

withDefaults(defineProps<{
	/** 当前屏幕是否支持 HDR 亮屏 */
	hdrSupported?: boolean
}>(), {
	hdrSupported: false,
})

const emit = defineEmits<{
	close: []
	share: []
}>()

const store = useMusicStore()
const { settings, currentSong } = storeToRefs(store)
const toast = useToast()

const neteaseUrl = computed(() => {
	const id = currentSong.value?.id
	return id ? `https://music.163.com/song?id=${encodeURIComponent(id)}` : 'https://music.163.com/'
})

function toggleSetting(key: keyof MusicSettings) {
	store.setSetting(key, !store.settings[key])
}

function toggleHdr() {
	if (!hdrSupported.value) {
		toast.show('当前屏幕不支持 HDR 亮屏效果', { icon: 'tabler:sun-off' })
		return
	}
	toggleSetting('hdr')
}

function onShare() {
	emit('close')
	emit('share')
}
</script>

<template>
<div class="tools-panel" role="dialog" aria-label="播放器工具">
	<header class="tools-head">
		<p class="tools-title">
			播放器工具
		</p>
		<button type="button" class="tools-close" aria-label="关闭工具面板" @click="emit('close')">
			<Icon name="tabler:x" />
		</button>
	</header>

	<div class="tools-grid">
		<button
			type="button"
			class="tools-tile"
			:class="{ active: settings.translate }"
			:aria-pressed="settings.translate"
			@click="toggleSetting('translate')"
		>
			<Icon name="tabler:language" />
			<span class="tile-label">翻译</span>
			<span class="tile-caption">{{ settings.translate ? '已开启' : '已关闭' }}</span>
		</button>

		<button
			type="button"
			class="tools-tile"
			:class="{ active: settings.effects }"
			:aria-pressed="settings.effects"
			@click="toggleSetting('effects')"
		>
			<Icon name="tabler:sparkles" />
			<span class="tile-label">歌词特效</span>
			<span class="tile-caption">{{ settings.effects ? '已开启' : '已关闭' }}</span>
		</button>

		<button
			type="button"
			class="tools-tile"
			:class="{ active: settings.hdr && hdrSupported, unsupported: !hdrSupported }"
			:aria-pressed="settings.hdr && hdrSupported"
			:aria-disabled="!hdrSupported"
			:title="hdrSupported ? 'HDR 亮屏歌词' : '当前屏幕不支持 HDR 亮屏'"
			@click="toggleHdr"
		>
			<Icon name="tabler:sun-high" />
			<span class="tile-label">HDR</span>
			<span class="tile-caption">{{ hdrSupported ? (settings.hdr ? '已开启' : '已关闭') : '不支持' }}</span>
		</button>

		<button type="button" class="tools-tile" @click="onShare">
			<Icon name="tabler:link" />
			<span class="tile-label">分享链接</span>
			<span class="tile-caption">带进度</span>
		</button>
	</div>

	<footer class="tools-footer">
		<a class="tools-link" :href="neteaseUrl" target="_blank" rel="noopener noreferrer" @click="emit('close')">
			<Icon name="tabler:brand-netease-music" />
			<span>在网易云打开</span>
			<Icon class="link-arrow" name="tabler:arrow-up-right" />
		</a>
		<span class="tools-tip"><kbd>空格</kbd> 播放 / 暂停</span>
	</footer>
</div>
</template>

<style lang="scss" scoped>
.tools-panel {
	width: min(19rem, calc(100vw - 2rem));
	padding: 0.8rem;
	border: 1px solid rgb(255 255 255 / 12%);
	border-radius: 1.15rem;
	box-shadow:
		0 1.5rem 3rem rgb(2 4 10 / 62%),
		inset 0 1px 0 rgb(255 255 255 / 8%);
	background: rgb(24 26 34 / 94%);
	backdrop-filter: blur(1.25rem) saturate(1.2);
}

.tools-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.6rem;
	padding: 0.1rem 0.15rem 0.55rem;
}

.tools-title {
	font-size: 0.72rem;
	font-weight: 500;
	letter-spacing: 0.16em;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.tools-close {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 1.9rem;
	height: 1.9rem;
	border-radius: 50%;
	font-size: 1rem;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
	transition: background-color 0.2s, color 0.2s;

	&:hover {
		background: rgb(255 255 255 / 9%);
		color: var(--stage-ink, #F7F8FF);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}
}

.tools-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 0.45rem;
}

.tools-tile {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 0.32rem;
	padding: 0.72rem 0.3rem 0.62rem;
	border: 1px solid rgb(255 255 255 / 6%);
	border-radius: 0.75rem;
	background: rgb(255 255 255 / 7%);
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: background-color 0.2s, color 0.2s, border-color 0.2s, transform 0.2s;
	cursor: pointer;

	.iconify {
		font-size: 1.3rem;
		color: var(--stage-ink, #F7F8FF);
		transition: color 0.2s;
	}

	&:hover {
		border-color: rgb(255 255 255 / 14%);
		background: rgb(255 255 255 / 12%);
		transform: translateY(-1px);
	}

	&:active {
		transform: translateY(0) scale(0.98);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 2px;
	}

	&.active {
		border-color: rgb(168 192 255 / 42%);
		background: rgb(168 192 255 / 18%);
		color: var(--stage-ink, #F7F8FF);

		.iconify {
			color: var(--stage-accent, #A8C0FF);
		}
	}

	&.unsupported {
		opacity: 0.55;
		cursor: help;
	}
}

.tile-label {
	font-size: 0.74rem;
	font-weight: 500;
	line-height: 1.2;
}

.tile-caption {
	font-size: 0.6rem;
	letter-spacing: 0.04em;
	line-height: 1;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));
}

.tools-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.6rem;
	margin-top: 0.65rem;
	padding-top: 0.65rem;
	border-top: 1px solid rgb(255 255 255 / 10%);
	font-size: 0.74rem;
}

.tools-link {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: color 0.2s;

	.iconify {
		font-size: 1rem;
	}

	.link-arrow {
		opacity: 0.6;
	}

	&:hover,
	&:focus-visible {
		color: var(--stage-ink, #F7F8FF);
	}

	&:focus-visible {
		border-radius: 0.3rem;
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 3px;
	}
}

.tools-tip {
	flex-shrink: 0;
	font-size: 0.68rem;
	color: var(--stage-ink-3, rgb(205 210 238 / 46%));

	kbd {
		padding: 0.1em 0.4em;
		border: 1px solid rgb(255 255 255 / 18%);
		border-radius: 0.35em;
		background: rgb(255 255 255 / 8%);
		font-family: inherit;
		font-size: 0.92em;
	}
}

@media (max-width: $breakpoint-mobile) {
	.tools-panel {
		width: min(21rem, calc(100vw - 2.1rem));
	}

	.tools-tip {
		display: none;
	}

	.tools-tile {
		padding: 0.78rem 0.3rem 0.68rem;
	}
}

@media (prefers-reduced-motion: reduce) {
	.tools-tile {
		transition: none;
	}

	.tools-tile:active,
	.tools-tile:hover {
		transform: none;
	}
}
</style>
