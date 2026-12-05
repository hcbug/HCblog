<script setup lang="ts">
/**
 * HDR 文字：用实时生成的 PQ 编码 PNG 当文字「背光」，
 * 通过 background-clip: text 按字形裁剪，亮度可以突破 #fff 的上限。
 *
 * 用法（MDC）：
 * :hdr[比白色更亮的字]{nits="812"} 或 :hdr[四倍亮]{times="4"}
 */
const props = withDefaults(defineProps<{
	/** 绝对亮度（nits），优先于 times；MDC 传入的是字符串 */
	nits?: number | string
	/** 相对 SDR 白的倍数：4 倍 ≈ 812 nits */
	times?: number | string
	/** 亮光颜色，默认纯白 */
	color?: string
	/** 渲染标签 */
	tag?: string
}>(), {
	nits: undefined,
	times: undefined,
	color: '#ffffff',
	tag: 'span',
})

/** MDC 属性都是字符串，统一转成数字，非法值回退到默认倍数 */
function toNumber(value: number | string | undefined): number | undefined {
	if (value === undefined || value === '')
		return undefined
	const parsed = Number(value)
	return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

const nits = computed(() => toNumber(props.nits) ?? (toNumber(props.times) ?? 4) * SDR_WHITE_NITS)
const background = computed(() => hdrTextBackground(nits.value, props.color))
</script>

<template>
<component :is="tag" class="hdr-text" :style="{ '--hdr-background': background }">
	<slot />
</component>
</template>

<style lang="scss" scoped>
.hdr-text {
	// 不支持 HDR 时保持普通文字颜色（跟随上下文）
	color: inherit;
}

// 只在真正允许超出 SDR 白的屏幕上启用，避免非 HDR 环境把 PQ 灰阶当成文字色
@media (dynamic-range: high) {
	.hdr-text {
		/* stylelint-disable-next-line property-no-vendor-prefix */
		-webkit-background-clip: text;
		background-clip: text;
		background-image: var(--hdr-background);
		background-repeat: repeat;
		color: transparent;
		-webkit-text-fill-color: transparent;
	}
}
</style>
