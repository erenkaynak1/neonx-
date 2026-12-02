#!/usr/bin/env python3
"""Report-only quality audit for the canonical Football XOX player pool.

This deliberately does not modify player data. It checks structural consistency,
rule coverage, duplicate identities/names, missing fields, and source metadata.
It cannot prove that a career claim is historically true; that requires external
match/registration evidence and is reported as an explicit limitation.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "side-games" / "data" / "master"


def args_parser() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--master", type=Path, default=MASTER / "transfermarkt-players.json")
    parser.add_argument("--xox", type=Path, default=MASTER / "xox-players.json")
    parser.add_argument("--rules", type=Path, default=MASTER / "xox-rules.json")
    parser.add_argument("--master-meta", type=Path, default=MASTER / "transfermarkt-meta.json")
    parser.add_argument("--xox-meta", type=Path, default=MASTER / "xox-meta.json")
    parser.add_argument("--corrections", type=Path, default=MASTER / "xox-player-corrections.json")
    parser.add_argument("--supplement", type=Path, default=MASTER / "xox-club-supplement.json")
    parser.add_argument("--sample-size", type=int, default=500)
    parser.add_argument("--out-dir", type=Path, default=ROOT / "artifacts" / "xox-data-audit")
    return parser.parse_args()


def load(path: Path, default: Any = None) -> Any:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def norm(value: Any) -> str:
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(ch for ch in value if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]", "", value.casefold())


def issue(rows: list[dict[str, Any]], severity: str, code: str, player: dict[str, Any] | None,
          detail: str, field: str = "") -> None:
    rows.append({
        "severity": severity,
        "code": code,
        "player_id": (player or {}).get("id", ""),
        "player_name": (player or {}).get("name", ""),
        "field": field,
        "detail": detail,
    })


def main() -> None:
    args = args_parser()
    master = load(args.master)
    xox = load(args.xox)
    rules = load(args.rules)
    master_meta = load(args.master_meta, {})
    xox_meta = load(args.xox_meta, {})
    corrections_doc = load(args.corrections, {"players": {}})
    supplement_doc = load(args.supplement, {"players": {}})

    if not isinstance(master, list) or not isinstance(xox, list) or not isinstance(rules, dict):
        raise SystemExit("Input error: master, XOX and rules must be valid JSON data.")

    findings: list[dict[str, Any]] = []
    master_ids = [p.get("id") for p in master if isinstance(p, dict)]
    xox_ids = [p.get("id") for p in xox if isinstance(p, dict)]
    master_id_set = set(master_ids)
    master_by_id = {str(p.get("id")): p for p in master if isinstance(p, dict)}
    xox_by_id = {str(p.get("id")): p for p in xox if isinstance(p, dict)}

    for pid, count in Counter(master_ids).items():
        if count > 1:
            issue(findings, "critical", "DUPLICATE_MASTER_ID", master_by_id.get(str(pid)),
                  f"Master ID occurs {count} times.", "id")
    for pid, count in Counter(xox_ids).items():
        if count > 1:
            issue(findings, "critical", "DUPLICATE_XOX_ID", xox_by_id.get(str(pid)),
                  f"XOX ID occurs {count} times.", "id")

    allowed_nat = set(rules.get("nationalities") or [])
    allowed_leagues = set(rules.get("leagues") or [])
    allowed_clubs = {c for group in (rules.get("clubs") or {}).values() for c in group}
    condition_counts: Counter[str] = Counter()
    normalized_names: dict[str, list[dict[str, Any]]] = defaultdict(list)

    for player in xox:
        if not isinstance(player, dict):
            issue(findings, "critical", "NON_OBJECT_RECORD", None, "XOX row is not an object.")
            continue
        pid = player.get("id")
        name = str(player.get("name") or "").strip()
        if not isinstance(pid, int) or pid <= 0:
            issue(findings, "critical", "INVALID_ID", player, "Player ID must be a positive integer.", "id")
        if not name:
            issue(findings, "critical", "MISSING_NAME", player, "Player name is empty.", "name")
        if str(pid) not in master_by_id:
            issue(findings, "critical", "ORPHAN_XOX_RECORD", player,
                  "XOX record has no matching master record.", "id")
        if name:
            normalized_names[norm(name)].append(player)

        nationality = player.get("nationality")
        clubs = player.get("clubs") or []
        leagues = player.get("leagues") or []
        if nationality is None:
            issue(findings, "warning", "MISSING_NATIONALITY", player,
                  "Nationality is empty; nationality-condition answers may be missed.", "nationality")
        elif nationality not in allowed_nat:
            issue(findings, "critical", "UNKNOWN_NATIONALITY", player,
                  f"Nationality '{nationality}' is not in the XOX rules.", "nationality")
        else:
            condition_counts[f"nationality:{nationality}"] += 1

        if not isinstance(clubs, list):
            issue(findings, "critical", "INVALID_CLUBS_TYPE", player, "clubs must be an array.", "clubs")
            clubs = []
        if not clubs:
            issue(findings, "warning", "NO_CURATED_CLUB_LINKS", player,
                  "No club condition is linked to this player.", "clubs")
        for club in clubs:
            if club not in allowed_clubs:
                issue(findings, "critical", "UNKNOWN_CLUB", player,
                      f"Club '{club}' is not in the XOX rules.", "clubs")
            else:
                condition_counts[f"club:{club}"] += 1

        if not isinstance(leagues, list):
            issue(findings, "critical", "INVALID_LEAGUES_TYPE", player, "leagues must be an array.", "leagues")
            leagues = []
        if not leagues:
            issue(findings, "warning", "NO_CURATED_LEAGUE_LINKS", player,
                  "No league condition is linked to this player.", "leagues")
        for league in leagues:
            if league not in allowed_leagues:
                issue(findings, "critical", "UNKNOWN_LEAGUE", player,
                      f"League '{league}' is not in the XOX rules.", "leagues")
            else:
                condition_counts[f"league:{league}"] += 1

        master_row = master_by_id.get(str(pid), {})
        if master_row and name and norm(name) != norm(master_row.get("name")):
            issue(findings, "warning", "MASTER_XOX_NAME_DIVERGENCE", player,
                  f"Master name is '{master_row.get('name')}'. Review identity/alias mapping.", "name")
        if master_row and nationality and master_row.get("national_team") and norm(nationality) != norm(
            master_row.get("national_team")
        ):
            issue(findings, "warning", "NATIONALITY_SOURCE_DIVERGENCE", player,
                  f"XOX nationality='{nationality}', master national_team='{master_row.get('national_team')}'. "
                  "This may be an intentional canonical translation; verify the underlying person/country.",
                  "nationality")

    for key, group in normalized_names.items():
        distinct_ids = {p.get("id") for p in group}
        if len(distinct_ids) > 1:
            for player in group:
                issue(findings, "warning", "POSSIBLE_NAMESAKE", player,
                      f"{len(distinct_ids)} distinct player IDs share normalized name '{key}'. "
                      "Not a duplicate unless identity evidence confirms it.", "name")

    for kind, values in (("nationality", allowed_nat), ("league", allowed_leagues), ("club", allowed_clubs)):
        for value in sorted(values):
            if condition_counts[f"{kind}:{value}"] == 0:
                issue(findings, "critical", "EMPTY_RULE_CONDITION", None,
                      f"Configured {kind} condition '{value}' has no players.", kind)

    corrections = corrections_doc.get("players") or {}
    supplement = supplement_doc.get("players") or {}
    for pid, correction in corrections.items():
        if pid not in xox_by_id:
            issue(findings, "warning", "CORRECTION_TARGET_MISSING", None,
                  f"Correction for player ID {pid} does not target the XOX pool.")
        if not str(correction.get("source_url") or "").startswith("https://") or not re.fullmatch(
            r"\d{4}-\d{2}-\d{2}", str(correction.get("verified_at", ""))
        ):
            issue(findings, "critical", "UNSOURCED_CORRECTION", xox_by_id.get(pid),
                  "Correction must include an HTTPS source_url and YYYY-MM-DD verified_at.")
    for pid, clubs in supplement.items():
        if pid not in xox_by_id:
            issue(findings, "warning", "SUPPLEMENT_TARGET_MISSING", None,
                  f"Supplement for player ID {pid} does not target the XOX pool.")
        invalid = set(clubs or []) - allowed_clubs
        if invalid:
            issue(findings, "critical", "SUPPLEMENT_UNKNOWN_CLUB", xox_by_id.get(pid),
                  "Supplement contains non-whitelisted clubs: " + ", ".join(sorted(invalid)))

    # Deterministic stratified sample. This is a review queue, not a proof of accuracy.
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for player in xox:
        if isinstance(player, dict):
            buckets[str(player.get("status") or "unknown")].append(player)
    for rows in buckets.values():
        rows.sort(key=lambda p: hashlib.sha256(str(p.get("id")).encode()).hexdigest())
    sample: list[dict[str, Any]] = []
    statuses = sorted(buckets)
    while len(sample) < args.sample_size and any(buckets.values()):
        for status in statuses:
            if buckets[status] and len(sample) < args.sample_size:
                sample.append(buckets[status].pop(0))
    sample_rows = [{
        "id": p.get("id"), "name": p.get("name"), "status": p.get("status"),
        "nationality": p.get("nationality"), "currentClub": p.get("currentClub"),
        "clubs": p.get("clubs") or [], "leagues": p.get("leagues") or [],
        "review_status": "PENDING_EXTERNAL_VERIFICATION",
    } for p in sample]

    severity_counts = Counter(row["severity"] for row in findings)
    code_counts = Counter(row["code"] for row in findings)
    summary = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": "REPORT_ONLY_NO_PLAYER_DATA_MUTATION",
        "master_player_count": len(master),
        "xox_player_count": len(xox),
        "sample_size": len(sample_rows),
        "master_provider": master_meta.get("provider"),
        "master_generated_at": master_meta.get("generated_at"),
        "master_dataset_last_appearance": master_meta.get("dataset_last_appearance"),
        "xox_generated_at": xox_meta.get("generated_at"),
        "xox_meta_player_count": xox_meta.get("player_count"),
        "master_id_duplicates": len(master_ids) - len(master_id_set),
        "xox_id_duplicates": len(xox_ids) - len(set(xox_ids)),
        "findings_total": len(findings),
        "severity_counts": dict(severity_counts),
        "finding_code_counts": dict(code_counts),
        "external_career_truth_verified": False,
        "limitation": "This audit checks internal consistency only. It does not prove historical club/league appearances.",
    }

    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "audit-summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (args.out_dir / "audit-report.json").write_text(
        json.dumps(findings, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (args.out_dir / "audit-sample-500.json").write_text(
        json.dumps(sample_rows, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    with (args.out_dir / "audit-report.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["severity", "code", "player_id", "player_name", "field", "detail"])
        writer.writeheader()
        writer.writerows(findings)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
