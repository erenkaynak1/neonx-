#!/usr/bin/env python3
"""Oyuncu verisi doğrulama motorunun testleri (dış kütüphane yok). python scripts/test_oyuncu_verisi.py"""
from __future__ import annotations

import copy
import json
import random
import sys
import unittest
from pathlib import Path

KOK = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(KOK / "scripts"), str(KOK / "scripts" / "oyuncu_verisi")]
import merge_wikidata_master as M  # noqa: E402
from ad import benzerlik, sade  # noqa: E402
from denetim import KURAL, Denetim  # noqa: E402
from duzelt import uygula  # noqa: E402
from kanit_topla import dunya_kupasi  # noqa: E402
from karsilastir import karsilastir  # noqa: E402
from ortak import AYNI, DUZELTME, KANIT, MASTER, TAKMA, oku, tm_ulkeleri, yedek_takim  # noqa: E402


def oyuncu(i: int = 1, **k) -> dict:
    """Bütün kurallardan geçen örnek kayıt"""
    return {"id": i, "name": f"Ali Deneme{i}", "name_tr": None, "status": "retired", "recognition_score": 100 - i / 1000, "nationality": "Türkiye", "national_team": None, "position": "Attack",
            "sub_position": "Centre-Forward", "birth_date": "1980-05-04", "height_cm": 180, "foot": "right", "club_ids": [1, 2], "clubs": ["Kartalspor", "Şahinspor"], "club_count": 2,
            "career_clubs": ["Kartalspor", "Şahinspor"], "career_goals": 50, "career_assists": 20, "career_appearances": 300, "career_stats_source": "wikipedia_infobox", "international_caps": 20,
            "international_goals": 5, "world_cups": 1, "last_appearance": "2014-05-01", "first_appearance": "2000-01-01", "wikidata_id": "Q1", "current_club": None,
            "xox_career_stints": [{"club": "Kartalspor", "apps": 150, "start": "2000-01-01", "end": "2006-01-01"}], **k}


ULKE = {"turkiye": "Türkiye", "argentina": "Arjantin", "italy": "İtalya", "brazil": "Brezilya"}


def denetle(p: dict, kanit: dict | None = None, takma: dict | None = None) -> set[str]:
    d = Denetim([p], {"oyuncular": {str(p["id"]): kanit}} if kanit else None, ULKE, takma).calistir()
    return {k for k, v in d.bulgu.items() if v}


class Adlar(unittest.TestCase):
    def test_sade(self):
        self.assertEqual(sade("Hakan Çalhanoğlu"), "hakan calhanoglu")
        self.assertEqual(sade("İlkay Gündoğan"), "ilkay gundogan")
        self.assertEqual(sade("Martin Ødegaard"), "martin odegaard")
        self.assertEqual(sade("Trent Alexander-Arnold"), "trent alexander arnold")

    def test_ayni_kisi(self):
        for a, b in (("Heung-min Son", "Son Heung-min"), ("Vinícius Júnior", "Vinicius Jr."), ("Khvicha Kvaratskhelia", "Khvitcha Kvaratskhelia"), ("Mohamed Salah", "Mohammed Salah")):
            self.assertGreaterEqual(benzerlik(a, b), 0.93, (a, b))

    def test_farkli_kisi(self):
        for a, b in (("Yuriy Yarmolenko", "Andriy Yarmolenko"), ("Marcus Thuram", "Lilian Thuram"), ("Rúben Neves", "Rúben Dias"), ("Danilo", "Danilo Pereira")):
            self.assertLess(benzerlik(a, b), 0.93, (a, b))

    def test_simetrik(self):
        r = random.Random(5); adlar = ["Ali Veli", "Veli Ali Can", "João Félix", "Félix João Silva", "K. Mbappé", "Kylian Mbappé", "Pepe"]
        for _ in range(60):
            a, b = r.choice(adlar), r.choice(adlar)
            self.assertAlmostEqual(benzerlik(a, b), benzerlik(b, a), delta=0.12, msg=(a, b)); self.assertLessEqual(benzerlik(a, b), 1)


class YedekTakim(unittest.TestCase):
    YEDEK = ["Bryne 2", "FC Zenit-2", "FC Shakhtar-3 Donetsk", "FC Flora II Tallinn", "Galatasaray A2", "Sevilla Atlético", "Valencia CF Mestalla", "Atlético Malagueño", "RC Celta Fortuna", "Deportivo Fabril",
             "Elche CF Ilicitano", "Club Barcelona Atlético", "Real Monarchs", "Johor Darul Takzim II F.C.", "Scottish Football League XI", "League of Ireland XI", "UConn Huskies men's soccer", "Jong Ajax",
             "Real Madrid Castilla", "Thanh Hoa B F.C.", "Real Betis cantera", "Diósgyőri VTK-B", "Atlanta United 2", "FC Karpaty-2 Lviv (2022)", "FC Bayern Munich II", "Arsenal F.C. Under-23s", "Juventus Next Gen"]
    KULUP = ["Willem II", "B-SAD", "SC Dnipro-1", "Treviso F.B.C. 1993", "III. Kerületi TUE", "SC Ostbahn XI", "Raja Club Athletic", "Hartford Athletic", "Paris 13 Atletico", "Club Atlético de Madrid", "Atlético Madrid",
             "Central Uruguay Railway Cricket Club", "Vienna Cricket and Football-Club", "Boca Juniors", "G.D. Fabril", "Ventura County Fusion", "Sporting Villanueva Promesas", "FC Liefering", "Académico de Viseu FC",
             "1. FC Köln", "Schalke 04", "Independiente F.B.C.", "AEK Athens F.C.", "Real Madrid Club de Fútbol", "Fenerbahçe Istanbul", "Sevilla FC", "RC Celta de Vigo", "Football Club Grenoble Rugby"]

    def test_liste(self):
        self.assertEqual([c for c in self.YEDEK if not yedek_takim(c)], [])
        self.assertEqual([c for c in self.KULUP if yedek_takim(c)], ["Football Club Grenoble Rugby"] if yedek_takim("Football Club Grenoble Rugby") else [])


class Birlestirme(unittest.TestCase):
    """merge_wikidata_master.py: uyruk kuralı ve bilinmeyen gol"""
    TAKIM = {"Q1": {"label": "Argentina national football team", "kind": "national"}, "Q2": {"label": "Soviet Union national football team", "kind": "national"}, "Q3": {"label": "Italy national football team", "kind": "national"}}

    def test_milli_takim_ulkesi(self):
        f = lambda *s: M.national_country([dict(team=t, apps=a) for t, a in s], self.TAKIM)
        self.assertEqual(f(("Q1", 64)), "Argentina"); self.assertEqual(f(("Q1", 11), ("Q3", 2)), "Argentina")
        self.assertIsNone(f(("Q2", 40)), "Sovyetler hangi ülke olduğunu söylemez"); self.assertIsNone(f()); self.assertIsNone(f(("Q1", 0)))
        # eşitlikte sonuç sorgunun satır sırasına bağlı olamaz
        self.assertIsNone(f(("Q1", 10), ("Q3", 10))); self.assertEqual((f(("Q2", 10), ("Q3", 10)), f(("Q3", 10), ("Q2", 10))), ("Italy", "Italy"))

    def test_satir_sirasi_sonucu_degistirmez(self):
        takim = {f"Q{i}": {"label": a, "kind": "club"} for i, a in enumerate(["Kartal FK", "Şahin FK", "Atmaca FK", "Doğan FK"])}
        st = [{"team": f"Q{i % 4}", "start": f"200{i}-07-01", "end": f"200{i + 1}-06-30", "apps": 20 + i, "goals": i} for i in range(6)]
        ilk = M.summarize(st, takim, {}, "1980-01-05")
        for tohum in range(20):
            k = st[:]; random.Random(tohum).shuffle(k); self.assertEqual(M.summarize(k, takim, {}, "1980-01-05"), ilk, f"tohum {tohum}")

    def test_eksik_rakamlar_hata_vermez(self):
        """Wikidata'da maç ya da gol sayısı sık sık boştur; 0 maçlı, golü boş bir kadro haftalık işi durdurmuştu (1 Ocak 2027)."""
        takim = {"Q1": {"label": "France men's national football team", "kind": "national"}, "Q2": {"label": "Serbia national football team", "kind": "national"},
                 "Q3": {"label": "Yugoslavia national football team", "kind": "national"}, "Q4": {"label": "FC A", "kind": "club"}, "Q5": {"label": "FC B", "kind": "club"}, "Q6": {"label": None, "kind": "club"}}
        bos = M.summarize([{"team": "Q1", "apps": 0, "goals": None, "start": "2019", "end": None}], takim, {}, "1995-03-01")
        self.assertEqual((bos["international_caps"], bos["international_goals"]), (0, 0))
        yari = M.summarize([{"team": "Q1", "apps": 12, "goals": 3}, {"team": "Q2", "apps": 0, "goals": None}], takim, {}, "1995-03-01")
        self.assertEqual((yari["international_caps"], yari["international_goals"]), (12, 3))
        self.assertIsNone(M.summarize([{"team": "Q1", "apps": 74, "goals": None}], takim, {}, "1965-07-27")["international_goals"])
        z = random.Random(20270101); yil = [None, "1998", "2001-07-01", "2004", "2011-01-01"]
        for _ in range(4000):
            st = [{"team": z.choice([*takim, "Q99"]), "apps": z.choice([None, 0, 0, 1, 12, 74, 300]), "goals": z.choice([None, None, 0, 3, 40]), "start": z.choice(yil), "end": z.choice(yil)} for _ in range(z.randrange(7))]
            st = [{k: v for k, v in s.items() if z.random() > .1 or k == "team"} for s in st]
            s = M.summarize(st, takim, {}, z.choice([None, "1980-01-05", "bilinmiyor"]), z.random() < .2)
            for k in ("club_count", "career_appearances", "career_goals", "international_caps", "international_goals"):
                self.assertTrue(s[k] is None or (isinstance(s[k], int) and s[k] >= 0), (k, s[k], st))

    def test_dogum_farkli_ama_ayni_kisi(self):
        """Wikidata bağı: ad tutmalı, doğum farkı yazım hatasına benzemeli"""
        f = lambda ad, dogum, ulke, wad, wdogum, wulke: M.same_person({"name": ad, "birth_date": dogum, "nationality": ulke}, {"label_en": wad, "birth_date": wdogum}, wulke)
        self.assertTrue(f("Ibrahim Sangaré", "1997-12-02", "Cote d'Ivoire", "Ibrahim Sangaré", "1997-12-20", set()), "tek rakam/gün")
        self.assertTrue(f("Mika Mármol", "2001-07-02", "Spain", "Mika Marmol", "2001-02-07", set()), "gün ile ay yer değiştirmiş")
        self.assertTrue(f("Tyler Dibling", "2006-02-17", "England", "Tyler Dibling", "2006-12-03", {"England"}))
        self.assertFalse(f("Tyler Dibling", "2006-02-17", "England", "Tyler Dibling", "2006-12-03", {"Wales"}))
        self.assertFalse(f("Luís Esteves", "1998-04-09", "Portugal", "Luís Esteves", "2002-01-01", {"Portugal"}), "aynı adlı başka biri olabilir")
        self.assertFalse(f("Nikita Lobov", "2005-07-21", "Russia", "Masato Otomo", "2005-07-22", {"Russia"}), "bambaşka ad")

    def test_wikidata_iki_dogum_tarihi(self):
        # Rummenigge: Wikidata'da 25 Eylül ve 25 Kasım. Kadro kaydı varsa o, yoksa yayımlanmış olan, o da yoksa en erken tarih
        wd = {"birth_dates": ["1955-09-25", "1955-11-25"], "birth_date": "1955-09-25"}; eski = {"birth_date": "1955-11-25"}
        self.assertEqual(M.pick_birth(wd, {"dk": {"dogum": {"fjelstul": "1955-09-25"}}}, eski), "1955-09-25")
        self.assertEqual(M.pick_birth(wd, {"dk": {"dogum": {"fjelstul": "1955-10-01"}}}, eski), "1955-11-25")
        self.assertEqual(M.pick_birth(wd, None, eski), "1955-11-25")
        self.assertEqual(M.pick_birth(wd, None, {"birth_date": "1950-01-02"}), "1955-09-25")   # eski tarih Wikidata'dan kalkmış
        self.assertEqual(M.pick_birth(wd, {"dk": {"dogum": {"fjelstul": "1955-09-25"}}}, eski, "1955-11-25"), "1955-11-25")   # kariyer sayıları bu tarihe bağlı
        self.assertEqual(M.pick_birth({"birth_date": None}, None, eski), None)

    def test_transfermarkt_dogum_tarihi_kalir(self):
        # Gvardiol 23 Ocak 2002 doğumlu. Wikidata ve ondan türeyen Reep 23 Haziran diyor: iki ses değil, tek ses
        import tempfile
        oyuncu = {"id": 475959, "name": "Josko Gvardiol", "birth_date": "2002-01-23", "height_cm": 185, "wikidata_id": "Q1"}; eski, kutu = M.REEP, M.INFOBOX
        with tempfile.TemporaryDirectory() as y:
            M.REEP, M.INFOBOX = Path(y) / "links.json", Path(y) / "yok.json"
            M.REEP.write_text(json.dumps({"by_tm": {"475959": {"dob": "2002-06-23"}}}), encoding="utf-8")
            try:
                st = {}; M.cross_check_bio([oyuncu], {"Q1": {"birth_date": "2002-06-23", "birth_dates": ["2002-06-23"]}}, st)
            finally:
                M.REEP, M.INFOBOX = eski, kutu
        self.assertEqual(oyuncu["birth_date"], "2002-01-23"); self.assertEqual((st["bio"]["birth_kept"], st["bio"]["birth_confirmed"]), (1, 0))

    def test_yalniz_yili_bilinen_dogum_tamamlanir(self):
        # André Poko: Transfermarkt 1 Ocak 1993 (yalnız yıl), Wikidata ve Reep 7 Mart 1993
        import tempfile
        eski, kutu = M.REEP, M.INFOBOX; kisi = lambda i, d: {"id": i, "name": "X", "birth_date": d, "height_cm": 180, "wikidata_id": f"Q{i}"}
        havuz = [kisi(1, "1993-01-01"), kisi(2, "1993-01-01"), kisi(3, "1992-01-01")]; wd = {f"Q{i}": {"birth_date": "1993-03-07", "birth_dates": ["1993-03-07"]} for i in (1, 2, 3)}
        with tempfile.TemporaryDirectory() as y:
            M.REEP, M.INFOBOX = Path(y) / "yok.json", Path(y) / "yok.json"
            try:
                st = {}; M.cross_check_bio(havuz, wd, st, {"2": "1993-01-01"})
            finally:
                M.REEP, M.INFOBOX = eski, kutu
        self.assertEqual([p["birth_date"] for p in havuz], ["1993-03-07", "1993-01-01", "1992-01-01"], "kariyer sayıları 1 Ocak'a bağlı olan ve yılı tutmayan değişmez")
        self.assertEqual((st["bio"]["birth_completed"], st["bio"]["birth_kept"]), (1, 2))

    def test_mevki_haftadan_haftaya_degismez(self):
        # Wikidata mevkileri sabit bir sırayla vermez. Kançelskis (kanat) bir hafta savunmacı olacaktı.
        m = ["winger", "full-back", "midfielder"]; eski = {"position": "Attack", "sub_position": "Right Winger"}
        for s in (m, m[::-1], [m[1], m[0], m[2]]):
            self.assertEqual(M.position_of(s, eski), ("Attack", "Winger")); self.assertEqual(M.position_of(s), ("Midfield", "Midfielder"))
        self.assertEqual(M.position_of(["right winger", "midfielder"], eski), ("Attack", "Right Winger"))
        self.assertEqual(M.position_of(["centre-back"], eski), ("Defender", "Centre-Back"), "Wikidata artık o mevkiyi saymıyorsa yenisi alınır")
        self.assertEqual(M.position_of(["forward", "striker", "centre-back"]), ("Attack", "Forward"))
        self.assertEqual(M.position_of(["forward", "goalkeeper"], eski), ("Goalkeeper", "Goalkeeper")); self.assertEqual(M.position_of(["coach"]), ("Missing", None))

    def test_iki_ulkede_oynayan(self):
        K = oku(KANIT)["oyuncular"]
        self.assertEqual(M.pick_country(K["74996"], None, "Switzerland"), "Bosnia-Herzegovina")         # Hajrović: 2014 kadrosu Bosna
        self.assertEqual(M.pick_country(K["31571"], {"nationality": "Italy"}, "Brazil"), "Italy")       # Altafini: 1958 Brezilya, 1962 İtalya; yayımlanan kalır
        self.assertEqual(M.pick_country(K["50816"], {"nationality": "Italy"}, "Argentina"), "Italy")    # Sívori: 1962 İtalya kadrosu
        self.assertEqual(M.pick_country(None, {"nationality": "Italy"}, "Argentina"), "Argentina")      # kadro kaydı yoksa karışmaz
        T = {"1": {"label": "Switzerland men's national football team"}, "2": {"label": "Bosnia and Herzegovina men's national football team"}}
        self.assertIsNone(M.national_country([{"team": "1", "apps": 1}, {"team": "2", "apps": None}], T))
        self.assertEqual(M.national_country([{"team": "1", "apps": 80}, {"team": "2", "apps": None}], T), "Switzerland")
        self.assertEqual(M.national_country([{"team": "1", "apps": None}], T), "Switzerland")

    def test_bolge_takimi_milli_mac_sayilmaz(self):
        for ad in ("Catalonia", "Basque Country", "Galicia", "Brittany", "League of Ireland XI"):
            self.assertTrue(M.REGIONAL_TEAM.search(ad), ad)
        for ad in ("Spain", "Türkiye", "Republic of Ireland", "Bosnia and Herzegovina", "Serbia and Montenegro", "New Caledonia", "Netherlands", "Wales", "Curaçao", "Georgia"):
            self.assertFalse(M.REGIONAL_TEAM.search(ad), ad)


class TamBirlestirme(unittest.TestCase):
    """merge_wikidata_master.main() uydurma, küçük bir dünyada baştan sona: yayımlanan havuz (git), kariyer katmanı, kadro kanıtı ve Wikidata birlikte"""
    ULKELER = {"HR": "Croatia", "YU": "Yugoslavia", "SU": "Soviet Union", "UA": "Ukraine", "ES": "Spain", "BA": "Bosnia and Herzegovina", "CH": "Switzerland", "IT": "Italy", "AR": "Argentina", "FR": "France"}
    TAKIM = {"k1": {"label": "FC Alfa", "kind": "club"}, **{"m" + k: {"label": f"{v} men's national football team", "kind": "national"} for k, v in ULKELER.items()}}
    MEVKI = {"kanat": "winger", "bek": "full-back"}

    def kos(self, satirlar: list[dict], wd: dict[str, dict], yayin: dict | None = None, kanit: dict | None = None, katman: dict | None = None, kutu: dict | None = None) -> dict:
        """satirlar: Transfermarkt'tan gelen oyuncular (id ↔ Q<id>). wd'de olup satirlar'da olmayan, listeye Wikidata'dan eklenir (900.000.000 + numara)."""
        import contextlib, io, subprocess, tempfile
        taban = {"slug": None, "status": "recent", "recognition_score": 50.0, "national_team": None, "position": "Attack", "sub_position": None, "club_count": 1, "career_goals": 1, "career_appearances": 10,
                 "international_caps": None, "international_goals": None, "height_cm": 180}
        dolgu = [{**taban, "id": 100 + n, "name": f"Dolgu {n}", "birth_date": "1990-01-02", "nationality": u} for n, u in enumerate(("Croatia", "Serbia", "Ukraine", "Russia", "Spain", "Bosnia-Herzegovina", "Switzerland", "Italy", "Argentina", "France"))]
        oyuncular = {f"Q{i}": {"label_en": f"Oyuncu {i}", "label_tr": None, "sitelinks": 40, "in_master": any(s["id"] == i for s in satirlar), "positions": w.get("mevki", ["kanat"]), "nationality": [], "citizenship": w.get("vatan", ["ES"]),
                               "birth_dates": w.get("dogum", ["1990-05-04"]), "birth_date": min(w.get("dogum", ["1990-05-04"])),
                               "stints": [{"team": "k1", "start": "2008-07-01", "end": "2012-06-30", "apps": 100, "goals": 20}, *({"team": "m" + u, "start": "2010-01-01", "end": "2012-01-01", "apps": n, "goals": 0 if n is not None else None} for u, n in w.get("milli", []))]}
                     for i, w in wd.items()}
        eski = {k: getattr(M, k) for k in ("ROOT", "MASTER", "META", "SUPPLEMENT", "WORLD_CUPS", "KANIT", "INFOBOX", "REEP")}
        with tempfile.TemporaryDirectory() as y:
            y = Path(y); ana = y / "ana"; (ana / "career-v1").mkdir(parents=True); git = lambda *a: subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@x", "-C", str(y), *a], check=True, capture_output=True)
            (ana / "havuz.json").write_text(json.dumps([{"id": i, **v} for i, v in (yayin or {}).items()])); (ana / "career-v1" / "part-00.json").write_text(json.dumps([[i, d] for i, d in (katman or {}).items()]))
            git("init", "-q"); git("add", "ana/havuz.json"); git("commit", "-qm", "yayımlanan"); (ana / "havuz.json").write_text(json.dumps([*dolgu, *({**taban, "name": f"Oyuncu {s['id']}", "birth_date": "1990-05-04", "nationality": "Spain", **s} for s in satirlar)]))
            (y / "meta.json").write_text("{}"); (y / "kanit.json").write_text(json.dumps({"oyuncular": {str(k): v for k, v in (kanit or {}).items()}}))
            (y / "ek.json").write_text(json.dumps({"teams": self.TAKIM, "labels": {**self.ULKELER, **self.MEVKI}, "players": oyuncular, "by_tm_id": {str(s["id"]): f"Q{s['id']}" for s in satirlar}}))
            M.ROOT, M.MASTER, M.META, M.SUPPLEMENT, M.KANIT, M.WORLD_CUPS, M.INFOBOX, M.REEP = y, ana / "havuz.json", y / "meta.json", y / "ek.json", y / "kanit.json", y / "yok", y / "kutu.json", y / "yok"
            if kutu:
                M.INFOBOX.write_text(json.dumps({"players": {f"Q{i}": {"clubs": [], "national": [{"team": self.TAKIM["m" + u]["label"], "label": "", "caps": n, "goals": 0, "youth": bool(genc)} for u, n, *genc in l]} for i, l in kutu.items()}}))
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    M.main()
                return {p["id"]: p for p in json.loads((ana / "havuz.json").read_text())}
            finally:
                for k, v in eski.items():
                    setattr(M, k, v)

    @staticmethod
    def kadro(ulke: str, dogum: str = "1990-05-04", eslesme: str = "ad+doğum") -> dict:
        return {"dk": {"takim": [ulke], "yil": [2014], "mevki": "FW", "dogum": {"fjelstul": dogum}, "eslesme": eslesme}}

    def test_dogum_tarihi(self):
        iki = ["1955-09-25", "1955-11-25"]; L = M.LEGEND_ID_BASE
        h = self.kos([{"id": 1, "birth_date": "1993-01-01"}, {"id": 2, "birth_date": None}, {"id": 3, "birth_date": None}, {"id": 4, "birth_date": None}], {1: {"dogum": ["1993-03-07"]}, 2: {"dogum": iki}, 3: {"dogum": iki}, 4: {"dogum": iki}, 11: {"dogum": iki}, 12: {"dogum": iki}, 13: {"dogum": iki}, 14: {"dogum": iki}},
                     yayin={3: {"birth_date": iki[1]}, L + 11: {"birth_date": iki[1]}}, kanit={4: self.kadro("Spain", iki[1]), L + 12: self.kadro("Spain", iki[1])}, katman={2: iki[1], L + 13: iki[1]})
        self.assertEqual(h[1]["birth_date"], "1993-03-07", "yalnız yılı bilinen tarih tamamlanır")
        self.assertEqual([h[i]["birth_date"] for i in (2, 3, 4)], [iki[1]] * 3, "Transfermarkt oyuncusu: kariyer katmanı, yayımlanan, kadro")
        self.assertEqual([h[L + i]["birth_date"] for i in (11, 12, 13, 14)], [iki[1], iki[1], iki[1], iki[0]], "Wikidata oyuncusu: yayımlanan, kadro, kariyer katmanı; hiçbiri yoksa en erken")

    def test_ulke(self):
        L = M.LEGEND_ID_BASE; hr = {"vatan": ["CH", "BA"], "milli": [("CH", 5), ("BA", None)]}   # Hajrović: bir ülkede birkaç maç, öbüründe rakam yok
        h = self.kos([{"id": i, "nationality": None} for i in (1, 2, 3, 4)], {1: {"milli": [("AR", 18)]}, 2: hr, 3: {"milli": [("HR", 5), ("YU", None)], "vatan": ["YU"]}, 4: {"vatan": ["SU", "UA"]},
                     11: {"milli": [("AR", 18)]}, 12: hr, 13: {"milli": [("UA", 8), ("SU", None)], "vatan": ["SU", "UA"]}, 14: {"vatan": ["UA", "SU"]}, 15: {"milli": [("AR", 18)]}, 16: {"vatan": ["FR", "AR"]}},
                     yayin={2: {"nationality": "Bosnia-Herzegovina"}, L + 12: {"nationality": "Bosnia-Herzegovina"}, L + 16: {"nationality": "France"}},
                     kanit={1: self.kadro("Italy"), 2: self.kadro("Bosnia and Herzegovina"), L + 11: self.kadro("Italy"), L + 15: self.kadro("Italy", eslesme="ad+ülke, doğum farklı")})
        U = lambda i: (h[i]["nationality"], h[i]["national_team"])
        self.assertEqual(U(1)[0], "Italy", "kadro kaydı Wikidata'dan önce gelir"); self.assertEqual(U(2)[0], "Bosnia-Herzegovina")
        self.assertEqual(U(3)[0], "Croatia", "Yugoslavya dönemindeki boş rakam bugünkü ülkeyi şüpheli yapmaz"); self.assertEqual(U(4)[0], "Ukraine", "dağılan devlet, yanında bugünkü bir ülke varsa sayılmaz")
        self.assertEqual(U(L + 11), ("Italy", "Italy"), "reddedilen ülke millî takımda da kalmaz"); self.assertEqual(U(L + 12)[0], "Bosnia-Herzegovina", "5 maç, öbür ülkede boş rakam: kararsız, yayımlanan kalır")
        self.assertEqual(U(L + 13), ("Ukraine", "Ukraine")); self.assertEqual(U(L + 14)[0], "Ukraine", "vatandaşlık sırası sonucu değiştirmez")
        self.assertEqual(U(L + 15)[0], "Argentina", "doğum günü tutmayan kadro eşleşmesine güvenilmez"); self.assertEqual(U(L + 16)[0], "France")

    def test_iki_ulkede_oynayan(self):
        # Valon Berisha: Wikidata'da Norveç maçı daha çok görünür, bilgi kutusunda Norveç 20, Kosova 52. Transfermarkt ülkesi (burada İsviçre) kalmalı
        sw = [{"id": i, "nationality": "Switzerland"} for i in (1, 2, 3, 4, 5)]
        h = self.kos(sw, {1: {"milli": [("AR", 20), ("CH", 16)]}, 2: {"milli": [("AR", 2)]}, 3: {"milli": [("IT", 3)]}, 4: {"milli": [("IT", 3)]}, 5: {"milli": [("AR", 9)]}},
                     kutu={1: [("AR", 20), ("CH", 52)], 2: [("AR", 2), ("CH", 2)], 3: [("IT", 3), ("CH", 40, "genç takım")], 5: [("AR", 9), ("IT", 30)]})
        self.assertEqual([h[i]["national_team"] for i in (1, 2, 3, 4, 5)], [None, None, "Italy", "Italy", "Italy"], "çok maç, eşitlik, tek ülke, kutusu yok, kutu Wikidata'dan güncel")
        self.assertEqual({h[i]["nationality"] for i in (1, 2, 3, 4, 5)}, {"Switzerland"})

    def test_iki_yazimli_ulkeler(self):
        # Wikidata "Bosnia and Herzegovina" der, Transfermarkt "Bosnia-Herzegovina". Çevrilmeyen ülke tanınmıyor, oyuncu eski vatandaşlığına (Yugoslavya → Sırbistan) düşüyordu.
        self.assertEqual({a for a, b in AYNI.items() if M.COUNTRY_FIX.get(a) != b}, {"Palestine"}, "Filistin'in yazımı iki kaynakta aynı")
        L = M.LEGEND_ID_BASE; h = self.kos([], {11: {"milli": [("BA", 30)], "vatan": ["YU"]}}); self.assertEqual((h[L + 11]["nationality"], h[L + 11]["national_team"]), ("Bosnia-Herzegovina",) * 2)

    def test_mevki_ve_kararlilik(self):
        L = M.LEGEND_ID_BASE; wd = {11: {"mevki": ["bek", "kanat"], "vatan": ["FR", "AR"]}, 12: {"mevki": ["kanat", "bek"]}}; yayin = {L + 11: {"position": "Attack", "sub_position": "Winger", "nationality": "France"}}
        a = self.kos([{"id": 1}], {1: {}, **wd}, yayin); ters = {i: {**w, "mevki": w["mevki"][::-1], "vatan": w.get("vatan", ["ES"])[::-1]} for i, w in wd.items()}
        self.assertEqual((a[L + 11]["position"], a[L + 11]["sub_position"]), ("Attack", "Winger")); self.assertEqual(a, self.kos([{"id": 1}], {1: {}, **ters}, yayin), "satır sırası sonucu değiştirmez")


class Kurallar(unittest.TestCase):
    def test_temiz_kayit(self):
        self.assertEqual(denetle(oyuncu()), set())

    def test_her_kural_ateslenir(self):
        dk = {"dk": {"takim": ["Argentina"], "yil": [1998, 2002], "mevki": "GK", "dogum": {"fjelstul": "1980-05-05"}, "eslesme": "ad+doğum"}}
        ornek = {"K2": oyuncu(name="Ali <b>"), "K3": oyuncu(name="ali deneme"), "K5": oyuncu(name="Neymar Mbappé", name_tr="Djalma Santos"), "T1": oyuncu(birth_date="2980-01-01"), "T2": oyuncu(status="active", last_appearance="2026-11-01", current_club="X"),
                 "T5": oyuncu(birth_date="1995-01-01", first_appearance="2010-01-01"), "T4": oyuncu(first_appearance="1990-01-01"), "D1": oyuncu(xox_career_stints=[{"club": "A", "apps": 5, "start": "2010-01-01", "end": "2079-01-01"}]),
                 "D2": oyuncu(xox_career_stints=[{"club": "A", "apps": 1200, "start": "2000-01-01", "end": "2004-01-01"}]), "S1": oyuncu(career_goals=-1), "S2": oyuncu(career_goals=900), "S3": oyuncu(height_cm=300),
                 "S4": oyuncu(current_market_value_eur=5, peak_market_value_eur=1), "C1": oyuncu(club_count=1, career_clubs=[]), "C2": oyuncu(career_clubs=["Kartalspor", "Şahinspor", "Bryne 2"]), "C3": oyuncu(club_count=7),
                 "M2": oyuncu(international_goals=90), "U1": oyuncu(nationality=None), "U3": oyuncu(nationality="Atlantis"), "P2": oyuncu(position="Missing"), "T6": oyuncu(birth_date="2020-06-18", first_appearance=None, last_appearance=None, xox_career_stints=[]),
                 "A2": oyuncu(recognition_score=260, career_appearances=None, career_goals=None, career_assists=None, international_caps=None, international_goals=None), "A1": oyuncu(status="active", birth_date="1995-01-01", first_appearance="2012-01-01", last_appearance="2024-01-01", xox_career_stints=[])}
        for k, p in ornek.items():
            self.assertIn(k, denetle(p), KURAL[k][2])
        self.assertLessEqual({"T3", "M3", "U2", "P1"}, denetle(oyuncu(), dk))
        self.assertIn("M1", denetle(oyuncu(), {"gol": {"takim": "Turkey", "gol": 9, "ilk": "2001-01-01", "son": "2009-01-01"}}))
        self.assertNotIn("K5", denetle(oyuncu(name="Chicharito", name_tr="Javier Hernández"), takma={"1": "onaylı"}))
        self.assertEqual({k for k in KURAL} - set(ornek) - {"T3", "M3", "U2", "P1", "M1"}, {"K1", "K4", "H1", "H2", "V1", "V2"})
        self.assertIn("M3", denetle(oyuncu(world_cups=None), {"dk": {**dk["dk"], "takim": ["Turkey"]}}), "kadro kanıtı varken boş sayı da eksiktir")

    def test_kayitlar_arasi(self):
        d = Denetim([oyuncu(5), oyuncu(5, birth_date="1981-01-02"), oyuncu(6, name="Son Heung-min"), oyuncu(7, name="Heung-min Son")], None, ULKE).calistir()
        self.assertTrue(d.bulgu["K1"]); self.assertEqual(len(d.bulgu["K4"]), 1)
        d.oyun_havuzlari({"Oyun": ([{"id": 6, "g": 51}, {"id": 99, "name": "Yok"}], {"g": "career_goals"})})
        self.assertEqual((len(d.bulgu["H1"]), len(d.bulgu["H2"])), (1, 1))

    def test_kariyer_katmani(self):
        """Ortak kariyer katmanı: kimlik ve kapsam çelişkisi (satır: kimlik, doğum, maç, gol, asist, sarı, kırmızı, boy, kilo, kalite)"""
        d = Denetim([oyuncu(1), oyuncu(2), oyuncu(3)], None, ULKE)
        d.kariyer_katmani([[1, "1980-05-04", 310, 55, 20, None, None, 180, 70, "sssnnss"], [2, "1980-05-04", 299, 55, 20, None, None, 180, 70, "sssnnss"], [3, "1980-05-05", 310, 55, 20, None, None, 180, 70, "sssnnss"], [9, "1980-05-04", 1, 0, 0, 0, 0, 180, 70, "sssssss"]])
        self.assertEqual([i for i, _ in d.bulgu["V2"]], [2]); self.assertEqual([i for i, _ in d.bulgu["V1"]], [3, 9])

    def test_guven_aciklanir(self):
        dk = {"dk": {"takim": ["Turkey"], "yil": [2002], "mevki": "FW", "dogum": {"fjelstul": "1980-05-04"}, "eslesme": "ad+doğum"}}
        d = Denetim([oyuncu()], {"oyuncular": {"1": dk}}, ULKE); g = d.guven(oyuncu(), {})
        self.assertEqual(g["dogum"][1], "Doğrulanmış"); self.assertEqual(g["uyruk"][1], "Doğrulanmış"); self.assertTrue(all(n for _, _, n in g.values()))
        self.assertEqual(d.guven(oyuncu(height_cm=None), {})["boy"][1], "Eksik"); self.assertEqual(d.guven(oyuncu(), {1: {"C3"}})["kulup_sayisi"][1], "Çelişkili")

    def test_rastgele_bozma_yakalanir(self):
        """Özellik testi: temiz kaydın bir alanı rastgele bozulunca en az bir kural o alanı işaret eder (tohum hatada yazılır)"""
        boz = [("name", lambda r: r.choice(["", "Ali  Veli", "Ali&amp;Veli", "ali veli can"])), ("birth_date", lambda r: r.choice(["2999-01-01", "abc", "1700-01-01"])), ("height_cm", lambda r: r.choice([0, 18, 1800, 211])),
               ("career_goals", lambda r: r.choice([-r.randint(1, 9), 600 + r.randint(0, 900)])), ("international_goals", lambda r: 31 + r.randint(0, 500)), ("club_count", lambda r: r.choice([1, 3, 9, 40])),
               ("nationality", lambda r: r.choice([None, "", "Narnia"])), ("position", lambda r: r.choice([None, "Libero", ""]))]
        for tohum in range(400):
            r = random.Random(tohum); alan, f = r.choice(boz); p = oyuncu(**{alan: f(r)})
            self.assertTrue(denetle(p), f"tohum {tohum}: {alan} = {p[alan]!r} yakalanmadı")


class Duzeltmeler(unittest.TestCase):
    DK = {"takim": ["Argentina"], "yil": [1998, 2002, 2006], "mevki": "FW", "dogum": {"fjelstul": "1980-05-04", "openfootball": "1980-05-04"}, "eslesme": "ad+doğum"}

    def bir(self, p, kanit=None, elle=()):
        p = copy.deepcopy(p); kayit, uyari = uygula([p], {str(p["id"]): kanit} if kanit else {}, list(elle)); return p, kayit, uyari

    def test_dunya_kupasi_ve_uyruk(self):
        p, k, _ = self.bir(oyuncu(status="legend", nationality="Italy", world_cups=1), {"dk": self.DK})
        self.assertEqual((p["world_cups"], p["nationality"], p["national_team"]), (3, "Argentina", "Argentina")); self.assertTrue(all(x[7] for x in k), "her değişikliğin gerekçesi var")
        self.assertEqual(self.bir(oyuncu(nationality=None), {"dk": self.DK})[0]["nationality"], "Argentina")
        # teknik direktör olarak gittiği kupa sayılmaz; aktif oyuncuda azaltma yapılmaz
        self.assertEqual(self.bir(oyuncu(world_cups=5, nationality="Argentina"), {"dk": self.DK})[0]["world_cups"], 3)
        self.assertEqual(self.bir(oyuncu(world_cups=5, nationality="Argentina", status="active"), {"dk": self.DK})[0]["world_cups"], 5)
        # doğum tarihi uymayan eşleşme hiçbir şeyi değiştirmez
        self.assertEqual(self.bir(oyuncu(nationality="Italy"), {"dk": {**self.DK, "eslesme": "ad+ülke, doğum farklı"}})[1], [])

    def test_dagilan_devlet_uyruk_vermez(self):
        self.assertEqual(self.bir(oyuncu(status="legend", nationality="Ukraine"), {"dk": {**self.DK, "takim": ["Soviet Union"], "yil": [1986]}})[0]["nationality"], "Ukraine")

    def test_adas_korumasi(self):
        """Kevin Davies: İngiliz forvetin adaşı Bahamalar adına gol atmış; havuzdaki gol sayısı uymadığı için dokunulmaz"""
        g = {"gol": {"takim": "Bahamas", "gol": 2, "ilk": "2008-01-01", "son": "2008-06-01"}}
        self.assertEqual(self.bir(oyuncu(status="legend", nationality="England", international_caps=1, international_goals=0), g)[1], [])

    def test_yedek_takim(self):
        p, _, _ = self.bir(oyuncu(career_clubs=["Bryne 2", "Kartalspor", "Şahinspor"], club_count=3)); self.assertEqual((p["club_count"], p["career_clubs"]), (2, ["Kartalspor", "Şahinspor"]))
        # sayı listeden bağımsızsa (Wikipedia) yedek takımı içerip içermediği bilinmez: sayıya dokunulmaz
        self.assertEqual(self.bir(oyuncu(career_clubs=["Bryne 2", "Kartalspor"], club_count=6))[0]["club_count"], 6)

    def test_bilinmeyen_bosaltilir(self):
        p, _, _ = self.bir(oyuncu(international_goals=0, international_caps=74), {"gol": {"takim": "Turkey", "gol": 8, "ilk": "2001-01-01", "son": "2009-01-01"}}); self.assertIsNone(p["international_goals"])
        p, _, _ = self.bir(oyuncu(xox_career_stints=[{"club": "A", "apps": 5, "start": "2015-01-01", "end": "2079-01-01"}])); self.assertEqual(p["xox_career_stints"][0], {"club": "A", "apps": 5, "start": "2015-01-01", "end": None})

    def test_elle(self):
        d = {"id": 1, "oyuncu": "X", "alan": "name", "eski": "Ali Deneme1", "yeni": "Ali Doğru", "neden": "n"}
        self.assertEqual(self.bir(oyuncu(), None, [d])[0]["name"], "Ali Doğru")
        p, k, u = self.bir(oyuncu(name="Başka"), None, [d]); self.assertEqual((p["name"], k, len(u)), ("Başka", [], 1), "eski değer uymuyorsa uygulanmaz, uyarı verir")
        self.assertEqual(self.bir(oyuncu(name="Ali Doğru"), None, [d])[1:], ([], []))
        self.assertEqual(self.bir(oyuncu(), None, [{"id": 1, "alan": "clubs", "sil": "Şahinspor", "neden": "n"}])[0]["clubs"], ["Kartalspor"])

    def test_tekrar_calistirma_bos(self):
        p, k, _ = self.bir(oyuncu(status="legend", nationality="Italy", world_cups=1, career_clubs=["Bryne 2", "Kartalspor", "Şahinspor"], club_count=3), {"dk": self.DK}); self.assertTrue(k)
        self.assertEqual(self.bir(p, {"dk": self.DK})[1], [])


class Karsilastirma(unittest.TestCase):
    def setUp(self):
        self.e = [oyuncu(i, world_cups=2) for i in range(1, 1001)]

    def test_olagan_hafta_gecer(self):
        y = copy.deepcopy(self.e)
        for p in y[:200]:
            p["career_goals"] += 2; p["career_appearances"] += 4; p["current_club"] = "Yeni"
        self.assertEqual(karsilastir(self.e, y)["asan"], [])
        # boş sayaçların dolması olağandır (gerçek haftalık geçişlerin beşinde de oldu, karşılaştırma çökmemeli)
        e = [{**p, "career_assists": None, "world_cups": None} if p["id"] % 3 == 0 else p for p in self.e]
        self.assertEqual(karsilastir(e, y)["asan"], [])

    def test_sessiz_kaynak_hatasi_durur(self):
        """2026: Wikidata servisi hata döndürünce 2022 kadroları sessizce kayboldu; tanınan oyuncuların %0,4–0,7'sinin Dünya Kupası sayısı eksildi"""
        y = copy.deepcopy(self.e)
        for p in y[:4]:
            p["world_cups"] -= 1
        self.assertTrue(karsilastir(self.e, y)["asan"])

    def test_bozuk_guncellemeler_durur(self):
        for ad, f in {"oyuncular kayboldu": lambda y: y[:980], "uyruklar boşaldı": lambda y: [{**p, "nationality": None} if p["id"] % 20 == 0 else p for p in y],
                      "doğum günleri kaydı": lambda y: [{**p, "birth_date": "1981-05-04"} if p["id"] % 50 == 0 else p for p in y]}.items():
            self.assertTrue(karsilastir(self.e, f(copy.deepcopy(self.e)))["asan"], ad)

    def test_oyunun_kullandigi_ulke_izlenir(self):
        # uyruk aynı kalsa da millî takım değişirse sorulardaki ülke değişir
        a = [oyuncu(i) for i in range(200)]; b = copy.deepcopy(a)
        for p in b[:5]:
            p["national_team"] = "Argentina"
        r = karsilastir(a, b); self.assertEqual(r["alan"]["oyun_ulkesi"]["taninan"], 5); self.assertTrue(r["asan"]); self.assertEqual(r["ornek"]["oyun_ulkesi"][0][1:], ("Türkiye", "Argentina"))
        b = copy.deepcopy(a); b[0]["national_team"] = "Türkiye"; self.assertNotIn("oyun_ulkesi", karsilastir(a, b)["alan"])
        # yalnız yazımı değişen ülke (kaynaktan "Turkey" gelen kayıtların düzelmesi) kimlik değişikliği sayılmaz, güncellemeyi durdurmaz
        c = [{**p, "nationality": "Turkey"} for p in a]; r = karsilastir(c, a); self.assertEqual(r["asan"], []); self.assertNotIn("nationality", r["alan"]); self.assertNotIn("oyun_ulkesi", r["alan"])

    def test_kayit_adimi_main_ilerlese_de_kaydeder(self):
        # Haftalık iş 40 dakika sürer. 1 Ocak 2027'de o sırada main ilerledi, itme reddedildi ve denetimden geçen veri kaydedilmedi.
        import re, subprocess, tempfile
        adim = (KOK / ".github/workflows/update-transfermarkt-master-pool.yml").read_text(encoding="utf-8")
        betik = re.sub(r"^ {10}", "", re.search(r"^ {10}for deneme in[\s\S]*?^ {10}exit 1$", adim, re.M).group(0), flags=re.M)
        def dene(baskasinin_dosyasi: str) -> tuple[int, str]:
            with tempfile.TemporaryDirectory() as y:
                g = lambda yer, *a: subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@x", "-C", f"{y}/{yer}", *a], capture_output=True, text=True, check=True).stdout
                subprocess.run(["git", "init", "-q", "--bare", "-b", "main", f"{y}/uzak"], check=True)
                for k in ("is", "baska"):
                    subprocess.run(["git", "clone", "-q", f"{y}/uzak", f"{y}/{k}"], check=True, capture_output=True); g(k, "config", "user.name", "x"); g(k, "config", "user.email", "x@x")
                Path(f"{y}/baska/veri.json").write_text("1\n"); g("baska", "checkout", "-q", "-B", "main"); g("baska", "add", "."); g("baska", "commit", "-qm", "ilk"); g("baska", "push", "-q", "-u", "origin", "main")
                g("is", "pull", "-q", "origin", "main"); g("is", "branch", "-u", "origin/main")
                Path(f"{y}/is/veri.json").write_text("2\n"); g("is", "commit", "-qam", "veri")
                Path(f"{y}/baska/{baskasinin_dosyasi}").write_text("3\n"); g("baska", "add", "."); g("baska", "commit", "-qm", "baska"); g("baska", "push", "-q")
                kod = subprocess.run(["bash", "-e", "-c", betik], cwd=f"{y}/is", capture_output=True).returncode
                return kod, g("uzak", "log", "--format=%s", "main").replace("\n", " ").strip()
        self.assertEqual(dene("oyun.js"), (0, "veri baska ilk")); kod, gunluk = dene("veri.json"); self.assertNotEqual(kod, 0); self.assertEqual(gunluk, "baska ilk", "aynı dosyada çakışma varsa kaydedilmez")

    def test_kaynagi_degisen_toplam_azalmis_sayilmaz(self):
        y = [{**p, "career_goals": 5, "career_stats_source": "transfermarkt_2012"} for p in copy.deepcopy(self.e)]
        self.assertEqual(karsilastir(self.e, y)["alan"]["career_goals"]["azalan"], 0)


class Kanit(unittest.TestCase):
    def test_kadro_eslesmesi(self):
        havuz = [oyuncu(1, name="Heung-min Son", birth_date="1992-07-08", nationality="Korea, South"), oyuncu(2, name="Ali Veli", birth_date="1990-01-02"), oyuncu(3, name="Ali Veli", birth_date="1990-01-02"),
                 oyuncu(4, name="Neymar Mbappé", birth_date="1929-02-27", nationality="Brazil", world_cups=4)]
        dizin, dogum = {}, {}
        for p in havuz:
            dizin.setdefault(sade(p["name"]), []).append(p); dogum.setdefault(p["birth_date"], []).append(p)
        k, farkli = dunya_kupasi({"a": [("Son Heung-min", "1992-07-08", "Korea Republic", 2018, "FW"), ("Ali Veli", "1990-01-02", "Turkey", 2002, "MF"), ("Djalma Santos", "1929-02-27", "Brazil", 1958, "DF")],
                                  "b": [("Heungmin Son", "1992-07-08", "South Korea", 2022, "FW")]}, dizin, dogum)
        self.assertEqual(k[1]["yil"], [2018, 2022]); self.assertNotIn(2, k, "iki aday varsa hiçbiri"); self.assertEqual(farkli[4]["adlar"], ["Djalma Santos"])

    def test_eski_devletler(self):
        self.assertEqual(tm_ulkeleri("West Germany"), {"Germany"}); self.assertIn("Ukraine", tm_ulkeleri("Soviet Union")); self.assertIn("Croatia", tm_ulkeleri("Serbia", "1990-06-01")); self.assertEqual(tm_ulkeleri("Turkey"), {"Türkiye"})


class DepoVerisi(unittest.TestCase):
    """İşlenen havuz, kanıt ve düzeltmeler birbiriyle tutarlı mı?"""
    @classmethod
    def setUpClass(cls):
        cls.master = oku(MASTER); cls.dizin = {p["id"]: p for p in cls.master}; cls.kanit = oku(KANIT)

    def test_duzeltmeler_uygulanmis(self):
        kayit, uyari = uygula(oku(MASTER), self.kanit["oyuncular"], oku(DUZELTME)["duzeltmeler"])
        self.assertEqual(uyari, []); self.assertLess(len(kayit), 40, "havuz düzeltilmemiş: python scripts/oyuncu_verisi/duzelt.py --yaz")

    def test_belgeler(self):
        self.assertTrue(all(d["neden"] and d["tarih"] and d["id"] in self.dizin for d in oku(DUZELTME)["duzeltmeler"])); self.assertTrue(all(int(i) in self.dizin for i in oku(TAKMA)["adlar"]))
        self.assertTrue(all(k["lisans"] and k["surum"] for k in self.kanit["kaynaklar"]))

    def test_bilinen_oyuncular(self):
        ad = lambda n, d: next(p for p in self.master if p["name"] == n and p["birth_date"] == d)
        self.assertEqual(ad("Hernán Crespo", "1975-07-05")["nationality"], "Argentina"); self.assertEqual(ad("Neymar", "1992-02-05")["world_cups"], 4); self.assertEqual(ad("Djalma Santos", "1929-02-27")["world_cups"], 4)
        self.assertEqual((self.dizin[14132]["world_cups"], self.dizin[3366]["world_cups"]), (4, 3), "Pepe ve Kaká")
        x = {p["id"]: p for p in json.loads((MASTER.parent / "xox-players.json").read_text(encoding="utf-8"))}
        self.assertEqual(x[532826]["clubs"], ["Fenerbahçe", "Manchester United", "Olympique Marseille"], "Greenwood Arsenal ve PSG'de oynamadı")


class OyunSorulari(unittest.TestCase):
    """Havuzdan üretilen soru ve ad listeleri"""
    @classmethod
    def setUpClass(cls):
        import build_fethet_questions as B
        cls.B = B; cls.soru = oku(B.OUT)["questions"]

    def test_oynamadi_sorusunun_tek_cevabi_var(self):
        bos = self.B.clubs_without_a_match(); kotu = []
        for q in (q for q in self.soru if q["type"] == "notplayed"):
            iki = [o for o in q["options"] if o != q["answer"] and o in bos.get(str(q["playerId"]), set())]
            if iki or len(set(q["options"])) != 4 or q["answer"] not in q["options"]:
                kotu.append((q["q"], q["options"], q["answer"], iki))
        self.assertEqual(kotu, [], "resmî maçı olmayan kulüp 'oynadı' sayılmış")

    def test_sayisal_cevaplar_havuzla_ayni(self):
        master = {p["id"]: p for p in oku(MASTER)}; fark = []; n = 0
        alan = {"careerApps": "career_appearances", "careerGoals": "career_goals", "caps": "international_caps", "intlGoals": "international_goals", "worldCups": "world_cups", "superLig": "superlig_appearances", "height": "height_cm", "birthYear": "birth_date"}
        for q in self.soru:
            if q["type"] == "estimate" and q.get("field") in alan:
                v = master[q["playerId"]].get(alan[q["field"]]); n += 1
                if (int(v[:4]) if isinstance(v, str) else v) != q["answer"]:
                    fark.append((q["q"], q["answer"], v))
        self.assertGreater(n, 4000); self.assertEqual(fark[:5], [], f"{len(fark)} soruda havuz değişmiş, sorular eski: python scripts/build_fethet_questions.py")

    def test_futbolcu_olmayanlar_listelerde_yok(self):
        from player_integrity import known_for_something_else
        yok = known_for_something_else(); adlar = {p["ad"] for p in oku(DUZELTME)["futbolcu_olarak_taninmayan"]["kisiler"]}
        self.assertFalse(yok & {p["id"] for p in oku(MASTER.parents[2] / "higher-lower/data/players.json")})
        self.assertFalse(adlar & {n[0] for n in oku(MASTER.parents[2] / "reverse-xi/data/names.json")["names"]})


if __name__ == "__main__":
    unittest.main(verbosity=1)
