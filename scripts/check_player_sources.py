#!/usr/bin/env python3
"""Cross-source check of every field the side games read, for every player in the master pool.

Runs in the weekly pool workflow after the merge and Süper Lig steps, while the raw sources are still on disk:

  * Transfermarkt (dcaribou DuckDB): the raw profile (birth date, height, caps, nationality, position), the
    appearance log (goals, assists, cards since 2012/13) and the match-event log (goal, assist and card events).
  * Wikidata (.tmp-wikidata/wikidata-supplement.json): birth date, height, citizenship, positions, club spells
    with league apps/goals, national-team spells.
  * Wikipedia infoboxes, English and Turkish (.tmp-wikipedia/infobox.json): club apps/goals, caps, height.
  * Reep (.tmp-reep/links.json): birth date and height from other providers.

Each field gets one of: agree, conflict, single source, missing. The pool is changed only where the sources
themselves settle it:

  * international caps/goals of a retired player: when Wikidata and an infobox agree (within one match)
    and the pool's figure is different, the agreed figure is used. Active players keep the highest figure,
    because every source lags behind the current one.
  * assists and cards (2012/13 onwards): the appearance log and the match-event log are both Transfermarkt's,
    so a disagreement is reported, never settled. In the appearance log a second yellow counts as a yellow card
    and not as a red one (red_cards are straight reds), so the events are counted the same way; the number of
    second yellows is reported beside each red-card finding.

Players are grouped in the order the checks are reviewed: Süper Lig players (current and former), then the
3,000 best-known others, then the rest. Output: side-games/data/master/source-check.json.
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from merge_wikidata_master import (  # noqa: E402
    MAX_CAPS, MAX_CLUBS, WOMEN_TEAM, YOUTH_NT, first_team, iso_date, senior_national,
)

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "side-games" / "data" / "master" / "transfermarkt-players.json"
OUT = ROOT / "side-games" / "data" / "master" / "source-check.json"
DUCKDB = ROOT / ".tmp-transfermarkt.duckdb"
SUPPLEMENT = ROOT / ".tmp-wikidata" / "wikidata-supplement.json"
INFOBOX = ROOT / ".tmp-wikipedia" / "infobox.json"
REEP = ROOT / ".tmp-reep" / "links.json"

BEST_KNOWN = 3000
FINDINGS_CAP = 1500
MIN_CLUB_APPS = 3
GROUPS = ("superlig", "best_known", "rest")
WHOLE_CAREER = {"wikidata_league", "wikipedia_infobox"}
COUNTRY_ALIASES = {
    "turkiye": "turkey", "turkey": "turkey", "unitedstates": "unitedstatesofamerica", "usa": "unitedstatesofamerica",
    "korearepublic": "southkorea", "koreasouth": "southkorea", "koreanorth": "northkorea", "southkorea": "southkorea", "czechia": "czechrepublic", "ivorycoast": "cotedivoire",
    "cotedivoire": "cotedivoire", "drcongo": "democraticrepublicofthecongo", "congodr": "democraticrepublicofthecongo",
    "bosniaherzegovina": "bosniaandherzegovina", "northmacedonia": "northmacedonia", "macedonia": "northmacedonia",
    "capeverde": "caboverde", "caboverde": "caboverde", "ireland": "republicofireland", "republicofireland": "republicofireland",
    "kingdomofthenetherlands": "netherlands", "peoplesrepublicofchina": "china", "chinapr": "china",
}
UK_NATIONS = {"england", "scotland", "wales", "northernireland"}


def key(text: str | None) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z]", "", s)
    return COUNTRY_ALIASES.get(s, s)


CLUB_STOP = {
    "fc", "cf", "sc", "sk", "jk", "ac", "as", "fk", "pfk", "pfc", "afc", "cd", "ud", "ss", "ssc", "sv", "vfl", "vfb", "tsv", "bk",
    "if", "ik", "kv", "krc", "rsc", "sm", "rcd", "ca", "cp", "sl", "sad", "spa", "nk", "hnk", "gnk", "fsv", "osc", "losc", "us",
    "club", "football", "futbol", "fussball", "calcio", "clube", "de", "da", "do", "del", "der", "di", "the", "and", "y", "e",
    "royal", "sporting", "jimnastik", "kulubu", "spor", "stade", "association", "athletic", "sport", "sports",
    "fotboll", "fotbollforening", "fodbold", "fotballforening", "idrottsforening", "gymnastikforening", "ao", "rfk", "tov",
}
CLUB_TRANSLIT = {"moskva": "moscow", "munchen": "munich", "milano": "milan", "lisboa": "lisbon", "kobenhavn": "copenhagen",
                 "praha": "prague", "beograd": "belgrade", "bucuresti": "bucharest", "kiev": "kyiv", "internazionale": "inter",
                 "sankt": "saint", "st": "saint", "olympiakos": "olympiacos", "lyonnais": "lyon", "warszawa": "warsaw",
                 "thessalonikis": "thessaloniki", "wien": "vienna", "zurich": "zurich", "sevilla": "sevilla",
                 "dinamo": "dynamo", "fenerbahce": "fenerbahce", "basaksehir": "basaksehir"}
# Transfermarkt writes some clubs under their full legal names.
CLUB_NAMES = {"athlitiki enosi konstantinoupoleos": "aek athens", "panthessalonikios athlitikos omilos konstantinoupoliton": "paok",
              "istanbul basaksehir": "basaksehir", "medipol basaksehir": "basaksehir", "allmanna idrottsklubben": "aik",
              "omilos filathlon irakliou": "ofi crete", "volou neos podosferikos syllogos": "volos", "nuremberg": "nurnberg",
              "club internacional de futbol miami": "inter miami", "athlitiki enosi kifisias": "kifisia",
              "sonderjyske fodbold": "sonderjyske", "fortuna sittardia combinatie": "fortuna sittard",
              "red star belgrade": "crvena zvezda", "fk crvena zvezda": "crvena zvezda", "aalborg bk": "aab",
              "los angeles galaxy": "la galaxy", "fcv farul constanta": "farul constanta",
              "football club internazionale milano": "internazionale", "internazionale milano": "internazionale",
              "inter milan": "internazionale"}
LETTERS = str.maketrans({"ı": "i", "æ": "ae", "Æ": "ae", "ø": "o", "Ø": "o", "ß": "ss", "đ": "d", "Đ": "d", "ł": "l",
                         "Ł": "l", "œ": "oe", "þ": "th", "ð": "d"})
# Words many clubs share: a match on them alone says nothing.
COMMON_CLUB_WORDS = {"united", "city", "real", "atletico", "dynamo", "inter", "olympique", "olympic", "racing", "deportivo",
                     "union", "saint", "rovers", "wanderers", "town", "county", "albion", "academy", "national", "nacional",
                     "central", "spartak", "lokomotiv", "torpedo", "metalurg", "shakhtar", "red", "star", "young", "boys",
                     "rapid", "sparta", "slavia", "olimpia", "independiente", "universidad", "esporte", "clube", "futebol"}


def club_tokens(name: str | None) -> frozenset[str]:
    import unicodedata
    s = unicodedata.normalize("NFKD", (name or "").translate(LETTERS)).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\(.*?\)", " ", s).replace(".", "")
    for full, short in CLUB_NAMES.items():
        s = s.replace(full, short)
    words = [CLUB_TRANSLIT.get(w, w) for w in re.findall(r"[a-z]+", s)]
    return frozenset(w for w in words if w not in CLUB_STOP and len(w) > 1)


RARE_TOKENS: set[str] = set()  # words that name one club only ("zenit", "kasimpasa"), filled from the pool


def same_club(a: frozenset[str], b: frozenset[str]) -> bool:
    """Two names of one club: after dropping legal forms and filler words, one name's words are all in the other
    ("Atlético de Madrid" / "Atlético Madrid", "Beşiktaş Jimnastik Kulübü" / "Beşiktaş J.K."), or both carry a
    word that only one club in the pool uses ("Zenit Sankt-Peterburg" / "Zenit Saint Petersburg", "Montpellier HSC" /
    "Montpellier Hérault SC"); a city name shared by several clubs ("Madrid") is not enough."""
    shared = (a & b) - COMMON_CLUB_WORDS
    return bool(a and b) and (a <= b or b <= a or bool(shared & RARE_TOKENS))


def maybe_same_club(a: frozenset[str], b: frozenset[str]) -> bool:
    """Weaker than same_club: the names share a distinctive word, or one starts like the other ("kifisias" /
    "kifisia", "krylya" / "krylia" don't, "sovetov" does). Such a club is not counted as a new spell, because it
    may be the same club under another spelling; it is listed instead."""
    for x in a - COMMON_CLUB_WORDS:
        for y in b - COMMON_CLUB_WORDS:
            if len(x) >= 4 and len(y) >= 4 and (x == y or (len(x) >= 5 and len(y) >= 5 and x[:5] == y[:5])):
                return True
    return False


def learn_rare_tokens(master: list[dict[str, Any]]) -> None:
    """A word is rare when the club names that carry it are all one name: every such name shares its other words
    too. Counted over distinct word sets, so spelling variants of one club ("Zenit", "Zenit Saint Petersburg")
    count as up to a few, while "madrid" or "united" appear in dozens."""
    names: set[frozenset[str]] = set()
    for p in master:
        for c in (p.get("clubs") or []) + (p.get("career_clubs") or []):
            t = club_tokens(c)
            if t:
                names.add(t)
    df = Counter(w for t in names for w in t)
    RARE_TOKENS.clear()
    RARE_TOKENS.update(w for w, n in df.items() if n <= 3 and len(w) >= 5)


def close(a: int | None, b: int | None, tol: int = 1, pct: float = 0.0) -> bool:
    return a is not None and b is not None and abs(a - b) <= max(tol, pct * max(a, b))


def load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def tm_sources(path: Path) -> tuple[dict[str, dict], dict[str, dict], dict[str, dict], list[list[Any]], dict[str, dict[str, int]]]:
    """Raw Transfermarkt profile, appearance-log totals and match-event totals, by player id (as str).

    Event totals count only games that have events at all, and the appearance totals beside them are
    restricted to the same games, so a league that Transfermarkt logs without events never looks like a gap."""
    if not path.exists():
        return {}, {}, {}, [], {}
    import duckdb
    con = duckdb.connect(str(path), read_only=True)
    try:
        tables = {r[0] for r in con.execute("SELECT table_name FROM information_schema.tables").fetchall()}
        def rows(sql: str) -> list[dict[str, Any]]:
            cur = con.execute(sql)
            cols = [d[0] for d in cur.description]
            return [dict(zip(cols, r)) for r in cur.fetchall()]
        profile = {str(r["player_id"]): r for r in rows(
            "SELECT player_id, date_of_birth, height_in_cm, country_of_citizenship, position, international_caps, "
            "international_goals FROM players WHERE player_id IS NOT NULL")} if "players" in tables else {}
        logged: dict[str, dict] = {}
        events: dict[str, dict] = {}
        if {"appearances", "game_events"} <= tables:
            logged = {str(r["player_id"]): r for r in rows("""
                WITH ev AS (SELECT DISTINCT game_id FROM game_events)
                SELECT a.player_id, count(*) AS apps, sum(COALESCE(a.goals,0)) AS goals, sum(COALESCE(a.assists,0)) AS assists,
                       sum(COALESCE(a.yellow_cards,0)) AS yellow, sum(COALESCE(a.red_cards,0)) AS red
                FROM appearances a JOIN ev USING (game_id) GROUP BY a.player_id""")}
            # Only events in games where the player has an appearance row: cards shown on the bench and games
            # missing from the appearance log would otherwise make the event log look higher.
            events = {str(r["player_id"]): r for r in rows("""
                WITH played AS (SELECT DISTINCT game_id, player_id FROM appearances),
                     ev AS (SELECT game_id, player_id, player_assist_id, lower(COALESCE(type,'')) AS t,
                                   lower(COALESCE(description,'')) AS d FROM game_events),
                     scorer AS (SELECT ev.player_id, count(*) AS goals FROM ev JOIN played USING (game_id, player_id)
                                WHERE t = 'goals' AND d NOT LIKE '%own-goal%' AND d NOT LIKE '%own goal%' GROUP BY 1),
                     helper AS (SELECT ev.player_assist_id AS player_id, count(*) AS assists FROM ev
                                JOIN played ON played.game_id = ev.game_id AND played.player_id = ev.player_assist_id
                                WHERE t = 'goals' GROUP BY 1),
                     cards AS (SELECT ev.player_id,
                                      count(*) FILTER (WHERE d LIKE '%yellow card%' OR d LIKE '%second yellow%') AS yellow,
                                      count(*) FILTER (WHERE d LIKE '%red card%') AS red,
                                      count(*) FILTER (WHERE d LIKE '%second yellow%') AS second_yellow
                               FROM ev JOIN played USING (game_id, player_id) WHERE t = 'cards' GROUP BY 1),
                     ids AS (SELECT player_id FROM scorer UNION SELECT player_id FROM helper UNION SELECT player_id FROM cards)
                SELECT ids.player_id, COALESCE(scorer.goals,0) AS goals, COALESCE(helper.assists,0) AS assists,
                       COALESCE(cards.yellow,0) AS yellow, COALESCE(cards.red,0) AS red,
                       COALESCE(cards.second_yellow,0) AS second_yellow
                FROM ids LEFT JOIN scorer USING (player_id) LEFT JOIN helper USING (player_id) LEFT JOIN cards USING (player_id)
                WHERE ids.player_id IS NOT NULL""")}
        cards = [[r["d"], r["n"]] for r in rows(
            "SELECT regexp_replace(description, '^\\d+\\. ', '') AS d, count(*) AS n FROM game_events WHERE lower(type) = 'cards' "
            "GROUP BY 1 ORDER BY 2 DESC LIMIT 25")
        ] if "game_events" in tables else []
        club_apps: dict[str, dict[str, int]] = {}
        if {"appearances", "clubs"} <= tables:
            for r in rows("SELECT a.player_id, c.name, count(*) AS n FROM appearances a JOIN clubs c ON a.player_club_id = c.club_id "
                          "GROUP BY 1, 2"):
                club_apps.setdefault(str(r["player_id"]), {})[r["name"]] = int(r["n"])
        return profile, logged, events, cards, club_apps
    finally:
        con.close()


def rmean(values: list[int | float]) -> int:
    """The mean of the sources, rounded to a whole number (halves round up)."""
    return int(sum(values) / len(values) + 0.5)


NT_SUFFIX = re.compile(r"\s+(men's\s+)?national\s+(association\s+)?(football|soccer)\s+team$", re.I)
# Second teams and teams of regions that FIFA doesn't list say nothing about the country a player chose.
NOT_A_COUNTRY_TEAM = re.compile(r"\b(A2?|B)$|catalonia|galicia|basque|euskadi|andalusia|corsica|brittany|occitania|padania|"
                                r"kurdistan|tibet|zanzibar|sapmi|monaco|vatican|gozo|greenland|northern cyprus|great britain|united kingdom|olympic", re.I)
TEAM_COUNTRY = {"canadian": "canada", "emirates": "unitedarabemirates", "cuban": "cuba", "irish": "ireland"}


def national_team_country(nats: list[dict[str, Any]], teams: dict[str, Any]) -> str | None:
    """The country of the senior national team a player chose: the latest one they played for (most caps on a tie)."""
    def num(v: Any) -> int:  # Wikidata years and totals can arrive as text
        try:
            return int(str(v)[:4]) if v not in (None, "") else 0
        except ValueError:
            return 0

    def country(s: dict[str, Any]) -> str:
        return NT_SUFFIX.sub("", teams.get(s["team"], {}).get("label") or "").strip()

    nats = [s for s in nats if country(s) and not NOT_A_COUNTRY_TEAM.search(country(s))]
    played = [s for s in nats if num(s.get("apps")) > 0] or [s for s in nats if s.get("apps") in (None, "")]
    if not played:
        return None
    pick = max(played, key=lambda s: (num(s.get("start")), num(s.get("apps"))))
    k = key(country(pick))
    return TEAM_COUNTRY.get(k, k) or None


def wikidata_view(wd: dict[str, Any], teams: dict[str, Any], labels: dict[str, str]) -> dict[str, Any]:
    stints = wd.get("stints", [])
    clubs = [s for s in stints if teams.get(s["team"], {}).get("kind") == "club"
             and first_team(teams.get(s["team"], {}).get("label") or "")
             and not WOMEN_TEAM.search(teams.get(s["team"], {}).get("label") or "")]
    nats = [s for s in stints if teams.get(s["team"], {}).get("kind") == "national"
            and senior_national(teams.get(s["team"], {}).get("label") or "")
            and not YOUTH_NT.search(teams.get(s["team"], {}).get("label") or "")]
    caps_rows = list({(s.get("apps"), s.get("goals")): s for s in nats if isinstance(s.get("apps"), int)}.values())
    caps = sum(s["apps"] for s in caps_rows) if caps_rows else None
    return {
        "birth_date": iso_date(wd.get("birth_date")),
        "height_cm": wd.get("height_cm") if 140 <= (wd.get("height_cm") or 0) <= 220 else None,
        "citizenship": {key(labels.get(q, "")) for q in (wd.get("citizenship", []) + wd.get("nationality", [])) if labels.get(q)},
        "citizenship_order": [key(labels.get(q, "")) for q in (wd.get("citizenship", []) + wd.get("nationality", [])) if labels.get(q)],
        "national_team": national_team_country(nats, teams),
        "goalkeeper": any("goalkeeper" in (labels.get(p, "") or "").lower() for p in wd.get("positions", [])),
        "outfield_only": bool(wd.get("positions")) and not any("goalkeeper" in (labels.get(p, "") or "").lower() for p in wd.get("positions", [])),
        "caps": caps if caps is not None and caps <= MAX_CAPS else None,
        "intl_goals": sum(s.get("goals") or 0 for s in caps_rows) if caps_rows else None,
        "clubs": {club_tokens(teams.get(s["team"], {}).get("label")) for s in clubs} - {frozenset()},
    }


def infobox_view(entry: dict[str, Any] | None) -> dict[str, Any]:
    if not entry:
        return {}
    options = [b for b in ((entry if entry.get("clubs") is not None else None), entry.get("tr")) if b]
    caps, goals, clubs, height = [], [], set(), None
    for b in options:
        senior = [t for t in b.get("national", []) if not t.get("youth") and t.get("caps") is not None]
        if senior:
            caps.append(sum(t["caps"] for t in senior))
            goals.append(sum(t.get("goals") or 0 for t in senior))
        for c in b.get("clubs", []):
            label = c.get("club") or c.get("label") or ""
            if first_team(label) and not WOMEN_TEAM.search(label):
                clubs.add(club_tokens(label))
        height = height or b.get("height_cm")
    return {"caps": max(caps) if caps else None, "intl_goals": max(goals) if goals else None,
            "clubs": clubs - {frozenset()}, "height_cm": height}


def birth_year(p: dict[str, Any]) -> int | None:
    d = iso_date(p.get("birth_date"))
    return int(d[:4]) if d else None


def group_of(p: dict[str, Any], best: set[str]) -> str:
    if (p.get("superlig_appearances") or 0) > 0 or p.get("current_league") == "super-lig" or p.get("turkish_familiar"):
        return "superlig"
    return "best_known" if str(p.get("id")) in best else "rest"


def check(master: list[dict[str, Any]], tm_profile: dict, tm_logged: dict, tm_events: dict,
          sup: dict[str, Any], boxes: dict[str, Any], reep: dict[str, Any], card_descriptions: list | None = None,
          club_apps: dict[str, dict[str, int]] | None = None) -> dict[str, Any]:
    teams, labels, players, by_tm = sup.get("teams", {}), sup.get("labels", {}), sup.get("players", {}), sup.get("by_tm_id", {})
    ranked = sorted((p for p in master if group_of(p, set()) != "superlig"),
                    key=lambda p: -float(p.get("recognition_score") or 0))
    best = {str(p.get("id")) for p in ranked[:BEST_KNOWN]}
    learn_rare_tokens(master)
    tally: dict[str, dict[str, Counter]] = {g: defaultdict(Counter) for g in GROUPS}
    findings: dict[str, list[list[Any]]] = {g: [] for g in GROUPS}
    sizes = Counter()
    # The pool's own spelling of each country ("Korea, South", "Cote d'Ivoire"), so a country taken from Wikidata
    # is written the way the games already read it.
    spellings: dict[str, Counter] = defaultdict(Counter)
    for p in master:
        if p.get("nationality"):
            spellings[key(p["nationality"])][p["nationality"]] += 1
    pool_name = {k: c.most_common(1)[0][0] for k, c in spellings.items()}

    for p in master:
        pid = str(p.get("id"))
        g = group_of(p, best)
        sizes[g] += 1
        q = p.get("wikidata_id") or by_tm.get(pid)
        wd = wikidata_view(players[q], teams, labels) if q and q in players else {}
        ib = infobox_view(boxes.get(q or ""))
        tm = tm_profile.get(pid, {})
        rp = reep.get(pid, {})

        def note(field: str, status: str, values: dict[str, Any] | None = None, action: str | None = None) -> None:
            tally[g][field][status] += 1
            if status in ("conflict", "fixed", "averaged", "impossible", "unusual"):
                findings[g].append([p.get("id"), p.get("name"), field, status,
                                    {k: v for k, v in (values or {}).items() if v not in (None, "", [], {})}, action])

        # birth date: full dates only (Wikidata stores a year alone as YYYY-01-01)
        dates = {s: d for s, d in (("pool", iso_date(p.get("birth_date"))), ("transfermarkt", iso_date(str(tm.get("date_of_birth") or "")[:10] or None)),
                                   ("wikidata", wd.get("birth_date")), ("reep", iso_date(rp.get("dob")))) if d and d[5:] != "01-01"}
        others = {s: d for s, d in dates.items() if s != "pool"}
        if p.get("birth_date") and not iso_date(p.get("birth_date")):
            note("birth_date", "impossible", {"pool": p.get("birth_date")})
        elif not dates:
            note("birth_date", "missing")
        elif len(others) < 1 or len(dates) < 2:
            note("birth_date", "single_source")
        elif len(set(dates.values())) == 1:
            note("birth_date", "agree")
        elif wd.get("birth_date") in dates.values() and dates.get("wikidata"):
            # Wikidata is the reference for birth dates
            if dates.get("pool") != dates["wikidata"]:
                note("birth_date", "fixed", dates, f"birth_date {p.get('birth_date')} -> {dates['wikidata']} (Wikidata)")
                p["birth_date"] = dates["wikidata"]
            else:
                note("birth_date", "agree")
        else:
            note("birth_date", "conflict", dates)

        # height: sources within 3 cm agree; otherwise the side three or more sources back wins
        hs = {s: h for s, h in (("pool", p.get("height_cm")), ("transfermarkt", tm.get("height_in_cm")), ("wikidata", wd.get("height_cm")),
                                ("wikipedia", ib.get("height_cm")), ("reep", rp.get("height_cm"))) if h and 140 <= h <= 220}
        if not hs:
            note("height_cm", "missing")
        elif len(hs) < 2:
            note("height_cm", "single_source")
        elif max(hs.values()) - min(hs.values()) <= 3:  # sources round and measure at different ages
            if "pool" in hs:
                note("height_cm", "agree")
            else:  # the pool has no height but every source gives the same one
                p["height_cm"] = int(statistics.median(hs.values()))
                note("height_cm", "fixed", hs, f"height_cm None -> {p['height_cm']}")
        else:
            others = [h for s, h in hs.items() if s != "pool"]
            pool_h = hs.get("pool")
            near = sum(abs(h - pool_h) <= 3 for h in others) if pool_h else 0
            mid = statistics.median(others)
            backing = sum(abs(h - mid) <= 1 for h in others)
            if pool_h and near >= 2 and near > len(others) - near:
                note("height_cm", "agree")  # one source is off, the pool sides with the rest
            elif backing >= 3 and backing > len(others) / 2 and (not pool_h or abs(pool_h - mid) > 3):
                p["height_cm"] = int(mid)  # three or more sources agree and the pool is the odd one out
                note("height_cm", "fixed", hs, f"height_cm {pool_h} -> {p['height_cm']}")
            else:  # the sources split: take their mean
                p["height_cm"] = rmean(others)
                note("height_cm", "averaged", hs, f"height_cm {pool_h} -> {p['height_cm']} (mean)")

        # nationality: the pool's country must be one of Wikidata's citizenships (dual nationals are common)
        nat = key(p.get("nationality"))
        cits = wd.get("citizenship") or set()
        # A player's nationality is the senior national team he played for; without one, Wikidata's citizenship.
        target = wd.get("national_team")
        how = "national team"
        same_country = bool(nat) and (nat in cits or (nat in UK_NATIONS and "unitedkingdom" in cits)
                                      or any(nat in c or c in nat for c in cits))
        if not target and cits and not same_country:
            target = next((c for c in wd.get("citizenship_order", []) if c in pool_name), None)
            how = "Wikidata"
        if target and target != nat and target in pool_name:
            note("nationality", "fixed", {"pool": p.get("nationality"), "wikidata": sorted(cits)},
                 f"nationality {p.get('nationality')} -> {pool_name[target]} ({how})")
            p["nationality"] = pool_name[target]
        elif target and target != nat:
            note("nationality", "conflict", {"pool": p.get("nationality"), "national_team": target})
        elif target:
            note("nationality", "agree")
        elif not nat:
            note("nationality", "missing")
        elif not cits:
            note("nationality", "single_source")
        elif nat in cits or (nat in UK_NATIONS and "unitedkingdom" in cits) or any(nat in c or c in nat for c in cits):
            note("nationality", "agree")
        else:
            note("nationality", "conflict", {"pool": p.get("nationality"), "wikidata": sorted(cits)})

        # position: goalkeeper or not
        gk = p.get("position") == "Goalkeeper"
        if not wd or not (wd.get("goalkeeper") or wd.get("outfield_only")):
            note("position", "single_source")
        elif gk == bool(wd.get("goalkeeper")) or (not gk and not wd.get("outfield_only")):
            note("position", "agree")
        else:
            note("position", "conflict", {"pool": p.get("position"), "wikidata": "Goalkeeper" if wd.get("goalkeeper") else "outfield"})

        # international caps and goals: Transfermarkt, Wikidata, infobox
        caps = {s: c for s, c in (("transfermarkt", tm.get("international_caps")), ("wikidata", wd.get("caps")), ("wikipedia", ib.get("caps"))) if c is not None}
        have = p.get("international_caps")
        if not caps and have is None:
            note("international_caps", "missing")
        elif len(caps) < 2:
            note("international_caps", "single_source")
        else:
            # Retired players: when Wikidata and Wikipedia agree with each other and not with the pool, the pool
            # figure is wrong (often Transfermarkt's youth-team caps) and theirs is used.
            agreed = wd.get("caps") if close(wd.get("caps"), ib.get("caps")) else None
            retired = p.get("status") in ("retired", "legend")
            if retired and agreed and have is not None and not close(have, agreed):
                values = {**caps, "pool": have}
                p["international_caps"] = agreed
                if close(wd.get("intl_goals"), ib.get("intl_goals"), 0) and (wd.get("intl_goals") or 0) <= agreed:
                    p["international_goals"] = wd.get("intl_goals")
                note("international_caps", "fixed", values, f"Wikidata and Wikipedia agree on {agreed}")
            elif have is not None and any(abs(c - have) <= max(1, int(0.1 * max(c, have))) for c in caps.values()):
                # Every source lags behind an active player's latest cap, so the pool figure only needs one
                # source that backs it; a figure no source backs is a conflict.
                note("international_caps", "agree")
            else:  # no source backs the pool figure: take the sources' mean
                p["international_caps"] = have = rmean(list(caps.values()))
                note("international_caps", "averaged", {**caps, "pool": p.get("international_caps")}, f"international_caps -> {have} (mean)")
        # international goals: Transfermarkt, Wikidata, infobox, same rule as caps
        gsrc = {s: v for s, v in (("transfermarkt", tm.get("international_goals")), ("wikidata", wd.get("intl_goals")),
                                  ("wikipedia", ib.get("intl_goals"))) if v is not None}
        ig = p.get("international_goals")
        if len(gsrc) >= 2:
            if ig is not None and any(abs(v - ig) <= max(1, int(0.1 * max(v, ig))) for v in gsrc.values()):
                note("international_goals", "agree")
            else:
                p["international_goals"] = ig_new = rmean(list(gsrc.values()))
                status = "fixed" if ig is None else "averaged"  # an empty pool figure is filled, not averaged
                note("international_goals", status, {**gsrc, "pool": ig}, f"international_goals {ig} -> {ig_new} (mean)")
                ig = ig_new
        # More goals than caps happens (Haaland), so it is only listed for a look, never changed.
        if ig is not None and have is not None and ig > have:
            note("international_goals", "unusual", {"caps": have, "goals": ig})

        # whole-career league apps/goals vs the 2012+ Transfermarkt log: the log can't be far above the whole
        # career unless the whole-career figure is stale or wrong.
        src = p.get("career_stats_source")
        log = tm_logged.get(pid) or {}
        apps, goals = p.get("career_appearances"), p.get("career_goals")
        if apps is None:
            note("career_appearances", "missing")
        elif src in WHOLE_CAREER:
            note("career_appearances", "agree" if apps >= 10 or not log else "single_source")
            if goals is not None and apps and goals > apps * (0.3 if gk else 1.6):
                note("career_goals", "unusual", {"appearances": apps, "goals": goals, "source": src})
        else:
            note("career_appearances", "single_source")
            if (birth_year(p) or 9999) < 1992:
                note("career_goals", "partial_before_2012")

        # assists, yellow and red cards (2012/13 onwards): appearance log vs match-event log, same games
        ev = tm_events.get(pid)
        for field, k in (("career_assists", "assists"), ("career_yellow_cards", "yellow"), ("career_red_cards", "red"), ("tm_goals_2012", "goals")):
            if field != "tm_goals_2012" and p.get(field) is None:
                note(field, "missing")
                continue
            if not log or ev is None:
                note(field, "single_source")
                continue
            a, b = int(log.get(k) or 0), int(ev.get(k) or 0)
            tol = 0 if k == "red" else max(1, int(0.05 * max(a, b)))
            extra = {"second_yellows": int(ev.get("second_yellow") or 0)} if k == "red" and ev.get("second_yellow") else {}
            if abs(a - b) <= tol or field == "tm_goals_2012":
                note(field, "agree" if abs(a - b) <= tol else "conflict", {"appearance_log": a, "match_events": b, **extra})
            else:  # the two logs split: take their mean (red cards keep the second-yellow sendings-off on top)
                old = p.get(field)
                p[field] = rmean([a, b]) + (int(ev.get("second_yellow") or 0) if k == "red" else 0)
                note(field, "averaged", {"appearance_log": a, "match_events": b, "pool": old, **extra},
                     f"{field} {old} -> {p[field]} (mean)")
        for field, k in (("career_yellow_cards", "yellow"), ("career_red_cards", "red"), ("career_assists", "assists")):
            v = p.get(field)
            if v is not None and log and v > (log.get("apps") or 0) * (2 if k == "yellow" else 1) and v > 5:
                note(field, "impossible", {field: v, "appearances_2012": log.get("apps")})
        if (birth_year(p) or 9999) < 1992 and p.get("career_assists") is not None:
            note("career_assists", "partial_before_2012")

        # clubs: every Transfermarkt club (2012 onwards, from the appearance log) should be in the whole-career
        # path (Wikidata, Wikipedia). One that isn't is a real spell the path misses (Davinson Sánchez had no
        # Ajax or Galatasaray), so club_count, which Career Twin and Higher or Lower show, is raised to cover it.
        tm_clubs = [c for c in (p.get("clubs") or []) if club_tokens(c) and first_team(c) and not WOMEN_TEAM.search(c)]
        path_names = [club_tokens(c) for c in (p.get("career_clubs") or [])]
        path = set(wd.get("clubs") or set()) | set(ib.get("clubs") or set()) | set(path_names)
        path.discard(frozenset())
        if not tm_clubs and not path:
            note("clubs", "missing")
        elif not tm_clubs or not path:
            note("clubs", "single_source")
        else:
            missing = [c for c in tm_clubs if not any(same_club(club_tokens(c), x) for x in path)]
            if not missing:
                note("clubs", "agree")
            else:
                distinct: list[frozenset[str]] = []
                for t in [t for t in path_names if t] + [club_tokens(c) for c in missing]:
                    if not any(same_club(t, d) for d in distinct):
                        distinct.append(t)
                have_count = p.get("club_count")
                values = {"transfermarkt_only": missing, "club_count": have_count}
                if have_count is not None and len(distinct) <= have_count:
                    # The count already covers the spell (it came from a fuller infobox); only the stored path,
                    # which no game shows, misses it.
                    note("clubs", "agree")
                    tally[g]["career_clubs_path"]["incomplete"] += 1
                elif any(maybe_same_club(club_tokens(c), x) for c in missing for x in path):
                    note("clubs", "conflict", {**values, "note": "may be another spelling of a club already listed"})
                elif club_apps and pid in club_apps and any(club_apps[pid].get(c, 0) < MIN_CLUB_APPS for c in missing):
                    # One or two matches at a club the path never mentions is more often a mislabelled row in the
                    # log (a game against the player's own club) than a real spell.
                    note("clubs", "conflict", {**values, "appearances": {c: club_apps[pid].get(c, 0) for c in missing}})
                elif path_names and len(distinct) <= MAX_CLUBS:
                    p["club_count"] = len(distinct)
                    note("clubs", "fixed", values, f"club_count {have_count} -> {len(distinct)}")
                else:
                    note("clubs", "conflict", values)

        # A World Cup squad member with no caps is possible (an unused third goalkeeper), so it is only listed.
        if (p.get("world_cups") or 0) > 0 and have == 0:
            note("world_cups", "unusual", {"world_cups": p.get("world_cups"), "caps": have})

        # Süper Lig matches can't exceed whole-career league matches. Far below (under 80%) means the whole-career
        # figure is broken (an infobox parsed from one row), so it is dropped and the games leave it out; close
        # calls are reported, since pre-2012 Süper Lig spells can include second-tier seasons.
        sl = p.get("superlig_appearances")
        if sl and src in WHOLE_CAREER and apps is not None and sl > apps + 2:
            values = {"superlig": sl, "career_league": apps, "career_goals": goals, "source": src}
            if apps < 0.8 * sl:
                for k in ("career_appearances", "career_goals"):
                    p[k] = None
                p["career_stats_source"] = None
                note("career_appearances", "fixed", values, "whole-career figure below Süper Lig matches: dropped")
            else:
                note("superlig_appearances", "conflict", values)

    summary = {g: {f: dict(c) for f, c in sorted(tally[g].items())} for g in GROUPS}
    # The Süper Lig group is listed in full; the other groups keep the first FINDINGS_CAP findings per field
    # (by recognition, since the pool is sorted that way) and the summary keeps the full counts.
    truncated: dict[str, int] = {}
    for g in GROUPS[1:]:
        per_field: Counter = Counter()
        kept = []
        for f in findings[g]:
            per_field[f[2]] += 1
            if per_field[f[2]] <= FINDINGS_CAP:
                kept.append(f)
        truncated[g] = len(findings[g]) - len(kept)
        findings[g] = kept
    fixed = sum(c.get("fixed", 0) + c.get("averaged", 0) for g in GROUPS for c in tally[g].values())
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "player_count": len(master),
        "group_sizes": {g: sizes[g] for g in GROUPS},
        "group_rules": {
            "superlig": "Süper Lig matches > 0, a current Süper Lig club, or a Galatasaray/Fenerbahçe/Beşiktaş spell",
            "best_known": f"the {BEST_KNOWN} highest recognition scores outside the Süper Lig group",
            "rest": "everyone else",
        },
        "sources_present": {"transfermarkt_profile": bool(tm_profile), "transfermarkt_events": bool(tm_events),
                            "wikidata": bool(players), "wikipedia_infobox": bool(boxes), "reep": bool(reep)},
        "card_descriptions": card_descriptions or [],
        "fixed": fixed,
        "summary": summary,
        "findings": findings,
        "findings_left_out": truncated,
        "scope_note": "Assists and cards are Transfermarkt figures from 2012/13 on; earlier seasons are not covered "
                      "by any free source and are marked partial_before_2012, not checked.",
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--master", type=Path, default=MASTER)
    ap.add_argument("--out", type=Path, default=OUT)
    ap.add_argument("--no-write-master", action="store_true", help="report only, leave the pool unchanged")
    args = ap.parse_args()
    master = json.loads(args.master.read_text(encoding="utf-8"))
    profile, logged, events, cards, club_apps = tm_sources(DUCKDB)
    report = check(master, profile, logged, events, load_json(SUPPLEMENT), load_json(INFOBOX).get("players", {}),
                   load_json(REEP).get("by_tm", {}), cards, club_apps)
    args.out.write_text(json.dumps(report, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if report["fixed"] and not args.no_write_master:
        args.master.write_text(json.dumps(master, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for g in GROUPS:
        conflicts = sum(c.get("conflict", 0) for c in report["summary"][g].values())
        impossible = sum(c.get("impossible", 0) for c in report["summary"][g].values())
        unusual = sum(c.get("unusual", 0) for c in report["summary"][g].values())
        print(f"{g}: {report['group_sizes'][g]} players, {conflicts} conflicts, {impossible} impossible values, "
              f"{unusual} unusual values")
    print(f"fixed: {report['fixed']}; sources: {report['sources_present']}")


if __name__ == "__main__":
    main()
