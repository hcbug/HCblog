import type { H3Event } from 'h3'
import { getRequestHeaders, getRequestIP } from 'h3'
import blogConfig from '~~/blog.config'
import { createSingleFlight, createTtlCache } from '../utils/ttl-cache'

/**
 * 访客问候：服务端解析访客 IP 归属地，拼出带地区梗的欢迎语。
 * - 按 IP 缓存 30 分钟，避免访客一多把免费接口打爆
 * - api.ip.sb 失败时回退 ipapi.co，再失败用兜底文案
 * - 响应因人而异，不允许 CDN 缓存（no-store），防止 A 访客的文案被缓存给 B 看
 *
 * IP 提取（关键）：
 * 站点链路是 访客 → Cloudflare → Nginx → Node，Nginx 已用 realip 模块把
 * CF-Connecting-IP 还原成访客 IP 并写入 $remote_addr。这里优先读取 CDN /
 * 反代提供的真实 IP 头，再回退到 x-forwarded-for 链与 socket。
 */

const GEO_TTL = 30 * 60 * 1000
const GEO_MAX = 500
/** 查询失败只缓存 5 分钟，避免一次网络抖动让访客半小时都看到兜底文案 */
const GEO_FAIL_TTL = 5 * 60 * 1000

interface Geo {
	nation: string
	province: string
	city: string
	lng?: number
	lat?: number
}

const geoCache = createTtlCache<Geo | null>({ ttl: GEO_TTL, max: GEO_MAX })
const lookupGeo = createSingleFlight()
/** 时区格式化器只创建一次，避免每个请求都构造 Intl 实例 */
const hourFormatter = new Intl.DateTimeFormat('en-GB', {
	hour: '2-digit',
	hour12: false,
	timeZone: blogConfig.timeZone,
})

function isPrivateIp(ip: string): boolean {
	return !ip
		|| /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip)
		|| ip === '::1'
		|| ip.startsWith('fc')
		|| ip.startsWith('fd')
		|| ip.startsWith('fe80')
}

/** CDN / 反代节点的 IP 段：出现在 x-forwarded-for 里时要跳过（否则会被误判为 CDN 所在地） */
function isCdnIp(ip: string): boolean {
	return /^(?:104\.(?:1[6-9]|2\d|3[01])\.|172\.6[4-9]\.|172\.7[01]\.|162\.158\.|188\.114\.|190\.93\.|197\.234\.|198\.41\.|76\.76\.21\.)/.test(ip)
		|| ip.startsWith('2606:4700')
}

/** 解析真实客户端 IP：按 CDN 头优先级提取，跳过私有地址与 CDN 节点 */
function resolveClientIp(event: H3Event): { ip: string, source: string } {
	const headers = getRequestHeaders(event)

	// 1. Cloudflare 真实客户端 IP
	const cf = headers['cf-connecting-ip']?.trim()
	if (cf && !isPrivateIp(cf))
		return { ip: cf, source: 'cf-connecting-ip' }

	// 2. 其他 CDN / 反向代理常见的真实 IP 头
	for (const name of ['true-client-ip', 'x-real-ip', 'x-client-ip'] as const) {
		const value = headers[name]?.trim()
		if (value && !isPrivateIp(value))
			return { ip: value, source: name }
	}

	// 3. x-forwarded-for 链：取第一个非私有且非 CDN 的地址
	const forwarded = headers['x-forwarded-for']
	if (forwarded) {
		for (const raw of forwarded.split(',')) {
			const ip = raw.trim()
			if (ip && !isPrivateIp(ip) && !isCdnIp(ip))
				return { ip, source: 'x-forwarded-for' }
		}
	}

	// 4. 兜底：直连 socket 地址
	const socketIp = getRequestIP(event, { xForwardedFor: false }) || ''
	if (!isPrivateIp(socketIp))
		return { ip: socketIp, source: 'socket' }

	return { ip: '', source: 'none' }
}

/**
 * 查询归属地：内存缓存 → single-flight 上游查询。
 * 只缓存 Geo（而不是拼好的问候语），这样「上午好/晚上好」始终按当前时间生成。
 */
async function resolveGeo(ip: string): Promise<{ geo: Geo | null, cached: boolean }> {
	if (!ip)
		return { geo: null, cached: false }

	const hit = geoCache.get(ip)
	if (hit !== undefined)
		return { geo: hit, cached: true }

	const geo = await lookupGeo(`geo:${ip}`, async () => {
		// 中文 IP 用百度开放数据更准（境外 IP 自动落到 ip.sb / ipapi.co 兜底）
		const result = await lookupBaidu(ip) ?? await lookupIpSb(ip) ?? await lookupIpApiCo(ip)
		geoCache.set(ip, result, result ? GEO_TTL : GEO_FAIL_TTL)
		return result
	})
	return { geo, cached: false }
}

function distanceKm(aLng: number, aLat: number, bLng: number, bLat: number) {
	const R = 6371
	const toRad = (deg: number) => deg * Math.PI / 180
	const dLat = toRad(bLat - aLat)
	const dLng = toRad(bLng - aLng)
	const sin = Math.sin(dLat / 2) ** 2
		+ Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
	return Math.round(2 * R * Math.asin(Math.sqrt(sin)))
}

async function fetchJson(url: string, timeout = 4000): Promise<any> {
	const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeout) })
	if (!res.ok)
		return null
	return res.json()
}

async function lookupIpSb(ip?: string): Promise<Geo | null> {
	if (!ip)
		return null
	const json = await fetchJson(`https://api.ip.sb/geoip/${ip}`).catch(() => null)
	if (!json?.country)
		return null
	return {
		nation: json.country ?? '',
		province: json.region ?? '',
		city: json.city ?? '',
		lng: json.longitude,
		lat: json.latitude,
	}
}

async function lookupIpApiCo(ip?: string): Promise<Geo | null> {
	if (!ip)
		return null
	const json = await fetchJson(`https://ipapi.co/${ip}/json/`).catch(() => null)
	if (!json?.country_name)
		return null
	return {
		nation: json.country_name ?? '',
		province: json.region ?? '',
		city: json.city ?? '',
		lng: json.latitude,
		lat: json.longitude,
	}
}

// 英文归属地 → 中文
const NATION_CN: Record<string, string> = {
	'China': '中国',
	'Japan': '日本',
	'United States': '美国',
	'United Kingdom': '英国',
	'Russia': '俄罗斯',
	'France': '法国',
	'Germany': '德国',
	'Australia': '澳大利亚',
	'Canada': '加拿大',
	'Singapore': '新加坡',
	'South Korea': '韩国',
	'Taiwan, Province of China': '台湾省',
	'Hong Kong': '香港特别行政区',
	'Macao': '澳门特别行政区',
	'New Zealand': '新西兰',
	'Malaysia': '马来西亚',
	'Thailand': '泰国',
	'India': '印度',
	'Brazil': '巴西',
	'Korea, Republic of': '韩国',
}

const PROVINCE_CN: Record<string, string> = {
	'Beijing': '北京市',
	'Tianjin': '天津市',
	'Chongqing': '重庆市',
	'Hebei': '河北省',
	'Henan': '河南省',
	'Shanxi': '山西省',
	'Inner Mongolia': '内蒙古自治区',
	'Liaoning': '辽宁省',
	'Jilin': '吉林省',
	'Heilongjiang': '黑龙江省',
	'Shanghai': '上海市',
	'Jiangsu': '江苏省',
	'Zhejiang': '浙江省',
	'Anhui': '安徽省',
	'Fujian': '福建省',
	'Jiangxi': '江西省',
	'Shandong': '山东省',
	'Hubei': '湖北省',
	'Hunan': '湖南省',
	'Guangdong': '广东省',
	'Guangxi': '广西壮族自治区',
	'Hainan': '海南省',
	'Sichuan': '四川省',
	'Guizhou': '贵州省',
	'Yunnan': '云南省',
	'Tibet': '西藏自治区',
	'Shaanxi': '陕西省',
	'Gansu': '甘肃省',
	'Qinghai': '青海省',
	'Ningxia': '宁夏回族自治区',
	'Xinjiang': '新疆维吾尔自治区',
}

/** 江苏省主要城市，用于认出老乡 */
const JIANGSU_CITY_CN: Record<string, string> = {
	'Nanjing': '南京市',
	'Suzhou': '苏州市',
	'Wuxi': '无锡市',
	'Changzhou': '常州市',
	'Nantong': '南通市',
	'Suqian': '宿迁市',
	'Xuzhou': '徐州市',
	'Lianyungang': '连云港市',
	'Huai\'an': '淮安市',
	'Yancheng': '盐城市',
	'Yangzhou': '扬州市',
	'Zhenjiang': '镇江市',
	'Taizhou': '泰州市',
}

/** 江苏省各市坐标（用于距离估算，百度接口只给地名） */
const JIANGSU_CITY_COORDS: Record<string, [number, number]> = {
	南京市: [118.7969, 32.0603],
	苏州市: [120.5853, 31.2989],
	无锡市: [120.3119, 31.4912],
	常州市: [119.974, 31.8112],
	南通市: [120.8943, 31.9802],
	宿迁市: [118.2755, 33.9631],
	徐州市: [117.1848, 34.2618],
	连云港市: [119.2216, 34.5967],
	淮安市: [119.0153, 33.6104],
	盐城市: [120.1631, 33.3776],
	扬州市: [119.4217, 32.3932],
	镇江市: [119.425, 32.1892],
	泰州市: [119.9152, 32.4849],
}

/** 省/直辖市/特别行政区中心坐标：百度接口不给经纬度，用它估算距离 */
const REGION_COORDS: Record<string, [number, number]> = {
	北京市: [116.4053, 39.905],
	天津市: [117.1902, 39.1256],
	河北省: [114.5025, 38.0455],
	山西省: [112.5492, 37.857],
	内蒙古自治区: [111.6708, 40.8183],
	辽宁省: [123.4291, 41.7968],
	吉林省: [125.3245, 43.8868],
	黑龙江省: [126.6425, 45.7569],
	上海市: [121.4726, 31.2317],
	江苏省: [118.7674, 32.0415],
	浙江省: [120.1536, 30.2875],
	安徽省: [117.283, 31.8612],
	福建省: [119.3062, 26.0753],
	江西省: [115.8922, 28.6765],
	山东省: [117, 36.6758],
	河南省: [113.6654, 34.7579],
	湖北省: [114.2986, 30.5844],
	湖南省: [112.9823, 28.1941],
	广东省: [113.2644, 23.1291],
	广西壮族自治区: [108.3200, 22.8240],
	海南省: [110.3312, 20.0311],
	重庆市: [106.5049, 29.5332],
	四川省: [104.0657, 30.6595],
	贵州省: [106.7135, 26.5783],
	云南省: [102.7123, 25.0406],
	西藏自治区: [91.1322, 29.6604],
	陕西省: [108.948, 34.2632],
	甘肃省: [103.8236, 36.058],
	青海省: [101.7782, 36.6171],
	宁夏回族自治区: [106.2782, 38.4664],
	新疆维吾尔自治区: [87.6177, 43.7928],
	台湾省: [121.5091, 25.0443],
	香港特别行政区: [114.1734, 22.3203],
	澳门特别行政区: [113.5491, 22.1988],
}

/** 中国大陆省级行政区：百度返回的地名里用它切出省份 */
const PROVINCE_SUFFIX_RE = /^(.+?(?:省|自治区|特别行政区))/

function parseBaiduLocation(location: string): Geo | null {
	const text = (location || '').trim()
	if (!text)
		return null
	// “江苏省宿迁市 电信” / “浙江省杭州市 阿里云” / “美国”
	const main = text.split(/\s+/)[0] || ''
	if (!main)
		return null

	const provinceMatch = main.match(PROVINCE_SUFFIX_RE)
	if (provinceMatch) {
		const province = provinceMatch[1]!
		const rest = main.slice(province.length)
		const city = /(?:市|自治州|地区|盟)$/.test(rest) ? rest : ''
		const point = city ? JIANGSU_CITY_COORDS[city] ?? REGION_COORDS[province] : REGION_COORDS[province]
		return {
			nation: '中国',
			province,
			city,
			lng: point?.[0],
			lat: point?.[1],
		}
	}

	// 直辖市：百度通常直接返回 “北京市” / “上海市”
	if (/^(?:北京|上海|天津|重庆)市$/.test(main)) {
		const point = REGION_COORDS[main]
		return { nation: '中国', province: main, city: main, lng: point?.[0], lat: point?.[1] }
	}

	// 港澳台或海外：只有国家/地区名，没有经纬度就不显示距离
	return { nation: main, province: '', city: '' }
}

async function lookupBaidu(ip?: string): Promise<Geo | null> {
	if (!ip)
		return null
	try {
		const res = await fetch(
			`https://opendata.baidu.com/api.php?query=${encodeURIComponent(ip)}&co=&resource_id=6006&oe=utf8`,
			{ cache: 'no-store', signal: AbortSignal.timeout(4000), headers: { 'user-agent': 'Mozilla/5.0' } },
		)
		if (!res.ok)
			return null
		const json = await res.json() as { data?: { location?: string }[] }
		const location = json?.data?.[0]?.location
		return location ? parseBaiduLocation(location) : null
	}
	catch {
		return null
	}
}

function cnify(geo: Geo): Geo {
	const nation = NATION_CN[geo.nation] ?? geo.nation
	const province = PROVINCE_CN[geo.province] ?? geo.province
	// 百度返回的已经是中文；ip.sb 等返回英文，这里做一次映射，识别不了就不展示
	const city = province === '江苏省'
		? JIANGSU_CITY_CN[geo.city] ?? (/[\u4E00-\u9FA5]/.test(geo.city) ? geo.city : '')
		: /[\u4E00-\u9FA5]/.test(geo.city) ? geo.city : ''
	return { ...geo, nation, province, city }
}

function countryDesc(nation: string): string {
	const table: Record<string, string> = {
		日本: 'こんにちは！樱花季欢迎来江苏看油菜花',
		美国: 'Hello！隔着十二个时区问声好',
		英国: '伦敦的雾和宿迁的雾，哪个更浓呢',
		俄罗斯: 'Привет！战斗民族的朋友你好',
		法国: 'Bonjour！梧桐树这里也有',
		德国: 'Guten Tag！严谨之余也请偶尔摸鱼',
		澳大利亚: 'G\'day！南半球的星空一定很亮吧',
		加拿大: '枫叶红了的时候，寄一片过来吧',
		新加坡: '狮城的朋友，欢迎来逛逛江苏',
		韩国: '안녕하세요！欢迎来玩',
		泰国: 'สวัสดี！冬阴功和十三香，谁更胜一筹',
		印度: 'Namaste！咖喱的香气隔着屏幕都能闻到',
		巴西: 'Olá！桑巴的热情我感受到了',
	}
	return table[nation] ?? '远方的朋友'
}

function provinceDesc(province: string, city: string): string {
	if (province === '江苏省' && city === '宿迁市')
		return '原来是宿迁老乡！霸王举鼎、项王故里，还有骆马湖的风，都是老熟人了'
	const table: Record<string, string> = {
		北京市: '北京烤鸭配豆汁儿，今天您喝了吗',
		天津市: '煎饼果子来一套，多放辣子',
		上海市: '外滩的风吹得到你，也吹得到这里',
		重庆市: '山城的火锅很辣，你也很辣',
		河北省: '离京城那么近，有空来江东走走吧',
		河南省: '烩面胡辣汤，中原的味道',
		山西省: '陈醋的酸，煤炭的黑，还有刀削面的香',
		陕西省: '肉夹馍配冰峰，才是完整的西安',
		山东省: '好客山东，煎饼卷大葱管够',
		辽宁省: '东北的冬天，暖气比一切情话都暖',
		吉林省: '长白山落雪的时候，记得添衣',
		黑龙江省: '北国的冰雕很冷，人情很热',
		内蒙古自治区: '天苍苍野茫茫，草原的风替我向你问好',
		新疆维吾尔自治区: '大盘鸡和馕坑肉，西域风情拉满',
		西藏自治区: '雪山与经幡，愿你一路平安',
		宁夏回族自治区: '塞上江南，枸杞红了',
		甘肃省: '一碗牛肉面，一条河西走廊',
		青海省: '青海湖的蓝，装得下所有心事',
		四川省: '成都的茶馆和麻将，安逸得很',
		贵州省: '酸汤鱼上桌，先干一碗',
		云南省: '大理的风、丽江的云，还有版纳的雨',
		广西壮族自治区: '嗦粉吗？螺蛳粉那种',
		广东省: '早茶一盅两件，饮咗茶未',
		海南省: '椰风海韵，替我吹一吹海风',
		福建省: '闽南的茶很香，山与海都很近',
		江西省: '景德镇的瓷，庐山的雾',
		湖南省: '长沙的茶颜悦色，湘江的夜',
		湖北省: '热干面配蛋酒，武汉的早晨',
		安徽省: '黄山归来不看岳，欢迎来坐坐',
		浙江省: '西湖的雨，江南的梦',
		台湾省: '隔着海峡问声好，欢迎来玩',
		香港特别行政区: '维港的夜景，一定很美吧',
		澳门特别行政区: '葡挞和猪扒包，一份都不许少',
	}
	return table[province] ?? ''
}

function timeGreet(hour: number): string {
	if (hour >= 5 && hour < 11)
		return '上午好，愿你今天的计划都能落地'
	if (hour >= 11 && hour < 13)
		return '中午好，再忙也要好好吃饭'
	if (hour >= 13 && hour < 15)
		return '下午好，困的话就眯一会儿'
	if (hour >= 15 && hour < 16)
		return '三点几啦，来点下午茶'
	if (hour >= 16 && hour < 19)
		return '傍晚好，晚霞是今天最好的结尾'
	if (hour >= 19 && hour < 24)
		return '晚上好，欢迎来洪畅的博客逛逛'
	return '夜深了，早点休息，明天再战'
}

function compose(geo: Geo | null): string {
	const { home, fallback } = blogConfig.visitor
	const hour = Number(hourFormatter.format(new Date()))

	const greet = timeGreet(Number.isFinite(hour) ? hour : 12)
	if (!geo)
		return fallback

	const cn = cnify(geo)
	const where = cn.nation === '中国' && cn.province
		? `${cn.province}${cn.city && cn.city !== cn.province ? cn.city : ''}`
		: cn.nation || '远方'

	const dist = typeof cn.lng === 'number' && typeof cn.lat === 'number'
		? distanceKm(home.lng, home.lat, cn.lng, cn.lat)
		: null

	const desc = cn.nation === '中国'
		? provinceDesc(cn.province, cn.city)
		: countryDesc(cn.nation)
	const tail = dist === null
		? ''
		: dist < 1 ? '你就在洪畅附近' : `你距离洪畅约 ${dist} 公里`

	const lines = [`${greet}。`, `来自${where}的朋友，欢迎你！`]
	if (desc)
		lines.push(`${desc}。`)
	if (tail)
		lines.push(`${tail}。`)
	return lines.join('\n')
}

export default defineEventHandler(async (event) => {
	const { ip, source } = resolveClientIp(event)
	const debug = getQuery(event).debug === '1'

	// 响应因人而异，不允许浏览器/CDN 缓存，防止 A 访客的文案被缓存给 B 看
	setHeader(event, 'Cache-Control', 'no-store')

	// 私网/环回地址直接兜底，不浪费第三方接口额度
	const isPrivate = isPrivateIp(ip)
	const { geo, cached } = isPrivate
		? { geo: null, cached: true }
		: await resolveGeo(ip)

	const text = compose(geo)

	if (debug) {
		return {
			text,
			debug: {
				ip,
				source,
				private: isPrivate,
				cached,
			},
		}
	}
	return { text }
})
