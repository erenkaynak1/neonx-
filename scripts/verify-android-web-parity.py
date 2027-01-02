#!/usr/bin/env python3
"""Verify that an Android bundle contains the intended NEON XI web release files."""
import argparse
import hashlib
from pathlib import Path
from zipfile import ZipFile

FILES = (
    "index.html",
    "neon-android-ads.js",
    "draft-xi/ui/mac.mjs",
    "draft-xi/ui/draft.mjs",
    "side-games/football-xox/game-v2.js",
    "side-games/fethet/fethet-game-v2.js",
    "side-games/acik-artirma/aa-ui.mjs",
    "social/neon-social.js",
    "social/neon-social-safe-v4.js",
    "side-games/higher-lower/index.html",
    "side-games/higher-lower/hl-game-v1.js",
    "side-games/higher-lower/data/meta.json",
    "side-games/higher-lower/data/players.slim.json",
    "side-games/nx-fx-v1.js",
    "side-games/audio/dogru-cevap.mp3",
    "side-games/audio/yanlis-cevap.mp3",
    "side-games/audio/yeni-rekor.mp3",
    "side-games/audio/parti-daveti.mp3",
)
PREFIX = "base/assets/public/"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("aab", type=Path)
    parser.add_argument("--web-root", type=Path, default=Path(__file__).resolve().parent.parent,
                        help="intended web release checkout (not the staging folder used by Capacitor)")
    args = parser.parse_args()
    mismatches = []
    with ZipFile(args.aab) as bundle:
        entries = set(bundle.namelist())
        for path in FILES:
            expected = args.web_root / path
            key = PREFIX + path
            if not expected.is_file():
                mismatches.append(f"{path}: missing from intended web release")
            elif key not in entries:
                mismatches.append(f"{path}: missing from Android bundle")
            elif hashlib.sha256(expected.read_bytes()).digest() != hashlib.sha256(bundle.read(key)).digest():
                mismatches.append(f"{path}: Android bytes differ from intended web release")
    for problem in mismatches:
        print(problem)
    if not mismatches:
        print(f"Android web parity verified for {len(FILES)} files.")
    return int(bool(mismatches))


if __name__ == "__main__":
    raise SystemExit(main())
