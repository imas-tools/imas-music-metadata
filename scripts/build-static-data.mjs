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
  /ドラマ|drama|番外編|プロローグ|エピローグ|トーク|\btalk\b|ミニドラマ|オーディオドラマ|ご挨拶|ボーナス[・\s]*ドラマ|連続ラジオ小説|ラジオ小説|music\s*video|making\s*of|特典映像|^ボーナス[・\s]*トラック\d*$/i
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
const generatedAt = new Date().toISOString()
const catalog = new Map()
const albumArtists = new Map()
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
rmSync('public/covers', { recursive: true, force: true })
mkdirSync('public/covers', { recursive: true })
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
  const cell = 180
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
      const input = await sharp(paths.get(slug)).resize(cell, cell, { fit: 'cover' }).png().toBuffer()
      return { input, left: col * cell, top: row * cell }
    }))
    await sharp({ create: { width: 5 * cell, height: rows * cell, channels: 4, background: 'transparent' } })
      .composite(layers).webp({ quality: 70 }).toFile(join('public', url))
    sheets.push({ url, cols: 5, rows })
  }
  return { version: 2, sheets, entries }
}

async function thumbnails() {
  const atlas = process.env.COVER_ATLAS === '1'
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
        if (atlas) {
          paths.set(slug, cache)
          continue
        }
        copyFileSync(cache, join('public/covers', file))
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
      const { id, disc, number, title, isOptional, isOffVocal, isDrama } = track
      const songKey = strictSongKey(title)
      const credits = creditsByName(track.artistsUncurated ? [] : track.artists, track.performers, track)
      for (const [name, credit] of credits) {
        person(name).tracks.push({ ...release, id, disc, number, title, songKey, isOptional, isOffVocal, isDrama, ...credit })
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
      const count = main.filter(hasRole).length || tracks.filter(hasRole).length
      const albums = releaseOnly.filter(hasRole).length
      if (count) roles[role] = count
      if (albums) releaseOnlyRoles[role] = albums
      if (count || albums) roleCounts[role]++
    }
    const index = createHash('sha256').update(name).digest()[0] % 32
    const summary = {
      name, bucket: bucketName(index), brands: BRAND_ORDER.filter(b => all.some(c => c.brand === b)),
      ...(characters.length && { characters }), roles, ...(releaseOnly.length && { releaseOnlyRoles }),
      trackCount: main.length, totalTrackCount: tracks.length, releaseOnlyCount: releaseOnly.length,
    }
    people.push(summary)
    buckets[index][name] = { ...summary, tracks, releaseOnly }
  }
  const total = p => p.trackCount + p.releaseOnlyCount
  people.sort((a, b) => total(b) - total(a) || b.totalTrackCount - a.totalTrackCount || compare(a.name, b.name))
  mkdirSync('public/data/people', { recursive: true })
  write('data/people/index.json', { generatedAt, totalPeople: people.length, roleCounts, people })
  buckets.forEach((bucket, i) => write('data/people/' + bucketName(i) + '.json', bucket))
}
