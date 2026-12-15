'use client'

import { Search } from "lucide-react"
import { BRAND_META, type BrandKey, type PersonRole } from "../core"
import type { NavigationAdapter } from "./types"

export const labels = { all: "全部", artist: "偶像 / 组合", performer: "声优", lyricist: "作词", composer: "作曲", arranger: "编曲" }
export const roles: PersonRole[] = ["artist", "performer", "lyricist", "composer", "arranger"]
export type RoleFilter = PersonRole | "all"
export type BrandFilter = BrandKey | "all"
export const pill = "rounded-full bg-slate-500/10 px-2 py-1 text-xs"
export const toggle = "shrink-0 rounded-full px-2.5 py-1.5 text-xs sm:px-3 sm:text-sm hover:bg-sky-500/10 aria-pressed:bg-sky-600 aria-pressed:text-white"

export function personHref(navigation: NavigationAdapter, name: string) {
  return navigation.getPersonHref?.(name) ?? "#/person/" + encodeURIComponent(name)
}

export function RoleTabs({value, counts, onChange}: {
  value: RoleFilter
  counts: Partial<Record<RoleFilter, number>>
  onChange: (role: RoleFilter) => void
}) {
  return <div className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
    {(["all", ...roles] as const).map(role => counts[role] != null &&
      <button type="button" key={role} aria-pressed={role === value} className={toggle} onClick={() => onChange(role)}>
        {labels[role]} <span className="text-xs tabular-nums opacity-80">{counts[role]}</span>
      </button>)}
  </div>
}

export function PeopleFilters({brands, brand, onBrand, q, onSearch, placeholder}: {
  brands: BrandKey[]
  brand: BrandFilter
  onBrand: (brand: BrandFilter) => void
  q: string
  onSearch: (q: string) => void
  placeholder?: string
}) {
  return <div className="flex flex-col gap-2 text-sm empty:hidden sm:flex-row sm:flex-wrap">
    {brands.length > 1 && <select aria-label="企划" className="h-10 max-w-full rounded-lg border border-slate-400/30 px-2 dark:bg-slate-900"
      value={brand} onChange={e => onBrand(e.target.value as BrandFilter)}>
      <option value="all">全部企划</option>
      {brands.map(b => <option key={b} value={b}>{BRAND_META[b].label}</option>)}
    </select>}
    {placeholder && <label className="flex h-10 min-w-0 grow items-center gap-2 rounded-lg border border-slate-400/30 px-3 py-2 focus-within:border-sky-500">
      <Search size={16} />
      <input type="search" className="min-w-0 grow bg-transparent outline-none" aria-label={placeholder}
        placeholder={placeholder} value={q} onChange={e => onSearch(e.target.value)} />
    </label>}
  </div>
}
