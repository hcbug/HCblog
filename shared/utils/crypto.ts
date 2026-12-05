/**
 * 计算字符串的 SHA-256 十六进制摘要。
 * 同时兼容浏览器（Web Crypto）与 Node.js 24+（全局 crypto.subtle）。
 */
export async function sha256Hex(text: string) {
	const data = new TextEncoder().encode(text)
	const digest = await crypto.subtle.digest('SHA-256', data)
	return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** 归一化十六进制摘要：去空白、去 0x 前缀、转小写 */
export function normalizeHex(hex: string) {
	return hex.trim().replace(/^0x/i, '').toLowerCase()
}
