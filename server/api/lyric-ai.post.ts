/* eslint-disable node/prefer-global/process */
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * AI 歌词演出：把程序预标注的结构交给 DeepSeek，由它在整首歌的尺度上挑出
 * 值得演出句子、词、点题句（聚光灯）、副歌起点（镜头推近），并写一句前奏导语、
 * 一句尾奏热评。AI 只挑行号 / 词号 / 特效名，绝不改动歌词与时间轴。
 *
 * - 结果持久化到 .data/lyric-ai/{songId}-v2.json（跨请求、跨重启复用）
 * - API key 依次读 process.env.DEEPSEEK_API_KEY / NUXT_DEEPSEEK_API_KEY /
 *   项目根目录 .env / .data/deepseek-key，避免生产环境启动脚本漏传环境变量
 * - 未配置 key 时返回 null，播放器静默使用规则特效
 * - 后台失败静默降级，不阻塞歌词渲染
 */

interface AiWord {
	t: string
	d: number
}

interface AiLyricLine {
	index: number
	text: string
	start: number
	dur: number
	background?: boolean
	words?: AiWord[]
}

interface AiResult {
	spotlight: number[]
	pushAt: number[]
	lines: { index: number, effect: string }[]
	words: { line: number, word: number, effect: string }[]
	introGuide?: string
	outroComment?: string
}

const CACHE_DIR = join(process.cwd(), '.data', 'lyric-ai')
/** 输出结构变化时递增，旧缓存自然失效 */
const CACHE_VERSION = 2
/** AI 单次最多挑多少演出点：克制才有分量 */
const MAX_LINE_EFFECTS = 18
const MAX_WORD_EFFECTS = 12

const LINE_EFFECTS = ['swell', 'heartbeat', 'wave', 'longtone', 'shout', 'glow', 'shimmer', 'focus', 'dissolve', 'shatter', 'promise'] as const
const WORD_EFFECTS = ['glow', 'shimmer', 'heartbeat', 'wave', 'focus', 'dissolve', 'shatter', 'underline', 'shake', 'swell'] as const

function normalize(text: string): string {
	return text.replace(/[\s，。、！？!?…~～·,.;:：；'"“”‘’()（）\-—]/g, '').toLowerCase()
}

/** 从 .env / .data 文件里补读 key：生产环境常忘了给 systemd 传环境变量 */
function readKeyFile(): string {
	const roots = [process.cwd(), join(process.cwd(), '..')]
	for (const root of roots) {
		try {
			const raw = readFileSync(join(root, '.env'), 'utf-8')
			for (const entry of raw.split(/\r?\n/)) {
				const at = entry.indexOf('=')
				if (at < 0)
					continue
				const key = entry.slice(0, at).trim()
				if (key !== 'DEEPSEEK_API_KEY' && key !== 'NUXT_DEEPSEEK_API_KEY')
					continue
				const value = entry.slice(at + 1).trim().replace(/^['"]|['"]$/g, '')
				if (value)
					return value
			}
		}
		catch {}
		try {
			const key = readFileSync(join(root, '.data', 'deepseek-key'), 'utf-8').trim()
			if (key)
				return key
		}
		catch {}
	}
	return ''
}

function resolveApiKey(): string {
	return (process.env.DEEPSEEK_API_KEY || process.env.NUXT_DEEPSEEK_API_KEY || readKeyFile()).trim()
}

/** 程序预标注：重复行（副歌）、拖长音、词表（给 AI 词号） */
function preAnnotate(lines: AiLyricLine[]) {
	const counts = new Map<string, number>()
	for (const line of lines) {
		if (line.background)
			continue
		const key = normalize(line.text)
		if (key.length >= 3)
			counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	return lines.map((line) => {
		const key = normalize(line.text)
		return {
			index: line.index,
			text: line.text,
			dur: Math.round(line.dur * 10) / 10,
			chorus: !line.background && key.length >= 3 && (counts.get(key) ?? 0) >= 2,
			longVowel: line.text.includes('～') || line.text.includes('—') || /(.)\1{2,}/.test(line.text),
			background: !!line.background,
			words: (line.words ?? []).map(word => ({ t: word.t, d: Math.round(word.d * 10) / 10 })),
		}
	})
}

const SYSTEM_PROMPT = `你是华语/日语歌曲的「歌词演出导演」，为沉浸式播放器挑选演出效果。
你只输出一个 JSON 对象，不改动歌词、时间与顺序。

可用行级效果（一道行只能选一个）：
- swell 放大：副歌宣言、情绪顶点的整句，字放大到峰值再缓缓回落。
- heartbeat 心跳：「扑通、扑通」的双拍，适合心动、紧张、怦然的句子。
- wave 波浪：轻快的蹦跳、脚步，字一个接一个跳起来。
- longtone 长音颤音：句尾有长音、拖腔的句子（结构里 longVowel 或该行有 d>=0.9 的词）。
- shout 呐喊：生气、嘶吼、发泄，感叹号句子。
- glow 柔光：温柔回忆、怀念、低声诉说。
- shimmer 流光：唱到光、星、阳光、闪耀。
- focus 由虚到实：看清/看不清、梦醒、突然明白。
- dissolve 消散：远去、离开、消逝、放下。
- shatter 破碎：心碎、破碎、崩塌、破裂。
- promise 约定：约定、承诺、誓言、没能兑现的事。

可用词级效果（每首歌最多 ${MAX_WORD_EFFECTS} 个，只挑最值得的「意象词」）：
glow 柔光 / shimmer 流光 / heartbeat 心跳 / wave 波浪 / focus 由虚到实 /
dissolve 消散 / shatter 破碎（真碎片）/ underline 下划线（誓言） / shake 颤抖 / swell 放大。

固定结构效果（播放器自动演出，你只需要给行号）：
- spotlight：全曲最点题的 1~3 句，会移到中央放大、身后亮起暖光。
- pushAt：副歌起点，至多 4 个行号，收到时播放器镜头推近。

硬性规则：
1. 只选真正合适的句子；宁缺毋滥。行级效果最多 ${MAX_LINE_EFFECTS} 个，词级最多 ${MAX_WORD_EFFECTS} 个。
2. spotlight 行不要再叠加行级效果；背景人声（background=true）一律不选。
3. 同一行最多 1 个行级效果；同一行最多 2 个词级效果，词级要和歌词本义贴合。
4. 长句里只有一个关键词有意象时，优选用词级效果而不是整行效果。
5. 若第一句 start > 4 秒，写一句不超过 14 字的前奏导语 introGuide；否则省略。
6. 写一句不超过 24 字的尾奏热评 outroComment，像网易云热评那样有余味，不要剧透、不要空话。
7. index / line / word 必须是结构里真实存在的下标。不确定就不选。

输出 JSON 结构：
{"spotlight":[],"pushAt":[],"lines":[{"index":0,"effect":"swell"}],"words":[{"line":0,"word":0,"effect":"heartbeat"}],"introGuide":"","outroComment":""}`

function sanitize(parsed: any, lines: AiLyricLine[]): AiResult | null {
	if (!parsed || typeof parsed !== 'object')
		return null
	const lineCount = lines.length
	const indexValid = (value: unknown) => Number.isInteger(value) && Number(value) >= 0 && Number(value) < lineCount
	const background = new Set(lines.filter(line => line.background).map(line => line.index))
	const wordCount = new Map(lines.map(line => [line.index, line.words?.length ?? 0]))

	const spotlight = Array.isArray(parsed.spotlight)
		? parsed.spotlight.filter(indexValid).map(Number).filter(index => !background.has(index)).slice(0, 3)
		: []
	const spotSet = new Set(spotlight)

	const pushAt = Array.isArray(parsed.pushAt)
		? [...new Set(parsed.pushAt.filter(indexValid).map(Number).filter(index => !background.has(index)))].slice(0, 4)
		: []

	const effects: AiResult['lines'] = []
	const usedLines = new Set<number>()
	if (Array.isArray(parsed.lines)) {
		for (const item of parsed.lines) {
			const index = Number(item?.index)
			const effect = String(item?.effect ?? '')
			if (!indexValid(index) || usedLines.has(index) || spotSet.has(index) || background.has(index))
				continue
			if (!(LINE_EFFECTS as readonly string[]).includes(effect))
				continue
			usedLines.add(index)
			effects.push({ index, effect })
			if (effects.length >= MAX_LINE_EFFECTS)
				break
		}
	}

	const words: AiResult['words'] = []
	if (Array.isArray(parsed.words)) {
		for (const item of parsed.words) {
			const line = Number(item?.line)
			const word = Number(item?.word)
			const effect = String(item?.effect ?? '')
			if (!indexValid(line) || !Number.isInteger(word) || word < 0 || word >= (wordCount.get(line) ?? 0))
				continue
			if (!(WORD_EFFECTS as readonly string[]).includes(effect))
				continue
			words.push({ line, word, effect })
			if (words.length >= MAX_WORD_EFFECTS)
				break
		}
	}

	const result: AiResult = {
		spotlight,
		pushAt,
		lines: effects,
		words,
		...(typeof parsed.introGuide === 'string' && parsed.introGuide.trim()
			? { introGuide: parsed.introGuide.trim().slice(0, 28) }
			: {}),
		...(typeof parsed.outroComment === 'string' && parsed.outroComment.trim()
			? { outroComment: parsed.outroComment.trim().slice(0, 48) }
			: {}),
	}
	if (!result.spotlight.length && !result.lines.length && !result.words.length && !result.introGuide && !result.outroComment)
		return null
	return result
}

export default defineEventHandler(async (event) => {
	const body = await readBody<{ id?: string, title?: string, artist?: string, lines?: AiLyricLine[] }>(event).catch(() => null)
	const id = String(body?.id ?? '')
	const lines = (body?.lines ?? []).filter(line => Number.isInteger(line?.index))
	if (!/^\d{1,12}$/.test(id) || lines.length === 0)
		throw createError({ statusCode: 400, statusMessage: '缺少歌词数据' })

	// 已生成的 AI 结果优先返回（即使临时没配 key 也能用历史缓存）
	const cachePath = join(CACHE_DIR, `${id}-v${CACHE_VERSION}.json`)
	if (existsSync(cachePath)) {
		try {
			return JSON.parse(await readFile(cachePath, 'utf-8')) as AiResult
		}
		catch {}
	}

	const apiKey = resolveApiKey()
	if (!apiKey)
		return null

	// 词表太长时退化为只给句子，控制 prompt 体积与延迟
	const wordBudget = lines.reduce((sum, line) => sum + (line.words?.length ?? 0), 0)
	const structure = preAnnotate(lines).map(line => wordBudget > 1200
		? { ...line, words: line.words.length ? [] : undefined }
		: line)

	const user = JSON.stringify({
		song: { title: body?.title, artist: body?.artist },
		structure,
	})

	try {
		const res = await fetch('https://api.deepseek.com/chat/completions', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'authorization': `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				model: 'deepseek-chat',
				messages: [
					{ role: 'system', content: SYSTEM_PROMPT },
					{ role: 'user', content: user },
				],
				response_format: { type: 'json_object' },
				temperature: 0.4,
				max_tokens: 1800,
			}),
			signal: AbortSignal.timeout(45_000),
		})
		if (!res.ok)
			return null
		const json = await res.json() as { choices?: { message?: { content?: string } }[] }
		const raw = json.choices?.[0]?.message?.content ?? ''
		const match = raw.match(/\{[\s\S]*\}/)
		if (!match)
			return null
		const result = sanitize(JSON.parse(match[0]), lines)
		if (!result)
			return null

		try {
			await mkdir(CACHE_DIR, { recursive: true })
			await writeFile(cachePath, JSON.stringify(result), 'utf-8')
		}
		catch {}
		return result
	}
	catch {
		return null
	}
})
