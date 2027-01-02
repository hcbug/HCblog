<script setup lang="ts">
const props = defineProps<{ to?: string }>()

/** tencent:、mailto: 等协议交给浏览器原生处理；加 target="_blank" 会打开空白页 */
const isCustomProtocol = computed(() => !!props.to
	&& /^[a-z][a-z0-9+.-]*:/i.test(props.to)
	&& !/^https?:\/\//i.test(props.to))

/** 站外 http(s) 与文件链接保持新窗口打开；站内路由客户端跳转 */
const opensInNewTab = computed(() => !!props.to
	&& isExtLink(props.to)
	&& !isCustomProtocol.value)
</script>

<template>
<a v-if="to?.startsWith('#')" :href="to"><slot /></a>
<span v-else-if="typeof to === 'undefined'"><slot /></span>
<a v-else-if="isCustomProtocol" :href="to"><slot /></a>
<NuxtLink v-else :to :target="opensInNewTab ? '_blank' : undefined">
	<slot />
</NuxtLink>
</template>
