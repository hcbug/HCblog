/* eslint-disable node/prefer-global/process */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * AI 歌词特效：把程序预标注的结构交给 DeepSeek，让它挑出值得强调的词、
 * 点题句（聚光灯）、前奏导语与尾奏热评。AI 只挑词/选特效，不改动歌词与时间轴。
 *
 * - 结果持久化到 .data/lyric-ai/{songId}.json（跨请求复用）
 * - 未配置 DEEPSEEK_API_KEY 时直接返回空，播放器保持原有启发式特效
 * - 仅对逐字歌词生成；后台失败静默降级
 */
interface AiLyricLine {
	index: number
	text: string
	start: number
	dur: number
	background?: boolean
	chorus?: boolean
	longVowel?: boolean
}

interface AiResult {
	spotlight: number[]
	emphasized: [number, number, 'vibrato' | 'glow' | 'shimmer' | 'shatter'][]
	introGuide?: string
	outroComment?: string
}

const CACHE_DIR = join(process.cwd(), '.data', 'lyric-ai')

function normalize(text: string): string {
	return text.replace(/[\s，。、！？!?…~～·,.;:：；'"“”‘’()（）\-—]/g, '').toLowerCase()
}

/** 程序预标注：重复行（副歌）、拖长音 */
function preAnnotate(lines: AiLyricLine[]) {
	const counts = new Map<string, number>()
	for (const line of lines) {
		if (line.background)
			continue
		const key = normalize(line.text)
		if (key.length >= 2)
			counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	return lines.map((line) => {
		const key = normalize(line.text)
		return {
			...line,
			chorus: !line.background && key.length >= 3 && (counts.get(key) ?? 0) >= 2,
			longVowel: line.text.includes('～') || line.text.includes('—') || /(.)\1{2,}/.test(line.text),
		}
	})
}

export default defineEventHandler(async (event) => {
	const body = await readBody<{ id?: string, title?: string, artist?: string, lines?: AiLyricLine[] }>(event).catch(() => null)
	const id = String(body?.id ?? '')
	const lines = body?.lines ?? []
	if (!/^\d{1,12}$/.test(id) || lines.length === 0)
		throw createError({ statusCode: 400, statusMessage: '缺少歌词数据' })

	// 已生成的 AI 结果优先返回（即使临时没配 key 也能用历史缓存）
	const cachePath = join(CACHE_DIR, `${id}.json`)
	if (existsSync(cachePath)) {
		try {
			return JSON.parse(await readFile(cachePath, 'utf-8')) as AiResult
		}
		catch {}
	}

	const apiKey = process.env.DEEPSEEK_API_KEY
	if (!apiKey)
		return null

	const structure = preAnnotate(lines).map(line => ({
		index: line.index,
		text: line.text,
		dur: Math.round(line.dur * 10) / 10,
		chorus: line.chorus,
		longVowel: line.longVowel,
		background: line.background,
	}))

	const system = '你是歌词舞台效果导演。你只做两件事：挑出值得强调的词、标记点题句（聚光灯），并给前奏一句导语、尾奏一句热评。绝不改动歌词与时间轴。只输出一个 JSON 对象。'
	const user = JSON.stringify({
		song: { title: body?.title, artist: body?.artist },
		rules: {
			spotlight: '最多 3 行，必须唱得足够久（dur>=2s）或本身是副歌，返回行号数组',
			emphasized: '最多 8 个词，返回 [行号,词号,effect] 数组；effect 只能是 vibrato(颤音)/glow(辉光)/shimmer(流光)/shatter(消散) 之一；长音用 vibrato，情绪顶点用 glow，快速短词用 shimmer，唱完即散用 shatter',
			introGuide: '若歌曲有明显前奏（第一行 start>4s），给一句不超过 14 字的导语；否则省略',
			outroComment: '一句不超过 24 字的尾奏热评；可选',
		},
		structure,
	}, null, 1)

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
					{ role: 'system', content: system },
					{ role: 'user', content: user },
				],
				response_format: { type: 'json_object' },
				temperature: 0.4,
				max_tokens: 1200,
			}),
			signal: AbortSignal.timeout(40_000),
		})
		if (!res.ok)
			return null
		const json = await res.json() as { choices?: { message?: { content?: string } }[] }
		const raw = json.choices?.[0]?.message?.content ?? ''
		const match = raw.match(/\{[\s\S]*\}/)
		if (!match)
			return null
		const parsed = JSON.parse(match[0]) as AiResult
		if (!Array.isArray(parsed.spotlight) || !Array.isArray(parsed.emphasized))
			return null

		const result: AiResult = {
			spotlight: parsed.spotlight.filter((n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) < lines.length),
			emphasized: parsed.emphasized.filter((item): item is [number, number, 'vibrato' | 'glow' | 'shimmer' | 'shatter'] => Array.isArray(item)
				&& Number.isInteger(item[0]) && Number.isInteger(item[1])
				&& ['vibrato', 'glow', 'shimmer', 'shatter'].includes(String(item[2]))),
			...(parsed.introGuide?.trim() && { introGuide: parsed.introGuide.trim().slice(0, 24) }),
			...(parsed.outroComment?.trim() && { outroComment: parsed.outroComment.trim().slice(0, 40) }),
		}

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
