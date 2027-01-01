#!/usr/bin/env python3
"""Üç açık kaynaktan oyuncu havuzuna çapraz kanıt çıkarır → scripts/oyuncu_verisi/kanit-milli.json

  * martj42/international_results (CC0 1.0): A millî maç golleri. Eksik olabilir, fazla olamaz: sayısı alt sınırdır.
  * jfjelstul/worldcup (CC BY-SA 4.0, Joshua C. Fjelstul): 1930–2022 erkekler Dünya Kupası kadroları, doğum tarihleri.
  * openfootball/worldcup (CC0 1.0): 1930–2026 kadroları, doğum tarihleri.

Eşleşme yalnızca belirsizlik yoksa kurulur (aynı adlı iki aday varsa hiçbiri). Kullanım:
  python scripts/oyuncu_verisi/kanit_topla.py                 depoları geçici klasöre klonlar
  python scripts/oyuncu_verisi/kanit_topla.py --kaynak KLASOR  hazır klonları kullanır
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
import sys
import tempfile
from collections import defaultdict
from datetime import date
from pathlib import Path

from ad import benzerlik, parca, sade
from ortak import KANIT, MASTER, oku, tm_ulkeleri, ulke

DEPO = {"international_results": "https://github.com/martj42/international_results", "worldcup": "https://github.com/jfjelstul/worldcup",
        "of_worldcup": "https://github.com/openfootball/worldcup"}


def surum(yol: Path) -> str | None:
    r = subprocess.run(["git", "-C", str(yol), "rev-parse", "HEAD"], capture_output=True, text=True)
    return r.stdout.strip() or None


def yil(s: str | None) -> int | None:
    return int(s[:4]) if s and s[:4].isdigit() else None


def goller(yol: Path, dizin: dict[str, list[dict]]) -> dict[int, dict]:
    t: dict[tuple[str, str], list] = {}
    with open(yol / "goalscorers.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["own_goal"] == "TRUE" or not r["scorer"] or r["scorer"] == "NA":
                continue
            k = t.setdefault((sade(r["scorer"]), r["team"]), [0, r["date"], r["date"]])
            k[0] += 1; k[1] = min(k[1], r["date"]); k[2] = max(k[2], r["date"])
    out: dict[int, dict] = {}
    for (ad, takim), (n, ilk, son) in t.items():
        if len(ad.split()) < 2:
            continue  # tek adlılar (Adriano, Marquinhos…) birçok kişi olabilir
        uygun = [p for p in dizin.get(ad, []) if yil(p.get("birth_date")) and yil(p["birth_date"]) + 15 <= yil(ilk) and yil(son) <= yil(p["birth_date"]) + 44]
        if len(uygun) > 1:  # adaşlar: bu kadar millî golü olabilecek tek kişi varsa o (Burak Yılmaz)
            uygun = [p for p in uygun if (p.get("international_goals") or 0) >= n >= 3]
        if len(uygun) != 1:
            continue
        # aynı adla başka bir ülkenin golcüsü de aynı dönemde varsa kime ait olduğu belli değildir
        if any(k[0] == ad and k[1] != takim and v[1] <= son and v[2] >= ilk for k, v in t.items() if k[0] == ad):
            continue
        out[uygun[0]["id"]] = {"takim": takim, "gol": n, "ilk": ilk, "son": son}
    return out


OF_SATIR = re.compile(r"^\s*(?:\d+|-)?\s*,?\s*(.+?),\s*(GK|DF|MF|FW)\b(?:.*?\bb\.\s*(\d{4})/(\d\d)/(\d\d))?")


def fjelstul_kadro(yol: Path) -> list[tuple]:
    """(ad, doğum, takım, yıl, mevki): 1930–2022"""
    kisi = {}
    with open(yol / "data-csv" / "players.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["female"] != "1":
                ad = " ".join(x for x in (r["given_name"], r["family_name"]) if x and x != "not applicable")
                kisi[r["player_id"]] = (ad, r["birth_date"] if len(r["birth_date"]) == 10 else None)
    with open(yol / "data-csv" / "squads.csv", encoding="utf-8") as f:
        return [(*kisi[r["player_id"]], r["team_name"], int(r["tournament_id"][-4:]), r["position_code"])
                for r in csv.DictReader(f) if "Women" not in r["tournament_name"] and r["player_id"] in kisi]


def openfootball_kadro(yol: Path) -> list[tuple]:
    """aynı biçim: 1930–2026 (more/YYYY_squads.txt, 'Ad SOYAD, MEVKİ, b. YYYY/AA/GG')"""
    out = []
    for dosya in sorted((yol / "more").glob("*_squads.txt")):
        takim = None
        for s in dosya.read_text(encoding="utf-8").splitlines():
            m = re.match(r"^==\s*([^#=]+?)\s*(#|$)", s)
            if m:
                takim = m.group(1).strip()
            m = OF_SATIR.match(s) if takim else None
            if m:
                ad = " ".join(w.capitalize() if w.isupper() else w for w in m.group(1).split())
                out.append((ad, f"{m.group(3)}-{m.group(4)}-{m.group(5)}" if m.group(3) else None, takim, int(dosya.name[:4]), m.group(2)))
    return out


def esle(ad: str, dt: str | None, olasi: set[str], dizin: dict, dogum: dict) -> tuple[dict, str] | None:
    """Kadro satırını tek bir havuz oyuncusuna bağlar; belirsizse None."""
    if not dt:
        return None
    gun = [p for p in dogum.get(dt, []) if ulke(p) is None or ulke(p) in olasi or sade(p["name"]) == sade(ad)]
    ayni = [p for p in gun if sorted(parca(p["name"])) == sorted(parca(ad))]
    if len(ayni) == 1:
        return ayni[0], "ad+doğum"
    if not ayni:  # ad farklı yazılmış ("Eduardo" / "Eduardo Carvalho", "Mohamed" / "Mohammed"): doğum günü ve ülke aynı
        benzer = [p for p in gun if ulke(p) in olasi | {None} and (benzerlik(ad, p["name"]) >= 0.9 or set(parca(ad)) <= set(parca(p["name"])) or set(parca(p["name"])) <= set(parca(ad)))]
        if len(benzer) == 1:
            return benzer[0], "benzer ad+doğum"
        if benzer:
            return None
        # doğum tarihi farklı: tam ad, ülke ve yaş (±2) uyuyor, havuzda başka aday yok
        ayni = [p for p in dizin.get(sade(ad), []) if len(parca(ad)) > 1 and ulke(p) in olasi and yil(p.get("birth_date")) and abs(yil(p["birth_date"]) - yil(dt)) <= 2]
        if len(ayni) == 1:
            return ayni[0], "ad+ülke, doğum farklı"
    return None


def dunya_kupasi(kaynaklar: dict[str, list[tuple]], dizin: dict, dogum: dict) -> tuple[dict[int, dict], dict[int, dict]]:
    out: dict[int, dict] = {}
    guc = {"ad+doğum": 2, "benzer ad+doğum": 1, "ad+ülke, doğum farklı": 0}
    kalan: dict[int, dict] = {}
    for kaynak, satirlar in kaynaklar.items():
        for ad, dt, takim, y, mevki in satirlar:
            olasi = tm_ulkeleri(takim); e = esle(ad, dt, olasi, dizin, dogum)
            if not e:
                # adı hiç benzemeyen ama doğum günü ve ülkesi aynı olan Dünya Kupası oyuncusu: takma ad (Chicharito) ya da bozulmuş ad
                ayni = [p for p in dogum.get(dt or "", []) if ulke(p) in olasi and (p.get("world_cups") or 0) > 0]
                if len(ayni) == 1:
                    k = kalan.setdefault(ayni[0]["id"], {"takim": [takim], "yil": [], "adlar": []})
                    k["yil"] = sorted({*k["yil"], y}); k["adlar"] = sorted({*k["adlar"], ad})
                continue
            p, nasil = e
            k = out.setdefault(p["id"], {"takim": [], "yil": [], "mevki": mevki, "dogum": {}, "eslesme": nasil})
            if guc[nasil] > guc[k["eslesme"]]:
                k["eslesme"] = nasil
            if y not in k["yil"]:
                k["yil"] = sorted([*k["yil"], y])
            if y == k["yil"][-1]:
                k["mevki"] = mevki
            if takim not in k["takim"] and not any(tm_ulkeleri(takim) == tm_ulkeleri(t) for t in k["takim"]):
                k["takim"].append(takim)
            k["dogum"].setdefault(kaynak, dt)
    return out, {i: k for i, k in kalan.items() if i not in out}


def main() -> None:
    a = argparse.ArgumentParser(); a.add_argument("--kaynak", type=Path); a.add_argument("--cikti", type=Path, default=KANIT)
    arg = a.parse_args()
    master = oku(MASTER)
    dizin: dict[str, list[dict]] = defaultdict(list); dogum: dict[str, list[dict]] = defaultdict(list)
    for p in master:
        dizin[sade(p["name"])].append(p)
        if p.get("birth_date"):
            dogum[p["birth_date"]].append(p)
    with tempfile.TemporaryDirectory() as tmp:
        kok = arg.kaynak or Path(tmp)
        for ad, url in DEPO.items():
            if not (kok / ad).exists():
                subprocess.run(["git", "clone", "-q", "--depth", "1", url, str(kok / ad)], check=True)
        g = goller(kok / "international_results", dizin)
        d, farkli = dunya_kupasi({"fjelstul": fjelstul_kadro(kok / "worldcup"), "openfootball": openfootball_kadro(kok / "of_worldcup")}, dizin, dogum)
        belge = {
            "aciklama": "Oyuncu havuzunu denetlemek için açık kaynaklardan çıkarılan kanıt. Oyunlar bu dosyayı okumaz.",
            "tarih": date.today().isoformat(),
            "kaynaklar": [
                {"ad": "martj42/international_results", "adres": DEPO["international_results"], "lisans": "CC0 1.0", "surum": surum(kok / "international_results"), "kullanim": "gol"},
                {"ad": "The Fjelstul World Cup Database (Joshua C. Fjelstul, Ph.D.)", "adres": DEPO["worldcup"], "lisans": "CC BY-SA 4.0", "surum": surum(kok / "worldcup"), "kullanim": "dk"},
                {"ad": "openfootball/worldcup", "adres": DEPO["of_worldcup"], "lisans": "CC0 1.0", "surum": surum(kok / "of_worldcup"), "kullanim": "dk"},
            ],
            "oyuncular": {str(i): {k: v for k, v in (("gol", g.get(i)), ("dk", d.get(i)), ("ad_farkli", farkli.get(i))) if v} for i in sorted(set(g) | set(d) | set(farkli))},
        }
    # Kaynak biçim değiştirir ve boş okunursa kanıt silinir, kanıta dayanan kurallar da "sorun yok" der: eski dosya kalsın
    onceki = len(json.loads(arg.cikti.read_text(encoding="utf-8"))["oyuncular"]) if arg.cikti.exists() else 0
    if len(belge["oyuncular"]) < 0.9 * onceki:
        sys.exit(f"Kanıt {onceki} oyuncudan {len(belge['oyuncular'])} oyuncuya düştü: kaynaklardan biri okunamamış, dosya değiştirilmedi")
    # satır başına bir oyuncu: haftalık değişiklik farkta okunabilsin
    o = belge.pop("oyuncular"); bas = json.dumps(belge, ensure_ascii=False, indent=1)[:-2]
    arg.cikti.write_text(bas + ',\n "oyuncular": {\n' + ",\n".join(f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False, separators=(',', ':'))}" for k, v in o.items()) + "\n}}\n", encoding="utf-8")
    json.loads(arg.cikti.read_text(encoding="utf-8"))
    es = defaultdict(int)
    for v in d.values():
        es[v["eslesme"]] += 1
    print(f"kanıt: {len(o)} oyuncu · millî gol {len(g)} · Dünya Kupası {len(d)} {dict(es)} · adı farklı {len(farkli)} · {arg.cikti.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
