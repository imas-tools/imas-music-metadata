import type { BrandKey, MediaType, OfficialReleaseSummary } from "./types"

function parseCatalogKey(raw: string): { prefix: string; num: number; rest: string } {
  const norm = raw.normalize("NFKC").trim().toUpperCase()
  const match = norm.match(/^([A-Z]+)[-_ ]?(\d+)(.*)$/)
  if (match) {
    return { prefix: match[1], num: Number(match[2]), rest: match[3] }
  }
  return { prefix: norm, num: Number.MAX_SAFE_INTEGER, rest: "" }
}

export function compareCatalogStrings(a: string, b: string): number {
  const ka = parseCatalogKey(a)
  const kb = parseCatalogKey(b)
  if (ka.prefix !== kb.prefix) return ka.prefix.localeCompare(kb.prefix, "en")
  if (ka.num !== kb.num) return ka.num - kb.num
  return ka.rest.localeCompare(kb.rest, "en", { numeric: true, sensitivity: "base" })
}

export function primaryCatalogNumber(release: Pick<OfficialReleaseSummary, "catalogNumbers">): string {
  const cats = (release.catalogNumbers ?? []).map(c => c.trim()).filter(Boolean)
  if (!cats.length) return ""
  return cats.reduce((best, cur) => (compareCatalogStrings(cur, best) < 0 ? cur : best))
}

/**
 * 系列内部按品番自然升序排序（前缀字母 → 数字大小 → 后缀）；
 * 无品番发行物（如部分数字配信/学园企划）排在有品番之后，按发行日与 slug 稳定排序。
 */
export function compareReleasesByCatalog(
  a: Pick<OfficialReleaseSummary, "catalogNumbers" | "releaseDate" | "slug">,
  b: Pick<OfficialReleaseSummary, "catalogNumbers" | "releaseDate" | "slug">,
): number {
  const ca = primaryCatalogNumber(a)
  const cb = primaryCatalogNumber(b)
  if (ca && cb) {
    const diff = compareCatalogStrings(ca, cb)
    if (diff !== 0) return diff
  } else if (ca || cb) {
    return ca ? -1 : 1
  }
  const da = a.releaseDate || "9999-99-99"
  const db = b.releaseDate || "9999-99-99"
  if (da !== db) return da.localeCompare(db)
  return a.slug.localeCompare(b.slug, "en", { numeric: true, sensitivity: "base" })
}

/**
 * 为各品牌发行物解析干净、贴近官网 Discography 分栏习惯的系列名称。
 * 优先采用官网 HTML/JS 抓到的 series；缺失时按各品牌官方命名规范归类。
 */
export function resolveSeriesName(
  brand: BrandKey,
  rawSeries: string,
  title: string,
  mediaType: MediaType,
  releaseDate: string,
): string {
  const cleanedRaw = (rawSeries || "")
    .normalize("NFKC")
    .replace(/^[■・\s]+/, "")
    .replace(/^THE\s+IDOLM@STER\s+(?:MILLION\s+LIVE!?\s+|SideM\s+|SHINY\s+COLORS\s+|CINDERELLA\s+GIRLS\s+)?/i, "")
    .trim()

  if (cleanedRaw && cleanedRaw.length <= 60) {
    return cleanedRaw
  }

  const t = (title || "").normalize("NFKC")

  if (brand === "shiny_colors") {
    const patterns: Array<[RegExp, string]> = [
      [/BRILLI@NT\s+WING/i, "BRILLI@NT WING"],
      [/FR@GMENT\s+WING/i, "FR@GMENT WING"],
      [/GR@DATE\s+WING/i, "GR@DATE WING"],
      [/L@YERED\s+WING/i, "L@YERED WING"],
      [/PANOR@MA\s+WING/i, "PANOR@MA WING"],
      [/\bCANVAS\b/i, "CANVAS"],
      [/\bECHOES\b/i, "ECHOES"],
      [/円環\s*-?Halo\s+around-?/i, "円環 -Halo around-"],
      [/COLORFUL\s+FE@THERS/i, "COLORFUL FE@THERS"],
      [/HOPEFUL\s+FE@THERS/i, "HOPEFUL FE@THERS"],
      [/Song\s+for\s+Prism/i, "Song for Prism"],
      [/SOLO\s+COLLECTION|Solo\s+Live\s+Collection/i, "SOLO COLLECTION"],
      [/Synthe-Side/i, "Synthe-Side"],
      [/OFF\s+VOCAL\s+COLLECTION/i, "OFF VOCAL COLLECTION"],
      [/FUTURITY\s+SMILE|SWEET\s+STEP|SNOW\s+FLAKES|COLORFUL\s+DAYS/i, "SEASON / ANNIVERSARY"],
      [/283\s+Production|MUSICAL\s+Performance|XXXX\s+Performance/i, "283 Production Special"],
      [/ツバサグラビティ|プリズムフレア|ANIMATION|アニメ/i, "ANIMATION"],
      [/SHINY\s+PRISM|シャイニーカラーズ/i, "OTHER"],
    ]
    for (const [pat, name] of patterns) {
      if (pat.test(t)) return name
    }
    return "OTHER"
  }

  if (brand === "cinderella_girls") {
    const patterns: Array<[RegExp, string]> = [
      [/STARLIGHT\s+MASTER\s+CRYSTAL\s+QUALIA/i, "STARLIGHT MASTER CRYSTAL QUALIA"],
      [/STARLIGHT\s+MASTER\s+HEART\s+TICKER/i, "STARLIGHT MASTER HEART TICKER!"],
      [/STARLIGHT\s+MASTER\s+PLATINUM\s+NUMBER/i, "STARLIGHT MASTER PLATINUM NUMBER"],
      [/STARLIGHT\s+MASTER\s+R\/LOCK\s+ON/i, "STARLIGHT MASTER R/LOCK ON!"],
      [/STARLIGHT\s+MASTER\s+GOLD\s+RUSH/i, "STARLIGHT MASTER GOLD RUSH!"],
      [/STARLIGHT\s+MASTER\s+for\s+the\s+NEXT/i, "STARLIGHT MASTER for the NEXT!"],
      [/STARLIGHT\s+MASTER\s+COLLABORATION/i, "STARLIGHT MASTER COLLABORATION!"],
      [/STARLIGHT\s+MASTER/i, "STARLIGHT MASTER"],
      [/CINDERELLA\s+MASTER\s+NUMBER\s+ONE/i, "CINDERELLA MASTER NUMBER ONE!"],
      [/jewelries!/i, "CINDERELLA MASTER jewelries!"],
      [/U149\s+ANIMATION\s+MASTER/i, "U149 ANIMATION MASTER"],
      [/LITTLE\s+STARS!/i, "LITTLE STARS!"],
      [/MASTER\s+SEASONS/i, "MASTER SEASONS"],
      [/ANIMATION\s+PROJECT/i, "ANIMATION PROJECT"],
      [/STARLIGHT\s+STAGE|デレステ/i, "STARLIGHT STAGE"],
      [/IDOL\s+WORLD\s+SUPER\s+FESTIVAL|会場オリジナル|ORIGINAL\s+CD/i, "EVENT / ORIGINAL CD"],
      [/CINDERELLA\s+MASTER/i, "CINDERELLA MASTER"],
    ]
    for (const [pat, name] of patterns) {
      if (pat.test(t)) return name
    }
    return "SPECIAL / OTHER"
  }

  if (brand === "765pro" || brand === "dearly_stars") {
    const patterns: Array<[RegExp, string]> = [
      [/MASTER\s+ARTIST\s+4/i, "MASTER ARTIST 4"],
      [/MASTER\s+ARTIST\s+3/i, "MASTER ARTIST 3"],
      [/MASTER\s+ARTIST\s+2/i, "MASTER ARTIST 2"],
      [/MASTER\s+ARTIST/i, "MASTER ARTIST"],
      [/STELLA\s+MASTER/i, "STELLA MASTER"],
      [/PLATINUM\s+MASTER/i, "PLATINUM MASTER"],
      [/MASTER\s+PRIMAL/i, "MASTER PRIMAL"],
      [/MASTER\s+SPECIAL/i, "MASTER SPECIAL"],
      [/MASTER\s+LIVE/i, "MASTER LIVE"],
      [/MASTERWORK/i, "MASTERWORK"],
      [/MASTERPIECE/i, "MASTERPIECE"],
      [/ANIM@TION\s+MASTER/i, "ANIM@TION MASTER"],
      [/GRE@TEST\s+BEST/i, "GRE@TEST BEST!"],
      [/DREAM\s+SYMPHONY/i, "DREAM SYMPHONY"],
      [/BEST\s+OF\s+765\+876/i, "BEST OF 765+876=!!"],
      [/PETIT\s+IDOLM@STER|ぷちます/i, "PETIT IDOLM@STER"],
      [/FAMISON\s+8-?BIT/i, "FAMISON 8-BIT"],
      [/RADIO|STATION!!!/i, "RADIO & STATION!!!"],
      [/COVER\s+COLLECTION/i, "COVER COLLECTION"],
      [/THE\s+IDOLM@STER\s+2\b/i, "THE IDOLM@STER 2"],
    ]
    for (const [pat, name] of patterns) {
      if (pat.test(t)) return name
    }
    return "SPECIAL / OTHER"
  }

  if (brand === "gakuen") {
    if (mediaType === "Digital") {
      const y = releaseDate && /^\d{4}/.test(releaseDate) ? releaseDate.slice(0, 4) : "配信"
      return `STREAMING & DL (${y})`
    }
    const patterns: Array<[RegExp, string]> = [
      [/3rd\s+Single/i, "3rd Single"],
      [/2nd\s+Single/i, "2nd Single"],
      [/1st\s+Single/i, "1st Single"],
      [/Duet\s+Song\s+Collection/i, "Duet Song Collection"],
      [/Conceptual\s+Single\s+Collection/i, "Conceptual Single Collection"],
      [/Gravure\s+Solo\s+Collection/i, "Gravure Solo Collection"],
      [/Season\s+Solo\s+Collection/i, "Season Solo Collection"],
      [/Birthday\s+Mini\s+Album|誕生日/i, "Birthday Mini Album"],
      [/オリジナルサウンドトラック|Original\s+Soundtrack/i, "ORIGINAL SOUNDTRACK"],
      [/古今東西ちょちょいのちょい/i, "古今東西ちょちょいのちょい"],
    ]
    for (const [pat, name] of patterns) {
      if (pat.test(t)) return name
    }
    return "ALBUM / COLLECTION"
  }

  if (brand === "va_liv") {
    if (mediaType === "Digital") {
      const y = releaseDate && /^\d{4}/.test(releaseDate) ? releaseDate.slice(0, 4) : "配信"
      return `STREAMING (${y})`
    }
    return "CD / ALBUM"
  }

  if (brand === "cross_brand") {
    if (/STARLIT\s+SEASON/i.test(t)) return "STARLIT SEASON"
    if (/BEST\s+OF\s+765\+876/i.test(t)) return "BEST OF 765+876=!!"
    return "CROSS BRAND / ANNIVERSARY"
  }

  return "OTHER"
}
