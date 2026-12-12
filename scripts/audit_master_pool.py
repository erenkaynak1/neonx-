#!/usr/bin/env python3
"""Weekly data-quality report for the master player pool that feeds the side games.

Writes side-games/data/master/quality-report.json: field coverage (all players, by status and for the
3,000 best-known), and counts plus the best-known examples of each kind of suspect record. It never
changes the pool; the builders and merge_wikidata_master.py do the fixing, this shows what is left.

Run: python scripts/audit_master_pool.py [--master PATH] [--output PATH]
"""
from __future__ import annotations

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "side-games" / "data" / "master" / "transfermarkt-players.json"
OUTPUT = ROOT / "side-games" / "data" / "master" / "quality-report.json"

FIELDS = (
    "current_club", "career_clubs", "career_goals", "career_appearances", "career_assists",
    "career_yellow_cards", "career_red_cards", "international_caps", "international_goals",
    "world_cups", "superlig_appearances", "height_cm", "birth_date", "foot", "wikidata_id",
)
WHOLE_CAREER = {"wikidata_league", "wikipedia_infobox"}
EXAMPLES = 12

# Club-name words that differ between Transfermarkt and Wikidata spellings ("Beşiktaş Jimnastik Kulübü" vs
# "Beşiktaş J.K."), dropped before two names are compared.
CLUB_NOISE = re.compile(
    r"\b(fc|f c|cf|c f|afc|sc|s c|ac|as|ss|ssc|sk|s k|jk|j k|bk|club|clube|de|del|da|do|futbol|football|"
    r"fussball|calcio|spor|kulubu|jimnastik|sad|cd|ud|rcd|sl|s l|sv|vfl|vfb|tsg|fk|nk|pfc|pfk|if|ik|ff|"
    r"united|city|athletic|atletico|sporting|real|royal|racing|1909|1907|1899|1900|1904|1910)\b")


def club_key(name: str) -> str:
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"[^a-z0-9 ]", " ", text)
    return re.sub(r"\s+", "", CLUB_NOISE.sub(" ", text))


def same_club(a: str, keys: set[str]) -> bool:
    k = club_key(a)
    return bool(k) and any(k == other or (len(k) >= 4 and len(other) >= 4 and (k in other or other in k)) for other in keys)


def filled(value: Any) -> bool:
    return value not in (None, "", [])


def coverage(players: list[dict[str, Any]]) -> dict[str, float]:
    n = max(1, len(players))
    return {field: round(100 * sum(1 for p in players if filled(p.get(field))) / n, 1) for field in FIELDS}


def year(value: Any) -> int | None:
    return int(value[:4]) if isinstance(value, str) and re.match(r"\d{4}-\d{2}-\d{2}$", value) else None


def audit(players: list[dict[str, Any]]) -> dict[str, Any]:
    by_status: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for p in players:
        by_status[p.get("status") or "unknown"].append(p)
    best_known = sorted(players, key=lambda p: -float(p.get("recognition_score") or 0))[:3000]
    this_year = datetime.now(timezone.utc).year
    issues: dict[str, list[tuple[float, dict[str, Any]]]] = defaultdict(list)

    def flag(kind: str, p: dict[str, Any], **detail: Any) -> None:
        issues[kind].append((float(p.get("recognition_score") or 0), {"id": p["id"], "name": p.get("name"), **detail}))

    for p in players:
        career = p.get("career_clubs") or []
        keys = {club_key(c) for c in career} - {""}
        born = year(p.get("birth_date"))
        goals, apps = p.get("career_goals"), p.get("career_appearances")
        caps, int_goals = p.get("international_caps"), p.get("international_goals")
        if p.get("birth_date") is not None and born is None:
            flag("invalid_birth_date", p, birth_date=p.get("birth_date"))
        if keys and p.get("status") == "active" and p.get("current_club") and not same_club(p["current_club"], keys):
            flag("current_club_missing_from_career_clubs", p, current_club=p["current_club"], career_tail=career[-3:])
        missing = [c for c in (p.get("clubs") or []) if keys and not same_club(c, keys)]
        if missing:
            flag("appearance_club_missing_from_career_clubs", p, clubs=missing)
        if p.get("position") == "Goalkeeper" and goals is not None and goals > 20 and goals > 0.1 * max(apps or 0, 1):
            flag("goalkeeper_with_striker_goals", p, goals=goals, appearances=apps)
        if born and caps and this_year - born <= 21 and caps >= 15:
            flag("young_player_with_many_caps_check_youth_caps", p, birth_date=p.get("birth_date"), caps=caps)
        if apps is not None and apps > 1000:
            flag("over_1000_league_appearances", p, appearances=apps, source=p.get("career_stats_source"))
        if caps is not None and int_goals is not None and int_goals > caps:
            flag("more_international_goals_than_caps", p, caps=caps, goals=int_goals)
        if goals is not None and p.get("career_stats_source") not in WHOLE_CAREER and born and born < 1992:
            flag("partial_career_totals_for_pre_2012_debutant", p, goals=goals, appearances=apps,
                 source=p.get("career_stats_source"))
        if p.get("status") == "active" and born and this_year - born >= 44:
            flag("active_player_aged_44_plus", p, birth_date=p.get("birth_date"), current_club=p.get("current_club"))

    names = Counter(p.get("name") for p in players)
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "player_count": len(players),
        "career_stats_source": dict(Counter(str(p.get("career_stats_source")) for p in players).most_common()),
        "coverage_percent": {
            "all": coverage(players),
            "best_known_3000": coverage(best_known),
            **{f"status_{status}": coverage(group) for status, group in sorted(by_status.items())},
        },
        "duplicate_names": sum(1 for count in names.values() if count > 1),
        "issues": {
            kind: {"count": len(rows), "best_known_examples": [row for _, row in sorted(rows, key=lambda r: -r[0])[:EXAMPLES]]}
            for kind, rows in sorted(issues.items(), key=lambda item: -len(item[1]))
        },
        "notes": {
            "current_club_missing_from_career_clubs": "Usually a recent transfer that Wikidata has not recorded yet, or a "
                                                      "club spelled very differently in the two sources.",
            "appearance_club_missing_from_career_clubs": "A club in the 2012+ appearance log that the Wikidata club path lacks. "
                                                         "XOX unions both lists, so these clubs still count there.",
            "young_player_with_many_caps_check_youth_caps": "Transfermarkt reports caps for a player's current national team, "
                                                            "which can be an under-21 side; merge_wikidata_master.py replaces "
                                                            "them when Wikidata or Wikipedia lists the youth and senior caps.",
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--master", type=Path, default=MASTER)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    report = audit(json.loads(args.master.read_text(encoding="utf-8")))
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({kind: data["count"] for kind, data in report["issues"].items()}, indent=1))


if __name__ == "__main__":
    main()
