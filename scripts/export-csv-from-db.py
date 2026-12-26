"""Export the public catalog from a read-only SQLite snapshot."""
import argparse
import csv
import json
import re
import sqlite3
import sys
import unicodedata
from contextlib import closing
from pathlib import Path

BRANDS = "765pro dearly_stars cinderella_girls million_live sidem shiny_colors gakuen va_liv cross_brand".split()
RAW_RELEASE = ("slug canonical_key brand label source url alternate_urls title series media_type "
           "catalog_numbers release_date release_date_raw price_jpy cover_image_url artists "
           "first_seen_at content_updated_at").split()
RAW_TRACK = "release_slug disc track_number title artists lyricists composers arrangers".split()
RELEASE = RAW_RELEASE + ["curated_artists", "curated_performers"]
TRACK = RAW_TRACK + ["curated_artists", "curated_performers", "curated_lyricists",
                     "curated_composers", "curated_arrangers"]
RECENT = "detected_at release_slug brand title change_type summary".split()
LISTS = set("alternate_urls catalog_numbers artists lyricists composers arrangers".split())

# First matching title wins.
SERIES = {
    "shiny_colors": [
        (r"BRILLI@NT\s+WING", "BRILLI@NT WING"),
        (r"FR@GMENT\s+WING", "FR@GMENT WING"),
        (r"GR@DATE\s+WING", "GR@DATE WING"),
        (r"L@YERED\s+WING", "L@YERED WING"),
        (r"PANOR@MA\s+WING", "PANOR@MA WING"),
        (r"\bCANVAS\b", "CANVAS"),
        (r"\bECHOES\b", "ECHOES"),
        (r"円環\s*-?Halo\s+around-?", "円環 -Halo around-"),
        (r"COLORFUL\s+FE@THERS", "COLORFUL FE@THERS"),
        (r"HOPEFUL\s+FE@THERS", "HOPEFUL FE@THERS"),
        (r"Song\s+for\s+Prism", "Song for Prism"),
        (r"SOLO\s+COLLECTION|Solo\s+Live\s+Collection", "SOLO COLLECTION"),
        (r"Synthe-Side", "Synthe-Side"),
        (r"OFF\s+VOCAL\s+COLLECTION", "OFF VOCAL COLLECTION"),
        (r"FUTURITY\s+SMILE|SWEET\s+STEP|SNOW\s+FLAKES|COLORFUL\s+DAYS", "SEASON / ANNIVERSARY"),
        (r"283\s+Production|MUSICAL\s+Performance|XXXX\s+Performance", "283 Production Special"),
        (r"ツバサグラビティ|プリズムフレア|ANIMATION|アニメ", "ANIMATION"),
        (r"SHINY\s+PRISM|シャイニーカラーズ", "OTHER"),
    ],
    "cinderella_girls": [
        (r"STARLIGHT\s+MASTER\s+CRYSTAL\s+QUALIA", "STARLIGHT MASTER CRYSTAL QUALIA"),
        (r"STARLIGHT\s+MASTER\s+HEART\s+TICKER", "STARLIGHT MASTER HEART TICKER!"),
        (r"STARLIGHT\s+MASTER\s+PLATINUM\s+NUMBER", "STARLIGHT MASTER PLATINUM NUMBER"),
        (r"STARLIGHT\s+MASTER\s+R/LOCK\s+ON", "STARLIGHT MASTER R/LOCK ON!"),
        (r"STARLIGHT\s+MASTER\s+GOLD\s+RUSH", "STARLIGHT MASTER GOLD RUSH!"),
        (r"STARLIGHT\s+MASTER\s+for\s+the\s+NEXT", "STARLIGHT MASTER for the NEXT!"),
        (r"STARLIGHT\s+MASTER\s+COLLABORATION", "STARLIGHT MASTER COLLABORATION!"),
        (r"STARLIGHT\s+MASTER", "STARLIGHT MASTER"),
        (r"CINDERELLA\s+MASTER\s+NUMBER\s+ONE", "CINDERELLA MASTER NUMBER ONE!"),
        (r"jewelries!", "CINDERELLA MASTER jewelries!"),
        (r"U149\s+ANIMATION\s+MASTER", "U149 ANIMATION MASTER"),
        (r"LITTLE\s+STARS!", "LITTLE STARS!"),
        (r"MASTER\s+SEASONS", "MASTER SEASONS"),
        (r"ANIMATION\s+PROJECT", "ANIMATION PROJECT"),
        (r"STARLIGHT\s+STAGE|デレステ", "STARLIGHT STAGE"),
        (r"IDOL\s+WORLD\s+SUPER\s+FESTIVAL|会場オリジナル|ORIGINAL\s+CD", "EVENT / ORIGINAL CD"),
        (r"CINDERELLA\s+MASTER", "CINDERELLA MASTER"),
    ],
    "765pro": [
        (r"MASTER\s+ARTIST\s+4", "MASTER ARTIST 4"),
        (r"MASTER\s+ARTIST\s+3", "MASTER ARTIST 3"),
        (r"MASTER\s+ARTIST\s+2", "MASTER ARTIST 2"),
        (r"MASTER\s+ARTIST", "MASTER ARTIST"),
        (r"STELLA\s+MASTER", "STELLA MASTER"),
        (r"PLATINUM\s+MASTER", "PLATINUM MASTER"),
        (r"MASTER\s+PRIMAL", "MASTER PRIMAL"),
        (r"MASTER\s+SPECIAL", "MASTER SPECIAL"),
        (r"MASTER\s+LIVE", "MASTER LIVE"),
        (r"MASTERWORK", "MASTERWORK"),
        (r"MASTERPIECE", "MASTERPIECE"),
        (r"ANIM@TION\s+MASTER", "ANIM@TION MASTER"),
        (r"GRE@TEST\s+BEST", "GRE@TEST BEST!"),
        (r"DREAM\s+SYMPHONY", "DREAM SYMPHONY"),
        (r"BEST\s+OF\s+765\+876", "BEST OF 765+876=!!"),
        (r"PETIT\s+IDOLM@STER|ぷちます", "PETIT IDOLM@STER"),
        (r"FAMISON\s+8-?BIT", "FAMISON 8-BIT"),
        (r"RADIO|STATION!!!", "RADIO & STATION!!!"),
        (r"COVER\s+COLLECTION", "COVER COLLECTION"),
        (r"THE\s+IDOLM@STER\s+2\b", "THE IDOLM@STER 2"),
    ],
    "gakuen": [
        (r"3rd\s+Single", "3rd Single"),
        (r"2nd\s+Single", "2nd Single"),
        (r"1st\s+Single", "1st Single"),
        (r"Duet\s+Song\s+Collection", "Duet Song Collection"),
        (r"Conceptual\s+Single\s+Collection", "Conceptual Single Collection"),
        (r"Gravure\s+Solo\s+Collection", "Gravure Solo Collection"),
        (r"Season\s+Solo\s+Collection", "Season Solo Collection"),
        (r"Birthday\s+Mini\s+Album|誕生日", "Birthday Mini Album"),
        (r"オリジナルサウンドトラック|Original\s+Soundtrack", "ORIGINAL SOUNDTRACK"),
        (r"古今東西ちょちょいのちょい", "古今東西ちょちょいのちょい"),
    ],
}


def series_name(row):
    brand = row["brand"]
    title = unicodedata.normalize("NFKC", row["title"])
    if brand in ("gakuen", "va_liv") and row["media_type"] == "Digital":
        date = row["release_date"]
        year = date[:4] if re.match(r"[0-9]{4}", date) else "配信"
        prefix = "STREAMING" if brand == "va_liv" else "STREAMING & DL"
        return f"{prefix} ({year})"
    if brand == "cross_brand":
        if re.search(r"STARLIT\s+SEASON", title, re.I):
            return "STARLIT SEASON"
        if re.search(r"BEST\s+OF\s+765\+876", title, re.I):
            return "BEST OF 765+876=!!"
        return "CROSS BRAND / ANNIVERSARY"
    if brand == "dearly_stars":
        brand = "765pro"
    for pattern, name in SERIES.get(brand, []):
        if re.search(pattern, title, re.I | re.ASCII):
            return name
    return {
        "765pro": "SPECIAL / OTHER",
        "cinderella_girls": "SPECIAL / OTHER",
        "gakuen": "ALBUM / COLLECTION",
        "va_liv": "CD / ALBUM",
    }.get(brand, "OTHER")


def read_csv(path, fields):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        if reader.fieldnames != fields:
            raise ValueError(f"{path}: expected {','.join(fields)}")
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f"{path}:{reader.line_num}: wrong column count")
            yield row


def write_csv(path, fields, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def public_row(record, fields):
    result = {}
    for key in fields:
        value = record.get(key)
        if key in LISTS:
            value = " | ".join(json.loads(value or "[]"))
        result[key] = "" if value is None else str(value).replace("\r\n", "\n").replace("\r", "\n")
    return result


def snapshot(db):
    db.row_factory = sqlite3.Row
    db.execute("BEGIN")
    columns = {r[1] for r in db.execute("PRAGMA table_info(releases)")}
    fields = ", ".join(k for k in RAW_RELEASE if k in columns)
    records = [dict(r) for r in db.execute(f"SELECT id, {fields} FROM releases ORDER BY canonical_key")]
    used = {r["slug"].lower() for r in records if r.get("slug")}
    releases = {}
    for record in records:
        row = public_row(record, RELEASE)
        if not row["slug"].strip():
            sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scraper"))
            from imas_discography_aggregator import allocate_unique_slug, compute_release_slug
            sys.path.pop(0)
            base = compute_release_slug(row["canonical_key"], row["brand"], row["source"],
                                        row["url"], json.loads(record["catalog_numbers"] or "[]"))
            row["slug"] = allocate_unique_slug(base, row["canonical_key"], used)
        if not row["series"].strip():
            row["series"] = series_name(row)
        releases[record["id"]] = row

    tracks = []
    for record in db.execute(f"SELECT release_id, {', '.join(RAW_TRACK[1:])} FROM tracks"):
        row = public_row(dict(record), TRACK)
        row["release_slug"] = releases[record["release_id"]]["slug"]
        tracks.append(row)

    changes = db.execute("""
        SELECT c.detected_at, r.id, c.change_type, c.summary
        FROM release_changes c JOIN releases r ON r.id = c.release_id
    """).fetchall()
    return releases, tracks, changes


def merge(path, fields, rows, key_size):
    keys = fields[:key_size]
    index = {}
    for row in rows:
        key = tuple(row[k] for k in keys)
        index[key] = row if key not in index else None
    seen = set()
    for patch in read_csv(path, fields):
        key = tuple(patch[k] for k in keys)
        if key in seen or not key[0] or index.get(key) is None:
            raise ValueError(f"{path}: duplicate, unknown or ambiguous key {key}")
        seen.add(key)
        for field in fields[key_size:]:
            value = patch[field]
            if value:
                index[key][field] = "" if value == "__CLEAR__" else value


def track_order(row):
    return (row["release_slug"], int(row["disc"] or 0), not row["track_number"],
            int(row["track_number"] or 0), row["title"], *[row[k] for k in TRACK[4:]])


def export(db_path, root, apply_overrides):
    with closing(sqlite3.connect(db_path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        releases, tracks, changes = snapshot(db)
    for name, fields, rows, size in [
        ("releases", RELEASE, releases.values(), 1), ("tracks", TRACK, tracks, 3)
    ]:
        path = root / "overrides" / f"{name}_overrides.csv"
        if not path.exists():
            write_csv(path, fields, [])
        elif apply_overrides:
            merge(path, fields, rows, size)

    brands = {r["slug"]: r["brand"] for r in releases.values()}
    if len(brands) != len(releases) or set(brands.values()) - set(BRANDS):
        raise ValueError("Duplicate slug or unknown release brand")
    tracks.sort(key=track_order)
    for brand in BRANDS:
        folder = root / "brands" / brand
        subset = [r for r in releases.values() if r["brand"] == brand]
        write_csv(folder / "releases.csv", RELEASE, sorted(subset, key=lambda r: r["slug"]))
        write_csv(folder / "tracks.csv", TRACK,
                  (t for t in tracks if brands[t["release_slug"]] == brand))

    recent = []
    for date, rid, kind, summary in changes:
        release = releases[rid]
        recent.append(dict(detected_at=date, release_slug=release["slug"], brand=release["brand"],
                           title=release["title"], change_type=kind, summary=summary))
    recent.sort(key=lambda r: (r["release_slug"], r["change_type"], r["summary"]))
    recent.sort(key=lambda r: r["detected_at"], reverse=True)
    write_csv(root / "recent_changes.csv", RECENT, recent[:300])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=Path("catalog_seed.db"))
    parser.add_argument("--output", type=Path, default=Path("data"))
    parser.add_argument("--apply-overrides", dest="apply_overrides", action="store_true", default=True)
    parser.add_argument("--no-apply-overrides", dest="apply_overrides", action="store_false")
    args = parser.parse_args()
    export(args.db, args.output, args.apply_overrides)
