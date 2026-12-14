'use client'

import { useEffect, useState } from "react"
import { ArrowLeft, Disc3, Github } from "lucide-react"
import { DiscographyView, PeopleDirectoryView, PersonDetailView, RecentUpdatesView, ReleaseDetailView, type NavigationAdapter } from "../components"
import type { CatalogEnrichmentAttribution, CatalogIndexData, OfficialRecentUpdateItem, OfficialReleaseDetail, PeopleIndexData, PersonDetail } from "../core"
import { loadArtistIndex, loadIndex, loadCovers, loadDetail, loadPeopleIndex, loadPersonDetail, loadRecent } from "./data-source"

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

const catalogRoute = () => {
  const base = location.hash.split("?")[0]
  return !base || base === "#/" || base.startsWith("#/release/")
}

const navigation: NavigationAdapter = {
  getPersonHref: personHref,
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
  | {kind: "people"; index: PeopleIndexData}
  | {kind: "missing"; name: string}
  | {kind: "person"; detail: PersonDetail; knownPeople: Set<string>; releaseCovers: Record<string, string>; covers: Record<string, string>}
  | {kind: "catalog"; index: CatalogIndexData; covers: Record<string, string>}
  | {kind: "recent"; items: OfficialRecentUpdateItem[]}
  | {kind: "detail"; detail: OfficialReleaseDetail; covers: Record<string, string>}
  | {kind: "error"; message: string}

async function readPage(path: string): Promise<Page> {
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
    const [detail, covers] = await Promise.all([loadDetail(slug), loadCovers()])
    return {kind:"detail", detail, covers}
  }
  const indexRequest = params().get("performers") === "1" ? loadArtistIndex() : loadIndex()
  const [index, covers] = await Promise.all([indexRequest, loadCovers()])
  return {kind:"catalog", index, covers}
}

export function App() {
  const [page, setPage] = useState<Page>()
  const [enrichment, setEnrichment] = useState<CatalogEnrichmentAttribution>()
  useEffect(() => {
    loadIndex().then(index => setEnrichment(index.enrichment)).catch(() => {})
  }, [])
  useEffect(() => {
    let version = 0
    async function navigate() {
      const request = ++version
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
  const people = page?.kind === "people" || page?.kind === "person" || page?.kind === "missing"
  const active = "border-b-2 border-sky-500 pb-3 font-bold text-sky-700 dark:text-sky-300"
  return <div className="mx-auto max-w-7xl px-4 pb-20 sm:px-8">
    <header className="mb-6 border-b border-slate-400/30">
      <div className="flex items-center justify-between gap-4 py-6">
        <h1 className="flex items-center gap-3 text-lg font-black tracking-tight sm:text-2xl">
          <Disc3 className="shrink-0 text-sky-500" size={34} /> IM@S Music Metadata — 官方曲目一览
        </h1>
        <a href={repo} aria-label="GitHub"><Github size={20}/></a>
      </div>
      <nav className="flex gap-6 text-sm">
        <a className={catalog ? active : ""} href={catalog ? withQuery("#/") : "#/"}>曲目总览</a>
        <a className={people ? active : ""} href="#/people">人物索引</a>
        <a className={page?.kind === "recent" ? active : ""} href="#/recent">最近更新</a>
      </nav>
    </header>
    <main>
      {!page && <p role="status">载入中…</p>}
      {page?.kind === "error" && <div role="alert">
        <p>无法载入数据 · {page.message}</p>
        <button className="mt-4 underline" onClick={() => location.reload()}>重新加载</button>
      </div>}
      {page?.kind === "people" && <PeopleDirectoryView index={page.index} navigation={navigation} />}
      {(page?.kind === "person" || page?.kind === "missing") && <>
        <a className="mb-5 inline-flex items-center gap-2 text-sm hover:underline" href="#/people"><ArrowLeft size={16}/>返回人物索引</a>
        {page.kind === "missing" ? <div className="space-y-4">
          <p>人物索引暂未收录「{page.name}」，可以在曲目总览中搜索相关署名。</p>
          <button className="rounded-lg bg-sky-600 px-4 py-2 text-white" onClick={() => searchCredits(page.name)}>搜索曲目总览</button>
        </div> : <PersonDetailView key={page.detail.name} detail={page.detail} navigation={navigation}
          knownPeople={page.knownPeople} releaseCovers={page.releaseCovers}
          coverUrlResolver={Object.keys(page.covers).length > 0 ? ({slug}) => page.covers[slug] || null : undefined} />}
      </>}
      {page?.kind === "catalog" && <DiscographyView releases={page.index.releases} navigation={navigation}
        seriesOrder={page.index.seriesOrder}
        coverUrlResolver={Object.keys(page.covers).length > 0 ? ({slug}) => page.covers[slug] || null : undefined}
        extensions={{renderBrandStats: brand => <small>{page.index.brandCounts[brand]}</small>}} />}
      {page?.kind === "recent" && <RecentUpdatesView items={page.items} navigation={navigation} />}
      {page?.kind === "detail" && <>
        <a className="mb-5 inline-flex items-center gap-2 text-sm hover:underline" href={withQuery("#/")}><ArrowLeft size={16}/>返回总览</a>
        <ReleaseDetailView detail={page.detail}
          coverUrlResolver={Object.keys(page.covers).length > 0 ? ({slug}) => page.covers[slug] || null : undefined}
          onSelectCreator={name => { location.hash = personHref(name) }}
          extensions={{
            editCsvUrlBuilder: detail => edit(detail,"releases"),
            renderHeaderActions: detail => <a href={edit(detail,"tracks")} target="_blank" rel="noreferrer" className="hover:underline">纠错 / Tracks CSV</a>
          }} />
      </>}
    </main>
    <footer className="mt-16 border-t border-slate-400/25 pt-6 text-xs leading-relaxed opacity-70">
      <p>发行目录整理自各企划官方网站，本站点为非官方资料项目，与各版权及唱片公司无直接关联。</p>
      {enrichment && <p className="mt-1">
        部分曲目词曲编与单轨参唱信息补充自{" "}
        <a href={enrichment.url} target="_blank" rel="noreferrer" className="underline hover:opacity-100">{enrichment.source}</a>
        {" "}({enrichment.license} · 数据采集日期 {enrichment.fetchedAt} · 补充 {enrichment.enrichedTracks.toLocaleString("ja-JP")} 条音轨)。
      </p>}
    </footer>
  </div>
}
