// Firebase Realtime Database kurallarını emülatörsüz değerlendirir: ayrıştırma, tip denetimi, okuma ve yazma kararı. Bağımlılık yok.
// Dil ve sıkı tip davranışı, canlı Firebase'den kaydedilmiş 186 örnekle karşılaştırıldı (goldibex/targaryen fixtures.json, ISC): 186/186.
import { readFileSync } from 'node:fs';
const STR = { contains: ['string'], beginsWith: ['string'], endsWith: ['string'], replace: ['string', 'string'], toLowerCase: [], toUpperCase: [], matches: ['RegExp'] };
const STR_RET = { replace: 'string', toLowerCase: 'string', toUpperCase: 'string' };
const SNAP = { val: [[], 'primitive'], child: [['string'], 'Snap'], parent: [[], 'Snap'], hasChild: [['string'], 'boolean'], hasChildren: ['keys', 'boolean'], exists: [[], 'boolean'], getPriority: [[], 'any'], isNumber: [[], 'boolean'], isString: [[], 'boolean'], isBoolean: [[], 'boolean'] };
const QUERY = { orderByKey: 'boolean', orderByPriority: 'boolean', orderByValue: 'boolean', orderByChild: 'string', startAt: 'primitive', endAt: 'primitive', equalTo: 'primitive', limitToFirst: 'number', limitToLast: 'number' };
const fuzzy = (t) => t === 'any' || t === 'primitive';
const typeOf = (v) => v === null || v === undefined ? 'null' : v instanceof RegExp ? 'RegExp' : typeof v;
export class RuleError extends Error {}
const bad = (m) => { throw new RuleError(m); };

/* ---------- 1. ayrıştırıcı (Pratt) + tip çıkarımı ---------- */
const BP = { '||': 1, '&&': 2, '==': 3, '!=': 3, '===': 3, '!==': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_$][\w$]*)|(\*\*|===|!==|==|!=|<=|>=|&&|\|\||[-+*/%!<>()[\].,?:]))/y;
function regexLit(body, flags) {
  if (flags && flags !== 'i') bad('yalnız i bayrağı desteklenir');
  const core = body.replace(/^\^/, '').replace(/(^|[^\\])\$$/, '$1');
  let set = false;
  for (let i = 0; i < core.length; i++) {
    const c = core[i];
    if (c === '\\') { if (/[1-9bB]/.test(core[i + 1] || '')) bad('regex: \\' + core[i + 1]); i++; continue; }
    if (set) { if (c === ']') set = false; continue; }
    if (c === '[') { set = true; if (core[i + 1] === '^') i++; continue; }
    if (c === '^' || c === '$') bad('regex: ^ yalnız başta, $ yalnız sonda');
    if (c === '(' && core[i + 1] === '?') bad('regex: (? desteklenmez');
  }
  if (/\(\||\|\)|\|\||^\||\|$/.test(core.replace(/\\./g, '_'))) bad('regex: boş seçenek');
  return new RegExp(body, flags);
}
export function parse(src, vars, write) {
  src = String(src);
  let pos = 0, tok;
  const next = () => {
    TOKEN.lastIndex = pos; const m = TOKEN.exec(src);
    if (!m) { if (src.slice(pos).trim()) bad('beklenmeyen: ' + src.slice(pos, pos + 12)); return (tok = { t: 'end' }); }
    pos = TOKEN.lastIndex;
    tok = m[1] ? { t: 'num', v: +m[1] } : m[2] ? { t: 'str', v: JSON.parse('"' + m[2].slice(1, -1).replace(/\\'/g, "'").replace(/(^|[^\\])"/g, '$1\\"') + '"') } : m[3] ? { t: 'id', v: m[3] } : { t: 'op', v: m[4] };
    return tok;
  };
  const eat = (v) => { if (tok.t !== 'op' || tok.v !== v) bad(`"${v}" bekleniyordu`); next(); };
  const scope = { auth: 'any', root: 'Snap', data: 'Snap', now: 'number', query: 'Query', ...(write ? { newData: 'Snap' } : {}) };
  for (const v of vars) scope[v] = 'string';
  const need = (t, allowed, strict) => { if (allowed.includes(t)) return; if (!strict && fuzzy(t)) return; bad(`tip: ${allowed.join('|')} bekleniyordu, ${typeof t === 'object' ? 'işlev' : t} geldi`); };
  function primary() {
    const k = tok;
    if (k.t === 'num') { next(); return { k: 'lit', v: k.v, ty: 'number' }; }
    if (k.t === 'str') { next(); return { k: 'lit', v: k.v, ty: 'string' }; }
    if (k.t === 'id') {
      next();
      if (k.v === 'true' || k.v === 'false') return { k: 'lit', v: k.v === 'true', ty: 'boolean' };
      if (k.v === 'null') return { k: 'lit', v: null, ty: 'null' };
      if (!Object.hasOwn(scope, k.v)) bad(`${k.v} tanımsız`);
      return { k: 'id', n: k.v, ty: scope[k.v] };
    }
    if (k.v === '(') { next(); const e = expr(0); eat(')'); return e; }
    if (k.v === '[') { next(); const el = []; while (tok.v !== ']') { el.push(expr(0)); if (tok.v === ',') next(); else break; } eat(']'); return { k: 'arr', el, ty: 'array' }; }
    if (k.v === '!') { next(); const a = unary(); need(a.ty, ['boolean'], true); return { k: 'not', a, ty: 'boolean' }; }
    if (k.v === '-') { next(); const a = unary(); need(a.ty, ['number']); return { k: 'neg', a, ty: 'number' }; }
    if (k.v === '/') { // düzenli ifade
      let i = pos, set = false; for (; i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === '[') set = true; else if (src[i] === ']') set = false; else if (src[i] === '/' && !set) break; }
      const body = src.slice(pos, i), fl = /^[a-z]*/.exec(src.slice(i + 1))[0]; pos = i + 1 + fl.length; next();
      return { k: 'lit', v: regexLit(body, fl), ty: 'RegExp' };
    }
    return bad('ifade bekleniyordu');
  }
  function unary() { return postfix(primary()); }
  function postfix(o) {
    for (;;) {
      if (tok.v === '.' && tok.t === 'op') { next(); if (tok.t !== 'id') bad('özellik adı bekleniyordu'); const n = tok.v; next(); o = member(o, { k: 'lit', v: n, ty: 'string' }); }
      else if (tok.v === '[' && tok.t === 'op') { next(); const p = expr(0); eat(']'); o = member(o, p); }
      else if (tok.v === '(' && tok.t === 'op') { next(); const a = []; while (tok.v !== ')') { a.push(expr(0)); if (tok.v === ',') next(); else break; } eat(')'); o = call(o, a); }
      else return o;
    }
  }
  const propType = (ot, n) => ot === 'string' ? (n === 'length' ? 'number' : Object.hasOwn(STR, n) ? { args: STR[n], ret: STR_RET[n] || 'boolean' } : null)
    : ot === 'Snap' ? (Object.hasOwn(SNAP, n) ? { args: SNAP[n][0], ret: SNAP[n][1] } : null) : ot === 'Query' ? (Object.hasOwn(QUERY, n) ? QUERY[n] : null) : null;
  function member(o, p) {
    need(o.ty, ['Query', 'Snap', 'string']);
    const ot = o.ty === 'primitive' ? 'string' : o.ty;
    if (ot === 'any') return { k: 'mem', o, p, ty: 'any' };
    if (p.k !== 'lit') bad('geçersiz özellik erişimi');
    const ty = propType(ot, p.v); if (ty === null) bad(`böyle bir özellik yok: ${p.v}`);
    return { k: 'mem', o, p, ty };
  }
  function call(f, a) {
    let sig = f.ty;
    if (fuzzy(sig)) { if (f.k !== 'mem' || f.p.k !== 'lit') bad('işlev değil'); sig = propType('string', f.p.v); }
    if (!sig || typeof sig !== 'object') bad('işlev değil');
    if (sig.args === 'keys') { if (a.length > 1) bad('hasChildren tek dizi alır'); if (a[0]) { if (a[0].k !== 'arr' || !a[0].el.length) bad('hasChildren dolu dizi ister'); a[0].el.forEach((e) => need(e.ty, ['string'])); } }
    else { if (sig.args.length !== a.length) bad('argüman sayısı'); a.forEach((x, i) => need(x.ty, [sig.args[i]])); }
    return { k: 'call', f, a, ty: sig.ret };
  }
  function expr(min) {
    let l = unary();
    for (;;) {
      if (tok.t === 'op' && tok.v === '?' && min <= 0) {
        need(l.ty, ['boolean'], true); next(); const a = expr(0); eat(':'); const b = expr(0);
        const pr = (t) => ['string', 'number', 'boolean', 'null', 'primitive'].includes(t);
        l = { k: 'cond', c: l, a, b, ty: a.ty === b.ty ? a.ty : pr(a.ty) && pr(b.ty) ? 'primitive' : 'any' }; continue;
      }
      const p = tok.t === 'op' ? BP[tok.v] : 0;
      if (!p || p <= min) return l;
      const op = tok.v; next(); const r = expr(p);
      if (p <= 2) { need(l.ty, ['boolean'], true); need(r.ty, ['boolean'], true); l = { k: 'log', op, l, r, ty: 'boolean' }; }
      else if (p === 3) { const T = ['string', 'number', 'boolean', 'null']; need(l.ty, T); need(r.ty, T); l = { k: 'bin', op, l, r, ty: 'boolean' }; }
      else if (p === 4) { const T = ['string', 'number', 'null']; need(l.ty, T); need(r.ty, T); if (!fuzzy(l.ty) && !fuzzy(r.ty) && l.ty !== r.ty) bad('farklı tipler karşılaştırılamaz'); l = { k: 'bin', op, l, r, ty: 'boolean' }; }
      else if (op === '+') { const T = ['string', 'number']; need(l.ty, T); need(r.ty, T); l = { k: 'bin', op, l, r, ty: l.ty === 'string' || r.ty === 'string' ? 'string' : l.ty === 'number' && r.ty === 'number' ? 'number' : 'primitive' }; }
      else { need(l.ty, ['number']); need(r.ty, ['number']); l = { k: 'bin', op, l, r, ty: 'number' }; }
    }
  }
  next(); const e = expr(0); if (tok.t !== 'end') bad('fazladan içerik'); need(e.ty, ['boolean'], true);
  return e;
}

/* ---------- 2. sıkı değerlendirme (tip hatası => istisna => kural reddeder) ---------- */
const str = (v) => typeof v === 'string' ? v : bad(`${v} metin değil`);
const strFn = { contains: (s, a) => s.includes(str(a)), beginsWith: (s, a) => s.startsWith(str(a)), endsWith: (s, a) => s.endsWith(str(a)), replace: (s, a, b) => s.split(str(a)).join(str(b)), toLowerCase: (s) => s.toLowerCase(), toUpperCase: (s) => s.toUpperCase(), matches: (s, r) => r.test(s) };
export function evaluate(n, S) {
  switch (n.k) {
    case 'lit': return n.v;
    case 'id': return S[n.n] === undefined ? null : S[n.n];
    case 'arr': return n.el.map((e) => evaluate(e, S));
    case 'not': return !evaluate(n.a, S);
    case 'neg': { const v = evaluate(n.a, S); return typeof v === 'number' ? -v : bad('- yalnız sayı'); }
    case 'log': return n.op === '&&' ? evaluate(n.l, S) && evaluate(n.r, S) : evaluate(n.l, S) || evaluate(n.r, S);
    case 'cond': return evaluate(n.c, S) === true ? evaluate(n.a, S) : evaluate(n.b, S);
    case 'mem': { // yalın özellik (işlev değil)
      const o = evaluate(n.o, S), p = evaluate(n.p, S);
      if (o === null || o === undefined) return null;
      if (typeof o === 'string') return p === 'length' ? o.length : bad('özellik yok: ' + p);
      return typeof o === 'object' && Object.hasOwn(o, p) ? o[p] ?? null : null;
    }
    case 'call': {
      const a = n.a.map((x) => evaluate(x, S)), o = evaluate(n.f.o, S), f = evaluate(n.f.p, S);
      if (typeof o === 'string' && Object.hasOwn(strFn, f)) return strFn[f](o, ...a);
      if (o instanceof Snap && Object.hasOwn(SNAP, f)) return o[f](...a);
      return bad(`${f} işlev değil`);
    }
    case 'bin': {
      const l = evaluate(n.l, S), r = evaluate(n.r, S), tl = typeOf(l), tr = typeOf(r), op = n.op;
      const both = (T) => { if (!T.includes(tl) || !T.includes(tr)) bad(`${op}: ${tl} / ${tr}`); };
      if (op === '==' || op === '===') return l === r; if (op === '!=' || op === '!==') return l !== r;
      if (op === '+') { both(['string', 'number']); return l + r; }
      if ('-*/%'.includes(op)) { both(['number']); return op === '-' ? l - r : op === '*' ? l * r : op === '%' ? l % r : r === 0 ? NaN : l / r; }
      both(['string', 'number', 'null']); if (tl !== tr) bad(`${op}: farklı tipler`);
      return op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l <= r : l >= r;
    }
  }
  return bad('düğüm: ' + n.k);
}

/* ---------- 3. veri ağacı ---------- */
const split = (p) => String(p).split('/').filter(Boolean);
const at = (tree, parts) => parts.reduce((x, k) => (x !== null && typeof x === 'object' && Object.hasOwn(x, k) ? x[k] : null), tree) ?? null;
export function clean(v, now, old = null) { // null ve boş dalları at, sunucu değerlerini çöz
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return v;
  if (v['.sv'] !== undefined) { if (v['.sv'] === 'timestamp') return now; const inc = v['.sv'].increment; if (typeof inc === 'number') return (typeof old === 'number' ? old : 0) + inc; bad('bilinmeyen .sv'); }
  const o = {}; for (const [k, x] of Object.entries(v)) { if (/[.#$[\]/]/.test(k)) bad('geçersiz anahtar: ' + k); const c = clean(x, now, at(old, [k])); if (c !== null) o[k] = c; }
  return Object.keys(o).length ? o : null;
}
function put(tree, parts, v) { // değişmez yazma
  if (!parts.length) return v;
  const [k, ...rest] = parts, base = tree !== null && typeof tree === 'object' ? { ...tree } : {};
  const c = put(Object.hasOwn(base, k) ? base[k] : null, rest, v);
  if (c === null) delete base[k]; else Object.defineProperty(base, k, { value: c, enumerable: true, configurable: true, writable: true });
  return Object.keys(base).length ? base : null;
}
export class Snap {
  constructor(tree, parts = []) { this.t = tree; this.p = parts; }
  raw() { return at(this.t, this.p); }
  val() { return this.raw(); }
  child(p) { return new Snap(this.t, this.p.concat(split(str(p)))); }
  parent() { return this.p.length ? new Snap(this.t, this.p.slice(0, -1)) : bad('kökün üstü yok'); }
  exists() { return this.raw() !== null; }
  hasChild(p) { return split(str(p)).length > 0 && this.child(p).exists(); }
  hasChildren(keys) { const v = this.raw(); return keys ? keys.every((k) => this.hasChild(k)) : v !== null && typeof v === 'object'; }
  getPriority() { return null; }
  isNumber() { return typeof this.raw() === 'number'; }
  isString() { return typeof this.raw() === 'string'; }
  isBoolean() { return typeof this.raw() === 'boolean'; }
}

/* ---------- 4. kural ağacı ve işlemler ---------- */
const KINDS = ['.read', '.write', '.validate'];
export function compile(rules, path = [], vars = []) {
  const n = { kids: Object.create(null), wild: null, name: path.at(-1) || '', r: {} };
  for (const [k, v] of Object.entries(rules)) {
    try {
      if (KINDS.includes(k)) n.r[k] = { src: String(v), ast: parse(v, vars, k !== '.read') };
      else if (k === '.indexOn') continue;
      else if (k.startsWith('.')) bad('bilinmeyen kural ' + k);
      else if (k.startsWith('$')) { if (n.wild) bad('aynı düzeyde iki $'); if (vars.includes(k)) bad('aynı $ adı iki kez'); n.wild = compile(v, [...path, k], [...vars, k]); }
      else n.kids[k] = compile(v, [...path, k], vars);
    } catch (e) { if (e.where) throw e; e.where = [...path, k].join('/'); e.message = e.where + ': ' + e.message; throw e; }
  }
  return n;
}
const down = (node, key, S) => { const c = node && (node.kids[key] || node.wild); return c ? [c, c === node.wild ? { ...S, [c.name]: key } : S] : [null, S]; };
export class RulesDB {
  constructor(doc, data = null, now = Date.now()) { this.rules = doc.kids ? doc : compile(doc.rules); this.now = now; this.data = clean(data, now); }
  run(node, kind, S, at_, log) {
    const rule = node.r[kind]; if (!rule) return null;
    let ok = false, err = null; try { ok = evaluate(rule.ast, S) === true; } catch (e) { if (!(e instanceof RuleError)) throw e; err = e.message; }
    log.push({ path: '/' + at_.join('/'), kind, ok, err, src: rule.src }); return ok;
  }
  read(auth, path, query = {}) {
    const parts = split(path), log = [], q = { orderByKey: !('orderByChild' in query || 'orderByValue' in query || 'orderByPriority' in query), orderByValue: false, orderByPriority: false, orderByChild: null, startAt: null, endAt: null, equalTo: null, limitToFirst: null, limitToLast: null, ...query };
    let node = this.rules, S = { auth, now: this.now, root: new Snap(this.data), query: q };
    for (let i = 0; node; i++) {
      if (this.run(node, '.read', { ...S, data: new Snap(this.data, parts.slice(0, i)) }, parts.slice(0, i), log)) return { ok: true, log, val: at(this.data, parts) };
      if (i === parts.length) break; [node, S] = down(node, parts[i], S);
    }
    return { ok: false, log };
  }
  one(auth, parts, next) { // tek konum: .write yukarıdan aşağı, .validate yol boyunca + altında
    const log = []; let node = this.rules, S = { auth, now: this.now, root: new Snap(this.data) }, allowed = false, valid = true;
    const step = (nd, st, p) => ({ ...st, data: new Snap(this.data, p), newData: new Snap(next, p) });
    for (let i = 0; node; i++) {
      const p = parts.slice(0, i), st = step(node, S, p);
      if (!allowed && this.run(node, '.write', st, p, log)) allowed = true;
      if (at(next, p) !== null && this.run(node, '.validate', st, p, log) === false) valid = false;
      if (i === parts.length) break; [node, S] = down(node, parts[i], S);
    }
    const walk = (nd, st, p) => { const v = at(next, p); if (v === null || typeof v !== 'object') return; for (const k of Object.keys(v)) { const [c, s2] = down(nd, k, st); if (!c) continue; const q = [...p, k]; if (this.run(c, '.validate', step(c, s2, q), q, log) === false) valid = false; walk(c, s2, q); } };
    if (node) walk(node, S, parts);
    return { ok: allowed && valid, allowed, valid, log };
  }
  update(auth, base, patch, { commit = true } = {}) {
    let next = this.data; const keys = Object.keys(patch).map((k) => [...split(base), ...split(k)]);
    keys.forEach((parts, i) => { next = put(next, parts, clean(Object.values(patch)[i], this.now, at(this.data, parts))); });
    const rs = keys.map((parts) => this.one(auth, parts, next)), ok = rs.every((r) => r.ok);
    if (ok && commit) this.data = next;
    return { ok, log: rs.flatMap((r) => r.log), parts: rs };
  }
  set(auth, path, value, opt) { return this.update(auth, '', { [path]: value }, opt); }
}
/** kural dosyasını okur: Firebase yorum satırlarını kabul eder, JSON etmez */
export const kuralDosyasi = (yol) => JSON.parse(readFileSync(yol, 'utf8').split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n')).rules;
