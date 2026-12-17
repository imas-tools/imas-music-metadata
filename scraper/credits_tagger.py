#!/usr/bin/env python3
"""
IM@S 曲库作词（LYRICIST）/ 作曲（COMPOSER）/ 编曲（ARRANGER）严格清洗与补全工具
================================================================================

面向 Navidrome >= 0.55（实测 0.65.0）原生多值演职员索引，无损写入：
  - MP3 (ID3v2.4) : TCOM（composer）、TEXT（lyricist）、TXXX:ARRANGER（arranger）
  - M4A (MP4)     : ©wrt（composer）、----:com.apple.iTunes:LYRICIST、----:com.apple.iTunes:ARRANGER

核心原则：
  1. 两件事一次做好：
     a) 清洗库内已有作词/作曲/编曲标签（剥离工作室/厂牌后缀、拆开多值、统一罗马音双写、去日文姓名空格）；
     b) 从官方 catalog.db 为缺失字段补全（先按同专辑精确匹配，再按清洗后零冲突的规范曲名跨版本传播）；
  2. 严格拒绝猜测：同一规范曲名在 catalog.db 中若对应多位不同作曲家/作词家/编曲家，自动跳过并输出冲突清单；
  3. 伴奏轨（Off Vocal / Karaoke / Instrumental）补齐 composer 与 arranger，不写 lyricist；
     广播剧 / OST BGM / MOIW Live BD 音轨不参与 catalog.db 回填；
  4. 全部改动前保存完整 JSONL 回滚日志，随时可通过 --rollback 一键还原；绝不破坏音频流与内嵌封面。
"""

from __future__ import annotations

import argparse
import csv
import html
import json
import re
import sqlite3
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# 非歌曲轨识别（与 artist_tagger.py 保持一致）
OFFVOCAL_RE = re.compile(
    r"off\s*vocal|オリジナル[・\s]*カラオケ|カラオケ|karaoke|instrumental|\binst\.?\b|伴奏\s*ver",
    re.I,
)
DRAMA_RE = re.compile(
    r"ドラマ|\bdrama\b|番外編|プロローグ|エピローグ|トーク|\btalk\b|ミニドラマ|オーディオドラマ|ご挨拶|連続ラジオ小説|ラジオ小説|^ボーナス[・\s]*トラック\d*$",
    re.I,
)
OST_ALBUM_RE = re.compile(
    r"sound\s*track|\bost\b|\bbgm\b|サントラ|piano\s*collection|orchestra|non-stop\s*mix|8-?bit|idre@mlost|instrumental\s*collection|to\s*d@nce\s*to",
    re.I,
)
BGM_TITLE_RE = re.compile(r"\(BGM|\bBGM\b|BGM\s*Version", re.I)
MOIW_LIVE_RE = re.compile(r"moiw|blu-?ray\s*audio|live\s*(?:audio|bd|blu-?ray)|ライブ音源", re.I)

# 过短或过于泛化的曲名，不允许跨专辑传播（仅允许同专辑精确匹配）
GENERIC_NORM_TITLES = {
    "intro",
    "outro",
    "overture",
    "interlude",
    "prologue",
    "epilogue",
    "opening",
    "ending",
    "theme",
    "bgm",
    "encore",
    "bonustrack",
    "star",
    "dream",
    "love",
    "smile",
    "shine",
    "future",
    "promise",
    "believe",
    "forever",
    "over",
    "next",
}

# 厂牌/工作室/乐队/职责附属后缀（严格白名单，避免误删个人艺名别名如 Eunsol(1008)、emon(Tes.)）
STUDIO_SUFFIX_RE = re.compile(
    r"\s*[\(（\[]\s*(?:"
    r"Arte\s*Refact|TRYTONELABO|Dream\s*Monster|MONACA|KEYTONE|SUPA\s*LOVE|"
    r"Blue\s*Bird['’]s\s*Nest|HANO|onetrap|Elements\s*Garden(?:\s*inc\.?)?|"
    r"Bandai\s*Namco\s*Studios?\s*Inc\.?|バンダイナムコスタジオ|バンダイナムコエンターテインメント|"
    r"BNSI|NBGI|BNEI|NBSI|BNGI|Cygames|Rebrast|Digz,?\s*Inc\.?\s*Group|sixth\s*floor|IKW|"
    r"Relic\s*Lyric,?\s*inc\.?|Smile\s*Publishers\s*Ltd\.?|LIVE\s*LAB\.?|TRIFRONTIER|"
    r"ESTIMATE|Nostal?r?gic\s*Orchestra|APDREAM|FirstCall|Hifumi,?\s*inc\.?|"
    r"from\s*Jam9|IOSYS|PSYCHIC\s*LOVER|fhána|"
    r"Strings|Orchestra|編曲|弦編曲|ストリングスアレンジ|ストリングス編曲|ブラス編曲|コーラスアレンジ|平山大介・福山整|SUPALOVE|SCOOP\s*MUSIC|F\.M\.F|"
    r"Sound\s*City|VERYGOO|agehasprings(?:\s*Party)?|LOVE\s*ANNEX|KADOKAWA|Lantis|TOY['’]S\s*FACTORY|"
    r"CWF|INCS\s*toenter|Peak\s*A\s*Soul\+?|HOVERBOARD(?:,?\s*Inc\.?)?|Star\s*Jam\s*Corporation|"
    r"onetrap\s*inc\.?|Sony\s*Music\s*Publishing|USM|ZENTA|"
    r"Wienners|Void_Chords|luxis|COOL&CREATE|クラムボン|FLOW|note\s*native|"
    r"BUSTED\s*ROSE|LSMJ|CoRecTive|Team\.ねこかん\[猫\]|FAKE\s*TYPE\.?|"
    r"MYSTICAL\s*NIGHT|とけた電球|MintJam"
    r")\s*[\)）\]]",
    re.I,
)

# 罗马音 (日文本名) -> 日文本名（如 "Satoru Kosaki (神前 暁)" / "Hiroto Sasaki (佐々木 宏人)" -> "神前暁" / "佐々木宏人"）
# 明确排除中点「・」(U+30FB)，避免把 "invisible manners(平山大介・福山整)" 误当成单人罗马音双写
ROMANJI_PAREN_JP_RE = re.compile(
    r"^[A-Za-z][A-Za-z0-9.\-'\s]+\s*[\(（]\s*(?P<jp>[\u3005\u3040-\u30fa\u30fc-\u30ff\u4e00-\u9fff][\u3005\u3040-\u30fa\u30fc-\u30ff\u4e00-\u9fff\s]+)\s*[\)）]$"
)

# 万代南梦宫音效前缀外壳（BNSI(佐藤貴文) / NBGI(中川浩二・小林啓樹) / 缺左括号的 NBGI LindaAI-CUE) 等）
BN_WRAPPER_RE = re.compile(r"^(?:BNSI|NBSI|NBGI|BNEI|BNGI|BSI)(?:\s*[\(（]\s*|\s+)(?P<inner>[^\)）]+)[\)）]$", re.I)

# 尾部非本职信息截断（如 "内田哲也 (Cygames) ストリングスアレンジ:東大路憲太" / "真崎エリカ 作曲·"）
TRAILING_NOISE_RE = re.compile(
    r"\s+(?:(?:ストリングス|ブラス|コーラス|弦|管)アレンジ|弦編曲|管編曲|弦管編曲|作曲|作詞|編曲)\s*[:：·・･]?.*$",
    re.I,
)

# 本名自带 & 的创作者白名单（拆分多作者时绝不拆开）
AMP_NAME_WHITELIST = {
    "TAK&BABY",
}

# 本名自带中点「・」的创作者白名单（拆分多作者时绝不拆开）
DOT_NAME_WHITELIST = {
    "R・O・N",
    "m.c.A・T",
    "オリバー・グッド",
    "M・A・O",
    "A・S・T",
    "D・A・I",
    "K・I・T",
}

# 明确核实的异体字/罗马音/大小写归一别名表
PERSON_ALIASES: dict[str, str] = {
    "石黑剛": "石黒剛",
    "鶴﨑輝一": "鶴崎輝一",
    "MC TC": "MCTC",
    "TAKU INOUE": "Taku Inoue",
    "taku inoue": "Taku Inoue",
    "Eunsol (1008)": "Eunsol(1008)",
    "Mori Yuriko": "森由里子",
    "Endou Fubito": "遠藤フビト",
    "Hata Aki": "畑亜貴",
    "Nakatsuka Takeshi": "中塚武",
    "Sasaki Hiroto": "佐々木宏人",
    "Uchida Tetsuya": "内田哲也",
    "Hashimoto Yukari": "橋本由香利",
    "Misawa Yasuhiro": "三澤康広",
    "KOHSHI ASAKAWA": "浅川甲史",
    "KEIGO HAYASHI": "林圭吾",
    "Kohei Yokono": "横野康平",
    "Giz’Mo": "Giz'Mo",
    "おおくぼひろし": "大久保博",
    "結城アイラ作": "結城アイラ",
    "松井洋平作": "松井洋平",
    "デレパジ(福原綾香/大橋彩香/佳村はるか/原紗友里/青木瑠璃子)": "デレパジ",
}

# 无效占位词（清洗时直接丢弃）
PLACEHOLDER_CREDITS = {
    "THE IDOLM@STER Series",
    "THE IDOLM@STER",
    "Unknown",
    "Various Artists",
}

# 跨版本曲名归一化（去掉括号内版本标注与空白标点）
VERSION_PAREN_RE = re.compile(
    r"[\(\[（【][^)\]）】]*(?:"
    r"ver\.?|version|mix|remix|edit|solo|ソロ|off\s*vocal|カラオケ|karaoke|"
    r"inst(?:rumental)?|ショート|game|full|ロング|long|リミックス|original|オリジナル|"
    r"m@ster|master|tv\s*size|short|bonus|acoustic|piano|live|ballad|arrange|アレンジ|"
    r"sing|feat\.?|cv[:：.\s]|vocal|ボーカル|みんなで|全員|合唱|リマスター|remaster"
    r")[^)\]）】]*[\)\]）】]",
    re.I,
)
REMIX_SKIP_ARR_RE = re.compile(
    r"(?<!solo\s)(?<!ソロ)(?<!ソロ・)(?:remix|リミックス)|arrange|アレンジ|8-?bit|piano\s*ver|acoustic|re-?mix|リアレンジ",
    re.I,
)
TRAIL_SOLO_REMIX_RE = re.compile(r"(?:\s+|[〜~]\s*)[^〜~()（）\[\]]{1,25}?ソロ[・\s]*リミックス\s*[〜~]?\s*$")
TRAIL_DASH_VER_RE = re.compile(
    r"\s*[-－〜~]\s*[^-－〜~]{1,40}?(?:mix|バージョン|ver\.?|version|colors)\s*[-－〜~]\s*$",
    re.I,
)
TRAIL_BARE_VER_RE = re.compile(
    r"(?:\s+|(?<=[)）]))[^()（）\[\]]{1,30}?\s*(?:solo\s*ver\.?|ver\.?|バージョン)\s*$",
    re.I,
)
TRAIL_UTA_RE = re.compile(r"\s*歌[:：].*$")
SIDEM_PREFIX_QUOTE_RE = re.compile(r"^[^「]+?[\(（]\s*cv\.?[^)）]+[\)）]\s*「([^」]+)」$", re.I)
SIDEM_SLASH_CV_RE = re.compile(r"^(.+?)\s*[/／]\s*[^/／]+?[\(（]\s*cv\.?[^)）]+[\)）]\s*$", re.I)

PUNCT_SPACE_RE = re.compile(r"[\s　・･·!！?？~〜～\-‐―－'’\"“”.,、。:：;；/／&＆×+＋☆★♪♥♡]+")


def _import_mutagen():
    try:
        from mutagen.id3 import ID3, TCOM, TEXT, TIPL, TXXX  # type: ignore
        from mutagen.mp4 import MP4, MP4FreeForm  # type: ignore
    except ImportError as exc:
        raise SystemExit("执行写入或回滚需要安装 mutagen：pip install mutagen") from exc
    return ID3, TCOM, TEXT, TIPL, TXXX, MP4, MP4FreeForm


def strip_jp_spaces(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "").strip()
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"(?<=[\u3040-\u30ff\u4e00-\u9fff])\s+(?=[\u3040-\u30ff\u4e00-\u9fff])", "", s)
    return s


def dedup_preserve(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for x in items:
        if x and x not in seen:
            seen.add(x)
            out.append(x)
    return out


def norm_song_title(title: str) -> str:
    s = unicodedata.normalize("NFKC", title or "").lower().strip()
    mq = SIDEM_PREFIX_QUOTE_RE.match(s)
    if mq:
        s = mq.group(1).strip()
    ms = SIDEM_SLASH_CV_RE.match(s)
    if ms:
        s = ms.group(1).strip()
    s = TRAIL_UTA_RE.sub("", s).strip()
    # 连续剥离多层尾部版本括号与无括号版本后缀，如 "Song (M@STER VERSION) (Off Vocal)" / "Song 島村卯月ソロ・リミックス"
    prev = None
    while prev != s:
        prev = s
        s = VERSION_PAREN_RE.sub("", s).strip()
        s = TRAIL_SOLO_REMIX_RE.sub("", s).strip()
        s = TRAIL_DASH_VER_RE.sub("", s).strip()
        s = TRAIL_BARE_VER_RE.sub("", s).strip()
    s = PUNCT_SPACE_RE.sub("", s)
    return s


def norm_album_title(album: str) -> str:
    s = unicodedata.normalize("NFKC", album or "").lower().strip()
    s = PUNCT_SPACE_RE.sub("", s)
    return s


def norm_catalog(cat: str) -> str:
    s = unicodedata.normalize("NFKC", cat or "").strip().upper().replace("_", "-")
    s = re.split(r"[～〜~→]", s)[0].strip()
    m = re.match(r"^([A-Z]{2,5}-\d{3,6})(?:-\d{1,6})?$", s)
    return m.group(1) if m else s


def _split_top_level(s: str, seps: str) -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch in "([（【":
            depth += 1
            buf.append(ch)
        elif ch in ")]）】":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif depth == 0 and ch in seps:
            if ch == "/":
                prev_s = "".join(buf)
                # 保留 諭吉佳作/men 这类无空格艺名中的 '/'
                if prev_s.endswith("諭吉佳作") and s[i + 1 : i + 4].lower() == "men":
                    buf.append(ch)
                    i += 1
                    continue
            tok = "".join(buf).strip()
            if tok:
                parts.append(tok)
            buf = []
        else:
            buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        parts.append(tail)
    return parts


def _clean_single_atom(raw: str) -> list[str]:
    s = unicodedata.normalize("NFC", raw or "").strip()
    s = s.replace("’", "'").replace("‘", "'")
    s = s.strip("《》〈〉、,，/／:：·・･※ ")
    if not s or s in PLACEHOLDER_CREDITS:
        return []

    # 清理残余角色前缀或尾部脏信息（如 "編曲:竹市佳伸" / "真崎エリカ 作曲·" / "河田貴央&juun.coo 作曲・編曲・河田貴央"）
    s = re.sub(r"^(?:作詞|作曲|編曲)\s*[:：]\s*", "", s).strip()
    s = TRAILING_NOISE_RE.sub("", s).strip()
    s = s.strip("《》〈〉、,，/／:：·・･※ ")
    if not s or s in PLACEHOLDER_CREDITS:
        return []

    # 解开 BNSI(...) / NBGI(...) / NBSI(...) 外壳（内部可能包含多人，递归清洗）
    m_bn = BN_WRAPPER_RE.match(s)
    if m_bn:
        return clean_credit_list([m_bn.group("inner")])

    # 若出现未成对的残余右括号（官方 HTML 笔误，如 "神前暁)" / "s.a.u.)"），剥除尾部右括号
    if s.endswith((")", "）")) and "(" not in s and "（" not in s:
        s = s.rstrip(")）").strip()

    # 先剥离工作室/厂牌/乐队/职责后缀
    s = STUDIO_SUFFIX_RE.sub("", s).strip()
    s = s.strip("《》〈〉、,，/／:：·・･※ ")
    if not s or s in PLACEHOLDER_CREDITS:
        return []

    if s == "夕野ヨシミ狐夢想":
        return ["夕野ヨシミ", "狐夢想"]

    # 罗马音 (日文本名) -> 日文本名
    m_rj = ROMANJI_PAREN_JP_RE.match(s)
    if m_rj:
        s = m_rj.group("jp").strip()

    # 若剥离后还包含顶层中点「・」且不在白名单中，检查是否合作多人
    if ("・" in s or "･" in s) and s not in DOT_NAME_WHITELIST:
        # 避免拆分单个西文片假名姓名（如 "オリバー・グッド" 虽已在白名单，但兜底保护纯2段片假名如 "ジョン・スミス"）
        s_dot = s.replace("･", "・")
        if s_dot not in DOT_NAME_WHITELIST:
            dot_parts = _split_top_level(s_dot, "・")
            if len(dot_parts) > 1:
                out_dot: list[str] = []
                for dp in dot_parts:
                    out_dot.extend(_clean_single_atom(dp))
                return out_dot

    s = strip_jp_spaces(s)
    s = PERSON_ALIASES.get(s, s)
    if not s or s in PLACEHOLDER_CREDITS or s in ("・", "･", "-", "—"):
        return []
    return [s]


def clean_credit_list(raw_values: list[str]) -> list[str]:
    """严格清洗单/多值作词/作曲/编曲列表。"""
    out: list[str] = []
    for raw in raw_values:
        if not raw:
            continue
        s = unicodedata.normalize("NFC", html.unescape(str(raw))).strip()
        if not s or s in PLACEHOLDER_CREDITS:
            continue
        if s in AMP_NAME_WHITELIST:
            out.append(s)
            continue
        # 先按顶层逗号/顿号/斜杠/& 拆分（忽略括号内部逗号如 Digz, Inc. Group）
        for chunk in _split_top_level(s, ",、/／&＆"):
            out.extend(_clean_single_atom(chunk))
    return dedup_preserve(out)


def is_non_song_for_backfill(title: str, album: str, rel_path: str) -> str | None:
    if DRAMA_RE.search(title) or DRAMA_RE.search(album):
        return "drama_talk"
    if OST_ALBUM_RE.search(album) or BGM_TITLE_RE.search(title):
        return "ost_bgm"
    if MOIW_LIVE_RE.search(album) or MOIW_LIVE_RE.search(rel_path):
        return "live_bd"
    return None


def build_catalog_credit_index(catalog_db: Path | None, metadata_data_dir: Path | None = None):
    """
    从 catalog.db 和/或 imas-music-metadata/data (官方 CSV + enrichment + overrides) 构建两级查找表（全部经过 clean_credit_list 归一）：
      1. by_cat_title[(norm_cat, norm_title)] -> {role: list[str]}
      2. by_alb_title[(norm_album, norm_title)] -> {role: list[str]}
      3. by_title_unique[norm_title] -> {role: list[str]}（仅当该曲名在全库该角色下唯一无冲突时收录）
    """
    by_cat_title: dict[tuple[str, str], dict[str, Counter[tuple[str, ...]]]] = defaultdict(
        lambda: {"composer": Counter(), "lyricist": Counter(), "arranger": Counter()}
    )
    by_alb_title: dict[tuple[str, str], dict[str, Counter[tuple[str, ...]]]] = defaultdict(
        lambda: {"composer": Counter(), "lyricist": Counter(), "arranger": Counter()}
    )
    by_title_all: dict[str, dict[str, Counter[tuple[str, ...]]]] = defaultdict(
        lambda: {"composer": Counter(), "lyricist": Counter(), "arranger": Counter()}
    )

    def _add_track(title_raw: str, alb_norm: str, cats: list[str], role_vals: dict[str, list[str]]) -> None:
        nt = norm_song_title(title_raw)
        if not nt:
            return
        for role, raw_arr in role_vals.items():
            cleaned = clean_credit_list(raw_arr)
            if not cleaned:
                continue
            key_t = tuple(cleaned)
            by_title_all[nt][role][key_t] += 1
            if alb_norm:
                by_alb_title[(alb_norm, nt)][role][key_t] += 1
            for c in cats:
                by_cat_title[(c, nt)][role][key_t] += 1

    col_to_role = [("composers", "composer"), ("lyricists", "lyricist"), ("arrangers", "arranger")]

    if metadata_data_dir and (metadata_data_dir / "brands").is_dir():
        rel_meta_csv: dict[str, tuple[str, list[str]]] = {}
        tracks_list: list[dict[str, str]] = []
        tracks_by_key4: dict[tuple[str, str, str, str], list[dict[str, str]]] = defaultdict(list)
        tracks_by_key3: dict[tuple[str, str, str], dict[str, str] | None] = {}
        for brand_dir in sorted((metadata_data_dir / "brands").iterdir()):
            if not brand_dir.is_dir():
                continue
            rel_csv = brand_dir / "releases.csv"
            trk_csv = brand_dir / "tracks.csv"
            if rel_csv.exists():
                with rel_csv.open(encoding="utf-8", newline="") as f:
                    for r in csv.DictReader(f):
                        cats = [norm_catalog(c) for c in (r.get("catalog_numbers") or "").split(" | ") if c.strip()]
                        rel_meta_csv[r["slug"]] = (norm_album_title(r.get("title") or ""), [c for c in cats if c])
            if trk_csv.exists():
                with trk_csv.open(encoding="utf-8", newline="") as f:
                    for t in csv.DictReader(f):
                        row = dict(t)
                        tracks_list.append(row)
                        k4 = (row["release_slug"], row["disc"], row["track_number"], row["title"])
                        tracks_by_key4[k4].append(row)
                        k3 = (row["release_slug"], row["disc"], row["track_number"])
                        tracks_by_key3[k3] = None if k3 in tracks_by_key3 else row

        # Merge fujiwarahaji enrichment (ONLY empty official fields; keyed by 4-tuple including title!)
        enrich_csv = metadata_data_dir / "enrichment" / "fujiwarahaji_tracks.csv"
        if enrich_csv.exists():
            with enrich_csv.open(encoding="utf-8", newline="") as f:
                for patch in csv.DictReader(f):
                    targets = tracks_by_key4.get(
                        (patch["release_slug"], patch["disc"], patch["track_number"], patch["title"]),
                        [],
                    )
                    for target in targets:
                        for col, _ in col_to_role:
                            if not target.get("curated_" + col) and not target.get(col) and patch.get(col):
                                target["curated_" + col] = patch[col]

        # Apply manual overrides LAST (highest priority; strictly non-ambiguous 3-tuple)
        override_csv = metadata_data_dir / "overrides" / "tracks_overrides.csv"
        if override_csv.exists():
            with override_csv.open(encoding="utf-8", newline="") as f:
                for patch in csv.DictReader(f):
                    target = tracks_by_key3.get((patch["release_slug"], patch["disc"], patch["track_number"]))
                    if not target:
                        continue
                    for field, val in patch.items():
                        if val and field not in ("release_slug", "disc", "track_number"):
                            target[field] = "" if val == "__CLEAR__" else val

        for t in tracks_list:
            alb_norm, cats = rel_meta_csv.get(t["release_slug"], ("", []))
            role_vals: dict[str, list[str]] = {}
            for col, role in col_to_role:
                cell = t.get("curated_" + col) or t.get(col) or ""
                role_vals[role] = [x for x in cell.split(" | ") if x.strip()]
            _add_track(t.get("title") or "", alb_norm, cats, role_vals)
    elif catalog_db and catalog_db.exists():
        conn = sqlite3.connect(f"file:{catalog_db}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        rel_rows = conn.execute("SELECT id, title, catalog_numbers FROM releases").fetchall()
        rel_meta: dict[int, tuple[str, list[str]]] = {}
        for r in rel_rows:
            cats_raw = json.loads(r["catalog_numbers"] or "[]")
            cats = [norm_catalog(c) for c in cats_raw if c]
            rel_meta[r["id"]] = (norm_album_title(r["title"] or ""), [c for c in cats if c])

        trows = conn.execute("SELECT release_id, title, composers, lyricists, arrangers FROM tracks").fetchall()
        conn.close()

        for tr in trows:
            alb_norm, cats = rel_meta.get(tr["release_id"], ("", []))
            role_vals = {role: json.loads(tr[col] or "[]") for col, role in col_to_role}
            _add_track(tr["title"] or "", alb_norm, cats, role_vals)

    # 收敛为严格无冲突查找表
    def _only_if_unique(counter_map: dict[str, Counter[tuple[str, ...]]]) -> dict[str, list[str]]:
        res: dict[str, list[str]] = {}
        for role, cnt in counter_map.items():
            if len(cnt) == 1:
                res[role] = list(next(iter(cnt.keys())))
        return res

    cat_exact = {k: _only_if_unique(v) for k, v in by_cat_title.items()}
    alb_exact = {k: _only_if_unique(v) for k, v in by_alb_title.items()}

    title_unique: dict[str, dict[str, list[str]]] = {}
    conflicts: list[dict[str, Any]] = []
    for nt, role_map in by_title_all.items():
        if len(nt) < 2 or nt in GENERIC_NORM_TITLES:
            continue
        entry: dict[str, list[str]] = {}
        for role, cnt in role_map.items():
            if len(cnt) == 1:
                entry[role] = list(next(iter(cnt.keys())))
            elif len(cnt) > 1:
                # 若只是成员顺序完全相同集合（如 ['A', 'B'] vs ['B', 'A']），取出现次数最多的一组，不视为冲突
                by_fset: dict[frozenset[str], list[tuple[tuple[str, ...], int]]] = defaultdict(list)
                for tup, c_n in cnt.items():
                    by_fset[frozenset(tup)].append((tup, c_n))
                if len(by_fset) == 1:
                    best_tup = max(cnt.items(), key=lambda kv: kv[1])[0]
                    entry[role] = list(best_tup)
                else:
                    conflicts.append(
                        {
                            "norm_title": nt,
                            "role": role,
                            "variants": [{"people": list(k), "count": v} for k, v in cnt.most_common()],
                        }
                    )
        if entry:
            title_unique[nt] = entry

    return cat_exact, alb_exact, title_unique, conflicts


def read_disk_credits(fp: Path, suffix: str, ID3_cls, MP4_cls) -> tuple[str, list[str], list[str], list[str]]:
    """返回 (catalog_number, composers, lyricists, arrangers)。"""
    cat = ""
    comp: list[str] = []
    lyr: list[str] = []
    arr: list[str] = []
    if suffix == "mp3":
        try:
            tags = ID3_cls(fp)
        except Exception:
            return cat, comp, lyr, arr
        for f in tags.getall("TXXX:CATALOGNUMBER") + tags.getall("TXXX:catalognumber"):
            if f.text:
                cat = str(f.text[0])
                break
        for f in tags.getall("TCOM"):
            comp.extend(str(x) for x in f.text if str(x).strip())
        for f in tags.getall("TEXT"):
            lyr.extend(str(x) for x in f.text if str(x).strip())
        for f in tags.getall("TXXX:ARRANGER") + tags.getall("TXXX:arranger"):
            arr.extend(str(x) for x in f.text if str(x).strip())
        for f in tags.getall("TIPL"):
            for r_name, person in getattr(f, "people", []):
                if str(r_name).strip().lower() == "arranger" and str(person).strip():
                    arr.append(str(person).strip())
    elif suffix == "m4a":
        mp4 = MP4_cls(fp)
        if mp4.tags is None:
            return cat, comp, lyr, arr
        for ck in ("----:com.apple.iTunes:CATALOGNUMBER", "----:com.apple.iTunes:catalognumber"):
            if ck in mp4.tags and mp4.tags[ck]:
                cat = bytes(mp4.tags[ck][0]).decode("utf-8", errors="replace")
                break
        if "\xa9wrt" in mp4.tags:
            comp = [str(x) for x in mp4.tags["\xa9wrt"] if str(x).strip()]
        for lk in ("----:com.apple.iTunes:LYRICIST", "----:com.apple.iTunes:lyricist"):
            if lk in mp4.tags:
                lyr.extend(bytes(v).decode("utf-8", errors="replace") for v in mp4.tags[lk])
        for ak in ("----:com.apple.iTunes:ARRANGER", "----:com.apple.iTunes:arranger"):
            if ak in mp4.tags:
                arr.extend(bytes(v).decode("utf-8", errors="replace") for v in mp4.tags[ak])
    return cat, comp, lyr, arr


def apply_credit_actions(actions: list[dict[str, Any]], backup_log: Path) -> tuple[int, int]:
    ID3_cls, TCOM_cls, TEXT_cls, TIPL_cls, TXXX_cls, MP4_cls, MP4FreeForm_cls = _import_mutagen()
    backup_log.parent.mkdir(parents=True, exist_ok=True)
    ok = 0
    failed = 0
    total = len(actions)

    with backup_log.open("a", encoding="utf-8") as logf:
        for idx, act in enumerate(actions, start=1):
            fp = Path(act["file_path"])
            if not fp.exists():
                failed += 1
                continue
            suffix = act["suffix"]
            updates: dict[str, list[str]] = act["updates"]
            before: dict[str, Any] = {}

            try:
                if suffix == "mp3":
                    try:
                        tags = ID3_cls(fp)
                    except Exception:
                        tags = ID3_cls()

                    if "composer" in updates:
                        before["TCOM"] = [list(map(str, f.text)) for f in tags.getall("TCOM")]
                        tags.delall("TCOM")
                        if updates["composer"]:
                            tags.add(TCOM_cls(encoding=3, text=updates["composer"]))

                    if "lyricist" in updates:
                        before["TEXT"] = [list(map(str, f.text)) for f in tags.getall("TEXT")]
                        tags.delall("TEXT")
                        if updates["lyricist"]:
                            tags.add(TEXT_cls(encoding=3, text=updates["lyricist"]))

                    if "arranger" in updates:
                        before["TXXX:ARRANGER"] = [list(map(str, f.text)) for f in tags.getall("TXXX:ARRANGER")]
                        before["TXXX:arranger"] = [list(map(str, f.text)) for f in tags.getall("TXXX:arranger")]
                        # 若原有 TIPL 含 arranger，保留其他角色仅移除重复 arranger，避免双写冲突
                        tipl_frames = tags.getall("TIPL")
                        if tipl_frames:
                            before["TIPL"] = [[list(pair) for pair in getattr(f, "people", [])] for f in tipl_frames]
                            new_people = [
                                tuple(pair)
                                for f in tipl_frames
                                for pair in getattr(f, "people", [])
                                if str(pair[0]).strip().lower() != "arranger"
                            ]
                            tags.delall("TIPL")
                            if new_people:
                                tags.add(TIPL_cls(encoding=3, people=new_people))
                        tags.delall("TXXX:ARRANGER")
                        tags.delall("TXXX:arranger")
                        if updates["arranger"]:
                            tags.add(TXXX_cls(encoding=3, desc="ARRANGER", text=updates["arranger"]))

                    tags.save(fp, v2_version=4)

                elif suffix == "m4a":
                    mp4 = MP4_cls(fp)
                    if mp4.tags is None:
                        mp4.add_tags()

                    if "composer" in updates:
                        before["\xa9wrt"] = list(mp4.tags.get("\xa9wrt", []))
                        if updates["composer"]:
                            mp4.tags["\xa9wrt"] = updates["composer"]
                        else:
                            mp4.tags.pop("\xa9wrt", None)

                    if "lyricist" in updates:
                        for lk in ("----:com.apple.iTunes:LYRICIST", "----:com.apple.iTunes:lyricist"):
                            before[lk] = [bytes(v).decode("utf-8", errors="replace") for v in mp4.tags.get(lk, [])]
                        mp4.tags.pop("----:com.apple.iTunes:lyricist", None)
                        if updates["lyricist"]:
                            mp4.tags["----:com.apple.iTunes:LYRICIST"] = [
                                MP4FreeForm_cls(x.encode("utf-8")) for x in updates["lyricist"]
                            ]
                        else:
                            mp4.tags.pop("----:com.apple.iTunes:LYRICIST", None)

                    if "arranger" in updates:
                        for ak in ("----:com.apple.iTunes:ARRANGER", "----:com.apple.iTunes:arranger"):
                            before[ak] = [bytes(v).decode("utf-8", errors="replace") for v in mp4.tags.get(ak, [])]
                        mp4.tags.pop("----:com.apple.iTunes:arranger", None)
                        if updates["arranger"]:
                            mp4.tags["----:com.apple.iTunes:ARRANGER"] = [
                                MP4FreeForm_cls(x.encode("utf-8")) for x in updates["arranger"]
                            ]
                        else:
                            mp4.tags.pop("----:com.apple.iTunes:ARRANGER", None)

                    mp4.save()
                else:
                    continue

                rec = {
                    "applied_at": datetime.now(timezone.utc).isoformat(),
                    "file_path": str(fp),
                    "suffix": suffix,
                    "reasons": act.get("reasons", []),
                    "before": before,
                    "after": updates,
                }
                logf.write(json.dumps(rec, ensure_ascii=False) + "\n")
                ok += 1
            except Exception as exc:
                print(f"[WARN] 写入失败 {fp}: {exc}", file=sys.stderr, flush=True)
                failed += 1

            if idx % 500 == 0 or idx == total:
                logf.flush()
                print(f"[进度] {idx}/{total} (成功 {ok}, 失败 {failed})", flush=True)

    return ok, failed


def rollback_from_log(log_path: Path) -> tuple[int, int]:
    ID3_cls, TCOM_cls, TEXT_cls, TIPL_cls, TXXX_cls, MP4_cls, MP4FreeForm_cls = _import_mutagen()
    lines = [json.loads(l) for l in log_path.read_text(encoding="utf-8").splitlines() if l.strip()]
    ok = 0
    failed = 0
    for rec in reversed(lines):
        fp = Path(rec["file_path"])
        if not fp.exists():
            failed += 1
            continue
        before = rec["before"]
        try:
            if rec["suffix"] == "mp3":
                tags = ID3_cls(fp)
                if "TCOM" in before:
                    tags.delall("TCOM")
                    for txt in before["TCOM"]:
                        tags.add(TCOM_cls(encoding=3, text=txt))
                if "TEXT" in before:
                    tags.delall("TEXT")
                    for txt in before["TEXT"]:
                        tags.add(TEXT_cls(encoding=3, text=txt))
                if "TXXX:ARRANGER" in before or "TXXX:arranger" in before:
                    tags.delall("TXXX:ARRANGER")
                    tags.delall("TXXX:arranger")
                    for txt in before.get("TXXX:ARRANGER", []):
                        tags.add(TXXX_cls(encoding=3, desc="ARRANGER", text=txt))
                    for txt in before.get("TXXX:arranger", []):
                        tags.add(TXXX_cls(encoding=3, desc="arranger", text=txt))
                if "TIPL" in before:
                    tags.delall("TIPL")
                    for people in before["TIPL"]:
                        tags.add(TIPL_cls(encoding=3, people=[tuple(p) for p in people]))
                tags.save(fp, v2_version=4)
            elif rec["suffix"] == "m4a":
                mp4 = MP4_cls(fp)
                if mp4.tags is not None:
                    for k, vals in before.items():
                        if not vals:
                            mp4.tags.pop(k, None)
                        elif k.startswith("----:"):
                            mp4.tags[k] = [MP4FreeForm_cls(v.encode("utf-8")) for v in vals]
                        else:
                            mp4.tags[k] = vals
                    mp4.save()
            ok += 1
        except Exception as exc:
            print(f"[WARN] 回滚失败 {fp}: {exc}", file=sys.stderr)
            failed += 1
    return ok, failed


def main() -> int:
    parser = argparse.ArgumentParser(description="IM@S 曲库作词/作曲/编曲严格清洗与补全工具")
    parser.add_argument("--catalog-db", default="./data/catalog.db")
    parser.add_argument("--metadata-data-dir", default="", help="可选：imas-music-metadata/data 目录（含官方 CSV + enrichment + overrides）")
    parser.add_argument("--navidrome-db", default="/var/lib/navidrome/navidrome.db")
    parser.add_argument("--music-root", default="/path/to/music")
    parser.add_argument("--dry-run", action="store_true", help="仅预览统计与导出计划（默认）")
    parser.add_argument("--apply", action="store_true", help="扫描并直接无损写入")
    parser.add_argument("--plan-json", default="", help="导出拟写入计划 JSON")
    parser.add_argument("--apply-plan", default="", help="直接按已审核 plan JSON 执行写入")
    parser.add_argument("--conflicts-report", default="", help="导出 catalog.db 同名多义冲突清单 JSON")
    parser.add_argument("--backup-log", default="./data/credits_rollback.jsonl")
    parser.add_argument("--rollback", default="", help="从 JSONL 日志一键回滚")
    args = parser.parse_args()

    if args.rollback:
        ok, failed = rollback_from_log(Path(args.rollback))
        print(f"回滚完成：成功 {ok}，失败 {failed}")
        return 0 if failed == 0 else 1

    if args.apply_plan:
        plan_actions = json.loads(Path(args.apply_plan).read_text(encoding="utf-8"))
        print(f"加载已审核计划: {len(plan_actions)} 首，开始无损写入...", flush=True)
        ok, failed = apply_credit_actions(plan_actions, Path(args.backup_log))
        print(f"写入完成：成功 {ok}，失败 {failed}；回滚日志已保存至 {args.backup_log}")
        return 0 if failed == 0 else 1

    ID3_cls, _, _, _, _, MP4_cls, _ = _import_mutagen()
    cat_exact, alb_exact, title_unique, conflicts = build_catalog_credit_index(
        Path(args.catalog_db) if args.catalog_db else None,
        Path(args.metadata_data_dir) if args.metadata_data_dir else None,
    )
    print(
        f"官方索引就绪：品番精确项 {len(cat_exact)}，专辑精确项 {len(alb_exact)}，"
        f"全库无冲突曲名 {len(title_unique)}，跳过同名冲突 {len(conflicts)}",
        flush=True,
    )

    if args.conflicts_report:
        cp = Path(args.conflicts_report)
        cp.parent.mkdir(parents=True, exist_ok=True)
        cp.write_text(json.dumps(conflicts, ensure_ascii=False, indent=2), encoding="utf-8")

    conn = sqlite3.connect(f"file:{args.navidrome_db}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        "SELECT id, suffix, title, album, catalog_num, path FROM media_file WHERE missing = 0 OR missing IS NULL"
    ).fetchall()
    # 预先获知哪些曲目目前在 Navidrome 中已有任一 credit（减少对无 credit 且非歌曲轨的磁盘 I/O）
    existing_credit_ids = set(
        r[0]
        for r in conn.execute(
            "SELECT DISTINCT media_file_id FROM media_file_artists WHERE role IN ('composer','lyricist','arranger')"
        ).fetchall()
    )
    conn.close()

    music_root = Path(args.music_root)
    actions: list[dict[str, Any]] = []
    stats = Counter()
    total = len(rows)

    for idx, r in enumerate(rows, start=1):
        if idx % 1000 == 0 or idx == total:
            print(f"[扫描进度] {idx}/{total}", flush=True)

        rel_path = r["path"]
        suffix = (r["suffix"] or Path(rel_path).suffix.lstrip(".")).lower()
        if suffix not in ("mp3", "m4a"):
            stats["skip:unsupported_format"] += 1
            continue

        title = r["title"] or ""
        album = r["album"] or ""
        nt = norm_song_title(title)
        alb_n = norm_album_title(album)
        db_cat = norm_catalog(r["catalog_num"] or "")
        non_song = is_non_song_for_backfill(title, album, rel_path)
        has_existing_nd = r["id"] in existing_credit_ids

        # 快速内存预检：若既不是待回填歌曲，也没有现有 credit，且未命中任何 catalog，则跳过磁盘读取
        cand_cat = cat_exact.get((db_cat, nt)) if (db_cat and nt) else None
        cand_alb = alb_exact.get((alb_n, nt)) if (alb_n and nt) else None
        cand_tit = title_unique.get(nt) if nt else None
        has_cand = bool(not non_song and (cand_cat or cand_alb or cand_tit))

        if not has_existing_nd and not has_cand:
            stats[f"skip:{non_song or 'no_catalog_hit'}"] += 1
            continue

        fp = music_root / rel_path
        if not fp.exists():
            stats["skip:missing_file"] += 1
            continue

        disk_cat, ex_comp, ex_lyr, ex_arr = read_disk_credits(fp, suffix, ID3_cls, MP4_cls)
        if not db_cat and disk_cat:
            db_cat = norm_catalog(disk_cat)
            cand_cat = cat_exact.get((db_cat, nt)) if (db_cat and nt) else None

        is_offvocal = bool(OFFVOCAL_RE.search(title))
        existing_map = {"composer": ex_comp, "lyricist": ex_lyr, "arranger": ex_arr}

        updates: dict[str, list[str]] = {}
        reasons: list[str] = []

        for role in ("composer", "lyricist", "arranger"):
            ex_raw = existing_map[role]
            if ex_raw:
                cleaned_ex = clean_credit_list(ex_raw)
                # 若原值仅为占位符导致清空，允许继续走 catalog 回填
                if cleaned_ex:
                    if cleaned_ex != ex_raw:
                        updates[role] = cleaned_ex
                        reasons.append(f"clean:{role}")
                        stats[f"clean:{role}"] += 1
                    continue
                else:
                    # 占位符清掉后尝试回填；若无回填则记录清空
                    updates[role] = []
                    reasons.append(f"clear_placeholder:{role}")
                    stats[f"clear_placeholder:{role}"] += 1

            # 缺失字段尝试从 catalog.db 严格回填（非歌曲轨跳过；伴奏轨不回填 lyricist）
            if non_song:
                continue
            if is_offvocal and role == "lyricist":
                continue

            val = None
            tier = ""
            if cand_cat and role in cand_cat:
                val = cand_cat[role]
                tier = "t1_catalog"
            elif cand_alb and role in cand_alb:
                val = cand_alb[role]
                tier = "t1_album"
            elif cand_tit and role in cand_tit and not (role == "arranger" and REMIX_SKIP_ARR_RE.search(title)):
                val = cand_tit[role]
                tier = "t2_title"

            if val:
                updates[role] = val
                reasons.append(f"fill_{tier}:{role}")
                stats[f"fill_{tier}:{role}"] += 1

        if updates:
            actions.append(
                {
                    "file_path": str(fp),
                    "rel_path": rel_path,
                    "suffix": suffix,
                    "album": album,
                    "title": title,
                    "is_offvocal": is_offvocal,
                    "reasons": reasons,
                    "before_preview": {k: existing_map[k] for k in updates},
                    "updates": updates,
                }
            )

    print(f"\n总扫描曲目: {total} | 拟更新文件数: {len(actions)}")
    print("按动作细分:")
    for k, v in sorted(stats.items()):
        print(f"  - {k:30s}: {v}")

    if args.plan_json:
        pp = Path(args.plan_json)
        pp.parent.mkdir(parents=True, exist_ok=True)
        pp.write_text(json.dumps(actions, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"拟写入计划已保存至: {pp} ({len(actions)} 首)")

    if args.apply and not args.dry_run:
        ok, failed = apply_credit_actions(actions, Path(args.backup_log))
        print(f"写入完成：成功 {ok}，失败 {failed}；回滚日志已保存至 {args.backup_log}")
        return 0 if failed == 0 else 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
