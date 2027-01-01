#!/usr/bin/env python3
"""Merge the Wikidata supplement into NEON XI's master player pool.

Inputs : side-games/data/master/transfermarkt-players.json (dcaribou build)
         side-games/data/master/wikidata-supplement.json   (build_wikidata_supplement.py)
Output : the same master file, same schema, plus provenance fields.

Rules (no name matching; joins use the Transfermarkt player ID stored on Wikidata):
  * club_count  — distinct senior clubs in the Wikidata club history (youth, reserve and
                  national teams excluded); kept from Transfermarkt when Wikidata has none.
  * career_appearances / career_goals — whole-career league totals (P1350/P1351, the
                  figures in Wikipedia infoboxes) when every senior club spell carries them;
                  otherwise the Transfermarkt value stays. `career_stats_source` says which.
  * international caps/goals, height, birth date — Transfermarkt first, Wikidata fills gaps.
  * clubs / club_ids are left untouched (XOX matches clubs by Transfermarkt ID); the full
                  Wikidata club path is stored in `career_clubs`.
  * Footballers missing from the master with >= legend_sitelinks Wikipedia editions are
                  added as `status: "legend"` (or "unknown" if a spell is still open).
"""
from __future__ import annotations

import json
import math
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent / "oyuncu_verisi"))
from ad import benzerlik  # noqa: E402  name similarity, shared with the data audit

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "side-games" / "data" / "master" / "transfermarkt-players.json"
META = ROOT / "side-games" / "data" / "master" / "transfermarkt-meta.json"
SUPPLEMENT = ROOT / ".tmp-wikidata" / "wikidata-supplement.json"
WORLD_CUPS = ROOT / ".tmp-wikidata" / "world-cups.json"  # from build_world_cups.py (optional)
KANIT = ROOT / "scripts" / "oyuncu_verisi" / "kanit-milli.json"  # World Cup squads and international goals, from open data
INFOBOX = ROOT / ".tmp-wikipedia" / "infobox.json"  # from build_wikipedia_infobox.py (optional)
REEP = ROOT / ".tmp-reep" / "links.json"  # from build_reep_links.py (optional)


def same_birth(a: str | None, b: str | None) -> bool | None:
    """None when either is unknown. Wikidata stores year-only dates as YYYY-01-01, so those match on the year."""
    if not a or not b or len(a) < 10 or len(b) < 10:
        return None
    if a[:4] != b[:4]:
        return False
    if a[5:] == "01-01" or b[5:] == "01-01":
        return True
    return a[:10] == b[:10]
MAX_CLUBS = 25
LEGEND_ID_BASE = 900_000_000  # ids for players without a Transfermarkt ID: base + Wikidata number

COUNTRY_FIX = {
    "Turkey": "Türkiye", "United States of America": "United States", "People's Republic of China": "China",
    "Kingdom of the Netherlands": "Netherlands", "Ivory Coast": "Cote d'Ivoire", "Republic of Ireland": "Ireland",
    "Czech Republic": "Czech Republic", "South Korea": "Korea, South", "North Korea": "Korea, North",
    "Democratic Republic of the Congo": "DR Congo", "Republic of the Congo": "Congo", "Soviet Union": "Russia",
    "Kingdom of Italy": "Italy", "Kingdom of Spain": "Spain", "West Germany": "Germany", "German Reich": "Germany",
    "Yugoslavia": "Serbia", "Socialist Federal Republic of Yugoslavia": "Serbia", "Czechoslovakia": "Czech Republic",
    "Kingdom of Portugal": "Portugal", "Kingdom of Belgium": "Belgium", "Kingdom of Denmark": "Denmark",
    "Kingdom of Sweden": "Sweden", "Kingdom of Norway": "Norway", "Kingdom of Hungary": "Hungary",
    # Transfermarkt's spelling. Without it these countries were "unknown", and a Bosnian with an old Yugoslav citizenship became a Serb.
    "Bosnia and Herzegovina": "Bosnia-Herzegovina", "Gambia": "The Gambia", "Curaçao": "Curacao", "Hong Kong": "Hongkong",
}


def published() -> dict[str, dict[str, Any]]:
    """The pool in the last commit, by player ID: what the games show now. Empty outside a git checkout."""
    r = subprocess.run(["git", "show", f"HEAD:{MASTER.relative_to(ROOT).as_posix()}"], cwd=ROOT, capture_output=True)
    return {str(p["id"]): p for p in json.loads(r.stdout)} if r.returncode == 0 else {}


def career_layer() -> dict[str, str]:
    """{player ID: birth date} of the shared career numbers. Three games find a player's numbers by ID and birth date together."""
    return {str(r[0]): r[1] for f in sorted(MASTER.parent.glob("career-v1/part-*.json")) for r in json.loads(f.read_text(encoding="utf-8"))}


def pick_birth(wd: dict[str, Any], proof: dict[str, Any] | None, old: dict[str, Any] | None, career: str | None = None) -> str | None:
    """Wikidata can carry two birth dates for one player. The one his career numbers are filed under, else the one a World Cup squad
    list confirms, else the one already published, else the earliest."""
    options = [b[:10] for b in wd.get("birth_dates") or [wd.get("birth_date")] if b]
    published_date = old.get("birth_date") if old else None
    for b in (career, *((proof or {}).get("dk") or {}).get("dogum", {}).values(), published_date):
        if b in options:
            return b
    return wd.get("birth_date")


def listed_country(wd: dict[str, Any], old: dict[str, Any] | None, labels: dict[str, str], known: set[str]) -> str | None:
    """Country of a player without a known national team: the one he represents in sport, else his citizenship. Wikidata gives several in no
    fixed order, so the published one stays while it is listed. Yugoslavia, the Soviet Union and Czechoslovakia count only when nothing else is."""
    for field in ("nationality", "citizenship"):
        names = {labels.get(q, "") for q in wd.get(field, [])}
        for group in (names - DISSOLVED, names & DISSOLVED):
            options = sorted({COUNTRY_FIX.get(n, n) for n in group} & known)
            if options:
                return old["nationality"] if old and old.get("nationality") in options else options[0]
    return None


def infoboxes() -> dict[str, Any]:
    return json.loads(INFOBOX.read_text(encoding="utf-8")).get("players", {}) if INFOBOX.exists() else {}


def represented(box: dict[str, Any] | None, wikidata: str, listed: str, known: set[str]) -> str:
    """National team of a player whom Transfermarkt lists under another country than Wikidata's figures say. The infobox names every senior team
    with its caps and is kept more current: for Valon Berisha Wikidata has more matches for Norway than for Kosovo, the infobox 20 and 52.
    Equal caps (Mahmoud Dahoud: two for Germany, two for Syria) leave the listed country."""
    caps: dict[str, int] = {}
    for t in (box or {}).get("national") or []:
        m = re.match(r"^(.+?) (men's )?national (association )?(football|soccer) team$", t.get("team") or "", re.I)
        name = m.group(1) if m else t.get("label") or ""; name = COUNTRY_FIX.get(name, name)
        if not t.get("youth") and name in known:
            caps[name] = caps.get(name, 0) + (t.get("caps") or 0)
    top = [c for c, n in caps.items() if n and n == max(caps.values())]
    return wikidata if not top else top[0] if len(top) == 1 else listed


def pick_country(proof: dict[str, Any] | None, old: dict[str, Any] | None, wikidata: str | None) -> str | None:
    """Country for a player Transfermarkt has none for. The World Cup squads he was in decide; a player of two countries (Altafini) keeps the
    published one. Wikidata's figures come last: for Izet Hajrović it has one match for Switzerland and no number for Bosnia."""
    from duzelt import tek_ulke  # here, not above: duzelt.py imports first_team from this file
    from ortak import tm_ulkeleri, ulke_esit
    dk = (proof or {}).get("dk")
    if not dk or dk["eslesme"] == "ad+ülke, doğum farklı":
        return wikidata
    when = f"{dk['yil'][-1]}-07-01"; before = (old or {}).get("nationality")
    if before and any(ulke_esit(before, c) for team in dk["takim"] for c in tm_ulkeleri(team, when)):
        return before
    return tek_ulke(dk["takim"], when) or wikidata


def same_person(row: dict[str, Any], wd: dict[str, Any], wd_countries: set[str]) -> bool:
    """The birth dates differ. Is it still the player whose Transfermarkt ID Wikidata records?

    One differing digit used to be enough to drop the link, and with it the player's clubs and World Cups: about 1,000 players,
    Pepe, Ibrahim Sangaré and Alireza Beiranvand among them. The name must agree now, and the difference must look like a slip:
    one digit, one part of the date, day and month swapped, only the year known, or a neighbouring year with the same country."""
    a, b = row.get("birth_date") or "", wd.get("birth_date") or ""
    if not (re.fullmatch(r"\d{4}-\d{2}-\d{2}", a) and re.match(r"\d{4}-\d{2}-\d{2}", b)):
        return False
    names = [n for n in (wd.get("label_en"), wd.get("label_tr")) if n]
    if not any(benzerlik(row.get("name") or "", n) >= 0.9 for n in names):
        return False
    (y, m, d), (y2, m2, d2) = a.split("-"), b[:10].split("-")
    slip = (sum(p != q for p, q in zip(a, b[:10])) == 1 or (y != y2) + (m != m2) + (d != d2) == 1
            or (y == y2 and (m, d) == (d2, m2)) or (y == y2 and "01-01" in (a[5:], b[5:10])))
    return slip or (abs(int(y) - int(y2)) <= 1 and row.get("nationality") in wd_countries)


POSITIONS = (
    ("Defender", ("centre-back", "center back", "full-back", "fullback", "left-back", "right-back", "wing-back", "sweeper", "libero", "defender")),
    ("Midfield", ("midfielder", "playmaker", "regista", "mezzala")),
    ("Attack", ("forward", "striker", "winger", "attacker", "centre-forward")),
)


def position_of(labels: list[str], old: dict[str, Any] | None = None) -> tuple[str, str | None]:
    """Main position and its name. Wikidata gives several positions in no fixed order, so "the first one" changed from week to week: Andrei
    Kanchelskis, a winger, would have become a defender. The published position stays while Wikidata still lists it; otherwise the group with
    the most names wins, and on a tie midfield, then attack."""
    if any("goalkeeper" in l.lower() for l in labels):
        return "Goalkeeper", "Goalkeeper"
    found: dict[str, list[str]] = {}
    for label in sorted(set(labels)):
        group = next((g for g, words in POSITIONS if any(w in label.lower() for w in words)), None)
        if group:
            found.setdefault(group, []).append(label.title())
    if not found:
        return "Missing", None
    if old and old.get("position") in found:
        names = found[old["position"]]
        return old["position"], old["sub_position"] if old.get("sub_position") in names else names[0]
    best = max(("Midfield", "Attack", "Defender"), key=lambda g: len(found.get(g, ())))
    return best, found[best][0]


# Reserve, youth and academy sides that Wikidata stores as separate clubs: they do not count as clubs.
RESERVE_TEAM = re.compile(
    r"(\s(B|C|II|III|IV)$|\bU-?\d{2}s?\b|\bUnder[- ]?\d{2}s?\b|\bSub-?\d{2}\b|\bYouth\b|\bAcadem(y|ia)\b|\bJuvenil|"
    r"\bPrimavera\b|\bReserves?\b|\bCastilla\b|\bAtl[eè]tic$|^Jong\s|\bJunior Team\b|\bNext Gen\b|\bAmateure\b|\bJugend\b|"
    r"\bFutures\b|\bDevelopment Squad\b|\bB team\b"
    # numbered and lettered second sides: "Bryne 2", "FC Zenit-2", "FC Shakhtar-3 Donetsk", "FC Flora II Tallinn", "Galatasaray A2"
    r"|\s[23]$|-[23](?=\s|$)|\s(II|III)\s|\s[BC]\s+F\.?C\.?$|-B$|\bA2$|\bcantera\b"
    # second sides with a name of their own (Spain, United States, Belgium, Italy)
    r"|^Sevilla Atl[eé]tico$|\bMestalla$|^Atl[eé]tico (Malague|Madrile)ño$|^Deportivo Fabril$|\bCelta Fortuna$|\bRayo Cantabria$|"
    r"\bElche.*\bIlicitano$|\bBarcelona Atl[eé]tico$|^Bilbao Athletic$|^Betis Deportivo\b|^Recreativo Granada$|\bMirandilla$|\bVetusta$|"
    r"\b(Osasuna|Valladolid) Promesas$|^Deportivo Aragón$|^Real Monarchs\b|^Tacoma Defiance$|^Ventura County FC$|^Club NXT$|^SL16\b|^Milan Futuro$)", re.I)
# Wikidata also lists these under "member of sports team": league select sides, US college teams and other sports
NOT_A_CLUB = re.compile(r"\b(League|League of Ireland|Europe|London) XI$|\bmen's soccer$|\bfutsal\b|\bbeach soccer\b|\bbasket(ball|s)\b|\bhandball\b|"
                        r"\bhockey\b|\brugby (union|league)\b|\bcounty cricket club$|\bcricket team$|^Marylebone Cricket Club$|^Free agent$", re.I)
SENIOR_EXCEPTIONS = {"Willem II"}


def first_team(label: str) -> bool:
    """A club's senior side: not a reserve, youth or academy team, and a football club at all."""
    return bool(label) and (label in SENIOR_EXCEPTIONS or not (RESERVE_TEAM.search(label) or NOT_A_CLUB.search(label)))


def senior(spell: dict[str, Any], birth_year: int | None) -> bool:
    """Drops boyhood clubs that Wikidata lists as ordinary clubs (no stats, ended before age 18)."""
    if spell.get("apps") is not None or not birth_year:
        return True
    if not spell.get("end"):
        # Still running: the current club, also when joined as a teenager (e.g. at 17); a bare youth club
        # with neither end nor stats that started in childhood stays out.
        m = re.match(r"\d{4}", spell.get("start") or "")
        return not m or int(m.group(0)) >= birth_year + 15
    m = re.match(r"\d{4}", spell.get("end") or "")
    return not m or int(m.group(0)) >= birth_year + 18


def clean(spell: dict[str, Any], goalkeeper: bool = False) -> dict[str, Any]:
    """Wikidata occasionally carries typos (negative or impossible totals); such figures become unknown."""
    spell = dict(spell)
    apps, goals = spell.get("apps"), spell.get("goals")
    if apps is not None and not 0 <= apps <= 1200:
        spell["apps"] = apps = None
    if goals is not None and (goals < 0 or goals > 1000 or (apps is not None and goals > max(apps, 1) * 3)
                              or (goalkeeper and goals > max(3, (apps or 0) * 0.1))):  # infobox "goals" of keepers are often goals conceded
        spell["goals"] = None
    return spell


# Only the senior men's football national team counts as caps: not women's, B/C, futsal, beach soccer,
# other sports or regional selections that Wikidata also types as national teams.
SENIOR_NT = re.compile(r"^[\w .'()-]+? (men's )?national (association )?(football|soccer) team$", re.I)
NOT_SENIOR_NT = re.compile(r"women|ladies|f[eé]minin|femen|frauen|\bB team|\bC team|futsal|beach|hockey|cricket|handball|bandy|rugby|"
                           r"semi-professional|amateur|under|olympic|representative", re.I)
WOMEN_TEAM = re.compile(r"women|ladies|f[eé]minin|femen|frauen|\bLFC\b|\bW\.?F\.?C\b", re.I)
MAX_CAPS = 250  # the men's record is in the low 200s; anything above is a Wikidata typo


def senior_national(label: str) -> bool:
    return bool(label and SENIOR_NT.match(label) and not NOT_SENIOR_NT.search(label))


# Infoboxes list matches for regional selections beside the national team. They are not A internationals, but they were added
# to the caps: Xavi 145 instead of 133 (12 for Catalonia), Piqué 112 instead of 102, Xabi Alonso 119 instead of 114 (Basque Country).
REGIONAL_TEAM = re.compile(r"\b(Catalonia|Catalan|Catalunya|Katalonya|Basque|Euskadi|Bask|Galicia|Galiçya|Andalusia|Andalucía|Endülüs|Asturias|Asturya|Valencian? Community|Canary Islands|"
                           r"Kanarya|Cantabria|Castile|Aragon|Extremadura|Murcia|Navarre|Balearic|Brittany|Bretonya|Corsica|Korsika|Occitania|Padania|Sardinia|Sicily|Flanders|Wallonia|"
                           r"Jersey|Guernsey|Isle of Man|Cornwall|Yorkshire|Kurdistan|Kürdistan|Northern Cyprus|Kuzey Kıbrıs|Zanzibar|Tibet|Abkhazia|South Ossetia|Lapland|Sápmi|XI|Unofficial|Selection|League)\b", re.I)

# States that no longer exist: having played for them does not say which of today's countries a player belongs to.
DISSOLVED = {"Soviet Union", "Yugoslavia", "Kingdom of Yugoslavia", "Socialist Federal Republic of Yugoslavia", "Czechoslovakia", "Serbia and Montenegro",
             "CIS", "Commonwealth of Independent States"}


def national_country(nats: list[dict[str, Any]], teams: dict[str, Any]) -> str | None:
    """Country of the senior national team he played most for; None for a dissolved state or when nothing is known.

    A few matches for one country say nothing while another country's spell has no number (Izet Hajrović: Switzerland 1, Bosnia blank)."""
    apps: dict[str, int] = {}
    blank: set[str] = set()
    for s in nats:
        m = re.match(r"^(.+?) (men's )?national (association )?(football|soccer) team$", teams.get(s["team"], {}).get("label") or "", re.I)
        if m and (s.get("apps") is None or s["apps"] > 0):
            apps[m.group(1)] = apps.get(m.group(1), 0) + (s.get("apps") or 0)
            if s.get("apps") is None:
                blank.add(m.group(1))
    if not apps:
        return None
    if max(apps.values()) < 10 and any(apps[c] < max(apps.values()) for c in blank - DISSOLVED):
        return None  # a blank spell for a dissolved state (Croatia 5, Yugoslavia blank) leaves no doubt about today's country
    # Successor teams often repeat one total (Yugoslavia 10, Serbia 10). A tie must not depend on the order of the query result.
    top = [c for c in apps if apps[c] == max(apps.values())]
    today = [c for c in top if c not in DISSOLVED]
    return COUNTRY_FIX.get(today[0], today[0]) if len(today) == 1 else None


def womens_player(stints: list[dict[str, Any]], teams: dict[str, Any]) -> bool:
    return any(WOMEN_TEAM.search(teams.get(s["team"], {}).get("label") or "") for s in stints)


def summarize(stints: list[dict[str, Any]], teams: dict[str, Any], labels: dict[str, str], birth: str | None = None,
              goalkeeper: bool = False) -> dict[str, Any]:
    by = int(birth[:4]) if birth and re.match(r"\d{4}", birth) else None
    # SPARQL returns rows in no fixed order: 764-1,476 players "changed" every week only because their spells were shuffled.
    stints = sorted((clean(s, goalkeeper) for s in stints),
                    key=lambda s: (s.get("start") or "9999", s.get("end") or "9999", s["team"], s.get("apps") or 0, s.get("goals") or 0))
    clubs = [s for s in stints if teams.get(s["team"], {}).get("kind") == "club" and senior(s, by)
             and first_team(teams.get(s["team"], {}).get("label") or "")
             and not WOMEN_TEAM.search(teams.get(s["team"], {}).get("label") or "")]
    # Wikidata sometimes copies one spell's figures onto another club (same matches, near-same goals): keep one.
    kept: list[dict[str, Any]] = []
    for s in clubs:
        a, g = s.get("apps"), s.get("goals")
        if a and a >= 50 and any(k.get("apps") == a and abs((k.get("goals") or 0) - (g or 0)) <= 3 for k in kept):
            continue
        kept.append(s)
    clubs = kept
    nats = [s for s in stints if teams.get(s["team"], {}).get("kind") == "national"
            and senior_national(teams.get(s["team"], {}).get("label") or "")
            and not (s.get("apps") is not None and (s.get("goals") or 0) > s["apps"])]  # more goals than caps: a typo
    ordered = sorted(clubs, key=lambda s: (s.get("start") or "9999", s.get("end") or "9999"))  # ISO dates sort lexically
    path: list[str] = []
    for s in ordered:
        name = teams.get(s["team"], {}).get("label")
        if name and (not path or path[-1] != name):
            path.append(name)
    # A club counts once however many spells the player had there (also when Wikidata has two items for it).
    norm = lambda q: re.sub(r"[^a-z0-9]", "", (teams.get(q, {}).get("label") or q).lower())
    distinct = len({norm(s["team"]) for s in clubs})
    apps_ok = bool(clubs) and all(s.get("apps") is not None for s in clubs)
    goals_ok = apps_ok and all(s.get("goals") is not None or (s.get("apps") or 0) == 0 for s in clubs)
    # Successor teams (Yugoslavia / Serbia and Montenegro / Serbia) often repeat the same totals: count once.
    caps = list({(s["apps"], s.get("goals")): s for s in nats if s.get("apps") is not None}.values())
    if caps and sum(s["apps"] for s in caps) > MAX_CAPS:
        caps = []
    open_spell = any(not s.get("end") for s in stints if teams.get(s["team"], {}).get("kind") == "club")
    return {
        "club_count": distinct if 0 < distinct <= MAX_CLUBS else None,
        "career_appearances": sum(s["apps"] for s in clubs) if apps_ok else None,
        "career_goals": sum(s.get("goals") or 0 for s in clubs) if goals_ok else None,
        "international_caps": sum(s["apps"] for s in caps) if caps else None,
        # A missing figure stays unknown: it used to be added up as 0 (Chilavert 74 caps "0 goals", Ove Kindvall 43 caps "0 goals").
        "international_goals": sum(s.get("goals") or 0 for s in caps) if caps and all(s.get("goals") is not None or not s["apps"] for s in caps) else None,
        "national_country": national_country(nats, teams),
        "career_clubs": path,
        "xox_career_stints": [
            {"club": teams.get(s["team"], {}).get("label"), "apps": s["apps"],
             "start": s.get("start"), "end": s.get("end")}
            for s in clubs if isinstance(s.get("apps"), (int, float)) and s["apps"] > 0
            and teams.get(s["team"], {}).get("label")
        ],
        "open_spell": open_spell,
        "last_year": max((int(m.group(0)) for s in clubs for m in [re.match(r"\d{4}", s.get("end") or s.get("start") or "")] if m), default=0),
    }


def cross_check_infoboxes(master: list[dict[str, Any]], stats: dict[str, Any]) -> None:
    """Third source: English Wikipedia infoboxes, which editors keep more current than Wikidata.

    * Whole-career league apps/goals: the infobox total replaces the Wikidata one unless it is clearly stale
      (below the larger of the two by more than 10%, or below half of the 2012+ Transfermarkt log).
    * Caps / international goals (senior team only): the highest of the sources, since every source only
      ever lags behind; a source more than 10% below the highest is counted as a disagreement.
    * Club count: distinct first-team clubs in the infobox (loans included, youth/reserve sides out).
    * Height: fills gaps; Transfermarkt wins on conflict.
    Agreement/disagreement counts land in meta wikidata_merge.infobox."""
    boxes = infoboxes()
    if not boxes:
        return
    xs = {"players": 0, "apps_agree": 0, "apps_replaced": 0, "apps_stale_skipped": 0, "caps_agree": 0, "caps_raised": 0,
          "clubs_agree": 0, "clubs_changed": 0, "height_filled": 0, "height_conflict": 0}
    norm = lambda name: re.sub(r"[^a-z0-9]", "", re.sub(r"\(.*?\)", "", name.lower()))
    def senior_clubs(b: dict) -> list[dict]:
        return [c for c in (b or {}).get("clubs", []) if first_team(c.get("label") or c.get("club") or "")
                and first_team(c.get("club") or "") and not WOMEN_TEAM.search(c.get("club") or "")]

    def complete(cs: list[dict]) -> bool:
        return bool(cs) and all(c.get("apps") is not None and c.get("goals") is not None for c in cs)

    for row in master:
        entry = boxes.get(row.get("wikidata_id") or "")
        if not entry:
            continue
        xs["players"] += 1
        # English and Turkish infoboxes: both only ever lag, so the one with more league matches is the fresher.
        options = [b for b in (entry if entry.get("clubs") is not None else None, entry.get("tr")) if b]
        best = max(options, key=lambda b: (complete(senior_clubs(b)), sum(c.get("apps") or 0 for c in senior_clubs(b))))
        box = dict(best)
        box["national"] = max((b.get("national", []) for b in options),
                              key=lambda ns: sum(t.get("caps") or 0 for t in ns if not t.get("youth")))
        box["height_cm"] = best.get("height_cm") or next((b.get("height_cm") for b in options if b.get("height_cm")), None)
        if len(options) == 2:
            xs["both_languages"] = xs.get("both_languages", 0) + 1
        clubs = senior_clubs(box)
        if clubs and all(c.get("apps") is not None and c.get("goals") is not None for c in clubs):
            ib_apps, ib_goals = sum(c["apps"] for c in clubs), sum(c["goals"] for c in clubs)
            cur = row.get("career_appearances") if row.get("career_stats_source") == "wikidata_league" else None
            tm_log = row.get("career_appearances") if row.get("career_stats_source") != "wikidata_league" else 0
            if ib_apps < 0.5 * (tm_log or 0) or (cur and ib_apps < 0.9 * cur):
                xs["apps_stale_skipped"] += 1
            else:
                if cur and abs(ib_apps - cur) <= max(3, cur * 0.03):
                    xs["apps_agree"] += 1
                else:
                    xs["apps_replaced"] += 1
                row["career_appearances"], row["career_goals"], row["career_stats_source"] = ib_apps, ib_goals, "wikipedia_infobox"
        if clubs:
            n = len({norm(c["club"]) for c in clubs})
            if 0 < n <= MAX_CLUBS:
                xs["clubs_agree" if n == row.get("club_count") else "clubs_changed"] += 1
                row["club_count"] = n
        senior = [t for t in box.get("national", []) if not t.get("youth") and t.get("caps") is not None and not REGIONAL_TEAM.search(t.get("label") or "")]
        if senior:
            caps, goals = sum(t["caps"] for t in senior), sum(t.get("goals") or 0 for t in senior)
            goals_known = all(t.get("goals") is not None or not t["caps"] for t in senior)
            have = row.get("international_caps") or 0
            if caps <= MAX_CAPS and goals <= caps:
                if abs(caps - have) <= max(1, have * 0.1):
                    xs["caps_agree"] += 1
                if caps > have:
                    xs["caps_raised"] += 1
                    row["international_caps"] = caps
                    if goals_known or row.get("international_goals") is not None:  # an empty goals cell is unknown, not 0
                        row["international_goals"] = max(goals, row.get("international_goals") or 0)
        h = box.get("height_cm")
        if h:
            if not row.get("height_cm"):
                row["height_cm"] = h; xs["height_filled"] += 1
            elif abs(row["height_cm"] - h) > 3:
                xs["height_conflict"] += 1
    stats["infobox"] = xs


def cross_check_bio(master: list[dict[str, Any]], players: dict[str, Any], stats: dict[str, Any], career: dict[str, str] | None = None) -> None:
    """Birth date and height by majority of Transfermarkt, Wikidata, Wikipedia (height) and Reep.

    Height: Transfermarkt stays unless at least two other sources agree with each other and not with it; gaps are
    filled when one other source has a value (two must agree when they are available).
    Birth date: Transfermarkt stays. Reep takes its Transfermarkt links from Wikidata, so those two agreeing is one source, not
    two, and where World Cup squads can judge (career layer, 33 players) they side with Transfermarkt 28 times, with Wikidata 4 times.
    1 January often means "only the year is known": a full date in the same year completes it, unless his career numbers are filed under it."""
    reep = json.loads(REEP.read_text())["by_tm"] if REEP.exists() else {}
    boxes = json.loads(INFOBOX.read_text(encoding="utf-8")).get("players", {}) if INFOBOX.exists() else {}
    xs = {"birth_confirmed": 0, "birth_kept": 0, "birth_completed": 0, "birth_filled": 0, "height_confirmed": 0, "height_fixed": 0, "height_filled": 0}
    for row in master:
        q, r = row.get("wikidata_id"), reep.get(str(row.get("id")), {})
        wd = players.get(q, {}) if q else {}
        # birth date (full dates only)
        others = [d[:10] for d in (wd.get("birth_date"), r.get("dob")) if d and len(d) >= 10 and d[5:10] != "01-01"]
        tm = row.get("birth_date")
        if others:
            if tm and len(tm) >= 10:
                if tm[5:10] == "01-01" and len(set(others)) == 1 and others[0][:4] == tm[:4] and (career or {}).get(str(row["id"])) != tm[:10]:
                    row["birth_date"] = others[0]; xs["birth_completed"] += 1
                else:
                    xs["birth_confirmed" if tm[:10] in (*others, *wd.get("birth_dates", [])) else "birth_kept"] += 1
            elif len(set(others)) == 1:
                row["birth_date"] = others[0]; xs["birth_filled"] += 1
        # height (cm)
        hs = [h for h in (r.get("height_cm"), (boxes.get(q) or {}).get("height_cm") if q else None, wd.get("height_cm")) if h and 150 <= h <= 210]
        th = row.get("height_cm")
        if hs:
            if th:
                if any(abs(th - h) <= 1 for h in hs):
                    xs["height_confirmed"] += 1
                else:
                    agree = [a for a in hs if sum(abs(a - b) <= 1 for b in hs) >= 2]
                    if agree:
                        row["height_cm"] = round(sum(agree) / len(agree)); xs["height_fixed"] += 1
            elif len(hs) == 1 or max(hs) - min(hs) <= 2:
                row["height_cm"] = round(sum(hs) / len(hs)); xs["height_filled"] += 1
    stats["bio"] = xs


def main() -> None:
    master: list[dict[str, Any]] = json.loads(MASTER.read_text())
    sup = json.loads(SUPPLEMENT.read_text())
    teams, labels, players, by_tm = sup["teams"], sup["labels"], sup["players"], sup["by_tm_id"]
    known_countries = {r.get("nationality") for r in master if r.get("nationality")}
    country = lambda q: (lambda l: COUNTRY_FIX.get(l, l))(labels.get(q, "")) or None

    proof = json.loads(KANIT.read_text(encoding="utf-8"))["oyuncular"] if KANIT.exists() else {}
    before, career, boxes = published(), career_layer(), infoboxes()
    stats = {"matched": 0, "club_count": 0, "career_stats": 0, "filled": 0, "added": 0}
    master_ids = set()
    known_qids = {r.get("wikidata_id") for r in master if r.get("wikidata_id")}  # makes re-runs idempotent
    for row in master:
        master_ids.add(str(row["id"]))
        q = by_tm.get(str(row["id"]))
        if not q or q not in players:
            continue
        wd = players[q]
        births = wd.get("birth_dates") or [wd.get("birth_date")]
        if all(same_birth(row.get("birth_date"), b) is False for b in births):
            wd_countries = {country(c) for c in (*wd.get("nationality", []), *wd.get("citizenship", []))} - {None}
            if not same_person(row, wd, wd_countries):
                stats["birth_mismatch_skipped"] = stats.get("birth_mismatch_skipped", 0) + 1
                continue  # a wrong link: never copy another person's career
            stats["birth_mismatch_accepted"] = stats.get("birth_mismatch_accepted", 0) + 1
        stats["matched"] += 1
        s = summarize(wd.get("stints", []), teams, labels, wd.get("birth_date"), row.get("position") == "Goalkeeper")
        row["wikidata_id"] = q
        row["xox_career_stints"] = s["xox_career_stints"]
        if s["career_clubs"]:
            row["career_clubs"] = s["career_clubs"]
        if s["club_count"]:
            row["club_count"] = s["club_count"]; stats["club_count"] += 1
        # Wikidata infobox totals are sometimes years out of date: if they fall far below the matches the
        # player has logged since 2012 alone, they are stale and not used.
        stale = s["career_appearances"] is not None and s["career_appearances"] < 0.5 * (row.get("career_appearances") or 0)
        if s["career_appearances"] is not None and s["career_goals"] is not None and not stale:
            row["career_appearances"] = s["career_appearances"]; row["career_goals"] = s["career_goals"]
            row["career_stats_source"] = "wikidata_league"; stats["career_stats"] += 1
        elif row.get("career_goals") is not None:
            row["career_stats_source"] = "transfermarkt_2012"
        # Fame beyond the Transfermarkt window: the TM score only sees 2012+ matches and values, which buries
        # legends who were still playing then (Buffon, Casillas, Pirlo...). Use the same whole-career formula
        # as for players added from Wikidata and keep the higher of the two.
        whole = round((s["international_caps"] or row.get("international_caps") or 0) * 0.75
                      + math.sqrt(s["career_appearances"] or 0) * 2.5 + (s["club_count"] or 0) * 5
                      + (wd.get("sitelinks") or 0) * 2.2, 2)
        if whole > float(row.get("recognition_score") or 0):
            row["recognition_score"] = whole; stats["recognition_raised"] = stats.get("recognition_raised", 0) + 1
        # Nationality: the project's rule (xox-meta.json nationality_rule) is the senior national team when known, otherwise citizenship.
        # Transfermarkt leaves it empty for some players (Burak Yılmaz, Seferović, Handanović), who then matched no country at all.
        nt = s["national_country"] if s["national_country"] in known_countries else None
        if not row.get("nationality"):
            nat = nt or listed_country(wd, before.get(str(row["id"])), labels, known_countries)
            nat = pick_country(proof.get(str(row["id"])), before.get(str(row["id"])), nat)
            if nat:
                row["nationality"] = nat; stats["nationality_filled"] = stats.get("nationality_filled", 0) + 1
        elif nt and not row.get("national_team") and (nt := pick_country(proof.get(str(row["id"])), row, represented(boxes.get(q), nt, row["nationality"], known_countries))) != row["nationality"]:
            row["national_team"] = nt; stats["national_team_filled"] = stats.get("national_team_filled", 0) + 1
        for field, value in (("international_caps", s["international_caps"]), ("international_goals", s["international_goals"]),
                             ("height_cm", wd.get("height_cm") if 140 <= (wd.get("height_cm") or 0) <= 220 else None),
                             ("birth_date", pick_birth(wd, proof.get(str(row["id"])), before.get(str(row["id"])), career.get(str(row["id"]))))):
            if row.get(field) in (None, 0) and value:
                if field == "international_goals" and value > (row.get("international_caps") or 0):
                    continue  # goals can't outnumber the caps they were scored in
                row[field] = value; stats["filled"] += 1

    added: list[dict[str, Any]] = []
    for q, wd in players.items():
        if wd.get("in_master") or q in known_qids:
            continue
        tm = str(wd.get("tm_id") or "")
        if tm and tm in master_ids:
            continue
        if womens_player(wd.get("stints", []), teams):
            continue  # the game covers men's football only
        pid = int(tm) if tm.isdigit() else LEGEND_ID_BASE + int(q[1:])
        position, sub = position_of([labels.get(p, "") for p in wd.get("positions", [])], before.get(str(pid)))
        s = summarize(wd.get("stints", []), teams, labels, wd.get("birth_date"), position == "Goalkeeper")
        name = wd.get("label_en")
        if not name:
            stats["unnamed_skipped"] = stats.get("unnamed_skipped", 0) + 1
            if (wd.get("sitelinks") or 0) >= 30:  # articles in 30 languages and no name: the label query is broken, not the item
                stats["famous_unnamed"] = stats.get("famous_unnamed", 0) + 1
            continue
        if not s["career_clubs"]:
            continue
        if position == "Missing":
            continue
        # The country he played for comes first (Hernán Crespo was listed as Italian, Roberto Acuña as Argentine: second citizenships).
        nt = s["national_country"] if s["national_country"] in known_countries else None
        nat = nt or listed_country(wd, before.get(str(pid)), labels, known_countries) or min(filter(None, map(country, wd.get("nationality", []))), default=None)
        apps = s["career_appearances"] or 0
        recognition = round((s["international_caps"] or 0) * 0.75 + math.sqrt(apps) * 2.5 + (s["club_count"] or 0) * 5
                            + (wd.get("sitelinks") or 0) * 2.2, 2)
        chosen = pick_country(proof.get(str(pid)), before.get(str(pid)), nat)
        nat, nt = chosen, nt if chosen == nat else chosen
        added.append({
            "id": pid, "name": name, "slug": None,
            "status": "unknown" if s["open_spell"] and s["last_year"] >= datetime.now().year - 1 else "legend",
            "recognition_score": recognition, "nationality": nat, "national_team": nt,
            "current_club": None, "current_league": None, "position": position, "sub_position": sub, "foot": None,
            "birth_date": pick_birth(wd, proof.get(str(pid)), before.get(str(pid)), career.get(str(pid))), "height_cm": wd.get("height_cm") if 140 <= (wd.get("height_cm") or 0) <= 220 else None, "weight_kg": None,
            "club_ids": [], "clubs": s["career_clubs"], "leagues": [], "club_count": s["club_count"], "trophies": None,
            "career_goals": s["career_goals"], "career_assists": None, "career_appearances": s["career_appearances"],
            "career_yellow_cards": None, "career_red_cards": None,
            "peak_market_value_eur": None, "current_market_value_eur": None,
            "international_caps": s["international_caps"], "international_goals": s["international_goals"],
            "last_season": s["last_year"] or None, "first_appearance": None, "last_appearance": None,
            "turkish_familiar": False, "wikidata_id": q, "career_clubs": s["career_clubs"],
            "xox_career_stints": s["xox_career_stints"],
            "career_stats_source": "wikidata_league" if s["career_goals"] is not None else None,
            "name_tr": wd.get("label_tr") if wd.get("label_tr") and wd.get("label_tr") != name else None,
        })
        stats["added"] += 1
    master.extend(added)
    cross_check_infoboxes(master, stats)
    cross_check_bio(master, players, stats, career)
    # World Cup squads (1930-2026). The squad lists are complete, so a player with a Wikidata item and no
    # entry was in no World Cup squad (0); without a Wikidata item the count is unknown (null).
    wc_doc = json.loads(WORLD_CUPS.read_text()) if WORLD_CUPS.exists() else None
    if wc_doc:
        wc_years = wc_doc["years"]
        for row in master:
            q = row.get("wikidata_id")
            row["world_cups"] = len(wc_years.get(q, [])) if q else None
        stats["world_cup_players"] = sum(1 for r in master if r.get("world_cups"))
    from player_integrity import clean_player
    for player in master:
        clean_player(player)
    master.sort(key=lambda r: (-float(r.get("recognition_score") or 0), r["name"], str(r["id"])))
    MASTER.write_text(json.dumps(master, ensure_ascii=False, separators=(",", ":")))

    meta = json.loads(META.read_text())
    if wc_doc:
        meta["world_cups_source"] = (
            f"world_cups: men's FIFA World Cup squads 1930-{wc_doc['complete_through']}, from Wikidata (P1344) and the "
            "Fjelstul World Cup Database © 2023 Joshua C. Fjelstul, Ph.D. (https://www.github.com/jfjelstul/worldcup), "
            "CC-BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/legalcode); squad counts derived from it.")
    meta.update({
        "player_count": len(master),
        "wikidata_generated_at": sup.get("generated_at"),
        "wikidata_merge": stats,
        "career_scope": "career_goals/career_appearances: whole-career league totals from Wikidata (Wikipedia infobox figures) "
                        "when complete for every senior club spell; otherwise official appearances in dcaribou/transfermarkt-datasets (2012+). "
                        "See career_stats_source per player.",
        "source_policy": "Transfermarkt (dcaribou/transfermarkt-datasets) for profiles, market values, current club and caps; "
                         "Wikidata (CC0), joined by Transfermarkt player ID (P2446), for club history, career league totals, "
                         "and players missing from the dataset (legends).",
    })
    counts = {}
    for r in master:
        counts[r.get("status") or "unknown"] = counts.get(r.get("status") or "unknown", 0) + 1
    meta["status_counts"] = counts
    meta["historical_player_count"] = sum(1 for r in master if r.get("status") in {"recent", "legend"})
    META.write_text(json.dumps(meta, ensure_ascii=False, indent=2))
    print(json.dumps(stats), "total", len(master))
    if stats.get("famous_unnamed", 0) > 5:
        raise SystemExit(f"{stats['famous_unnamed']} well-known players came without a name: check the label query in build_wikidata_supplement.py")


if __name__ == "__main__":
    main()
