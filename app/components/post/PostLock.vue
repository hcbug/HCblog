<script setup lang="ts">
import type { ContentCollectionItem } from '@nuxt/content'

const props = defineProps<{ path: string }>()
const emit = defineEmits<{ unlocked: [post: ContentCollectionItem] }>()

const { unlockByPassword } = useArticleUnlock(() => props.path)

const password = ref('')
const loading = ref(false)
const error = ref(false)

async function submit() {
	const value = password.value.trim()
	if (!value || loading.value)
		return
	loading.value = true
	error.value = false
	const post = await unlockByPassword(value)
	loading.value = false
	if (post) {
		password.value = ''
		emit('unlocked', post)
	}
	else {
		error.value = true
	}
}
</script>

<template>
<section class="post-lock">
	<div class="lock-icon">
		<Icon name="tabler:lock" />
	</div>
	<h2 class="text-creative">
		此文章已加密
	</h2>
	<p class="lock-desc">
		请输入访问密码后查看正文内容。
	</p>

	<form class="lock-form" @submit.prevent="submit">
		<input
			v-model="password"
			type="password"
			placeholder="访问密码"
			autocomplete="current-password"
			:disabled="loading"
			@input="error = false"
		>
		<button type="submit" :disabled="loading || !password">
			<Icon v-if="loading" name="line-md:loading-twotone-loop" />
			<span v-else>解锁</span>
		</button>
	</form>

	<p v-if="error" class="lock-error">
		密码错误，请重试。
	</p>
</section>
</template>

<style lang="scss" scoped>
.post-lock {
	display: grid;
	place-items: center;
	gap: 0.6em;
	margin: 2rem 1rem;
	padding: 2.5em 1.5em;
	border-radius: 1rem;
	background-color: var(--c-bg-2);
	color: var(--c-text);
	text-align: center;
}

.lock-icon {
	display: grid;
	place-items: center;
	width: 3.2em;
	height: 3.2em;
	border-radius: 50%;
	background-color: var(--c-primary-soft);
	color: var(--c-primary);
	font-size: 1.4em;
}

h2 {
	margin: 0.2em 0 0;
	font-size: 1.3em;
}

.lock-desc {
	margin: 0;
	font-size: 0.9em;
	color: var(--c-text-2);
}

.lock-form {
	display: flex;
	gap: 0.5em;
	justify-content: center;
	width: min(100%, 20em);
	margin-top: 0.6em;

	input {
		flex: 1;
		min-width: 0;
		padding: 0.55em 0.8em;
		border: 1px solid var(--c-border);
		border-radius: 0.5em;
		background-color: var(--c-bg-1);
		color: var(--c-text);
		outline: none;
		transition: border-color 0.2s;

		&:focus {
			border-color: var(--c-primary);
		}
	}

	button {
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		padding: 0.55em 1em;
		border: none;
		border-radius: 0.5em;
		background-color: var(--c-primary);
		color: var(--c-bg);
		cursor: pointer;
		transition: opacity 0.2s;

		&:disabled {
			opacity: 0.6;
			cursor: not-allowed;
		}

		.iconify {
			font-size: 1.1em;
		}
	}
}

.lock-error {
	margin: 0;
	font-size: 0.85em;
	color: #e5484d;
}
</style>
