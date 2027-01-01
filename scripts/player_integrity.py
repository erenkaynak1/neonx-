"""Offline corrections shared by the first import and the final enrichment."""
import json
from datetime import date
from pathlib import Path

MASTER = Path(__file__).resolve().parents[1] / 'side-games/data/master/transfermarkt-players.json'
# The 2018 Europa League fixture linked four Arsenal players to the opponent.
ARSENAL = {433177, 340329, 392765, 340324}


def clean_player(p):
    pid = p.get('id')
    if pid in (143337, 3849):
        p.update(position='Attack', sub_position='Centre-Forward')
    # Opta, senior Türkiye row, 2026-12-27. Never overwrite a later verified tally.
    # https://theanalyst.com/players/5811/yasin-ozcan/national/career
    if pid == 1043003 and p.get('international_caps') == 20 and not p.get('national_team'):
        p.update(international_caps=0, international_goals=0)
    if pid in ARSENAL:
        for key, bad in [('clubs', 'Vorskla Poltava'), ('club_ids', 2740)]:
            if bad in (p.get(key) or []):
                p[key] = [v for v in p[key] if v != bad]
        # Distinct senior clubs are counted independently by the infobox builder.
    if p.get('birth_date') is not None:
        try:
            p['birth_date'] = date.fromisoformat(str(p['birth_date'])).isoformat()
        except ValueError:
            p['birth_date'] = None


def known_for_something_else():
    """Ids of people who played some club football but are famous for other work (Viktor Orbán, Julio Iglesias): their
    recognition comes from Wikipedia articles, so they came first in the lists of players everybody is expected to know."""
    listed = json.loads((MASTER.parent / 'veri-duzeltmeleri.json').read_text(encoding='utf8'))['futbolcu_olarak_taninmayan']
    return {p['id'] for p in listed['kisiler']}


if __name__ == '__main__':
    players = json.loads(MASTER.read_text(encoding='utf8'))
    changed = []
    for player in players:
        before = player.copy()
        clean_player(player)
        if before != player:
            changed.append(player['id'])
    print('Düzeltilen kayıtlar', len(changed), changed[:15])
    MASTER.write_text(json.dumps(players, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
