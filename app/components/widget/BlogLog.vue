<script setup lang="ts">
const { timeEstablished } = useAppConfig()

const blogLog = [
	{ label: '2026-11-29', value: '域名由 Cloudflare 迁移至腾讯云' },
	{ label: '2026-11-29', value: '由 Vercel 迁移至服务器' },
	{ label: '2026-07-29', value: '公安备案成功' },
	{ label: '2026-07-27', value: 'ICP 备案成功' },
	{ label: '2026-06-07', value: '更换主题为 Clarity' },
	{ label: '2026-05-10', value: '更换框架为 Astro，更换主题为 Mizuki' },
	{ label: '2026-05-02', value: '更换框架为 Hexo' },
	{ label: '2026-05-01', value: '使用 hcbu.cn 域名' },
	{ label: timeEstablished, value: '发布第一篇文章' },
]
</script>

<template>
<BlogWidget card title="更新日志">
	<ZDlGroup size="large" :items="blogLog" />
</BlogWidget>
</template>
