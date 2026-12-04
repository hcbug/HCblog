/**
 * 服务端进程内缓存与并发去重。
 * 站内几个代理接口（Meting / 歌词 / 访客归属地 / 朋友圈）都需要：
 * - 内存 TTL 缓存，避免频繁请求上游
 * - 容量上限，防止陌生 IP 或异常参数把内存撑大
 * - 同一 key 的并发请求只打一次上游，避免缓存过期瞬间被打爆
 */

export interface TtlCacheOptions {
	/** 默认过期时间（毫秒） */
	ttl: number
	/** 最大条目数，超出后按写入顺序淘汰最旧的条目 */
	max?: number
	/** 时钟注入，便于测试 */
	now?: () => number
}

export interface TtlCache<V> {
	readonly size: number
	get: (key: string) => V | undefined
	/** 单条可覆盖默认 TTL，用于「失败结果短缓存」这类场景 */
	set: (key: string, value: V, ttl?: number) => void
	delete: (key: string) => void
	clear: () => void
}

interface CacheEntry<V> {
	value: V
	at: number
	ttl: number
}

export function createTtlCache<V>(options: TtlCacheOptions): TtlCache<V> {
	const { ttl, max = 500, now = Date.now } = options
	const store = new Map<string, CacheEntry<V>>()

	function dropExpired(current: number) {
		for (const [key, entry] of store) {
			if (current - entry.at >= entry.ttl)
				store.delete(key)
		}
	}

	function ensureCapacity() {
		if (store.size < max)
			return
		// 先清过期项，避免把仍有效的热数据挤掉
		dropExpired(now())
		while (store.size >= max) {
			const oldest = store.keys().next().value
			if (oldest === undefined)
				break
			store.delete(oldest)
		}
	}

	return {
		get size() {
			return store.size
		},
		get(key) {
			const entry = store.get(key)
			if (!entry)
				return undefined
			if (now() - entry.at >= entry.ttl) {
				store.delete(key)
				return undefined
			}
			return entry.value
		},
		set(key, value, entryTtl = ttl) {
			// 先删再写，让 Map 的插入顺序近似 LRU
			store.delete(key)
			ensureCapacity()
			store.set(key, { value, at: now(), ttl: entryTtl })
		},
		delete(key) {
			store.delete(key)
		},
		clear() {
			store.clear()
		},
	}
}

/**
 * 创建 single-flight 包装器：同一 key 的并发调用共享同一个 Promise。
 * 任务失败时不会留下脏状态，下一次调用会重新执行。
 */
export function createSingleFlight() {
	const pending = new Map<string, Promise<unknown>>()

	return function singleFlight<T>(key: string, task: () => Promise<T>): Promise<T> {
		const running = pending.get(key)
		if (running)
			return running as Promise<T>

		const promise = Promise.resolve().then(task)
		pending.set(key, promise)
		const cleanup = () => {
			if (pending.get(key) === promise)
				pending.delete(key)
		}
		// 用 then(cleanup, cleanup) 而不是 finally，避免产生未处理的 rejection
		promise.then(cleanup, cleanup)
		return promise
	}
}
