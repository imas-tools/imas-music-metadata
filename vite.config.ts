import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const isToy = process.env.VITE_TARGET === "toy"

export default defineConfig({
  base: "./",
  build: {
    sourcemap: false,
    assetsInlineLimit: 4096,
    outDir: isToy ? "dist-toy" : "dist",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/")) return "vendor"
        }
      }
    }
  },
  plugins: [react(), tailwindcss(), isToy && {
    name: "toy-sdk",
    transformIndexHtml(html) {
      const injectTo = "head-prepend" as const
      return {
        html: html
          .replace(/<html([^>]*)>/, '<html$1 class="toy-light">')
          .replace(/\s*<link[^>]+fonts\.g(?:oogleapis|static)\.com[^>]*>\s*/gi, "\n    "),
        tags: [
          { tag: "link", attrs: { rel: "preload", href: "./data/index.json", as: "fetch", crossorigin: true }, injectTo },
          { tag: "link", attrs: { rel: "preload", href: "./covers/manifest.json", as: "fetch", crossorigin: true }, injectTo },
          { tag: "link", attrs: { rel: "preload", href: "./covers/atlas-00.webp", as: "image" }, injectTo },
          { tag: "script", attrs: { src: "//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js", defer: true }, injectTo }
        ]
      }
    }
  }]
})
