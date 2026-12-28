"""NEON XI: offline, non-destructive career reconciliation (Python 3.10+)."""
import argparse
import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path

CLUB = ('Mac', 'Gol', 'Asist', 'Sari_Kart', 'Kirmizi_Kart', 'Sezon_Sayisi')
NATIONAL = ('Milli_Mac', 'Milli_Gol')
FIELDS = CLUB + NATIONAL + ('Boy_cm', 'Kilo_kg')
ORDER = 'ABCD'
SCOPE = {
    'A': 'Tüm kulüp turnuvaları (canlı A API); milli ayrı',
    'B': 'Kulüp kariyeri (B kapsamı; eski sezonlar eksik olabilir)',
    'C': 'Kulüp kariyeri (C arşiv; asist ve kart yok)',
    'D': 'Lig + uluslararası kulüp turnuvaları; kupa ve milli takım yok',
}
ALLOWED = {'A': FIELDS, 'B': FIELDS, 'C': CLUB[:2], 'D': CLUB[:3]}


def read(path, required):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        cols = reader.fieldnames or []
        if not set(required) <= set(cols) or len(set(cols)) != len(cols):
            raise ValueError(f'Geçersiz başlık: {path.name}')
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f'{path.name}:{reader.line_num} sütun sayısı hatalı')
            yield {k: v.strip() for k, v in row.items()}


def pid(s):
    if not re.fullmatch(r'(TM_)?[1-9][0-9]*', s):
        raise ValueError(f'Geçersiz kimlik: {s}')
    return int(s.removeprefix('TM_'))


def day(s):
    if len(s) == 14 and s.isdigit():
        return datetime.strptime(s, '%Y%m%d%H%M%S').date()
    return date.fromisoformat(s)


def number(s, field):
    if s == '':
        return None
    if not re.fullmatch('[0-9]+', s) or (field in ('Boy_cm', 'Kilo_kg') and int(s) == 0):
        raise ValueError(f'{field}: geçersiz sayı {s}')
    return int(s)


def norm(name):
    return ' '.join(unicodedata.normalize('NFC', name).casefold().split())


def load(pool, evidence):
    players = {}
    for p in read(pool, ('Kaynak_ID', 'Oyuncu_Adi', 'Guncelleme_Tarihi', 'Kaynak',
                         'Dogum_Tarihi', 'Lig_veya_Donem', 'Eski_A_Takimlar', *FIELDS)):
        i = pid(p['Kaynak_ID'])
        if i in players or not p['Oyuncu_Adi'] or p['Lig_veya_Donem'] != 'Kariyer Toplamı':
            raise ValueError(f'Yinelenen kimlik, eksik ad veya yanlış dönem: {i}')
        day(p['Guncelleme_Tarihi'])
        for k in FIELDS:
            number(p[k], k)
        players[i] = p
    sources = defaultdict(dict)
    for r in read(evidence, ('Oyuncu_ID', 'Oyuncu_Adi', 'Kaynak_Kodu', 'Guven_Sirasi',
                             'Kapsam_Notu', 'Kaynak_Tarihi', *FIELDS)):
        i, code = pid(r['Oyuncu_ID']), r['Kaynak_Kodu']
        if i not in players or norm(players[i]['Oyuncu_Adi']) != norm(r['Oyuncu_Adi']):
            raise ValueError(f'Kimlik ve isim uyuşmuyor: {i}')
        if code not in SCOPE or r['Guven_Sirasi'] != str(ORDER.index(code)+1):
            raise ValueError(f'Kaynak veya sıra hatalı: {i} {code}')
        if r['Kapsam_Notu'] != SCOPE[code] or code in sources[i]:
            raise ValueError(f'Kapsam değişmiş veya yinelenen kaynak: {i} {code}')
        r['date'] = day(r['Kaynak_Tarihi'])
        for k in FIELDS:
            r[k] = number(r[k], k)
            if r[k] is not None and k not in ALLOWED[code]:
                raise ValueError(f'Kapsam dışı alan: {i} {code} {k}')
        sources[i][code] = r
    if not players or not sources:
        raise ValueError('Boş veri')
    return players, sources


def resolve(rows, key, cutoff):
    # D is a separate series. A partial competition count is never a career total.
    values = {s: rows[s][key] for s in 'ABC' if s in rows and rows[s][key] is not None}
    if not values:
        return None, '', 'yalniz_D' if rows.get('D', {}).get(key) is not None else 'eksik'
    src = next(iter(values))
    val = values[src]
    if rows[src]['date'] < cutoff:
        status = 'eski_kayit'
    elif key in NATIONAL:
        status = 'milli_kategori_belirsiz'
    elif len(set(values.values())) > 1:
        status = 'celiski'
    elif len(values) == 1:
        status = 'tek_kaynak'
    elif src != 'A':
        status = 'A_eksik'
    elif key in CLUB and not any(rows[s]['date'] == rows[src]['date'] for s in values if s != src):
        status = 'tarih_farki'
    else:
        status = 'uyumlu'
    return val, src, status


def write_csv(path, headers, rows):
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.writer(f)
        writer.writerow(headers)
        for row in rows:
            writer.writerow(["'"+v if isinstance(v, str) and v.startswith(('=', '+', '-', '@')) else v for v in row])


def run(pool, evidence, out, game=None, verified=None):
    players, sources = load(pool, evidence)
    index = {}
    if game:
        doc = json.loads(game.read_text(encoding='utf8'))
        keys = doc['keys']
        for values in doc['rows']:
            entry = dict(zip(keys, values, strict=True))
            if entry['id'] in index:
                raise ValueError('Oyunda yinelenen kimlik')
            index[entry['id']] = entry
    facts = {}
    if verified:
        doc = json.loads(verified.read_text(encoding='utf8'))
        facts = {p['id']: p for p in doc['players'] if 'senior' in p}
    audit, issues, candidates, questions, inventory = [], [], [], [], []
    counts, flags, metric = Counter(), Counter(), Counter()
    for i, p in sorted(players.items()):
        rows = sources.get(i, {})
        name = p['Oyuncu_Adi']
        cutoff = day(p['Guncelleme_Tarihi'])
        birth = p['Dogum_Tarihi']
        other = index.get(i, {}).get('birth_date')
        problems = []
        if game and i not in index:
            problems.append('oyunda_yok')
        if not birth or (game and not other):
            problems.append('dogum_eksik')
        elif other and day(birth) != day(other):
            problems.append('dogum_celiskisi')
        elif not other:
            day(birth)
        blocked = bool(problems)
        if i in (433177, 340329, 392765, 340324) and 'Vorskla Poltava' in p['Eski_A_Takimlar']:
            problems.append('Vorskla_kulup_kontrolu')
        if i == 1043003 and p['Milli_Mac'] == '20':
            problems.append('milli_kategori_kontrolu')
        if i in facts:
            pair = [number(p[k], k) for k in NATIONAL]
            if pair != facts[i]['senior']:
                problems.append('mevcut_milli_kayit_farkli')
        if problems:
            issues.append([i, name, birth, other, ';'.join(problems)])
            flags.update(problems)
        inventory.append([i, name, p['Kaynak'], p['Guncelleme_Tarihi'], ''.join(sorted(rows)),
                          'incele' if blocked else ('karsilastirildi' if rows else 'ham_kayit_yok'),
                          ';'.join(problems), *(p[k] for k in FIELDS)])
        if not rows:
            counts['ham_kayit_yok'] += 1
            continue
        counts[''.join(sorted(rows))] += 1
        selected, eligible = {}, {}
        for k in FIELDS:
            val, src, status = resolve(rows, k, cutoff)
            if blocked:
                status = 'kimlik_kontrolu'
            original = number(p[k], k)
            if status == 'uyumlu':
                eligible[k] = val
            if val is not None and not blocked:
                selected[k] = val
            support = ''.join(s for s in 'ABC' if s != src and val is not None
                              and s in rows and rows[s][k] == val)
            metric[status] += 1
            audit.append([i, name, k, original, *(rows.get(s, {}).get(k) for s in ORDER),
                          val, src, support, status, eligible.get(k),
                          *(rows.get(s, {}).get('Kaynak_Tarihi') for s in ORDER)])
        candidates.append([i, name, *(selected.get(k) for k in FIELDS)])
        if eligible:
            questions.append(dict(id=i, name=name, **eligible))
    targets = ['kararlar.csv','adaylar.csv','kontrol.csv','soru_adaylari.json','ozet.json','envanter.csv']
    if any((out / f).resolve() == x.resolve() for x in (pool,evidence,game,verified) if x for f in targets):
        raise ValueError('Çıktı girdiyle çakışıyor')
    out.mkdir(parents=True, exist_ok=True)
    write_csv(out / targets[0], ['ID','Oyuncu','Alan','Onceki',*ORDER,'Oneri','Oncelikli_kaynak','Ayni_deger',
              'Durum','Soru_adayi','Tarih_A','Tarih_B','Tarih_C','Tarih_D'], audit)
    write_csv(out / targets[1], ['ID','Oyuncu',*FIELDS], candidates)
    write_csv(out / targets[2], ['ID','Oyuncu','CSV_dogum','Oyun_dogum','Kontrol'], issues)
    write_csv(out / targets[5], ['ID','Oyuncu','Havuz_kaynagi','Havuz_tarihi','Ham_kaynaklar',
                                 'Durum','Kontrol',*FIELDS], inventory)
    summary = dict(havuz=len(players), ham_verili=len(sources), oyun_eslesen=len(set(index)&set(players)) if game else None,
                   kaynaklar=counts, alanlar=metric, kontroller=flags, soru_adayi_oyuncu=len(questions))
    for f, obj in zip(targets[3:5], [questions,summary]):
        (out/f).write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n',encoding='utf8')
    return summary


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for label in ('pool','evidence','out','game','verified'):
        parser.add_argument('--'+label, type=Path, required=label in ('pool','evidence','out'))
    print(json.dumps(run(**vars(parser.parse_args())), ensure_ascii=False, indent=2))
