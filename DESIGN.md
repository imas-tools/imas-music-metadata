---
name: IM@S Pop Stage Flat
mode: light-only
colors:
  background: '#f4f6fb'
  surface: '#ffffff'
  surface-subtle: '#eef2f9'
  on-surface: '#1b2130'
  on-surface-muted: '#55607a'
  on-surface-subtle: '#7a86a1'
  outline: '#d7dfee'
  outline-subtle: '#e6ecf6'
  primary: '#1b2130'
  on-primary: '#ffffff'
  error: '#d92d50'
  on-error: '#ffffff'
  error-tint: '#fff0f3'
  success: '#0b9660'
  warning: '#d99b00'
  bili-pink: '#fb7299'
  bili-pink-hover: '#ea5b86'
brandColors:
  all:
    name: Stage Ink
    solid: '#1b2130'
    onSolid: '#ffffff'
    tint: '#eef2f9'
    onTint: '#1b2130'
    canvas: '#f4f6fb'
    border: '#d7dfee'
  765pro:
    name: 765 Coral Red
    solid: '#f34f6d'
    onSolid: '#ffffff'
    tint: '#fff1f4'
    onTint: '#a31937'
    canvas: '#fef7f8'
    border: '#fbc4cf'
  cinderella_girls:
    name: Cinderella Azure
    solid: '#2681c8'
    onSolid: '#ffffff'
    tint: '#eef6fc'
    onTint: '#145285'
    canvas: '#f5f9fd'
    border: '#b8daf5'
  million_live:
    name: Million Gold
    solid: '#ffc30b'
    onSolid: '#1c1917'
    tint: '#fff9e2'
    onTint: '#7a5300'
    canvas: '#fefcf3'
    border: '#f5dc7b'
  sidem:
    name: 315 Mint Emerald
    solid: '#0fbe94'
    onSolid: '#043326'
    tint: '#e8faf5'
    onTint: '#065f48'
    canvas: '#f4fbf9'
    border: '#9ce5d1'
  shiny_colors:
    name: 283 Sky Blue
    solid: '#8dbbff'
    onSolid: '#0b254a'
    tint: '#eff5ff'
    onTint: '#1e4682'
    canvas: '#f6f9ff'
    border: '#c2d9ff'
  gakuen:
    name: Hatsuboshi Amber
    solid: '#f39800'
    onSolid: '#241300'
    tint: '#fff6e5'
    onTint: '#8c5200'
    canvas: '#fffaf2'
    border: '#fbd48c'
  other:
    name: Portal Slate
    solid: '#656a75'
    onSolid: '#ffffff'
    tint: '#f0f1f4'
    onTint: '#3d424d'
    canvas: '#f6f7f9'
    border: '#d4d7de'
  va_liv:
    name: Signal Indigo
    solid: '#4f5bd5'
    onSolid: '#ffffff'
    tint: '#eff1ff'
    onTint: '#2f3894'
    canvas: '#f6f7ff'
    border: '#c3c9fa'
  dearly_stars:
    name: 876 Sakura Pink
    solid: '#c9367b'
    onSolid: '#ffffff'
    tint: '#fdf0f6'
    onTint: '#8f1f55'
    canvas: '#fef6fa'
    border: '#f6bed9'
  cross_brand:
    name: Portal Slate
    solid: '#656a75'
    onSolid: '#ffffff'
    tint: '#f0f1f4'
    onTint: '#3d424d'
    canvas: '#f6f7f9'
    border: '#d4d7de'
typography:
  display-hero:
    fontFamily: '"Outfit", "Noto Sans SC", "Noto Sans JP", sans-serif'
    fontSize: 'clamp(1.625rem, 3vw, 2.25rem)'
    fontWeight: '900'
    lineHeight: '1.15'
    letterSpacing: '-0.025em'
  headline-section:
    fontFamily: '"Outfit", "Noto Sans SC", "Noto Sans JP", sans-serif'
    fontSize: '1.25rem'
    fontWeight: '800'
    lineHeight: '1.3'
    letterSpacing: '-0.015em'
  title-card:
    fontFamily: '"Outfit", "Noto Sans SC", "Noto Sans JP", sans-serif'
    fontSize: '0.9375rem'
    fontWeight: '800'
    lineHeight: '1.35'
    letterSpacing: '-0.01em'
  body-base:
    fontFamily: '"Noto Sans SC", "Noto Sans JP", system-ui, sans-serif'
    fontSize: '0.875rem'
    fontWeight: '500'
    lineHeight: '1.6'
    letterSpacing: '0'
  caption-meta:
    fontFamily: '"Noto Sans SC", "Noto Sans JP", system-ui, sans-serif'
    fontSize: '0.75rem'
    fontWeight: '600'
    lineHeight: '1.45'
    letterSpacing: '0.01em'
  mono-data:
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace'
    fontSize: '0.75rem'
    fontWeight: '700'
    lineHeight: '1.35'
    letterSpacing: '0.02em'
rounded:
  xs: 8px
  sm: 12px
  md: 16px
  lg: 20px
  xl: 24px
  full: 9999px
spacing:
  unit: 4px
  section-gap: 28px
  grid-gap: 14px
  card-pad-sm: 14px
  card-pad-md: 20px
  banner-pad-mobile: 20px
  banner-pad-desktop: 28px
  container-max: 1280px
---

# Design System: IM@S 唱片目录（日系企划舞台色块风 · Pop Stage Flat）

> **单一真相源（Single Source of Truth）**：本文件定义 [imas-music-metadata](file:///home/darwinwsl/code/imas-music-metadata) 全部视觉语言、色彩 Token、单层无嵌套结构原则、基础组件与防跑偏约束。任何 UI 新增或重构必须以此为准。

---

## 1. 视觉主题与氛围（Visual Theme & Atmosphere）

**Pop Stage Flat（日系企划舞台色块风 · 零嵌套版）** 是一套专为浅色模式打造的现代日系音乐企划目录视觉体系：

- **饱满的企划大色块（Bold Brand Color Blocks）**：9 大《偶像大师》企划不再缩在 6px 的小圆点里，而是通过顶部 **企划色块瓷砖矩阵**、**全宽实色舞台横幅**、**品牌实色分栏胶囊** 与 **音轨实色编号块** 直接主导界面辨识度。用户切入任意企划，页面的核心大色块与画布微洗底同步切换，瞬间建立所属企划的舞台氛围。
- **严格零卡片嵌套（Flat Single-Layer Hierarchy）**：摒弃「浅色圆角大框套白卡、白卡里再套浅色圆角条」的套娃视觉噪音。画布本身承载分区留白与微洗底，所有大色块横幅与白底信息卡片均为**最大深度 = 1 的单层容器**，信息密度高但呼吸感克制，兼具高频检索效率与日系官网页的亲和力。
- **浅色专用（Light-Only Precision）**：明确不维护暗色模式分支，将全部色彩对比度调校集中在浅色画布与高饱和品牌色块之间，保证白天高亮度屏幕与移动端 `toy` 构建下的稳定可读性。
- **味觉光谱参数**：密度 `6/10`（日常高信息量目录，均衡清晰）、版面变化度 `6/10`（非对称舞台横幅 + 规整封面网格）、动效强度 `5/10`（克制的弹簧轻浮与按压反馈）。

---

## 2. 色彩体系与品牌色角色（Color Palette & Roles）

### 2.1 中性基座（Primary Foundation · Light Only）

绝不使用纯黑 `#000000`，所有深色文字与边框均带轻微冷灰墨水感，确保与 9 种高饱和品牌色和谐共存：

- **Stage Canvas** (`#F4F6FB`) — 默认全局页面底色（`全部企划` 状态）
- **Pure Surface** (`#FFFFFF`) — 顶栏、搜索框、单层卡片与详情主面板底色
- **Subtle Surface** (`#EEF2F9`) — 次级胶囊、非活跃分段器底槽、骨架屏底色
- **Stage Ink** (`#1B2130`) — 主标题、正文主文字、全企划模式横幅大色块底色
- **Slate Muted** (`#55607A`) — 副标题、词曲编署名、次级元数据文字
- **Slate Subtle** (`#7A86A1`) — 占位符提示、弱化分隔符、次要计数
- **Hairline Border** (`#E6ECF6`) — 列表分隔线、单层卡片默认 1px 轮廓
- **Control Border** (`#D7DFEE`) — 输入框、下拉框、次级描边按钮轮廓

### 2.2 6 色企划棱镜顶条（Brand Prism Bar）

用于顶部 5px 品牌识别条与 `BrandMark` 书脊，采用 `idolmaster-official.jp` 官网 6 大企划官方色顺序：

`#F34F6D` (本家) → `#2681C8` (灰姑娘) → `#FFC30B` (百万) → `#0FBE94` (SideM) → `#8DBBFF` (闪耀色彩) → `#F39800` (学园)

### 2.3 企划品牌色矩阵（Brand Palette Tokens · 对齐官网色系）

每个企划必须成组使用以下 **6 个语义角色**，**严禁拆开混用或自造色阶**：

| BrandKey | 企划名 | 色彩命名 | `solid`（大色块/激活态） | `onSolid`（色块上文字） | `tint`（浅底胶囊） | `onTint`（浅底文字） | `canvas`（画布微洗底） | `border`（品牌描边） |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `all` | 全部企划 | Stage Ink | `#1B2130` | `#FFFFFF` | `#EEF2F9` | `#1B2130` | `#F4F6FB` | `#D7DFEE` |
| `765pro` | 本家 | 765 Coral Red | `#F34F6D` | `#FFFFFF` | `#FFF1F4` | `#A31937` | `#FEF7F8` | `#FBC4CF` |
| `cinderella_girls` | 灰姑娘 | Cinderella Azure | `#2681C8` | `#FFFFFF` | `#EEF6FC` | `#145285` | `#F5F9FD` | `#B8DAF5` |
| `million_live` | 百万 | Million Gold | `#FFC30B` | **`#1C1917`** | `#FFF9E2` | `#7A5300` | `#FEFCF3` | `#F5DC7B` |
| `sidem` | SideM | 315 Mint Emerald | `#0FBE94` | **`#043326`** | `#E8FAF5` | `#065F48` | `#F4FBF9` | `#9CE5D1` |
| `shiny_colors` | 闪耀色彩 | 283 Sky Blue | `#8DBBFF` | **`#0B254A`** | `#EFF5FF` | `#1E4682` | `#F6F9FF` | `#C2D9FF` |
| `gakuen` | 学园 | Hatsuboshi Amber | `#F39800` | **`#241300`** | `#FFF6E5` | `#8C5200` | `#FFFAF2` | `#FBD48C` |
| `other` | 其他（その他） | Portal Slate | `#656A75` | `#FFFFFF` | `#F0F1F4` | `#3D424D` | `#F6F7F9` | `#D4D7DE` |
| `va_liv` | vα-liv | Signal Indigo | `#4F5BD5` | `#FFFFFF` | `#EFF1FF` | `#2F3894` | `#F6F7FF` | `#C3C9FA` |
| `dearly_stars` | DS | 876 Sakura Pink | `#C9367B` | `#FFFFFF` | `#FDF0F6` | `#8F1F55` | `#FEF6FA` | `#F6BED9` |
| `cross_brand` | 跨企划 | Portal Slate | `#656A75` | `#FFFFFF` | `#F0F1F4` | `#3D424D` | `#F6F7F9` | `#D4D7DE` |

> [!IMPORTANT]
> **对比度铁律**：`million_live` (`#FFC30B`)、`sidem` (`#0FBE94`)、`shiny_colors` (`#8DBBFF`) 与 `gakuen` (`#F39800`) 属于高明度官网品牌色，其大色块表面**必须绑定 `--brand-on-solid`**（深炭 `#1C1917`、深翠墨 `#043326`、深海蓝 `#0B254A`、深焙棕 `#241300`），**绝对禁止写死 `text-white`**。

### 2.4 功能与外部平台色

- **Error / Alert**：`#D92D50`（浅底 `#FFF0F3`）
- **Success**：`#0B9660`
- **Warning**：`#D99B00`
- **Bilibili Action Accent（仅限 `toy` 模式 B 站跳转按钮）**：实色 `#FB7299`（Hover `#EA5B86`），浅底 `#FFF0F5` + 文字 `#C83A65`

---

## 3. 排版层级规范（Typography Rules）

- **展示与标题字体（Display）**：`"Outfit", "Noto Sans SC", "Noto Sans JP", sans-serif` — 几何圆润现代感，与日文企划英文缩写（`765PRO`、`SideM`、`STARLIGHT MASTER`）高度契合。
- **正文字体（Body）**：`"Noto Sans SC", "Noto Sans JP", system-ui, sans-serif` — 中日混排清晰、笔画均整，单行正文字宽不超过 `65ch`。
- **数据等宽字体（Mono）**：`"JetBrains Mono", ui-monospace, SFMono-Regular, monospace` — **所有品番（`COCC-16575`）、发行日期（`2026.11.18`）、碟片/轨号（`D1 · 01`）、发行数量、曲目版本计数** 必须启用 `tabular-nums`。

| 语义层级 | 字号 | 字重 | 行高 | 字距 | 适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display-hero` | `clamp(1.625rem, 3vw, 2.25rem)` (26–36px) | `900` | `1.15` | `-0.025em` | 舞台横幅主标题、详情页专辑主标题 |
| `headline-section` | `1.25rem` (20px) / 移动端 `1.125rem` | `800` | `1.3` | `-0.015em` | 媒体类型标题（`CD` / `Digital`）、区块标题 |
| `title-card` | `0.9375rem` (15px) | `800` | `1.35` | `-0.01em` | 系列标题、曲目名、人物名、列表行标题 |
| `body-base` | `0.875rem` (14px) | `500` | `1.6` | `0` | 详情元数据、说明文字、搜索输入 |
| `caption-meta` | `0.75rem` (12px) | `600` | `1.45` | `0.01em` | 词曲编署名、次级标签、胶囊文字 |
| `mono-data` | `0.75rem` (12px) / 数字大字 `1.25rem` | `700` | `1.35` | `0.02em` | 品番、日期、轨号、企划瓷砖计数 |

---

## 4. 核心架构铁律：零卡片嵌套（Anti-Nesting Surface Rule）

本设计系统最重要的一条结构红线是 **最大卡片/表面容器嵌套深度 = 1**（`Canvas → Single Surface`）。

### 正确层级 vs 禁止套娃

| 页面 / 区块 | ✅ 正确（单层无嵌套） | ❌ 禁止（套娃嵌套） |
| :--- | :--- | :--- |
| **全局舞台画布** | 直接给页面根容器设置当前企划的 `--brand-canvas`（极浅微洗底），内容区块直接落在画布上 | 在画布里再画一个大圆角浅色外框（`.stage-zone`），把横幅和列表全包进去 |
| **发行总览 · 封面墙** | 企划色块矩阵 → 实色舞台横幅 → **直接铺在画布上的系列分栏头 + 封面网格**（系列之间用留白与细线分隔，不包白卡） | 每个系列包一个白卡片，再在里面放封面卡片 |
| **发行总览 · 列表视图** | 单层白底面板（`SurfacePanel padding="none"`，杜绝外层重复内边距挤压），标题优先，行间仅用 `1px solid var(--border-subtle)` 分隔线，元信息使用内联品牌点 `● 企划 · CD · 日期` | 每条发行记录包成独立圆角卡片，或在面板外叠双层 padding，或用大实色胶囊压在标题上方 |
| **发行详情页** | 顶部 **1 个精简实色圆角品牌横幅**（移动端横向紧凑封面 + 标题）；下方 **收录曲目优先**（移动端与桌面端左栏首屏即可见曲目），右吸顶侧栏为 **发行规格 + 演唱与制作**；曲目内词曲唱署名使用无框内联链接（`CreditChip variant="inline"`），版本展开区移动端铺满行宽 | 曲目大白卡里每首歌套小卡片，或把几十个署名与元信息全部塞进彩色圆角胶囊（Tag Soup），或移动端把几十个参唱人排在曲目列表上方 |
| **曲目索引** | 顶部紧凑舞台横幅 + 企划胶囊栏 → **无外框双层 padding 的单层白底目录行**（`SurfacePanel padding="none"` + 左侧 `3px` 细品牌竖条 + 标题与移动端同行版本数 + 下行全宽内联企划点与词曲编摘要） | 用 `className="p-0"` 覆盖默认 `p-4` 导致 Tailwind 样式冲突产生双重留白，或在每行里同时堆砌粗竖条 + 实色企划胶囊 + 右侧多胶囊挤压正文 |
| **曲目详情页** | 顶部实色横幅 + 紧凑词曲制作区 → **所有版本收束在同一单层 `SurfacePanel padding="none"` 内以细线分隔**；版本名使用真实粗体标题（`h4`）配左侧细色条，类型/次数为静默等宽副标，收录条目采用「标题优先 + 内联品牌点元信息行」 | 把版本名、版本类型、歌手、编曲、收录企划全部做成 5 种形态雷同的圆角胶囊叠在独立小卡里拼凑 |
| **人物索引与人物详情** | 名片与曲目行内均采用 **内联品牌点 + 文本分级排版**（`CV · 角色`、`● 企划 · 角色分工`），详情列表使用 `SurfacePanel padding="none"` 细线分隔 | 在每行里混用灰底角色胶囊 + 描边企划胶囊 + 白底描边版本胶囊 |
| **最近更新** | 直接落在画布上的品牌色时间轴 + 单层轻量更新项 | 时间轴外包一层卡片，每个节点又包一层卡片 |

> [!TIP]
> **判断口诀**：如果一个圆角容器（有背景色或边框）内部已经包含子内容，那么它内部**不再允许出现任何带背景色填充+圆角边框的二级卡片容器**；内部层次只允许通过 **留白、`1px` 细分割线、实色小标（轨号块/企划胶囊）与字重对比** 来拉开。

---

## 5. 基础组件样式与交互状态（Component Stylings）

### 5.1 企划色块瓷砖（`BrandTileDeck` / 企划矩阵）
- **形态**：`rounded-[14px]` 实色大色块按钮，参考 `idolmaster-official.jp` 采用 **「全部 + 6 大企划 + 其他」共 8 格结构**——宽屏桌面端单行 8 列（`lg:grid-cols-8`、`min-h-[50px]`），平板端 **4×2 对称网格（`sm:grid-cols-4`）**，移动端横向平滑滚动（单块最小宽度 `88px`）；跨企划发行物通过多企划标签与「仅看跨企划」开关筛选。
- **色彩**：始终填充对应企划的 `--brand-solid`，文字使用 `--brand-on-solid`。
- **内容**：粗体企划简称（`本家` / `灰姑娘` / `百万` 等）与等宽发行总数。
- **状态**：
  - `default`：实色展示，略微柔和透明或纯实色（`opacity: 0.88`），保持色块饱满感。
  - `hover`：`opacity: 1`，向上轻浮 `translateY(-2px)`。
  - `active / aria-pressed="true"`：`opacity: 1`，双环聚焦外圈 `ring-2 ring-white ring-offset-2`（外圈色为该企划 `--brand-solid`）+ 轻微下投影，一眼锁定当前企划。

### 5.2 实色舞台横幅（`StageBanner`）
- **形态**：全宽单层 `rounded-[22px]`（移动端 `rounded-[16px]`）大色块；默认详情态内边距 `14px 16px`（移动端） / `20px 28px`（桌面端），列表搜索紧凑态（`compact`）内边距 `10px`（移动端） / `12px 16px`（桌面端）。内部右上/右下允许 1 个极克制的低透明纯色几何圆弧装饰（`rgba(255,255,255,0.10)`，深字品牌色如百万黄/闪耀蓝则使用 `rgba(28,25,23,0.06)`），**禁止模糊光晕与渐变堆叠**。
- **用途**：
  - 列表页（发行总览 / 曲目索引 / 人物索引）使用 `compact` 态作为**纯企划色搜索栏**，不重复堆砌顶部导航与企划选择器已表达的冗余标题和装饰英文，将首屏垂直空间留给内容。
  - 详情页（发行详情 / 曲目详情 / 人物详情）与最近更新页使用默认态展示不可替代的实体主信息。

### 5.3 企划标识（`BrandBadge`）与署名链接（`CreditChip`）
- **`BrandBadge` 三种语义变体**：
  - `inline`（密集列表与元信息行首选）：6px `--brand-solid` 实色圆点 + `--brand-on-tint` 粗体字，**无圆角底色、无边框**，用于曲目行、发行列表、版本收录行、人物卡片与最近更新，保持企划色辨识度且彻底消除胶囊拼凑噪音。
  - `solid`（强调型，仅用于系列分栏头等页面级主锚点）：背景 `--brand-solid`，文字 `--brand-on-solid`，字重 `800`。
  - `tint`（克制胶囊，兼容外部消费方与独立筛选场景）：背景 `--brand-tint`，文字 `--brand-on-tint`，1px 边框 `--brand-border`，带 6px 实色圆点。
- **事务所标识（`AgencyBadge` / `AgencyPillBar`）**：人物索引中角色、组合与声优的归属事务所（`765PRO`、`346PRO`、`315PRO`、`283PRO`、`初星学園`、`876PRO`、`961PRO`）统一通过 `AGENCY_TO_BRAND_THEME` 复用 §2.3 已校准色板（`961PRO` 映射至 `Stage Ink #1B2130`），不额外自造色值。
- **`CreditChip` 两种变体**：
  - `inline`（曲目列表与版本详情默认）：无边框、无胶囊填充的可点击内联人名（可配 `IdolAvatar size="xs"`），Hover 呈现 `--brand-tint` 微底与下划线，避免多歌手/多词曲人场景出现大面积胶囊墙。
  - `pill`（兼容独立标签场景）：`rounded-full` 浅底胶囊。
- **`SurfacePanel` 内边距模式**：显式提供 `padding="default" | "compact" | "none"`，凡内部自带行内边距的细线分割列表**必须使用 `padding="none"`**，严禁通过 `className="p-0"` 覆盖默认 padding（防止 Tailwind v4 样式顺序冲突引发双重留白）。

### 5.4 按钮（`Button`）
- **尺寸**：默认高度 `40px`（触控区友好），紧凑型 `32px`（行内工具按钮），圆角 `rounded-full`（主操作/胶囊筛选）或 `rounded-[12px]`（工具控件）。
- **变体**：
  - `primary`：背景当前企划 `--brand-solid`，文字 `--brand-on-solid`，Hover 微提亮/微压暗（`brightness(0.95)`），Active `scale-[0.98]`。
  - `secondary`：纯白底 `#FFFFFF` + `1px solid #D7DFEE` + `#1B2130` 文字，Hover 边框切换为当前企划 `--brand-solid`。
  - `ghost`：透明底，Hover 呈现 `#EEF2F9`（或 `--brand-tint`）。
  - `bili`（仅 B 站搜索）：`#FB7299` 实色或浅粉描边，保持 B 站品牌识别且不与本家绯红混淆。
- **禁忌**：禁用霓虹外发光阴影，禁用线性生硬过渡。

### 5.5 输入与筛选控件（`SearchInput` / `FilterSelect` / `FilterSwitchPill` / `SegmentedControl`）
- **搜索框**：高度 `44px`，纯白底 `#FFFFFF`，圆角 `rounded-full`（位于舞台横幅内时）或 `rounded-[14px]`（独立工具条时），`1.5px` 边框 `#D7DFEE`，Focus 时显示 `2px` 当前企划 `--brand-solid` 聚焦环。
- **下拉筛选（`FilterSelect`）**：采用自定义 Pop Stage Flat 浮层菜单（`role="listbox"`），触发器为 `42px` 胶囊按钮（支持前缀提示如「媒体」「排序」及非默认态品牌浅底高亮），展开浮层为 `rounded-[16px]` 白底卡片配品牌浅底激活项与勾选图标，彻底替代原生 OS 下拉菜单。
- **胶囊开关（`FilterSwitchPill`）**：替代原生复选框；默认白底圆边框，开启后呈现 `--brand-tint` 浅底 + `--brand-solid` 实色勾选圆点。
- **视图切换分段器（封面墙 / 列表）**：单层底槽 `#EEF2F9`（`rounded-[14px] p-1`），选中项为当前企划实色 `--brand-solid` + `--brand-on-solid`。

### 5.6 专辑封面瓦片（`CoverTile`）与悬浮检视条（`HoverDock`）
- **封面墙瓦片**：正方 `1:1`，圆角 `rounded-[12px]`，底部轻盈定向投影（`0 4px 12px -4px rgba(27,33,48,0.14)`），Hover 时弹性轻浮 `translateY(-4px) scale(1.03)` + 2px 对应企划品牌色外框。
- **悬浮检视条（`HoverDock`）**：桌面端 `sticky top-3 z-20`，单层 `rounded-[16px]` **随当前悬停专辑的品牌色实时变色**（`--hover-brand-solid` + `--hover-brand-on-solid`），展示专辑标题、企划、发行日、品番与歌手摘要。

### 5.7 曲目行与版本展开（`TrackRow` & `VariantsDrawer`）
- **曲目行**：在单层白底曲目面板中以 `1px solid #E6ECF6` 分隔，左侧为 `36px × 36px` 圆角 `rounded-[10px]` **企划实色编号方块**（显示 `01`、`02`，跨碟时上方极小字标 `D2`）；Off Vocal / Drama 曲目编号方块降级为中性浅灰 `#EEF2F9` + `#55607A`，视觉一眼区分主歌与伴奏/广播剧。
- **版本展开区**：严禁再包白卡片！直接以左侧 `3px solid var(--brand-solid)` 品牌竖条 + `pl-3.5` 缩进呈现，条目间仅用浅分割线。

### 5.8 加载、空态与错误态
- **加载态**：匹配页面结构的浅灰脉冲骨架块（`#E6ECF6`），不使用孤立的居中旋转圈。
- **空态**：居中清晰提示文案 + 一键「重置筛选」次级按钮（无表情符号）。
- **错误态**：左竖条 `#D92D50` 提示条 + 明确错误信息 + 重试按钮。

---

## 6. 布局、间距与响应式原则（Layout & Responsive）

- **内容最大宽度**：`max-w-7xl`（`1280px`），居中，水平边距移动端 `12px`（`px-3`）、平板 `24px`（`sm:px-6`）、桌面端 `32px`（`lg:px-8`），横向滚动筛选条同步使用 `-mx-3 px-3` 移动端边缘贴合。
- **基础间距栅格**：`4px` 倍数体系；主区块间距 `24px–32px`，卡片内部统一 `16px–24px`，封面墙间距 `10px–12px`。
- **响应式折叠**：
  - `< 768px`：所有多列布局（详情页双栏、曲目/人物网格）严格折叠为单列；顶部企划色块矩阵变为单行横向可滑动色块条（隐藏滚动条、保留右侧渐隐余量暗示）；全局绝不允许横向溢出。
  - **触控热区**：所有交互按钮、标签、下拉框在移动端保持 ≥ `44px` 有效点击高度（行内极小标签除外，需保证相邻间距避免误触）。
- **`IS_TOY_BUILD` 移动端容器兼容**：保留现有 `safeArea.top / bottom / left / right` 适配逻辑与固定顶栏，顶部 5px 6 色棱镜条贴合安全区下方，且不依赖暗色系统媒体查询。

---

## 7. 动效与微交互（Motion & Interaction）

- **核心缓动**：弹簧轻弹 `cubic-bezier(0.34, 1.56, 0.64, 1)`（用于封面瓦片、企划瓷砖轻浮），常规状态切换 `160ms ease-out`。
- **性能铁律**：仅动画 `transform`、`opacity`、`background-color`、`border-color`；严禁动画 `width`、`height`、`top`、`left`。
- **按压反馈**：所有主按钮与色块瓷砖在 `:active` 时施加 `scale(0.98)` 触觉压感。
- **无障碍兜底**：在 `@media (prefers-reduced-motion: reduce)` 下自动关闭位移与弹性过渡。

---

## 8. 视觉禁用项（Anti-Patterns · NEVER DO）

1. **禁止卡片嵌套（套娃）**：严禁出现「外层浅色圆角框 → 内层白色圆角卡 → 更内层圆角小卡」的多层套壳结构；最大容器层级严格为 1。
2. **禁止硬编码未声明色值**：禁止在组件中随意编写 `bg-sky-500`、`text-sky-700`、`bg-slate-900` 或任意未写入本文件与 CSS Token 的 Hex 值。
3. **禁止高明度品牌色上使用白色文字**：`million_live` (`#FFC30B`)、`sidem` (`#0FBE94`)、`shiny_colors` (`#8DBBFF`) 与 `gakuen` (`#F39800`) 的实色色块上绝对禁止 `text-white`，必须使用 `--brand-on-solid`。
4. **禁止残留暗色模式分支**：不再编写 `dark:*` 类名或 `prefers-color-scheme: dark` 覆盖，保持浅色系统纯净一致。
5. **禁止纯黑与 AI 霓虹风**：禁用 `#000000`，禁用紫蓝霓虹发光阴影，禁用大字渐变填充，禁用毛玻璃乱叠。
6. **禁止通用默认字体与装饰表情符号**：禁用 `Inter`、`Times New Roman`、`Georgia`；界面文案与按钮中禁用 Emoji 图标（统一使用 `lucide-react` 图标与 `BrandMark` SVG）。
7. **禁止虚假统计数据**：所有页面展示的数字必须来自真实 JSON 数据，禁止编造占位指标。
8. **禁止无脑 Tag 堆砌（Anti-Tag-Soup）**：标题（曲名、专辑名、版本名）永远用排版字重/字号与细竖条表达，**严禁将标题包成实色胶囊**；非交互元信息（媒体类型、日期、轨号、版本分类、收录次数）优先采用等宽中点分隔文本（`● 企划 · CD · 2024.12.11 · D1-04`），不滥用圆角胶囊拼凑。

---

## 9. 代码映射索引（已落地）

设计系统 Token 与基础原语已在以下文件中落地，后续迭代直接复用并同步回写本文档：

- **CSS Token 真相源**：[src/app/index.css](./src/app/index.css)（含 `--bg-*`、`--ink-*`、`--border-*` 与 `[data-brand="..."]` 作用域变量）
- **TypeScript 品牌色表**：[src/components/brand-theme.ts](./src/components/brand-theme.ts)（`BRAND_PALETTES`、`BRAND_PRISM_COLORS`、`getBrandPalette`、`brandCssVars`）
- **可复用 UI 原语**：[src/components/ui/primitives.tsx](./src/components/ui/primitives.tsx)（`BrandPrismBar`、`BrandTileDeck`、`BrandPillBar`、`StageBanner`、`SurfacePanel`、`ActionButton`、`SearchInput`、`FilterSelect`、`FilterSwitchPill`、`SegmentedControl`、`SeriesSectionHeader`、`CreditChip`、`PageSkeleton`、`EmptyState`、`ErrorNotice`）、[src/components/IdolAvatar.tsx](./src/components/IdolAvatar.tsx)（`IdolAvatar`、`resolvePersonAvatar`）
- **防跑偏开发规范**：[AGENTS.md](./AGENTS.md)
