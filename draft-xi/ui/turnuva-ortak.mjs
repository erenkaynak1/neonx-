// Draft XI — tournament logic (no DOM): a knockout bracket of 4 or 8 drafted teams. Team 0 is the player; the other
// teams are bots. The player's own match is watched on the match screen; every other match is played here by the same
// deterministic engine. A draw goes to penalties, decided by the takers' finishing and composure against the keeper.
// Every played match keeps a short summary (scorers, a few numbers, the man of the match) for the match sheet, the top
// scorers and the champion's story; a played match can be watched again on the match screen (same seed, same tactics).
import { HAVUZ_BY_ID } from '../data/havuz-neon.mjs?v=1';
import { simulateMatch } from '../engine/match.mjs?v=18';
import { FORMATIONS } from '../engine/formations.mjs?v=2';
import { planTaktik, guc, uygun, PLANLAR } from './ortak.mjs?v=6';

export const TUR_ADI = { 8: 'ÇEYREK FİNAL', 4: 'YARI FİNAL', 2: 'FİNAL' };
export const TUR_KISA = { 8: 'ÇEYREK', 4: 'YARI', 2: 'FİNAL' };
// fictional bot club names (no real clubs)
export const BOT_ADLARI = ['Neon Kartallar', 'Volt United', 'Gece Kurtları', 'Siber Aslanlar', 'Plazma FK', 'Lazer Spor', 'Kuantum SK', 'Turbo Atletik', 'Pulsar FC', 'Nova Gençlik'];
// team colours: yours is the NEON lime, every bot has its own
export const RENKLER = ['#baff18', '#00eaff', '#ff5fa2', '#ff9f43', '#a78bfa', '#ffd34d', '#ff6b7d', '#2dd4bf'];
export const renk = (i) => RENKLER[i % RENKLER.length];

/** engine squad from a drafted team ({name, formation, slots: slot → player id}) */
export const kadro = (t) => ({ name: t.name, formation: t.formation, players: Object.fromEntries(Object.entries(t.slots).map(([s, id]) => [s, HAVUZ_BY_ID[id]])) });
export const taktik = (t) => t.tactic || planTaktik(t.plan || 'dengeli');
export const planAdi = (t) => { const p = PLANLAR.find(([id]) => id === (t.plan || (t.tactic ? '' : 'dengeli'))); return p ? p[1] : 'Özel taktik'; };

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── fair draft order ──
// The pick order is drawn by lot (you are not always first), then a snake with a third-round reversal: round 1 goes
// 1→N, rounds 2 and 3 go N→1, then it alternates. The plain snake left the first pick ahead; the reversal gives the
// last picks the next two firsts back: the gap in pick value between teams (an early pick worth more) falls to about a third
// (8 teams 0.22 → 0.08); in greedy-bot drafts the gap in average team strength by pick slot 0.38 → 0.34.
export function kuraCek(n, seed) {
  const r = rng(seed ^ 0x6b75), o = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
export const tersTur = (r) => r === 1 || r === 2 || (r > 2 && r % 2 === 0);
/** the team picking at overall pick number `pick` (0-based) for a draw `order` (draft position → team) */
export function secimSirasi(order, pick) {
  const n = order.length, r = Math.floor(pick / n), pos = pick % n;
  return order[tersTur(r) ? n - 1 - pos : pos];
}

/** a new bracket: the player meets a random bot first; seeds fixed so a reload replays the same tournament */
export function kur(teams, seed) {
  const r = rng(seed), idx = teams.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const tur0 = [];
  for (let i = 0; i < idx.length; i += 2) tur0.push({ a: idx[i], b: idx[i + 1], seed: Math.floor(r() * 90000) + 1 + i });
  return { teams, seed, turlar: [tur0], tur: 0, sampiyon: null };
}

/** penalties: five each, then sudden death. Taker: finishing, long shot and composure (posn); keeper: reflexes, one-on-one */
export function penaltilar(home, away, seed) {
  const r = rng(seed ^ 0x5eed);
  const takers = (sq) => Object.values(sq.players).filter((p) => !p.positions.includes('GK')).sort((x, y) => (y.attrs.fin + y.attrs.posn) - (x.attrs.fin + x.attrs.posn));
  const gk = (sq) => Object.values(sq.players).find((p) => p.positions.includes('GK')) || { attrs: { ref: 60, one: 60 } };
  const T = [takers(home), takers(away)], G = [gk(away), gk(home)];
  const sira = [[], []], g = [0, 0];
  const at = (s, k) => {
    const p = T[s][k % T[s].length], kl = G[s];
    const pr = Math.min(0.92, Math.max(0.55, 0.76 + (p.attrs.fin + p.attrs.posn - 150) * 0.002 - ((kl.attrs.ref || 60) + (kl.attrs.one || 60) - 150) * 0.002));
    const ok = r() < pr; sira[s].push({ id: p.id, ok }); if (ok) g[s]++;
  };
  for (let k = 0; k < 5; k++) {
    for (const s of [0, 1]) {
      at(s, k);
      const kalan = [5 - sira[0].length, 5 - sira[1].length];
      if (g[0] + kalan[0] < g[1] || g[1] + kalan[1] < g[0]) return { skor: g, sira };   // decided early
    }
  }
  for (let k = 5; g[0] === g[1] && k < 40; k++) { at(0, k); at(1, k); }
  return { skor: g, sira };
}

/** a match's short summary from an engine result: scorers (side 0 = home), a few numbers, the man of the match */
export function macOzeti(r) {
  const goller = (r.events || []).filter((e) => e.type === 'goal').map((e) => ({ s: e.team, id: e.p, dk: Math.min(90, Math.floor(e.t / 600) + 1), tip: e.shotType || null }));
  const S = r.stats || [{}, {}], top = (S[0].possession || 0) + (S[1].possession || 0) || 1;
  const ist = {
    sut: [S[0].shots || 0, S[1].shots || 0], isabet: [S[0].onTarget || 0, S[1].onTarget || 0],
    top: [Math.round((100 * (S[0].possession || 0)) / top), 100 - Math.round((100 * (S[0].possession || 0)) / top)],
    korner: [S[0].corners || 0, S[1].corners || 0], kart: [(S[0].yellows || 0) + (S[0].reds || 0), (S[1].yellows || 0) + (S[1].reds || 0)],
  };
  const puan = {};
  (r.ratings || []).forEach((list) => list.forEach((x) => { puan[x.id] = x.rating; }));
  return { goller, ist, motm: r.motm?.id ?? null, puan };
}

/** the engine's match for a bracket match, as the match screen plays it (same squads, seed and tactics) */
export function motorMaci(st, m, tak = m.tak) {
  const A = st.teams[m.a], B = st.teams[m.b];
  return simulateMatch({ home: kadro(A), away: kadro(B), seed: m.seed, tacticHome: tak?.[0] || taktik(A), tacticAway: tak?.[1] || taktik(B) });
}

/** plays one bracket match with the engine (bot vs bot, or the player's match from a known seed and tactics) */
export function oyna(st, m) {
  const r = motorMaci(st, m);
  sonucYaz(st, m, r.score, macOzeti(r));
  return m;
}

/** records a score (draws go to penalties); the summary is kept when there is one */
export function sonucYaz(st, m, score, ozet = null) {
  m.skor = [score[0], score[1]];
  if (score[0] === score[1]) m.pen = penaltilar(kadro(st.teams[m.a]), kadro(st.teams[m.b]), m.seed);
  if (ozet) m.ozet = ozet;
  m.kazanan = kazanan(m);
  return m;
}
export const kazanan = (m) => (!m.skor ? null : m.skor[0] !== m.skor[1] ? (m.skor[0] > m.skor[1] ? m.a : m.b) : (m.pen.skor[0] > m.pen.skor[1] ? m.a : m.b));

/** the player's match in the current round (or null once knocked out) */
export const benimMac = (st) => st.turlar[st.tur]?.find((m) => m.a === 0 || m.b === 0) || null;
export const elendi = (st) => st.turlar.some((tur) => tur.some((m) => m.kazanan != null && (m.a === 0 || m.b === 0) && m.kazanan !== 0));

/** when every match of the round has a result: next round (winners of 1-2, 3-4 …) or the champion */
export function ilerle(st) {
  const tur = st.turlar[st.tur];
  if (tur.some((m) => m.kazanan == null)) return false;
  if (tur.length === 1) { st.sampiyon = tur[0].kazanan; return true; }
  const r = rng(st.seed + st.tur * 7919), next = [];
  for (let i = 0; i < tur.length; i += 2) next.push({ a: tur[i].kazanan, b: tur[i + 1].kazanan, seed: Math.floor(r() * 90000) + 1 + i });
  st.turlar.push(next); st.tur++;
  return true;
}

// ── for the screen ──

/** each player of a team with the position his slot asks for and his strength there (best first) */
export function oyuncular(t) {
  const slotMevki = Object.fromEntries((FORMATIONS[t.formation] || FORMATIONS['4-3-3']).map(([slot, , m]) => [slot, m]));
  return Object.entries(t.slots).map(([slot, id]) => {
    const p = HAVUZ_BY_ID[id], m = slotMevki[slot] || p?.positions[0] || 'CM';
    return p ? { id, ad: p.name, mevki: m, guc: guc(p, m) } : null;
  }).filter(Boolean).sort((x, y) => y.guc - x.guc);
}
/** the same eleven in another formation: each player to a slot he can play, the strongest fits first (null when they
 *  do not fit); the squad never changes, only where they stand */
export function dizilisDegis(t, f) {
  const tpl = FORMATIONS[f]; if (!tpl) return null;
  const ids = Object.values(t.slots), out = {}, used = new Set(), placed = new Set();
  const pairs = [];
  for (const id of ids) { const p = HAVUZ_BY_ID[id]; if (!p) return null; for (const [slot, , m] of tpl) if (uygun(p, m)) pairs.push({ id, slot, g: guc(p, m) }); }
  pairs.sort((x, y) => y.g - x.g);
  for (const x of pairs) if (!used.has(x.slot) && !placed.has(x.id)) { used.add(x.slot); placed.add(x.id); out[x.slot] = x.id; }
  if (placed.size === ids.length) return { formation: f, slots: out };
  // strongest-first left someone without a slot: place the least flexible players first instead
  const opts = ids.map((id) => ({ id, slots: tpl.filter(([, , m]) => uygun(HAVUZ_BY_ID[id], m)).map(([s]) => s) })).sort((a, b) => a.slots.length - b.slots.length);
  const used2 = new Set(), out2 = {};
  for (const o of opts) { const s2 = o.slots.find((x) => !used2.has(x)); if (!s2) return null; used2.add(s2); out2[s2] = o.id; }
  return { formation: f, slots: out2 };
}
/** the formations this eleven fits into, each with the team strength there */
export const uygunDizilisler = (t) => Object.keys(FORMATIONS).map((f) => { const d = f === t.formation ? { formation: f, slots: t.slots } : dizilisDegis(t, f); return d ? { f, guc: takimGucu({ ...t, ...d }) } : null; }).filter(Boolean);

/** team strength: the average strength of the eleven in their slots */
export const takimGucu = (t) => { const o = oyuncular(t); return o.length ? Math.round(o.reduce((n, x) => n + x.guc, 0) / o.length) : 0; };

/** the bracket matches of team i, round by round (played or still to play) */
export const yol = (st, i) => st.turlar.map((tur, k) => ({ tur: k, m: tur.find((m) => m.a === i || m.b === i) })).filter((x) => x.m);

/** top scorers of the tournament so far: [{ id, takim, gol }] (more goals first, then fewer matches) */
export function golKralligi(st) {
  const g = {};
  st.turlar.forEach((tur) => tur.forEach((m) => {
    if (!m.ozet) return;
    m.ozet.goller.forEach((x) => { const takim = x.s === 0 ? m.a : m.b; const k = g[x.id] || (g[x.id] = { id: x.id, takim, gol: 0 }); k.gol++; });
  }));
  return Object.values(g).sort((x, y) => y.gol - x.gol || String(x.id).localeCompare(String(y.id)));
}

/** the tournament's best player: highest average match rating (two matches or more when there are), the champion's side breaking a tie */
export function turnuvaYildizi(st) {
  const p = {};
  st.turlar.forEach((tur) => tur.forEach((m) => {
    if (!m.ozet?.puan) return;
    for (const [id, r] of Object.entries(m.ozet.puan)) { const k = p[id] || (p[id] = { id, n: 0, top: 0, takim: st.teams[m.a].slots && Object.values(st.teams[m.a].slots).includes(id) ? m.a : m.b }); k.n++; k.top += r; }
  }));
  const list = Object.values(p).map((x) => ({ ...x, ort: x.top / x.n }));
  const enAz = list.some((x) => x.n >= 2) ? 2 : 1;
  return list.filter((x) => x.n >= enAz).sort((x, y) => y.ort - x.ort || (y.takim === st.sampiyon) - (x.takim === st.sampiyon))[0] || null;
}

/** match-screen data to watch a played match again (the same seed and tactics give the same match) */
export function izleVerisi(st, m) {
  const T = (i, tac) => ({ ...st.teams[i], tactic: tac });
  return { mod: 'turnuva', home: T(m.a, m.tak?.[0] || taktik(st.teams[m.a])), away: T(m.b, m.tak?.[1] || taktik(st.teams[m.b])), online: null, turnuva: { tur: null, seed: m.seed, izle: true } };
}

/** a stored tournament is usable: every team has eleven known players */
export const gecerliMi = (st, byId = HAVUZ_BY_ID) => !!st && Array.isArray(st.teams) && st.teams.length >= 4 && Array.isArray(st.turlar)
  && st.teams.every((t) => Object.values(t.slots || {}).length === 11 && Object.values(t.slots).every((id) => byId[id]));
