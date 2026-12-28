"""Run after building the full XOX and Career Twin pools. No network access."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'side-games'
XOX = ROOT / 'data/master'
CAREER = ROOT / 'career-twin/data'
XOX_FIELDS = ('id','name','nationality','currentClub','clubs','leagues','recognitionScore')
CAREER_FIELDS = ('id','name','recognition_score','status','height_cm','weight_kg','birth_date',
                 'club_count','trophies','career_goals','career_assists','career_appearances')


def pack(source, fields, check):
    dest = source.with_suffix('.slim.json')
    players = json.loads(source.read_bytes())
    keys = [k for k in fields if any(k in p for p in players)]
    if not check:
        doc = {'keys': keys, 'rows': [[p.get(k) for k in keys] for p in players]}
        dest.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    packed = json.loads(dest.read_bytes())
    assert packed['keys'] == keys and len(packed['rows']) == len(players)
    for player, values in zip(players, packed['rows'], strict=True):
        restored = dict(zip(keys, values, strict=True))
        assert restored == {k: player.get(k) for k in keys}, player['id']
    print('POOL', source.name, len(players), source.stat().st_size, dest.stat().st_size, keys)
    assert dest.stat().st_size < source.stat().st_size


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    check = parser.parse_args().check
    pack(XOX / 'xox-players.json', XOX_FIELDS, check)
    pack(CAREER / 'players.json', CAREER_FIELDS, check)
