#!/usr/bin/env python3
"""Small end-to-end fixture test for the side-game player-pool pipeline."""

from __future__ import annotations

import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace

import duckdb

import build_career_twin_pool as career_builder
import build_transfermarkt_master_pool as master_builder
import build_xox_master_pool as xox_builder
import validate_side_game_pools as validator
import build_wikipedia_infobox as infobox_builder
import merge_wikidata_master as merge_builder
import check_player_sources as source_check


ROOT = Path(__file__).resolve().parents[1]
RULES = ROOT / "side-games" / "data" / "master" / "xox-rules.json"

# Keep the synthetic fixture synchronized with every canonical nationality
# understood by the XOX builder. This avoids duplicating a stale country list
# in the test whenever the production pool is expanded.
ENGLISH_COUNTRIES = []
_seen_countries = set()
for _source_country, _canonical_country in xox_builder.COUNTRY_MAP.items():
    if _canonical_country in _seen_countries:
        continue
    ENGLISH_COUNTRIES.append(_source_country)
    _seen_countries.add(_canonical_country)


def create_fixture(path: Path, player_count: int = 300) -> None:
    connection = duckdb.connect(str(path))
    connection.execute(
        """
        CREATE TABLE competitions(competition_id VARCHAR, name VARCHAR);
        CREATE TABLE clubs(club_id INTEGER, name VARCHAR, domestic_competition_id VARCHAR);
        CREATE TABLE national_teams(national_team_id INTEGER, name VARCHAR, country_name VARCHAR);
        CREATE TABLE players(
          player_id INTEGER, name VARCHAR, player_code VARCHAR, date_of_birth DATE,
          height_in_cm INTEGER, position VARCHAR, sub_position VARCHAR, foot VARCHAR,
          current_club_id INTEGER, current_club_name VARCHAR,
          current_club_domestic_competition_id VARCHAR, country_of_citizenship VARCHAR,
          current_national_team_id INTEGER, market_value_in_eur BIGINT,
          highest_market_value_in_eur BIGINT, international_caps INTEGER,
          international_goals INTEGER, last_season INTEGER
        );
        CREATE TABLE appearances(
          appearance_id VARCHAR, game_id INTEGER, player_id INTEGER, player_club_id INTEGER,
          date DATE, competition_id VARCHAR, goals INTEGER, assists INTEGER,
          yellow_cards INTEGER, red_cards INTEGER
        );
        """
    )
    leagues = list(xox_builder.LEAGUE_ALIASES)
    connection.executemany(
        "INSERT INTO competitions VALUES (?, ?)",
        [(f"L{index}", league) for index, league in enumerate(leagues, 1)],
    )
    clubs = list(xox_builder.CLUB_ALIASES)
    reserved_ids = [36, 141, 114, 449]
    club_rows = []
    for index, club in enumerate(clubs):
        club_id = reserved_ids[index] if index < len(reserved_ids) else 1_000 + index
        league_index = index % len(leagues)
        club_rows.append((club_id, club, f"L{league_index + 1}"))
    connection.executemany("INSERT INTO clubs VALUES (?, ?, ?)", club_rows)
    connection.executemany(
        "INSERT INTO national_teams VALUES (?, ?, ?)",
        [(index + 1, country, country) for index, country in enumerate(ENGLISH_COUNTRIES)],
    )

    player_rows = []
    appearance_rows = []
    start = date(1990, 1, 1)
    for index in range(player_count):
        player_id = 10_000 + index
        club_id, club_name, league_id = club_rows[index % len(club_rows)]
        country = ENGLISH_COUNTRIES[index % len(ENGLISH_COUNTRIES)]
        player_rows.append(
            (
                player_id,
                f"Fixture Player {index:03d}",
                f"fixture-player-{index}",
                start + timedelta(days=index * 23),
                165 + index % 35,
                ["Attack", "Defender", "Midfield", "Goalkeeper"][index % 4],
                None,
                "right",
                club_id,
                club_name,
                league_id,
                country,
                index % len(ENGLISH_COUNTRIES) + 1,
                1_000_000 + index * 25_000,
                2_000_000 + index * 50_000,
                index % 100,
                index % 30,
                2010 if index % 3 == 0 else 2025,
            )
        )
        for appearance in range(3):
            appearance_rows.append(
                (
                    f"a-{player_id}-{appearance}",
                    player_id * 10 + appearance,
                    player_id,
                    club_id,
                    date(2024, 8, 1) + timedelta(days=appearance),
                    league_id,
                    1 if appearance == 0 else 0,
                    1 if appearance == 1 else 0,
                    1 if appearance == 2 else 0,
                    0,
                )
            )
    connection.executemany("INSERT INTO players VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", player_rows)
    connection.executemany("INSERT INTO appearances VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", appearance_rows)
    connection.close()


class SideGamePoolPipelineTest(unittest.TestCase):
    def test_master_and_views_use_one_transfermarkt_identity(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            database = root / "fixture.duckdb"
            master_path = root / "transfermarkt-players.json"
            master_meta_path = root / "transfermarkt-meta.json"
            xox_path = root / "xox-players.json"
            xox_meta_path = root / "xox-meta.json"
            fixture_rules_path = root / "xox-rules.json"
            career_meta_path = root / "career-meta.json"
            fixture_rules = json.loads(RULES.read_text(encoding="utf-8"))
            fixture_rules.pop("audience_profile", None)
            fixture_rules_path.write_text(json.dumps(fixture_rules), encoding="utf-8")
            create_fixture(database)
            original_revision = master_builder.upstream_revision
            master_builder.upstream_revision = lambda: "f" * 40
            try:
                master_builder.build(
                    SimpleNamespace(
                        database=database,
                        output=master_path,
                        meta=master_meta_path,
                        min_players=100,
                        max_players=0,
                    )
                )
            finally:
                master_builder.upstream_revision = original_revision
            # The Wikidata merge marks whole-career totals; simulate it so Career Twin sees both kinds of rows.
            merged = json.loads(master_path.read_text(encoding="utf-8"))
            for index, player in enumerate(merged):
                player["career_stats_source"] = "transfermarkt_2012" if index % 3 == 0 else "wikipedia_infobox"
            master_path.write_text(json.dumps(merged), encoding="utf-8")
            xox_builder.build(
                SimpleNamespace(
                    master=master_path,
                    master_meta=master_meta_path,
                    rules=fixture_rules_path,
                    output=xox_path,
                    meta=xox_meta_path,
                    min_players=100,
                    max_players=0,
                )
            )
            career_builder.build(
                SimpleNamespace(
                    master=master_path,
                    master_meta=master_meta_path,
                    output=career_meta_path,
                    players_output=career_meta_path.with_name("players.json"),
                    min_metric_players=100,
                    min_active_metrics=5,
                )
            )

            master = json.loads(master_path.read_text(encoding="utf-8"))
            master_meta = json.loads(master_meta_path.read_text(encoding="utf-8"))
            xox = json.loads(xox_path.read_text(encoding="utf-8"))
            xox_meta = json.loads(xox_meta_path.read_text(encoding="utf-8"))
            rules = json.loads(fixture_rules_path.read_text(encoding="utf-8"))
            career_meta = json.loads(career_meta_path.read_text(encoding="utf-8"))
            validator.validate_master(master, master_meta, 100)
            validator.validate_xox(xox, xox_meta, rules, {row["id"] for row in master}, 100)
            validator.validate_career(career_meta, 100)
            self.assertEqual(len(master), 300)
            self.assertEqual(len(xox), 300)
            self.assertEqual(master_meta["historical_player_count"], 100)
            self.assertEqual(xox_meta["historical_player_count"], 100)
            self.assertTrue(all(player["weight_kg"] is None for player in master))
            # Card totals come from the appearance log (one yellow, no red per fixture player).
            self.assertTrue(all(player["career_yellow_cards"] == 1 and player["career_red_cards"] == 0 for player in master))
            self.assertIn("weight_kg", career_meta["disabled_metrics"])
            # The game loads this slim pool, not the full master: identity plus active metric values only.
            career_players = json.loads(career_meta_path.with_name("players.json").read_text(encoding="utf-8"))
            self.assertEqual(len(career_players), career_meta["runtime_player_count"])
            self.assertTrue(all("clubs" not in player and "weight_kg" not in player for player in career_players))
            self.assertNotIn("weight_kg", career_meta["active_metrics"])
            # "Career league goals / matches" only come from whole-career totals, never the 2012+ log.
            sources = {player["id"]: player["career_stats_source"] for player in master}
            for player in career_players:
                if sources[player["id"]] == "transfermarkt_2012":
                    self.assertNotIn("career_goals", player)
                    self.assertNotIn("career_appearances", player)
            self.assertTrue(any("career_goals" in player for player in career_players))

    def test_swapped_appearance_rows_do_not_add_the_opponent_club(self) -> None:
        """Arsenal's line-up at Vorskla Poltava (2018) is logged under Vorskla's club id upstream."""
        with tempfile.TemporaryDirectory() as temporary:
            database = Path(temporary) / "swap.duckdb"
            connection = duckdb.connect(str(database))
            connection.execute(
                """
                CREATE TABLE competitions(competition_id VARCHAR, name VARCHAR);
                CREATE TABLE clubs(club_id INTEGER, name VARCHAR, domestic_competition_id VARCHAR);
                CREATE TABLE national_teams(national_team_id INTEGER, name VARCHAR, country_name VARCHAR);
                CREATE TABLE players(
                  player_id INTEGER, name VARCHAR, player_code VARCHAR, date_of_birth DATE,
                  height_in_cm INTEGER, position VARCHAR, sub_position VARCHAR, foot VARCHAR,
                  current_club_id INTEGER, current_club_name VARCHAR,
                  current_club_domestic_competition_id VARCHAR, country_of_citizenship VARCHAR,
                  current_national_team_id INTEGER, market_value_in_eur BIGINT,
                  highest_market_value_in_eur BIGINT, international_caps INTEGER,
                  international_goals INTEGER, last_season INTEGER
                );
                CREATE TABLE appearances(
                  appearance_id VARCHAR, game_id INTEGER, player_id INTEGER, player_club_id INTEGER,
                  date DATE, competition_id VARCHAR, goals INTEGER, assists INTEGER,
                  yellow_cards INTEGER, red_cards INTEGER
                );
                CREATE TABLE games(game_id INTEGER, home_club_id INTEGER, away_club_id INTEGER);
                INSERT INTO competitions VALUES ('GB1', 'premier-league'), ('EL', 'europa-league');
                INSERT INTO clubs VALUES (11, 'Arsenal FC', 'GB1'), (99, 'Vorskla Poltava', 'UKR1'), (5, 'Chelsea FC', 'GB1');
                INSERT INTO players VALUES
                  (1, 'Swapped Winger', 'w', DATE '2001-09-05', 178, 'Attack', NULL, 'left', 11, 'Arsenal FC', 'GB1',
                   'England', NULL, 1, 1, 10, 2, 2025),
                  (2, 'Real Loanee', 'l', DATE '2000-01-01', 180, 'Defender', NULL, 'right', 11, 'Arsenal FC', 'GB1',
                   'England', NULL, 1, 1, 0, 0, 2025);
                INSERT INTO games VALUES (500, 99, 11), (600, 5, 99);
                """
            )
            rows = [(f"a{i}", 1000 + i, 1, 11, date(2019, 1, 1) + timedelta(days=i), "GB1", 0, 0, 0, 0) for i in range(12)]
            rows.append(("swap", 500, 1, 99, date(2018, 11, 29), "EL", 0, 0, 0, 0))  # filed under the opponent
            rows += [(f"b{i}", 2000 + i, 2, 11, date(2019, 1, 1) + timedelta(days=i), "GB1", 0, 0, 0, 0) for i in range(12)]
            rows.append(("loan", 600, 2, 99, date(2018, 3, 1), "EL", 0, 0, 0, 0))  # a real Vorskla match, not vs Arsenal
            connection.executemany("INSERT INTO appearances VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", rows)
            connection.close()
            output, meta = Path(temporary) / "master.json", Path(temporary) / "meta.json"
            original_revision = master_builder.upstream_revision
            master_builder.upstream_revision = lambda: "f" * 40
            try:
                master_builder.build(SimpleNamespace(database=database, output=output, meta=meta, min_players=1, max_players=0))
            finally:
                master_builder.upstream_revision = original_revision
            players = {row["id"]: row for row in json.loads(output.read_text(encoding="utf-8"))}
            self.assertEqual(players[1]["clubs"], ["Arsenal FC"])
            self.assertEqual(players[1]["club_ids"], [11])
            self.assertEqual(players[1]["career_appearances"], 13)  # the match itself still counts
            self.assertEqual(players[2]["clubs"], ["Arsenal FC", "Vorskla Poltava"])



class InfoboxParsingTest(unittest.TestCase):
    SAMPLE = """{{short description|x}}
{{Infobox football biography
| height = {{cvt|1.91|m}}
| youth_clubs1 = [[Sakaryaspor]]
| years1 = 1987–1990
| clubs1 = [[Sakaryaspor]]
| caps1 = 41
| goals1 = 19
| years2 = 1992–1995
| clubs2 = [[Galatasaray S.K. (football)|Galatasaray]]
| caps2 = 90<!-- league only -->
| goals2 = 54<ref>x</ref>
| years3 = 1995
| clubs3 = → [[Torino F.C.|Torino]] (loan)
| caps3 = 5
| goals3 = (1)
| years4 = 1996
| clubs4 = [[Galatasaray S.K. (football)|Galatasaray]]
| caps4 = 10
| goals4 = 2
| national_team1 = [[Turkey national under-21 football team|Turkey U21]]
| national_caps1 = 16
| national_goals1 = 5
| national_team2 = [[Turkey national football team|Turkey]]
| national_caps2 = 112
| national_goals2 = [[List of international goals scored by Hakan Şükür|51]]
}}
Body text."""

    def test_parse_reads_spells_national_teams_and_height(self) -> None:
        box = infobox_builder.parse(self.SAMPLE)
        self.assertEqual(box["height_cm"], 191)
        self.assertEqual([(c["club"], c["apps"], c["goals"], c["loan"]) for c in box["clubs"]], [
            ("Sakaryaspor", 41, 19, False), ("Galatasaray S.K. (football)", 90, 54, False),
            ("Torino F.C.", 5, 1, True), ("Galatasaray S.K. (football)", 10, 2, False)])
        self.assertEqual([(t["label"], t["caps"], t["goals"], t["youth"]) for t in box["national"]],
                         [("Turkey U21", 16, 5, True), ("Turkey", 112, 51, False)])

    def test_cross_check_uses_fresh_totals_and_senior_caps_only(self) -> None:
        box = infobox_builder.parse(self.SAMPLE)
        row = {"wikidata_id": "Q1", "career_appearances": 120, "career_goals": 60, "career_stats_source": "wikidata_league",
               "international_caps": 100, "international_goals": 40, "club_count": 2, "height_cm": None}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "infobox.json"
            path.write_text(json.dumps({"players": {"Q1": box}}), encoding="utf-8")
            old, merge_builder.INFOBOX = merge_builder.INFOBOX, path
            try:
                stats: dict = {}
                merge_builder.cross_check_infoboxes([row], stats)
            finally:
                merge_builder.INFOBOX = old
        self.assertEqual((row["career_appearances"], row["career_goals"], row["career_stats_source"]), (146, 76, "wikipedia_infobox"))
        self.assertEqual((row["international_caps"], row["international_goals"]), (112, 51))  # U21 caps left out
        self.assertEqual(row["club_count"], 3)  # Galatasaray twice counts once; the loan club counts
        self.assertEqual(row["career_clubs"], ["Sakaryaspor", "Galatasaray S.K.", "Torino F.C.", "Galatasaray S.K."])
        self.assertEqual(row["height_cm"], 191)

    def test_infobox_club_path_extends_but_never_drops_wikidata_clubs(self) -> None:
        box = infobox_builder.parse(self.SAMPLE)
        shorter = {"wikidata_id": "Q1", "career_clubs": ["Galatasaray S.K."], "height_cm": 191}
        different = {"wikidata_id": "Q1", "career_clubs": ["Galatasaray S.K.", "Inter Milan"], "height_cm": 191}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "infobox.json"
            path.write_text(json.dumps({"players": {"Q1": box}}), encoding="utf-8")
            old, merge_builder.INFOBOX = merge_builder.INFOBOX, path
            try:
                merge_builder.cross_check_infoboxes([shorter, different], {})
            finally:
                merge_builder.INFOBOX = old
        self.assertEqual(shorter["career_clubs"], ["Sakaryaspor", "Galatasaray S.K.", "Torino F.C.", "Galatasaray S.K."])
        self.assertEqual(different["career_clubs"], ["Galatasaray S.K.", "Inter Milan"])  # Inter is not in the infobox

    def test_youth_caps_from_transfermarkt_are_replaced_by_senior_caps(self) -> None:
        sample = self.SAMPLE.replace("| national_caps2 = 112", "| national_caps2 = 1").replace(
            "[[List of international goals scored by Hakan Şükür|51]]", "0")
        box = infobox_builder.parse(sample)
        leaked = {"wikidata_id": "Q2", "international_caps": 16, "international_goals": 5, "height_cm": 191}
        youth_only = {"wikidata_id": "Q3", "international_caps": 16, "international_goals": 5, "height_cm": 191}
        senior = {"wikidata_id": "Q4", "international_caps": 3, "international_goals": 0, "height_cm": 191}
        no_senior_box = infobox_builder.parse(sample.replace("| national_team2 = [[Turkey national football team|Turkey]]\n", "")
                                              .replace("| national_caps2 = 1\n", "").replace("| national_goals2 = 0\n", ""))
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "infobox.json"
            path.write_text(json.dumps({"players": {"Q2": box, "Q3": no_senior_box, "Q4": box}}), encoding="utf-8")
            old, merge_builder.INFOBOX = merge_builder.INFOBOX, path
            try:
                stats: dict = {}
                merge_builder.cross_check_infoboxes([leaked, youth_only, senior], stats)
            finally:
                merge_builder.INFOBOX = old
        self.assertEqual((leaked["international_caps"], leaked["international_goals"]), (1, 0))  # Yasin Özcan's case
        self.assertIsNone(youth_only["international_caps"])
        self.assertEqual(senior["international_caps"], 3)  # Transfermarkt ahead of a lagging infobox stays
        self.assertEqual(stats["infobox"]["caps_youth_fixed"], 2)


class MergeSanityTest(unittest.TestCase):
    def test_first_listed_position_wins_over_a_goalkeeper_label(self) -> None:
        self.assertEqual(merge_builder.position_of(["forward", "goalkeeper"])[0], "Attack")
        self.assertEqual(merge_builder.position_of(["goalkeeper", "forward"])[0], "Goalkeeper")
        self.assertEqual(merge_builder.position_of(["goalkeeper", "forward"], outfield_only=True)[0], "Attack")
        self.assertEqual(merge_builder.position_of(["goalkeeper"], outfield_only=True)[0], "Missing")
        self.assertTrue(merge_builder.scoring_keeper(159, 354))  # Agustín Delgado
        self.assertFalse(merge_builder.scoring_keeper(46, 600))  # Chilavert stays a keeper
        self.assertFalse(merge_builder.scoring_keeper(None, 300))

    def test_only_real_dates_are_kept(self) -> None:
        self.assertIsNone(merge_builder.iso_date("http://www"))
        self.assertIsNone(merge_builder.iso_date(None))
        self.assertEqual(merge_builder.iso_date("1985-02-05T00:00:00Z"), "1985-02-05")

    def test_youth_caps_leak(self) -> None:
        self.assertTrue(merge_builder.youth_caps_leak(20, 1, [20, 8]))
        self.assertTrue(merge_builder.youth_caps_leak(20, None, [20]))
        self.assertFalse(merge_builder.youth_caps_leak(20, None, [18]))  # no exact youth match: keep
        self.assertFalse(merge_builder.youth_caps_leak(37, 37, [12]))
        self.assertFalse(merge_builder.youth_caps_leak(0, None, [0]))


class SourceCheckTest(unittest.TestCase):
    """The cross-source check: Transfermarkt profile, appearance log and match events, Wikidata, Wikipedia."""

    def run_check(self, master, events_db=True, sup=None, boxes=None, reep=None):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "tm.duckdb"
            con = duckdb.connect(str(db))
            con.execute("CREATE TABLE players (player_id INT, date_of_birth DATE, height_in_cm INT, country_of_citizenship VARCHAR,"
                        " position VARCHAR, international_caps INT, international_goals INT)")
            con.execute("INSERT INTO players VALUES (1, '1990-05-04', 180, 'Turkey', 'Attack', 30, 5),"
                        " (2, '1995-02-02', 190, 'France', 'Goalkeeper', 0, 0)")
            con.execute("CREATE TABLE appearances (game_id INT, player_id INT, goals INT, assists INT, yellow_cards INT, red_cards INT)")
            con.execute("INSERT INTO appearances VALUES (10, 1, 1, 1, 1, 0), (11, 1, 2, 0, 0, 0), (12, 1, 0, 0, 1, 0), (13, 2, 0, 0, 0, 0)")
            con.execute("CREATE TABLE game_events (game_id INT, player_id INT, player_assist_id INT, type VARCHAR, description VARCHAR)")
            if events_db:
                con.execute("INSERT INTO game_events VALUES (10, 1, NULL, 'Goals', 'Right-footed shot'),"
                            " (10, 9, 1, 'Goals', 'Header'), (10, 1, NULL, 'Cards', '1. Yellow card  , Foul'),"
                            " (11, 1, NULL, 'Goals', 'Penalty'), (11, 1, NULL, 'Goals', 'Left-footed shot'),"
                            " (12, 1, NULL, 'Cards', '2. Yellow card  , Foul'), (12, 1, NULL, 'Cards', 'Red card  , Foul'),"
                            " (13, 2, NULL, 'Cards', 'Second yellow  , Foul')")
            con.close()
            profile, logged, events, cards, club_apps = source_check.tm_sources(db)
        return source_check.check(master, profile, logged, events, sup or {}, boxes or {}, reep or {}, cards, club_apps)

    def player(self, **kw):
        base = {"id": 1, "name": "Test Oyuncu", "birth_date": "1990-05-04", "nationality": "Turkey", "position": "Attack",
                "superlig_appearances": 50, "career_assists": 1, "career_yellow_cards": 2, "career_red_cards": 0,
                "clubs": ["Kasimpasa", "Zenit Sankt-Peterburg"], "career_clubs": ["Kasımpaşa S.K.", "FC Zenit Saint Petersburg"],
                "club_count": 2, "status": "active", "international_caps": 30}
        base.update(kw)
        return base

    def test_event_log_disagreement_takes_the_mean(self):
        p = self.player()
        report = self.run_check([p])
        sl = report["summary"]["superlig"]
        self.assertEqual(sl["tm_goals_2012"], {"agree": 1})
        self.assertEqual(sl["career_assists"]["agree"], 1)
        # the event log has a red card the appearance log lacks: the mean of 0 and 1 rounds up to 1
        self.assertEqual(sl["career_red_cards"], {"averaged": 1})
        self.assertEqual(p["career_red_cards"], 1)

    def test_nationality_follows_the_national_team_and_birth_date_follows_wikidata(self):
        sup = {"teams": {"Q1": {"kind": "national", "label": "Germany national football team"}},
               "labels": {"Q20": "Turkey", "Q21": "Germany"},
               "players": {"Q9": {"stints": [{"team": "Q1", "apps": 12, "goals": 1, "start": "2015"}],
                                  "citizenship": ["Q20", "Q21"], "birth_date": "1990-05-07"}}, "by_tm_id": {}}
        played = self.player(wikidata_id="Q9", international_caps=12)
        germans = self.player(id=2, name="Başka", nationality="Germany")
        self.run_check([played, germans], sup=sup)
        self.assertEqual(played["nationality"], "Germany")
        self.assertEqual(played["birth_date"], "1990-05-07")
        sup["players"]["Q9"]["stints"] = []
        sup["players"]["Q9"]["citizenship"] = ["Q21"]
        never = self.player(wikidata_id="Q9", international_caps=0)
        self.run_check([never, self.player(id=2, nationality="Germany")], sup=sup)
        self.assertEqual(never["nationality"], "Germany")
        sup["players"]["Q9"]["citizenship"] = ["Q22"]
        sup["labels"]["Q22"] = "United Kingdom"
        english = self.player(wikidata_id="Q9", nationality="England", international_caps=0)
        self.run_check([english, self.player(id=2, nationality="United Kingdom")], sup=sup)
        self.assertEqual(english["nationality"], "England")  # a home nation is part of the United Kingdom
        sup["teams"]["Q2"] = {"kind": "national", "label": "Catalonia national football team"}
        sup["players"]["Q9"]["stints"] = [{"team": "Q1", "apps": 5, "start": "2010"}, {"team": "Q2", "apps": 3, "start": "2016"}]
        catalan = self.player(wikidata_id="Q9", nationality="Spain", international_caps=5)
        self.run_check([catalan, self.player(id=2, nationality="Germany")], sup=sup)
        self.assertEqual(catalan["nationality"], "Germany")  # Catalonia is not a country team
        sup["teams"]["Q2"] = {"kind": "national", "label": "Great Britain Olympic football team"}
        olympian = self.player(wikidata_id="Q9", nationality="Spain", international_caps=5)
        self.run_check([olympian, self.player(id=2, nationality="Germany"), self.player(id=3, nationality="United Kingdom")], sup=sup)
        self.assertEqual(olympian["nationality"], "Germany")  # an Olympic Great Britain side is not a country team

    def test_club_variants_match_and_missing_spell_raises_count(self):
        p = self.player(clubs=["Kasimpasa", "Zenit Sankt-Peterburg", "Galatasaray"])
        report = self.run_check([p])
        self.assertEqual(p["club_count"], 3)
        self.assertEqual(report["summary"]["superlig"]["clubs"], {"fixed": 1})

    def test_club_names_spelled_differently_are_one_club(self):
        same = source_check.same_club
        t = source_check.club_tokens
        for a, b in (("Club Internacional de Fútbol Miami", "Inter Miami CF"), ("FC Nordsjaelland", "FC Nordsjælland"),
                     ("Bröndby IF", "Brøndby IF"), ("Allmänna Idrottsklubben", "AIK Fotboll"), ("1.FC Nuremberg", "1. FC Nürnberg"),
                     ("Los Angeles Galaxy", "LA Galaxy")):
            self.assertTrue(same(t(a), t(b)), (a, b))
        # A spelling that shares only a city-like word is listed for a look, never counted as a new club.
        self.assertTrue(source_check.maybe_same_club(t("Montpellier HSC"), t("Montpellier Hérault SC")))
        self.assertFalse(same(t("Real Madrid"), t("Atlético Madrid")))
        self.assertFalse(same(t("AC Milan"), t("Inter Milan")))
        self.assertFalse(same(t("Newcastle United"), t("Leeds United")))

    def test_height_follows_the_sources_that_agree(self):
        boxes = {"Q9": {"clubs": [], "national": [], "height_cm": 181}}
        odd = self.player(height_cm=190, wikidata_id="Q9")
        self.run_check([odd], boxes=boxes, reep={"1": {"height_cm": 180}})
        self.assertEqual(odd["height_cm"], 180)
        sides = self.player(height_cm=180, wikidata_id="Q9")
        self.run_check([sides], boxes={"Q9": {"clubs": [], "national": [], "height_cm": 190}}, reep={"1": {"height_cm": 181}})
        self.assertEqual(sides["height_cm"], 180)

    def test_career_total_below_superlig_matches_is_dropped(self):
        p = self.player(career_appearances=1, career_goals=0, career_stats_source="wikipedia_infobox", superlig_appearances=352)
        self.run_check([p])
        self.assertIsNone(p["career_appearances"])
        self.assertIsNone(p["career_goals"])

    def test_retired_caps_settled_by_wikidata_and_infobox(self):
        sup = {"teams": {"Q1": {"kind": "national", "label": "Turkey national football team"}}, "labels": {},
               "players": {"Q9": {"stints": [{"team": "Q1", "apps": 62, "goals": 9}]}}, "by_tm_id": {"1": "Q9"}}
        boxes = {"Q9": {"clubs": [], "national": [{"caps": 62, "goals": 9}]}}
        p = self.player(status="retired", international_caps=30, wikidata_id="Q9")
        report = self.run_check([p], sup=sup, boxes=boxes)
        self.assertEqual(p["international_caps"], 62)
        self.assertEqual(p["international_goals"], 9)
        self.assertEqual(report["summary"]["superlig"]["international_caps"], {"fixed": 1})

    def test_second_yellows_count_as_red_cards(self):
        history = {"career_red_cards": 1}
        self.assertEqual(master_builder.red_cards(history, {"second_yellows": 2, "uncovered_games": 0}, True), 3)
        self.assertFalse(master_builder.red_cards_partial(history, {"second_yellows": 2, "uncovered_games": 0}, True))
        self.assertTrue(master_builder.red_cards_partial(history, {"second_yellows": 0, "uncovered_games": 4}, True))
        self.assertEqual(master_builder.red_cards(history, None, False), 1)
        self.assertTrue(master_builder.red_cards_partial(history, None, False))
        self.assertIsNone(master_builder.red_cards({}, None, True))

    def test_missing_sources_are_single_source(self):
        report = self.run_check([self.player(id=5, birth_date="1996-01-02")], events_db=False)
        self.assertEqual(report["summary"]["superlig"]["career_assists"], {"single_source": 1})


if __name__ == "__main__":
    unittest.main()
