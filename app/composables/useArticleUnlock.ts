import type { ContentCollectionItem } from '@nuxt/content'
import { sha256Hex } from '~~/shared/utils/crypto'

/**
 * 文章锁的解锁逻辑：提交密码（客户端先做 SHA-256）到 /api/unlock，
 * 成功后把摘要存进 localStorage，后续访问该文章自动解锁。
 */
export function useArticleUnlock(path: MaybeRefOrGetter<string>) {
	const unlockKey = computed(() => `blog:unlock:${toValue(path)}`)

	function savedHash() {
		if (!import.meta.client)
			return null
		return localStorage.getItem(unlockKey.value)
	}

	async function unlockByHash(hash: string) {
		const res = await $fetch<{ ok?: boolean, post?: ContentCollectionItem }>('/api/unlock', {
			method: 'POST',
			body: { path: toValue(path), hash },
		})
		if (res?.ok && res.post) {
			if (import.meta.client)
				localStorage.setItem(unlockKey.value, hash)
			return res.post
		}
		return null
	}

	async function unlockByPassword(password: string) {
		return unlockByHash(await sha256Hex(password))
	}

	return {
		savedHash,
		unlockByHash,
		unlockByPassword,
	}
}
