'use client'

import { useCallback, useEffect, useId, useMemo, useState } from "react"
import { ArrowLeft, Github, QrCode, Search, Share2 } from "lucide-react"
import {
  ActionButton,
  BrandPrismBar,
  DiscographyView,
  ErrorNotice,
  PageSkeleton,
  PeopleDirectoryView,
  PersonDetailView,
  RecentUpdatesView,
  ReleaseDetailView,
  SongDetailView,
  SongsDirectoryView,
  brandCssVars,
  getBrandPalette,
  type AvatarResolver,
  type BrandThemeKey,
  type CoverUrlResolver,
  type NavigationAdapter,
} from "../components"
import type {
  CatalogEnrichmentAttribution,
  CatalogIndexData,
  OfficialRecentUpdateItem,
  OfficialReleaseDetail,
  PeopleIndexData,
  PersonDetail,
  SongDetail,
  SongsIndexData,
  SongSummary,
} from "../core"
import {
  loadArtistIndex,
  loadAvatars,
  loadCovers,
  loadDetail,
  loadIndex,
  loadPeopleIndex,
  loadPersonDetail,
  loadRecent,
  loadSongDetail,
  loadSongsIndex,
} from "./data-source"
import { AlbumShareSheet } from "./AlbumShareSheet"
import {
  IS_TOY_BUILD,
  fetchToyQrCode,
  normalizeToyInitialRoute,
  saveQrToAlbum,
  searchOnBilibili,
  shareToyPage,
  useToyRuntime,
} from "./toy"

if (IS_TOY_BUILD) normalizeToyInitialRoute()

function BrandMark({ size = 28 }: { size?: number }) {
  const clipId = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      <defs>
        <clipPath id={clipId}>
          <rect x="2.5" y="4.5" width="19" height="23" rx="3" />
        </clipPath>
      </defs>
      {/* Peeking vinyl disc */}
      <circle cx="21" cy="16" r="8.6" fill="#1b2130" stroke="rgba(255,255,255,0.22)" strokeWidth="0.9" />
      <circle cx="21" cy="16" r="6.3" stroke="rgba(255,255,255,0.16)" strokeWidth="0.7" />
      <circle cx="21" cy="16" r="3.1" fill="#e12650" />
      <circle cx="21" cy="16" r="1.05" fill="#f4f6fb" />
      {/* Foreground album sleeve with calibrated 6-color brand spine */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="2.5" y="4.5" width="19" height="23" fill="#ffffff" />
        <rect x="2.5" y="4.5" width="3.4" height="4.0" fill="#e12650" />
        <rect x="2.5" y="8.3" width="3.4" height="4.0" fill="#1d7be0" />
        <rect x="2.5" y="12.1" width="3.4" height="4.0" fill="#f2b705" />
        <rect x="2.5" y="15.9" width="3.4" height="4.0" fill="#0b9660" />
        <rect x="2.5" y="19.7" width="3.4" height="4.0" fill="#2ebceb" />
        <rect x="2.5" y="23.5" width="3.4" height="4.2" fill="#ea5b0c" />
        <rect x="5.9" y="4.5" width="0.5" height="23" fill="rgba(27,33,48,0.10)" />
        <circle cx="13.8" cy="13.0" r="4.3" fill="rgba(27,33,48,0.05)" />
        <path d="M11.8 11.0a2.8 2.8 0 0 1 4.1 3.9" stroke="#1b2130" strokeWidth="1.25" strokeLinecap="round" />
        <circle cx="13.8" cy="13.0" r="1.35" fill="#e12650" />
        <rect x="8.6" y="19.8" width="7.4" height="1.7" rx="0.85" fill="#1b2130" />
        <rect x="8.6" y="22.8" width="10.2" height="1.2" rx="0.6" fill="rgba(27,33,48,0.22)" />
      </g>
      <rect x="2.5" y="4.5" width="19" height="23" rx="3" stroke="rgba(27,33,48,0.18)" strokeWidth="0.9" />
    </svg>
  )
}

function BiliTvIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M8.5 3.5 11 6m4.5-2.5L13 6" />
      <rect x="3" y="6.5" width="18" height="13.5" rx="3.5" />
      <path d="M9 11.5v2.5m6-2.5v2.5" />
    </svg>
  )
}

function BiliSearchButton({ keyword, label, compact = false }: { keyword: string; label?: string; compact?: boolean }) {
  return compact ? (
    <ActionButton variant="bili-compact" aria-label={`去 B 站搜索 ${keyword}`} onClick={() => searchOnBilibili(keyword)}>
      <BiliTvIcon size={13} />
      <span>{label ?? "B站搜"}</span>
    </ActionButton>
  ) : (
    <ActionButton variant="bili" aria-label={`去 B 站搜索 ${keyword}`} onClick={() => searchOnBilibili(keyword)}>
      <BiliTvIcon size={15} />
      <span>{label ?? "去 B 站搜索"}</span>
      <Search size={13} className="opacity-85" />
    </ActionButton>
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
  location.hash = withQuery("#/", new URLSearchParams({ q: name, video: "1", performers: "1" }))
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
  },
}

type Page =
  | { kind: "songs"; index: SongsIndexData }
  | { kind: "missingSong"; songId: string }
  | {
      kind: "song"
      detail: SongDetail
      releaseCovers: Record<string, string>
      covers: CoverUrlResolver | undefined
      avatars: AvatarResolver | undefined
    }
  | { kind: "people"; index: PeopleIndexData; avatars: AvatarResolver | undefined }
  | { kind: "missing"; name: string }
  | {
      kind: "person"
      detail: PersonDetail
      knownPeople: Set<string>
      releaseCovers: Record<string, string>
      covers: CoverUrlResolver | undefined
      avatars: AvatarResolver | undefined
    }
  | { kind: "catalog"; index: CatalogIndexData; covers: CoverUrlResolver | undefined }
  | { kind: "recent"; items: OfficialRecentUpdateItem[] }
  | {
      kind: "detail"
      detail: OfficialReleaseDetail
      songSummaries: Map<string, SongSummary>
      covers: CoverUrlResolver | undefined
      avatars: AvatarResolver | undefined
    }
  | { kind: "error"; message: string }

async function readPage(path: string): Promise<Page> {
  if (path === "#/songs") return { kind: "songs", index: await loadSongsIndex() }
  if (path.startsWith("#/song/")) {
    const songId = decodeURIComponent(path.slice("#/song/".length))
    const [detail, catalog, covers, avatars] = await Promise.all([
      loadSongDetail(songId),
      loadIndex(),
      loadCovers(),
      loadAvatars(),
    ])
    if (!detail) return { kind: "missingSong", songId }
    const releaseCovers = Object.fromEntries(catalog.releases.map(r => [r.slug, r.coverImageUrl]))
    return { kind: "song", detail, releaseCovers, covers, avatars }
  }
  if (path === "#/people") {
    const [index, avatars] = await Promise.all([loadPeopleIndex(), loadAvatars()])
    return { kind: "people", index, avatars }
  }
  if (path.startsWith("#/person/")) {
    const name = decodeURIComponent(path.slice("#/person/".length))
    const [detail, index, catalog, covers, avatars] = await Promise.all([
      loadPersonDetail(name),
      loadPeopleIndex(),
      loadIndex(),
      loadCovers(),
      loadAvatars(),
    ])
    if (!detail) return { kind: "missing", name }
    const knownPeople = new Set(index.people.map(p => p.name))
    const releaseCovers = Object.fromEntries(catalog.releases.map(r => [r.slug, r.coverImageUrl]))
    return { kind: "person", detail, knownPeople, releaseCovers, covers, avatars }
  }
  if (path === "#/recent") return { kind: "recent", items: (await loadRecent()).items }
  if (path.startsWith("#/release/")) {
    const slug = decodeURIComponent(path.slice("#/release/".length))
    const [detail, songsIndex, covers, avatars] = await Promise.all([
      loadDetail(slug),
      loadSongsIndex().catch(() => null),
      loadCovers(),
      loadAvatars(),
    ])
    const songSummaries = new Map((songsIndex?.songs ?? []).map(s => [s.id, s]))
    return { kind: "detail", detail, songSummaries, covers, avatars }
  }
  const indexRequest = params().get("performers") === "1" ? loadArtistIndex() : loadIndex()
  const [index, covers] = await Promise.all([indexRequest, loadCovers()])
  return { kind: "catalog", index, covers }
}

export function App() {
  const { safeArea, deviceType, canShare, canSharePicture, canQrCode, canSaveImage, canBiliSearch } = useToyRuntime()
  const [shareOpen, setShareOpen] = useState(false)
  const [qr, setQr] = useState<string>()
  const [saveNote, setSaveNote] = useState<string>()
  const [page, setPage] = useState<Page>()
  const [enrichment, setEnrichment] = useState<CatalogEnrichmentAttribution>()
  const [filterBrand, setFilterBrand] = useState<BrandThemeKey>("all")

  const handleActiveBrandChange = useCallback((brand: BrandThemeKey) => {
    setFilterBrand(brand)
  }, [])

  const activeBrand: BrandThemeKey = useMemo(() => {
    if (!page) return filterBrand
    if (page.kind === "detail") return page.detail.brand
    if (page.kind === "song") return page.detail.brands[0] ?? "all"
    if (page.kind === "person") return page.detail.brands[0] ?? "all"
    if (page.kind === "catalog" || page.kind === "songs" || page.kind === "people") return filterBrand
    return "all"
  }, [page, filterBrand])

  const activePalette = getBrandPalette(activeBrand)

  useEffect(() => {
    document.documentElement.dataset.brand = activeBrand
  }, [activeBrand])

  const toyHeaderHeight = safeArea.top + 53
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
    loadIndex()
      .then(index => setEnrichment(index.enrichment))
      .catch(() => {})
  }, [])

  useEffect(() => {
    let version = 0
    async function navigate() {
      const request = ++version
      setQr(undefined)
      setShareOpen(false)
      setPage(undefined)
      window.scrollTo(0, 0)
      try {
        const result = await readPage(location.hash.split("?")[0])
        if (request === version) setPage(result)
      } catch (error) {
        if (request === version) setPage({ kind: "error", message: String(error) })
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
  const recent = page?.kind === "recent"

  const title =
    page?.kind === "detail"
      ? page.detail.title
      : page?.kind === "person"
        ? page.detail.name
        : page?.kind === "song"
          ? page.detail.title
          : songs
            ? "曲目索引"
            : people
              ? "人物索引"
              : recent
                ? "最近更新"
                : document.title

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

  function actions(keyword?: string, searchLabel?: string) {
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {keyword && canBiliSearch && <BiliSearchButton keyword={keyword} label={searchLabel} />}
        {(album || canShare) && (
          <ActionButton variant="secondary" onClick={share}>
            <Share2 size={13} />
            <span>分享</span>
          </ActionButton>
        )}
        {!album && canQrCode && (
          <ActionButton variant="secondary" onClick={showQr}>
            <QrCode size={13} />
            <span>二维码</span>
          </ActionButton>
        )}
      </div>
    )
  }

  const image = qr?.startsWith("data:") ? qr : "data:image/png;base64," + qr

  const navItems = [
    { label: "发行总览", href: catalog ? withQuery("#/") : "#/", active: catalog },
    { label: "曲目索引", href: "#/songs", active: songs },
    { label: "人物索引", href: "#/people", active: people },
    { label: "最近更新", href: "#/recent", active: recent },
  ]

  const navPillBar = (
    <nav
      aria-label="主导航"
      className="flex shrink-0 items-center gap-1 rounded-full bg-[#eef2f9] p-1"
    >
      {navItems.map(item => (
        <a
          key={item.label}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          style={
            item.active
              ? { backgroundColor: activePalette.solid, color: activePalette.onSolid }
              : undefined
          }
          className={`inline-flex min-h-[34px] items-center rounded-full px-3 text-xs font-extrabold whitespace-nowrap transition duration-150 sm:px-4 sm:text-[13px] ${
            item.active ? "shadow-xs" : "text-[#55607a] hover:text-[#1b2130]"
          }`}
        >
          {item.label}
        </a>
      ))}
    </nav>
  )

  const backLinkCls =
    "mb-4 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#d7dfee] bg-white px-3.5 text-xs font-bold text-[#1b2130] transition hover:border-[var(--brand-solid,#1b2130)] sm:text-[13px]"

  const sides = IS_TOY_BUILD ? { paddingLeft: safeArea.left, paddingRight: safeArea.right } : undefined

  return (
    <div
      data-brand={activeBrand}
      style={{
        ...brandCssVars(activeBrand),
        ...(IS_TOY_BUILD ? { paddingBottom: safeArea.bottom } : undefined),
      }}
      className="min-h-[100dvh]"
    >
      {/* Top Header */}
      {IS_TOY_BUILD ? (
        <header
          className="fixed inset-x-0 top-0 z-40 border-b border-[#e6ecf6] bg-white/95 backdrop-blur-md"
          style={{ ...sides, paddingTop: safeArea.top }}
        >
          <BrandPrismBar />
          <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2.5 overflow-x-auto px-3 [scrollbar-width:none] sm:px-8 [&::-webkit-scrollbar]:hidden">
            <a href="#/" aria-label="IM@S 唱片目录首页" className="flex shrink-0 items-center gap-2">
              <BrandMark size={26} />
              <span className="font-display hidden text-base font-black tracking-tight text-[#1b2130] sm:inline">
                IM@S 唱片目录
              </span>
            </a>
            {navPillBar}
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-40 border-b border-[#e6ecf6] bg-white/95 backdrop-blur-md">
          <BrandPrismBar />
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-3 lg:px-8">
            <div className="flex w-full items-center justify-between sm:w-auto">
              <a href="#/" className="flex shrink-0 items-center gap-2.5">
                <BrandMark size={30} />
                <h1 className="font-display text-lg font-black tracking-tight text-[#1b2130] sm:text-xl">
                  IM@S 唱片目录
                </h1>
              </a>
              <a
                href={repo}
                target="_blank"
                rel="noreferrer"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-[#e6ecf6] bg-white text-[#55607a] transition hover:border-[#1b2130] hover:text-[#1b2130] sm:hidden"
                aria-label="GitHub"
              >
                <Github size={17} />
              </a>
            </div>

            <div className="flex max-w-full items-center gap-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {navPillBar}
              <a
                href={repo}
                target="_blank"
                rel="noreferrer"
                className="hidden size-10 shrink-0 items-center justify-center rounded-full border border-[#e6ecf6] bg-white text-[#55607a] transition hover:border-[#1b2130] hover:text-[#1b2130] sm:inline-flex"
                aria-label="GitHub"
              >
                <Github size={18} />
              </a>
            </div>
          </div>
        </header>
      )}

      {/* Main Content */}
      <div style={IS_TOY_BUILD ? { ...sides, paddingTop: toyHeaderHeight + 16 } : sides}>
        <div className="mx-auto max-w-7xl px-3 pt-3.5 pb-16 sm:px-6 sm:pt-6 sm:pb-20 lg:px-8">
          <main>
            {!page && <PageSkeleton />}
            {page?.kind === "error" && (
              <ErrorNotice message={`无法载入数据 · ${page.message}`} onRetry={() => location.reload()} />
            )}

            {page?.kind === "songs" && (
              <SongsDirectoryView
                index={page.index}
                navigation={navigation}
                onActiveBrandChange={handleActiveBrandChange}
              />
            )}

            {(page?.kind === "song" || page?.kind === "missingSong") && (
              <>
                <a className={backLinkCls} href="#/songs">
                  <ArrowLeft size={15} />
                  <span>返回曲目索引</span>
                </a>
                {page.kind === "missingSong" ? (
                  <div className="rounded-[20px] border border-[#e6ecf6] bg-white p-6 text-sm text-[#55607a]">
                    曲目索引暂未收录「{page.songId}」。
                  </div>
                ) : (
                  <SongDetailView
                    key={page.detail.id}
                    detail={page.detail}
                    navigation={navigation}
                    renderHeaderActions={IS_TOY_BUILD ? detail => actions(detail.title, "去 B 站搜曲目") : undefined}
                    releaseCovers={page.releaseCovers}
                    coverUrlResolver={page.covers}
                    avatarResolver={page.avatars}
                  />
                )}
              </>
            )}

            {page?.kind === "people" && (
              <PeopleDirectoryView
                index={page.index}
                navigation={navigation}
                avatarResolver={page.avatars}
                onActiveBrandChange={handleActiveBrandChange}
              />
            )}

            {(page?.kind === "person" || page?.kind === "missing") && (
              <>
                <a className={backLinkCls} href="#/people">
                  <ArrowLeft size={15} />
                  <span>返回人物索引</span>
                </a>
                {page.kind === "missing" ? (
                  <div className="space-y-4 rounded-[20px] border border-[#e6ecf6] bg-white p-6">
                    <p className="text-sm text-[#55607a]">
                      人物索引暂未收录「{page.name}」，可以在发行总览中搜索相关署名。
                    </p>
                    <ActionButton variant="primary" onClick={() => searchCredits(page.name)}>
                      搜索发行总览
                    </ActionButton>
                  </div>
                ) : (
                  <PersonDetailView
                    key={page.detail.name}
                    detail={page.detail}
                    navigation={navigation}
                    renderHeaderActions={IS_TOY_BUILD ? detail => actions(detail.name, "去 B 站搜 TA") : undefined}
                    renderSongAction={
                      IS_TOY_BUILD && canBiliSearch ? title => <BiliSearchButton compact keyword={title} /> : undefined
                    }
                    knownPeople={page.knownPeople}
                    releaseCovers={page.releaseCovers}
                    coverUrlResolver={page.covers}
                    avatarResolver={page.avatars}
                  />
                )}
              </>
            )}

            {page?.kind === "catalog" && (
              <DiscographyView
                releases={page.index.releases}
                navigation={navigation}
                hideHoverBar={IS_TOY_BUILD && deviceType === "phone"}
                seriesOrder={page.index.seriesOrder}
                coverUrlResolver={page.covers}
                onActiveBrandChange={handleActiveBrandChange}
                extensions={{
                  renderBrandStats: brand => page.index.brandCounts[brand],
                  renderListRowActions:
                    IS_TOY_BUILD && canBiliSearch ? r => <BiliSearchButton compact keyword={r.title} /> : undefined,
                }}
              />
            )}

            {page?.kind === "recent" && <RecentUpdatesView items={page.items} navigation={navigation} />}

            {page?.kind === "detail" && (
              <>
                <a className={backLinkCls} href={withQuery("#/")}>
                  <ArrowLeft size={15} />
                  <span>返回总览</span>
                </a>
                <ReleaseDetailView
                  detail={page.detail}
                  coverUrlResolver={page.covers}
                  avatarResolver={page.avatars}
                  navigation={navigation}
                  songSummaries={page.songSummaries}
                  loadSongDetail={loadSongDetail}
                  onSelectCreator={name => {
                    location.hash = personHref(name)
                  }}
                  hideExternalLinks={IS_TOY_BUILD}
                  extensions={
                    IS_TOY_BUILD
                      ? {
                          renderHeaderActions: detail => actions(detail.title, "去 B 站搜专辑"),
                          renderTrackActions: canBiliSearch
                            ? track => <BiliSearchButton compact keyword={track.title} />
                            : undefined,
                        }
                      : {
                          editCsvUrlBuilder: detail => edit(detail, "releases"),
                          renderHeaderActions: detail => (
                            <a
                              href={edit(detail, "tracks")}
                              target="_blank"
                              rel="noreferrer"
                              style={{ backgroundColor: getBrandPalette(detail.brand).deco }}
                              className="inline-flex min-h-[34px] items-center rounded-full px-3.5 transition hover:brightness-95"
                            >
                              纠错 / Tracks CSV
                            </a>
                          ),
                        }
                  }
                />
              </>
            )}
          </main>

          <footer className="mt-12 border-t border-[#e6ecf6] pt-6 text-xs leading-relaxed text-[#7a86a1] sm:mt-16">
            <p>发行目录整理自各企划官方网站，本站点为非官方资料项目，与各版权及唱片公司无直接关联。</p>
            {enrichment && (
              <p className="mt-1.5">
                部分曲目词曲编与单轨参唱信息补充自{" "}
                {IS_TOY_BUILD ? (
                  enrichment.source + " " + enrichment.url
                ) : (
                  <a href={enrichment.url} target="_blank" rel="noreferrer" className="font-semibold text-[#55607a] underline hover:text-[#1b2130]">
                    {enrichment.source}
                  </a>
                )}{" "}
                ({enrichment.license} · 数据采集日期 {enrichment.fetchedAt} · 补充{" "}
                {enrichment.enrichedTracks.toLocaleString("ja-JP")} 条音轨)。
              </p>
            )}
            <p className="mt-1.5">
              图片版权说明：本站为非官方、非商业性资料目录。所有专辑及发行物封面缩略图的版权归各权利人及唱片公司（如 Bandai
              Namco Entertainment、Lantis、Nippon Columbia 等）所有，仅用于非商业性识别与资料查阅。如权利人要求，我们将予以移除。
            </p>
          </footer>

          {IS_TOY_BUILD && page?.kind === "detail" && shareOpen && (
            <AlbumShareSheet
              detail={page.detail}
              cover={posterCover}
              hash={location.hash}
              hasEnrichment={!!enrichment}
              safeAreaBottom={safeArea.bottom}
              canShare={canShare}
              canSharePicture={canSharePicture}
              canQrCode={canQrCode}
              canSaveImage={canSaveImage}
              onClose={() => setShareOpen(false)}
            />
          )}

          {IS_TOY_BUILD && qr && (
            <dialog
              ref={node => {
                if (node && !node.open) node.showModal()
              }}
              onClose={() => {
                setQr(undefined)
                setSaveNote(undefined)
              }}
              onClick={e => {
                if (e.target === e.currentTarget) setQr(undefined)
              }}
              aria-label="当前页面二维码"
              className="m-auto max-h-[90vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[24px] border border-[#e6ecf6] bg-white p-5 text-center text-[#1b2130] shadow-xl backdrop:bg-[#1b2130]/45"
            >
              <h2 className="font-display font-black">{title}</h2>
              <img
                src={image}
                alt="当前页面二维码"
                className="my-4 aspect-square w-full rounded-[14px] border border-[#e6ecf6] bg-white object-contain p-3"
              />
              {saveNote && <p className="mb-2 text-xs font-semibold text-[#55607a]">{saveNote}</p>}
              <div className="grid grid-cols-2 gap-2 text-sm">
                {canSaveImage ? (
                  <ActionButton variant="primary" brand={activeBrand} onClick={() => handleSaveQr(qr)}>
                    保存到相册
                  </ActionButton>
                ) : (
                  <a
                    style={{ backgroundColor: activePalette.solid, color: activePalette.onSolid }}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-full px-4 text-xs font-extrabold"
                    download="imas-music-qr.png"
                    href={image}
                  >
                    下载二维码
                  </a>
                )}
                <ActionButton variant="secondary" onClick={() => setQr(undefined)}>
                  关闭
                </ActionButton>
              </div>
            </dialog>
          )}
        </div>
      </div>
    </div>
  )
}
