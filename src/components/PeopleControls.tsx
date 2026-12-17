'use client'

import type { AgencyKey, ArtistKind, BrandKey, PersonRole } from "../core"
import type { NavigationAdapter } from "./types"
import { BrandPillBar, SearchInput } from "./ui/primitives"
import { getBrandPalette, type BrandThemeKey } from "./brand-theme"

export const labels = { all: "全部", artist: "演唱", performer: "声优", lyricist: "作词", composer: "作曲", arranger: "编曲" }
export const roles: PersonRole[] = ["artist", "performer", "lyricist", "composer", "arranger"]
export type RoleFilter = PersonRole | "all"
export const artistKinds: ArtistKind[] = ["character", "unit", "person"]
export type ArtistKindFilter = ArtistKind | "all"
export const artistKindLabels: Record<ArtistKindFilter, string> = {
  all: "全部",
  character: "角色",
  unit: "组合",
  person: "本人",
}
export type BrandFilter = BrandKey | "all"
export type AgencyFilter = AgencyKey | "all"

export const pill = "inline-flex items-center rounded-full bg-[#eef2f9] px-2.5 py-0.5 text-xs font-bold text-[#55607a]"
export const toggle = "inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-xs font-bold transition duration-150 active:scale-[0.98] sm:text-[13px]"

export function personHref(navigation: NavigationAdapter, name: string) {
  return navigation.getPersonHref?.(name) ?? "#/person/" + encodeURIComponent(name)
}

export function RoleTabs({
  value,
  counts,
  onChange,
  brand = "all",
}: {
  value: RoleFilter
  counts: Partial<Record<RoleFilter, number>>
  onChange: (role: RoleFilter) => void
  brand?: BrandThemeKey
}) {
  const p = getBrandPalette(brand)
  return (
    <div
      role="group"
      aria-label="角色筛选"
      className="-mx-3 flex flex-nowrap gap-1.5 overflow-x-auto px-3 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {(["all", ...roles] as const).map(role => {
        if (counts[role] == null) return null
        const active = role === value
        return (
          <button
            type="button"
            key={role}
            aria-pressed={active}
            onClick={() => onChange(role)}
            style={
              active
                ? { backgroundColor: p.solid, color: p.onSolid, borderColor: p.solid }
                : { backgroundColor: "#ffffff", color: "#1b2130", borderColor: "#d7dfee" }
            }
            className={`${toggle} hover:border-[var(--brand-solid,#1b2130)]`}
          >
            <span>{labels[role]}</span>
            <span className="font-mono-data text-[11px] font-bold opacity-80">{counts[role]}</span>
          </button>
        )
      })}
    </div>
  )
}

export function PeopleFilters({
  brands,
  brand,
  onBrand,
  q,
  onSearch,
  placeholder,
}: {
  brands: BrandKey[]
  brand: BrandFilter
  onBrand: (brand: BrandFilter) => void
  q: string
  onSearch: (q: string) => void
  placeholder?: string
}) {
  if (brands.length <= 1 && !placeholder) return null
  return (
    <div className="space-y-3">
      {brands.length > 1 && (
        <BrandPillBar
          brands={brands}
          value={brand}
          onChange={b => onBrand(b)}
          allLabel="全部企划"
        />
      )}
      {placeholder && (
        <SearchInput
          value={q}
          onChange={onSearch}
          placeholder={placeholder}
          ariaLabel={placeholder}
        />
      )}
    </div>
  )
}
