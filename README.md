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

默认使用官方封面。运行 `CACHE_COVERS=1 npm run build` 可缓存最长边 180 px 的低清 WebP 缩略图（开启后仅加载本地缩略图，缺失项直接显示占位卡片，不回退外链）。
This optional build downloads low-resolution WebP thumbnails (`180px`). When enabled, missing thumbnails render a placeholder directly without falling back to external URLs.

## 纠错 / CSV corrections

在详情页点击纠错链接，按发行物 slug 定位记录。修改后提交 GitHub PR，附官方来源。
Edit `data/brands/<brand>/releases.csv` for release metadata or `tracks.csv` for track credits. Match `slug` to `release_slug`, preserve headers and separate names with ` | `. Run `npm run validate:csv` and include an official source in your PR.

保留原始署名列中的官网文本。用 `scripts/curate-csv.py` 整理 `curated_*` 列，核对歌手、声优与创作者后再提交；可运行 `npm run audit:metadata` 自动巡检元数据异常。详情页可勾选“显示官网原始文本”对照有差异的署名。需要更新系列顺序时，运行 `python3 scripts/sync-series-order.py` 同步 `data/series_order.csv`，再运行 `npm run validate:csv`。

## 第三方元数据补充与署名 / Data Enrichment & Attribution

`data/brands/` 仅保存官方页面抓取与清洗后的元数据。为了补齐官网缺失的曲目作词 / 作曲 / 编曲与单轨参唱信息，本仓库在独立的 `data/enrichment/fujiwarahaji_tracks.csv` 中提供对齐自 **[アイマス楽曲DB ふじわらはじめ](https://fujiwarahaji.me)**（API v4）的补充层：

- **补充层协议**：[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)（详见 `data/enrichment/LICENSE-CC-BY-NC-4.0.md`）。构建优先级为 `data/overrides/` > 官方 `data/brands/` > `data/enrichment/`，仅填补官网空白字段。
- **纯官方构建开关**：设置 `DISABLE_ENRICHMENT=1 npm run build` 可跳过 `data/enrichment/`，仅使用官方数据构建。
- **礼貌增量同步**：`python3 scripts/sync-fujiwarahaji.py --delay 1.0 --write`（带本地缓存与自定义 `User-Agent`，请勿高并发请求上游）。

构建前可设置 `VITE_GITHUB_REPO_URL`。Edit links target the main branch of `https://github.com/imas-tools/imas-music-metadata` by default.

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
