#!/usr/bin/env python3
"""Idempotent end-to-end catalog sync orchestrator with 1B safety gates.

Pipeline:
  1. Snapshot baseline brand counts, release slugs, and audit criticals.
  2. Seed a temporary SQLite DB from current `data/brands/` (`--no-apply-overrides`).
  3. Run `scraper/imas_discography_aggregator.py --no-cache` against the seed DB.
  4. Export raw official CSVs (`export-csv-from-db.py --no-apply-overrides`).
  5. Recompute derived credits (`curate-csv.py`).
  6. Sync official series ordering (`sync-series-order.py`).
  7. Optionally run polite incremental `sync-fujiwarahaji.py --write` (or prune
     orphaned enrichment rows if skipped).
  8. Run `validate-csv.py` (hard gate: failure aborts with non-zero exit).
  9. Evaluate 1B gates:
     - `no_changes`: `data/` has no diff.
     - `needs_review`: brand shrinkage alert OR newly introduced audit criticals.
     - `auto_commit`: clean diff ready for direct push to `main`.
"""
from __future__ import annotations

import argparse
import csv
import json
import runpy
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
SCHEMA = runpy.run_path(str(ROOT / "scripts/export-csv-from-db.py"))
AUDIT_MOD = runpy.run_path(str(ROOT / "scripts/audit-metadata.py"))
BRANDS: list[str] = SCHEMA["BRANDS"]
RELEASE: list[str] = SCHEMA["RELEASE"]
TRACK: list[str] = SCHEMA["TRACK"]
CRITICAL_CATS: tuple[str, ...] = AUDIT_MOD["CRITICAL"]
read_csv = SCHEMA["read_csv"]


def run_cmd(cmd: list[str], *, cwd: Path = ROOT, capture: bool = False) -> subprocess.CompletedProcess[str]:
    print(f"==> Running: {' '.join(cmd)}", flush=True)
    return subprocess.run(
        cmd,
        cwd=str(cwd),
        check=True,
        text=True,
        capture_output=capture,
    )


def snapshot_catalog(data_dir: Path) -> dict[str, Any]:
    brand_releases: dict[str, int] = {}
    brand_tracks: dict[str, int] = {}
    releases_by_slug: dict[str, dict[str, str]] = {}
    for brand in BRANDS:
        folder = data_dir / "brands" / brand
        rel_rows = list(read_csv(folder / "releases.csv", RELEASE))
        trk_rows = list(read_csv(folder / "tracks.csv", TRACK))
        brand_releases[brand] = len(rel_rows)
        brand_tracks[brand] = len(trk_rows)
        for r in rel_rows:
            releases_by_slug[r["slug"]] = {
                "brand": r["brand"],
                "title": r["title"],
                "release_date": r["release_date"],
                "media_type": r["media_type"],
            }
    return {
        "brand_releases": brand_releases,
        "brand_tracks": brand_tracks,
        "total_releases": sum(brand_releases.values()),
        "total_tracks": sum(brand_tracks.values()),
        "releases_by_slug": releases_by_slug,
    }


def critical_key(category: str, item: dict[str, Any]) -> tuple[str, ...]:
    return (
        category,
        str(item.get("slug", "")),
        str(item.get("disc", "")),
        str(item.get("track_number", "")),
        str(item.get("field", "")),
        str(item.get("value", "")),
        str(item.get("cause", "")),
    )


def run_audit_json() -> dict[str, Any]:
    proc = run_cmd([sys.executable, "scripts/audit-metadata.py", "--json"], capture=True)
    return json.loads(proc.stdout)


def extract_critical_map(audit_data: dict[str, Any]) -> dict[tuple[str, ...], dict[str, Any]]:
    issues = audit_data.get("issues", {})
    out: dict[tuple[str, ...], dict[str, Any]] = {}
    for cat in CRITICAL_CATS:
        for item in issues.get(cat, []):
            key = critical_key(cat, item)
            out[key] = {"category": cat, **item}
    return out


def prune_orphaned_enrichment(data_dir: Path) -> int:
    enrichment_path = data_dir / "enrichment" / "fujiwarahaji_tracks.csv"
    if not enrichment_path.exists():
        return 0
    valid_keys: set[tuple[str, str, str, str]] = set()
    for brand in BRANDS:
        for t in read_csv(data_dir / "brands" / brand / "tracks.csv", TRACK):
            valid_keys.add((t["release_slug"], t["disc"], t["track_number"], t["title"]))

    with enrichment_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        fieldnames = list(reader.fieldnames or [])
        rows = list(reader)

    kept = [
        r for r in rows
        if (r["release_slug"], r["disc"], r["track_number"], r["title"]) in valid_keys
    ]
    pruned = len(rows) - len(kept)
    if pruned > 0:
        with enrichment_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames, lineterminator="\n")
            writer.writeheader()
            writer.writerows(kept)
        print(f"==> Pruned {pruned} orphaned rows from fujiwarahaji_tracks.csv", flush=True)
    return pruned


def git_changed_data_files() -> list[str]:
    proc = subprocess.run(
        ["git", "status", "--porcelain", "--", "data/"],
        cwd=str(ROOT),
        check=True,
        text=True,
        capture_output=True,
    )
    return [line.strip() for line in proc.stdout.splitlines() if line.strip()]


def build_summary_markdown(report: dict[str, Any]) -> str:
    lines: list[str] = []
    decision = report["decision"]
    badge = {
        "no_changes": "No changes detected",
        "auto_commit": "Auto-commit approved (clean)",
        "needs_review": "Manual review required (1B gate triggered)",
    }.get(decision, decision)

    lines.append(f"## Weekly Catalog Sync — {report['synced_date']}")
    lines.append("")
    lines.append(f"- **Decision**: `{decision}` ({badge})")
    lines.append(
        f"- **Releases**: {report['before']['total_releases']} -> {report['after']['total_releases']} "
        f"({report['delta']['releases']:+d})"
    )
    lines.append(
        f"- **Tracks**: {report['before']['total_tracks']} -> {report['after']['total_tracks']} "
        f"({report['delta']['tracks']:+d})"
    )
    lines.append(f"- **New audit criticals**: {len(report['audit']['new_criticals'])}")
    lines.append(f"- **Resolved audit criticals**: {len(report['audit']['resolved_criticals'])}")
    lines.append(f"- **Shrinkage alerts**: {len(report['shrinkage_alerts'])}")
    lines.append("")

    if report["shrinkage_alerts"]:
        lines.append("### Shrinkage Alerts")
        lines.append("")
        for alert in report["shrinkage_alerts"]:
            lines.append(f"- `{alert['brand']}` ({alert['metric']}): {alert['before']} -> {alert['after']} ({alert['delta']:+d})")
        lines.append("")

    if report["audit"]["new_criticals"]:
        lines.append("### Newly Introduced Audit Criticals")
        lines.append("")
        lines.append("| Category | Brand | Slug | Track | Detail |")
        lines.append("| --- | --- | --- | --- | --- |")
        for item in report["audit"]["new_criticals"][:40]:
            track = f"#{item['disc']}.{item['track_number']}" if item.get("disc") else "-"
            detail = str(item.get("value") or item.get("title") or "").replace("|", "\\|")[:80]
            lines.append(f"| `{item['category']}` | `{item.get('brand', '')}` | `{item.get('slug', '')}` | {track} | {detail} |")
        if len(report["audit"]["new_criticals"]) > 40:
            lines.append(f"\n_...and {len(report['audit']['new_criticals']) - 40} more._")
        lines.append("")

    added = report["added_releases"]
    if added:
        lines.append(f"### Added Releases ({len(added)})")
        lines.append("")
        for rel in added[:30]:
            date_str = rel["release_date"] or "TBD"
            lines.append(f"- `[{rel['brand']}]` **{rel['title']}** (`{rel['slug']}`, {date_str})")
        if len(added) > 30:
            lines.append(f"- _...and {len(added) - 30} more._")
        lines.append("")

    lines.append("### Per-Brand Counts")
    lines.append("")
    lines.append("| Brand | Releases | Delta | Tracks | Delta |")
    lines.append("| --- | ---: | ---: | ---: | ---: |")
    for brand in BRANDS:
        br0 = report["before"]["brand_releases"][brand]
        br1 = report["after"]["brand_releases"][brand]
        bt0 = report["before"]["brand_tracks"][brand]
        bt1 = report["after"]["brand_tracks"][brand]
        lines.append(f"| `{brand}` | {br1} | {br1 - br0:+d} | {bt1} | {bt1 - bt0:+d} |")
    lines.append("")

    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--fujiwarahaji",
        dest="fujiwarahaji",
        action="store_true",
        default=True,
        help="Run polite incremental fujiwarahaji enrichment sync (default: true)",
    )
    parser.add_argument(
        "--no-fujiwarahaji",
        dest="fujiwarahaji",
        action="store_false",
        help="Skip fujiwarahaji enrichment sync and prune any orphaned rows",
    )
    parser.add_argument(
        "--fujiwarahaji-cache-dir",
        type=Path,
        default=ROOT / ".fujiwarahaji_cache",
        help="Cache directory for sync-fujiwarahaji.py",
    )
    parser.add_argument(
        "--refresh-fujiwarahaji-index",
        dest="refresh_fujiwarahaji_index",
        action="store_true",
        default=True,
        help="Delete cached list_music.json & list_disc.json before sync so new upstream entries are discovered",
    )
    parser.add_argument(
        "--no-refresh-fujiwarahaji-index",
        dest="refresh_fujiwarahaji_index",
        action="store_false",
        help="Keep cached list_music.json & list_disc.json",
    )
    parser.add_argument("--fujiwarahaji-delay", type=float, default=1.0)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--delay", type=float, default=0.3)
    parser.add_argument("--max-brand-drop-ratio", type=float, default=0.05)
    parser.add_argument("--max-brand-drop-abs", type=int, default=5)
    parser.add_argument("--skip-scrape", action="store_true", help="Skip live scraping (for local gate testing)")
    parser.add_argument("--report-json", type=Path, help="Optional JSON report output path")
    parser.add_argument("--summary-md", type=Path, help="Optional Markdown summary output path")
    args = parser.parse_args()

    before_snap = snapshot_catalog(DATA)
    before_audit = run_audit_json()
    before_criticals = extract_critical_map(before_audit)

    with tempfile.TemporaryDirectory(prefix="imas-sync-") as tmp_dir:
        seed_db = Path(tmp_dir) / "seed.db"
        run_cmd(
            [
                sys.executable,
                "scripts/import-csv-to-db.py",
                "--data",
                str(DATA),
                "--db",
                str(seed_db),
                "--no-apply-overrides",
            ]
        )

        if not args.skip_scrape:
            run_cmd(
                [
                    sys.executable,
                    "scraper/imas_discography_aggregator.py",
                    "--no-cache",
                    "--concurrency",
                    str(args.concurrency),
                    "--delay",
                    str(args.delay),
                    "--sqlite",
                    str(seed_db),
                ]
            )
            run_cmd(
                [
                    sys.executable,
                    "scripts/export-csv-from-db.py",
                    "--db",
                    str(seed_db),
                    "--output",
                    str(DATA),
                    "--no-apply-overrides",
                ]
            )

    run_cmd([sys.executable, "scripts/curate-csv.py"])

    if not args.skip_scrape:
        run_cmd([sys.executable, "scripts/sync-series-order.py"])

    if args.fujiwarahaji and not args.skip_scrape:
        if args.refresh_fujiwarahaji_index:
            for index_file in ("list_music.json", "list_disc.json"):
                target = args.fujiwarahaji_cache_dir / index_file
                if target.exists():
                    target.unlink()
                    print(f"==> Refreshed cached index: {target}", flush=True)
        run_cmd(
            [
                sys.executable,
                "scripts/sync-fujiwarahaji.py",
                "--cache-dir",
                str(args.fujiwarahaji_cache_dir),
                "--delay",
                str(args.fujiwarahaji_delay),
                "--write",
            ]
        )
    else:
        prune_orphaned_enrichment(DATA)

    # Hard gate: CSV integrity must always pass
    run_cmd([sys.executable, "scripts/validate-csv.py"])

    after_snap = snapshot_catalog(DATA)
    after_audit = run_audit_json()
    after_criticals = extract_critical_map(after_audit)

    new_criticals = [after_criticals[k] for k in sorted(after_criticals.keys() - before_criticals.keys())]
    resolved_criticals = [before_criticals[k] for k in sorted(before_criticals.keys() - after_criticals.keys())]

    shrinkage_alerts: list[dict[str, Any]] = []
    for brand in BRANDS:
        for metric, before_map, after_map in (
            ("releases", before_snap["brand_releases"], after_snap["brand_releases"]),
            ("tracks", before_snap["brand_tracks"], after_snap["brand_tracks"]),
        ):
            b0 = before_map[brand]
            b1 = after_map[brand]
            drop = b0 - b1
            if drop <= 0:
                continue
            ratio = drop / b0 if b0 > 0 else 0.0
            if drop >= args.max_brand_drop_abs or ratio > args.max_brand_drop_ratio:
                shrinkage_alerts.append(
                    {
                        "brand": brand,
                        "metric": metric,
                        "before": b0,
                        "after": b1,
                        "delta": b1 - b0,
                        "drop_ratio": round(ratio, 4),
                    }
                )

    before_slugs = before_snap["releases_by_slug"]
    after_slugs = after_snap["releases_by_slug"]
    added_releases = [
        {"slug": slug, **after_slugs[slug]}
        for slug in sorted(after_slugs.keys() - before_slugs.keys())
    ]

    changed_files = git_changed_data_files()
    if not changed_files:
        decision = "no_changes"
    elif shrinkage_alerts or new_criticals:
        decision = "needs_review"
    else:
        decision = "auto_commit"

    synced_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    report: dict[str, Any] = {
        "synced_date": synced_date,
        "decision": decision,
        "changed_files": changed_files,
        "before": {
            "total_releases": before_snap["total_releases"],
            "total_tracks": before_snap["total_tracks"],
            "brand_releases": before_snap["brand_releases"],
            "brand_tracks": before_snap["brand_tracks"],
        },
        "after": {
            "total_releases": after_snap["total_releases"],
            "total_tracks": after_snap["total_tracks"],
            "brand_releases": after_snap["brand_releases"],
            "brand_tracks": after_snap["brand_tracks"],
        },
        "delta": {
            "releases": after_snap["total_releases"] - before_snap["total_releases"],
            "tracks": after_snap["total_tracks"] - before_snap["total_tracks"],
        },
        "added_releases": added_releases,
        "shrinkage_alerts": shrinkage_alerts,
        "audit": {
            "before_counts": before_audit.get("counts", {}),
            "after_counts": after_audit.get("counts", {}),
            "new_criticals": new_criticals,
            "resolved_criticals": resolved_criticals,
        },
    }

    summary_md = build_summary_markdown(report)
    if args.report_json:
        args.report_json.parent.mkdir(parents=True, exist_ok=True)
        args.report_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.summary_md:
        args.summary_md.parent.mkdir(parents=True, exist_ok=True)
        args.summary_md.write_text(summary_md, encoding="utf-8")

    print("\n" + summary_md, flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
