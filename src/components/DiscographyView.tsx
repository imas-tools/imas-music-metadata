'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { LayoutGrid, List } from "lucide-react"
import {
  BRAND_FILTER_ORDER,
  BRAND_META,
  BRAND_ORDER,
  compareReleasesByCatalog,
  isCrossBrandRelease,
  matchesBrandFilter,
  normText,
  parseBrandFilter,
  releaseBrands,
  type BrandFilterKey,
  type BrandKey,
  type MediaType,
  type OfficialReleaseSummary,
  type SeriesOrderMap,
} from "../core"
import type { CoverUrlResolver, DiscographyViewExtensions, NavigationAdapter } from "./types"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { brandCssVars, getBrandPalette, type BrandThemeKey } from "./brand-theme"
import {
  ActionButton,
  BrandTileDeck,
  EmptyState,
  FilterSelect,
  FilterSwitchPill,
  SearchInput,
  SegmentedControl,
  SeriesSectionHeader,
  StageBanner,
  SurfacePanel,
} from "./ui/primitives"

const emptyExtensions = {}
const media: MediaType[] = ["CD", "Digital", "Blu-ray", "DVD", "Other"]
const mediaOptions: ReadonlyArray<{ value: MediaType | "all"; label: string }> = [
  { value: "all", label: "全部媒体" },
  ...media.map(t => ({ value: t, label: t })),
]

export interface DiscographyQuery {
  brand: BrandFilterKey | BrandKey
  q: string
  mediaType: MediaType | "all"
  includeVideo: boolean
  crossOnly?: boolean
  view: "shelf" | "list"
}

export function readDiscographyQuery({ getSearchParam: get }: NavigationAdapter): DiscographyQuery {
  return {
    brand: parseBrandFilter(get?.("brand")),
    q: get?.("q") ?? "",
    mediaType: media.find(type => type === get?.("mediaType")) ?? "all",
    includeVideo: get?.("video") === "1",
    crossOnly: get?.("cross") === "1",
    view: get?.("view") === "list" ? "list" : "shelf",
  }
}

export interface DiscographyViewProps<R extends OfficialReleaseSummary = OfficialReleaseSummary> {
  releases: R[]
  navigation: NavigationAdapter
  extensions?: DiscographyViewExtensions<R>
  coverUrlResolver?: CoverUrlResolver
  hideHoverBar?: boolean
  seriesOrder?: SeriesOrderMap
  query?: DiscographyQuery
  onQueryChange?: (query: DiscographyQuery) => void
  onActiveBrandChange?: (brand: BrandThemeKey) => void
  loading?: boolean
  total?: number
  pagination?: ReactNode
}

function video(type: string) {
  return type === "Blu-ray" || type === "DVD"
}

function groupReleases<R extends OfficialReleaseSummary>(
  rows: R[],
  activeBrand: BrandFilterKey | BrandKey,
  seriesOrder?: SeriesOrderMap,
) {
  const groups = new Map(media.map(type => [type, new Map<string, R[]>()]))
  for (const row of rows) {
    const section = groups.get(row.mediaType)!
    const series = row.series || "未分类"
    if (!section.has(series)) section.set(series, [])
    section.get(series)!.push(row)
  }
  for (const section of groups.values()) {
    for (const items of section.values()) {
      items.sort(compareReleasesByCatalog)
    }
  }
  if (!seriesOrder) return groups

  const ordered = new Map<MediaType, Map<string, R[]>>()
  for (const [type, section] of groups) {
    const entries = Array.from(section.entries())
    if (entries.length > 1) {
      if (activeBrand !== "all" && activeBrand !== "other") {
        const list = seriesOrder[activeBrand]?.[type]
        if (list?.length) {
          const rank = new Map(list.map((name, i) => [name, i]))
          const original = new Map(entries.map(([name], i) => [name, i]))
          entries.sort(([a], [b]) => {
            const ra = rank.get(a) ?? Number.MAX_SAFE_INTEGER
            const rb = rank.get(b) ?? Number.MAX_SAFE_INTEGER
            return ra !== rb ? ra - rb : original.get(a)! - original.get(b)!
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

export function DiscographyView<R extends OfficialReleaseSummary>({
  releases,
  navigation,
  extensions: ext = emptyExtensions,
  coverUrlResolver,
  seriesOrder,
  query,
  onQueryChange,
  onActiveBrandChange,
  hideHoverBar = false,
  loading,
  total,
  pagination,
}: DiscographyViewProps<R>) {
  const [local, setLocal] = useState(() => readDiscographyQuery(navigation))
  const filters = query ?? local
  const { brand, q, mediaType, includeVideo, crossOnly = false, view } = filters
  const [hover, setHover] = useState<R>()

  useEffect(() => {
    onActiveBrandChange?.(brand)
  }, [brand, onActiveBrandChange])

  function update(patch: Partial<DiscographyQuery>) {
    const next = { ...filters, ...patch }
    if (patch.mediaType && video(patch.mediaType)) next.includeVideo = true
    if (patch.includeVideo === false && video(next.mediaType)) next.mediaType = "all"
    setLocal(next)
    setHover(undefined)
    navigation.replaceQuery?.({
      brand: next.brand === "all" ? null : next.brand,
      q: next.q || null,
      mediaType: next.mediaType === "all" ? null : next.mediaType,
      video: next.includeVideo ? "1" : null,
      cross: next.crossOnly ? "1" : null,
      view: next.view === "list" ? "list" : null,
    })
    onQueryChange?.(next)
  }

  const remote = !!onQueryChange
  const filterCounts = useMemo(() => {
    if (remote) return null
    const counts: Partial<Record<(typeof BRAND_FILTER_ORDER)[number], number>> = {}
    for (const key of BRAND_FILTER_ORDER) counts[key] = 0
    for (const r of releases) {
      const rb = releaseBrands(r)
      for (const key of BRAND_FILTER_ORDER) {
        if (matchesBrandFilter(rb, key)) counts[key] = (counts[key] ?? 0) + 1
      }
    }
    return counts
  }, [remote, releases])

  const index = useMemo(
    () =>
      remote
        ? []
        : releases.map(r =>
            [r.title, r.series, ...r.catalogNumbers, ...r.artists, ...(r.performers ?? []), ...(r.creators ?? [])]
              .map(normText)
              .join(" "),
          ),
    [remote, releases],
  )

  const rows = useMemo(() => {
    if (remote) return releases
    const words = q.trim().split(/\s+/).map(normText)
    return releases.filter(
      (r, i) =>
        matchesBrandFilter(releaseBrands(r), brand) &&
        (!crossOnly || isCrossBrandRelease(r)) &&
        (mediaType === "all" || mediaType === r.mediaType) &&
        (includeVideo || !video(r.mediaType)) &&
        words.every(word => index[i].includes(word)),
    )
  }, [remote, releases, brand, crossOnly, mediaType, includeVideo, q, index])

  const [visibleCount, setVisibleCount] = useState(80)
  const sentinel = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setVisibleCount(80)
  }, [brand, crossOnly, mediaType, includeVideo, q, view])

  const current = hover && rows.includes(hover) ? hover : rows[0]
  const grouped = useMemo(() => (view === "shelf" ? groupReleases(rows, brand, seriesOrder) : null), [view, rows, brand, seriesOrder])

  const activePalette = getBrandPalette(brand)
  const hoverPalette = current ? getBrandPalette(current.brand) : activePalette
  const hasFilters = brand !== "all" || crossOnly || q.trim() !== "" || mediaType !== "all" || includeVideo

  // Keep the large jacket grid stable while the pointer moves across it,
  // and compute exact renderedCount so shelf pagination never disagrees with visible items.
  const { results, renderedCount } = useMemo(() => {
    function link(r: R) {
      const href = navigation.getReleaseHref(r.slug)
      return { href, onClick: (event: React.MouseEvent) => navigation.onNavigate?.(href, event) }
    }
    function cover(r: R, className?: string) {
      return (
        <CoverImage
          slug={r.slug}
          title={r.title}
          coverUrl={r.coverImageUrl}
          coverUrlResolver={coverUrlResolver}
          brand={r.brand}
          className={className}
        />
      )
    }

    if (view === "list") {
      const shown = remote ? rows : rows.slice(0, visibleCount)
      if (!shown.length) return { results: null, renderedCount: 0 }
      return {
        renderedCount: shown.length,
        results: (
          <SurfacePanel padding="none" className="mt-4 overflow-hidden">
            <div className="divide-y divide-[#e6ecf6]">
              {shown.map(r => (
                <article
                  key={r.slug}
                  className="flex items-start gap-3 px-3.5 py-3 sm:gap-4 sm:px-5 sm:py-3.5"
                >
                  <a
                    {...link(r)}
                    className="size-14 shrink-0 overflow-hidden rounded-[10px] bg-[#eef2f9] shadow-xs transition duration-150 hover:scale-[1.03] sm:size-[72px] sm:rounded-[12px]"
                  >
                    {cover(r)}
                  </a>
                  <div className="min-w-0 flex-1 space-y-1">
                    <a
                      {...link(r)}
                      className="font-display line-clamp-2 block text-[14.5px] leading-snug font-extrabold tracking-tight text-[#1b2130] hover:underline sm:line-clamp-none sm:text-[15px]"
                    >
                      {r.title}
                    </a>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#7a86a1]">
                      {releaseBrands(r).map(b => (
                        <BrandBadge key={b} brand={b} label={BRAND_META[b].shortLabel} variant="inline" />
                      ))}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-data font-bold text-[#55607a]">{r.mediaType}</span>
                      {r.releaseDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <time className="font-mono-data">{formatJpDate(r.releaseDate)}</time>
                        </>
                      )}
                      {r.catalogNumbers.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-data">{r.catalogNumbers.join(" / ")}</span>
                        </>
                      )}
                      {ext.renderListRowBadges?.(r)}
                    </div>
                    {(r.series || r.artists.length > 0) && (
                      <p className="line-clamp-2 text-xs font-medium text-[#55607a] sm:line-clamp-none">
                        {[r.series, r.artists.join(" · ")].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {ext.renderListRowExtras?.(r)}
                  </div>
                  {ext.renderListRowActions?.(r)}
                </article>
              ))}
            </div>
          </SurfacePanel>
        ),
      }
    }

    let rendered = 0
    const sections = Array.from(grouped!, ([type, groups]) => {
      if (!groups.size || (!remote && rendered >= visibleCount)) return null
      const visibleGroups: [string, R[]][] = []
      for (const entry of groups) {
        if (!remote && rendered >= visibleCount) break
        visibleGroups.push(entry)
        rendered += entry[1].length
      }
      if (!visibleGroups.length) return null

      return (
        <section key={type} className="mt-4 sm:mt-5">
          <div className="mb-3 flex items-center gap-2.5">
            <span
              style={{ backgroundColor: activePalette.solid, color: activePalette.onSolid }}
              className="font-mono-data inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider"
            >
              {type}
            </span>
            <h2 className="font-display text-base font-black tracking-tight text-[#1b2130] sm:text-lg">
              {type === "CD" ? "实体唱片" : type === "Digital" ? "数字配信" : type}
            </h2>
          </div>

          {visibleGroups.map(([series, items]) => {
            const uniqueBrands = BRAND_ORDER.filter(b => items.some(r => releaseBrands(r).includes(b)))
            const singleBrand = brand !== "all" ? brand : uniqueBrands.length === 1 ? uniqueBrands[0] : "all"
            const seriesBadge =
              (brand === "all" || brand === "other" || uniqueBrands.length > 1) && uniqueBrands.length > 0 ? (
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  {uniqueBrands.map(b => (
                    <BrandBadge key={b} brand={b} label={BRAND_META[b].shortLabel} variant="solid" />
                  ))}
                </div>
              ) : undefined
            return (
              <div key={series} className="mt-5 first:mt-0 [content-visibility:auto] [contain-intrinsic-size:auto_220px]">
                <SeriesSectionHeader
                  brand={singleBrand}
                  badge={seriesBadge}
                  title={series}
                  count={items.length}
                />
                <div className="grid grid-cols-3 gap-2.5 min-[360px]:grid-cols-4 sm:flex sm:flex-wrap sm:gap-3">
                  {items.map(r => {
                    const rp = getBrandPalette(r.brand)
                    return (
                      <div
                        key={r.slug}
                        onMouseEnter={() => setHover(r)}
                        onFocus={() => setHover(r)}
                        style={{ "--tile-brand": rp.solid } as React.CSSProperties}
                        className={`ds-spring group relative aspect-square w-full overflow-hidden rounded-[12px] border-2 border-transparent bg-white shadow-[0_4px_12px_-4px_rgba(27,33,48,0.16)] transition duration-200 hover:z-10 hover:-translate-y-1 hover:scale-[1.04] hover:border-[var(--tile-brand)] hover:shadow-[0_12px_22px_-10px_rgba(27,33,48,0.28)] focus-within:border-[var(--tile-brand)] focus-within:ring-2 focus-within:ring-[var(--tile-brand)] sm:size-[104px] ${ext.getTileRingClass?.(r) ?? ""}`}
                      >
                        <a {...link(r)} className="block size-full" aria-label={r.title}>
                          {cover(r, ext.getTileImageClass?.(r))}
                        </a>
                        <div className="pointer-events-none absolute inset-0">{ext.renderTileOverlay?.(r)}</div>
                        {ext.renderTileHoverActions && (
                          <div className="invisible absolute right-1 bottom-1 group-focus-within:visible group-hover:visible">
                            {ext.renderTileHoverActions(r)}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </section>
      )
    })
    return { results: sections, renderedCount: rendered }
  }, [rows, grouped, remote, visibleCount, view, navigation, coverUrlResolver, ext, brand, activePalette])

  const hasMore = !remote && renderedCount < rows.length
  const remainingCount = Math.max(0, rows.length - renderedCount)

  useEffect(() => {
    const button = sentinel.current
    if (!button || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) setVisibleCount(count => count + 100)
      },
      { rootMargin: "600px 0px" },
    )
    observer.observe(button)
    return () => observer.disconnect()
  }, [hasMore, visibleCount, rows, view])

  return (
    <div aria-busy={loading} data-brand={brand} style={brandCssVars(brand)} className="space-y-3 sm:space-y-3.5">
      {ext.renderHeaderBanner?.()}

      {/* 01 Sleek single-row 6+Other solid brand color-block spectrum aligned with idolmaster-official.jp */}
      <BrandTileDeck
        brands={BRAND_FILTER_ORDER}
        value={brand}
        onChange={next => update({ brand: next })}
        totalCount={remote ? total : releases.length}
        renderCount={key =>
          filterCounts
            ? filterCounts[key]
            : key === "other"
              ? undefined
              : ext.renderBrandStats?.(key)
        }
      />

      {/* 02 Compact single-layer brand search banner directly on canvas */}
      <StageBanner brand={brand} compact>
        <SearchInput
          variant="banner"
          value={q}
          onChange={value => update({ q: value })}
          placeholder="搜索标题、系列、品番、歌手、声优或创作者"
        />
      </StageBanner>

      {/* 03 Compact Filter Bar directly on canvas */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            brand={brand}
            prefixLabel="媒体"
            ariaLabel="媒体类型"
            value={mediaType}
            options={mediaOptions}
            onValueChange={next => update({ mediaType: next })}
          />
          <FilterSwitchPill
            brand={brand}
            checked={includeVideo}
            onChange={checked => update({ includeVideo: checked })}
          >
            含影像
          </FilterSwitchPill>
          {!remote && (
            <FilterSwitchPill
              brand={brand}
              checked={crossOnly}
              onChange={checked => update({ crossOnly: checked })}
            >
              仅看跨企划
            </FilterSwitchPill>
          )}
          {ext.renderFilterExtras?.()}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="font-mono-data text-xs font-bold text-[#55607a] sm:text-[13px]" role="status">
            {loading ? "载入中…" : `${(total ?? rows.length).toLocaleString()} 张`}
          </span>
          <SegmentedControl
            brand={brand}
            value={view}
            onChange={next => update({ view: next })}
            options={[
              { value: "shelf", label: <LayoutGrid size={16} />, ariaLabel: "封面墙" },
              { value: "list", label: <List size={16} />, ariaLabel: "列表" },
            ]}
          />
        </div>
      </div>

      {/* 04 Sleek Brand-Linked Sticky Hover Dock (Desktop) */}
      {!hideHoverBar && view === "shelf" && current && (
        <aside
          style={{
            backgroundColor: hoverPalette.solid,
            color: hoverPalette.onSolid,
          }}
          className="sticky top-[74px] z-20 hidden items-center gap-3 rounded-[14px] px-3.5 py-2 shadow-[0_10px_20px_-12px_rgba(27,33,48,0.28)] transition-colors duration-200 sm:flex"
        >
          <div className="size-9 shrink-0 overflow-hidden rounded-[8px] bg-white/15 shadow-xs">
            <CoverImage
              slug={current.slug}
              title={current.title}
              coverUrl={current.coverImageUrl}
              coverUrlResolver={coverUrlResolver}
              brand={current.brand}
            />
          </div>
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <strong className="font-display shrink-0 max-w-[46%] truncate text-[13.5px] font-black tracking-tight">
              {current.title}
            </strong>
            <span className="font-mono-data hidden min-w-0 flex-1 truncate text-[11.5px] opacity-85 lg:inline">
              {[
                releaseBrands(current)
                  .map(b => BRAND_META[b].shortLabel)
                  .join(" / "),
                formatJpDate(current.releaseDate),
                ...current.catalogNumbers,
                ...current.artists.slice(0, 3),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {ext.renderHoverBarExtras?.(current)}
        </aside>
      )}

      {/* 05 Empty State or Results */}
      {!loading && !rows.length && (
        <EmptyState
          title="没有符合条件的发行物"
          description="可以尝试放宽关键词或重置当前企划与媒体筛选。"
          action={
            hasFilters ? (
              <ActionButton
                variant="primary"
                brand={brand}
                onClick={() => update({ brand: "all", crossOnly: false, q: "", mediaType: "all", includeVideo: false })}
              >
                重置全部筛选
              </ActionButton>
            ) : undefined
          }
        />
      )}

      {results}

      {hasMore && (
        <div className="pt-2 text-center">
          <ActionButton
            ref={sentinel}
            variant="secondary"
            onClick={() => setVisibleCount(count => count + 100)}
          >
            加载更多（剩余 <span className="font-mono-data">{remainingCount.toLocaleString()}</span> 张）
          </ActionButton>
        </div>
      )}

      {pagination}
    </div>
  )
}
