"""Oyuncu verisi denetiminin ortak parçaları: dosya yolları, ülke adları, yedek takım kuralı."""
from __future__ import annotations

import json
import re
import sys
from functools import lru_cache
from pathlib import Path

KOK = Path(__file__).resolve().parents[2]
ANA = KOK / "side-games" / "data" / "master"
MASTER = ANA / "transfermarkt-players.json"
DUZELTME = ANA / "veri-duzeltmeleri.json"
KANIT = Path(__file__).resolve().parent / "kanit-milli.json"
TABAN = Path(__file__).resolve().parent / "taban.json"
TAKMA = Path(__file__).resolve().parent / "takma-adlar.json"

# Transfermarkt yazımı → iki açık kaynağın yazımı
ULKE_KAYNAK = {
    "Türkiye": "Turkey", "Cote d'Ivoire": "Ivory Coast", "Korea, South": "South Korea", "Korea, North": "North Korea",
    "Bosnia-Herzegovina": "Bosnia and Herzegovina", "The Gambia": "Gambia", "St. Kitts & Nevis": "Saint Kitts and Nevis",
    "St. Lucia": "Saint Lucia", "St. Vincent & Grenadinen": "Saint Vincent and the Grenadines", "Curacao": "Curaçao", "Congo": "Republic of the Congo",
    "Ireland": "Republic of Ireland", "Chinese Taipei": "Taiwan", "Palästina": "Palestine", "Brunei Darussalam": "Brunei", "Macao": "Macau",
    "Sao Tome and Principe": "São Tomé and Príncipe", "Southern Sudan": "South Sudan", "Neukaledonien": "New Caledonia", "Hongkong": "Hong Kong",
}
ULKE_TM = {v: k for k, v in ULKE_KAYNAK.items()} | {"China PR": "China", "Republic of Ireland": "Ireland", "USA": "United States", "Cabo Verde": "Cape Verde", "Congo DR": "DR Congo", "Czechia": "Czech Republic", "Bosnia-Herzegovina": "Bosnia-Herzegovina",
                                                          "Côte d'Ivoire": "Cote d'Ivoire", "Trinidad & Tobago": "Trinidad and Tobago", "Korea Republic": "Korea, South", "Korea DPR": "Korea, North"}
# Dağılan ya da birleşen ülkeler: bu takımlarda oynamış olmak bugünkü ülkelerden hangisi olduğunu tek başına söylemez
ARDIL = {
    "West Germany": {"Germany"}, "East Germany": {"Germany"}, "German DR": {"Germany"}, "Germany": {"Germany"},
    "Soviet Union": {"Russia", "Ukraine", "Belarus", "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Uzbekistan", "Lithuania", "Latvia", "Estonia", "Moldova", "Tajikistan", "Kyrgyzstan", "Turkmenistan"},
    "Yugoslavia": {"Serbia", "Croatia", "Bosnia-Herzegovina", "Slovenia", "North Macedonia", "Montenegro", "Kosovo"},
    "Serbia and Montenegro": {"Serbia", "Montenegro", "Kosovo"}, "Czechoslovakia": {"Czech Republic", "Slovakia"},
    "Dutch East Indies": {"Indonesia", "Netherlands"}, "Zaire": {"DR Congo"}, "Saarland": {"Germany"}, "Ireland": {"Ireland", "Northern Ireland"}, "Serbia": {"Serbia", "Montenegro", "Kosovo"},
}
# CC0 gol listesi Sovyetler ve Yugoslavya gibi takımları bugünkü adla ("Russia", "Serbia") yazabiliyor: o yıllar ayrı ele alınır
ESKI_AD = {"Russia": ("Soviet Union", "1991-12-31"), "Serbia": ("Yugoslavia", "2006-06-02"), "Czech Republic": ("Czechoslovakia", "1993-12-31")}


def tm_ulkeleri(takim: str, son: str | None = None) -> set[str]:
    """Kaynaktaki takım adı → havuzdaki yazımla olası ülkeler (dağılan devletlerde birden çok)."""
    if takim in ESKI_AD and son and son <= ESKI_AD[takim][1]:
        takim = ESKI_AD[takim][0]
    return ARDIL.get(takim) or {ULKE_TM.get(takim, takim)}


def ulke(p: dict) -> str | None:
    """Projenin kuralı (xox-meta.json nationality_rule): biliniyorsa A millî takımın ülkesi, yoksa vatandaşlık."""
    return p.get("national_team") or p.get("nationality")


# aynı ülkenin havuzdaki iki yazımı (Transfermarkt / Wikidata)
AYNI = {"Turkey": "Türkiye", "Bosnia and Herzegovina": "Bosnia-Herzegovina", "Palestine": "Palästina", "South Korea": "Korea, South", "North Korea": "Korea, North",
        "Ivory Coast": "Cote d'Ivoire", "Curaçao": "Curacao", "Republic of Ireland": "Ireland", "Gambia": "The Gambia", "Hong Kong": "Hongkong"}


def ulke_esit(a: str | None, b: str | None) -> bool:
    return AYNI.get(a, a) == AYNI.get(b, b)


def oku(yol: Path | str):
    return json.loads(Path(yol).read_text(encoding="utf-8"))


def kulup_adi(c: str) -> str:
    return re.sub(r"[^a-z0-9]", "", c.lower())


sys.path.insert(0, str(KOK / "scripts"))
from merge_wikidata_master import first_team  # noqa: E402


@lru_cache(maxsize=None)
def yedek_takim(ad: str) -> bool:
    """Tek kural: scripts/merge_wikidata_master.py `first_team` (yedek, altyapı ve ikinci takımlar kulüp sayılmaz)."""
    return not first_team(ad)
