// Draft XI — denge ve doğrulama Worker'ı (Cloudflare). HENÜZ KURULMADI: deploy kullanıcının onayıyla yapılır.
//
// Sınır: maçın kendisi her zaman telefonda oynanır. Motor (engine/match.mjs) tohumlu ve tam sayılıdır; 2B saha 50 fps
// sabit adımla motorun olaylarını oynatır. Bu Worker tik başına hiçbir şey yapmaz, canlı maçın içine girmez. Yalnızca:
//   GET  /config  → motor sürümü + orta düellosu denge sabitleri (salt okunur; sürüm kontrolü ve araçlar için)
//   POST /verify  → { home, away, seed, tacticHome, tacticAway, digest? }: maçı aynı tohumla yeniden oynar;
//                   skor, özet (digest) ve gelen özetle eşleşip eşleşmediği döner (sonuç / telemetri doğrulaması)
//   POST /ab      → { home, away, tacticA, tacticB, n, seed }: aynı iki kadroyla A ve B taktiğini n maçta (en çok 40)
//                   karşılaştırır. CPU yoğun: yalnızca X-Denge-Key başlığı Worker gizli değişkeni DENGE_KEY ile eşleşirse.
// Kadro: { name, formation, slots: { slot: oyuncuId } } (turnuva ve oda sonuçlarındaki biçim).
// Bir maç yaklaşık 0,1 sn CPU: Cloudflare ücretsiz planı (istek başına 10 ms CPU) tek maçı bile kaldırmaz;
// ücretli planda wrangler.jsonc içindeki limits.cpu_ms ile çalışır. Toplu denge testleri zaten CI'da koşuyor
// (scripts/draft_xi_cross_harness.mjs), Worker ona ihtiyaç duyulmadan da iş görür.
// Yerel sınama: node scripts/test_draft_xi_denge_worker.mjs
import { simulateMatch, ENGINE_VERSION } from '../engine/match.mjs?v=18';
import { CROSS_BALANCE } from '../engine/cross-duel.mjs?v=1';
import { FORMATIONS } from '../engine/formations.mjs';
import { HAVUZ_BY_ID } from '../data/havuz-neon.mjs?v=1';

const ORIGIN = 'https://neonfootball.com';
const MAX_BODY = 16384, MAX_AB = 40;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': ORIGIN, 'cache-control': 'no-store' },
});
const fail = (status, error) => json({ ok: false, engine: ENGINE_VERSION, error }, status);

/** { name, formation, slots } → the engine's squad, or an error string */
function squad(t, label) {
  if (!t || typeof t !== 'object' || !FORMATIONS[t.formation] || !t.slots || typeof t.slots !== 'object') return `${label}: dizilis ve slots gerekli`;
  const players = {};
  for (const [slot] of FORMATIONS[t.formation]) {
    const p = HAVUZ_BY_ID[t.slots[slot]];
    if (!p) return `${label}: ${slot} için havuzda oyuncu yok`;
    players[slot] = p;
  }
  return { name: String(t.name || label).slice(0, 40), formation: t.formation, players };
}
const tactic = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : undefined);
const seedOf = (x) => (Number.isInteger(x) && x > 0 && x < 2 ** 31 ? x : null);

// constant-time string comparison for the /ab key
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function body(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function verify(b) {
  const home = squad(b.home, 'home'), away = squad(b.away, 'away'), seed = seedOf(b.seed);
  if (typeof home === 'string') return fail(400, home);
  if (typeof away === 'string') return fail(400, away);
  if (!seed) return fail(400, 'seed: pozitif tam sayı gerekli');
  const r = simulateMatch({ home, away, seed, tacticHome: tactic(b.tacticHome), tacticAway: tactic(b.tacticAway), log: true });
  const out = { ok: true, engine: ENGINE_VERSION, seed, score: r.score, digest: r.digest };
  if (b.engine && b.engine !== ENGINE_VERSION) out.engineMismatch = b.engine;
  if (typeof b.digest === 'string') out.match = b.digest === r.digest;
  return json(out);
}

function ab(b) {
  const home = squad(b.home, 'home'), away = squad(b.away, 'away'), seed = seedOf(b.seed) || 1;
  if (typeof home === 'string') return fail(400, home);
  if (typeof away === 'string') return fail(400, away);
  const n = Math.min(MAX_AB, Math.max(1, Number.parseInt(b.n, 10) || 10));
  const side = (t) => {
    const s = { n, goalsFor: 0, goalsAgainst: 0, wins: 0, draws: 0, shots: 0, crosses: 0, crossesOk: 0, headerGoals: 0, claims: 0 };
    for (let i = 0; i < n; i++) {
      // same seeds for A and B: the only difference between the two runs is the tactic
      const r = simulateMatch({ home, away, seed: seed + i * 7919, tacticHome: tactic(t), tacticAway: tactic(b.tacticAway), log: true });
      const [g, c] = r.score, m = r.stats[0];
      s.goalsFor += g; s.goalsAgainst += c; s.wins += g > c ? 1 : 0; s.draws += g === c ? 1 : 0;
      s.shots += m.shots; s.crosses += m.crosses; s.crossesOk += m.crossesOk; s.headerGoals += m.headerGoals; s.claims += r.stats[1].claims;
    }
    return s;
  };
  return json({ ok: true, engine: ENGINE_VERSION, seed, a: side(b.tacticA), b: side(b.tacticB) });
}

export default {
  async fetch(req, env = {}) {
    const { pathname } = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': ORIGIN, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type' } });
    if (pathname === '/config' && req.method === 'GET') return json({ ok: true, engine: ENGINE_VERSION, cross: CROSS_BALANCE });
    if (req.method !== 'POST' || (pathname !== '/verify' && pathname !== '/ab')) return fail(404, 'GET /config, POST /verify, POST /ab');
    if (pathname === '/ab') {
      const key = req.headers.get('x-denge-key') || '';
      if (!env.DENGE_KEY || !same(key, String(env.DENGE_KEY))) return fail(403, 'ab: anahtar gerekli');
    }
    const b = await body(req);
    if (!b || typeof b !== 'object') return fail(400, 'gövde: en çok 16 KB JSON');
    return pathname === '/verify' ? verify(b) : ab(b);
  },
};
