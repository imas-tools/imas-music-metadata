'use client'

import { useState, type ReactNode } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { AGENCY_META, BRAND_META, VARIANT_KIND_ORDER, normText, type PersonDetail, type PersonReleaseOnlyCredit, type PersonTrackCredit } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { IdolAvatar, resolvePersonAvatar } from "./IdolAvatar"
import { labels, PeopleFilters, personHref, roles, RoleTabs, type BrandFilter, type RoleFilter } from "./PeopleControls"
import { agencyBrandTheme, brandCssVars, getBrandPalette, type BrandThemeKey } from "./brand-theme"
import type { AvatarResolver, CoverUrlResolver, NavigationAdapter } from "./types"
import { ActionButton, EmptyState, FilterSwitchPill, SegmentedControl, StageBanner, SurfacePanel } from "./ui/primitives"

export interface PersonDetailViewProps {
  detail: PersonDetail
  renderHeaderActions?: (detail: PersonDetail) => ReactNode
  renderSongAction?: (title: string) => ReactNode
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  avatarResolver?: AvatarResolver
  releaseCovers?: Record<string, string>
  knownPeople?: ReadonlySet<string>
  initialRole?: RoleFilter
}

type Track = PersonTrackCredit
type Credit = Track | PersonReleaseOnlyCredit

const microTag = "font-mono-data inline-flex items-center rounded-[6px] bg-[#eef2f9] px-1.5 py-0.5 text-[10.5px] font-bold text-[#55607a]"

function roleSummaryText(items: Track[]): string {
  const characters = [...new Set(items.flatMap(t => t.characters))]
  return roles
    .filter(role => items.some(t => t.roles.includes(role)))
    .map(role =>
      role === "performer" && characters.length > 0 ? `${labels[role]} (${characters.join("、")})` : labels[role],
    )
    .join(" · ")
}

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
      (titleRank(a) - titleRank(b) || a.title.length - b.title.length) <= 0 ? a : b,
    )
    const songId = items.find(t => t.songId)?.songId
    const title = representative.songTitle || representative.title

    const sortedItems = [...items].sort(
      (a, b) =>
        variantRank(a) - variantRank(b) ||
        (a.releaseDate || "9999").localeCompare(b.releaseDate || "9999") ||
        (a.variantLabel || "").localeCompare(b.variantLabel || "", "ja") ||
        a.releaseSlug.localeCompare(b.releaseSlug),
    )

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

    const releaseGroups = [...byRelease.values()].sort(
      (a, b) =>
        Number(b.hasOriginal) - Number(a.hasOriginal) ||
        (a.releaseDate || "9999").localeCompare(b.releaseDate || "9999") ||
        a.releaseSlug.localeCompare(b.releaseSlug),
    )

    const otherVariants = [...allVariantMap.values()].filter(v => !v.isOriginal && v.label).map(v => v.label)
    const dates = items.map(t => t.releaseDate).filter(Boolean).sort()
    const date = dates[0] || ""
    return {
      key,
      songId,
      items,
      releaseGroups,
      variantCount: allVariantMap.size,
      otherVariants,
      title,
      date,
    }
  }).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "ja"))
}

function TrackHeading({
  title,
  songId,
  items,
  navigation,
}: {
  title: string
  songId?: string
  items: Track[]
  navigation?: NavigationAdapter
}) {
  const songHref = songId ? navigation?.getSongHref?.(songId) : undefined
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {songHref ? (
        <a
          href={songHref}
          className="font-display text-[14.5px] leading-snug font-extrabold tracking-tight text-[#1b2130] hover:underline sm:text-[15px]"
          onClick={e => navigation?.onNavigate?.(songHref, e)}
        >
          {title}
        </a>
      ) : (
        <strong className="font-display text-[14.5px] leading-snug font-extrabold tracking-tight text-[#1b2130] sm:text-[15px]">
          {title}
        </strong>
      )}
      {items.every(t => t.isOffVocal) && <span className={microTag}>Off Vocal</span>}
      {items.some(t => t.isDrama) && <span className={microTag}>Drama</span>}
    </div>
  )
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

function Song({
  song,
  brand,
  navigation,
  action,
}: {
  song: ReturnType<typeof groupSongs>[number]
  brand: BrandThemeKey
  navigation: NavigationAdapter
  action?: ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  const { title, songId, items, releaseGroups, variantCount, otherVariants, date } = song
  const songHref = songId ? navigation.getSongHref?.(songId) : undefined
  const primary = releaseGroups[0]
  const primaryHref = navigation.getReleaseHref(primary.releaseSlug)
  const singleNonOriginalLabel =
    releaseGroups.length === 1 && primary.variants.length === 1 && !primary.hasOriginal
      ? primary.variants[0].label
      : null
  const hasDetails = releaseGroups.length > 1 || variantCount > 1
  const p = getBrandPalette(brand)
  const roleText = roleSummaryText(items)

  return (
    <li className="px-3.5 py-3 sm:px-5 sm:py-3.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <TrackHeading title={title} songId={songId} items={items} navigation={navigation} />
            {date && (
              <time className="font-mono-data shrink-0 text-[11px] font-bold text-[#7a86a1] sm:text-xs">
                {formatJpDate(date)}
              </time>
            )}
          </div>

          {roleText && <p className="text-xs font-semibold text-[#7a86a1]">{roleText}</p>}

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#55607a] sm:text-[13px]">
            <BrandBadge brand={primary.brand} label={BRAND_META[primary.brand].shortLabel} variant="inline" />
            <span className="text-[#d7dfee]" aria-hidden="true">
              ·
            </span>
            <a
              href={primaryHref}
              className="font-semibold text-[#55607a] hover:text-[#1b2130] hover:underline"
              onClick={e => navigation.onNavigate?.(primaryHref, e)}
            >
              {primary.releaseTitle}
            </a>
            {singleNonOriginalLabel && (
              <>
                <span className="text-[#d7dfee]" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs font-medium text-[#7a86a1]">{singleNonOriginalLabel}</span>
              </>
            )}
            {hasDetails && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(v => !v)}
                style={{ color: p.onTint }}
                className="inline-flex items-center gap-0.5 text-xs font-extrabold transition hover:underline"
              >
                <span>{detailSummaryLabel(releaseGroups.length, variantCount, otherVariants, primary.hasOriginal)}</span>
                {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            )}
          </div>

          {expanded && hasDetails && (
            <div style={{ borderLeftColor: p.solid }} className="mt-2.5 space-y-2 border-l-2 pl-3 text-xs sm:border-l-[3px] sm:pl-3.5">
              <ul className="space-y-2">
                {releaseGroups.map(rg => {
                  const href = navigation.getReleaseHref(rg.releaseSlug)
                  const showVariants = rg.variants.length > 1 || (rg.variants.length === 1 && !rg.hasOriginal)
                  const rp = getBrandPalette(rg.brand)
                  return (
                    <li key={rg.releaseSlug} className="space-y-0.5">
                      <a
                        href={href}
                        style={{ color: rp.onTint }}
                        className="block leading-snug font-semibold hover:underline"
                        onClick={e => navigation.onNavigate?.(href, e)}
                      >
                        {rg.releaseTitle}
                      </a>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#7a86a1]">
                        <BrandBadge brand={rg.brand} label={BRAND_META[rg.brand].shortLabel} variant="inline" />
                        {rg.releaseDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <time className="font-mono-data">{formatJpDate(rg.releaseDate)}</time>
                          </>
                        )}
                        {showVariants && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#55607a]">
                              {rg.variants.map(v => v.label).join(" / ")}
                            </span>
                          </>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
              {songHref && (
                <div className="pt-0.5">
                  <a
                    href={songHref}
                    style={{ color: p.onTint }}
                    className="font-bold hover:underline"
                    onClick={e => navigation.onNavigate?.(songHref, e)}
                  >
                    查看曲目全站版本与制作 →
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
        {action}
      </div>
    </li>
  )
}

export function PersonDetailView({
  detail,
  renderHeaderActions,
  renderSongAction,
  navigation,
  coverUrlResolver,
  avatarResolver,
  releaseCovers,
  knownPeople,
  initialRole = "all",
}: PersonDetailViewProps) {
  const [role, setRole] = useState(initialRole)
  const [brand, setBrand] = useState<BrandFilter>("all")
  const [q, setQ] = useState("")
  const [optional, setOptional] = useState(false)
  const [grouped, setGrouped] = useState(true)

  const defaultTheme: BrandThemeKey = detail.primaryAgency
    ? agencyBrandTheme(detail.primaryAgency)
    : detail.brands[0] ?? "all"
  const primaryBrand: BrandThemeKey = brand !== "all" ? brand : defaultTheme
  const p = getBrandPalette(primaryBrand)
  const heroAvatar = resolvePersonAvatar(avatarResolver, detail.name, detail.characters, primaryBrand)

  const query = normText(q)
  function matches(c: Credit) {
    return (
      (brand === "all" || brand === c.brand) &&
      (!query ||
        [c.releaseTitle, c.series, "title" in c ? c.title : "", ...c.characters].some(s =>
          normText(s).includes(query),
        ))
    )
  }

  const visible = detail.tracks.filter(t => (optional || !t.isOptional) && matches(t))
  const albums = detail.releaseOnly.filter(matches)
  const uniqueWorkCount = (list: Track[]) => new Set(list.map(workKeyOf)).size
  const counts: Partial<Record<RoleFilter, number>> = { all: uniqueWorkCount(visible) + albums.length }
  for (const r of roles) {
    if (detail.roles[r] || ((r === "artist" || r === "performer") && detail.releaseOnlyRoles?.[r])) {
      counts[r] =
        uniqueWorkCount(visible.filter(c => c.roles.includes(r))) +
        albums.filter(c => c.roles.some(value => value === r)).length
    }
  }
  const inRole = (c: Credit) => role === "all" || c.roles.some(value => value === role)
  const tracks = visible.filter(inRole)
  const releaseOnly = albums.filter(inRole)
  const songs = grouped ? groupSongs(tracks) : []

  function row(c: Credit) {
    const releaseHref = navigation.getReleaseHref(c.releaseSlug)
    const rp = getBrandPalette(c.brand)
    const isTrack = "title" in c
    const roleText = isTrack
      ? roleSummaryText([c])
      : c.roles.map(r => (r === "artist" ? "歌手" : "声优")).join(" · ")

    return (
      <li
        key={isTrack ? c.id : c.releaseSlug}
        className="flex items-start gap-3 px-3.5 py-3 sm:gap-3.5 sm:px-5 sm:py-3.5"
      >
        <a
          href={releaseHref}
          onClick={e => navigation.onNavigate?.(releaseHref, e)}
          className="size-12 shrink-0 overflow-hidden rounded-[8px] bg-[#eef2f9] sm:size-14 sm:rounded-[10px]"
        >
          <CoverImage
            slug={c.releaseSlug}
            title={c.releaseTitle}
            coverUrl={releaseCovers?.[c.releaseSlug] ?? ""}
            coverUrlResolver={coverUrlResolver}
            brand={c.brand}
          />
        </a>
        <div className="min-w-0 flex-1 space-y-1">
          {isTrack ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <TrackHeading title={c.title} songId={c.songId} items={[c]} navigation={navigation} />
                </div>
                {renderSongAction?.(c.title)}
              </div>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#7a86a1]">
                <BrandBadge brand={c.brand} label={BRAND_META[c.brand].shortLabel} variant="inline" />
                {c.releaseDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <time className="font-mono-data">{formatJpDate(c.releaseDate)}</time>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-data">
                  D{c.disc}-{String(c.number ?? "—").padStart(2, "0")}
                </span>
                {roleText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#55607a]">{roleText}</span>
                  </>
                )}
              </div>
              <a
                href={releaseHref}
                style={{ color: rp.onTint }}
                className="block text-xs leading-snug font-semibold hover:underline sm:text-[13px]"
                onClick={e => navigation.onNavigate?.(releaseHref, e)}
              >
                {c.releaseTitle}
              </a>
            </>
          ) : (
            <>
              <a
                href={releaseHref}
                className="font-display block text-[14.5px] leading-snug font-extrabold tracking-tight text-[#1b2130] hover:underline sm:text-[15px]"
                onClick={e => navigation.onNavigate?.(releaseHref, e)}
              >
                {c.releaseTitle}
              </a>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#7a86a1]">
                <BrandBadge brand={c.brand} label={BRAND_META[c.brand].shortLabel} variant="inline" />
                {c.releaseDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <time className="font-mono-data">{formatJpDate(c.releaseDate)}</time>
                  </>
                )}
                {roleText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#55607a]">{roleText}</span>
                  </>
                )}
                {(c.characters.length > 0 || c.series) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{[c.characters.join("、"), c.series].filter(Boolean).join(" · ")}</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </li>
    )
  }

  return (
    <article data-brand={primaryBrand} style={brandCssVars(primaryBrand)} className="space-y-4 sm:space-y-5">
      <StageBanner brand={primaryBrand}>
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              {heroAvatar && (
                <IdolAvatar
                  name={heroAvatar.label}
                  sprite={heroAvatar.sprite}
                  brand={primaryBrand}
                  size="lg"
                  onBanner
                />
              )}
              <div className="min-w-0 space-y-1">
                {detail.agencies && detail.agencies.length > 0 ? (
                  <p className="text-xs font-extrabold tracking-wide opacity-85">
                    {detail.agencies.map(a => AGENCY_META[a].label).join(" · ")}
                  </p>
                ) : (
                  detail.brands.length > 0 && (
                    <p className="text-xs font-extrabold tracking-wide opacity-85">
                      {detail.brands.map(b => BRAND_META[b].label).join(" · ")}
                    </p>
                  )
                )}
                <h2 className="font-display text-xl leading-snug font-black tracking-tight sm:text-3xl">
                  {detail.name}
                </h2>
              </div>
            </div>
            {renderHeaderActions?.(detail)}
          </div>

          {detail.characters && (
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span className="opacity-80">配音角色</span>
              {detail.characters.map(name => {
                const href = personHref(navigation, name)
                const charSprite = avatarResolver?.(name)
                const pillCls = charSprite
                  ? "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-3 pl-1 font-bold"
                  : "inline-flex items-center rounded-full px-3 py-0.5 font-bold"
                const content = (
                  <>
                    {charSprite && <IdolAvatar name={name} sprite={charSprite} brand={primaryBrand} size="sm" onBanner />}
                    <span>{name}</span>
                  </>
                )
                return knownPeople?.has(name) ? (
                  <a
                    key={name}
                    href={href}
                    style={{ backgroundColor: p.deco }}
                    className={`${pillCls} hover:underline`}
                    onClick={e => navigation.onNavigate?.(href, e)}
                  >
                    {content}
                  </a>
                ) : (
                  <span key={name} style={{ backgroundColor: p.deco }} className={pillCls}>
                    {content}
                  </span>
                )
              })}
            </div>
          )}
        </div>
      </StageBanner>

      <RoleTabs brand={primaryBrand} value={role} counts={counts} onChange={setRole} />

      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-display text-base font-black tracking-tight text-[#1b2130] sm:text-lg">
            {grouped ? "曲目" : "音轨"} ·{" "}
            <span className="font-mono-data">{grouped ? songs.length : tracks.length}</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSwitchPill brand={primaryBrand} compact checked={optional} onChange={setOptional}>
              含 Off Vocal / Drama
            </FilterSwitchPill>
            <SegmentedControl
              brand={primaryBrand}
              value={grouped ? "grouped" : "flat"}
              onChange={v => setGrouped(v === "grouped")}
              options={[
                { value: "grouped", label: "按曲目聚合" },
                { value: "flat", label: "按时间平铺" },
              ]}
            />
          </div>
        </div>

        <PeopleFilters
          brands={detail.brands}
          brand={brand}
          onBrand={setBrand}
          q={q}
          onSearch={setQ}
          placeholder={detail.tracks.length > 10 ? "搜索曲目、发行、系列或角色" : undefined}
        />

        {!tracks.length ? (
          <EmptyState
            title="当前筛选下没有曲目"
            action={
              role !== "all" || brand !== "all" || q.trim() !== "" || !optional ? (
                <ActionButton
                  variant="primary"
                  brand={primaryBrand}
                  onClick={() => {
                    setRole("all")
                    setBrand("all")
                    setQ("")
                    setOptional(true)
                  }}
                >
                  重置筛选
                </ActionButton>
              ) : undefined
            }
          />
        ) : (
          <SurfacePanel padding="none" className="overflow-hidden">
            <ul className="divide-y divide-[#e6ecf6]">
              {grouped
                ? songs.map(song => (
                    <Song
                      key={song.key}
                      song={song}
                      brand={primaryBrand}
                      navigation={navigation}
                      action={renderSongAction?.(song.title)}
                    />
                  ))
                : tracks.map(row)}
            </ul>
          </SurfacePanel>
        )}
      </section>

      {releaseOnly.length > 0 && (
        <SurfacePanel padding="none" className="overflow-hidden">
          <div className="border-b border-[#e6ecf6] px-3.5 py-3 sm:px-5 sm:py-3.5">
            <h3 className="font-display text-base font-black tracking-tight text-[#1b2130] sm:text-lg">
              其他参与发行 · <span className="font-mono-data">{releaseOnly.length}</span>
            </h3>
          </div>
          <ul className="divide-y divide-[#e6ecf6]">
            {releaseOnly.map(row)}
          </ul>
        </SurfacePanel>
      )}
    </article>
  )
}
