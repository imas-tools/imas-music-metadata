'use client'

import type { OfficialRecentUpdateItem } from "../core"
import type { NavigationAdapter, RecentUpdatesExtensions } from "./types"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { getBrandPalette } from "./brand-theme"
import { EmptyState, StageBanner } from "./ui/primitives"

export interface RecentUpdatesViewProps<I extends OfficialRecentUpdateItem = OfficialRecentUpdateItem> {
  items: I[]
  navigation: NavigationAdapter
  extensions?: RecentUpdatesExtensions<I>
}

export function RecentUpdatesView<I extends OfficialRecentUpdateItem>({
  items,
  navigation,
  extensions: ext = {},
}: RecentUpdatesViewProps<I>) {
  return (
    <section className="space-y-6">
      <StageBanner brand="all">
        <div className="font-mono-data text-[11px] font-extrabold tracking-[0.1em] uppercase opacity-80">
          CHANGELOG · OFFICIAL CATALOG UPDATES
        </div>
        <h2 className="font-display mt-1 text-2xl font-black tracking-tight sm:text-[28px]">最近更新</h2>
      </StageBanner>

      {!items.length ? (
        <EmptyState title="暂无最近更新记录" />
      ) : (
        <ol className="relative ml-2 space-y-5 border-l-2 border-[#d7dfee] pl-5 sm:ml-2.5 sm:space-y-6 sm:pl-6">
          {items.map((item, i) => {
            const href = navigation.getReleaseHref(item.releaseSlug)
            const p = getBrandPalette(item.brand)
            return (
              <li key={i} className="relative space-y-1">
                <span
                  style={{ backgroundColor: p.solid }}
                  className="absolute top-1 -left-[29px] size-4 rounded-full border-[3px] border-[var(--brand-canvas,#f4f6fb)] sm:-left-[33px]"
                  aria-hidden="true"
                />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7a86a1]">
                  <time dateTime={item.detectedAt} className="font-mono-data font-bold text-[#1b2130]">
                    {formatJpDate(item.detectedAt.slice(0, 10))}
                  </time>
                  <span aria-hidden="true">·</span>
                  <BrandBadge brand={item.brand} label={item.brandLabel} variant="inline" />
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#55607a]">{item.changeType}</span>
                  {ext.renderItemBadges?.(item)}
                </div>
                <a
                  className="font-display block text-[15px] leading-snug font-extrabold tracking-tight text-[#1b2130] hover:underline"
                  href={href}
                  onClick={e => navigation.onNavigate?.(href, e)}
                >
                  {item.title}
                </a>
                <p className="text-sm leading-relaxed text-[#55607a]">{item.summary}</p>
                {ext.renderItemActions?.(item)}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
