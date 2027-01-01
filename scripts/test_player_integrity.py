import json
from player_integrity import MASTER, ARSENAL, clean_player

players = json.loads(MASTER.read_bytes())
by_id = {p['id']: p for p in players}
for p in players:
    copy = p.copy()
    clean_player(copy)
    assert copy == p, p['id']
for pid in ARSENAL:
    assert 'Vorskla Poltava' not in by_id[pid]['clubs'] and 2740 not in by_id[pid]['club_ids']
for pid in (796930,796934,796932,796906):
    assert not str(by_id[pid]['birth_date']).startswith('http')
roles = {}
for path in (MASTER.parents[2] / 'en11/data').glob('players-*.json'):
    if path.name.endswith('.slim.json'):   # the same players, packed for the game (scripts/build_side_slim.py)
        continue
    for p in json.loads(path.read_bytes()):
        assert p['id'] not in roles
        roles[p['id']] = p
for pid in (143337,3849):
    assert roles[pid]['position'] == by_id[pid]['position'] == 'Attack'
assert roles[1043003]['internationalCaps'] == by_id[1043003]['international_caps']
assert by_id[1043003]['international_caps'] != 20 or by_id[1043003]['national_team']
print('ROLES',len(roles),'verified')
