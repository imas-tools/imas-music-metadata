import type { CSSProperties } from "react"
import type { AgencyKey, BrandKey } from "../core/types"

export type BrandThemeKey = BrandKey | "all"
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

/** 6-color brand prism bar matching DESIGN.md §2.2 */
export const BRAND_PRISM_COLORS = [
  "#e12650",
  "#1870cf",
  "#f2b705",
  "#098354",
  "#2ebceb",
  "#d24e06",
] as const

/**
 * Calibrated light-only brand color tokens matching DESIGN.md §2.3.
 * High-luminance brands (million_live, shiny_colors) pair with deep ink onSolid
 * to guarantee WCAG contrast without white-on-yellow/cyan glare.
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
    name: "Stage Rose Red",
    jpSubtitle: "765PRO ALLSTARS",
    solid: "#e12650",
    onSolid: "#ffffff",
    tint: "#fff0f3",
    onTint: "#9b1234",
    canvas: "#fdf6f8",
    border: "#fbc4d1",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  cinderella_girls: {
    key: "cinderella_girls",
    name: "Starlight Azure",
    jpSubtitle: "CINDERELLA GIRLS",
    solid: "#1870cf",
    onSolid: "#ffffff",
    tint: "#edf6ff",
    onTint: "#124e96",
    canvas: "#f4f9ff",
    border: "#bddcff",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  million_live: {
    key: "million_live",
    name: "Theater Gold",
    jpSubtitle: "MILLION LIVE!",
    solid: "#f2b705",
    onSolid: "#1c1917",
    tint: "#fef9e3",
    onTint: "#785100",
    canvas: "#fefcf3",
    border: "#f3db84",
    deco: "rgba(28, 25, 23, 0.06)",
  },
  sidem: {
    key: "sidem",
    name: "315 Emerald",
    jpSubtitle: "IDOLM@STER SideM",
    solid: "#098354",
    onSolid: "#ffffff",
    tint: "#ebfaf3",
    onTint: "#075e3b",
    canvas: "#f4fbf7",
    border: "#a9e4ca",
    deco: "rgba(255, 255, 255, 0.12)",
  },
  shiny_colors: {
    key: "shiny_colors",
    name: "283 Prism Sky",
    jpSubtitle: "SHINY COLORS",
    solid: "#2ebceb",
    onSolid: "#082f49",
    tint: "#ecfbff",
    onTint: "#0b5373",
    canvas: "#f4fcff",
    border: "#ade4fa",
    deco: "rgba(8, 47, 73, 0.07)",
  },
  gakuen: {
    key: "gakuen",
    name: "Hatsuboshi Vermilion",
    jpSubtitle: "学園アイドルマスター",
    solid: "#d24e06",
    onSolid: "#ffffff",
    tint: "#fff3eb",
    onTint: "#9a3408",
    canvas: "#fff9f5",
    border: "#fbc8a8",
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
    name: "Anniversary Plum",
    jpSubtitle: "CROSS BRAND",
    solid: "#7c3aed",
    onSolid: "#ffffff",
    tint: "#f4f0ff",
    onTint: "#4c1d95",
    canvas: "#f9f7ff",
    border: "#d3c1fe",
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
