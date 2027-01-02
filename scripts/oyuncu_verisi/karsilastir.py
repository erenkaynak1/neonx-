#!/usr/bin/env python3
"""Yeni oyuncu havuzunu eskisiyle karşılaştırır; kötü bir güncellemeyi yayımlanmadan durdurur.

  python scripts/oyuncu_verisi/karsilastir.py --eski-git HEAD           çalışma ağacındaki havuz ↔ son işlenen sürüm
  python scripts/oyuncu_verisi/karsilastir.py --eski a.json --yeni b.json
  … --engelle        sınırlardan biri aşılırsa 1 ile çıkar (haftalık iş akışı böyle çağırır)
  … --gunluk DOSYA   özet satırını veri günlüğüne ekler (en yeni 60 kayıt tutulur)
  … --ayrinti N      tanınan oyuncularda her alan için N değişikliği de yazar (deneme koşusu: yayımlanmadan önce okunur)

Sınırlar, kaynağın bozulduğu gerçek olaylardan seçildi: kaynak servisin hata cevabı boş veri sanılınca (2022 kadroları)
ya da bir sütun kayınca çok sayıda kayıt aynı yönde değişir. Tek tek transferler ve maçlar bu sınırlara yaklaşmaz.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from ortak import KOK, MASTER, oku, ulke, ulke_esit

SABIT = ("name", "birth_date", "nationality", "oyun_ulkesi", "position", "height_cm", "foot")   # nadiren değişir; oyun_ulkesi: soruların kullandığı ülke (ortak.ulke)
ARTAN = ("career_goals", "career_appearances", "career_assists", "international_caps", "international_goals", "world_cups", "superlig_appearances")  # azalmaz
DIGER = ("national_team", "current_club", "status", "club_count", "career_clubs", "clubs", "xox_career_stints", "current_market_value_eur", "career_stats_source")
ILK = 5000  # tanınırlığa göre ilk 5.000: oyunlarda sorulan ve kullanıcının tanıdığı oyuncular
# (ölçü, sınır, açıklama): oranlar ilgili oyuncu sayısına göre
SINIR = {
    "kayip": (0.005, "havuzdan düşen oyuncu"),
    "kayip_taninan": (0.002, "havuzdan düşen tanınan oyuncu"),
    "sabit": (0.01, "tanınan oyuncularda değişen kimlik bilgisi (ad, doğum, uyruk, mevki, boy, ayak)"),
    "bosalan": (0.02, "tanınan oyuncularda değeri kaybolan alan"),
    # Ölçüldü (21–28 Aralık 2026, beş haftalık geçiş): kadroların kaybolduğu üç geçişte tanınan 21–33 oyuncunun sayısı düştü, sağlam ikisinde hiç
    "azalan_dk": (0.002, "tanınan oyuncularda azalan Dünya Kupası sayısı"),
    "azalan": (0.03, "tanınan oyuncularda azalan kariyer/millî toplam"),
}


def git_oku(ref: str) -> list[dict]:
    r = subprocess.run(["git", "-C", str(KOK), "show", f"{ref}:{MASTER.relative_to(KOK).as_posix()}"], capture_output=True, check=True)
    return json.loads(r.stdout)


def karsilastir(eski: list[dict], yeni: list[dict]) -> dict:
    E, Y = {p["id"]: p for p in eski}, {p["id"]: p for p in yeni}
    tan = {p["id"] for p in sorted(eski, key=lambda p: -(p.get("recognition_score") or 0))[:ILK]}
    dus, gel = E.keys() - Y.keys(), Y.keys() - E.keys()
    say: Counter = Counter(); bos: Counter = Counter(); azal: Counter = Counter(); ornek: dict[str, list] = {}
    for i in E.keys() & Y.keys():
        a, b = E[i], Y[i]
        for f in (*SABIT, *ARTAN, *DIGER):
            x, y = (ulke(a), ulke(b)) if f == "oyun_ulkesi" else (a.get(f), b.get(f))
            if x == y or (f in ("nationality", "oyun_ulkesi", "national_team") and ulke_esit(x, y)):   # Turkey → Türkiye değişiklik değil, aynı ülkenin öbür yazımı
                continue
            t = i in tan; say[f, t] += 1
            if x not in (None, "", []) and y in (None, "", []):
                bos[f, t] += 1
            # kaynağı değişen toplam (lig ↔ 2012 sonrası) azalmış sayılmaz: iki farklı ölçüdür
            elif f in ARTAN and x is not None and y is not None and y < x and (not f.startswith("career_") or a.get("career_stats_source") == b.get("career_stats_source")):
                azal[f, t] += 1
            if t:
                ornek.setdefault(f, []).append((-(a.get("recognition_score") or 0), a["name"], x, y))
    T = max(1, len(tan)); sabit = max((say[f, True] for f in SABIT), default=0)
    olcu = {"kayip": len(dus) / max(1, len(E)), "kayip_taninan": len(dus & tan) / T, "sabit": sabit / T,
            "bosalan": max((bos[f, True] for f in (*SABIT, *ARTAN, "club_count", "career_clubs")), default=0) / T, "azalan_dk": azal["world_cups", True] / T,
            "azalan": max((azal[f, True] for f in ARTAN if f != "world_cups"), default=0) / T}
    asan = [f"{SINIR[k][1]}: %{100 * v:.2f} (sınır %{100 * SINIR[k][0]:.1f})" for k, v in olcu.items() if v > SINIR[k][0]]
    alan = {f: {"hepsi": say[f, True] + say[f, False], "taninan": say[f, True], "bosalan": bos[f, True] + bos[f, False], "azalan": azal[f, True] + azal[f, False]} for f in (*SABIT, *ARTAN, *DIGER) if say[f, True] + say[f, False]}
    return {"eski": len(E), "yeni": len(Y), "dusen": len(dus), "gelen": len(gel), "dusen_ornek": sorted((E[i]["name"] for i in dus & tan))[:20], "alan": alan, "olcu": olcu, "asan": asan,
            "ornek": {f: [(ad, x, y) for _, ad, x, y in sorted(v, key=lambda t: (t[0], t[1]))] for f, v in ornek.items()}}


def fark(x, y) -> str:
    """Listelerde yalnız eksilen ve eklenen öğeler, öbür alanlarda eski → yeni"""
    if not isinstance(x, list) and not isinstance(y, list):
        return f"{x} → {y}"
    ad = lambda o: f"{o.get('club')} ({o.get('apps')})" if isinstance(o, dict) else str(o)
    a, b = Counter(map(ad, x or [])), Counter(map(ad, y or []))
    return " ".join([*(f"−{k}" for k in (a - b).elements()), *(f"+{k}" for k in (b - a).elements())]) or "yalnız tarih ya da sıra"


def rapor(r: dict) -> str:
    kisa = lambda v: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else str(v))[:70]
    o = [f"## Havuz karşılaştırması: {r['eski']} → {r['yeni']} oyuncu (düşen {r['dusen']}, gelen {r['gelen']})", "",
         "| Alan | Değişen | Tanınan oyuncularda | Boşalan | Azalan |", "|---|---:|---:|---:|---:|"]
    o += [f"| {f} | {v['hepsi']} | {v['taninan']} | {v['bosalan']} | {v['azalan']} |" for f, v in r["alan"].items()]
    o += ["", *(f"- {f}: " + "; ".join(f"{ad} {kisa(x)} → {kisa(y)}" for ad, x, y in v[:5]) for f, v in r["ornek"].items() if f in SABIT + ARTAN)]
    if r["dusen_ornek"]:
        o.append("- Düşen tanınan oyuncular: " + ", ".join(r["dusen_ornek"]))
    o += ["", "**Sınır aşıldı, güncelleme durdurulmalı:** " + "; ".join(r["asan"]) if r["asan"] else "Bütün sınırların içinde."]
    return "\n".join(o)


def main() -> None:
    a = argparse.ArgumentParser(); a.add_argument("--eski", type=Path); a.add_argument("--eski-git"); a.add_argument("--yeni", type=Path, default=MASTER)
    a.add_argument("--engelle", action="store_true"); a.add_argument("--gunluk", type=Path); a.add_argument("--cikti", type=Path); a.add_argument("--not", dest="aciklama", default="")
    a.add_argument("--ayrinti", type=int, default=0)
    arg = a.parse_args()
    r = karsilastir(git_oku(arg.eski_git) if arg.eski_git else oku(arg.eski), oku(arg.yeni)); m = rapor(r); print(m)
    for f, v in r["ornek"].items() if arg.ayrinti else ():
        print(f"\n[{f}] tanınan {len(v)} değişikliğin {min(len(v), arg.ayrinti)} tanesi", *(f"  {ad}: {fark(x, y)}" for ad, x, y in v[:arg.ayrinti]), sep="\n", file=sys.stderr)
    if arg.cikti:
        arg.cikti.parent.mkdir(parents=True, exist_ok=True); arg.cikti.write_text(m + "\n", encoding="utf-8")
    if arg.gunluk:
        g = oku(arg.gunluk) if arg.gunluk.exists() else {"aciklama": "Ana oyuncu havuzunun sürüm günlüğü (en yeni üstte). Geri dönmek için: scripts/oyuncu_verisi/geri_al.py", "kayitlar": []}
        g["kayitlar"] = [{"zaman": datetime.now(timezone.utc).isoformat(timespec="seconds"), "oyuncu": r["yeni"], "dusen": r["dusen"], "gelen": r["gelen"],
                          "degisen": {f: v["hepsi"] for f, v in r["alan"].items()}, "not": arg.aciklama or None}, *g["kayitlar"]][:60]
        arg.gunluk.write_text(json.dumps(g, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if arg.engelle and r["asan"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
