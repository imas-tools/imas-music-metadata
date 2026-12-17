"""Validate the base catalog and its effective values after corrections."""
import csv
import re
import runpy
import sys
from collections import Counter
from pathlib import Path

schema = runpy.run_path(str(Path(__file__).with_name("export-csv-from-db.py")))
BRANDS, RELEASE, TRACK, RECENT, read_csv, merge = (
    schema[k] for k in ("BRANDS", "RELEASE", "TRACK", "RECENT", "read_csv", "merge")
)


def check_curated(row):
    for field in ("artists", "lyricists", "composers", "arrangers"):
        if not row.get(field) and row.get("curated_" + field):
            raise ValueError(f"Curated {field} without raw credit on {row['title']}")
    if not row["artists"] and row["curated_performers"]:
        raise ValueError(f"Performers without artists on {row['title']}")


def check_release(row, brand):
    check_curated(row)
    if row["brand"] not in BRANDS or row["brand"] != brand:
        raise ValueError(f"{row['slug']}: invalid brand {row['brand']}")
    if row["media_type"] not in ("CD", "Digital", "Blu-ray", "DVD", "Other"):
        raise ValueError(f"{row['slug']}: invalid media_type {row['media_type']}")


def validate(root):
    releases = {}
    seen = set()
    tracks = []
    counts = Counter()
    for folder in (root / "brands").iterdir():
        if folder.is_dir() and folder.name not in BRANDS:
            raise ValueError(f"Unknown brand directory {folder}")
    for brand in BRANDS:
        folder = root / "brands" / brand
        for row in read_csv(folder / "releases.csv", RELEASE):
            slug = row["slug"]
            if not slug.strip() or slug.lower() in seen:
                raise ValueError(f"{brand}: empty or duplicate slug {slug!r}")
            seen.add(slug.lower())
            check_release(row, brand)
            releases[slug] = row
        for row in read_csv(folder / "tracks.csv", TRACK):
            slug = row["release_slug"]
            if slug not in releases or releases[slug]["brand"] != brand:
                raise ValueError(f"{brand}: unknown track release {slug}")
            for key in ("disc", "track_number"):
                if row[key] and not re.fullmatch(r"[+-]?[0-9]+", row[key]):
                    raise ValueError(f"{slug}: invalid {key} {row[key]!r}")
            check_curated(row)
            tracks.append(row)

    for row in read_csv(root / "recent_changes.csv", RECENT):
        slug = row["release_slug"]
        if slug not in releases or row["brand"] != releases[slug]["brand"]:
            raise ValueError(f"Invalid recent release or brand for {slug}")

    series_order_path = root / "series_order.csv"
    if series_order_path.exists():
        seen_series = set()
        for row in read_csv(series_order_path, ["brand", "media_type", "series"]):
            if row["brand"] not in BRANDS:
                raise ValueError(f"series_order.csv: invalid brand {row['brand']!r}")
            if row["media_type"] not in ("CD", "Digital", "Blu-ray", "DVD", "Other"):
                raise ValueError(f"series_order.csv: invalid media_type {row['media_type']!r}")
            if not row["series"].strip():
                raise ValueError("series_order.csv: empty series name")
            key = (row["brand"], row["media_type"], row["series"])
            if key in seen_series:
                raise ValueError(f"series_order.csv: duplicate entry {key}")
            seen_series.add(key)

    enrichment_path = root / "enrichment" / "fujiwarahaji_tracks.csv"
    if enrichment_path.exists():
        enrichment_cols = [
            "release_slug", "disc", "track_number", "title",
            "artists", "performers", "lyricists", "composers", "arrangers",
            "fh_song_id", "fh_disc_id", "fetched_at",
        ]
        track_keys = {(t["release_slug"], t["disc"], t["track_number"], t["title"]) for t in tracks}
        seen_enrich = set()
        for row in read_csv(enrichment_path, enrichment_cols):
            key = (row["release_slug"], row["disc"], row["track_number"], row["title"])
            if key not in track_keys:
                raise ValueError(f"fujiwarahaji_tracks.csv: unknown track key {key}")
            if key in seen_enrich:
                raise ValueError(f"fujiwarahaji_tracks.csv: duplicate track key {key}")
            seen_enrich.add(key)

    agencies_path = root / "character_agencies.csv"
    if agencies_path.exists():
        valid_agencies = {"765pro", "346pro", "315pro", "283pro", "hatsuboshi", "876pro", "961pro"}
        seen_chars = set()
        for row in read_csv(agencies_path, ["character", "primary_agency", "other_agencies"]):
            ch = row["character"].strip()
            primary = row["primary_agency"].strip()
            others = [a.strip() for a in row["other_agencies"].split(" | ") if a.strip()] if row["other_agencies"].strip() else []
            if not ch or ch in seen_chars:
                raise ValueError(f"character_agencies.csv: empty or duplicate character {ch!r}")
            if primary not in valid_agencies:
                raise ValueError(f"character_agencies.csv: invalid primary_agency {primary!r} for {ch}")
            if len(set(others)) != len(others) or primary in others or any(a not in valid_agencies for a in others):
                raise ValueError(f"character_agencies.csv: invalid other_agencies {row['other_agencies']!r} for {ch}")
            seen_chars.add(ch)

    release_brands_path = root / "release_brands.csv"
    if release_brands_path.exists():
        valid_real_brands = set(BRANDS) - {"cross_brand"}
        seen_rb = set()
        for row in read_csv(release_brands_path, ["release_slug", "brands"]):
            slug = row["release_slug"].strip()
            blist = [b.strip() for b in row["brands"].split(" | ") if b.strip()]
            if not slug or slug not in releases or slug in seen_rb:
                raise ValueError(f"release_brands.csv: unknown or duplicate release_slug {slug!r}")
            if not blist or len(set(blist)) != len(blist) or any(b not in valid_real_brands for b in blist):
                raise ValueError(f"release_brands.csv: invalid brands {row['brands']!r} for {slug}")
            seen_rb.add(slug)

    folder = root / "overrides"
    for path in folder.glob("*.csv"):
        if path.name not in ("releases_overrides.csv", "tracks_overrides.csv", "song_groups.csv"):
            raise ValueError(f"Unknown override file {path}")
    song_groups_path = folder / "song_groups.csv"
    if song_groups_path.exists():
        track_ref_counts = Counter(
            (t["release_slug"], t["disc"], t["track_number"], t["title"]) for t in tracks
        )
        seen_groups = set()
        for row in read_csv(
            song_groups_path,
            ["release_slug", "disc", "track_number", "title", "song_group", "canonical_title"],
        ):
            key = (row["release_slug"], row["disc"], row["track_number"], row["title"])
            matches = track_ref_counts.get(key, 0)
            if matches == 0:
                raise ValueError(f"song_groups.csv: unknown track key {key}")
            if matches > 1:
                raise ValueError(f"song_groups.csv: ambiguous track key {key} ({matches} matches)")
            if key in seen_groups:
                raise ValueError(f"song_groups.csv: duplicate track key {key}")
            if not row["song_group"].strip():
                raise ValueError(f"song_groups.csv: empty song_group for {key}")
            seen_groups.add(key)
    merge(folder / "releases_overrides.csv", RELEASE, releases.values(), 1)
    merge(folder / "tracks_overrides.csv", TRACK, tracks, 3)
    for row in releases.values():
        check_release(row, row["brand"])
    for track in tracks:
        check_curated(track)
        counts[releases[track["release_slug"]]["brand"]] += 1
    totals = Counter(row["brand"] for row in releases.values())
    for brand in BRANDS:
        print(f"{brand:18} {totals[brand]:4} releases {counts[brand]:5} tracks")
    print(f"Total              {len(releases):4} releases {len(tracks):5} tracks")


if __name__ == "__main__":
    try:
        validate(Path("data"))
    except (ValueError, csv.Error, OSError) as error:
        sys.exit(f"CSV error: {error}")
