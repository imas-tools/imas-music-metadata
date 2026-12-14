#!/usr/bin/env python3
"""Sync `data/series_order.csv` from the 7 official IM@S discography sites.

Only records series ordering per (brand, media_type) — never modifies `releases.csv`
or per-release ordering inside a series.
"""
from __future__ import annotations

import csv
import html as htmlmod
import json
import re
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
BRANDS_DIR = DATA_DIR / "brands"
OUT_FILE = DATA_DIR / "series_order.csv"

BRANDS = [
    "765pro",
    "dearly_stars",
    "cinderella_girls",
    "million_live",
    "sidem",
    "shiny_colors",
    "gakuen",
    "va_liv",
    "cross_brand",
]
MEDIA_TYPES = ("CD", "Digital", "Blu-ray", "DVD", "Other")
CATCH_ALL_SERIES = {"SPECIAL / OTHER", "OTHER"}
CAT_RE = re.compile(r"\b([A-Z]{2,5}-\d{3,6})\b", re.I)


def fetch(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36"
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8", errors="replace")


def norm_url(url: str) -> str:
    if not url:
        return ""
    u = url.strip().split("#")[0].split("?")[0]
    p = urlparse(u)
    host = p.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    path = re.sub(r"/+", "/", p.path).rstrip("/")
    return f"{host}{path}".lower()


def extract_cats(text: str) -> list[str]:
    return [m.upper() for m in CAT_RE.findall(text or "")]


def extract_hrefs(html: str, base_url: str) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in re.findall(r'href=["\']([^"\']+)["\']', html, re.I):
        raw = htmlmod.unescape(raw).strip()
        if not raw or raw.startswith("#") or raw.startswith("javascript:"):
            continue
        full = urljoin(base_url, raw)
        n = norm_url(full)
        if n and n not in seen:
            seen.add(n)
            out.append(full)
    return out


def fetch_official_sequences() -> dict[str, list[str]]:
    col_html = fetch("https://columbia.jp/idolmaster/")
    m = re.search(r'id=["\']discography["\'].*', col_html, re.S | re.I)
    col_sub = m.group(0) if m else col_html
    col_links = [
        u for u in extract_hrefs(col_sub, "https://columbia.jp/idolmaster/")
        if "columbia.jp/idolmaster/" in u.lower()
    ]
    col_top = [
        u for u in extract_hrefs(col_html[: m.start()] if m else "", "https://columbia.jp/idolmaster/")
        if "columbia.jp/idolmaster/" in u.lower()
    ]
    col_all = col_links + col_top

    cg_html = fetch("https://cinderellagirls.idolmaster-official.jp/discography/")
    cg_links = [
        u for u in extract_hrefs(cg_html, "https://cinderellagirls.idolmaster-official.jp/discography/")
        if "cinderellagirls.idolmaster-official.jp/discography/" in u.lower()
        and not u.rstrip("/").endswith("/discography")
        and "/feed" not in u.lower()
    ]

    ml_js = fetch("https://lantis.jp/imas/js/discography.js")
    ml_links = extract_hrefs(ml_js, "https://lantis.jp/imas/")

    sidem_js = fetch("https://www.lantis.jp/sidem/js/discography.js")
    sidem_links = extract_hrefs(sidem_js, "https://www.lantis.jp/sidem/")

    sc_html = fetch("https://shinycolors.lantis.jp/discography/")
    sc_links = [
        u for u in extract_hrefs(sc_html, "https://shinycolors.lantis.jp/discography/")
        if "shinycolors.lantis.jp/" in u.lower()
        and any(seg in u.lower() for seg in ("/discography/", "/releaseinfo/", "/release-item/"))
    ]

    gk_html = fetch("https://gakuen-label.idolmaster-official.jp/discography")
    gk_links = [
        u for u in extract_hrefs(gk_html, "https://gakuen-label.idolmaster-official.jp/discography")
        if "gakuen-label.idolmaster-official.jp/discography/" in u.lower()
        and not u.lower().endswith((".svg", ".png", ".jpg", ".css", ".js"))
    ]

    vl_data = json.loads(fetch("https://idolmaster-official.jp/cdn/mcms/va-liv/discography/discography.json"))
    vl_items: list[dict] = []
    if isinstance(vl_data, dict):
        for _, entries in sorted(vl_data.items(), reverse=True):
            if isinstance(entries, list):
                vl_items.extend(x for x in entries if isinstance(x, dict))
    elif isinstance(vl_data, list):
        vl_items = [x for x in vl_data if isinstance(x, dict)]
    vl_tokens: list[str] = []
    for item in vl_items:
        if item.get("url"):
            vl_tokens.append(str(item["url"]))
        if item.get("id"):
            vl_tokens.append(f"valiv-{item['id']}")
            vl_tokens.append(f"https://idolmaster-official.jp/va-liv/discography#{item['id']}")

    return {
        "765pro": col_all,
        "dearly_stars": col_all,
        "cross_brand": col_all,
        "cinderella_girls": col_all + cg_links,
        "million_live": ml_links,
        "sidem": sidem_links,
        "shiny_colors": sc_links,
        "gakuen": gk_links,
        "va_liv": vl_tokens,
    }


def build_rank_lookup(tokens: list[str]) -> tuple[dict[str, int], dict[str, int], dict[str, int]]:
    by_url: dict[str, int] = {}
    by_cat: dict[str, int] = {}
    by_raw: dict[str, int] = {}
    for idx, tok in enumerate(tokens, start=1):
        n = norm_url(tok)
        if n and n not in by_url:
            by_url[n] = idx
        low = tok.strip().lower()
        if low and low not in by_raw:
            by_raw[low] = idx
        for cat in extract_cats(tok):
            if cat not in by_cat:
                by_cat[cat] = idx
    return by_url, by_cat, by_raw


def match_row_rank(
    row: dict[str, str],
    by_url: dict[str, int],
    by_cat: dict[str, int],
    by_raw: dict[str, int],
) -> int | None:
    urls = [row.get("url", "")] + [u.strip() for u in (row.get("alternate_urls") or "").split(" | ") if u.strip()]
    best: int | None = None
    for u in urls:
        n = norm_url(u)
        if n in by_url:
            r = by_url[n]
            best = r if best is None else min(best, r)
        low = u.strip().lower()
        if low in by_raw:
            r = by_raw[low]
            best = r if best is None else min(best, r)
    if best is not None:
        return best
    slug_low = (row.get("slug") or "").strip().lower()
    if slug_low in by_raw:
        return by_raw[slug_low]
    for cat in extract_cats(row.get("catalog_numbers", "")) + extract_cats(row.get("slug", "")):
        if cat in by_cat:
            r = by_cat[cat]
            best = r if best is None else min(best, r)
    return best


def main() -> None:
    seqs = fetch_official_sequences()
    out_rows: list[dict[str, str]] = []

    for brand in BRANDS:
        with (BRANDS_DIR / brand / "releases.csv").open("r", encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        by_url, by_cat, by_raw = build_rank_lookup(seqs.get(brand, []))

        by_media_series: dict[str, dict[str, tuple[int, int, str]]] = {mt: {} for mt in MEDIA_TYPES}
        for row in rows:
            mt = row.get("media_type") or "Other"
            series = row.get("series") or "未分类"
            rank = match_row_rank(row, by_url, by_cat, by_raw)
            rank_val = rank if rank is not None else 10**9
            is_catch_all = 1 if series in CATCH_ALL_SERIES else 0
            cand = (is_catch_all, rank_val, row.get("release_date") or "9999-99-99")
            bucket = by_media_series.setdefault(mt, {})
            if series not in bucket or cand < bucket[series]:
                bucket[series] = cand

        for mt in MEDIA_TYPES:
            ordered_series = sorted(by_media_series.get(mt, {}).items(), key=lambda kv: (kv[1], kv[0]))
            for series, _ in ordered_series:
                out_rows.append({"brand": brand, "media_type": mt, "series": series})

    with OUT_FILE.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["brand", "media_type", "series"], lineterminator="\n")
        w.writeheader()
        w.writerows(out_rows)

    print(f"Wrote {len(out_rows)} series entries to {OUT_FILE}")


if __name__ == "__main__":
    main()
