// '@firebase/rules-unit-testing' ile 'firebase/database'in kural testlerinde kullanılan kısmı, motor.mjs üstünde: ağ, Java ve paket gerekmez.
// Emülatör için yazılmış bir testi değiştirmeden çalıştırmak için: node --import ./scripts/kurallar/emulatorsuz.mjs scripts/test_moderation_rules.mjs
import { RulesDB, clean, compile } from './motor.mjs';

const parca = (p) => String(p || '').split('/').filter(Boolean);
const koy = (agac, ps, v) => { if (!ps.length) return v; const o = agac && typeof agac === 'object' ? { ...agac } : {}, c = koy(o[ps[0]], ps.slice(1), v); if (c === null) delete o[ps[0]]; else o[ps[0]] = c; return Object.keys(o).length ? o : null; };
const al = (agac, ps) => ps.reduce((x, k) => (x && typeof x === 'object' ? x[k] : null) ?? null, agac);
const ret = (yol) => Object.assign(new Error('PERMISSION_DENIED: Permission denied /' + yol), { code: 'PERMISSION_DENIED' });

/** rules: kural dosyasının metni ya da derlenmiş kurallar */
export async function initializeTestEnvironment({ database: { rules } }) {
  const db = new RulesDB(typeof rules === 'string' ? compile(JSON.parse(rules.split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n')).rules) : rules);
  const baglam = (auth) => ({ database: () => ({ db, auth }) });
  return { authenticatedContext: (uid, jeton = {}) => baglam({ uid, token: jeton }), unauthenticatedContext: () => baglam(null), withSecurityRulesDisabled: (f) => f({ database: () => ({ db, yonetici: true }) }),
    clearDatabase: async () => { db.data = null; }, cleanup: async () => {} };
}
export const assertSucceeds = (p) => p;
export async function assertFails(p) { try { await p; } catch (e) { if (e.code === 'PERMISSION_DENIED') return e; throw e; } throw new Error('Reddedilmesi gereken iş kabul edildi'); }

let no = 0;
export const ref = (d, yol) => { if (yol === '' || /[.#$[\]]/.test(yol ?? '')) throw new Error('geçersiz yol: "' + yol + '"'); return yer(d, yol); };   // gerçek SDK gibi
const yer = (d, yol = '') => ({ d, yol: parca(yol).join('/'), get key() { return parca(yol).at(-1) ?? null; } });
export const child = (r, yol) => yer(r.d, r.yol + '/' + yol);
export async function update(r, degisen) {
  const { db, auth, yonetici } = r.d; db.now = Date.now();
  if (yonetici) { for (const [k, v] of Object.entries(degisen)) { const ps = [...parca(r.yol), ...parca(k)]; db.data = koy(db.data, ps, clean(v, db.now, al(db.data, ps))); } return; }
  if (!db.update(auth, r.yol, degisen).ok) throw ret(r.yol);
}
export const set = (r, v) => (r.yol ? update(yer(r.d), { [r.yol]: v }) : kokeYaz(r, v));
const kokeYaz = async (r, v) => { const { db, auth, yonetici } = r.d; db.now = Date.now(); if (yonetici) db.data = clean(v, db.now); else if (!db.update(auth, '', { '': v }).ok) throw ret(''); };
export const remove = (r) => set(r, null);
export async function get(r) {
  const { db, auth, yonetici } = r.d; db.now = Date.now(); const s = yonetici ? { ok: true, val: al(db.data, parca(r.yol)) } : db.read(auth, r.yol, r.sorgu || {});
  if (!s.ok) throw ret(r.yol); return { key: r.key, exists: () => s.val !== null, val: () => s.val };
}
export const push = (r, v) => { const n = child(r, '-sahte' + String(++no).padStart(6, '0')); return v === undefined ? n : set(n, v).then(() => n); };
export const serverTimestamp = () => ({ '.sv': 'timestamp' }), increment = (n) => ({ '.sv': { increment: n } });
