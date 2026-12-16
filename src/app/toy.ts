/// <reference path="./toy.d.ts" />
import { useEffect, useState } from "react"

export const IS_TOY_BUILD = import.meta.env.VITE_TARGET === "toy"

export function getToySdk() {
  try {
    return IS_TOY_BUILD && typeof window !== "undefined" ? window.toy : undefined
  } catch {
    return undefined
  }
}

const initial = {
  safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
  viewport: { width: 0, height: 0 },
  immersive: false,
  deviceType: "", canShare: false, canSharePicture: false, canQrCode: false, canSaveImage: false, canBiliSearch: false
}

export function useToyRuntime() {
  const [runtime, setRuntime] = useState(initial)
  useEffect(() => {
    if (!IS_TOY_BUILD) return
    let sdk = getToySdk()
    let active = true
    let off: (() => void) | undefined
    let changed = false
    function update({safeArea, viewport, immersive, deviceType}: ToyContainerState) {
      if (active) setRuntime(prev => ({
        ...prev,
        safeArea: safeArea ?? prev.safeArea,
        viewport: viewport ?? prev.viewport,
        immersive: immersive ?? prev.immersive,
        deviceType: deviceType ?? prev.deviceType
      }))
    }
    async function supported(api: Parameters<ToySdk["isSupport"]>[0]) {
      try { return await sdk!.isSupport(api) } catch { return false }
    }
    async function connect() {
      const [listen, read, canShare, canSharePicture, canQrCode, canSaveImage, canBiliSearch] = await Promise.all([
        supported("onContainerChange"), supported("getContainerState"), supported("share"), supported("sharePicture"),
        supported("getQrCode"), supported("saveImageToAlbum"), supported("navigate")
      ])
      if (!active || !sdk) return
      setRuntime(prev => ({...prev, canShare, canSharePicture, canQrCode, canSaveImage, canBiliSearch}))
      if (listen) {
        try {
          off = sdk.onContainerChange(state => {
            changed = true
            update(state)
          })
        } catch {}
      }
      if (read) {
        const state = await sdk.getContainerState()
        if (!changed) update(state)
      }
    }
    function start() {
      sdk ??= getToySdk()
      if (sdk) connect().catch(() => {})
    }
    if (sdk) start()
    else if (document.readyState !== "complete") window.addEventListener("load", start, {once: true})
    return () => {
      active = false
      window.removeEventListener("load", start)
      try { off?.() } catch {}
    }
  }, [])
  return runtime
}

function cleanRoute(value: string) {
  const route = value.replace(/^#/, "")
  const path = route.split("?")[0]
  if (!/^\/(?:songs|people|recent|(?:release|person|song)\/[^/]+)?$/.test(path)) return "/"
  try {
    const decoded = decodeURIComponent(path)
    if (decoded.includes("\\") || /(^|\/)\.{1,2}(\/|$)/.test(decoded)) return "/"
    return route
  } catch {
    return "/"
  }
}

export function normalizeToyInitialRoute() {
  const url = new URL(location.href)
  const to = url.searchParams.get("to")
  if (to === null) return
  url.searchParams.delete("to")
  url.hash = cleanRoute(to)
  history.replaceState(history.state, "", url)
}

export function buildToySharePath(hash: string) {
  const route = cleanRoute(hash)
  return route === "/" ? "index.html" : "index.html?to=" + encodeURIComponent(route)
}

async function run<T>(action: (sdk: ToySdk) => Promise<T>) {
  try {
    const sdk = getToySdk()
    if (sdk) return await action(sdk)
  } catch {
    return undefined
  }
}

export const searchOnBilibili = (keyword: string) =>
  run(sdk => sdk.navigate({type: "search", id: keyword}))
async function perform(action: (sdk: ToySdk) => Promise<unknown>): Promise<boolean> {
  return (await run(async sdk => {
    await action(sdk)
    return true
  })) ?? false
}

export const shareToyPage = (hash: string) =>
  perform(sdk => sdk.share({path: buildToySharePath(hash)}))
export const shareToyPicture = (base64Data: string) =>
  perform(sdk => sdk.sharePicture({base64Data}))
export const fetchToyQrCode = (hash: string, size?: number) =>
  run(sdk => sdk.getQrCode({path: buildToySharePath(hash), size: size ?? 320}))
export const saveImageToAlbum = (base64Data: string, hintMsg: string) =>
  perform(sdk => sdk.saveImageToAlbum({base64Data, hintMsg}))
export const saveQrToAlbum = (base64Data: string) =>
  saveImageToAlbum(base64Data, "保存当前页面二维码到相册")
