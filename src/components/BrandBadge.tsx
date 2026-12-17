import { AGENCY_META } from "../core/normalize"
import type { AgencyKey, BrandKey } from "../core/types"
import { agencyBrandTheme, getBrandPalette, type BrandThemeKey } from "./brand-theme"

/** Exported for backward compatibility with external consumers (e.g. music-upload-service). */
export const BRAND_ACCENT_DOT: Record<BrandKey, string> = {
  "765pro": "bg-[#f34f6d]",
  dearly_stars: "bg-[#c9367b]",
  cinderella_girls: "bg-[#2681c8]",
  million_live: "bg-[#ffc30b]",
  sidem: "bg-[#0fbe94]",
  shiny_colors: "bg-[#8dbbff]",
  gakuen: "bg-[#f39800]",
  va_liv: "bg-[#4f5bd5]",
  cross_brand: "bg-[#656a75]",
}

export interface BrandBadgeProps {
  brand: BrandThemeKey
  label: string
  variant?: "tint" | "solid" | "inline"
  className?: string
}

export function BrandBadge({ brand, label, variant = "tint", className = "" }: BrandBadgeProps) {
  const p = getBrandPalette(brand)
  if (variant === "inline") {
    return (
      <span
        style={{ color: p.onTint }}
        className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-bold leading-none ${className}`}
      >
        <span
          style={{ backgroundColor: p.solid }}
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          aria-hidden="true"
        />
        <span>{label}</span>
      </span>
    )
  }
  if (variant === "solid") {
    return (
      <span
        style={{ backgroundColor: p.solid, color: p.onSolid }}
        className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-tight ${className}`}
      >
        {label}
      </span>
    )
  }
  return (
    <span
      style={{ backgroundColor: p.tint, color: p.onTint, borderColor: p.border }}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${className}`}
    >
      <span
        style={{ backgroundColor: p.solid }}
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        aria-hidden="true"
      />
      {label}
    </span>
  )
}

export function AgencyBadge({
  agency,
  label,
  variant = "inline",
  className = "",
}: {
  agency: AgencyKey
  label?: string
  variant?: "tint" | "solid" | "inline"
  className?: string
}) {
  return (
    <BrandBadge
      brand={agencyBrandTheme(agency)}
      label={label ?? AGENCY_META[agency].shortLabel}
      variant={variant}
      className={className}
    />
  )
}

export function formatJpDate(isoDate: string): string {
  if (!isoDate) return ""
  return isoDate.replace(/-/g, ".")
}
