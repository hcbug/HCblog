/**
 * 歌词情绪分析：不依赖 AI，用一些轻量规则给每一行歌词打「情绪标签」，
 * 供播放器决定放大、抖动、变暗、点题高亮（HDR）等特效。
 *
 * - 全曲重复次数最多的长句视为副歌（点题句），亮度拉到最高；
 * - 感叹句视为强调句，抖动 + 提亮；
 * - 省略号 / 短句视为呢喃，压低亮度；
 * - 其余为普通行。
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

/** 分析整首歌的歌词，返回与入参等长的特效数组 */
export function analyzeLyricEffects(lines: LrcLine[]): LyricEffect[] {
	const norms = lines.map(line => normalize(line.text))
	const counts = new Map<string, number>()
	for (const text of norms) {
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
		let kind: LyricEffectKind = 'normal'
		let intensity = 0.25

		if (spotLines.has(index)) {
			kind = 'spot'
			intensity = 1
		}
		else if (/[！!]/.test(text)) {
			kind = 'emphasis'
			intensity = 0.75
		}
		else if (/…|\.{3,}/.test(text) || /^[（(].*[）)]$/.test(text)) {
			kind = 'whisper'
			intensity = 0.32
		}
		else if (norm.length <= 2) {
			intensity = 0.15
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
