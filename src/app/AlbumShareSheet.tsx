import { useEffect, useRef, useState } from "react"
import { Moon, Sun, X } from "lucide-react"
import { ActionButton, type CoverSprite } from "../components"
import type { OfficialReleaseDetail } from "../core"
import { renderAlbumPoster } from "./share-poster"
import { fetchToyQrCode, saveImageToAlbum, shareToyPage, shareToyPicture } from "./toy"

interface Props {
  detail: OfficialReleaseDetail
  cover: string | CoverSprite | null
  hash: string
  hasEnrichment: boolean
  safeAreaBottom: number
  canQrCode: boolean
  canShare: boolean
  canSharePicture: boolean
  canSaveImage: boolean
  onClose: () => void
}

async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    return true
  } catch {
    const field = document.createElement("textarea")
    field.value = url
    field.readOnly = true
    field.style.cssText = "position:fixed;opacity:0;top:0"
    const previous = document.activeElement
    const container = previous?.closest("dialog") ?? document.body
    container.appendChild(field)
    try {
      field.select()
      return document.execCommand("copy")
    } finally {
      field.remove()
      if (previous instanceof HTMLElement) previous.focus()
    }
  }
}

export function AlbumShareSheet({
  detail,
  cover,
  hash,
  hasEnrichment,
  safeAreaBottom,
  canQrCode,
  canShare,
  canSharePicture,
  canSaveImage,
  onClose,
}: Props) {
  const [darkPoster, setDarkPoster] = useState(false)
  const [posterUrl, setPosterUrl] = useState("")
  const [failed, setFailed] = useState(false)
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)
  const request = useRef<ReturnType<typeof fetchToyQrCode> | null>(null)
  const [qr, setQr] = useState<{ base64: string; url: string } | null>()
  const app = canSharePicture || canShare || canSaveImage
  const safeSlug = detail.slug.replace(/[^a-z0-9_-]/gi, "_") || "album"

  // Each opening mounts a new sheet. Reuse the request across effect replays.
  useEffect(() => {
    if (!canQrCode) return
    let active = true
    request.current ??= fetchToyQrCode(hash, 288)
    request.current.then(result => {
      if (active) setQr(result ?? null)
    })
    return () => {
      active = false
    }
  }, [canQrCode, hash])

  useEffect(() => {
    setPosterUrl("")
    setFailed(false)
    if (canQrCode && qr === undefined) return
    let active = true
    renderAlbumPoster({ detail, cover, qrBase64: qr?.base64, theme: darkPoster ? "dark" : "light", hasEnrichment })
      .then(url => {
        if (active) setPosterUrl(url)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [detail, cover, darkPoster, hasEnrichment, canQrCode, qr])

  async function act(action: () => Promise<boolean>, success: string) {
    setBusy(true)
    setStatus("处理中…")
    const ok = await action().catch(() => false)
    setStatus(ok ? success : "操作失败，请稍后重试")
    setBusy(false)
  }

  const base =
    "flex min-h-[44px] flex-1 items-center justify-center rounded-full text-sm font-extrabold transition active:scale-[0.98] disabled:opacity-50"
  const primary = base + " bg-[#fb7299] text-white hover:bg-[#ea5b86]"

  return (
    <dialog
      aria-label="分享专辑"
      ref={node => {
        if (node && !node.open) node.showModal()
      }}
      onClose={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[96dvh] w-full max-w-none overflow-y-auto rounded-t-[28px] border border-[#e6ecf6] bg-white p-0 text-[#1b2130] shadow-xl backdrop:bg-[#1b2130]/45 sm:inset-0 sm:m-auto sm:w-[400px] sm:rounded-[24px]"
    >
      <div className="px-4 pt-2" style={{ paddingBottom: Math.max(16, safeAreaBottom) }}>
        <div className="mx-auto h-1 w-10 rounded-full bg-[#d7dfee] sm:hidden" />
        <header className="flex items-center gap-2 py-2.5">
          <h2 className="font-display mr-auto font-black">分享专辑</h2>
          <button
            type="button"
            className="flex items-center gap-1 rounded-full bg-[#eef2f9] px-3 py-1.5 text-xs font-bold text-[#55607a]"
            aria-label={darkPoster ? "切换为浅色海报" : "切换为深色海报"}
            onClick={() => {
              setDarkPoster(!darkPoster)
              setStatus("")
            }}
          >
            {darkPoster ? <Moon size={14} /> : <Sun size={14} />}
            <span>{darkPoster ? "深色海报" : "浅色海报"}</span>
          </button>
          <button
            type="button"
            aria-label="关闭"
            className="inline-flex size-9 items-center justify-center rounded-full text-[#55607a] hover:bg-[#eef2f9]"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <div className="mx-auto flex aspect-[3/4] w-full max-w-[min(360px,45dvh)] items-center justify-center overflow-hidden rounded-[16px] bg-[#eef2f9] text-sm font-medium text-[#55607a]">
          {posterUrl ? (
            <img className="w-full" src={posterUrl} alt={detail.title + " 分享海报"} />
          ) : failed ? (
            "海报生成失败，请重新打开"
          ) : (
            "正在生成海报…"
          )}
        </div>
        <p role="status" className="my-2.5 min-h-5 text-center text-xs leading-5 font-medium text-[#55607a]">
          {status || (canQrCode && qr === null && posterUrl && "预览模式，正式上线后可扫码直达本页")}
        </p>
        <div className="flex gap-2">
          {app ? (
            <>
              {canSharePicture && (
                <ActionButton
                  variant="bili"
                  className="min-h-[44px] flex-1 text-sm"
                  disabled={busy || !posterUrl}
                  onClick={() => act(() => shareToyPicture(posterUrl), "已拉起分享")}
                >
                  分享海报图
                </ActionButton>
              )}
              {canShare ? (
                <ActionButton
                  variant="secondary"
                  className="min-h-[44px] flex-1 text-sm"
                  disabled={busy}
                  onClick={() => act(() => shareToyPage(hash), "已拉起分享")}
                >
                  分享链接
                </ActionButton>
              ) : (
                canSharePicture && (
                  <ActionButton variant="secondary" className="min-h-[44px] flex-1 text-sm" disabled>
                    上线后可用
                  </ActionButton>
                )
              )}
              {canSaveImage && (
                <ActionButton
                  variant="secondary"
                  className="min-h-[44px] flex-1 text-sm"
                  disabled={busy || !posterUrl}
                  onClick={() => act(() => saveImageToAlbum(posterUrl, "保存专辑分享海报到相册"), "已保存到相册")}
                >
                  保存相册
                </ActionButton>
              )}
            </>
          ) : (
            <>
              {posterUrl ? (
                <a className={primary} href={posterUrl} download={safeSlug + "-share.png"}>
                  下载海报图
                </a>
              ) : (
                <ActionButton variant="bili" className="min-h-[44px] flex-1 text-sm" disabled>
                  下载海报图
                </ActionButton>
              )}
              <ActionButton
                variant="secondary"
                className="min-h-[44px] flex-1 text-sm"
                disabled={busy}
                onClick={() => act(() => copyLink(qr?.url || location.href), "已复制链接")}
              >
                复制链接
              </ActionButton>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
