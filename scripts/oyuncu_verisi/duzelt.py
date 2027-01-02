#!/usr/bin/env python3
"""Ana havuza kanıtlı düzeltmeleri uygular. İki kaynağı vardır, ikisi de her haftalık yenilemeden sonra yeniden çalışır:

  1. Kural: kanit-milli.json'daki açık kaynak kanıtının tek bir sonuca götürdüğü durumlar (aşağıdaki R1–R6).
  2. Elle: veri-duzeltmeleri.json. Her satırda eski değer yazılıdır; havuzdaki değer değişmişse satır uygulanmaz, uyarı verir.

Tahmin yoktur: yanlış olduğu kesin ama doğrusu bilinmeyen değer boşaltılır (oyunlar boş değeri sormaz).

  python scripts/oyuncu_verisi/duzelt.py            ne değişeceğini gösterir
  python scripts/oyuncu_verisi/duzelt.py --yaz       havuza yazar, günlüğü --gunluk dosyasına kaydeder
"""
from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from functools import lru_cache
from pathlib import Path

from ad import sade
from ortak import DUZELTME, KANIT, MASTER, kulup_adi, oku, tm_ulkeleri, ulke, ulke_esit, yedek_takim

GENEL = {"club", "football", "futbol", "clube", "sport", "sports", "sporting", "calcio", "the", "and", "city", "united", "atletico", "athletic", "real", "racing", "jimnastik", "kulubu", "verein"}
KURAL = {
    "R1": "Dünya Kupası sayısı = kadrolarında bulunduğu kupalar (1930–2026 kadro listeleri)",
    "R2": "Boş uyruk = A millî takımının ülkesi",
    "R3": "Millî takım ülkesi = kadrosunda / gol listesinde bulunduğu A millî takım",
    "R4": "Millî gol sayısı, tek tek kayıtlı gollerden az: yanlış olduğu kesin, doğrusu bilinmiyor → boş",
    "R5": "Yedek ve üniversite takımları kulüp listesinden ve sayısından çıkar",
    "R7": "Kulüp sayısı, iki kaynağın birlikte doğruladığı kulüplerden az: yanlış olduğu kesin, doğrusu bilinmiyor → boş",
    "R6": "Kariyer dönemi tarihi ters ya da imkânsız → o tarih boş",
    "ELLE": "veri-duzeltmeleri.json",
}


FIFA_DISI = {"Guadeloupe", "Martinique", "French Guiana", "Réunion", "Zanzibar", "Saint Martin", "Sint Maarten", "Bonaire", "Mayotte", "Catalonia", "Basque Country", "Kurdistan", "Greenland", "Jersey", "Guernsey", "Isle of Man"}


def tek_ulke(takimlar: list[str], son: str | None = None) -> str | None:
    """Kanıttaki takımların tek bir bugünkü ülkeye çıkması gerekir; Sovyetler, Yugoslavya gibi durumlarda sonuç yoktur."""
    u = [tm_ulkeleri(t, son) for t in takimlar]
    ortak = set.intersection(*u) if u else set()
    return next(iter(ortak)) if len(ortak) == 1 else None


def kurallar(p: dict, k: dict) -> list[tuple[str, str, object, str]]:
    """→ [(kural, alan, yeni değer, gerekçe)]"""
    o = []; dk, gol = k.get("dk"), k.get("gol"); kesin = dk and dk["eslesme"] != "ad+ülke, doğum farklı"
    if kesin:
        n, y = p.get("world_cups"), dk["yil"]
        # azaltma yalnızca iki kaynak da aynı adı buluyorsa ve oyuncu kariyerini bitirmişse (Deschamps, Scaloni, Agüero: teknik direktörlük ya da kadroda olmadığı kupa sayılmış)
        kapali = dk["eslesme"] == "ad+doğum" and len(dk["dogum"]) == 2 and p.get("status") != "active"
        if n is None or n < len(y) or (n > len(y) and kapali):
            o.append(("R1", "world_cups", len(y), "kadrolar: " + ", ".join(map(str, y))))
    aday = None
    if kesin:
        aday = tek_ulke(dk["takim"], f"{dk['yil'][-1]}-07-01"); nasil = f"Dünya Kupası kadrosu {'/'.join(dk['takim'])} {dk['yil']}"
    if not aday and gol and (not kesin) and gol["ilk"] >= "1964" and gol["takim"] not in FIFA_DISI:
        # yalnız gol kaydı: aynı adlı başka biri olmasın diye havuzdaki millî maç ve gol sayısı da uymalı. 1964 öncesi iki ülkede oynayanlar çoktu
        if (p.get("international_caps") or 0) >= 3 and (p.get("international_goals") or 0) >= gol["gol"] >= 2 or (not ulke(p) and (p.get("international_caps") or 0) >= 1 and (p.get("international_goals") or 0) >= gol["gol"]):
            aday = tek_ulke([gol["takim"]], gol["son"]); nasil = f"{gol['takim']} A millî takımıyla {gol['gol']} gol ({gol['ilk'][:4]}–{gol['son'][:4]})"
    if aday:
        if not ulke(p):
            o.append(("R2", "nationality", aday, nasil))
        elif not ulke_esit(ulke(p), aday) and not p.get("national_team") and (p.get("status") == "legend" or (kesin and dk["yil"][-1] >= 2022)):
            o.append(("R3", "national_team", aday, nasil))
            if p.get("status") == "legend":  # yalnız Wikidata'dan gelen kayıtlarda uyruk = ilk yazılan vatandaşlık; oynadığı ülke esas alınır
                o.append(("R3", "nationality", aday, nasil))
    mg = p.get("international_goals")
    if gol and mg is not None and gol["gol"] > mg and p.get("status") != "active" and (mg == 0 or gol["gol"] - mg >= 2) and aday_uyar(p, gol, kesin):
        o.append(("R4", "international_goals", None, f"{gol['takim']} ile en az {gol['gol']} gol kayıtlı ({gol['ilk'][:4]}–{gol['son'][:4]}), havuzda {mg}"))
    liste = p.get("career_clubs") or []; fazla = [c for c in liste if yedek_takim(c)]
    if fazla:
        eski = {kulup_adi(c) for c in liste}; yeni = [c for c in liste if not yedek_takim(c)]; ad = ", ".join(dict.fromkeys(fazla))
        yeni = [c for i, c in enumerate(yeni) if i == 0 or yeni[i - 1] != c]
        o.append(("R5", "career_clubs", yeni, ad))
        # sayı ancak bu takımları içerdiği kesinse düşer: sayı = listedeki farklı kulüp sayısı
        if p.get("club_count") == len(eski):
            o.append(("R5", "club_count", len({kulup_adi(c) for c in yeni}) or None, ad))
    # yalnız maç kaydı olan oyuncularda: efsanelerin `clubs` listesi de Wikidata'dan gelir, bağımsız ikinci kaynak sayılmaz
    ortak = ortak_kulup(p) if p.get("club_ids") else 0
    if p.get("club_count") is not None and ortak > p["club_count"] and not any(x[1] == "club_count" for x in o):
        o.append(("R7", "club_count", None, f"sayı {p['club_count']}; Transfermarkt maç kaydı ile Wikidata listesinin ikisinde de olan kulüp {ortak}"))
    st = p.get("xox_career_stints") or []
    if any(yedek_takim(s.get("club") or "") for s in st):
        st = [s for s in st if not yedek_takim(s.get("club") or "")]; o.append(("R5", "xox_career_stints", st, "yedek takım dönemi"))
    bozuk = [s for s in st if ters(s)]
    if bozuk:
        o.append(("R6", "xox_career_stints", [duzgun(s) if ters(s) else s for s in st], "; ".join(f"{s['club']} {s.get('start')} → {s.get('end')}" for s in bozuk)))
    return o


@lru_cache(maxsize=None)
def kulup_ozu(c: str) -> frozenset[str]:
    return frozenset(w for w in sade(c).split() if len(w) > 2 and w not in GENEL and not w.isdigit())


def ortak_kulup(p: dict) -> int:
    """Hem maç kaydında hem Wikidata listesinde bulunan farklı kulüp sayısı (yazım farkı hoş görülür)."""
    liste = [w for c in dict.fromkeys(p.get("career_clubs") or []) if not yedek_takim(c) and (w := kulup_ozu(c))]; n = 0
    for c in p.get("clubs") or []:
        w = kulup_ozu(c); e = next((x for x in liste if w and (w <= x or x <= w)), None)
        if e is not None:
            liste.remove(e); n += 1
    return n


def aday_uyar(p: dict, gol: dict, kesin) -> bool:
    return any(ulke_esit(ulke(p), u) for u in tm_ulkeleri(gol["takim"], gol["son"])) and (bool(kesin) or (p.get("international_caps") or 0) >= 10)


def ters(s: dict) -> bool:
    a, b = str(s.get("start") or ""), str(s.get("end") or "")
    ya, yb = (int(x[:4]) if x[:4].isdigit() else None for x in (a, b))
    return any(y is not None and (y < 1850 or y > 2036) for y in (ya, yb)) or (ya is not None and yb is not None and ya > yb)


def duzgun(s: dict) -> dict:
    s = dict(s); ya, yb = (int(str(s.get(k) or "")[:4]) if str(s.get(k) or "")[:4].isdigit() else None for k in ("start", "end"))
    if ya is not None and not 1850 <= ya <= 2036:
        s["start"] = None
    if yb is not None and not 1850 <= yb <= 2036:
        s["end"] = None
    if s.get("start") and s.get("end") and ya > yb:
        s["start"] = s["end"] = None
    return s


def elle(p: dict, d: dict) -> tuple[str, object] | str:
    """→ (alan, yeni) ya da uygulanmama nedeni"""
    alan = d["alan"]; v = p.get(alan)
    if "sil" in d:  # listeden tek değer çıkarma
        if d["sil"] not in (v or []):
            return f"{d['sil']!r} listede yok"
        return alan, [x for x in v if x != d["sil"]]
    if v == d["yeni"] or (d["yeni"] is None and v != d["eski"]):   # boşaltılan bozuk değer kaynakta düzelmiş
        return "zaten düzeltilmiş"
    if v != d["eski"]:
        return f"havuzdaki değer {v!r}, beklenen {d['eski']!r}: satırı yeniden inceleyin"
    return alan, d["yeni"]


def uygula(master: list[dict], kanit: dict, elleler: list[dict]) -> tuple[list[tuple], list[str]]:
    dizin = {p["id"]: p for p in master}; kayit, uyari = [], []
    for d in elleler:
        p = dizin.get(d["id"])
        r = elle(p, d) if p else "oyuncu havuzda yok"
        if isinstance(r, str):
            if r != "zaten düzeltilmiş" and "listede yok" not in r:
                uyari.append(f"{d['id']} {d.get('oyuncu')} {d['alan']}: {r}")
            continue
        kayit.append((p["id"], p["name"], p.get("recognition_score"), "ELLE", r[0], p.get(r[0]), r[1], d["neden"])); p[r[0]] = r[1]
    for p in master:
        for kural, alan, yeni, neden in kurallar(p, kanit.get(str(p["id"]), {})):
            if p.get(alan) != yeni:
                kayit.append((p["id"], p["name"], p.get("recognition_score"), kural, alan, p.get(alan), yeni, neden)); p[alan] = yeni
    return kayit, uyari


def main() -> None:
    a = argparse.ArgumentParser(); a.add_argument("--yaz", action="store_true"); a.add_argument("--gunluk", type=Path); a.add_argument("--master", type=Path, default=MASTER)
    arg = a.parse_args()
    master = oku(arg.master)
    kayit, uyari = uygula(master, oku(KANIT)["oyuncular"], oku(DUZELTME)["duzeltmeler"] if DUZELTME.exists() else [])
    say = Counter((k[3], k[4]) for k in kayit)
    for (kural, alan), n in sorted(say.items()):
        print(f"{kural} {alan}: {n} · {KURAL[kural]}")
    print(f"toplam {len(kayit)} değişiklik, {len({k[0] for k in kayit})} oyuncu")
    for u in uyari:
        print("::warning::" + u)
    if arg.gunluk:
        arg.gunluk.parent.mkdir(parents=True, exist_ok=True)
        with open(arg.gunluk, "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f); w.writerow(["id", "oyuncu", "taninirlik", "kural", "alan", "eski", "yeni", "gerekce"])
            kisa = lambda v: json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v
            w.writerows([(*k[:5], kisa(k[5]), kisa(k[6]), k[7]) for k in sorted(kayit, key=lambda k: -(k[2] or 0))])
    if arg.yaz:
        arg.master.write_text(json.dumps(master, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
