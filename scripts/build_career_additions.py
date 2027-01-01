"""Denetimden geçen alanları oyun kimliği ve doğum tarihiyle sabitle."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'side-games/career-twin/data'
# CSV'deki kesik boylar yerine ayrı kontrol edilen ölçümler.
# https://www.sofascore.com/football/player/connor-allan/1145733
# https://en.wikipedia.org/wiki/Connor_Allan
# https://howe.how/football/ALM_season-guide_202526.pdf#page=105
# https://ofsayt.com/oyuncu/oliver-randazzo/0635d573-3e02-486f-9412-539f724d18b5/detay
CHECKED = [(743556, '2004-01-10', 190), (1110867, '2006-11-12', 182)]
MAP = {'Boy_cm': 'height_cm', 'Kilo_kg': 'weight_kg', 'Gol': 'club_all_goals',
       'Sari_Kart': 'club_all_yellow_cards', 'Kirmizi_Kart': 'club_all_red_cards'}


def build(directory):
    data = json.loads((ROOT / 'players.slim.json').read_text(encoding='utf8'))
    dates = {r[data['keys'].index('id')]: r[data['keys'].index('birth_date')] for r in data['rows']}
    result = {}
    for item in json.loads((directory / 'soru_adaylari.json').read_text(encoding='utf8')):
        pid = item['id']
        if pid in result or not dates.get(pid):
            raise ValueError(pid)
        fields = {}
        for source, key in MAP.items():
            if source not in item:
                continue
            v = item[source]
            if type(v) is not int or v < 0 or (source == 'Boy_cm' and not 130 <= v <= 230) or (
                    source == 'Kilo_kg' and not 35 <= v <= 160):
                raise ValueError((pid, source))
            fields[key] = v
        if fields:
            result[pid] = dict(birth_date=dates[pid], **fields)
    for pid, birth, height in CHECKED:
        if dates.get(pid) != birth:
            raise ValueError(pid)
        row = result.setdefault(pid, dict(birth_date=birth))
        if row.setdefault('height_cm', height) != height:
            raise ValueError(pid)
    return result


if __name__ == '__main__':
    records = build(Path(sys.argv[1]))
    (ROOT / 'career-additions.json').write_text(
        json.dumps(records, sort_keys=True, indent=2) + '\n', encoding='utf8')
