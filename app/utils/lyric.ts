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
	// 行首的标点（「（」「“」等）先攒着，挂到第一个字上，不能像以前那样直接丢掉
	let pending = ''

	const flush = (keepSpace = false) => {
		if (current)
			units.push(keepSpace ? `${current} ` : current)
		else if (pending)
			units.push(pending)
		current = ''
		pending = ''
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
			else
				pending += ch
			continue
		}
		const cjk = CJK_RE.test(ch)
		if (!current) {
			current = pending + ch
			pending = ''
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

/** 对话体歌词里的声部标记：「洛天依：」「亚细亚：」整行，或「洛：活下去」「（亚：……）」行首 */
const SPEAKER_ONLY_RE = /^[（(]?([^：:（）()\n]{1,12})[:：][）)]?$/
const SPEAKER_PREFIX_RE = /^([（(]?)([^：:（）()\n]{1,12})[:：](.+)$/
/** 常见的「不是人名」开头，避免把「我说：」这类歌词误当声部标记 */
const SPEAKER_STOP_RE = /^(?:[我你他她它这那谁注]|我们|你们|他们|她们|这个|那个|什么|为什么|因为|所以|但是|如果|然后|还有|就是|只是|一个|一切|时间|现在|今天|明天|昨天|曾经|也许|可能|其实|真的|对的|错的|我说|你说|他说|她说|谁说|听说|据说|传说|原文|译文|备注|旁白|独白|内心|os|p\.?s\.?|tip|note)$/i
/** 句首/句尾的演唱分工标记：（合）、（合唱）、（伴唱）…… */
const PERFORMANCE_TAG_RE = /^\s*[（(](?:合|合唱|齐唱|全体|众人|伴唱|和声|和音|念白|独白)[）)]\s*|\s*[（(](?:合|合唱|齐唱|全体|众人|伴唱|和声|和音|念白|独白)[）)]\s*$/g

interface TimedText {
	time: number
	text: string
	trans?: string
}

function isSpeakerName(name: string): boolean {
	const value = name.trim()
	return value.length > 0 && value.length <= 10 && /^[a-z\u3400-\u9FFF]/i.test(value) && !SPEAKER_STOP_RE.test(value)
}

/**
 * 去掉对话体 LRC 里的声部标记：
 * 整行只有「洛天依：」「亚细亚：」的删掉；「洛：活下去」只留「活下去」；
 * 「（亚：不想活成没用的零件）」保留原括号，只去掉「亚：」。
 * 只认在全曲里重复出现、或是整行标记简称的标签，避免误伤偶尔带冒号的歌词。
 */
function stripSpeakerLabels<T extends TimedText>(rows: T[]): T[] {
	const standalone = new Map<string, number>()
	const prefixed = new Map<string, number>()
	for (const row of rows) {
		const text = row.text.trim()
		const only = text.match(SPEAKER_ONLY_RE)
		const onlyName = only?.[1]?.trim()
		if (onlyName && isSpeakerName(onlyName))
			standalone.set(onlyName, (standalone.get(onlyName) ?? 0) + 1)
		const prefix = text.match(SPEAKER_PREFIX_RE)
		const prefixName = prefix?.[2]?.trim()
		if (prefixName && isSpeakerName(prefixName))
			prefixed.set(prefixName, (prefixed.get(prefixName) ?? 0) + 1)
	}
	const total = new Map<string, number>()
	for (const [name, count] of standalone)
		total.set(name, (total.get(name) ?? 0) + count)
	for (const [name, count] of prefixed)
		total.set(name, (total.get(name) ?? 0) + count)
	const standaloneNames = [...standalone.keys()]
	const labels = new Set<string>()
	for (const [name, count] of total) {
		if (count < 2)
			continue
		const shortForFullName = standaloneNames.some(full => full.length > name.length && (full.startsWith(name) || full.endsWith(name)))
		if (standalone.has(name) || shortForFullName || standaloneNames.length === 0)
			labels.add(name)
	}

	const output: T[] = []
	for (const row of rows) {
		let text = row.text.trim()
		const only = text.match(SPEAKER_ONLY_RE)
		if (only && labels.has(only[1]!.trim()))
			continue
		const prefix = text.match(SPEAKER_PREFIX_RE)
		if (prefix && labels.has(prefix[2]!.trim())) {
			const lead = prefix[1] ?? ''
			let rest = prefix[3]!.trim()
			if (lead) {
				// 「（亚：……」只摘掉标签，保留外面的括号
				if (!/[）)]$/.test(rest))
					rest += lead === '（' ? '）' : ')'
				rest = `${lead}${rest}`
			}
			text = rest
		}
		text = text.replace(PERFORMANCE_TAG_RE, '').trim()
		if (text)
			output.push({ ...row, text })
	}
	return output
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
	// 合并型 LRC（meting 的 type=lrc 回退）会把翻译用括号拼在原文后面；有独立 tlyric 时不用拆
	const rows = tlyric?.trim() ? rawLines : splitInlineTranslations(rawLines)

	// 时长按原始行距算：删掉整行的「洛天依：」之后，前一句仍应在标记的时间收尾
	const timed = rows.map((line, index) => {
		const nextTime = rows[index + 1]?.time ?? line.time + 8
		const dur = Math.min(Math.max(nextTime - line.time, 0.4), 8)
		return { ...line, dur }
	})
	const lines = stripSpeakerLabels(timed).map(({ time, text, dur, trans }) => ({
		time,
		text,
		...(trans ? { trans } : {}),
		words: synthesizeWords(text, time, dur),
	}))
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

const INLINE_TRANS_RE = /^(.*?)[（(]([^()（）]+)[）)]\s*$/u
const KANA_CHAR_RE = /[\u3040-\u30FF]/
const HAN_CHAR_RE = /[\u3400-\u9FFF\uAC00-\uD7AF]/
const LATIN_CHAR_RE = /[a-z]/i

function splitInlineTranslation(text: string): { text: string, trans: string } | null {
	const match = text.match(INLINE_TRANS_RE)
	if (!match)
		return null
	const base = match[1]?.trim() ?? ''
	const trans = match[2]?.trim() ?? ''
	if (!base || !trans || base === trans)
		return null
	if (!/[a-z\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/i.test(trans))
		return null
	return { text: base, trans }
}

/**
 * 拆分合并型 LRC 里的内联翻译：`君は超主人公 (你就是超级主角)` → `君は超主人公` + `trans`。
 * 一些 meting 实例的 type=lrc 会把 tlyric 直接括号拼进原文。
 *
 * 只把「换书写系统且像整句翻译」的括号尾注当译文：
 * 日/英文原文 + 中文译文（至少两个汉字），或中/日文原文 + 成句英文译文；
 * 普通歌词里的 `(Oh yeah)`、`（笑）` 等短语气词不会被误拆。
 */
export function splitInlineTranslations<T extends { text: string }>(rows: T[]): (T & { trans?: string })[] {
	const candidates = rows.map(row => splitInlineTranslation(row.text))
	let lyricCount = 0
	let strong = 0
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i]!
		if (isCreditLine(row.text))
			continue
		lyricCount++
		const found = candidates[i]
		if (!found)
			continue
		const baseKana = KANA_CHAR_RE.test(found.text)
		const baseHan = HAN_CHAR_RE.test(found.text)
		const baseLatin = LATIN_CHAR_RE.test(found.text)
		const transLatin = LATIN_CHAR_RE.test(found.trans)
		const hanCount = found.trans.match(/[\u3400-\u9FFF\uAC00-\uD7AF]/g)?.length ?? 0
		const latinWords = found.trans.match(/[a-z]{2,}/gi)?.length ?? 0
		const latinLetters = found.trans.replace(/[^a-z]/gi, '').length
		// 中文译文：原文带假名或拉丁字母（日文/英文歌），且译文至少两个汉字
		const chineseTrans = hanCount >= 2 && (baseKana || baseLatin)
		// 英文译文：仅当它像一句完整的话（至少 3 个词、12 个字母），不是 (Oh yeah) 这种垫词
		const englishTrans = transLatin && latinWords >= 3 && latinLetters >= 12 && (baseKana || baseHan)
		const switched = chineseTrans || englishTrans
		if (switched)
			strong++
	}
	if (strong < 2 || strong < Math.ceil(lyricCount * 0.08))
		return rows as (T & { trans?: string })[]
	return rows.map((row, index) => {
		const found = candidates[index]
		if (!found || isCreditLine(row.text))
			return row
		return { ...row, text: found.text, trans: (row as { trans?: string }).trans ?? found.trans }
	})
}

/**
 * 把翻译行 / 罗马音按时间就近贴到主歌词上（YRC 与 LRC 两条路径共用）。
 * 传入原始 LRC 时，会把「一条 LRC 行被 TTML 拆成多行」的罗马音按字位切回各子行：
 * 例如 LRC「永远的紫荆花 要飞翔啊 纵有浪花」配 14 个粤语音节、TTML 拆成三行，
 * 直接整条贴给第一行会把 14 个音节塞进 6 个字里，注音列被撑宽导致整句换行。
 */
export function attachSidecars(lines: LrcLine[], tlyric?: string, romalrc?: string, originLrc?: string): LrcLine[] {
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

	// TTML 的分行靠字位对齐，而不是靠时间（后续子行的时间离原 LRC 行很远）
	const handledRoma = new Set<number>()
	const splitRoma = new Map<number, string>()
	if (originLrc && cleanRoma.length && body.length) {
		const plainOrigin = parseLrcPlain(originLrc)
		// 合并型 LRC 的括号译文不是演唱内容，按字位切罗马音前先摘掉
		const origin = stripSpeakerLabels(tlyric?.trim() ? plainOrigin : splitInlineTranslations(plainOrigin))
			.filter(item => !(hasCjk && (LATIN_NAME_LINE_RE.test(item.text.trim()) || singerTags.has(item.text.trim()))))
		const cjkChars = (text: string) => [...text].filter(ch => CJK_RE.test(ch))
		const pickAtTime = (time: number): PlainLyricLine | undefined => {
			let candidate: PlainLyricLine | undefined
			for (const item of cleanRoma) {
				const distance = Math.abs(item.time - time)
				if (distance <= 0.6 && (!candidate || distance < Math.abs(candidate.time - time)))
					candidate = item
				if (item.time > time + 0.6)
					break
			}
			return candidate
		}
		if (origin.length) {
			// 每条 LRC 行占一个时间区间 [本行时间 - 0.6, 下一行时间 - 0.6)，容差与 pick 一致
			const groups = origin.map(() => [] as number[])
			for (let i = 0; i < body.length; i++) {
				const time = body[i]!.time
				let owner = -1
				for (let j = 0; j < origin.length; j++) {
					if (origin[j]!.time - 0.6 <= time)
						owner = j
					else
						break
				}
				if (owner >= 0)
					groups[owner]!.push(i)
			}
			groups.forEach((group, owner) => {
				if (!group.length)
					return
				const originItem = origin[owner]!
				const romaItem = pickAtTime(originItem.time)
				const tokens = romaItem?.text.trim().split(/\s+/).filter(Boolean) ?? []
				const originChars = cjkChars(originItem.text)
				if (!tokens.length || !originChars.length)
					return
				for (const index of group)
					handledRoma.add(index)
				const findChars = (chars: string[], from: number) => {
					for (let k = from; k <= originChars.length - chars.length; k++) {
						if (originChars.slice(k, k + chars.length).join('') === chars.join(''))
							return k
					}
					return -1
				}
				let cursor = 0
				for (const index of group) {
					const lineChars = cjkChars(body[index]!.text)
					if (!lineChars.length)
						continue
					let start = findChars(lineChars, cursor)
					if (start < 0)
						start = findChars(lineChars, 0)
					if (start < 0)
						continue
					const from = Math.round(start / originChars.length * tokens.length)
					const to = Math.round((start + lineChars.length) / originChars.length * tokens.length)
					if (to > from)
						splitRoma.set(index, tokens.slice(from, to).join(' '))
					cursor = start + lineChars.length
				}
			})
		}
	}

	return body.map((line, index) => ({
		...line,
		trans: line.trans ?? pick(cleanTrans, index)?.text,
		roma: line.roma ?? (handledRoma.has(index) ? splitRoma.get(index) : pick(cleanRoma, index)?.text),
	}))
}

/** 作词/作曲/编曲之类的信息行：不是歌词，不该出现在歌词舞台 */
const CREDIT_ROLE_RE = /作词|作詞|作曲|编曲|編曲|制作人|製作人?|制作|出品|监制|監製|总监制|发行|發行|录音|錄音|混音|母带|母帶|吉他|贝斯|貝斯|鼓手?|键盘|鍵盤|弦乐|弦樂|和声|和聲|和音|伴唱|配唱|人声|人聲|调校|調校|调教|調教|后期|後期|剪辑|剪輯|动画|動畫|曲绘|曲繪|插画|插畫|立绘|立繪|画师|畫師|视觉|視覺|封面|摄影|攝影|设计|設計|美术|美術|字幕|翻译|翻譯|校对|校對|顾问|顧問|策划|策劃|企划|企劃|统筹|統籌|推广|推廣|宣发|宣發|营销|營銷|鸣谢|鳴謝|感谢|感謝|致谢|致謝|原唱|翻唱|演唱|录制|錄製|拍摄|拍攝|场地|場地|邮箱|郵箱|OP|SP|Producer|Composer|Arranger|Lyricist|Mixing|Mastering|Recording|Vocal|Guitar|Bass|Drums|Keyboard|Strings|Artwork|Illustration|Design|Animation|Director|Camera|Cinematograph/i
/** 缩写职务名：词/曲/编、词曲编、调、混、PV…（《自由落体》就用这种写法） */
const CREDIT_ABBR_RE = /^(?:[词詞曲编編调調混录錄唱演母鼓琴弦吉贝貝和声聲音译譯绘繪画畫]{1,6}|PV|MV|OP|SP|ED|BGM)$/i
/** 补充的完整职务名（常见但未收进上表） */
const CREDIT_ROLE_EXTRA_RE = /音频|音頻|编辑|編輯|工程师|工程師|助理|制片|製片|执行|執行|联合出品|聯合出品|联合制作|聯合製作|音乐制作|音樂製作|音乐总监|音樂總監|音乐出品|音樂出品|音乐监制|音樂監製|Music by|Music Production|Lyrics|Arranged|Mixed|Mastered|Produced|Vocals|Engineer|Publishing|Label|Management|A&R/i
/** 纯分隔线：—————— / ---- / ====，不是歌词 */
const SEPARATOR_ONLY_RE = /^[\s\-—–_=~·•*＊#]+$/u
/** 一行开头的「角色/工种：」前缀，长度有限，避免把带冒号的完整歌词误判成署名 */
const CREDIT_PREFIX_RE = /^([^：:\n]{1,32}?)\s*[:：]/
const TRAILING_CREDIT_RE = /^(?:未经许可|未经授权|版权所有|本歌曲|本专辑|禁止|特别鸣谢|鸣谢|暂无歌词|纯音乐|请欣赏|OP\s*[:：]|SP\s*[:：])/i
/** 平台企划 / 版权说明之类的无冒号尾注 */
const METADATA_BLOCK_RE = /^(?:(?:网易云音乐|网易云|网易子弹|QQ音乐|酷狗音乐|酷我音乐|咪咕音乐|抖音|快手|哔哩哔哩|bilibili|微博|微信公众号|小红书).{0,60}(?:企划|计划|出品|发行|Vol\.?|合作|呈现|独家|扶持|投稿)|.{0,20}\bVol\.\s*\d+|期待下一个[^，。！？]{0,12}(?:传说|你)|.*(?:欢迎投稿|投稿邮箱|长期扶持))/i

function isCreditRole(role: string): boolean {
	const value = role.trim()
	if (!value)
		return false
	if (CREDIT_ROLE_RE.test(value) || CREDIT_ROLE_EXTRA_RE.test(value))
		return true
	const parts = value.split(/[/／、,，&+＋\s]+/u).filter(Boolean)
	return parts.length > 0 && parts.every(part => CREDIT_ABBR_RE.test(part))
}

function isCreditLine(text: string): boolean {
	const value = text.trim()
	if (!value)
		return true
	if (value.length >= 2 && SEPARATOR_ONLY_RE.test(value))
		return true
	if (TRAILING_CREDIT_RE.test(value) || METADATA_BLOCK_RE.test(value))
		return true
	// 单字缩写：词：/ 曲：/ 编：/ 调：/ 混：/ 鼓：
	if (/^[词詞曲编編调調混录錄唱演鼓]\s*[:：]/u.test(value))
		return true
	const prefix = value.match(CREDIT_PREFIX_RE)?.[1]
	return !!prefix && isCreditRole(prefix)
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
	let creditTime: number | undefined
	while (end > start && isCreditLine(lines[end - 1]!.text)) {
		creditTime = lines[end - 1]!.time
		end--
	}

	let body = lines.slice(start, end)
	// 和片尾署名挤在同一个时间戳的整组行（通常是结尾的台词回顾 / 口号）也不是歌词
	if (creditTime !== undefined) {
		while (body.length && Math.abs(body[body.length - 1]!.time - creditTime) < 0.005)
			body.pop()
	}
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
	return body.filter(line => !isCreditLine(line.text))
}
