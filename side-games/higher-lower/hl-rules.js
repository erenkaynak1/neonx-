// Shared rules for offline play and the trusted score service.
(function(root) {
  'use strict';
  const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  const today = new Date();
  const ageOf = b => { if (!b) return null; const d = new Date(b + 'T00:00:00Z'); let a = today.getUTCFullYear() - d.getUTCFullYear(); if (today.getUTCMonth() < d.getUTCMonth() || (today.getUTCMonth() === d.getUTCMonth() && today.getUTCDate() < d.getUTCDate())) a--; return a; };
  const days = b => b ? Date.parse(b + 'T00:00:00Z') / 864e5 : null;
  /* Question bank. value(p) must return a comparable number or null; higher wins unless low:true. */
  const QUESTIONS = [
    { id: 'caps', q: 'Hangisi daha çok millî maça çıktı?', key: 'caps', fmt: v => nf.format(v) + ' millî maç' },
    { id: 'ig', q: 'Hangisi millî takımda daha çok gol attı?', key: 'ig', fmt: v => nf.format(v) + ' millî gol' },
    { id: 'yc', q: 'Hangisi daha çok sarı kart gördü?', sub: '2012/13 sezonundan bu yana resmî kulüp maçlarında', key: 'yc', fmt: v => nf.format(v) + ' sarı kart' },
    { id: 'rc', q: 'Hangisi daha çok kırmızı kart gördü?', sub: '2012/13 sezonundan bu yana resmî kulüp maçlarında', key: 'rc', fmt: v => nf.format(v) + ' kırmızı kart' },
    { id: 'old', q: 'Hangisi daha yaşlı?', key: 'b', value: p => p.b ? -days(p.b) : null, fmt: (v, p) => ageOf(p.b) + ' yaş · ' + p.b.slice(0, 4) },
    { id: 'young', q: 'Hangisi daha genç?', key: 'b', value: p => p.b ? days(p.b) : null, fmt: (v, p) => ageOf(p.b) + ' yaş · ' + p.b.slice(0, 4) },
    { id: 'g', q: 'Hangisi kariyerinde daha çok lig golü attı?', sub: 'Kulüp kariyeri boyunca lig golleri', key: 'g', fmt: v => nf.format(v) + ' gol' },
    { id: 'a', q: 'Hangisi daha çok asist yaptı?', sub: '2012/13 sezonundan bu yana resmî kulüp maçlarında', key: 'a', fmt: v => nf.format(v) + ' asist' },
    { id: 'ap', q: 'Hangisi daha çok lig maçına çıktı?', sub: 'Kulüp kariyeri boyunca lig maçları', key: 'ap', fmt: v => nf.format(v) + ' maç' },
    { id: 'h', q: 'Hangisi daha uzun?', key: 'h', fmt: v => nf.format(v) + ' cm' },
    { id: 'short', q: 'Hangisi daha kısa?', key: 'h', value: p => p.h != null ? -p.h : null, fmt: (v, p) => nf.format(p.h) + ' cm' },
    { id: 'cl', q: 'Hangisi daha çok kulüpte forma giydi?', sub: 'A takım kulüpleri (altyapı ve B takımları hariç)', key: 'cl', fmt: v => nf.format(v) + ' kulüp' },
    { id: 'sl', q: "Hangisi Süper Lig'de daha çok maça çıktı?", sub: 'Tüm zamanlar · eski oyuncular dahil', key: 'sl', positive: true, fmt: v => nf.format(v) + ' Süper Lig maçı' },
    { id: 'wc', q: "Hangisi daha çok Dünya Kupası kadrosunda yer aldı?", sub: '1930-2026 · erkekler Dünya Kupası', key: 'wc', positive: true, fmt: v => v + ' Dünya Kupası' }
  ];
  const valueOf = (q, p) => q.value ? q.value(p) : (typeof p[q.key] === 'number' ? p[q.key] : null);

  function pairing(S) {
  // Returns a challenger for `stay`. The newcomer is higher or lower than the stayer with equal odds,
  // so "always keep the player on screen" is no strategy. `want` forces a direction ('up'/'down').
  // Gap between two values on a fair scale: counts and money by ratio (so 3 vs 4 cards is as close as
  // 30 vs 40 matches), birth dates in days, heights in cm.
  function gap(q, a, b) {
    if (q.key === 'b') return Math.abs(a - b) / 365;     // years
    if (q.key === 'h') return Math.abs(a - b) / 6;       // 6 cm ≈ one "step"
    return Math.abs(Math.log((Math.abs(a) + 1) / (Math.abs(b) + 1)));
  }
  // Returns a challenger for `stay` whose value is close to the stayer's: the nearest few players on one
  // side (at least minGap apart), chosen among well-known players. The side is random (higher or lower with equal odds), so
  // "always keep the player on screen" is no strategy. The longer the streak, the nearer the pick.
  function pickChallenger(q, stay, want) {
    const pool = S.pool, sv = valueOf(q, stay);
    const dir = want || (Math.random() < 0.5 ? 'up' : 'down');
    const depth = Math.min(pool.length, 550 + S.streak * 130);  // better-known players first
    const nearest = Math.max(6, 16 - S.streak);          // 16 closest at the start, 6 from streak 10
    // A minimum gap that shrinks as the streak grows: ~35% apart (or 4 cm, 3 years) on the first answers,
    // half of that at streak 7-8, and never below a quarter of it, so long streaks stay fair.
    const minGap = (q.key === 'b' ? 3 : q.key === 'h' ? 0.7 : 0.30) * Math.max(0.25, 1 - S.streak / 15);
    const onSide = p => { const v = valueOf(q, p); return dir === 'up' ? v > sv : v < sv; };
    const free = p => p.id !== stay.id && p.n.trim().toLowerCase() !== stay.n.trim().toLowerCase() && !S.used.has(p.id);
    let list = pool.slice(0, depth).filter(p => free(p) && onSide(p));
    if (!list.length) list = pool.filter(p => free(p) && onSide(p));
    if (!list.length) return null; // nobody on that side (e.g. the stayer is the top value): caller draws a new pair
    list.sort((x, y) => gap(q, valueOf(q, x), sv) - gap(q, valueOf(q, y), sv));
    const wide = list.filter(p => gap(q, valueOf(q, p), sv) >= minGap);
    if (wide.length) list = wide;
    return list[Math.floor(Math.random() * Math.min(list.length, nearest))];
  }
  const MAX_STAYS = 2;
  // Fresh pair: a new stayer (value hidden again) and a challenger for it.
  function freshPair() {
    const depth = Math.min(S.pool.length, 320 + S.streak * 110);
    for (let tries = 0; tries < 40; tries++) {
      const stay = S.pool[Math.floor(Math.random() * depth)];
      if (!stay || S.used.has(stay.id)) continue;
      const chal = pickChallenger(S.q, stay);
      if (chal) { S.used.add(stay.id); S.used.add(chal.id); return { stay, chal }; }
    }
    return null;
  }

    return {freshPair,pickChallenger,MAX_STAYS};
  }
  const api = {QUESTIONS,valueOf,pairing};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NeonHLRules = api;
})(globalThis);
