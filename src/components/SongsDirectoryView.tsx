'use client'

import { useEffect, useMemo, useState } from "react"
import { ChevronRight } from "lucide-react"
import { BRAND_META, BRAND_ORDER, normText, type BrandKey, type SongsIndexData, type SongSummary } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { brandCssVars, getBrandPalette, type BrandThemeKey } from "./brand-theme"
import type { NavigationAdapter } from "./types"
import {
  ActionButton,
  BrandPillBar,
  EmptyState,
  FilterSelect,
  FilterSwitchPill,
  SearchInput,
  StageBanner,
  SurfacePanel,
} from "./ui/primitives"

type BrandFilter = BrandKey | "all"
type SortMode = "date" | "variants" | "releases"

const sortOptions: ReadonlyArray<{ value: SortMode; label: string }> = [
  { value: "date", label: "按首录时间" },
  { value: "variants", label: "按版本数量" },
  { value: "releases", label: "按收录发行数" },
]

export function songHref(navigation: NavigationAdapter, songId: string) {
  return navigation.getSongHref?.(songId) ?? "#/song/" + encodeURIComponent(songId)
}

function compareSongs(a: SongSummary, b: SongSummary, sort: SortMode) {
  if (sort === "variants") {
    return b.variantCount - a.variantCount || b.releaseCount - a.releaseCount || b.firstReleaseDate.localeCompare(a.firstReleaseDate) || a.title.localeCompare(b.title, "ja")
  }
  if (sort === "releases") {
    return b.releaseCount - a.releaseCount || b.variantCount - a.variantCount || b.firstReleaseDate.localeCompare(a.firstReleaseDate) || a.title.localeCompare(b.title, "ja")
  }
  return b.firstReleaseDate.localeCompare(a.firstReleaseDate) || b.variantCount - a.variantCount || a.title.localeCompare(b.title, "ja")
}

export function SongsDirectoryView({
  index,
  navigation,
  onActiveBrandChange,
}: {
  index: SongsIndexData
  navigation: NavigationAdapter
  onActiveBrandChange?: (brand: BrandThemeKey) => void
}) {
  const get = navigation.getSearchParam
  const [brand, setBrand] = useState<BrandFilter>(() => BRAND_ORDER.find(b => b === get?.("brand")) ?? "all")
  const [sort, setSort] = useState<SortMode>(() => {
    const v = get?.("sort")
    return v === "variants" || v === "releases" ? v : "date"
  })
  const [multiOnly, setMultiOnly] = useState(() => get?.("multi") === "1")
  const [q, setQ] = useState(() => get?.("q") ?? "")
  const [limit, setLimit] = useState(120)

  useEffect(() => {
    onActiveBrandChange?.(brand)
  }, [brand, onActiveBrandChange])

  function sync(key: string, value: string | null) {
    setLimit(120)
    navigation.replaceQuery?.({ [key]: value })
  }

  const availableBrands = useMemo(
    () => BRAND_ORDER.filter(b => (index.brandCounts[b] ?? 0) > 0),
    [index],
  )

  const haystack = useMemo(
    () => index.songs.map(s => [s.title, ...s.lyricists, ...s.composers, ...s.arrangers].map(normText).join(" ")),
    [index],
  )

  const songs = useMemo(() => {
    const words = q.trim().split(/\s+/).map(normText).filter(Boolean)
    return index.songs
      .filter((s, i) => {
        if (brand !== "all" && !s.brands.includes(brand)) return false
        if (multiOnly && s.variantCount <= 1) return false
        if (!words.length) return true
        return words.every(word => haystack[i].includes(word))
      })
      .sort((a, b) => compareSongs(a, b, sort))
  }, [index, haystack, brand, multiOnly, q, sort])

  const activePalette = getBrandPalette(brand)

  return (
    <section data-brand={brand} style={brandCssVars(brand)} className="space-y-3.5 sm:space-y-4">
      <StageBanner brand={brand} compact>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h2 className="font-display text-xl font-black tracking-tight sm:text-2xl">
              {brand === "all" ? "全企划曲目索引" : `${BRAND_META[brand].shortLabel} 曲目索引`}
            </h2>
            <span className="font-mono-data text-[11px] font-bold tracking-[0.08em] uppercase opacity-80">
              {activePalette.jpSubtitle}
            </span>
          </div>
          <div className="w-full lg:max-w-md">
            <SearchInput
              variant="banner"
              value={q}
              onChange={value => {
                setQ(value)
                sync("q", value || null)
              }}
              ariaLabel="搜索曲名或词曲编作者"
              placeholder="搜索曲名、作词、作曲或编曲"
            />
          </div>
        </div>
      </StageBanner>

      <BrandPillBar
        brands={availableBrands}
        value={brand}
        totalCount={index.totalSongs}
        counts={index.brandCounts}
        onChange={next => {
          setBrand(next)
          sync("brand", next === "all" ? null : next)
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            brand={brand}
            prefixLabel="排序"
            ariaLabel="排序方式"
            value={sort}
            options={sortOptions}
            onValueChange={v => {
              setSort(v)
              sync("sort", v === "date" ? null : v)
            }}
          />
          <FilterSwitchPill
            brand={brand}
            checked={multiOnly}
            onChange={checked => {
              setMultiOnly(checked)
              sync("multi", checked ? "1" : null)
            }}
          >
            仅看多版本
          </FilterSwitchPill>
        </div>
        <p className="font-mono-data text-xs font-bold text-[#55607a] sm:text-[13px]" role="status">
          共 {songs.length.toLocaleString()} 首曲目
        </p>
      </div>

      {!songs.length ? (
        <EmptyState
          title="没有匹配的曲目"
          description="尝试切换企划或清空搜索词。"
          action={
            <ActionButton
              variant="primary"
              brand={brand}
              onClick={() => {
                setBrand("all")
                setQ("")
                setMultiOnly(false)
                navigation.replaceQuery?.({ brand: null, q: null, multi: null })
              }}
            >
              重置筛选
            </ActionButton>
          }
        />
      ) : (
        /* Single-layer full-bleed divided catalog list — maximizes mobile reading width */
        <SurfacePanel padding="none" className="overflow-hidden">
          <div className="divide-y divide-[#e6ecf6]">
            {songs.slice(0, limit).map(s => {
              const href = songHref(navigation, s.id)
              const primaryBrand = brand !== "all" ? brand : s.brands[0]
              const primaryPalette = getBrandPalette(primaryBrand)
              const showBrands = brand === "all" || s.brands.length > 1
              const creditSummary = [
                s.lyricists.length > 0 && `詞：${s.lyricists.join(" / ")}`,
                s.composers.length > 0 && `曲：${s.composers.join(" / ")}`,
                s.arrangers.length > 0 && `編：${s.arrangers.join(" / ")}`,
              ]
                .filter(Boolean)
                .join(" · ")

              return (
                <a
                  key={s.id}
                  href={href}
                  onClick={e => navigation.onNavigate?.(href, e)}
                  style={{ "--row-tint": primaryPalette.tint } as React.CSSProperties}
                  className="group flex items-stretch gap-2.5 px-3 py-2.5 transition-colors duration-150 hover:bg-[var(--row-tint)] sm:items-center sm:gap-3.5 sm:px-5 sm:py-3.5"
                >
                  {/* Slim brand color bar anchor */}
                  <span
                    style={{ backgroundColor: primaryPalette.solid }}
                    className="w-[3px] shrink-0 self-stretch rounded-full sm:h-9 sm:self-auto"
                    aria-hidden="true"
                  />

                  {/* Title & full-width metadata / credits */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display min-w-0 flex-1 text-[14.5px] leading-snug font-extrabold tracking-tight break-words text-[#1b2130] sm:text-[15px]">
                        {s.title}
                      </h3>
                      {s.variantCount > 1 && (
                        <span
                          style={{ color: primaryPalette.onTint }}
                          className="font-mono-data shrink-0 text-[11px] font-extrabold whitespace-nowrap sm:hidden"
                        >
                          {s.variantCount} 版本
                        </span>
                      )}
                    </div>

                    {(showBrands || creditSummary) && (
                      <div className="flex min-w-0 items-center gap-1.5 text-xs text-[#55607a]">
                        {showBrands && (
                          <span className="inline-flex shrink-0 items-center gap-2">
                            {s.brands.map(b => (
                              <BrandBadge
                                key={b}
                                brand={b}
                                label={BRAND_META[b].shortLabel}
                                variant="inline"
                              />
                            ))}
                          </span>
                        )}
                        {showBrands && creditSummary && (
                          <span className="shrink-0 text-[#d7dfee]" aria-hidden="true">
                            ·
                          </span>
                        )}
                        {creditSummary && (
                          <span className="min-w-0 flex-1 truncate font-medium text-[#55607a]">
                            {creditSummary}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop right tabular metrics cluster */}
                  <div className="hidden shrink-0 items-center gap-3 sm:flex">
                    {s.variantCount > 1 && (
                      <span
                        style={{ backgroundColor: primaryPalette.tint, color: primaryPalette.onTint }}
                        className="font-mono-data rounded-full px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap"
                      >
                        {s.variantCount} 版本
                      </span>
                    )}
                    <span className="font-mono-data text-xs font-semibold whitespace-nowrap text-[#55607a]">
                      {s.releaseCount} 发行
                    </span>
                    {s.firstReleaseDate && (
                      <time className="font-mono-data hidden w-[78px] text-right text-xs font-bold text-[#7a86a1] md:inline">
                        {formatJpDate(s.firstReleaseDate)}
                      </time>
                    )}
                    <ChevronRight
                      size={15}
                      aria-hidden="true"
                      className="text-[#d7dfee] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#1b2130]"
                    />
                  </div>
                </a>
              )
            })}
          </div>
        </SurfacePanel>
      )}

      {limit < songs.length && (
        <div className="pt-2 text-center">
          <ActionButton variant="secondary" onClick={() => setLimit(n => n + 120)}>
            加载更多（剩余 <span className="font-mono-data">{(songs.length - limit).toLocaleString()}</span> 首）
          </ActionButton>
        </div>
      )}
    </section>
  )
}
