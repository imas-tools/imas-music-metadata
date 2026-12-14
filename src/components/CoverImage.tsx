'use client'

import { useState } from "react"
import { Disc3 } from "lucide-react"
import type { CoverUrlResolver } from "./types"

export interface CoverImageProps {
  slug: string
  title: string
  coverUrl: string
  coverUrlResolver?: CoverUrlResolver
  className?: string
}

export function CoverImage({slug, title, coverUrl, coverUrlResolver, className = ""}: CoverImageProps) {
  const preferred = coverUrlResolver?.({slug, coverImageUrl: coverUrl})
  const [failed, setFailed] = useState<string[]>([])
  const src = [preferred, coverUrl].find(url => url && !failed.includes(url))
  return src ? (
    <img src={src} alt={title} loading="lazy" decoding="async"
      className={`size-full object-cover ${className}`}
      onError={() => setFailed(previous => [...previous, src])} />
  ) : (
    <div className="flex size-full flex-col items-center justify-center gap-1 bg-slate-100 p-2 text-center text-slate-500 dark:bg-slate-800 dark:text-slate-300">
      <Disc3 aria-hidden size={22} />
      <span className="line-clamp-3 text-[10px] leading-tight">{title}</span>
    </div>
  )
}
