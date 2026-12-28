// Question pools inside the store app (side-games/nx-havuz-v1.mjs): the game starts at once with what it has, a newer
// pool from the site is used from the next start, and anything doubtful (offline, wrong hash, other schema) is ignored.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { havuz, havuzTazele, uygulamada } from '../side-games/nx-havuz-v1.mjs';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const store = new Map(), cache = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
globalThis.caches = { open: async () => ({ match: async (k) => cache.get(k)?.clone(), put: async (k, r) => { cache.set(k, r); } }) };
const zaman = []; globalThis.setTimeout = (f) => { zaman.push(f); return zaman.length; };
const ESKI = [{ id: 1 }], YENI = [{ id: 1 }, { id: 2 }], yeniMetin = JSON.stringify(YENI);
const PAKET = { havuzlar: { x: { v: 10, sema: 1, yol: 'x/x.json', sha: 'a' } } };
let site = null, govde = yeniMetin, istek = [];
globalThis.fetch = async (u) => {
  istek.push(String(u));
  if (String(u).startsWith('file:')) return new Response(JSON.stringify(PAKET));
  if (!site) throw new TypeError('offline');
  return String(u).endsWith('havuz-surum.json') ? new Response(JSON.stringify(site)) : new Response(govde);
};
const paketten = async () => ESKI, gecerli = (d) => Array.isArray(d) && d.length > 0;
const liste = (o = {}) => ({ havuzlar: { x: { v: 11, sema: 1, yol: 'x/x.json', sha: sha(yeniMetin), ...o } } });

// the web site: always its own files, no extra request
for (const [adres, app] of [['https://neonfootball.com/side-games/fethet/', false], ['http://localhost:8080/', false], ['https://localhost/side-games/fethet/', true], ['capacitor://localhost/', true]])
  assert.equal(uygulamada({ location: new URL(adres) }), app, adres);
assert.equal(uygulamada(), false);
assert.equal(await havuz('x', paketten, gecerli), ESKI);
assert.equal(istek.length, 0);

globalThis.location = new URL('https://localhost/side-games/fethet/index.html');
assert.equal(uygulamada(), true);
// offline: starts with the bundled copy, the background check fails quietly
assert.equal(await havuz('x', paketten, gecerli), ESKI);
await zaman.pop()();
// wrong hash (a CDN still serving the old file), other schema, invalid data, same version, odd path: nothing changes
for (const [l, g] of [[liste({ sha: 'b' }), yeniMetin], [liste({ sema: 2 }), yeniMetin], [liste({ sha: sha('[]') }), '[]'], [liste({ v: 10 }), yeniMetin], [liste({ yol: '../x.json' }), yeniMetin], [{}, yeniMetin]]) {
  site = l; govde = g;
  assert.equal(await havuzTazele('x', gecerli), null);
  assert.equal(store.size + cache.size, 0);
}
// a good update: this start keeps the old data, the next one has the new data
site = liste(); govde = yeniMetin;
assert.equal(await havuz('x', paketten, gecerli), ESKI);
assert.deepEqual(await havuzTazele('x', gecerli), YENI);
assert.deepEqual(await havuz('x', paketten, gecerli), YENI);
istek = []; assert.equal(await havuzTazele('x', gecerli), null, 'already up to date');
assert.equal(istek.length, 1, 'only the small list is read when nothing is new');
site = null; assert.deepEqual(await havuz('x', paketten, gecerli), YENI, 'offline after the update');
// an app update that carries newer data wins over the old download
PAKET.havuzlar.x.v = 12;
const sonraki = await import('../side-games/nx-havuz-v1.mjs?guncelleme');   // the bundled list is read once per page load
assert.equal(await sonraki.havuz('x', paketten, gecerli), ESKI);
assert.equal(store.size, 0);
// storage that throws never stops the game
store.set('nxHavuz:x', JSON.stringify({ v: 11, sema: 1 }));
globalThis.caches = { open: async () => { throw new Error('no storage'); } };
assert.equal(await havuz('x', paketten, gecerli), ESKI);
console.log('question pools: refresh, checks and fallbacks OK');
