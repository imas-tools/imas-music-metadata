#!/usr/bin/env python3
"""Polite, cached fetcher & alignment tool for アイマス楽曲DB ふじわらはじめ API v4.

License of upstream data: CC BY-NC 4.0 (https://fujiwarahaji.me / https://api.fujiwarahaji.me/doc).
Never overwrites official CSVs; writes separate traceable enrichment CSV to
data/enrichment/fujiwarahaji_tracks.csv when --write is passed.
"""

from __future__ import annotations

import argparse
import csv
import html
import http.client
import json
import re
import socket
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
sys.path.insert(0, str(ROOT))

from scraper.artist_tagger import MAX_EXPANDED_ARTISTS, Roster, dedup_preserve  # noqa: E402
from scraper.credits_tagger import clean_credit_list  # noqa: E402

API_BASE = "https://api.fujiwarahaji.me/v4"
USER_AGENT = "imas-music-metadata/0.1 (+https://github.com/imas-tools/imas-music-metadata)"
SEP = " | "
ENRICHMENT_OUT = DATA / "enrichment" / "fujiwarahaji_tracks.csv"
ENRICHMENT_FIELDS = [
    "release_slug",
    "disc",
    "track_number",
    "title",
    "artists",
    "performers",
    "lyricists",
    "composers",
    "arrangers",
    "fh_song_id",
    "fh_disc_id",
    "fetched_at",
]

BRANDS = [
    "765pro", "dearly_stars", "cinderella_girls", "million_live",
    "sidem", "shiny_colors", "gakuen", "va_liv", "cross_brand",
]
BRAND_TO_FH_MUSIC_TYPES: dict[str, set[str]] = {
    "765pro": {"as", "cover", "remix", "joint"},
    "dearly_stars": {"876", "as", "cover", "remix"},
    "cinderella_girls": {"cg", "cover", "remix", "joint"},
    "million_live": {"ml", "as", "cover", "remix", "joint"},
    "sidem": {"sidem", "cover", "remix", "joint"},
    "shiny_colors": {"sc", "cover", "remix", "joint"},
    "gakuen": {"gakuen", "cover", "remix", "joint"},
    "va_liv": {"876", "cover", "remix", "joint"},
    "cross_brand": {"joint", "as", "cg", "ml", "sidem", "sc", "gakuen", "876"},
}
PRIMARY_FH_TYPE: dict[str, str] = {
    "765pro": "as",
    "dearly_stars": "876",
    "cinderella_girls": "cg",
    "million_live": "ml",
    "sidem": "sidem",
    "shiny_colors": "sc",
    "gakuen": "gakuen",
    "va_liv": "876",
    "cross_brand": "joint",
}
RECAST_CHARACTERS = {"萩原雪歩", "九十九一希", "三峰結華", "姫野かのん"}

OFFVOCAL_RE = re.compile(
    r"off\s*vocal|オリジナル[・\s]*カラオケ|カラオケ|karaoke|instrumental|\binst\.?\b", re.I
)
DRAMA_RE = re.compile(
    r"ドラマ|\bdrama\b|番外編|プロローグ|エピローグ|トーク|\btalk\b|ミニドラマ|オーディオドラマ|"
    r"ご挨拶|ボーナス[・\s]*ドラマ|連続ラジオ小説|ラジオ小説|music\s*video|making\s*of|特典映像|"
    r"^ボーナス[・\s]*トラック\d*$",
    re.I,
)
REMIX_RE = re.compile(
    r"(?<!solo\s)(?<!ソロ)(?<!ソロ・)(?:remix|リミックス)|arrange|アレンジ|8-?bit|piano\s*ver|acoustic|re-?mix|リアレンジ",
    re.I,
)
SOLO_TITLE_RE = re.compile(
    r"[\[\(（【]\s*(?P<who>[^\]\)）】]{1,20}?)\s*(?:solo|ソロ)\s*(?:ver\.?|バージョン|リミックス)?\s*[\]\)）】]",
    re.I,
)
SIDEM_PREFIX_QUOTE_RE = re.compile(r"^[^「]+?[\(（]\s*CV\.?[^)）]+[\)）]\s*「([^」]+)」$", re.I)
SIDEM_SLASH_CV_RE = re.compile(r"^(.+?)\s*[/／]\s*[^/／]+?[\(（]\s*CV\.?[^)）]+[\)）]\s*$", re.I)
TRAIL_UTA_RE = re.compile(r"\s*歌[:：].*$")
TRAIL_SOLO_REMIX_RE = re.compile(r"(?:\s+|[〜~]\s*)[^〜~()（）\[\]]{1,25}?ソロ[・\s]*リミックス\s*[〜~]?\s*$")
TRAIL_DASH_VER_RE = re.compile(
    r"\s*[-－〜~]\s*[^-－〜~]{1,40}?(?:MIX|バージョン|ver\.?|version|colors)\s*[-－〜~]\s*$",
    re.I,
)
TRAIL_BARE_VER_RE = re.compile(
    r"(?:\s+|(?<=[)）]))[^()（）\[\]]{1,30}?\s*(?:solo\s*ver\.?|ver\.?|バージョン)\s*$",
    re.I,
)
TRAIL_BRACKET_CAST_RE = re.compile(r"\s*\[[^\[\]]+\]\s*$")
TRAIL_SLASH_GROUP_RE = re.compile(r"\s*[/／]\s*THE\s+IDOLM@STER\b.*$", re.I)
VER_QUAL_RE = re.compile(
    r"[\[\(（【]\s*(?P<who>[^\]\)）】]{1,35}?)\s*(?:ver\.?|バージョン)\s*[\]\)）】]",
    re.I,
)
GEN_SUFFIX_RE = re.compile(r"\s*[(（]\s*(?:初代|\d+代目)\s*[)）]$")
COUNT_SUFFIX_RE = re.compile(r"\s*[(（]\s*\d+人(?:[・･/][^()（）]+)?\s*[)）]$")
BGM_TITLE_RE = re.compile(r"\(BGM|\bBGM\b|BGM\s*Version", re.I)
OST_ALBUM_RE = re.compile(
    r"soundtrack|\bost\b|\bbgm\b|サントラ|piano\s*collection|orchestra|non-stop\s*mix|8-?bit",
    re.I,
)
BONUS_TAG_RE = re.compile(r"\s*[\[\(（【]\s*bonus\s*track\s*[\]\)）】]\s*|\s*※\s*bonus\s*track\s*", re.I)
MASTER_VER_RE = re.compile(r"[\(\[（【]?\s*(?:M@STER|Starlight\s*Master)\s*VERSION\s*[\)\]）】]?", re.I)
COLORS_VER_RE = re.compile(r"\s*[-－〜~]\s*\d+\s*colors\s*[-－〜~]\s*$", re.I)
VERSION_SUFFIX_RE = re.compile(
    r"\s*[\[\(（【][^\]\)）】]*(?:solo|ソロ|game|ゲーム|short|ショート|remix|リミックス|"
    r"live|ライブ|off\s*vocal|カラオケ|karaoke|inst|instrumental|20\d\d|ver\.?|バージョン|"
    r"size|edit|version|オリジナル)[^\]\)）】]*[\]\)）】]\s*$",
    re.I,
)
TRAIL_CREDITS_RE = re.compile(r"\s+(?:作詞|作曲|編曲)[\s:：].*$")
ALBUM_WORK_PREFIX_RE = re.compile(
    r"^(?:(?:TVアニメ|アニメ|GAME|ゲーム|劇場版|アプリ|ラジオ|Webアニメ)\s*)?『[^』]{3,60}』\s*",
    re.I,
)
PUNCT_RE = re.compile(
    r"[\s\u3000・･!！?？「」『』【】()（）\[\]～〜~ー\-_.,:：/／&＆\"'☆♡♪★◎●○◆◇■□※]+"
)
VOL_EXCLUDE_RE = re.compile(r"\b(?:20\d{2}|765|876|961|315|283|149|346)\b")
VOL_NUM_RE = re.compile(r"(?:vol\.?\s*|no\.?\s*|#|\b)(\d{1,3})\b", re.I)


def norm_text(text: str) -> str:
    s = unicodedata.normalize("NFKC", text or "").lower()
    s = BONUS_TAG_RE.sub("", s)
    s = s.replace("俠", "侠").replace("髙", "高").replace("﨑", "崎").replace("邊", "辺").replace("邉", "辺")
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return PUNCT_RE.sub("", s)


def strip_song_variants(title: str) -> str:
    s = unicodedata.normalize("NFKC", title or "").strip()
    m_q = SIDEM_PREFIX_QUOTE_RE.match(s)
    if m_q:
        s = m_q.group(1).strip()
    m_s = SIDEM_SLASH_CV_RE.match(s)
    if m_s:
        s = m_s.group(1).strip()
    s = BONUS_TAG_RE.sub("", s)
    s = TRAIL_CREDITS_RE.sub("", s)
    s = TRAIL_UTA_RE.sub("", s)
    s = TRAIL_SLASH_GROUP_RE.sub("", s)
    for _ in range(4):
        prev = s
        s = TRAIL_SOLO_REMIX_RE.sub("", s).strip()
        s = TRAIL_DASH_VER_RE.sub("", s).strip()
        s = TRAIL_BARE_VER_RE.sub("", s).strip()
        s = VERSION_SUFFIX_RE.sub("", s).strip()
        s = COLORS_VER_RE.sub("", s).strip()
        s = MASTER_VER_RE.sub("", s).strip()
        s = TRAIL_BRACKET_CAST_RE.sub("", s).strip()
        if s == prev:
            break
    return s.strip()


def norm_song_base(title: str) -> str:
    return norm_text(strip_song_variants(title))


def norm_disc_core(title: str) -> str:
    s = unicodedata.normalize("NFKC", title or "").strip()
    s = ALBUM_WORK_PREFIX_RE.sub("", s)
    s = re.sub(r"^the\s+idolm@ster\s+", "", s, flags=re.I)
    s = re.sub(r"^(?:cinderella\s+girls|million\s+live!?|shiny\s+colors|sidem)\s+", "", s, flags=re.I)
    s = re.sub(r"^アイドルマスター\s*(?:シンデレラガールズ|ミリオンライブ!|シャイニーカラーズ|SideM)?\s*", "", s)
    return norm_text(s)


def extract_vol_nums(title: str) -> set[str]:
    cleaned = VOL_EXCLUDE_RE.sub(" ", unicodedata.normalize("NFKC", title or ""))
    return {str(int(m.group(1))) for m in VOL_NUM_RE.finditer(cleaned)}


def canon_fh_role(raw_name: str, roster: Roster) -> str:
    cleaned = GEN_SUFFIX_RE.sub("", unicodedata.normalize("NFC", (raw_name or "").strip())).strip()
    return roster.canon_role(cleaned)


def canon_fh_unit(raw_name: str, roster: Roster) -> str:
    cleaned = COUNT_SUFFIX_RE.sub("", unicodedata.normalize("NFC", (raw_name or "").strip())).strip()
    return roster.canon_unit(cleaned) or roster.large_groups.get(cleaned, cleaned)


class PoliteClient:
    def __init__(self, cache_dir: Path, delay: float = 1.0, max_retries: int = 4):
        self.cache_dir = cache_dir
        self.delay = delay
        self.max_retries = max_retries
        self.last_fetch = 0.0
        self.net_requests = 0
        self.cache_hits = 0
        self.error_count = 0
        (cache_dir / "music").mkdir(parents=True, exist_ok=True)
        (cache_dir / "disc").mkdir(parents=True, exist_ok=True)

    def get_json(self, url: str, cache_path: Path, force: bool = False):
        if not force and cache_path.exists():
            self.cache_hits += 1
            return json.loads(cache_path.read_text("utf-8"))
        for attempt in range(1, self.max_retries + 1):
            wait = self.delay - (time.monotonic() - self.last_fetch)
            if self.last_fetch > 0 and wait > 0:
                time.sleep(wait)
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
            try:
                self.last_fetch = time.monotonic()
                with urllib.request.urlopen(req, timeout=25) as resp:
                    raw = resp.read().decode("utf-8")
                self.net_requests += 1
                if self.net_requests % 100 == 0:
                    print(
                        f"  [progress] net={self.net_requests} cache={self.cache_hits} errs={self.error_count}",
                        flush=True,
                    )
                data = json.loads(raw)
                cache_path.write_text(json.dumps(data, ensure_ascii=False), "utf-8")
                return data
            except urllib.error.HTTPError as e:
                if e.code in (429, 502, 503, 504) and attempt < self.max_retries:
                    backoff = 10 * (2 ** (attempt - 1))
                    print(
                        f"  [HTTP {e.code}] {url} -> backoff {backoff}s (attempt {attempt})",
                        file=sys.stderr,
                        flush=True,
                    )
                    time.sleep(backoff)
                    continue
                self.error_count += 1
                print(f"  [SKIP HTTP {e.code}] {url}", file=sys.stderr, flush=True)
                err_obj = {"_error": e.code, "_url": url}
                if e.code in (400, 404, 500):
                    cache_path.write_text(json.dumps(err_obj, ensure_ascii=False), "utf-8")
                return err_obj
            except (urllib.error.URLError, TimeoutError, socket.timeout, http.client.HTTPException, OSError) as e:
                if attempt < self.max_retries:
                    backoff = 10 * attempt
                    print(f"  [NET ERR] {url}: {e} -> backoff {backoff}s", file=sys.stderr, flush=True)
                    time.sleep(backoff)
                    continue
                self.error_count += 1
                print(f"  [SKIP NET ERR] {url}: {e}", file=sys.stderr, flush=True)
                return {"_error": "net", "_url": url}

    def list_music(self) -> list[dict]:
        return self.get_json(f"{API_BASE}/list?type=music", self.cache_dir / "list_music.json")

    def list_disc(self) -> list[dict]:
        return self.get_json(f"{API_BASE}/list?type=disc", self.cache_dir / "list_disc.json")

    def get_music(self, song_id: int) -> dict:
        return self.get_json(f"{API_BASE}/music?id={song_id}", self.cache_dir / "music" / f"{song_id}.json")

    def get_disc(self, tax_id: int) -> dict:
        return self.get_json(f"{API_BASE}/tax?id={tax_id}", self.cache_dir / "disc" / f"{tax_id}.json")


def load_catalog():
    releases: dict[str, dict] = {}
    tracks_by_rel: dict[str, list[dict]] = defaultdict(list)
    for brand in BRANDS:
        with (DATA / "brands" / brand / "releases.csv").open(encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                releases[r["slug"]] = r
        with (DATA / "brands" / brand / "tracks.csv").open(encoding="utf-8", newline="") as f:
            for t in csv.DictReader(f):
                tracks_by_rel[t["release_slug"]].append(t)
    return releases, tracks_by_rel


def pick_song_candidate(
    title: str,
    brand: str,
    fh_by_norm: dict[str, list[dict]],
    disc_song_ids: set[int] | None = None,
) -> tuple[dict | None, str]:
    key = norm_song_base(title)
    if not key:
        return None, "short_or_empty_key"
    cands = fh_by_norm.get(key, [])
    if len(key) <= 1:
        primary = PRIMARY_FH_TYPE.get(brand)
        exact = [c for c in cands if c.get("music_type") == primary]
        return (exact[0], "single_char_exact_brand") if len(exact) == 1 else (None, "short_or_empty_key")
    if not cands:
        return None, "no_match"
    if len(cands) == 1:
        return cands[0], "unique_title"
    if disc_song_ids:
        in_disc = [c for c in cands if c.get("song_id") in disc_song_ids]
        if len(in_disc) == 1:
            return in_disc[0], "disc_disambiguated"
    primary = PRIMARY_FH_TYPE.get(brand)
    exact_brand = [c for c in cands if c.get("music_type") == primary]
    if len(exact_brand) == 1:
        return exact_brand[0], "brand_disambiguated"
    if not REMIX_RE.search(title):
        non_remix = [c for c in cands if c.get("music_type") != "remix"]
        if len(non_remix) == 1:
            return non_remix[0], "non_remix_disambiguated"
        allowed = BRAND_TO_FH_MUSIC_TYPES.get(brand, set()) - {"remix", "cover"}
        brand_non_remix = [c for c in non_remix if c.get("music_type") in allowed]
        if len(brand_non_remix) == 1:
            return brand_non_remix[0], "brand_non_remix_disambiguated"
    return None, f"ambiguous({len(cands)}:{','.join(c['music_type'] + ':' + str(c['song_id']) for c in cands[:4])})"


def match_disc_candidate(rel: dict, fh_discs_by_norm: dict[str, list[dict]]) -> tuple[dict | None, str]:
    key = norm_disc_core(rel["title"])
    if not key:
        return None, "empty_disc_key"
    cands = fh_discs_by_norm.get(key, [])
    if not cands:
        return None, "no_match"
    our_vols = extract_vol_nums(rel["title"])
    filtered = [d for d in cands if extract_vol_nums(d["name"]) == our_vols]
    if len(filtered) == 1:
        return filtered[0], "exact_norm_disc"
    if len(filtered) > 1:
        return None, f"ambiguous_disc({len(filtered)})"
    return None, "vol_mismatch"


def _fh_song_member_count(fh_song: dict) -> int:
    total = len(fh_song.get("member") or [])
    for u in fh_song.get("unit") or []:
        total += len(u.get("member") or [])
    return total


def choose_disc_song_entry(cands: list[dict], track_title: str, release_date: str, roster: Roster) -> dict | None:
    if len(cands) == 1:
        return cands[0]

    # 1. Explicit [角色 Solo Ver.]
    solo_m = SOLO_TITLE_RE.search(track_title)
    if solo_m:
        who = roster.canon_role(solo_m.group("who").strip())
        hits = [
            c for c in cands
            if any(canon_fh_role(m.get("name", ""), roster) == who for m in (c.get("member") or []))
        ]
        if len(hits) == 1:
            return hits[0]

    # 2. Explicit (组合名 Ver.) / (角色名 Ver.)
    ver_m = VER_QUAL_RE.search(track_title)
    if ver_m:
        who_raw = ver_m.group("who").strip()
        who_unit = norm_text(canon_fh_unit(who_raw, roster))
        who_role = roster.canon_role(who_raw)
        unit_hits = [
            c for c in cands
            if any(norm_text(canon_fh_unit(u.get("name", ""), roster)) == who_unit for u in (c.get("unit") or []))
        ]
        if len(unit_hits) == 1:
            return unit_hits[0]
        role_hits = [
            c for c in cands
            if any(canon_fh_role(m.get("name", ""), roster) == who_role for m in (c.get("member") or []))
        ]
        if len(role_hits) == 1:
            return role_hits[0]
        return None

    # 3. No version qualifier on track title: check if all candidates agree, or if exactly one is the group/orig entry
    extracted = [extract_fh_track_artists(c, track_title, release_date, roster) for c in cands]
    uniq = {(tuple(a), tuple(p)) for a, p, _ in extracted if a}
    if len(uniq) == 1:
        return cands[0]

    # If all other entries are single-member solos and exactly one is multi-member / orig, pick the group entry
    group_entries = [c for c in cands if _fh_song_member_count(c) > 1 or "orig" in (c.get("flag") or [])]
    if len(group_entries) == 1:
        return group_entries[0]

    return None


def extract_fh_track_artists(
    fh_song: dict, track_title: str, release_date: str, roster: Roster
) -> tuple[list[str], list[str], str]:
    """Convert fujiwarahaji disc song unit/member into our canonical artists & performers.

    For voice actors (performers), trust fujiwarahaji's per-disc `cv` FIRST so compilation
    albums with 1st-gen recordings (e.g. 萩原雪歩(初代) -> 落合祐里香) are never overwritten
    by coarse release-date cutoffs.
    """
    units = fh_song.get("unit") or []
    members = fh_song.get("member") or []
    if not units and not members:
        return [], [], "empty_in_fh"

    solo_m = SOLO_TITLE_RE.search(track_title)
    unit_names: list[str] = []
    member_entries: list[tuple[str, str]] = []  # (canon_role, fh_cv)

    def add_fh_member(raw_r: str, cv: str) -> None:
        cleaned_r = GEN_SUFFIX_RE.sub("", unicodedata.normalize("NFC", raw_r)).strip()
        if cleaned_r in ("双海亜美・真美", "双海亜美/真美", "双海亜美・双海真美"):
            member_entries.append(("双海亜美", cv))
            member_entries.append(("双海真美", cv))
        elif cleaned_r:
            member_entries.append((roster.canon_role(cleaned_r), cv))

    for u in units:
        uname = canon_fh_unit(u.get("name") or "", roster)
        if uname:
            unit_names.append(uname)
        for m in u.get("member") or []:
            raw_r = (m.get("name") or "").strip()
            cv = unicodedata.normalize("NFC", (m.get("cv") or "").strip())
            if raw_r:
                add_fh_member(raw_r, cv)

    for m in members:
        raw_r = (m.get("name") or "").strip()
        cv = unicodedata.normalize("NFC", (m.get("cv") or "").strip())
        if raw_r:
            add_fh_member(raw_r, cv)

    # Deduplicate members preserving order (keep first non-empty cv)
    seen_roles: dict[str, int] = {}
    uniq_members: list[tuple[str, str]] = []
    for canon_r, cv in member_entries:
        if canon_r not in seen_roles:
            seen_roles[canon_r] = len(uniq_members)
            uniq_members.append((canon_r, cv))
        elif cv and not uniq_members[seen_roles[canon_r]][1]:
            uniq_members[seen_roles[canon_r]] = (canon_r, cv)

    def resolve_va(role: str, fh_cv: str) -> str | None:
        # Trust fujiwarahaji's track-level cv FIRST (handles compilation recast recordings!)
        if fh_cv:
            return roster.canon_va(fh_cv)
        # Fallback to roster only when fujiwarahaji left cv empty
        return roster.resolve_va_for_role(role, release_date)

    # Solo track protection: never assign a full unit onto an explicit Solo Ver. track
    if solo_m:
        who = roster.canon_role(solo_m.group("who").strip())
        matched_solo = [pair for pair in uniq_members if pair[0] == who]
        if matched_solo:
            r, cv = matched_solo[0]
            return [r], roster.build_performers([(r, resolve_va(r, cv))]), "solo_filtered"
        return [], [], f"solo_mismatch({who})"

    # Large chorus protection (>15 members): keep only unit/group name without expanding
    if len(uniq_members) > MAX_EXPANDED_ARTISTS:
        if unit_names:
            return dedup_preserve(unit_names), [], "large_chorus_unit_only"
        return [], [], f"large_chorus_no_unit({len(uniq_members)})"

    artists = dedup_preserve([*unit_names, *(r for r, _ in uniq_members)])
    perf_pairs = [(r, resolve_va(r, cv)) for r, cv in uniq_members]
    performers = roster.build_performers(perf_pairs)
    return artists, performers, "ok"


EXPLICIT_VER_ROLES_RE = re.compile(
    r"[\[\(（【]\s*(?P<who>[^\]\)）】]{1,80}?)\s*(?:solo\s*)?(?:ver\.?|バージョン)\s*[\]\)）】]",
    re.I,
)
BARE_SOLO_ROLES_RE = re.compile(
    r"(?:\s+|(?<=[)）]))(?P<who>[^\s()（）\[\]]{2,16}?)\s*solo\s*ver\.?\s*$",
    re.I,
)


def extract_explicit_title_artists(
    track_title: str, release_date: str, roster: Roster
) -> tuple[list[str], list[str]]:
    """Extract canonical character artists/performers when track title explicitly names them,
    e.g. '初 [氷渡香名江 Solo ver.]' or 'Campus mode!![倉本千奈・篠澤 広 ver.]'.
    Returns non-empty only when every split token resolves to a known canonical role in roster.roles.
    """
    raw_who = ""
    for m in EXPLICIT_VER_ROLES_RE.finditer(track_title):
        raw_who = m.group("who").strip()
    if not raw_who:
        bm = BARE_SOLO_ROLES_RE.search(track_title)
        if bm:
            raw_who = bm.group("who").strip()
    if not raw_who:
        return [], []
    parts = [p.strip() for p in re.split(r"[・･/／、,]", raw_who) if p.strip()]
    if not parts:
        return [], []
    roles: list[str] = []
    for part in parts:
        canon = roster.canon_role(part)
        if canon not in roster.roles:
            return [], []
        roles.append(canon)
    roles = dedup_preserve(roles)
    perf_pairs = [(r, roster.resolve_va_for_role(r, release_date)) for r in roles]
    return roles, roster.build_performers(perf_pairs)


def main():
    parser = argparse.ArgumentParser(description="Sync & align metadata from fujiwarahaji.me API v4")
    parser.add_argument("--cache-dir", type=Path, default=ROOT / ".fujiwarahaji_cache")
    parser.add_argument("--delay", type=float, default=1.0, help="Seconds between network requests")
    parser.add_argument("--sample", action="store_true", help="Run balanced cross-brand small sample")
    parser.add_argument("--sample-songs-per-brand", type=int, default=3)
    parser.add_argument("--sample-discs-per-brand", type=int, default=2)
    parser.add_argument("--report", type=Path, default=None, help="Optional JSON report output path")
    parser.add_argument("--write", action="store_true", help="Write data/enrichment/fujiwarahaji_tracks.csv")
    args = parser.parse_args()

    roster = Roster(DATA / "imas_roster.json")
    client = PoliteClient(args.cache_dir, delay=args.delay)
    releases, tracks_by_rel = load_catalog()
    fetched_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    fh_music_list = client.list_music()
    fh_disc_list = client.list_disc()
    fh_by_norm: dict[str, list[dict]] = defaultdict(list)
    for item in fh_music_list:
        fh_by_norm[norm_song_base(item["name"])].append(item)
    fh_discs_by_norm: dict[str, list[dict]] = defaultdict(list)
    for item in fh_disc_list:
        fh_discs_by_norm[norm_disc_core(item["name"])].append(item)

    # Plan candidate songs (for missing credits) and discs (for missing track artists + recast audit)
    planned_songs: list[tuple[str, dict, dict, dict, str]] = []
    planned_discs: list[tuple[str, dict, dict, str]] = []
    skipped_songs: list[dict] = []

    songs_per_brand: dict[str, int] = defaultdict(int)
    seen_song_ids: set[int] = set()
    discs_per_brand: dict[str, int] = defaultdict(int)
    seen_disc_ids: set[int] = set()

    for slug, rel in releases.items():
        brand = rel["brand"]
        if rel["media_type"] not in ("CD", "Digital") or OST_ALBUM_RE.search(rel["title"]):
            continue
        rtracks = tracks_by_rel.get(slug, [])

        needs_artists = any(
            not t["curated_artists"] and not OFFVOCAL_RE.search(t["title"]) and not DRAMA_RE.search(t["title"])
            for t in rtracks
        )
        has_recast = any(
            any(rc in (t["curated_artists"] or "") for rc in RECAST_CHARACTERS)
            for t in rtracks
        )
        disc_stub, disc_reason = match_disc_candidate(rel, fh_discs_by_norm)
        disc_song_ids: set[int] | None = None
        if disc_stub:
            cached_disc_path = args.cache_dir / "disc" / f"{disc_stub['tax_id']}.json"
            if cached_disc_path.exists():
                cd = json.loads(cached_disc_path.read_text("utf-8"))
                if isinstance(cd, dict) and "_error" not in cd:
                    disc_song_ids = {s["song_id"] for s in (cd.get("song") or []) if s.get("song_id")}

        if (needs_artists or (not args.sample and has_recast)) and (
            not args.sample or discs_per_brand[brand] < args.sample_discs_per_brand
        ):
            if disc_stub and disc_stub["tax_id"] not in seen_disc_ids:
                seen_disc_ids.add(disc_stub["tax_id"])
                discs_per_brand[brand] += 1
                planned_discs.append((brand, rel, disc_stub, disc_reason))

        for t in rtracks:
            if DRAMA_RE.search(t["title"]) or BGM_TITLE_RE.search(t["title"]):
                continue
            is_off = bool(OFFVOCAL_RE.search(t["title"]))
            missing_cred = (
                (not is_off and not (t["curated_lyricists"] or t["lyricists"]))
                or not (t["curated_composers"] or t["composers"])
                or not (t["curated_arrangers"] or t["arrangers"])
            )
            need_song_artists = brand == "gakuen" and not is_off and not t["curated_artists"]
            if not missing_cred and not need_song_artists:
                continue
            cand, reason = pick_song_candidate(t["title"], brand, fh_by_norm, disc_song_ids)
            if not cand:
                if reason.startswith("ambiguous") and len(skipped_songs) < 100:
                    skipped_songs.append({"brand": brand, "slug": slug, "title": t["title"], "reason": reason})
                continue
            if args.sample:
                if cand["song_id"] in seen_song_ids or songs_per_brand[brand] >= args.sample_songs_per_brand:
                    continue
                songs_per_brand[brand] += 1
            seen_song_ids.add(cand["song_id"])
            planned_songs.append((brand, rel, t, cand, reason))

    print(
        f"Planned: {len(seen_song_ids)} unique songs ({len(planned_songs)} track hits), "
        f"{len(planned_discs)} discs | delay={args.delay}s",
        flush=True,
    )

    # Accumulate enrichment per track key (release_slug, disc, track_number, title)
    enrichment: dict[tuple[str, str, str, str], dict] = {}

    def get_row(rel_slug: str, disc: str, track_number: str, title: str) -> dict:
        key = (rel_slug, disc, track_number, title)
        if key not in enrichment:
            enrichment[key] = {
                "release_slug": rel_slug,
                "disc": disc,
                "track_number": track_number,
                "title": title,
                "artists": "",
                "performers": "",
                "lyricists": "",
                "composers": "",
                "arrangers": "",
                "fh_song_id": "",
                "fh_disc_id": "",
                "fetched_at": fetched_date,
            }
        return enrichment[key]

    songs_filled_tracks = 0
    songs_fh_empty = 0
    songs_http_err = 0
    song_details_by_key: dict[tuple[str, str, str, str], tuple[dict, dict, dict, dict]] = {}
    for brand, rel, t, stub, _match_reason in planned_songs:
        detail = client.get_music(stub["song_id"])
        if not detail or "_error" in detail:
            songs_http_err += 1
            continue
        is_off = bool(OFFVOCAL_RE.search(t["title"]))
        if brand == "gakuen" and not is_off and not t["curated_artists"]:
            song_details_by_key[(rel["slug"], t["disc"], t["track_number"], t["title"])] = (rel, t, stub, detail)
        is_remix = bool(REMIX_RE.search(t["title"]))
        raw_lyr = [html.unescape(x["name"]) for x in (detail.get("lyrics") or []) if x.get("name")]
        raw_comp = [html.unescape(x["name"]) for x in (detail.get("composer") or []) if x.get("name")]
        raw_arr = [html.unescape(x["name"]) for x in (detail.get("arrange") or []) if x.get("name")]
        if not (raw_lyr or raw_comp or raw_arr):
            songs_fh_empty += 1
            continue

        fill_lyr = [] if (is_off or t["curated_lyricists"] or t["lyricists"]) else clean_credit_list(raw_lyr)
        fill_comp = [] if (t["curated_composers"] or t["composers"]) else clean_credit_list(raw_comp)
        skip_arr_remix = is_remix and detail.get("music_type") != "remix"
        fill_arr = (
            []
            if (skip_arr_remix or t["curated_arrangers"] or t["arrangers"])
            else clean_credit_list(raw_arr)
        )
        if fill_lyr or fill_comp or fill_arr:
            songs_filled_tracks += 1
            row = get_row(rel["slug"], t["disc"], t["track_number"], t["title"])
            if fill_lyr:
                row["lyricists"] = SEP.join(fill_lyr)
            if fill_comp:
                row["composers"] = SEP.join(fill_comp)
            if fill_arr:
                row["arrangers"] = SEP.join(fill_arr)
            row["fh_song_id"] = str(stub["song_id"])

    discs_ok = 0
    discs_http_err = 0
    disc_tracks_filled = 0
    disc_tracks_skipped = 0
    recast_mismatches: list[dict] = []

    for brand, rel, stub, _match_reason in planned_discs:
        detail = client.get_disc(stub["tax_id"])
        if not detail or "_error" in detail:
            discs_http_err += 1
            continue
        discs_ok += 1
        fh_songs = detail.get("song") or []
        by_base: dict[str, list[dict]] = defaultdict(list)
        for s in fh_songs:
            by_base[norm_song_base(s.get("name", ""))].append(s)

        for t in tracks_by_rel.get(rel["slug"], []):
            if OFFVOCAL_RE.search(t["title"]) or DRAMA_RE.search(t["title"]) or BGM_TITLE_RE.search(t["title"]):
                continue
            key = norm_song_base(t["title"])
            cands = by_base.get(key, [])
            if not cands:
                if not t["curated_artists"]:
                    disc_tracks_skipped += 1
                continue
            chosen = choose_disc_song_entry(cands, t["title"], rel["release_date"], roster)
            if not chosen:
                if not t["curated_artists"]:
                    disc_tracks_skipped += 1
                continue

            artists, performers, _status = extract_fh_track_artists(chosen, t["title"], rel["release_date"], roster)
            if not artists:
                if not t["curated_artists"]:
                    disc_tracks_skipped += 1
                continue

            # Recast VA audit on tracks that ALREADY have curated_performers
            if t["curated_artists"] and t["curated_performers"]:
                existing_perfs = set(t["curated_performers"].split(SEP))
                fh_perfs = set(performers)
                for rc in RECAST_CHARACTERS:
                    ex_rc = sorted(p for p in existing_perfs if f"({rc})" in p)
                    fh_rc = sorted(p for p in fh_perfs if f"({rc})" in p)
                    if ex_rc and fh_rc and ex_rc != fh_rc:
                        recast_mismatches.append({
                            "brand": brand,
                            "release_slug": rel["slug"],
                            "release_title": rel["title"],
                            "release_date": rel["release_date"],
                            "disc": t["disc"],
                            "track_number": t["track_number"],
                            "track_title": t["title"],
                            "character": rc,
                            "our_performer": ex_rc,
                            "fh_performer": fh_rc,
                            "fh_disc_id": stub["tax_id"],
                        })
                continue

            if not t["curated_artists"]:
                disc_tracks_filled += 1
                row = get_row(rel["slug"], t["disc"], t["track_number"], t["title"])
                row["artists"] = SEP.join(artists)
                if performers:
                    row["performers"] = SEP.join(performers)
                row["fh_disc_id"] = str(stub["tax_id"])
                if not row["fh_song_id"] and chosen.get("song_id"):
                    row["fh_song_id"] = str(chosen["song_id"])

    # Song-level artist fallback for Gakuen Digital & un-disced releases (never overrides disc-level matches)
    song_artists_filled = 0
    for slug, rel in releases.items():
        if rel["brand"] != "gakuen" or rel["media_type"] not in ("CD", "Digital") or OST_ALBUM_RE.search(rel["title"]):
            continue
        for t in tracks_by_rel.get(slug, []):
            if t["curated_artists"] or OFFVOCAL_RE.search(t["title"]) or DRAMA_RE.search(t["title"]) or BGM_TITLE_RE.search(t["title"]):
                continue
            key = (slug, t["disc"], t["track_number"], t["title"])
            existing_row = enrichment.get(key)
            if existing_row and existing_row["artists"]:
                continue

            artists, performers = extract_explicit_title_artists(t["title"], rel["release_date"], roster)
            song_id_str = ""
            if not artists and key in song_details_by_key:
                _rel, _t, stub, detail = song_details_by_key[key]
                if not EXPLICIT_VER_ROLES_RE.search(t["title"]) and not REMIX_RE.search(t["title"]):
                    a, p, _st = extract_fh_track_artists(detail, t["title"], rel["release_date"], roster)
                    if a:
                        artists, performers = a, p
                        song_id_str = str(stub["song_id"])

            if artists:
                song_artists_filled += 1
                row = get_row(slug, t["disc"], t["track_number"], t["title"])
                row["artists"] = SEP.join(artists)
                if performers:
                    row["performers"] = SEP.join(performers)
                if song_id_str and not row["fh_song_id"]:
                    row["fh_song_id"] = song_id_str

    # Sort deterministically by brand order, release_slug, disc, track_number
    brand_rank = {b: i for i, b in enumerate(BRANDS)}
    rows_out = [
        r for r in enrichment.values()
        if any(r[k] for k in ("artists", "performers", "lyricists", "composers", "arrangers"))
    ]
    rows_out.sort(
        key=lambda r: (
            brand_rank.get(releases[r["release_slug"]]["brand"], 99),
            r["release_slug"],
            int(r["disc"] or 0),
            int(r["track_number"] or 0) if (r["track_number"] or "").isdigit() else 9999,
        )
    )

    summary = {
        "fetched_at": fetched_date,
        "net_requests": client.net_requests,
        "cache_hits": client.cache_hits,
        "http_errors": client.error_count,
        "planned_unique_songs": len(seen_song_ids),
        "planned_song_track_hits": len(planned_songs),
        "songs_filled_tracks": songs_filled_tracks,
        "songs_fh_empty": songs_fh_empty,
        "songs_http_err": songs_http_err,
        "planned_discs": len(planned_discs),
        "discs_ok": discs_ok,
        "discs_http_err": discs_http_err,
        "disc_tracks_filled": disc_tracks_filled,
        "disc_tracks_skipped": disc_tracks_skipped,
        "total_enriched_track_rows": len(rows_out),
        "recast_va_mismatches": len(recast_mismatches),
    }
    print("\n=== SUMMARY ===", flush=True)
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)

    if args.write:
        ENRICHMENT_OUT.parent.mkdir(parents=True, exist_ok=True)
        with ENRICHMENT_OUT.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=ENRICHMENT_FIELDS, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows_out)
        print(f"Wrote {len(rows_out)} rows to {ENRICHMENT_OUT}", flush=True)

    if args.report:
        args.report.write_text(
            json.dumps(
                {
                    "summary": summary,
                    "recast_mismatches": recast_mismatches,
                    "ambiguous_songs": skipped_songs,
                },
                ensure_ascii=False,
                indent=2,
            ),
            "utf-8",
        )
        print(f"Saved report to {args.report}", flush=True)


if __name__ == "__main__":
    main()
