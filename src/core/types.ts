export type BrandKey =
  | "765pro"
  | "dearly_stars"
  | "cinderella_girls"
  | "million_live"
  | "sidem"
  | "shiny_colors"
  | "gakuen"
  | "va_liv"
  | "cross_brand"

export type MediaType = "CD" | "Digital" | "Blu-ray" | "DVD" | "Other"

export interface OfficialTrack {
  artistsUncurated?: boolean
  id: string
  disc: number
  number: number | null
  title: string
  artists: string[]
  performers?: string[]
  rawArtists?: string[]
  rawLyricists?: string[]
  rawComposers?: string[]
  rawArrangers?: string[]
  lyricists: string[]
  composers: string[]
  arrangers: string[]
  isOffVocal: boolean
  isDrama: boolean
  isOptional: boolean
}

export interface OfficialReleaseSummary {
  slug: string
  canonicalKey: string
  brand: BrandKey
  brandLabel: string
  label: string
  source: string
  url: string
  title: string
  series: string
  mediaType: MediaType
  catalogNumbers: string[]
  releaseDate: string
  coverImageUrl: string
  artists: string[]
  performers?: string[]
  creators?: string[]
  totalTracks: number
  contentUpdatedAt: string
  firstSeenAt: string
}

export interface OfficialReleaseDetail extends OfficialReleaseSummary {
  rawArtists?: string[]
  alternateUrls: string[]
  priceJpy: number | null
  releaseDateRaw: string
  tracks: OfficialTrack[]
}

export interface OfficialRecentUpdateItem {
  detectedAt: string
  releaseSlug: string
  brand: BrandKey
  brandLabel: string
  title: string
  changeType: string
  summary: string
}

export type SeriesOrderMap = Partial<Record<BrandKey, Partial<Record<MediaType, string[]>>>>

export interface CatalogIndexData {
  generatedAt: string
  totalReleases: number
  totalTracks: number
  brandCounts: Partial<Record<BrandKey, number>>
  seriesOrder?: SeriesOrderMap
  releases: OfficialReleaseSummary[]
}
