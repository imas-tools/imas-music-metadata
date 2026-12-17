'use client'

import { useState } from "react"
import { getBrandPalette, type BrandThemeKey } from "./brand-theme"
import type { AvatarResolver, AvatarSprite } from "./types"

export interface IdolAvatarProps {
  name: string
  sprite: AvatarSprite
  brand?: BrandThemeKey
  size?: "xs" | "sm" | "md" | "lg"
  onBanner?: boolean
  className?: string
}

const SIZE_CLASSES: Record<NonNullable<IdolAvatarProps["size"]>, string> = {
  xs: "size-[18px] border",
  sm: "size-5 border",
  md: "size-11 border-[1.5px]",
  lg: "size-16 border-2 sm:size-[76px]",
}

/**
 * Circular head-and-shoulders idol avatar rendered from a transparent WebP sprite atlas.
 * Uses calibrated brand-tinted matte backdrop from DESIGN.md tokens (never hardcoded colors).
 */
export function IdolAvatar({
  name,
  sprite,
  brand,
  size = "md",
  onBanner = false,
  className = "",
}: IdolAvatarProps) {
  const [failed, setFailed] = useState(false)
  const palette = getBrandPalette(sprite.brand ?? brand)

  if (failed) return null

  return (
    <span
      style={{
        backgroundColor: palette.tint,
        borderColor: onBanner ? "rgba(255,255,255,0.72)" : palette.border,
      }}
      className={`relative inline-block shrink-0 overflow-hidden rounded-full ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={sprite.url}
        alt={name}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="block max-w-none"
        style={{
          width: `${sprite.cols * 100}%`,
          height: `${sprite.rows * 100}%`,
          transform: `translate(-${(sprite.col / sprite.cols) * 100}%, -${(sprite.row / sprite.rows) * 100}%)`,
        }}
      />
    </span>
  )
}

/**
 * Resolve the most relevant idol avatar for a person entry (direct character name, or CV's voiced character).
 */
export function resolvePersonAvatar(
  resolver: AvatarResolver | undefined,
  name: string,
  characters?: readonly string[],
  preferredBrand?: BrandThemeKey,
): { sprite: AvatarSprite; label: string } | null {
  if (!resolver) return null
  const direct = resolver(name)
  if (direct) return { sprite: direct, label: name }
  if (!characters?.length) return null

  let fallback: { sprite: AvatarSprite; label: string } | null = null
  for (const ch of characters) {
    const sprite = resolver(ch)
    if (!sprite) continue
    if (preferredBrand && preferredBrand !== "all" && sprite.brand === preferredBrand) {
      return { sprite, label: ch }
    }
    fallback ??= { sprite, label: ch }
  }
  return fallback
}
