#!/usr/bin/env python3
"""
IM@S 私有曲库元数据治理工具（Layer 1 锚点 + Layer 2 硬伤定向修复 + Layer 3 路线B轻量归一）
============================================================================================

默认运行在 --dry-run 只读模式，仅输出拟修改清单与报告，不改动任何音频文件。
执行 --apply 时：
  1. 仅使用 mutagen 做无损 Tag 写入（不动音频编码流、不破坏内嵌封面）；
  2. 每条改动前自动将涉及字段的原始 Tag 写入 JSONL 回滚日志，随时可通过 --rollback 一键还原。

支持层级（通过 --layers 选择，默认 l1,l2,l3b）：
  - l1  : 高置信精确匹配补齐缺失 CATALOGNUMBER（含修正误填条形码）与精确 DATE（填空 + YYYY 升级为 YYYY-MM-DD + 同目录日期统一）+ NFD→NFC
  - l2  : 定向修复常见简体/错字、缺失曲号、拆盘与截断标签（支持 --broken-albums-json 与 --album-overrides-json）
  - l3b : 路线 B 轻量展示层归一（THE iDOLM@STER/全角＠ 前缀统一 + album_artist 基础同义词归一）
  - l3u : 两级 ALBUM_ARTIST 归一（保留官方固定组合，收口单人/多人 CV 串、单人偶像名与组合别名变体到对应事务所）

依赖：
  pip install mutagen   # 仅 --apply / --rollback 时需要；--dry-run 仅依赖标准库
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import urllib.request

# 与 lib/discography/normalize.ts 保持严格一致
BONUS_TAG_RE = re.compile(r"\s*[\[\(（【]\s*bonus\s*track\s*[\]\)）】]\s*", re.I)
MASTER_VER_RE = re.compile(r"[\(\[（【]?\s*M@STER\s*VERSION\s*[\)\]）】]?", re.I)
NON_ORIGINAL_AUDIO_RE = re.compile(
    r"moiw|blu-?ray\s*audio|live\s*(?:audio|bd|blu-?ray)|ライブ音源|orchestra\s*concert|piano\s*collection|\borchestra\b|non-stop\s*mix|8-?bit",
    re.I,
)
ALBUM_WORK_PREFIX_RE = re.compile(
    r"^(?:(?:TVアニメ|アニメ|GAME|ゲーム|劇場版|アプリ|ラジオ|Webアニメ)\s*)?『[^』]{3,60}』\s*(?=\S)",
    re.I,
)

# Layer 2: 常见日文/中文错字替换表（可在外部 JSON 中补充）
EXACT_TYPO_REPLACEMENTS: list[tuple[str, str]] = [
    ("川島端樹", "川島瑞樹"),
    ("三峰唯華", "三峰結華"),
    ("田中真美々", "田中摩美々"),
    ("藤田琴音", "藤田ことね"),
    ("紫云清夏", "紫雲清夏"),
    ("葛城莉莉娅", "葛城リーリヤ"),
    ("我那覇响", "我那覇響"),
    ("沼仓爱美", "沼倉愛美"),
    ("秋田县ver.", "秋田県ver."),
    ("山形县ver.", "山形県ver."),
    ("岩手县ver.", "岩手県ver."),
    ("青森县ver.", "青森県ver."),
    ("福岛县ver.", "福島県ver."),
    ("宫城县ver.", "宮城県ver."),
    ("埼玉县ver.", "埼玉県ver."),
    ("神奈川县ver.", "神奈川県ver."),
    ("群马县ver.", "群馬県ver."),
    ("茨城县ver.", "茨城県ver."),
    ("栃木县ver.", "栃木県ver."),
    ("千叶县ver.", "千葉県ver."),
]

BRAND_DEFAULT_ALBUM_ARTIST: dict[str, str] = {
    "765pro": "765PRO",
    "million_live": "765PRO",
    "cinderella_girls": "346PRO",
    "sidem": "315PRO",
    "shiny_colors": "283PRO",
    "gakuen": "初星学園",
    "va_liv": "vα-liv",
    "cross_brand": "THE IDOLM@STER",
}

# Layer 3u: 两级 ALBUM_ARTIST 归一（保留官方固定组合，收口别名变体、超长 CV 串与单人偶像名）
L3U_UNIT_ALIASES: dict[str, str] = {
    "PRINCESS STARS": "プリンセススターズ",
    "FAIRY STARS": "フェアリースターズ",
    "ANGEL STARS": "エンジェルスターズ",
    "MILLIONSTARS": "765 MILLION ALLSTARS",
    "アイドルマスター ミリオンライブ！": "765PRO",
    "アイドルマスター スターリットシーズン": "765PRO",
    "#ヴイアラ,vα-liv": "vα-liv",
    "初星学園、姫崎莉波": "初星学園",
    "アンティーカ,シーズ": "283PRO",
    "イルミネーションスターズ,ノクチル": "283PRO",
    "放課後クライマックスガールズ,ストレイライト": "283PRO",
    "アルストロメリア×コメティック": "283PRO",
}

L3U_SOLO_IDOL_TO_AGENCY: dict[str, str] = {
    "花海咲季": "初星学園",
    "月村手毬": "初星学園",
    "有村麻央": "初星学園",
    "藤田ことね": "初星学園",
    "春日未来": "765PRO",
    "木下ひなた": "765PRO",
    "如月千早": "765PRO",
    "矢吹可奈": "765PRO",
    "七草はづき": "283PRO",
    "レトラ": "vα-liv",
    "Letora": "vα-liv",
    "Kamizuru Cosmo": "vα-liv",
    "Manaka Tomori": "vα-liv",
}

CV_TAG_RE = re.compile(r"[\(（]\s*CV[\s.:：]?", re.I)
EAN13_RE = re.compile(r"^\d{12,13}$")
YEAR_ONLY_RE = re.compile(r"^\d{4}$")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FOLDER_DATE_PATTERNS = [
    re.compile(r"\[(\d{4})[.\-/](\d{2})[.\-/](\d{2})\]"),
    re.compile(r"\[(\d{2})(\d{2})(\d{2})\]"),
    re.compile(r"^(\d{2})(\d{2})(\d{2})(?:\s|$|[_-])"),
]


def get_today_jst() -> str:
    return datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")


def is_valid_past_date(date_str: str, today_jst: str) -> bool:
    if not date_str or not ISO_DATE_RE.match(date_str):
        return False
    try:
        datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError:
        return False
    return "2005-01-01" <= date_str < today_jst


def extract_folder_date(rel_path: str, today_jst: str) -> str:
    parts = [p for p in rel_path.split("/")[:-1] if p]
    for seg in reversed(parts):
        for pat in FOLDER_DATE_PATTERNS:
            m = pat.search(seg)
            if not m:
                continue
            y_s, mo_s, d_s = m.group(1), m.group(2), m.group(3)
            y = int(y_s) if len(y_s) == 4 else 2000 + int(y_s)
            cand = f"{y:04d}-{int(mo_s):02d}-{int(d_s):02d}"
            if is_valid_past_date(cand, today_jst):
                return cand
    return ""


def normalize_album_artist_l3u(aa: str, brand_hint: str) -> tuple[str, str] | None:
    s = (aa or "").strip()
    if not s:
        return None
    if s in L3U_UNIT_ALIASES:
        return L3U_UNIT_ALIASES[s], "l3u:unit_alias"
    if s in L3U_SOLO_IDOL_TO_AGENCY:
        return L3U_SOLO_IDOL_TO_AGENCY[s], "l3u:solo_to_agency"
    # Team.Luna[...], Team.Sol[...], Team.Stella[...] -> 保留干净队名
    m_team = re.match(r"^(Team\.(?:Luna|Sol|Stella))\s*\[", s)
    if m_team:
        return m_team.group(1), "l3u:unit_alias"
    # ピコピコプラネッツ,木下ひなた (CV...)... -> 保留组合名
    if s.startswith("ピコピコプラネッツ,"):
        return "ピコピコプラネッツ", "l3u:unit_alias"
    if s.startswith("THE IDOLM@STER CINDERELLA GIRLS for BEST5!"):
        return "346PRO", "l3u:unit_alias"
    # 所有带 (CV...) 的单人/多人声优串收口到对应事务所
    if CV_TAG_RE.search(s):
        mapped = BRAND_DEFAULT_ALBUM_ARTIST.get(brand_hint)
        if mapped:
            return mapped, "l3u:cv_to_agency"
    return None


def load_matcher_api_index(api_base: str) -> dict[str, str]:
    """从运行中的 Next.js /api/discography/releases 读取高置信匹配（album_name_norm -> official slug）。"""
    url = f"{api_base.rstrip('/')}/api/discography/releases?pageSize=2000"
    with urllib.request.urlopen(url, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    allowed_methods = {"catalog", "exact_norm", "exact_core", "track_overlap"}
    by_alb_norm: dict[str, set[str]] = defaultdict(set)
    for item in data.get("items", []):
        if item.get("matchMethod") not in allowed_methods:
            continue
        m_name = (item.get("matchedAlbumName") or "").strip()
        slug = (item.get("slug") or "").strip()
        if m_name and slug:
            by_alb_norm[norm_text(m_name)].add(slug)
    return {k: next(iter(v)) for k, v in by_alb_norm.items() if len(v) == 1}


def extract_primary_catalog_base(cat: str) -> str:
    nfkc = unicodedata.normalize("NFKC", cat or "").strip().upper().replace("_", "-")
    before_range = re.split(r"[～〜~→]", nfkc)[0]
    m = re.match(r"^([A-Z]{2,5}-\d{3,6})(?:-\d{1,6})?$", before_range)
    return m.group(1) if m else before_range


def norm_text(s: str | None) -> str:
    s = unicodedata.normalize("NFKC", s or "").lower()
    s = BONUS_TAG_RE.sub("", s)
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"[\s　・･!！?？「」『』【】()（）\[\]～〜~ー\-_.,:：/／&＆\"'☆♡♪★◎●○◆◇■□※]+", "", s)


def norm_album_core(s: str | None) -> str:
    val = unicodedata.normalize("NFKC", s or "").strip()
    val = ALBUM_WORK_PREFIX_RE.sub("", val)
    val = re.sub(r"^the\s+idolm@ster\s+", "", val, flags=re.I)
    val = re.sub(r"^(?:cinderella\s+girls|million\s+live!?|shiny\s+colors|sidem)\s+", "", val, flags=re.I)
    val = re.sub(r"^アイドルマスター\s*(?:シンデレラガールズ|ミリオンライブ!|シャイニーカラーズ|SideM)?\s*", "", val)
    return norm_text(val)


def infer_brand_from_path(path_str: str, custom_rules: dict[str, list[str]] | None = None) -> str:
    p = (path_str or "").lower()
    for brand, patterns in (custom_rules or {}).items():
        if any(pat.lower() in p for pat in patterns if pat):
            return brand
    if "cinderella" in p or p.startswith("uploads/cg/"):
        return "cinderella_girls"
    if "million" in p or p.startswith("uploads/ml/"):
        return "million_live"
    if "sidem" in p or p.startswith("uploads/sidem/"):
        return "sidem"
    if "shiny" in p or p.startswith("uploads/sc/"):
        return "shiny_colors"
    if "gakuen" in p or p.startswith("uploads/gakuen/"):
        return "gakuen"
    if "va-liv" in p or "vα-liv" in p or p.startswith("uploads/va-liv/"):
        return "va_liv"
    if "765pro" in p or p.startswith("uploads/765/"):
        return "765pro"
    if p.startswith("colab/") or p.startswith("uploads/colab/"):
        return "cross_brand"
    return "unknown"


def apply_exact_typos(val: str) -> str:
    out = val
    for src, dst in EXACT_TYPO_REPLACEMENTS:
        if src in out:
            out = out.replace(src, dst)
    return out


def normalize_album_prefix_l3b(album: str) -> str:
    if re.match(r"^THE\s+iDOLM@STER(?=\s|$)", album):
        return re.sub(r"^THE\s+iDOLM@STER", "THE IDOLM@STER", album, count=1)
    if re.match(r"^THE\s+IDOLM＠STER(?=\s|$)", album):
        return re.sub(r"^THE\s+IDOLM＠STER", "THE IDOLM@STER", album, count=1)
    return album


def load_catalog(db_path: Path) -> list[dict[str, Any]]:
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            "SELECT id, slug, brand, title, media_type, catalog_numbers, release_date FROM releases WHERE media_type IN ('CD', 'Digital')"
        ).fetchall()
        tracks_by_rel: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for tr in conn.execute(
            "SELECT release_id, disc, track_number, title FROM tracks ORDER BY release_id ASC, disc ASC, COALESCE(track_number, 999) ASC, id ASC"
        ):
            tracks_by_rel[tr["release_id"]].append(dict(tr))

        out = []
        for r in rows:
            cats = json.loads(r["catalog_numbers"] or "[]")
            out.append(
                {
                    "id": r["id"],
                    "slug": r["slug"],
                    "brand": r["brand"],
                    "title": r["title"],
                    "norm": norm_text(r["title"]),
                    "core": norm_album_core(r["title"]),
                    "media_type": r["media_type"],
                    "catalog_numbers": cats,
                    "release_date": r["release_date"] or "",
                    "tracks": tracks_by_rel.get(r["id"], []),
                }
            )
        return out
    finally:
        conn.close()


def load_navidrome(
    db_path: Path | None,
    snapshot_path: Path | None = None,
) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    if db_path and db_path.exists():
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        try:
            albums = [
                dict(r)
                for r in conn.execute(
                    "SELECT id, name, album_artist, song_count, min_year, date, release_date, catalog_num FROM album WHERE missing = 0 OR missing IS NULL"
                )
            ]
            by_album: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for r in conn.execute(
                "SELECT id, album_id, path, title, album, artist, album_artist, disc_number, track_number, suffix, date, release_date, catalog_num FROM media_file WHERE missing = 0 OR missing IS NULL"
            ):
                by_album[r["album_id"]].append(dict(r))
            return albums, by_album
        finally:
            conn.close()

    if snapshot_path and snapshot_path.exists():
        raw = json.loads(snapshot_path.read_text(encoding="utf-8"))
        albums = raw.get("albums", [])
        by_album = defaultdict(list)
        for t in raw.get("tracks", []):
            by_album[t["album_id"]].append(t)
        return albums, by_album

    raise FileNotFoundError(f"Navidrome DB ({db_path}) 和 snapshot ({snapshot_path}) 均不存在")


def plan_curation(
    catalog: list[dict[str, Any]],
    albums: list[dict[str, Any]],
    tracks_by_album: dict[str, list[dict[str, Any]]],
    music_root: Path,
    enabled_layers: set[str],
    broken_album_tracks: dict[str, dict[str, Any]] | None = None,
    custom_brand_rules: dict[str, list[str]] | None = None,
    album_overrides: dict[str, dict[str, Any]] | None = None,
    matcher_api_index: dict[str, str] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    today_jst = get_today_jst()
    by_slug: dict[str, dict[str, Any]] = {}
    by_norm: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_core: dict[str, list[dict[str, Any]]] = defaultdict(list)
    by_cat: dict[str, dict[str, Any]] = {}
    for rel in catalog:
        if rel.get("slug"):
            by_slug[rel["slug"].lower()] = rel
        if rel["norm"]:
            by_norm[rel["norm"]].append(rel)
        if len(rel["core"]) >= 5:
            by_core[rel["core"]].append(rel)
        for c in rel["catalog_numbers"]:
            base = extract_primary_catalog_base(c)
            if base:
                by_cat[base] = rel

    # 预扫描：同一目录 + 同一专辑名下，若部分音轨已有精确 YYYY-MM-DD 而同盘另一些音轨只有相同年份 YYYY，
    # 收集精确日期用于统一，防止 Navidrome 将同一目录拆成两张专辑（例如 HEART TICKER! 11）
    folder_album_exact_dates: dict[tuple[str, str], set[str]] = defaultdict(set)
    for alb in albums:
        for t in tracks_by_album.get(alb["id"], []):
            rel_path = t["path"]
            folder = rel_path.rsplit("/", 1)[0] if "/" in rel_path else ""
            alb_key = norm_text(t.get("album") or alb.get("name") or "")
            d = (t.get("date") or t.get("release_date") or "").strip()
            if folder and alb_key and is_valid_past_date(d, today_jst):
                folder_album_exact_dates[(folder, alb_key)].add(d)

    overrides_map = album_overrides or {}
    api_index = matcher_api_index or {}

    actions: list[dict[str, Any]] = []
    summary_counts: Counter[str] = Counter()

    for alb in albums:
        ts = tracks_by_album.get(alb["id"], [])
        if not ts:
            continue
        sample_path = ts[0]["path"]
        sample_folder = sample_path.rsplit("/", 1)[0] if "/" in sample_path else ""
        album_name = alb.get("name") or ""
        album_artist = (alb.get("album_artist") or "").strip()
        is_non_original = bool(NON_ORIGINAL_AUDIO_RE.search(sample_path) or NON_ORIGINAL_AUDIO_RE.search(album_name))
        brand_hint = infer_brand_from_path(sample_path, custom_brand_rules)

        # 查找外部人工复核覆盖（支持按目录路径或 "album:<专辑名>" 匹配）
        override = overrides_map.get(sample_folder) or overrides_map.get(f"album:{album_name}")
        if override and override.get("only_album") and override["only_album"] != album_name:
            override = None

        # 高置信精确匹配官方发行物（供 Layer 1 锚点与 Layer 2 缺曲号参考）
        matched_rel = None
        if override and override.get("slug"):
            matched_rel = by_slug.get(str(override["slug"]).lower())
        elif not is_non_original:
            raw_cat = (alb.get("catalog_num") or "").strip()
            existing_cat = "" if EAN13_RE.match(raw_cat) else extract_primary_catalog_base(raw_cat)
            if existing_cat and existing_cat in by_cat:
                matched_rel = by_cat[existing_cat]
            else:
                na = norm_text(album_name)
                cands = by_norm.get(na, [])
                if len(cands) == 1:
                    matched_rel = cands[0]
                else:
                    ca = norm_album_core(album_name)
                    core_cands = by_core.get(ca, [])
                    if len(core_cands) == 1:
                        matched_rel = core_cands[0]
                    elif na in api_index:
                        matched_rel = by_slug.get(api_index[na].lower())

            # 对称保护：
            # 1. 不将 1 轨流媒体单曲当成多轨 CD 的锚点写入 CD 品番
            # 2. 不将多轨本地 CD (>=3 轨) 误匹配到 1 轨流媒体 Digital 单曲（防止如 Star-mine 误写日期）
            if matched_rel:
                if matched_rel["media_type"] == "CD" and len(matched_rel["tracks"]) >= 2 and len(ts) == 1:
                    matched_rel = None
                elif matched_rel["media_type"] == "Digital" and len(matched_rel["tracks"]) <= 1 and len(ts) >= 3:
                    matched_rel = None

        official_track_num_by_norm: dict[str, int] = {}
        if matched_rel:
            for otr in matched_rel["tracks"]:
                if otr.get("track_number"):
                    k = norm_text(MASTER_VER_RE.sub("", otr.get("title") or ""))
                    if k and k not in official_track_num_by_norm:
                        official_track_num_by_norm[k] = int(otr["track_number"])

        target_cat = (
            str(override.get("catalog_num") or "").strip()
            if (override and override.get("catalog_num"))
            else (matched_rel["catalog_numbers"][0] if (matched_rel and matched_rel["catalog_numbers"]) else "")
        )
        raw_target_date = (
            str(override.get("date") or "").strip()
            if (override and override.get("date"))
            else (matched_rel["release_date"] if matched_rel else "")
        )
        # 严格过滤今日/未来占位日期（如学园 Digital 页缺发售日时渲染的今日日期）
        target_date = raw_target_date if is_valid_past_date(raw_target_date, today_jst) else ""

        for t in ts:
            updates: dict[str, Any] = {}
            reasons: list[str] = []
            layers_hit: set[str] = set()

            rel_path = t["path"]
            folder = rel_path.rsplit("/", 1)[0] if "/" in rel_path else ""
            fname = rel_path.rsplit("/", 1)[-1]

            cur_title = t.get("title") or ""
            cur_album = t.get("album") or album_name
            cur_artist = t.get("artist") or ""
            cur_album_artist = (t.get("album_artist") or album_artist).strip()
            cur_cat = (t.get("catalog_num") or "").strip()
            cur_date = (t.get("date") or t.get("release_date") or "").strip()

            track_override = overrides_map.get(folder) or overrides_map.get(f"album:{cur_album}")
            if track_override and track_override.get("only_album") and track_override["only_album"] != cur_album:
                track_override = None

            # ---------- Layer 1: 锚点补齐（品番/精确日期）+ NFC 字符规范化 ----------
            if "l1" in enabled_layers:
                if target_cat:
                    if not cur_cat:
                        updates["catalog_num"] = target_cat
                        reasons.append("l1:catalog_backfill")
                        layers_hit.add("l1")
                    elif EAN13_RE.match(cur_cat):
                        updates["catalog_num"] = target_cat
                        reasons.append("l1:catalog_fix_barcode")
                        layers_hit.add("l1")

                # 日期策略：空值补全 -> 同目录精确日期统一 -> 年份升级 YYYY -> YYYY-MM-DD -> 文件夹日期兜底
                folder_exact_set = folder_album_exact_dates.get((folder, norm_text(cur_album)), set())
                folder_unified_date = next(iter(folder_exact_set)) if len(folder_exact_set) == 1 else ""

                if not cur_date:
                    if target_date:
                        updates["date"] = target_date
                        reasons.append("l1:date_backfill")
                        layers_hit.add("l1")
                    elif folder_unified_date:
                        updates["date"] = folder_unified_date
                        reasons.append("l1:date_unify_folder")
                        layers_hit.add("l1")
                    else:
                        inferred_fd = extract_folder_date(rel_path, today_jst)
                        if inferred_fd:
                            updates["date"] = inferred_fd
                            reasons.append("l1:date_from_folder")
                            layers_hit.add("l1")
                elif YEAR_ONLY_RE.match(cur_date):
                    if target_date and target_date[:4] == cur_date:
                        updates["date"] = target_date
                        reasons.append("l1:date_precision")
                        layers_hit.add("l1")
                    elif folder_unified_date and folder_unified_date[:4] == cur_date:
                        updates["date"] = folder_unified_date
                        reasons.append("l1:date_unify_folder")
                        layers_hit.add("l1")

                for field_name, cur_val in (
                    ("title", cur_title),
                    ("album", cur_album),
                    ("artist", cur_artist),
                    ("album_artist", cur_album_artist),
                ):
                    nfc_val = unicodedata.normalize("NFC", cur_val)
                    if cur_val and nfc_val != cur_val:
                        updates[field_name] = nfc_val
                        reasons.append(f"l1:nfc_{field_name}")
                        layers_hit.add("l1")

            # ---------- Layer 2: 硬伤定向修复（坏档 / 拆盘 / 截断标签 / 精确错字 / 缺曲号） ----------
            override_set_aa = False
            if "l2" in enabled_layers:
                # 2a. 精确错字与简体修复
                for field_name, cur_val in (
                    ("title", updates.get("title", cur_title)),
                    ("album", updates.get("album", cur_album)),
                    ("artist", updates.get("artist", cur_artist)),
                ):
                    fixed = apply_exact_typos(cur_val)
                    if fixed != cur_val:
                        updates[field_name] = fixed
                        reasons.append(f"l2:typo_{field_name}")
                        layers_hit.add("l2")

                # 2b. 外部人工复核覆盖（拆盘修复、截断标签修复、误写日期纠偏）
                if track_override:
                    if track_override.get("force_date") and track_override.get("date"):
                        od = str(track_override["date"]).strip()
                        if is_valid_past_date(od, today_jst) and updates.get("date", cur_date) != od:
                            updates["date"] = od
                            reasons.append("l2:override_date")
                            layers_hit.add("l2")
                    if track_override.get("force_catalog") and track_override.get("catalog_num"):
                        oc = str(track_override["catalog_num"]).strip()
                        if updates.get("catalog_num", cur_cat) != oc:
                            updates["catalog_num"] = oc
                            reasons.append("l2:override_catalog")
                            layers_hit.add("l2")
                    if track_override.get("album_artist"):
                        oaa = str(track_override["album_artist"]).strip()
                        if oaa:
                            override_set_aa = True
                            if updates.get("album_artist", cur_album_artist) != oaa:
                                updates["album_artist"] = oaa
                                reasons.append("l2:override_album_artist")
                                layers_hit.add("l2")
                    if track_override.get("artist_replace"):
                        rep_src, rep_dst = track_override["artist_replace"]
                        eff_art = updates.get("artist", cur_artist)
                        if rep_src in eff_art:
                            updates["artist"] = eff_art.replace(rep_src, rep_dst)
                            reasons.append("l2:override_artist")
                            layers_hit.add("l2")

                # 2c. 从外部 JSON 传入的坏档 CD音轨 曲目映射修复（避免硬编码私人路径）
                broken_spec = (broken_album_tracks or {}).get(folder)
                if broken_spec:
                    tnum = int(t.get("track_number") or 0)
                    if not tnum:
                        m_fn = re.match(r"^(\d{1,2})\.", fname)
                        if m_fn:
                            tnum = int(m_fn.group(1))
                    if broken_spec.get("album") and cur_album.startswith("[Unknown"):
                        updates["album"] = broken_spec["album"]
                        reasons.append("l2:broken_album")
                        layers_hit.add("l2")
                    if broken_spec.get("album_artist") and cur_album_artist in ("", "[Unknown Artist]"):
                        updates["album_artist"] = broken_spec["album_artist"]
                        reasons.append("l2:broken_album_artist")
                        layers_hit.add("l2")
                    if broken_spec.get("catalog_num") and not (t.get("catalog_num") or "").strip():
                        updates["catalog_num"] = broken_spec["catalog_num"]
                        reasons.append("l2:broken_catalog")
                        layers_hit.add("l2")
                    if broken_spec.get("disc_number") and int(t.get("disc_number") or 0) != broken_spec["disc_number"]:
                        updates["disc_number"] = broken_spec["disc_number"]
                        reasons.append("l2:broken_disc")
                        layers_hit.add("l2")
                    track_map = broken_spec.get("tracks", {})
                    track_entry = track_map.get(str(tnum)) or track_map.get(tnum)
                    if track_entry and re.match(r"^(?:CD音轨|Track\s*\d+|AudioTrack)", cur_title, re.I):
                        new_title, new_artist = track_entry[0], track_entry[1]
                        updates["title"] = new_title
                        if new_artist and (cur_artist in ("", "[Unknown Artist]") or not cur_artist):
                            updates["artist"] = new_artist
                        reasons.append("l2:broken_track_title")
                        layers_hit.add("l2")

                # 2d. 缺失 track_number 补齐
                if not int(t.get("track_number") or 0):
                    inferred_num = 0
                    m_lead = re.match(r"^0*(\d{1,2})[\s._\-]+", fname)
                    if m_lead:
                        inferred_num = int(m_lead.group(1))
                    elif official_track_num_by_norm:
                        tk = norm_text(MASTER_VER_RE.sub("", updates.get("title", cur_title)))
                        inferred_num = official_track_num_by_norm.get(tk, 0)
                    if inferred_num > 0:
                        updates["track_number"] = inferred_num
                        reasons.append("l2:track_number_backfill")
                        layers_hit.add("l2")

            # ---------- Layer 3 路线 B: 轻量展示层统一（不覆盖单组合 album_artist） ----------
            if "l3b" in enabled_layers:
                eff_album = updates.get("album", cur_album)
                norm_alb = normalize_album_prefix_l3b(eff_album)
                if norm_alb != eff_album:
                    updates["album"] = norm_alb
                    reasons.append("l3b:album_prefix")
                    layers_hit.add("l3b")

                eff_aa = updates.get("album_artist", cur_album_artist)
                if not override_set_aa:
                    if eff_aa == "シャイニーカラーズ":
                        updates["album_artist"] = "283PRO"
                        reasons.append("l3b:album_artist_synonym")
                        layers_hit.add("l3b")
                    elif eff_aa in ("Various Artists", "V.A.", "VA"):
                        mapped_aa = BRAND_DEFAULT_ALBUM_ARTIST.get(brand_hint)
                        if mapped_aa:
                            updates["album_artist"] = mapped_aa
                            reasons.append("l3b:album_artist_va")
                            layers_hit.add("l3b")

            # ---------- Layer 3u: 事务所 + 官方固定组合两级 ALBUM_ARTIST 归一 ----------
            if "l3u" in enabled_layers and not override_set_aa:
                eff_aa = updates.get("album_artist", cur_album_artist)
                l3u_res = normalize_album_artist_l3u(eff_aa, brand_hint)
                if l3u_res and l3u_res[0] != eff_aa:
                    updates["album_artist"] = l3u_res[0]
                    reasons.append(l3u_res[1])
                    layers_hit.add("l3u")

            if updates:
                for r in reasons:
                    summary_counts[r] += 1
                actions.append(
                    {
                        "file_path": str(music_root / rel_path),
                        "rel_path": rel_path,
                        "suffix": (t.get("suffix") or Path(rel_path).suffix.lstrip(".")).lower(),
                        "album": album_name,
                        "official_slug": matched_rel["slug"] if matched_rel else None,
                        "layers": sorted(layers_hit),
                        "reasons": reasons,
                        "before_preview": {
                            k: (
                                cur_title if k == "title"
                                else cur_album if k == "album"
                                else cur_artist if k == "artist"
                                else cur_album_artist if k == "album_artist"
                                else cur_date if k == "date"
                                else cur_cat if k == "catalog_num"
                                else t.get(k)
                            )
                            for k in updates
                        },
                        "updates": updates,
                    }
                )

    stats = {
        "total_files": len(actions),
        "unique_albums": len({a["album"] for a in actions}),
        "by_reason": dict(summary_counts.most_common()),
        "by_layer": {
            layer: sum(1 for a in actions if layer in a["layers"])
            for layer in ("l1", "l2", "l3b", "l3u")
        },
    }
    return actions, stats


def _import_mutagen():
    try:
        from mutagen.id3 import ID3, TALB, TDRC, TIT2, TPE1, TPE2, TPOS, TRCK, TXXX  # type: ignore
        from mutagen.mp4 import MP4, MP4FreeForm  # type: ignore
        return {
            "ID3": ID3,
            "TALB": TALB,
            "TDRC": TDRC,
            "TIT2": TIT2,
            "TPE1": TPE1,
            "TPE2": TPE2,
            "TPOS": TPOS,
            "TRCK": TRCK,
            "TXXX": TXXX,
            "MP4": MP4,
            "MP4FreeForm": MP4FreeForm,
        }
    except ImportError:
        print("错误：执行 --apply / --rollback 需要先安装 mutagen（pip install mutagen）", file=sys.stderr)
        sys.exit(2)


def apply_updates(actions: list[dict[str, Any]], backup_log: Path) -> tuple[int, int]:
    m = _import_mutagen()
    ID3, TALB, TDRC, TIT2, TPE1, TPE2, TPOS, TRCK, TXXX = (
        m["ID3"], m["TALB"], m["TDRC"], m["TIT2"], m["TPE1"], m["TPE2"], m["TPOS"], m["TRCK"], m["TXXX"]
    )
    MP4, MP4FreeForm = m["MP4"], m["MP4FreeForm"]

    id3_text_frames = {
        "title": ("TIT2", TIT2),
        "album": ("TALB", TALB),
        "artist": ("TPE1", TPE1),
        "album_artist": ("TPE2", TPE2),
        "date": ("TDRC", TDRC),
        "track_number": ("TRCK", TRCK),
        "disc_number": ("TPOS", TPOS),
    }
    mp4_text_atoms = {
        "title": "\xa9nam",
        "album": "\xa9alb",
        "artist": "\xa9ART",
        "album_artist": "aART",
        "date": "\xa9day",
    }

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
            suffix = fp.suffix.lower()
            updates: dict[str, Any] = act["updates"]
            before: dict[str, Any] = {}

            try:
                if suffix == ".mp3":
                    try:
                        tags = ID3(fp)
                    except Exception:
                        tags = ID3()

                    for field, val in updates.items():
                        if field == "catalog_num":
                            before["TXXX:CATALOGNUMBER"] = [str(f) for f in tags.getall("TXXX:CATALOGNUMBER")]
                            tags.delall("TXXX:CATALOGNUMBER")
                            tags.add(TXXX(encoding=3, desc="CATALOGNUMBER", text=[str(val)]))
                        elif field in id3_text_frames:
                            fid, cls = id3_text_frames[field]
                            before[fid] = [str(f) for f in tags.getall(fid)]
                            tags.delall(fid)
                            tags.add(cls(encoding=3, text=[str(val)]))
                    tags.save(fp)

                elif suffix == ".m4a":
                    mp4 = MP4(fp)
                    if mp4.tags is None:
                        mp4.add_tags()

                    for field, val in updates.items():
                        if field == "catalog_num":
                            key = "----:com.apple.iTunes:CATALOGNUMBER"
                            before[key] = [bytes(v).decode("utf-8", errors="replace") for v in mp4.tags.get(key, [])]
                            mp4.tags[key] = [MP4FreeForm(str(val).encode("utf-8"))]
                        elif field in mp4_text_atoms:
                            atom = mp4_text_atoms[field]
                            before[atom] = list(mp4.tags.get(atom, []))
                            mp4.tags[atom] = [str(val)]
                        elif field == "track_number":
                            prev = mp4.tags.get("trkn", [])
                            before["trkn"] = [list(x) for x in prev]
                            total_tr = prev[0][1] if prev and len(prev[0]) >= 2 else 0
                            mp4.tags["trkn"] = [(int(val), int(total_tr))]
                        elif field == "disc_number":
                            prev = mp4.tags.get("disk", [])
                            before["disk"] = [list(x) for x in prev]
                            total_dk = prev[0][1] if prev and len(prev[0]) >= 2 else 0
                            mp4.tags["disk"] = [(int(val), int(total_dk))]
                    mp4.save()
                else:
                    continue

                record = {
                    "applied_at": datetime.now(timezone.utc).isoformat(),
                    "file_path": str(fp),
                    "suffix": suffix,
                    "layers": act["layers"],
                    "reasons": act["reasons"],
                    "before": before,
                    "after": updates,
                }
                logf.write(json.dumps(record, ensure_ascii=False) + "\n")
                ok += 1
            except Exception as exc:
                print(f"[WARN] 写入失败 {fp}: {exc}", file=sys.stderr, flush=True)
                failed += 1
            if idx % 500 == 0 or idx == total:
                logf.flush()
                print(f"[进度] {idx}/{total} (成功 {ok}, 失败 {failed})", flush=True)

    return ok, failed


def rollback_from_log(log_path: Path) -> tuple[int, int]:
    m = _import_mutagen()
    ID3, TALB, TDRC, TIT2, TPE1, TPE2, TPOS, TRCK, TXXX = (
        m["ID3"], m["TALB"], m["TDRC"], m["TIT2"], m["TPE1"], m["TPE2"], m["TPOS"], m["TRCK"], m["TXXX"]
    )
    MP4, MP4FreeForm = m["MP4"], m["MP4FreeForm"]

    id3_cls_map = {
        "TIT2": TIT2,
        "TALB": TALB,
        "TPE1": TPE1,
        "TPE2": TPE2,
        "TDRC": TDRC,
        "TRCK": TRCK,
        "TPOS": TPOS,
    }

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
            if rec["suffix"] == ".mp3":
                tags = ID3(fp)
                for key, vals in before.items():
                    if key == "TXXX:CATALOGNUMBER":
                        tags.delall("TXXX:CATALOGNUMBER")
                        if vals:
                            tags.add(TXXX(encoding=3, desc="CATALOGNUMBER", text=vals))
                    elif key in id3_cls_map:
                        tags.delall(key)
                        if vals:
                            tags.add(id3_cls_map[key](encoding=3, text=vals))
                tags.save(fp)
            elif rec["suffix"] == ".m4a":
                mp4 = MP4(fp)
                if mp4.tags is not None:
                    for key, vals in before.items():
                        if not vals:
                            mp4.tags.pop(key, None)
                        elif key.startswith("----:"):
                            mp4.tags[key] = [MP4FreeForm(v.encode("utf-8")) for v in vals]
                        elif key in ("trkn", "disk"):
                            mp4.tags[key] = [tuple(x) for x in vals]
                        else:
                            mp4.tags[key] = vals
                    mp4.save()
            ok += 1
        except Exception as exc:
            print(f"[WARN] 回滚失败 {fp}: {exc}", file=sys.stderr)
            failed += 1
    return ok, failed


def main() -> int:
    parser = argparse.ArgumentParser(description="IM@S 曲库元数据分层治理工具（L1 + L2 + L3b）")
    parser.add_argument("--catalog-db", default="./data/catalog.db")
    parser.add_argument("--navidrome-db", default="/var/lib/navidrome/navidrome.db")
    parser.add_argument("--navidrome-snapshot", default="", help="本地离线干跑用的 Navidrome JSON 快照路径")
    parser.add_argument("--music-root", default="/path/to/music")
    parser.add_argument("--layers", default="l1,l2,l3b", help="启用的治理层级（逗号分隔：l1,l2,l3b,l3u）")
    parser.add_argument("--broken-albums-json", default="", help="可选：外部坏档专辑曲目映射 JSON 路径")
    parser.add_argument("--brand-rules-json", default="", help="可选：自定义路径到品牌映射 JSON 路径")
    parser.add_argument("--album-overrides-json", default="", help="可选：外部人工复核专辑覆盖 JSON 路径")
    parser.add_argument("--matcher-api", default="", help="可选：运行中的服务地址（如 http://127.0.0.1:4000），复用其高置信匹配")
    parser.add_argument("--apply", action="store_true", help="实际执行无损 Tag 写入（默认仅 dry-run）")
    parser.add_argument("--dry-run", action="store_true", help="只读预览拟修改清单（默认行为）")
    parser.add_argument("--backup-log", default="./data/curator_rollback.jsonl", help="写入前原始 Tag 回滚日志")
    parser.add_argument("--rollback", help="从指定 JSONL 日志回滚 Tag 改动")
    parser.add_argument("--report-json", help="将完整预览报告保存为 JSON")
    args = parser.parse_args()

    if args.rollback:
        ok, failed = rollback_from_log(Path(args.rollback))
        print(f"回滚完成：成功 {ok} 个文件，失败 {failed} 个文件")
        return 0 if failed == 0 else 1

    enabled_layers = {x.strip().lower() for x in args.layers.split(",") if x.strip()}
    catalog = load_catalog(Path(args.catalog_db))
    albums, tracks_by_album = load_navidrome(
        Path(args.navidrome_db) if args.navidrome_db else None,
        Path(args.navidrome_snapshot) if args.navidrome_snapshot else None,
    )
    broken_album_tracks = (
        json.loads(Path(args.broken_albums_json).read_text(encoding="utf-8"))
        if args.broken_albums_json and Path(args.broken_albums_json).exists()
        else None
    )
    custom_brand_rules = (
        json.loads(Path(args.brand_rules_json).read_text(encoding="utf-8"))
        if args.brand_rules_json and Path(args.brand_rules_json).exists()
        else None
    )
    album_overrides = (
        json.loads(Path(args.album_overrides_json).read_text(encoding="utf-8"))
        if args.album_overrides_json and Path(args.album_overrides_json).exists()
        else None
    )
    matcher_api_index = load_matcher_api_index(args.matcher_api) if args.matcher_api else None
    actions, stats = plan_curation(
        catalog,
        albums,
        tracks_by_album,
        Path(args.music_root),
        enabled_layers,
        broken_album_tracks=broken_album_tracks,
        custom_brand_rules=custom_brand_rules,
        album_overrides=album_overrides,
        matcher_api_index=matcher_api_index,
    )

    print(f"启用层级: {sorted(enabled_layers)}")
    print(f"总计拟修改: {stats['total_files']} 个音轨文件（涉及 {stats['unique_albums']} 张专辑）")
    print(f"按层级命中文件数: {stats['by_layer']}")
    print("按修复类型细分:")
    for reason, cnt in stats["by_reason"].items():
        print(f"  - {reason}: {cnt}")

    if args.report_json:
        Path(args.report_json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.report_json).write_text(
            json.dumps({"stats": stats, "actions": actions}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"完整 diff 报告已写入: {args.report_json}")

    if args.apply and not args.dry_run:
        ok, failed = apply_updates(actions, Path(args.backup_log))
        print(f"写入完成：成功 {ok}，失败 {failed}；回滚日志已保存至 {args.backup_log}")
        return 0 if failed == 0 else 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
