#!/usr/bin/env python3
"""Which clubs played each season of the ten Football XOX leagues.

Output: side-games/data/master/league-seasons.json
  {"leagues": {"Premier League": [{"season": "1992–93 Premier League", "start": "1992-08-15",
                                    "end": "1993-05-11", "clubs": ["Q18656", ...], "source": "wikidata"}, ...]},
   "clubs": {"Q18656": "Manchester United F.C.", ...}}

Sources, both open (CLAUDE.md: Wikidata and Wikipedia first):
* Wikidata: the league's season items (P3450) with their participating teams (P1923).
* English Wikipedia: for a season without P1923, the league table(s) in the standings section of its
  article (the "sports table" module, or the table template it transcludes). Each team link is resolved
  to a Wikidata item and kept only if that item is a football club.

Club names in `clubs` are Wikidata English labels, the same names `xox_career_stints` carries, so
build_xox_master_pool.py can tell which league a club was in during a player's spell.
Wikipedia lets anonymous clients here make about one request every 15 seconds, so pages are read 50 at a
time. Caches go to .tmp-wikidata/ and .tmp-wikipedia/ (git-ignored); a re-run only fetches what is missing.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote

import requests

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "side-games" / "data" / "master" / "league-seasons.json"
WD_CACHE = ROOT / ".tmp-wikidata" / "league-seasons"
WP_CACHE = ROOT / ".tmp-wikipedia" / "league-seasons"
SPARQL = "https://query.wikidata.org/sparql"
WP_API = "https://en.wikipedia.org/w/api.php"
HEADERS = {"User-Agent": "NEONXI-football-pool-builder/1.0 (python-requests; weekly batch)"}

# XOX league -> (Wikidata item, first season it existed under that identity).
# Earlier seasons hang on the same items (the Italian and Dutch championships before Serie A and the
# Eredivisie), so they are cut off by year.
LEAGUES = {
    "Premier League": ("Q9448", 1992),
    "LaLiga": ("Q324867", 1929),
    "Serie A": ("Q15804", 1929),
    "Bundesliga": ("Q82595", 1963),
    "Ligue 1": ("Q13394", 1932),
    "Eredivisie": ("Q167541", 1956),
    "Primeira Liga": ("Q182994", 1934),
    "Süper Lig": ("Q485568", 1959),
    "Saudi Pro League": ("Q255633", 1976),
    "MLS": ("Q18543", 1996),
}
# Football clubs, and the multi-sport clubs (Karşıyaka S.K.) a league table can link to instead of their
# football section. Anything else a table links to (a team season, a country) is dropped.
CLUB_TYPES = "wd:Q476028 wd:Q13580678 wd:Q847017"

SPORTS_TABLE = re.compile(r"\{\{\s*#invoke:\s*sports table\s*\|", re.I)
TEAM_NAME = re.compile(r"\|\s*name_[^=|]+=\s*'*\s*\[\[([^\]|#]+)")
FB_CL_TEAM = re.compile(r"\{\{\s*Fb cl2? team[^{}]*?\|\s*t\s*=\s*'*\s*\[\[([^\]|#]+)", re.I)
TRANSCLUDED = re.compile(r"\{\{\s*(?!#)([^{}|\n]*?\b(?:table|standings)\b[^{}|\n]*?)\s*\}\}", re.I)
HEADING2 = re.compile(r"^==([^=].*?)==\s*$", re.M)
STANDINGS = re.compile(r"table|standing|regular season|league|final", re.I)
NOT_STANDINGS = re.compile(r"play-?off|promotion|relegation|cup|scorer|statistic|award|stadium|personnel|kit", re.I)


def cached(path: Path, fetch):
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    value = fetch()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    return value


def sparql(query: str) -> list[dict[str, str]]:
    def fetch():
        delay = 5.0
        for _ in range(8):
            try:
                r = requests.post(SPARQL, data={"query": query},
                                  headers={**HEADERS, "Accept": "application/sparql-results+json"}, timeout=120)
                if r.status_code == 200:
                    return [{k: v["value"] for k, v in b.items()} for b in r.json()["results"]["bindings"]]
            except (requests.RequestException, ValueError):
                pass
            time.sleep(delay)
            delay = min(delay * 2, 120)
        raise RuntimeError("Wikidata query failed")
    return cached(WD_CACHE / f"{hashlib.sha1(query.encode()).hexdigest()}.json", fetch)


def wikipedia(params: dict, key: str) -> dict:
    def fetch():
        for _ in range(12):
            wait = 5.0
            try:
                r = requests.get(WP_API, params={**params, "format": "json", "formatversion": 2},
                                 headers=HEADERS, timeout=90)
                if r.status_code == 200 and r.text.startswith("{") and "error" not in r.json():
                    return r.json()
                wait = float(r.headers.get("Retry-After") or wait)
            except (requests.RequestException, ValueError):
                pass
            time.sleep(wait + 1)
        raise RuntimeError(f"Wikipedia request failed: {key[:80]}")
    return cached(WP_CACHE / f"{hashlib.sha1(key.encode()).hexdigest()}.json", fetch)


def resolve(data: dict) -> dict[str, list[str]]:
    """Requested titles behind each returned page title, through normalisation and redirects.

    Several requested titles can lead to one page (two redirects to the same club), so each page
    maps to all of them.
    """
    back: dict[str, list[str]] = {}
    for n in data.get("normalized", []) + data.get("redirects", []):
        back.setdefault(n["to"], []).extend(back.get(n["from"], [n["from"]]))
    return back


def wikitexts(titles: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        data = wikipedia({"action": "query", "titles": "|".join(chunk), "prop": "revisions", "rvprop": "content",
                          "rvslots": "main", "redirects": 1}, "wikitext:" + "|".join(chunk))["query"]
        back = resolve(data)
        for page in data.get("pages", []):
            revs = page.get("revisions") or []
            if revs:
                for title in back.get(page["title"], []) + [page["title"]]:
                    out[title] = revs[0]["slots"]["main"]["content"]
    return out


def titles_to_items(titles: list[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        data = wikipedia({"action": "query", "titles": "|".join(chunk), "prop": "pageprops", "ppprop": "wikibase_item",
                          "redirects": 1}, "items:" + "|".join(chunk))["query"]
        back = resolve(data)
        for page in data.get("pages", []):
            q = (page.get("pageprops") or {}).get("wikibase_item")
            if q:
                for title in back.get(page["title"], []) + [page["title"]]:
                    out[title] = q
    return out


def standings_text(text: str) -> str:
    """The article's first standings section (groups included); the whole text when it has none."""
    heads = list(HEADING2.finditer(text))
    for i, h in enumerate(heads):
        if STANDINGS.search(h.group(1)) and not NOT_STANDINGS.search(h.group(1)):
            return text[h.end():heads[i + 1].start() if i + 1 < len(heads) else len(text)]
    return text


def table_links(text: str) -> list[str]:
    """Club article titles in the league tables of a wikitext."""
    links: list[str] = []
    for m in SPORTS_TABLE.finditer(text):
        depth, j = 0, m.start()
        while j < len(text):  # the invocation ends where its braces close
            if text.startswith("{{", j):
                depth, j = depth + 1, j + 2
            elif text.startswith("}}", j):
                depth, j = depth - 1, j + 2
                if depth == 0:
                    break
            else:
                j += 1
        links += TEAM_NAME.findall(text[m.start():j])
    if not links:
        links = FB_CL_TEAM.findall(text)
    return list(dict.fromkeys(l.strip() for l in links))


def season_teams(articles: list[str]) -> dict[str, list[str]]:
    texts = wikitexts(articles)
    teams: dict[str, list[str]] = {}
    templates: dict[str, list[str]] = {}
    for title in articles:
        section = standings_text(texts.get(title, ""))
        teams[title] = table_links(section)
        if not teams[title]:
            templates[title] = [t.strip() for t in TRANSCLUDED.findall(section)
                                if not re.search(r"rbr|results|legend|navbox|bracket|reflist", t, re.I)]
    wanted = sorted({"Template:" + t for names in templates.values() for t in names})
    tpl = wikitexts(wanted) if wanted else {}
    for title, names in templates.items():
        for name in names:
            teams[title] += [l for l in table_links(tpl.get("Template:" + name, "")) if l not in teams[title]]
    return teams


def season_years(label: str) -> tuple[int, int] | None:
    m = re.search(r"(\d{4})\s*[–\-/]\s*(\d{2,4})\b", label)
    if m:
        a, b = int(m.group(1)), m.group(2)
        return a, int(b) if len(b) == 4 else a // 100 * 100 + int(b) + (100 if int(b) < a % 100 else 0)
    m = re.search(r"\b(\d{4})\b", label)
    return (int(m.group(1)), int(m.group(1))) if m else None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--output", type=Path, default=OUTPUT)
    args = ap.parse_args()

    values = " ".join(f"wd:{q}" for q, _ in LEAGUES.values())
    rows = sparql(f"""
SELECT ?league ?season ?seasonLabel ?start ?end ?team ?article WHERE {{
  VALUES ?league {{ {values} }}
  ?season wdt:P3450 ?league .
  OPTIONAL {{ ?season wdt:P580 ?start }} OPTIONAL {{ ?season wdt:P582 ?end }}
  OPTIONAL {{ ?season wdt:P1923 ?team }}
  OPTIONAL {{ ?article schema:about ?season ; schema:isPartOf <https://en.wikipedia.org/> }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}""")
    by_q = {q: name for name, (q, _) in LEAGUES.items()}
    seasons: dict[str, dict] = {}
    for r in rows:
        league = by_q[r["league"].rsplit("/", 1)[-1]]
        s = seasons.setdefault(r["season"], {"league": league, "season": r.get("seasonLabel", ""), "start": None, "end": None,
                                             "wd_clubs": set(), "article": None})
        s["start"] = s["start"] or (r.get("start") or "")[:10] or None
        s["end"] = s["end"] or (r.get("end") or "")[:10] or None
        if r.get("team"):
            s["wd_clubs"].add(r["team"].rsplit("/", 1)[-1])
        if r.get("article"):
            s["article"] = unquote(r["article"].rsplit("/wiki/", 1)[-1]).replace("_", " ")

    kept = []
    this_year = datetime.now(timezone.utc).year
    for s in seasons.values():
        years = season_years(s["season"]) or (
            (int(s["start"][:4]), int((s["end"] or s["start"])[:4])) if s["start"] else None)
        if not years or years[0] < LEAGUES[s["league"]][1] or years[0] > this_year:
            continue
        s["years"] = years
        kept.append(s)

    need = [s for s in kept if not s["wd_clubs"] and s["article"]]
    print(f"{len(kept)} seasons, {len(kept) - len(need)} with Wikidata participants, {len(need)} read from Wikipedia")
    teams = season_teams([s["article"] for s in need])
    title_q = titles_to_items(sorted({t for ts in teams.values() for t in ts}))
    for s in need:
        s["wp_clubs"] = {title_q[t] for t in teams.get(s["article"], []) if t in title_q}

    every = sorted({q for s in kept for q in s["wd_clubs"] | s.get("wp_clubs", set())})
    labels: dict[str, str] = {}
    clubs: set[str] = set()
    for i in range(0, len(every), 300):
        chunk = " ".join(f"wd:{q}" for q in every[i:i + 300])
        for r in sparql(f"""
SELECT ?item ?itemLabel ?club WHERE {{
  VALUES ?item {{ {chunk} }}
  OPTIONAL {{ VALUES ?root {{ {CLUB_TYPES} }} ?item wdt:P31/wdt:P279* ?root . BIND(true AS ?club) }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }}
}}"""):
            q = r["item"].rsplit("/", 1)[-1]
            labels[q] = r.get("itemLabel", q)
            if r.get("club"):
                clubs.add(q)

    out: dict[str, list] = {name: [] for name in LEAGUES}
    for s in sorted(kept, key=lambda s: (s["league"], s["years"])):
        source = "wikidata" if s["wd_clubs"] else "wikipedia"
        members = sorted(q for q in (s["wd_clubs"] or s.get("wp_clubs", set())) if q in clubs)
        if len(members) < 6:  # a table we could not read; better no season than a partial one
            continue
        one_year = s["years"][0] == s["years"][1]
        start, end = s["start"], s["end"]
        # Wikidata dates are used only when they agree with the season's own years (one season is
        # entered as running from September back to June).
        if not (start and end and start < end and abs(int(start[:4]) - s["years"][0]) <= 1
                and abs(int(end[:4]) - s["years"][1]) <= 1):
            start = f"{s['years'][0]}-01-01" if one_year else f"{s['years'][0]}-08-01"
            end = f"{s['years'][1]}-12-31" if one_year else f"{s['years'][1]}-05-31"
        out[s["league"]].append({"season": s["season"], "start": start, "end": end, "clubs": members, "source": source})
    used = sorted({q for items in out.values() for s in items for q in s["clubs"]})
    data = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "sources": ["Wikidata P3450/P1923 (CC0)", "English Wikipedia season articles, league tables (CC BY-SA)"],
        "leagues": out,
        "clubs": {q: labels.get(q, q) for q in used},
    }
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for name, items in out.items():
        print(f"{name:17} {len(items):3} seasons  {items[0]['season'] if items else '-'} .. {items[-1]['season'] if items else '-'}"
              f"  wikipedia={sum(1 for s in items if s['source'] == 'wikipedia')}")
    print(f"{len(used)} clubs -> {args.output.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
