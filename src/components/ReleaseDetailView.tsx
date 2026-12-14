'use client'

import { useState } from "react"
import { ExternalLink, Pencil } from "lucide-react"
import type { OfficialReleaseDetail, OfficialTrack } from "../core"
import type { CoverUrlResolver, ReleaseDetailExtensions } from "./types"
import { CoverImage } from "./CoverImage"
import { BrandBadge, formatJpDate } from "./BrandBadge"

const roles = { artists: "歌", lyricists: "作詞", composers: "作曲", arrangers: "編曲" }
const fields = Object.keys(roles) as (keyof typeof roles)[]

export interface ReleaseDetailViewProps<D extends OfficialReleaseDetail = OfficialReleaseDetail, T extends OfficialTrack = D["tracks"][number]> {
  detail: D & { tracks: T[] }
  coverUrlResolver?: CoverUrlResolver
  onSelectCreator?: (name: string) => void
  showOptional?: boolean
  onShowOptionalChange?: (show: boolean) => void
  extensions?: ReleaseDetailExtensions<D, T>
}

export function ReleaseDetailView<D extends OfficialReleaseDetail, T extends OfficialTrack = D["tracks"][number]>({
  detail, coverUrlResolver, onSelectCreator, showOptional: controlledShowOptional, onShowOptionalChange, extensions: ext = {}
}: ReleaseDetailViewProps<D,T>) {
  const [localShowOptional, setLocalShowOptional] = useState(true)
  const showOptional = controlledShowOptional ?? localShowOptional
  const setShowOptional = (next: boolean) => {
    setLocalShowOptional(next)
    onShowOptionalChange?.(next)
  }
  const tracks: T[] = detail.tracks
  const visible = tracks.filter(t => showOptional || !(t.isOptional || t.isDrama || t.isOffVocal))
  const edit = ext.editCsvUrlBuilder?.(detail)
  const links = [...new Set([detail.url, ...detail.alternateUrls])].filter(url => /^https?:\/\//i.test(url))
  const metadata = [
    ["系列", detail.series], ["厂牌", detail.label], ["品番", detail.catalogNumbers.join(" / ")],
    ["发行日", formatJpDate(detail.releaseDate) || detail.releaseDateRaw],
    ["价格", detail.priceJpy == null ? "" : "¥" + detail.priceJpy.toLocaleString("ja-JP")]
  ]

  function credits(items: OfficialTrack[], artists: string[] = []) {
    return fields.map(field => {
      const names = new Set([...(field === "artists" ? artists : []), ...items.flatMap(t => t[field])])
      const chip = "rounded-md bg-sky-500/10 px-2 py-1 text-xs"
      return names.size > 0 && <div key={field} className="mt-2 flex items-baseline gap-2">
        <span className="w-9 shrink-0 text-xs opacity-70">{roles[field]}</span>
        <div className="flex flex-wrap gap-1">
          {Array.from(names, name => onSelectCreator
            ? <button key={name} type="button" className={chip + " hover:bg-sky-500/25"} onClick={() => onSelectCreator(name)}>{name}</button>
            : <span key={name} className={chip}>{name}</span>)}
        </div>
      </div>
    })
  }

  const releaseCreditRows = credits(tracks, detail.artists).filter(Boolean)

  return <article className="space-y-6">
    <header className="flex flex-col items-start gap-6 sm:flex-row">
      <div className="mx-auto aspect-square w-56 shrink-0 overflow-hidden rounded-xl shadow-lg sm:mx-0">
        <CoverImage slug={detail.slug} title={detail.title} coverUrl={detail.coverImageUrl} coverUrlResolver={coverUrlResolver} />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <BrandBadge brand={detail.brand} label={detail.brandLabel} />{detail.mediaType}
          {ext.renderHeaderBadges?.(detail)}
        </div>
        <h2 className="text-2xl font-bold">{detail.title}</h2>
        <dl className="space-y-1 text-sm">
          {metadata.map(([label, value]) => value && <div key={label} className="flex gap-3">
            <dt className="w-14 shrink-0 opacity-60">{label}</dt><dd>{value}</dd>
          </div>)}
        </dl>
        <div className="flex flex-wrap items-center gap-4 text-sm text-sky-700 dark:text-sky-300">
          {links.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
            <ExternalLink size={14} />官方页面 {links.length > 1 && i + 1}
          </a>)}
          {edit && <a href={edit} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><Pencil size={14}/>纠错 / Edit CSV</a>}
          {ext.renderHeaderActions?.(detail)}
        </div>
      </div>
    </header>
    {releaseCreditRows.length > 0 && <section className="rounded-xl border border-slate-400/30 p-4">
      <h3 className="font-bold">演唱与制作</h3>
      {releaseCreditRows}
    </section>}
    {ext.renderExtraSections?.(detail)}
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">收录曲目 · {visible.length} / {tracks.length}</h3>
        <label className="text-sm"><input type="checkbox" checked={showOptional} onChange={e => setShowOptional(e.target.checked)} /> 显示 Off Vocal / Drama 等附加曲目</label>
      </div>
      {visible.map(track => <div key={track.id} className="mt-4 flex gap-4 border-t border-slate-400/30 pt-4">
        <span className="shrink-0 text-xs tabular-nums opacity-70">DISC {track.disc}<br/>{String(track.number ?? "—").padStart(2,"0")}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{track.title}</strong>
            {track.isOffVocal && <small className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[11px] font-medium">Off Vocal</small>}
            {track.isDrama && <small className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium">Drama</small>}
            {ext.renderTrackStatus?.(track, detail)}
          </div>
          {credits([track])}
          {ext.renderTrackExtras?.(track, detail)}
        </div>
        {ext.renderTrackActions?.(track, detail)}
      </div>)}
    </section>
  </article>
}
