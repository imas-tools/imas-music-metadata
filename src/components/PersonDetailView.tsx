'use client'

import { useState, type ReactNode } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { BRAND_META, VARIANT_KIND_ORDER, normText, type PersonDetail, type PersonReleaseOnlyCredit, type PersonTrackCredit } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { labels, PeopleFilters, personHref, pill, roles, RoleTabs, type BrandFilter, type RoleFilter } from "./PeopleControls"
import type { CoverUrlResolver, NavigationAdapter } from "./types"

export interface PersonDetailViewProps {
  detail: PersonDetail
  renderHeaderActions?: (detail: PersonDetail) => ReactNode
  renderSongAction?: (title: string) => ReactNode
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  releaseCovers?: Record<string, string>
  knownPeople?: ReadonlySet<string>
  initialRole?: RoleFilter
}

type Track = PersonTrackCredit
type Credit = Track | PersonReleaseOnlyCredit
const link = "text-sky-700 hover:underline dark:text-sky-300"
const heading = "text-base font-bold tracking-tight sm:text-lg"
const segment = "rounded-md px-3 py-1.5 text-xs font-medium transition sm:text-sm hover:bg-sky-500/10 aria-pressed:bg-sky-600 aria-pressed:text-white aria-pressed:shadow-xs"
const roleTag = "rounded-md bg-slate-500/10 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
const variantTag = "rounded border border-slate-400/30 bg-slate-500/[0.04] px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"

interface ReleaseGroup {
  releaseSlug: string
  releaseTitle: string
  releaseDate: string
  brand: Track["brand"]
  hasOriginal: boolean
  variants: Array<{ key: string; kind: string; label: string; isOriginal: boolean }>
}

function workKeyOf(t: Track) {
  return t.songId || t.songKey || t.id
}

function variantRank(t: Track) {
  const kindIdx = t.variantKind ? VARIANT_KIND_ORDER.indexOf(t.variantKind) : -1
  return kindIdx >= 0 ? kindIdx : t.isOptional ? 9 : 0
}

function titleRank(t: Track) {
  return variantRank(t) * 4 + Number(t.isOptional) * 2 + Number(/M@STER\s*VERSION/i.test(t.title.normalize("NFKC")))
}

function groupSongs(tracks: Track[]) {
  const groups = new Map<string, Track[]>()
  for (const track of tracks) {
    const key = workKeyOf(track)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(track)
  }
  return Array.from(groups, ([key, items]) => {
    const representative = items.reduce((a, b) =>
      (titleRank(a) - titleRank(b) || a.title.length - b.title.length) <= 0 ? a : b)
    const songId = items.find(t => t.songId)?.songId
    const title = representative.songTitle || representative.title

    const sortedItems = [...items].sort((a, b) =>
      variantRank(a) - variantRank(b)
      || (a.releaseDate || "9999").localeCompare(b.releaseDate || "9999")
      || (a.variantLabel || "").localeCompare(b.variantLabel || "", "ja")
      || a.releaseSlug.localeCompare(b.releaseSlug))

    const byRelease = new Map<string, ReleaseGroup>()
    const allVariantMap = new Map<string, { label: string; isOriginal: boolean }>()

    for (const item of sortedItems) {
      const kind = item.variantKind || "original"
      const isOriginal = kind === "original"
      const label = item.variantLabel || (isOriginal ? "原版" : "")
      const varKey = isOriginal ? "original" : `${kind}:${normText(label)}`
      if (!allVariantMap.has(varKey)) allVariantMap.set(varKey, { label, isOriginal })

      let rg = byRelease.get(item.releaseSlug)
      if (!rg) {
        rg = {
          releaseSlug: item.releaseSlug,
          releaseTitle: item.releaseTitle,
          releaseDate: item.releaseDate,
          brand: item.brand,
          hasOriginal: false,
          variants: [],
        }
        byRelease.set(item.releaseSlug, rg)
      }
      if (isOriginal) rg.hasOriginal = true
      if (!rg.variants.some(v => v.key === varKey)) {
        rg.variants.push({ key: varKey, kind, label, isOriginal })
      }
    }

    const releaseGroups = [...byRelease.values()].sort((a, b) =>
      Number(b.hasOriginal) - Number(a.hasOriginal)
      || (a.releaseDate || "9999").localeCompare(b.releaseDate || "9999")
      || a.releaseSlug.localeCompare(b.releaseSlug))

    const otherVariants = [...allVariantMap.values()].filter(v => !v.isOriginal && v.label).map(v => v.label)
    const dates = items.map(t => t.releaseDate).filter(Boolean).sort()
    const date = dates[0] || ""
    return {
      key, songId, items, releaseGroups,
      variantCount: allVariantMap.size,
      otherVariants,
      title, date,
    }
  }).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "ja"))
}

function TrackHeading({title, songId, items, navigation}: {
  title: string
  songId?: string
  items: Track[]
  navigation?: NavigationAdapter
}) {
  const characters = [...new Set(items.flatMap(t => t.characters))]
  const songHref = songId ? navigation?.getSongHref?.(songId) : undefined
  return <div className="flex flex-wrap items-center gap-1.5">
    {songHref
      ? <a href={songHref} className="text-[15px] font-semibold tracking-tight hover:text-sky-600 hover:underline dark:hover:text-sky-300"
          onClick={e => navigation?.onNavigate?.(songHref, e)}>{title}</a>
      : <strong className="text-[15px] font-semibold tracking-tight">{title}</strong>}
    {items.every(t => t.isOffVocal) && <span className={roleTag}>Off Vocal</span>}
    {items.some(t => t.isDrama) && <span className={roleTag}>Drama</span>}
    {roles.map(role => items.some(t => t.roles.includes(role)) &&
      <span key={role} className={roleTag}>{labels[role]}
        {role === "performer" && characters.length > 0 && " · " + characters.join("、")}
      </span>)}
  </div>
}

function ReleaseLink({credit, navigation}: {credit: Credit; navigation: NavigationAdapter}) {
  const href = navigation.getReleaseHref(credit.releaseSlug)
  return <div className="flex flex-wrap items-center gap-2 text-[13px]">
    <BrandBadge brand={credit.brand} label={BRAND_META[credit.brand].shortLabel} />
    <time className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatJpDate(credit.releaseDate)}</time>
    <a href={href} className={link} onClick={e => navigation.onNavigate?.(href, e)}>{credit.releaseTitle}</a>
  </div>
}

function detailSummaryLabel(releaseCount: number, variantCount: number, otherVariants: string[], primaryHasOriginal: boolean) {
  if (releaseCount === 1) {
    if (otherVariants.length === 1 && primaryHasOriginal) return `另含 ${otherVariants[0]}`
    if (primaryHasOriginal && otherVariants.length > 1) return `另含 ${otherVariants.length} 个版本`
    return `${variantCount} 个版本`
  }
  if (variantCount > 1) return `共 ${releaseCount} 张发行 · ${variantCount} 个版本`
  return `共 ${releaseCount} 张发行`
}

function Song({song, navigation, action}: {song: ReturnType<typeof groupSongs>[number]; navigation: NavigationAdapter; action?: ReactNode}) {
  const [expanded, setExpanded] = useState(false)
  const {title, songId, items, releaseGroups, variantCount, otherVariants, date} = song
  const songHref = songId ? navigation.getSongHref?.(songId) : undefined
  const primary = releaseGroups[0]
  const primaryHref = navigation.getReleaseHref(primary.releaseSlug)
  const singleNonOriginalLabel =
    releaseGroups.length === 1 && primary.variants.length === 1 && !primary.hasOriginal
      ? primary.variants[0].label : null
  const hasDetails = releaseGroups.length > 1 || variantCount > 1

  return <li className="-mx-2 rounded-lg px-2 py-3 transition-colors hover:bg-slate-500/[0.035] sm:py-3.5">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <TrackHeading title={title} songId={songId} items={items} navigation={navigation} />
          {date && <time className="shrink-0 text-xs tabular-nums text-slate-400 dark:text-slate-500">{formatJpDate(date)}</time>}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          <BrandBadge brand={primary.brand} label={BRAND_META[primary.brand].shortLabel} />
          <a href={primaryHref} className="text-slate-600 hover:text-sky-700 hover:underline dark:text-slate-300 dark:hover:text-sky-300"
            onClick={e => navigation.onNavigate?.(primaryHref, e)}>{primary.releaseTitle}</a>
          {singleNonOriginalLabel && <span className={variantTag}>{singleNonOriginalLabel}</span>}
          {hasDetails && (
            <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}
              className="inline-flex items-center gap-0.5 rounded-full border border-slate-400/25 bg-slate-500/[0.04] px-2 py-0.5 text-[11px] text-slate-500 transition hover:border-sky-500/40 hover:text-sky-700 dark:text-slate-400 dark:hover:text-sky-300">
              <span>{detailSummaryLabel(releaseGroups.length, variantCount, otherVariants, primary.hasOriginal)}</span>
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )}
        </div>
        {expanded && hasDetails && (
          <div className="mt-2 ml-1 space-y-2 border-l-2 border-slate-400/20 pl-3 text-xs">
            <ul className="space-y-1.5">
              {releaseGroups.map(rg => {
                const href = navigation.getReleaseHref(rg.releaseSlug)
                const showChips = rg.variants.length > 1 || (rg.variants.length === 1 && !rg.hasOriginal)
                return <li key={rg.releaseSlug} className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <BrandBadge brand={rg.brand} label={BRAND_META[rg.brand].shortLabel} />
                    <time className="tabular-nums text-slate-400 dark:text-slate-500">{formatJpDate(rg.releaseDate)}</time>
                    <a href={href} className={link} onClick={e => navigation.onNavigate?.(href, e)}>{rg.releaseTitle}</a>
                  </div>
                  {showChips && (
                    <div className="flex flex-wrap gap-1 pl-1">
                      {rg.variants.map(v => <span key={v.key} className={variantTag}>{v.label}</span>)}
                    </div>
                  )}
                </li>
              })}
            </ul>
            {songHref && (
              <div>
                <a href={songHref} className="text-slate-500 hover:text-sky-600 hover:underline dark:text-slate-400 dark:hover:text-sky-300"
                  onClick={e => navigation.onNavigate?.(songHref, e)}>查看曲目全站版本与制作 →</a>
              </div>
            )}
          </div>
        )}
      </div>
      {action}
    </div>
  </li>
}

export function PersonDetailView({detail, renderHeaderActions, renderSongAction, navigation, coverUrlResolver, releaseCovers, knownPeople, initialRole = "all"}: PersonDetailViewProps) {
  const [role, setRole] = useState(initialRole)
  const [brand, setBrand] = useState<BrandFilter>("all")
  const [q, setQ] = useState("")
  const [optional, setOptional] = useState(false)
  const [grouped, setGrouped] = useState(true)
  const query = normText(q)
  function matches(c: Credit) {
    return (brand === "all" || brand === c.brand) && (!query ||
      [c.releaseTitle, c.series, "title" in c ? c.title : "", ...c.characters].some(s => normText(s).includes(query)))
  }
  const visible = detail.tracks.filter(t => (optional || !t.isOptional) && matches(t))
  const albums = detail.releaseOnly.filter(matches)
  const uniqueWorkCount = (list: Track[]) => new Set(list.map(workKeyOf)).size
  const counts: Partial<Record<RoleFilter, number>> = {all: uniqueWorkCount(visible) + albums.length}
  for (const r of roles) {
    if (detail.roles[r] || (r === "artist" || r === "performer") && detail.releaseOnlyRoles?.[r]) {
      counts[r] = uniqueWorkCount(visible.filter(c => c.roles.includes(r))) +
        albums.filter(c => c.roles.some(value => value === r)).length
    }
  }
  const inRole = (c: Credit) => role === "all" || c.roles.some(value => value === role)
  const tracks = visible.filter(inRole)
  const releaseOnly = albums.filter(inRole)
  const songs = grouped ? groupSongs(tracks) : []

  function row(c: Credit) {
    return <li key={"id" in c ? c.id : c.releaseSlug} className="flex items-center gap-3 py-3">
      <div className="size-14 shrink-0 sm:size-16 overflow-hidden rounded-lg">
        <CoverImage slug={c.releaseSlug} title={c.releaseTitle} coverUrl={releaseCovers?.[c.releaseSlug] ?? ""}
          coverUrlResolver={coverUrlResolver} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        {"title" in c ? <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1"><TrackHeading title={`D${c.disc} · ${c.number ?? "—"}　${c.title}`} songId={c.songId} items={[c]} navigation={navigation} /></div>
          {renderSongAction?.(c.title)}
        </div> :
          <div className="flex flex-wrap gap-1 text-xs">
            {c.roles.map(r => <span key={r} className={roleTag}>{r === "artist" ? "歌手" : "声优"}</span>)}
            {c.characters.join("、")} {c.series}
          </div>}
        <ReleaseLink credit={c} navigation={navigation} />
      </div>
    </li>
  }

  return <article className="space-y-5 sm:space-y-6">
    <header className="space-y-3 border-b border-slate-400/20 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-xl font-black tracking-tight sm:text-2xl">{detail.name}</h2>
        {renderHeaderActions?.(detail)}
      </div>
      {detail.characters && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-slate-500 dark:text-slate-400">配音角色</span>
        {detail.characters.map(name => {
          const href = personHref(navigation, name)
          return knownPeople?.has(name) ? <a key={name} className={link} href={href}
            onClick={e => navigation.onNavigate?.(href, e)}>{name}</a> : <span key={name}>{name}</span>
        })}
      </div>}
      <div className="flex flex-wrap gap-1.5">
        {detail.brands.map(b => <BrandBadge key={b} brand={b} label={BRAND_META[b].label} />)}
      </div>
      <RoleTabs value={role} counts={counts} onChange={setRole} />
    </header>
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={heading}>
          {grouped ? `曲目 · ${songs.length}` : `音轨 · ${tracks.length}`}
        </h3>
        <div className="inline-grid grid-cols-2 rounded-lg bg-slate-500/10 p-0.5">
          <button type="button" className={segment} aria-pressed={grouped} onClick={() => setGrouped(true)}>按曲目聚合</button>
          <button type="button" className={segment} aria-pressed={!grouped} onClick={() => setGrouped(false)}>按时间平铺</button>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="min-w-0 flex-1">
          <PeopleFilters brands={detail.brands} brand={brand} onBrand={setBrand} q={q} onSearch={setQ}
            placeholder={detail.tracks.length > 10 ? "搜索曲目、发行、系列或角色" : undefined} />
        </div>
        <label className="inline-flex min-h-9 shrink-0 items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 sm:text-sm">
          <input type="checkbox" checked={optional} onChange={e => setOptional(e.target.checked)} />
          含 Off Vocal / Drama
        </label>
      </div>
      {!tracks.length && <p className="py-6 text-sm text-slate-500 dark:text-slate-400">当前筛选下没有曲目</p>}
      <ul className="divide-y divide-slate-400/15">
        {grouped ? songs.map(song => <Song key={song.key} song={song} navigation={navigation} action={renderSongAction?.(song.title)} />) : tracks.map(row)}
      </ul>
    </section>
    {releaseOnly.length > 0 && <section className="space-y-2 border-t border-slate-400/20 pt-5">
      <h3 className={heading}>其他参与发行 · {releaseOnly.length}</h3>
      <ul className="grid gap-x-6 md:grid-cols-2">{releaseOnly.map(row)}</ul>
    </section>}
  </article>
}
