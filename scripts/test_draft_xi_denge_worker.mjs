// Draft XI denge / doğrulama Worker'ı (draft-xi/edge/denge-worker.mjs), Cloudflare'a kurmadan, Node'un Request/Response'u ile.
// Doğrular: /config motor sürümünü verir; /verify aynı tohumla telefonun oynadığı maçı birebir yeniden üretir (skor + özet);
// bozuk istekler 400; /ab anahtarsız 403, anahtarla iki taktiği aynı tohumlarla karşılaştırır.
import assert from 'node:assert/strict';
import worker from '../draft-xi/edge/denge-worker.mjs';
import { simulateMatch, ENGINE_VERSION } from '../draft-xi/engine/match.mjs?v=21';
import { HAVUZ } from '../draft-xi/data/havuz-neon.mjs?v=1';
import { FORMATIONS } from '../draft-xi/engine/formations.mjs';
import { planTaktik } from '../draft-xi/ui/ortak.mjs?v=7';

const clubs = {}; for (const p of HAVUZ) (clubs[p.club] ||= []).push(p);
const big = Object.keys(clubs).filter((c) => clubs[c].length >= 15).sort();
const lv = (p) => Object.values(p.attrs).reduce((x, y) => x + y, 0);
// the tournament / room format: { name, formation, slots: { slot: id } }
function takim(club, formation) {
  const used = new Set(), slots = {};
  for (const [slot, , m] of FORMATIONS[formation]) {
    let c = clubs[club].filter((p) => !used.has(p.id) && p.positions.includes(m));
    if (!c.length) c = clubs[club].filter((p) => !used.has(p.id) && (m === 'GK') === p.positions.includes('GK'));
    const p = c.sort((x, y) => lv(y) - lv(x))[0]; used.add(p.id); slots[slot] = p.id;
  }
  return { name: club, formation, slots };
}
const players = (t) => ({ name: t.name, formation: t.formation, players: Object.fromEntries(Object.entries(t.slots).map(([s, id]) => [s, HAVUZ.find((p) => p.id === id)])) });
const call = async (path, { method = 'POST', body, headers = {}, env } = {}) => {
  const res = await worker.fetch(new Request('https://denge.test' + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body == null ? undefined : JSON.stringify(body) }), env);
  return { status: res.status, cors: res.headers.get('access-control-allow-origin'), j: await res.json() };
};

const home = takim(big[2], '4-3-3'), away = takim(big[9], '4-2-3-1');
const tacticHome = planTaktik('kanat'), tacticAway = planTaktik('dengeli');

const cfg = await call('/config', { method: 'GET' });
assert.equal(cfg.status, 200); assert.equal(cfg.j.engine, ENGINE_VERSION); assert.ok(cfg.j.cross && cfg.j.cross.aerialB > 0, 'cross balance constants exposed');
assert.equal(cfg.cors, 'https://neonfootball.com');

// the phone's match, replayed at the edge: same score, same digest
const local = simulateMatch({ home: players(home), away: players(away), seed: 4242, tacticHome, tacticAway });
assert.equal((await call('/verify', { body: {} })).status, 403);
const verify = (path, opts) => call(path, {...opts, headers:{'x-denge-key':'test'}, env:{DENGE_KEY:'test'}});
const v = await verify('/verify', { body: { home, away, seed: 4242, tacticHome, tacticAway, digest: local.digest, engine: ENGINE_VERSION } });
assert.equal(v.status, 200); assert.deepEqual(v.j.score, local.score); assert.equal(v.j.digest, local.digest); assert.equal(v.j.match, true); assert.equal(v.j.engineMismatch, undefined);
const previous = await verify('/verify', { body: { home, away, seed: 4242, tacticHome, tacticAway, digest: local.digest, engine: '0.7.1' } });
assert.equal(previous.j.engineMismatch, '0.7.1', 'aynı özet eski motor sürümünü gizlememeli');
const tampered = await verify('/verify', { body: { home, away, seed: 4242, tacticHome, tacticAway, digest: 'deadbeef', engine: '0.5.5' } });
assert.equal(tampered.j.match, false, 'a result that was not played by this engine is caught'); assert.equal(tampered.j.engineMismatch, '0.5.5');

// bad requests
assert.equal((await verify('/verify', { body: { home, away } })).status, 400, 'no seed');
assert.equal((await verify('/verify', { body: { home: { ...home, slots: { ...home.slots, GK: 'yok' } }, away, seed: 1 } })).status, 400, 'unknown player');
assert.equal((await verify('/verify', { body: { home: { ...home, formation: '1-1-8' }, away, seed: 1 } })).status, 400, 'unknown formation');
assert.equal((await call('/nope', { method: 'GET' })).status, 404);
const big16 = await worker.fetch(new Request('https://denge.test/verify', { method: 'POST', headers:{'x-denge-key':'test'}, body: 'x'.repeat(20000) }), {DENGE_KEY:'test'});
assert.equal(big16.status, 400, 'body over 16 KB refused');

// A/B: needs the key; same tactic on both arms gives identical numbers (same seeds), different tactics differ
assert.equal((await call('/ab', { body: { home, away, n: 2 } })).status, 403, 'no key, no CPU-heavy batch');
assert.equal((await call('/ab', { body: { home, away, n: 2 }, headers: { 'x-denge-key': 'yanlis' }, env: { DENGE_KEY: 'dogru-anahtar' } })).status, 403);
const env = { DENGE_KEY: 'dogru-anahtar' }, headers = { 'x-denge-key': 'dogru-anahtar' };
const same = await call('/ab', { body: { home, away, tacticA: tacticHome, tacticB: tacticHome, tacticAway, n: 3, seed: 9 }, env, headers });
assert.equal(same.status, 200); assert.deepEqual(same.j.a, same.j.b, 'A = B when the tactic is the same');
const diff = await call('/ab', { body: { home, away, tacticA: planTaktik('kanat'), tacticB: planTaktik('kontra'), tacticAway, n: 3, seed: 9 }, env, headers });
assert.notDeepEqual(diff.j.a, diff.j.b, 'different tactics give different numbers');
const capped = await call('/ab', { body: { home, away, n: 999 }, env, headers });
assert.equal(capped.j.a.n, 40, 'batch capped at 40 matches');

console.log(`draft xi denge worker ok · motor ${ENGINE_VERSION} · /verify skor ${v.j.score.join('-')} özet ${v.j.digest} · A/B kanat ${diff.j.a.crosses} orta, kontra ${diff.j.b.crosses} orta (3 maç)`);
