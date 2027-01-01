#!/usr/bin/env python3
"""NEON XI oyuncu verisi doğrulama motoru.

Ana havuzu, ondan türeyen oyun havuzlarını ve Draft XI havuzunu denetler; her bulgu bir kurala, her alanın güveni
sayılabilir kanıtlara dayanır. Hiçbir değeri değiştirmez (düzeltmeler: duzelt.py + veri-duzeltmeleri.json).

  python scripts/oyuncu_verisi/denetim.py                    özet
  python scripts/oyuncu_verisi/denetim.py --denetle          taban.json'a göre kötüleşen P0/P1 kuralı varsa 1 ile çıkar
  python scripts/oyuncu_verisi/denetim.py --cikti KLASOR      denetim.json, supheli.csv, oyuncu-guven.csv, ozet.md yazar
  python scripts/oyuncu_verisi/denetim.py --taban-yaz        yeni taban sayılarını kaydeder (iyileşmeyi kilitler)
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from ad import benzerlik, sade
from ortak import ANA, KANIT, KOK, MASTER, TABAN, TAKMA, kulup_adi, oku, tm_ulkeleri, ulke, ulke_esit, yedek_takim

BUGUN = date.today()
MEVKI = {"Goalkeeper", "Defender", "Midfield", "Attack"}
DK_MEVKI = {"GK": "Goalkeeper", "DF": "Defender", "MF": "Midfield", "FW": "Attack"}
yedek = yedek_takim
TANINAN = 5000  # tanınırlık sırasına göre ilk 5.000 oyuncu: oyunların sorduğu ve kullanıcının tanıyacağı adlar

# kural: (seviye, tür, açıklama). P0 oyun yanlış çalışır · P1 kullanıcı yanlış bilgi görür · P2 şüpheli · P3 bilgi
KURAL = {
    "K1": ("P0", "Çelişkili", "Kimlik numarası geçersiz ya da iki kez geçiyor"),
    "K2": ("P1", "Eksik", "Ad boş, bozuk karakterli ya da işaretleme içeriyor"),
    "K3": ("P2", "Şüpheli", "Ad tamamen küçük ya da büyük harf"),
    "K4": ("P1", "Şüpheli", "Aynı kişi iki kayıtta olabilir (aynı doğum günü, aynı ülke, aynı ya da çok benzer ad)"),
    "K5": ("P1", "Çelişkili", "Ad bozulmuş olabilir (Türkçe adı ya da Dünya Kupası kadrosundaki adı bambaşka, onaylı takma ad değil)"),
    "T1": ("P1", "Çelişkili", "Doğum tarihi geçersiz ya da gelecekte"),
    "T6": ("P1", "Çelişkili", "Doğum tarihi imkânsız: bugün 15 yaşından küçük görünüyor ama onlarca maçı ya da millî maçları var"),
    "T5": ("P2", "Çelişkili", "Maç kaydı olan kulüp dönemi 14 yaşından önce başlıyor"),
    "T2": ("P2", "Şüpheli", "Yaş olağan dışı (15 yaşından küçük ya da 44 yaşından büyük aktif oyuncu)"),
    "T3": ("P2", "Çelişkili", "Doğum tarihi Dünya Kupası kadro kaydından farklı"),
    "T4": ("P2", "Çelişkili", "İlk maç 14 yaşından önce ya da son maç 50 yaşından sonra"),
    "D1": ("P1", "Çelişkili", "Kulüp dönemi ters ya da imkânsız tarihli"),
    "D2": ("P2", "Çelişkili", "Bir kulüp dönemindeki maç sayısı, dönemin uzunluğuna göre imkânsız"),
    "S1": ("P1", "Çelişkili", "Negatif istatistik"),
    "S2": ("P2", "Şüpheli", "Gol ya da asist maç sayısıyla bağdaşmıyor"),
    "S3": ("P2", "Şüpheli", "Boy 155–210 cm dışında"),
    "S4": ("P2", "Şüpheli", "Bugünkü piyasa değeri en yüksek değerden büyük"),
    "C1": ("P2", "Çelişkili", "Kulüp sayısı, maç kaydındaki kulüplerden az (ya sayı eksik ya da maç yanlış kulübe yazılmış)"),
    "C2": ("P1", "Şüpheli", "Kulüp listesinde yedek takım, üniversite takımı ya da kulüp olmayan bir kayıt var"),
    "C3": ("P2", "Çelişkili", "Kulüp sayısı ile kulüp listesi tutmuyor (iki kaynak farklı)"),
    "M1": ("P1", "Çelişkili", "Millî gol, açık kaynağın tek tek saydığı gollerden az"),
    "M2": ("P2", "Şüpheli", "Millî gol, millî maçın 1,5 katından fazla"),
    "M3": ("P1", "Çelişkili", "Dünya Kupası sayısı, 1930–2026 kadrolarında göründüğünden az"),
    "U1": ("P1", "Eksik", "Uyruk boş (ülke sorularında hiçbir ülkeyle eşleşmez)"),
    "U2": ("P1", "Çelişkili", "Uyruk, oyuncunun A millî takımıyla çelişiyor"),
    "U3": ("P2", "Eksik", "Ülkenin Türkçe adı yok (ekranda İngilizce görünür)"),
    "P1": ("P1", "Çelişkili", "Mevki kaleci / saha oyuncusu ayrımında kaynakla çelişiyor"),
    "P2": ("P2", "Eksik", "Mevki bilinmiyor"),
    "A1": ("P2", "Şüpheli", "Aktif görünüyor ama 18 aydır maçı yok"),
    "A2": ("P2", "Şüpheli", "Tanınırlığı yüksek ama ne maç ne millî maç kaydı var (futbolcu olarak tanınmıyor olabilir)"),
    "V1": ("P1", "Çelişkili", "Ortak kariyer katmanındaki oyuncu ana havuzda yok ya da doğum günü farklı (üç oyunda kariyer sayıları kaybolur)"),
    "V2": ("P2", "Çelişkili", "Kariyer katmanındaki bütün turnuvalar toplamı, dar kapsamlı toplamdan az (oyunlar bu sayıyı sormaz)"),
    "H1": ("P0", "Çelişkili", "Oyun havuzundaki değer ana havuzdan farklı"),
    "H2": ("P0", "Çelişkili", "Oyun havuzundaki oyuncu ana havuzda yok"),
}
ALANLAR = ["ad", "uyruk", "dogum", "mevki", "boy", "kulup", "kulup_sayisi", "kariyer", "milli", "dunya_kupasi"]
ALAN_AD = {"ad": "Ad", "uyruk": "Uyruk", "dogum": "Doğum tarihi", "mevki": "Mevki", "boy": "Boy", "kulup": "Güncel kulüp", "kulup_sayisi": "Kulüp sayısı",
           "kariyer": "Kariyer gol/maç", "milli": "Millî maç/gol", "dunya_kupasi": "Dünya Kupası"}
KURAL_ALAN = {"K2": "ad", "K3": "ad", "K4": "ad", "K5": "ad", "T5": "dogum", "T1": "dogum", "T2": "dogum", "T3": "dogum", "T4": "dogum", "T6": "dogum", "V2": "kariyer", "S1": "kariyer", "S2": "kariyer", "S3": "boy", "C1": "kulup_sayisi",
              "C2": "kulup_sayisi", "C3": "kulup_sayisi", "M1": "milli", "M2": "milli", "M3": "dunya_kupasi", "U1": "uyruk", "U2": "uyruk", "P1": "mevki", "P2": "mevki", "A1": "kulup"}


def tarih(s) -> date | None:
    try:
        return date.fromisoformat(str(s)[:10])
    except (TypeError, ValueError):
        return None


def yas(d: date, gun: date) -> float:
    return (gun - d).days / 365.25


class Denetim:
    def __init__(self, master: list[dict], kanit: dict | None = None, ulkeler: dict | None = None, takma: dict | None = None):
        self.takma = takma or {}
        self.master, self.kanit = master, (kanit or {}).get("oyuncular", {})
        self.ulkeler = ulkeler
        self.bulgu: dict[str, list[tuple[int, str]]] = defaultdict(list)

    def ekle(self, kural: str, pid, ayrinti: str) -> None:
        self.bulgu[kural].append((pid, ayrinti))

    # ── tek kayıt kuralları ──
    def kayit(self, p: dict) -> None:
        i, ad = p["id"], p.get("name")
        k = self.kanit.get(str(i), {}); dk, gol = k.get("dk"), k.get("gol")
        if not str(ad or "").strip() or re.search(r"[\ufffd<>{}|]|Ã.|Ä±|&\w+;|\s{2,}|^\s|\s$", str(ad)):
            self.ekle("K2", i, repr(ad))
        elif len(ad) > 4 and (ad == ad.lower() or (ad == ad.upper() and " " in ad)):
            self.ekle("K3", i, ad)
        baska = [a for a in [p.get("name_tr"), *(k.get("ad_farkli") or {}).get("adlar", [])] if a]
        if baska and str(i) not in self.takma and all(benzerlik(ad or "", a) < 0.45 for a in baska) and sade(baska[0]):
            self.ekle("K5", i, f"havuz {ad!r}, öteki kaynak {', '.join(baska)}")
        dt = tarih(p.get("birth_date"))
        if p.get("birth_date") and (dt is None or dt > BUGUN or dt.year < 1830):
            self.ekle("T1", i, str(p["birth_date"])); dt = None
        if dt:
            y = yas(dt, BUGUN)
            if y < 15 or (p.get("status") == "active" and y > 44):
                self.ekle("T2", i, f"{y:.0f} yaşında, durum {p.get('status')}")
            if y < 15 and ((p.get("career_appearances") or 0) >= 20 or (p.get("international_caps") or 0) >= 5):
                self.ekle("T6", i, f"{dt} doğumlu görünüyor, {p.get('career_appearances')} maç, {p.get('international_caps')} millî maç")
            if dk and p["birth_date"] not in dk["dogum"].values():
                self.ekle("T3", i, f"havuz {p['birth_date']}, Dünya Kupası kayıtları {', '.join(f'{a} {b}' for a, b in dk['dogum'].items())}")
            for alan, sinir in (("first_appearance", 14), ("last_appearance", 50)):
                m = tarih(p.get(alan))
                if m and ((alan[0] == "f" and yas(dt, m) < sinir) or (alan[0] == "l" and yas(dt, m) > sinir)):
                    self.ekle("T4", i, f"{alan} {m}, doğum {dt}")
        for s in p.get("xox_career_stints") or []:
            if dt and (s.get("apps") or 0) > 0 and str(s.get("start") or "")[:4].isdigit() and 1850 < int(str(s["start"])[:4]) < dt.year + 14:
                self.ekle("T5", i, f"{s.get('club')} {str(s['start'])[:4]}, doğum {dt.year}")
                break
        for s in p.get("xox_career_stints") or []:
            a, b, n = tarih(self.tam(s.get("start"))), tarih(self.tam(s.get("end"))), s.get("apps")
            if (a and b and (a.year > b.year or (a > b and (b.month, b.day) != (1, 1)))) or any(x and (x.year > BUGUN.year + 8 or x.year < 1850) for x in (a, b)):
                self.ekle("D1", i, f"{s.get('club')}: {s.get('start')} → {s.get('end')}")
            elif n and (n > 1000 or (a and b and n > (yas(a, b) + 1) * 75)):
                self.ekle("D2", i, f"{s.get('club')}: {n} maç, {s.get('start')} → {s.get('end')}")
        for f in ("career_goals", "career_assists", "career_appearances", "international_caps", "international_goals", "career_yellow_cards", "career_red_cards", "club_count", "superlig_appearances", "world_cups"):
            if isinstance(p.get(f), (int, float)) and p[f] < 0:
                self.ekle("S1", i, f"{f} = {p[f]}")
        g, a, m = p.get("career_goals"), p.get("career_assists"), p.get("career_appearances")
        kaleci = p.get("position") == "Goalkeeper"
        if m and ((g or 0) > max(10, m * 1.6) or (a or 0) > max(8, m * 1.2) or (kaleci and (g or 0) > 15 and (g or 0) > m * 0.1)):
            self.ekle("S2", i, f"{m} maç, {g} gol, {a} asist{' (kaleci)' if kaleci else ''}")
        h = p.get("height_cm")
        if h is not None and not 155 <= h <= 210:
            self.ekle("S3", i, f"{h} cm")
        if (p.get("current_market_value_eur") or 0) > (p.get("peak_market_value_eur") or 9e15):
            self.ekle("S4", i, f"{p['current_market_value_eur']} > {p['peak_market_value_eur']}")
        # kulüpler
        n, liste = p.get("club_count"), p.get("career_clubs") or []
        fazla = [c for c in liste if yedek(c)]
        asil = {kulup_adi(c) for c in liste if not yedek(c)}
        if fazla:
            self.ekle("C2", i, f"sayı {n}; kulüp sayılmaması gereken: {', '.join(dict.fromkeys(fazla))}")
        if n is not None:
            if len(set(p.get("club_ids") or [])) > n:
                self.ekle("C1", i, f"sayı {n}, 2012 sonrası A takım maçı olan kulüp {len(set(p['club_ids']))}: {', '.join((p.get('clubs') or [])[:8])}")
            elif asil and n != len(asil) and not fazla:
                self.ekle("C3", i, f"sayı {n}, listede {len(asil)}")
        # millî takım
        caps, mg = p.get("international_caps"), p.get("international_goals")
        if gol and mg is not None and gol["gol"] > mg and any(ulke_esit(ulke(p), x) for x in tm_ulkeleri(gol["takim"], gol["son"])):
            self.ekle("M1", i, f"havuz {mg} gol ({caps} maç), kaynakta en az {gol['gol']} ({gol['ilk'][:4]}–{gol['son'][:4]})")
        if caps and mg and mg > max(4, caps * 1.5):
            self.ekle("M2", i, f"{caps} maç, {mg} gol")
        if dk and (p["world_cups"] < len(dk["yil"]) if p.get("world_cups") is not None else dk["eslesme"] != "ad+ülke, doğum farklı"):
            self.ekle("M3", i, f"havuz {p.get('world_cups')}, kadrolar {dk['yil']}")
        # uyruk
        u = ulke(p)
        if not u:
            self.ekle("U1", i, f"A millî maç {caps}" + (f"; kanıt: {self.kanit_ulke(k)}" if self.kanit_ulke(k) else ""))
        else:
            ku = self.kanit_ulke(k)
            if ku and not any(ulke_esit(u, x) for x in ku):
                self.ekle("U2", i, f"havuz {u}, A millî takım {'/'.join(sorted(ku))} ({'Dünya Kupası ' + str(dk['yil']) if dk else str(gol['gol']) + ' gol'})")
            if self.ulkeler is not None and re.sub(r"[^a-z]", "", sade(u)) not in self.ulkeler:
                self.ekle("U3", i, u)
        # mevki
        if p.get("position") not in MEVKI:
            self.ekle("P2", i, str(p.get("position")))
        elif dk and (dk["mevki"] == "GK") != kaleci and dk["eslesme"] == "ad+doğum":
            self.ekle("P1", i, f"havuz {p['position']}, Dünya Kupası kadrosu {DK_MEVKI.get(dk['mevki'])}")
        son = tarih(p.get("last_appearance"))
        if p.get("status") == "active" and son and (BUGUN - son).days > 550:
            self.ekle("A1", i, f"son maç {son}, kulüp {p.get('current_club')}")
        if (p.get("recognition_score") or 0) >= 150 and not any(p.get(f) for f in ("career_appearances", "international_caps", "superlig_appearances")):
            self.ekle("A2", i, f"tanınırlık {p['recognition_score']:.0f}, kulüpler: {', '.join((p.get('career_clubs') or [])[:3]) or 'yok'}")

    @staticmethod
    def tam(s):
        return s if not s or len(str(s)) >= 10 else (str(s) + "-01-01")[:10]

    @staticmethod
    def kanit_ulke(k: dict) -> set[str] | None:
        """Kanıta göre olası ülkeler. İki kaynak varsa kesişimleri; tek golle kurulan eşleşme çelişki kanıtı sayılmaz."""
        o = []
        if k.get("dk") and k["dk"]["eslesme"] != "ad+ülke, doğum farklı":
            t = [tm_ulkeleri(x) for x in k["dk"]["takim"]]; o.append(set().union(*t))
        if k.get("gol") and k["gol"]["gol"] >= 2:
            o.append(tm_ulkeleri(k["gol"]["takim"], k["gol"]["son"]))
        if not o:
            return None
        return (o[0] & o[1]) or None if len(o) == 2 else o[0]

    # ── kayıtlar arası ──
    def kimlik(self) -> None:
        say = Counter(p.get("id") for p in self.master)
        for i, n in say.items():
            if not isinstance(i, int) or isinstance(i, bool) or i <= 0 or n > 1:
                self.ekle("K1", i, f"{n} kez")
        dogum = defaultdict(list)
        for p in self.master:
            if p.get("birth_date") and not str(p["birth_date"]).endswith("01-01"):
                dogum[p["birth_date"]].append(p)
        for grup in dogum.values():
            for x in range(len(grup)):
                for q in grup[x + 1:]:
                    p = grup[x]
                    if (ulke(p) and ulke(q) and ulke(p) != ulke(q)) or p.get("position") != q.get("position"):
                        continue
                    if sade(p["name"])[:1] != sade(q["name"])[:1] and sorted(sade(p["name"]).split()) != sorted(sade(q["name"]).split()):
                        continue
                    b = benzerlik(p["name"], q["name"])
                    if b >= 0.96:
                        ortak = {kulup_adi(c) for c in p.get("career_clubs") or p.get("clubs") or []} & {kulup_adi(c) for c in q.get("career_clubs") or q.get("clubs") or []}
                        self.ekle("K4", p["id"], f"{p['name']} ≈ {q['name']} (#{q['id']}), doğum {p['birth_date']}, benzerlik {b:.2f}" + (f", ortak kulüp {len(ortak)}" if ortak else ""))

    def oyun_havuzlari(self, oyunlar: dict[str, list[dict]]) -> None:
        dizin = {p["id"]: p for p in self.master}
        for oyun, (satirlar, alanlar) in oyunlar.items():
            for r in satirlar:
                p = dizin.get(r["id"])
                if p is None:
                    self.ekle("H2", r["id"], f"{oyun}: {r.get('name') or r.get('n')}"); continue
                for a, b in alanlar.items():
                    if r.get(a) is not None and r[a] != p.get(b):
                        self.ekle("H1", r["id"], f"{oyun}: {p['name']} {a} = {r[a]!r}, ana havuz {b} = {p.get(b)!r}")

    def kariyer_katmani(self, satirlar: list[list]) -> None:
        """side-games/shared-career-v1.js: Higher or Lower, EN 11 ve Kariyer İkizi maç, gol, asist ve kart sayılarını buradan gösterir."""
        dizin = {p["id"]: p for p in self.master}
        for r in satirlar:
            p = dizin.get(r[0])
            if p is None or p.get("birth_date") != r[1]:
                self.ekle("V1", r[0], "ana havuzda yok" if p is None else f"{p['name']}: katman {r[1]}, havuz {p.get('birth_date')}"); continue
            az = [f"{ad} {r[n]} < {p[f]}" for n, f, ad in ((2, "career_appearances", "maç"), (3, "career_goals", "gol"), (4, "career_assists", "asist"), (5, "career_yellow_cards", "sarı"), (6, "career_red_cards", "kırmızı"), (2, "superlig_appearances", "maç (Süper Lig)")) if r[n] is not None and (p.get(f) or 0) > r[n]]
            if az:
                self.ekle("V2", r[0], f"{p['name']}: {', '.join(az)}")

    # ── alan güveni: açıklanabilir puan ──
    def guven(self, p: dict, ihlal: dict[int, set[str]]) -> dict[str, tuple[int, str, list[str]]]:
        """alan → (0–100, tür, kanıtlar). Puan kanıtların toplamıdır; her satır neden o puanı aldığını söyler."""
        k = self.kanit.get(str(p["id"]), {}); dk, gol = k.get("dk"), k.get("gol"); vd = bool(p.get("wikidata_id")); kotu = ihlal.get(p["id"], set())
        kesin = dk and dk["eslesme"] != "ad+ülke, doğum farklı"; out = {}

        def koy(alan, deger, kanit, bagimsiz):
            bozuk = [r for r in kotu if KURAL_ALAN.get(r) == alan]
            if deger is None or deger == "":
                out[alan] = (0, "Eksik", ["değer yok"]); return
            puan = min(100, sum(n for n, _ in kanit)); neden = [f"+{n} {t}" for n, t in kanit]
            for r in sorted(bozuk):
                ceza = {"P0": 80, "P1": 60, "P2": 35, "P3": 5}[KURAL[r][0]]; puan -= ceza; neden.append(f"−{ceza} {KURAL[r][2]} ({r})")
            puan = max(0, puan); tur = {KURAL[r][1] for r in bozuk}
            out[alan] = (puan, "Çelişkili" if "Çelişkili" in tur else "Şüpheli" if tur else "Doğrulanmış" if bagimsiz >= 2 and puan >= 85 else "Yüksek güvenli" if puan >= 75 else "Doğrulanamayan", neden)

        tm = p.get("id", 0) < 900_000_000 and p.get("status") != "legend"
        ana = (60, "Transfermarkt kaydı") if tm else (50, "Wikidata kaydı")
        bag = 1 + (vd and tm)
        wd = [(20, "Wikidata kimliği aynı kişiye bağlı")] if vd and tm else []
        koy("ad", p.get("name"), [ana, *wd, *([(25, "Dünya Kupası kadrosunda aynı ad ve doğum günü")] if kesin else [])], bag + bool(kesin))
        ku = self.kanit_ulke(k); ok = bool(ku and any(ulke_esit(ulke(p), x) for x in ku))
        koy("uyruk", ulke(p), [ana, *wd, *([(30, "A millî takım kaydı aynı ülke")] if ok else [])], bag + ok)
        d_ok = bool(dk and p.get("birth_date") in dk["dogum"].values())
        koy("dogum", p.get("birth_date"), [ana, *([(20, "Wikidata ile uyuşuyor")] if vd and tm else []), *([(30, "Dünya Kupası kaydıyla aynı")] if d_ok else [])], bag + d_ok)
        m_ok = bool(dk and DK_MEVKI.get(dk["mevki"]) == p.get("position"))
        koy("mevki", p.get("position") if p.get("position") in MEVKI else None, [ana, (15, "ayrıntılı mevki de var") if p.get("sub_position") else (0, "ayrıntılı mevki yok"), *([(25, "Dünya Kupası kadrosuyla aynı")] if m_ok else [])], 1 + m_ok)
        koy("boy", p.get("height_cm"), [ana, *([(20, "Wikidata/Wikipedia çoğunluk denetiminden geçti")] if vd else [])], bag)
        teyit = p.get("current_club_source") == "verified-players.json"
        guncel = (tarih(p.get("last_appearance")) or date(1900, 1, 1)).toordinal() > BUGUN.toordinal() - 270
        koy("kulup", p.get("current_club") if p.get("status") == "active" else None, [ana, *([(35, "resmî kadroyla doğrulandı")] if teyit else []), *([(20, "transfer sonrası güncelleme listesinde")] if p.get("current_club_since") else []), *([(15, "son 9 ayda maçı var")] if guncel else [])], 1 + teyit)
        asil = {kulup_adi(c) for c in p.get("career_clubs") or [] if not yedek(c)}; esit = bool(asil) and p.get("club_count") == len(asil)
        koy("kulup_sayisi", p.get("club_count"), [(50, "Wikipedia/Wikidata/Transfermarkt sayısı"), *([(40, "kulüp listesiyle aynı sayı")] if esit else [])], 1 + esit)
        kay = p.get("career_stats_source"); tut = sum(s.get("apps") or 0 for s in p.get("xox_career_stints") or [])
        uy = bool(kay == "wikipedia_infobox" and p.get("career_appearances") and tut and abs(tut - p["career_appearances"]) <= max(5, p["career_appearances"] * 0.05))
        koy("kariyer", p.get("career_appearances") if kay in ("wikipedia_infobox", "wikidata_league") else None, [(65, "tüm kariyer toplamı: " + str(kay)), *([(25, "Wikidata dönem toplamı ±%5 içinde aynı")] if uy else [])], 1 + uy)
        g_ok = bool(gol and p.get("international_goals") is not None and gol["gol"] <= p["international_goals"])
        koy("milli", p.get("international_caps"), [ana, *wd, *([(15, f"gol kaydı en az {gol['gol']} golü doğruluyor")] if g_ok else [])], bag + g_ok)
        w_ok = bool(dk and p.get("world_cups") is not None and p["world_cups"] >= len(dk["yil"]))
        koy("dunya_kupasi", p.get("world_cups"), [(75, "kadro listesi (Wikidata + Fjelstul)"), *([(20, "1930–2026 kadrolarıyla uyuşuyor")] if w_ok else [])], 1 + w_ok)
        return out

    def calistir(self) -> "Denetim":
        self.kimlik()
        for p in self.master:
            if isinstance(p.get("id"), int):
                self.kayit(p)
        return self


def oyun_havuzlari_oku() -> dict:
    y = KOK / "side-games"
    en11 = [r for f in ("goalkeeper", "defender", "midfield", "attack") for r in (lambda d: d if isinstance(d, list) else d["players"])(oku(y / f"en11/data/players-{f}.json"))]
    tw = oku(y / "career-twin/data/players.json")
    return {
        "Higher or Lower": (oku(y / "higher-lower/data/players.json"), {"caps": "international_caps", "ig": "international_goals", "yc": "career_yellow_cards", "rc": "career_red_cards", "g": "career_goals", "a": "career_assists", "ap": "career_appearances", "h": "height_cm", "cl": "club_count", "sl": "superlig_appearances", "wc": "world_cups", "b": "birth_date"}),
        "EN 11": (en11, {"birthDate": "birth_date", "heightCm": "height_cm", "clubCount": "club_count", "careerGoals": "career_goals", "careerAppearances": "career_appearances", "internationalCaps": "international_caps", "internationalGoals": "international_goals", "superLigApps": "superlig_appearances", "worldCups": "world_cups", "nation": "nationality", "name": "name"}),
        "Kariyer İkizi": (tw if isinstance(tw, list) else tw["players"], {"name": "name", "height_cm": "height_cm", "birth_date": "birth_date", "club_count": "club_count", "career_goals": "career_goals", "career_assists": "career_assists", "career_appearances": "career_appearances"}),
        "Futbol XOX": (oku(ANA / "xox-players.json"), {"name": "name"}),
    }


def kariyer_katmani_oku() -> list[list]:
    y = ANA / "career-v1"
    return [r for f in oku(y / "manifest.json")["parts"] for r in oku(y / f)] if (y / "manifest.json").exists() else []


def main() -> None:
    a = argparse.ArgumentParser(); a.add_argument("--master", type=Path, default=MASTER); a.add_argument("--denetle", action="store_true"); a.add_argument("--taban-yaz", action="store_true")
    a.add_argument("--haftalik", action="store_true", help="--denetle ile: yeni gelen oyuncular için P1 kurallarında küçük pay")
    a.add_argument("--son-yaz", action="store_true", help="denetim geçerse sayıları taban.json'a \"son\" olarak yazar (haftalık iş); asıl taban değişmez, artış birikmez")
    a.add_argument("--cikti", type=Path); a.add_argument("--yalniz-ana", action="store_true", help="oyun havuzlarını karşılaştırma")
    arg = a.parse_args()
    master = oku(arg.master); d = Denetim(master, oku(KANIT) if KANIT.exists() else None, oku(ANA / "country-tr.json"), oku(TAKMA)["adlar"] if TAKMA.exists() else None).calistir()
    if not arg.yalniz_ana:
        d.oyun_havuzlari(oyun_havuzlari_oku()); d.kariyer_katmani(kariyer_katmani_oku())
    dizin = {p["id"]: p for p in master}; sabit = oku(TABAN) if TABAN.exists() else {}
    # Karşılaştırma hep aynı 5.000 oyuncuyla yapılır; yoksa hiçbir değer bozulmadan, yalnız sıralama kaydığı için sayı artar
    ilk = [p["id"] for p in sorted(master, key=lambda p: -(p.get("recognition_score") or 0))[:TANINAN]]
    tan = {i for i in map(int, sabit["taninan"].split()) if i in dizin} if sabit.get("taninan") and not arg.taban_yaz else set(ilk)
    say = {k: {"hepsi": len(d.bulgu[k]), "taninan": sum(1 for i, _ in d.bulgu[k] if i in tan)} for k in KURAL}
    taban = sabit.get("kurallar", {})
    if not arg.haftalik:  # PR'lar son yayımlanan veriyle karşılaştırılır: haftalık işin payı içinde kalan artış sonraki PR'ları kırmızıya düşürmesin
        taban = {k: {o: max(t[o], sabit.get("son", {}).get(k, t)[o]) for o in ("hepsi", "taninan")} for k, t in taban.items()}
    satir = ["| Kural | Seviye | Tür | Açıklama | Bütün havuz | Tanınan oyuncular | Taban |", "|---|---|---|---|---:|---:|---:|"]
    kotu = []
    for k, (sv, tur, ac) in KURAL.items():
        t = taban.get(k); satir.append(f"| {k} | {sv} | {tur} | {ac} | {say[k]['hepsi']} | {say[k]['taninan']} | {t['hepsi'] if t else '—'} |")
        # Haftalık yenileme yeni oyuncular getirir: P1'de küçük bir pay bırakılır, P0'da bırakılmaz. PR'larda pay yoktur.
        pay = (lambda n, az: max(az, int(n * 0.05))) if arg.haftalik and sv == "P1" else (lambda n, az: 0)
        if t and sv in ("P0", "P1") and (say[k]["hepsi"] > t["hepsi"] + pay(t["hepsi"], 10) or say[k]["taninan"] > t["taninan"] + pay(t["taninan"], 3)):
            ornek = sorted(d.bulgu[k], key=lambda x: (x[0] not in tan, -(dizin.get(x[0], {}).get("recognition_score") or 0)))[:12]   # tanınanlar önce
            kotu.append(f"{k} {ac}: {t['hepsi']} → {say[k]['hepsi']} (tanınan {t['taninan']} → {say[k]['taninan']})"
                        + "".join(f"\n    · {i} {dizin.get(i, {}).get('name') or ''}: {x}" for i, x in ornek))
    ihlal = defaultdict(set)
    for k, l in d.bulgu.items():
        for i, _ in l:
            ihlal[i].add(k)
    tur = {a_: Counter() for a_ in ALANLAR}; turT = {a_: Counter() for a_ in ALANLAR}; oyuncu = {}
    for p in master:
        g = d.guven(p, ihlal)
        for a_, (puan, t, _) in g.items():
            tur[a_][t] += 1
            if p["id"] in tan:
                turT[a_][t] += 1
        dolu = [g[a_][0] for a_ in ALANLAR if g[a_][1] != "Eksik"]
        oyuncu[p["id"]] = (round(sum(dolu) / len(dolu)) if dolu else 0, g)
    T = ["Doğrulanmış", "Yüksek güvenli", "Doğrulanamayan", "Şüpheli", "Çelişkili", "Eksik"]
    guv = [f"| Alan (tanınan {len(tan)} oyuncu) | " + " | ".join(T) + " |", "|---|" + "---:|" * len(T)]
    for a_ in ALANLAR:
        guv.append(f"| {ALAN_AD[a_]} | " + " | ".join(str(turT[a_][t]) for t in T) + " |")
    ozet = f"## Oyuncu verisi denetimi · {len(master)} oyuncu · {BUGUN}\n\n" + "\n".join(satir) + "\n\n### Alan güveni\n\n" + "\n".join(guv) + "\n"
    print(ozet)
    if arg.cikti:
        arg.cikti.mkdir(parents=True, exist_ok=True)
        (arg.cikti / "ozet.md").write_text(ozet, encoding="utf-8")
        with open(arg.cikti / "supheli.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f); w.writerow(["seviye", "kural", "tur", "id", "oyuncu", "taninirlik", "ayrinti"])
            for k in sorted(d.bulgu, key=lambda k: (KURAL[k][0], k)):
                for i, x in sorted(d.bulgu[k], key=lambda x: -(dizin.get(x[0], {}).get("recognition_score") or 0)):
                    w.writerow([KURAL[k][0], k, KURAL[k][1], i, dizin.get(i, {}).get("name"), dizin.get(i, {}).get("recognition_score"), x])
        with open(arg.cikti / "oyuncu-guven.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f); w.writerow(["id", "oyuncu", "taninirlik", "guven", *[ALAN_AD[a_] for a_ in ALANLAR], "nedenler"])
            for p in sorted((p for p in master if p["id"] in tan), key=lambda p: -p["recognition_score"]):
                n, g = oyuncu[p["id"]]; w.writerow([p["id"], p["name"], p["recognition_score"], n, *[f"{g[a_][0]} {g[a_][1]}" for a_ in ALANLAR], " | ".join(f"{ALAN_AD[a_]}: {'; '.join(g[a_][2])}" for a_ in ALANLAR)])
        (arg.cikti / "denetim.json").write_text(json.dumps({"tarih": BUGUN.isoformat(), "oyuncu": len(master), "kurallar": say, "alan_guveni": {a_: dict(tur[a_]) for a_ in ALANLAR}, "alan_guveni_taninan": {a_: dict(turT[a_]) for a_ in ALANLAR}}, ensure_ascii=False, indent=1), encoding="utf-8")
    if arg.taban_yaz:
        TABAN.write_text(json.dumps({"aciklama": "P0/P1 kurallarının izin verilen en yüksek sayısı. Sayı düşünce --taban-yaz ile kilitlenir; yükselirse CI durur.", "tarih": BUGUN.isoformat(), "oyuncu": len(master), "kurallar": say, "taninan_aciklama": "Karşılaştırma hep bu oyuncularla yapılır (tanınırlığa göre ilk 5.000).", "taninan": " ".join(map(str, sorted(tan)))}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    if arg.denetle and kotu:
        print("KÖTÜLEŞEN KURALLAR:\n- " + "\n- ".join(kotu)); sys.exit(1)
    if arg.son_yaz:
        TABAN.write_text(json.dumps({**sabit, "son": say}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
