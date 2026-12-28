#!/usr/bin/env python3
"""Checks a release bundle before it goes to Google Play and prints a short Turkish report (GitHub run summary).

  python3 scripts/check_aab.py app.aab --bundletool bundletool.jar --code 1023 --name 1.2.1 [--signed]

Fails when the package, version or signing certificate is not the one Play expects.
"""
import argparse
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = "io.github.erenkaynak1.twa"
LAST_ON_PLAY = 1008


def run(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def main():
    p = argparse.ArgumentParser()
    p.add_argument("aab", type=Path)
    p.add_argument("--bundletool", required=True)
    p.add_argument("--code", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--signed", action="store_true")
    a = p.parse_args()
    manifest = run("java", "-jar", a.bundletool, "dump", "manifest", "--bundle", str(a.aab))
    get = lambda key: (re.search(r"\b" + re.escape(key) + r'="([^"]*)"', manifest) or [None, "?"])[1]
    names = ZipFile(a.aab).namelist()
    engine = ZipFile(a.aab).read("base/assets/public/draft-xi/engine/match.mjs").decode()
    engine = re.search(r"ENGINE_VERSION = '([^']+)'", engine)[1]
    problems = []
    if get("package") != PACKAGE:
        problems.append(f"Paket adı {get('package')}, beklenen {PACKAGE}")
    if get("android:versionCode") != a.code or int(a.code) <= LAST_ON_PLAY:
        problems.append(f"Sürüm kodu {get('android:versionCode')} (istenen {a.code}, Play'deki {LAST_ON_PLAY})")
    if get("android:versionName") != a.name:
        problems.append(f"Sürüm adı {get('android:versionName')}, istenen {a.name}")
    if get("android:debuggable") == "true":
        problems.append("Hata ayıklama açık")
    mapping = any(n.endswith("proguard.map") for n in names)
    if not mapping:
        problems.append("R8 eşleme dosyası yok (küçültme çalışmamış)")
    cert = "imzasız (yalnızca deneme)"
    if a.signed:
        expected = re.search(r"^[0-9A-F:]{95}$", (ROOT / "android-app/yukleme-sertifikasi.txt").read_text(), re.M)[0]
        found = re.search(r"SHA256: ([0-9A-F:]{95})", run("keytool", "-printcert", "-jarfile", str(a.aab)))
        cert = found[1] if found else "yok"
        if cert != expected:
            problems.append(f"İmza {cert}, Play'in tanıdığı anahtar {expected}")
    permissions = sorted(set(re.findall(r'<uses-permission[^>]*android:name="([^"]+)"', manifest)))
    print("\n".join([
        f"## NEON XI {a.name} (kod {a.code})", "",
        "| | |", "|---|---|",
        f"| Paket | `{get('package')}` |",
        f"| Maç motoru | {engine} |",
        f"| Hedef Android | API {get('android:targetSdkVersion')} |",
        f"| Boyut | {a.aab.stat().st_size / 1048576:.1f} MB |",
        f"| R8 | {'açık' if mapping else 'kapalı'} |",
        f"| İmza (SHA-256) | `{cert}` |",
        f"| İzinler | {', '.join(x.split('.')[-1] for x in permissions)} |", "",
    ]))
    for problem in problems:
        print(f"- ❌ {problem}")
    if not problems:
        print("✅ Google Play'e yüklenebilir." if a.signed else "Deneme derlemesi: Play'e yüklenmez.")
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())
