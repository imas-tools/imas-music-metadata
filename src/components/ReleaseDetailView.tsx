'use client'

import { useState } from "react"
import { ChevronDown, ChevronUp, ExternalLink, Layers, Pencil } from "lucide-react"
import { BRAND_META, VARIANT_KIND_LABEL, type OfficialReleaseDetail, type OfficialTrack, type SongDetail, type SongSummary } from "../core"
import type { AvatarResolver, CoverUrlResolver, NavigationAdapter, ReleaseDetailExtensions } from "./types"
import { CoverImage } from "./CoverImage"
import { IdolAvatar } from "./IdolAvatar"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { brandCssVars, getBrandPalette } from "./brand-theme"
import { CreditChip, FilterSwitchPill, StageBanner, SurfacePanel } from "./ui/primitives"

const roles = { artists: "歌", performers: "声优", lyricists: "作詞", composers: "作曲", arrangers: "編曲" }
const fields = Object.keys(roles) as (keyof typeof roles)[]

const rawFields = [
  ["artists", "rawArtists"],
  ["lyricists", "rawLyricists"],
  ["composers", "rawComposers"],
  ["arrangers", "rawArrangers"],
] as const

type CreditField = (typeof rawFields)[number][number]

function rawCredits(item: Partial<Pick<OfficialTrack, CreditField>>) {
  const rows = rawFields.flatMap(([field, rawField]) => {
    const raw = item[rawField]
    const names = item[field] ?? []
    if (!raw || (raw.length === names.length && raw.every((name, i) => name === names[i]))) return []
    return (
      <div key={field}>
        {roles[field]} · {raw.join(" | ") || "—"}
      </div>
    )
  })
  return rows.length ? (
    <div className="mt-2.5 border-l-2 border-[#d7dfee] pl-3 text-xs whitespace-pre-wrap break-words text-[#55607a]">
      <div className="font-bold text-[#1b2130]">官网原始文本</div>
      {rows}
    </div>
  ) : null
}

export interface ReleaseDetailViewProps<
  D extends OfficialReleaseDetail = OfficialReleaseDetail,
  T extends OfficialTrack = D["tracks"][number],
> {
  detail: D & { tracks: T[] }
  hideExternalLinks?: boolean
  coverUrlResolver?: CoverUrlResolver
  avatarResolver?: AvatarResolver
  onSelectCreator?: (name: string) => void
  navigation?: Pick<NavigationAdapter, "getSongHref" | "getReleaseHref" | "onNavigate">
  songSummaries?: ReadonlyMap<string, SongSummary>
  loadSongDetail?: (songId: string) => Promise<SongDetail | null>
  showOptional?: boolean
  onShowOptionalChange?: (show: boolean) => void
  extensions?: ReleaseDetailExtensions<D, T>
}

/**
 * Zero-nesting track variants drawer: expands with a 3px left brand accent bar
 * instead of wrapping another bordered box inside the tracklist panel (DESIGN.md §4).
 */
function TrackVariantsPanel({
  track,
  brand,
  songSummary,
  navigation,
  loadSongDetail,
}: {
  track: OfficialTrack
  brand: OfficialReleaseDetail["brand"]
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
  const variantCount = songSummary?.variantCount ?? 0
  const releaseCount = songSummary?.releaseCount ?? 0
  const songHref = navigation?.getSongHref?.(track.songId)
  // Only show the cross-release / multi-version drawer when there are other releases or multiple main versions;
  // single-release single-variant entries (e.g. Track + Off Vocal on the same CD, or repeated radio segments
  // like COCX-34249 "THE IDOLM@STER RADIO") are already visible right in the current tracklist.
  const hasOthers = releaseCount > 1 || variantCount > 1

  if (!hasOthers || !loadSongDetail) return null

  const p = getBrandPalette(brand)

  async function fetchVariants() {
    if (!loadSongDetail || !track.songId) return
    setLoading(true)
    setError(null)
    try {
      const result = await loadSongDetail(track.songId)
      if (!result) setError("暂未找到该曲目的版本信息")
      else {
        setSongDetail(result)
        if (result.variants.length > 0 && result.variants.every(v => v.isOptional)) {
          setShowOffVocal(true)
        }
      }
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

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        style={{ backgroundColor: p.tint, color: p.onTint }}
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold transition hover:brightness-95"
      >
        <Layers size={11} />
        <span className="font-mono-data">
          {variantCount > 1 ? `${variantCount} 个版本` : `共 ${releaseCount} 张发行`}
        </span>
        {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>

      {open && (
        <div
          style={{ borderLeftColor: p.solid }}
          className="mt-2.5 space-y-2.5 border-l-[3px] pl-3.5 text-xs"
        >
          {loading && <p className="text-[#55607a]">载入中…</p>}
          {!loading && error && (
            <div className="flex items-center gap-2 font-semibold text-[#d92d50]">
              <span>{error}</span>
              <button type="button" className="underline" onClick={() => void fetchVariants()}>
                重试
              </button>
            </div>
          )}
          {!loading && !error && songDetail && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#1b2130]">「{songDetail.title}」</span>
                <div className="flex items-center gap-3">
                  {hiddenOptionalCount > 0 && (
                    <FilterSwitchPill
                      brand={brand}
                      compact
                      checked={showOffVocal}
                      onChange={setShowOffVocal}
                    >
                      含伴奏 ({hiddenOptionalCount})
                    </FilterSwitchPill>
                  )}
                  {songHref && (
                    <a
                      href={songHref}
                      onClick={e => navigation?.onNavigate?.(songHref, e)}
                      style={{ color: p.onTint }}
                      className="font-bold hover:underline"
                    >
                      曲目页 →
                    </a>
                  )}
                </div>
              </div>
              <ul className="divide-y divide-[#e6ecf6]">
                {visibleVariants.map(v => (
                  <li key={v.key} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#eef2f9] px-2 py-0.5 font-bold text-[#1b2130]">
                        {v.label || VARIANT_KIND_LABEL[v.kind]}
                      </span>
                      {v.kind !== "original" && <span className="text-[#7a86a1]">{VARIANT_KIND_LABEL[v.kind]}</span>}
                      {v.artists.length > 0 && v.artists.length <= 4 && (
                        <span className="text-[#55607a]">· {v.artists.join("、")}</span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5 pl-1">
                      {v.tracks.map(t => {
                        const isCurrent = t.id === track.id
                        const href = navigation?.getReleaseHref(t.releaseSlug)
                        const sameReleaseCount = v.tracks.filter(x => x.releaseSlug === t.releaseSlug).length
                        return (
                          <div key={t.id} className="flex flex-wrap items-center gap-1.5">
                            <BrandBadge brand={t.brand} label={BRAND_META[t.brand].shortLabel} />
                            <time className="font-mono-data text-[#7a86a1]">{formatJpDate(t.releaseDate)}</time>
                            {sameReleaseCount > 1 && (
                              <span className="font-mono-data rounded bg-[#eef2f9] px-1.5 py-0.5 text-[10.5px] font-bold text-[#55607a]">
                                D{t.disc} · {String(t.number ?? "—").padStart(2, "0")}
                              </span>
                            )}
                            {isCurrent ? (
                              <span className="font-bold text-[#1b2130]">{t.releaseTitle}（当前）</span>
                            ) : href ? (
                              <a
                                href={href}
                                onClick={e => navigation?.onNavigate?.(href, e)}
                                style={{ color: p.onTint }}
                                className="font-semibold hover:underline"
                              >
                                {t.releaseTitle}
                              </a>
                            ) : (
                              <span>{t.releaseTitle}</span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export function ReleaseDetailView<
  D extends OfficialReleaseDetail,
  T extends OfficialTrack = D["tracks"][number],
>({
  detail,
  hideExternalLinks = false,
  coverUrlResolver,
  avatarResolver,
  onSelectCreator,
  navigation,
  songSummaries,
  loadSongDetail,
  showOptional: controlledShowOptional,
  onShowOptionalChange,
  extensions: ext = {},
}: ReleaseDetailViewProps<D, T>) {
  const [localShowOptional, setLocalShowOptional] = useState(true)
  const [showRaw, setShowRaw] = useState(false)
  const showOptional = controlledShowOptional ?? localShowOptional
  const setShowOptional = (next: boolean) => {
    setLocalShowOptional(next)
    onShowOptionalChange?.(next)
  }

  const p = getBrandPalette(detail.brand)
  const tracks: T[] = detail.tracks
  const visible = tracks.filter(t => showOptional || !(t.isOptional || t.isDrama || t.isOffVocal))
  const edit = !hideExternalLinks && ext.editCsvUrlBuilder?.(detail)
  const links = [...new Set([detail.url, ...detail.alternateUrls])].filter(url => /^https?:\/\//i.test(url))

  const specs = [
    ["系列", detail.series],
    ["厂牌", detail.label],
    ["品番", detail.catalogNumbers.join(" / ")],
    ["发行日", formatJpDate(detail.releaseDate) || detail.releaseDateRaw],
    ["价格", detail.priceJpy == null ? "" : "¥" + detail.priceJpy.toLocaleString("ja-JP")],
    ["总音轨", `${tracks.length} 首`],
  ].filter(([, value]) => Boolean(value))

  function creditRows(items: OfficialTrack[], release?: OfficialReleaseDetail, compact = false) {
    return fields.map(field => {
      const summary = field === "artists" || field === "performers" ? release?.[field] : undefined
      const names = new Set([...(summary ?? []), ...items.flatMap(t => t[field] ?? [])])
      const uncurated = new Set(field === "artists" ? items.flatMap(t => (t.artistsUncurated ? t.artists : [])) : [])
      return (
        names.size > 0 && (
          <div key={field} className={compact ? "flex items-baseline gap-2" : "mt-2.5 flex items-baseline gap-2.5"}>
            <span className="font-mono-data w-8 shrink-0 text-[11px] font-bold text-[#7a86a1]">
              {roles[field]}
            </span>
            <div className="flex min-w-0 flex-wrap gap-1 [overflow-wrap:anywhere]">
              {Array.from(names, name => {
                const sprite =
                  field === "artists" || field === "performers" ? avatarResolver?.(name) : null
                const leading = sprite ? (
                  <IdolAvatar name={name} sprite={sprite} brand={detail.brand} size="xs" />
                ) : undefined
                return uncurated.has(name) ? (
                  <CreditChip key={name} leading={leading} muted>
                    {name}
                  </CreditChip>
                ) : onSelectCreator ? (
                  <CreditChip
                    key={name}
                    leading={leading}
                    brand={detail.brand}
                    onClick={() => onSelectCreator(field === "performers" ? name.replace(/\s+\([^()]*\)$/, "") : name)}
                  >
                    {name}
                  </CreditChip>
                ) : (
                  <CreditChip key={name} leading={leading} brand={detail.brand}>
                    {name}
                  </CreditChip>
                )
              })}
            </div>
          </div>
        )
      )
    })
  }

  const releaseCreditRows = creditRows(tracks, detail).filter(Boolean)
  const releaseRaw = rawCredits(detail)
  const trackRaw = new Map(tracks.map(track => [track, rawCredits(track)]))
  const hasRaw = releaseRaw !== null || tracks.some(track => trackRaw.get(track))
  const bannerPillStyle = { backgroundColor: p.deco }

  const heroQuickMeta = [
    detail.series,
    detail.catalogNumbers[0],
    formatJpDate(detail.releaseDate) || detail.releaseDateRaw,
    detail.label,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <article data-brand={detail.brand} style={brandCssVars(detail.brand)} className="space-y-5">
      {/* 01 Clean, De-duplicated Single-Layer Brand Color Hero */}
      <StageBanner brand={detail.brand}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
          <div className="aspect-square w-32 shrink-0 overflow-hidden rounded-[16px] bg-white/15 shadow-[0_14px_28px_-12px_rgba(0,0,0,0.34)] sm:w-44">
            <CoverImage
              slug={detail.slug}
              title={detail.title}
              coverUrl={detail.coverImageUrl}
              coverUrlResolver={coverUrlResolver}
              brand={detail.brand}
            />
          </div>

          <div className="min-w-0 flex-1 space-y-2.5 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span style={bannerPillStyle} className="inline-flex items-center rounded-full px-3 py-1 font-extrabold">
                {detail.brandLabel}
              </span>
              <span style={bannerPillStyle} className="font-mono-data inline-flex items-center rounded-full px-2.5 py-1 font-bold">
                {detail.mediaType}
              </span>
              {ext.renderHeaderBadges?.(detail)}
            </div>

            <h2 className="font-display text-xl leading-snug font-black tracking-tight sm:text-[26px]">
              {detail.title}
            </h2>

            {heroQuickMeta && (
              <p className="font-mono-data text-xs font-semibold opacity-88 sm:text-[13px]">{heroQuickMeta}</p>
            )}

            {(!hideExternalLinks && links.length > 0) || edit || ext.renderHeaderActions ? (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-bold">
                {!hideExternalLinks &&
                  links.map((url, i) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      style={bannerPillStyle}
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 transition hover:brightness-95"
                    >
                      <ExternalLink size={13} />
                      <span>官方页面 {links.length > 1 && i + 1}</span>
                    </a>
                  ))}
                {edit && (
                  <a
                    href={edit}
                    target="_blank"
                    rel="noreferrer"
                    style={bannerPillStyle}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 transition hover:brightness-95"
                  >
                    <Pencil size={13} />
                    <span>纠错 / Edit CSV</span>
                  </a>
                )}
                {ext.renderHeaderActions?.(detail)}
              </div>
            ) : null}
          </div>
        </div>
      </StageBanner>

      {ext.renderExtraSections?.(detail)}

      {/* 02 Asymmetric 2-Column Stage Layout (Zero Nesting: Tracklist primary left, Sticky Specs+Credits right) */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main Column: Tracklist immediately above the fold */}
        <SurfacePanel className="order-2 lg:order-1">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3">
            <h3 className="font-display text-lg font-black tracking-tight text-[#1b2130]">
              收录曲目 ·{" "}
              <span className="font-mono-data">
                {visible.length === tracks.length ? tracks.length : `${visible.length} / ${tracks.length}`}
              </span>
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {hasRaw && (
                <FilterSwitchPill brand={detail.brand} compact checked={showRaw} onChange={setShowRaw}>
                  官网原始文本
                </FilterSwitchPill>
              )}
              <FilterSwitchPill brand={detail.brand} compact checked={showOptional} onChange={setShowOptional}>
                含 Off Vocal / Drama
              </FilterSwitchPill>
            </div>
          </div>

          <div className="divide-y divide-[#e6ecf6]">
            {visible.map(track => {
              const songHref = track.songId ? navigation?.getSongHref?.(track.songId) : undefined
              const isSecondary = track.isOffVocal || track.isDrama || track.isOptional
              const trackCreditList = creditRows([track], undefined, true).filter(Boolean)
              return (
                <div key={track.id} className="flex items-start gap-3 py-3.5 first:pt-2 last:pb-1 sm:gap-3.5">
                  <div
                    style={
                      isSecondary
                        ? { backgroundColor: "#eef2f9", color: "#55607a" }
                        : { backgroundColor: p.solid, color: p.onSolid }
                    }
                    className="font-mono-data flex size-9 shrink-0 flex-col items-center justify-center rounded-[10px] text-center leading-none"
                  >
                    {track.disc > 1 && <span className="text-[9px] font-bold opacity-80">D{track.disc}</span>}
                    <span className="text-xs font-extrabold">{String(track.number ?? "—").padStart(2, "0")}</span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                        {songHref ? (
                          <a
                            href={songHref}
                            onClick={e => navigation?.onNavigate?.(songHref, e)}
                            className={`font-display text-[15px] font-extrabold tracking-tight hover:underline ${
                              isSecondary ? "text-[#55607a]" : "text-[#1b2130]"
                            }`}
                          >
                            {track.title}
                          </a>
                        ) : (
                          <strong
                            className={`font-display text-[15px] font-extrabold tracking-tight ${
                              isSecondary ? "text-[#55607a]" : "text-[#1b2130]"
                            }`}
                          >
                            {track.title}
                          </strong>
                        )}
                        {track.isOffVocal && (
                          <small className="rounded-full bg-[#eef2f9] px-2 py-0.5 text-[11px] font-bold text-[#55607a]">
                            Off Vocal
                          </small>
                        )}
                        {track.isDrama && (
                          <small className="rounded-full bg-[#fef9e3] px-2 py-0.5 text-[11px] font-bold text-[#785100]">
                            Drama
                          </small>
                        )}
                        {ext.renderTrackStatus?.(track, detail)}
                      </div>
                      {ext.renderTrackActions?.(track, detail)}
                    </div>

                    {trackCreditList.length > 0 && (
                      <div className="mt-2 space-y-1.5">{trackCreditList}</div>
                    )}

                    <TrackVariantsPanel
                      key={track.songId ?? track.id}
                      track={track}
                      brand={detail.brand}
                      songSummary={track.songId ? songSummaries?.get(track.songId) : undefined}
                      navigation={navigation}
                      loadSongDetail={loadSongDetail}
                    />

                    {showRaw && trackRaw.get(track)}
                    {ext.renderTrackExtras?.(track, detail)}
                  </div>
                </div>
              )
            })}
          </div>
        </SurfacePanel>

        {/* Right Sticky Rail: Structured Release Specs + Aggregated Credits */}
        <SurfacePanel className="order-1 space-y-5 lg:sticky lg:top-[84px] lg:order-2">
          <div>
            <h3 className="font-display text-sm font-black tracking-tight text-[#1b2130]">发行规格</h3>
            <dl className="mt-2.5 divide-y divide-[#e6ecf6] text-xs">
              {specs.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <dt className="shrink-0 font-semibold text-[#7a86a1]">{label}</dt>
                  <dd className="font-mono-data text-right font-bold text-[#1b2130]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {(releaseCreditRows.length > 0 || (showRaw && releaseRaw)) && (
            <div className="border-t border-[#e6ecf6] pt-4">
              <h3 className="font-display text-sm font-black tracking-tight text-[#1b2130]">演唱与制作</h3>
              {releaseCreditRows}
              {showRaw && releaseRaw}
            </div>
          )}
        </SurfacePanel>
      </div>
    </article>
  )
}
