// Draft XI party tournament: the shared-room rules (draft/ui/oda-ortak.mjs) without a network. A 5-player party:
// bots fill to 8, picks are validated in order, a formation change re-places the team, every round is played from
// the room's set-ups, and two phones (different local numbering) see the same tournament.
import assert from 'node:assert/strict';
import { HAVUZ, HAVUZ_BY_ID } from '../draft-xi/data/havuz-neon.mjs';
import { FORMATIONS } from '../draft-xi/engine/formations.mjs';
import { uygun, planTaktik } from '../draft-xi/ui/ortak.mjs';
import { golKralligi } from '../draft-xi/ui/turnuva-ortak.mjs';
import { metaKur, logDizi, secimSay, sirada, draftBitti, takimlar, secimGecerli, dizilisGecerli, turnuvaDurumu, macOyna, eksikTaktik, sirala, yerel } from '../draft-xi/ui/oda-ortak.mjs';

const humans = ['u1', 'u2', 'u3', 'u4', 'u5'].map((uid, i) => ({ uid, name: `Oyuncu${i + 1}` }));
const meta = metaKur(humans, 4242, 'u1');
assert.equal(meta.size, 8, '5 players → 8 teams');
assert.equal(meta.teams.filter((t) => t.bot).length, 3, 'three bots fill the bracket');
assert.deepEqual([...meta.order].sort(), [0, 1, 2, 3, 4, 5, 6, 7], 'the draw covers every team');
assert.equal(metaKur(humans.slice(0, 3), 1, 'u1').size, 4, '3 players → 4 teams');
assert.deepEqual(metaKur(humans, 4242, 'u1'), meta, 'same seed, same set-up');

// the draft, pick by pick: first free fitting player for the team on the clock
const log = [];
const pickFor = (t) => {
  const tm = takimlar(meta, log)[t], taken = new Set(logDizi(log).filter((e) => e.k === 'p').map((e) => e.id));
  for (const p of HAVUZ) {
    if (taken.has(p.id)) continue;
    const yer = FORMATIONS[tm.formation].find(([s, , m]) => !tm.slots[s] && uygun(p, m));
    if (yer) return { k: 'p', n: secimSay(log), t, id: p.id, slot: yer[0] };
  }
  throw new Error('no pick');
};
let formChanged = false;
while (!draftBitti(meta, log)) {
  const t = sirada(meta, secimSay(log)), ev = pickFor(t);
  // wrong turn, wrong number and a taken player are refused
  assert.equal(secimGecerli(meta, log, { ...ev, t: (t + 1) % meta.size }), false, 'off-turn pick refused');
  assert.equal(secimGecerli(meta, log, { ...ev, n: ev.n + 1 }), false, 'stale pick number refused');
  if (log.length) { const prev = logDizi(log).filter((e) => e.k === 'p').pop(); assert.equal(secimGecerli(meta, log, { ...ev, id: prev.id }), false, 'taken player refused'); }
  assert.equal(secimGecerli(meta, log, ev), true, 'the right pick goes in');
  log.push(ev);
  if (!formChanged && secimSay(log) === 20 && dizilisGecerli(meta, log, { k: 'f', t: 0, f: '4-4-2' })) { log.push({ k: 'f', t: 0, f: '4-4-2' }); formChanged = true; }
}
const teams = takimlar(meta, log);
assert(teams.every((t) => Object.keys(t.slots).length === 11), 'every team has eleven');
assert(teams.every((t) => FORMATIONS[t.formation].every(([s, , m]) => uygun(HAVUZ_BY_ID[t.slots[s]], m))), 'every player fits his slot');
assert.equal(new Set(teams.flatMap((t) => Object.values(t.slots))).size, 88, 'no player twice');
if (formChanged) assert.equal(teams[0].formation, '4-4-2', 'the formation change is replayed');
assert.equal(dizilisGecerli(meta, log, { k: 'f', t: 1, f: '4-4-2' }), false, 'no formation change after the draft');

// the tournament: humans set up (one round left to the default by the duty phone), results go into res
const tak = {}, res = {};
let st = turnuvaDurumu(meta, log, res), rounds = 0;
while (st.sampiyon == null && rounds < 4) {
  const eksik = eksikTaktik(st, tak);
  assert(eksik.every((i) => !st.teams[i].bot), 'only humans wait for a set-up');
  for (const i of eksik) (tak[st.tur] ||= {})[i] = rounds === 1 ? { plan: 'dengeli', varsayilan: true } : { tactic: planTaktik('pres'), plan: 'pres', formation: st.teams[i].formation, slots: st.teams[i].slots };
  for (let j = 0; j < st.turlar[st.tur].length; j++) { const r = macOyna(st, tak, j); assert(r, 'match playable once both sides are set'); (res[st.tur] ||= {})[j] = JSON.parse(JSON.stringify(r)); }
  const prevTur = st.tur;
  st = turnuvaDurumu(meta, log, res); rounds++;
  assert(st.sampiyon != null || st.tur === prevTur + 1, 'round advances once all results are in');
}
assert(st.sampiyon != null, 'a champion');
assert.equal(rounds, 3, '8 teams: three rounds');

// two phones: different local numbering, same tournament
const a = sirala(meta, 'u1'), b = sirala(meta, 'u4');
assert.equal(a.me, 0); assert.equal(b.me, 3);
const va = yerel(st, a), vb = yerel(st, b);
assert.equal(va.teams[0].uid, 'u1'); assert.equal(vb.teams[0].uid, 'u4');
assert.equal(va.teams[va.sampiyon].name, vb.teams[vb.sampiyon].name, 'same champion on both phones');
va.turlar.forEach((tur, k) => tur.forEach((m, j) => {
  const n = vb.turlar[k][j];
  assert.equal(va.teams[m.a].name, vb.teams[n.a].name); assert.equal(va.teams[m.kazanan].name, vb.teams[n.kazanan].name);
  assert.deepEqual(m.skor, n.skor);
}));
assert.equal(sirala(meta, 'yabanci'), null, 'a stranger has no team');

// the database drops empty lists and maps: a goalless summary comes back without them and the bracket still reads it
const strip = (v) => (Array.isArray(v) ? (v.length ? v.map(strip) : undefined) : v && typeof v === 'object' ? (Object.keys(v).length ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)]).filter(([, x]) => x !== undefined)) : undefined) : v);
const stripped = strip(res);
const st2 = turnuvaDurumu(meta, log, stripped);
assert.equal(st2.sampiyon, st.sampiyon, 'same champion from the stripped results');
assert(Array.isArray(golKralligi(st2)), 'top scorers read stripped summaries');

// the result written by one phone is the result every phone computes (deterministic engine)
const again = turnuvaDurumu(meta, log, {});
const r1 = macOyna(again, tak, 0), r2 = macOyna(again, tak, 0);
assert.deepEqual(r1.skor, r2.skor, 'same match, same score');
console.log(`PASS: Draft XI party tournament — 5 players + 3 bots, ${secimSay(log)} validated picks${formChanged ? ', a formation change' : ''}, 3 rounds from room set-ups, same bracket on two phones.`);
