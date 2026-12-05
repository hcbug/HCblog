<script setup lang="ts">
/**
 * HDR 图片：浏览器会读取 PNG 的 cICP 块，把超过 SDR 白的像素送到 HDR 屏幕上。
 * 图片必须原样输出（不能用 IPX / NuxtImg 转码，否则 cICP 元数据会丢失）。
 */
const props = withDefaults(defineProps<{
	src: string
	alt?: string
	caption?: string
	/** 用纯白底展示「普通屏幕看不见」的隐藏文字效果 */
	light?: boolean
}>(), {
	alt: '',
	caption: '',
	light: false,
})

const detected = ref(false)
const supported = ref(false)

onMounted(() => {
	detected.value = true
	supported.value = isHdrDisplay()
})
</script>

<template>
<figure class="hdr-image" :class="{ light }">
	<div class="hdr-frame">
		<img
			:src="props.src"
			:alt="alt"
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
		>
		<span class="hdr-tag">HDR</span>
	</div>
	<figcaption v-if="caption || detected">
		<span v-if="caption">{{ caption }}</span>
		<span v-if="detected" class="hdr-state" :class="supported ? 'is-hdr' : 'is-sdr'">
			<Icon :name="supported ? 'tabler:brightness-up' : 'tabler:brightness-down'" />
			{{ supported ? '检测到 HDR 显示，图片中亮部会超过白色' : '当前环境未启用 HDR，高光会被映射为普通亮度' }}
		</span>
	</figcaption>
</figure>
</template>

<style lang="scss" scoped>
.hdr-image {
	margin: 1.2rem 0;

	.hdr-frame {
		position: relative;
		overflow: hidden;
		border-radius: 0.6rem;
		background-color: #000;

		img {
			display: block;
			width: 100%;
			height: auto;
			max-width: 100%;
		}

		.hdr-tag {
			position: absolute;
			inset-block-start: 0.4rem;
			inset-inline-end: 0.4rem;
			padding: 0.1em 0.5em;
			border-radius: 0.4em;
			background-color: #0008;
			backdrop-filter: blur(2px);
			font-size: 0.7em;
			font-weight: 600;
			letter-spacing: 0.05em;
			color: #FFF;
		}
	}

	&.light .hdr-frame {
		// 纯白底：SDR 下白色文字与背景同色，会「隐身」
		background-color: #FFF;
	}

	figcaption {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.3em 0.6em;
		margin-top: 0.5em;
		font-size: 0.8em;
		text-align: center;
		color: var(--c-text-2);
	}

	.hdr-state {
		display: inline-flex;
		align-items: center;
		gap: 0.25em;

		&.is-hdr {
			color: var(--c-primary);
		}

		&.is-sdr {
			opacity: 0.7;
		}
	}
}
</style>
