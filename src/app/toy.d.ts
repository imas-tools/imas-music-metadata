interface ToyContainerState {
  deviceType: string
  viewport: { width: number; height: number }
  orientation: string
  immersive: boolean
  safeArea: { top: number; right: number; bottom: number; left: number }
  changedFields?: string[]
}

interface ToySdk {
  isSupport(api: Exclude<keyof ToySdk, "isSupport">): boolean | Promise<boolean>
  navigate(options: { type: "search" | "video"; id: string; extra?: Record<string, unknown> }): Promise<void>
  sharePicture(options: { url?: string; base64Data?: string }): Promise<void>
  share(options: { path: string }): Promise<void>
  getQrCode(options: { path?: string; size?: number }): Promise<{ base64: string; url: string }>
  saveImageToAlbum(options: { url?: string; base64Data?: string; hintMsg?: string }): Promise<{ localPath: string }>
  getContainerState(): ToyContainerState | Promise<ToyContainerState>
  onContainerChange(listener: (state: ToyContainerState) => void): () => void
}

interface Window {
  toy?: ToySdk
}
