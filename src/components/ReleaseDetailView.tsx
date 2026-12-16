'use client'

import { useState } from "react"
import { ChevronDown, ChevronUp, ExternalLink, Layers, Pencil } from "lucide-react"
import { BRAND_META, VARIANT_KIND_LABEL, type OfficialReleaseDetail, type OfficialTrack, type SongDetail, type SongSummary } from "../core"
import type { CoverUrlResolver, NavigationAdapter, ReleaseDetailExtensions } from "./types"
import { CoverImage } from "./CoverImage"
import { BrandBadge, formatJpDate } from "./BrandBadge"

const roles = { artists: "歌", performers: "声优", lyricists: "作詞", composers: "作曲", arrangers: "編曲" }
const fields = Object.keys(roles) as (keyof typeof roles)[]

const rawFields = [
  ["artists", "rawArtists"], ["lyricists", "rawLyricists"],
  ["composers", "rawComposers"], ["arrangers", "rawArrangers"]
] as const

type CreditField = typeof rawFields[number][number]

function rawCredits(item: Partial<Pick<OfficialTrack, CreditField>>) {
  const rows = rawFields.flatMap(([field, rawField]) => {
    const raw = item[rawField]
    const names = item[field] ?? []
    if (!raw || (raw.length === names.length && raw.every((name, i) => name === names[i]))) return []
    return <div key={field}>{roles[field]} · {raw.join(" | ") || "—"}</div>
  })
  return rows.length ? <div className="mt-2 whitespace-pre-wrap break-words border-l-2 border-slate-400/40 pl-3 text-xs opacity-70">
    <div>官网原始文本</div>
    {rows}
  </div> : null
}

export interface ReleaseDetailViewProps<D extends OfficialReleaseDetail = OfficialReleaseDetail, T extends OfficialTrack = D["tracks"][number]> {
  detail: D & { tracks: T[] }
  hideExternalLinks?: boolean
  coverUrlResolver?: CoverUrlResolver
  onSelectCreator?: (name: string) => void
  navigation?: Pick<NavigationAdapter, "getSongHref" | "getReleaseHref" | "onNavigate">
  songSummaries?: ReadonlyMap<string, SongSummary>
  loadSongDetail?: (songId: string) => Promise<SongDetail | null>
  showOptional?: boolean
  onShowOptionalChange?: (show: boolean) => void
  extensions?: ReleaseDetailExtensions<D, T>
}

function TrackVariantsPanel({track, songSummary, navigation, loadSongDetail}: {
  track: OfficialTrack
  songSummary?: SongSummary
  navigation?: Pick<NavigationAdapter, "getSongHref" | "getReleaseHref" | "onNavigate">
  loadSongDetail?: (songId: string) => Promise<SongDetail | null>
}) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [songDetail, setSongDetail] = useState<SongDetail | null>(null)
  const [showOffVocal, setShowOffVocal] = useState(false)

  if (!track.songId) return null
  const totalTracks = songSummary?.totalTrackCount ?? 0
  const variantCount = songSummary?.variantCount ?? 0
  const releaseCount = songSummary?.releaseCount ?? 0
  const songHref = navigation?.getSongHref?.(track.songId)
  const hasOthers = totalTracks > 1

  if (!hasOthers || !loadSongDetail) return null

  async function fetchVariants() {
    if (!loadSongDetail || !track.songId) return
    setLoading(true)
    setError(null)
    try {
      const result = await loadSongDetail(track.songId)
      if (!result) setError("暂未找到该曲目的版本信息")
      else setSongDetail(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : "载入版本信息失败")
    } finally {
      setLoading(false)
    }
  }

  function toggle() {
    const next = !open
    setOpen(next)
    if (next && !songDetail && !loading) {
      void fetchVariants()
    }
  }

  const visibleVariants = songDetail
    ? songDetail.variants.filter(v => showOffVocal || !v.isOptional)
    : []
  const hiddenOptionalCount = songDetail
    ? songDetail.variants.filter(v => v.isOptional).length
    : 0

  return <div className="mt-2">
    <button type="button" onClick={toggle} aria-expanded={open}
      className="inline-flex items-center gap-1 rounded-full border border-slate-400/25 bg-slate-500/[0.04] px-2 py-0.5 text-[11px] text-slate-600 transition hover:border-sky-500/40 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-300">
      <Layers size={11} />
      <span>{variantCount > 1 ? `${variantCount} 个版本` : `共 ${releaseCount} 张发行`}</span>
      {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
    </button>
    {open && <div className="mt-2 space-y-2 rounded-lg border border-slate-400/25 bg-slate-500/[0.04] p-2.5 text-xs">
      {loading && <p className="text-slate-500 dark:text-slate-400">载入中…</p>}
      {!loading && error && <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
        <span>{error}</span>
        <button type="button" className="underline" onClick={() => void fetchVariants()}>重试</button>
      </div>}
      {!loading && !error && songDetail && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">「{songDetail.title}」</span>
          <div className="flex items-center gap-3">
            {hiddenOptionalCount > 0 && (
              <label className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                <input type="checkbox" checked={showOffVocal} onChange={e => setShowOffVocal(e.target.checked)} />
                含伴奏 ({hiddenOptionalCount})
              </label>
            )}
            {songHref && (
              <a href={songHref} onClick={e => navigation?.onNavigate?.(songHref, e)}
                className="text-sky-700 hover:underline dark:text-sky-300">曲目页 →</a>
            )}
          </div>
        </div>
        <ul className="space-y-1.5">
          {visibleVariants.map(v => (
            <li key={v.key} className="space-y-1 border-t border-slate-400/15 pt-1.5 first:border-t-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-slate-500/15 px-1.5 py-0.5 font-medium">
                  {v.label || VARIANT_KIND_LABEL[v.kind]}
                </span>
                {v.kind !== "original" && <span className="opacity-60">{VARIANT_KIND_LABEL[v.kind]}</span>}
                {v.artists.length > 0 && v.artists.length <= 4 && <span className="opacity-75">· {v.artists.join("、")}</span>}
              </div>
              <div className="flex flex-col gap-1 pl-2">
                {v.tracks.map(t => {
                  const isCurrent = t.id === track.id
                  const href = navigation?.getReleaseHref(t.releaseSlug)
                  return <div key={t.id} className="flex flex-wrap items-center gap-1.5">
                    <BrandBadge brand={t.brand} label={BRAND_META[t.brand].shortLabel} />
                    <time className="tabular-nums opacity-65">{formatJpDate(t.releaseDate)}</time>
                    {isCurrent
                      ? <span className="font-semibold">{t.releaseTitle}（当前）</span>
                      : href
                        ? <a href={href} onClick={e => navigation?.onNavigate?.(href, e)} className="text-sky-700 hover:underline dark:text-sky-300">{t.releaseTitle}</a>
                        : <span>{t.releaseTitle}</span>}
                  </div>
                })}
              </div>
            </li>
          ))}
        </ul>
      </>}
    </div>}
  </div>
}

export function ReleaseDetailView<D extends OfficialReleaseDetail, T extends OfficialTrack = D["tracks"][number]>({
  detail, hideExternalLinks = false, coverUrlResolver, onSelectCreator, navigation, songSummaries, loadSongDetail, showOptional: controlledShowOptional, onShowOptionalChange, extensions: ext = {}
}: ReleaseDetailViewProps<D,T>) {
  const [localShowOptional, setLocalShowOptional] = useState(true)
  const [showRaw, setShowRaw] = useState(false)
  const showOptional = controlledShowOptional ?? localShowOptional
  const setShowOptional = (next: boolean) => {
    setLocalShowOptional(next)
    onShowOptionalChange?.(next)
  }
  const tracks: T[] = detail.tracks
  const visible = tracks.filter(t => showOptional || !(t.isOptional || t.isDrama || t.isOffVocal))
  const edit = !hideExternalLinks && ext.editCsvUrlBuilder?.(detail)
  const links = [...new Set([detail.url, ...detail.alternateUrls])].filter(url => /^https?:\/\//i.test(url))
  const metadata = [
    ["系列", detail.series], ["厂牌", detail.label], ["品番", detail.catalogNumbers.join(" / ")],
    ["发行日", formatJpDate(detail.releaseDate) || detail.releaseDateRaw],
    ["价格", detail.priceJpy == null ? "" : "¥" + detail.priceJpy.toLocaleString("ja-JP")]
  ]

  function credits(items: OfficialTrack[], release?: OfficialReleaseDetail) {
    return fields.map(field => {
      const summary = field === "artists" || field === "performers" ? release?.[field] : undefined
      const names = new Set([...(summary ?? []), ...items.flatMap(t => t[field] ?? [])])
      const uncurated = new Set(field === "artists"
        ? items.flatMap(t => t.artistsUncurated ? t.artists : [])
        : [])
      const chip = "rounded-md bg-sky-500/10 px-2 py-1 text-xs"
      return names.size > 0 && <div key={field} className="mt-2 flex items-baseline gap-2">
        <span className="w-7 shrink-0 text-xs sm:w-9 opacity-70">{roles[field]}</span>
        <div className="flex min-w-0 flex-wrap gap-1.5 [overflow-wrap:anywhere]">
          {Array.from(names, name => uncurated.has(name)
            ? <span key={name} className="rounded-md bg-slate-500/10 px-2 py-1 text-xs">{name}</span>
            : onSelectCreator
            ? <button key={name} type="button" className={chip + " hover:bg-sky-500/25"} onClick={() => onSelectCreator(field === "performers" ? name.replace(/\s+\([^()]*\)$/, "") : name)}>{name}</button>
            : <span key={name} className={chip}>{name}</span>)}
        </div>
      </div>
    })
  }

  const releaseCreditRows = credits(tracks, detail).filter(Boolean)
  const releaseRaw = rawCredits(detail)
  const trackRaw = new Map(tracks.map(track => [track, rawCredits(track)]))
  const hasRaw = releaseRaw !== null || tracks.some(track => trackRaw.get(track))

  return <article className="space-y-4 sm:space-y-6">
    <header className="flow-root sm:flex sm:items-start sm:gap-6">
      <div className="float-left mr-4 mb-2 aspect-square w-28 shrink-0 overflow-hidden rounded-xl shadow-md min-[400px]:max-sm:w-32 sm:float-none sm:m-0 sm:w-56 sm:shadow-lg">
        <CoverImage slug={detail.slug} title={detail.title} coverUrl={detail.coverImageUrl} coverUrlResolver={coverUrlResolver} />
      </div>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <BrandBadge brand={detail.brand} label={detail.brandLabel} />{detail.mediaType}
          {ext.renderHeaderBadges?.(detail)}
        </div>
        <h2 className="mt-2 text-lg leading-snug font-bold sm:mt-3 sm:text-2xl">{detail.title}</h2>
        <dl className="clear-left space-y-1 pt-2 text-sm sm:pt-3">
          {metadata.map(([label, value]) => value && <div key={label} className="flex gap-3">
            <dt className="w-11 shrink-0 opacity-60 sm:w-14">{label}</dt><dd>{value}</dd>
          </div>)}
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-sky-700 dark:text-sky-300">
          {!hideExternalLinks && links.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
            <ExternalLink size={14} />官方页面 {links.length > 1 && i + 1}
          </a>)}
          {edit && <a href={edit} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><Pencil size={14}/>纠错 / Edit CSV</a>}
          {ext.renderHeaderActions?.(detail)}
        </div>
      </div>
    </header>
    {(releaseCreditRows.length > 0 || (showRaw && releaseRaw)) && <section className="rounded-xl border border-slate-400/30 p-3 sm:p-4">
      <h3 className="font-bold">演唱与制作</h3>
      {releaseCreditRows}
      {showRaw && releaseRaw}
    </section>}
    {ext.renderExtraSections?.(detail)}
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">收录曲目 · {visible.length === tracks.length ? tracks.length : `${visible.length} / ${tracks.length}`}</h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {hasRaw && <label className="inline-flex min-h-8 items-center gap-1.5"><input type="checkbox" checked={showRaw} onChange={e => setShowRaw(e.target.checked)} /> 官网原始文本</label>}
          <label className="inline-flex min-h-8 items-center gap-1.5"><input type="checkbox" checked={showOptional} onChange={e => setShowOptional(e.target.checked)} /> 含 Off Vocal / Drama</label>
        </div>
      </div>
      {visible.map(track => {
        const songHref = track.songId ? navigation?.getSongHref?.(track.songId) : undefined
        return <div key={track.id} className="mt-3 flex gap-2 border-t border-slate-400/30 pt-3 sm:mt-4 sm:gap-4 sm:pt-4">
        <span className="w-8 shrink-0 text-center text-[11px] leading-tight tabular-nums opacity-70 sm:w-auto sm:text-xs">
          <span className="hidden sm:inline">DISC </span><span className="sm:hidden">D</span>{track.disc}<br/>
          {String(track.number ?? "—").padStart(2,"0")}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
              {songHref
                ? <a href={songHref} onClick={e => navigation?.onNavigate?.(songHref, e)}
                    className="font-bold hover:text-sky-600 hover:underline dark:hover:text-sky-300">{track.title}</a>
                : <strong>{track.title}</strong>}
              {track.isOffVocal && <small className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[11px] font-medium">Off Vocal</small>}
              {track.isDrama && <small className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium">Drama</small>}
              {ext.renderTrackStatus?.(track, detail)}
            </div>
            {ext.renderTrackActions?.(track, detail)}
          </div>
          {credits([track])}
          <TrackVariantsPanel track={track} songSummary={track.songId ? songSummaries?.get(track.songId) : undefined}
            navigation={navigation} loadSongDetail={loadSongDetail} />
          {showRaw && trackRaw.get(track)}
          {ext.renderTrackExtras?.(track, detail)}
        </div>
      </div>
      })}
    </section>
  </article>
}
