import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const labels = {
  '765pro': '765PRO ALLSTARS', dearly_stars: 'Dearly Stars',
  cinderella_girls: 'Cinderella Girls', million_live: 'Million Live!',
  sidem: 'SideM', shiny_colors: 'Shiny Colors', gakuen: '学園アイドルマスター',
  va_liv: 'vα-liv', cross_brand: '合同・クロスブランド',
}
const brands = Object.keys(labels)
const OFFVOCAL_RE =
  /off\s*vocal|オリジナル[・\s]*カラオケ|カラオケ|karaoke|instrumental|\binst\.?\b/i
const DRAMA_RE =
  /ドラマ|drama|番外編|プロローグ|エピローグ|トーク|\btalk\b|ミニドラマ|オーディオドラマ|ご挨拶|ボーナス[・\s]*ドラマ|連続ラジオ小説|ラジオ小説|music\s*video|making\s*of|特典映像|^ボーナス[・\s]*トラック\d*$/i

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

function load(name, keys) {
  const rows = brands.flatMap(b => readCsv('brands/' + b + '/' + name + '.csv'))
  const keyOf = row => JSON.stringify(keys.map(k => row[k]))
  const index = new Map()
  for (const row of rows) {
    const key = keyOf(row)
    index.set(key, index.has(key) ? null : row)
  }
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
const generatedAt = new Date().toISOString()
const catalog = new Map()
const details = Object.fromEntries(brands.map(b => [b, Object.create(null)]))
const releases = []
for (const r of load('releases', ['slug'])) {
  const { slug, brand, label, source, url, title, series } = r
  if (catalog.has(slug) || !brands.includes(brand)) throw Error('Invalid release ' + slug)
  const release = {
    slug, canonicalKey: r.canonical_key, brand, brandLabel: labels[brand], label, source,
    url, title, series, mediaType: r.media_type, catalogNumbers: list(r.catalog_numbers),
    releaseDate: r.release_date, coverImageUrl: r.cover_image_url, artists: list(r.curated_artists || r.artists),
    rawArtists: list(r.artists), performers: list(r.curated_performers),
    contentUpdatedAt: r.content_updated_at, firstSeenAt: r.first_seen_at,
    alternateUrls: list(r.alternate_urls), priceJpy: r.price_jpy ? Number(r.price_jpy) : null,
    releaseDateRaw: r.release_date_raw, tracks: [],
  }
  catalog.set(slug, release)
  details[brand][slug] = release
}

const rows = load('tracks', ['release_slug', 'disc', 'track_number'])
for (const t of rows) {
  const { tracks, slug } = catalog.get(t.release_slug)
  const disc = Number(t.disc || 1)
  const title = t.title.normalize('NFKC')
  const isOffVocal = OFFVOCAL_RE.test(title)
  const isDrama = DRAMA_RE.test(title)
  tracks.push({
    id: [slug, disc, tracks.length].join(':'), disc,
    number: t.track_number ? Number(t.track_number) : null, title: t.title,
    artists: list(t.curated_artists || t.artists), performers: list(t.curated_performers),
    lyricists: list(t.curated_lyricists || t.lyricists),
    composers: list(t.curated_composers || t.composers),
    arrangers: list(t.curated_arrangers || t.arrangers),
    ...(t.artists && !t.curated_artists && { artistsUncurated: true }),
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
mkdirSync('public/covers', { recursive: true })
const brandCounts = {}
for (const brand of brands) {
  brandCounts[brand] = Object.keys(details[brand]).length
  write('data/brands/' + brand + '.json', details[brand])
}
write('data/index.json', {
  generatedAt, totalReleases: releases.length, totalTracks: rows.length, brandCounts, seriesOrder, releases,
})
write('data/recent.json', { generatedAt, items })

async function thumbnails() {
  const { default: sharp } = await import('sharp')
  mkdirSync('.cover-cache', { recursive: true })
  const pending = releases.filter(r => r.coverImageUrl).values()
  const paths = new Map()
  async function worker() {
    for (const { slug, coverImageUrl } of pending) {
      const safe = /^[a-z0-9_-]{1,180}$/i.test(slug) ? slug :
        'cover.' + createHash('sha256').update(slug).digest('hex')
      const file = safe + '.webp'
      const cache = join('.cover-cache', file)
      try {
        if (!existsSync(cache)) {
          const response = await fetch(coverImageUrl, {
            headers: { 'User-Agent': 'imas-music-metadata/1.0' },
            signal: AbortSignal.timeout(35000),
          })
          if (!response.ok) throw Error('HTTP ' + response.status)
          const bytes = await response.arrayBuffer()
          await sharp(Buffer.from(bytes)).resize(180, 180, { fit: 'inside' })
            .webp({ quality: 70 }).toFile(cache)
        }
        copyFileSync(cache, join('public/covers', file))
        paths.set(slug, 'covers/' + file)
      } catch (error) {
        console.warn(slug, error.message)
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  return Object.fromEntries([...paths].sort())
}

const enabled = process.env.CACHE_COVERS === '1' || process.env.IMAS_CACHE_COVERS === '1'
write('covers/manifest.json', enabled ? await thumbnails() : {})
