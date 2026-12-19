/**
 * 歌词解析工具（纯函数，供播放器使用）：
 * - LRC / YRC / 翻译行 / 罗马音解析
 * - 无官方逐字时间轴时，按字符权重合成卡拉OK节奏
 * - 过滤作词/作曲等非歌词行（首尾裁剪），避免它们出现在歌词舞台里
 */

/** 声部对齐：主唱靠左、对唱靠右、合唱居中 */
export type SingerAlign = 'left' | 'right' | 'center'

/** 一个演唱者 / 声部（来自 TTML 的 ttm:agent） */
export interface SingerInfo {
	id: string
	name?: string
	color: string
	align: SingerAlign
	/** 多人合唱（group / 多 agent） */
	isGroup?: boolean
	members?: string[]
}

export interface WordSeg {
	text: string
	start: number
	dur: number
	/** 该词的注音（自动生成的拼音 / 音标；TTML / 网易云罗马音走整行再分配） */
	pron?: string
}

export interface LrcLine {
	time: number
	text: string
	words: WordSeg[]
	/** 翻译行 */
	trans?: string
	/** 罗马音/音译行（网易云 romalrc 或 TTML x-roman） */
	roma?: string
	/** 自动生成的注音（普通话拼音等，由播放器按需补全） */
	pron?: string
	/** 声部（TTML 多声部解析结果） */
	singer?: SingerInfo
	/** 背景人声（跟随所属主唱行的小字行） */
	background?: boolean
	/** 背景人声所属主唱行的起始时间，用于渲染时成组对齐 */
	bgOwnerTime?: number
}

/** 纯文本歌词行（翻译、罗马音共用） */
interface PlainLyricLine {
	time: number
	text: string
}

const CJK_RE = /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/
const PUNCT_RE = /[，。、！？…～·；;：:,.'"“”‘’!?()（）<>《》【】[\]&*+=_~-]/

function isPunct(ch: string) {
	return PUNCT_RE.test(ch)
}

/** 把一行歌词切分成卡拉OK单元：汉字逐字、西文按词（保留词间空格，避免单词粘连） */
export function tokenizeLine(text: string): string[] {
	const units: string[] = []
	let current = ''
	let currentIsCjk = false

	const flush = (keepSpace = false) => {
		if (current)
			units.push(keepSpace ? `${current} ` : current)
		current = ''
	}

	for (const ch of text) {
		if (/\s/.test(ch)) {
			// 空格并入前一个词（中文歌词里有意保留的空格同样处理）
			flush(true)
			continue
		}
		if (isPunct(ch)) {
			if (current)
				current += ch
			continue
		}
		const cjk = CJK_RE.test(ch)
		if (!current) {
			current = ch
			currentIsCjk = cjk
			continue
		}
		if (cjk || currentIsCjk) {
			flush()
			current = ch
			currentIsCjk = cjk
			continue
		}
		current += ch
	}
	flush()
	return units
}

/** 没有官方逐字时间轴时，按单元权重把行时长摊到每个字/词上 */
export function synthesizeWords(text: string, start: number, dur: number): WordSeg[] {
	const units = tokenizeLine(text)
	const weights = units.map((unit) => {
		const cjkCount = [...unit].filter(ch => CJK_RE.test(ch)).length
		return cjkCount > 0 ? cjkCount : Math.max(1, Math.ceil(unit.trim().length / 2))
	})
	const total = weights.reduce((a, b) => a + b, 0) || 1
	let cursor = start
	return units.map((unit, index) => {
		const seg = { text: unit, start: cursor, dur: (weights[index] ?? 1) / total * dur }
		cursor += seg.dur
		return seg
	})
}

/** 解析官方 YRC 逐字歌词：[start,dur](字)(字时长)... */
export function parseYrc(yrc: string): LrcLine[] {
	const lines: LrcLine[] = []
	for (const raw of yrc.split('\n')) {
		const head = raw.match(/^\[(\d+),(\d+)\](.*)$/)
		if (!head)
			continue
		const start = Number(head[1]) / 1000
		const rest = head[3] ?? ''
		const words: WordSeg[] = []
		let cursor = start
		const segRe = /([^(]+)\((\d+)(?:,\d+)?\)/g
		for (const match of rest.matchAll(segRe)) {
			// 保留原始文本（含空格），只跳过完全为空的段
			const text = match[1] ?? ''
			const dur = Number(match[2]) / 1000
			if (text.trim()) {
				words.push({ text, start: cursor, dur })
				cursor += dur
			}
			else if (text) {
				// 纯空格段也保留时值，但不单独作为高亮单元
				cursor += dur
				const last = words[words.length - 1]
				if (last)
					last.text += text
				else
					words.push({ text, start: cursor - dur, dur })
			}
		}
		if (!words.length) {
			const text = rest.replace(/[()]/g, '').trim()
			if (text)
				words.push({ text, start, dur: Number(head[2]) / 1000 })
		}
		if (!words.length)
			continue
		lines.push({ time: start, text: words.map(w => w.text).join(''), words })
	}
	return lines
}

/** 解析 LRC 并合成逐字节奏，附带匹配翻译行与罗马音 */
export function parseLrcWithWords(lrc: string, tlyric?: string, romalrc?: string): LrcLine[] {
	const rawLines: { time: number, text: string }[] = []
	for (const raw of lrc.split('\n')) {
		const matches = [...raw.matchAll(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)]
		const text = raw.replace(/\[[^\]]*\]/g, '').trim()
		if (!matches.length || !text)
			continue
		for (const match of matches) {
			const min = Number(match[1])
			const sec = Number(match[2])
			const frac = match[3] ? Number(match[3]) / 10 ** match[3].length : 0
			rawLines.push({ time: min * 60 + sec + frac, text })
		}
	}
	rawLines.sort((a, b) => a.time - b.time)

	const lines = rawLines.map((line, index) => {
		const nextTime = rawLines[index + 1]?.time ?? line.time + 8
		const dur = Math.min(Math.max(nextTime - line.time, 0.4), 8)
		return {
			time: line.time,
			text: line.text,
			words: synthesizeWords(line.text, line.time, dur),
		}
	})
	return attachSidecars(lines, tlyric, romalrc)
}

/** 解析纯 LRC（不含逐字合成），用于翻译行等 */
export function parseLrcPlain(lrc: string): { time: number, text: string }[] {
	const lines: { time: number, text: string }[] = []
	for (const raw of lrc.split('\n')) {
		const match = raw.match(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\](.*)/)
		if (!match)
			continue
		const text = match[4]?.trim()
		if (!text)
			continue
		const frac = match[3] ? Number(match[3]) / 10 ** match[3].length : 0
		lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + frac, text })
	}
	return lines.sort((a, b) => a.time - b.time)
}

const CJK_CHAR_RE = /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/
/** 只有一个西文单词的行（如歌手名 Ronghao / Gigi），用于裁掉开头的署名行 */
const SINGLE_LATIN_NAME_RE = /^[A-Z][A-Z0-9.'’·-]{0,20}$/i
/** 区分大小写的英文艺人名行（Ronghao / Gigi），用于摘掉对唱歌词里的声部标记 */
const LATIN_NAME_LINE_RE = /^[A-Z][A-Za-z0-9.'’·-]{0,20}$/

/** 把翻译行 / 罗马音按时间就近贴到主歌词上（YRC 与 LRC 两条路径共用） */
export function attachSidecars(lines: LrcLine[], tlyric?: string, romalrc?: string): LrcLine[] {
	const trans = tlyric ? parseLrcPlain(tlyric) : []
	const roma = romalrc ? parseLrcPlain(romalrc) : []
	const hasCjk = lines.some(line => CJK_CHAR_RE.test(line.text))

	// 网易云对唱歌词会把歌手的英文名（Ronghao / Gigi）单独插成一行，
	// 这里把它们从主歌词和音译里一起摘掉；只认「时间与大小写都完全相同」的标记，避免误伤英文歌词。
	const singerTags = new Set<string>()
	if (hasCjk && roma.length) {
		const romaByTime = new Map<number, string>()
		for (const item of roma) {
			const key = Math.round(item.time * 100)
			if (!romaByTime.has(key))
				romaByTime.set(key, item.text.trim())
		}
		for (const line of lines) {
			const text = line.text.trim()
			if (!LATIN_NAME_LINE_RE.test(text))
				continue
			if (romaByTime.get(Math.round(line.time * 100)) === text)
				singerTags.add(text)
		}
	}

	const body = singerTags.size ? lines.filter(line => !singerTags.has(line.text.trim())) : lines
	const cleanTrans = hasCjk ? trans.filter(item => !LATIN_NAME_LINE_RE.test(item.text.trim())) : trans
	const cleanRoma = hasCjk
		? roma.filter(item => !LATIN_NAME_LINE_RE.test(item.text.trim()) && !singerTags.has(item.text.trim()))
		: roma
	if (!cleanTrans.length && !cleanRoma.length)
		return body

	const pick = (pool: PlainLyricLine[], index: number): PlainLyricLine | undefined => {
		const time = body[index]?.time ?? 0
		let candidate: PlainLyricLine | undefined
		for (let i = 0; i < pool.length; i++) {
			const item = pool[i]!
			const distance = Math.abs(item.time - time)
			if (distance <= 0.6 && (!candidate || distance < Math.abs(candidate.time - time)))
				candidate = item
			if (item.time > time + 0.6)
				break
		}
		return candidate
	}

	return body.map((line, index) => ({
		...line,
		trans: line.trans ?? pick(cleanTrans, index)?.text,
		roma: line.roma ?? pick(cleanRoma, index)?.text,
	}))
}

/** 作词/作曲/编曲之类的信息行：不是歌词，不该出现在歌词舞台 */
const CREDIT_RE = /^(?:作词|作曲|编曲|制作人|出品人?|监制|发行人?|录音师?|混音师?|母带|吉他|贝斯|[鼓词曲]|键盘|弦乐|和声|配唱|人声编辑|统筹|策划|营销|视觉|封面|原唱|翻唱|演唱|OP|SP|Producer|Composer|Arranger|Lyricist|Mixing|Mastering)\s*[:：]/i
const CREDIT_INLINE_RE = /(?:^|\s)(?:作词|作曲|编曲|制作人|出品|发行|监制|录音|混音|母带)\s*[:：]/
const TRAILING_CREDIT_RE = /^(?:未经许可|未经授权|版权所有|本歌曲|本专辑|禁止|特别鸣谢|鸣谢|暂无歌词|纯音乐|请欣赏|OP\s*[:：]|SP\s*[:：])/i

function isCreditLine(text: string): boolean {
	const value = text.trim()
	if (!value)
		return true
	return CREDIT_RE.test(value) || CREDIT_INLINE_RE.test(value) || TRAILING_CREDIT_RE.test(value)
}

/**
 * 去掉开头和结尾的非歌词行（作词/作曲/歌手署名/未经许可…）。
 * 只裁剪首尾，避免误删正文里恰好带冒号的歌词；
 * 纯西文署名行只在「后面的歌词含中日韩文字」时裁掉，避免误伤英文歌。
 */
export function filterCreditLines(lines: LrcLine[]): LrcLine[] {
	let start = 0
	let end = lines.length
	while (start < end && isCreditLine(lines[start]!.text))
		start++
	while (end > start && isCreditLine(lines[end - 1]!.text))
		end--

	let body = lines.slice(start, end)
	const hasCjk = body.some(line => CJK_CHAR_RE.test(line.text))
	if (hasCjk) {
		let first = 0
		while (first < body.length && SINGLE_LATIN_NAME_RE.test(body[first]!.text.trim()))
			first++
		let last = body.length
		while (last > first && SINGLE_LATIN_NAME_RE.test(body[last - 1]!.text.trim()))
			last--
		if (first > 0 || last < body.length)
			body = body.slice(first, last)
	}

	// 中间的纯信息行（如重复的作词信息）也一并去掉
	return body.filter(line => !CREDIT_RE.test(line.text.trim()))
}
