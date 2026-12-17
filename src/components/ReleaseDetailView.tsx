'use client'

import { useState } from "react"
import { ChevronDown, ChevronUp, ExternalLink, Layers, Pencil } from "lucide-react"
import { BRAND_META, releaseBrands, VARIANT_KIND_LABEL, type OfficialReleaseDetail, type OfficialTrack, type SongDetail, type SongSummary } from "../core"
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
  navigation,
  loading,
  error,
  songDetail,
  showOffVocal,
  onShowOffVocalChange,
  onRetry,
}: {
  track: OfficialTrack
  brand: OfficialReleaseDetail["brand"]
  navigation?: Pick<NavigationAdapter, "getSongHref" | "getReleaseHref" | "onNavigate">
  loading: boolean
  error: string | null
  songDetail: SongDetail | null
  showOffVocal: boolean
  onShowOffVocalChange: (next: boolean) => void
  onRetry: () => void
}) {
  const songHref = track.songId ? navigation?.getSongHref?.(track.songId) : undefined
  const p = getBrandPalette(brand)

  const visibleVariants = songDetail
    ? songDetail.variants.filter(v => showOffVocal || !v.isOptional)
    : []
  const hiddenOptionalCount = songDetail
    ? songDetail.variants.filter(v => v.isOptional).length
    : 0

  return (
    <div
      style={{ borderLeftColor: p.solid }}
      className="mt-2.5 space-y-2.5 border-l-2 pl-3 text-xs sm:ml-[50px] sm:border-l-[3px] sm:pl-3.5"
    >
      {loading && <p className="text-[#55607a]">载入中…</p>}
      {!loading && error && (
        <div className="flex items-center gap-2 font-semibold text-[#d92d50]">
          <span>{error}</span>
          <button type="button" className="underline" onClick={onRetry}>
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
                  onChange={onShowOffVocalChange}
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
          <ul className="divide-y divide-[#eef2f9]">
            {visibleVariants.map(v => {
              const vHeading = v.label || VARIANT_KIND_LABEL[v.kind]
              const vKind = VARIANT_KIND_LABEL[v.kind]
              return (
                <li key={v.key} className="space-y-1.5 py-2 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-bold text-[#1b2130]">{vHeading}</span>
                    {v.kind !== "original" && vHeading !== vKind && (
                      <span className="font-mono-data text-[11px] font-semibold text-[#7a86a1]">{vKind}</span>
                    )}
                    {v.artists.length > 0 && v.artists.length <= 4 && (
                      <span className="text-[#55607a]">· {v.artists.join("、")}</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {v.tracks.map(t => {
                      const isCurrent = t.id === track.id
                      const href = navigation?.getReleaseHref(t.releaseSlug)
                      const sameReleaseCount = v.tracks.filter(x => x.releaseSlug === t.releaseSlug).length
                      return (
                        <div key={t.id} className="space-y-0.5">
                          <div className="leading-snug">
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
                              <span className="font-medium text-[#1b2130]">{t.releaseTitle}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#7a86a1]">
                            <BrandBadge brand={t.brand} label={BRAND_META[t.brand].shortLabel} variant="inline" />
                            {t.releaseDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <time className="font-mono-data">{formatJpDate(t.releaseDate)}</time>
                              </>
                            )}
                            {sameReleaseCount > 1 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-data font-semibold text-[#55607a]">
                                  D{t.disc}-{String(t.number ?? "—").padStart(2, "0")}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

function ReleaseTrackRow<D extends OfficialReleaseDetail, T extends OfficialTrack>({
  track,
  detail,
  brand,
  songSummary,
  navigation,
  loadSongDetail,
  creditList,
  rawNode,
  ext,
}: {
  track: T
  detail: D
  brand: OfficialReleaseDetail["brand"]
  songSummary?: SongSummary
  navigation?: Pick<NavigationAdapter, "getSongHref" | "getReleaseHref" | "onNavigate">
  loadSongDetail?: (songId: string) => Promise<SongDetail | null>
  creditList: React.ReactNode[]
  rawNode: React.ReactNode
  ext: ReleaseDetailExtensions<D, T>
}) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [songDetail, setSongDetail] = useState<SongDetail | null>(null)
  const [showOffVocal, setShowOffVocal] = useState(false)

  const p = getBrandPalette(brand)
  const songHref = track.songId ? navigation?.getSongHref?.(track.songId) : undefined
  const isSecondary = track.isOffVocal || track.isDrama || track.isOptional
  const variantCount = songSummary?.variantCount ?? 0
  const releaseCount = songSummary?.releaseCount ?? 0
  const hasVariantsDrawer = Boolean(track.songId && loadSongDetail && (releaseCount > 1 || variantCount > 1))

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

  function toggleVariants() {
    const next = !open
    setOpen(next)
    if (next && !songDetail && !loading) {
      void fetchVariants()
    }
  }

  return (
    <div className="px-3.5 py-3 sm:px-6 sm:py-3.5">
      <div className="flex items-start gap-2.5 sm:gap-3.5">
        <div
          style={
            isSecondary
              ? { backgroundColor: "#eef2f9", color: "#55607a" }
              : { backgroundColor: p.solid, color: p.onSolid }
          }
          className="font-mono-data flex size-8 shrink-0 flex-col items-center justify-center rounded-[8px] text-center leading-none sm:size-9 sm:rounded-[10px]"
        >
          {track.disc > 1 && <span className="text-[9px] font-bold opacity-80">D{track.disc}</span>}
          <span className="text-[11px] font-extrabold sm:text-xs">
            {String(track.number ?? "—").padStart(2, "0")}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 [overflow-wrap:anywhere]">
              {songHref ? (
                <a
                  href={songHref}
                  onClick={e => navigation?.onNavigate?.(songHref, e)}
                  className={`font-display text-[14.5px] leading-snug font-extrabold tracking-tight hover:underline sm:text-[15px] ${
                    isSecondary ? "text-[#55607a]" : "text-[#1b2130]"
                  }`}
                >
                  {track.title}
                </a>
              ) : (
                <strong
                  className={`font-display text-[14.5px] leading-snug font-extrabold tracking-tight sm:text-[15px] ${
                    isSecondary ? "text-[#55607a]" : "text-[#1b2130]"
                  }`}
                >
                  {track.title}
                </strong>
              )}
              {track.isOffVocal && (
                <small className="font-mono-data rounded-[6px] bg-[#eef2f9] px-1.5 py-0.5 text-[10.5px] font-bold text-[#55607a]">
                  Off Vocal
                </small>
              )}
              {track.isDrama && (
                <small className="font-mono-data rounded-[6px] bg-[#fef9e3] px-1.5 py-0.5 text-[10.5px] font-bold text-[#785100]">
                  Drama
                </small>
              )}
              {ext.renderTrackStatus?.(track, detail)}
            </div>
            {ext.renderTrackActions?.(track, detail)}
          </div>

          {creditList.length > 0 && <div className="mt-1.5 space-y-1">{creditList}</div>}

          {hasVariantsDrawer && (
            <div className="mt-2">
              <button
                type="button"
                onClick={toggleVariants}
                aria-expanded={open}
                style={{ color: p.onTint }}
                className="inline-flex items-center gap-1 text-xs font-bold transition hover:underline"
              >
                <Layers size={12} aria-hidden="true" />
                <span className="font-mono-data">
                  {variantCount > 1 ? `${variantCount} 个版本` : `共 ${releaseCount} 张发行`}
                </span>
                {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>
          )}

          {rawNode}
          {ext.renderTrackExtras?.(track, detail)}
        </div>
      </div>

      {open && hasVariantsDrawer && (
        <TrackVariantsPanel
          track={track}
          brand={brand}
          navigation={navigation}
          loading={loading}
          error={error}
          songDetail={songDetail}
          showOffVocal={showOffVocal}
          onShowOffVocalChange={setShowOffVocal}
          onRetry={() => void fetchVariants()}
        />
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
          <div key={field} className={compact ? "flex items-baseline gap-2" : "mt-2.5 flex items-baseline gap-2"}>
            <span className="font-mono-data w-7 shrink-0 text-[11px] font-bold text-[#7a86a1]">
              {roles[field]}
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 [overflow-wrap:anywhere]">
              {Array.from(names, name => {
                const sprite =
                  field === "artists" || field === "performers" ? avatarResolver?.(name) : null
                const leading = sprite ? (
                  <IdolAvatar name={name} sprite={sprite} brand={detail.brand} size="xs" />
                ) : undefined
                return uncurated.has(name) ? (
                  <CreditChip key={name} leading={leading} variant="inline" muted>
                    {name}
                  </CreditChip>
                ) : onSelectCreator ? (
                  <CreditChip
                    key={name}
                    leading={leading}
                    brand={detail.brand}
                    variant="inline"
                    onClick={() => onSelectCreator(field === "performers" ? name.replace(/\s+\([^()]*\)$/, "") : name)}
                  >
                    {name}
                  </CreditChip>
                ) : (
                  <CreditChip key={name} leading={leading} brand={detail.brand} variant="inline">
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

  const hasHeroActions = (!hideExternalLinks && links.length > 0) || Boolean(edit) || Boolean(ext.renderHeaderActions)
  const heroActions = hasHeroActions ? (
    <>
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
    </>
  ) : null

  return (
    <article data-brand={detail.brand} style={brandCssVars(detail.brand)} className="space-y-4 sm:space-y-5">
      {/* 01 Clean, De-duplicated Single-Layer Brand Color Hero */}
      <StageBanner brand={detail.brand}>
        <div className="space-y-3">
          <div className="flex items-start gap-3.5 sm:items-center sm:gap-6">
            <div className="aspect-square w-24 shrink-0 overflow-hidden rounded-[12px] bg-white/15 shadow-[0_12px_24px_-12px_rgba(27,33,48,0.34)] sm:w-44 sm:rounded-[16px]">
              <CoverImage
                slug={detail.slug}
                title={detail.title}
                coverUrl={detail.coverImageUrl}
                coverUrlResolver={coverUrlResolver}
                brand={detail.brand}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2.5 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-extrabold tracking-wide opacity-90">
                  {releaseBrands(detail).length > 1
                    ? releaseBrands(detail)
                        .map(b => BRAND_META[b].shortLabel)
                        .join(" / ")
                    : detail.brandLabel}
                </span>
                <span className="opacity-55" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono-data font-bold opacity-85">{detail.mediaType}</span>
                {ext.renderHeaderBadges?.(detail)}
              </div>

              <h2 className="font-display text-lg leading-snug font-black tracking-tight sm:text-[26px]">
                {detail.title}
              </h2>

              {heroQuickMeta && (
                <p className="font-mono-data text-[11.5px] font-semibold opacity-88 sm:text-[13px]">
                  {heroQuickMeta}
                </p>
              )}

              {heroActions && (
                <div className="hidden flex-wrap items-center gap-2 pt-1 text-xs font-bold sm:flex">
                  {heroActions}
                </div>
              )}
            </div>
          </div>

          {heroActions && (
            <div className="flex flex-wrap items-center gap-2 border-t border-current/12 pt-2.5 text-xs font-bold sm:hidden">
              {heroActions}
            </div>
          )}
        </div>
      </StageBanner>

      {ext.renderExtraSections?.(detail)}

      {/* 02 Asymmetric 2-Column Stage Layout (Zero Nesting: Tracklist first on mobile & desktop, Sticky Specs+Credits right) */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-5">
        {/* Main Column: Tracklist immediately above the fold */}
        <SurfacePanel padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6ecf6] px-3.5 py-3 sm:px-6 sm:py-4">
            <h3 className="font-display text-base font-black tracking-tight text-[#1b2130] sm:text-lg">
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
            {visible.map(track => (
              <ReleaseTrackRow
                key={track.id}
                track={track}
                detail={detail}
                brand={detail.brand}
                songSummary={track.songId ? songSummaries?.get(track.songId) : undefined}
                navigation={navigation}
                loadSongDetail={loadSongDetail}
                creditList={creditRows([track], undefined, true).filter(Boolean)}
                rawNode={showRaw ? trackRaw.get(track) : null}
                ext={ext}
              />
            ))}
          </div>
        </SurfacePanel>

        {/* Right Sticky Rail: Structured Release Specs + Aggregated Credits */}
        <SurfacePanel padding="compact" className="space-y-4 lg:sticky lg:top-[84px]">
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
