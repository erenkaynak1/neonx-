// Draft XI match screen, game-state layer (draft-xi/ui/mac/durum.mjs): live stats counted from the event log match the
// engine's own totals, every goal is in the highlight reel, and the reel fits a 2–4 minute watch.
import assert from 'node:assert/strict';
import { simulateMatch } from '../draft-xi/engine/match.mjs';
import { SQUADS, BY_ID } from '../draft-xi/engine/sample-players.mjs';
import { buildState, createStats, highlights } from '../draft-xi/ui/mac/durum.mjs';
import { maçAnalizi } from '../draft-xi/ui/analiz.mjs';
import { PLANLAR, planTaktik } from '../draft-xi/ui/ortak.mjs';
import { discipline, decideIndividually } from '../draft-xi/ui/mac/taktik.mjs';
import { gateStatus } from '../draft-xi/ui/mac/yonetmen.mjs';

// Director gates: an action may proceed only after its physical condition is met.
// Expired gates must fail closed instead of inventing a touch/pass/shot.
{
  let checks = 0;
  const gate = { until: 3, cond: () => { checks++; return false; } };
  assert.equal(gateStatus(gate, 2.9), 'waiting', 'gate waits before its deadline');
  assert.equal(gateStatus(gate, 3), 'waiting', 'gate remains open at the exact deadline');
  assert.equal(gateStatus(gate, 3.01), 'timeout', 'gate expires after its deadline');
  assert.equal(checks, 3, 'gate condition is evaluated once per step');
  assert.equal(gateStatus({ until: 0, cond: () => true }, 10), 'ready', 'physical contact wins over an expired deadline');
}
const squad = (k) => ({ name: SQUADS[k].name, formation: SQUADS[k].formation, players: Object.fromEntries(Object.entries(SQUADS[k].slots).map(([s, id]) => [s, BY_ID[id]])) });
const pairs = [['A', 'B'], ['C', 'D'], ['A', 'D'], ['B', 'C']];
let throwRestarts = 0;
let reelSecs = 0;
const cornerFrom = {}; let shotsN = 0, blocksN = 0;
for (let seed = 1; seed <= 24; seed++) {
  const [h, w] = pairs[seed % 4];
  const r = simulateMatch({ home: squad(h), away: squad(w), seed, frames: true });
  const S = buildState(r);
  assert.equal(S.F.length, S.E.length, 'one frame per event');
  // engine 0.5.2: whoever wins the ball is where the ball is (he used to stay at his spot, up to 30 m away, and the
  // screen showed him running 30 m with it before his next action)
  S.E.forEach((e, k) => {
    if (e.type === 'possession' && e.how === 'throw') {
      throwRestarts++;
      assert.equal(S.E[k - 1]?.type, 'pass_bad', `seed ${seed} event ${k}: throw-in follows the failed pass that went out`);
      const x = S.F[k].b.x;
      assert.ok(x < 2 || x > 98, `seed ${seed} event ${k}: throw-in restart is on the touchline (x=${x.toFixed(1)})`);
    }
    if (e.type !== 'possession' || e.how === 'kickoff') return;
    const s = S.lineup[0].some((p) => p.id === e.p) ? 0 : 1, i = S.lineup[s].findIndex((p) => p.id === e.p), q = S.F[k].p[s][i];
    if (q) assert.ok(Math.hypot((q.x - S.F[k].b.x) * 0.68, (q.y - S.F[k].b.y) * 1.05) < 1, `seed ${seed} event ${k}: the man who wins the ball is at it`);
  });
  const st = createStats(S); st.add(S.E.length - 1);
  S.E.forEach((e, k) => { if (e.type === 'shot') shotsN++; if (e.type === 'block') blocksN++; if (e.type === 'corner' || e.type === 'corner_short') { const c = S.E[k - 1].type === 'clear' && S.E[k - 2]?.type === 'cross_bad' ? 'cross' : S.E[k - 1].type; cornerFrom[c] = (cornerFrom[c] || 0) + 1; } });
  for (const s of [0, 1]) for (const k of ['goals', 'shots', 'onTarget', 'passes', 'passesOk', 'corners', 'fouls', 'offsides'])
    assert.equal(st.T[s][k], r.stats[s][k], `seed ${seed} side ${s} ${k}: screen ${st.T[s][k]} vs engine ${r.stats[s][k]}`);
  const H = highlights(S, { budget: 560 });
  S.E.forEach((e, k) => { if (e.type === 'goal') assert.ok(H.some((x) => x.a <= k && k <= x.b), `seed ${seed}: goal at event ${k} is in the reel`); });
  for (let i = 1; i < H.length; i++) assert.ok(H[i].a > H[i - 1].b, 'highlights in order, no overlap');
  reelSecs += H.reduce((t, x) => t + 4 + (x.b - x.a + 1) * 2.2, 0);
}
// a club against itself: the away copies carry their own ids (ui/mac.mjs), so stats split correctly between the sides
{
  const twin = (sq) => ({ ...sq, name: sq.name + ' (2)', players: Object.fromEntries(Object.entries(sq.players).map(([s, p]) => [s, { ...p, id: p.id + '~2' }])) });
  const r = simulateMatch({ home: squad('A'), away: twin(squad('A')), seed: 77, frames: true });
  const S = buildState(r); const st = createStats(S); st.add(S.E.length - 1);
  for (const s of [0, 1]) for (const k of ['goals', 'shots', 'onTarget', 'passes', 'corners', 'fouls']) assert.equal(st.T[s][k], r.stats[s][k], `mirror match side ${s} ${k}`);
  const pos = st.T[0].possession / (st.T[0].possession + st.T[1].possession);
  assert.ok(pos > 0.3 && pos < 0.7, 'mirror match: possession split ' + pos.toFixed(2));
}
// post-match analysis: sentences come from this match's numbers (no NaN / undefined), most sides get some
{
  let items = 0, sides = 0;
  for (let i = 0; i < 24; i++) {
    const r = simulateMatch({ home: squad('A'), away: squad('B'), seed: 400 + i, tacticHome: planTaktik(PLANLAR[i % 6][0]), tacticAway: planTaktik(PLANLAR[(i * 5 + 1) % 6][0]) });
    const an = maçAnalizi(r, ['Ev', 'Dep']);
    const text = an.baslik + an.taraf.flat().map((x) => x.metin).join(' ');
    assert.ok(!/NaN|undefined|null/.test(text), 'analysis text is clean: ' + text);
    an.taraf.forEach((t) => { sides++; items += t.length; assert.ok(t.length <= 5); });
  }
  assert.ok(items / sides >= 2, 'analysis: at least two points per side on average');
}
// line discipline on the 2D pitch: an attacker never waits beyond the offside line, the back line stays goal-side of
// the deepest forward (home attacks +y; away keeper on its line, its centre-backs at y 80)
{
  const mk = (x, y) => ({ x, y, tx: x, ty: y, mode: 'jog' });
  const W = {
    lineup: [[{ mevki: 'GK' }, { mevki: 'ST' }, { mevki: 'LW' }], [{ mevki: 'GK' }, { mevki: 'CB' }, { mevki: 'CB' }]],
    bodies: [[mk(50, 5), mk(50, 70), mk(20, 60)], [mk(50, 99), mk(40, 80), mk(60, 80)]],
    ball: { x: 50, y: 50, state: 'held' },
  };
  W.bodies[0][1].ty = 92; W.bodies[0][2].ty = 85;               // both told to wait in behind
  discipline(W, { poss: 0 }, new Set());
  assert.ok(W.bodies[0][1].ty < 80 && W.bodies[0][2].ty < 80, `attackers held onside: ${W.bodies[0][1].ty.toFixed(1)}, ${W.bodies[0][2].ty.toFixed(1)}`);
  const W2 = { ...W, bodies: [[mk(50, 5), mk(45, 88), mk(20, 60)], [mk(50, 99), { ...mk(40, 80), ty: 76 }, mk(60, 80)]] };
  discipline(W2, { poss: 0 }, new Set(['0:1']));                // the striker is running onto a ball (busy)
  assert.ok(W2.bodies[1][1].ty > 88 && W2.bodies[1][2].ty > 88, `back line drops goal-side of the deepest forward: ${W2.bodies[1][1].ty.toFixed(1)}`);
  discipline(W2, { poss: 0, trap: { side: 1 } }, new Set(['0:1']));
}
// corners come from blocked shots, keeper saves and headed clearances too (not only a defender kicking a bad cross out),
// and a share of shots is blocked
{
  const n = Object.values(cornerFrom).reduce((a, b) => a + b, 0);
  assert.ok((cornerFrom.cross || 0) / n < 0.75, `corners: not mostly cleared bad crosses (${JSON.stringify(cornerFrom)})`);
  assert.ok((cornerFrom.save || 0) + (cornerFrom.block || 0) > 0 && (cornerFrom.clear || 0) > 0, `corners off saves / blocks and headed clearances: ${JSON.stringify(cornerFrom)}`);
  assert.ok(blocksN / shotsN > 0.06 && blocksN / shotsN < 0.35, `blocked shots ${(100 * blocksN / shotsN).toFixed(0)} %`);
}
// each player decides for himself: a centre-back near his goal goes goal-side of the striker he picks up (not his
// zone point), a striker does not choose a spot beyond the offside line (home attacks +y, away defends y = 100)
{
  const mk = (x, y) => ({ x, y, vx: 0, vy: 0, tx: x, ty: y, top: 8 });
  const W = {
    lineup: [[{ mevki: 'GK' }, { mevki: 'ST' }, { mevki: 'CM' }], [{ mevki: 'GK' }, { mevki: 'CB' }, { mevki: 'CB' }]],
    attrs: [[{}, { posn: 80 }, { vis: 80 }], [{}, { mar: 80, tac: 70, posn: 70 }, { mar: 60 }]],
    bodies: [[mk(50, 5), mk(52, 82), mk(48, 62)], [mk(50, 99), mk(38, 80), mk(64, 84)]],
    ball: { x: 48, y: 62, state: 'held' }, time: 10,
  };
  const P = { poss: 0, holder: [0, 2] };
  const def = [{ x: 50, y: 99 }, { x: 38, y: 80 }, { x: 64, y: 84 }];
  decideIndividually(W, P, 1, def, W.ball);
  const m = (a, b) => Math.hypot((a.x - b.x) * 0.68, (a.y - b.y) * 1.05);
  const near = Math.min(m(def[1], W.bodies[0][1]), m(def[2], W.bodies[0][1]));
  assert.ok(near < 4, `a centre-back picks up the striker in the box (${near.toFixed(1)} m)`);
  const gs = [def[1], def[2]].sort((a, b) => m(a, W.bodies[0][1]) - m(b, W.bodies[0][1]))[0];
  assert.ok(gs.y > W.bodies[0][1].y, 'goal-side of him (nearer his own goal)');
  const att = [{ x: 50, y: 5 }, { x: 52, y: 82 }, { x: 48, y: 62 }];
  decideIndividually(W, P, 0, att, W.ball);
  assert.ok(att[1].y < 84, `the striker stays onside (${att[1].y.toFixed(1)})`);
}
assert.ok(throwRestarts > 0, '24-match visual sample includes touchline restarts');
const avg = reelSecs / 24;
assert.ok(avg > 250 && avg < 800, `reel length in budget: ${avg.toFixed(0)}`);
console.log(`draft xi match screen state ok · stats = engine in 24 matches · reel ≈ ${avg.toFixed(0)} match-seconds`);
