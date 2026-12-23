#!/usr/bin/env python3
"""Build a compact Football XOX club-history supplement from Transfermarkt transfers.

The main XOX pool is derived from official appearance history. Transfermarkt also
publishes a transfers table that reaches careers/periods not always represented
by the tracked match set. This builder keeps only transfers touching clubs that
are valid XOX conditions and emits a small player_id -> clubs map. Clubs are matched by Transfermarkt
club ID; links that build_xox_club_evidence.py rejected (signed but never played a senior match: youth,
reserve and loan-return moves) are left out.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import BinaryIO, Iterable

import build_xox_master_pool as xox


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = ROOT / "side-games" / "data" / "master" / "xox-club-supplement.json"
REJECTIONS = ROOT / "side-games" / "data" / "master" / "xox-club-rejections.json"
SOURCE_URL = "https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data/transfers.csv.gz"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, help="Optional local transfers.csv or transfers.csv.gz")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    return parser.parse_args()


def canonical_club(raw_id: object, raw_name: object) -> str | None:
    try:
        club_id = int(str(raw_id or "").strip())
    except (TypeError, ValueError):
        club_id = None
    if club_id is not None:
        # A Transfermarkt ID is decisive: "Liverpool FC" with another ID is Liverpool of Montevideo,
        # "Inter" or "Juventus FC" with another ID a namesake amateur side.
        return xox.CLUB_ID_MAP.get(club_id)
    return xox.CLUB_INDEX.get(xox.norm(raw_name))


def _rows_from_binary(handle: BinaryIO, gzipped: bool) -> Iterable[dict[str, str]]:
    raw = gzip.GzipFile(fileobj=handle) if gzipped else handle
    text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
    yield from csv.DictReader(text)


def rows(args: argparse.Namespace) -> Iterable[dict[str, str]]:
    if args.input:
        with args.input.open("rb") as handle:
            yield from _rows_from_binary(handle, args.input.suffix.lower() == ".gz")
        return
    request = urllib.request.Request(SOURCE_URL, headers={"User-Agent": "NEON-XI-XOX/1.0"})
    with urllib.request.urlopen(request, timeout=180) as response:
        yield from _rows_from_binary(response, True)


def load_rejections(path: Path = REJECTIONS) -> dict[int, set[str]]:
    """player id → clubs that build_xox_club_evidence.py found he never played a senior match for."""
    if not path.exists():
        return {}
    players = json.loads(path.read_text(encoding="utf-8")).get("players", {})
    return {int(pid): set(entry.get("clubs", {})) for pid, entry in players.items()}


def build(args: argparse.Namespace) -> dict[str, object]:
    evidence: dict[int, set[str]] = defaultdict(set)
    transfer_rows = 0
    matched_rows = 0
    for row in rows(args):
        transfer_rows += 1
        try:
            player_id = int(str(row.get("player_id") or "").strip())
        except (TypeError, ValueError):
            continue
        matched = False
        for prefix in ("from", "to"):
            club = canonical_club(row.get(f"{prefix}_club_id"), row.get(f"{prefix}_club_name"))
            if club:
                evidence[player_id].add(club)
                matched = True
        if matched:
            matched_rows += 1

    rejections = load_rejections()
    dropped = 0
    for player_id, clubs in evidence.items():
        wrong = clubs & rejections.get(player_id, set())
        dropped += len(wrong)
        clubs -= wrong
    players = {str(player_id): sorted(clubs) for player_id, clubs in sorted(evidence.items()) if clubs}
    payload: dict[str, object] = {
        "version": 1,
        "source": SOURCE_URL,
        "policy": "Supplement XOX curated-club history with Transfermarkt senior transfer records; appearance/current-club evidence remains primary. Links in xox-club-rejections.json (no senior match) are left out.",
        "transfer_rows_scanned": transfer_rows,
        "matching_transfer_rows": matched_rows,
        "rejected_links_dropped": dropped,
        "player_count": len(players),
        "players": players,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return payload


if __name__ == "__main__":
    result = build(parse_args())
    print(json.dumps({key: value for key, value in result.items() if key != "players"}, ensure_ascii=False, indent=2))
