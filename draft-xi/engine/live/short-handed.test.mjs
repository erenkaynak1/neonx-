import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './squads.mjs';
import { start } from './play.mjs';
import { shape } from './intent.mjs';
import { whistle } from './referee.mjs';
import { reassign, stretch } from './short-handed.mjs';

const [home, away] = fixture();
function reduced(s, slots) {
  const w = start({ home, away });
  for (const slot of slots) {
    const q = w.teams[s].find((p) => p.slot === slot);
    whistle(w, w.teams[1 - s][6], q, { card: 'red' });
  }
  return w;
}

test('nine players hold two distinct vacancies and still chase a loose pass', () => {
  for (const s of [0, 1]) {
    const w = reduced(s, ['LB', 'LCB']);
    const team = w.teams[s];
    const changed = reassign(team, w.players, s);
    assert.equal(changed.size, 2);
    assert.equal(new Set(changed.values()).size, 2);
    w.side = s;
    w.owner = team.find((p) => p.slot === 'ST');
    Object.assign(w.ball, { x: 34, y: 52.5 });
    const goals = shape(w, s);
    for (const [p] of changed) assert.equal(goals[p.i].job, 'balance');
    w.owner = null;
    w.receiver = [...changed.keys()][0];
    assert.equal(shape(w, s)[w.receiver.i].job, 'race');
    assert.equal(w.active.length, 20);
  }
});

test('a dismissed striker does not pull back another player, a stand-in keeper vacates a slot', () => {
  const w = reduced(0, ['ST']);
  assert.equal(reassign(w.teams[0], w.players, 0).size, 0);
  const v = reduced(1, ['GK']);
  const keeper = v.teams[1].find((p) => p.gk);
  const shifts = reassign(v.teams[1], v.players, 1);
  assert.ok(!shifts.has(keeper));
  assert.deepEqual([...shifts.values()], [keeper.def]);
});

test('a numerical advantage requires a visible open flank and cannot override a run', () => {
  const w = reduced(1, ['LB']);
  const p = w.teams[0][8];
  Object.assign(p, { x: 12, y: 60 });
  w.tick = 60;
  const target = (job = 'support') => {
    const goals = w.teams[0].map(() => ({ job, x: 18, y: 61 }));
    stretch(w, 0, goals, 65);
    return goals[p.i];
  };
  assert.equal(target().job, 'support');
  for (const q of w.teams[1].slice(1, 3)) p.memory[q.id] = { ...q, x: 35, y: 60, tick: 60 };
  assert.equal(target().job, 'wideOutlet');
  assert.equal(target().y, 65);
  assert.equal(target('run').job, 'run');
  p.memory[w.teams[1][1].id].x = 6;
  assert.equal(target().job, 'support');
});

test('a reduced block waits deeper but still closes a nearby carrier', () => {
  for (const s of [0, 1]) {
    const hunt = (slots, d, near = false) => {
      const w = reduced(s, slots);
      const y = (depth) => s ? 105 - depth : depth;
      w.side = 1 - s;
      w.owner = w.teams[w.side][6];
      Object.assign(w.owner, { x: 34, y: y(d) });
      Object.assign(w.ball, { x: 34, y: y(d), vx: 0, vy: 0 });
      for (const p of w.teams[s]) p.y = y(23);
      if (near) Object.assign(w.teams[s].find((p) => p.role === 'CM'), { x: 34, y: y(d - 1) });
      return shape(w, s).some((g) => g.job === 'press');
    };
    assert.ok(hunt([], 63));
    assert.ok(!hunt(['ST'], 63));
    assert.ok(hunt(['ST'], 57));
    assert.ok(!hunt(['ST', 'DM'], 57));
    assert.ok(hunt(['ST', 'DM'], 57, true));
  }
});
