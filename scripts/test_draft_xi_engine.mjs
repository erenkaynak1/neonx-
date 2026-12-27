// Fast CI checks for the Draft XI v2 prototype engine (design doc 10.1): determinism, event log contract, sanity bounds.
import assert from 'node:assert/strict';
import { resolvePenalty, simulateMatch, ENGINE_VERSION, CHEM_BOOST } from '../draft-xi/engine/match.mjs';
import { KIMYA_BINDE } from '../draft-xi/ui/ortak.mjs';
import { SQUADS, BY_ID, PLAYERS } from '../draft-xi/engine/sample-players.mjs';
import { prob, combineTactics, bForBase, makeRng } from '../draft-xi/engine/core.mjs';

const squad = k => ({ name: SQUADS[k].name, formation: SQUADS[k].formation, players: Object.fromEntries(Object.entries(SQUADS[k].slots).map(([s, id]) => [s, BY_ID[id]])) });

// the draft screens show the chemistry boost the engine applies
assert.equal(KIMYA_BINDE, CHEM_BOOST, 'ortak.mjs KIMYA_BINDE = engine CHEM_BOOST');

// maths core
assert.equal(prob(800, 800, 85, 0), 5000, 'equal skill, no difficulty = 50 %');
assert.ok(prob(900, 800, 85, 0) >= 6900 && prob(900, 800, 85, 0) <= 7100, '10 points with k=0.085 ≈ 70 % (14.1)');
assert.ok(prob(800, 800, 85, 1000) < 5000, 'difficulty B lowers success (formula sign fix, 4.3)');
assert.equal(combineTactics([15, 15]), 22.5, 'two effects: 15 + 7.5 (14.4)');
assert.equal(combineTactics([15, 15, 15, 15]), 25, 'combined effect capped at 25');
assert.equal(combineTactics([15, -15]), 0, 'opposite effects cancel');
assert.ok(Math.abs(prob(500, 500, 54, bForBase(8500)) - 8500) <= 30, 'reference point: 50-rated short pass ≈ 85 %');
const r1 = makeRng(5), r2 = makeRng(5); for (let i = 0; i < 50; i++) assert.equal(r1.roll(), r2.roll(), 'seeded RNG repeats');

// data contract
for (const p of PLAYERS) {
  for (const k of ['fin', 'lon', 'hed', 'posn', 'dri', 'ft', 'sp', 'lp', 'cro', 'vis', 'tac', 'mar', 'pac', 'str']) assert.ok(p.attrs[k] >= 1 && p.attrs[k] <= 99, `${p.id}.${k} in 1–99`);
  if (p.positions.includes('GK')) for (const k of ['ref', 'gpos', 'ghd', 'one']) assert.ok(p.attrs[k] >= 1 && p.attrs[k] <= 99, `${p.id}.${k}`);
  assert.ok(p.weakFoot >= 1 && p.weakFoot <= 5 && p.height > 150, `${p.id} foot/height`);
}

// determinism and event log
const a = simulateMatch({ home: squad('A'), away: squad('B'), seed: 11 });
const b = simulateMatch({ home: squad('A'), away: squad('B'), seed: 11 });
const c = simulateMatch({ home: squad('A'), away: squad('B'), seed: 12 });
assert.equal(a.digest, b.digest, 'same seed → same event log (13.3)');
assert.notEqual(a.digest, c.digest, 'different seed → different match');
assert.equal(a.engine, ENGINE_VERSION);
assert.ok(a.events.length > 300, 'event log is the engine output');
for (const e of a.events) assert.ok(typeof e.type === 'string' && Number.isInteger(e.t), 'event has type and integer time');
// The event actor stays in `p`; action success odds must not overwrite the player id.
const probabilityEvents = a.events.filter((e) => Object.hasOwn(e, 'probability'));
assert.ok(probabilityEvents.length > 0, 'action probabilities are preserved in the event log');
for (const e of probabilityEvents) {
  assert.ok(Number.isInteger(e.probability) && e.probability >= 0 && e.probability <= 10000, `${e.type} probability is in 0–10000`);
  assert.ok(PLAYERS.some((p) => p.id === e.p), `${e.type} keeps its actor id in p`);
}
assert.equal(a.events.filter(e => e.type === 'goal').length, a.score[0] + a.score[1], 'goals in the log match the score');

// Carry / defensive-reaction diagnostic: compare pressing levels without changing gameplay rules.
{
  const N_PER_PRESS = 8;
  const pairs = [['A', 'B'], ['C', 'D'], ['A', 'C'], ['B', 'D']];
  for (const press of ['low', 'mid', 'high']) {
    let maxCarryStreak = 0, longStreaks = 0, carryEvents = 0;
    let farCarryEvents = 0, nearCarryEvents = 0, nearestSum = 0;
    let presses = 0, pressWins = 0;
    for (let n = 0; n < N_PER_PRESS; n++) {
      const [h, a] = pairs[n % pairs.length];
      const tactic = { press };
      const r = simulateMatch({ home: squad(h), away: squad(a), seed: 6100 + n, tacticHome: tactic, tacticAway: tactic, frames: true });
      presses += r.stats[0].presses + r.stats[1].presses;
      pressWins += r.stats[0].pressWins + r.stats[1].pressWins;
      let streak = 0, streakSide = null;
      for (let k = 0; k < r.events.length; k++) {
        const e = r.events[k];
        if (e.type !== 'carry') { if (streak >= 3) longStreaks++; maxCarryStreak = Math.max(maxCarryStreak, streak); streak = 0; streakSide = null; continue; }
        streak = e.team === streakSide ? streak + 1 : 1;
        streakSide = e.team;
        const side = e.team, actor = r.teams[side].lineup.findIndex(p => p.id === e.p);
        const frame = r.frames[k];
        if (actor < 0 || !frame) continue;
        const holder = frame.p[side][actor];
        if (!holder) continue;
        let nearest = Infinity;
        r.teams[1 - side].lineup.forEach((p, i) => {
          const q = frame.p[1 - side][i];
          if (!q || p.mevki === 'GK') return;
          nearest = Math.min(nearest, Math.hypot(q[0] - holder[0], q[1] - holder[1]) / 10);
        });
        if (!Number.isFinite(nearest)) continue;
        carryEvents++; nearestSum += nearest;
        if (nearest > 5) farCarryEvents++;
        if (nearest <= 2.5) nearCarryEvents++;
      }
      if (streak >= 3) longStreaks++;
      maxCarryStreak = Math.max(maxCarryStreak, streak);
    }
    console.log(`carry diagnostic · press ${press} · ${N_PER_PRESS} matches · max consecutive carries ${maxCarryStreak} · streaks ≥3 ${longStreaks} · nearest defender avg ${(nearestSum / Math.max(1, carryEvents)).toFixed(1)}m · >5m ${(100 * farCarryEvents / Math.max(1, carryEvents)).toFixed(0)}% · ≤2.5m ${(100 * nearCarryEvents / Math.max(1, carryEvents)).toFixed(0)}% · press wins ${pressWins}/${presses}`);
  }
}

// match ratings (16.14) and formations (15)
import('../draft-xi/engine/formations.mjs').then(({ FORMATIONS }) => {
  assert.equal(Object.keys(FORMATIONS).length, 17, 'all 17 formation templates (section 15)');
  for (const [name, slots] of Object.entries(FORMATIONS)) { assert.equal(slots.length, 11, name); assert.equal(new Set(slots.map(x => x[0])).size, 11, name + ' unique slot ids'); }
});
assert.equal(a.ratings.length, 2); for (const team of a.ratings) for (const r of team) assert.ok(r.rating >= 3 && r.rating <= 10, 'rating in 3.0–10.0');
assert.ok(a.motm && a.motm.id, 'man of the match chosen');

// broad sanity over a small batch (the full lab is scripts/draft_xi_lab.mjs)
let goals = 0, shots = 0; const N = 24; const pairs = [['A', 'B'], ['C', 'D'], ['A', 'C'], ['B', 'D']];
for (let i = 0; i < N; i++) { const [h, w] = pairs[i % 4]; const r = simulateMatch({ home: squad(h), away: squad(w), seed: 300 + i, log: false }); goals += r.score[0] + r.score[1]; shots += r.stats[0].shots + r.stats[1].shots; }
assert.ok(goals / N > 1 && goals / N < 7, `goals per match in a broad band: ${(goals / N).toFixed(2)}`);
assert.ok(shots / N > 10 && shots / N < 45, `shots per match in a broad band: ${(shots / N).toFixed(1)}`);
// Tactics v0.3: creativity and attack direction have measurable, sensible effects.
{
  const avg = (tactic, f, n = 120) => { let x = 0; for (let i = 0; i < n; i++) x += f(simulateMatch({ home: squad('A'), away: squad('B'), seed: 3000 + i, tacticHome: tactic, log: false }).stats[0]); return x / n; };
  const thr = (s) => s.throughs + s.dribbles;
  assert.ok(avg({ creativity: 'high' }, thr) > avg({ creativity: 'balanced' }, thr) * 1.15, 'free play: more through balls / dribbles');
  assert.ok(avg({ creativity: 'low' }, thr) < avg({ creativity: 'balanced' }, thr) * 0.9, 'disciplined: fewer risky actions');
  const acc = (s) => s.passesOk / s.passes;
  assert.ok(avg({ creativity: 'low' }, acc) > avg({ creativity: 'high' }, acc), 'disciplined passes are safer');
  const wide = (s) => s.rightCorridorAttacks + s.leftCorridorAttacks;
  // share of passes that go into the flank lanes (0.5: a wings plan crosses sooner, so it plays fewer passes in all —
  // the direction shows in where its passes go, not in their total)
  const wideShare = (s) => wide(s) / Math.max(1, s.passes);
  assert.ok(avg({ direction: 'wings' }, wideShare) > avg({}, wideShare) * 1.1, 'wings: more attacks down both flanks');
  assert.ok(avg({ direction: 'centre' }, wide) !== avg({}, wide), 'centre differs from balanced');
}
console.log(`draft xi engine ok · v${ENGINE_VERSION} · ${(goals / N).toFixed(2)} goals, ${(shots / N).toFixed(1)} shots per match`);

// Eşit beceride tüm çekiliş uzayı, rastgele örnekleme yok.
{
  const a = { fin: 78, ref: 78, one: 78 };
  const n = { goal: 0, parry: 0, hold: 0, post: 0, miss: 0 };
  for (let roll = 0; roll < 10000; roll++) {
    const { result, pG } = resolvePenalty(a, a, roll);
    assert.equal(result === 'goal', roll < pG);
    n[result]++;
  }
  assert.ok(n.goal >= 7500 && n.goal <= 7700);
  assert.ok(n.post + n.miss >= 500 && n.post + n.miss <= 600);
  assert.ok(Object.values(n).every(v => v > 0));
}
