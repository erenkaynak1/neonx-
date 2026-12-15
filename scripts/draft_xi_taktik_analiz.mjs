// Draft XI tactics analysis: does every option do what its description promises, and how much does it cost or win?
// Each non-default option is played by the home side against a default opponent (and mirrored, so home advantage
// cancels) over the sample squads; the stats the option should move are reported against the default baseline.
// Plans are also played against each other. Run: node scripts/draft_xi_taktik_analiz.mjs [matches per row]
import { simulateMatch, ENGINE_VERSION } from '../draft-xi/engine/match.mjs';
import { SQUADS, BY_ID } from '../draft-xi/engine/sample-players.mjs';
import { TAKTIK, PLANLAR, planTaktik, VARSAYILAN } from '../draft-xi/ui/ortak.mjs';

const N = Number(process.argv[2] || 300);
const squad = (k) => { const s = SQUADS[k]; return { name: s.name, formation: s.formation, players: Object.fromEntries(Object.entries(s.slots).map(([slot, id]) => [slot, BY_ID[id]])) }; };
const PAIRS = [['A', 'B'], ['C', 'D'], ['A', 'C'], ['B', 'D'], ['A', 'D'], ['B', 'C']];

/** side 0 of the stats = the team with tactic X (played home in even matches, away in odd ones) */
function run(X, Y = VARSAYILAN, n = N) {
  const me = {}, op = {}; let w = 0, d = 0, gf = 0, ga = 0;
  for (let i = 0; i < n; i++) {
    const [h, a] = PAIRS[i % PAIRS.length], home = i % 2 === 0;
    const r = simulateMatch({ home: squad(h), away: squad(a), seed: 5000 + i, tacticHome: home ? X : Y, tacticAway: home ? Y : X, log: false });
    const s = home ? 0 : 1;
    for (const [k, v] of Object.entries(r.stats[s])) me[k] = (me[k] || 0) + v;
    for (const [k, v] of Object.entries(r.stats[1 - s])) op[k] = (op[k] || 0) + v;
    const a1 = r.score[s], b1 = r.score[1 - s]; gf += a1; ga += b1; if (a1 > b1) w++; else if (a1 === b1) d++;
  }
  const per = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / n]));
  return { me: per(me), op: per(op), win: w / n, draw: d / n, gd: (gf - ga) / n, pts: (3 * w + d) / n };
}

const base = run(VARSAYILAN);
const f = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
const delta = (r, side, k) => { const b = base[side][k] || 0, v = r[side][k] || 0; return `${k}${side === 'op' ? '(rakip)' : ''} ${f(b)}→${f(v)} (${b ? (v >= b ? '+' : '') + Math.round((100 * (v - b)) / b) + '%' : 'yeni'})`; };
// the stats each setting should move
const BEKLENEN = {
  direction: [['me', 'leftCorridorAttacks'], ['me', 'rightCorridorAttacks'], ['me', 'crosses']],
  passing: [['me', 'passes'], ['me', 'longPasses'], ['me', 'passesOk']],
  tempo: [['me', 'attacks'], ['me', 'throughs'], ['me', 'dribbles'], ['me', 'possession']],
  finishing: [['me', 'crosses'], ['me', 'throughs'], ['me', 'shots'], ['me', 'dribbles']],
  creativity: [['me', 'throughs'], ['me', 'dribbles'], ['me', 'passesOk'], ['op', 'shots']],
  onWin: [['me', 'throughs'], ['me', 'longPasses'], ['me', 'shots']],
  line: [['op', 'offsides'], ['op', 'shots'], ['op', 'passesOk']],
  press: [['me', 'presses'], ['me', 'pressWins'], ['me', 'fouls']],
  closed: [['op', 'leftCorridorAttacks'], ['op', 'rightCorridorAttacks'], ['op', 'crosses'], ['op', 'shots']],
  tackling: [['me', 'fouls'], ['me', 'yellows'], ['me', 'pressWins']],
};
console.log(`Draft XI taktik analizi · motor ${ENGINE_VERSION} · ${N} maç/satır · temel: varsayılan vs varsayılan (puan ${base.pts.toFixed(2)}, averaj ${base.gd.toFixed(2)})\n`);
for (const s of TAKTIK) {
  for (const [v, ad] of s.o.slice(1)) {
    const r = run({ ...VARSAYILAN, [s.k]: v });
    console.log(`${s.ad} = ${ad}: puan ${r.pts.toFixed(2)} averaj ${r.gd >= 0 ? '+' : ''}${r.gd.toFixed(2)} · ${BEKLENEN[s.k].map(([side, k]) => delta(r, side, k)).join(' · ')}`);
  }
}
console.log('\nPlanlar birbirine karşı (satırdaki plan, sütundaki plana karşı puan/maç):');
const ids = PLANLAR.map(([id]) => id);
console.log('            ' + ids.map((x) => x.padStart(9)).join(''));
for (const a of ids) {
  const row = ids.map((b) => (a === b ? '     —   ' : run(planTaktik(a), planTaktik(b), Math.round(N / 2)).pts.toFixed(2).padStart(9)));
  console.log(a.padEnd(12) + row.join(''));
}
