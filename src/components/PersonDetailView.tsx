'use client'

import { useState, type ReactNode } from "react"
import { BRAND_META, normText, type PersonDetail, type PersonReleaseOnlyCredit, type PersonTrackCredit } from "../core"
import { BrandBadge, formatJpDate } from "./BrandBadge"
import { CoverImage } from "./CoverImage"
import { labels, PeopleFilters, personHref, pill, roles, RoleTabs, type BrandFilter, type RoleFilter } from "./PeopleControls"
import type { CoverUrlResolver, NavigationAdapter } from "./types"

export interface PersonDetailViewProps {
  detail: PersonDetail
  renderHeaderActions?: (detail: PersonDetail) => ReactNode
  renderSongAction?: (title: string) => ReactNode
  navigation: NavigationAdapter
  coverUrlResolver?: CoverUrlResolver
  releaseCovers?: Record<string, string>
  knownPeople?: ReadonlySet<string>
  initialRole?: RoleFilter
}

type Track = PersonTrackCredit
type Credit = Track | PersonReleaseOnlyCredit
const link = "text-sky-700 hover:underline dark:text-sky-300"
const heading = "text-base font-bold sm:text-lg"
const segment = "rounded-md px-3 py-2 hover:bg-sky-500/10 aria-pressed:bg-sky-600 aria-pressed:text-white"

function titleRank(t: Track) {
  return Number(t.isOptional) * 2 + Number(/M@STER\s*VERSION/i.test(t.title.normalize("NFKC")))
}

function groupSongs(tracks: Track[]) {
  const groups = new Map<string, Track[]>()
  for (const track of tracks) {
    const key = track.songKey || track.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(track)
  }
  return Array.from(groups, ([key, items]) => {
    const representative = items.reduce((a, b) =>
      (titleRank(a) - titleRank(b) || a.title.length - b.title.length) <= 0 ? a : b)
    const releases = [...new Map(items.map(t => [t.releaseSlug, t])).values()]
      .sort((a, b) => (a.releaseDate || "9999").localeCompare(b.releaseDate || "9999"))
    return {key, items, releases, title: representative.title, date: releases[0].releaseDate}
  }).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "ja"))
}

function TrackHeading({title, items}: {title: string; items: Track[]}) {
  const characters = [...new Set(items.flatMap(t => t.characters))]
  return <div className="flex flex-wrap items-center gap-1.5">
    <strong>{title}</strong>
    {items.some(t => t.isOffVocal) && <span className={pill}>Off Vocal</span>}
    {items.some(t => t.isDrama) && <span className={pill}>Drama</span>}
    {roles.map(role => items.some(t => t.roles.includes(role)) &&
      <span key={role} className={pill}>{labels[role]}
        {role === "performer" && characters.length > 0 && " · " + characters.join("、")}
      </span>)}
  </div>
}

function ReleaseLink({credit, navigation}: {credit: Credit; navigation: NavigationAdapter}) {
  const href = navigation.getReleaseHref(credit.releaseSlug)
  return <div className="flex flex-wrap items-center gap-2 text-sm">
    <BrandBadge brand={credit.brand} label={BRAND_META[credit.brand].shortLabel} />
    <time className="text-xs tabular-nums opacity-70">{formatJpDate(credit.releaseDate)}</time>
    <a href={href} className={link} onClick={e => navigation.onNavigate?.(href, e)}>{credit.releaseTitle}</a>
  </div>
}

function Song({song, navigation, action}: {song: ReturnType<typeof groupSongs>[number]; navigation: NavigationAdapter; action?: ReactNode}) {
  const [expanded, setExpanded] = useState(false)
  const {title, items, releases} = song
  return <li className="space-y-2 py-3 sm:py-4">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1"><TrackHeading title={title} items={items} /></div>
      {action}
    </div>
    {releases.slice(0, expanded ? releases.length : 3).map(t =>
      <ReleaseLink key={t.releaseSlug} credit={t} navigation={navigation} />)}
    {releases.length > 3 && <button type="button" className={link + " text-sm"} aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? "收起" : `展开其余 ${releases.length - 3} 张`}</button>}
  </li>
}

export function PersonDetailView({detail, renderHeaderActions, renderSongAction, navigation, coverUrlResolver, releaseCovers, knownPeople, initialRole = "all"}: PersonDetailViewProps) {
  const [role, setRole] = useState(initialRole)
  const [brand, setBrand] = useState<BrandFilter>("all")
  const [q, setQ] = useState("")
  const [optional, setOptional] = useState(false)
  const [grouped, setGrouped] = useState(true)
  const query = normText(q)
  function matches(c: Credit) {
    return (brand === "all" || brand === c.brand) && (!query ||
      [c.releaseTitle, c.series, "title" in c ? c.title : "", ...c.characters].some(s => normText(s).includes(query)))
  }
  const visible = detail.tracks.filter(t => (optional || !t.isOptional) && matches(t))
  const albums = detail.releaseOnly.filter(matches)
  const all = [...visible, ...albums]
  const counts: Partial<Record<RoleFilter, number>> = {all: all.length}
  for (const r of roles) {
    if (detail.roles[r] || (r === "artist" || r === "performer") && detail.releaseOnlyRoles?.[r]) {
      counts[r] = all.filter(c => c.roles.some(value => value === r)).length
    }
  }
  const inRole = (c: Credit) => role === "all" || c.roles.some(value => value === role)
  const tracks = visible.filter(inRole)
  const releaseOnly = albums.filter(inRole)
  const songs = grouped ? groupSongs(tracks) : []

  function row(c: Credit) {
    return <li key={"id" in c ? c.id : c.releaseSlug} className="flex items-center gap-3 py-3">
      <div className="size-14 shrink-0 sm:size-16 overflow-hidden rounded-lg">
        <CoverImage slug={c.releaseSlug} title={c.releaseTitle} coverUrl={releaseCovers?.[c.releaseSlug] ?? ""}
          coverUrlResolver={coverUrlResolver} />
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        {"title" in c ? <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1"><TrackHeading title={`D${c.disc} · ${c.number ?? "—"}　${c.title}`} items={[c]} /></div>
          {renderSongAction?.(c.title)}
        </div> :
          <div className="flex flex-wrap gap-1 text-xs">
            {c.roles.map(r => <span key={r} className={pill}>{r === "artist" ? "专辑歌手" : "专辑声优"}</span>)}
            {c.characters.join("、")} {c.series}
          </div>}
        <ReleaseLink credit={c} navigation={navigation} />
      </div>
    </li>
  }

  return <article className="space-y-4 sm:space-y-6">
    <header className="space-y-3">
      <h2 className="text-xl font-black sm:text-2xl">{detail.name}</h2>
      {renderHeaderActions?.(detail)}
      {detail.characters && <div className="flex flex-wrap gap-2 text-sm">配音角色
        {detail.characters.map(name => {
          const href = personHref(navigation, name)
          return knownPeople?.has(name) ? <a key={name} className={link} href={href}
            onClick={e => navigation.onNavigate?.(href, e)}>{name}</a> : <span key={name}>{name}</span>
        })}
      </div>}
      <div className="flex flex-wrap gap-1">
        {detail.brands.map(b => <BrandBadge key={b} brand={b} label={BRAND_META[b].label} />)}
      </div>
      <RoleTabs value={role} counts={counts} onChange={setRole} />
    </header>
    <section className="space-y-3">
      <h3 className={heading}>确切参演 / 创作曲目 · {grouped ? `${songs.length} 首（共 ${tracks.length} 条音轨）` : `${tracks.length} 条音轨`}</h3>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div className="grid w-full grid-cols-2 rounded-lg bg-slate-500/10 p-0.5 sm:w-auto">
          <button type="button" className={segment} aria-pressed={grouped} onClick={() => setGrouped(true)}>按曲目聚合</button>
          <button type="button" className={segment} aria-pressed={!grouped} onClick={() => setGrouped(false)}>按发行时间平铺</button>
        </div>
        <label className="inline-flex min-h-8 items-center gap-1.5">
          <input type="checkbox" checked={optional} onChange={e => setOptional(e.target.checked)} />
          显示 Off Vocal / Drama 等附加曲目
        </label>
      </div>
      <PeopleFilters brands={detail.brands} brand={brand} onBrand={setBrand} q={q} onSearch={setQ}
        placeholder={detail.tracks.length > 10 ? "搜索曲目、发行、系列或角色" : undefined} />
      {!tracks.length && <p className="text-sm opacity-70">当前筛选下没有曲目</p>}
      <ul className="divide-y divide-slate-400/20">
        {grouped ? songs.map(song => <Song key={song.key} song={song} navigation={navigation} action={renderSongAction?.(song.title)} />) : tracks.map(row)}
      </ul>
    </section>
    {releaseOnly.length > 0 && <section>
      <h3 className={heading}>参与发行（仅专辑级标注） · {releaseOnly.length}</h3>
      <p className="my-2 text-sm opacity-70">官方页面仅在专辑层面标注了以下歌手或声优身份，未注明该身份对应的具体曲目。</p>
      <ul className="grid gap-x-6 md:grid-cols-2">{releaseOnly.map(row)}</ul>
    </section>}
  </article>
}
