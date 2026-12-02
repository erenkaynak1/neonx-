#!/usr/bin/env python3
"""Regression checks for Football XOX career-history enrichment and flags."""

from __future__ import annotations

import json
import re
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path

import build_xox_transfer_supplement as supplement_builder
import build_xox_master_pool as xox_builder


ROOT = Path(__file__).resolve().parents[1]
XOX_DIR = ROOT / "side-games" / "football-xox"
MASTER = ROOT / "side-games" / "data" / "master"


class XoxDataIntegrityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.index = (XOX_DIR / "index.html").read_text(encoding="utf-8")
        cls.runtime = (XOX_DIR / "xox-data-integrity-v1.js").read_text(encoding="utf-8")
        cls.premium = (XOX_DIR / "xox-premium-game-v2.js").read_text(encoding="utf-8")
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
        self.assertGreaterEqual(enriched, 400)
        self.assertGreaterEqual(added, 400)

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

    def test_every_xox_nationality_has_a_visual_flag_mapping(self) -> None:
        self.assertIn("MutationObserver", self.premium)
        for nationality in self.rules["nationalities"]:
            self.assertIn(repr(nationality), self.premium, f"missing flag mapping for {nationality}")

    def test_transfer_builder_maps_curated_club_ids_and_aliases(self) -> None:
        self.assertEqual(supplement_builder.canonical_club(141, "ignored"), "Galatasaray")
        self.assertEqual(supplement_builder.canonical_club(36, "ignored"), "Fenerbahçe")
        self.assertEqual(supplement_builder.canonical_club(None, "Manchester United"), "Manchester United")
        self.assertEqual(supplement_builder.canonical_club(None, "FC Barcelona"), "Barcelona")
        self.assertIsNone(supplement_builder.canonical_club(None, "Some Other Club"))


    def test_xox_builder_uses_full_career_clubs(self) -> None:
        allowed = {club for clubs in self.rules["clubs"].values() for club in clubs}
        mapped = xox_builder.mapped_values(
            ["Galatasaray", "Inter", "Sporting Lisbon", "FC Porto"],
            xox_builder.CLUB_INDEX,
            allowed,
        )
        self.assertEqual(set(mapped), {"Galatasaray", "Inter", "Sporting CP", "Porto"})

    def test_xox_stat_conditions_only_use_trustworthy_career_totals(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            master_path, meta_path, rules_path = root / "master.json", root / "meta.json", root / "rules.json"
            output_path, output_meta_path = root / "xox.json", root / "xox-meta.json"
            master_path.write_text(json.dumps([
                {
                    "id": 1, "name": "Whole Career", "nationality": "Turkey", "clubs": [],
                    "club_ids": [], "career_clubs": ["Galatasaray", "Inter"], "leagues": [],
                    "career_goals": 120, "career_appearances": 350, "career_stats_source": "wikidata_league",
                    "international_caps": 60, "recognition_score": 300, "status": "legend"
                },
                {
                    "id": 2, "name": "Partial Career", "nationality": "Turkey", "clubs": [],
                    "club_ids": [], "career_clubs": ["Sporting Lisbon"], "leagues": [],
                    "career_goals": 500, "career_appearances": 900, "career_stats_source": "transfermarkt_2012",
                    "international_caps": 55, "recognition_score": 250, "status": "active"
                }
            ]), encoding="utf-8")
            meta_path.write_text(json.dumps({"provider": "test"}), encoding="utf-8")
            rules_path.write_text(json.dumps({
                "nationalities": ["Türkiye"], "clubs": {"Türkiye": ["Galatasaray", "Inter", "Sporting CP"]},
                "leagues": [], "statistics": [
                    {"metric": "goals", "threshold": 100, "label": "100+ Gol"},
                    {"metric": "internationalCaps", "threshold": 50, "label": "50+ Milli Maç"},
                    {"metric": "leagueAppearances", "threshold": 300, "label": "300+ Lig Maçı"}
                ], "audience_profile": {"minimum_runtime_players": 0}
            }), encoding="utf-8")
            args = SimpleNamespace(
                master=master_path, master_meta=meta_path, rules=rules_path,
                output=output_path, meta=output_meta_path, min_players=0, max_players=0
            )
            xox_builder.build(args)
            rows = {row["id"]: row for row in json.loads(output_path.read_text(encoding="utf-8"))}
            self.assertEqual(set(rows[1]["clubs"]), {"Galatasaray", "Inter"})
            self.assertEqual(rows[1]["stats"], {"goals": 120, "leagueAppearances": 350, "internationalCaps": 60})
            self.assertEqual(rows[2]["clubs"], ["Sporting CP"])
            self.assertEqual(rows[2]["stats"], {"internationalCaps": 55})



if __name__ == "__main__":
    unittest.main()
