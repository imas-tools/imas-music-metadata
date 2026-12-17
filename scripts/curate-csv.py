"""Regenerate only derived credits, preserving raw CSV fields and row order."""
import csv
import re
import runpy
import sys
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
sys.path.insert(0, str(ROOT))
from scraper.artist_tagger import Roster, match_b1, match_b2, match_b3, match_b4, match_b5, match_b6
from scraper.credits_tagger import clean_credit_list

schema = runpy.run_path(str(ROOT / "scripts/export-csv-from-db.py"))
roster = Roster(DATA / "imas_roster.json")
SEP = " | "
ALIASES = {
    "*(Asterisk)": "＊(Asterisk)",
    "#ヴイアラ": "vα-liv",
    "THE IDOLM@STER 765PRO ALLSTARS": "765PRO ALLSTARS",
    "THE IDOLM@STER CINDERELLA GIRLS!": "THE IDOLM@STER CINDERELLA GIRLS",
    "THE IDOLM@STER CINDERELLA GIRLS!!": "THE IDOLM@STER CINDERELLA GIRLS",
}
PROSE = re.compile(
    r"収録|封入|ブックレット|カメラ|アングル|映像|特典|発売|。|※|https?://|同梱|フォトブック|"
    r"組み合わせ|主演|写真を|お聴き|ゲーム内|イベント|楽曲|中核を|新曲|に加え|ページ|"
    r"盛りだくさん|作詞|自分の|番組|活動を|Blu-ray|SOLO VERSION|メドレー|^\d+\."
)
RADIO = re.compile(r"from (?:THE IDOLM@STER STATION!!!|CINDERELLA PARTY!|デレラジ☆)(?=$|[)）])")
LABEL = re.compile(r"^(?:歌|トーク|名)[:：]\s*")
STUDIO = re.compile(r"[（(]\s*(?:BNSI|NBGI|MONACA|TRYTONELABO|Arte Refact)\s*[)）]|"
                    r"(?:BNSI|NBGI|MONACA|TRYTONELABO|Arte Refact)\s*[(（]", re.I)
MEMBER = re.compile(r"([^()（）]+)[(（]\s*CV[.:：．]?\s*([^()（）]+)[)）]", re.I)


def known(name, date):
    name = ALIASES.get(name, name)
    if name == "THE IDOLM@STER CINDERELLA GIRLS":
        return "group", [name], []
    return match_b2(name, date, roster) or match_b3(name, date, roster)


def bracket_members(name, date):
    unit, _, inner = name.partition("[")
    unit = re.sub(r"\(ルビ:[^()]*\)$", "", unit.strip()).strip()
    unit = ALIASES.get(unit, unit)
    artists = [roster.canon_unit(unit) or roster.large_groups.get(unit, unit)] if unit else []
    performers = []
    for token in re.split("[,、，]", inner[:-1].lstrip(" ,、，")):
        token = token.strip()
        member = MEMBER.fullmatch(token)
        if member:
            role, va = roster.canon_role(member[1]), roster.canon_va(member[2])
            artists.append(role)
            performers.extend(roster.build_performers([(role, va)]))
        else:
            hit = known(token, date)
            if not hit:
                return None
            artists.extend(hit[1])
            performers.extend(hit[2])
    return "members", artists, performers


def normalize_artist(name):
    name = name.lstrip(";").strip()
    name = re.sub(r"^([^.()（）]+?)\.{2,}\s*CV[.:：．]?\s*(.+)$", r"\1(CV:\2)", name, flags=re.I)
    name = re.sub(r" (?:ver\.|_)$", "", name).rstrip()
    name = re.sub(r"^THE IDOLM@STE CINDERELLA GIRLS\b", "THE IDOLM@STER CINDERELLA GIRLS", name)
    balance = name.count("(") + name.count("（") - name.count(")") - name.count("）")
    while balance < 0 and name.endswith((")", "）")):
        name = name[:-1].rstrip()
        balance += 1
    prefix, _, inner = name.partition("(")
    if balance == 1 and (roster.canon_unit(prefix) or prefix in roster.large_groups):
        if "(" in name and inner.count("(") == inner.count(")"):
            name += ")"
    return name


def match(name, date, title, album):
    if name in ALIASES or name in ALIASES.values() or roster.canon_unit(name) or name in roster.large_groups:
        return known(name, date)
    sides = re.split(r"\+|\s+with\s+", name)
    if len(sides) > 1:
        artists, performers = [], []
        for side in sides:
            hit = match(side.strip(), date, title, album)
            if not hit:
                return None
            artists.extend(hit[1])
            performers.extend(hit[2])
        return "compound", artists, performers
    pair = re.fullmatch(r"([^()（）]+)[(（]([^()（）]+)役[)）]", name)
    if pair:
        va, role = roster.canon_va(pair[1]), roster.canon_role(pair[2])
        if va and roster.is_valid_va_for_role(role, va):
            return "cast", [role], [f"{va} ({role})"]
        return None
    group = re.fullmatch(r"([^()（）]+)[(（]([^()（）]*[/&][^()（）]*)[)）]", name)
    if group:
        roles = [roster.canon_role(token) for token in re.split("[/&]", group[2])]
        if not all(role in roster.roles for role in roles):
            return None
        unit = ALIASES.get(group[1].strip(), group[1].strip())
        pairs = [(role, roster.resolve_va_for_role(role, date)) for role in roles]
        return "members", [roster.canon_unit(unit) or unit, *roles], roster.build_performers(pairs)

    if ":" in name or "：" in name:
        unit_raw, rest = re.split("[:：]", name, maxsplit=1)
        canon_u = ALIASES.get(unit_raw.strip(), unit_raw.strip())
        if roster.canon_unit(canon_u) or canon_u in roster.large_groups:
            rest_hit = match(rest.strip(), date, title, album)
            if rest_hit:
                u_name = roster.canon_unit(canon_u) or roster.large_groups.get(canon_u, canon_u)
                return "unit_colon", [u_name, *rest_hit[1]], rest_hit[2]

    if "[" in name and name.endswith("]"):
        hit = bracket_members(name, date)
        if hit:
            return hit
    if len(name) > 220:
        return None
    parts = re.split("[・、&]", name)
    if len(parts) > 1:
        artists, performers = [], []
        for part in parts:
            token = part.strip()
            if token == "真美" and artists[-1:] == ["双海亜美"]:
                token = "双海真美"
            hit = known(token, date)
            if not hit:
                break
            artists.extend(hit[1])
            performers.extend(hit[2])
        else:
            return "list", artists, performers
    return (match_b1(name, roster) or match_b2(name, date, roster, title)
            or match_b3(name, date, roster) or match_b4(name, date, roster)
            or match_b5(name, date, roster) or match_b6(name, title, album, date, roster))


def curate(row, release, unmatched):
    track = "release_slug" in row
    artists, performers = [], []
    raw_items = [unicodedata.normalize("NFC", item.strip()) for item in row["artists"].split(SEP)]
    merged_items = []
    i = 0
    while i < len(raw_items):
        if raw_items[i] == "D" and i + 1 < len(raw_items) and raw_items[i + 1].startswith("Zeal"):
            merged_items.append(f"D/{raw_items[i + 1]}")
            i += 2
        else:
            merged_items.append(raw_items[i])
            i += 1
    for name in merged_items:
        if not track and name == row["title"]:
            continue
        name = RADIO.sub("", name.removesuffix("*新曲").rstrip()).strip()
        name = re.sub(r" -MC[0-9]+-$", "", LABEL.sub("", name))
        if not name or PROSE.search(name) or (not track and name == row["title"]):
            continue
        if name.rstrip(")）") == "真美" and artists[-1:] == ["双海亜美"]:
            name = "双海真美"
        name = ALIASES.get(name, name)
        hit = match(normalize_artist(name), release["release_date"], row["title"] if track else "", release["title"])
        if hit:
            artists.extend(hit[1])
            performers.extend(hit[2])
        elif not track and (
            (len(name) >= 3 and name in release["title"])
            or re.fullmatch(
                r"う|うのは|を|さらに|となった|います!|トーク( by)?|le Story|詞|ってる時は|MC|.*オープニング!|道場|姫楽園.*|DISCOTHEQUE|JOYFUL HEART MAKER",
                name,
            )
        ):
            continue
        elif " with " not in name and re.fullmatch(r"[\w#][\w .!@'’ー-]{0,39}", name) and not name.isnumeric():
            artists.append(name)
        elif track:
            unmatched[name] += 1
    artists = ["*(Asterisk)" if a == "＊(Asterisk)" else a for a in artists]
    row["curated_artists"] = SEP.join(dict.fromkeys(artists))
    row["curated_performers"] = SEP.join(dict.fromkeys(performers))
    if track:
        for field in ("lyricists", "composers", "arrangers"):
            credits = clean_credit_list(row[field].split(SEP)) if row[field] else []
            value = SEP.join(credits)
            assert not STUDIO.search(value), (row["title"], field, value)
            row["curated_" + field] = value


def read_rows(path, key):
    with path.open(encoding="utf-8", newline="") as stream:
        header = next(csv.reader(stream))
    if header not in (schema["RAW_" + key], schema[key]):
        raise ValueError(f"Unexpected columns in {path}")
    return list(schema["read_csv"](path, header))


def main():
    unmatched = Counter()
    pending = []
    releases = {}
    for name, key in (("releases", "RELEASE"), ("tracks", "TRACK")):
        total = curated = 0
        for brand in schema["BRANDS"]:
            path = DATA / "brands" / brand / (name + ".csv")
            rows = read_rows(path, key)
            for row in rows:
                if key == "RELEASE":
                    releases[row["slug"]] = release = row
                else:
                    release = releases[row["release_slug"]]
                curate(row, release, unmatched)
                curated += bool(row["curated_artists"])
            total += len(rows)
            pending.append((path, schema[key], rows))
        path = DATA / "overrides" / (name + "_overrides.csv")
        pending.append((path, schema[key], read_rows(path, key)))
        print(f"{name}: {curated}/{total} with curated artists")
    for args in pending:
        schema["write_csv"](*args)
    print("Studio annotations in curated credits: 0")
    print(f"Unmatched track artist items: {sum(unmatched.values())} (top 10)")
    for name, count in unmatched.most_common(10):
        print(f"{count:4}  {name[:120]}")


if __name__ == "__main__":
    main()
