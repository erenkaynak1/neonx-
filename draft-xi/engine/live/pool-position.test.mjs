import test from 'node:test';
import assert from 'node:assert/strict';
import { HAVUZ, KEYS, GK_KEYS } from '../../data/havuz-neon.mjs';
import { uygun } from '../../ui/ortak.mjs';
import { roleFit, fit, runDelay } from './chemistry.mjs';
import { draftWorld } from './draft.mjs';
import { fixture } from './squads.mjs';

test('all real position values affect tactical familiarity without altering eligibility or abilities', () => {
  let known = 0, fallback = 0, poorlyFitting = 0;
  for (const p of HAVUZ) {
    for (const [role, score] of Object.entries(p.positionRatings)) {
      assert.ok(Number.isInteger(score) && score >= 1 && score <= 99, p.id);
      assert.equal(roleFit(p, role), Math.max(.45, score / 99), p.id + '.' + role);
      if (uygun(p, role) && score < 50) poorlyFitting++;
      known++;
    }
    if (!Object.keys(p.positionRatings).length) {
      fallback++;
      assert.equal(roleFit(p, p.positions[0]), 1);
    }
    for (const k of [...KEYS, ...(p.positions.includes('GK') ? GK_KEYS : [])]) {
      assert.ok(Number.isInteger(p.attrs[k]) && p.attrs[k] >= 1 && p.attrs[k] <= 99, p.id + '.' + k);
      if (p.sourceStatus === 'neon27') assert.equal(p.attrs[k], p.sourceAttrs[k]);
    }
  }
  assert.ok(known > 0 && fallback > 0 && poorlyFitting > 0);
});
test('a supplied weak adjacent-role score matters in the real live world, even when draft selection permits it', () => {
  const player = HAVUZ.find(p => p.positionRatings?.CM <= 44 && uygun(p, 'CM'));
  assert.ok(player);
  const [home, away] = fixture(HAVUZ.filter(p => p.id !== player.id));
  home.players.LCM = player;
  const world = draftWorld({ home, away });
  const p = world.teams[0].find(p => p.slot === 'LCM');
  assert.deepEqual(p.a, player.attrs);
  assert.notEqual(p.a, player.attrs);
  assert.equal(fit(p), .45);
  assert.ok(runDelay(p, null, 'thirdMan') > runDelay({ ...p, fit: 1 }, null, 'thirdMan'));
});
test('missing, null or invalid position scores retain legacy role familiarity', () => {
  for (const v of [undefined, null, 0, 100, NaN]) {
    assert.equal(roleFit({ positions: ['LB'], positionRatings: { LWB: v } }, 'LWB'), .85);
  }
});
