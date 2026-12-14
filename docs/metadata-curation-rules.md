# IM@S 曲库元数据清洗规则规范

本文档记录本仓库使用的存量及新增曲库元数据治理规则，对应脚本为：

- 专辑级与基础标签治理：[scraper/metadata_curator.py](../scraper/metadata_curator.py)
- 曲目级多艺术家 / 声优标注：[scraper/artist_tagger.py](../scraper/artist_tagger.py)
- 曲目级作词 / 作曲 / 编曲清洗与官方回填：[scraper/credits_tagger.py](../scraper/credits_tagger.py)
- 权威角色・声优・组合・大团体词表：[scraper/imas_roster.json](../scraper/imas_roster.json)

---

## 核心原则

1. **只做无损 Tag 写入**：全部通过 `mutagen` 写入元数据帧，不重编码音频流、不修改内嵌封面（`APIC` / `covr`）。
2. **严格正则 + 权威词表，不做模糊猜测**：只有整串结构匹配明确正则且全部成员命中词表才写入；未命中项导出至待复核清单（`--unmatched-report`），人工或 Agent 确认后再扩展规则或词表。
3. **默认保留原始展示歌手（`ARTIST`）**：多艺术家索引写入独立的 `ARTISTS` 字段，声优写入 `PERFORMER` 字段，保持 `TPE1` / `©ART` 原样不动以兼容各类客户端；仅对 3 类已核实的硬伤（学园曲目把作曲家混入歌手串、歌手栏为空、明确标反的双子声优）同步修正展示串。
4. **全量可逆**：所有写入操作必须经过「生成计划（`--plan-json`）→ 复核断言 → 执行写入（`--apply-plan --backup-log`）」，每条修改前均记录修改前原始值至 JSONL 日志，随时可通过 `--rollback` 一键还原。
5. **不主动调扫描接口**：写入后由 Navidrome 自动增量扫描；仅在修改 `navidrome.toml` 分隔符配置后需要清理旧曲目残留拆分时，再手动执行一次 Full Scan。

---

## Navidrome 配套配置与字段映射

### 1. `navidrome.toml` 建议配置

```toml
[Tags.Artist]
Split = [",", "、"]
```

- **不要将 `"・"` 放入 `Tags.Artist.Split`**：偶像大师中大量角色名与组合名自身包含中点（如 `エミリー・スチュアート`、`双海亜美・真美`、`アライブファクター` 联名等），拆分 `"・"` 会产生碎裂艺术家词条。
- 写入 `ARTISTS` 多值标签后，Navidrome（`>= 0.55`，实测 `0.65.0`）会直接采用 `ARTISTS` 作为多艺术家索引，不会再对 `ARTISTS` 二次应用 `Split`。

### 2. 跨格式标签映射（MP3 / M4A）

| 语义 | MP3（ID3v2.4） | M4A（MP4） | 格式约定 |
| --- | --- | --- | --- |
| 展示歌手 | `TPE1` | `©ART` | 默认保持原样（3 类硬伤除外） |
| 多值歌手/组合索引 | `TXXX:ARTISTS` | `----:com.apple.iTunes:ARTISTS` | 多值数组，放规范角色名及/或官方组合名 |
| 多值声优（演职员） | `TXXX:PERFORMER` | `----:com.apple.iTunes:PERFORMER` | 多值数组，格式为 `"声优 (角色)"` |
| 专辑艺术家 | `TPE2` | `aART` | 两级收敛（固定组合 / 事务所） |
| 作曲家 | `TCOM` | `©wrt` | 多值数组，纯作曲家名（无工作室后缀） |
| 作词家 | `TEXT` | `----:com.apple.iTunes:LYRICIST` | 多值数组，纯作词家名（伴奏轨不回填） |
| 编曲家 | `TXXX:ARRANGER` | `----:com.apple.iTunes:ARRANGER` | 多值数组，纯编曲家名（清理重复 `TIPL` 编曲项） |
| 唱片品番 | `TXXX:CATALOGNUMBER` | `----:com.apple.iTunes:CATALOGNUMBER` | 官方规范品番（如 `COCX-42001`） |
| 发行日期 | `TDRC` | `©day` | 精确 `YYYY-MM-DD` |

---

## 一、专辑与基础标签治理（`metadata_curator.py`）

通过 `--layers l1,l2,l3b,l3u` 分层控制：

### Layer 1（`l1`）：高置信锚点补齐与编码归一
- **Unicode 归一**：所有文本标签统一 `NFD → NFC`（解决 macOS 浊点分离导致的搜索与去重异常）。
- **`CATALOGNUMBER` 补齐与纠错**：仅对高置信匹配（品番 / 规范化精确标题 / 曲目高度重合）的官方专辑补齐缺失品番；若原字段误填了 12–13 位 EAN/JAN 条形码，自动替换为官方品番。
- **`DATE` 精确化**：
  - 仅接受合法历史日期（`2005-01-01 <= date < today(JST)`）。
  - 优先采用官方发行日将空日期或仅年份（`YYYY`）升级为 `YYYY-MM-DD`。
  - 兜底可从目录名日期前缀提取（如 `[2024.05.16]`、`[240516]`、`240516 ...`），并统一同目录内所有曲目日期。
- **排除保护**：跳过非原始盘音源（`MOIW`、`Live Audio / Blu-ray Audio`、`Orchestra`、`Piano Collection`、`Non-Stop Mix`、`8-bit` 等），防止误绑官方 CD 锚点。

### Layer 2（`l2`）：硬伤定向修复
- 常见中文简体/日文错字精确替换（如 `川島端樹 → 川島瑞樹`、`三峰唯華 → 三峰結華`、`田中真美々 → 田中摩美々`、`藤田琴音 → 藤田ことね`、`紫云清夏 → 紫雲清夏`、`葛城莉莉娅 → 葛城リーリヤ`、`我那覇响 → 我那覇響`、`沼仓爱美 → 沼倉愛美` 及日本县名简体字 `县ver. → 県ver.`）。
- 支持通过外部 JSON 定向修复缺失曲号、拆盘合并、截断标题/专辑名。

### Layer 3（`l3b` + `l3u`）：展示层轻量归一与 `ALBUM_ARTIST` 两级收敛
- **系列前缀统一（`l3b`）**：统一 `THE iDOLM@STER` / 全角 `＠` 写法，剥离冗余前缀。
- **`ALBUM_ARTIST` 两级收敛（`l3u`）**：
  - **第一级（保留官方固定组合）**：保留规范组合名，并合并组合别名变体（如 `PRINCESS STARS → プリンセススターズ`、`MILLIONSTARS → 765 MILLION ALLSTARS`、`Team.Luna[...] → Team.Luna`、`ピコピコプラネッツ,... → ピコピコプラネッツ`）。
  - **第二级（收口至企划事务所）**：所有含 `(CV:...)` 的单人/多人声优串、单人偶像名、跨组临时拼盘统一收口至对应事务所：
    - `765pro` / `million_live` → `765PRO`
    - `cinderella_girls` → `346PRO`
    - `sidem` → `315PRO`
    - `shiny_colors` → `283PRO`
    - `gakuen` → `初星学園`
    - `va_liv` → `vα-liv`
    - `cross_brand` → `THE IDOLM@STER`

---

## 二、多艺术家与声优标注规则（`artist_tagger.py`）

### 1. 非演唱轨跳过规则
以下轨不写 `ARTISTS` / `PERFORMER`，自动跳过：
- **伴奏轨**：标题含 `off vocal`、`オリジナル・カラオケ`、`カラオケ`、`karaoke`、`instrumental`、`\binst\.?\b`、`伴奏 ver`。
- **广播剧 / 对谈轨**：标题含 `ドラマ`、`\bdrama\b`（**必须带词边界**，避免误伤 `DRAMATIC STARS` / `DRAMATIC NONFICTION`）、`番外編`、`プロローグ`、`エピローグ`、`トーク`、`\btalk\b`、`ミニドラマ`、`オーディオドラマ`、`ご挨拶`、`ラジオ小説`、`ボーナス・トラック`。
- **OST / BGM / 器乐 / Remix 轨**：专辑含 `soundtrack` / `ost` / `bgm` / `サントラ` / `piano collection` / `orchestra` / `non-stop mix` / `8-bit` / `instrumental collection` / `to d@nce to`；或标题含 `BGM`；或歌手以 `Remixed by` 开头、或命中 `bgm_composers` 列表。
- **Live / BD 音轨**：路径或专辑命中 `moiw` / `live audio` / `blu-ray audio` / `ライブ音源`。

### 2. 权威词表与历史声优更换时间线（`imas_roster.json`）
- **词表规模**：259 位官方角色、113 支官方固定组合、59 个大团体别名映射，以及角色/声优错字与罗马音别名表。
- **历史声优更换切分（按曲目 `date` 判断）**：

| 角色 | 切换分界日 | 分界日前（初代声优） | 分界日起（现役声优） |
| --- | --- | --- | --- |
| 萩原雪歩 | `2010-12-01` | 落合祐里香 | 浅倉杏美 |
| 九十九一希 | `2020-08-01` | 徳武竜也 | 比留間俊哉 |
| 三峰結華 | `2022-04-01` | 成海瑠奈 | 希水しお |

- **人名空格规范**：去除日文字符（平假名/片假名/汉字）之间多余空格（如 `篠澤 広 → 篠澤広`），保留拉丁字母词间空格。
- **超大合唱上限（`MAX_EXPANDED_ARTISTS = 15`）**：超过 15 人的全员大合唱以及全企划大团体（如 `765PRO ALLSTARS`、`315 ALLSTARS`、`シンデレラガールズ`、`Project LUMINOUS`、`初星学園` 等）仅写大团体名，不展开成员与声优。
- **固定组合单曲的个人 Solo 覆盖**：若原歌手为固定组合名（如 `Re;IRIS`、`Begrazia`），但曲名明确标注 `[角色 Solo ver.]` / `(角色 ソロVer.)` / `ソロ・リミックス`，则优先覆盖为该单人角色与声优，避免把整队成员标进独唱轨。

### 3. 六级渐进严格正则批次（`b1` – `b6`）

按优先级从高到低依次匹配，命中即止：

| 批次 | 规则范围 | 输出示例 |
| --- | --- | --- |
| **B1** | 严格含 `CV` 标注：单人 `角色(CV:声优)`、多人列表、组合括注 `组合[角色(CV:声优), ...]`、少量无冒号变体及明确联动嘉宾（如 `星街すいせい`） | `ARTISTS`: 组合(如有)+全员角色；`PERFORMER`: `声优 (角色)` |
| **B2** | 精确官方固定组合（展开为组合+成员+声优；含 Solo 标题覆盖）与大团体名规范化（不展开） | `灼熱少女` → `['灼熱少女', '田中琴葉', ...]` + 5 位声优 |
| **B3** | 严格纯单名：规范角色名、`双海亜美・真美`、765 罗马音+日文双写、广播声优单名 | `所惠美` → `['所恵美']` + `['藤井ゆきよ (所恵美)']` |
| **B4** | 严格纯多人结构：无 `CV` 前缀的 `Role (VA)` 列表、组合 `&` 组合、组合 `+` 成员、`ぷちます！` 固定搭档、全员命中词表的多角色或纯声优列表 | `天海春香 & はるかさん` → `['天海春香', 'はるかさん']` |
| **B5** | 扩展组合/联动结构：`Role (VA)` 单人/多人、外部主题曲歌手（`Snow*` / `橋本みゆき` / `結城アイラ`）、`Role feat. Role`、SideM 属性前缀（`フィジカル:` 等）、`大团体 (角色...)`、嵌套括号 `Unit (Role (VA), ...)`、`Unit・ Role1、Role2 [with Role3]` | `XENOGLOSSIA` 外部歌手仅写 `ARTISTS` 与 `PERFORMER` 本人名 |
| **B6** | 长尾硬伤收口：<br>1. 空白歌手的 `アイ NEED YOU` 从标题提取角色并补写 `©ART`<br>2. 严格无括号 `Role, VA`（要求角色与声优校验一致）<br>3. 学园 `初星学園, 作曲家, [组合/班级(...)/角色]` 剥离作曲家，写干净的 `ARTISTS` / `PERFORMER` 并清洗展示串 `©ART`<br>4. 明确核实的双子声优标反修复（`大崎甜花` ↔ `前川涼子`，`大崎甘奈` ↔ `黒木ほの香`）<br>5. `vα-liv` 单人 `& vα-liv`、超大合唱收口、3 条动画双团联动复合拼写 | `初星学園, ギガP, 花海咲季` → `ARTISTS=['花海咲季']`, `©ART='花海咲季'` |

### 4. 有意保留不处理的尾项
- 制作人 / 事务所职员主唱曲（如 `プロデューサー`、`315プロダクション社歌`、`音無小鳥 feat. 高木順二朗`）
- 跨作品联动曲（含非偶像大师角色，如 `異次元★♥BIGBANG`）
- 电台嘉宾 / 现实歌手非企划角色翻唱轨（如 `細井治`）

---

## 三、作词 / 作曲 / 编曲清洗与官方回填规则（`credits_tagger.py`）

同时覆盖「存量标签清洗」与「从官方 `catalog.db` 严格回填缺失字段」，统一写入：
- **MP3（ID3v2.4）**：`TCOM`（composer）、`TEXT`（lyricist）、`TXXX:ARRANGER`（arranger，若原文件 `TIPL` 中含 `arranger` 则迁移清理，保留其他 `TIPL` 演职员）
- **M4A（MP4）**：`©wrt`（composer）、`----:com.apple.iTunes:LYRICIST`、`----:com.apple.iTunes:ARRANGER`

### 1. 创作者名称清洗规范（`clean_credit_list`）
1. **清除伪占位符**：丢弃 `THE IDOLM@STER Series`、`THE IDOLM@STER`、`Unknown`、`Various Artists`（仅当存在占位符时清空或允许继续走官方回填）。
2. **多作者顶层拆分**：按括号外顶层分隔符 `,`、`、`、`/`、`／`、`&`、`＆` 拆分（忽略括号内逗号如 `(Digz, Inc. Group)`、`(HOVERBOARD,Inc.)`，完整保留艺名 `諭吉佳作/men`）。
3. **剥离厂牌外壳**：解开 `BNSI(...)`、`NBSI(...)`、`NBGI(...)`、`BNEI(...)`、`BNGI(...)`、`BSI(...)`（含官网缺左括号笔误如 `NBGI LindaAI-CUE)`）并递归拆分内部合写作者（如 `BNSI(くぼけん・エトウ)` → `['くぼけん', 'エトウ']`）。
4. **罗马音双写归一**：`Romanji (日文本名)` 统一收敛为日文本名（如 `Satoru Kosaki (神前 暁)` → `神前暁`、`Hiroto Sasaki (佐々木 宏人)` → `佐々木宏人`），并映射明确核实的纯罗马音别名（如 `Mori Yuriko → 森由里子`、`Hata Aki → 畑亜貴`、`Endou Fubito → 遠藤フビト`）。
5. **剥离工作室/厂牌/乐队/职责后缀**：按严格白名单剥离 `(...)` / `（...）` / `[...]` 附属后缀（涵盖 `Arte Refact`、`TRYTONELABO`、`Dream Monster`、`MONACA`、`KEYTONE`、`SUPA LOVE`、`Blue Bird's Nest`、`HANO`、`onetrap`、`Elements Garden`、`Bandai Namco Studio[s] Inc.`、`バンダイナムコスタジオ`、`Cygames`、`Rebrast`、`Digz, Inc. Group`、`sixth floor`、`IKW`、`HOVERBOARD`、`Nostalgic Orchestra`、`agehasprings`、`IOSYS`、`PSYCHIC LOVER`、`COOL&CREATE`、`Strings`、`Orchestra` 等），同时**保留个人艺名括号别名**（如 `Eunsol(1008)`、`emon(Tes.)`）。
6. **中点「・」合作拆分与白名单保护**：顶层 `・` 拆为多作者（如 `橘亮祐・篠崎あやと`），同时通过白名单 `DOT_NAME_WHITELIST` 保护自带中点的单一创作者（`R・O・N`、`m.c.A・T`、`オリバー・グッド`、`M・A・O` 等）。
7. **异体字、弯引号与日文空格归一**：去除日文姓名间空格（`神前 暁 → 神前暁`、`渡辺 翔 → 渡辺翔`、`出口 遼 → 出口遼`），统一 `石黑剛 → 石黒剛`、`鶴﨑輝一 → 鶴崎輝一`、`MC TC → MCTC`、`TAKU INOUE → Taku Inoue`、`Giz’Mo → Giz'Mo`。

### 2. 官方 `catalog.db` 两级严格回填规则
- **跳过非歌曲轨**：广播剧/对谈（`drama_talk`）、OST/BGM（`ost_bgm`）、Live BD（`live_bd`）不参与 `catalog.db` 回填。
- **伴奏轨策略**：Off Vocal / Karaoke / Instrumental 仅回填 `composer` 与 `arranger`，**不回填 `lyricist`**。
- **已有标签保护**：磁盘已有非占位符的作词/作曲/编曲时，仅做就地清洗，不用跨专辑结果覆盖。
- **两级严格查找（绝不模糊猜测）**：
  - **Tier 1（精确盘内匹配）**：优先按 `CATALOGNUMBER + 规范曲名`，其次按 `规范专辑名 + 规范曲名` 精确命中。
  - **Tier 2（全库无冲突曲名传播）**：先对 `catalog.db` 全表执行 `clean_credit_list` 归一化，仅当某规范曲名在全库中该角色对应唯一创作者集合（且不在过短/泛化词黑名单内）时跨版本传播；若存在真实同名异曲或多版本不同编曲/作词冲突（如 `メッセージ`、`karma`、`migratoryechoes`），自动跳过并输出至 `--conflicts-report`。

---

## 四、标准操作流程（SOP）

### 新增或增量批处理推荐命令

```bash
# 1. 专辑级锚点与 ALBUM_ARTIST 预览
python3 scraper/metadata_curator.py \
  --catalog-db ./data/catalog.db \
  --navidrome-db /var/lib/navidrome/navidrome.db \
  --music-root /path/to/music \
  --layers l1,l2,l3b,l3u \
  --dry-run

# 2. 多艺术家与声优严格正则预览 + 导出计划与未命中清单
python3 scraper/artist_tagger.py \
  --navidrome-db /var/lib/navidrome/navidrome.db \
  --music-root /path/to/music \
  --batches b1,b2,b3,b4,b5,b6 \
  --dry-run \
  --plan-json ./data/artist_plan.json \
  --unmatched-report ./data/artist_unmatched.json

# 3. 人工/脚本复核 artist_plan.json 无脏值后，按计划无损写入
python3 scraper/artist_tagger.py \
  --apply-plan ./data/artist_plan.json \
  --backup-log ./data/artist_rollback.jsonl

# 4. 作词 / 作曲 / 编曲清洗与官方回填预览 + 写入
python3 scraper/credits_tagger.py \
  --catalog-db ./data/catalog.db \
  --navidrome-db /var/lib/navidrome/navidrome.db \
  --music-root /path/to/music \
  --dry-run \
  --plan-json ./data/credits_plan.json \
  --conflicts-report ./data/credits_conflicts.json

python3 scraper/credits_tagger.py \
  --apply-plan ./data/credits_plan.json \
  --backup-log ./data/credits_rollback.jsonl

# 5. 如需回滚（三套工具均支持一键还原）
python3 scraper/artist_tagger.py --rollback ./data/artist_rollback.jsonl
python3 scraper/credits_tagger.py --rollback ./data/credits_rollback.jsonl
```

### 扩展词表时的自检要求
每次修改 `scraper/imas_roster.json` 后，应确保：
1. `fixed_units` 中的每位成员均存在于 `roles` 中（0 缺失）；
2. 新增角色/声优统一使用 NFC 编码、无多余日文间空格；
3. 生成 `artist_plan.json` 后检查所有目标 `artists` / `performers` 均非空、不含 `CV` 残留与非法分号（`Re;IRIS` 除外），并在写入后用 `navidrome inspect -c /etc/navidrome/navidrome.toml <sample>` 抽检确认解析正常且内嵌封面完整。
