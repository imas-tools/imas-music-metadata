'use client'

import { useMemo, useState } from "react"
import { BRAND_META, BRAND_ORDER, normText, type PeopleIndexData, type PersonSummary } from "../core"
import { BrandBadge } from "./BrandBadge"
import { labels, PeopleFilters, personHref, pill, roles, RoleTabs, type BrandFilter, type RoleFilter } from "./PeopleControls"
import type { NavigationAdapter } from "./types"

function count(p: PersonSummary, role: RoleFilter) {
  if (role === "all") return p.trackCount + p.releaseOnlyCount
  const albums = role === "artist" || role === "performer" ? p.releaseOnlyRoles?.[role] : 0
  return (p.roles[role] ?? 0) + (albums ?? 0)
}

export function PeopleDirectoryView({index, navigation}: {index: PeopleIndexData; navigation: NavigationAdapter}) {
  const get = navigation.getSearchParam
  const [role, setRole] = useState<RoleFilter>(() => roles.find(r => r === get?.("role")) ?? "all")
  const [brand, setBrand] = useState<BrandFilter>(() => BRAND_ORDER.find(b => b === get?.("brand")) ?? "all")
  const [q, setQ] = useState(() => get?.("q") ?? "")
  const [limit, setLimit] = useState(120)
  function sync(key: string, value: string) {
    setLimit(120)
    navigation.replaceQuery?.({[key]: !value || (key !== "q" && value === "all") ? null : value})
  }
  const people = useMemo(() => {
    const words = q.trim().split(/\s+/).map(normText).filter(Boolean)
    return index.people.filter(p => {
      if ((role !== "all" && !count(p, role)) || (brand !== "all" && !p.brands.includes(brand))) return false
      if (!words.length) return true
      const haystack = [p.name, ...(p.characters ?? [])].map(normText).join(" ")
      return words.every(word => haystack.includes(word))
    }).sort((a, b) => count(b, role) - count(a, role) || count(b, "all") - count(a, "all") ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  }, [index, role, brand, q])

  return <section className="space-y-3 sm:space-y-4">
    <RoleTabs value={role} counts={{all: index.totalPeople, ...index.roleCounts}}
      onChange={r => { setRole(r); sync("role", r) }} />
    <PeopleFilters brands={BRAND_ORDER} brand={brand} q={q} placeholder="搜索人物或配音角色"
      onBrand={b => { setBrand(b); sync("brand", b) }} onSearch={s => { setQ(s); sync("q", s) }} />
    <p className="text-sm opacity-70" role="status">共 {people.length} 人 / 组合</p>
    <div className="grid gap-2.5 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {people.slice(0, limit).map(p => {
        const href = personHref(navigation, p.name)
        return <a key={p.name} href={href} onClick={e => navigation.onNavigate?.(href, e)}
          className="space-y-2 rounded-xl border border-slate-400/25 p-3 sm:p-4 hover:border-sky-500">
          <h3 className="font-bold break-words">{p.name}</h3>
          {p.characters && <p className="text-sm opacity-75">配音 · {p.characters.join("、")}</p>}
          <div className="flex flex-wrap gap-1">
            {roles.map(r => count(p, r) > 0 && <span className={pill} key={r}>{labels[r]} {count(p, r)}</span>)}
          </div>
          {p.releaseOnlyCount > 0 && <p className="text-xs opacity-70">含 {p.releaseOnlyCount} 张仅专辑级标注</p>}
          <div className="flex flex-wrap gap-1">
            {p.brands.map(b => <BrandBadge key={b} brand={b} label={BRAND_META[b].shortLabel} />)}
          </div>
        </a>
      })}
    </div>
    {limit < people.length && <button type="button" className="mx-auto block rounded-lg border border-sky-500 px-6 py-2"
      onClick={() => setLimit(n => n + 120)}>加载更多</button>}
  </section>
}
