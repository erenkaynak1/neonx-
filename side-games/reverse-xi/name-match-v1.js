/* NEON XI — RE:VERSE name matcher. The speech recogniser runs in Turkish, so foreign names come back spelled by
   ear ("ırling holand", "kilyan embape", "cud belingım"). Both what was heard and every player name are turned
   into the same rough sound spelling, then compared (full name, surname, first name; whole spelling and the
   consonant skeleton). Data: data/names.json (scripts/build_reverse_names.py).
   window.NX_NAME_MATCH.ready → Promise; .suggest(heardTexts[], k=3) → [{ name, score }] best first. */
(() => {
  'use strict';
  const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

  // Turkish spelling (what the recogniser writes, and Turkish players' names).
  function trKey(s) {
    return String(s).toLocaleLowerCase('tr-TR')
      .replace(/ğ/g, '').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
      .replace(/ç/g, 'C').replace(/ş/g, 'S').replace(/c/g, 'J')          // C = ch sound, S = sh, J = j/dj sound
      .replace(/[^a-zCSJ ]/g, ' ');
  }
  // Foreign spelling → the same sound alphabet (English/Spanish/Portuguese/German/French/Slavic habits,
  // roughly). `ch` is ambiguous (Chelsea / Kimmich / Chiesa): chVariant picks C, S or k.
  function foreignKey(s, chVariant = 'C') {
    let t = String(s).toLowerCase().replace(/ñ/g, 'ny').replace(/ç/g, 's').replace(/ß/g, 'ss').replace(/æ/g, 'e').replace(/ø/g, 'o').replace(/ł/g, 'l')
      .replace(/[ćč]/g, 'C').replace(/š/g, 'S').replace(/ž/g, 'j').replace(/đ/g, 'J');
    t = strip(t);
    t = t.replace(/\b(\w{3,}v?i)c\b/g, '$1C')                       // Slavic -ic/-vic without the accent: Tadic, Kovacic
      .replace(/a([bdfgklmnprstvz])e\b/g, 'ey$1')                       // English a_e: Kane, Wade
      .replace(/uy/g, 'oy').replace(/ij/g, 'ay').replace(/eu/g, 'oy')     // Dutch uy/ij (Bruyne, Dijk), German eu (Neuer)
      .replace(/tsch|tch/g, 'C').replace(/sch|sh|sz/g, 'S').replace(/zh/g, 'j').replace(/ch/g, chVariant).replace(/cz/g, 'C')
      .replace(/dzh|dj|dz/g, 'J').replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck/g, 'k').replace(/qu/g, 'k').replace(/gh/g, 'g')
      .replace(/j/g, 'J').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/q/g, 'k')
      .replace(/ee|ea|ie/g, 'i').replace(/oo|ou/g, 'u').replace(/ae|ai/g, 'e').replace(/ue/g, 'u').replace(/ei/g, 'ay').replace(/au/g, 'o')
      .replace(/y(?![aeiou])/g, 'i').replace(/h\b/g, '')
      .replace(/[^a-zCSJ ]/g, ' ');
    return t;
  }
  const tidy = k => k.replace(/(.)\1+/g, '$1').replace(/\s+/g, ' ').trim();
  const skeleton = k => k.replace(/[aeiou]/g, '').replace(/(.)\1+/g, '$1');

  function jaroWinkler(a, b) {
    if (a === b) return 1;
    const la = a.length, lb = b.length;
    if (!la || !lb) return 0;
    const range = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
    const ma = new Array(la).fill(false), mb = new Array(lb).fill(false);
    let m = 0;
    for (let i = 0; i < la; i++) {
      for (let j = Math.max(0, i - range); j < Math.min(lb, i + range + 1); j++) {
        if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = true; m++; break; }
      }
    }
    if (!m) return 0;
    let t = 0, k = 0;
    for (let i = 0; i < la; i++) if (ma[i]) { while (!mb[k]) k++; if (a[i] !== b[k]) t++; k++; }
    const jaro = (m / la + m / lb + (m - t / 2) / m) / 3;
    let p = 0; while (p < 4 && a[p] === b[p]) p++;
    return jaro + p * 0.1 * (1 - jaro);
  }
  const sim = (x, y) => 0.55 * jaroWinkler(x, y) + 0.45 * jaroWinkler(skeleton(x), skeleton(y));

  let NAMES = [];
  const ready = fetch(new URL('./data/names.json?v=1', document.currentScript?.src || location.href)).then(r => r.json()).then(d => {
    NAMES = [];
    for (const [name, rec, tr] of d.names || []) {
      const keys = tr || /[ğşıçöüİ]/.test(name) ? [trKey(name)] : (/ch/i.test(name) ? ['C', 'S', 'k'].map(v => foreignKey(name, v)) : [foreignKey(name)]);
      for (const raw of new Set(keys.map(tidy))) {
        const parts = raw.split(' ');
        NAMES.push({ name, rec: rec || 0, key: raw, first: parts[0], last: parts.length > 1 ? parts.slice(1).join(' ') : '', lastWord: parts[parts.length - 1] });
      }
    }
  }).catch(() => { NAMES = []; });

  // Every spelling once (many players share a surname), with its letters counted: two words cannot be more alike than their
  // common letters allow (`ceiling`), so most of the 8,000 names are skipped without being compared. Same results as
  // comparing everything (scripts/test_reverse_tahmin.cjs), about five times faster in Chrome.
  const code = c => c === ' ' ? 0 : c === 'C' ? 27 : c === 'S' ? 28 : c === 'J' ? 29 : c.charCodeAt(0) - 96;
  const letters = s => { const a = new Uint8Array(30); for (const c of s) a[code(c)]++; return a; };
  const spelling = s => { const k = skeleton(s); return { s, k, sl: letters(s), kl: letters(k) }; };
  function ceiling(x, y, xl, yl) {
    if (x === y) return 1;
    if (!x || !y) return 0;
    let m = 0, p = 0;
    for (let i = 0; i < 30; i++) m += Math.min(xl[i], yl[i]);
    if (!m) return 0;
    const jaro = (m / x.length + m / y.length + 1) / 3;
    while (p < 4 && p < x.length && x[p] === y[p]) p++;
    return jaro + p * 0.1 * (1 - jaro);
  }
  let ROWS = null, parts = 0;
  function rows() {
    if (ROWS) return ROWS;
    const seen = new Map(), part = s => { let p = seen.get(s); if (!p) { p = { ...spelling(s), i: seen.size }; seen.set(s, p); } return p; };
    ROWS = NAMES.map(n => ({ name: n.name, rec: Math.min(n.rec, 800), key: part(n.key), lastWord: part(n.lastWord),
      first: n.last ? part(n.first) : null, last: n.last ? part(n.last) : null, ends: n.last ? part(n.first + ' ' + n.lastWord) : null }));
    parts = seen.size; return ROWS;
  }
  function suggest(heard, k = 3) {
    const texts = [...new Set((Array.isArray(heard) ? heard : [heard]).map(t => String(t || '').trim()).filter(Boolean))];
    if (!texts.length || !NAMES.length) return [];
    const list = rows(), keys = [...new Set(texts.flatMap(t => [tidy(trKey(t)), tidy(foreignKey(t))]).filter(Boolean))];
    // fame breaks near ties; it counts more when only one word was said (many players share a surname)
    const fame = keys.every(x => !x.includes(' ')) ? 9000 : 20000;
    const said = keys.map(s => ({ ...spelling(s), oneWord: !s.includes(' '), done: new Float64Array(parts).fill(-1) }));
    const best = new Map(); let bar = 0.72;   // 0.72, or the k-th best so far
    // how alike, minus `less`; 0 when it cannot beat `floor`
    const alike = (h, p, less, floor) => {
      if (h.done[p.i] >= 0) return h.done[p.i] - less;
      const top = ceiling(h.s, p.s, h.sl, p.sl);
      if (0.55 * top + 0.45 - less <= floor || 0.55 * top + 0.45 * ceiling(h.k, p.k, h.kl, p.kl) - less <= floor) return 0;
      return (h.done[p.i] = 0.55 * jaroWinkler(h.s, p.s) + 0.45 * jaroWinkler(h.k, p.k)) - less;
    };
    for (const n of list) {
      const extra = n.rec / fame, floor = bar - extra - 1e-12; let b = floor;
      for (const h of said) {
        b = Math.max(b, alike(h, n.key, 0, b));
        if (h.oneWord) {  // people often say the surname only ("Haaland"), the first name ("Vinicius") or a one-word name ("Pedri")
          b = Math.max(b, alike(h, n.lastWord, 0.02, b));
          if (n.last) { b = Math.max(b, alike(h, n.last, 0.02, b)); b = Math.max(b, alike(h, n.first, 0.04, b)); }
        } else if (n.last) { b = Math.max(b, alike(h, n.ends, 0.01, b)); b = Math.max(b, alike(h, n.last, 0.02, b)); }
      }
      const s = b + extra;
      if (b > floor && s > 0.72 && s > (best.get(n.name) || 0)) {
        best.set(n.name, s);
        if (best.size >= k) bar = Math.max(0.72, [...best.values()].sort((x, y) => y - x)[k - 1]);
      }
    }
    return [...best].map(([name, s]) => ({ name, score: Math.round(s * 1000) / 1000 })).sort((a, b) => b.score - a.score).slice(0, k);
  }
  // Full names of the list, and surnames of its well-known players: used to tell another footballer from a spelling slip
  const plain = s => strip(String(s || '').toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/ß/g, 'ss')).replace(/[^a-z0-9]/g, '');
  let full = null, last = null;
  function isPlayer(text, fullName = false) {
    if (!NAMES.length) return false;
    if (!full) { full = new Set(); last = new Set(); for (const { name, rec } of NAMES) { full.add(plain(name)); if (rec >= 250) last.add(plain(name.split(/\s+/).pop())); } }
    const t = plain(text); return full.has(t) || (!fullName && last.has(t));
  }
  window.NX_NAME_MATCH = { ready, suggest, isPlayer, _keys: { trKey, foreignKey, tidy } };
})();
