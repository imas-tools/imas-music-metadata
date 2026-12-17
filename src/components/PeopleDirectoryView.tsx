'use client'

import { useEffect, useMemo, useState } from "react"
import {
  AGENCY_ORDER,
  BRAND_FILTER_ORDER,
  BRAND_META,
  matchesBrandFilter,
  normText,
  parseBrandFilter,
  type BrandFilterKey,
  type PeopleIndexData,
  type PersonSummary,
} from "../core"
import { AgencyBadge, BrandBadge } from "./BrandBadge"
import { IdolAvatar, resolvePersonAvatar } from "./IdolAvatar"
import {
  artistKindLabels,
  artistKinds,
  labels,
  personHref,
  roles,
  RoleTabs,
  type AgencyFilter,
  type ArtistKindFilter,
  type RoleFilter,
} from "./PeopleControls"
import { agencyBrandTheme, brandCssVars, getBrandPalette, type BrandThemeKey } from "./brand-theme"
import type { AvatarResolver, NavigationAdapter } from "./types"
import {
  ActionButton,
  AgencyPillBar,
  BrandPillBar,
  EmptyState,
  SearchInput,
  SegmentedControl,
  StageBanner,
} from "./ui/primitives"

function count(p: PersonSummary, role: RoleFilter) {
  if (role === "all") return (p.songCount ?? p.trackCount) + p.releaseOnlyCount
  const albums = role === "artist" || role === "performer" ? p.releaseOnlyRoles?.[role] : 0
  return (p.roles[role] ?? 0) + (albums ?? 0)
}

function monogramOf(name: string): string {
  const cleaned = name.trim()
  if (!cleaned) return "?"
  const first = Array.from(cleaned)[0]
  return first.toUpperCase()
}

export function PeopleDirectoryView({
  index,
  navigation,
  avatarResolver,
  onActiveBrandChange,
}: {
  index: PeopleIndexData
  navigation: NavigationAdapter
  avatarResolver?: AvatarResolver
  onActiveBrandChange?: (brand: BrandThemeKey) => void
}) {
  const get = navigation.getSearchParam
  const [role, setRole] = useState<RoleFilter>(() => roles.find(r => r === get?.("role")) ?? "all")
  const [artistKind, setArtistKind] = useState<ArtistKindFilter>(() =>
    artistKinds.find(k => k === get?.("kind")) ?? "all",
  )
  const [agency, setAgency] = useState<AgencyFilter>(() => AGENCY_ORDER.find(a => a === get?.("agency")) ?? "all")
  const [brand, setBrand] = useState<BrandFilterKey>(() => parseBrandFilter(get?.("brand")))
  const [q, setQ] = useState(() => get?.("q") ?? "")
  const [limit, setLimit] = useState(120)

  const hasAgencies = useMemo(() => index.people.some(p => p.agencies && p.agencies.length > 0), [index])
  const isCreatorRole = role === "lyricist" || role === "composer" || role === "arranger"
  const useAgencyFilter = hasAgencies && !isCreatorRole
  const activeTheme: BrandThemeKey = useAgencyFilter ? agencyBrandTheme(agency) : brand

  useEffect(() => {
    onActiveBrandChange?.(activeTheme)
  }, [activeTheme, onActiveBrandChange])

  function sync(key: string, value: string) {
    setLimit(120)
    navigation.replaceQuery?.({ [key]: !value || (key !== "q" && value === "all") ? null : value })
  }

  const hasArtistKinds = useMemo(() => index.people.some(p => p.artistKind), [index])

  const artistKindCounts = useMemo(() => {
    const counts: Record<ArtistKindFilter, number> = { all: 0, character: 0, unit: 0, person: 0 }
    for (const p of index.people) {
      if (!count(p, "artist")) continue
      if (useAgencyFilter) {
        if (agency !== "all" && !p.agencies?.includes(agency)) continue
      } else if (!matchesBrandFilter(p.brands, brand, { strictOther: false })) {
        continue
      }
      counts.all++
      if (p.artistKind) counts[p.artistKind]++
    }
    return counts
  }, [index, useAgencyFilter, agency, brand])

  const people = useMemo(() => {
    const words = q.trim().split(/\s+/).map(normText).filter(Boolean)
    return index.people
      .filter(p => {
        if (role !== "all" && !count(p, role)) return false
        if (useAgencyFilter) {
          if (agency !== "all" && !p.agencies?.includes(agency)) return false
        } else {
          if (!matchesBrandFilter(p.brands, brand, { strictOther: false })) return false
        }
        if (role === "artist" && artistKind !== "all" && p.artistKind !== artistKind) return false
        if (!words.length) return true
        const haystack = [p.name, ...(p.characters ?? [])].map(normText).join(" ")
        return words.every(word => haystack.includes(word))
      })
      .sort(
        (a, b) =>
          count(b, role) - count(a, role) ||
          count(b, "all") - count(a, "all") ||
          (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
      )
  }, [index, role, artistKind, useAgencyFilter, agency, brand, q])

  return (
    <section data-brand={activeTheme} style={brandCssVars(activeTheme)} className="space-y-3.5 sm:space-y-4">
      <StageBanner brand={activeTheme} compact>
        <SearchInput
          variant="banner"
          value={q}
          onChange={s => {
            setQ(s)
            sync("q", s)
          }}
          ariaLabel="搜索人物或配音角色"
          placeholder="搜索偶像、声优、角色或词曲编作者"
        />
      </StageBanner>

      <RoleTabs
        brand={activeTheme}
        value={role}
        counts={{ all: index.totalPeople, ...index.roleCounts }}
        onChange={r => {
          const nextIsCreator = r === "lyricist" || r === "composer" || r === "arranger"
          const patch: Record<string, string | null> = { role: r === "all" ? null : r }
          setRole(r)
          if (r !== "artist" && artistKind !== "all") {
            setArtistKind("all")
            patch.kind = null
          }
          if (hasAgencies && nextIsCreator && agency !== "all") {
            setAgency("all")
            patch.agency = null
          }
          if (hasAgencies && !nextIsCreator && brand !== "all") {
            setBrand("all")
            patch.brand = null
          }
          setLimit(120)
          navigation.replaceQuery?.(patch)
        }}
      />

      {role === "artist" && hasArtistKinds && (
        <div className="-mx-3 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
          <SegmentedControl<ArtistKindFilter>
            brand={activeTheme}
            value={artistKind}
            onChange={k => {
              setArtistKind(k)
              sync("kind", k)
            }}
            options={(["all", ...artistKinds] as const).map(k => ({
              value: k,
              ariaLabel: `演唱分类：${artistKindLabels[k]}`,
              label: (
                <>
                  <span>{artistKindLabels[k]}</span>
                  <span className="font-mono-data text-[11px] opacity-80">{artistKindCounts[k]}</span>
                </>
              ),
            }))}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {useAgencyFilter ? (
          <AgencyPillBar
            agencies={AGENCY_ORDER}
            value={agency}
            allLabel="全部事务所"
            onChange={a => {
              setAgency(a)
              sync("agency", a)
            }}
          />
        ) : (
          <BrandPillBar
            brands={BRAND_FILTER_ORDER}
            value={brand}
            allLabel="全部企划"
            onChange={b => {
              setBrand(b)
              sync("brand", b)
            }}
          />
        )}
        <p className="font-mono-data text-xs font-bold text-[#55607a] sm:text-[13px]" role="status">
          共 {people.length.toLocaleString()} 人 / 组合
        </p>
      </div>

      {!people.length ? (
        <EmptyState
          title="没有匹配的人物或组合"
          description="请尝试调整角色分类、事务所/企划筛选或搜索词。"
          action={
            <ActionButton
              variant="primary"
              brand={activeTheme}
              onClick={() => {
                setRole("all")
                setArtistKind("all")
                setAgency("all")
                setBrand("all")
                setQ("")
                navigation.replaceQuery?.({ role: null, kind: null, agency: null, brand: null, q: null })
              }}
            >
              重置筛选
            </ActionButton>
          }
        />
      ) : (
        /* Compact horizontal 2-col person tiles with inline agency/brand dots — clean typography, zero pill clutter */
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2 sm:gap-2.5">
          {people.slice(0, limit).map(p => {
            const href = personHref(navigation, p.name)
            const cardAgencies = p.agencies && p.agencies.length > 0 ? p.agencies : null
            const primaryTheme: BrandThemeKey = cardAgencies
              ? agencyBrandTheme(useAgencyFilter && agency !== "all" ? agency : (p.primaryAgency ?? cardAgencies[0]))
              : !useAgencyFilter && brand !== "all"
                ? brand
                : p.brands[0] ?? "all"
            const primaryPalette = getBrandPalette(primaryTheme)
            const totalWorks = count(p, role)
            const roleItems = roles
              .map(r => ({ r, n: count(p, r) }))
              .filter(x => x.n > 0)
            const avatar = resolvePersonAvatar(
              avatarResolver,
              p.name,
              p.characters,
              !useAgencyFilter && brand !== "all" ? brand : primaryTheme,
            )

            return (
              <a
                key={p.name}
                href={href}
                onClick={e => navigation.onNavigate?.(href, e)}
                style={{ "--card-accent": primaryPalette.solid } as React.CSSProperties}
                className="ds-spring flex min-w-0 items-center gap-3 rounded-[14px] border border-[#e6ecf6] bg-white px-3 py-2.5 transition duration-150 hover:-translate-y-0.5 hover:border-[var(--card-accent)] hover:shadow-[0_10px_20px_-14px_rgba(27,33,48,0.22)] sm:gap-3.5 sm:rounded-[16px] sm:border-[1.5px] sm:px-4 sm:py-3"
              >
                {/* Idol Avatar or Solid Brand Color Monogram Block */}
                {avatar ? (
                  <IdolAvatar name={avatar.label} sprite={avatar.sprite} brand={primaryTheme} size="md" />
                ) : (
                  <div
                    style={{ backgroundColor: primaryPalette.solid, color: primaryPalette.onSolid }}
                    aria-hidden="true"
                    className="font-display flex size-11 shrink-0 items-center justify-center rounded-[12px] text-lg font-black"
                  >
                    {monogramOf(p.name)}
                  </div>
                )}

                {/* Middle Info */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h3 className="font-display max-w-full truncate text-[15px] font-black tracking-tight text-[#1b2130]">
                      {p.name}
                    </h3>
                    {p.characters && p.characters.length > 0 && (
                      <span className="max-w-full truncate text-xs font-semibold text-[#55607a]">
                        CV · {p.characters.join("、")}
                      </span>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#7a86a1]">
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      {cardAgencies ? (
                        cardAgencies.map(a => <AgencyBadge key={a} agency={a} variant="inline" />)
                      ) : (
                        <>
                          {p.brands.slice(0, 3).map(b => (
                            <BrandBadge key={b} brand={b} label={BRAND_META[b].shortLabel} variant="inline" />
                          ))}
                          {p.brands.length > 3 && (
                            <span className="font-mono-data text-[11px] font-bold text-[#7a86a1]">
                              +{p.brands.length - 3}
                            </span>
                          )}
                        </>
                      )}
                    </span>
                    {roleItems.length > 0 && (
                      <>
                        <span className="text-[#d7dfee]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono-data min-w-0 break-words text-[11px] font-semibold text-[#7a86a1]">
                          {roleItems.map(x => `${labels[x.r]} ${x.n}`).join(" · ")}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Right Primary Tabular Metric */}
                <div className="shrink-0 pl-1 text-right">
                  <div className="font-mono-data text-base font-black leading-none text-[#1b2130]">
                    {totalWorks}
                  </div>
                  <div className="mt-1 text-[10px] font-bold text-[#7a86a1]">
                    {role === "all" ? "作品" : labels[role]}
                  </div>
                </div>
              </a>
            )
          })}
        </div>
      )}

      {limit < people.length && (
        <div className="pt-2 text-center">
          <ActionButton variant="secondary" onClick={() => setLimit(n => n + 120)}>
            加载更多（剩余 {(people.length - limit).toLocaleString()} 位）
          </ActionButton>
        </div>
      )}
    </section>
  )
}
