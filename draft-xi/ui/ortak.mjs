// Draft XI — shared helpers for the screens: position fit (design doc 2.4), suitability per position (bot +
// display only; the engine never uses it, doc 16.13), chemistry preview (same rule as the engine, doc 7).
import { FORMATIONS, zonePoint } from '../engine/formations.mjs?v=3';

export const MEVKI_AD = { GK: 'Kaleci', CB: 'Stoper', LB: 'Sol bek', RB: 'Sağ bek', LWB: 'Sol kanat bek', RWB: 'Sağ kanat bek', DM: 'Ön libero',
  CM: 'Merkez orta saha', AM: '10 numara', LM: 'Sol orta saha', RM: 'Sağ orta saha', LW: 'Sol kanat', RW: 'Sağ kanat', ST: 'Forvet' };
export const MEVKI_GRUP = { GK: 'KL', CB: 'DEF', LB: 'DEF', RB: 'DEF', LWB: 'DEF', RWB: 'DEF', DM: 'OS', CM: 'OS', AM: 'OS', LM: 'OS', RM: 'OS', LW: 'FOR', RW: 'FOR', ST: 'FOR' };

// default extra positions (doc 2.4): what a player of this main position can also play
const EK = { LB: ['LWB'], RB: ['RWB'], LWB: ['LB'], RWB: ['RB'], LW: ['LM'], RW: ['RM'], LM: ['LW'], RM: ['RW'], DM: ['CM'], AM: ['CM'] };
/** Can player p take a slot whose position is `mevki`? */
export const uygun = (p, mevki) => p.positions.includes(mevki) || (EK[p.positions[0]] || []).includes(mevki);

export const ONEMLI = {
  GK: [['ref', 'Refleks'], ['gpos', 'Pozisyon'], ['ghd', 'Hava'], ['one', 'Bire bir']],
  CB: [['tac', 'Top kapma'], ['mar', 'Markaj'], ['hed', 'Hava topu'], ['str', 'Güç']],
  LB: [['pac', 'Hız'], ['tac', 'Top kapma'], ['cro', 'Orta'], ['sp', 'Pas']],
  DM: [['tac', 'Top kapma'], ['sp', 'Pas'], ['vis', 'Vizyon'], ['mar', 'Markaj']],
  CM: [['sp', 'Pas'], ['vis', 'Vizyon'], ['ft', 'İlk dokunuş'], ['lp', 'Uzun pas']],
  AM: [['vis', 'Vizyon'], ['dri', 'Dribling'], ['ft', 'İlk dokunuş'], ['lon', 'Uzaktan şut']],
  LW: [['pac', 'Hız'], ['dri', 'Dribling'], ['cro', 'Orta'], ['fin', 'Bitiricilik']],
  ST: [['fin', 'Bitiricilik'], ['posn', 'Pozisyon alma'], ['hed', 'Kafa'], ['pac', 'Hız']],
};
for (const k of ['RB', 'LWB', 'RWB']) ONEMLI[k] = ONEMLI.LB;
for (const k of ['RW', 'LM', 'RM']) ONEMLI[k] = ONEMLI.LW;
/** Suitability of p for a position (average of that position's key attributes). */
export const guc = (p, mevki = p.positions[0]) => { const w = ONEMLI[mevki] || ONEMLI.CM; return Math.round(w.reduce((n, [k]) => n + (p.attrs[k] || 0), 0) / w.length); };

// ── short names (commentary, pitch labels, lists) ──
// the surname with its particles (van Dijk, De Bruyne, Mac Allister, ter Stegen, van den Berg); a Spanish compound
// keeps the word before "de" (Ruiz de Galarreta); Júnior → "Jr." (Vinícius Jr.); a Korean family name comes first
// (Kim Min-Jae → Kim). The first word is never taken for a particle (El Bilal Touré → Touré).
const EKLER = new Set(['van', 'von', 'den', 'der', 'de', 'di', 'da', 'del', 'della', 'dos', 'das', 'do', 'du', 'le', 'la', 'el', 'al', 'mac', 'mc', 'ter', 'ten', 'san']);
const JR = /^(j[uú]nior|jr\.?)$/i;
/** short display name of a player (or of a full name string) */
export function kisaAd(p) {
  const name = String((typeof p === 'string' ? p : p?.name) || '').trim();
  const w = name.split(/\s+/);
  if (w.length < 2) return name;
  if (JR.test(w[w.length - 1])) return `${w[w.length - 2]} Jr.`;
  if (typeof p === 'object' && /Kore/i.test(p?.nation || '') && w[w.length - 1].includes('-')) return w[0];
  for (let i = 1; i < w.length - 1; i++) {
    if (!EKLER.has(w[i].toLowerCase())) continue;
    return w.slice(i >= 2 && /^(de|del|da|dos)$/.test(w[i]) ? i - 1 : i).join(' ');
  }
  return w[w.length - 1];
}
/** id → short name for the players of one match or one screen; two with the same short name get their initial
 *  (R. García / A. García), and the full name if the initials are the same too */
export function kisaAdlar(players) {
  const out = new Map(), by = new Map();
  for (const p of players) { if (!p) continue; const k = kisaAd(p); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  for (const [k, ps] of by) {
    const uniq = [...new Map(ps.map((p) => [p.name, p])).values()];   // the same player twice (club against itself) is not a clash
    if (uniq.length < 2) { for (const p of ps) out.set(p.id, k); continue; }
    const bas = (p) => { const f = p.name.trim().split(/\s+/)[0]; return p.name.trim() === k ? k : `${f[0]}. ${k}`; };
    for (const p of ps) out.set(p.id, ps.filter((q) => q.name !== p.name && bas(q) === bas(p)).length ? p.name : bas(p));
  }
  return out;
}

/** A lineup moved to formation f: every player in a slot he can play and the sum of suitability (guc) as high as it
 *  can be, an exact assignment (Hungarian method), so a fitting set of players is never refused the way a greedy pass
 *  can refuse it. players: the placed players (any order; up to 11). → { slot: id } or null when they do not fit. */
export function yerlesim(players, f) {
  const tpl = FORMATIONS[f]; if (!tpl) return null;
  const ps = players.filter(Boolean).slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));   // same input order on every phone
  const n = ps.length, m = tpl.length, YOK = 1e6;
  if (n > m) return null;
  if (!n) return {};
  const a = [null, ...ps.map((p) => [0, ...tpl.map(([, , mv]) => (uygun(p, mv) ? 100 - guc(p, mv) : YOK))])];
  const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), pj = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    pj[0] = i; let j0 = 0; const minv = new Array(m + 1).fill(Infinity), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true; const i0 = pj[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = a[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) { if (used[j]) { u[pj[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
      j0 = j1;
    } while (pj[j0] !== 0);
    do { const j1 = way[j0]; pj[j0] = pj[j1]; j0 = j1; } while (j0);
  }
  const out = {};
  for (let j = 1; j <= m; j++) {
    if (!pj[j]) continue;
    if (a[pj[j]][j] >= YOK) return null;   // someone could only be placed out of position: the players do not fit
    out[tpl[j - 1][0]] = ps[pj[j] - 1].id;
  }
  return out;
}

/** What one chemistry point is worth in the engine: every attribute × (1000 + chem × KIMYA_BINDE) / 1000
 *  (engine/match.mjs CHEM_BOOST; test_draft_xi_engine checks that the two agree). */
export const KIMYA_BINDE = 8;
/** "+%1,6": the attribute boost of an average chemistry, Turkish decimal comma */
export const kimyaYuzde = (avg) => `+%${(Math.round(avg * KIMYA_BINDE) / 10).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;
/** Team chemistry on the 0–10 scale of a full XI: the sum over the slots / 11 (grows as the draft fills the team). */
export const takimKimya = (formation, players) => Object.values(kimya(formation, players)).reduce((a, b) => a + b, 0) / 11;
/** Strength with chemistry (pre-match): each player's suitability for his slot × his chemistry boost, averaged. */
export function etkinGuc(sq) {
  const tpl = FORMATIONS[sq.formation] || [], ch = kimya(sq.formation, sq.players);
  const g = tpl.filter(([s]) => sq.players[s]).map(([s, , m]) => (guc(sq.players[s], m) * (1000 + (ch[s] || 0) * KIMYA_BINDE)) / 1000);
  return g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0;
}

/** Chemistry preview per slot for a (partly) filled lineup {slot: player}; same rule as the engine. */
export function kimya(formation, players) {
  const tpl = FORMATIONS[formation];
  const filled = tpl.map(([slot, , , , zDef]) => ({ slot, p: players[slot], pt: zonePoint(zDef) })).filter((x) => x.p);
  const out = {};
  for (const a of filled) {
    const near = filled.filter((b) => b !== a).map((b) => ({ b, d: Math.hypot(a.pt.x - b.pt.x, a.pt.y - b.pt.y) })).sort((x, y) => x.d - y.d).slice(0, 4);
    const links = near.map(({ b }) => {
      const x = a.p, y = b.p; let s = 0;
      if (x.nation === y.nation) s += 3;
      if (x.club === y.club) s += 3;
      if (x.league === y.league) s += 2;
      const xf = x.former || [], yf = y.former || [];
      if (xf.some((c) => yf.includes(c)) || xf.includes(y.club) || yf.includes(x.club)) s += 2;
      return Math.min(10, s);
    }).sort((u, v) => v - u).slice(0, 3);
    out[a.slot] = Math.min(10, links.reduce((t, v) => t + v, 0));
  }
  return out;
}

// attribute labels (full and 3-letter) — draft card, pool rows and the tactics screen
export const ATTR_AD = { fin: 'Bitiricilik', lon: 'Uzaktan şut', hed: 'Kafa', posn: 'Pozisyon alma', dri: 'Çalım', ft: 'İlk dokunuş', sp: 'Kısa pas', lp: 'Uzun pas',
  cro: 'Orta', vis: 'Vizyon', tac: 'Top kapma', mar: 'Markaj', pac: 'Hız', str: 'Güç', ref: 'Refleks', gpos: 'Kaleci pozisyonu', ghd: 'Kaleci hava', one: 'Bire bir' };
export const ATTR_KISA = { fin: 'BİT', lon: 'UZK', hed: 'KAF', posn: 'POZ', dri: 'ÇLM', ft: 'İLK', sp: 'KPS', lp: 'UPS', cro: 'ORT', vis: 'VİZ', tac: 'KAP', mar: 'MRK', pac: 'HIZ', str: 'GÜÇ',
  ref: 'REF', gpos: 'KPO', ghd: 'KHV', one: 'BİR' };
/** the four attributes that matter most for a main position (pool rows) */
export const ANA_OZELLIK = { GK: ['ref', 'gpos', 'one', 'ghd'], CB: ['tac', 'mar', 'hed', 'str'], LB: ['pac', 'tac', 'cro', 'mar'], RB: ['pac', 'tac', 'cro', 'mar'],
  LWB: ['pac', 'cro', 'tac', 'dri'], RWB: ['pac', 'cro', 'tac', 'dri'], DM: ['tac', 'mar', 'sp', 'str'], CM: ['sp', 'vis', 'dri', 'tac'], AM: ['vis', 'sp', 'dri', 'lon'],
  LM: ['pac', 'cro', 'dri', 'sp'], RM: ['pac', 'cro', 'dri', 'sp'], LW: ['pac', 'dri', 'cro', 'fin'], RW: ['pac', 'dri', 'cro', 'fin'], ST: ['fin', 'posn', 'pac', 'hed'] };
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ── tactics (design doc 16.2): options, what each does in the engine (facts only, no advice), one-tap plans ──
export const TAKTIK = [
  { grup: 'TOPLA', k: 'direction', ad: 'Hücum yönü', o: [
    ['balanced', 'Dengeli', 'Pasların yönü oyunun akışına bırakılır.'],
    ['left', 'Sol', 'Sol koridora pas ağırlığı ×3, çizgi kenarına ×5,5; koridor kapalıyken de pas oraya aranır. Rakip bunu bekler, oraya paslar biraz zorlaşır.'], ['centre', 'Merkez', 'Merkez koridora pas ağırlığı ×2; orta sahalar öne çıkar. Rakip bunu bekler, oraya paslar biraz zorlaşır.'],
    ['right', 'Sağ', 'Sağ koridora pas ağırlığı ×3, çizgi kenarına ×5,5; koridor kapalıyken de pas oraya aranır. Rakip bunu bekler, oraya paslar biraz zorlaşır.'], ['wings', 'Kanatlar', 'İki kanada da pas ağırlığı ×3, çizgi kenarına ×5,5; merkezde daha az adam olduğu için içerideki paslar daha zor açılır. Rakip bunu bekler, kanada paslar biraz zorlaşır.']] },
  { grup: 'TOPLA', k: 'passing', ad: 'Pas tarzı', o: [
    ['mixed', 'Karışık', 'Pas tercihi bölgeye ve oyuncuya göre değişir.'], ['short', 'Kısa', 'Kısa pas ağırlığı ×2 (son üçte birde ×1,2); kısa paslar daha isabetli.'],
    ['long', 'Uzun', 'Uzun pas tercih katsayısı ×1,5. Mesafe arttıkça isabet düşer.']] },
  { grup: 'TOPLA', k: 'tempo', ad: 'Tempo', o: [
    ['balanced', 'Dengeli', 'Aksiyon süreleri normal.'],
    ['patient', 'Sabırlı', 'Aksiyonlar %15 yavaş; ileri pas eğilimi ×0,75; paslar daha isabetli.'],
    ['fast', 'Hızlı', 'Aksiyonlar %20 hızlı; ileri pas eğilimi ×2; ara pası ve top sürme ×2 (başka bir artışla birlikteyse ikincisi yarım sayılır, en fazla ×3); forvetler önde bekler; aceleyle atılan paslar daha az isabetli.']] },
  { grup: 'TOPLA', k: 'finishing', ad: 'Bitiriş', o: [
    ['mixed', 'Karışık', 'Bitiriş tercihi pozisyona göre değişir.'], ['cross', 'Orta', 'Kanattan orta ağırlığı ×2.'],
    ['through', 'Ara pası', 'Ara pası ağırlığı ×2.'], ['long', 'Uzaktan', 'Ceza sahası dışından şut ağırlığı ×2.'],
    ['dribble', 'Çalım', 'Çalım ağırlığı ×2.']] },
  { grup: 'TOPLA', k: 'creativity', ad: 'Yaratıcılık', o: [
    ['balanced', 'Dengeli', 'Pas seçimi normal.'],
    ['low', 'Disiplinli', 'Ara pası ve çalım ×0,6, uzaktan şut ×0,7, kısa pas ×1,25; daha güvenli pas açısı; top kaybında şekil korunur.'],
    ['high', 'Serbest', 'Ara pası ve çalım ×1,6, uzaktan şut ×1,4, kısa pas ×0,85; daha dar pas açıları; top kaybında takım açık yakalanır.']] },
  { grup: 'GEÇİŞ', k: 'onWin', ad: 'Top kazanınca', o: [
    ['settled', 'Yerleşik', 'Top kazanılınca takım yerleşip oyunu kurar; ilk 4 aksiyonda paslar daha güvenli.'],
    ['counter', 'Kontra', 'Top kazanılınca ilk 2 aksiyon (rakip hattı yüksekse 3) kontra: ara pası, uzun pas ve top sürme ×1,5. Kontrada kaybedilen top rakibe de boş alan bırakır.']] },
  { grup: 'TOPSUZ', k: 'line', ad: 'Hat yüksekliği', o: [
    ['mid', 'Orta', 'Savunma hattı normal yükseklikte.'],
    ['low', 'Alçak', 'Savunma 10 metre geriye çekilir. Ceza sahası daha sıkı kapanır, uzaktan şut için alan kalabilir.'],
    ['high', 'Yüksek', 'Savunma 12 metre öne çıkar. Ofsayt tuzağı denenir, arkaya atılan paslarda rakibe koşu alanı açılır.']] },
  { grup: 'TOPSUZ', k: 'press', ad: 'Pres', o: [
    ['mid', 'Orta', 'Pres tetiklenince %40 basar; pres mücadelesi normal.'],
    ['low', 'Az', 'Tetiklendiğinde pres ihtimali %15, pres mücadelesi −15. Hat alçak değilse kendi yarı alanında top kapmaya +5.'],
    ['high', 'Yoğun', 'Tetiklendiğinde pres ihtimali %55, pres mücadelesi +5. Kaleciye baskı yapılabilir. 75. dakikadan sonra pres sıklığı düşer.']] },
  { grup: 'TOPSUZ', k: 'closed', ad: 'Kapatılan alan', o: [
    ['balanced', 'Dengeli', 'Kanat ve merkez eşit korunur.'],
    ['wings', 'Kanatlar', 'Kanattaki mücadelelerde +20, merkezdekilerde −5; takım topun olduğu kanada daha çok kayar, kanada pas zorlaşır, merkeze pas kolaylaşır.'],
    ['centre', 'Merkez', 'Merkezdeki mücadelelerde +5, kanattakilerde −20; kanat oyuncuları içeri daralır, merkeze pas zorlaşır, kanada pas kolaylaşır.']] },
  { grup: 'TOPSUZ', k: 'tackling', ad: 'Müdahale', o: [
    ['normal', 'Normal', 'Müdahale ve faul oranı normal.'],
    ['careful', 'Temkinli', 'Top kapma mücadelesinde −10; faul oranı ×0,55.'],
    ['hard', 'Sert', 'Top kapma mücadelesinde +10; faul oranı ×2.']] },
];
export const VARSAYILAN = Object.fromEntries(TAKTIK.map((s) => [s.k, s.o[0][0]]));
export const PLANLAR = [
  ['dengeli', 'Dengeli', {}],
  ['tikitaka', 'Tiki-taka', { passing: 'short', tempo: 'patient', line: 'high', press: 'high', finishing: 'through', direction: 'centre', creativity: 'high' }],
  ['kontra', 'Kontra atak', { line: 'low', press: 'low', onWin: 'counter', tempo: 'fast', finishing: 'through' }],
  ['kanat', 'Kanat oyunu', { direction: 'wings', finishing: 'cross' }],
  ['pres', 'Yüksek pres', { press: 'high', line: 'high', onWin: 'counter' }],
  ['otobus', 'Otobüs çek', { line: 'low', closed: 'centre', creativity: 'low', onWin: 'counter' }],
];
/** Full tactic for a plan id (every setting filled). */
export const planTaktik = (id) => ({ ...VARSAYILAN, ...(PLANLAR.find((x) => x[0] === id) || PLANLAR[0])[2] });
/** Plan id whose settings equal tactic t, or null (custom). */
export const hangiPlan = (t) => (PLANLAR.find(([id]) => { const p = planTaktik(id); return TAKTIK.every((s) => p[s.k] === t[s.k]); }) || [null])[0];
