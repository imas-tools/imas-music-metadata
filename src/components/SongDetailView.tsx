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

function PersonCredits({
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
    <div className="flex items-baseline gap-2">
      <span className="font-mono-data w-8 shrink-0 text-[11px] font-bold text-[#7a86a1]">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 [overflow-wrap:anywhere]">
        {names.map(name => {
          const href = personHref(navigation, name)
          const sprite = avatarResolver?.(name)
          return (
            <CreditChip
              key={name}
              brand={brand}
              variant="inline"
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

function VariantSection({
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
  const showKindLabel = headingLabel !== kindLabel
  const p = getBrandPalette(brand)

  const hasCredits = (variant.artists.length > 0 && variant.artists.length <= 12) || variant.arrangers.length > 0
  const metaParts = [showKindLabel && kindLabel, variant.tracks.length > 1 && `${variant.tracks.length} 次收录`].filter(
    Boolean,
  )

  return (
    <li className="px-3.5 py-3.5 sm:px-5 sm:py-4">
      {/* Structured Variant Header — real typography, never a pill */}
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            style={{ backgroundColor: variant.isOptional ? "#d7dfee" : p.solid }}
            className="h-4 w-[3px] shrink-0 rounded-full"
            aria-hidden="true"
          />
          <h4
            className={`font-display min-w-0 text-[15px] leading-snug font-black tracking-tight break-words ${
              variant.isOptional ? "text-[#55607a]" : "text-[#1b2130]"
            }`}
          >
            {headingLabel}
          </h4>
        </div>
        {metaParts.length > 0 && (
          <span className="font-mono-data shrink-0 text-[11px] font-bold text-[#7a86a1]">
            {metaParts.join(" · ")}
          </span>
        )}
      </div>

      {/* Inline Attribution */}
      {hasCredits && (
        <div className="mt-2 space-y-1 pl-3">
          {variant.artists.length > 0 && variant.artists.length <= 12 && (
            <PersonCredits
              label="演唱"
              names={variant.artists}
              navigation={navigation}
              brand={brand}
              avatarResolver={avatarResolver}
            />
          )}
          {variant.arrangers.length > 0 && (
            <PersonCredits label="編曲" names={variant.arrangers} navigation={navigation} brand={brand} />
          )}
        </div>
      )}

      {/* Release Entries — Title-first hierarchy with inline brand dot */}
      <ul className="mt-3 divide-y divide-[#eef2f9] border-t border-[#eef2f9] pt-2.5">
        {tracks.map(t => {
          const href = navigation.getReleaseHref(t.releaseSlug)
          return (
            <li key={t.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
              <a
                href={href}
                onClick={e => navigation.onNavigate?.(href, e)}
                className="size-11 shrink-0 overflow-hidden rounded-[8px] bg-[#eef2f9] sm:size-12 sm:rounded-[10px]"
              >
                <CoverImage
                  slug={t.releaseSlug}
                  title={t.releaseTitle}
                  coverUrl={releaseCovers?.[t.releaseSlug] ?? ""}
                  coverUrlResolver={coverUrlResolver}
                  brand={t.brand}
                />
              </a>
              <div className="min-w-0 flex-1 space-y-1">
                <a
                  href={href}
                  className="font-display block text-[13.5px] leading-snug font-extrabold tracking-tight text-[#1b2130] hover:underline sm:text-sm"
                  onClick={e => navigation.onNavigate?.(href, e)}
                >
                  {t.releaseTitle}
                </a>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#7a86a1]">
                  <BrandBadge brand={t.brand} label={BRAND_META[t.brand].shortLabel} variant="inline" />
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-data font-bold text-[#55607a]">{t.mediaType}</span>
                  {t.releaseDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <time className="font-mono-data">{formatJpDate(t.releaseDate)}</time>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-data">
                    D{t.disc}-{String(t.number ?? "—").padStart(2, "0")}
                  </span>
                </div>
                {t.title !== songTitle && (
                  <p className="text-xs leading-snug break-words text-[#7a86a1]">{t.title}</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {variant.tracks.length > 4 && (
        <button
          type="button"
          style={{ color: p.onTint }}
          className="mt-2.5 text-xs font-extrabold hover:underline"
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

  const bannerMeta = [
    detail.firstReleaseDate && `首录 ${formatJpDate(detail.firstReleaseDate)}`,
    detail.variantCount > 1 && `${detail.variantCount} 个版本`,
    `${detail.releaseCount} 张发行`,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <article data-brand={primaryBrand} style={brandCssVars(primaryBrand)} className="space-y-4 sm:space-y-5">
      <StageBanner brand={primaryBrand}>
        <div className="space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              {detail.brands.length > 0 && (
                <p className="text-xs font-extrabold tracking-wide opacity-85">
                  {detail.brands.map(b => BRAND_META[b].label).join(" · ")}
                </p>
              )}
              <h2 className="font-display text-xl leading-snug font-black tracking-tight sm:text-3xl">
                {detail.title}
              </h2>
            </div>
            {renderHeaderActions?.(detail)}
          </div>
          <div className="font-mono-data text-xs font-bold opacity-85">{bannerMeta}</div>
        </div>
      </StageBanner>

      {(detail.lyricists.length > 0 || detail.composers.length > 0 || detail.arrangers.length > 0) && (
        <SurfacePanel padding="compact" className="space-y-2">
          <h3 className="font-display text-sm font-black tracking-tight text-[#1b2130] sm:text-base">词曲制作</h3>
          <div className="space-y-1.5">
            <PersonCredits label="作詞" names={detail.lyricists} navigation={navigation} brand={primaryBrand} />
            <PersonCredits label="作曲" names={detail.composers} navigation={navigation} brand={primaryBrand} />
            <PersonCredits label="編曲" names={detail.arrangers} navigation={navigation} brand={primaryBrand} />
          </div>
        </SurfacePanel>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-display text-base font-black tracking-tight text-[#1b2130] sm:text-lg">
            版本与收录 · <span className="font-mono-data">{visibleVariants.length}</span>
          </h3>
          {optionalCount > 0 && kind === "all" && (
            <FilterSwitchPill brand={primaryBrand} compact checked={showOptional} onChange={setShowOptional}>
              含伴奏 ({optionalCount})
            </FilterSwitchPill>
          )}
        </div>

        {availableKinds.length > 1 && (
          <div className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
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
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-bold transition duration-150 sm:min-h-[38px] sm:px-3.5 sm:text-[13px]"
                >
                  <span>{k === "all" ? "全部" : VARIANT_KIND_LABEL[k]}</span>
                  <span className="font-mono-data text-[11px] opacity-80">{count}</span>
                </button>
              )
            })}
          </div>
        )}

        <SurfacePanel padding="none" className="overflow-hidden">
          <ul className="divide-y divide-[#e6ecf6]">
            {visibleVariants.map(v => (
              <VariantSection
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
        </SurfacePanel>
      </section>
    </article>
  )
}
