'use client'

import { useMemo, useState, type ReactNode } from "react"
import { LayoutGrid, List, Search } from "lucide-react"
import { BRAND_META, BRAND_ORDER, normText, type BrandKey, type MediaType, type OfficialReleaseSummary, type SeriesOrderMap } from "../core"
import type { NavigationAdapter, CoverUrlResolver, DiscographyViewExtensions } from "./types"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"

const emptyExtensions = {}
const media: MediaType[] = ["CD", "Digital", "Blu-ray", "DVD", "Other"]

export interface DiscographyQuery {
  brand: BrandKey | "all"
  q: string
  mediaType: MediaType | "all"
  includeVideo: boolean
  view: "shelf" | "list"
}

export function readDiscographyQuery({getSearchParam: get}: NavigationAdapter): DiscographyQuery {
  return {
    brand: BRAND_ORDER.find(key => key === get?.("brand")) ?? "all",
    q: get?.("q") ?? "",
    mediaType: media.find(type => type === get?.("mediaType")) ?? "all",
    includeVideo: get?.("video") === "1",
    view: get?.("view") === "list" ? "list" : "shelf"
  }
}

export interface DiscographyViewProps<R extends OfficialReleaseSummary = OfficialReleaseSummary> {
  releases: R[]
  navigation: NavigationAdapter
  extensions?: DiscographyViewExtensions<R>
  coverUrlResolver?: CoverUrlResolver
  seriesOrder?: SeriesOrderMap
  query?: DiscographyQuery
  onQueryChange?: (query: DiscographyQuery) => void
  loading?: boolean
  total?: number
  pagination?: ReactNode
}

function video(type: string) {
  return type === "Blu-ray" || type === "DVD"
}

function groupReleases<R extends OfficialReleaseSummary>(
  rows: R[],
  activeBrand: BrandKey | "all",
  seriesOrder?: SeriesOrderMap,
) {
  const groups = new Map(media.map(type => [type, new Map<string, R[]>()]))
  for (const row of rows) {
    const section = groups.get(row.mediaType)!
    const series = row.series || "未分类"
    if (!section.has(series)) section.set(series, [])
    section.get(series)!.push(row)
  }
  if (!seriesOrder) return groups

  const ordered = new Map<MediaType, Map<string, R[]>>()
  for (const [type, section] of groups) {
    const entries = Array.from(section.entries())
    if (entries.length > 1) {
      if (activeBrand !== "all") {
        const list = seriesOrder[activeBrand]?.[type]
        if (list?.length) {
          const rank = new Map(list.map((name, i) => [name, i]))
          const original = new Map(entries.map(([name], i) => [name, i]))
          entries.sort(([a], [b]) => {
            const ra = rank.get(a) ?? Number.MAX_SAFE_INTEGER
            const rb = rank.get(b) ?? Number.MAX_SAFE_INTEGER
            return ra !== rb ? ra - rb : (original.get(a)! - original.get(b)!)
          })
        }
      } else {
        const brandRank = new Map(BRAND_ORDER.map((b, i) => [b, i]))
        const original = new Map(entries.map(([name], i) => [name, i]))
        const seriesRank = (name: string, items: R[]): [number, number] => {
          let bestBrand = Number.MAX_SAFE_INTEGER
          let bestIdx = Number.MAX_SAFE_INTEGER
          for (const item of items) {
            const bi = brandRank.get(item.brand) ?? Number.MAX_SAFE_INTEGER
            const list = seriesOrder[item.brand]?.[type]
            const si = list ? list.indexOf(name) : -1
            const effSi = si === -1 ? Number.MAX_SAFE_INTEGER : si
            if (bi < bestBrand || (bi === bestBrand && effSi < bestIdx)) {
              bestBrand = bi
              bestIdx = effSi
            }
          }
          return [bestBrand, bestIdx]
        }
        const ranks = new Map(entries.map(([name, items]) => [name, seriesRank(name, items)]))
        entries.sort(([a], [b]) => {
          const [ba, sa] = ranks.get(a)!
          const [bb, sb] = ranks.get(b)!
          if (ba !== bb) return ba - bb
          if (sa !== sb) return sa - sb
          return original.get(a)! - original.get(b)!
        })
      }
    }
    ordered.set(type, new Map(entries))
  }
  return ordered
}

const tab = "inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm hover:bg-sky-500/10 aria-pressed:bg-sky-600 aria-pressed:text-white"

export function DiscographyView<R extends OfficialReleaseSummary>({
  releases, navigation, extensions: ext = emptyExtensions, coverUrlResolver, seriesOrder, query, onQueryChange,
  loading, total, pagination
}: DiscographyViewProps<R>) {
  const [local, setLocal] = useState(() => readDiscographyQuery(navigation))
  const filters = query ?? local
  const {brand, q, mediaType, includeVideo, view} = filters
  const [hover, setHover] = useState<R>()
  function update(patch: Partial<DiscographyQuery>) {
    const next = {...filters, ...patch}
    if (patch.mediaType && video(patch.mediaType)) next.includeVideo = true
    if (patch.includeVideo === false && video(next.mediaType)) next.mediaType = "all"
    setLocal(next)
    setHover(undefined)
    navigation.replaceQuery?.({
      brand: next.brand === "all" ? null : next.brand,
      q: next.q || null,
      mediaType: next.mediaType === "all" ? null : next.mediaType,
      video: next.includeVideo ? "1" : null,
      view: next.view === "list" ? "list" : null
    })
    onQueryChange?.(next)
  }

  const remote = !!onQueryChange
  const index = useMemo(() => remote ? [] : releases.map(r =>
    [r.title, r.series, ...r.catalogNumbers, ...r.artists, ...(r.performers ?? []), ...(r.creators ?? [])].map(normText).join(" ")
  ), [remote, releases])
  const rows = useMemo(() => {
    if (remote) return releases
    const words = q.trim().split(/\s+/).map(normText)
    return releases.filter((r, i) =>
      (brand === "all" || brand === r.brand) &&
      (mediaType === "all" || mediaType === r.mediaType) &&
      (includeVideo || !video(r.mediaType)) &&
      words.every(word => index[i].includes(word)))
  }, [remote, releases, brand, mediaType, includeVideo, q, index])
  const current = hover && rows.includes(hover) ? hover : rows[0]

  // Keep the large jacket grid stable while the pointer moves across it.
  const results = useMemo(() => {
    function link(r: R) {
      const href = navigation.getReleaseHref(r.slug)
      return {href, onClick: (event: React.MouseEvent) => navigation.onNavigate?.(href, event)}
    }
    function cover(r: R, className?: string) {
      return <CoverImage slug={r.slug} title={r.title} coverUrl={r.coverImageUrl}
        coverUrlResolver={coverUrlResolver} className={className} />
    }
    if (view === "list") return rows.map(r => (
      <article key={r.slug} className="flex items-center gap-4 border-b border-slate-500/20 py-4">
        <a {...link(r)} className="size-20 shrink-0 overflow-hidden rounded">{cover(r)}</a>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <BrandBadge brand={r.brand} label={r.brandLabel} />{r.mediaType} · {formatJpDate(r.releaseDate)}
            {ext.renderListRowBadges?.(r)}
          </div>
          <a {...link(r)} className="block font-semibold hover:underline">{r.title}</a>
          <p className="text-xs opacity-70">{[r.series, ...r.catalogNumbers, ...r.artists].filter(Boolean).join(" · ")}</p>
          {ext.renderListRowExtras?.(r)}
        </div>
        {ext.renderListRowActions?.(r)}
      </article>
    ))
    return Array.from(groupReleases(rows, brand, seriesOrder), ([type, groups]) => groups.size > 0 && (
      <section key={type} className="my-6">
        <h2 className="border-l-4 border-sky-500 pl-3 text-xl font-bold">{type}</h2>
        {Array.from(groups, ([series, items]) => (
          <div key={series} className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">{series} <span className="opacity-50">{items.length}</span></h3>
            <div className="flex flex-wrap gap-2">
              {items.map(r => (
                <div key={r.slug} onMouseEnter={() => setHover(r)} onFocus={() => setHover(r)}
                  className={`group relative size-[84px] overflow-hidden rounded shadow-sm transition hover:z-10 hover:scale-105 focus-within:ring-2 sm:size-[100px] ${ext.getTileRingClass?.(r) ?? ""}`}>
                  <a {...link(r)} className="block size-full" aria-label={r.title}>
                    {cover(r, ext.getTileImageClass?.(r))}
                  </a>
                  <div className="pointer-events-none absolute inset-0">{ext.renderTileOverlay?.(r)}</div>
                  {ext.renderTileHoverActions && <div className="absolute right-1 bottom-1 invisible group-focus-within:visible group-hover:visible">
                    {ext.renderTileHoverActions(r)}
                  </div>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    ))
  }, [rows, view, brand, seriesOrder, navigation, coverUrlResolver, ext])

  return <div aria-busy={loading}>
    {ext.renderHeaderBanner?.()}
    <div className="mb-4 flex flex-wrap gap-1">
      <button type="button" className={tab} aria-pressed={brand === "all"} onClick={() => update({brand:"all"})}>全部</button>
      {BRAND_ORDER.map(key => <button type="button" key={key} className={tab}
        aria-pressed={brand === key} onClick={() => update({brand:key})}>
        {BRAND_META[key].shortLabel}{ext.renderBrandStats?.(key)}
      </button>)}
    </div>
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="flex min-w-52 flex-1 items-center gap-2 rounded-lg border border-slate-400/50 px-3 py-2 focus-within:ring-2">
        <Search size={16} />
        <input type="search" className="w-full outline-none" aria-label="搜索" placeholder="标题、系列、品番、歌手、声优或创作者" value={q} onChange={e => update({q:e.target.value})} />
      </label>
      <select aria-label="媒体类型" className="rounded-lg border border-slate-400/50 p-2" value={mediaType}
        onChange={e => update({mediaType:e.target.value as DiscographyQuery["mediaType"]})}>
        <option value="all">全部媒体</option>
        {media.map(t => <option key={t}>{t}</option>)}
      </select>
      <label><input type="checkbox" checked={includeVideo} onChange={e => update({includeVideo:e.target.checked})} /> 包含影像</label>
      {ext.renderFilterExtras?.()}
      <span role="status">{loading ? "载入中…" : `${total ?? rows.length} 张`}</span>
      <div>
        <button type="button" className={tab} aria-label="封面墙" aria-pressed={view === "shelf"} onClick={() => update({view:"shelf"})}><LayoutGrid size={17} /></button>
        <button type="button" className={tab} aria-label="列表" aria-pressed={view === "list"} onClick={() => update({view:"list"})}><List size={17} /></button>
      </div>
    </div>
    {!loading && !rows.length && <p className="py-12 text-center">没有符合条件的发行物</p>}
    {view === "shelf" && current && <aside className="sticky top-2 z-20 mt-4 flex items-center gap-3 rounded-lg bg-slate-900/95 px-4 py-3 text-sm text-white shadow-md dark:bg-slate-700">
      <div className="min-w-0 flex-1">
        <strong className="block truncate">{current.title}</strong>
        <p className="truncate text-xs text-slate-300">{[current.brandLabel, formatJpDate(current.releaseDate), ...current.catalogNumbers, ...current.artists].filter(Boolean).join(" · ")}</p>
      </div>
      {ext.renderHoverBarExtras?.(current)}
    </aside>}
    {results}
    {pagination}
  </div>
}
