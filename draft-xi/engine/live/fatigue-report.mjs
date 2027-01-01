// Matched midfield restarts. Keep all instructions except pressing identical.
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
for (let seed = first; seed <= last; seed++) {
  const offset = Math.floor(((seed - 1) % 12) * HAVUZ.length / 12);
  const [home, away] = fixture([...HAVUZ.slice(offset), ...HAVUZ.slice(0, offset)]);
  for (const side of [0, 1]) for (const mode of ['normal', 'high', 'ten', 'nine']) {
    const plans = [planTaktik('dengeli'), planTaktik('dengeli')];
    if (mode === 'high') plans[side] = { ...plans[side], press: 'high' };
    const w = draftWorld({ home, away, seed, tacticHome: plans[0], tacticAway: plans[1] });
    const victim = w.teams[1-side].find((p) => p.slot === 'LCM');
    Object.assign(victim, { x: 34, y: 52.5 });
    const dismiss = mode === 'ten' || mode === 'nine';
    for (const slot of (mode === 'nine' ? ['ST', 'DM'] : ['ST'])) {
      whistle(w, victim, w.teams[side].find((p) => p.slot === slot), { card: dismiss ? 'red' : null });
    }
    // Same eight positions in all four runs.
    const group = w.teams[side].filter((p) => !p.gk && !['ST', 'DM'].includes(p.slot));
    assert.equal(group.length, 8);
    let total = 0, samples = 0;
    while (!w.ended && w.tick < HZ * duration) {
      step(w);
      if (w.tick > HZ * duration * 2 / 3 && w.tick % HZ === 0) {
        for (const p of group) if (!p.sentOff) { total += p.fatigue; samples++; }
      }
    }
    assert.equal(w.tick, HZ * duration);
    const work = group.reduce((sum, p) => sum + p.exertion, 0) / group.length;
    console.log([seed, side, mode, work, total / samples, w.events.filter((e) => e.kind === 'red' && e.tick > 0).length].join(','));
  }
}
