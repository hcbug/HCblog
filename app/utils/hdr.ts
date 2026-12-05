/**
 * HDR 工具：在浏览器里实时生成带 cICP（BT.2020 + PQ）元数据的 PNG。
 *
 * 普通网页里 `#fff` 就是亮度上限，而 HDR 屏幕可以显示更亮的「光源」。
 * 浏览器只允许图片/视频使用超出 SDR 白的亮度，所以这里把「想要的亮度」
 * 按 PQ 曲线编码成像素值，写进一张 2×2 的 PNG，并附带 cICP 块告诉渲染器
 * 这张图用的是 HDR 色彩空间。配合 `background-clip: text` 就能做出
 * 「比白色更亮」的文字；直接把图片铺出来则是一块 HDR 亮板。
 *
 * 注意：
 * - 必须 ≥ 2×2，Safari 会把 1×1 的单帧图片按 SDR 纯色渲染（WebKit 老优化）
 * - 着色时 `background-clip: text` 与 `color: transparent` 必须同时生效，
 *   否则会直接把 HDR 底色铺成一块亮瞎眼的白矩形
 * - 浏览器支持：Chromium 129+ / Safari 26+（更早的版本会按普通 SDR 显示）
 *
 * 参考：https://blog.sfkm.me/p/web-hdr-lyrics
 */

/** SDR 参考白亮度（nits），HDR 倍数都以它为基准 */
export const SDR_WHITE_NITS = 203

/** 默认 HDR 文字亮度：约 4 倍 SDR 白 */
export const HDR_TEXT_NITS = SDR_WHITE_NITS * 4

const CRC_TABLE = (() => {
	const table = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let k = 0; k < 8; k++)
			c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
		table[n] = c >>> 0
	}
	return table
})()

function crc32(bytes: Uint8Array): number {
	let crc = 0xFFFFFFFF
	for (let i = 0; i < bytes.length; i++)
		crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]!) & 0xFF]!
	return (crc ^ 0xFFFFFFFF) >>> 0
}

function adler32(bytes: Uint8Array): number {
	let a = 1
	let b = 0
	for (let i = 0; i < bytes.length; i++) {
		a = (a + bytes[i]!) % 65521
		b = (b + a) % 65521
	}
	return ((b << 16) | a) >>> 0
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
	const out = new Uint8Array(data.length + 12)
	const view = new DataView(out.buffer)
	view.setUint32(0, data.length)
	for (let i = 0; i < 4; i++)
		out[4 + i] = type.charCodeAt(i)
	out.set(data, 8)
	view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
	return out
}

/** PQ（SMPTE ST 2084）编码：把绝对亮度（nits）映射到 0~1 的编码值 */
export function pqEncode(nits: number): number {
	const m1 = 2610 / 16384
	const m2 = 2523 / 32
	const c1 = 3424 / 4096
	const c2 = 2413 / 128
	const c3 = 2392 / 128
	const y = Math.min(1, Math.max(0, nits / 10000)) ** m1
	return ((c1 + c2 * y) / (1 + c3 * y)) ** m2
}

/** zlib（RFC 1950）封装，使用不压缩的 deflate 存储块：图片只有几个像素，没必要引入压缩库 */
function zlibStore(raw: Uint8Array): Uint8Array {
	const blocks = Math.max(1, Math.ceil(raw.length / 65535))
	const out = new Uint8Array(2 + raw.length + blocks * 5 + 4)
	out[0] = 0x78
	out[1] = 0x01
	let offset = 2
	let position = 0
	for (let block = 0; block < blocks; block++) {
		const length = Math.min(65535, raw.length - position)
		out[offset++] = block === blocks - 1 ? 1 : 0
		out[offset++] = length & 0xFF
		out[offset++] = (length >>> 8) & 0xFF
		out[offset++] = ~length & 0xFF
		out[offset++] = (~length >>> 8) & 0xFF
		out.set(raw.subarray(position, position + length), offset)
		offset += length
		position += length
	}
	new DataView(out.buffer).setUint32(offset, adler32(raw))
	return out.subarray(0, offset + 4)
}

function bytesToBase64(bytes: Uint8Array): string {
	let binary = ''
	for (let i = 0; i < bytes.length; i++)
		binary += String.fromCharCode(bytes[i]!)
	return btoa(binary)
}

function hexToRgb(color: string): [number, number, number] {
	const hex = color.trim().replace(/^#/, '')
	const full = hex.length === 3
		? hex.split('').map(ch => ch + ch).join('')
		: hex.padEnd(6, '0').slice(0, 6)
	const value = Number.parseInt(full, 16)
	if (Number.isNaN(value))
		return [255, 255, 255]
	return [(value >> 16) & 0xFF, (value >> 8) & 0xFF, value & 0xFF]
}

/** sRGB 通道 → 线性光 */
function srgbToLinear(channel: number): number {
	const value = channel / 255
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export interface HdrPngOptions {
	/** 峰值亮度（nits），例如 4 倍 SDR 白 ≈ 812 */
	nits?: number
	/** 亮板的颜色，HDR 亮度按该颜色的线性比例分配 */
	color?: string
	/** 图片边长；Safari 需要 ≥ 2 才不会退化成 SDR 纯色 */
	size?: number
}

const pngCache = new Map<string, string>()

/**
 * 生成一张 cICP 标记为 BT.2020 + PQ 的纯色 PNG（data URL）。
 * 像素只有几个，每次按需生成并缓存，避免打包静态资源。
 */
export function hdrPngDataUrl(options: HdrPngOptions = {}): string {
	const { nits = HDR_TEXT_NITS, color = '#ffffff', size = 2 } = options
	const key = `${Math.round(nits)}|${color}|${size}`
	const cached = pngCache.get(key)
	if (cached)
		return cached

	const [r, g, b] = hexToRgb(color)
	const rgb = [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)].map(channel =>
		Math.round(pqEncode(nits * channel) * 255),
	)
	const pixel = [rgb[0]!, rgb[1]!, rgb[2]!, 255]

	// 每行：1 字节过滤器（0=None）+ size 个 RGBA 像素
	const stride = 1 + size * 4
	const raw = new Uint8Array(stride * size)
	for (let y = 0; y < size; y++) {
		const row = y * stride
		for (let x = 0; x < size; x++)
			raw.set(pixel, row + 1 + x * 4)
	}

	const signature = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
	const ihdr = new Uint8Array(13)
	const ihdrView = new DataView(ihdr.buffer)
	ihdrView.setUint32(0, size)
	ihdrView.setUint32(4, size)
	ihdr[8] = 8 // 位深
	ihdr[9] = 6 // RGBA
	// 10~12：压缩 / 过滤 / 隔行，均为 0
	// cICP：色彩原色 9（BT.2020）、传递函数 16（PQ）、矩阵 0（RGB）、全范围 1
	const cicp = new Uint8Array([9, 16, 0, 1])
	const parts = [
		signature,
		pngChunk('IHDR', ihdr),
		pngChunk('cICP', cicp),
		pngChunk('IDAT', zlibStore(raw)),
		pngChunk('IEND', new Uint8Array(0)),
	]
	const total = parts.reduce((sum, part) => sum + part.length, 0)
	const png = new Uint8Array(total)
	let offset = 0
	for (const part of parts) {
		png.set(part, offset)
		offset += part.length
	}

	const url = `data:image/png;base64,${bytesToBase64(png)}`
	pngCache.set(key, url)
	return url
}

/** HDR 文字用的 CSS `background-image` 值（配合 `background-clip: text`） */
export function hdrTextBackground(nits: number = HDR_TEXT_NITS, color = '#ffffff'): string {
	return `url("${hdrPngDataUrl({ nits, color })}")`
}

/** 当前屏幕 / 浏览器是否允许显示超出 SDR 白的亮度 */
export function isHdrDisplay(): boolean {
	return typeof window !== 'undefined' && 'matchMedia' in window && window.matchMedia('(dynamic-range: high)').matches
}
