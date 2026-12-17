"""Audit effective catalog metadata. Use --json for all findings, --strict for CI."""
import argparse
import json
import re
import runpy
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scraper.artist_tagger import Roster

schema = runpy.run_path(str(ROOT / "scripts/export-csv-from-db.py"))
CRITICAL = ("track_artist_unmatched", "known_idol_missing_performer",
            "curated_artist_suspect_chars", "curated_credit_suspect")
WARNINGS = ("release_missing_date", "release_missing_cover", "cd_with_zero_tracks")
DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
ARTIST = re.compile(r"[()（）、・＊]|CV")
CREDIT = re.compile(r"[()（）\[\]［］【】{}「」]|(?:BNSI|NBGI|MONACA|TRYTONELABO|Arte Refact)$", re.I)


def load(root, name, fields, key_size):
    rows = [row for path in sorted((root / "brands").glob(f"*/{name}.csv"))
            for row in schema["read_csv"](path, fields)]
    schema["merge"](root / "overrides" / f"{name}_overrides.csv", fields, rows, key_size)
    return rows


def audit(root):
    allowed = json.loads((root / "audit_whitelist.json").read_text(encoding="utf-8"))
    roster = Roster(root / "imas_roster.json")
    releases = {r["slug"]: r for r in load(root, "releases", schema["RELEASE"], 1)}
    tracks = load(root, "tracks", schema["TRACK"], 3)
    counts = Counter(t["release_slug"] for t in tracks)
    issues = {key: [] for key in CRITICAL + WARNINGS}

    def check_artists(row, location, date):
        performers = row["curated_performers"].split(" | ")
        for artist in row["curated_artists"].split(" | "):
            if ARTIST.search(artist) and artist not in allowed["artists"]:
                issues["curated_artist_suspect_chars"].append(dict(location, value=artist))
            role = roster.canon_role(artist)
            recast = role in roster.recast_cutoffs
            if role in allowed["no_va_roles"] or not (roster.roles.get(role) or recast):
                continue
            if not any(p.endswith(f"({role})") for p in performers):
                cause = "recast_missing_date" if recast and not DATE.fullmatch(date) else "other"
                issues["known_idol_missing_performer"].append(dict(location, value=role, cause=cause))

    for slug, release in releases.items():
        location = dict(brand=release["brand"], slug=slug, title=release["title"])
        date = release["release_date"]
        check_artists(release, location, date)
        if not DATE.fullmatch(date):
            issues["release_missing_date"].append(dict(location, value=date))
        if not release["cover_image_url"].strip():
            issues["release_missing_cover"].append(location)
        if release["media_type"] == "CD" and not counts[slug]:
            issues["cd_with_zero_tracks"].append(location)

    for track in tracks:
        slug = track["release_slug"]
        release = releases[slug]
        location = dict(brand=release["brand"], slug=slug, title=track["title"],
                        disc=track["disc"], track_number=track["track_number"])
        if track["artists"].strip() and not (track["curated_artists"].strip() or track["curated_performers"].strip()):
            issues["track_artist_unmatched"].append(dict(location, value=track["artists"]))
        check_artists(track, location, release["release_date"])
        for field in ("curated_lyricists", "curated_composers", "curated_arrangers"):
            for credit in track[field].split(" | "):
                if credit not in allowed["credits"] and (len(credit) > 32 or CREDIT.search(credit)):
                    issues["curated_credit_suspect"].append(dict(location, field=field, value=credit))
    return issues


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--strict", action="store_true")
    args = parser.parse_args()
    issues = audit(ROOT / "data")
    counts = {key: len(rows) for key, rows in issues.items()}
    if args.json:
        print(json.dumps(dict(counts=counts, issues=issues), ensure_ascii=False))
    else:
        print(f"{'Category':34} {'Count':>6}  Severity")
        for key, count in counts.items():
            print(f"{key:34} {count:6}  {'critical' if key in CRITICAL else 'warning'}")
        for key, rows in issues.items():
            for row in rows[:2]:
                track = f" #{row['disc']}.{row['track_number']}" if "disc" in row else ""
                value = row.get("value") or row["title"]
                print(f"{key}  {row['slug']}{track}  {value[:90]} {row.get('cause', '')}".rstrip())
    return int(args.strict and any(counts[key] for key in CRITICAL))


if __name__ == "__main__":
    sys.exit(main())
