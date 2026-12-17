'use client'

import { useState, type ReactNode } from "react"
import { ChevronDown, ChevronUp } from "lucide-react"
import { BRAND_META, VARIANT_KIND_ORDER, normText, type PersonDetail, type PersonReleaseOnlyCredit, type PersonTrackCredit } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { IdolAvatar, resolvePersonAvatar } from "./IdolAvatar"
import { labels, PeopleFilters, personHref, roles, RoleTabs, type BrandFilter, type RoleFilter } from "./PeopleControls"
import { brandCssVars, getBrandPalette, type BrandThemeKey } from "./brand-theme"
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

const roleTag = "inline-flex items-center rounded-full bg-[#eef2f9] px-2 py-0.5 text-[11px] font-bold text-[#55607a]"
const variantTag = "inline-flex items-center rounded-full border border-[#d7dfee] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#55607a]"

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
  const characters = [...new Set(items.flatMap(t => t.characters))]
  const songHref = songId ? navigation?.getSongHref?.(songId) : undefined
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {songHref ? (
        <a
          href={songHref}
          className="font-display text-[15px] font-extrabold tracking-tight text-[#1b2130] hover:underline"
          onClick={e => navigation?.onNavigate?.(songHref, e)}
        >
          {title}
        </a>
      ) : (
        <strong className="font-display text-[15px] font-extrabold tracking-tight text-[#1b2130]">{title}</strong>
      )}
      {items.every(t => t.isOffVocal) && <span className={roleTag}>Off Vocal</span>}
      {items.some(t => t.isDrama) && <span className={roleTag}>Drama</span>}
      {roles.map(
        role =>
          items.some(t => t.roles.includes(role)) && (
            <span key={role} className={roleTag}>
              {labels[role]}
              {role === "performer" && characters.length > 0 && " · " + characters.join("、")}
            </span>
          ),
      )}
    </div>
  )
}

function ReleaseLink({ credit, navigation }: { credit: Credit; navigation: NavigationAdapter }) {
  const href = navigation.getReleaseHref(credit.releaseSlug)
  const p = getBrandPalette(credit.brand)
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      <BrandBadge brand={credit.brand} label={BRAND_META[credit.brand].shortLabel} />
      <time className="font-mono-data text-xs text-[#7a86a1]">{formatJpDate(credit.releaseDate)}</time>
      <a
        href={href}
        style={{ color: p.onTint }}
        className="font-semibold hover:underline"
        onClick={e => navigation.onNavigate?.(href, e)}
      >
        {credit.releaseTitle}
      </a>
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

  return (
    <li className="py-3.5 first:pt-1 last:pb-1 sm:py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <TrackHeading title={title} songId={songId} items={items} navigation={navigation} />
            {date && <time className="font-mono-data shrink-0 text-xs font-bold text-[#7a86a1]">{formatJpDate(date)}</time>}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
            <BrandBadge brand={primary.brand} label={BRAND_META[primary.brand].shortLabel} />
            <a
              href={primaryHref}
              className="font-semibold text-[#55607a] hover:text-[#1b2130] hover:underline"
              onClick={e => navigation.onNavigate?.(primaryHref, e)}
            >
              {primary.releaseTitle}
            </a>
            {singleNonOriginalLabel && <span className={variantTag}>{singleNonOriginalLabel}</span>}
            {hasDetails && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded(v => !v)}
                style={{ backgroundColor: p.tint, color: p.onTint }}
                className="inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold transition hover:brightness-95"
              >
                <span>{detailSummaryLabel(releaseGroups.length, variantCount, otherVariants, primary.hasOriginal)}</span>
                {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            )}
          </div>

          {expanded && hasDetails && (
            <div style={{ borderLeftColor: p.solid }} className="mt-2.5 space-y-2.5 border-l-[3px] pl-3.5 text-xs">
              <ul className="space-y-2">
                {releaseGroups.map(rg => {
                  const href = navigation.getReleaseHref(rg.releaseSlug)
                  const showChips = rg.variants.length > 1 || (rg.variants.length === 1 && !rg.hasOriginal)
                  const rp = getBrandPalette(rg.brand)
                  return (
                    <li key={rg.releaseSlug} className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <BrandBadge brand={rg.brand} label={BRAND_META[rg.brand].shortLabel} />
                        <time className="font-mono-data text-[#7a86a1]">{formatJpDate(rg.releaseDate)}</time>
                        <a
                          href={href}
                          style={{ color: rp.onTint }}
                          className="font-semibold hover:underline"
                          onClick={e => navigation.onNavigate?.(href, e)}
                        >
                          {rg.releaseTitle}
                        </a>
                      </div>
                      {showChips && (
                        <div className="flex flex-wrap gap-1 pl-1">
                          {rg.variants.map(v => (
                            <span key={v.key} className={variantTag}>
                              {v.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
              {songHref && (
                <div>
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

  const primaryBrand: BrandThemeKey = brand !== "all" ? brand : detail.brands[0] ?? "all"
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
    return (
      <li key={"id" in c ? c.id : c.releaseSlug} className="flex items-center gap-3.5 py-3.5 first:pt-1 last:pb-1">
        <div className="size-14 shrink-0 overflow-hidden rounded-[12px] bg-[#eef2f9] sm:size-16">
          <CoverImage
            slug={c.releaseSlug}
            title={c.releaseTitle}
            coverUrl={releaseCovers?.[c.releaseSlug] ?? ""}
            coverUrlResolver={coverUrlResolver}
            brand={c.brand}
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          {"title" in c ? (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <TrackHeading
                  title={`D${c.disc} · ${c.number ?? "—"}　${c.title}`}
                  songId={c.songId}
                  items={[c]}
                  navigation={navigation}
                />
              </div>
              {renderSongAction?.(c.title)}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#55607a]">
              {c.roles.map(r => (
                <span key={r} className={roleTag}>
                  {r === "artist" ? "歌手" : "声优"}
                </span>
              ))}
              <span>
                {c.characters.join("、")} {c.series}
              </span>
            </div>
          )}
          <ReleaseLink credit={c} navigation={navigation} />
        </div>
      </li>
    )
  }

  return (
    <article data-brand={primaryBrand} style={brandCssVars(primaryBrand)} className="space-y-5 sm:space-y-6">
      <StageBanner brand={primaryBrand}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-4">
              {heroAvatar && (
                <IdolAvatar
                  name={heroAvatar.label}
                  sprite={heroAvatar.sprite}
                  brand={primaryBrand}
                  size="lg"
                  onBanner
                />
              )}
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap gap-2 text-xs">
                  {detail.brands.map(b => (
                    <span
                      key={b}
                      style={{ backgroundColor: p.deco }}
                      className="inline-flex items-center rounded-full px-3 py-1 font-extrabold"
                    >
                      {BRAND_META[b].label}
                    </span>
                  ))}
                </div>
                <h2 className="font-display text-2xl font-black tracking-tight sm:text-3xl">{detail.name}</h2>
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

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg font-black tracking-tight text-[#1b2130]">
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
          <SurfacePanel>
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
        <SurfacePanel className="space-y-3">
          <h3 className="font-display text-lg font-black tracking-tight text-[#1b2130]">
            其他参与发行 · <span className="font-mono-data">{releaseOnly.length}</span>
          </h3>
          <ul className="grid gap-x-6 divide-y divide-[#e6ecf6] md:grid-cols-2 md:divide-y-0">
            {releaseOnly.map(row)}
          </ul>
        </SurfacePanel>
      )}
    </article>
  )
}
