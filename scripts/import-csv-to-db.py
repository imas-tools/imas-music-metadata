#!/usr/bin/env python3
"""Import catalog CSVs into a SQLite database via safe in-place UPSERT.

Used in two places:
  1. Upstream (`imas-music-metadata/scripts/sync-catalog.py`): seed a temporary
     SQLite snapshot from `data/brands/` (`--no-apply-overrides`) before running
     `imas_discography_aggregator.py`, preserving `slug`, `first_seen_at`,
     `content_updated_at`, and `release_changes`.
  2. Downstream (`music-upload-service`): consume upstream CSVs (`--apply-overrides
     --record-sync-run`) into `./data/catalog.db` while strictly preserving existing
     `releases.id` and `release_bindings`.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import runpy
import sqlite3
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = runpy.run_path(str(Path(__file__).with_name("export-csv-from-db.py")))
BRANDS = SCHEMA["BRANDS"]
RELEASE = SCHEMA["RELEASE"]
TRACK = SCHEMA["TRACK"]
RECENT = SCHEMA["RECENT"]
read_csv = SCHEMA["read_csv"]
merge = SCHEMA["merge"]
series_name = SCHEMA["series_name"]


def split_pipe_list(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return []
    return [part.strip() for part in raw.split(" | ") if part.strip()]


def parse_int_or_none(raw: str | None) -> int | None:
    if raw is None or not str(raw).strip():
        return None
    return int(str(raw).strip())


def compute_content_hash(
    title: str,
    media_type: str,
    catalog_numbers: list[str],
    release_date: str,
    cover_image_url: str,
    tracks: list[tuple[int, int | None, str]],
) -> str:
    """Must stay bit-identical to `imas_discography_aggregator.release_content_hash`."""
    payload = {
        "title": title,
        "media_type": media_type,
        "catalog_numbers": sorted(catalog_numbers),
        "release_date": release_date,
        "cover_image_url": cover_image_url,
        "tracks": tracks,
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:24]


def init_sqlite_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        PRAGMA journal_mode=WAL;
        PRAGMA foreign_keys=ON;
        PRAGMA busy_timeout=5000;

        CREATE TABLE IF NOT EXISTS releases (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            slug TEXT NOT NULL UNIQUE,
            canonical_key TEXT NOT NULL UNIQUE,
            brand TEXT NOT NULL,
            label TEXT NOT NULL,
            source TEXT NOT NULL,
            url TEXT NOT NULL,
            title TEXT NOT NULL,
            series TEXT,
            media_type TEXT NOT NULL,
            catalog_numbers TEXT NOT NULL,
            release_date TEXT,
            release_date_raw TEXT,
            price_jpy INTEGER,
            artists TEXT NOT NULL,
            cover_image_url TEXT,
            alternate_urls TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            first_seen_at TEXT NOT NULL,
            content_updated_at TEXT NOT NULL,
            fetched_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tracks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            release_id INTEGER NOT NULL,
            disc INTEGER NOT NULL,
            track_number INTEGER,
            title TEXT NOT NULL,
            artists TEXT NOT NULL,
            lyricists TEXT NOT NULL,
            composers TEXT NOT NULL,
            arrangers TEXT NOT NULL,
            FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS release_changes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            release_id INTEGER NOT NULL,
            change_type TEXT NOT NULL,
            summary TEXT NOT NULL,
            detected_at TEXT NOT NULL,
            FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS release_bindings (
            release_id INTEGER PRIMARY KEY,
            navidrome_album_id TEXT,
            upload_folder TEXT,
            status TEXT NOT NULL DEFAULT 'uploaded',
            note TEXT,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS sync_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            started_at TEXT NOT NULL,
            finished_at TEXT NOT NULL,
            total_releases INTEGER NOT NULL,
            total_tracks INTEGER NOT NULL,
            added_count INTEGER NOT NULL,
            updated_count INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_releases_brand ON releases(brand);
        CREATE INDEX IF NOT EXISTS idx_releases_date ON releases(release_date);
        CREATE INDEX IF NOT EXISTS idx_releases_updated ON releases(content_updated_at);
        CREATE INDEX IF NOT EXISTS idx_tracks_release ON tracks(release_id);
        CREATE INDEX IF NOT EXISTS idx_changes_detected ON release_changes(detected_at);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_releases_slug_nocase ON releases(slug COLLATE NOCASE);
        """
    )


def load_catalog_csvs(
    data_dir: Path, apply_overrides: bool
) -> tuple[list[dict[str, str]], dict[str, list[dict[str, str]]], list[dict[str, str]]]:
    releases: list[dict[str, str]] = []
    tracks: list[dict[str, str]] = []
    for brand in BRANDS:
        folder = data_dir / "brands" / brand
        releases.extend(read_csv(folder / "releases.csv", RELEASE))
        tracks.extend(read_csv(folder / "tracks.csv", TRACK))

    if apply_overrides:
        rel_override = data_dir / "overrides" / "releases_overrides.csv"
        if rel_override.exists():
            before_dates = {r["slug"]: r["release_date"] for r in releases}
            merge(rel_override, RELEASE, releases, 1)
            for row in releases:
                if row["release_date"] != before_dates.get(row["slug"]) and row["series"].endswith("(配信)"):
                    row["series"] = series_name(row)
        trk_override = data_dir / "overrides" / "tracks_overrides.csv"
        if trk_override.exists():
            merge(trk_override, TRACK, tracks, 3)

    tracks_by_slug: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in tracks:
        tracks_by_slug[row["release_slug"]].append(row)

    recent_path = data_dir / "recent_changes.csv"
    recent = list(read_csv(recent_path, RECENT)) if recent_path.exists() else []
    return releases, tracks_by_slug, recent


def normalize_track_rows(raw_tracks: list[dict[str, str]]) -> list[tuple[int, int | None, str, str, str, str, str]]:
    out: list[tuple[int, int | None, str, str, str, str, str]] = []
    for row in raw_tracks:
        disc = parse_int_or_none(row.get("disc")) or 1
        number = parse_int_or_none(row.get("track_number"))
        out.append(
            (
                disc,
                number,
                row.get("title") or "",
                json.dumps(split_pipe_list(row.get("artists")), ensure_ascii=False),
                json.dumps(split_pipe_list(row.get("lyricists")), ensure_ascii=False),
                json.dumps(split_pipe_list(row.get("composers")), ensure_ascii=False),
                json.dumps(split_pipe_list(row.get("arrangers")), ensure_ascii=False),
            )
        )
    return out


def fetch_existing_tracks(cur: sqlite3.Cursor, rel_id: int) -> list[tuple[int, int | None, str, str, str, str, str]]:
    return [
        (int(r[0]), r[1], r[2], r[3], r[4], r[5], r[6])
        for r in cur.execute(
            """
            SELECT disc, track_number, title, artists, lyricists, composers, arrangers
            FROM tracks
            WHERE release_id = ?
            ORDER BY id ASC
            """,
            (rel_id,),
        ).fetchall()
    ]


def import_csv_to_db(
    data_dir: Path,
    db_path: Path,
    *,
    apply_overrides: bool = True,
    record_sync_run: bool = False,
) -> dict[str, int]:
    started_at = datetime.now(timezone.utc).isoformat()
    releases, tracks_by_slug, recent_changes = load_catalog_csvs(data_dir, apply_overrides)

    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    now = datetime.now(timezone.utc).isoformat()

    added = 0
    updated = 0
    unchanged = 0
    changes_inserted = 0
    total_tracks = 0

    try:
        init_sqlite_schema(conn)
        cur = conn.cursor()

        existing_rows = cur.execute("SELECT * FROM releases").fetchall()
        by_ckey: dict[str, sqlite3.Row] = {row["canonical_key"]: row for row in existing_rows}
        by_slug_lower: dict[str, sqlite3.Row] = {
            str(row["slug"]).lower(): row for row in existing_rows if row["slug"]
        }

        slug_to_id: dict[str, int] = {}

        for row in releases:
            slug = row["slug"]
            ckey = row["canonical_key"]
            cat_nums = split_pipe_list(row.get("catalog_numbers"))
            artists = split_pipe_list(row.get("artists"))
            alt_urls = split_pipe_list(row.get("alternate_urls"))
            price_jpy = parse_int_or_none(row.get("price_jpy"))
            first_seen = row.get("first_seen_at") or now
            content_updated = row.get("content_updated_at") or first_seen

            norm_tracks = normalize_track_rows(tracks_by_slug.get(slug, []))
            total_tracks += len(norm_tracks)
            hash_tracks = [(t[0], t[1], t[2]) for t in norm_tracks]
            chash = compute_content_hash(
                row["title"],
                row["media_type"],
                cat_nums,
                row.get("release_date") or "",
                row.get("cover_image_url") or "",
                hash_tracks,
            )

            cat_json = json.dumps(cat_nums, ensure_ascii=False)
            art_json = json.dumps(artists, ensure_ascii=False)
            alt_json = json.dumps(alt_urls, ensure_ascii=False)

            existing = by_ckey.get(ckey) or by_slug_lower.get(slug.lower())

            if existing is None:
                cur.execute(
                    """
                    INSERT INTO releases (
                        slug, canonical_key, brand, label, source, url, title, series, media_type,
                        catalog_numbers, release_date, release_date_raw, price_jpy,
                        artists, cover_image_url, alternate_urls, content_hash,
                        first_seen_at, content_updated_at, fetched_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        slug, ckey, row["brand"], row["label"], row["source"], row["url"],
                        row["title"], row.get("series") or "", row["media_type"],
                        cat_json, row.get("release_date") or "", row.get("release_date_raw") or "",
                        price_jpy, art_json, row.get("cover_image_url") or "", alt_json,
                        chash, first_seen, content_updated, now,
                    ),
                )
                rel_id = int(cur.lastrowid)
                if norm_tracks:
                    cur.executemany(
                        """
                        INSERT INTO tracks (
                            release_id, disc, track_number, title,
                            artists, lyricists, composers, arrangers
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        [(rel_id, *t) for t in norm_tracks],
                    )
                added += 1
                slug_to_id[slug] = rel_id
            else:
                rel_id = int(existing["id"])
                slug_to_id[slug] = rel_id
                existing_tracks = fetch_existing_tracks(cur, rel_id)
                same_release = (
                    existing["slug"] == slug
                    and existing["canonical_key"] == ckey
                    and existing["brand"] == row["brand"]
                    and existing["label"] == row["label"]
                    and existing["source"] == row["source"]
                    and existing["url"] == row["url"]
                    and existing["title"] == row["title"]
                    and (existing["series"] or "") == (row.get("series") or "")
                    and existing["media_type"] == row["media_type"]
                    and existing["catalog_numbers"] == cat_json
                    and (existing["release_date"] or "") == (row.get("release_date") or "")
                    and (existing["release_date_raw"] or "") == (row.get("release_date_raw") or "")
                    and existing["price_jpy"] == price_jpy
                    and existing["artists"] == art_json
                    and (existing["cover_image_url"] or "") == (row.get("cover_image_url") or "")
                    and existing["alternate_urls"] == alt_json
                    and existing["content_hash"] == chash
                    and existing["first_seen_at"] == first_seen
                    and existing["content_updated_at"] == content_updated
                )
                same_tracks = existing_tracks == norm_tracks

                if same_release and same_tracks:
                    cur.execute("UPDATE releases SET fetched_at = ? WHERE id = ?", (now, rel_id))
                    unchanged += 1
                else:
                    # Handle rare slug/canonical_key swap collisions cleanly without deleting rel_id.
                    cur.execute(
                        """
                        UPDATE releases SET
                            slug=?, canonical_key=?, brand=?, label=?, source=?, url=?,
                            title=?, series=?, media_type=?, catalog_numbers=?,
                            release_date=?, release_date_raw=?, price_jpy=?, artists=?,
                            cover_image_url=?, alternate_urls=?, content_hash=?,
                            first_seen_at=?, content_updated_at=?, fetched_at=?
                        WHERE id=?
                        """,
                        (
                            slug, ckey, row["brand"], row["label"], row["source"], row["url"],
                            row["title"], row.get("series") or "", row["media_type"],
                            cat_json, row.get("release_date") or "", row.get("release_date_raw") or "",
                            price_jpy, art_json, row.get("cover_image_url") or "", alt_json,
                            chash, first_seen, content_updated, now, rel_id,
                        ),
                    )
                    if not same_tracks:
                        cur.execute("DELETE FROM tracks WHERE release_id = ?", (rel_id,))
                        if norm_tracks:
                            cur.executemany(
                                """
                                INSERT INTO tracks (
                                    release_id, disc, track_number, title,
                                    artists, lyricists, composers, arrangers
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                [(rel_id, *t) for t in norm_tracks],
                            )
                    updated += 1

        # Merge recent_changes.csv without duplicating existing change rows
        existing_changes = {
            (int(r[0]), str(r[1]), str(r[2]), str(r[3]))
            for r in cur.execute(
                "SELECT release_id, change_type, summary, detected_at FROM release_changes"
            ).fetchall()
        }
        for ch in recent_changes:
            rel_id = slug_to_id.get(ch["release_slug"])
            if rel_id is None:
                continue
            key = (rel_id, ch["change_type"], ch["summary"], ch["detected_at"])
            if key not in existing_changes:
                cur.execute(
                    """
                    INSERT INTO release_changes (release_id, change_type, summary, detected_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    key,
                )
                existing_changes.add(key)
                changes_inserted += 1

        bindings_count = int(cur.execute("SELECT COUNT(*) FROM release_bindings").fetchone()[0])

        if record_sync_run:
            finished_at = datetime.now(timezone.utc).isoformat()
            cur.execute(
                """
                INSERT INTO sync_runs (
                    started_at, finished_at, total_releases, total_tracks, added_count, updated_count
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (started_at, finished_at, len(releases), total_tracks, added, updated),
            )

        conn.commit()
    finally:
        conn.close()

    return {
        "total_releases": len(releases),
        "total_tracks": total_tracks,
        "added": added,
        "updated": updated,
        "unchanged": unchanged,
        "changes_inserted": changes_inserted,
        "bindings_preserved": bindings_count,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=ROOT / "data", help="Catalog data directory")
    parser.add_argument("--db", type=Path, required=True, help="Target SQLite database path")
    parser.add_argument(
        "--apply-overrides",
        dest="apply_overrides",
        action="store_true",
        default=True,
        help="Merge data/overrides/*_overrides.csv into imported rows (default: true)",
    )
    parser.add_argument(
        "--no-apply-overrides",
        dest="apply_overrides",
        action="store_false",
        help="Do not merge data/overrides/*_overrides.csv",
    )
    parser.add_argument(
        "--record-sync-run",
        dest="record_sync_run",
        action="store_true",
        default=False,
        help="Append a sync_runs entry (recommended for downstream consumers)",
    )
    parser.add_argument(
        "--no-record-sync-run",
        dest="record_sync_run",
        action="store_false",
        help="Do not append a sync_runs entry",
    )
    args = parser.parse_args()

    summary = import_csv_to_db(
        args.data,
        args.db,
        apply_overrides=args.apply_overrides,
        record_sync_run=args.record_sync_run,
    )
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
