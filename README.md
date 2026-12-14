# IM@S Music Metadata

偶像大师官方发行目录与曲目制作人员查询。纯前端应用，也可作为 TypeScript / React 组件库使用。

A static IDOLM@STER discography and credits browser, also available as a TypeScript and React source package.

## 独立运行 / Standalone

Use Node.js 24 and npm. 在项目根目录运行以下命令。

```sh
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

将 `dist/` 内容部署至静态站点。相对路径与哈希路由支持 GitHub Pages 子目录。
Deploy the contents of `dist/` to a static host. Routes include `#/`, `#/recent` and `#/release/<slug>`.

默认使用官方封面。运行 `CACHE_COVERS=1 npm run build` 可缓存最长边 180 px 的 WebP 缩略图。
This optional build downloads low-resolution jacket thumbnails. Missing thumbnails fall back to the original URL, then a placeholder.

## 纠错 / CSV corrections

在详情页点击纠错链接，按发行物 slug 定位记录。修改后提交 GitHub PR，附官方来源。
Edit `data/brands/<brand>/releases.csv` for release metadata or `tracks.csv` for track credits. Match `slug` to `release_slug`, preserve headers and separate names with ` | `. Run `npm run validate:csv` and include an official source in your PR.

构建前可设置 `VITE_GITHUB_REPO_URL`。Edit links target the main branch of `https://github.com/darwintree/imas-music-metadata` by default.

## 嵌入 / Embedding

宿主应用需编译 TSX，安装 React 19、React DOM 和 lucide-react。Tailwind v4 样式表中通过 `@source` 指定组件源码相对路径。
Compile the source package in your host (Next.js can use `transpilePackages`). Include the component directory in Tailwind v4 scanning, e.g. `@source "../node_modules/imas-music-metadata/src/components";`. Use a client component for callbacks.

```tsx
'use client'

import { DiscographyView, type CatalogIndexData } from "imas-music-metadata"

export function Catalog({ data }: { data: CatalogIndexData }) {
  return <DiscographyView
    releases={data.releases}
    navigation={{ getReleaseHref: slug => "/release/" + encodeURIComponent(slug) }}
  />
}
```

默认本地筛选。接入服务端查询时传入当前页数据、`onQueryChange`、`loading`、`total` 和分页节点 `pagination`。
With `onQueryChange`, the host filters results. Initialize with `readDiscographyQuery(navigation)` and optionally control `query`. Supply `getSearchParam` and `replaceQuery` for URL persistence. Use `extensions` for custom UI, `ReleaseDetailView` for credits and `RecentUpdatesView` for history. The React-free `imas-music-metadata/core` entry exports types, normalization, series and CSV helpers.
