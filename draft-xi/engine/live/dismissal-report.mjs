// Match a midfield restart with and without a forced dismissal. No rating changes.
import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { whistle } from './referee.mjs';
import { step } from './play.mjs';
import { HZ } from './physics.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { HAVUZ } from '../../data/havuz-neon.mjs';

const first = Number(process.argv[2] ?? 1), last = Number(process.argv[3] ?? 12);
assert.ok(Number.isSafeInteger(first) && first > 0 && Number.isSafeInteger(last) && last >= first);
const scenarios = ['full', 'LCB', 'LB', 'DM', 'ST', 'GK', 'LB+LCB', 'DM+ST'];
const selected = process.argv.slice(4);
assert.ok(selected.every((slot) => scenarios.includes(slot)));
for (let seed = first; seed <= last; seed++) {
  const offset = Math.floor(((seed - 1) % 12) * HAVUZ.length / 12);
  const [home, away] = fixture([...HAVUZ.slice(offset), ...HAVUZ.slice(0, offset)]);
  for (const side of [0, 1]) for (const slot of (selected.length ? selected : scenarios)) {
    const w = draftWorld({ home, away, seed, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') });
    const victim = w.teams[1 - side].find((p) => p.slot === 'LCM');
    Object.assign(victim, { x: 34, y: 52.5 });
    const slots = slot.split('+');
    for (const position of slots) {
      const offender = w.teams[side].find((p) => p.slot === (position === 'full' ? 'LCB' : position));
      whistle(w, victim, offender, { card: slot === 'full' ? null : 'red' });
    }
    assert.equal(w.teams[side].length, slot === 'full' ? 11 : 11 - slots.length);
    assert.equal(w.teams[side].filter((p) => p.gk).length, 1);
    let own = 0, other = 0, box = 0, wing = 0;
    while (!w.ended && w.tick < duration * HZ) {
      step(w);
      if (w.restart || !w.owner || w.tick % 6) continue;
      if (w.owner.s === side) own++;
      else {
        other++;
        const depth = side ? 105 - w.owner.y : w.owner.y;
        if (depth < 16.5 && Math.abs(w.owner.x - 34) < 20.16) box++;
        if (depth < 35 && (side ? 68 - w.owner.x : w.owner.x) < 20) wing++;
      }
    }
    assert.equal(w.tick, duration * HZ);
    const shots = (s) => w.events.filter((e) => ['shot', 'header'].includes(e.kind) && w.players[e.player].s === s).length;
    const extra = w.events.filter((e) => e.kind === 'red' && e.tick > 0).length;
    console.log([seed, side, slot, ...[side, 1 - side].map((s) => w.score[s]), shots(side), shots(1-side), own, other, box, wing, extra].join(','));
  }
}
