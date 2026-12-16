'use client'

import { useEffect, useId, useMemo, useState } from "react"
import { ArrowLeft, Github, QrCode, Search, Share2 } from "lucide-react"
import { DiscographyView, PeopleDirectoryView, PersonDetailView, RecentUpdatesView, ReleaseDetailView, SongDetailView, SongsDirectoryView, type CoverUrlResolver, type NavigationAdapter } from "../components"
import type { CatalogEnrichmentAttribution, CatalogIndexData, OfficialRecentUpdateItem, OfficialReleaseDetail, PeopleIndexData, PersonDetail, SongDetail, SongsIndexData, SongSummary } from "../core"
import { loadArtistIndex, loadIndex, loadCovers, loadDetail, loadPeopleIndex, loadPersonDetail, loadRecent, loadSongsIndex, loadSongDetail } from "./data-source"

import { AlbumShareSheet } from "./AlbumShareSheet"
import { IS_TOY_BUILD, fetchToyQrCode, normalizeToyInitialRoute, saveQrToAlbum, searchOnBilibili, shareToyPage, useToyRuntime } from "./toy"

if (IS_TOY_BUILD) normalizeToyInitialRoute()

function BrandMark({ size = 28 }: { size?: number }) {
  const clipId = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0 drop-shadow-[0_1px_2px_rgba(15,23,42,0.18)]">
      <defs>
        <clipPath id={clipId}>
          <rect x="2.5" y="4.5" width="19" height="23" rx="3" />
        </clipPath>
      </defs>
      {/* Peeking vinyl disc */}
      <circle cx="21" cy="16" r="8.6" fill="#172236" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />
      <circle cx="21" cy="16" r="6.3" stroke="rgba(255,255,255,0.16)" strokeWidth="0.7" />
      <circle cx="21" cy="16" r="3.1" fill="#f43f6e" />
      <circle cx="21" cy="16" r="1.05" fill="#f1f5f9" />
      {/* Foreground album sleeve with 6-color spine */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="2.5" y="4.5" width="19" height="23" fill="#ffffff" />
        <rect x="2.5" y="4.5" width="3.2" height="4.0" fill="#f43f6e" />
        <rect x="2.5" y="8.3" width="3.2" height="4.0" fill="#2589e6" />
        <rect x="2.5" y="12.1" width="3.2" height="4.0" fill="#f2b705" />
        <rect x="2.5" y="15.9" width="3.2" height="4.0" fill="#16b978" />
        <rect x="2.5" y="19.7" width="3.2" height="4.0" fill="#6ca8ff" />
        <rect x="2.5" y="23.5" width="3.2" height="4.2" fill="#f28c18" />
        <rect x="5.7" y="4.5" width="0.5" height="23" fill="rgba(15,23,42,0.10)" />
        {/* Minimal vinyl emblem + catalog bars */}
        <circle cx="13.8" cy="13.0" r="4.3" fill="rgba(15,23,42,0.05)" />
        <path d="M11.8 11.0a2.8 2.8 0 0 1 4.1 3.9" stroke="#1e293b" strokeWidth="1.25" strokeLinecap="round" />
        <circle cx="13.8" cy="13.0" r="1.35" fill="#f43f6e" />
        <rect x="8.6" y="19.8" width="7.4" height="1.7" rx="0.85" fill="#1e293b" />
        <rect x="8.6" y="22.8" width="10.2" height="1.2" rx="0.6" fill="rgba(15,23,42,0.22)" />
      </g>
      <rect x="2.5" y="4.5" width="19" height="23" rx="3" stroke="rgba(15,23,42,0.18)" strokeWidth="0.9" />
    </svg>
  )
}

function BiliTvIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M8.5 3.5 11 6m4.5-2.5L13 6" />
      <rect x="3" y="6.5" width="18" height="13.5" rx="3.5" />
      <path d="M9 11.5v2.5m6-2.5v2.5" />
    </svg>
  )
}

function BiliSearchButton({ keyword, label, compact = false }: { keyword: string; label?: string; compact?: boolean }) {
  return compact ? (
    <button type="button" aria-label={`去 B 站搜索 ${keyword}`}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#fb7299]/40 bg-[#fb7299]/10 px-2.5 py-1 text-xs font-semibold text-[#d94872] transition hover:bg-[#fb7299]/20 active:scale-95 dark:border-[#fb7299]/45 dark:bg-[#fb7299]/15 dark:text-[#ff8eb0]"
      onClick={() => searchOnBilibili(keyword)}>
      <BiliTvIcon size={13} />
      <span>{label ?? "B站搜"}</span>
    </button>
  ) : (
    <button type="button" aria-label={`去 B 站搜索 ${keyword}`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#fb7299] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-[#fb7299]/25 transition hover:bg-[#f05c88] active:scale-[0.98] sm:text-sm"
      onClick={() => searchOnBilibili(keyword)}>
      <BiliTvIcon size={15} />
      <span>{label ?? "去 B 站搜索"}</span>
      <Search size={13} className="opacity-85" />
    </button>
  )
}

const repo = (import.meta.env.VITE_GITHUB_REPO_URL || "https://github.com/imas-tools/imas-music-metadata").replace(/\/+$/, "")
const edit = (detail: OfficialReleaseDetail, file: "releases" | "tracks") =>
  `${repo}/edit/main/data/brands/${detail.brand}/${file}.csv`

function params() {
  return new URLSearchParams(location.hash.split("?")[1])
}

function withQuery(path: string, query = params()) {
  return query.size ? path + "?" + query : path
}

function searchCredits(name: string) {
  location.hash = withQuery("#/", new URLSearchParams({q:name, video:"1", performers:"1"}))
}

const personHref = (name: string) => "#/person/" + encodeURIComponent(name)
const songHref = (songId: string) => "#/song/" + encodeURIComponent(songId)

const catalogRoute = () => {
  const base = location.hash.split("?")[0]
  return !base || base === "#/" || base.startsWith("#/release/")
}

const navigation: NavigationAdapter = {
  getPersonHref: personHref,
  getSongHref: songHref,
  getReleaseHref: slug => {
    const path = "#/release/" + encodeURIComponent(slug)
    return catalogRoute() ? withQuery(path) : path
  },
  getSearchParam: key => params().get(key),
  replaceQuery(updates) {
    const query = params()
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) query.delete(key)
      else query.set(key, value)
    }
    const base = location.hash.split("?")[0] || "#/"
    history.replaceState(null, "", withQuery(base, query))
  }
}

type Page =
  | {kind: "songs"; index: SongsIndexData}
  | {kind: "missingSong"; songId: string}
  | {kind: "song"; detail: SongDetail; releaseCovers: Record<string, string>; covers: CoverUrlResolver | undefined}
  | {kind: "people"; index: PeopleIndexData}
  | {kind: "missing"; name: string}
  | {kind: "person"; detail: PersonDetail; knownPeople: Set<string>; releaseCovers: Record<string, string>; covers: CoverUrlResolver | undefined}
  | {kind: "catalog"; index: CatalogIndexData; covers: CoverUrlResolver | undefined}
  | {kind: "recent"; items: OfficialRecentUpdateItem[]}
  | {kind: "detail"; detail: OfficialReleaseDetail; songSummaries: Map<string, SongSummary>; covers: CoverUrlResolver | undefined}
  | {kind: "error"; message: string}

async function readPage(path: string): Promise<Page> {
  if (path === "#/songs") return {kind:"songs", index:await loadSongsIndex()}
  if (path.startsWith("#/song/")) {
    const songId = decodeURIComponent(path.slice("#/song/".length))
    const [detail, catalog, covers] = await Promise.all([
      loadSongDetail(songId), loadIndex(), loadCovers()
    ])
    if (!detail) return {kind:"missingSong", songId}
    const releaseCovers = Object.fromEntries(catalog.releases.map(r => [r.slug, r.coverImageUrl]))
    return {kind:"song", detail, releaseCovers, covers}
  }
  if (path === "#/people") return {kind:"people", index:await loadPeopleIndex()}
  if (path.startsWith("#/person/")) {
    const name = decodeURIComponent(path.slice("#/person/".length))
    const [detail, index, catalog, covers] = await Promise.all([
      loadPersonDetail(name), loadPeopleIndex(), loadIndex(), loadCovers()
    ])
    if (!detail) return {kind:"missing", name}
    const knownPeople = new Set(index.people.map(p => p.name))
    const releaseCovers = Object.fromEntries(catalog.releases.map(r => [r.slug, r.coverImageUrl]))
    return {kind:"person", detail, knownPeople, releaseCovers, covers}
  }
  if (path === "#/recent") return {kind:"recent", items:(await loadRecent()).items}
  if (path.startsWith("#/release/")) {
    const slug = decodeURIComponent(path.slice("#/release/".length))
    const [detail, songsIndex, covers] = await Promise.all([
      loadDetail(slug), loadSongsIndex().catch(() => null), loadCovers()
    ])
    const songSummaries = new Map((songsIndex?.songs ?? []).map(s => [s.id, s]))
    return {kind:"detail", detail, songSummaries, covers}
  }
  const indexRequest = params().get("performers") === "1" ? loadArtistIndex() : loadIndex()
  const [index, covers] = await Promise.all([indexRequest, loadCovers()])
  return {kind:"catalog", index, covers}
}

export function App() {
  const {safeArea, deviceType, canShare, canSharePicture, canQrCode, canSaveImage, canBiliSearch} = useToyRuntime()
  const [shareOpen, setShareOpen] = useState(false)
  const [qr, setQr] = useState<string>()
  const [saveNote, setSaveNote] = useState<string>()
  const [page, setPage] = useState<Page>()
  const [enrichment, setEnrichment] = useState<CatalogEnrichmentAttribution>()
  const toyHeaderHeight = safeArea.top + 44
  useEffect(() => {
    if (!IS_TOY_BUILD) return
    const root = document.documentElement.style
    root.scrollPaddingTop = `${toyHeaderHeight + 12}px`
    root.scrollPaddingBottom = `${safeArea.bottom + 24}px`
    return () => {
      root.scrollPaddingTop = ""
      root.scrollPaddingBottom = ""
    }
  }, [toyHeaderHeight, safeArea.bottom])
  useEffect(() => {
    loadIndex().then(index => setEnrichment(index.enrichment)).catch(() => {})
  }, [])
  useEffect(() => {
    let version = 0
    async function navigate() {
      const request = ++version
      setQr(undefined)
      setShareOpen(false)
      setPage(undefined)
      window.scrollTo(0,0)
      try {
        const result = await readPage(location.hash.split("?")[0])
        if (request === version) setPage(result)
      } catch (error) {
        if (request === version) setPage({kind:"error", message:String(error)})
      }
    }
    window.addEventListener("hashchange", navigate)
    navigate()
    return () => {
      version++
      window.removeEventListener("hashchange", navigate)
    }
  }, [])

  const catalog = page?.kind === "catalog" || page?.kind === "detail"
  const songs = page?.kind === "songs" || page?.kind === "song" || page?.kind === "missingSong"
  const people = page?.kind === "people" || page?.kind === "person" || page?.kind === "missing"
  const navTab = (active: boolean) => "inline-flex items-center border-b-2 " + (active
    ? "border-sky-500 font-bold text-sky-700 dark:text-sky-300"
    : "border-transparent hover:text-sky-600")
  const title = page?.kind === "detail" ? page.detail.title : page?.kind === "person" ? page.detail.name :
    page?.kind === "song" ? page.detail.title : songs ? "曲目索引" :
    people ? "人物索引" : page?.kind === "recent" ? "最近更新" : document.title
  async function showQr() {
    const hash = location.hash
    setSaveNote(undefined)
    const result = await fetchToyQrCode(hash)
    if (hash === location.hash && result?.base64) setQr(result.base64)
  }
  async function handleSaveQr(base64: string) {
    setSaveNote("保存中…")
    const saved = await saveQrToAlbum(base64)
    setSaveNote(saved ? "已保存到相册" : "保存失败，请检查相册权限")
  }
  const album = IS_TOY_BUILD && page?.kind === "detail"
  const posterCover = useMemo(() => {
    if (!IS_TOY_BUILD || !shareOpen || page?.kind !== "detail") return null
    return page.covers ? page.covers(page.detail) : page.detail.coverImageUrl || null
  }, [page, shareOpen])
  function share() {
    if (album) setShareOpen(true)
    else void shareToyPage(location.hash)
  }
  const btn = "inline-flex items-center gap-1 rounded-full border border-slate-400/35 bg-slate-500/5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-500/15 dark:text-slate-200"
  function actions(keyword?: string, searchLabel?: string) {
    return <div className="flex shrink-0 flex-wrap items-center gap-2">
      {keyword && canBiliSearch && <BiliSearchButton keyword={keyword} label={searchLabel} />}
      {(album || canShare) && <button type="button" className={btn} onClick={share}><Share2 size={13} />分享</button>}
      {!album && canQrCode && <button type="button" className={btn} onClick={showQr}><QrCode size={13} />二维码</button>}
    </div>
  }
  const image = qr?.startsWith("data:") ? qr : "data:image/png;base64," + qr
  const nav = <nav className={`flex gap-4 text-sm sm:gap-6 ${IS_TOY_BUILD ? "h-11" : "h-10"}`}>
    <a className={navTab(catalog)} href={catalog ? withQuery("#/") : "#/"}>发行总览</a>
    <a className={navTab(songs)} href="#/songs">曲目索引</a>
    <a className={navTab(people)} href="#/people">人物索引</a>
    <a className={navTab(page?.kind === "recent")} href="#/recent">最近更新</a>
  </nav>
  const sides = IS_TOY_BUILD ? {paddingLeft: safeArea.left, paddingRight: safeArea.right} : undefined
  return <div style={IS_TOY_BUILD ? {paddingBottom: safeArea.bottom} : undefined}>
  {IS_TOY_BUILD && <header className="fixed inset-x-0 top-0 z-40 border-b border-slate-400/25 bg-slate-50/95 backdrop-blur-md"
    style={{...sides, paddingTop: safeArea.top}}>
    <div className="mx-auto flex h-11 max-w-7xl items-center gap-3.5 px-3 sm:gap-6 sm:px-8">
      <a href="#/" aria-label="IM@S 唱片目录首页" className="flex shrink-0 items-center gap-2">
        <BrandMark size={26} />
        <span className="hidden text-base font-black tracking-tight sm:inline">IM@S 唱片目录</span>
      </a>
      {nav}
    </div>
  </header>}
  <div style={IS_TOY_BUILD ? {...sides, paddingTop: toyHeaderHeight + 12} : sides}>
  <div className="mx-auto max-w-7xl px-3 pb-20 sm:px-8">
    {!IS_TOY_BUILD && <header className="mb-3 border-b border-slate-400/30 sm:mb-6">
      <div className="flex items-center justify-between gap-2 pt-4 pb-2 sm:gap-4 sm:py-6">
        <h1 className="flex items-center gap-2 text-base font-black tracking-tight sm:gap-3 sm:text-2xl">
          <BrandMark size={34} />
          <span>IM@S 唱片目录</span>
        </h1>
        <a href={repo} className="inline-flex size-9 shrink-0 items-center justify-center" aria-label="GitHub"><Github size={20}/></a>
      </div>
      {nav}
    </header>}
    <main>
      {!page && <p role="status">载入中…</p>}
      {page?.kind === "error" && <div role="alert">
        <p>无法载入数据 · {page.message}</p>
        <button className="mt-4 underline" onClick={() => location.reload()}>重新加载</button>
      </div>}
      {page?.kind === "songs" && <SongsDirectoryView index={page.index} navigation={navigation} />}
      {(page?.kind === "song" || page?.kind === "missingSong") && <>
        <a className="mb-3 inline-flex min-h-8 sm:mb-5 items-center gap-2 text-sm hover:underline" href="#/songs"><ArrowLeft size={16}/>返回曲目索引</a>
        {page.kind === "missingSong" ? <div className="space-y-4">
          <p>曲目索引暂未收录「{page.songId}」。</p>
        </div> : <SongDetailView key={page.detail.id} detail={page.detail} navigation={navigation}
          renderHeaderActions={IS_TOY_BUILD ? detail => actions(detail.title, "去 B 站搜曲目") : undefined}
          releaseCovers={page.releaseCovers} coverUrlResolver={page.covers} />}
      </>}
      {page?.kind === "people" && <PeopleDirectoryView index={page.index} navigation={navigation} />}
      {(page?.kind === "person" || page?.kind === "missing") && <>
        <a className="mb-3 inline-flex min-h-8 sm:mb-5 items-center gap-2 text-sm hover:underline" href="#/people"><ArrowLeft size={16}/>返回人物索引</a>
        {page.kind === "missing" ? <div className="space-y-4">
          <p>人物索引暂未收录「{page.name}」，可以在发行总览中搜索相关署名。</p>
          <button className="rounded-lg bg-sky-600 px-4 py-2 text-white" onClick={() => searchCredits(page.name)}>搜索发行总览</button>
        </div> : <PersonDetailView key={page.detail.name} detail={page.detail} navigation={navigation}
          renderHeaderActions={IS_TOY_BUILD ? detail => actions(detail.name, "去 B 站搜 TA") : undefined}
          renderSongAction={IS_TOY_BUILD && canBiliSearch ? title => <BiliSearchButton compact keyword={title} /> : undefined}
          knownPeople={page.knownPeople} releaseCovers={page.releaseCovers}
          coverUrlResolver={page.covers} />}
      </>}
      {page?.kind === "catalog" && <DiscographyView releases={page.index.releases} navigation={navigation}
        hideHoverBar={IS_TOY_BUILD && deviceType === "phone"}
        seriesOrder={page.index.seriesOrder}
        coverUrlResolver={page.covers}
        extensions={{
          renderBrandStats: brand => <small>{page.index.brandCounts[brand]}</small>,
          renderListRowActions: IS_TOY_BUILD && canBiliSearch ? r => <BiliSearchButton compact keyword={r.title} /> : undefined
        }} />}
      {page?.kind === "recent" && <RecentUpdatesView items={page.items} navigation={navigation} />}
      {page?.kind === "detail" && <>
        <a className="mb-3 inline-flex min-h-8 sm:mb-5 items-center gap-2 text-sm hover:underline" href={withQuery("#/")}><ArrowLeft size={16}/>返回总览</a>
        <ReleaseDetailView detail={page.detail}
          coverUrlResolver={page.covers}
          navigation={navigation}
          songSummaries={page.songSummaries}
          loadSongDetail={loadSongDetail}
          onSelectCreator={name => { location.hash = personHref(name) }}
          hideExternalLinks={IS_TOY_BUILD}
          extensions={IS_TOY_BUILD ? {
            renderHeaderActions: detail => actions(detail.title, "去 B 站搜专辑"),
            renderTrackActions: canBiliSearch ? track => <BiliSearchButton compact keyword={track.title} /> : undefined
          } : {
            editCsvUrlBuilder: detail => edit(detail,"releases"),
            renderHeaderActions: detail => <a href={edit(detail,"tracks")} target="_blank" rel="noreferrer" className="hover:underline">纠错 / Tracks CSV</a>
          }} />
      </>}
    </main>
    <footer className="mt-10 border-t border-slate-400/25 pt-5 text-xs leading-relaxed opacity-70 sm:mt-16 sm:pt-6">
      <p>发行目录整理自各企划官方网站，本站点为非官方资料项目，与各版权及唱片公司无直接关联。</p>
      {enrichment && <p className="mt-1">
        部分曲目词曲编与单轨参唱信息补充自{" "}
        {IS_TOY_BUILD ? enrichment.source + " " + enrichment.url :
          <a href={enrichment.url} target="_blank" rel="noreferrer" className="underline hover:opacity-100">{enrichment.source}</a>}
        {" "}({enrichment.license} · 数据采集日期 {enrichment.fetchedAt} · 补充 {enrichment.enrichedTracks.toLocaleString("ja-JP")} 条音轨)。
      </p>}
      <p className="mt-1">图片版权说明：本站为非官方、非商业性资料目录。所有专辑及发行物封面缩略图的版权归各权利人及唱片公司（如 Bandai Namco Entertainment、Lantis、Nippon Columbia 等）所有，仅用于非商业性识别与资料查阅。如权利人要求，我们将予以移除。</p>
    </footer>
    {IS_TOY_BUILD && page?.kind === "detail" && shareOpen && <AlbumShareSheet
      detail={page.detail} cover={posterCover}
      hash={location.hash} hasEnrichment={!!enrichment} safeAreaBottom={safeArea.bottom}
      canShare={canShare} canSharePicture={canSharePicture} canQrCode={canQrCode}
      canSaveImage={canSaveImage} onClose={() => setShareOpen(false)} />}
    {IS_TOY_BUILD && qr && <dialog ref={node => { if (node && !node.open) node.showModal() }}
      onClose={() => { setQr(undefined); setSaveNote(undefined) }}
      onClick={e => { if (e.target === e.currentTarget) setQr(undefined) }}
      aria-label="当前页面二维码" className="m-auto w-80 max-h-[90vh] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 text-center text-slate-900 shadow-xl backdrop:bg-black/50 dark:bg-slate-900 dark:text-slate-100">
      <h2 className="font-bold">{title}</h2>
      <img src={image} alt="当前页面二维码" className="my-4 aspect-square w-full rounded-lg bg-white object-contain p-3" />
      {saveNote && <p className="mb-2 text-xs opacity-75">{saveNote}</p>}
      <div className="grid grid-cols-2 gap-2 text-sm [&>*]:inline-flex [&>*]:min-h-10 [&>*]:items-center [&>*]:justify-center">
        {canSaveImage
          ? <button type="button" className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700" onClick={() => handleSaveQr(qr)}>保存到相册</button>
          : <a className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-medium text-white hover:bg-sky-700" download="imas-music-qr.png" href={image}>下载二维码</a>}
        <button type="button" className="rounded-lg border border-slate-400/40 px-3 py-1 text-xs" onClick={() => setQr(undefined)}>关闭</button>
      </div>
    </dialog>}
  </div>
  </div>
  </div>
}
