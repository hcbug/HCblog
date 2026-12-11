/**
 * 歌词情绪分析：不依赖 AI，用轻量规则给每一行歌词打「情绪标签」，
 * 供播放器决定放大、抖动、呢喃、点题句聚焦、唱完消散等特效。
 *
 * 规则思路（按情绪而不是按行号）：
 * - 全曲重复次数最多的长句视为副歌（点题句），所有出现都聚焦，亮度最高；
 * - 点题句前一句是情绪堆叠，标记强调；后一句是余韵，标记呢喃；
 * - 感叹号 → 强调（放大 + 抖动）；
 * - 问号 / 省略号 / 括号短句 → 呢喃（压低、虚化）；
 * - 很短的句子 → 弱化，长句 → 正常铺陈。
 */

import type { LrcLine } from './lyric'

export type LyricEffectKind = 'normal' | 'emphasis' | 'whisper' | 'spot'

export interface LyricEffect {
	kind: LyricEffectKind
	/** HDR 亮度倍数（相对 SDR 白），1 表示普通白色 */
	hdrTimes: number
	/** 0~1 的强度，用于抖动、缩放、模糊的幅度 */
	intensity: number
	/** 唱完后是否允许消散（点题句保留在灯下） */
	dissolve: boolean
}

export const DEFAULT_EFFECT: LyricEffect = {
	kind: 'normal',
	hdrTimes: 4,
	intensity: 0.25,
	dissolve: true,
}

const PUNCT_RE = /[\s，。、！？!?…~～·,.;:：；'"“”‘’()（）\-—]/g

function normalize(text: string): string {
	return text.replace(PUNCT_RE, '').toLowerCase()
}

/** 判断是不是「一句歌词」而不是作词/作曲之类的信息行 */
function isLyricLine(line: LrcLine): boolean {
	const text = line.text.trim()
	if (!text)
		return false
	return !/^(?:作词|作曲|编曲|混音|录音|母带|制作人|词|曲|演唱|op|sp|lyric|compose|arrange|mix)\b/i.test(text.replace(/[\s:：]/g, ' '))
}

export function analyzeLyricEffects(lines: LrcLine[]): LyricEffect[] {
	const norms = lines.map(line => normalize(line.text))
	const counts = new Map<string, number>()
	for (let i = 0; i < norms.length; i++) {
		// 背景人声不计入副歌统计，避免「啦啦啦」被当成点题句
		if (lines[i]?.background)
			continue
		const text = norms[i]!
		if (text.length >= 2)
			counts.set(text, (counts.get(text) ?? 0) + 1)
	}

	// 重复最多的长句当作副歌；同频时取更长的句子，避免「啦啦啦」抢戏
	let chorus = ''
	let chorusCount = 0
	for (const [text, count] of counts) {
		if (count > chorusCount || (count === chorusCount && text.length > chorus.length)) {
			chorus = text
			chorusCount = count
		}
	}

	const spotLines = new Set<number>()
	if (chorusCount >= 2 && chorus.length >= 3) {
		norms.forEach((text, index) => {
			if (text === chorus)
				spotLines.add(index)
		})
	}

	return lines.map((line, index) => {
		const text = line.text.trim()
		const norm = norms[index] ?? ''

		if (!isLyricLine(line) || line.background) {
			// 署名行与背景人声：只做淡淡的小字陪衬，不加情绪特效
			return { kind: 'whisper', hdrTimes: 1.6, intensity: 0.1, dissolve: false }
		}

		let kind: LyricEffectKind = 'normal'
		let intensity = 0.28

		if (spotLines.has(index)) {
			kind = 'spot'
			intensity = 1
		}
		else if (/[！!]/.test(text) || /!(?:\s|$)/.test(text)) {
			kind = 'emphasis'
			intensity = 0.82
		}
		else if (/[？?…]|\.{3,}/.test(text)) {
			kind = 'whisper'
			intensity = 0.42
		}
		else if (spotLines.has(index + 1)) {
			// 副歌前的情绪堆叠
			kind = 'emphasis'
			intensity = 0.6
		}
		else if (spotLines.has(index - 1)) {
			// 副歌后的余韵
			kind = 'whisper'
			intensity = 0.5
		}
		else if (norm.length <= 2) {
			intensity = 0.16
		}
		else if (norm.length >= 18) {
			intensity = 0.34
		}

		const hdrTimes = kind === 'spot'
			? 16
			: kind === 'emphasis'
				? 6
				: kind === 'whisper'
					? 2.5
					: 4

		return { kind, hdrTimes, intensity, dissolve: kind !== 'spot' }
	})
}
