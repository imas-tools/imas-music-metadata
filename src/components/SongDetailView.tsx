'use client'

import { useState, type ReactNode } from "react"
import { BRAND_META, VARIANT_KIND_LABEL, VARIANT_KIND_ORDER, type SongDetail, type SongVariant, type SongVariantKind } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { IdolAvatar } from "./IdolAvatar"
import { personHref } from "./PeopleControls"
import { brandCssVars, getBrandPalette, type BrandThemeKey } from "./brand-theme"
import type { AvatarResolver, CoverUrlResolver, NavigationAdapter } from "./types"
import { CreditChip, FilterSwitchPill, StageBanner, SurfacePanel } from "./ui/primitives"

export interface SongDetailViewProps {
  detail: SongDetail
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  avatarResolver?: AvatarResolver
  releaseCovers?: Record<string, string>
  renderHeaderActions?: (detail: SongDetail) => ReactNode
}

function PersonChips({
  label,
  names,
  navigation,
  brand,
  avatarResolver,
}: {
  label: string
  names: string[]
  navigation: NavigationAdapter
  brand: BrandThemeKey
  avatarResolver?: AvatarResolver
}) {
  if (!names.length) return null
  return (
    <div className="flex items-baseline gap-2.5">
      <span className="font-mono-data w-9 shrink-0 text-[11px] font-bold text-[#7a86a1]">{label}</span>
      <div className="flex min-w-0 flex-wrap gap-1.5 [overflow-wrap:anywhere]">
        {names.map(name => {
          const href = personHref(navigation, name)
          const sprite = avatarResolver?.(name)
          return (
            <CreditChip
              key={name}
              brand={brand}
              leading={sprite ? <IdolAvatar name={name} sprite={sprite} brand={brand} size="xs" /> : undefined}
              href={href}
              onClick={e => navigation.onNavigate?.(href, e)}
            >
              {name}
            </CreditChip>
          )
        })}
      </div>
    </div>
  )
}

function VariantCard({
  variant,
  songTitle,
  brand,
  navigation,
  coverUrlResolver,
  avatarResolver,
  releaseCovers,
}: {
  variant: SongVariant
  songTitle: string
  brand: BrandThemeKey
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  avatarResolver?: AvatarResolver
  releaseCovers?: Record<string, string>
}) {
  const [expanded, setExpanded] = useState(false)
  const tracks = expanded ? variant.tracks : variant.tracks.slice(0, 4)

  const headingLabel = variant.label || VARIANT_KIND_LABEL[variant.kind]
  const kindLabel = VARIANT_KIND_LABEL[variant.kind]
  const showKindBadge = headingLabel !== kindLabel
  const p = getBrandPalette(brand)

  return (
    <li className="space-y-3 rounded-[20px] border border-[#e6ecf6] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            style={
              variant.isOptional
                ? { backgroundColor: "#eef2f9", color: "#55607a" }
                : { backgroundColor: p.solid, color: p.onSolid }
            }
            className="inline-flex items-center rounded-full px-3 py-0.5 text-xs font-extrabold"
          >
            {headingLabel}
          </span>
          {showKindBadge && (
            <span className="rounded-full bg-[#eef2f9] px-2.5 py-0.5 text-xs font-bold text-[#55607a]">
              {kindLabel}
            </span>
          )}
          {variant.tracks.length > 1 && (
            <span className="font-mono-data text-xs font-bold text-[#7a86a1]">{variant.tracks.length} 次收录</span>
          )}
        </div>
      </div>

      {(variant.artists.length > 0 || variant.arrangers.length > 0) && (
        <div className="space-y-2">
          {variant.artists.length > 0 && variant.artists.length <= 12 && (
            <PersonChips
              label="演唱"
              names={variant.artists}
              navigation={navigation}
              brand={brand}
              avatarResolver={avatarResolver}
            />
          )}
          {variant.arrangers.length > 0 && (
            <PersonChips label="編曲" names={variant.arrangers} navigation={navigation} brand={brand} />
          )}
        </div>
      )}

      <ul className="divide-y divide-[#e6ecf6]">
        {tracks.map(t => {
          const href = navigation.getReleaseHref(t.releaseSlug)
          return (
            <li key={t.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-0">
              <div className="size-12 shrink-0 overflow-hidden rounded-[10px] bg-[#eef2f9] sm:size-14">
                <CoverImage
                  slug={t.releaseSlug}
                  title={t.releaseTitle}
                  coverUrl={releaseCovers?.[t.releaseSlug] ?? ""}
                  coverUrlResolver={coverUrlResolver}
                  brand={t.brand}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#55607a]">
                  <BrandBadge brand={t.brand} label={BRAND_META[t.brand].shortLabel} variant="solid" />
                  <span className="font-mono-data font-bold">{t.mediaType}</span>
                  <time className="font-mono-data">{formatJpDate(t.releaseDate)}</time>
                  <span className="font-mono-data text-[#7a86a1]">
                    D{t.disc} · {t.number ?? "—"}
                  </span>
                </div>
                <a
                  href={href}
                  className="font-display block font-extrabold tracking-tight text-[#1b2130] hover:underline"
                  onClick={e => navigation.onNavigate?.(href, e)}
                >
                  {t.releaseTitle}
                </a>
                {t.title !== songTitle && <p className="text-xs break-words text-[#55607a]">{t.title}</p>}
              </div>
            </li>
          )
        })}
      </ul>

      {variant.tracks.length > 4 && (
        <button
          type="button"
          style={{ color: p.onTint }}
          className="text-xs font-extrabold hover:underline"
          aria-expanded={expanded}
          onClick={() => setExpanded(v => !v)}
        >
          {expanded ? "收起" : `展开其余 ${variant.tracks.length - 4} 条收录`}
        </button>
      )}
    </li>
  )
}

export function SongDetailView({
  detail,
  navigation,
  coverUrlResolver,
  avatarResolver,
  releaseCovers,
  renderHeaderActions,
}: SongDetailViewProps) {
  const [kind, setKind] = useState<SongVariantKind | "all">("all")
  const [showOptional, setShowOptional] = useState(() => detail.variants.every(v => v.isOptional))

  const primaryBrand: BrandThemeKey = detail.brands[0] ?? "all"
  const p = getBrandPalette(primaryBrand)

  const availableKinds = VARIANT_KIND_ORDER.filter(k => detail.variants.some(v => v.kind === k))
  const optionalCount = detail.variants.filter(v => v.isOptional).length

  const visibleVariants = detail.variants.filter(v => {
    if (kind !== "all") return v.kind === kind
    return showOptional || !v.isOptional
  })

  return (
    <article data-brand={primaryBrand} style={brandCssVars(primaryBrand)} className="space-y-5 sm:space-y-6">
      <StageBanner brand={primaryBrand}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {detail.brands.map(b => (
                  <span
                    key={b}
                    style={{ backgroundColor: p.deco }}
                    className="inline-flex items-center rounded-full px-3 py-1 font-extrabold"
                  >
                    {BRAND_META[b].label}
                  </span>
                ))}
                {detail.firstReleaseDate && (
                  <span style={{ backgroundColor: p.deco }} className="font-mono-data inline-flex rounded-full px-3 py-1 font-bold">
                    首录 · {formatJpDate(detail.firstReleaseDate)}
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl font-black tracking-tight sm:text-3xl">{detail.title}</h2>
            </div>
            {renderHeaderActions?.(detail)}
          </div>
          <div className="font-mono-data text-xs font-bold opacity-85">
            {[detail.variantCount > 1 && `${detail.variantCount} 个版本`, `${detail.releaseCount} 张发行`]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
      </StageBanner>

      {(detail.lyricists.length > 0 || detail.composers.length > 0 || detail.arrangers.length > 0) && (
        <SurfacePanel className="space-y-2.5">
          <h3 className="font-display text-base font-black tracking-tight text-[#1b2130]">词曲制作</h3>
          <PersonChips label="作詞" names={detail.lyricists} navigation={navigation} brand={primaryBrand} />
          <PersonChips label="作曲" names={detail.composers} navigation={navigation} brand={primaryBrand} />
          <PersonChips label="編曲" names={detail.arrangers} navigation={navigation} brand={primaryBrand} />
        </SurfacePanel>
      )}

      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-display text-lg font-black tracking-tight text-[#1b2130]">
            版本与收录 · <span className="font-mono-data">{visibleVariants.length}</span>
          </h3>
          {optionalCount > 0 && kind === "all" && (
            <FilterSwitchPill brand={primaryBrand} compact checked={showOptional} onChange={setShowOptional}>
              含伴奏 ({optionalCount})
            </FilterSwitchPill>
          )}
        </div>

        {availableKinds.length > 1 && (
          <div className="-mx-4 flex flex-nowrap gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
            {(["all", ...availableKinds] as const).map(k => {
              const active = kind === k
              const count =
                k === "all"
                  ? detail.variants.filter(v => showOptional || !v.isOptional).length
                  : detail.variants.filter(v => v.kind === k).length
              return (
                <button
                  type="button"
                  key={k}
                  aria-pressed={active}
                  onClick={() => setKind(k)}
                  style={
                    active
                      ? { backgroundColor: p.solid, color: p.onSolid, borderColor: p.solid }
                      : { backgroundColor: "#ffffff", color: "#1b2130", borderColor: "#d7dfee" }
                  }
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-xs font-bold transition duration-150 sm:text-[13px]"
                >
                  <span>{k === "all" ? "全部" : VARIANT_KIND_LABEL[k]}</span>
                  <span className="font-mono-data text-[11px] opacity-80">{count}</span>
                </button>
              )
            })}
          </div>
        )}

        <ul className="space-y-3.5">
          {visibleVariants.map(v => (
            <VariantCard
              key={v.key}
              variant={v}
              songTitle={detail.title}
              brand={primaryBrand}
              navigation={navigation}
              coverUrlResolver={coverUrlResolver}
              avatarResolver={avatarResolver}
              releaseCovers={releaseCovers}
            />
          ))}
        </ul>
      </section>
    </article>
  )
}
