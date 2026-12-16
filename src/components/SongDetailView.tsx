'use client'

import { useState, type ReactNode } from "react"
import { BRAND_META, VARIANT_KIND_LABEL, VARIANT_KIND_ORDER, type SongDetail, type SongVariant, type SongVariantKind } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { personHref, pill, toggle } from "./PeopleControls"
import type { CoverUrlResolver, NavigationAdapter } from "./types"

export interface SongDetailViewProps {
  detail: SongDetail
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  releaseCovers?: Record<string, string>
  renderHeaderActions?: (detail: SongDetail) => ReactNode
}

const link = "text-sky-700 hover:underline dark:text-sky-300"
const chip = "rounded-md bg-sky-500/10 px-2 py-1 text-xs hover:bg-sky-500/25"

function PersonChips({label, names, navigation}: {label: string; names: string[]; navigation: NavigationAdapter}) {
  if (!names.length) return null
  return <div className="flex items-baseline gap-2">
    <span className="w-8 shrink-0 text-xs opacity-70">{label}</span>
    <div className="flex min-w-0 flex-wrap gap-1.5 [overflow-wrap:anywhere]">
      {names.map(name => {
        const href = personHref(navigation, name)
        return <a key={name} href={href} className={chip} onClick={e => navigation.onNavigate?.(href, e)}>{name}</a>
      })}
    </div>
  </div>
}

function VariantCard({variant, songTitle, navigation, coverUrlResolver, releaseCovers}: {
  variant: SongVariant
  songTitle: string
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  releaseCovers?: Record<string, string>
}) {
  const [expanded, setExpanded] = useState(false)
  const tracks = expanded ? variant.tracks : variant.tracks.slice(0, 4)

  const headingLabel = variant.label || VARIANT_KIND_LABEL[variant.kind]
  const kindLabel = VARIANT_KIND_LABEL[variant.kind]
  const showKindBadge = headingLabel !== kindLabel

  return <li className="space-y-2.5 rounded-xl border border-slate-400/25 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <strong className="text-sm sm:text-base">{headingLabel}</strong>
        {showKindBadge && <span className={pill}>{kindLabel}</span>}
        {variant.tracks.length > 1 && <span className="text-xs text-slate-500 dark:text-slate-400">{variant.tracks.length} 次收录</span>}
      </div>
    </div>
    {(variant.artists.length > 0 || variant.arrangers.length > 0) && (
      <div className="space-y-1.5">
        {variant.artists.length > 0 && variant.artists.length <= 12 && (
          <PersonChips label="演唱" names={variant.artists} navigation={navigation} />
        )}
        {variant.arrangers.length > 0 && (
          <PersonChips label="編曲" names={variant.arrangers} navigation={navigation} />
        )}
      </div>
    )}
    <ul className="divide-y divide-slate-400/15">
      {tracks.map(t => {
        const href = navigation.getReleaseHref(t.releaseSlug)
        return <li key={t.id} className="flex items-center gap-3 py-2 first:pt-1 last:pb-0">
          <div className="size-11 shrink-0 overflow-hidden rounded-md sm:size-12">
            <CoverImage slug={t.releaseSlug} title={t.releaseTitle} coverUrl={releaseCovers?.[t.releaseSlug] ?? ""}
              coverUrlResolver={coverUrlResolver} />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5 text-sm">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <BrandBadge brand={t.brand} label={BRAND_META[t.brand].shortLabel} />
              <span className="opacity-65">{t.mediaType}</span>
              <time className="tabular-nums opacity-70">{formatJpDate(t.releaseDate)}</time>
              <span className="tabular-nums opacity-65">D{t.disc} · {t.number ?? "—"}</span>
            </div>
            <a href={href} className={link + " block font-medium"} onClick={e => navigation.onNavigate?.(href, e)}>
              {t.releaseTitle}
            </a>
            {t.title !== songTitle && <p className="text-xs opacity-70 break-words">{t.title}</p>}
          </div>
        </li>
      })}
    </ul>
    {variant.tracks.length > 4 && (
      <button type="button" className={link + " text-xs"} aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}>
        {expanded ? "收起" : `展开其余 ${variant.tracks.length - 4} 条收录`}
      </button>
    )}
  </li>
}

export function SongDetailView({detail, navigation, coverUrlResolver, releaseCovers, renderHeaderActions}: SongDetailViewProps) {
  const [kind, setKind] = useState<SongVariantKind | "all">("all")
  const [showOptional, setShowOptional] = useState(() => detail.variants.every(v => v.isOptional))

  const availableKinds = VARIANT_KIND_ORDER.filter(k => detail.variants.some(v => v.kind === k))
  const optionalCount = detail.variants.filter(v => v.isOptional).length

  const visibleVariants = detail.variants.filter(v => {
    if (kind !== "all") return v.kind === kind
    return showOptional || !v.isOptional
  })

  return <article className="space-y-4 sm:space-y-6">
    <header className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-xl font-black sm:text-2xl">{detail.title}</h2>
        {renderHeaderActions?.(detail)}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {detail.brands.map(b => <BrandBadge key={b} brand={b} label={BRAND_META[b].label} />)}
        {detail.firstReleaseDate && <span className="text-slate-500 dark:text-slate-400">首录 · {formatJpDate(detail.firstReleaseDate)}</span>}
        <span className="text-slate-500 dark:text-slate-400">
          {[detail.variantCount > 1 && `${detail.variantCount} 个版本`, `${detail.releaseCount} 张发行`].filter(Boolean).join(" · ")}
        </span>
      </div>
      {(detail.lyricists.length > 0 || detail.composers.length > 0 || detail.arrangers.length > 0) && (
        <section className="space-y-2 rounded-xl border border-slate-400/30 p-3 sm:p-4">
          <h3 className="text-sm font-bold">词曲制作</h3>
          <PersonChips label="作詞" names={detail.lyricists} navigation={navigation} />
          <PersonChips label="作曲" names={detail.composers} navigation={navigation} />
          <PersonChips label="編曲" names={detail.arrangers} navigation={navigation} />
        </section>
      )}
    </header>

    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold sm:text-lg">版本与收录 · {visibleVariants.length}</h3>
        {optionalCount > 0 && kind === "all" && (
          <label className="inline-flex min-h-8 items-center gap-1.5 text-sm">
            <input type="checkbox" checked={showOptional} onChange={e => setShowOptional(e.target.checked)} />
            含伴奏 ({optionalCount})
          </label>
        )}
      </div>
      {availableKinds.length > 1 && (
        <div className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
          <button type="button" aria-pressed={kind === "all"} className={toggle} onClick={() => setKind("all")}>
            全部 <span className="text-xs tabular-nums opacity-80">{detail.variants.filter(v => showOptional || !v.isOptional).length}</span>
          </button>
          {availableKinds.map(k => {
            const count = detail.variants.filter(v => v.kind === k).length
            return <button type="button" key={k} aria-pressed={kind === k} className={toggle}
              onClick={() => setKind(k)}>
              {VARIANT_KIND_LABEL[k]} <span className="text-xs tabular-nums opacity-80">{count}</span>
            </button>
          })}
        </div>
      )}
      <ul className="space-y-3">
        {visibleVariants.map(v => (
          <VariantCard key={v.key} variant={v} songTitle={detail.title} navigation={navigation}
            coverUrlResolver={coverUrlResolver} releaseCovers={releaseCovers} />
        ))}
      </ul>
    </section>
  </article>
}
