"""Run after building the full XOX, Career Twin, EN 11 and Higher or Lower pools. No network access.

Slim files hold {"keys": [...], "rows": [[...], ...]}: field names once, and a few hundred players per text line, so
side-games/player-pool-v1.js can read them line by line while they download (it is still one valid JSON document).
Career Twin, EN 11 and Higher or Lower rows already carry the shared full-career numbers (career-v1), by the same rules as
side-games/shared-career-v1.js, so a game no longer downloads 2.2 MB in 15 requests to merge them on the phone.
scripts/test_side_slim.mjs compares every player with that runtime code.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'side-games'
XOX = ROOT / 'data/master'
CAREER = ROOT / 'career-twin/data'
EN11 = ROOT / 'en11/data'
HIGHER = ROOT / 'higher-lower/data'
EN11_FILES = ('players-goalkeeper.json', 'players-defender.json', 'players-midfield.json', 'players-attack.json')
XOX_FIELDS = ('id','name','nationality','currentClub','clubs','leagues','recognitionScore')
CAREER_FIELDS = ('id','name','recognition_score','status','height_cm','weight_kg','birth_date',
                 'club_count','trophies','career_goals','career_assists','career_appearances')
EN11_FIELDS = ('id','name','nation','subPosition','birthDate','recognition','heightCm','clubCount','internationalCaps',
               'internationalGoals','superLigApps','worldCups','careerAppearances','careerGoals','careerAssists',
               'yellowCards','redCards','sourceSlug')
HIGHER_FIELDS = ('id','n','nat','pos','club','st','b','r','caps','ig','yc','rc','g','a','ap','h','cl','sl','wc')
# shared-career-v1.js `mappings`: birth date field, then the fields for career-v1 columns 2-8
MAPPINGS = {
    'twin': ('birth_date', ('career_appearances','career_goals','career_assists',None,None,'height_cm','weight_kg')),
    'en11': ('birthDate', ('careerAppearances','careerGoals','careerAssists','yellowCards','redCards','heightCm',None)),
    'higher': ('b', ('ap','g','a','yc','rc','h',None)),
}
LINE = 400   # players per text line


def text(keys, rows):
    j = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    lines = [','.join(j(r) for r in rows[i:i + LINE]) for i in range(0, len(rows), LINE)]
    return '{"keys":' + j(keys) + ',"rows":[\n' + ',\n'.join(lines) + '\n]}\n'


def pack(source, fields, check, players=None):
    dest = source.with_suffix('.slim.json')
    players = players if players is not None else json.loads(source.read_bytes())
    keys = [k for k in fields if any(k in p for p in players)]
    doc = text(keys, [[p.get(k) for k in keys] for p in players])
    if not check:
        dest.write_text(doc, encoding='utf8')
    assert dest.read_text(encoding='utf8') == doc, f'{dest.name} eski: python scripts/build_side_slim.py'
    packed = json.loads(doc)
    for player, values in zip(players, packed['rows'], strict=True):
        assert dict(zip(keys, values, strict=True)) == {k: player.get(k) for k in keys}, player['id']
    print('POOL', source.name, len(players), source.stat().st_size, dest.stat().st_size, keys)
    assert dest.stat().st_size < source.stat().st_size


def career_records():
    records = {}
    for part in json.loads((XOX / 'career-v1/manifest.json').read_bytes())['parts']:
        records.update((r[0], r) for r in json.loads((XOX / 'career-v1' / part).read_bytes()))
    return records


def full_career(players, game, records):
    """shared-career-v1.js apply(): the old five counts cover fewer matches, so they are always replaced; a full total
    below the old one is incomplete and is left out (with matches missing, all five are)."""
    birth, fields = MAPPINGS[game]
    number = lambda v: v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0
    out = []
    for p in players:
        q, row = dict(p), records.get(p['id'])
        same = row is not None and p.get(birth) == row[1]
        partial = same and row[2] is not None and number(p.get(fields[0])) > row[2]
        for i, k in enumerate(fields):
            if not k:
                continue
            low = i < 5 and (partial or (same and row[i + 2] is not None and number(p.get(k)) > row[i + 2]))
            if i < 5:
                q.pop(k, None)
            if same and row[i + 2] is not None and not low:
                q[k] = row[i + 2]
        out.append(q)
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    check = parser.parse_args().check
    pack(XOX / 'xox-players.json', XOX_FIELDS, check)
    records = career_records()
    for game, source, fields in [('twin', CAREER / 'players.json', CAREER_FIELDS), ('higher', HIGHER / 'players.json', HIGHER_FIELDS),
                                 *(('en11', EN11 / name, EN11_FIELDS) for name in EN11_FILES)]:
        pack(source, fields, check, full_career(json.loads(source.read_bytes()), game, records))
