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
            # the classic Draft: its 1 MB document and every layer it carried
            "neon-xi-core.html",
            "chem-inspector-fix.js",
            "draft-mobile-ui.js",
            "draft-mobile.css",
            "draft-player-integrity-v1.js",
            "match-2d-compositor-v2.js",
            "match-depth.js",
            "match-scoreboard-v1.js",
            "match-stadium-user-v3.js",
            "prematch-mobile-v2.js",
            "tactical-workshop.js",
            "side-games/tournament-back-safe-v2.js",
            "social/party-draft-tournament-router-v1.js",
            "social/party-tournament-auto-entry-v1.js",
            "social/neon-social-flow-v3.js",
            "social/neon-social-matchmaking-v4.js",
            "side-games/career-twin/data/pipeline-career-error.log",
            "side-games/career-twin/data/pipeline-status.json",
        )
        leftovers = [path for path in obsolete_paths if (ROOT / path).exists()]
        self.assertEqual(leftovers, [], f"obsolete runtime artifacts returned: {leftovers}")

    def test_entrypoints_only_load_current_runtime_layers(self) -> None:
        root_index = (ROOT / "neon-shell.html").read_text(encoding="utf-8")   # the menu document index.html loads
        xox_index = (ROOT / "side-games/football-xox/index.html").read_text(encoding="utf-8")
        career_index = (ROOT / "side-games/career-twin/index.html").read_text(encoding="utf-8")

        for active_asset in (
            "./side-games/neon-home-v2.js",
            "./side-games/neon-home-v2.css",
            "./side-games/neon-arcade-ui-v1.js",
            "./side-games/neon-entry-v1.js",
            "./social/neon-social-drawer-v1.js",
        ):
            self.assertIn(active_asset, root_index)
        self.assertNotIn("home-raster-v2", root_index)
        self.assertNotIn("home-approved-v1.js", root_index)
        self.assertNotIn("home-coded-v", root_index)
        for retired in ("online-mobile-navigation-fix", "public-source-ui-guard", "neon-xi-core", "match-2d-", "draft-mobile",
                        "prematch-mobile", "tactical-", "party-draft-tournament-router", "tournament-back-safe"):
            self.assertNotIn(retired, root_index)

        self.assertIn("./game-v2.js", xox_index)
        self.assertIn("./xox-v5.css", xox_index)
        self.assertIn("../sidegame-skin-v2.css", xox_index)
        for retired in ("./unified-menu.css", "./unified-game.css", "./xox-neon-grid-v4.css", "./xox-dark-arena.css"):
            self.assertNotIn(retired, xox_index)
        # no styles inside the page; the page-to-page fade is the one line that must stand in the <head> itself
        fade = '<style media="(prefers-reduced-motion:no-preference)">@view-transition{navigation:auto}</style>'
        self.assertNotIn("<style", xox_index.replace(fade, "", 1))
        self.assertNotIn("./game.js", xox_index)
        self.assertNotIn("approved-reference", career_index)

    def test_boot_keeps_loader_fresh_but_allows_versioned_shell_cache(self) -> None:
        root_index = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('no-cache, no-store, must-revalidate', root_index)
        self.assertIn("const VERSION='", root_index)
        self.assertIn("fetch('./neon-shell.html?v='+encodeURIComponent(VERSION),{cache:'default'})", root_index)
        self.assertIn('<link rel="preconnect" href="https://www.gstatic.com" crossorigin>', root_index)
        # the shell is written as it is: no string patching of the document any more
        self.assertNotIn("html.slice(0,headPos)", root_index)
        self.assertNotIn("const injector=", root_index)
        # classic Draft room links open the current Draft XI
        self.assertIn("['nxAuto','nxCode','nxMatch','nxRole']", root_index)
        self.assertIn("./draft-xi/draft.html", root_index)

    def test_boot_masks_legacy_home_until_approved_home_is_ready(self) -> None:
        root_index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = (ROOT / "neon-shell.html").read_text(encoding="utf-8")
        loader = (ROOT / "side-games" / "sidegame-loader-v1.js").read_text(encoding="utf-8")
        # the legacy home stays hidden until the approved home is ready; the reveal waits for it (or the sign-in screen)
        self.assertIn('#bootHome:not(.nx-approved-home-v1){visibility:hidden!important', shell)
        self.assertIn('#bootHome.nx-approved-home-v1.active, #nxEntry[data-phase=welcome]:not([hidden])', shell)
        # no text band: the shared game loading screen covers the boot, in the app document and again in the core one
        self.assertNotIn('content:"NEON XI YÜKLENİYOR"', root_index)
        self.assertNotIn('NEON XI YÜKLENİYOR <span', root_index)
        self.assertIn("loader.src='./side-games/sidegame-loader-v1.js", root_index)
        self.assertIn('<body>\n<script src="./side-games/sidegame-loader-v1.js', shell)
        self.assertIn("window.NX_SG_LOADER=false", root_index)
        self.assertIn('#nxEntry[data-phase="welcome"]:not([hidden])|#nxEntry[hidden]', root_index)
        self.assertIn("const READY=me.dataset.ready?me.dataset.ready.split('|'):READY_ALL;", loader)
        self.assertIn("z-index:2147483646", loader)   # above the sign-in screen's session check

    def test_menu_shell_keeps_settings_and_legacy_hooks(self) -> None:
        shell = (ROOT / "neon-shell.html").read_text(encoding="utf-8")
        for hook in ('id="bootScreen"', 'id="bootHome"', 'id="nxSettingsOverlay"', 'data-open-neon-settings',
                     'id="neon-xi-settings-controller"', '"neon-xi-settings-v1"', 'id="singleModeBtn"'):
            self.assertIn(hook, shell)
        # nothing of the classic Draft game is left in the menu document
        for retired in ('id="draftScreen"', 'id="matchSimulation"', 'const PLAYERS', 'NEON_MENU', 'NEON_TOURNAMENT_HTML_B64'):
            self.assertNotIn(retired, shell)
        self.assertLess(len(shell.encode("utf-8")), 150_000)

    def test_imposter_uses_runtime_parts_not_legacy_build_parts(self) -> None:
        loader = (ROOT / "side-games/futbol-imposter.html").read_text(encoding="utf-8")
        self.assertIn("fetch('./parts/'+n", loader)
        self.assertFalse((ROOT / "side-games/.parts").exists())
        self.assertFalse((ROOT / "scripts/integrate_side_games.py").exists())


if __name__ == "__main__":
    unittest.main()
