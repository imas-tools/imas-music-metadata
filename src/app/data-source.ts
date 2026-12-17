import type { AvatarResolver, AvatarSprite, CoverSprite, CoverUrlResolver } from "../components"
import { BRAND_META, normText, type PeopleIndexData, type PersonDetail, type SongDetail, type SongsIndexData } from "../core"
import type { BrandKey, CatalogIndexData, OfficialRecentUpdateItem, OfficialReleaseDetail } from "../core"

const cache = new Map<string, Promise<unknown>>()

function load<T>(path: string, hydrate?: (data: T) => T): Promise<T> {
  if (!cache.has(path)) {
    const request = fetch(path).then(response => {
      if (!response.ok) throw new Error(`${path} (HTTP ${response.status})`)
      return response.json()
    }).then(hydrate).catch(error => {
      cache.delete(path)
      throw error
    })
    cache.set(path, request)
  }
  return cache.get(path) as Promise<T>
}

export const loadIndex = () => load<CatalogIndexData>("./data/index.json", index => {
  for (const r of index.releases) {
    r.brandLabel ||= BRAND_META[r.brand].label
    r.coverImageUrl ??= ""
    r.canonicalKey ??= ""
    r.label ??= ""
    r.source ??= ""
    r.url ??= ""
    r.contentUpdatedAt ??= ""
    r.firstSeenAt ??= ""
    r.catalogNumbers ??= []
    r.artists ??= []
    r.performers ??= []
    r.creators ??= []
  }
  return index
})
export const loadBrand = (brand: BrandKey) =>
  load<Record<string, OfficialReleaseDetail>>(`./data/brands/${brand}.json`)
export const loadRecent = () =>
  load<{generatedAt: string; items: OfficialRecentUpdateItem[]}>("./data/recent.json")
interface Atlas {
  version: 2
  sheets: Pick<CoverSprite, "url" | "cols" | "rows">[]
  entries: Record<string, [number, number, number]>
}

function isAtlas(manifest: Atlas | Record<string, string>): manifest is Atlas {
  return manifest.version === 2 && Array.isArray(manifest.sheets)
}

export async function loadCovers(): Promise<CoverUrlResolver | undefined> {
  const manifest = await load<Atlas | Record<string, string>>("./covers/manifest.json").catch(() => null)
  if (!manifest || !Object.keys(manifest).length) return
  if (isAtlas(manifest)) {
    return ({slug}) => {
      const entry = manifest.entries[slug]
      if (!Array.isArray(entry)) return null
      const [index, col, row] = entry
      const sheet = manifest.sheets[index]
      return sheet ? {...sheet, col, row} : null
    }
  }
  return ({slug}) => manifest[slug] || null
}

interface AvatarAtlasManifest {
  version: 1
  cell: number
  sheets: Pick<CoverSprite, "url" | "cols" | "rows">[]
  entries: Record<string, [number, number, number, BrandKey, number?]>
  aliases?: Record<string, string>
}

function normAvatarKey(value: string) {
  return value.normalize("NFKC").replace(/[\s\u3000]+/g, "").trim()
}

export async function loadAvatars(): Promise<AvatarResolver | undefined> {
  const manifest = await load<AvatarAtlasManifest>("./avatars/manifest.json").catch(() => null)
  if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.sheets) || !manifest.entries) return

  function lookup(raw: string): AvatarSprite | null {
    const key = normAvatarKey(raw)
    if (!key) return null
    const target = manifest!.entries[key]
      ? key
      : manifest!.aliases?.[key]
    const entry = target ? manifest!.entries[target] : undefined
    if (!Array.isArray(entry)) return null
    const [index, col, row, brand, opaque] = entry
    const sheet = manifest!.sheets[index]
    return sheet ? { ...sheet, col, row, brand, opaque: Boolean(opaque) } : null
  }

  return (name: string) => {
    const direct = lookup(name)
    if (direct) return direct
    // Handle "UNIT:キャラ名" prefix
    const colonIdx = Math.max(name.indexOf(":"), name.indexOf("："))
    if (colonIdx > 0) {
      const afterColon = lookup(name.slice(colonIdx + 1))
      if (afterColon) return afterColon
    }
    // Handle "声优 (角色名)" performer credit format
    const paren = name.match(/\(([^()]+)\)\s*$/)
    if (paren) {
      const inner = lookup(paren[1])
      if (inner) return inner
      const innerColon = Math.max(paren[1].indexOf(":"), paren[1].indexOf("："))
      if (innerColon > 0) {
        const innerAfter = lookup(paren[1].slice(innerColon + 1))
        if (innerAfter) return innerAfter
      }
    }
    return null
  }
}

export async function loadDetail(slug: string) {
  const {releases} = await loadIndex()
  const release = releases.find(item => item.slug === slug)
  if (!release) throw new Error("找不到该发行物")
  const detail = (await loadBrand(release.brand))[slug]
  if (!detail) throw new Error("缺少发行详情")
  return detail
}

// Some performers are credited only on individual tracks.
export async function loadArtistIndex(): Promise<CatalogIndexData> {
  const index = await loadIndex()
  const brands = new Set(index.releases.map(r => r.brand))
  const details = new Map(await Promise.all(Array.from(brands, async brand =>
    [brand, await loadBrand(brand)] as const
  )))
  const releases = index.releases.map(release => {
    const tracks = details.get(release.brand)?.[release.slug]?.tracks ?? []
    const artists = new Set([...release.artists, ...tracks.flatMap(track => track.artists)])
    const performers = new Set([...(release.performers ?? []), ...tracks.flatMap(track => track.performers ?? [])])
    return {...release, artists: [...artists], performers: [...performers]}
  })
  return {...index, releases}
}

export const loadPeopleIndex = () => load<PeopleIndexData>("./data/people/index.json")

export async function loadPersonDetail(name: string): Promise<PersonDetail | null> {
  const {people} = await loadPeopleIndex()
  const key = normText(name)
  const person = people.find(p => p.name === name) ?? (key && people.find(p => normText(p.name) === key))
  if (!person) return null
  const bucket = await load<Record<string, PersonDetail>>(`./data/people/${person.bucket}.json`)
  return bucket[person.name] ?? null
}

export const loadSongsIndex = () => load<SongsIndexData>("./data/songs/index.json")

export async function loadSongDetail(songId: string): Promise<SongDetail | null> {
  const {songs} = await loadSongsIndex()
  const song = songs.find(s => s.id === songId)
  if (!song) return null
  const bucket = await load<Record<string, SongDetail>>(`./data/songs/${song.bucket}.json`)
  return bucket[song.id] ?? null
}
