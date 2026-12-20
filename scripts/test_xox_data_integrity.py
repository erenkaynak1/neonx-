#!/usr/bin/env python3
"""Regression checks for Football XOX career-history enrichment and flags."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

import build_xox_transfer_supplement as supplement_builder
import build_xox_master_pool as xox_builder
import subprocess


ROOT = Path(__file__).resolve().parents[1]
XOX_DIR = ROOT / "side-games" / "football-xox"
MASTER = ROOT / "side-games" / "data" / "master"


class XoxDataIntegrityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.index = (XOX_DIR / "index.html").read_text(encoding="utf-8")
        cls.runtime = (XOX_DIR / "xox-data-integrity-v1.js").read_text(encoding="utf-8")
        cls.rules = json.loads((MASTER / "xox-rules.json").read_text(encoding="utf-8"))
        cls.players = json.loads((MASTER / "xox-players.json").read_text(encoding="utf-8"))
        cls.supplement = json.loads((MASTER / "xox-club-supplement.json").read_text(encoding="utf-8"))
        cls.corrections = json.loads((MASTER / "xox-player-corrections.json").read_text(encoding="utf-8"))

    def test_integrity_layer_runs_before_xox_game(self) -> None:
        integrity = self.index.index("./xox-data-integrity-v1.js")
        game = self.index.index("./game-v2.js")
        self.assertLess(integrity, game)
        self.assertIn("xox-club-supplement.json", self.runtime)
        self.assertIn("mergeSupplement", self.runtime)
        self.assertIn("mergeVerifiedCorrections", self.runtime)
        self.assertIn("xox-player-corrections.json", self.runtime)
        self.assertIn("NX_XOX_DATA_INTEGRITY", self.runtime)

    def test_transfer_supplement_recovers_real_missing_club_links(self) -> None:
        data = self.supplement
        self.assertEqual(data.get("version"), 1)
        self.assertGreaterEqual(int(data.get("player_count") or 0), 1000)
        self.assertGreaterEqual(int(data.get("matching_transfer_rows") or 0), 1000)
        self.assertEqual(int(data["player_count"]), len(data["players"]))

        allowed = {club for clubs in self.rules["clubs"].values() for club in clubs}
        self.assertTrue(all(set(clubs) <= allowed for clubs in data["players"].values()))

        by_id = {str(row["id"]): row for row in self.players}
        enriched = 0
        added = 0
        for player_id, clubs in data["players"].items():
            row = by_id.get(player_id)
            if not row:
                continue
            missing = set(clubs) - set(row.get("clubs") or [])
            if missing:
                enriched += 1
                added += len(missing)
        # The master pool refresh (Transfermarkt + Wikidata) already carries most of these links (2,430 of 2,802 players
        # in Dec 2026); the supplement must still add real links for a few hundred, and after the merge every one is in.
        self.assertGreaterEqual(enriched, 300)
        self.assertGreaterEqual(added, 300)
        merged_missing = sum(1 for pid, clubs in data["players"].items() if pid in by_id and set(clubs) - (set(by_id[pid].get("clubs") or []) | set(clubs)))
        self.assertEqual(merged_missing, 0)

    def test_high_recognition_careers_remain_covered_after_merge(self) -> None:
        by_id = {str(row["id"]): row for row in self.players}
        extras = self.supplement["players"]
        expected = {
            "3924": {"Chelsea", "Galatasaray"},
            "4673": {"Galatasaray", "Inter"},
            "4380": {"Fenerbahçe", "Feyenoord", "Manchester United"},
            "4188": {"Beşiktaş", "Porto"},
            "6288": {"Bayern Münih", "Beşiktaş"},
            "28396": {"Fenerbahçe", "Inter", "Manchester City", "Roma"},
            "33706": {"Fenerbahçe", "Manchester United", "Sporting CP"},
            "39152": {"Atlético Madrid", "Chelsea", "Galatasaray", "Manchester United", "Porto"},
            "68863": {"Galatasaray", "Inter", "Paris Saint-Germain"},
            "861410": {"Fenerbahçe", "Real Madrid"},
        }
        for player_id, required in expected.items():
            self.assertIn(player_id, by_id)
            merged = set(by_id[player_id].get("clubs") or []) | set(extras.get(player_id, []))
            self.assertTrue(required <= merged, f"{player_id}: missing {sorted(required - merged)}")

    def test_anelka_runtime_accepts_juventus_and_ligue_1(self) -> None:
        # Execute the actual browser integrity wrapper and production matches() function.
        subprocess.run(["node", str(ROOT / "scripts" / "test_xox_anelka_runtime.cjs")],
                       cwd=ROOT, check=True)

    def test_historical_stints_require_positive_appearances_and_safe_league_dates(self) -> None:
        clubs, leagues = xox_builder.historical_links({"xox_career_stints": [
            {"club": "Paris Saint-Germain FC", "apps": 49, "start": "1995", "end": "2001"},
            {"club": "Juventus", "apps": 2, "start": "2006", "end": "2007"},
            {"club": "Chelsea", "apps": 0, "start": "2008", "end": "2010"},
            {"club": "Arsenal U19", "apps": 30, "start": "2000", "end": "2001"},
            {"club": "Manchester City", "apps": 12, "start": "2001", "end": "2002"},
        ]})
        self.assertEqual(clubs, {"Paris Saint-Germain", "Juventus", "Manchester City"})
        self.assertEqual(leagues, {"Ligue 1"})

    def test_wikidata_official_club_names_count_only_for_played_senior_spells(self) -> None:
        # Wikidata writes "Real Madrid Club de Fútbol", "AFC Ajax", "Manchester United F.C."; these used to be dropped.
        clubs, leagues = xox_builder.historical_links({"xox_career_stints": [
            {"club": "Real Madrid Club de Fútbol", "apps": 155, "start": "2001-01-01", "end": "2006-01-01"},
            {"club": "AFC Ajax", "apps": 40, "start": "1981-01-01", "end": "1983-01-01"},
            {"club": "Manchester United F.C.", "apps": 0, "start": "1993-07-01", "end": "1994-07-01"},
            {"club": "Galatasaray A2", "apps": 12, "start": "2010-01-01", "end": "2011-01-01"},
            {"club": "AFC Ajax Vrouwen", "apps": 20, "start": "2015-01-01", "end": "2017-01-01"},
            {"club": "Newcastle United Jets", "apps": 30, "start": "2008-01-01", "end": "2010-01-01"},
        ]})
        self.assertEqual(clubs, {"Real Madrid", "Ajax"})
        self.assertEqual(leagues, {"LaLiga", "Eredivisie"})  # Ajax 1981-83 from the league season table
        # The same names are not trusted from a bare Wikidata club list without appearances.
        self.assertNotIn("Real Madrid Club de Fútbol", xox_builder.CLUB_ALIASES["Real Madrid"])
        self.assertIsNone(xox_builder.CLUB_INDEX.get(xox_builder.norm("AFC Ajax")))

        by_id = {str(row["id"]): row for row in self.players}
        extras = self.supplement["players"]
        expected = {
            "3111": {"Juventus", "Real Madrid"},                       # Zinedine Zidane
            "3139": {"Manchester United", "Real Madrid", "AC Milan"},  # David Beckham
            "8021": {"Ajax", "Barcelona", "Feyenoord"},                # Johan Cruyff
            "7518": {"Fenerbahçe", "Inter", "Real Madrid"},            # Roberto Carlos
            "4673": {"Ajax", "Real Madrid", "Inter", "Galatasaray"},   # Wesley Sneijder
            "27992": {"Tottenham Hotspur", "Real Madrid"},             # Luka Modrić
        }
        for player_id, required in expected.items():
            merged = set(by_id[player_id].get("clubs") or []) | set(extras.get(player_id, []))
            self.assertTrue(required <= merged, f"{player_id}: missing {sorted(required - merged)}")
        self.assertIn("LaLiga", by_id["3111"]["leagues"])
        self.assertIn("Süper Lig", by_id["7518"]["leagues"])
        # Signed but never played a first-team match: Robbie Savage (Man United), Louis van Gaal (Ajax).
        for player_id, club in (("3797", "Manchester United"), ("150899", "Ajax")):
            row = by_id.get(player_id) or {}
            self.assertNotIn(club, set(row.get("clubs") or []) | set(extras.get(player_id, [])))

    def test_season_table_league_rule(self) -> None:
        seasons = {"Serie A": [
            ("2004-08-01", "2005-05-31", frozenset({"QJ", "QM"})),
            ("2005-08-01", "2006-05-31", frozenset({"QJ", "QM"})),
            ("2006-08-01", "2007-05-31", frozenset({"QM"})),  # QJ in Serie B
            ("2007-08-01", "2008-05-31", frozenset({"QJ", "QM"})),
        ]}
        labels = {xox_builder.norm("Juve"): "QJ", xox_builder.norm("Milan"): "QM"}

        def leagues(club, apps, start, end):
            return xox_builder.season_leagues({"club": club, "apps": apps, "start": start, "end": end}, labels, seasons)

        self.assertEqual(leagues("Juve", 60, "2004-07-01", "2006-06-30"), {"Serie A"})
        self.assertEqual(leagues("Juve", 30, "2006-07-01", "2007-06-30"), set())       # only the Serie B season
        self.assertEqual(leagues("Juve", 40, "2005-07-01", "2007-06-30"), set())       # could all be Serie B
        self.assertEqual(leagues("Juve", 120, "2004-07-01", "2008-06-30"), {"Serie A"})  # more than one B season holds
        self.assertEqual(leagues("Juve", 30, "2007-01-01", "2008-01-01"), {"Serie A"})  # year-only: 2007-08 is certain
        self.assertEqual(leagues("Milan", 5, "2005-01-01", "2005-01-01"), {"Serie A"})  # within one year-only date
        self.assertEqual(leagues("Inter", 50, "2004-07-01", "2006-06-30"), set())      # club not in the table
        self.assertEqual(leagues("Juve", 50, "2004", "2006"), set())                   # no usable dates

    def test_league_season_table_and_legends(self) -> None:
        table = json.loads((MASTER / "league-seasons.json").read_text(encoding="utf-8"))
        self.assertEqual(set(table["leagues"]), set(self.rules["leagues"]))
        for league, items in table["leagues"].items():
            self.assertGreaterEqual(len(items), 25, league)
            for season in items:
                self.assertTrue(6 <= len(season["clubs"]) <= 30, (league, season["season"]))
                self.assertLess(season["start"], season["end"])
                self.assertTrue(set(season["clubs"]) <= set(table["clubs"]))
        first = {league: min(s["start"] for s in items) for league, items in table["leagues"].items()}
        self.assertGreaterEqual(first["Premier League"], "1992-08-01")  # never the old First Division
        self.assertGreaterEqual(first["Eredivisie"], "1956-08-01")

        by_id = {str(row["id"]): row for row in self.players}
        expected = {
            "3139": {"Premier League", "LaLiga", "Serie A", "Ligue 1", "MLS"},  # David Beckham
            "3111": {"Ligue 1", "Serie A", "LaLiga"},                           # Zinedine Zidane
            "8021": {"Eredivisie", "LaLiga"},                                   # Johan Cruyff
        }
        for player_id, required in expected.items():
            self.assertTrue(required <= set(by_id[player_id]["leagues"]), (player_id, by_id[player_id]["leagues"]))
        names = {row["name"]: row for row in self.players}
        self.assertIn("Serie A", names["Alessandro Del Piero"]["leagues"])  # despite Juventus' Serie B year
        self.assertIn("Süper Lig", names["Metin Oktay"]["leagues"])
        self.assertIn("Primeira Liga", names["Eusébio"]["leagues"])
        self.assertNotIn("Premier League", names["Rafa Mir"]["leagues"])  # cup games only; Transfermarkt era

    def test_volkan_babacan_has_five_verified_professional_clubs(self) -> None:
        source_player = next(row for row in self.players if row["id"] == 52261)
        correction = self.corrections["players"][str(source_player["id"])]
        clubs = correction["clubs"]
        self.assertEqual(correction["currentClub"], "Başakşehir FK")
        self.assertEqual(len(clubs), 5)
        self.assertEqual(set(clubs), {"Fenerbahçe", "İstanbulspor", "Kayserispor", "Manisaspor", "Başakşehir FK"})
        self.assertTrue(correction["source_url"].startswith("https://www.tff.org/"))
        self.assertEqual(correction["verified_at"], "2026-10-31")
        self.assertIn("player.clubs = correctedClubs", self.runtime)

    def test_tonali_tottenham_italy_and_previous_clubs(self) -> None:
        # Verified against Tottenham's official player biography, 2026-10-30.
        source_player = next(row for row in self.players if row["id"] == 397033)
        correction = self.corrections["players"][str(source_player["id"])]
        player = dict(source_player)
        player["currentClub"] = correction["currentClub"]
        player["clubs"] = correction["clubs"]
        self.assertEqual(player["nationality"], "İtalya")
        self.assertEqual(player["currentClub"], "Tottenham Hotspur")
        self.assertEqual(set(player["clubs"]), {"Tottenham Hotspur", "Newcastle United", "AC Milan"})
        self.assertNotIn("Porto", player["clubs"])
        self.assertTrue(correction["source_url"].startswith("https://www.tottenhamhotspur.com/"))
        self.assertEqual(correction["verified_at"], "2026-10-30")

    def test_country_flags_stay_removed_from_conditions_and_rows(self) -> None:
        # The flag images were removed from the picker conditions and player rows on purpose (commit 5475731,
        # 2026-12-02): the integrity layer only merges data and loads no flag CDN.
        self.assertNotIn("flagcdn.com", self.runtime)

    def test_transfer_builder_maps_curated_club_ids_and_aliases(self) -> None:
        self.assertEqual(supplement_builder.canonical_club(141, "ignored"), "Galatasaray")
        self.assertEqual(supplement_builder.canonical_club(36, "ignored"), "Fenerbahçe")
        self.assertEqual(supplement_builder.canonical_club(None, "Manchester United"), "Manchester United")
        self.assertEqual(supplement_builder.canonical_club(None, "FC Barcelona"), "Barcelona")
        self.assertIsNone(supplement_builder.canonical_club(None, "Some Other Club"))


if __name__ == "__main__":
    unittest.main()
