<script setup lang="ts">
/**
 * 播放页的「播放器工具」浮层（深色圆角面板 + 一排图标键）。
 * 由页面顶栏右侧的「工具」按钮打开，全部读写共享 store，页面只管布局。
 * 面板内不再出现任何文字标签：按钮只保留图标，含义交给 aria-label / title。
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
		<button type="button" class="tools-close" title="关闭工具面板" aria-label="关闭工具面板" @click="emit('close')">
			<Icon name="tabler:x" />
		</button>
	</header>

	<div class="tools-grid">
		<button
			type="button"
			class="tools-tile"
			:class="{ active: settings.translate }"
			:aria-pressed="settings.translate"
			:aria-label="`歌词翻译：${settings.translate ? '已开启' : '已关闭'}`"
			:title="`歌词翻译：${settings.translate ? '已开启' : '已关闭'}`"
			@click="toggleSetting('translate')"
		>
			<Icon name="tabler:language" />
			<span class="tile-state" :class="{ on: settings.translate }" aria-hidden="true" />
		</button>

		<button
			type="button"
			class="tools-tile"
			:class="{ active: settings.effects }"
			:aria-pressed="settings.effects"
			:aria-label="`歌词特效：${settings.effects ? '已开启' : '已关闭'}`"
			:title="`歌词特效：${settings.effects ? '已开启' : '已关闭'}`"
			@click="toggleSetting('effects')"
		>
			<Icon name="tabler:sparkles" />
			<span class="tile-state" :class="{ on: settings.effects }" aria-hidden="true" />
		</button>

		<button
			type="button"
			class="tools-tile"
			:class="{ active: settings.hdr && hdrSupported, unsupported: !hdrSupported }"
			:aria-pressed="settings.hdr && hdrSupported"
			:aria-disabled="!hdrSupported"
			:aria-label="hdrSupported ? `HDR 亮屏：${settings.hdr ? '已开启' : '已关闭'}` : '当前屏幕不支持 HDR 亮屏'"
			:title="hdrSupported ? `HDR 亮屏：${settings.hdr ? '已开启' : '已关闭'}` : '当前屏幕不支持 HDR 亮屏'"
			@click="toggleHdr"
		>
			<Icon name="tabler:sun-high" />
			<span class="tile-state" :class="{ on: settings.hdr && hdrSupported }" aria-hidden="true" />
		</button>

		<button
			type="button"
			class="tools-tile"
			title="分享带进度的播放链接"
			aria-label="分享带进度的播放链接"
			@click="onShare"
		>
			<Icon name="tabler:link" />
		</button>
	</div>

	<footer class="tools-footer">
		<a
			class="tools-link"
			:href="neteaseUrl"
			target="_blank"
			rel="noopener noreferrer"
			title="在网易云音乐打开"
			aria-label="在网易云音乐打开"
			@click="emit('close')"
		>
			<Icon name="tabler:brand-netease-music" />
			<Icon class="link-arrow" name="tabler:arrow-up-right" />
		</a>
	</footer>
</div>
</template>

<style lang="scss" scoped>
.tools-panel {
	width: min(15.5rem, calc(100vw - 2rem));
	padding: 0.55rem;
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
	justify-content: flex-end;
	padding: 0.05rem 0.05rem 0.4rem;
}

.tools-close {
	display: grid;
	flex-shrink: 0;
	place-items: center;
	width: 1.8rem;
	height: 1.8rem;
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
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 0.4rem;
}

.tools-tile {
	display: grid;
	place-items: center;
	position: relative;
	aspect-ratio: 1;
	padding: 0;
	border: 1px solid rgb(255 255 255 / 6%);
	border-radius: 0.7rem;
	background: rgb(255 255 255 / 7%);
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: background-color 0.2s, color 0.2s, border-color 0.2s, transform 0.2s;
	cursor: pointer;

	.iconify {
		font-size: 1.2rem;
		color: var(--stage-ink, #F7F8FF);
		transition: color 0.2s;
	}

	&:hover {
		border-color: rgb(255 255 255 / 14%);
		background: rgb(255 255 255 / 12%);
		transform: translateY(-1px);
	}

	&:active {
		transform: translateY(0) scale(0.96);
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

// 开启状态的小圆点：不写字也能一眼看出当前设置
.tile-state {
	position: absolute;
	inset-block-end: 0.32rem;
	width: 0.24rem;
	height: 0.24rem;
	border-radius: 50%;
	background: rgb(255 255 255 / 20%);
	transition: background-color 0.2s, box-shadow 0.2s;

	&.on {
		box-shadow: 0 0 0.45rem rgb(168 192 255 / 70%);
		background: var(--stage-accent, #A8C0FF);
	}
}

.tools-footer {
	display: flex;
	align-items: center;
	justify-content: center;
	margin-top: 0.5rem;
	padding-top: 0.45rem;
	border-top: 1px solid rgb(255 255 255 / 10%);
}

.tools-link {
	display: inline-flex;
	align-items: center;
	gap: 0.2rem;
	padding: 0.25rem 0.5rem;
	border-radius: 1rem;
	color: var(--stage-ink-2, rgb(233 236 255 / 74%));
	transition: color 0.2s, background-color 0.2s;

	.iconify {
		font-size: 1rem;
	}

	.link-arrow {
		opacity: 0.6;
	}

	&:hover,
	&:focus-visible {
		background: rgb(255 255 255 / 8%);
		color: var(--stage-ink, #F7F8FF);
	}

	&:focus-visible {
		outline: 2px solid var(--stage-accent, #A8C0FF);
		outline-offset: 3px;
	}
}

@media (max-width: $breakpoint-mobile) {
	.tools-panel {
		width: min(16.5rem, calc(100vw - 2.1rem));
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
