import type { AgencyKey, BrandFilterKey, BrandKey, CoreBrandKey, MediaType, SongVariantKind } from "./types"

export const BRAND_META: Record<BrandKey, { label: string; shortLabel: string }> = {
  "765pro": { label: "765PRO ALLSTARS", shortLabel: "本家" },
  dearly_stars: { label: "Dearly Stars", shortLabel: "DS" },
  cinderella_girls: { label: "シンデレラガールズ", shortLabel: "灰姑娘" },
  million_live: { label: "ミリオンライブ！", shortLabel: "百万" },
  sidem: { label: "SideM", shortLabel: "SideM" },
  shiny_colors: { label: "シャイニーカラーズ", shortLabel: "闪耀色彩" },
  gakuen: { label: "学園アイドルマスター", shortLabel: "学园" },
  va_liv: { label: "vα-liv", shortLabel: "vα-liv" },
  cross_brand: { label: "跨企划 / 联合", shortLabel: "跨企划" },
}

export const BRAND_ORDER: BrandKey[] = [
  "765pro",
  "cinderella_girls",
  "million_live",
  "sidem",
  "shiny_colors",
  "gakuen",
  "va_liv",
  "dearly_stars",
  "cross_brand",
]

export const CORE_BRAND_ORDER: CoreBrandKey[] = [
  "765pro",
  "cinderella_girls",
  "million_live",
  "sidem",
  "shiny_colors",
  "gakuen",
]

export const OTHER_BRANDS: BrandKey[] = ["va_liv", "dearly_stars", "cross_brand"]

export const BRAND_FILTER_ORDER: Array<CoreBrandKey | "other"> = [...CORE_BRAND_ORDER, "other"]

export const BRAND_FILTER_META: Record<BrandFilterKey, { label: string; shortLabel: string }> = {
  all: { label: "全部企划", shortLabel: "全部" },
  "765pro": BRAND_META["765pro"],
  cinderella_girls: BRAND_META.cinderella_girls,
  million_live: BRAND_META.million_live,
  sidem: BRAND_META.sidem,
  shiny_colors: BRAND_META.shiny_colors,
  gakuen: BRAND_META.gakuen,
  other: { label: "その他（vα-liv / DS 等）", shortLabel: "其他" },
}

export function releaseBrands(r: { brand: BrandKey; brands?: readonly BrandKey[] }): BrandKey[] {
  return r.brands && r.brands.length > 0 ? [...r.brands] : [r.brand]
}

export function isCrossBrandRelease(r: { brand: BrandKey; brands?: readonly BrandKey[] }): boolean {
  return r.brand === "cross_brand" || (r.brands?.length ?? 0) > 1
}

export function matchesBrandFilter(
  brands: readonly BrandKey[],
  filter: BrandFilterKey | BrandKey,
  options?: { strictOther?: boolean },
): boolean {
  if (filter === "all") return true
  if (filter === "other") {
    const strict = options?.strictOther ?? true
    return strict
      ? brands.length > 0 && brands.every(b => OTHER_BRANDS.includes(b))
      : brands.some(b => OTHER_BRANDS.includes(b))
  }
  return brands.includes(filter)
}

export function parseBrandFilter(raw: string | null | undefined): BrandFilterKey {
  if (!raw || raw === "all") return "all"
  if (raw === "other") return "other"
  if ((CORE_BRAND_ORDER as readonly string[]).includes(raw)) return raw as CoreBrandKey
  if ((OTHER_BRANDS as readonly string[]).includes(raw)) return "other"
  return "all"
}

export const AGENCY_META: Record<AgencyKey, { label: string; shortLabel: string }> = {
  "765pro": { label: "765プロダクション", shortLabel: "765PRO" },
  "346pro": { label: "346プロダクション", shortLabel: "346PRO" },
  "315pro": { label: "315プロダクション", shortLabel: "315PRO" },
  "283pro": { label: "283プロダクション", shortLabel: "283PRO" },
  hatsuboshi: { label: "初星学園", shortLabel: "初星学園" },
  "876pro": { label: "876プロダクション", shortLabel: "876PRO" },
  "961pro": { label: "961プロダクション", shortLabel: "961PRO" },
}

export const AGENCY_ORDER: AgencyKey[] = [
  "765pro",
  "346pro",
  "315pro",
  "283pro",
  "hatsuboshi",
  "876pro",
  "961pro",
]

export const CATALOG_RE =
  /(?:COC[CXZ]|COZ[CX]|CO[XB]C|SACX|XT|TDCD|EYCA|LAC[AMZ]|LAB[XMZ]|LZM|LZC|BCXA|BCBA|ASNE|ASN|BNE|BNG|GNCA|ANZX|ANZB)[-_]?\d{3,6}/gi

export const OFFVOCAL_RE =
  /off\s*vocal|オリジナル[・\s]*カラオケ|カラオケ|karaoke|instrumental|\binst\.?\b/i

export const DRAMA_RE =
  /ドラマ(?!ティック)|\bdrama\b|番外編|プロローグ|エピローグ|トーク|\btalk\b|ミニドラマ|オーディオドラマ|ご挨拶|ボーナス[・\s]*ドラマ|連続ラジオ小説|ラジオ小説|music\s*video|making\s*of|特典映像|^ボーナス[・\s]*トラック\d*$/i

const BONUS_TAG_RE = /\s*[\[\(（【]\s*bonus\s*track\s*[\]\)）】]\s*|\s*※\s*bonus\s*track\s*/gi
const MASTER_VER_RE = /[\(\[（【]?\s*(?:M@STER|Starlight\s*Master)\s*VERSION\s*[\)\]）】]?/gi
const TRACK_TIEIN_NOTE_RE = /\s*[\(（]\s*(?:TVアニメ|アニメ|ゲーム|劇場版|Webアニメ)『[^』]+』[^)）]*[\)）]\s*/gi
const TRACK_RUBY_PREFIX_RE = /ルビ[:：]\s*/gi
const TRACK_TRAILING_FIVESTARS_RE = /\s+THE\s+IDOLM@STER\s+FIVE\s+STARS!+$/i

// 排除真正的演唱会实录 / MOIW / 钢琴改编 / 交响音乐会等非原版录音目录参与普通 CD 匹配与流媒体同曲关联
// 注意：绝不裸匹配 \blive\b，否则会误杀 MILLION LIVE! / LIVE THE@TER / MASTER LIVE 等正常录音室专辑目录
export const NON_ORIGINAL_AUDIO_RE =
  /moiw|blu-?ray\s*audio|live\s*(?:audio|bd|blu-?ray)|ライブ音源|orchestra\s*concert|piano\s*collection|\borchestra\b|non-stop\s*mix|8-?bit/i

const VARIANT_QUALIFIERS: Array<[string, RegExp]> = [
  ["offvocal", OFFVOCAL_RE],
  ["game_ver", /game\s*ver|ゲーム\s*ver|ゲームバージョン|game\s*size/i],
  ["solo", /solo\s*ver|ソロ[・\s]*リミックス|ソロ\s*ver|ソロバージョン/i],
  ["remix", /remix|リミックス|arrange|アレンジ|8-?bit|piano\s*ver|acoustic/i],
  ["live", /\blive\b|ライブ|＠.*公演|ツアー/i],
  ["short", /short\s*ver|ショート|tv\s*size|\bedit\b/i],
  ["char_ver", /[\(\[「【][^)\]」】]{1,25}\s*(?:ver\.?|バージョン)[\)\]」】]/i],
]

export function isOffVocalTitle(title: string): boolean {
  return OFFVOCAL_RE.test(title.normalize("NFKC"))
}

export function isDramaTitle(title: string): boolean {
  return DRAMA_RE.test(title.normalize("NFKC"))
}

export function normText(input: string | null | undefined): string {
  if (!input) return ""
  let s = input.normalize("NFKC").toLowerCase()
  s = s.replace(BONUS_TAG_RE, "")
  s = s.replace(/俠/g, "侠").replace(/髙/g, "高").replace(/﨑/g, "崎").replace(/[邊邉]/g, "辺")
  s = s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
  s = s.replace(/[\s\u3000・･!！?？「」『』【】()（）\[\]～〜~ー\-_.,:：/／&＆"'☆♡♪★◎●○◆◇■□※]+/g, "")
  return s
}

const ALBUM_WORK_PREFIX_RE =
  /^(?:(?:TVアニメ|アニメ|GAME|ゲーム|劇場版|アプリ|ラジオ|Webアニメ)\s*)?『[^』]{3,60}』\s*(?=\S)/i

export function cleanOfficialAlbumTitleForTag(title: string): string {
  const nfkc = (title || "").normalize("NFC").trim()
  const stripped = nfkc.replace(ALBUM_WORK_PREFIX_RE, "").trim()
  return stripped.replace(/^THE\s+(?:iDOLM@STER|IDOLM＠STER)(?=\s|$)/, "THE IDOLM@STER")
}

export function normAlbumCore(input: string | null | undefined): string {
  if (!input) return ""
  let s = input.normalize("NFKC").trim()
  // 剥离 Lantis / 官网常见的开头作品书名号前缀（如『アイドルマスター ミリオンライブ! シアターデイズ』、GAME『...』、TVアニメ『...』）
  s = s.replace(ALBUM_WORK_PREFIX_RE, "")
  s = s.replace(/^the\s+idolm@ster\s+/i, "")
  s = s.replace(/^(?:cinderella\s+girls|million\s+live!?|shiny\s+colors|sidem)\s+/i, "")
  s = s.replace(/^アイドルマスター\s*(?:シンデレラガールズ|ミリオンライブ!|シャイニーカラーズ|SideM)?\s*/, "")
  return normText(s)
}

/**
 * 严格同录音曲目键：仅允许 (M@STER VERSION) 与无后缀原版互通，
 * 其他任何版本限定词（Solo / Game Ver / Off Vocal / Remix / LIVE / 角色 Ver）必须两边一致。
 */
export function strictSongKey(title: string | null | undefined): string {
  const nfkc = (title || "")
    .normalize("NFKC")
    .replace(BONUS_TAG_RE, "")
    .replace(TRACK_TIEIN_NOTE_RE, "")
    .replace(TRACK_RUBY_PREFIX_RE, "")
    .replace(TRACK_TRAILING_FIVESTARS_RE, "")
  const withoutMaster = nfkc.replace(MASTER_VER_RE, "")
  const quals: string[] = []
  for (const [name, pat] of VARIANT_QUALIFIERS) {
    if (pat.test(withoutMaster)) {
      quals.push(name)
    }
  }
  const base = normText(withoutMaster)
  if (!base) return ""
  return `${base}|${quals.sort().join(",")}`
}

export function strictSongParts(key: string): { base: string; quals: string } {
  const idx = key.indexOf("|")
  if (idx < 0) return { base: key, quals: "" }
  return { base: key.slice(0, idx), quals: key.slice(idx + 1) }
}

export const NON_SONG_STAGE_RE =
  /^(?:mc\s*\d*|overture|opening|ending|encore(?:\s*\d+)?$|vtr|interlude|prologue|epilogue|pv|cm|spot|trailer|teaser|digest)\b|^(?:mc|vtr)\d|^(?!(?:オープニング|エンディング)[・\s]*テーマ)(?:オープニング|エンディング|アンコール|幕間|挨拶|開演前|終演後|開演|終演|朗読|オーディオコメンタリー|メイキング|ダイジェスト|特典映像)(?:$|[\s　0-9０-９\-–—~〜「『\(\[（【!！退場の劇])|(?:ジングル|ナレーション|ボイスストーリー|モノローグ|カーテンコール|メイキング|ダイジェスト|オーディオコメンタリー|インタビュー|バラエティ|開演前|終演後|影ナレ|コーナー|の巻$|dj\s*inter|公開録音|\btalks?\b|(?<![a-z])(?:mc|vtr)(?![a-z]))/i

export const NON_SONG_DRAMA_RE =
  /(?:ジングル|ナレーション|ボイスストーリー|モノローグ|カーテンコール|メイキング|ダイジェスト|オーディオコメンタリー|インタビュー|バラエティ|開演前|終演後|影ナレ|コーナー|の巻$|dj\s*inter|公開録音|\btalks?\b|(?<![a-z])(?:mc|vtr)(?![a-z]))/i

export const VARIANT_KIND_ORDER: SongVariantKind[] = [
  "original",
  "solo",
  "unit",
  "size",
  "remix",
  "live",
  "other",
  "offvocal",
]

export const VARIANT_KIND_LABEL: Record<SongVariantKind, string> = {
  original: "原版",
  solo: "Solo",
  unit: "角色 / 组合版",
  size: "Game / Short",
  remix: "Remix / 改编",
  live: "LIVE",
  other: "其他版本",
  offvocal: "Off Vocal",
}

const PURE_MASTER_TAG_RE = /^(?:M@STER|Starlight\s*Master)\s*VERSION$/i
const VARIANT_BRACKET_RE =
  /(?:ver\.?|version|バージョン|ヴァージョン|ソロ|solo|game|ゲーム|short|ショート|tv\s*size|tv\s*サイズ|movie|anime|アニメ|full\b|edit\b|long\b|remix|リミックス|arrange|アレンジ|re-?arrange|mix\b|piano|acoustic|8-?bit|live|ライブ|another|アナザー|re-?rec|remaster|rem@ster|m@ster|starlight\s*master|bonus\s*track|オリジナル新曲|用新曲|新曲$|カバー曲|歌[:：]|feat\.|new\s*generations|single\b|album\b|extended|inst\.?|instrumental|カラオケ|off\s*vocal|オフボーカル|伴奏)/i

export interface ParsedSongVariant {
  baseTitle: string
  baseNorm: string
  variantTags: string[]
  variantKind: SongVariantKind
  variantLabel: string
  variantKey: string
}

export function parseSongVariant(rawTitle: string | null | undefined, mediaType?: MediaType): ParsedSongVariant {
  let s = (rawTitle || "").normalize("NFKC").trim()
  const tags: string[] = []

  s = s
    .replace(BONUS_TAG_RE, " ")
    .replace(TRACK_TIEIN_NOTE_RE, " ")
    .replace(TRACK_RUBY_PREFIX_RE, "")
    .replace(TRACK_TRAILING_FIVESTARS_RE, "")
    .replace(/\s*[*＊※†‡]+\s*$/, "")
    .trim()

  let prev: string
  do {
    prev = s

    // 1. Trailing bracketed (...) or [...] — run BEFORE unbracketed 歌: so (歌:...) keeps balanced parens
    let m = s.match(/\s*([\(\[])\s*([^\(\)\[\]]{1,80})\s*([\)\]])\s*$/)
    if (m && m.index && m.index > 0) {
      const open = m[1], inner = m[2].trim(), close = m[3]
      const matchedPair = (open === "(" && close === ")") || (open === "[" && close === "]")
      if (matchedPair) {
        const isBdPerformer = open === "[" && (mediaType === "Blu-ray" || mediaType === "DVD") && !s.slice(0, m.index).endsWith(":")
        if (VARIANT_BRACKET_RE.test(inner) || isBdPerformer) {
          tags.unshift(inner)
          s = s.slice(0, m.index).trim()
          continue
        }
      }
    }

    // 2. Trailing unbracketed 歌:... (must not start inside an unclosed opening bracket)
    m = s.match(/(?:[\s　]*|(?<=[\)\]」』]))(?<![\(\[])(歌[:：][^)\]]+)$/i)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }

    // 3. Trailing unbracketed Off Vocal / オリジナル・カラオケ / Instrumental
    m = s.match(/[\s　]*((?:オリジナル[・\s]*)?カラオケ|off\s*vocal(?:\s*ver\.?)?)\s*$/i)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/(?:[\s　]+|(?<=[\)\]」』!！?？]))(instrumental|inst\.?)\s*$/i)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }

    // 4. Trailing unbracketed Solo Remix / Solo Ver / XXX VER.
    m = s.match(/(?:[\s　]+|(?<=[\)\]」』]))([^\s\(\[\)\]「」『』]{1,30}\s*(?:ソロ[・\s]*リミックス|ソロ\s*ver\.?|solo\s*ver\.?))\s*$/i)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }
    m = s.match(/(?:[\s　]+|(?<=[\)\]」』]))([^\s\(\[\)\]「」『』]{1,25}\s+(?:ver\.?|version))\s*$/i)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }

    // 5. Trailing dashed remix/mix/ver/instrumental: e.g. "-ESTi Remix-", "-Instrumental-"
    m = s.match(/\s*[-–—~〜]\s*([^-–—~〜]{0,50}?(?:remix|リミックス|mix|ver\.?|version|arrange|アレンジ|instrumental|off\s*vocal|カラオケ|\binst\.?\b)[^-–—~〜]*)\s*[-–—~〜]\s*$/i)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }

    // 6. Trailing wave-dash singer list: e.g. "魔法をかけて!〜春香・雪歩・律子〜"
    m = s.match(/\s*[~〜]\s*([^~〜]{1,40}・[^~〜]{1,40})\s*[~〜]\s*$/)
    if (m && m.index && m.index > 0) {
      tags.unshift(m[1].trim())
      s = s.slice(0, m.index).trim()
      continue
    }

    // 7. Unwrap outer 「...」 if variant tags were stripped
    if (tags.length > 0 && /^「[^」]+」$/.test(s)) {
      s = s.slice(1, -1).trim()
      continue
    }
  } while (s !== prev)

  const baseNorm = normText(s)
  const isOffVocal = OFFVOCAL_RE.test((rawTitle || "").normalize("NFKC"))
  const isVideo = mediaType === "Blu-ray" || mediaType === "DVD"
  const meaningful = tags.filter((t) => !PURE_MASTER_TAG_RE.test(t) && !/^(?:オリジナル新曲|用新曲|新曲|カバー曲)$/i.test(t))
  const joined = meaningful.join(" ")

  let variantKind: SongVariantKind
  if (isOffVocal) {
    variantKind = "offvocal"
  } else if (/(?:ソロ|solo)/i.test(joined)) {
    variantKind = "solo"
  } else if (/(?:remix|リミックス|arrange|アレンジ|re-?arrange|rem@ster|\bmix\b|piano|acoustic|8-?bit|another|アナザー)/i.test(joined)) {
    variantKind = "remix"
  } else if (isVideo || /(?:\blive\b|ライブ|公演|ツアー|tour)/i.test(joined)) {
    variantKind = "live"
  } else if (/(?:game|ゲーム|short|ショート|tv\s*size|tv\s*サイズ|movie|anime|アニメ|\bfull\b|\bedit\b|\blong\b|extended)/i.test(joined)) {
    variantKind = "size"
  } else if (!meaningful.length) {
    variantKind = "original"
  } else if (/(?:japanese|english|chinese|korean|single|album|original|re-?rec|remaster|\bbgm\b)/i.test(joined)) {
    variantKind = "other"
  } else {
    variantKind = "unit"
  }

  let variantLabel: string
  let variantKey: string
  if (variantKind === "original") {
    variantLabel = "原版"
    variantKey = "original"
  } else if (variantKind === "offvocal") {
    const nonOff = meaningful.filter((t) => !OFFVOCAL_RE.test(t))
    variantLabel = nonOff.length ? `${nonOff.join(" / ")} (Off Vocal)` : "Off Vocal"
    variantKey = "offvocal:" + normText(nonOff.join(" "))
  } else if (variantKind === "live") {
    variantLabel = meaningful.length ? meaningful.join(" / ") : "LIVE"
    variantKey = "live:" + normText(meaningful.join(" "))
  } else {
    variantLabel = meaningful.join(" / ") || VARIANT_KIND_LABEL[variantKind]
    variantKey = `${variantKind}:${normText(meaningful.join(" "))}`
  }

  return { baseTitle: s, baseNorm, variantTags: meaningful, variantKind, variantLabel, variantKey }
}

/**
 * 提取系列卷号（如 "01", "15", "Vol.2"），防止把 15 卷模糊误匹配到 01 卷。
 */
export function extractSeriesVolumeNumbers(title: string): string[] {
  const nfkc = title.normalize("NFKC")
  // 排除年份 (2005-2035)、765/876/961/315/283 企划号、U149、1st/2nd 等
  const cleaned = nfkc.replace(/\b(?:20\d{2}|765|876|961|315|283|149|346)\b/g, " ")
  const matches = cleaned.match(/(?:vol\.?\s*|no\.?\s*|#|\b)(\d{1,3})\b/gi) || []
  const nums = matches
    .map((m) => m.replace(/\D/g, ""))
    .filter((d) => d.length > 0)
    .map((d) => String(Number.parseInt(d, 10)))
  return Array.from(new Set(nums))
}

export function extractPrimaryCatalogBase(catalog: string): string {
  const nfkc = (catalog || "").normalize("NFKC").trim().toUpperCase().replace(/_/g, "-")
  const beforeRange = nfkc.split(/[～〜~→]/)[0]
  // 剥离尾部连字符区间后缀（如 COCC-18293-5 -> COCC-18293，LABX-8814-8816 -> LABX-8814）
  const m = beforeRange.match(/^([A-Z]{2,5}-\d{3,6})(?:-\d{1,6})?$/)
  return m ? m[1] : beforeRange
}

/**
 * 展开多盘/连号品番区间（如 COCC-18132~4 / COCC-18132-4 -> [COCC-18132, COCC-18133, COCC-18134]），
 * 用于匹配 Columbia 多盘合页（如 CINDERELLA MASTER 046-072、MASTER ARTIST 2）及多碟专辑。
 */
export function expandCatalogRange(catalog: string): string[] {
  const nfkc = (catalog || "").normalize("NFKC").trim().toUpperCase().replace(/_/g, "-")
  if (!nfkc) return []
  const m = nfkc.match(/^([A-Z]{2,5})-(\d{3,6})\s*[～〜~→\-]\s*(\d{1,6})$/)
  if (m) {
    const prefix = m[1]
    const startStr = m[2]
    const endSuffix = m[3]
    const startNum = Number.parseInt(startStr, 10)
    const endStr =
      endSuffix.length < startStr.length
        ? startStr.slice(0, startStr.length - endSuffix.length) + endSuffix
        : endSuffix
    const endNum = Number.parseInt(endStr, 10)
    if (Number.isFinite(startNum) && Number.isFinite(endNum) && endNum > startNum && endNum - startNum <= 10) {
      const out: string[] = []
      for (let n = startNum; n <= endNum; n++) {
        out.push(`${prefix}-${String(n).padStart(startStr.length, "0")}`)
      }
      return out
    }
  }
  const base = extractPrimaryCatalogBase(nfkc)
  return base ? [base] : []
}

export function extractCatalogNumbersFromText(input: string): string[] {
  const nfkc = (input || "").normalize("NFKC")
  const found: string[] = []
  const seen = new Set<string>()
  for (const m of nfkc.matchAll(CATALOG_RE)) {
    const val = extractPrimaryCatalogBase(m[0])
    if (val && !seen.has(val)) {
      seen.add(val)
      found.push(val)
    }
  }
  return found
}

export function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0

  const bigramsA = new Map<string, number>()
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2)
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1)
  }

  let intersection = 0
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2)
    const count = bigramsA.get(bg) || 0
    if (count > 0) {
      intersection++
      bigramsA.set(bg, count - 1)
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1))
}

