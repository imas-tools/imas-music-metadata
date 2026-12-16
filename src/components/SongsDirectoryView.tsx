'use client'

import { useMemo, useState } from "react"
import { Search } from "lucide-react"
import { BRAND_META, BRAND_ORDER, normText, type BrandKey, type SongsIndexData, type SongSummary } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { pill, toggle } from "./PeopleControls"
import type { NavigationAdapter } from "./types"

type BrandFilter = BrandKey | "all"
type SortMode = "date" | "variants" | "releases"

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

export function SongsDirectoryView({index, navigation}: {index: SongsIndexData; navigation: NavigationAdapter}) {
  const get = navigation.getSearchParam
  const [brand, setBrand] = useState<BrandFilter>(() => BRAND_ORDER.find(b => b === get?.("brand")) ?? "all")
  const [sort, setSort] = useState<SortMode>(() => {
    const v = get?.("sort")
    return v === "variants" || v === "releases" ? v : "date"
  })
  const [multiOnly, setMultiOnly] = useState(() => get?.("multi") === "1")
  const [q, setQ] = useState(() => get?.("q") ?? "")
  const [limit, setLimit] = useState(120)

  function sync(key: string, value: string | null) {
    setLimit(120)
    navigation.replaceQuery?.({[key]: value})
  }

  const haystack = useMemo(() => index.songs.map(s =>
    [s.title, ...s.lyricists, ...s.composers, ...s.arrangers].map(normText).join(" ")
  ), [index])

  const songs = useMemo(() => {
    const words = q.trim().split(/\s+/).map(normText).filter(Boolean)
    return index.songs.filter((s, i) => {
      if (brand !== "all" && !s.brands.includes(brand)) return false
      if (multiOnly && s.variantCount <= 1) return false
      if (!words.length) return true
      return words.every(word => haystack[i].includes(word))
    }).sort((a, b) => compareSongs(a, b, sort))
  }, [index, haystack, brand, multiOnly, q, sort])

  return <section className="space-y-3 sm:space-y-4">
    <div className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
      <button type="button" aria-pressed={brand === "all"} className={toggle}
        onClick={() => { setBrand("all"); sync("brand", null) }}>
        全部 <span className="text-xs tabular-nums opacity-80">{index.totalSongs}</span>
      </button>
      {BRAND_ORDER.map(b => (index.brandCounts[b] ?? 0) > 0 &&
        <button type="button" key={b} aria-pressed={brand === b} className={toggle}
          onClick={() => { setBrand(b); sync("brand", b) }}>
          {BRAND_META[b].shortLabel} <span className="text-xs tabular-nums opacity-80">{index.brandCounts[b]}</span>
        </button>)}
    </div>
    <div className="flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:items-center">
      <label className="flex h-10 min-w-0 grow items-center gap-2 rounded-lg border border-slate-400/30 px-3 py-2 focus-within:border-sky-500">
        <Search size={16} />
        <input type="search" className="min-w-0 grow bg-transparent outline-none"
          aria-label="搜索曲名或词曲编作者" placeholder="搜索曲名、作词、作曲或编曲"
          value={q} onChange={e => { setQ(e.target.value); sync("q", e.target.value || null) }} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="排序方式" className="h-10 rounded-lg border border-slate-400/30 px-2 dark:bg-slate-900"
          value={sort} onChange={e => {
            const v = e.target.value as SortMode
            setSort(v)
            sync("sort", v === "date" ? null : v)
          }}>
          <option value="date">按首录时间</option>
          <option value="variants">按版本数量</option>
          <option value="releases">按收录发行数</option>
        </select>
        <label className="inline-flex h-10 items-center gap-1.5 px-1">
          <input type="checkbox" checked={multiOnly} onChange={e => {
            setMultiOnly(e.target.checked)
            sync("multi", e.target.checked ? "1" : null)
          }} />
          仅看多版本
        </label>
      </div>
    </div>
    <p className="text-sm opacity-70" role="status">共 {songs.length} 首曲目</p>
    <div className="grid gap-2.5 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {songs.slice(0, limit).map(s => {
        const href = songHref(navigation, s.id)
        return <a key={s.id} href={href} onClick={e => navigation.onNavigate?.(href, e)}
          className="space-y-2 rounded-xl border border-slate-400/25 p-3 sm:p-4 hover:border-sky-500">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-bold break-words">{s.title}</h3>
            {s.firstReleaseDate && <time className="shrink-0 text-xs tabular-nums opacity-65">{formatJpDate(s.firstReleaseDate)}</time>}
          </div>
          <div className="flex flex-wrap gap-1">
            {s.variantCount > 1 && <span className="rounded-full bg-sky-500/10 px-2 py-0.5 text-xs text-sky-700 dark:text-sky-300">{s.variantCount} 个版本</span>}
            {s.releaseCount > 1 && <span className={pill}>{s.releaseCount} 张发行</span>}
          </div>
          {(s.lyricists.length > 0 || s.composers.length > 0) && (
            <p className="line-clamp-2 text-xs opacity-75">
              {[
                s.lyricists.length > 0 && `詞：${s.lyricists.join(" / ")}`,
                s.composers.length > 0 && `曲：${s.composers.join(" / ")}`,
              ].filter(Boolean).join(" · ")}
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            {s.brands.map(b => <BrandBadge key={b} brand={b} label={BRAND_META[b].shortLabel} />)}
          </div>
        </a>
      })}
    </div>
    {limit < songs.length && <button type="button" className="mx-auto block rounded-lg border border-sky-500 px-6 py-2"
      onClick={() => setLimit(n => n + 120)}>加载更多</button>}
  </section>
}
