import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATIONS } from '../formations.mjs';
import { fixture } from './squads.mjs';
import { draftWorld } from './draft.mjs';
import { HZ, dist } from './physics.mjs';
import { step } from './play.mjs';

test('each formation starts set for the opening whistle without spending time on a walk back', () => {
  const teams = fixture();
  for (const [formation, slots] of Object.entries(FORMATIONS)) {
    const [home, away] = teams.map(team => {
      const squad = Object.values(team.players);
      return { formation, players: Object.fromEntries(slots.map(([key], i) => [key, squad[i]])) };
    });
    const w = draftWorld({ home, away });
    const { taker } = w.restart;
    assert.equal(w.tick, 0);
    assert.equal(w.ball.x, 34);
    assert.equal(w.ball.y, 52.5);
    assert.equal(dist(w.ball, taker), 0);
    for (const p of w.active) {
      assert.ok(p.s ? p.y >= 52.5 : p.y <= 52.5, formation);
      if (p.s) assert.ok(dist(p, w.ball) >= 9.15, formation);
      for (const q of w.active) if (p !== q) assert.ok(dist(p, q) >= 0.8, formation + ' ' + p.id + '/' + q.id);
    }
    while (w.restart && w.tick < 2 * HZ) step(w);
    assert.equal(w.tick, 1.25 * HZ, formation);
    assert.equal(w.events.at(-1).restart, 'kickoff');
  }
});
