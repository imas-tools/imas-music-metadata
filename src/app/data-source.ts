import { normText, type PeopleIndexData, type PersonDetail } from "../core"
import type { BrandKey, CatalogIndexData, OfficialRecentUpdateItem, OfficialReleaseDetail } from "../core"

const cache = new Map<string, Promise<unknown>>()

function load<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    const request = fetch(path).then(response => {
      if (!response.ok) throw new Error(`${path} (HTTP ${response.status})`)
      return response.json()
    }).catch(error => {
      cache.delete(path)
      throw error
    })
    cache.set(path, request)
  }
  return cache.get(path) as Promise<T>
}

export const loadIndex = () => load<CatalogIndexData>("./data/index.json")
export const loadBrand = (brand: BrandKey) =>
  load<Record<string, OfficialReleaseDetail>>(`./data/brands/${brand}.json`)
export const loadRecent = () =>
  load<{generatedAt: string; items: OfficialRecentUpdateItem[]}>("./data/recent.json")
export const loadCovers = () => load<Record<string, string>>("./covers/manifest.json").catch(() => ({}))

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
