/**
 * AMLL / Apple Music 风格 TTML 逐字歌词解析器。
 *
 * 只读文本与时间属性，不把任何内容作为 HTML 插入页面：
 * - `<p begin end ttm:agent="...">` 为一行，带 begin/end 的 `<span>` 为音节；
 * - `<span ttm:role="x-translation">` 为翻译，`<span ttm:role="x-roman">` 为音译；
 * - `<span ttm:role="x-bg">` 为背景人声（解析成独立的小字行，归属所属主唱行）；
 * - `head` 里的 `<ttm:agent type="person|other|group">` 定义声部：person=主唱(左)、
 *   other=对唱(右)、group/多 agent=合唱(居中)；歌手名从 amll:meta artists 依序补全。
 */
import type { LrcLine, SingerInfo, WordSeg } from './lyric'

/** 声部调色板（参考 neo-blog / StarryPlayer 的柔和色系） */
const SOLO_COLORS = ['#7CC7FF', '#FF8FA3', '#5BE0B4', '#FFC46B', '#B79CFF', '#67E0D0', '#FF9077', '#6A9BFF']
const GROUP_COLOR = '#C8B6FF'

export type TtmlSource = 'ttml'

export interface TtmlParseResult {
	lines: LrcLine[]
	/** 是否逐字（TTML 通常都是逐字） */
	wordTimed: boolean
	/** 解析出的声部表（用于渲染歌手名胶囊等） */
	singers: SingerInfo[]
}

/** TTML 时间：hh:mm:ss.fff / mm:ss.fff / ss.fff / 12.3s / 1234ms → 秒；无法解析返回 null */
export function parseTtmlTime(value: string | null): number | null {
	if (!value)
		return null
	const text = value.trim()
	let seconds: number
	if (/^\d+(?:\.\d+)?ms$/.test(text))
		seconds = Number.parseFloat(text) / 1000
	else if (/^\d+(?:\.\d+)?s$/.test(text))
		seconds = Number.parseFloat(text)
	else if (/^\d+(?::\d+){0,2}(?:\.\d+)?$/.test(text))
		seconds = text.split(':').reduce((total, part) => total * 60 + Number.parseFloat(part), 0)
	else
		return null
	if (!Number.isFinite(seconds) || seconds < 0)
		return null
	return Math.round(seconds * 1000) / 1000
}

/** 取带前缀属性的本地名（不同文件的 ttm:/itunes: 前缀写法不一） */
function localAttr(el: Element, localName: string): string | null {
	for (const attribute of Array.from(el.attributes)) {
		const name = (attribute.localName ?? attribute.name).split(':').pop()
		if (name === localName)
			return attribute.value
	}
	return null
}

function childElements(el: Element, localName: string): Element[] {
	return Array.from(el.getElementsByTagName('*')).filter(child => (child.localName ?? child.tagName).split(':').pop() === localName)
}

interface AgentDecl {
	id: string
	type: string
	name?: string
}

function readAgents(doc: Document): { agents: AgentDecl[], artistNames: string[] } {
	const agents: AgentDecl[] = []
	for (const el of childElements(doc.documentElement, 'agent')) {
		const id = localAttr(el, 'id')?.trim()
		if (!id)
			continue
		const nameEls = childElements(el, 'name')
		const full = nameEls.find(nameEl => localAttr(nameEl, 'type') === 'full') ?? nameEls[0]
		agents.push({
			id,
			type: (localAttr(el, 'type') ?? 'person').trim(),
			name: full?.textContent?.trim() || undefined,
		})
	}

	const artistNames: string[] = []
	for (const meta of childElements(doc.documentElement, 'meta')) {
		if (localAttr(meta, 'key') === 'artists') {
			const value = (localAttr(meta, 'value') ?? '').split(/[,，、/]/).map(item => item.trim()).filter(Boolean)
			artistNames.push(...value)
		}
	}
	return { agents, artistNames }
}

/**
 * 网易云 / AMLL 的 artists 顺序通常是「制作人/创作者在前、演唱者在后」，
 * 而 TTML 的 ttm:agent 是「按实际演唱声部」声明的。直接把两者按顺序一一对应
 * 会把 ChiliChill（作者）当成洛天依（演唱）——
 * 所以优先把「歌曲标题里点名的艺人 / 虚拟歌手」排到前面，再分配给未命名声部。
 */
const VIRTUAL_SINGER_RE = /洛天依|言和|乐正绫|乐正龙牙|徵羽摩柯|墨清弦|星尘|心华|海伊|赤羽|诗岸|苍穹|永夜|初音未来|初音ミク|Hatsune\s*Miku|镜音|鏡音|巡音|重音テト|重音Teto|Kasane\s*Teto|歌愛ユキ|歌爱雪|可不|KAFU|星界|裏命|花譜|GUMI|flower|結月ゆかり|紲星あかり|弦巻マキ|音街ウナ|ずんだもん|東北ずん子|東北きりたん|東北イタコ|波音リツ|桃音モモ|弱音ハク|亞北ネル|足立レイ|琴葉茜|琴葉葵|さとうささら|ついなちゃん|小春六花|夏色花梨|花隈千冬|MEIKO|KAITO/i

/** 去掉虚拟歌手网易云账号名里的 Official / 官方 后缀：洛天依Official → 洛天依 */
function cleanSingerName(name: string): string {
	return VIRTUAL_SINGER_RE.test(name) ? name.replace(/\s*(?:Official|官方)$/i, '').trim() || name : name
}

/** 把更像演唱者的艺人排到前面（保持原相对顺序） */
function orderArtistNames(artistNames: string[], title: string): string[] {
	const lowerTitle = title.toLowerCase()
	return artistNames
		.map((name, index) => {
			const core = cleanSingerName(name)
			const namedInTitle = core.length >= 2 && lowerTitle.includes(core.toLowerCase())
			return { name, index, featured: namedInTitle || VIRTUAL_SINGER_RE.test(name) }
		})
		.sort((a, b) => Number(b.featured) - Number(a.featured) || a.index - b.index)
		.map(item => cleanSingerName(item.name))
}

/** 给未命名的独唱声部分配歌手名（v1→第 1 位演唱者，v2→第 2 位…） */
function assignNames(agents: AgentDecl[], artistNames: string[], title = ''): AgentDecl[] {
	const ordered = orderArtistNames(artistNames, title)
	const virtualSingers = ordered.filter(name => VIRTUAL_SINGER_RE.test(name))
	// 虚拟歌手曲目：网易云/AMLL 常把「创作者」和「虚拟歌手」并列在 artists 里，
	// TTML 却只声明一个/几个未命名声部（例如《人是猫》张卡斯/洛天依、《バケモノの唄》Shino/初音ミク）。
	// 只有一个虚拟歌手时，实际演唱者就是 TA，不要把创作者当成歌手。
	if (virtualSingers.length === 1 && ordered.length > 1) {
		const vocalist = cleanSingerName(virtualSingers[0]!)
		return agents.map(agent => (agent.name || agent.type === 'group') ? agent : { ...agent, name: vocalist })
	}
	let soloIndex = 0
	return agents.map((agent) => {
		if (agent.name || agent.type === 'group')
			return agent
		const name = ordered[soloIndex]
		soloIndex++
		return name ? { ...agent, name } : agent
	})
}

function isConventionalGroupId(id: string): boolean {
	return /^v[12]000$/i.test(id)
}

function buildSingers(doc: Document, title = ''): { byId: Map<string, SingerInfo>, order: string[] } {
	const { agents, artistNames } = readAgents(doc)
	const named = assignNames(agents, artistNames, title)

	// 声部对齐：第一个 person 主唱，后续 other 对唱；group 合唱居中
	const solos = named.filter(agent => agent.type !== 'group')
	const byId = new Map<string, SingerInfo>()
	const order: string[] = []

	for (const agent of named) {
		if (byId.has(agent.id))
			continue
		const soloIndex = solos.indexOf(agent)
		if (agent.type === 'group') {
			byId.set(agent.id, { id: agent.id, name: agent.name, color: GROUP_COLOR, align: 'center', isGroup: true })
		}
		else {
			const align = soloIndex === 0 ? 'left' : 'right'
			byId.set(agent.id, {
				id: agent.id,
				name: agent.name,
				color: SOLO_COLORS[Math.max(0, soloIndex) % SOLO_COLORS.length]!,
				align,
			})
		}
		if (!order.includes(agent.id))
			order.push(agent.id)
	}
	return { byId, order }
}

interface RawSeg {
	text: string
	start: number
	end: number
}

interface RawContent {
	words: RawSeg[]
	text: string
	trans?: string
	roma?: string
	bg?: RawContent
	bgStart?: number
	bgEnd?: number
}

/** 读取一个元素下的正文文本（跳过 x-translation / x-roman / x-bg 等角色副轨） */
function extractBaseText(node: Node): string {
	if (node.nodeType === 3)
		return node.textContent ?? ''
	if (node.nodeType !== 1)
		return ''
	const el = node as Element
	if (localAttr(el, 'role'))
		return ''
	return Array.from(el.childNodes).map(extractBaseText).join('')
}

function readContent(el: Element): RawContent {
	const content: RawContent = { words: [], text: '' }
	let plain = ''
	/** 音节之间如果隔着空白（英文），要补回词间空格，否则 Timewon't… 会粘成一串 */
	let pendingSpace = false

	for (const node of Array.from(el.childNodes)) {
		if (node.nodeType === 3) {
			const raw = node.textContent ?? ''
			plain += raw
			if (/\s/.test(raw) && content.words.length)
				pendingSpace = true
			continue
		}
		if (node.nodeType !== 1)
			continue
		const child = node as Element
		if ((child.localName ?? child.tagName).split(':').pop() !== 'span')
			continue
		const role = localAttr(child, 'role')
		if (role === 'x-translation') {
			content.trans ??= child.textContent?.replace(/\s+/g, ' ').trim() || undefined
			continue
		}
		if (role === 'x-roman') {
			content.roma ??= child.textContent?.replace(/\s+/g, ' ').trim() || undefined
			continue
		}
		if (role === 'x-bg') {
			content.bg = readContent(child)
			content.bgStart = parseTtmlTime(localAttr(child, 'begin')) ?? undefined
			content.bgEnd = parseTtmlTime(localAttr(child, 'end')) ?? undefined
			continue
		}
		const start = parseTtmlTime(localAttr(child, 'begin'))
		const end = parseTtmlTime(localAttr(child, 'end'))
		const text = extractBaseText(child)
		if (start == null || end == null) {
			plain += text
			continue
		}
		if (text) {
			// 英文逐词音节：只在前后都是拉丁字符时补空格，中文行内不会多出空格
			if (pendingSpace) {
				const last = content.words[content.words.length - 1]
				const latin = /[A-Z0-9'’,.!?)]$/i
				const next = /^[A-Z0-9'’(]/i
				if (last && latin.test(last.text) && next.test(text))
					last.text += ' '
			}
			pendingSpace = false
			content.words.push({ text, start, end: Math.max(start, end) })
		}
	}
	content.text = plain.replace(/\s+/g, ' ').trim()
	return content
}

function wordsToSegs(words: RawSeg[]): WordSeg[] {
	// 词间自然空格：英文里 span 之间的空白需要补回上一个词尾
	const segs: WordSeg[] = []
	for (const word of words) {
		const dur = Math.max(0.01, word.end - word.start)
		segs.push({ text: word.text, start: word.start, dur })
	}
	return segs
}

function resolveAgent(agentAttr: string | null, byId: Map<string, SingerInfo>): SingerInfo | undefined {
	const ids = (agentAttr ?? '').split(/\s+/).map(id => id.trim()).filter(Boolean)
	if (ids.length === 0)
		return undefined
	// 多 agent 或 group → 合唱
	if (ids.length > 1 || ids.some(id => byId.get(id)?.isGroup || isConventionalGroupId(id))) {
		const first = byId.get(ids[0]!)
		return { id: ids.join('+'), color: GROUP_COLOR, align: 'center', isGroup: true, name: first?.name }
	}
	return byId.get(ids[0]!)
}

/**
 * 解析 TTML 文本为 LrcLine[]。
 * 背景人声拆成独立行（background=true），bgOwnerTime 指向所属主唱行。
 */
export function parseTtml(text: string, title = ''): TtmlParseResult | null {
	if (typeof DOMParser === 'undefined')
		return null
	const doc = new DOMParser().parseFromString(text, 'application/xml')
	if (doc.getElementsByTagName('parsererror').length > 0 || (doc.documentElement.localName ?? '').split(':').pop() !== 'tt')
		return null

	const { byId, order } = buildSingers(doc, title)
	const lines: LrcLine[] = []

	for (const p of childElements(doc.documentElement, 'p')) {
		const pStart = parseTtmlTime(localAttr(p, 'begin'))
		const pEnd = parseTtmlTime(localAttr(p, 'end'))
		const content = readContent(p)

		// 无音节时间：整行作为一个词
		if (content.words.length === 0 && content.text && pStart != null && pEnd != null) {
			content.words.push({ text: content.text, start: pStart, end: pEnd })
		}
		if (content.words.length === 0)
			continue

		const agentAttr = localAttr(p, 'agent') ?? localAttr(p, 'agents')
		const singer = resolveAgent(agentAttr, byId)

		const begin = pStart ?? Math.min(...content.words.map(word => word.start))
		const end = pEnd ?? Math.max(...content.words.map(word => word.end))
		const segs = wordsToSegs(content.words)
		const fullText = segs.map(seg => seg.text).join('')

		const mainLine: LrcLine = {
			time: Math.round(begin * 1000) / 1000,
			text: fullText,
			words: segs,
			trans: content.trans,
			roma: content.roma,
			...(singer && { singer }),
		}
		lines.push(mainLine)

		// 背景人声：独立小字行，跟随所属主唱行
		if (content.bg && (content.bg.words.length > 0 || content.bg.text)) {
			if (content.bg.words.length === 0 && content.bg.text) {
				const bgBegin = content.bgStart ?? begin
				const bgEnd = content.bgEnd ?? end
				content.bg.words.push({ text: content.bg.text, start: bgBegin, end: bgEnd })
			}
			const bgSegs = wordsToSegs(content.bg.words)
			if (bgSegs.length) {
				// 背景人声默认跟随所属主唱行的声部
				const bgSinger = singer
				lines.push({
					time: Math.round(Math.min(...bgSegs.map(seg => seg.start)) * 1000) / 1000,
					text: bgSegs.map(seg => seg.text).join(''),
					words: bgSegs,
					trans: content.bg.trans,
					roma: content.bg.roma,
					background: true,
					bgOwnerTime: mainLine.time,
					...(bgSinger && { singer: bgSinger }),
				})
			}
		}
	}

	if (lines.length === 0)
		return null

	const wordTimed = lines.some(line => line.words.length > 1)
	return {
		lines,
		wordTimed,
		singers: order.map(id => byId.get(id)!).filter(Boolean),
	}
}
