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

export type CoreBrandKey =
  | "765pro"
  | "cinderella_girls"
  | "million_live"
  | "sidem"
  | "shiny_colors"
  | "gakuen"

export type BrandFilterKey = "all" | CoreBrandKey | "other"

export type AgencyKey =
  | "765pro"
  | "346pro"
  | "315pro"
  | "283pro"
  | "hatsuboshi"
  | "876pro"
  | "961pro"

export type MediaType = "CD" | "Digital" | "Blu-ray" | "DVD" | "Other"

export type SongVariantKind =
  | "original"
  | "solo"
  | "unit"
  | "size"
  | "remix"
  | "live"
  | "offvocal"
  | "other"

export interface OfficialTrack {
  artistsUncurated?: boolean
  id: string
  disc: number
  number: number | null
  title: string
  songId?: string
  songTitle?: string
  variantKind?: SongVariantKind
  variantLabel?: string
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
  brands?: BrandKey[]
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

export interface CatalogEnrichmentAttribution {
  source: string
  url: string
  license: string
  fetchedAt: string
  enrichedTracks: number
}

export interface CatalogIndexData {
  generatedAt: string
  totalReleases: number
  totalTracks: number
  brandCounts: Partial<Record<BrandKey, number>>
  seriesOrder?: SeriesOrderMap
  enrichment?: CatalogEnrichmentAttribution
  releases: OfficialReleaseSummary[]
}

export type PersonRole = "artist" | "performer" | "lyricist" | "composer" | "arranger"
export type ArtistKind = "character" | "unit" | "person"
type AlbumRole = Extract<PersonRole, "artist" | "performer">

export interface PersonSummary {
  name: string
  bucket: string
  brands: BrandKey[]
  primaryAgency?: AgencyKey
  agencies?: AgencyKey[]
  artistKind?: ArtistKind
  characters?: string[]
  roles: Partial<Record<PersonRole, number>>
  releaseOnlyRoles?: Partial<Record<AlbumRole, number>>
  songCount?: number
  trackCount: number
  totalTrackCount: number
  releaseOnlyCount: number
}

export interface PeopleIndexData {
  generatedAt: string
  totalPeople: number
  roleCounts: Record<PersonRole, number>
  people: PersonSummary[]
}

interface CreditRelease {
  releaseSlug: string
  releaseTitle: string
  releaseDate: string
  brand: BrandKey
  series: string
  characters: string[]
}

export interface PersonTrackCredit extends CreditRelease, Pick<OfficialTrack,
  "id" | "disc" | "number" | "title" | "songId" | "songTitle" | "variantKind" | "variantLabel" | "isOptional" | "isOffVocal" | "isDrama"> {
  songKey: string
  roles: PersonRole[]
}

export interface PersonReleaseOnlyCredit extends CreditRelease {
  roles: AlbumRole[]
}

export interface PersonDetail extends PersonSummary {
  tracks: PersonTrackCredit[]
  releaseOnly: PersonReleaseOnlyCredit[]
}

export interface SongSummary {
  id: string
  bucket: string
  title: string
  brands: BrandKey[]
  firstReleaseDate: string
  lyricists: string[]
  composers: string[]
  arrangers: string[]
  variantCount: number
  mainTrackCount: number
  totalTrackCount: number
  releaseCount: number
}

export interface SongsIndexData {
  generatedAt: string
  totalSongs: number
  brandCounts: Partial<Record<BrandKey, number>>
  songs: SongSummary[]
}

export interface SongVariantTrack {
  id: string
  releaseSlug: string
  releaseTitle: string
  releaseDate: string
  brand: BrandKey
  series: string
  mediaType: MediaType
  disc: number
  number: number | null
  title: string
  artists: string[]
  performers: string[]
  lyricists: string[]
  composers: string[]
  arrangers: string[]
  isOffVocal: boolean
  isOptional: boolean
}

export interface SongVariant {
  key: string
  kind: SongVariantKind
  label: string
  isOptional: boolean
  artists: string[]
  arrangers: string[]
  tracks: SongVariantTrack[]
}

export interface SongDetail extends SongSummary {
  variants: SongVariant[]
}
