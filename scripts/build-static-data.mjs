import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const BRAND_ORDER = [
  '765pro', 'cinderella_girls', 'million_live', 'sidem',
  'shiny_colors', 'gakuen', 'va_liv', 'dearly_stars', 'cross_brand',
]
const OFFVOCAL_RE =
  /off\s*vocal|オリジナル[・\s]*カラオケ|カラオケ|karaoke|instrumental|\binst\.?\b/i
const DRAMA_RE =
  /ドラマ(?!ティック)|\bdrama\b|番外編|プロローグ|エピローグ|トーク|\btalk\b|ミニドラマ|オーディオドラマ|ご挨拶|ボーナス[・\s]*ドラマ|連続ラジオ小説|ラジオ小説|music\s*video|making\s*of|特典映像|^ボーナス[・\s]*トラック\d*$/i
const BONUS_TAG_RE = /\s*[\[\(（【]\s*bonus\s*track\s*[\]\)）】]\s*|\s*※\s*bonus\s*track\s*/gi
const MASTER_VER_RE = /[\(\[（【]?\s*(?:M@STER|Starlight\s*Master)\s*VERSION\s*[\)\]）】]?/gi
const TRACK_TIEIN_NOTE_RE = /\s*[\(（]\s*(?:TVアニメ|アニメ|ゲーム|劇場版|Webアニメ)『[^』]+』[^)）]*[\)）]\s*/gi
const TRACK_RUBY_PREFIX_RE = /ルビ[:：]\s*/gi
const TRACK_TRAILING_FIVESTARS_RE = /\s+THE\s+IDOLM@STER\s+FIVE\s+STARS!+$/i
const VARIANT_QUALIFIERS = [
  ['offvocal', OFFVOCAL_RE],
  ['game_ver', /game\s*ver|ゲーム\s*ver|ゲームバージョン|game\s*size/i],
  ['solo', /solo\s*ver|ソロ[・\s]*リミックス|ソロ\s*ver|ソロバージョン/i],
  ['remix', /remix|リミックス|arrange|アレンジ|8-?bit|piano\s*ver|acoustic/i],
  ['live', /\blive\b|ライブ|＠.*公演|ツアー/i],
  ['short', /short\s*ver|ショート|tv\s*size|\bedit\b/i],
  ['char_ver', /[\(\[「【][^)\]」】]{1,25}\s*(?:ver\.?|バージョン)[\)\]」】]/i],
]

function normText(input) {
  if (!input) return ''
  let s = input.normalize('NFKC').toLowerCase()
  s = s.replace(BONUS_TAG_RE, '')
  s = s.replace(/俠/g, '侠').replace(/髙/g, '高').replace(/﨑/g, '崎').replace(/[邊邉]/g, '辺')
  s = s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
  s = s.replace(/[\s\u3000・･!！?？「」『』【】()（）\[\]～〜~ー\-_.,:：/／&＆"'☆♡♪★◎●○◆◇■□※]+/g, '')
  return s
}

function strictSongKey(title) {
  const nfkc = (title || '')
    .normalize('NFKC')
    .replace(BONUS_TAG_RE, '')
    .replace(TRACK_TIEIN_NOTE_RE, '')
    .replace(TRACK_RUBY_PREFIX_RE, '')
    .replace(TRACK_TRAILING_FIVESTARS_RE, '')
  const withoutMaster = nfkc.replace(MASTER_VER_RE, '')
  const quals = []
  for (const [name, pat] of VARIANT_QUALIFIERS) {
    if (pat.test(withoutMaster)) quals.push(name)
  }
  const base = normText(withoutMaster)
  return base ? `${base}|${quals.sort().join(',')}` : ''
}

const NON_SONG_STAGE_RE =
  /^(?:mc\s*\d*|overture|opening|ending|encore(?:\s*\d+)?$|vtr|interlude|prologue|epilogue|pv|cm|spot|trailer|teaser|digest)\b|^(?:mc|vtr)\d|^(?!(?:オープニング|エンディング)[・\s]*テーマ)(?:オープニング|エンディング|アンコール|幕間|挨拶|開演前|終演後|開演|終演|朗読|オーディオコメンタリー|メイキング|ダイジェスト|特典映像)(?:$|[\s　0-9０-９\-–—~〜「『\(\[（【!！退場の劇])|(?:ジングル|ナレーション|ボイスストーリー|モノローグ|カーテンコール|メイキング|ダイジェスト|オーディオコメンタリー|インタビュー|バラエティ|開演前|終演後|影ナレ|コーナー|の巻$|dj\s*inter|公開録音|\btalks?\b|(?<![a-z])(?:mc|vtr)(?![a-z]))/i
const NON_SONG_DRAMA_RE =
  /(?:ジングル|ナレーション|ボイスストーリー|モノローグ|カーテンコール|メイキング|ダイジェスト|オーディオコメンタリー|インタビュー|バラエティ|開演前|終演後|影ナレ|コーナー|の巻$|dj\s*inter|公開録音|\btalks?\b|(?<![a-z])(?:mc|vtr)(?![a-z]))/i
const PURE_MASTER_TAG_RE = /^(?:M@STER|Starlight\s*Master)\s*VERSION$/i
const VARIANT_BRACKET_RE =
  /(?:ver\.?|version|バージョン|ヴァージョン|ソロ|solo|game|ゲーム|short|ショート|tv\s*size|tv\s*サイズ|movie|anime|アニメ|full\b|edit\b|long\b|remix|リミックス|arrange|アレンジ|re-?arrange|mix\b|piano|acoustic|8-?bit|live|ライブ|another|アナザー|re-?rec|remaster|rem@ster|m@ster|starlight\s*master|bonus\s*track|オリジナル新曲|用新曲|新曲$|カバー曲|歌[:：]|feat\.|new\s*generations|single\b|album\b|extended|inst\.?|instrumental|カラオケ|off\s*vocal|オフボーカル|伴奏)/i
const VARIANT_KIND_ORDER = ['original', 'solo', 'unit', 'size', 'remix', 'live', 'other', 'offvocal']
const VARIANT_KIND_LABEL = {
  original: '原版', solo: 'Solo', unit: '角色 / 组合版', size: 'Game / Short',
  remix: 'Remix / 改编', live: 'LIVE', other: '其他版本', offvocal: 'Off Vocal',
}

function parseSongVariant(rawTitle, mediaType) {
  let s = (rawTitle || '').normalize('NFKC').trim()
  const tags = []
  s = s
    .replace(BONUS_TAG_RE, ' ')
    .replace(TRACK_TIEIN_NOTE_RE, ' ')
    .replace(TRACK_RUBY_PREFIX_RE, '')
    .replace(TRACK_TRAILING_FIVESTARS_RE, '')
    .replace(/\s*[*＊※†‡]+\s*$/, '')
    .trim()

  let prev
  do {
    prev = s
    let m = s.match(/\s*([\(\[])\s*([^\(\)\[\]]{1,80})\s*([\)\]])\s*$/)
    if (m && m.index > 0) {
      const open = m[1], inner = m[2].trim(), close = m[3]
      const matchedPair = (open === '(' && close === ')') || (open === '[' && close === ']')
      if (matchedPair) {
        const isBdPerformer = open === '[' && (mediaType === 'Blu-ray' || mediaType === 'DVD') && !s.slice(0, m.index).endsWith(':')
        if (VARIANT_BRACKET_RE.test(inner) || isBdPerformer) {
          tags.unshift(inner)
          s = s.slice(0, m.index).trim()
          continue
        }
      }
    }
    m = s.match(/(?:[\s　]*|(?<=[\)\]」』]))(?<![\(\[])(歌[:：][^)\]]+)$/i)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/[\s　]*((?:オリジナル[・\s]*)?カラオケ|off\s*vocal(?:\s*ver\.?)?)\s*$/i)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/(?:[\s　]+|(?<=[\)\]」』!！?？]))(instrumental|inst\.?)\s*$/i)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/(?:[\s　]+|(?<=[\)\]」』]))([^\s\(\[\)\]「」『』]{1,30}\s*(?:ソロ[・\s]*リミックス|ソロ\s*ver\.?|solo\s*ver\.?))\s*$/i)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/(?:[\s　]+|(?<=[\)\]」』]))([^\s\(\[\)\]「」『』]{1,25}\s+(?:ver\.?|version))\s*$/i)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/\s*[-–—~〜]\s*([^-–—~〜]{0,50}?(?:remix|リミックス|mix|ver\.?|version|arrange|アレンジ|instrumental|off\s*vocal|カラオケ|\binst\.?\b)[^-–—~〜]*)\s*[-–—~〜]\s*$/i)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/\s*[~〜]\s*([^~〜]{1,40}・[^~〜]{1,40})\s*[~〜]\s*$/)
    if (m && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    if (tags.length > 0 && /^「[^」]+」$/.test(s)) {
      s = s.slice(1, -1).trim()
      continue
    }
  } while (s !== prev)

  const baseNorm = normText(s)
  const isOffVocal = OFFVOCAL_RE.test((rawTitle || '').normalize('NFKC'))
  const isVideo = mediaType === 'Blu-ray' || mediaType === 'DVD'
  const meaningful = tags.filter(t => !PURE_MASTER_TAG_RE.test(t) && !/^(?:オリジナル新曲|用新曲|新曲|カバー曲)$/i.test(t))
  const joined = meaningful.join(' ')

  let variantKind
  if (isOffVocal) variantKind = 'offvocal'
  else if (/(?:ソロ|solo)/i.test(joined)) variantKind = 'solo'
  else if (/(?:remix|リミックス|arrange|アレンジ|re-?arrange|rem@ster|\bmix\b|piano|acoustic|8-?bit|another|アナザー)/i.test(joined)) variantKind = 'remix'
  else if (isVideo || /(?:\blive\b|ライブ|公演|ツアー|tour)/i.test(joined)) variantKind = 'live'
  else if (/(?:game|ゲーム|short|ショート|tv\s*size|tv\s*サイズ|movie|anime|アニメ|\bfull\b|\bedit\b|\blong\b|extended)/i.test(joined)) variantKind = 'size'
  else if (!meaningful.length) variantKind = 'original'
  else if (/(?:japanese|english|chinese|korean|single|album|original|re-?rec|remaster|\bbgm\b)/i.test(joined)) variantKind = 'other'
  else variantKind = 'unit'

  let variantLabel, variantKey
  if (variantKind === 'original') {
    variantLabel = '原版'
    variantKey = 'original'
  } else if (variantKind === 'offvocal') {
    const nonOff = meaningful.filter(t => !OFFVOCAL_RE.test(t))
    variantLabel = nonOff.length ? `${nonOff.join(' / ')} (Off Vocal)` : 'Off Vocal'
    variantKey = 'offvocal:' + normText(nonOff.join(' '))
  } else if (variantKind === 'live') {
    variantLabel = meaningful.length ? meaningful.join(' / ') : 'LIVE'
    variantKey = 'live:' + normText(meaningful.join(' '))
  } else {
    variantLabel = meaningful.join(' / ') || VARIANT_KIND_LABEL[variantKind]
    variantKey = `${variantKind}:${normText(meaningful.join(' '))}`
  }

  return { baseTitle: s, baseNorm, variantTags: meaningful, variantKind, variantLabel, variantKey }
}

const labels = {
  '765pro': '765PRO ALLSTARS', dearly_stars: 'Dearly Stars',
  cinderella_girls: 'Cinderella Girls', million_live: 'Million Live!',
  sidem: 'SideM', shiny_colors: 'Shiny Colors', gakuen: '学園アイドルマスター',
  va_liv: 'vα-liv', cross_brand: '合同・クロスブランド',
}
const brands = Object.keys(labels)
// Quoted cells may contain commas, doubled quotes and embedded line breaks.
function readCsv(file) {
  const text = readFileSync(join('data', file), 'utf8').replace(/\r\n?/g, '\n')
  let fields, quoted = false, cell = '', row = []
  const rows = []
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? '\n'
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (ch === ',' || ch === '\n')) {
      if (ch === '\n' && !row.length && !cell) continue
      row.push(cell)
      cell = ''
      if (ch === ',') continue
      if (!fields) fields = row
      else {
        if (row.length !== fields.length) throw Error(file + ' has a malformed record')
        rows.push(Object.fromEntries(fields.map((k, j) => [k, row[j]])))
      }
      row = []
    } else cell += ch
  }
  if (quoted || !fields) throw Error('Invalid CSV in ' + file)
  return rows
}

function load(name, keys, beforeOverrides) {
  const rows = brands.flatMap(b => readCsv('brands/' + b + '/' + name + '.csv'))
  const keyOf = row => JSON.stringify(keys.map(k => row[k]))
  const index = new Map()
  for (const row of rows) {
    const key = keyOf(row)
    index.set(key, index.has(key) ? null : row)
  }
  if (beforeOverrides) beforeOverrides(rows, index, keyOf)
  for (const patch of readCsv('overrides/' + name + '_overrides.csv')) {
    const key = keyOf(patch)
    const target = index.get(key)
    if (!target) throw Error('Missing, ambiguous or repeated override key ' + key)
    index.delete(key)
    for (const [field, value] of Object.entries(patch)) {
      if (value && !keys.includes(field)) target[field] = value === '__CLEAR__' ? '' : value
    }
  }
  return rows
}

const list = cell => cell ? cell.split(' | ') : []
const releaseBrandsMap = new Map()
if (existsSync(join('data', 'release_brands.csv'))) {
  for (const row of readCsv('release_brands.csv')) {
    const slug = row.release_slug.trim()
    const blist = list(row.brands).map(s => s.trim()).filter(Boolean)
    if (slug && blist.length) releaseBrandsMap.set(slug, blist)
  }
}

const generatedAt = new Date().toISOString()
const catalog = new Map()
const albumArtists = new Map()
const details = Object.fromEntries(brands.map(b => [b, Object.create(null)]))
const releases = []
for (const r of load('releases', ['slug'])) {
  const { slug, brand, label, source, url, title, series } = r
  if (catalog.has(slug) || !brands.includes(brand)) throw Error('Invalid release ' + slug)
  const releaseBrands = releaseBrandsMap.get(slug) ?? [brand]
  const releaseHasCommentary = /OPENING\s*[~〜]/.test(r.artists)
  const release = {
    slug, canonicalKey: r.canonical_key, brand, brands: releaseBrands, brandLabel: labels[brand], label, source,
    url, title, series, mediaType: r.media_type, catalogNumbers: list(r.catalog_numbers),
    releaseDate: r.release_date, coverImageUrl: r.cover_image_url,
    artists: list(r.curated_artists || (r.curated_performers || releaseHasCommentary ? '' : r.artists)),
    rawArtists: list(r.artists), performers: list(r.curated_performers),
    contentUpdatedAt: r.content_updated_at, firstSeenAt: r.first_seen_at,
    alternateUrls: list(r.alternate_urls), priceJpy: r.price_jpy ? Number(r.price_jpy) : null,
    releaseDateRaw: r.release_date_raw, tracks: [],
  }
  catalog.set(slug, release)
  albumArtists.set(slug, list(r.curated_artists))
  details[brand][slug] = release
}

const disableEnrichment = process.env.DISABLE_ENRICHMENT === '1' || process.env.IMAS_DISABLE_ENRICHMENT === '1'
let enrichmentMeta
const rows = load('tracks', ['release_slug', 'disc', 'track_number'], (trackRows) => {
  const enrichmentFile = 'enrichment/fujiwarahaji_tracks.csv'
  if (disableEnrichment || !existsSync(join('data', enrichmentFile))) return
  const byKey4 = new Map()
  const key4Of = r => JSON.stringify([r.release_slug, r.disc, r.track_number, r.title])
  for (const row of trackRows) {
    const k = key4Of(row)
    if (!byKey4.has(k)) byKey4.set(k, [])
    byKey4.get(k).push(row)
  }
  let enrichedTracks = 0
  let latestFetched = ''
  for (const patch of readCsv(enrichmentFile)) {
    const targets = byKey4.get(key4Of(patch)) || []
    for (const target of targets) {
      let changed = false
      // Fill ONLY empty official fields; never overwrite official raw or curated values.
      if (!target.curated_artists && !target.artists && patch.artists) {
        target.curated_artists = patch.artists
        changed = true
        if (!target.curated_performers && patch.performers) target.curated_performers = patch.performers
      }
      for (const field of ['lyricists', 'composers', 'arrangers']) {
        if (!target['curated_' + field] && !target[field] && patch[field]) {
          target['curated_' + field] = patch[field]
          changed = true
        }
      }
      if (changed) {
        enrichedTracks++
        if (patch.fetched_at && patch.fetched_at > latestFetched) latestFetched = patch.fetched_at
      }
    }
  }
  if (enrichedTracks > 0) {
    enrichmentMeta = {
      source: 'アイマス楽曲DB ふじわらはじめ',
      url: 'https://fujiwarahaji.me',
      license: 'CC BY-NC 4.0',
      fetchedAt: latestFetched || generatedAt.slice(0, 10),
      enrichedTracks,
    }
  }
})
for (const t of rows) {
  const { tracks, slug } = catalog.get(t.release_slug)
  const disc = Number(t.disc || 1)
  const title = t.title.normalize('NFKC')
  const isOffVocal = OFFVOCAL_RE.test(title)
  const isDrama = DRAMA_RE.test(title)
  tracks.push({
    id: [slug, disc, tracks.length].join(':'), disc,
    number: t.track_number ? Number(t.track_number) : null, title: t.title,
    artists: list(t.curated_artists || (t.curated_performers ? '' : t.artists)), performers: list(t.curated_performers),
    lyricists: list(t.curated_lyricists || t.lyricists),
    composers: list(t.curated_composers || t.composers),
    arrangers: list(t.curated_arrangers || t.arrangers),
    ...(t.artists && !t.curated_artists && !t.curated_performers && { artistsUncurated: true }),
    ...(t.artists && { rawArtists: list(t.artists) }),
    ...(t.lyricists && { rawLyricists: list(t.lyricists) }),
    ...(t.composers && { rawComposers: list(t.composers) }),
    ...(t.arrangers && { rawArrangers: list(t.arrangers) }),
    isOffVocal, isDrama, isOptional: isDrama || isOffVocal,
  })
}
for (const release of catalog.values()) {
  release.totalTracks = release.tracks.length
  release.creators = [...new Set(release.tracks.flatMap(t =>
    [...t.lyricists, ...t.composers, ...t.arrangers]))].sort()
  const { tracks, rawArtists, alternateUrls, priceJpy, releaseDateRaw, ...summary } = release
  summary.performers = [...new Set([...release.performers, ...tracks.flatMap(t => t.performers)])].sort()
  releases.push(summary)
}

const items = readCsv('recent_changes.csv').map(r => {
  const { slug, brand, brandLabel, title } = catalog.get(r.release_slug)
  return { detectedAt: r.detected_at, releaseSlug: slug, brand, brandLabel, title,
    changeType: r.change_type, summary: r.summary }
})

function write(file, value) {
  writeFileSync(join('public', file), JSON.stringify(value))
}

const seriesOrder = {}
if (existsSync(join('data', 'series_order.csv'))) {
  for (const row of readCsv('series_order.csv')) {
    const byBrand = seriesOrder[row.brand] ??= {}
    const listForMedia = byBrand[row.media_type] ??= []
    if (!listForMedia.includes(row.series)) listForMedia.push(row.series)
  }
}

mkdirSync('public/data/brands', { recursive: true })
rmSync('public/covers', { recursive: true, force: true })
mkdirSync('public/covers', { recursive: true })
writeSongs()
const brandCounts = {}
for (const brand of brands) {
  brandCounts[brand] = Object.keys(details[brand]).length
  write('data/brands/' + brand + '.json', details[brand])
}
write('data/index.json', {
  generatedAt, totalReleases: releases.length, totalTracks: rows.length, brandCounts, seriesOrder,
  ...(enrichmentMeta && { enrichment: enrichmentMeta }),
  releases: process.env.TOY_SLIM_INDEX === '1' ? releases.map(slimRelease) : releases,
})
write('data/recent.json', { generatedAt, items })
writePeople()

function slimRelease({ coverImageUrl, url, canonicalKey, label, source, contentUpdatedAt, firstSeenAt, brandLabel, ...summary }) {
  for (const key of ['catalogNumbers', 'artists', 'performers', 'creators']) {
    if (summary[key]?.length === 0) delete summary[key]
  }
  return summary
}

async function buildAtlas(sharp, paths) {
  const cell = Number(process.env.COVER_ATLAS_CELL) || 180
  const quality = Number(process.env.COVER_ATLAS_QUALITY) || 70
  const sheets = []
  const entries = Object.create(null)
  const media = ['CD', 'Digital', 'Other', 'Blu-ray', 'DVD']
  function seriesRank(r) {
    const rank = seriesOrder[r.brand]?.[r.mediaType]?.indexOf(r.series) ?? -1
    return rank < 0 ? Infinity : rank
  }
  const ordered = releases.filter(r => paths.has(r.slug))
    .sort((a, b) => media.indexOf(a.mediaType) - media.indexOf(b.mediaType)
      || BRAND_ORDER.indexOf(a.brand) - BRAND_ORDER.indexOf(b.brand)
      || seriesRank(a) - seriesRank(b))
  for (let start = 0; start < ordered.length; start += 25) {
    const batch = ordered.slice(start, start + 25)
    const index = sheets.length
    const rows = Math.ceil(batch.length / 5)
    const url = 'covers/atlas-' + String(index).padStart(2, '0') + '.webp'
    const layers = await Promise.all(batch.map(async ({ slug }, i) => {
      const col = i % 5
      const row = Math.floor(i / 5)
      entries[slug] = [index, col, row]
      const file = paths.get(slug)
      const meta = await sharp(file).metadata()
      const swapped = meta.orientation >= 5 && meta.orientation <= 8
      const width = swapped ? meta.height : meta.width
      const height = swapped ? meta.width : meta.height
      const ratio = width && height ? width / height : 1
      const nonSquare = ratio < 0.85 || ratio > 1.18
      const input = await sharp(file)
        .rotate()
        .resize(
          cell,
          cell,
          nonSquare
            ? { fit: 'contain', background: { r: 244, g: 246, b: 251, alpha: 1 } }
            : { fit: 'cover' },
        )
        .png()
        .toBuffer()
      return { input, left: col * cell, top: row * cell }
    }))
    await sharp({ create: { width: 5 * cell, height: rows * cell, channels: 4, background: 'transparent' } })
      .composite(layers).webp({ quality }).toFile(join('public', url))
    sheets.push({ url, cols: 5, rows })
  }
  return { version: 2, sheets, entries }
}

async function thumbnails() {
  const atlas = process.env.COVER_ATLAS === '1'
  const { default: sharp } = await import('sharp')
  const rawDir = join('.cover-cache', 'raw')
  mkdirSync(rawDir, { recursive: true })
  const pending = releases.filter(r => r.coverImageUrl).values()
  const paths = new Map()
  const refreshCovers = process.env.REFRESH_COVERS === '1'
  const coverMaxDim = Number(process.env.COVER_MAX_DIM) || 360
  const coverQuality = Number(process.env.COVER_QUALITY) || 80
  async function worker() {
    for (const { slug, coverImageUrl } of pending) {
      const safe = /^[a-z0-9_-]{1,180}$/i.test(slug) ? slug :
        'cover.' + createHash('sha256').update(slug).digest('hex')
      const file = safe + '.webp'
      const rawCache = join(rawDir, safe)
      const legacyCache = join('.cover-cache', file)
      try {
        let source = rawCache
        if (refreshCovers || !existsSync(rawCache)) {
          try {
            const response = await fetch(coverImageUrl, {
              headers: { 'User-Agent': 'imas-music-metadata/1.0' },
              signal: AbortSignal.timeout(35000),
            })
            if (!response.ok) throw Error('HTTP ' + response.status)
            const bytes = Buffer.from(await response.arrayBuffer())
            await sharp(bytes).metadata()
            writeFileSync(rawCache, bytes)
          } catch (error) {
            if (existsSync(rawCache)) {
              console.warn(slug, error.message, '(using cached raw cover)')
            } else if (existsSync(legacyCache)) {
              source = legacyCache
              console.warn(slug, error.message, '(falling back to legacy webp cache)')
            } else {
              throw error
            }
          }
        }
        if (atlas) {
          paths.set(slug, source)
          continue
        }
        if (source === legacyCache && coverMaxDim === 360 && coverQuality === 80) {
          copyFileSync(legacyCache, join('public/covers', file))
        } else {
          await sharp(source)
            .rotate()
            .resize(coverMaxDim, coverMaxDim, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: coverQuality })
            .toFile(join('public/covers', file))
        }
        paths.set(slug, 'covers/' + file)
      } catch (error) {
        console.warn(slug, error.message)
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  if (atlas) return buildAtlas(sharp, paths)
  return Object.fromEntries([...paths].sort())
}

const enabled = process.env.CACHE_COVERS === '1' || process.env.IMAS_CACHE_COVERS === '1'
write('covers/manifest.json', enabled ? await thumbnails() : {})

function creditsByName(artists, performers, track) {
  const credits = new Map()
  function add(role, names) {
    for (const value of names) {
      const match = role === 'performer' && value.match(/^(.+?)\s+\(([^()]+)\)$/)
      const name = (match ? match[1] : value).trim()
      if (!name) continue
      if (!credits.has(name)) credits.set(name, { roles: [], characters: [] })
      const { roles, characters } = credits.get(name)
      if (!roles.includes(role)) roles.push(role)
      if (match && !characters.includes(match[2])) characters.push(match[2])
    }
  }
  add('artist', artists)
  add('performer', performers)
  if (track) {
    add('lyricist', track.lyricists)
    add('composer', track.composers)
    add('arranger', track.arrangers)
  }
  return credits
}

function writeSongs() {
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
  const bucketName = n => 'b' + n.toString(16).padStart(2, '0')
  const sanitizeId = s => s.replace(/[#%/?\\]+/g, '')

  const songGroupOverrides = new Map()
  const overridePath = 'overrides/song_groups.csv'
  if (existsSync(join('data', overridePath))) {
    for (const row of readCsv(overridePath)) {
      if (!row.song_group) continue
      const key = JSON.stringify([row.release_slug, row.disc, row.track_number, row.title])
      songGroupOverrides.set(key, {
        songGroup: row.song_group.trim(),
        canonicalTitle: (row.canonical_title || '').trim(),
      })
    }
  }

  function creatorSignatureSet(track) {
    const out = new Set()
    const addField = (prefix, values) => {
      if (!values.length) return
      const joined = values.join('').replace(/&?#0*39;/g, "'")
      const joinedNorm = normText(joined)
      if (joinedNorm) out.add(prefix + ':' + joinedNorm)
      for (const v of values) {
        const cleaned = normText(v.replace(/&?#0*39;/g, "'"))
        if (cleaned) out.add(prefix + ':' + cleaned)
      }
    }
    addField('L', track.lyricists)
    addField('C', track.composers)
    return out
  }

  function setsOverlap(a, b) {
    for (const x of a) if (b.has(x)) return true
    return false
  }

  const byOverrideGroup = new Map()
  const byBaseNorm = new Map()

  for (const release of catalog.values()) {
    for (const track of release.tracks) {
      const overrideKey = JSON.stringify([release.slug, String(track.disc), track.number == null ? '' : String(track.number), track.title])
      const override = songGroupOverrides.get(overrideKey)
      if (override?.songGroup === '__NON_SONG__') {
        track.isDrama = true
        track.isOptional = true
        continue
      }

      const hasSongCredits = track.lyricists.length > 0 || track.composers.length > 0
      const hasCredits = hasSongCredits || track.arrangers.length > 0
      if (track.isDrama && !hasSongCredits) continue
      const trimmed = track.title.normalize('NFKC').trim()
      if (!hasCredits && NON_SONG_STAGE_RE.test(trimmed)) {
        if (NON_SONG_DRAMA_RE.test(trimmed)) {
          track.isDrama = true
          track.isOptional = true
        }
        continue
      }

      const parsed = parseSongVariant(track.title, release.mediaType)
      if (!parsed.baseNorm) continue

      const entry = { release, track, parsed, override }

      if (override) {
        if (!byOverrideGroup.has(override.songGroup)) byOverrideGroup.set(override.songGroup, [])
        byOverrideGroup.get(override.songGroup).push(entry)
      } else {
        if (!byBaseNorm.has(parsed.baseNorm)) byBaseNorm.set(parsed.baseNorm, [])
        byBaseNorm.get(parsed.baseNorm).push(entry)
      }
    }
  }

  const clusters = []
  for (const [songGroup, entries] of byOverrideGroup) {
    clusters.push({
      idSeed: songGroup,
      explicitId: true,
      canonicalOverride: entries.find(e => e.override?.canonicalTitle)?.override.canonicalTitle || '',
      entries,
    })
  }

  for (const [baseNorm, entries] of byBaseNorm) {
    const sub = []
    const uncredited = []
    for (const entry of entries) {
      const cs = creatorSignatureSet(entry.track)
      if (!cs.size) {
        uncredited.push(entry)
        continue
      }
      const matching = sub.filter(c => setsOverlap(c.creators, cs))
      if (!matching.length) {
        sub.push({ creators: new Set(cs), brands: new Set([entry.release.brand]), entries: [entry] })
      } else {
        const target = matching[0]
        for (const x of cs) target.creators.add(x)
        target.brands.add(entry.release.brand)
        target.entries.push(entry)
        for (let i = 1; i < matching.length; i++) {
          const other = matching[i]
          for (const x of other.creators) target.creators.add(x)
          for (const b of other.brands) target.brands.add(b)
          target.entries.push(...other.entries)
          sub.splice(sub.indexOf(other), 1)
        }
      }
    }

    if (!sub.length) {
      sub.push({ creators: new Set(), brands: new Set(entries.map(e => e.release.brand)), entries: [...entries] })
    } else {
      for (const u of uncredited) {
        const byBrand = sub.filter(c => c.brands.has(u.release.brand))
        const target = byBrand.length === 1
          ? byBrand[0]
          : sub.reduce((a, b) => a.entries.length >= b.entries.length ? a : b)
        target.entries.push(u)
        target.brands.add(u.release.brand)
      }
    }

    const baseId = sanitizeId(baseNorm) || createHash('sha256').update(baseNorm).digest('hex').slice(0, 10)
    if (sub.length === 1) {
      clusters.push({ idSeed: baseId, explicitId: false, canonicalOverride: '', entries: sub[0].entries })
    } else {
      // Disambiguate homonym songs deterministically
      const brandCountsInSplit = new Map()
      const clusterMeta = sub.map(c => {
        const primaryBrand = BRAND_ORDER.find(b => c.brands.has(b)) || [...c.brands].sort()[0] || 'other'
        brandCountsInSplit.set(primaryBrand, (brandCountsInSplit.get(primaryBrand) || 0) + 1)
        return { ...c, primaryBrand }
      })
      for (const c of clusterMeta) {
        const sig = [...c.creators].sort().join('|')
        const suffix = brandCountsInSplit.get(c.primaryBrand) === 1
          ? c.primaryBrand
          : createHash('sha256').update(sig || c.entries[0].track.id).digest('hex').slice(0, 6)
        clusters.push({ idSeed: `${baseId}-${suffix}`, explicitId: false, canonicalOverride: '', entries: c.entries })
      }
    }
  }

  const usedIds = new Set()
  const buckets = Array.from({ length: 32 }, () => Object.create(null))
  const songs = []
  const songBrandCounts = {}

  for (const cluster of clusters) {
    let songId = cluster.idSeed
    if (usedIds.has(songId)) {
      let n = 2
      while (usedIds.has(`${songId}-${n}`)) n++
      songId = `${songId}-${n}`
    }
    usedIds.add(songId)

    const { entries } = cluster
    const mainEntries = entries.filter(e => !e.track.isOptional)
    const titlePool = mainEntries.length ? mainEntries : entries

    function titleRank(e) {
      const kindRank = e.parsed.variantKind === 'original' ? 0 : e.parsed.variantKind === 'live' ? 2 : 1
      const mediaRank = e.release.mediaType === 'CD' || e.release.mediaType === 'Digital' ? 0 : 1
      const date = e.release.releaseDate || '9999-99-99'
      return [kindRank, mediaRank, date, e.parsed.baseTitle.length]
    }
    const rep = titlePool.reduce((a, b) => {
      const ra = titleRank(a), rb = titleRank(b)
      for (let i = 0; i < ra.length; i++) {
        if (ra[i] !== rb[i]) return ra[i] < rb[i] ? a : b
      }
      return compare(a.parsed.baseTitle, b.parsed.baseTitle) <= 0 ? a : b
    })
    const songTitle = cluster.canonicalOverride || rep.parsed.baseTitle

    const variantMap = new Map()
    for (const { release, track, parsed } of entries) {
      track.songId = songId
      track.songTitle = songTitle
      track.variantKind = parsed.variantKind
      track.variantLabel = parsed.variantLabel

      if (!variantMap.has(parsed.variantKey)) {
        variantMap.set(parsed.variantKey, {
          key: parsed.variantKey,
          kind: parsed.variantKind,
          label: parsed.variantLabel,
          isOptional: track.isOptional,
          artistsSet: new Set(),
          arrangersSet: new Set(),
          tracks: [],
        })
      }
      const v = variantMap.get(parsed.variantKey)
      if (!track.isOptional) v.isOptional = false
      if (!track.artistsUncurated) {
        for (const a of track.artists) v.artistsSet.add(a)
      }
      for (const a of track.arrangers) v.arrangersSet.add(a)
      v.tracks.push({
        id: track.id,
        releaseSlug: release.slug,
        releaseTitle: release.title,
        releaseDate: release.releaseDate,
        brand: release.brand,
        series: release.series,
        mediaType: release.mediaType,
        disc: track.disc,
        number: track.number,
        title: track.title,
        artists: track.artistsUncurated ? [] : track.artists,
        performers: track.performers,
        lyricists: track.lyricists,
        composers: track.composers,
        arrangers: track.arrangers,
        isOffVocal: track.isOffVocal,
        isOptional: track.isOptional,
      })
    }

    const variants = [...variantMap.values()].map(v => {
      v.tracks.sort((a, b) => compare(a.releaseDate || '9999', b.releaseDate || '9999')
        || compare(a.releaseSlug, b.releaseSlug) || a.disc - b.disc || (a.number ?? Infinity) - (b.number ?? Infinity))
      return {
        key: v.key,
        kind: v.kind,
        label: v.label,
        isOptional: v.isOptional,
        artists: [...v.artistsSet].sort(),
        arrangers: [...v.arrangersSet].sort(),
        tracks: v.tracks,
      }
    }).sort((a, b) =>
      VARIANT_KIND_ORDER.indexOf(a.kind) - VARIANT_KIND_ORDER.indexOf(b.kind)
      || compare(a.tracks[0]?.releaseDate || '9999', b.tracks[0]?.releaseDate || '9999')
      || compare(a.label, b.label))

    const songBrands = BRAND_ORDER.filter(b => entries.some(e => (e.release.brands ?? [e.release.brand]).includes(b)))
    for (const b of songBrands) songBrandCounts[b] = (songBrandCounts[b] || 0) + 1

    const dates = entries.map(e => e.release.releaseDate).filter(Boolean).sort()
    const firstReleaseDate = dates[0] || ''
    const creditPool = mainEntries.length ? mainEntries : entries
    const lyricists = [...new Set(creditPool.flatMap(e => e.track.lyricists))].sort()
    const composers = [...new Set(creditPool.flatMap(e => e.track.composers))].sort()
    const arrangers = [...new Set(creditPool.flatMap(e => e.track.arrangers))].sort()
    const mainVariantCount = variants.filter(v => !v.isOptional).length
    const releaseCount = new Set(entries.map(e => e.release.slug)).size

    const bucketIndex = createHash('sha256').update(songId).digest()[0] % 32
    const summary = {
      id: songId,
      bucket: bucketName(bucketIndex),
      title: songTitle,
      brands: songBrands,
      firstReleaseDate,
      lyricists,
      composers,
      arrangers,
      variantCount: mainVariantCount || variants.length,
      mainTrackCount: mainEntries.length,
      totalTrackCount: entries.length,
      releaseCount,
    }
    songs.push(summary)
    buckets[bucketIndex][songId] = { ...summary, variants }
  }

  songs.sort((a, b) =>
    compare(b.firstReleaseDate, a.firstReleaseDate)
    || b.variantCount - a.variantCount
    || compare(a.title, b.title))
  mkdirSync('public/data/songs', { recursive: true })
  write('data/songs/index.json', {
    generatedAt, totalSongs: songs.length, brandCounts: songBrandCounts, songs,
  })
  buckets.forEach((bucket, i) => write('data/songs/' + bucketName(i) + '.json', bucket))
}

function writePeople() {
  const byName = new Map()
  function person(name) {
    if (!byName.has(name)) byName.set(name, { tracks: [], releaseOnly: [] })
    return byName.get(name)
  }

  for (const { slug, title: releaseTitle, releaseDate, brand, series, performers, tracks } of catalog.values()) {
    const release = { releaseSlug: slug, releaseTitle, releaseDate, brand, series }
    const album = creditsByName(albumArtists.get(slug), performers)
    for (const track of tracks) {
      const { id, disc, number, title, songId, songTitle, variantKind, variantLabel, isOptional, isOffVocal, isDrama } = track
      const songKey = strictSongKey(title)
      const credits = creditsByName(track.artistsUncurated ? [] : track.artists, track.performers, track)
      for (const [name, credit] of credits) {
        person(name).tracks.push({
          ...release, id, disc, number, title, songKey,
          ...(songId && { songId, songTitle, variantKind, variantLabel }),
          isOptional, isOffVocal, isDrama, ...credit,
        })
        // A track credit supersedes only the matching album role.
        const entry = album.get(name)
        if (entry) entry.roles = entry.roles.filter(role => !credit.roles.includes(role))
      }
    }
    for (const [name, credit] of album) {
      if (!credit.roles.length) continue
      if (!credit.roles.includes('performer')) credit.characters = []
      person(name).releaseOnly.push({ ...release, ...credit })
    }
  }

  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
  const newest = (a, b) => compare(b.releaseDate, a.releaseDate) || compare(a.releaseSlug, b.releaseSlug)
  const bucketName = n => 'b' + n.toString(16).padStart(2, '0')
  const buckets = Array.from({ length: 32 }, () => Object.create(null))
  const roleCounts = { artist: 0, performer: 0, lyricist: 0, composer: 0, arranger: 0 }
  const people = []
  const workKeyOf = t => t.songId || t.songKey || t.id
  const uniqueSongs = list => new Set(list.map(workKeyOf)).size

  const rosterPath = join('data', 'imas_roster.json')
  const roster = existsSync(rosterPath) ? JSON.parse(readFileSync(rosterPath, 'utf8')) : {}
  const rosterCharacters = new Set([
    ...Object.keys(roster.roles || {}),
    ...Object.values(roster.role_aliases || {}),
    'プロデューサー',
  ])
  const rosterUnits = new Set([
    ...Object.keys(roster.fixed_units || {}),
    ...Object.keys(roster.large_groups || {}),
    ...Object.values(roster.unit_aliases || {}),
    'THE IDOLM@STER CINDERELLA GIRLS',
    '*(Asterisk)',
    'V.A.',
  ])
  const rosterVAs = new Set([
    ...Object.values(roster.roles || {}).flatMap(v => Array.isArray(v) ? v : [v]),
    ...Object.values(roster.va_aliases || {}),
    ...Object.values(roster.recast_cutoffs || {}).flatMap(c => [c.before, c.after].flat().filter(Boolean)),
    '星街すいせい',
  ])
  function classifyArtistKind(name, characters) {
    if (rosterCharacters.has(name)) return 'character'
    if (rosterUnits.has(name) || /\bfeaturing\b|\bfeat\./i.test(name)) return 'unit'
    if (rosterVAs.has(name) || characters.length > 0) return 'person'
    return 'unit'
  }

  const AGENCY_ORDER = ['765pro', '346pro', '315pro', '283pro', 'hatsuboshi', '876pro', '961pro']
  const BRAND_TO_AGENCY = {
    '765pro': '765pro',
    million_live: '765pro',
    cinderella_girls: '346pro',
    sidem: '315pro',
    shiny_colors: '283pro',
    gakuen: 'hatsuboshi',
    dearly_stars: '876pro',
    va_liv: '876pro',
  }
  const charAgencies = new Map()
  if (existsSync(join('data', 'character_agencies.csv'))) {
    for (const row of readCsv('character_agencies.csv')) {
      const ch = row.character.trim()
      const primary = row.primary_agency.trim()
      const others = list(row.other_agencies).map(s => s.trim()).filter(Boolean)
      if (ch && primary) charAgencies.set(ch, { primary, agencies: [primary, ...others] })
    }
  }
  const vaToChars = new Map()
  function linkVaChar(va, ch) {
    if (!va || !ch) return
    if (!vaToChars.has(va)) vaToChars.set(va, [])
    const arr = vaToChars.get(va)
    if (!arr.includes(ch)) arr.push(ch)
  }
  for (const [ch, va] of Object.entries(roster.roles || {})) {
    for (const v of Array.isArray(va) ? va : [va]) linkVaChar(v, ch)
  }
  for (const [ch, cut] of Object.entries(roster.recast_cutoffs || {})) {
    for (const v of [cut.before, cut.after].flat()) linkVaChar(v, ch)
  }
  const CROSS_AGENCY_UNITS = new Set([
    'THE IDOLM@STER FIVE STARS!!!!!',
    'THE IDOLM@STER BRILLIANT STARS',
    'Project LUMINOUS',
  ])
  const EXPLICIT_UNIT_AGENCY = {
    シンデレラガールズ: '346pro',
    '765PRO ALLSTARS': '765pro',
    MILLIONSTARS: '765pro',
    'vα-liv': '876pro',
  }
  function resolveAgencies(name, artistKind, characters, personBrands) {
    if (charAgencies.has(name)) {
      const { primary, agencies } = charAgencies.get(name)
      return { primaryAgency: primary, agencies }
    }
    if (artistKind === 'unit') {
      if (CROSS_AGENCY_UNITS.has(name)) return null
      if (EXPLICIT_UNIT_AGENCY[name]) {
        const ag = EXPLICIT_UNIT_AGENCY[name]
        return { primaryAgency: ag, agencies: [ag] }
      }
      if (/^音無小鳥(?:\s|$)/.test(name)) return { primaryAgency: '765pro', agencies: ['765pro'] }
      const members = roster.fixed_units?.[name]
      if (Array.isArray(members) && members.length) {
        const resolved = members.map(m => charAgencies.get(m)).filter(Boolean)
        const primaries = [...new Set(resolved.map(r => r.primary))]
        if (primaries.length === 1) {
          const primary = primaries[0]
          const allSet = new Set(resolved.flatMap(r => r.agencies))
          const ordered = [primary, ...AGENCY_ORDER.filter(a => a !== primary && allSet.has(a))]
          return { primaryAgency: primary, agencies: ordered }
        }
        return null
      }
      const mapped = [...new Set(personBrands.filter(b => b !== 'cross_brand').map(b => BRAND_TO_AGENCY[b]).filter(Boolean))]
      if (mapped.length === 1) return { primaryAgency: mapped[0], agencies: [mapped[0]] }
      return null
    }
    const linkedChars = vaToChars.get(name) || characters
    if (linkedChars.length) {
      const resolved = linkedChars.map(c => charAgencies.get(c)).filter(Boolean)
      if (resolved.length) {
        const primary = resolved[0].primary
        const allSet = new Set(resolved.flatMap(r => r.agencies))
        const ordered = [primary, ...AGENCY_ORDER.filter(a => a !== primary && allSet.has(a))]
        return { primaryAgency: primary, agencies: ordered }
      }
    }
    return null
  }

  for (const name of [...byName.keys()].sort()) {
    const { tracks, releaseOnly } = byName.get(name)
    tracks.sort((a, b) => newest(a, b) || a.disc - b.disc || (a.number ?? Infinity) - (b.number ?? Infinity))
    releaseOnly.sort(newest)
    const main = tracks.filter(t => !t.isOptional)
    const all = [...tracks, ...releaseOnly]
    const characters = [...new Set(all.flatMap(c => c.characters))].sort()
    const roles = {}, releaseOnlyRoles = {}
    for (const role of Object.keys(roleCounts)) {
      const hasRole = c => c.roles.includes(role)
      const mainRoleTracks = main.filter(hasRole)
      const count = mainRoleTracks.length ? uniqueSongs(mainRoleTracks) : uniqueSongs(tracks.filter(hasRole))
      const albums = releaseOnly.filter(hasRole).length
      if (count) roles[role] = count
      if (albums) releaseOnlyRoles[role] = albums
      if (count || albums) roleCounts[role]++
    }
    const artistKind = (roles.artist || releaseOnlyRoles.artist) ? classifyArtistKind(name, characters) : undefined
    const personBrands = BRAND_ORDER.filter(b =>
      all.some(c => (catalog.get(c.releaseSlug)?.brands ?? [c.brand]).includes(b)),
    )
    const agencyInfo = resolveAgencies(name, artistKind, characters, personBrands)
    const songCount = uniqueSongs(main)
    const index = createHash('sha256').update(name).digest()[0] % 32
    const summary = {
      name, bucket: bucketName(index), brands: personBrands,
      ...(agencyInfo && agencyInfo),
      ...(artistKind && { artistKind }),
      ...(characters.length && { characters }), roles, ...(releaseOnly.length && { releaseOnlyRoles }),
      songCount, trackCount: main.length, totalTrackCount: tracks.length, releaseOnlyCount: releaseOnly.length,
    }
    people.push(summary)
    buckets[index][name] = { ...summary, tracks, releaseOnly }
  }
  const total = p => p.songCount + p.releaseOnlyCount
  people.sort((a, b) => total(b) - total(a) || b.trackCount - a.trackCount || compare(a.name, b.name))
  mkdirSync('public/data/people', { recursive: true })
  write('data/people/index.json', { generatedAt, totalPeople: people.length, roleCounts, people })
  buckets.forEach((bucket, i) => write('data/people/' + bucketName(i) + '.json', bucket))
}
