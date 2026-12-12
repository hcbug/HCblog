/**
 * 歌词情绪与特效分析：不依赖 AI，用轻量规则给每一行、每一个词打「特效标签」，
 * 供播放器决定放大、心跳、波浪、颤音、呐喊、柔光、流光、由虚到实、聚光灯、
 * 镜头推近、消散、破碎、约定下划线等演出。
 *
 * 两层标签：
 * - 行级（LyricEffectKind）：整行怎么演。点题句 spotlight 与副歌起点镜头推近
 *   由播放器自动判定，其余情绪标签交给规则 / AI；
 * - 词级（WordEffectKind）：笔画级的小动作，比如「心」跳一下、「碎」裂开、
 *   「约定」画一条下划线再散掉。
 *
 * AI（server/api/lyric-ai.post.ts）只挑行号 / 词号 / 特效名，不改歌词与时间轴；
 * 这里产出的结果就是 AI 不可用时的兜底，也是喂给 AI 的结构化标注。
 */

import type { LrcLine } from './lyric'

export type LineEffectKind
	= | 'normal'
		| 'whisper'
		| 'spot'
		| 'swell'
		| 'heartbeat'
		| 'wave'
		| 'longtone'
		| 'shout'
		| 'glow'
		| 'shimmer'
		| 'focus'
		| 'dissolve'
		| 'shatter'
		| 'promise'

export type WordEffectKind
	= | 'glow'
		| 'shimmer'
		| 'heartbeat'
		| 'wave'
		| 'focus'
		| 'dissolve'
		| 'shatter'
		| 'underline'
		| 'shake'
		| 'swell'

export interface LyricEffect {
	kind: LineEffectKind
	/** HDR 亮度倍数（相对 SDR 白），1 表示普通白色 */
	hdrTimes: number
	/** 0~1 的强度，用于缩放、抖动、模糊的幅度 */
	intensity: number
	/** 唱完后是否化作飘粒消散 */
	dissolve: boolean
}

export type WordEffects = Record<number, Record<number, WordEffectKind>>

export interface LyricAnalysis {
	effects: LyricEffect[]
	words: WordEffects
	/** 副歌起点行号：播放器收到后「镜头推近 + 背景亮一下」 */
	pushLines: number[]
}

const LINE_EFFECT_META: Record<LineEffectKind, { hdrTimes: number, intensity: number, dissolve: boolean }> = {
	normal: { hdrTimes: 4, intensity: 0.25, dissolve: false },
	whisper: { hdrTimes: 2.5, intensity: 0.3, dissolve: false },
	spot: { hdrTimes: 16, intensity: 1, dissolve: false },
	swell: { hdrTimes: 6, intensity: 0.72, dissolve: false },
	heartbeat: { hdrTimes: 6, intensity: 0.85, dissolve: false },
	wave: { hdrTimes: 5, intensity: 0.6, dissolve: false },
	longtone: { hdrTimes: 5, intensity: 0.62, dissolve: false },
	shout: { hdrTimes: 7, intensity: 0.9, dissolve: false },
	glow: { hdrTimes: 4, intensity: 0.5, dissolve: false },
	shimmer: { hdrTimes: 6, intensity: 0.6, dissolve: false },
	focus: { hdrTimes: 4, intensity: 0.5, dissolve: false },
	dissolve: { hdrTimes: 3, intensity: 0.5, dissolve: true },
	shatter: { hdrTimes: 5, intensity: 0.8, dissolve: true },
	promise: { hdrTimes: 4, intensity: 0.5, dissolve: true },
}

export const LINE_EFFECT_KINDS = Object.keys(LINE_EFFECT_META) as LineEffectKind[]

export const WORD_EFFECT_KINDS: WordEffectKind[] = [
	'glow',
	'shimmer',
	'heartbeat',
	'wave',
	'focus',
	'dissolve',
	'shatter',
	'underline',
	'shake',
	'swell',
]

export function createLineEffect(kind: LineEffectKind): LyricEffect {
	const meta = LINE_EFFECT_META[kind] ?? LINE_EFFECT_META.normal
	return { kind, ...meta }
}

export function isLineEffectKind(value: unknown): value is LineEffectKind {
	return typeof value === 'string' && value in LINE_EFFECT_META
}

export function isWordEffectKind(value: unknown): value is WordEffectKind {
	return typeof value === 'string' && (WORD_EFFECT_KINDS as string[]).includes(value)
}

export const DEFAULT_EFFECT: LyricEffect = createLineEffect('normal')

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

/** 词级特效规则：先判断更「具象」的意象（碎 > 心），避免心碎被判成心跳 */
const WORD_RULES: [RegExp, WordEffectKind][] = [
	[/(约定|約定|承诺|承諾|誓言|promise|vow)/i, 'underline'],
	[/([碎破裂崩断斷]|shatter|break)/i, 'shatter'],
	[/(远去|遠去|离开|離開|离别|離別|消逝|消散|散落|fade|away|gone|goodbye)/i, 'dissolve'],
	[/(看不清|看不见|看不見|模糊|失焦|focus|blur)/i, 'focus'],
	[/(心跳|心动|心動|怦|悸|heart|beat)/i, 'heartbeat'],
	[/([蹦跳跃躍]|wave|jump|dance)/i, 'wave'],
	[/([光星阳陽辉輝闪閃]|shine|light|star|spark)/i, 'shimmer'],
	[/(温柔|溫柔|[暖梦夢]|回忆|回憶|remember|memory|dream)/i, 'glow'],
]

function matchWordEffect(text: string): WordEffectKind | null {
	const clean = text.trim()
	if (!clean || clean.length > 12)
		return null
	for (const [re, effect] of WORD_RULES) {
		if (re.test(clean))
			return effect
	}
	return null
}

/** 副歌/点题句：重复出现次数最多的长句，至少出现 2 次 */
function findChorus(lines: LrcLine[]): Set<number> {
	const counts = new Map<string, number>()
	const norms = lines.map(line => normalize(line.text))
	for (let i = 0; i < lines.length; i++) {
		if (lines[i]?.background)
			continue
		const text = norms[i]!
		if (text.length >= 3)
			counts.set(text, (counts.get(text) ?? 0) + 1)
	}
	let chorus = ''
	let best = 0
	for (const [text, count] of counts) {
		if (count > best || (count === best && text.length > chorus.length)) {
			chorus = text
			best = count
		}
	}
	const spots = new Set<number>()
	if (best >= 2) {
		norms.forEach((text, index) => {
			if (text === chorus && !lines[index]?.background)
				spots.add(index)
		})
	}
	return spots
}

/** 词级标签：每行最多 2 个词，全曲最多 28 个，够用又不会满屏乱动 */
function analyzeWords(lines: LrcLine[], spotLines: Set<number>): WordEffects {
	const result: WordEffects = {}
	let budget = 28
	lines.forEach((line, lineIndex) => {
		if (budget <= 0 || line.background || !line.words.length)
			return
		let used = 0
		const row: Record<number, WordEffectKind> = {}
		for (let wi = 0; wi < line.words.length; wi++) {
			if (used >= 2 || budget <= 0)
				break
			const word = line.words[wi]
			if (!word)
				continue
			const effect = matchWordEffect(word.text)
			if (!effect)
				continue
			// 点题句整行已经有聚光灯，词级只留很轻的柔光，避免糊成一团
			row[wi] = spotLines.has(lineIndex) && effect !== 'glow' ? 'glow' : effect
			used++
			budget--
		}
		if (Object.keys(row).length)
			result[lineIndex] = row
	})
	return result
}

/** 行级兜底规则：只挑情绪非常明确的句子，其余保持普通 */
function pickLineEffect(line: LrcLine, spotLines: Set<number>, pushLines: Set<number>, index: number): LineEffectKind {
	if (!isLyricLine(line) || line.background)
		return 'whisper'
	if (spotLines.has(index))
		return 'spot'
	const text = line.text.trim()
	if (/[！!]/.test(text))
		return 'shout'
	if (/[？?…]|\.{3,}/.test(text))
		return 'whisper'
	const last = line.words[line.words.length - 1]
	if (last && last.dur >= 1.1)
		return 'longtone'
	if (/看不清|看不见|看不見|模糊/.test(text))
		return 'focus'
	if (/约定|約定|承诺|承諾|誓言/.test(text))
		return 'promise'
	if (/心碎|碎裂|破碎|崩塌/.test(text))
		return 'shatter'
	if (/远去|遠去|离开|離開|消逝|消散/.test(text))
		return 'dissolve'
	if (pushLines.has(index))
		return 'swell'
	return 'normal'
}

export function analyzeLyrics(lines: LrcLine[]): LyricAnalysis {
	const spotLines = findChorus(lines)

	// 副歌起点：点题句第一次出现（或上一次不是点题句）的那一行
	const pushSet = new Set<number>()
	let lastWasSpot = false
	lines.forEach((_, index) => {
		const isSpot = spotLines.has(index)
		if (isSpot && !lastWasSpot && pushSet.size < 4)
			pushSet.add(index)
		lastWasSpot = isSpot
	})

	const effects = lines.map((line, index) => createLineEffect(pickLineEffect(line, spotLines, pushSet, index)))
	return {
		effects,
		words: analyzeWords(lines, spotLines),
		pushLines: [...pushSet],
	}
}

/** 只有一句歌词时的空分析（骨架/空状态用） */
export function emptyAnalysis(length = 0): LyricAnalysis {
	return {
		effects: Array.from({ length }, () => createLineEffect('normal')),
		words: {},
		pushLines: [],
	}
}
