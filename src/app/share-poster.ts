import type { CoverSprite } from "../components"
import type { BrandKey, OfficialReleaseDetail } from "../core"

const accents: Record<BrandKey, string> = {
  "765pro": "#f43f5e", dearly_stars: "#f472b6", cinderella_girls: "#0ea5e9",
  million_live: "#f59e0b", sidem: "#10b981", shiny_colors: "#06b6d4",
  gakuen: "#f97316", va_liv: "#6366f1", cross_brand: "#a855f7"
}

type Context = CanvasRenderingContext2D

function roundRectPath(ctx: Context, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r)
  } else {
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }
}

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise(resolve => {
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })
}

const OPEN_PUNCT = new Set(["(", "（", "[", "【", "「", "『", "〜", "～"])
const CLOSE_PUNCT = new Set([")", "）", "]", "】", "」", "』", "!", "！", "?", "？", "。", "、", ".", ",", "〜", "～", "・"])

function tokenizeTitle(text: string): string[] {
  const raw = text.trim().match(/[A-Za-z0-9@&'._+-]+(?:[!！?？]*)|\s+|./gu) || []
  const tokens: string[] = []
  for (const part of raw) {
    if (/^\s+$/.test(part)) {
      if (tokens.length && !tokens[tokens.length - 1].endsWith(" ")) tokens.push(" ")
      continue
    }
    if (CLOSE_PUNCT.has(part) && tokens.length && tokens[tokens.length - 1] !== " ") {
      tokens[tokens.length - 1] += part
    } else {
      tokens.push(part)
    }
  }
  const merged: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (OPEN_PUNCT.has(tokens[i]) && i + 1 < tokens.length && tokens[i + 1] !== " ") {
      merged.push(tokens[i] + tokens[i + 1])
      i++
    } else {
      merged.push(tokens[i])
    }
  }
  return merged
}

function breakLongToken(ctx: Context, token: string, width: number): [string, string] {
  let head = ""
  const chars = Array.from(token)
  for (let i = 0; i < chars.length; i++) {
    if (ctx.measureText(head + chars[i]).width > width && head) {
      return [head, chars.slice(i).join("")]
    }
    head += chars[i]
  }
  return [head, ""]
}

function ellipsize(ctx: Context, text: string, width: number): string {
  const chars = Array.from(text.trim())
  while (chars.length && ctx.measureText(chars.join("").trimEnd() + "…").width > width) chars.pop()
  return chars.join("").trimEnd() + "…"
}

function wrapText(ctx: Context, text: string, width: number, limit: number): { lines: string[]; truncated: boolean } {
  const trimmed = text.trim()
  if (!trimmed) return { lines: [""], truncated: false }
  if (limit === 1) {
    return ctx.measureText(trimmed).width <= width
      ? { lines: [trimmed], truncated: false }
      : { lines: [ellipsize(ctx, trimmed, width)], truncated: true }
  }
  const tokens = tokenizeTitle(trimmed)
  const lines: string[] = []
  let line = ""
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    if (!line && tok === " ") continue
    const candidate = line + tok
    if (ctx.measureText(candidate).width <= width) {
      line = candidate
      continue
    }
    if (line.trim()) {
      if (lines.length === limit - 1) {
        return { lines: [...lines, ellipsize(ctx, line + tok + tokens.slice(i + 1).join(""), width)], truncated: true }
      }
      lines.push(line.trimEnd())
      line = tok === " " ? "" : tok
      while (line && ctx.measureText(line).width > width) {
        if (lines.length === limit - 1) {
          return { lines: [...lines, ellipsize(ctx, line + tokens.slice(i + 1).join(""), width)], truncated: true }
        }
        const [head, rest] = breakLongToken(ctx, line, width)
        lines.push(head)
        line = rest
      }
    } else {
      let rest = tok
      while (rest && ctx.measureText(rest).width > width) {
        if (lines.length === limit - 1) {
          return { lines: [...lines, ellipsize(ctx, rest + tokens.slice(i + 1).join(""), width)], truncated: true }
        }
        const [head, tail] = breakLongToken(ctx, rest, width)
        lines.push(head)
        rest = tail
      }
      line = rest
    }
  }
  if (line.trim()) {
    if (lines.length >= limit) {
      const last = lines.pop() || ""
      return { lines: [...lines, ellipsize(ctx, last + " " + line.trim(), width)], truncated: true }
    }
    lines.push(line.trimEnd())
  }
  return { lines: lines.length ? lines : [""], truncated: false }
}

function wrap(ctx: Context, text: string, width: number, limit: number) {
  return wrapText(ctx, text, width, limit).lines
}

export async function renderAlbumPoster({detail, cover, qrBase64, theme, hasEnrichment}: {
  detail: OfficialReleaseDetail
  cover: string | CoverSprite | null
  qrBase64?: string
  theme: "dark" | "light"
  hasEnrichment?: boolean
}): Promise<string> {
  const [art, qr] = await Promise.all([
    loadImage(typeof cover === "string" ? cover : cover?.url),
    loadImage(qrBase64 && (qrBase64.startsWith("data:") ? qrBase64 : "data:image/png;base64," + qrBase64))
  ])
  const canvas = document.createElement("canvas")
  canvas.width = 720
  canvas.height = 960
  const ctx = canvas.getContext("2d")!
  const dark = theme === "dark"
  const accent = accents[detail.brand]
  const ink = dark ? "#f1f5f9" : "#0f172a"
  const muted = dark ? "#94a3b8" : "#475569"
  const fill = dark ? "#ffffff0b" : "#ffffffac"
  const border = dark ? "#ffffff20" : "#0f172a18"
  const heading = "IM@S 唱片目录"
  const sans = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif'
  function font(size: number, weight = 400, family = sans) {
    ctx.font = weight + " " + size + "px " + family
  }
  function write(text: string, x: number, y: number, color = ink, align: CanvasTextAlign = "left") {
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(text, x, y)
  }
  function card(x: number, y: number, w: number, h: number, r: number, color = fill) {
    roundRectPath(ctx, x, y, w, h, r)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = border
    ctx.stroke()
  }

  const background = ctx.createLinearGradient(0, 0, 0, 960)
  background.addColorStop(0, dark ? "#0d1526" : "#f8fafc")
  background.addColorStop(1, dark ? "#111c33" : "#eef4fb")
  ctx.fillStyle = background
  ctx.fillRect(0, 0, 720, 960)
  const glow = ctx.createRadialGradient(665, 0, 0, 665, 0, 420)
  glow.addColorStop(0, accent + "29")
  glow.addColorStop(1, accent + "00")
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 720, 960)
  ctx.beginPath()
  ctx.arc(54, 53, 8, 0, 2 * Math.PI)
  ctx.fillStyle = accent
  ctx.fill()
  font(23, 700)
  write(heading, 76, 61)
  font(17, 600, "monospace")
  write("IM@S DISCOGRAPHY", 674, 59, muted, "right")

  if (art && cover) {
    ctx.save()
    roundRectPath(ctx, 46, 104, 180, 180, 18)
    ctx.clip()
    const {naturalWidth: w, naturalHeight: h} = art
    if (typeof cover === "string") {
      const size = Math.min(w, h)
      ctx.drawImage(art, (w - size) / 2, (h - size) / 2, size, size, 46, 104, 180, 180)
    } else {
      const sw = w / cover.cols, sh = h / cover.rows
      ctx.drawImage(art, cover.col * sw, cover.row * sh, sw, sh, 46, 104, 180, 180)
    }
    ctx.restore()
  } else {
    card(46, 104, 180, 180, 18, accent + "1a")
    font(18, 700)
    const lines = wrap(ctx, detail.title, 148, 4)
    lines.forEach((line, i) => write(line, 136, 201 + (i - (lines.length - 1) / 2) * 24, ink, "center"))
  }

  font(17, 600)
  function pill(label: string, x: number, color: string) {
    const width = Math.ceil(ctx.measureText(label).width) + 28
    card(x, 104, width, 32, 16, color)
    write(label, x + 14, 126)
    return x + width
  }
  const brandEnd = pill(detail.brandLabel, 252, accent + "24")
  pill(detail.mediaType, brandEnd + 10, fill)
  font(28, 700)
  let titleWrap = wrapText(ctx, detail.title, 422, 3)
  let titleStep = 35
  let titleTop = 173
  if (titleWrap.truncated) {
    font(24, 700)
    titleWrap = wrapText(ctx, detail.title, 422, 3)
    titleStep = 31
    titleTop = 171
  }
  titleWrap.lines.forEach((line, i) => write(line, 252, titleTop + i * titleStep))
  font(18, 500)
  const date = detail.releaseDate || detail.releaseDateRaw
  const dateText = wrap(ctx, date, detail.catalogNumbers[0] ? 210 : 422, 1)[0]
  write(dateText, 252, 280, muted)
  const catalogX = dateText ? 276 + ctx.measureText(dateText).width : 252
  write(wrap(ctx, detail.catalogNumbers[0] || "", 674 - catalogX, 1)[0], catalogX, 280, muted)

  card(46, 320, 628, 400, 22)
  font(24, 700)
  write("收录曲目精选", 76, 372)
  font(19)
  write(`共 ${detail.tracks.length} 首`, 644, 371, muted, "right")
  const main = detail.tracks.filter(track => !track.isOptional)
  const tracks = main.length ? main : detail.tracks
  tracks.slice(0, 5).forEach((track, i) => {
    const y = 396 + 61 * i
    ctx.fillStyle = border
    ctx.fillRect(76, y, 568, 1)
    font(20, 600, "monospace")
    write(String(i + 1).padStart(2, "0"), 76, y + 38, muted)
    font(22, 500)
    write(wrap(ctx, track.title, 520, 1)[0], 124, y + 38)
  })

  if (qr) {
    card(530, 758, 144, 144, 16, "#ffffff")
    ctx.drawImage(qr, 540, 768, 124, 124)
  } else {
    card(46, 758, 628, 164, 22)
  }
  const x = qr ? 46 : 76
  font(25, 700)
  write(qr ? "扫码直达本页" : heading, x, 791)
  font(19)
  write(qr ? "哔哩哔哩 App 扫码查看详情" : "正式上线后此处自动嵌入直达二维码", x, 824, muted)
  font(17)
  write("非官方非商业资料索引", x, 867, muted)
  if (hasEnrichment) write("部分数据来自 ふじわらはじめ (CC BY-NC 4.0)", x, 894, muted)

  const png = canvas.toDataURL("image/png")
  return png.length > 1_800_000 ? canvas.toDataURL("image/jpeg", 0.92) : png
}
