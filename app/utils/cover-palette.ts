import { ref, watch } from 'vue'

/**
 * 从当前歌曲封面里提取一组渐变色（供小窗 / 胶囊 / 歌词卡使用）。
 * - 用 canvas 把封面缩成 28×28 采样：平均色做底，饱和度最高的两个色相做点缀；
 * - 结果按 URL 缓存；加载失败 / 跨域受限时退回一组蓝紫色，不影响播放器使用；
 * - 只在客户端运行，SSR 阶段返回默认色，挂载后再替换。
 */

export interface CoverPalette {
	a: string
	b: string
	c: string
}

const FALLBACK: CoverPalette = { a: '#4a6ab0', b: '#8a5fa8', c: '#2c3550' }
const cache = new Map<string, CoverPalette>()

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value))
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
	const rn = r / 255
	const gn = g / 255
	const bn = b / 255
	const max = Math.max(rn, gn, bn)
	const min = Math.min(rn, gn, bn)
	const l = (max + min) / 2
	if (max === min)
		return [0, 0, l * 100]
	const d = max - min
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
	let h = 0
	if (max === rn)
		h = ((gn - bn) / d + (gn < bn ? 6 : 0))
	else if (max === gn)
		h = ((bn - rn) / d + 2)
	else
		h = ((rn - gn) / d + 4)
	return [h * 60, s * 100, l * 100]
}

function hsla(h: number, s: number, l: number): string {
	return `hsl(${Math.round(((h % 360) + 360) % 360)} ${Math.round(clamp(s, 0, 100))}% ${Math.round(clamp(l, 0, 100))}%)`
}

async function analyze(url: string): Promise<CoverPalette> {
	const img = new Image()
	img.decoding = 'async'
	img.crossOrigin = 'anonymous'
	img.src = url
	await img.decode()
	const size = 28
	const canvas = document.createElement('canvas')
	canvas.width = size
	canvas.height = size
	const ctx = canvas.getContext('2d', { willReadFrequently: true })
	if (!ctx)
		return FALLBACK
	ctx.drawImage(img, 0, 0, size, size)
	const { data } = ctx.getImageData(0, 0, size, size)

	let sr = 0
	let sg = 0
	let sb = 0
	let count = 0
	const buckets = Array.from({ length: 12 }, () => ({ weight: 0, r: 0, g: 0, b: 0, n: 0 }))
	for (let i = 0; i < data.length; i += 4) {
		const r = data[i] ?? 0
		const g = data[i + 1] ?? 0
		const b = data[i + 2] ?? 0
		const alpha = (data[i + 3] ?? 255) / 255
		if (alpha < 0.5)
			continue
		sr += r
		sg += g
		sb += b
		count++
		const [h, s, l] = rgbToHsl(r, g, b)
		if (s < 14 || l < 8 || l > 92)
			continue
		const bucket = buckets[Math.floor(h / 30) % 12]!
		const weight = (s / 100) * (1 - Math.abs(l - 50) / 50) * alpha
		bucket.weight += weight
		bucket.r += r * weight
		bucket.g += g * weight
		bucket.b += b * weight
		bucket.n += weight
	}
	if (!count)
		return FALLBACK

	const [avgH, avgS, avgL] = rgbToHsl(sr / count, sg / count, sb / count)
	const ranked = buckets
		.filter(bucket => bucket.n > 0.05)
		.map((bucket) => {
			const [h, s, l] = rgbToHsl(bucket.r / bucket.n, bucket.g / bucket.n, bucket.b / bucket.n)
			return { h, s, l, weight: bucket.weight }
		})
		.sort((x, y) => y.weight - x.weight)

	const top = ranked[0]
	const second = ranked.find(item => Math.abs(((item.h - (top?.h ?? 0) + 540) % 360) - 180) < 130 && Math.abs(item.h - (top?.h ?? 0)) > 32)

	return {
		a: hsla(avgH, clamp(avgS * 1.5 + 20, 36, 68), clamp(avgL * 0.92, 30, 48)),
		b: top ? hsla(top.h, clamp(top.s * 1.35 + 16, 38, 72), clamp(top.l * 0.9, 28, 46)) : hsla(avgH + 44, 52, 42),
		c: second ? hsla(second.h, clamp(second.s + 8, 24, 46), clamp(second.l * 0.55, 14, 28)) : hsla(avgH, clamp(avgS + 8, 20, 38), clamp(avgL * 0.5, 12, 22)),
	}
}

export function useCoverPalette(source: () => string | undefined | null) {
	const palette = ref<CoverPalette>({ ...FALLBACK })
	let seq = 0

	watch(source, async (url) => {
		const tick = ++seq
		if (!url) {
			palette.value = { ...FALLBACK }
			return
		}
		const cached = cache.get(url)
		if (cached) {
			palette.value = cached
			return
		}
		if (!import.meta.client)
			return
		try {
			const result = await analyze(url)
			cache.set(url, result)
			if (tick === seq)
				palette.value = result
		}
		catch {
			if (tick === seq)
				palette.value = { ...FALLBACK }
		}
	}, { immediate: true })

	return palette
}
