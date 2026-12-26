# IM@S Music Metadata

偶像大师官方发行目录与曲目制作人员元数据仓库，包含 PR 可编辑的 CSV/JSON 数据集、官网抓取/清洗脚本与元数据治理规范。

An open, PR-editable official IDOLM@STER discography and track credits metadata catalog, together with Python scraping, curation, and validation scripts.

## 目录结构 / Repository Structure

- `data/brands/<brand>/releases.csv` & `tracks.csv` — 按企划拆分并经整理的官方发行与曲目元数据
- `data/overrides/` — 人工覆盖补丁（构建优先级高于官方原始抓取字段）
- `data/enrichment/` — 第三方补充元数据层（见下文协议与署名）
- `data/imas_roster.json` — 角色、声优、组合与别名规范表
- `data/character_agencies.csv` — 角色所属事务所映射
- `data/series_order.csv` — 各企划/媒介的系列排序表
- `data/release_brands.csv` — 跨企划多品牌发行标签表
- `data/recent_changes.csv` — 最近目录变更记录
- `scraper/` — 官网聚合抓取与音频元数据标注/治理脚本
- `scripts/` — CSV 导出、清洗、第三方同步、校验与质量巡检脚本
- `docs/metadata-curation-rules.md` — 元数据治理与清洗规则文档

## 纠错与校验 / CSV Corrections & Validation

修改 `data/brands/<brand>/releases.csv`（发行信息）或 `tracks.csv`（曲目制作人员）时：

- 通过 `slug` 对应 `release_slug`，保留原有表头，多个人名使用 ` | ` 分隔。
- 保留原始署名列中的官网文本；使用 `scripts/curate-csv.py` 整理 `curated_*` 列，核对歌手、声优与创作者后再提交。
- 需要更新系列顺序时，运行 `python3 scripts/sync-series-order.py` 同步 `data/series_order.csv`。
- 提交 PR 前务必运行校验与质量巡检，并附上官方来源链接：

```sh
python3 scripts/validate-csv.py
python3 scripts/audit-metadata.py
```

## 第三方元数据补充与署名 / Data Enrichment & Attribution

`data/brands/` 仅保存官方页面抓取与清洗后的元数据。为了补齐官网缺失的曲目作词 / 作曲 / 编曲与单轨参唱信息，本仓库在独立的 `data/enrichment/fujiwarahaji_tracks.csv` 中提供对齐自 **[アイマス楽曲DB ふじわらはじめ](https://fujiwarahaji.me)**（API v4）的补充层：

- **补充层协议**：[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)（详见 `data/enrichment/LICENSE-CC-BY-NC-4.0.md`）。下游消费优先级建议为 `data/overrides/` > 官方 `data/brands/` > `data/enrichment/`，仅填补官网空白字段。
- **礼貌增量同步**：`python3 scripts/sync-fujiwarahaji.py --delay 1.0 --write`（带本地缓存与自定义 `User-Agent`，请勿高并发请求上游）。

## 自动同步与下游导入 / Automated Sync & SQLite Import

- **每周定时同步**：`.github/workflows/sync-metadata.yml` 每周一 `03:00`（UTC+8）运行 `scripts/sync-catalog.py`（从现有 CSV 建种子库 → 官网抓取 → 导出并清洗 → 同步系列排序 → 礼貌增量同步 `fujiwarahaji` → 校验与审计门禁）。无新增 critical 审计问题且无企划数量异常缩水时自动提交至 `main`，否则开启/更新滚动 PR `chore/auto-sync-catalog` 等待人工审阅。
- **下游 SQLite 导入**：下游服务可通过 `python3 scripts/import-csv-to-db.py --data data --db /path/to/catalog.db --apply-overrides --record-sync-run` 原地 UPSERT 导入最新元数据（合并 `data/overrides/`，并保留已有 `releases.id` 与 `release_bindings`）。
