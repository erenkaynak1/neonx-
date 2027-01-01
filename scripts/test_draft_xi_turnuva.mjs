// Draft XI tournament logic (draft-xi/ui/turnuva-ortak.mjs): a bracket of 4 or 8 drafted teams plays down to one
// champion, every match has a winner (draws on penalties), the player's match is found each round, and a replay of the
// same seeds gives the same tournament.
import assert from 'node:assert/strict';
import { HAVUZ } from '../draft-xi/data/havuz-neon.mjs';
import { FORMATIONS } from '../draft-xi/engine/formations.mjs';
import { readFileSync } from 'node:fs';
import { simulateMatch } from '../draft-xi/engine/match.mjs';
import { uygun } from '../draft-xi/ui/ortak.mjs';
import { kur, oyna, sonucYaz, ilerle, benimMac, elendi, kazanan, penaltilar, kadro, macOzeti, motorMaci, golKralligi, turnuvaYildizi,
  izleVerisi, gecerliMi, kuraCek, secimSirasi, dizilisDegis, uygunDizilisler, takimGucu, oyuncular, yol, planAdi, taktik } from '../draft-xi/ui/turnuva-ortak.mjs';
import { HAVUZ_BY_ID } from '../draft-xi/data/havuz-neon.mjs';

// simple drafted teams: walk the pool and fill each team's 4-3-3 with players who can play the slot
function teams(n) {
  const used = new Set(), out = [];
  for (let t = 0; t < n; t++) {
    const slots = {};
    for (const [slot, , m] of FORMATIONS['4-3-3']) { const p = HAVUZ.find((x) => !used.has(x.id) && x.positions.includes(m)); used.add(p.id); slots[slot] = p.id; }
    out.push({ name: `T${t}`, formation: '4-3-3', slots, bot: t !== 0, plan: ['dengeli', 'kontra', 'pres', 'kanat'][t % 4] });
  }
  return out;
}
let pens = 0, draws = 0;
for (const n of [4, 8]) for (const seed of [11, 22, 33]) {
  const st = kur(teams(n), seed);
  assert.equal(st.turlar[0].length, n / 2);
  assert.deepEqual(st.turlar[0].flatMap((m) => [m.a, m.b]).sort((a, b) => a - b), [...Array(n).keys()], 'every team once in round 1');
  let rounds = 0;
  while (st.sampiyon == null) {
    const m = benimMac(st);
    if (!elendi(st)) assert.ok(m, 'player still in → has a match this round');
    if (m && m.kazanan == null) sonucYaz(st, m, [1, 1]);   // the player's match from the match screen: a draw → penalties
    for (const x of st.turlar[st.tur]) if (x.kazanan == null) oyna(st, x);
    for (const x of st.turlar[st.tur]) { assert.ok(x.kazanan === x.a || x.kazanan === x.b); if (x.skor[0] === x.skor[1]) { draws++; assert.ok(x.pen && x.pen.skor[0] !== x.pen.skor[1]); pens++; } }
    assert.ok(ilerle(st)); rounds++;
  }
  assert.equal(rounds, Math.log2(n));
  // same seeds → same champion
  const again = kur(teams(n), seed);
  while (again.sampiyon == null) { const m = benimMac(again); if (m && m.kazanan == null) sonucYaz(again, m, [1, 1]); for (const x of again.turlar[again.tur]) if (x.kazanan == null) oyna(again, x); ilerle(again); }
  assert.equal(again.sampiyon, st.sampiyon, 'deterministic');
}
// penalties: better takers vs a weaker keeper win more often
const T = teams(2), A = kadro(T[0]), B = kadro(T[1]);
const boost = (sq, f) => ({ ...sq, players: Object.fromEntries(Object.entries(sq.players).map(([s, p]) => [s, { ...p, attrs: { ...p.attrs, ...f(p) } }])) });
const strong = boost(A, (p) => (p.positions.includes('GK') ? { ref: 90, one: 90 } : { fin: 92, posn: 90 }));
const weak = boost(B, (p) => (p.positions.includes('GK') ? { ref: 50, one: 50 } : { fin: 50, posn: 50 }));
let w = 0; for (let s = 1; s <= 400; s++) { const r = penaltilar(strong, weak, s); assert.notEqual(r.skor[0], r.skor[1]); if (r.skor[0] > r.skor[1]) w++; }
assert.ok(w / 400 > 0.7, `strong side wins shootouts ${w}/400`);

// ── match summaries: what the sheet, the top scorers and the champion's story are built from ──
{
  const st = kur(teams(8), 404);
  while (st.sampiyon == null) { for (const x of st.turlar[st.tur]) if (x.kazanan == null) oyna(st, x); ilerle(st); }
  let goals = 0, own = 0;
  const expected = new Map();
  st.turlar.flat().forEach((m) => {
    assert.ok(m.ozet, 'every played match keeps a summary');
    assert.equal(m.ozet.goller.length, m.skor[0] + m.skor[1], 'one scorer per goal');
    assert.equal(m.ozet.goller.filter((g) => g.s === 0).length, m.skor[0], 'home scorers = home goals');
    assert.equal(m.ozet.ist.top[0] + m.ozet.ist.top[1], 100, 'possession adds up');
    // 0.7: the minute as shown: 1–45, 45+N in first-half stoppage time, 46–90, 90+N; an own goal's man plays for the other side
    m.ozet.goller.forEach((g) => {
      const mm = /^(\d+)(?:\+(\d+))?$/.exec(g.dk); assert.ok(mm, `minute ${g.dk}`);
      assert.ok(mm[2] ? (mm[1] === '45' || mm[1] === '90') && +mm[2] >= 1 && +mm[2] <= 9 : +mm[1] >= 1 && +mm[1] <= 90, `minute ${g.dk}`);
      assert.ok(Object.values(st.teams[(g.s === 0) === (g.tip !== 'own') ? m.a : m.b].slots).includes(g.id), 'the scorer plays for his side');
    });
    goals += m.skor[0] + m.skor[1];
    // the match screen plays the same match: same squads, seed and tactics (it asks for frames, here none)
    const ekran = simulateMatch({ home: kadro(st.teams[m.a]), away: kadro(st.teams[m.b]), seed: m.seed, tacticHome: taktik(st.teams[m.a]), tacticAway: taktik(st.teams[m.b]), frames: true });
    // Count own goals independently from the engine log. They must be on
    // the scoresheet, and must never give a defender a top-scorer credit.
    for (const e of ekran.events) {
      if (e.type !== 'goal') continue;
      if (e.own) own++;
      else expected.set(e.p, (expected.get(e.p) || 0) + 1);
    }
    assert.deepEqual(ekran.score, m.skor, 'bracket result = match screen result');
    // watching it again replays the same score
    const iz = izleVerisi(st, m);
    assert.equal(iz.turnuva.izle, true, 'a replay is marked: it reports nothing');
    const tekrar = simulateMatch({ home: kadro(iz.home), away: kadro(iz.away), seed: iz.turnuva.seed, tacticHome: iz.home.tactic, tacticAway: iz.away.tactic });
    assert.deepEqual(tekrar.score, m.skor, 'replay = recorded result');
  });
  const kr = golKralligi(st);
  assert.deepEqual(new Map(kr.map(x => [x.id, x.gol])), expected, 'every scorer matches the engine');
  assert.equal(kr.reduce((n, x) => n + x.gol, 0) + own, goals, 'all goals accounted for including own goals');
  for (let i = 1; i < kr.length; i++) assert.ok(kr[i - 1].gol >= kr[i].gol, 'top scorers sorted');
  const yz = turnuvaYildizi(st);
  assert.ok(yz && HAVUZ_BY_ID[yz.id] && yz.ort > 0, 'a player of the tournament');
  assert.equal(yol(st, st.sampiyon).length, 3, 'the champion played every round');
  assert.ok(gecerliMi(st) && !gecerliMi(null) && !gecerliMi({ ...st, teams: st.teams.slice(0, 2) }), 'stored tournament check');
  // the player's tactics are kept with his match (to watch it again with what he played)
  const st2 = kur(teams(4), 9), m = benimMac(st2), tac = [{ ...taktik(st2.teams[m.a]), press: 'high' }, taktik(st2.teams[m.b])];
  m.tak = tac; const r = motorMaci(st2, m); sonucYaz(st2, m, r.score, macOzeti(r));
  assert.deepEqual(simulateMatch({ home: kadro(st2.teams[m.a]), away: kadro(st2.teams[m.b]), seed: m.seed, tacticHome: tac[0], tacticAway: tac[1] }).score, m.skor);
  assert.equal(izleVerisi(st2, m).home.tactic.press, 'high');
}

// ── fair draft order: drawn by lot, snake with a third-round reversal ──
{
  for (const n of [4, 8]) {
    const o = kuraCek(n, 77);
    assert.deepEqual(o.slice().sort((a, b) => a - b), [...Array(n).keys()], 'the draw is an order of all teams');
    assert.deepEqual(kuraCek(n, 77), o, 'same seed, same draw');
    const firsts = new Set(Array.from({ length: 60 }, (_, k) => kuraCek(n, k + 1)[0]));
    assert.equal(firsts.size, n, 'every team can be drawn first (the player is not always first)');
    const say = Array(n).fill(0), posSum = Array(n).fill(0), snakeSum = Array(n).fill(0);
    for (let p = 0; p < 11 * n; p++) {
      const deger = Math.exp(-p / (2 * n));   // an early pick is worth more than a late one
      const t = secimSirasi(o, p); say[t]++; posSum[t] += deger;
      const r = Math.floor(p / n), q = p % n; snakeSum[o[r % 2 === 0 ? q : n - 1 - q]] += deger;
    }
    assert.ok(say.every((c) => c === 11), 'everybody picks eleven times');
    assert.equal(secimSirasi(o, 0), o[0]); assert.equal(secimSirasi(o, n), o[n - 1]); assert.equal(secimSirasi(o, 2 * n), o[n - 1], 'round 3 reversed');
    assert.equal(secimSirasi(o, 3 * n), o[0], 'round 4 back to the draw order');
    const spread = (a) => Math.max(...a) - Math.min(...a);
    assert.ok(spread(posSum) < spread(snakeSum) * 0.5, `pick value far more even than the plain snake (${spread(posSum).toFixed(3)} vs ${spread(snakeSum).toFixed(3)})`);
  }
}

// ── another formation for the next match: the same eleven, each where he can play ──
{
  const T0 = teams(4)[0];
  const list = uygunDizilisler(T0);
  assert.ok(list.some((x) => x.f === T0.formation), 'the current formation is offered');
  for (const { f } of list) {
    const d = dizilisDegis(T0, f);
    assert.ok(d, `${f} fits`);
    assert.deepEqual(Object.values(d.slots).sort(), Object.values(T0.slots).sort(), 'the squad does not change');
    assert.equal(Object.keys(d.slots).length, 11);
    for (const [slot, id] of Object.entries(d.slots)) { const m = (FORMATIONS[f].find(([s]) => s === slot) || [])[2]; assert.ok(m && uygun(HAVUZ_BY_ID[id], m), `${id} can play ${slot} in ${f}`); }
  }
  assert.equal(dizilisDegis(T0, 'yok'), null);
  assert.ok(takimGucu(T0) > 0 && oyuncular(T0).length === 11, 'team strength from the eleven');
  assert.equal(planAdi({ plan: 'kontra' }), 'Kontra atak'); assert.equal(planAdi({ tactic: {}, plan: 'ozel' }), 'Özel taktik'); assert.equal(planAdi({}), 'Dengeli');
}

// ── page contracts (no browser in CI): the bracket page, the match screen hand-off, the draft draw ──
{
  const html = readFileSync('draft-xi/turnuva.html', 'utf8'), js = readFileSync('draft-xi/ui/turnuva.mjs', 'utf8');
  const mac = readFileSync('draft-xi/ui/mac.mjs', 'utf8'), draft = readFileSync('draft-xi/ui/draft.mjs', 'utf8'), dhtml = readFileSync('draft-xi/draft.html', 'utf8');
  for (const id of ['yok', 'ekran', 'adim', 'hero', 'son', 'agac', 'krallik', 'takimlar', 'sheet', 'sheetIcerik', 'sheetKapat', 'onay', 'onayEvet', 'onayHayir', 'cik']) assert.ok(html.includes(`id="${id}"`), `turnuva.html #${id}`);
  for (const id of ['yok', 'ekran', 'adim', 'hero', 'son', 'agac', 'krallik', 'takimlar', 'sheet', 'sheetIcerik', 'onay']) assert.ok(js.includes(`'${id}'`), `turnuva.mjs uses #${id}`);
  assert.ok(/localStorage\.setItem\(KEY/.test(js), 'the tournament is kept on the device');
  assert.ok(js.includes("'draftxi-turnuva-sonuc'") && mac.includes("'draftxi-turnuva-sonuc'"), 'the match screen hands the result back');
  assert.ok(/M\.turnuva && !M\.turnuva\.izle/.test(mac) && mac.includes('macOzeti(M.r)'), 'a replay reports nothing; a real match sends its summary');
  const v = (src, f) => (src.match(new RegExp(`${f}\\?v=(\\d+)`)) || [])[1];
  assert.equal(v(js, 'turnuva-ortak.mjs'), v(mac, 'turnuva-ortak.mjs'), 'one version of the tournament logic');
  assert.equal(v(js, 'turnuva-ortak.mjs'), v(draft, 'turnuva-ortak.mjs'), 'one version of the tournament logic (draft)');
  assert.ok(draft.includes('kuraCek(') && draft.includes('secimSirasi(') && dhtml.includes('id="kuraListe"') && dhtml.includes('id="kuraBasla"'), 'the draft draws the pick order and shows it');
  assert.ok(dhtml.includes('id="turnuvaDevam"') && draft.includes("'draftxi-turnuva'"), 'a tournament under way is offered on the draft menu');
}

console.log(`draft xi turnuva ok · 6 tournaments, ${draws} draws all settled on penalties · strong side wins ${Math.round(w / 4)}% of shootouts · summaries, replays, fair draft order, formations, page contracts`);
