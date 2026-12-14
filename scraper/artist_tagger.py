#!/usr/bin/env python3
"""
IM@S 曲库多艺术家（ARTISTS）与声优（PERFORMER）严格正则标注工具
================================================================

针对 Navidrome >= 0.55（实测 0.65.0）原生多值参与者索引，无损写入：
  - MP3 (ID3v2.4) : TXXX:ARTISTS（多值角色/组合） + TXXX:PERFORMER（多值 "声优 (角色)"）
  - M4A (MP4)     : ----:com.apple.iTunes:ARTISTS + ----:com.apple.iTunes:PERFORMER

核心原则：
  1. 严格正则 + 权威词表（scraper/imas_roster.json）全匹配，绝不做模糊猜测；
  2. 保持原展示字段 ARTIST (TPE1 / ©ART) 完整不动，不破坏旧客户端与音频流/内嵌封面；
  3. 非演唱轨（Off Vocal / 伴奏 / 广播剧 / OST BGM / MOIW Live 音轨）自动跳过；
  4. 超大合唱（>15 人）或大团体名仅保留大团体名，不展开成员刷屏；
  5. 全部改动前写入 JSONL 回滚日志，支持随时 --rollback 一键还原；未命中曲目导出清单供人工/Agent 复核。

批次划分（--batches b1,b2,b3,b4）：
  - b1 : 严格含 CV 标注（单人/多人/组合[角色(CV.声优)] + 少量已核实不规则 CV 变体）
  - b2 : 严格精确官方固定组合展开（组合+成员+声优）与大团体名规范化（不展开）
  - b3 : 严格纯单名（权威角色名 / 双海亜美・真美 / 765 罗马音+日文双写 / 广播声优单名）
  - b4 : 严格纯多人列表（Role(VA) / 组合&组合 / 组合+成员 / ぷちます搭档 / 全员命中词表的多角色或纯声优列表）
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# 非演唱轨过滤（注意 drama 必须带词边界避免误伤 DRAMATIC STARS / DRAMATIC NONFICTION）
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
REMIX_ARTIST_RE = re.compile(r"^remixed\s+by\b", re.I)
BGM_TITLE_RE = re.compile(r"\(BGM|\bBGM\b|BGM\s*Version", re.I)
MOIW_LIVE_RE = re.compile(r"moiw|blu-?ray\s*audio|live\s*(?:audio|bd|blu-?ray)|ライブ音源", re.I)

# Batch 1 严格 CV 正则（作用于磁盘原始 TPE1 / ©ART，保留角色名内的 `・`）
ROLE_ATOM_NC = r"[^,、/／&＆×\[\]［］()（）;；]+?\s*[\(（]\s*CV\s*[:：.\s]\s*[^\)）]+?\s*[\)）]"
SEP_ATOM = r"\s*(?:[,、/／&＆×])\s*"
B1_SINGLE_CV_RE = re.compile(rf"^{ROLE_ATOM_NC}$", re.I)
B1_MULTI_CV_RE = re.compile(rf"^(?:{ROLE_ATOM_NC})(?:{SEP_ATOM}(?:{ROLE_ATOM_NC}))+$", re.I)
B1_UNIT_BRACKET_CV_RE = re.compile(
    rf"^(?P<unit>[^\[\(（［]+?)\s*[\[\(（［]\s*(?P<inner>(?:{ROLE_ATOM_NC})(?:{SEP_ATOM}(?:{ROLE_ATOM_NC}))*)\s*[\]\)）］]$",
    re.I,
)
B1_ITEM_FINDER = re.compile(
    r"(?P<role>[^,、/／&＆×\[\]［］()（）;；]+?)\s*[\(（]\s*CV\s*[:：.\s]?\s*(?P<va>[^\)）]+?)\s*[\)）]",
    re.I,
)
B1_LOOSE_CV_COLON_MISSING_RE = re.compile(
    r"^(?:[^,、/／&＆×\[\]［］()（）]+?\s*[\(（]\s*CV[^\)）]+?[\)）])(?:\s*[,、]\s*[^,、/／&＆×\[\]［］()（）]+?\s*[\(（]\s*CV[^\)）]+?[\)）])*$",
    re.I,
)

# Batch 4 严格 Role (VA) 无 CV 前缀正则
B4_ROLE_VA_NC = r"[^,、/／&＆×\[\]［］()（）]+?\s*[\(（]\s*[^\)）]+?\s*[\)）]"
B4_ROLE_VA_LIST_RE = re.compile(rf"^(?:{B4_ROLE_VA_NC})(?:\s*[,、]\s*(?:{B4_ROLE_VA_NC}))+$")
B4_ROLE_VA_ITEM = re.compile(r"(?P<role>[^,、/／&＆×\[\]［］()（）]+?)\s*[\(（]\s*(?P<va>[^\)）]+?)\s*[\)）]")

# ぷちます！固定搭档（角色 & 迷你偶像）
PETIT_PAIRS: dict[str, tuple[list[str], list[str]]] = {
    "天海春香 & はるかさん": (["天海春香", "はるかさん"], ["中村繪里子 (天海春香)"]),
    "如月千早 & ちひゃー": (["如月千早", "ちひゃー"], ["今井麻美 (如月千早)"]),
    "高槻やよい & やよ": (["高槻やよい", "やよ"], ["仁後真耶子 (高槻やよい)"]),
    "秋月律子 & ちっちゃん": (["秋月律子", "ちっちゃん"], ["若林直美 (秋月律子)"]),
    "三浦あずさ & みうらさん": (["三浦あずさ", "みうらさん"], ["たかはし智秋 (三浦あずさ)"]),
    "菊地真 & まこちー": (["菊地真", "まこちー"], ["平田宏美 (菊地真)"]),
    "水瀬伊織 & いお": (["水瀬伊織", "いお"], ["釘宮理恵 (水瀬伊織)"]),
    "我那覇響 & ちびき": (["我那覇響", "ちびき"], ["沼倉愛美 (我那覇響)"]),
    "星井美希 & あふぅ": (["星井美希", "あふぅ"], ["長谷川明子 (星井美希)"]),
    "四条貴音 & たかにゃ": (["四条貴音", "たかにゃ"], ["原由実 (四条貴音)"]),
    "萩原雪歩 & ゆきぽ": (["萩原雪歩", "ゆきぽ"], ["浅倉杏美 (萩原雪歩)"]),
    "双海亜美・真美 & こあみ・こまみ": (
        ["双海亜美", "双海真美", "こあみ", "こまみ"],
        ["下田麻美 (双海亜美)", "下田麻美 (双海真美)"],
    ),
}

# ぷちます！4组大合唱搭档（Collector's Edition）
PETIT_MULTI_GROUPS: dict[str, tuple[list[str], list[str]]] = {
    "天海春香 & はるかさん、菊地真 & まこちー、星井美希 & あふぅ、秋月律子 & ちっちゃん": (
        ["天海春香", "はるかさん", "菊地真", "まこちー", "星井美希", "あふぅ", "秋月律子", "ちっちゃん"],
        ["中村繪里子 (天海春香)", "平田宏美 (菊地真)", "長谷川明子 (星井美希)", "若林直美 (秋月律子)"],
    ),
    "如月千早 & ちひゃー、双海亜美・真美 & こあみ・こまみ、我那覇響 & ちびき、萩原雪歩 & ゆきぽ": (
        ["如月千早", "ちひゃー", "双海亜美", "双海真美", "こあみ", "こまみ", "我那覇響", "ちびき", "萩原雪歩", "ゆきぽ"],
        ["今井麻美 (如月千早)", "下田麻美 (双海亜美)", "下田麻美 (双海真美)", "沼倉愛美 (我那覇響)", "浅倉杏美 (萩原雪歩)"],
    ),
    "高槻やよい & やよ、水瀬伊織 & いお、三浦あずさ & みうらさんさん、四条貴音 & たかにゃ": (
        ["高槻やよい", "やよ", "水瀬伊織", "いお", "三浦あずさ", "みうらさん", "四条貴音", "たかにゃ"],
        ["仁後真耶子 (高槻やよい)", "釘宮理恵 (水瀬伊織)", "たかはし智秋 (三浦あずさ)", "原由実 (四条貴音)"],
    ),
}

# XENOGLOSSIA 外部主题曲歌手（现实歌手原唱，无对应企划偶像角色）
EXTERNAL_THEME_SINGERS = {"Snow*", "橋本みゆき", "結城アイラ"}

B5_SINGLE_ROLE_PAREN_RE = re.compile(r"^(?P<role>[^,、/／&＆\[\]()（）]+?)\s*[\(（]\s*(?P<va>[^\)）]+?)\s*[\)）]$")
B5_MULTI_ROLE_PAREN_AMP_RE = re.compile(
    rf"^(?:{B4_ROLE_VA_NC})(?:\s*[,、&＆]\s*(?:{B4_ROLE_VA_NC}))+$"
)
B5_UNIT_NESTED_ROLE_VA_RE = re.compile(
    rf"^(?P<unit>[^\(（]+?)\s*[\(（]\s*(?P<inner>(?:{B4_ROLE_VA_NC})(?:\s*[,、&＆]\s*(?:{B4_ROLE_VA_NC}))+)\s*[\)）]$"
)
B5_ROLE_FEAT_ROLE_RE = re.compile(r"^(?P<a1>.+?)\s+feat\.?\s+(?P<a2>.+?)$", re.I)
B5_SIDEM_ATTR_COLON_RE = re.compile(r"^(?:フィジカル|インテリ|メンタル)\s*[:：]\s*(?P<rest>.+)$")

AMI_MAMI_EXACT = {"双海亜美・真美", "双海亜美・双海真美", "双海亜美,双海真美", "双海亜美、双海真美", "双海亜美 & 双海真美"}

# 明确允许的无 CV 联动嘉宾（用于如「星街すいせい, 高垣楓(CV:早見沙織)」）
KNOWN_GUEST_VOCALISTS = {"星街すいせい"}

# 组合单曲中的个人 Solo 版标题识别（如 [花海咲季 Solo ver.] / (天海春香 ソロVer.)）
SOLO_TITLE_RE = re.compile(
    r"[\[\(（]\s*([^\[\]\(\)（）]+?)\s*(?:Solo\s*ver\.?|ソロ\s*ver\.?|ソロ・リミックス|ソロバージョン)\s*[\]\)）]",
    re.I,
)

MAX_EXPANDED_ARTISTS = 15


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


class Roster:
    def __init__(self, path: Path):
        data = json.loads(path.read_text(encoding="utf-8"))
        self.roles: dict[str, str] = data["roles"]
        self.role_aliases: dict[str, str] = data["role_aliases"]
        self.va_aliases: dict[str, str] = data["va_aliases"]
        self.recast_cutoffs: dict[str, dict[str, str]] = data["recast_cutoffs"]
        self.fixed_units: dict[str, list[str]] = data["fixed_units"]
        self.unit_aliases: dict[str, str] = data["unit_aliases"]
        self.large_groups: dict[str, str] = data["large_groups"]
        self.romanized_va_to_role: dict[str, list[str]] = data["romanized_va_to_role"]
        self.bgm_composers: set[str] = set(data.get("bgm_composers", []))

        # 全部已知声优集合（含历史初代声优与已规范别名目标）
        self.known_vas: set[str] = set(self.roles.values())
        for rc in self.recast_cutoffs.values():
            self.known_vas.add(rc["before"])
            self.known_vas.add(rc["after"])
        for v in self.va_aliases.values():
            self.known_vas.add(v)
        self.known_vas.discard("")

    def canon_role(self, raw: str) -> str:
        s = unicodedata.normalize("NFC", raw or "").strip()
        if s in self.role_aliases:
            return self.role_aliases[s]
        c = strip_jp_spaces(s)
        return self.role_aliases.get(c, c)

    def canon_va(self, raw: str) -> str:
        s = unicodedata.normalize("NFC", raw or "").strip()
        if s in self.va_aliases:
            return self.va_aliases[s]
        c = strip_jp_spaces(s)
        return self.va_aliases.get(c, c)

    def canon_unit(self, raw: str) -> str | None:
        s = unicodedata.normalize("NFC", raw or "").strip()
        if s in self.fixed_units:
            return s
        if s in self.unit_aliases:
            return self.unit_aliases[s]
        return None

    def is_valid_va_for_role(self, role: str, va: str) -> bool:
        if role not in self.roles:
            return False
        if self.roles[role] == va:
            return True
        if role in self.recast_cutoffs:
            rc = self.recast_cutoffs[role]
            return va in (rc["before"], rc["after"])
        return False

    def resolve_va_for_role(self, role: str, track_date: str) -> str | None:
        if role in self.recast_cutoffs:
            rc = self.recast_cutoffs[role]
            d = (track_date or "").strip()
            if len(d) >= 10:
                return rc["before"] if d[:10] < rc["cutoff"] else rc["after"]
            if len(d) == 4 and d.isdigit():
                y = int(d)
                cy = int(rc["cutoff"][:4])
                if y < cy:
                    return rc["before"]
                if y > cy:
                    return rc["after"]
                # 同一年份无法确定换代前后，不猜测 VA
                return None
            return None
        va = self.roles.get(role)
        return va if va else None

    def build_performers(self, pairs: list[tuple[str, str | None]]) -> list[str]:
        out: list[str] = []
        for role, va in pairs:
            if not va:
                continue
            if role == va:
                out.append(va)
            else:
                out.append(f"{va} ({role})")
        return dedup_preserve(out)


def _import_mutagen():
    try:
        from mutagen.id3 import ID3, TCOM, TPE1, TXXX  # type: ignore
        from mutagen.mp4 import MP4, MP4FreeForm  # type: ignore
        return ID3, TXXX, MP4, MP4FreeForm, TPE1, TCOM
    except ImportError:
        print("错误：需要安装 mutagen（pip install mutagen）", file=sys.stderr)
        sys.exit(2)


def read_raw_tags(fp: Path, suffix: str, ID3_cls, MP4_cls) -> tuple[str, list[str], list[str]]:
    """返回 (raw_artist_str, existing_artists_list, existing_performers_list)。"""
    if suffix == "mp3":
        try:
            tags = ID3_cls(fp)
        except Exception:
            return "", [], []
        tpe1 = tags.get("TPE1")
        raw_artist = ", ".join(str(x) for x in tpe1.text) if tpe1 else ""
        ex_art: list[str] = []
        for f in tags.getall("TXXX:ARTISTS"):
            ex_art.extend(str(x) for x in f.text)
        ex_perf: list[str] = []
        for f in tags.getall("TXXX:PERFORMER"):
            ex_perf.extend(str(x) for x in f.text)
        return raw_artist, ex_art, ex_perf

    if suffix == "m4a":
        mp4 = MP4_cls(fp)
        if not mp4.tags:
            return "", [], []
        art_vals = mp4.tags.get("\xa9ART", [])
        raw_artist = ", ".join(str(x) for x in art_vals)
        ex_art = []
        for key in ("----:com.apple.iTunes:ARTISTS", "----:com.apple.iTunes:artists"):
            if key in mp4.tags:
                ex_art = [bytes(v).decode("utf-8", errors="replace") for v in mp4.tags[key]]
                break
        ex_perf = []
        for key in ("----:com.apple.iTunes:PERFORMER", "----:com.apple.iTunes:performer"):
            if key in mp4.tags:
                ex_perf = [bytes(v).decode("utf-8", errors="replace") for v in mp4.tags[key]]
                break
        return raw_artist, ex_art, ex_perf

    return "", [], []


def is_non_vocal(title: str, album: str, path: str, raw_artist: str, bgm_composers: set[str] | None = None) -> str | None:
    if OFFVOCAL_RE.search(title):
        return "off_vocal_inst"
    if DRAMA_RE.search(title) or raw_artist.strip() in ("ドラマ", "[dialogue]"):
        return "drama_talk"
    if OST_ALBUM_RE.search(album) or OST_ALBUM_RE.search(path) or BGM_TITLE_RE.search(title) or REMIX_ARTIST_RE.search(raw_artist.strip()):
        return "ost_bgm_arrange"
    if MOIW_LIVE_RE.search(album) or MOIW_LIVE_RE.search(path):
        return "moiw_live_audio"
    if bgm_composers and raw_artist.strip() in bgm_composers:
        return "bgm_composer"
    return None


def match_b1(raw_nfc: str, roster: Roster) -> tuple[str, list[str], list[str]] | None:
    s = raw_nfc.strip()
    if not s:
        return None

    # 处理已知的重复分号粘贴坏标签（例如 Halftone 粘贴了 11 遍 "A;A;A..."）
    if ";" in s:
        semi_parts = [p.strip() for p in s.split(";") if p.strip()]
        if semi_parts and len(set(semi_parts)) == 1:
            s = semi_parts[0]

    # 处理末尾孤立坏字符 `]`（例如 "市川雛菜(CV.岡咲美保)]"）
    if s.endswith("]") and "[" not in s:
        s = s[:-1].strip()

    # 1. 严格单人 Role (CV.VA)
    if B1_SINGLE_CV_RE.match(s):
        m = B1_ITEM_FINDER.search(s)
        if m:
            role = roster.canon_role(m.group("role"))
            va = roster.canon_va(m.group("va"))
            return "b1:single_cv", [role], roster.build_performers([(role, va)])

    # 2. 严格多人 Role (CV.VA) 列表
    if B1_MULTI_CV_RE.match(s):
        pairs = [(roster.canon_role(m.group("role")), roster.canon_va(m.group("va"))) for m in B1_ITEM_FINDER.finditer(s)]
        if 2 <= len(pairs) <= MAX_EXPANDED_ARTISTS:
            roles_out = dedup_preserve([r for r, _ in pairs])
            return "b1:multi_cv", roles_out, roster.build_performers(pairs)
        return None

    # 3. 严格 组合 [Role (CV.VA), ...]
    m_ub = B1_UNIT_BRACKET_CV_RE.match(s)
    if m_ub:
        unit_raw = m_ub.group("unit").strip()
        pairs = [
            (roster.canon_role(im.group("role")), roster.canon_va(im.group("va")))
            for im in B1_ITEM_FINDER.finditer(m_ub.group("inner"))
        ]
        if 1 <= len(pairs) <= MAX_EXPANDED_ARTISTS:
            canon_u = roster.canon_unit(unit_raw)
            roles_out = ([canon_u] if canon_u else []) + [r for r, _ in pairs]
            return "b1:unit_bracket_cv", dedup_preserve(roles_out), roster.build_performers(pairs)
        return None

    # 4. 严格定向兼容：逗号前导固定组合名 "ピコピコプラネッツ, 木下ひなた (CV.田村奈央), ..."
    if "," in s:
        head, tail = s.split(",", 1)
        canon_u = roster.canon_unit(head.strip())
        if canon_u and (B1_SINGLE_CV_RE.match(tail.strip()) or B1_MULTI_CV_RE.match(tail.strip())):
            pairs = [(roster.canon_role(m.group("role")), roster.canon_va(m.group("va"))) for m in B1_ITEM_FINDER.finditer(tail)]
            if 1 <= len(pairs) <= MAX_EXPANDED_ARTISTS:
                return "b1:unit_comma_cv", dedup_preserve([canon_u] + [r for r, _ in pairs]), roster.build_performers(pairs)

    # 5. 严格定向兼容：无 CV 已知嘉宾 + 含 CV 偶像（如 "星街すいせい, 高垣楓(CV:早見沙織)"）
    if re.search(r"[\(（]\s*CV", s, re.I):
        parts = [p.strip() for p in re.split(r"\s*[,、]\s*", s) if p.strip()]
        if len(parts) >= 2:
            arts: list[str] = []
            perfs: list[tuple[str, str | None]] = []
            all_ok = True
            for p in parts:
                if B1_SINGLE_CV_RE.match(p):
                    m = B1_ITEM_FINDER.search(p)
                    r_c = roster.canon_role(m.group("role"))
                    v_c = roster.canon_va(m.group("va"))
                    arts.append(r_c)
                    perfs.append((r_c, v_c))
                elif p in KNOWN_GUEST_VOCALISTS:
                    arts.append(p)
                    perfs.append((p, p))
                else:
                    all_ok = False
                    break
            if all_ok and arts:
                return "b1:guest_plus_cv", dedup_preserve(arts), roster.build_performers(perfs)

    # 6. 严格定向兼容：漏标点 "(CV仁後 真耶子)"
    if B1_LOOSE_CV_COLON_MISSING_RE.match(s):
        pairs = [(roster.canon_role(m.group("role")), roster.canon_va(m.group("va"))) for m in B1_ITEM_FINDER.finditer(s)]
        if 1 <= len(pairs) <= MAX_EXPANDED_ARTISTS and all(r in roster.roles for r, _ in pairs):
            return "b1:cv_missing_punct", dedup_preserve([r for r, _ in pairs]), roster.build_performers(pairs)

    return None


def match_b2(raw_nfc: str, track_date: str, roster: Roster, title: str = "") -> tuple[str, list[str], list[str]] | None:
    s = raw_nfc.strip()
    if not s:
        return None
    # 固定组合精确匹配 -> 组合 + 全部成员 + 声优（若曲名明确标注某成员 Solo ver.，仅标该独唱成员）
    canon_u = roster.canon_unit(s)
    if canon_u:
        m_solo = SOLO_TITLE_RE.search(title or "")
        if m_solo:
            cand = roster.canon_role(m_solo.group(1))
            if cand in roster.roles:
                va = roster.resolve_va_for_role(cand, track_date)
                return "b2:fixed_unit_solo_title", [cand], roster.build_performers([(cand, va)])
        members = roster.fixed_units[canon_u]
        if len(members) <= MAX_EXPANDED_ARTISTS:
            perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in members]
            return "b2:fixed_unit", dedup_preserve([canon_u] + list(members)), roster.build_performers(perfs)
    # 超大合唱/大团体精确匹配 -> 只保留规范大团体名，不展开成员
    if s in roster.large_groups:
        return "b2:large_group", [roster.large_groups[s]], []
    return None


def match_b3(raw_nfc: str, track_date: str, roster: Roster) -> tuple[str, list[str], list[str]] | None:
    s = raw_nfc.strip()
    if not s:
        return None
    # 双海亜美・真美（含罗马音双写）
    if s in AMI_MAMI_EXACT or s == "Asami Shimoda (下田 麻美)":
        return (
            "b3:dual_ami_mami",
            ["双海亜美", "双海真美"],
            ["下田麻美 (双海亜美)", "下田麻美 (双海真美)"],
        )
    # 765AS 英文+日文双写 VA（MASTER BOX I）
    if s in roster.romanized_va_to_role:
        role, va = roster.romanized_va_to_role[s]
        return "b3:romanized_765_va", [role], roster.build_performers([(role, va)])
    # 严格单角色名匹配权威词表
    c_role = roster.canon_role(s)
    if c_role in roster.roles:
        va = roster.resolve_va_for_role(c_role, track_date)
        return "b3:single_role", [c_role], roster.build_performers([(c_role, va)])
    # 严格单声优名（广播/个人署名，按声优本名写入 ARTISTS 与 PERFORMER）
    c_va = roster.canon_va(s)
    if c_va in roster.known_vas:
        return "b3:single_va_only", [c_va], [c_va]
    return None


def match_b4(raw_nfc: str, track_date: str, roster: Roster) -> tuple[str, list[str], list[str]] | None:
    s = raw_nfc.strip()
    if not s:
        return None

    # 1. ぷちます！固定搭档
    if s in PETIT_PAIRS:
        arts, perfs = PETIT_PAIRS[s]
        return "b4:petit_pair", list(arts), list(perfs)

    # 1b. 严格 Unit ・ Role1、Role2、...（带空格的 ` ・ ` 分隔组合名与成员列表，所有成员必须命中权威角色表）
    if " ・ " in s:
        u_raw, members_raw = s.split(" ・ ", 1)
        u_clean = roster.canon_unit(u_raw.strip()) or u_raw.strip()
        m_parts = [t.strip() for t in re.split(r"\s*[,、]\s*", members_raw) if t.strip()]
        if u_clean and 1 <= len(m_parts) <= MAX_EXPANDED_ARTISTS:
            parsed_roles: list[str] = []
            ok = True
            for tok in m_parts:
                if tok in AMI_MAMI_EXACT:
                    parsed_roles.extend(["双海亜美", "双海真美"])
                else:
                    cr = roster.canon_role(tok)
                    if cr in roster.roles:
                        parsed_roles.append(cr)
                    else:
                        ok = False
                        break
            if ok and 1 <= len(parsed_roles) <= MAX_EXPANDED_ARTISTS:
                parsed_roles = dedup_preserve(parsed_roles)
                perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in parsed_roles]
                return "b4:unit_dot_members", dedup_preserve([u_clean] + parsed_roles), roster.build_performers(perfs)

    # 1c. 严格 学园前导格式 "初星学園, 角色1[, 角色2...]"（去掉事务所前缀，保留真实演唱角色与声优）
    m_gaku = re.match(r"^初星学園\s*[,、]\s*(.+)$", s)
    if m_gaku:
        m_parts = [t.strip() for t in re.split(r"\s*[,、]\s*", m_gaku.group(1)) if t.strip()]
        if 1 <= len(m_parts) <= MAX_EXPANDED_ARTISTS:
            parsed_roles = []
            ok = True
            for tok in m_parts:
                cr = roster.canon_role(tok)
                if cr in roster.roles:
                    parsed_roles.append(cr)
                else:
                    ok = False
                    break
            if ok and parsed_roles:
                parsed_roles = dedup_preserve(parsed_roles)
                perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in parsed_roles]
                return "b4:agency_prefix_roles", parsed_roles, roster.build_performers(perfs)

    # 1d. 严格定向：组合名 (声优1, 声优2, ...)（例如 Sonic Heart (and Signal) (峯田茉優, ...) 与 ハニーシトラス (...)）
    if s.startswith("Sonic Heart (and Signal) ("):
        members = roster.fixed_units["Sonic Heart (and Signal)"]
        perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in members]
        return "b4:unit_paren_vas", dedup_preserve(["Sonic Heart (and Signal)"] + members), roster.build_performers(perfs)
    if s in ("Honey Citrus", "ハニーシトラス (長谷川明子, 仁後真耶子, 下田麻美)"):
        vas = ["長谷川明子", "仁後真耶子", "下田麻美"]
        return "b4:unit_paren_vas", ["ハニーシトラス"] + vas, vas

    # 2. 严格 Role (VA), Role (VA) 无 CV 前缀列表（必须 Role 和 VA 均命中词表）
    if B4_ROLE_VA_LIST_RE.match(s):
        items = list(B4_ROLE_VA_ITEM.finditer(s))
        pairs: list[tuple[str, str]] = []
        ok = True
        for m in items:
            r_c = roster.canon_role(m.group("role"))
            v_c = roster.canon_va(m.group("va"))
            if r_c in roster.roles and v_c in roster.known_vas:
                pairs.append((r_c, v_c))
            else:
                ok = False
                break
        if ok and 2 <= len(pairs) <= MAX_EXPANDED_ARTISTS:
            return "b4:multi_role_paren_va", dedup_preserve([r for r, _ in pairs]), roster.build_performers(pairs)

    # 切分多人分隔符（保留名称内部 `・`，绝不按 `・` 切分；先保护 High×Joker 等含 × 组合名）
    protected = s.replace("High×Joker", "High__MUL__Joker").replace("ジェネシス×ネメシス", "ジェネシス__MUL__ネメシス")
    raw_tokens = [
        t.replace("__MUL__", "×").strip()
        for t in re.split(r"\s*(?:[,、•/／&＆×])\s*", protected)
        if t.strip()
    ]
    if len(raw_tokens) < 2:
        return None

    # 3. 严格 组合 & 组合（每个 token 均为固定组合）
    canon_units = [roster.canon_unit(t) for t in raw_tokens]
    if all(u is not None for u in canon_units):
        units_list = dedup_preserve([u for u in canon_units if u])
        all_members: list[str] = []
        for u in units_list:
            all_members.extend(roster.fixed_units[u])
        all_members = dedup_preserve(all_members)
        if len(all_members) <= MAX_EXPANDED_ARTISTS:
            perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in all_members]
            return "b4:multi_units", dedup_preserve(units_list + all_members), roster.build_performers(perfs)
        # 超过 15 人的多组合大合唱：保留各组合名，不展开成员
        return "b4:multi_units_large", units_list, []

    # 4. 严格 组合 + 成员列表（首项为固定组合，其余全部为权威角色名）
    first_u = roster.canon_unit(raw_tokens[0])
    if first_u and len(raw_tokens) >= 2:
        rest_roles: list[str] = []
        ok = True
        for tok in raw_tokens[1:]:
            if tok in AMI_MAMI_EXACT:
                rest_roles.extend(["双海亜美", "双海真美"])
            else:
                cr = roster.canon_role(tok)
                if cr in roster.roles:
                    rest_roles.append(cr)
                else:
                    ok = False
                    break
        if ok and 1 <= len(rest_roles) <= MAX_EXPANDED_ARTISTS:
            rest_roles = dedup_preserve(rest_roles)
            perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in rest_roles]
            return "b4:unit_plus_members", dedup_preserve([first_u] + rest_roles), roster.build_performers(perfs)

    # 5. 严格纯多角色列表（每个 token 均命中权威角色表或 双海亜美・真美）
    parsed_roles: list[str] = []
    all_roles_ok = True
    for tok in raw_tokens:
        if tok in AMI_MAMI_EXACT:
            parsed_roles.extend(["双海亜美", "双海真美"])
        else:
            cr = roster.canon_role(tok)
            if cr in roster.roles:
                parsed_roles.append(cr)
            else:
                all_roles_ok = False
                break
    if all_roles_ok:
        parsed_roles = dedup_preserve(parsed_roles)
        if 2 <= len(parsed_roles) <= MAX_EXPANDED_ARTISTS:
            perfs = [(m, roster.resolve_va_for_role(m, track_date)) for m in parsed_roles]
            return "b4:multi_roles_strict", parsed_roles, roster.build_performers(perfs)
        # >15 人的超大合唱纯名单：跳过不展开，交由人工/大团体规则处理
        return None

    # 6. 严格纯多声优列表（广播/电台/全声优署名，每个 token 均命中已知声优表）
    parsed_vas: list[str] = []
    all_vas_ok = True
    for tok in raw_tokens:
        cv = roster.canon_va(tok)
        if cv in roster.known_vas:
            parsed_vas.append(cv)
        else:
            all_vas_ok = False
            break
    if all_vas_ok:
        parsed_vas = dedup_preserve(parsed_vas)
        if 2 <= len(parsed_vas) <= MAX_EXPANDED_ARTISTS:
            return "b4:multi_vas_strict", parsed_vas, parsed_vas
        return None

    return None


def match_b5(raw_nfc: str, track_date: str, roster: Roster) -> tuple[str, list[str], list[str]] | None:
    s = raw_nfc.strip()
    if not s:
        return None

    # 1. XENOGLOSSIA 外部主题曲现实歌手
    if s in EXTERNAL_THEME_SINGERS:
        return "b5:external_theme_singer", [s], [s]

    # 2. ぷちます！4 组搭档合集
    if s in PETIT_MULTI_GROUPS:
        arts, perfs = PETIT_MULTI_GROUPS[s]
        return "b5:petit_multi_group", list(arts), list(perfs)

    # 3. SideM 属性前缀 "フィジカル：天ヶ瀬冬馬、..." / "インテリ：..." / "メンタル：..."
    m_attr = B5_SIDEM_ATTR_COLON_RE.match(s)
    if m_attr:
        parts = [t.strip() for t in re.split(r"\s*[,、]\s*", m_attr.group("rest")) if t.strip()]
        roles_out = [roster.canon_role(t) for t in parts]
        if 1 <= len(roles_out) <= MAX_EXPANDED_ARTISTS and all(r in roster.roles for r in roles_out):
            roles_out = dedup_preserve(roles_out)
            perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in roles_out]
            return "b5:sidem_attr_roles", roles_out, roster.build_performers(perfs)

    # 4. 严格 Role1 feat. Role2（如学园双人协作曲）
    m_feat = B5_ROLE_FEAT_ROLE_RE.match(s)
    if m_feat:
        r1 = roster.canon_role(m_feat.group("a1"))
        r2 = roster.canon_role(m_feat.group("a2"))
        if r1 in roster.roles and r2 in roster.roles:
            roles_out = dedup_preserve([r1, r2])
            perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in roles_out]
            return "b5:role_feat_role", roles_out, roster.build_performers(perfs)

    # 5. 严格单人 Role (VA)（无 CV 前缀；严格校验 VA 与角色匹配，自动拦截双子标反等脏标签）
    m_sr = B5_SINGLE_ROLE_PAREN_RE.match(s)
    if m_sr:
        r_c = roster.canon_role(m_sr.group("role"))
        v_c = roster.canon_va(m_sr.group("va"))
        if roster.is_valid_va_for_role(r_c, v_c):
            return "b5:single_role_paren_va", [r_c], roster.build_performers([(r_c, v_c)])

        # 5b. 严格 Group (Role1、Role2、...)（括号内全员为权威角色名）
        inner_parts = [t.strip() for t in re.split(r"\s*[,、]\s*", m_sr.group("va")) if t.strip()]
        if 2 <= len(inner_parts) <= MAX_EXPANDED_ARTISTS:
            roles_out = [roster.canon_role(t) for t in inner_parts]
            if all(r in roster.roles for r in roles_out):
                roles_out = dedup_preserve(roles_out)
                perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in roles_out]
                grp_u = roster.canon_unit(m_sr.group("role").strip())
                arts_out = dedup_preserve(([grp_u] if grp_u else []) + roles_out)
                return "b5:group_paren_roles", arts_out, roster.build_performers(perfs)

    # 6. 严格多人 Role (VA) & Role (VA)（支持 & 与可选前导 "初星学園, "）
    s_no_gaku = re.sub(r"^初星学園\s*[,、]\s*", "", s)
    if B5_MULTI_ROLE_PAREN_AMP_RE.match(s_no_gaku):
        items = list(B4_ROLE_VA_ITEM.finditer(s_no_gaku))
        pairs: list[tuple[str, str]] = []
        ok = True
        for m in items:
            r_c = roster.canon_role(m.group("role"))
            v_c = roster.canon_va(m.group("va"))
            if roster.is_valid_va_for_role(r_c, v_c):
                pairs.append((r_c, v_c))
            else:
                ok = False
                break
        if ok and 2 <= len(pairs) <= MAX_EXPANDED_ARTISTS:
            return "b5:multi_role_paren_va", dedup_preserve([r for r, _ in pairs]), roster.build_performers(pairs)

    # 7. 严格 Unit (Role1 (VA1), Role2 (VA2), ...)（嵌套括号，如 プロローグノーツ / セクシーギルティ）
    m_nest = B5_UNIT_NESTED_ROLE_VA_RE.match(s)
    if m_nest:
        u_raw = m_nest.group("unit").strip()
        u_clean = roster.canon_unit(u_raw) or u_raw
        items = list(B4_ROLE_VA_ITEM.finditer(m_nest.group("inner")))
        pairs = []
        ok = True
        for m in items:
            r_c = roster.canon_role(m.group("role"))
            v_c = roster.canon_va(m.group("va"))
            if roster.is_valid_va_for_role(r_c, v_c):
                pairs.append((r_c, v_c))
            else:
                ok = False
                break
        if ok and 2 <= len(pairs) <= MAX_EXPANDED_ARTISTS:
            return "b5:unit_nested_role_va", dedup_preserve([u_clean] + [r for r, _ in pairs]), roster.build_performers(pairs)

    # 8. 严格 Unit・ Role1、Role2（允许 `・` 左侧无空格，且支持尾部 ` with Role3`）
    m_dot = re.match(r"^(?P<unit>.+?)\s*・\s+(?P<rest>.+)$", s)
    if m_dot:
        u_raw = m_dot.group("unit").strip()
        rest = m_dot.group("rest").strip()
        # 仅当 rest 拆分为纯角色名（允许 " with " 连接嘉宾角色）时命中
        rest_norm = re.sub(r"\s+with\s+", "、", rest, flags=re.I)
        parts = [t.strip() for t in re.split(r"\s*[,、]\s*", rest_norm) if t.strip()]
        if 1 <= len(parts) <= MAX_EXPANDED_ARTISTS:
            parsed_roles: list[str] = []
            ok = True
            for tok in parts:
                if tok in AMI_MAMI_EXACT:
                    parsed_roles.extend(["双海亜美", "双海真美"])
                else:
                    cr = roster.canon_role(tok)
                    if cr in roster.roles:
                        parsed_roles.append(cr)
                    else:
                        ok = False
                        break
            if ok and 1 <= len(parsed_roles) <= MAX_EXPANDED_ARTISTS:
                parsed_roles = dedup_preserve(parsed_roles)
                perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in parsed_roles]
                u_clean = roster.canon_unit(u_raw) or (roster.large_groups.get(u_raw) if u_raw in roster.large_groups else u_raw)
                return "b5:unit_dot_members", dedup_preserve([u_clean] + parsed_roles), roster.build_performers(perfs)

    return None


def match_b6(
    raw_nfc: str,
    title: str,
    album: str,
    track_date: str,
    roster: Roster,
) -> tuple[str, list[str], list[str], str | None] | None:
    """
    Batch 6 长尾严格收口，返回 (rule, artists, performers, optional_display_artist_override)。
    """
    s = raw_nfc.strip()

    # 1. 空白歌手的 `アイ NEED YOU (FOR WONDERFUL STORY)`（曲名中明确写了角色或 765PRO ALLSTARS）
    if not s and "アイ NEED YOU" in title:
        if "765PRO ALLSTARS" in title:
            return "b6:empty_artist_from_title", ["765PRO ALLSTARS"], [], "765PRO ALLSTARS"
        m_solo = re.search(r"アイ\s*NEED\s*YOU\s*\(FOR\s*WONDERFUL\s*STORY\)\s*(.+?)\s*ソロ・リミックス", title)
        if m_solo:
            cand = m_solo.group(1).strip()
            if cand in AMI_MAMI_EXACT:
                return (
                    "b6:empty_artist_from_title",
                    ["双海亜美", "双海真美"],
                    ["下田麻美 (双海亜美)", "下田麻美 (双海真美)"],
                    "双海亜美・真美",
                )
            cr = roster.canon_role(cand)
            if cr in roster.roles:
                va = roster.resolve_va_for_role(cr, track_date)
                return "b6:empty_artist_from_title", [cr], roster.build_performers([(cr, va)]), cr

    # 2. 严格 Role, VA（无括号双项，如 蝶々むすび "四条貴音, 原由実"，要求角色与声优严格匹配）
    if "," in s and "(" not in s and "（" not in s:
        parts = [p.strip() for p in s.split(",") if p.strip()]
        if len(parts) == 2:
            r_c = roster.canon_role(parts[0])
            v_c = roster.canon_va(parts[1])
            if roster.is_valid_va_for_role(r_c, v_c):
                return "b6:role_comma_va", [r_c], roster.build_performers([(r_c, v_c)]), None

    # 3. 学园流媒体混入作曲家的原标（如 "初星学園, ギガP, 花海咲季" / "初星学園, 神前 暁, Re;IRIS, 花海咲季, ..." / "1年1組(...)"）
    if re.match(r"^初星学園\s*[,、]", s):
        # 提取括号内班级成员（如 1年1組(花海咲季, 月村手毬, ...)）
        class_members: list[str] = []
        m_cls = re.search(r"[123]年[123]組\s*[\(（]([^\)）]+)[\)）]", s)
        if m_cls:
            for tok in re.split(r"\s*[,、]\s*", m_cls.group(1)):
                cr = roster.canon_role(tok)
                if cr in roster.roles:
                    class_members.append(cr)
        rest = re.sub(r"^初星学園\s*[,、]\s*", "", s)
        rest_no_cls = re.sub(r"[123]年[123]組\s*[\(（][^\)）]+[\)）]", "", rest)
        found_units: list[str] = []
        found_roles: list[str] = []
        for tok in [t.strip() for t in re.split(r"\s*[,、]\s*", rest_no_cls) if t.strip()]:
            cu = roster.canon_unit(tok)
            if cu:
                found_units.append(cu)
                continue
            cr = roster.canon_role(tok)
            if cr in roster.roles:
                found_roles.append(cr)
        all_roles = dedup_preserve(found_roles + class_members)
        if all_roles:
            perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in all_roles]
            arts_out = dedup_preserve(found_units + all_roles)
            # 顺手将展示串清洗为干净的角色/组合（不再把作曲家混在 ARTIST 展示串里）
            clean_display = "・".join(all_roles) if not found_units else f"{found_units[0]} ({'、'.join(all_roles)})"
            return "b6:gakuen_composer_artist", arts_out, roster.build_performers(perfs), clean_display
        # 纯全员曲如 `標` ("初星学園, 佐藤貴文")：无单人角色则收口为 初星学園
        if title == "標":
            return "b6:gakuen_composer_artist", ["初星学園"], [], "初星学園"

    # 4. 明确核实的双子声优标反修复（曲名明确为 大崎甜花 Ver. / 大崎甘奈 Ver.）
    if s in ("大崎甜花 (黒木ほの香)", "大崎甘奈 (前川涼子)"):
        if "大崎甜花" in title:
            return "b6:swapped_twins_fix", ["大崎甜花"], ["前川涼子 (大崎甜花)"], "大崎甜花 (前川涼子)"
        if "大崎甘奈" in title:
            return "b6:swapped_twins_fix", ["大崎甘奈"], ["黒木ほの香 (大崎甘奈)"], "大崎甘奈 (黒木ほの香)"

    # 5. vα-liv 单人 & vα-liv（如 "Letora & vα-liv"）
    m_vl = re.match(r"^(Letora|Kamizuru Cosmo|Manaka Tomori)\s*&\s*vα-liv$", s)
    if m_vl:
        cr = roster.canon_role(m_vl.group(1))
        return "b6:valiv_solo_amp", ["vα-liv", cr], [cr], None

    # 6. 已核实的超大合唱 (>15 人) -> 仅保留大团体名
    if s.startswith("765PRO ALLSTARS、") and "STARLIT SEASON" in album:
        return "b6:large_chorus_explicit", ["Project LUMINOUS"], [], None
    if s.startswith("ピエール、蒼井悠介") or s.startswith("天ヶ瀬冬馬、伊集院北斗"):
        return "b6:large_chorus_explicit", ["315 ALLSTARS"], [], None
    if s.startswith("大橋彩香、福原綾香、原紗友里") and "EVERMORE" in album:
        return "b6:large_chorus_explicit", ["シンデレラガールズ"], [], None

    # 7. 少量精确复合拼写（动画联动双团 with / 逗号中点笔误）
    if s == "＊(Asterisk) ・ 前川みく、多田李衣菜 with なつなな ・ 安部菜々、木村夏樹":
        roles = ["前川みく", "多田李衣菜", "安部菜々", "木村夏樹"]
        perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in roles]
        return "b6:explicit_multi", ["＊(Asterisk)", "なつなな"] + roles, roster.build_performers(perfs), None
    if s == "LOVE LAIKA ・ 新田美波、アナスタシア with Rosenburg Engel ・ 神崎蘭子":
        roles = ["新田美波", "アナスタシア", "神崎蘭子"]
        perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in roles]
        return "b6:explicit_multi", ["LOVE LAIKA", "Rosenburg Engel"] + roles, roster.build_performers(perfs), None
    if s == "天海春香、星井美希、如月千早・高槻やよい、萩原雪歩、菊地真、双海真美、四条貴音、我那覇響":
        roles = ["天海春香", "星井美希", "如月千早", "高槻やよい", "萩原雪歩", "菊地真", "双海真美", "四条貴音", "我那覇響"]
        perfs = [(r, roster.resolve_va_for_role(r, track_date)) for r in roles]
        return "b6:explicit_multi", roles, roster.build_performers(perfs), None

    return None


STUDIO_AFFILIATION_RE = re.compile(
    r"\s*[\(（]\s*(?:Dream\s*Monster|Digz,?\s*Inc\.?\s*Group|Rebrast|MONACA|バンダイナムコスタジオ|Bandai\s*Namco\s*Studios?\s*Inc\.?|BNSI|Arte\s*Refact|Hifumi,?\s*inc\.?|APDREAM|FirstCall|onetrap|TRYTONELABO|バンダイナムコエンターテインメント|IKW|sixth\s*floor)\s*[\)）]",
    re.I,
)


def clean_composer_value(raw: str) -> str:
    s = unicodedata.normalize("NFC", raw or "").strip()
    if not s or s == "THE IDOLM@STER Series":
        return ""
    # NBGI(神前暁) -> 神前暁
    m_nbgi = re.match(r"^(?:NBGI|BNSI|BNEI)\s*[\(（]([^\)）]+)[\)）]$", s, re.I)
    if m_nbgi:
        s = m_nbgi.group(1).strip()
    # 剥离工作室所属后缀（避免 田中透真(Dream Monster) 与 田中透真 分裂成两个作曲家）
    s = STUDIO_AFFILIATION_RE.sub("", s).strip()
    s = strip_jp_spaces(s)
    return s


def clean_composer_list(raw_values: list[str]) -> list[str]:
    """清洗单/多值作曲家标签：按 ' / ' 拆出合作作曲家（保留 諭吉佳作/men），剥离工作室后缀并去除日文姓氏空格。"""
    out: list[str] = []
    for raw in raw_values:
        s = unicodedata.normalize("NFC", raw or "").strip()
        if not s or s == "THE IDOLM@STER Series":
            continue
        for part in re.split(r"\s+/\s+", s):
            cleaned = clean_composer_value(part)
            if cleaned:
                out.append(cleaned)
    return dedup_preserve(out)


def apply_actions(actions: list[dict[str, Any]], backup_log: Path) -> tuple[int, int]:
    ID3_cls, TXXX_cls, MP4_cls, MP4FreeForm_cls, TPE1_cls, TCOM_cls = _import_mutagen()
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
            new_artists: list[str] = act.get("artists") or []
            new_performers: list[str] = act.get("performers") or []
            new_display_artist: str | None = act.get("artist_display")
            new_composer: list[str] | None = act.get("composer")
            before: dict[str, Any] = {}

            try:
                if suffix == "mp3":
                    try:
                        tags = ID3_cls(fp)
                    except Exception:
                        tags = ID3_cls()
                    before["TXXX:ARTISTS"] = [list(map(str, f.text)) for f in tags.getall("TXXX:ARTISTS")]
                    before["TXXX:PERFORMER"] = [list(map(str, f.text)) for f in tags.getall("TXXX:PERFORMER")]

                    if new_artists:
                        tags.delall("TXXX:ARTISTS")
                        tags.delall("TXXX:artists")
                        tags.add(TXXX_cls(encoding=3, desc="ARTISTS", text=new_artists))

                    if new_performers:
                        tags.delall("TXXX:PERFORMER")
                        tags.delall("TXXX:performer")
                        tags.add(TXXX_cls(encoding=3, desc="PERFORMER", text=new_performers))

                    if new_display_artist is not None:
                        before["TPE1"] = [list(map(str, f.text)) for f in tags.getall("TPE1")]
                        tags.delall("TPE1")
                        tags.add(TPE1_cls(encoding=3, text=[new_display_artist]))

                    if new_composer is not None:
                        before["TCOM"] = [list(map(str, f.text)) for f in tags.getall("TCOM")]
                        tags.delall("TCOM")
                        if new_composer:
                            tags.add(TCOM_cls(encoding=3, text=new_composer))

                    tags.save(fp, v2_version=4)

                elif suffix == "m4a":
                    mp4 = MP4_cls(fp)
                    if mp4.tags is None:
                        mp4.add_tags()

                    for k in ("----:com.apple.iTunes:ARTISTS", "----:com.apple.iTunes:artists", "----:com.apple.iTunes:PERFORMER", "----:com.apple.iTunes:performer"):
                        if k in mp4.tags:
                            before[k] = [bytes(v).decode("utf-8", errors="replace") for v in mp4.tags[k]]
                        else:
                            before[k] = []

                    if new_artists:
                        mp4.tags.pop("----:com.apple.iTunes:artists", None)
                        mp4.tags["----:com.apple.iTunes:ARTISTS"] = [
                            MP4FreeForm_cls(x.encode("utf-8")) for x in new_artists
                        ]
                    if new_performers:
                        mp4.tags.pop("----:com.apple.iTunes:performer", None)
                        mp4.tags["----:com.apple.iTunes:PERFORMER"] = [
                            MP4FreeForm_cls(x.encode("utf-8")) for x in new_performers
                        ]
                    if new_display_artist is not None:
                        before["\xa9ART"] = list(mp4.tags.get("\xa9ART", []))
                        mp4.tags["\xa9ART"] = [new_display_artist]
                    if new_composer is not None:
                        before["\xa9wrt"] = list(mp4.tags.get("\xa9wrt", []))
                        if new_composer:
                            mp4.tags["\xa9wrt"] = new_composer
                        else:
                            mp4.tags.pop("\xa9wrt", None)
                    mp4.save()
                else:
                    continue

                after_rec: dict[str, Any] = {"artists": new_artists, "performers": new_performers}
                if new_display_artist is not None:
                    after_rec["artist_display"] = new_display_artist
                if new_composer is not None:
                    after_rec["composer"] = new_composer

                rec = {
                    "applied_at": datetime.now(timezone.utc).isoformat(),
                    "file_path": str(fp),
                    "suffix": suffix,
                    "rule": act["rule"],
                    "before": before,
                    "after": after_rec,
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
    ID3_cls, TXXX_cls, MP4_cls, MP4FreeForm_cls, TPE1_cls, TCOM_cls = _import_mutagen()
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
                if "TXXX:ARTISTS" in before:
                    tags.delall("TXXX:ARTISTS")
                    for txt_list in before["TXXX:ARTISTS"]:
                        tags.add(TXXX_cls(encoding=3, desc="ARTISTS", text=txt_list))
                if "TXXX:PERFORMER" in before:
                    tags.delall("TXXX:PERFORMER")
                    for txt_list in before["TXXX:PERFORMER"]:
                        tags.add(TXXX_cls(encoding=3, desc="PERFORMER", text=txt_list))
                if "TPE1" in before:
                    tags.delall("TPE1")
                    for txt_list in before["TPE1"]:
                        tags.add(TPE1_cls(encoding=3, text=txt_list))
                if "TCOM" in before:
                    tags.delall("TCOM")
                    for txt_list in before["TCOM"]:
                        tags.add(TCOM_cls(encoding=3, text=txt_list))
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
    parser = argparse.ArgumentParser(description="IM@S 曲库多艺术家（ARTISTS）与声优（PERFORMER）严格正则标注工具")
    parser.add_argument("--navidrome-db", default="/var/lib/navidrome/navidrome.db")
    parser.add_argument("--music-root", default="/path/to/music")
    parser.add_argument("--roster-json", default="./scraper/imas_roster.json")
    parser.add_argument("--batches", default="b1,b2,b3,b4,b5,b6", help="启用的严格正则批次（b1,b2,b3,b4,b5,b6）")
    parser.add_argument("--apply", action="store_true", help="实际无损写入（默认仅 dry-run）")
    parser.add_argument("--dry-run", action="store_true", help="仅预览统计与报告（默认）")
    parser.add_argument("--backup-log", default="./data/artist_rollback.jsonl")
    parser.add_argument("--rollback", help="从 JSONL 日志一键回滚")
    parser.add_argument("--unmatched-report", default="", help="导出未被严格正则命中的演唱曲清单 JSON")
    parser.add_argument("--plan-json", default="", help="导出拟写入计划 JSON（供复核及 --apply-plan 直接执行）")
    parser.add_argument("--apply-plan", default="", help="直接从已生成的 plan JSON 执行无损写入（跳过重复扫描）")
    args = parser.parse_args()

    if args.rollback:
        ok, failed = rollback_from_log(Path(args.rollback))
        print(f"回滚完成：成功 {ok}，失败 {failed}")
        return 0 if failed == 0 else 1

    if args.apply_plan:
        plan_actions = json.loads(Path(args.apply_plan).read_text(encoding="utf-8"))
        print(f"加载已审核计划: {len(plan_actions)} 首，开始无损写入...", flush=True)
        ok, failed = apply_actions(plan_actions, Path(args.backup_log))
        print(f"写入完成：成功 {ok}，失败 {failed}；回滚日志已保存至 {args.backup_log}")
        return 0 if failed == 0 else 1

    ID3_cls, _, MP4_cls, _, _, _ = _import_mutagen()
    roster = Roster(Path(args.roster_json))
    enabled = {x.strip().lower() for x in args.batches.split(",") if x.strip()}
    music_root = Path(args.music_root)

    conn = sqlite3.connect(f"file:{args.navidrome_db}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        "SELECT id, suffix, title, album, artist, date, release_date, path FROM media_file WHERE missing = 0 OR missing IS NULL"
    ).fetchall()
    conn.close()

    actions: list[dict[str, Any]] = []
    unmatched_vocals: list[dict[str, Any]] = []
    stats = Counter()
    already_exact = 0

    total_rows = len(rows)
    for row_idx, r in enumerate(rows, start=1):
        if row_idx % 1000 == 0 or row_idx == total_rows:
            print(f"[扫描进度] {row_idx}/{total_rows}", flush=True)
        rel_path = r["path"]
        suffix = (r["suffix"] or Path(rel_path).suffix.lstrip(".")).lower()
        if suffix not in ("mp3", "m4a"):
            stats["skip:unsupported_format"] += 1
            continue
        title = r["title"] or ""
        album = r["album"] or ""
        track_date = (r["date"] or r["release_date"] or "").strip()

        # 先在内存中过滤非演唱轨，避免对 2,600+ 伴奏/广播剧/OST 文件做磁盘读取
        nv = is_non_vocal(title, album, rel_path, r["artist"] or "", roster.bgm_composers)
        if nv:
            stats[f"skip_non_vocal:{nv}"] += 1
            continue

        fp = music_root / rel_path
        if not fp.exists():
            stats["skip:missing_file"] += 1
            continue

        raw_artist, ex_artists, ex_performers = read_raw_tags(fp, suffix, ID3_cls, MP4_cls)
        nv_raw = is_non_vocal(title, album, rel_path, raw_artist, roster.bgm_composers)
        if nv_raw:
            stats[f"skip_non_vocal:{nv_raw}"] += 1
            continue

        raw_nfc = unicodedata.normalize("NFC", raw_artist).strip()
        matched = None
        if "b1" in enabled and not matched:
            matched = match_b1(raw_nfc, roster)
        if "b2" in enabled and not matched:
            matched = match_b2(raw_nfc, track_date, roster, title)
        if "b3" in enabled and not matched:
            matched = match_b3(raw_nfc, track_date, roster)
        if "b4" in enabled and not matched:
            matched = match_b4(raw_nfc, track_date, roster)
        if "b5" in enabled and not matched:
            matched = match_b5(raw_nfc, track_date, roster)
        artist_display_override = None
        if "b6" in enabled and not matched:
            m6 = match_b6(raw_nfc, title, album, track_date, roster)
            if m6:
                matched = (m6[0], m6[1], m6[2])
                artist_display_override = m6[3]

        if not matched:
            stats["unmatched_vocal"] += 1
            unmatched_vocals.append(
                {
                    "rel_path": rel_path,
                    "suffix": suffix,
                    "album": album,
                    "title": title,
                    "raw_artist": raw_nfc,
                    "date": track_date,
                }
            )
            continue

        rule, new_artists, new_performers = matched
        stats[rule] += 1

        # 幂等保护：若现有 ARTISTS 与 PERFORMER 已完全一致，跳过重复写入
        if ex_artists == new_artists and (not new_performers or ex_performers == new_performers):
            already_exact += 1
            continue

        actions.append(
            {
                "file_path": str(fp),
                "rel_path": rel_path,
                "suffix": suffix,
                "album": album,
                "title": title,
                "raw_artist": raw_nfc,
                "rule": rule,
                "artists": new_artists,
                "performers": new_performers,
                **({"artist_display": artist_display_override} if artist_display_override is not None else {}),
            }
        )

    matched_total = sum(v for k, v in stats.items() if k.startswith(("b1:", "b2:", "b3:", "b4:", "b5:", "b6:")))
    non_vocal_total = sum(v for k, v in stats.items() if k.startswith("skip_non_vocal:"))
    unmatched_total = stats["unmatched_vocal"]

    print(f"启用批次: {sorted(enabled)}")
    print(f"总扫描曲目: {len(rows)}（跳过非演唱轨: {non_vocal_total}，目标演唱曲: {matched_total + unmatched_total}）")
    print(f"严格正则命中: {matched_total} 首（需写入: {len(actions)}，已幂等跳过: {already_exact}）；剩余未命中待复核: {unmatched_total} 首")
    print("按规则细分:")
    for k, v in sorted(stats.items()):
        if not k.startswith("skip_non_vocal:") and k != "unmatched_vocal":
            print(f"  - {k:26s}: {v}")

    if args.unmatched_report:
        up = Path(args.unmatched_report)
        up.parent.mkdir(parents=True, exist_ok=True)
        up.write_text(json.dumps(unmatched_vocals, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"未命中待复核清单已写入: {up} ({len(unmatched_vocals)} 首)")

    if args.plan_json:
        pp = Path(args.plan_json)
        pp.parent.mkdir(parents=True, exist_ok=True)
        pp.write_text(json.dumps(actions, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"拟写入计划已保存至: {pp} ({len(actions)} 首)")

    if args.apply and not args.dry_run:
        ok, failed = apply_actions(actions, Path(args.backup_log))
        print(f"写入完成：成功 {ok}，失败 {failed}；回滚日志已保存至 {args.backup_log}")
        return 0 if failed == 0 else 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
