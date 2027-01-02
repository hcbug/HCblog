/**
 * 全局音乐播放器状态（Pinia）。
 *
 * 设计要点：
 * - 音频元素、歌单、歌词、播放状态只此一份，悬浮胶囊与 /music 沉浸式页面共用，
 *   避免两个 audio 同时出声、进度互相打架；
 * - 高频更新的内容（歌词行/字索引）走 requestAnimationFrame，只在变化时写响应式；
 *   进度条按 timeupdate（约 4Hz）更新，由 CSS 过渡抹平粒度；
 * - 歌词逐字高亮交给 CSS 动画（按当前字的时值推进 background-size），不逐帧改 DOM；
 * - 分享链接 /music?id=&start= 需要的歌曲元信息通过 /api/meting?type=song 补全。
 */

import type { LrcLine } from '../utils/lyric'
import type { LyricAnalysis, LyricEffect, WordEffects } from '../utils/lyric-effects'
import { attachSidecars, filterCreditLines, parseLrcWithWords, parseYrc } from '../utils/lyric'
import { analyzeLyrics, createLineEffect, DEFAULT_EFFECT, isLineEffectKind, isWordEffectKind } from '../utils/lyric-effects'
import { parseTtml } from '../utils/ttml'

export interface Song {
	id: string
	name: string
	artist: string
	pic?: string
	/** 副标题（网易云 alias），例如「香港回归祖国25周年主题歌曲」 */
	alias?: string
	/** 专辑名 */
	album?: string
	/** 是否有 MV（mvid），用于沉浸页的 MV 入口 */
	mvid?: string
}

/** 卡拉OK式前奏/间奏倒计时：3 个点，每过三分之一就灭一个 */
export interface KaraokeCountdown {
	active: boolean
	dots: number
	remaining: number
	total: number
}

export type PlayMode = 'list' | 'single' | 'random'
export type PlayerStatus = 'idle' | 'loading' | 'ready' | 'error'
export type LyricStatus = 'idle' | 'loading' | 'ready' | 'empty'
export type LyricsSource = 'ttml' | 'yrc' | 'lrc' | 'none'

export interface MusicSettings {
	effects: boolean
	translate: boolean
	/** 注音（普通话拼音 / 粤语·日语罗马音） */
	phonetic: boolean
	/** 歌词用有笔锋的衬线字体 */
	serif: boolean
	/** 显示网易云热评 */
	comments: boolean
}

const STORAGE_MODE = 'music-player.mode'
const STORAGE_VOLUME = 'music-player.volume'
const STORAGE_PROGRESS = 'music-player.progress'
// v2：默认值改为「注音、翻译关闭，歌词特效开启」；换 key 让旧版保存的默认值不再覆盖新默认
const STORAGE_SETTINGS = 'music-player.settings.v2'
/** 歌单缓存 1 天（服务端 meting 缓存同步为 1 天）：不常更新歌单，减少重复抓取 */
const CACHE_TTL = 24 * 60 * 60 * 1000
/** 上次播放的歌与进度长期保留；再次打开博客自动恢复，不用重新选歌 */
const DEFAULT_SETTINGS: MusicSettings = { effects: true, translate: false, phonetic: false, serif: false, comments: true }

export function formatMusicTime(sec: number): string {
	if (!Number.isFinite(sec) || sec < 0)
		return '0:00'
	const m = Math.floor(sec / 60)
	const s = Math.floor(sec % 60)
	return `${m}:${String(s).padStart(2, '0')}`
}

function readJson<T>(storage: Storage, key: string): T | null {
	try {
		const raw = storage.getItem(key)
		if (!raw)
			return null
		const parsed = JSON.parse(raw) as { value?: T, at?: number }
		if (Date.now() - (parsed.at ?? 0) > CACHE_TTL)
			return null
		return (parsed.value ?? null) as T | null
	}
	catch {
		return null
	}
}

function writeJson(storage: Storage, key: string, value: unknown) {
	try {
		storage.setItem(key, JSON.stringify({ value, at: Date.now() }))
	}
	catch {}
}

export const useMusicStore = defineStore('music', () => {
	const appConfig = useAppConfig()
	const config = appConfig.music

	const status = ref<PlayerStatus>('idle')
	const songs = ref<Song[]>([])
	const currentIdx = ref(-1)
	const playing = ref(false)
	const mode = ref<PlayMode>('list')
	const volume = ref(config.defaultVolume ?? 0.6)
	const muted = ref(false)

	const duration = ref(0)
	const currentSec = ref(0)
	const progress = ref(0)

	const lrcLines = ref<LrcLine[]>([])
	const lrcIndex = ref(-1)
	const wordIndex = ref(-1)
	const lyricStatus = ref<LyricStatus>('idle')
	const lyricsSource = ref<LyricsSource>('none')
	const effects = ref<LyricEffect[]>([])
	/** AI 标出的重点词：[行号][词号] -> effect */
	const emphasizedWords = ref<WordEffects>({})
	/** 副歌起点：镜头推近 */
	const pushLines = ref<number[]>([])
	/** AI 演出结果是否已应用（歌词来源旁的 AI 徽标） */
	const aiReady = ref(false)
	/** AI 前奏导语 / 尾奏热评 */
	const introGuide = ref('')
	const outroComment = ref('')
	/** 网易云标注的高潮（副歌）区间，进度条上高亮 */
	const chorusRange = ref<{ start: number, end: number } | null>(null)

	const settings = ref<MusicSettings>({ ...DEFAULT_SETTINGS })

	let audio: HTMLAudioElement | null = null
	let initialized = false
	let fetchingPlaylist: Promise<void> | null = null
	let frame = 0
	let keepPlaying = false
	let pendingSeek = 0
	let lastPersistSec = 0
	let lrcFetchSeq = 0
	const lyricCache = new Map<string, { lines: LrcLine[], analysis: LyricAnalysis, source: LyricsSource }>()
	const chorusCache = new Map<string, { start: number, end: number } | null>()

	const currentSong = computed(() => songs.value[currentIdx.value])
	const currentLine = computed(() => lrcLines.value[lrcIndex.value])
	const currentEffect = computed(() => effects.value[lrcIndex.value] ?? DEFAULT_EFFECT)
	const hasSong = computed(() => !!currentSong.value)

	const countdown = computed<KaraokeCountdown>(() => {
		const inactive = { active: false, dots: 0, remaining: 0, total: 0 }
		const lines = lrcLines.value
		if (!playing.value || !lines.length)
			return inactive
		const now = currentSec.value
		const index = lrcIndex.value
		const next = lines[index + 1]
		const gapEnd = next?.time ?? Number.POSITIVE_INFINITY
		if (!Number.isFinite(gapEnd))
			return inactive

		// 间奏起点 = 上一句唱完的时刻；前奏则从 0 开始
		let gapStart = 0
		if (index >= 0) {
			const line = lines[index]
			if (!line)
				return inactive
			const last = line.words[line.words.length - 1]
			gapStart = last ? Math.min(last.start + last.dur, gapEnd) : Math.min(line.time + 3.2, gapEnd)
		}
		const total = gapEnd - gapStart
		// 太短的换气口不显示倒计时
		if (!(total >= 1.4) || now < gapStart || now >= gapEnd)
			return inactive

		const elapsed = now - gapStart
		const thirds = Math.min(3, Math.max(1, 3 - Math.floor((elapsed / total) * 3)))
		return {
			active: true,
			dots: thirds,
			remaining: Math.max(0, gapEnd - now),
			total,
		}
	})

	const playlistLabel = computed(() => songs.value.length ? `${songs.value.length} 首歌曲` : 'Meting · 网易云')
	const durationLabel = computed(() => formatMusicTime(duration.value))
	const progressLabel = computed(() => formatMusicTime(currentSec.value))
	const playlistCacheKey = computed(() => `music-player.playlist-${config.playlistId}`)

	function audioUrl(song: Song): string {
		return `${config.apiBase.replace(/\?.*$/, '').replace(/\/+$/, '')}/?server=netease&type=url&id=${song.id}`
	}

	// ---------- 音频元素 ----------

	function ensureAudio(): HTMLAudioElement {
		if (audio)
			return audio
		const el = new Audio()
		el.preload = 'none'
		el.volume = volume.value
		el.addEventListener('timeupdate', handleTimeUpdate)
		el.addEventListener('loadedmetadata', handleLoadedMetadata)
		el.addEventListener('ended', handleEnded)
		el.addEventListener('error', handleAudioError)
		el.addEventListener('play', () => {
			if ('mediaSession' in navigator)
				navigator.mediaSession.playbackState = 'playing'
			playing.value = true
			startFrame()
		})
		el.addEventListener('pause', () => {
			if ('mediaSession' in navigator)
				navigator.mediaSession.playbackState = 'paused'
			playing.value = false
			stopFrame()
			persistProgress()
		})
		audio = el
		return el
	}

	function handleTimeUpdate() {
		const el = audio
		if (!el)
			return
		currentSec.value = el.currentTime
		if (Number.isFinite(el.duration)) {
			duration.value = el.duration
			progress.value = el.duration > 0 ? Math.min(1, el.currentTime / el.duration) : 0
		}
		// 播放中每 5 秒落一次盘，避免异常关闭/刷新时丢失较多进度
		if (Math.abs(el.currentTime - lastPersistSec) >= 5) {
			lastPersistSec = el.currentTime
			persistProgress()
		}
		syncLyric(el.currentTime)
		if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && Number.isFinite(el.duration) && el.duration > 0) {
			try {
				navigator.mediaSession.setPositionState({ duration: el.duration, playbackRate: el.playbackRate, position: Math.max(0, Math.min(el.currentTime, el.duration)) })
			}
			catch {}
		}
	}

	function handleLoadedMetadata() {
		const el = audio
		if (!el)
			return
		duration.value = el.duration || 0
		if (pendingSeek > 0 && Number.isFinite(el.duration) && el.duration > 0) {
			el.currentTime = Math.min(pendingSeek, Math.max(0, el.duration - 1))
			currentSec.value = el.currentTime
			progress.value = el.duration > 0 ? Math.min(1, el.currentTime / el.duration) : 0
			pendingSeek = 0
		}
		syncLyric(el.currentTime)
		updateMediaSession()
	}

	function handleEnded() {
		if (mode.value === 'single') {
			const el = audio
			if (el) {
				el.currentTime = 0
				el.play().catch(() => {})
			}
			return
		}
		stepNext()
	}

	/** 音频直链失效时用网易云官方外链兜底一次 */
	function handleAudioError() {
		const el = audio
		const song = currentSong.value
		if (!el || !song || el.src.includes('music.163.com/song/media/outer'))
			return
		el.src = `https://music.163.com/song/media/outer/url?id=${song.id}.mp3`
		el.load()
		if (keepPlaying || playing.value)
			el.play().catch(() => {})
	}

	// ---------- 歌词索引同步 ----------

	function syncLyric(time: number) {
		const lines = lrcLines.value
		if (!lines.length)
			return

		let index = lrcIndex.value
		if (index < 0 || index >= lines.length || (lines[index]?.time ?? Number.POSITIVE_INFINITY) > time) {
			index = -1
			let low = 0
			let high = lines.length - 1
			while (low <= high) {
				const mid = (low + high) >> 1
				if ((lines[mid]?.time ?? 0) <= time) {
					index = mid
					low = mid + 1
				}
				else {
					high = mid - 1
				}
			}
		}
		else {
			while (index + 1 < lines.length && (lines[index + 1]?.time ?? Number.POSITIVE_INFINITY) <= time)
				index++
		}

		if (index !== lrcIndex.value) {
			lrcIndex.value = index
			wordIndex.value = -1
		}

		const words = index >= 0 ? lines[index]?.words ?? [] : []
		let word = -1
		for (let i = words.length - 1; i >= 0; i--) {
			if ((words[i]?.start ?? Number.POSITIVE_INFINITY) <= time) {
				word = i
				break
			}
		}
		if (word !== wordIndex.value)
			wordIndex.value = word
	}

	function startFrame() {
		if (frame || typeof window === 'undefined')
			return
		const tick = () => {
			frame = requestAnimationFrame(tick)
			if (audio)
				syncLyric(audio.currentTime)
		}
		frame = requestAnimationFrame(tick)
	}

	function stopFrame() {
		if (!frame)
			return
		cancelAnimationFrame(frame)
		frame = 0
	}

	// ---------- 数据加载 ----------

	function extractId(item: Record<string, unknown>): string {
		if (item.id)
			return String(item.id)
		const match = String(item.url ?? '').match(/id=(\d+)/)
		return match?.[1] ?? ''
	}

	/**
	 * 封面地址：Meting 的 pic 接口只给 90×90，走站内 /api/pic 换成 CDN 大图。
	 * 其他来源的图片地址原样保留。
	 */
	function resolveCover(raw: unknown): string | undefined {
		const pic = typeof raw === 'string' ? raw : ''
		if (!pic)
			return undefined
		const match = pic.match(/[?&]id=(\d+)/)
		if (match && pic.includes('type=pic'))
			return `/api/pic?id=${match[1]}&size=600`
		return pic
	}

	function normalizeSong(input: unknown): Song | null {
		if (!input || typeof input !== 'object')
			return null
		const item = input as Record<string, unknown>
		const id = extractId(item)
		const name = String(item.name ?? '').trim()
		if (!id || !name)
			return null
		return {
			id,
			name,
			artist: String(item.artist ?? '').trim() || '未知歌手',
			pic: resolveCover(item.pic),
		}
	}

	async function loadPlaylist(force = false) {
		if (fetchingPlaylist)
			return fetchingPlaylist
		status.value = 'loading'
		fetchingPlaylist = (async () => {
			try {
				if (!force) {
					const cached = readJson<Song[]>(localStorage, playlistCacheKey.value)
					if (cached?.length) {
						songs.value = cached
						status.value = 'ready'
						return
					}
				}
				const raw: unknown = await $fetch('/api/meting', {
					params: { type: 'playlist', id: config.playlistId, limit: config.playlistLimit ?? 300 },
					timeout: 20_000,
				})
				const list = (Array.isArray(raw) ? raw : [])
					.map(normalizeSong)
					.filter((song): song is Song => !!song)
				if (!list.length)
					throw new Error('歌单为空')
				songs.value = list
				writeJson(localStorage, playlistCacheKey.value, list)
				status.value = 'ready'
			}
			catch (e) {
				console.warn('歌单加载失败', e)
				status.value = 'error'
			}
			finally {
				fetchingPlaylist = null
			}
		})()
		return fetchingPlaylist
	}

	async function fetchSongMeta(id: string): Promise<Song | null> {
		// 优先走 /api/song：能拿到 alias / 专辑 / mvid
		try {
			const detail = await $fetch<{ name?: string, artist?: string, alias?: string, album?: string, albumPic?: string, mvid?: string }>('/api/song', {
				params: { id },
				timeout: 10_000,
			})
			if (detail?.name) {
				const picId = extractPicId(detail.albumPic)
				return {
					id,
					name: detail.name,
					artist: detail.artist || '未知歌手',
					pic: picId ? `/api/pic?id=${picId}&size=600` : undefined,
					alias: detail.alias,
					album: detail.album,
					mvid: detail.mvid,
				}
			}
		}
		catch {}
		try {
			const raw: unknown = await $fetch('/api/meting', {
				params: { type: 'song', id },
				timeout: 15_000,
			})
			const first = Array.isArray(raw) ? raw[0] : raw
			return normalizeSong({ id, ...(first as object) })
		}
		catch {
			return normalizeSong({ id, name: `网易云歌曲 ${id}`, artist: '未知歌手' })
		}
	}

	/** 从 CDN 封面地址里取出图片 id（用于换成本站更大的 /api/pic） */
	function extractPicId(url: string | undefined): string | null {
		if (!url)
			return null
		const match = url.match(/\/(\d+)\.(?:jpg|jpeg|png|webp)/i)
		return match?.[1] ?? null
	}

	/** 播放时补全歌曲详情（副标题/专辑/MV），失败静默；每首歌只查一次 */
	const detailLoaded = new Set<string>()
	const detailPending = new Set<string>()
	async function loadSongDetail(song: Song) {
		if (detailLoaded.has(song.id) || detailPending.has(song.id))
			return
		detailPending.add(song.id)
		try {
			const detail = await $fetch<{ alias?: string, album?: string, mvid?: string }>('/api/song', {
				params: { id: song.id },
				timeout: 8000,
			})
			const index = songs.value.findIndex(item => item.id === song.id)
			if (!detail || index < 0)
				return
			const current = songs.value[index]!
			songs.value[index] = {
				...current,
				alias: detail.alias ?? current.alias,
				album: detail.album ?? current.album,
				mvid: detail.mvid ?? current.mvid,
			}
		}
		catch {}
		finally {
			detailPending.delete(song.id)
			detailLoaded.add(song.id)
		}
	}

	// ---------- 歌词 ----------

	async function fetchLyricPayload(id: string): Promise<{ lyric?: string, tlyric?: string, yrc?: string, romalrc?: string } | null> {
		try {
			const res = await $fetch<{ lyric?: string, tlyric?: string, yrc?: string, romalrc?: string }>(`/api/lyric?id=${id}`, { timeout: 8000 })
			if (res?.lyric || res?.yrc)
				return res
		}
		catch {}
		try {
			return await $fetch('/api/meting', { params: { type: 'lrc', id }, timeout: 8000 })
		}
		catch {
			return null
		}
	}

	/** AMLL TTML 逐字歌词：命中则优先升级为逐字 + 对唱/背景人声 */
	async function fetchTtml(id: string): Promise<string | null> {
		try {
		// 服务端会依次尝试 AMLL 的多个镜像，慢的时候要十几秒；客户端别太早放弃
			return await $fetch<string>(`/api/ttml?id=${id}`, { timeout: 20_000 })
		}
		catch {
			return null
		}
	}

	/** 网易云高潮区间（副歌），进度条用；失败静默 */
	async function loadChorus(id: string) {
		const cached = chorusCache.get(id)
		if (cached !== undefined) {
			if (currentSong.value?.id === id)
				chorusRange.value = cached
			return
		}
		try {
			const data = await $fetch<{ start: number, end: number } | null>('/api/chorus', {
				params: { id },
				timeout: 8000,
			})
			chorusCache.set(id, data)
			if (currentSong.value?.id === id)
				chorusRange.value = data
		}
		catch {
			chorusCache.set(id, null)
		}
	}

	/**
	 * 注音自动补全：
	 * - 普通话（含汉字、无假名、也没有现成罗马音）→ pinyin-pro 生成拼音；
	 * - 英文句子 → CMU 发音词典转成 IPA 音标；
	 * - 粤语 / 日语已有 TTML 或网易云罗马音，直接用现成数据，不重复生成。
	 */
	const KANA_RE = /[\u3040-\u30FF]/
	const HAN_RE = /[\u3400-\u9FFF]/
	const ARPABET_IPA: Record<string, string> = {
		AA: 'ɑ',
		AE: 'æ',
		AH: 'ʌ',
		AO: 'ɔ',
		AW: 'aʊ',
		AY: 'aɪ',
		B: 'b',
		CH: 'tʃ',
		D: 'd',
		DH: 'ð',
		EH: 'ɛ',
		ER: 'ɝ',
		EY: 'eɪ',
		F: 'f',
		G: 'ɡ',
		HH: 'h',
		IH: 'ɪ',
		IY: 'i',
		JH: 'dʒ',
		K: 'k',
		L: 'l',
		M: 'm',
		N: 'n',
		NG: 'ŋ',
		OW: 'oʊ',
		OY: 'ɔɪ',
		P: 'p',
		R: 'ɹ',
		S: 's',
		SH: 'ʃ',
		T: 't',
		TH: 'θ',
		UH: 'ʊ',
		UW: 'u',
		V: 'v',
		W: 'w',
		Y: 'j',
		Z: 'z',
		ZH: 'ʒ',
	}

	function arpabetToIpa(arpabet: string): string {
		return arpabet.split(/\s+/).map((phone) => {
			const base = phone.replace(/\d/g, '')
			if (base === 'AH' && phone.endsWith('0'))
				return 'ə'
			if (base === 'ER' && phone.endsWith('0'))
				return 'ɚ'
			return ARPABET_IPA[base] ?? ''
		}).join('')
	}

	async function generatePronounce(lines: LrcLine[], songId: string) {
		if (!settings.value.phonetic || !lines.length)
			return
		try {
			const hasKana = lines.some(line => KANA_RE.test(line.text))
			const hasRoma = lines.some(line => !!line.roma)
			const hanLines = lines.filter(line => HAN_RE.test(line.text) && !line.roma)
			const englishLines = lines.filter(line =>
				!(HAN_RE.test(line.text) || KANA_RE.test(line.text))
				&& /[A-Z]{2}/i.test(line.text)
				&& !line.roma,
			)
			let changed = false

			// 普通话拼音：整首歌都没有现成罗马音、也没有假名时才生成
			if (!hasKana && !hasRoma && hanLines.length) {
				const { pinyin } = await import('pinyin-pro')
				if (currentSong.value?.id !== songId)
					return
				for (const line of hanLines) {
					line.pron = pinyin(line.text, { toneType: 'symbol', type: 'string', nonZh: 'consecutive' }).replace(/\s+/g, ' ').trim()
					for (const word of line.words) {
						word.pron = pinyin(word.text, { toneType: 'symbol', type: 'string', nonZh: 'consecutive' }).replace(/\s+/g, ' ').trim()
					}
					changed = true
				}
			}

			// 英文音标
			if (englishLines.length) {
				const module = await import('cmu-pronouncing-dictionary') as unknown as {
					dictionary?: Record<string, string>
					default?: { dictionary?: Record<string, string> }
				}
				const dictionary = module.dictionary ?? module.default?.dictionary ?? {} as Record<string, string>
				if (currentSong.value?.id !== songId)
					return
				for (const line of englishLines) {
					const ipa = line.text.replace(/[A-Z][A-Z'’-]*/gi, (word) => {
						const phones = dictionary[word.toLowerCase()] ?? dictionary[word.toLowerCase().replace(/’/g, '\'')]
						return phones ? arpabetToIpa(phones) : word
					})
					if (ipa.trim()) {
						line.pron = ipa
						for (const word of line.words) {
							word.pron = word.text.replace(/[A-Z][A-Z'’-]*/gi, (token) => {
								const phones = dictionary[token.toLowerCase()] ?? dictionary[token.toLowerCase().replace(/’/g, '\'')]
								return phones ? arpabetToIpa(phones) : token
							}).trim()
						}
						changed = true
					}
				}
			}

			if (changed)
				lrcLines.value = [...lrcLines.value]
		}
		catch {}
	}

	/** 网易云歌词 → 平台歌词行（yrc 逐字优先），附带翻译/音译并过滤署名行 */
	function buildPlatformLines(payload: { lyric?: string, tlyric?: string, yrc?: string, romalrc?: string } | null): { lines: LrcLine[], source: LyricsSource } {
		if (!payload)
			return { lines: [], source: 'none' }
		const yrc = payload.yrc?.trim()
		if (yrc) {
			const withSidecars = attachSidecars(parseYrc(yrc), payload.tlyric, payload.romalrc)
			return { lines: filterCreditLines(withSidecars), source: 'yrc' }
		}
		if (payload.lyric?.trim()) {
			return { lines: filterCreditLines(parseLrcWithWords(payload.lyric, payload.tlyric, payload.romalrc)), source: 'lrc' }
		}
		return { lines: [], source: 'none' }
	}

	/** AI 歌词演出：只挑行号/词号/特效名，不改时间轴；失败静默，未配 key 返回空 */
	const aiPending = new Set<string>()
	async function loadAiEffects(song: Song) {
		if (!settings.value.effects || aiPending.has(song.id) || aiReady.value)
			return
		const lines = lrcLines.value
		if (!lines.length || currentSong.value?.id !== song.id)
			return
		aiPending.add(song.id)
		const seq = lrcFetchSeq
		try {
			const res = await $fetch<{
				spotlight?: number[]
				pushAt?: number[]
				lines?: { index: number, effect: string }[]
				words?: { line: number, word: number, effect: string }[]
				introGuide?: string
				outroComment?: string
			} | null>('/api/lyric-ai', {
				method: 'POST',
				body: {
					id: song.id,
					title: song.name,
					artist: song.artist,
					lines: lines.map((line, index) => {
						const next = lines[index + 1]
						const last = line.words[line.words.length - 1]
						const end = Math.max(line.time + 3, last ? last.start + last.dur : line.time + 3)
						const dur = Math.max(0.4, Math.min(end, next?.time ?? end) - line.time)
						return {
							index,
							text: line.text,
							start: line.time,
							dur,
							background: line.background,
							words: line.words.length
								? line.words.map(word => ({ t: word.text, d: word.dur }))
								: undefined,
						}
					}),
				},
				timeout: 60_000,
			})
			// 换歌 / 歌词版本变了就丢弃迟到的结果
			if (!res || seq !== lrcFetchSeq || currentSong.value?.id !== song.id)
				return

			const nextEffects = effects.value.slice()
			for (const item of res.lines ?? []) {
				const index = Number(item?.index)
				const line = lrcLines.value[index]
				if (!line || line.background || !isLineEffectKind(item?.effect))
					continue
				if (nextEffects[index]?.kind === 'spot')
					continue
				nextEffects[index] = createLineEffect(item.effect)
			}
			// 聚光灯优先级最高：AI 认出的点题句盖掉普通情绪标签
			for (const index of res.spotlight ?? []) {
				const line = lrcLines.value[index]
				if (line && !line.background)
					nextEffects[index] = createLineEffect('spot')
			}
			effects.value = nextEffects

			const mergedWords: WordEffects = { ...emphasizedWords.value }
			for (const item of res.words ?? []) {
				const lineIndex = Number(item?.line)
				const wordIndex = Number(item?.word)
				const line = lrcLines.value[lineIndex]
				if (!line || !Number.isInteger(wordIndex) || wordIndex < 0 || wordIndex >= line.words.length)
					continue
				if (!isWordEffectKind(item?.effect))
					continue
				mergedWords[lineIndex] ??= {}
				mergedWords[lineIndex][wordIndex] = item.effect
			}
			emphasizedWords.value = mergedWords

			const pushes = (res.pushAt ?? [])
				.map(Number)
				.filter(index => Number.isInteger(index) && !!lrcLines.value[index] && !lrcLines.value[index]?.background)
			if (pushes.length)
				pushLines.value = [...new Set([...pushLines.value, ...pushes])]

			introGuide.value = res.introGuide ?? ''
			outroComment.value = res.outroComment ?? ''
			aiReady.value = true
			// 页面内再点回同一首歌时直接用已升级的分析
			const cached = lyricCache.get(song.id)
			if (cached) {
				lyricCache.set(song.id, {
					lines: cached.lines,
					analysis: { effects: nextEffects, words: mergedWords, pushLines: pushLines.value },
					source: cached.source,
				})
			}
		}
		catch {}
		finally {
			aiPending.delete(song.id)
		}
	}

	async function loadLyrics(song: Song) {
		const cached = lyricCache.get(song.id)
		if (cached) {
			applyLyrics(cached.lines, cached.source, cached.analysis)
			lyricStatus.value = cached.lines.length ? 'ready' : 'empty'
			if (cached.lines.length)
				void loadAiEffects(song)
			return
		}

		const seq = ++lrcFetchSeq
		lrcIndex.value = -1
		wordIndex.value = -1
		lyricStatus.value = 'loading'
		lrcLines.value = []
		effects.value = []
		lyricsSource.value = 'none'

		// 1) 平台歌词先到先显示（yrc 逐字优先）
		let payload: Awaited<ReturnType<typeof fetchLyricPayload>> = null
		try {
			payload = await fetchLyricPayload(song.id)
		}
		catch {}
		if (seq !== lrcFetchSeq)
			return

		let { lines, source } = buildPlatformLines(payload)
		if (lines.length) {
			applyLyrics(lines, source)
			lyricStatus.value = 'ready'
		}

		// 2) TTML 逐字歌词在后台到达后无感原地升级（含对唱/背景人声/音译）
		try {
			const ttml = await fetchTtml(song.id)
			if (seq !== lrcFetchSeq)
				return
			const parsed = ttml ? parseTtml(ttml, song.name) : null
			if (parsed && parsed.lines.length > 0) {
				// TTML 自带音译/翻译；缺失的翻译再拿平台 tlyric 兜底
				const upgraded = attachSidecars(filterCreditLines(parsed.lines), payload?.tlyric, payload?.romalrc, payload?.lyric)
				lines = upgraded
				source = 'ttml'
				applyLyrics(lines, source)
			}
		}
		catch {}

		if (seq !== lrcFetchSeq)
			return
		if (!lines.length)
			lyricStatus.value = 'empty'
		const analysis = analyzeLyrics(lines)
		lyricCache.set(song.id, { lines, analysis, source })
		// AI 演出在歌词就绪后后台生成（行/词特效、点题句、副歌镜头、导语与尾评）
		if (lines.length)
			void loadAiEffects(song)
	}

	function applyLyrics(lines: LrcLine[], source: LyricsSource = 'none', analysis?: LyricAnalysis) {
		const result = analysis ?? analyzeLyrics(lines)
		lrcLines.value = lines
		effects.value = result.effects
		emphasizedWords.value = result.words
		pushLines.value = result.pushLines
		aiReady.value = false
		introGuide.value = ''
		outroComment.value = ''
		lyricsSource.value = source
		lrcIndex.value = -1
		wordIndex.value = -1
		const el = audio
		if (el) {
			// 恢复进度时音频可能尚未加载元数据，用待定位时间先把歌词对齐到上次位置
			syncLyric(pendingSeek > 0 ? pendingSeek : el.currentTime)
		}
		const songId = currentSong.value?.id
		if (songId)
			void generatePronounce(lines, songId)
	}

	// ---------- 播放控制 ----------

	function selectSong(song: Song, autoplay = true, startAt = 0, initialDuration = 0) {
		const el = ensureAudio()
		keepPlaying = autoplay
		playing.value = false
		pendingSeek = startAt
		lastPersistSec = -1
		currentSec.value = startAt
		duration.value = initialDuration
		progress.value = initialDuration > 0 ? Math.min(1, startAt / initialDuration) : 0
		chorusRange.value = null
		loadLyrics(song)
		void loadSongDetail(song)
		void loadChorus(song.id)
		el.src = audioUrl(song)
		el.load()
		updateMediaSession()
		if (autoplay) {
			el.volume = volume.value
			el.play().catch(() => {})
		}
	}

	function playAt(index: number, autoplay = true) {
		if (index < 0 || index >= songs.value.length)
			return
		const song = songs.value[index]
		if (!song)
			return
		currentIdx.value = index
		pendingSeek = 0
		selectSong(song, autoplay)
	}

	/** 直接播放指定 id（分享链接 / 外部调用）；不在歌单里时补全元信息后插到最前 */
	async function playSongById(id: string, startAt = 0): Promise<boolean> {
		await init()
		const index = songs.value.findIndex(song => song.id === id)
		if (index >= 0) {
			currentIdx.value = index
			selectSong(songs.value[index]!, true, startAt)
			return true
		}
		const meta = await fetchSongMeta(id)
		if (!meta)
			return false
		songs.value = [meta, ...songs.value.filter(song => song.id !== id)]
		currentIdx.value = 0
		selectSong(meta, true, startAt)
		return true
	}

	/** 只准备歌曲但不自动播（浏览器拦截自动播放时由用户点一下） */
	async function prepareSongById(id: string, startAt = 0): Promise<boolean> {
		await init()
		const index = songs.value.findIndex(song => song.id === id)
		if (index >= 0) {
			currentIdx.value = index
			selectSong(songs.value[index]!, false, startAt)
			return true
		}
		const meta = await fetchSongMeta(id)
		if (!meta)
			return false
		songs.value = [meta, ...songs.value.filter(song => song.id !== id)]
		currentIdx.value = 0
		selectSong(meta, false, startAt)
		return true
	}

	function play() {
		const el = audio
		if (!el)
			return
		if (!currentSong.value && songs.value.length) {
			playAt(0)
			return
		}
		el.volume = muted.value ? 0 : volume.value
		el.play().catch(() => {})
	}

	function pause() {
		audio?.pause()
	}

	function togglePlay() {
		if (playing.value)
			pause()
		else
			play()
	}

	function step(offset: number) {
		if (!songs.value.length)
			return
		if (currentIdx.value < 0) {
			playAt(0)
			return
		}
		// 无论播了多久，上一首/下一首都切到相邻歌曲，不回到当前曲开头
		let next = currentIdx.value + offset
		if (next < 0)
			next = songs.value.length - 1
		if (next >= songs.value.length)
			next = 0
		playAt(next)
	}

	function stepNext() {
		if (mode.value === 'random' && songs.value.length > 1) {
			let next = currentIdx.value
			while (next === currentIdx.value)
				next = Math.floor(Math.random() * songs.value.length)
			playAt(next)
			return
		}
		step(1)
	}

	function cycleMode() {
		const order: PlayMode[] = ['list', 'single', 'random']
		mode.value = order[(order.indexOf(mode.value) + 1) % order.length]!
		localStorage.setItem(STORAGE_MODE, mode.value)
	}

	function seekTo(seconds: number) {
		const el = audio
		if (!el || !Number.isFinite(seconds))
			return
		const knownDuration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration.value
		const limit = knownDuration > 0 ? knownDuration - 0.2 : seconds
		const target = Math.min(Math.max(0, seconds), Math.max(0, limit))
		if (Number.isFinite(el.duration) && el.duration > 0) {
			el.currentTime = target
			currentSec.value = el.currentTime
		}
		else {
			// 元数据没就绪时先记下目标位置，loadedmetadata 后再落到 audio 上
			pendingSeek = target
			currentSec.value = target
		}
		if (knownDuration > 0)
			progress.value = Math.min(1, currentSec.value / knownDuration)
		syncLyric(currentSec.value)
		if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && Number.isFinite(el.duration) && el.duration > 0) {
			try {
				navigator.mediaSession.setPositionState({ duration: el.duration, playbackRate: el.playbackRate, position: Math.max(0, Math.min(el.currentTime, el.duration)) })
			}
			catch {}
		}
	}

	function seekToRatio(ratio: number) {
		const el = audio
		if (!el || !Number.isFinite(el.duration) || el.duration <= 0)
			return
		seekTo(el.duration * Math.min(1, Math.max(0, ratio)))
	}

	function setVolume(value: number) {
		volume.value = Math.min(1, Math.max(0, value))
		if (audio) {
			audio.volume = volume.value
			audio.muted = false
		}
		muted.value = false
		try {
			localStorage.setItem(STORAGE_VOLUME, String(volume.value))
		}
		catch {}
	}

	function toggleMute() {
		muted.value = !muted.value
		if (audio)
			audio.muted = muted.value
	}

	// ---------- 设置 ----------

	function setSetting(key: keyof MusicSettings, value: boolean) {
		settings.value = { ...settings.value, [key]: value }
		if (key === 'phonetic' && value) {
			const songId = currentSong.value?.id
			if (songId)
				void generatePronounce(lrcLines.value, songId)
		}
		try {
			localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings.value))
		}
		catch {}
	}

	// ---------- 系统媒体会话 ----------

	function updateMediaSession() {
		const song = currentSong.value
		if (!('mediaSession' in navigator))
			return
		if (!song) {
			navigator.mediaSession.metadata = null
			return
		}
		navigator.mediaSession.metadata = new MediaMetadata({
			title: song.name,
			artist: song.artist,
			artwork: song.pic ? [{ src: song.pic, sizes: '300x300' }] : [],
		})
	}

	// ---------- 进度持久化 ----------

	function persistProgress() {
		const song = currentSong.value
		if (!song || typeof localStorage === 'undefined')
			return
		const el = audio
		const liveTime = el && Number.isFinite(el.currentTime) && el.currentTime > 0
			? el.currentTime
			: currentSec.value
		const savedDuration = el && Number.isFinite(el.duration) && el.duration > 0
			? el.duration
			: duration.value
		try {
			localStorage.setItem(STORAGE_PROGRESS, JSON.stringify({
				songId: song.id,
				time: Math.max(0, liveTime),
				duration: Math.max(0, savedDuration || 0),
				at: Date.now(),
			}))
		}
		catch {}
	}

	async function restoreProgress() {
		try {
			if (typeof localStorage === 'undefined')
				return
			const saved = JSON.parse(localStorage.getItem(STORAGE_PROGRESS) ?? 'null') as { songId?: string, time?: number, duration?: number, at?: number } | null
			const savedTime = Number(saved?.time)
			if (!saved?.songId || !Number.isFinite(savedTime) || savedTime < 0)
				return
			const savedDuration = Number(saved.duration)
			const initialDuration = Number.isFinite(savedDuration) && savedDuration > 0 ? savedDuration : 0
			let index = songs.value.findIndex(song => song.id === saved.songId)
			// 上次的歌可能已不在歌单里：补全元信息后插到最前，保证任何一次进度都能恢复
			if (index < 0) {
				const meta = await fetchSongMeta(saved.songId)
				if (!meta)
					return
				songs.value = [meta, ...songs.value.filter(song => song.id !== saved.songId)]
				index = 0
			}
			const song = songs.value[index]
			if (!song)
				return
			currentIdx.value = index
			selectSong(song, false, savedTime, initialDuration)
			currentSec.value = savedTime
			if (initialDuration > 0) {
				duration.value = initialDuration
				progress.value = Math.min(1, savedTime / initialDuration)
			}
		}
		catch {}
	}

	function restoreStoredSettings() {
		if (typeof localStorage === 'undefined')
			return
		const savedMode = localStorage.getItem(STORAGE_MODE)
		if (savedMode === 'list' || savedMode === 'single' || savedMode === 'random')
			mode.value = savedMode
		// 注意：localStorage 里没有音量时 Number(null) === 0，会让新访客静音
		const savedVolume = localStorage.getItem(STORAGE_VOLUME)
		const volumeValue = savedVolume === null ? Number.NaN : Number(savedVolume)
		if (Number.isFinite(volumeValue) && volumeValue >= 0 && volumeValue <= 1)
			volume.value = volumeValue
		try {
			const savedSettings = JSON.parse(localStorage.getItem(STORAGE_SETTINGS) ?? 'null') as Partial<MusicSettings> | null
			if (savedSettings)
				settings.value = { ...DEFAULT_SETTINGS, ...savedSettings }
		}
		catch {}
	}

	// ---------- 初始化 ----------

	async function init() {
		if (initialized || typeof window === 'undefined')
			return
		initialized = true
		restoreStoredSettings()
		ensureAudio()
		window.addEventListener('pagehide', persistProgress)
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden')
				persistProgress()
		})
		if ('mediaSession' in navigator) {
			navigator.mediaSession.setActionHandler('play', play)
			navigator.mediaSession.setActionHandler('pause', pause)
			navigator.mediaSession.setActionHandler('previoustrack', () => step(-1))
			navigator.mediaSession.setActionHandler('nexttrack', stepNext)
			for (const action of ['seekbackward', 'seekforward', 'seekto'] as const) {
				try {
					navigator.mediaSession.setActionHandler(action, (details) => {
						if (action === 'seekto')
							seekTo(details.seekTime ?? currentSec.value)
						else seekTo(currentSec.value + (action === 'seekbackward' ? -1 : 1) * (details.seekOffset ?? 10))
					})
				}
				catch {}
			}
		}
		await loadPlaylist()
		await restoreProgress()
	}

	/** 当前时间（非响应式，供 rAF 里逐帧读取，避免整树重渲染） */
	function getCurrentTime(): number {
		return audio?.currentTime ?? 0
	}

	function dispose() {
		stopFrame()
		persistProgress()
		audio?.pause()
		if (audio) {
			audio.src = ''
			audio.load()
		}
	}

	return {
		// state
		status,
		songs,
		currentIdx,
		playing,
		mode,
		volume,
		muted,
		duration,
		currentSec,
		progress,
		lrcLines,
		lrcIndex,
		wordIndex,
		lyricStatus,
		lyricsSource,
		effects,
		emphasizedWords,
		pushLines,
		aiReady,
		introGuide,
		outroComment,
		chorusRange,
		loadAiEffects,
		settings,
		// getters
		currentSong,
		currentLine,
		currentEffect,
		countdown,
		hasSong,
		playlistLabel,
		durationLabel,
		progressLabel,
		// actions
		init,
		loadPlaylist,
		playAt,
		playSongById,
		loadSongDetail,
		prepareSongById,
		play,
		pause,
		togglePlay,
		step,
		stepNext,
		cycleMode,
		seekTo,
		seekToRatio,
		setVolume,
		toggleMute,
		setSetting,
		persistProgress,
		getCurrentTime,
		dispose,
	}
})
