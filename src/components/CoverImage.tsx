'use client'

import { useCallback, useState } from "react"
import { Disc3 } from "lucide-react"
import type { BrandKey } from "../core/types"
import { getBrandPalette } from "./brand-theme"
import type { CoverUrlResolver } from "./types"

export interface CoverImageProps {
  slug: string
  title: string
  coverUrl: string
  coverUrlResolver?: CoverUrlResolver
  brand?: BrandKey
  className?: string
}

/**
 * Aspect ratio tolerance for full-bleed square cover cropping.
 * Covers outside [0.85, 1.18] (e.g. 2:1 double jackets, 3:1 panoramas, 9:16 vertical covers,
 * tall Blu-ray cases) automatically switch to `object-contain` on a clean brand-tinted matte
 * so tiny short edges are never upscaled 2x-6x into blur and artwork is never sliced in half.
 */
const SQUARE_MIN_RATIO = 0.85
const SQUARE_MAX_RATIO = 1.18

export function CoverImage({ slug, title, coverUrl, coverUrlResolver, brand, className = "" }: CoverImageProps) {
  const resolved = coverUrlResolver ? coverUrlResolver({ slug, coverImageUrl: coverUrl }) : coverUrl
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const [containSrc, setContainSrc] = useState<string | null>(null)

  const checkAspect = useCallback((img: HTMLImageElement | null, currentSrc: string) => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return
    const ratio = img.naturalWidth / img.naturalHeight
    const needsContain = ratio < SQUARE_MIN_RATIO || ratio > SQUARE_MAX_RATIO
    setContainSrc(prev => (needsContain ? currentSrc : prev === currentSrc ? null : prev))
  }, [])

  if (resolved && typeof resolved !== "string" && resolved.url !== failedUrl) {
    return (
      <div className="relative size-full overflow-hidden">
        <img
          src={resolved.url}
          alt={title}
          loading="lazy"
          decoding="async"
          className={"block max-w-none " + className}
          style={{
            width: `${resolved.cols * 100}%`,
            height: `${resolved.rows * 100}%`,
            transform: `translate(-${(resolved.col / resolved.cols) * 100}%, -${(resolved.row / resolved.rows) * 100}%)`,
          }}
          onError={() => setFailedUrl(resolved.url)}
        />
      </div>
    )
  }

  const p = getBrandPalette(brand)
  const src = typeof resolved === "string" && resolved !== failedUrl ? resolved : null
  if (src) {
    const isContain = containSrc === src
    return (
      <div
        style={isContain ? { backgroundColor: p.tint } : undefined}
        className="flex size-full items-center justify-center overflow-hidden"
      >
        <img
          ref={node => {
            if (node?.complete) checkAspect(node, src)
          }}
          src={src}
          alt={title}
          loading="lazy"
          decoding="async"
          onLoad={e => checkAspect(e.currentTarget, src)}
          onError={() => setFailedUrl(src)}
          className={`size-full ${isContain ? "object-contain p-1" : "object-cover"} ${className}`}
        />
      </div>
    )
  }

  return (
    <div
      style={{ backgroundColor: p.tint, color: p.onTint }}
      className="flex size-full flex-col overflow-hidden"
    >
      <div style={{ backgroundColor: p.solid }} className="h-2 shrink-0" aria-hidden="true" />
      <div className="flex flex-1 flex-col items-center justify-center gap-1 p-2 text-center">
        <Disc3 aria-hidden="true" size={20} className="shrink-0 opacity-75" />
        <span className="line-clamp-3 text-[10px] font-bold leading-tight">{title}</span>
      </div>
    </div>
  )
}
