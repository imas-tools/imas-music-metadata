import type { CSSProperties } from "react"
import type { AgencyKey, BrandKey } from "../core/types"

export type BrandThemeKey = BrandKey | "other" | "all"
export type AgencyThemeKey = AgencyKey | "all"

/** Map canonical agencies onto calibrated DESIGN.md §2.3 palettes (961PRO uses Stage Ink). */
export const AGENCY_TO_BRAND_THEME: Record<AgencyKey, BrandThemeKey> = {
  "765pro": "765pro",
  "346pro": "cinderella_girls",
  "315pro": "sidem",
  "283pro": "shiny_colors",
  hatsuboshi: "gakuen",
  "876pro": "dearly_stars",
  "961pro": "all",
}

export function agencyBrandTheme(agency: AgencyThemeKey | undefined | null): BrandThemeKey {
  if (!agency || agency === "all") return "all"
  return AGENCY_TO_BRAND_THEME[agency] ?? "all"
}

export interface BrandPalette {
  key: BrandThemeKey
  name: string
  jpSubtitle: string
  solid: string
  onSolid: string
  tint: string
  onTint: string
  canvas: string
  border: string
  deco: string
}

/** 6-color brand prism bar aligned with idolmaster-official.jp (DESIGN.md §2.2) */
export const BRAND_PRISM_COLORS = [
  "#f34f6d",
  "#2681c8",
  "#ffc30b",
  "#0fbe94",
  "#8dbbff",
  "#f39800",
] as const

/**
 * Light-only brand color tokens aligned with idolmaster-official.jp (DESIGN.md §2.3).
 * High-luminance brands (million_live, sidem, shiny_colors, gakuen) pair with deep ink onSolid
 * to guarantee WCAG contrast without white-on-bright glare.
 */
export const BRAND_PALETTES: Record<BrandThemeKey, BrandPalette> = {
  all: {
    key: "all",
    name: "Stage Ink",
    jpSubtitle: "THE IDOLM@STER DISCOGRAPHY",
    solid: "#1b2130",
    onSolid: "#ffffff",
    tint: "#eef2f9",
    onTint: "#1b2130",
    canvas: "#f4f6fb",
    border: "#d7dfee",
    deco: "rgba(255, 255, 255, 0.10)",
  },
  "765pro": {
    key: "765pro",
    name: "765 Coral Red",
    jpSubtitle: "765PRO ALLSTARS",
    solid: "#f34f6d",
    onSolid: "#ffffff",
    tint: "#fff1f4",
    onTint: "#a31937",
    canvas: "#fef7f8",
    border: "#fbc4cf",
    deco: "rgba(255, 255, 255, 0.14)",
  },
  cinderella_girls: {
    key: "cinderella_girls",
    name: "Cinderella Azure",
    jpSubtitle: "CINDERELLA GIRLS",
    solid: "#2681c8",
    onSolid: "#ffffff",
    tint: "#eef6fc",
    onTint: "#145285",
    canvas: "#f5f9fd",
    border: "#b8daf5",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  million_live: {
    key: "million_live",
    name: "Million Gold",
    jpSubtitle: "MILLION LIVE!",
    solid: "#ffc30b",
    onSolid: "#1c1917",
    tint: "#fff9e2",
    onTint: "#7a5300",
    canvas: "#fefcf3",
    border: "#f5dc7b",
    deco: "rgba(28, 25, 23, 0.06)",
  },
  sidem: {
    key: "sidem",
    name: "315 Mint Emerald",
    jpSubtitle: "IDOLM@STER SideM",
    solid: "#0fbe94",
    onSolid: "#043326",
    tint: "#e8faf5",
    onTint: "#065f48",
    canvas: "#f4fbf9",
    border: "#9ce5d1",
    deco: "rgba(4, 51, 38, 0.07)",
  },
  shiny_colors: {
    key: "shiny_colors",
    name: "283 Sky Blue",
    jpSubtitle: "SHINY COLORS",
    solid: "#8dbbff",
    onSolid: "#0b254a",
    tint: "#eff5ff",
    onTint: "#1e4682",
    canvas: "#f6f9ff",
    border: "#c2d9ff",
    deco: "rgba(11, 37, 74, 0.07)",
  },
  gakuen: {
    key: "gakuen",
    name: "Hatsuboshi Amber",
    jpSubtitle: "学園アイドルマスター",
    solid: "#f39800",
    onSolid: "#241300",
    tint: "#fff6e5",
    onTint: "#8c5200",
    canvas: "#fffaf2",
    border: "#fbd48c",
    deco: "rgba(36, 19, 0, 0.06)",
  },
  other: {
    key: "other",
    name: "Portal Slate",
    jpSubtitle: "OTHER / vα-liv / DS",
    solid: "#656a75",
    onSolid: "#ffffff",
    tint: "#f0f1f4",
    onTint: "#3d424d",
    canvas: "#f6f7f9",
    border: "#d4d7de",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  va_liv: {
    key: "va_liv",
    name: "Signal Indigo",
    jpSubtitle: "PROJECT IM@S vα-liv",
    solid: "#4f5bd5",
    onSolid: "#ffffff",
    tint: "#eff1ff",
    onTint: "#2f3894",
    canvas: "#f6f7ff",
    border: "#c3c9fa",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  dearly_stars: {
    key: "dearly_stars",
    name: "876 Sakura Pink",
    jpSubtitle: "Dearly Stars",
    solid: "#c9367b",
    onSolid: "#ffffff",
    tint: "#fdf0f6",
    onTint: "#8f1f55",
    canvas: "#fef6fa",
    border: "#f6bed9",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  cross_brand: {
    key: "cross_brand",
    name: "Portal Slate",
    jpSubtitle: "CROSS BRAND",
    solid: "#656a75",
    onSolid: "#ffffff",
    tint: "#f0f1f4",
    onTint: "#3d424d",
    canvas: "#f6f7f9",
    border: "#d4d7de",
    deco: "rgba(255, 255, 255, 0.12)",
  },
}

export function getBrandPalette(brand: BrandThemeKey | undefined | null): BrandPalette {
  if (!brand) return BRAND_PALETTES.all
  return BRAND_PALETTES[brand] ?? BRAND_PALETTES.all
}

/**
 * Generates CSS custom properties for a brand scope so components work both inside
 * the standalone app and when embedded inside external consumers (e.g. music-upload-service).
 */
export function brandCssVars(brand: BrandThemeKey | undefined | null): CSSProperties {
  const p = getBrandPalette(brand)
  return {
    "--brand-solid": p.solid,
    "--brand-on-solid": p.onSolid,
    "--brand-tint": p.tint,
    "--brand-on-tint": p.onTint,
    "--brand-canvas": p.canvas,
    "--brand-border": p.border,
    "--brand-deco": p.deco,
  } as CSSProperties
}
