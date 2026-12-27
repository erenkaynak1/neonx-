#!/usr/bin/env python3
"""Apply post-dataset club moves to the master player pool.

The Transfermarkt dataset (dcaribou) stops at its last snapshot, so summer-window
moves after it are missing from `current_club`. Moves are taken from Wikidata (open
P54 spell that started after the dataset cutoff, joined by the Wikidata ID already on
the master record) and kept only when the player's English Wikipedia infobox names
the same current club (or, marked "source": "wikidata+manual", were confirmed by hand
when Wikipedia could not be reached). The confirmed list lives in
side-games/data/master/current-club-updates.json; this script only applies it.

Changes per player: current_club, current_league, clubs / club_ids (new club
appended), current_club_source, current_club_since, current_club_loan.
club_count and career_clubs are untouched: they already come from Wikidata history.

The weekly master refresh (.github/workflows/update-transfermarkt-master-pool.yml)
rebuilds the master from the dataset, so it runs this script right after the merge
steps; otherwise every refresh would drop these moves again.

Afterwards rebuild the derived pools:
  python3 scripts/build_xox_master_pool.py
  python3 scripts/build_higher_lower_pool.py
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "side-games" / "data" / "master" / "transfermarkt-players.json"
UPDATES = ROOT / "side-games" / "data" / "master" / "current-club-updates.json"


def eligible(player, move, cutoff, today, verified=""):
    start = date.fromisoformat(move["start"])
    # The December review also confirms 14 May/June moves before the snapshot.
    evidence = max(move["start"], verified)
    return (start <= today and evidence >= max(cutoff, player.get("last_appearance") or "")
            and move["start"] > (player.get("current_club_since") or "")
            and evidence > (player.get("current_club_checked") or ""))


def main() -> None:
    master = json.loads(MASTER.read_text(encoding="utf-8"))
    doc = json.loads(UPDATES.read_text(encoding="utf-8"))
    by_id = {int(p["id"]): p for p in master}
    cutoff = json.loads(MASTER.with_name("transfermarkt-meta.json").read_text())["dataset_last_appearance"]
    today = date.today()
    applied = missing = skipped = 0
    for u in doc["updates"]:
        p = by_id.get(int(u["id"]))
        if p is None:
            missing += 1
            continue
        if not eligible(p, u, cutoff, today, doc["generated_at"]):
            skipped += 1
            continue
        p.pop("current_club_checked", None)
        p["current_club"] = u["to"]
        p["current_league"] = u.get("league")
        clubs = list(p.get("clubs") or [])
        if u["to"] not in clubs:
            clubs.append(u["to"])
        p["clubs"] = clubs
        if u.get("to_tm") is not None:
            ids = set(int(x) for x in (p.get("club_ids") or []))
            ids.add(int(u["to_tm"]))
            p["club_ids"] = sorted(ids)
        p["current_club_source"] = u.get("source") or "wikidata+wikipedia"
        p["current_club_since"] = u["start"]
        p["current_club_loan"] = bool(u.get("loan"))
        applied += 1
    MASTER.write_text(json.dumps(master, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"applied {applied}, missing {missing}, skipped by date {skipped}")


if __name__ == "__main__":
    main()
