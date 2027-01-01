"""Futbolcu adı eşleştirme: harf sadeleştirme, ad parçaları ve benzerlik. Dış kütüphane kullanmaz.

Eşleşme her zaman bir güven puanıyla döner; çağıran taraf düşük puanlı eşleşmeyi birleştirmez, raporlar.
"""
from __future__ import annotations

import re
import unicodedata

# NFKD'nin ayırmadığı harfler (Türkçe ı, İskandinav, Leh, Boşnak, İzlanda, Alman)
HARF = str.maketrans({
    "ı": "i", "İ": "i", "ø": "o", "Ø": "o", "ł": "l", "Ł": "l", "đ": "d", "Đ": "d", "ð": "d", "Ð": "d", "þ": "th", "Þ": "th",
    "ß": "ss", "æ": "ae", "Æ": "ae", "œ": "oe", "Œ": "oe", "ə": "e", "Ə": "e", "’": "'", "`": "'", "´": "'", "ʻ": "'",
})
# aynı sesin farklı Latin yazımları: yalnızca benzerlik karşılaştırmasında kullanılır, kimlik kurmaz
SES = [("sch", "s"), ("sh", "s"), ("ch", "c"), ("kh", "h"), ("zh", "z"), ("dj", "c"), ("dzh", "c"), ("ph", "f"), ("ij", "i"), ("yi", "i"), ("iy", "i"),
       ("ou", "u"), ("oe", "o"), ("ue", "u"), ("ae", "a"), ("ck", "k"), ("th", "t"), ("y", "i"), ("w", "v"), ("q", "k"), ("x", "ks"), ("j", "i")]
EK = {"jr", "junior", "filho", "neto", "ii", "iii"}
EDAT = {"van", "von", "den", "der", "de", "di", "da", "del", "della", "dos", "das", "do", "du", "le", "la", "el", "al", "ter", "ten", "bin", "ben", "ibn", "san"}


def sade(ad: str | None) -> str:
    """'Hakan Çalhanoğlu' → 'hakan calhanoglu'; kısa çizgi boşluk olur, diğer işaretler düşer."""
    s = unicodedata.normalize("NFKD", (ad or "").translate(HARF))
    s = "".join(c for c in s if not unicodedata.combining(c)).lower().replace("-", " ")
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", "", s)).strip()


def parca(ad: str | None) -> list[str]:
    return [p for p in sade(ad).split() if p not in EK]


def ses(ad: str | None) -> str:
    s = "".join(parca(ad))
    for a, b in SES:
        s = s.replace(a, b)
    return re.sub(r"(.)\1+", r"\1", s)  # çift harf tek sayılır


def jaro_winkler(a: str, b: str) -> float:
    if a == b:
        return 1.0
    if not a or not b:
        return 0.0
    pencere = max(len(a), len(b)) // 2 - 1
    kul = [False] * len(b); es = []
    for i, c in enumerate(a):
        for j in range(max(0, i - pencere), min(len(b), i + pencere + 1)):
            if not kul[j] and b[j] == c:
                kul[j] = True; es.append(c); break
    m = len(es)
    if not m:
        return 0.0
    diger = [b[j] for j in range(len(b)) if kul[j]]
    yer = sum(x != y for x, y in zip(es, diger)) / 2
    j = (m / len(a) + m / len(b) + (m - yer) / m) / 3
    on = 0
    for x, y in zip(a[:4], b[:4]):
        if x != y:
            break
        on += 1
    return j + on * 0.1 * (1 - j)


def benzerlik(a: str, b: str) -> float:
    """0–1. Sıra değişikliğini (Heung-min Son / Son Heung-min) ve eksik ikinci adı hoş görür, soyadı farkını görmez."""
    pa, pb = parca(a), parca(b)
    if not pa or not pb:
        return 0.0
    if pa == pb or sorted(pa) == sorted(pb):
        return 1.0
    ka, kb = [p for p in pa if p not in EDAT] or pa, [p for p in pb if p not in EDAT] or pb
    if sorted(ka) == sorted(kb):
        return 0.98
    if ses(a) == ses(b):
        return 0.96
    if len(ka) != len(kb):
        return _parca_puani(*((ka, kb) if len(ka) < len(kb) else (kb, ka)))
    return max(_parca_puani(ka, kb), _parca_puani(kb, ka))  # sıra sonucu değiştirmesin


def _parca_puani(kisa: list[str], uzun: list[str]) -> float:
    """Her parça kendisine en çok benzeyenle eşleşir; baş harf ("K. Mbappé") tam adın yarısından biraz fazla kanıttır."""
    kalan = list(uzun); toplam = 0.0
    for p in kisa:
        en, enq = 0.0, None
        for q in kalan:
            s = 0.75 if (len(p) == 1 or len(q) == 1) and p[0] == q[0] else jaro_winkler(p, q)
            if s > en:
                en, enq = s, q
        toplam += en
        if enq is not None:
            kalan.remove(enq)
    # tek adla bilinenler ("Pepe") uzun adla eşleşirse kanıt zayıftır
    ceza = 0.03 * (len(uzun) - len(kisa)) + (0.12 if len(kisa) == 1 and len(uzun) > 1 else 0)
    return max(0.0, min(0.95, toplam / len(kisa) - ceza))
