#!/usr/bin/env python3
"""Oyuncu havuzunu önceki bir sürümüne döndürür (yalnız çalışma ağacında; işlemek ve PR açmak size kalır).

  python scripts/oyuncu_verisi/geri_al.py                 son 12 veri sürümünü listeler
  python scripts/oyuncu_verisi/geri_al.py --surum 1a2b3c4  ana havuzu ve ondan türeyen bütün oyun dosyalarını o sürümden alır, denetler
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

KOK = Path(__file__).resolve().parents[2]
DOSYALAR = [
    "side-games/data/master/transfermarkt-players.json", "side-games/data/master/transfermarkt-meta.json", "side-games/data/master/xox-players.json",
    "side-games/data/master/xox-players.slim.json", "side-games/data/master/xox-meta.json", "side-games/data/master/country-tr.json",
    "side-games/career-twin/data", "side-games/en11/data", "side-games/higher-lower/data",
]


def git(*a: str) -> str:
    return subprocess.run(["git", "-C", str(KOK), *a], capture_output=True, text=True, check=True).stdout


def main() -> None:
    p = argparse.ArgumentParser(); p.add_argument("--surum"); arg = p.parse_args()
    if not arg.surum:
        print(git("log", "-12", "--format=%h  %ad  %s", "--date=format:%d.%m.%Y %H:%M", "--", DOSYALAR[0])); return
    if git("status", "--porcelain", "--", *DOSYALAR).strip():
        sys.exit("Veri dosyalarında işlenmemiş değişiklik var; önce onları işleyin ya da ayırın.")
    var = set(git("ls-tree", "-r", "--name-only", arg.surum, "--", *DOSYALAR).split("\n"))
    git("checkout", arg.surum, "--", *[f for f in DOSYALAR if any(v == f or v.startswith(f + "/") for v in var)])
    print(git("diff", "--cached", "--stat"))
    sys.exit(subprocess.run([sys.executable, str(Path(__file__).with_name("denetim.py"))], cwd=KOK).returncode)


if __name__ == "__main__":
    main()
