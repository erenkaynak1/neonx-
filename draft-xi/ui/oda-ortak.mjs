// Draft XI — party tournament (3–8 players, bots fill to 4 or 8 teams): the rules of the shared room, no DOM and no
// network, so every phone works out the same tournament from the same room and node tests can check it.
//
// Room (rooms/DX-<code>, written by ./oda.mjs):
//   meta  { size, seed, order[], teams[{ name, uid?, bot, formation, style, plan }], hostUid }
//   log   [ { k:'p', n, t, id, slot } | { k:'f', t, f } ]  draft events in order (t = team index, room numbering)
//   tak   { <round>: { <team>: { tactic, plan, formation, slots, varsayilan? } } }   a human's set-up for that round's match
//   res   { <round>: { <match>: { skor, ozet, tak[2], diz[2] } } }                  official result of a played match
//   players { <uid>: { name, on } }
//
// Every phone shows the tournament from its own side: its own team is index 0 there (yerel). The room keeps the
// room numbering; `G` (local → room) and `L` (room → local) translate.
import { HAVUZ_BY_ID, canonicalPlayerId, POOL_VERSION } from '../data/havuz-neon.mjs?v=20261231-neon27';
import { FORMATIONS } from '../engine/formations.mjs?v=3';
import { uygun } from './ortak.mjs?v=9';
import { kur, sonucYaz, ilerle, secimSirasi, kuraCek, BOT_ADLARI, kadro, taktik, macOzeti } from './turnuva-ortak.mjs?v=20270101-motor10';
import { simulateMatch, ENGINE_VERSION } from '../engine/match.mjs?v=22';

export const PICK_SURE = 45;            // seconds a human has for a pick before the duty phone picks for him
export const TAKTIK_SURE = 150;         // seconds for a round's tactics before the duty phone uses the default plan
const FORMS = Object.keys(FORMATIONS);
const STILLER = { hiz: 'kontra', pas: 'tikitaka', kanat: 'kanat', pres: 'pres' };

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** The tournament set-up from the players who joined: humans first (in joining order), bots fill to 4 or 8. */
export function metaKur(humans, seed, hostUid) {
  const size = humans.length <= 4 ? 4 : 8, r = rng(seed ^ 0x7a11), stiller = Object.keys(STILLER);
  const botAd = BOT_ADLARI.slice(); for (let i = botAd.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [botAd[i], botAd[j]] = [botAd[j], botAd[i]]; }
  const teams = [];
  for (let i = 0; i < size; i++) {
    const style = stiller[Math.floor(r() * stiller.length)];
    if (i < humans.length) teams.push({ name: String(humans[i].name || `Oyuncu ${i + 1}`).slice(0, 16), uid: humans[i].uid, bot: false, formation: '4-3-3', style, plan: 'dengeli' });
    else teams.push({ name: botAd[i - humans.length], bot: true, formation: FORMS[Math.floor(r() * 6)], style, plan: STILLER[style] });
  }
  return { v: 1, poolVersion: POOL_VERSION, size, seed, hostUid, order: kuraCek(size, seed), teams };
}

/** the draft log as a plain array (the database may hand back an object for sparse arrays) */
export const logDizi = (log) => (Array.isArray(log) ? log.filter(Boolean) : log && typeof log === 'object' ? Object.keys(log).sort((a, b) => a - b).map((k) => log[k]).filter(Boolean) : []);
export const secimSay = (log) => logDizi(log).filter((e) => e.k === 'p').length;
/** the team (room numbering) on the clock at overall pick n */
export const sirada = (meta, n) => secimSirasi(meta.order, n);
export const draftBitti = (meta, log) => secimSay(log) >= 11 * meta.size;

/** the same eleven in a new formation (the draft's rule: the least flexible players are placed first); null if they do not fit */
export function dizilisUygula(team, f) {
  const tpl = FORMATIONS[f]; if (!tpl) return null;
  const ids = Object.values(team.slots);
  const opts = ids.map((id) => ({ id, slots: tpl.filter(([, , m]) => uygun(HAVUZ_BY_ID[id], m)).map(([s]) => s) })).sort((a, b) => a.slots.length - b.slots.length);
  const used = new Set(), out = {};
  for (const o of opts) { const s = o.slots.find((x) => !used.has(x)); if (!s) return null; used.add(s); out[s] = o.id; }
  return out;
}

/** the teams as the log leaves them (room numbering) */
export function takimlar(meta, log) {
  const teams = meta.teams.map((t) => ({ ...t, slots: {} }));
  for (const e of logDizi(log)) {
    const tm = teams[e.t]; if (!tm) continue;
    if (e.k === 'p') tm.slots[e.slot] = canonicalPlayerId(e.id) || e.id;
    else if (e.k === 'f') { const s = dizilisUygula(tm, e.f); if (s) { tm.formation = e.f; tm.slots = s; } }
  }
  return teams;
}

/** may this pick go into the log? (pick number, team on the clock, player free, slot free and fitting) */
export function secimGecerli(meta, log, ev) {
  if (!ev || ev.k !== 'p' || !HAVUZ_BY_ID[ev.id] || (meta.poolVersion===POOL_VERSION && ev.id!==canonicalPlayerId(ev.id))) return false;
  const list = logDizi(log), n = list.filter((e) => e.k === 'p').length;
  if (ev.n !== n || n >= 11 * meta.size || sirada(meta, n) !== ev.t) return false;
  if (list.some((e) => e.k === 'p' && canonicalPlayerId(e.id) === canonicalPlayerId(ev.id))) return false;
  const tm = takimlar(meta, list)[ev.t], yer = FORMATIONS[tm.formation].find(([s]) => s === ev.slot);
  return !!yer && !tm.slots[ev.slot] && uygun(HAVUZ_BY_ID[ev.id], yer[2]);
}
/** a formation change: only while the draft is on, only a shape the team's players fit */
export function dizilisGecerli(meta, log, ev) {
  if (!ev || ev.k !== 'f' || !FORMATIONS[ev.f] || !meta.teams[ev.t] || draftBitti(meta, log)) return false;
  return !!dizilisUygula(takimlar(meta, log)[ev.t], ev.f);
}

// ── the bracket ──
/** a summary as the database hands it back: empty lists and maps are dropped there, so they are put back */
export const ozetDuz = (o) => (o && typeof o === 'object' ? { goller: Array.isArray(o.goller) ? o.goller : [], ist: o.ist || { sut: [0, 0], isabet: [0, 0], top: [50, 50], korner: [0, 0], kart: [0, 0] }, motm: o.motm ?? null, puan: o.puan || {} } : null);
const sayi = (o) => (o && typeof o === 'object' ? o : {});
/** a team as it plays match m of a round: its set-up for that round (humans) or its draft shape (bots) */
function macTakimi(teams, tak, tur, i) {
  const t = teams[i], s = sayi(sayi(tak)[tur])[i];
  if (!s || t.bot) return t;
  const slots = s.slots && Object.values(s.slots).length === 11 && Object.values(s.slots).every((id) => Object.values(t.slots).includes(id)) ? s.slots : t.slots;
  return { ...t, formation: FORMATIONS[s.formation] ? s.formation : t.formation, slots };
}
/** the tactic a team plays a round with (null: a human who has not set up yet) */
export function macTaktigi(teams, tak, tur, i) {
  const t = teams[i];
  if (t.bot) return taktik(t);
  const s = sayi(sayi(tak)[tur])[i];
  return s ? (s.tactic && typeof s.tactic === 'object' ? s.tactic : taktik({ plan: s.plan || 'dengeli' })) : null;
}

/** the bracket with every official result so far (room numbering) */
export function turnuvaDurumu(meta, log, res) {
  const teams = takimlar(meta, log), st = kur(teams, meta.seed);
  for (let guard = 0; guard < 4 && st.sampiyon == null; guard++) {
    const R = sayi(sayi(res)[st.tur]);
    st.turlar[st.tur].forEach((m, j) => { const x = R[j]; if (x && Array.isArray(x.skor)) { sonucYaz(st, m, x.skor, ozetDuz(x.ozet)); if (Array.isArray(x.tak)) m.tak = x.tak; if (Array.isArray(x.diz)) m.diz = x.diz; } });
    if (!ilerle(st)) break;
  }
  return st;
}

/** plays match j of the current round when both sides are set (bots always are); the result to write, or null */
export function macOyna(st, tak, j) {
  const m = st.turlar[st.tur][j]; if (!m || m.kazanan != null) return null;
  const tA = macTaktigi(st.teams, tak, st.tur, m.a), tB = macTaktigi(st.teams, tak, st.tur, m.b);
  if (!tA || !tB) return null;
  const A = macTakimi(st.teams, tak, st.tur, m.a), B = macTakimi(st.teams, tak, st.tur, m.b);
  const r = simulateMatch({ home: kadro(A), away: kadro(B), seed: m.seed, tacticHome: tA, tacticAway: tB });
  return { skor: r.score, ozet: macOzeti(r), tak: [tA, tB], diz: [{ formation: A.formation, slots: A.slots }, { formation: B.formation, slots: B.slots }], v: ENGINE_VERSION };
}

/** humans of the current round's open matches who have not set up yet (room numbering) */
export const eksikTaktik = (st, tak) => st.turlar[st.tur].filter((m) => m.kazanan == null).flatMap((m) => [m.a, m.b]).filter((i) => !st.teams[i].bot && !macTaktigi(st.teams, tak, st.tur, i));

// ── the bracket from one phone's side ──
/** local → room numbering: own team first, the rest in room order */
export function sirala(meta, uid) {
  const me = meta.teams.findIndex((t) => t.uid === uid);
  if (me < 0) return null;
  const G = [me, ...meta.teams.map((_, i) => i).filter((i) => i !== me)], L = [];
  G.forEach((g, l) => { L[g] = l; });
  return { me, G, L };
}
/** the bracket renumbered so that this phone's team is 0 (what the bracket page draws) */
export function yerel(st, { G, L }) {
  const mac = (m) => ({ ...m, a: L[m.a], b: L[m.b], kazanan: m.kazanan == null ? null : L[m.kazanan] });
  return { ...st, teams: G.map((g) => st.teams[g]), turlar: st.turlar.map((tur) => tur.map(mac)), sampiyon: st.sampiyon == null ? null : L[st.sampiyon] };
}
