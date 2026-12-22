#!/usr/bin/env python3
"""Check weak Football XOX club links and list the ones that are wrong → xox-club-rejections.json.

Most XOX club links rest on matches: a Transfermarkt appearance (2012+), a Wikidata spell with league
appearances, or the player's current club. Two sources only say that a player *belonged* to a club:

  * the Wikidata club path (`career_clubs`) of players without Transfermarkt match data, and
  * the Transfermarkt transfer list behind `xox-club-supplement.json`.

Both also hold signings who never played (Rijkaard at Sporting, Maignan at PSG), youth and reserve years
(Negredo at Real Madrid B) and loan returns. For every such weak link this script looks for evidence:

  1. English and Turkish Wikipedia infoboxes (senior club rows with league apps),
  2. Wikidata P54 statements with P1350 (league apps),
  3. Transfermarkt transfer dates: a move into the club on or after 2012-07-01 lies inside the
     Transfermarkt match log, so a player with that log and no match for the club never played there.

A link is rejected when no source shows a senior match for the club and at least one source shows that
there was none: 0 apps, only a reserve/youth side of the club, a full infobox career without the club,
or a 2012+ arrival with no logged match. Links without any evidence either way are kept.

Inputs : side-games/data/master/transfermarkt-players.json,
         Transfermarkt transfers.csv.gz (downloaded, or --transfers; the same file as the supplement)
Output : side-games/data/master/xox-club-rejections.json (read by build_xox_master_pool.py and
         build_xox_transfer_supplement.py; run this first). Caches: .tmp-wikipedia/, .tmp-wikidata/.
Content: Wikipedia and Wikidata (figures only; CC BY-SA 4.0 / CC0), Transfermarkt dataset by dcaribou (CC0).
"""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import re
import time
import unicodedata
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import build_wikipedia_infobox as wp
import build_xox_master_pool as xox
import build_xox_transfer_supplement as supplement_builder

ROOT = Path(__file__).resolve().parents[1]
MASTER_DIR = ROOT / "side-games" / "data" / "master"
OUT = MASTER_DIR / "xox-club-rejections.json"
WD_CACHE = ROOT / ".tmp-wikidata" / "club-evidence-p54.json"
TM_FIRST = xox.TRANSFERMARKT_FIRST

# English and Turkish Wikipedia article titles (and common redirects) of the curated clubs.
CLUB_TITLES = {
    "Fenerbahçe": ["Fenerbahçe S.K. (football)", "Fenerbahçe S.K.", "Fenerbahçe SK", "Fenerbahçe (futbol takımı)"],
    "Galatasaray": ["Galatasaray S.K. (football)", "Galatasaray S.K.", "Galatasaray SK", "Galatasaray (futbol takımı)"],
    "Beşiktaş": ["Beşiktaş J.K.", "Beşiktaş JK", "Beşiktaş (futbol takımı)"],
    "Trabzonspor": ["Trabzonspor", "Trabzonspor (futbol takımı)"],
    "Real Madrid": ["Real Madrid CF", "Real Madrid C.F."],
    "Barcelona": ["FC Barcelona", "Futbol Club Barcelona"],
    "Atlético Madrid": ["Atlético Madrid", "Atlético de Madrid", "Club Atlético de Madrid"],
    "Sevilla": ["Sevilla FC", "Sevilla F.C."],
    "Manchester United": ["Manchester United F.C.", "Manchester United FC", "Newton Heath LYR F.C."],
    "Manchester City": ["Manchester City F.C.", "Manchester City FC"],
    "Liverpool": ["Liverpool F.C.", "Liverpool FC"],
    "Arsenal": ["Arsenal F.C.", "Arsenal FC"],
    "Chelsea": ["Chelsea F.C.", "Chelsea FC"],
    "Tottenham Hotspur": ["Tottenham Hotspur F.C.", "Tottenham Hotspur FC"],
    "Newcastle United": ["Newcastle United F.C.", "Newcastle United FC"],
    "Juventus": ["Juventus F.C.", "Juventus FC"],
    "Inter": ["Inter Milan", "F.C. Internazionale Milano", "FC Internazionale Milano", "Internazionale"],
    "AC Milan": ["A.C. Milan", "AC Milan", "Milan"],
    "Roma": ["A.S. Roma", "AS Roma"],
    "Napoli": ["S.S.C. Napoli", "SSC Napoli", "Napoli"],
    "Bayern Münih": ["FC Bayern Munich", "Bayern Munich", "FC Bayern München"],
    "Borussia Dortmund": ["Borussia Dortmund"],
    "Bayer Leverkusen": ["Bayer 04 Leverkusen", "Bayer Leverkusen"],
    "RB Leipzig": ["RB Leipzig"],
    "Paris Saint-Germain": ["Paris Saint-Germain F.C.", "Paris Saint-Germain FC", "Paris Saint-Germain"],
    "Olympique Marseille": ["Olympique de Marseille", "Olympique Marseille"],
    "Olympique Lyon": ["Olympique Lyonnais", "Olympique Lyon"],
    "Ajax": ["AFC Ajax", "Ajax"],
    "PSV": ["PSV Eindhoven", "PSV"],
    "Feyenoord": ["Feyenoord", "Feyenoord Rotterdam"],
    "Benfica": ["S.L. Benfica", "SL Benfica", "Sport Lisboa e Benfica", "Benfica"],
    "Porto": ["FC Porto", "F.C. Porto"],
    "Sporting CP": ["Sporting CP", "Sporting Clube de Portugal", "Sporting Lisbon"],
}
# Distinctive words per club: a row that holds one but is not the club itself is either its reserve/youth
# side (Real Madrid Castilla, Jong Ajax, Bayern Munich II) or an unknown spelling/namesake.
CLUB_WORDS = {
    "Fenerbahçe": ["fenerbahce"], "Galatasaray": ["galatasaray"], "Beşiktaş": ["besiktas"], "Trabzonspor": ["trabzonspor"],
    "Real Madrid": ["realmadrid"], "Barcelona": ["barcelona"], "Atlético Madrid": ["atleticomadrid", "atleticodemadrid", "atleticoaviacion"],
    "Sevilla": ["sevilla"], "Manchester United": ["manchesterunited", "newtonheath"], "Manchester City": ["manchestercity"],
    "Liverpool": ["liverpool"], "Arsenal": ["arsenal"], "Chelsea": ["chelsea"], "Tottenham Hotspur": ["tottenham"],
    "Newcastle United": ["newcastleunited"], "Juventus": ["juventus"], "Inter": ["internazionale", "intermilan", "ambrosiana"],
    "AC Milan": ["acmilan", "milanac"], "Roma": ["asroma"], "Napoli": ["napoli"], "Bayern Münih": ["bayernmunich", "bayernmunchen"],
    "Borussia Dortmund": ["dortmund"], "Bayer Leverkusen": ["leverkusen"], "RB Leipzig": ["rbleipzig", "rasenballsport"],
    "Paris Saint-Germain": ["parissaintgermain", "parissg"], "Olympique Marseille": ["marseille"], "Olympique Lyon": ["lyon"],
    "Ajax": ["ajax"], "PSV": ["psv"], "Feyenoord": ["feyenoord"], "Benfica": ["benfica"], "Porto": ["fcporto", "porto"],
    "Sporting CP": ["sportingcp", "sportingclubedeportugal", "sportinglisbon"],
}


def key(value: Any) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"\((?:football|futbol takimi|soccer|association football)\)", "", text)
    return re.sub(r"[^a-z0-9]", "", text)


CLUB_KEYS: dict[str, str] = {}
for _club, _names in CLUB_TITLES.items():
    for _name in [*_names, _club, *xox.CLUB_ALIASES.get(_club, []), *xox.WIKIDATA_CLUB_LABELS.get(_club, [])]:
        CLUB_KEYS.setdefault(key(_name), _club)
RESERVE = re.compile(r"(\s(B|C|II|III)$|\bU-?\d{2}s?\b|\bUnder[- ]?\d{2}\b|\bYouth\b|\bAcadem|\bJuvenil|\bPrimavera\b|"
                     r"\bReserves?\b|\bCastilla\b|\bAtl[eè]tic\b|\bSevilla Atl[eé]tico\b|^Jong\b|\bNext Gen\b|\bAmateure?\b|\bJugend\b|\bA2\b|"
                     r"\bgençlik\b|\bPAF\b|\bAkademi)", re.I)
WOMEN = re.compile(r"women|ladies|f[eé]minin|femen|frauen|kadın|\bW\.?F\.?C\b", re.I)


def classify_row(*names: str) -> tuple[str | None, str]:
    """(curated club, kind) for an infobox/Wikidata club row. kind: 'senior' (the club itself), 'reserve'
    (its B/youth side: Real Madrid Castilla, Jong Ajax), 'unclear' (holds the club's word but is neither,
    e.g. an old or unknown spelling). (None, '') when unrelated."""
    names = [n for n in names if n]
    if any(WOMEN.search(n) or "national" in n.lower() for n in names):
        return None, ""
    # The link may name the first team while the row is its reserve side ([[Paris Saint-Germain FC|Paris Saint-Germain II]]).
    reserve = any(RESERVE.search(n) for n in names)
    for name in names:
        club = CLUB_KEYS.get(key(name))
        if club and not reserve:
            return club, "senior"
    for name in names:
        for club, words in CLUB_WORDS.items():
            if any(word in key(name) for word in words):
                return club, "reserve" if reserve else "unclear"
    return None, ""


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser()
    ap.add_argument("--transfers", type=Path, help="local transfers.csv(.gz); downloaded when omitted")
    ap.add_argument("--budget-minutes", type=float, default=60)
    ap.add_argument("--output", type=Path, default=OUT)
    return ap.parse_args()


def transfer_rows(path: Path | None) -> dict[int, list[dict[str, str]]]:
    if path:
        handle = path.open("rb")
    else:
        request = urllib.request.Request(supplement_builder.SOURCE_URL, headers={"User-Agent": wp.UA})
        handle = io.BytesIO(urllib.request.urlopen(request, timeout=180).read())
    gz = path is None or path.suffix.lower() == ".gz"
    out: dict[int, list[dict[str, str]]] = defaultdict(list)
    with handle:
        for row in supplement_builder._rows_from_binary(handle, gz):
            try:
                out[int(row.get("player_id") or "")].append(row)
            except ValueError:
                continue
    return out


def strong_clubs(player: dict[str, Any]) -> set[str]:
    clubs = {xox.CLUB_ID_MAP[int(v)] for v in player.get("club_ids") or [] if int(v) in xox.CLUB_ID_MAP}
    for spell in player.get("xox_career_stints") or []:
        apps = spell.get("apps")
        club = xox.STINT_CLUB_INDEX.get(xox.norm(spell.get("club")))
        if club and isinstance(apps, (int, float)) and not isinstance(apps, bool) and apps > 0:
            clubs.add(club)
    current = xox.CLUB_INDEX.get(xox.norm(player.get("current_club")))
    if current:
        clubs.add(current)
    return clubs


def weak_links(master: list[dict[str, Any]], supplement: dict[str, list[str]]) -> dict[int, dict[str, str]]:
    """player id → {club: origin} for links that rest on club membership only."""
    out: dict[int, dict[str, str]] = defaultdict(dict)
    for player in master:
        strong = strong_clubs(player)
        if not player.get("club_ids"):
            for club in xox.mapped_values(player.get("clubs") or [], xox.CLUB_INDEX, set(xox.CLUB_ID_MAP.values())):
                if club not in strong:
                    out[int(player["id"])][club] = "wikidata_path"
        for club in supplement.get(str(player["id"]), []):
            if club not in strong:
                out[int(player["id"])].setdefault(club, "transfer")
    return dict(out)


def sparql(query: str) -> list[dict[str, Any]]:
    for attempt in range(6):
        try:
            r = wp.session.post("https://query.wikidata.org/sparql", data={"query": query},
                                headers={"Accept": "application/sparql-results+json"}, timeout=120)
            if r.status_code == 200:
                return r.json()["results"]["bindings"]
        except (wp.requests.RequestException, ValueError):
            pass
        time.sleep(5 * (attempt + 1))
    raise RuntimeError("Wikidata query service keeps failing")


def wikidata_spells(qids: list[str]) -> dict[str, list[dict[str, Any]]]:
    cache = json.loads(WD_CACHE.read_text()) if WD_CACHE.exists() else {}
    todo = [q for q in qids if q not in cache]
    for i in range(0, len(todo), 150):
        part = todo[i:i + 150]
        rows = sparql(f"""SELECT ?p ?team ?teamLabel ?apps WHERE {{ VALUES ?p {{ {' '.join('wd:' + q for q in part)} }}
          ?p p:P54 ?st . ?st ps:P54 ?team . OPTIONAL {{ ?st pq:P1350 ?apps }}
          SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }} }}""")
        for q in part:
            cache[q] = []
        for row in rows:
            apps = row.get("apps", {}).get("value")
            cache[row["p"]["value"].rsplit("/", 1)[1]].append(
                {"team": row.get("teamLabel", {}).get("value", ""), "apps": int(float(apps)) if apps else None})
        time.sleep(1)
    WD_CACHE.parent.mkdir(exist_ok=True)
    WD_CACHE.write_text(json.dumps(cache, ensure_ascii=False))
    return {q: cache.get(q, []) for q in qids}


def infobox_rows(box: dict[str, Any] | None) -> list[dict[str, Any]]:
    return [] if not box else [{"team": c.get("club") or "", "label": c.get("label") or "", "apps": c.get("apps")}
                               for c in box.get("clubs", [])]


def verdict(club: str, player: dict[str, Any], sources: dict[str, list[dict[str, Any]]],
            transfers: list[dict[str, str]]) -> tuple[str, str]:
    """('keep'|'reject', reason). A senior match anywhere keeps the link; then 0 apps, a reserve-only row,
    a match-free 2012+ spell or a full infobox without the club reject it; a Wikidata spell without an
    apps figure keeps it only when nothing speaks against it."""
    zero, reserve, unclear, listed = [], [], [], []
    for source, rows in sources.items():
        for row in rows:
            hit, kind = classify_row(row.get("team", ""), row.get("label", ""))
            if hit != club:
                continue
            if kind == "reserve":
                reserve.append(source)
            elif kind == "unclear":
                unclear.append(source)
            elif row.get("apps") is not None and row["apps"] > 0:
                return "keep", f"{source}: {row['apps']} senior apps"
            elif row.get("apps") == 0:
                zero.append(source)
            else:
                listed.append(source)
    if zero:
        return "reject", f"0 senior apps ({', '.join(sorted(set(zero)))})"
    if unclear or set(listed) - {"wikidata"}:
        # An infobox row for the club without a figure (a new spell) or a spelling we cannot place.
        return "keep", "unclear row" if unclear else "listed in an infobox without apps"
    if reserve:
        return "reject", f"only a reserve/youth side ({', '.join(sorted(set(reserve)))})"
    if player.get("club_ids"):
        side = lambda r, end: supplement_builder.canonical_club(r.get(f"{end}_club_id"), r.get(f"{end}_club_name"))
        arrivals = sorted(r["transfer_date"] for r in transfers if side(r, "to") == club)
        departures = sorted(r["transfer_date"] for r in transfers if side(r, "from") == club)
        # The whole spell lies inside the match log: the first move in is 2012-07 or later, comes before the
        # log ends (a 2026 summer signing has not had the chance to play yet) and no earlier move out shows
        # an older spell (an academy player loaned out and back).
        if (arrivals and TM_FIRST <= arrivals[0] < xox.TRANSFERMARKT_LAST
                and not (departures and departures[0] < arrivals[0])):
            return "reject", f"joined {arrivals[0]}, no match in the Transfermarkt log"
    full = [s for s in ("enwiki", "trwiki") if len(sources.get(s) or []) >= 2]
    if full:
        return "reject", f"not in the senior career ({', '.join(full)})"
    if listed:
        return "keep", "Wikidata spell without apps"
    return "keep", "no evidence either way"


def main() -> None:
    args = parse_args()
    deadline = time.time() + args.budget_minutes * 60
    master = json.loads((MASTER_DIR / "transfermarkt-players.json").read_text(encoding="utf-8"))
    transfers = transfer_rows(args.transfers)
    # The unfiltered transfer clubs (what build_xox_transfer_supplement.py finds before it drops rejections),
    # so a rejected link stays rejected on the next run.
    supplement = {str(pid): sorted({club for r in rows for end in ("from", "to")
                                    if (club := supplement_builder.canonical_club(r.get(f"{end}_club_id"), r.get(f"{end}_club_name")))})
                  for pid, rows in transfers.items()}
    by_id = {int(p["id"]): p for p in master}
    weak = weak_links(master, supplement)
    print(f"weak links: {sum(len(v) for v in weak.values())} for {len(weak)} players")

    qids = sorted({by_id[i]["wikidata_id"] for i in weak if by_id[i].get("wikidata_id")})
    wd_rows = wikidata_spells(qids)
    titles = wp.enwiki_titles(qids)
    en = wp.fetch_infoboxes(sorted(set(titles.values())), deadline)
    turkish = {i for i, links in weak.items() if set(links) & {"Fenerbahçe", "Galatasaray", "Beşiktaş", "Trabzonspor"}}
    tr_titles = wp.enwiki_titles(sorted({by_id[i]["wikidata_id"] for i in turkish if by_id[i].get("wikidata_id")}),
                                 "https://tr.wikipedia.org/")
    tr = wp.fetch_infoboxes(sorted(set(tr_titles.values())), deadline, api=wp.TR_API, parser=wp.parse_tr,
                            cache_name="tr-lead-cache.json")

    rejected: dict[str, dict[str, str]] = {}
    tally: dict[str, int] = defaultdict(int)
    decisions: list[dict[str, Any]] = []
    for pid, links in sorted(weak.items()):
        player = by_id[pid]
        q = player.get("wikidata_id")
        sources = {"enwiki": infobox_rows(en.get(titles.get(q, ""))), "trwiki": infobox_rows(tr.get(tr_titles.get(q, ""))),
                   "wikidata": wd_rows.get(q, [])}
        for club, origin in sorted(links.items()):
            decision, reason = verdict(club, player, sources, transfers.get(pid, []))
            tally[f"{origin}:{decision}"] += 1
            if decision == "reject":
                rejected.setdefault(str(pid), {})[club] = reason
            decisions.append({"id": pid, "name": player["name"], "club": club, "origin": origin,
                              "decision": decision, "reason": reason})
    payload = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "policy": "A club link from club membership alone (Wikidata club path, Transfermarkt transfer) is dropped when no "
                  "source shows a senior match for the club and one source shows there was none.",
        "sources": ["English Wikipedia infobox", "Turkish Wikipedia infobox", "Wikidata P54/P1350",
                    supplement_builder.SOURCE_URL],
        "checked": dict(sorted(tally.items())),
        "rejected_link_count": sum(len(v) for v in rejected.values()),
        "players": {pid: {"name": by_id[int(pid)]["name"], "clubs": clubs} for pid, clubs in rejected.items()},
    }
    (ROOT / ".tmp-wikipedia" / "club-evidence-decisions.json").write_text(json.dumps(decisions, ensure_ascii=False, indent=0))
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in payload.items() if k != "players"}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
