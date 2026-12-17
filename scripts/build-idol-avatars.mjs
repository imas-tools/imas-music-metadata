import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const CACHE_DIR = '.avatar-cache'
const RAW_DIR = join(CACHE_DIR, 'raw')
const ROSTER_CACHE = join(CACHE_DIR, 'roster.json')
const OUT_DIR = join('public', 'avatars')
const OVERRIDES_FILE = join('data', 'avatar-overrides.json')

const AVATAR_SIZE = Number(process.env.AVATAR_SIZE) || 160
const AVATAR_QUALITY = Number(process.env.AVATAR_QUALITY) || 82
const AVATAR_ALPHA_QUALITY = Number(process.env.AVATAR_ALPHA_QUALITY) || 95
const GRID_COLS = Number(process.env.AVATAR_GRID) || 10
const REFRESH = process.env.REFRESH_AVATARS === '1'
const EMIT_QA = process.env.AVATAR_QA === '1'

const BRAND_ORDER = [
  '765pro', 'dearly_stars', 'cinderella_girls', 'million_live',
  'sidem', 'shiny_colors', 'gakuen', 'va_liv', 'cross_brand',
]

// Canonical name aliases commonly appearing in track credits / performer annotations
const BUILTIN_ALIASES = {
  'エミリー': 'エミリースチュアート',
  'エミリー・スチュアート': 'エミリースチュアート',
  '伴田路子': 'ロコ',
  'ロコ': '伴田路子',
  '桜木真乃': '櫻木真乃',
  '亜美': '双海亜美',
  '真美': '双海真美',
  '双海亜美・真美': '双海亜美',
  '双海亜美/真美': '双海亜美',
  '春香': '天海春香',
  '千早': '如月千早',
  '美希': '星井美希',
  '雪歩': '萩原雪歩',
  'やよい': '高槻やよい',
  '律子': '秋月律子',
  'あずさ': '三浦あずさ',
  '伊織': '水瀬伊織',
  '真': '菊地真',
  '貴音': '四条貴音',
  '響': '我那覇響',
}

// Starlit Season casual transparent headshots (160x160 PNG): 765PRO ALLSTARS (13) + 961/Starlit (4)
const STARLIT_ROSTER = [
  { name: '天海春香', slug: 'haruka-amami', brand: '765pro' },
  { name: '如月千早', slug: 'chihaya-kisaragi', brand: '765pro' },
  { name: '星井美希', slug: 'miki-hoshi', brand: '765pro' },
  { name: '萩原雪歩', slug: 'yukiho-hagiwara', brand: '765pro' },
  { name: '高槻やよい', slug: 'yayoi-takatsuki', brand: '765pro' },
  { name: '秋月律子', slug: 'ritsuko-akizuki', brand: '765pro' },
  { name: '三浦あずさ', slug: 'azusa-miura', brand: '765pro' },
  { name: '水瀬伊織', slug: 'iori-minase', brand: '765pro' },
  { name: '菊地真', slug: 'makoto-kikuchi', brand: '765pro' },
  { name: '双海亜美', slug: 'ami-futami', brand: '765pro' },
  { name: '双海真美', slug: 'mami-futami', brand: '765pro' },
  { name: '四条貴音', slug: 'takane-shijou', brand: '765pro' },
  { name: '我那覇響', slug: 'hibiki-ganaha', brand: '765pro' },
  { name: '奥空心白', slug: 'kohaku-okuzora', brand: '765pro' },
  { name: '玲音', slug: 'leon', brand: '765pro' },
  { name: '詩花', slug: 'shika', brand: '765pro' },
  { name: '亜夜', slug: 'aya', brand: '765pro' },
]

const VALIV_ROSTER = [
  { name: '灯里愛夏', slug: 'manaka', id: 1 },
  { name: '上水流宇宙', slug: 'cosmo', id: 2 },
  { name: 'レトラ', slug: 'letora', id: 3 },
]

const DEARLY_STARS_ROSTER = [
  {
    name: '日高愛',
    slug: 'ai_hidaka',
    url: 'https://idollist.idolmaster-official.jp/images/character_main/ai_hidaka_01.jpg',
    cropBox: { left: 165, top: 15, width: 420, height: 420 },
  },
  {
    name: '水谷絵理',
    slug: 'eri_mizutani',
    url: 'https://idollist.idolmaster-official.jp/images/character_main/eri_mizutani_01.jpg',
    cropBox: { left: 145, top: 0, width: 410, height: 410 },
  },
]

const SHINY_UNITS = [
  'illuminationstars',
  'lantica',
  'hokagoclimaxgirls',
  'alstroemeria',
  'straylight',
  'noctchill',
  'shhis',
  'cometik',
]

export function normAvatarKey(name) {
  return String(name || '')
    .normalize('NFKC')
    .replace(/[\s\u3000]+/g, '')
    .trim()
}

function decodeHtml(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim()
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(25000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
  return res.text()
}

async function mapLimit(items, concurrency, fn) {
  const results = new Array(items.length)
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++
      results[i] = await fn(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}

async function discoverMillionLive() {
  const html = await fetchText('https://millionlive-theaterdays.idolmaster-official.jp/idol/')
  const skip765 = new Set(STARLIT_ROSTER.map(x => normAvatarKey(x.name)))
  const entries = []
  const seen = new Set()
  // Each idol tile links to ../idol/{slug}/ and includes thumb/{id}/thumb.jpg and name text
  const re = /<a[^>]+href="\.\.\/idol\/([a-z0-9_-]+)\/"[^>]*>([\s\S]*?)<\/a>/gi
  for (const m of html.matchAll(re)) {
    const slug = m[1]
    if (seen.has(slug)) continue
    const block = m[2]
    const idMatch = block.match(/thumb\/(\d+)\/thumb\.jpg/)
    if (!idMatch) continue
    const id = idMatch[1]
    // Extract Japanese name (first non-empty alt or Japanese text node)
    const altMatch = block.match(/alt="([^"]+)"/)
    let name = altMatch ? decodeHtml(altMatch[1]) : ''
    if (!name || !/[\u3040-\u30ff\u4e00-\u9fff]/.test(name)) {
      const jp = decodeHtml(block).replace(/\s+/g, ' ').trim()
      name = jp.split(' ')[0] || ''
    }
    seen.add(slug)
    entries.push({ slug, id, name })
  }
  // If any name was missing on the list page, fetch its detail page title
  const needName = entries.filter(e => !e.name)
  if (needName.length) {
    await mapLimit(needName, 6, async e => {
      const page = await fetchText(`https://millionlive-theaterdays.idolmaster-official.jp/idol/${e.slug}/`)
      const titleMatch = page.match(/<title>([^<]+)<\/title>/i)
      if (titleMatch) {
        const raw = decodeHtml(titleMatch[1]).split(/[｜|]/)[0].trim()
        e.name = raw
      }
    })
  }
  return entries
    .filter(e => e.name && !skip765.has(normAvatarKey(e.name)))
    .map(e => ({
      name: normAvatarKey(e.name),
      brand: 'million_live',
      source: 'mltd',
      slug: `ml_${e.slug}`,
      url: `https://millionlive-theaterdays.idolmaster-official.jp/assets/img/idol/main/${e.id}/main.png`,
      opaque: false,
    }))
}

async function discoverCinderellaGirls() {
  const html = await fetchText('https://cinderellagirls.idolmaster-official.jp/idol/')
  const out = []
  const seen = new Set()
  const re = /<img[^>]+src="([^"]*\/idol\/([a-z0-9_-]+)\/idol_thumb\.webp)"[^>]*alt="([^"]+)"/gi
  for (const m of html.matchAll(re)) {
    const [, url, slug, rawName] = m
    const name = normAvatarKey(decodeHtml(rawName))
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push({
      name,
      brand: 'cinderella_girls',
      source: 'cg_official',
      slug: `cg_${slug}`,
      url: new URL(url, 'https://cinderellagirls.idolmaster-official.jp/idol/').href,
      opaque: false,
    })
  }
  return out
}

async function discoverSideM() {
  const html = await fetchText('https://idolmaster-official.jp/sidem/idol')
  const slugs = [...new Set([...html.matchAll(/href="\/sidem\/idol\/([a-z0-9_-]+)"/gi)].map(m => m[1]))]
  const details = await mapLimit(slugs, 8, async slug => {
    const page = await fetchText(`https://idolmaster-official.jp/sidem/idol/${slug}`)
    const idMatch = page.match(/assets\/img\/sidem\/vender\/idol\/detail\/main\/(\d+)\/main\.png/)
    const titleMatch = page.match(/<title>([^<]+)<\/title>/i)
    const rawTitle = titleMatch ? decodeHtml(titleMatch[1]) : ''
    const name = normAvatarKey(rawTitle.split(/[｜|]/)[0].replace(/\s*[-–—]\s*SideM\s*$/i, ''))
    if (!idMatch || !name) return null
    return {
      name,
      brand: 'sidem',
      source: 'sidem_portal',
      slug: `sm_${slug}`,
      url: `https://idolmaster-official.jp/assets/img/sidem/vender/idol/detail/main/${idMatch[1]}/main.png`,
      opaque: false,
    }
  })
  return details.filter(Boolean)
}

async function discoverShinyColors() {
  const idolUrls = []
  for (const unit of SHINY_UNITS) {
    const html = await fetchText(`https://shinycolors.idolmaster-official.jp/idol/${unit}/`)
    const links = [...new Set([...html.matchAll(new RegExp(`href="[^"]*\\/idol\\/${unit}\\/([a-z0-9_-]+)\\/"`, 'gi'))].map(m => m[1]))]
    for (const slug of links) idolUrls.push({ unit, slug })
  }
  const details = await mapLimit(idolUrls, 8, async ({ unit, slug }) => {
    const page = await fetchText(`https://shinycolors.idolmaster-official.jp/idol/${unit}/${slug}/`)
    const titleMatch = page.match(/<title>([^<]+)<\/title>/i)
    const rawTitle = titleMatch ? decodeHtml(titleMatch[1]) : ''
    // Title format: "櫻木 真乃 さくらぎ まの | アイドルマスター シャイニーカラーズ(シャニマス)"
    const lead = rawTitle.split(/[｜|(（]/)[0].trim()
    const parts = lead.split(/[\s\u3000]+/)
    const cleanName =
      parts.length === 4 && /^[\u3040-\u309fー]+$/.test(parts[2] + parts[3])
        ? parts.slice(0, 2).join('')
        : lead
    const name = normAvatarKey(cleanName)
    if (!name) return null
    return {
      name,
      brand: 'shiny_colors',
      source: 'shiny_enza',
      slug: `sc_${slug}`,
      url: `https://shinycolors.idolmaster-official.jp/assets/img/idol/${unit}/${slug}/idol_main_1.png`,
      opaque: false,
    }
  })
  return details.filter(Boolean)
}

async function discoverGakuen() {
  const html = await fetchText('https://gakuen.idolmaster-official.jp/idol/')
  const out = []
  const seen = new Set()
  const re = /<a[^>]+href="https:\/\/gakuen\.idolmaster-official\.jp\/idol\/(?:([a-z0-9_-]+)\/)?"[^>]*class="idol-nav__link"[^>]*>([\s\S]*?)<\/a>/gi
  for (const m of html.matchAll(re)) {
    const block = m[2]
    const thumbMatch = block.match(/\/idol\/([a-z0-9_-]+)\/thumb\.png/)
    const slug = m[1] || thumbMatch?.[1]
    const nameMatch = block.match(/class="idol-nav__name"[^>]*>([^<]+)</)
    const name = nameMatch ? normAvatarKey(decodeHtml(nameMatch[1])) : ''
    if (!slug || !name || seen.has(name)) continue
    seen.add(name)
    out.push({
      name,
      brand: 'gakuen',
      source: 'gakuen_official',
      slug: `gk_${slug}`,
      url: `https://gakuen.idolmaster-official.jp/assets/img/idol/${slug}/default.png`,
      opaque: false,
    })
  }
  return out
}

async function discoverRoster() {
  if (!REFRESH && existsSync(ROSTER_CACHE)) {
    const cached = JSON.parse(readFileSync(ROSTER_CACHE, 'utf8'))
    if (Array.isArray(cached) && cached.length > 300) {
      console.log(`Loaded cached roster (${cached.length} idols) from ${ROSTER_CACHE}`)
      return cached
    }
  }
  console.log('Discovering official idol portraits across all brands...')
  const [ml, cg, sidem, shiny, gakuen] = await Promise.all([
    discoverMillionLive(),
    discoverCinderellaGirls(),
    discoverSideM(),
    discoverShinyColors(),
    discoverGakuen(),
  ])
  const starlit = STARLIT_ROSTER.map(x => ({
    name: normAvatarKey(x.name),
    brand: x.brand,
    source: 'starlit',
    slug: `765_${x.slug}`,
    url: `https://starlit-season.idolmaster.jp/images/idol/ico/${x.slug}.png`,
    opaque: false,
  }))
  const valiv = VALIV_ROSTER.map(x => ({
    name: normAvatarKey(x.name),
    brand: 'va_liv',
    source: 'valiv_portal',
    slug: `vl_${x.slug}`,
    url: `https://idolmaster-official.jp/assets/img/va-liv/character/${x.id}/image/private/switch.png`,
    opaque: true,
  }))
  const ds = DEARLY_STARS_ROSTER.map(x => ({
    name: normAvatarKey(x.name),
    brand: 'dearly_stars',
    source: 'idollist_main',
    slug: `ds_${x.slug}`,
    url: x.url,
    cropBox: x.cropBox,
    opaque: true,
  }))

  const combined = [...starlit, ...ds, ...cg, ...ml, ...sidem, ...shiny, ...gakuen, ...valiv]
  // Deduplicate by normalized name (earlier priority wins)
  const dedup = []
  const seen = new Set()
  for (const item of combined) {
    if (seen.has(item.name)) continue
    seen.add(item.name)
    dedup.push(item)
  }
  dedup.sort(
    (a, b) =>
      BRAND_ORDER.indexOf(a.brand) - BRAND_ORDER.indexOf(b.brand) ||
      a.name.localeCompare(b.name, 'ja'),
  )
  mkdirSync(CACHE_DIR, { recursive: true })
  writeFileSync(ROSTER_CACHE, JSON.stringify(dedup, null, 2))
  console.log(
    `Discovered ${dedup.length} idols: 765/961=${starlit.length}, DS=${ds.length}, CG=${cg.length}, ML=${ml.length}, SideM=${sidem.length}, Shiny=${shiny.length}, Gakuen=${gakuen.length}, vα-liv=${valiv.length}`,
  )
  return dedup
}

// Single-pass head-and-shoulders cropper reading directly from raw original bytes (zero double compression)
async function cropHeadshot(sharp, filePath, item, override, size) {
  const buf = readFileSync(filePath)
  const meta = await sharp(buf).metadata()
  const W = meta.width
  const H = meta.height

  // Manual explicit crop box (used by Dearly Stars 1280x720 main artwork or user overrides)
  const explicitBox = override?.cropBox || item.cropBox
  if (explicitBox) {
    const left = Math.max(0, Math.min(W - 1, Math.round(explicitBox.left)))
    const top = Math.max(0, Math.min(H - 1, Math.round(explicitBox.top)))
    const width = Math.min(W - left, Math.round(explicitBox.width))
    const height = Math.min(H - top, Math.round(explicitBox.height))
    return sharp(buf)
      .rotate()
      .extract({ left, top, width, height })
      .resize(size, size, { fit: 'cover', kernel: 'lanczos3' })
      .png()
      .toBuffer()
  }

  if (item.source === 'valiv_portal') {
    return sharp(buf).rotate().resize(size, size, { fit: 'cover', kernel: 'lanczos3' }).png().toBuffer()
  }

  if (item.source === 'starlit') {
    // Native 160x160 transparent headshot: avoid unnecessary downscale/upscale when size matches
    if (W === size && H === size && !override) {
      return sharp(buf).png().toBuffer()
    }
    const inner = Math.round(size * (override?.scale ?? 0.96))
    const resized = await sharp(buf)
      .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
      .png()
      .toBuffer()
    return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: resized, left: Math.round((size - inner) / 2), top: size - inner }])
      .png()
      .toBuffer()
  }

  // Alpha scan on raw transparent image
  const { data, info } = await sharp(buf).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const rw = info.width
  const rh = info.height
  const ch = info.channels
  const rowCounts = new Int32Array(rh)
  const rowCenterX = new Float64Array(rh)

  for (let y = 0; y < rh; y++) {
    let cnt = 0
    let sumX = 0
    const rowOff = y * rw * ch
    for (let x = 0; x < rw; x++) {
      if (data[rowOff + x * ch + 3] > 32) {
        cnt++
        sumX += x
      }
    }
    rowCounts[y] = cnt
    if (cnt > 0) rowCenterX[y] = sumX / cnt
  }

  let topY = 0
  while (topY < rh && rowCounts[topY] < 12) topY++

  if (item.source === 'cg_official') {
    const crop = Math.round(rw * (override?.cropRatio ?? 1.0))
    const padTop = Math.round(crop * (override?.topPad ?? 0.04))
    const y0 = Math.max(0, topY - padTop + Math.round((override?.offsetY ?? 0) * crop))
    const destTop = Math.max(0, padTop - topY)
    const availH = Math.min(crop - destTop, rh - y0)
    const xStart = Math.round((rw - crop) / 2 + (override?.offsetX ?? 0) * crop)
    const srcX = Math.max(0, xStart)
    const srcRight = Math.min(rw, xStart + crop)
    const srcW = Math.max(1, srcRight - srcX)
    const extracted = await sharp(buf)
      .rotate()
      .extract({ left: srcX, top: y0, width: srcW, height: Math.max(1, availH) })
      .png()
      .toBuffer()
    const composed = await sharp({
      create: { width: crop, height: crop, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: extracted, left: srcX - xStart, top: destTop }])
      .png()
      .toBuffer()
    return sharp(composed).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
  }

  // Calibrated per-source head-and-shoulders framing parameters
  const defaults = {
    mltd: { cropRatio: 0.62, minHeadW: 190, topPad: 0.02, crownBack: 0.14, scanH: 0.45 },
    sidem_portal: { cropRatio: 0.52, minHeadW: 130, topPad: 0.04, crownBack: 0.14, scanH: 0.42 },
    shiny_enza: { cropRatio: 0.50, minHeadW: 165, topPad: 0.02, crownBack: 0.14, scanH: 0.42 },
    gakuen_official: { cropRatio: 0.66, minHeadW: 160, topPad: 0.05, crownBack: 0.14, scanH: 0.38 },
  }[item.source] || { cropRatio: 0.55, minHeadW: 140, topPad: 0.04, crownBack: 0.14, scanH: 0.42 }

  const cfg = { ...defaults, ...override }
  const crop = Math.round(rw * cfg.cropRatio)

  let headY = topY
  while (headY < rh && rowCounts[headY] < cfg.minHeadW) headY++
  if (headY >= rh * 0.5) headY = topY
  const crownY = Math.max(topY, headY - Math.round(crop * cfg.crownBack))
  const yStart = crownY - Math.round(crop * cfg.topPad) + Math.round((cfg.offsetY ?? 0) * crop)

  const scanEnd = Math.min(rh, crownY + Math.round(crop * cfg.scanH))
  let wSum = 0
  let xSum = 0
  for (let y = crownY; y < scanEnd; y++) {
    if (rowCounts[y] > 20) {
      wSum += rowCounts[y]
      xSum += rowCenterX[y] * rowCounts[y]
    }
  }
  const cx = (wSum > 0 ? Math.round(xSum / wSum) : Math.round(rw / 2)) + Math.round((cfg.offsetX ?? 0) * crop)
  const xStart = cx - Math.round(crop / 2)

  const srcX = Math.max(0, xStart)
  const srcY = Math.max(0, yStart)
  const srcRight = Math.min(rw, xStart + crop)
  const srcBottom = Math.min(rh, yStart + crop)
  const srcW = Math.max(1, srcRight - srcX)
  const srcH = Math.max(1, srcBottom - srcY)

  const extracted = await sharp(buf)
    .rotate()
    .extract({ left: srcX, top: srcY, width: srcW, height: srcH })
    .png()
    .toBuffer()
  const composed = await sharp({
    create: { width: crop, height: crop, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: extracted, left: srcX - xStart, top: srcY - yStart }])
    .png()
    .toBuffer()
  return sharp(composed).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
}

async function main() {
  const { default: sharp } = await import('sharp')
  mkdirSync(RAW_DIR, { recursive: true })

  const overrides = existsSync(OVERRIDES_FILE)
    ? JSON.parse(readFileSync(OVERRIDES_FILE, 'utf8'))
    : {}

  const roster = await discoverRoster()

  // Stage 1: Fetch raw original bytes into .avatar-cache/raw/ (NO lossy compression, NO resize)
  let fetched = 0
  let cached = 0
  let failed = 0
  const ready = []

  await mapLimit(roster, 8, async item => {
    const safe = /^[a-z0-9_-]{1,120}$/i.test(item.slug)
      ? item.slug
      : 'avatar_' + createHash('sha256').update(item.name).digest('hex').slice(0, 16)
    const rawPath = join(RAW_DIR, safe)
    try {
      if (REFRESH || !existsSync(rawPath)) {
        const res = await fetch(item.url, {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(30000),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const bytes = Buffer.from(await res.arrayBuffer())
        await sharp(bytes).metadata()
        writeFileSync(rawPath, bytes)
        fetched++
      } else {
        cached++
      }
      ready.push({ ...item, rawPath })
    } catch (error) {
      failed++
      console.warn(`WARN ${item.name} (${item.slug}): ${error.message}`)
    }
  })

  // Keep deterministic brand + ja name order after concurrent downloads
  ready.sort(
    (a, b) =>
      BRAND_ORDER.indexOf(a.brand) - BRAND_ORDER.indexOf(b.brand) ||
      a.name.localeCompare(b.name, 'ja'),
  )
  console.log(`Raw originals ready: ${ready.length}/${roster.length} (fetched=${fetched}, cached=${cached}, failed=${failed})`)

  // Stage 2: Single-pass head crop + WebP atlas encoding into public/avatars/
  rmSync(OUT_DIR, { recursive: true, force: true })
  mkdirSync(OUT_DIR, { recursive: true })

  const perSheet = GRID_COLS * GRID_COLS
  const sheets = []
  const entries = Object.create(null)

  for (let start = 0; start < ready.length; start += perSheet) {
    const batch = ready.slice(start, start + perSheet)
    const sheetIndex = sheets.length
    const rows = Math.ceil(batch.length / GRID_COLS)
    const url = `avatars/atlas-${String(sheetIndex).padStart(2, '0')}.webp`

    const layers = await mapLimit(batch, 8, async (item, i) => {
      const col = i % GRID_COLS
      const row = Math.floor(i / GRID_COLS)
      entries[item.name] = item.opaque
        ? [sheetIndex, col, row, item.brand, 1]
        : [sheetIndex, col, row, item.brand]
      const input = await cropHeadshot(sharp, item.rawPath, item, overrides[item.name], AVATAR_SIZE)
      return { input, left: col * AVATAR_SIZE, top: row * AVATAR_SIZE }
    })

    await sharp({
      create: {
        width: GRID_COLS * AVATAR_SIZE,
        height: rows * AVATAR_SIZE,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(layers)
      .webp({ quality: AVATAR_QUALITY, alphaQuality: AVATAR_ALPHA_QUALITY })
      .toFile(join('public', url))

    sheets.push({ url, cols: GRID_COLS, rows })
  }

  // Filter aliases to targets that actually exist in entries
  const aliases = Object.create(null)
  for (const [alias, target] of Object.entries(BUILTIN_ALIASES)) {
    const normAlias = normAvatarKey(alias)
    const normTarget = normAvatarKey(target)
    if (entries[normTarget] && !entries[normAlias]) {
      aliases[normAlias] = normTarget
    }
  }

  const manifest = {
    version: 1,
    cell: AVATAR_SIZE,
    sheets,
    entries,
    aliases,
  }
  writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest))

  // Optional coverage report against public/data/people/index.json
  const peopleIndexPath = join('public', 'data', 'people', 'index.json')
  if (existsSync(peopleIndexPath)) {
    const peopleIdx = JSON.parse(readFileSync(peopleIndexPath, 'utf8'))
    const allChars = new Set()
    for (const p of peopleIdx.people || []) {
      for (const c of p.characters || []) allChars.add(c)
    }
    const matched = []
    const unmatched = []
    for (const c of allChars) {
      const key = normAvatarKey(c)
      const resolved = entries[key] || (aliases[key] && entries[aliases[key]])
      if (resolved) matched.push(c)
      else unmatched.push(c)
    }
    console.log(`Project character coverage: ${matched.length}/${allChars.size} matched`)
    if (unmatched.length) {
      console.log(`Unmatched character strings (${unmatched.length}):`, unmatched.slice(0, 30))
    }
  }

  if (EMIT_QA) {
    console.log(`Atlas sheets ready at ${OUT_DIR}/atlas-*.webp (cell=${AVATAR_SIZE}, quality=${AVATAR_QUALITY})`)
  }
  console.log(`Done: ${ready.length} idol avatars packed into ${sheets.length} sheets (${AVATAR_SIZE}px, WebP q=${AVATAR_QUALITY}, alphaQ=${AVATAR_ALPHA_QUALITY})`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
