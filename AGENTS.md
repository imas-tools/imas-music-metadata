# AGENTS.md — IM@S 唱片目录开发与 UI 防跑偏约束

本项目为 `imas-music-metadata`（Vite 7 + React 19 + Tailwind CSS v4），采用纯本地设计系统驱动所有 UI 开发与迭代。

## 1. UI 新增与修改强制前置动作

1. **先读设计系统**：在进行任何页面、组件、样式的新增或修改之前，必须先阅读根目录 [DESIGN.md](./DESIGN.md)。
2. **复用已有 Token 与基础原语**：
   - 色彩与字体 Token 真相源：[src/app/index.css](./src/app/index.css) 与 [src/components/brand-theme.ts](./src/components/brand-theme.ts)（`BRAND_PALETTES`、`getBrandPalette`、`brandCssVars`）。
   - 基础组件原语：[src/components/ui/primitives.tsx](./src/components/ui/primitives.tsx)（`BrandPrismBar`、`BrandTileDeck`、`BrandPillBar`、`StageBanner`、`SurfacePanel`、`ActionButton`、`SearchInput`、`FilterSelect`、`FilterSwitchPill`、`SegmentedControl`、`SeriesSectionHeader`、`CreditChip`、`PageSkeleton`、`EmptyState`、`ErrorNotice`）、[src/components/BrandBadge.tsx](./src/components/BrandBadge.tsx)、[src/components/CoverImage.tsx](./src/components/CoverImage.tsx)。
   - 严禁在业务视图中重复造轮子（如手写新搜索框、新复选框、新企划切换栏或散落的按钮样式字符串）。

## 2. 不可违背的视觉红线（Anti-Drift Rules）

1. **严格零卡片嵌套（最大容器深度 = 1）**：
   - 画布本身承载企划微洗底（`--brand-canvas`），`StageBanner` 与 `SurfacePanel` 均为独立单层容器。
   - **禁止**在 `SurfacePanel` 内部再嵌套带背景填充/圆角边框的子卡片；内部层次只允许通过留白、`1px` 细分割线（`#e6ecf6`）、实色小标（轨号块/企划胶囊）或左侧品牌色竖条拉开。
2. **严禁硬编码未声明色值与通用蓝**：
   - 禁止在组件中新增 `bg-sky-*`、`text-sky-*`、`border-sky-*`、`bg-slate-900` 或任何未写入 `DESIGN.md` 与 `brand-theme.ts` 的色值。
   - 所有企划色必须通过 `getBrandPalette(brand)` 或 CSS 变量 `--brand-solid / --brand-on-solid / --brand-tint / --brand-on-tint / --brand-canvas / --brand-border` 消费。
3. **高明度品牌色对比度铁律**：
   - `million_live` (`#ffc30b`)、`sidem` (`#0fbe94`)、`shiny_colors` (`#8dbbff`) 与 `gakuen` (`#f39800`) 的实色色块上**严禁写死白色文字 (`text-white`)**，必须成对使用 `palette.onSolid` / `var(--brand-on-solid)`。
4. **浅色模式专用**：
   - 本项目定位浅色模式（Light-Only），禁止新增 `dark:*` 类名或 `@media (prefers-color-scheme: dark)` 覆盖分支。
   - （注：`AlbumShareSheet` 仅允许用户切换**导出海报图片**的深/浅风格，网页本身保持浅色。）
5. **排版与禁用项**：
   - 仅使用 `DESIGN.md` 声明的字体栈（`Outfit` + `Noto Sans SC / JP` + `JetBrains Mono`），禁止引入 `Inter` 或通用衬线字体。
   - 所有品番、发行日、轨号、数量统计必须使用 `font-mono-data`（等宽 `tabular-nums`）。
   - 禁止纯黑 `#000000`、霓虹外发光阴影、大字渐变填充与 UI 装饰性 Emoji。

## 3. 外部包契约兼容性

本仓库的 `src/core` 与 `src/components` 会被外部消费方（如 `music-upload-service`）直接引入：
- 保持 `src/components/index.ts` 既有导出符号及主要组件 Props / Extension 插槽（`DiscographyViewExtensions`、`ReleaseDetailExtensions`、`RecentUpdatesExtensions`、`BRAND_ACCENT_DOT`、`BrandBadge`、`CoverImage`、`formatJpDate`）向后兼容。
- 共享组件通过 `brandCssVars(...)` 或内联 `getBrandPalette(...)` 注入品牌色变量，避免强依赖本仓库的 `src/app/index.css`。

## 4. 迭代与回写闭环

- 每次页面改造后，必须运行 `npm run typecheck` 与 `npm run build` 并在本地浏览器验收桌面与移动端布局。
- 若在迭代中定稿了新的视觉组件变体、圆角/间距微调或色值校准，**必须同步回写 `DESIGN.md` 与 `brand-theme.ts`**，确保文档与代码始终一致。
