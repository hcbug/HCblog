<script setup lang="ts">
/**
 * 播放页的「更多工具」浮层（形制参考图三：深色圆角面板 + 宫格按钮）。
 * 全部读写共享 store，页面只管布局，不重复实现播放逻辑。
 */
import type { MusicSettings } from '~/stores/music'

const props = withDefaults(defineProps<{
	/** 当前屏幕是否支持 HDR 亮屏 */
	hdrSupported?: boolean
	/** 歌词字号档位 0/1/2 */
	lyricScale?: number
}>(), {
	hdrSupported: false,
	lyricScale: 1,
})

const emit = defineEmits<{
	close: []
	cycleFont: []
	share: []
}>()

const store = useMusicStore()
const { settings, currentSong, lrcLines } = storeToRefs(store)
const toast = useToast()
const { copy, isSupported } = useClipboard({ legacy: true })

const fontLabels = ['小', '中', '大'] as const
const fontSizeLabel = computed(() => fontLabels[props.lyricScale] ?? '中')

const neteaseUrl = computed(() => {
	const id = currentSong.value?.id
	return id ? `https://music.163.com/song?id=${encodeURIComponent(id)}` : 'https://music.163.com/'
})

function toggleSetting(key: keyof MusicSettings) {
	store.setSetting(key, !store.settings[key])
}

function toggleHdr() {
	if (!props.hdrSupported) {
		toast.show('当前屏幕不支持 HDR 亮屏效果', { icon: 'tabler:sun-off' })
		return
	}
	toggleSetting('hdr')
}

async function copyLyrics() {
	const text = lrcLines.value
		.map(line => line.trans ? `${line.text}\n${line.trans}` : line.text)
		.join('\n')
	if (!text.trim()) {
		toast.show('这首歌还没有歌词，纯音乐也动人', { icon: 'tabler:music' })
		return
	}
	if (!isSupported.value) {
		toast.show('当前浏览器不支持复制歌词')
		return
	}
	await copy(text)
	toast.show('歌词已复制到剪贴板', { icon: 'tabler:copy' })
}
</script>

<template>
<div class="tools-panel" role="dialog" aria-label="播放器工具">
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

		<button type="button" class="tools-tile" @click="emit('cycleFont')">
			<Icon name="tabler:letter-case" />
			<span class="tile-label">歌词字号</span>
			<span class="tile-caption">{{ fontSizeLabel }}</span>
		</button>

		<button type="button" class="tools-tile" @click="copyLyrics">
			<Icon name="tabler:copy" />
			<span class="tile-label">复制歌词</span>
			<span class="tile-caption">全文</span>
		</button>

		<button type="button" class="tools-tile" @click="emit('share')">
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
	width: min(20rem, calc(100vw - 2rem));
	padding: 0.8rem;
	border: 1px solid rgb(255 255 255 / 12%);
	border-radius: 1.15rem;
	box-shadow:
		0 1.5rem 3rem rgb(2 4 10 / 62%),
		inset 0 1px 0 rgb(255 255 255 / 8%);
	background: rgb(24 26 34 / 94%);
	backdrop-filter: blur(1.25rem) saturate(1.2);
}

.tools-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 0.45rem;
}

.tools-tile {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 0.32rem;
	padding: 0.68rem 0.3rem 0.58rem;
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
	.tools-tip {
		display: none;
	}
}
</style>
