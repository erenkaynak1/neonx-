#!/usr/bin/env python3
"""Regression checks for active runtime layers and removed legacy artifacts."""

from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class RuntimeHygieneTest(unittest.TestCase):
    def test_obsolete_runtime_artifacts_stay_removed(self) -> None:
        obsolete_paths = (
            "qa",
            "scripts/integrate_side_games.py",
            "side-games/.integration-trigger",
            "side-games/.parts",
            "side-games/home-approved-v1.js",
            "side-games/home-art-fix-v4.js",
            "side-games/home-coded-v1.js",
            "side-games/home-coded-v2.js",
            "side-games/home-coded-v3.js",
            "side-games/home-coded-v2-desktop.css",
            "side-games/home-coded-v2-polish.css",
            "side-games/home-coded-v3-trace2.css",
            "side-games/home-raster-v2.js",
            "side-games/tournament-back-fix.js",
            "online-mobile-navigation-fix-v1.js",
            "public-source-ui-guard-v1.js",
            "social/neon-social-flow-v3.js",
            "social/neon-social-matchmaking-v4.js",
            "side-games/career-twin/data/pipeline-career-error.log",
            "side-games/career-twin/data/pipeline-status.json",
        )
        leftovers = [path for path in obsolete_paths if (ROOT / path).exists()]
        self.assertEqual(leftovers, [], f"obsolete runtime artifacts returned: {leftovers}")

    def test_entrypoints_only_load_current_runtime_layers(self) -> None:
        root_index = (ROOT / "index.html").read_text(encoding="utf-8")
        xox_index = (ROOT / "side-games/football-xox/index.html").read_text(encoding="utf-8")
        career_index = (ROOT / "side-games/career-twin/index.html").read_text(encoding="utf-8")

        for active_asset in (
            "./side-games/neon-home-v2.js",
            "./side-games/neon-home-v2.css",
            "./side-games/neon-arcade-ui-v1.js",
            "./draft-mobile.css",
            "./draft-mobile-ui.js",
            "./draft-player-integrity-v1.js",
        ):
            self.assertIn(active_asset, root_index)
        self.assertNotIn("home-raster-v2", root_index)
        self.assertNotIn("home-approved-v1.js", root_index)
        self.assertNotIn("home-coded-v", root_index)
        # retired heuristic patches: a full-page scan on every DOM change (online nav, prematch text search) or a text scrubber
        for retired in ("online-mobile-navigation-fix", "public-source-ui-guard"):
            self.assertNotIn(retired, root_index)
        prematch = (ROOT / "prematch-mobile-v2.js").read_text(encoding="utf-8")
        self.assertIn("document.querySelector('#complete .nx-pm-head h2')", prematch)
        self.assertNotIn("const title=leaf(TITLE)", prematch)

        self.assertIn("./game-v2.js", xox_index)
        self.assertIn("./xox-v5.css", xox_index)
        self.assertIn("../sidegame-skin-v2.css", xox_index)
        for retired in ("./unified-menu.css", "./unified-game.css", "./xox-neon-grid-v4.css", "./xox-dark-arena.css", "<style>"):
            self.assertNotIn(retired, xox_index)
        self.assertNotIn("./game.js", xox_index)
        self.assertNotIn("approved-reference", career_index)

    def test_boot_keeps_loader_fresh_but_allows_versioned_core_cache(self) -> None:
        root_index = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('no-cache, no-store, must-revalidate', root_index)
        self.assertIn("const VERSION='", root_index)
        self.assertIn("fetch('./neon-xi-core.html?v='+encodeURIComponent(VERSION),{cache:'default'})", root_index)
        self.assertNotIn("fetch('./neon-xi-core.html?v='+encodeURIComponent(VERSION),{cache:'no-store'})", root_index)
        self.assertIn('<link rel="preconnect" href="https://www.gstatic.com" crossorigin>', root_index)

    def test_boot_masks_legacy_home_until_approved_home_is_ready(self) -> None:
        root_index = (ROOT / "index.html").read_text(encoding="utf-8")
        loader = (ROOT / "side-games" / "sidegame-loader-v1.js").read_text(encoding="utf-8")
        # the legacy home stays hidden until the approved home is ready; the reveal waits for it (or the sign-in screen)
        self.assertIn('#bootHome:not(.nx-approved-home-v1){visibility:hidden!important', root_index)
        self.assertIn('#bootHome.nx-approved-home-v1.active, #nxEntry[data-phase=welcome]:not([hidden])', root_index)
        # no text band: the shared game loading screen covers the boot, in the app document and again in the core one
        self.assertNotIn('content:"NEON XI YÜKLENİYOR"', root_index)
        self.assertNotIn('NEON XI YÜKLENİYOR <span', root_index)
        self.assertIn("loader.src='./side-games/sidegame-loader-v1.js", root_index)
        self.assertIn('<body$1><script src="./side-games/sidegame-loader-v1.js', root_index)
        self.assertIn("window.NX_SG_LOADER=false", root_index)
        self.assertIn('#nxEntry[data-phase="welcome"]:not([hidden])|#nxEntry[hidden]', root_index)
        self.assertIn("const READY=me.dataset.ready?me.dataset.ready.split('|'):READY_ALL;", loader)
        self.assertIn("z-index:2147483646", loader)   # above the sign-in screen's session check

    def test_match_scoreboard_is_an_ordered_external_runtime_slice(self) -> None:
        core = (ROOT / "neon-xi-core.html").read_text(encoding="utf-8")
        scoreboard_css = ROOT / "match-scoreboard-v1.css"
        scoreboard_js = ROOT / "match-scoreboard-v1.js"

        css_reference = '<link rel="stylesheet" href="./match-scoreboard-v1.css">'
        js_reference = '<script src="./match-scoreboard-v1.js"></script>'
        goal_guard = '<style id="neon-xi-goal-popup-guard">'

        self.assertTrue(scoreboard_css.is_file())
        self.assertTrue(scoreboard_js.is_file())
        self.assertEqual(core.count(css_reference), 1)
        self.assertEqual(core.count(js_reference), 1)
        self.assertNotIn('id="nx-premium-scoreboard-style"', core)
        self.assertNotIn('id="nx-premium-scoreboard-script"', core)
        self.assertLess(core.index(css_reference), core.index(js_reference))
        self.assertLess(core.index(js_reference), core.index(goal_guard))

        css = scoreboard_css.read_text(encoding="utf-8")
        script = scoreboard_js.read_text(encoding="utf-8")
        self.assertIn("#matchSimulation .matchScoreboard", css)
        self.assertIn("body.nx-reduced-effects #matchSimulation .nx-goal-lightning", css)
        self.assertIn("dataset.nxPremiumScoreboard", script)
        self.assertIn("new MutationObserver", script)

    def test_imposter_uses_runtime_parts_not_legacy_build_parts(self) -> None:
        loader = (ROOT / "side-games/futbol-imposter.html").read_text(encoding="utf-8")
        self.assertIn("fetch('./parts/'+n", loader)
        self.assertFalse((ROOT / "side-games/.parts").exists())
        self.assertFalse((ROOT / "scripts/integrate_side_games.py").exists())


if __name__ == "__main__":
    unittest.main()
