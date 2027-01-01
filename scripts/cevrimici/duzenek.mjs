// Çevrimiçi maç düzeneği: oyunun gerçek sayfalarını iki ya da daha çok "telefonda" (ayrı tarayıcı bağlamı) açar, Firebase yerine
// bellekteki bir veri tabanını koyar. Dış ağa hiç çıkmaz; canlı veriye dokunmaz.
//
//   const k = await kur({ degistir: { 'social/match-forfeit-v1.js': [['GRACE_MS = 45000', 'GRACE_MS = 4000']] } });
//   const ali = await k.oyuncu('u1', 'Ali'); const p = await ali.sayfa('side-games/football-xox/index.html?nxAuto=1&…');
//   await kop(p, 4000)      bağlantı 4 saniyeliğine düşer      · await oldur(p)      uygulama kapanır, hiçbir şey yollayamaz
//   k.s.get('rooms/XOX-4321')   veri tabanından okur           · k.s.set(yol, değer)
//
// Her okuma ve yazma security/database.rules.json kurallarından geçer (scripts/kurallar/motor.mjs); reddedilen iş canlıdaki gibi
// PERMISSION_DENIED alır ve redler listesine yazılır. Sınırlar: gecikme ve gerçek SDK'nın yeniden bağlanma süresi yoktur.
// Gerekenler: playwright ve Chrome (CHROMIUM_PATH, yoksa /usr/bin/google-chrome).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RulesDB, compile, kuralDosyasi } from '../kurallar/motor.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const KOK = fileURLToPath(new URL('../../', import.meta.url)), SAHTE = fileURLToPath(new URL('./sahte-firebase/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/json' };

// ── ağaç işlemleri (Realtime Database gibi: null ve boş düğüm yoktur) ──
const parca = (p) => String(p || '').split('/').filter(Boolean);
const sade = (v) => { if (v == null) return null; if (typeof v !== 'object') return v; const o = {}; for (const [k, x] of Object.entries(v)) { const n = sade(x); if (n !== null) o[k] = n; } return Object.keys(o).length ? o : null; };
const sirali = (v) => (v == null || typeof v !== 'object' ? v ?? null : Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] != null).map((k) => [k, sirali(v[k])])));
const ayni = (a, b) => JSON.stringify(sirali(sade(a))) === JSON.stringify(sirali(sade(b)));
const al = (kok, ps) => { let v = kok; for (const k of ps) { if (v == null || typeof v !== 'object') return null; v = v[k]; } return v ?? null; };
const koy = (kok, ps, deger) => { if (!ps.length) return sade(deger); const o = kok && typeof kok === 'object' ? { ...kok } : {}; const c = koy(o[ps[0]], ps.slice(1), deger); if (c === null) delete o[ps[0]]; else o[ps[0]] = c; return Object.keys(o).length ? o : null; };
const basi = (a, b) => a.length <= b.length && a.every((x, i) => x === b[i]);
const sunucuDegeri = (v, eski) => {
  if (v == null || typeof v !== 'object') return v;
  if (v['.sv'] === 'timestamp') return Date.now();
  if (v['.sv']?.increment != null) return Number(eski || 0) + v['.sv'].increment;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sunucuDegeri(x, eski && typeof eski === 'object' ? eski[k] : null)]));
};

// ── bağımlılıksız küçük WebSocket sunucusu (RFC 6455, yalnız metin) ──
function wsBaglan(istek, soket) {
  soket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '
    + createHash('sha1').update(istek.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  let tampon = Buffer.alloc(0), govde = []; let kapandi = false;
  const c = { mesaj: () => {}, kapanis: () => {}, kapat: () => soket.destroy(),
    yolla(m) { if (kapandi || soket.destroyed) return; const b = Buffer.from(JSON.stringify(m)); const n = b.length;
      const bas = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])]);
      soket.write(Buffer.concat([bas, b])); } };
  const son = () => { if (kapandi) return; kapandi = true; c.kapanis(); };
  soket.on('data', (d) => {
    tampon = Buffer.concat([tampon, d]);
    for (;;) {
      if (tampon.length < 2) return;
      let n = tampon[1] & 127, i = 2;
      if (n === 126) { if (tampon.length < 4) return; n = tampon.readUInt16BE(2); i = 4; } else if (n === 127) { if (tampon.length < 10) return; n = Number(tampon.readBigUInt64BE(2)); i = 10; }
      if (tampon.length < i + 4 + n) return;
      const maske = tampon.subarray(i, i + 4), veri = Buffer.from(tampon.subarray(i + 4, i + 4 + n)); for (let k = 0; k < n; k++) veri[k] ^= maske[k & 3];
      const tur = tampon[0] & 15, bitti = tampon[0] & 128; tampon = tampon.subarray(i + 4 + n);
      if (tur === 8) { soket.end(); son(); return; }
      if (tur > 2) continue;
      govde.push(veri); if (bitti) { const m = Buffer.concat(govde).toString(); govde = []; c.mesaj(JSON.parse(m)); }
    }
  });
  soket.on('close', son); soket.on('error', son);
  return c;
}

/** kuralların reddettiği her okuma ve yazma, bütün düzeneklerden */
export const redler = [];
/** Her oyuncunun adı bu etiketle biter (ETIKET). Bir ekran adı metin yerine HTML olarak basarsa öğe oluşur; yeri buraya yazılır. */
export const kacaklar = [], ETIKET = `'"><x-zz>`;

/** depo dosyaları + bellekteki veri tabanı, tek portta. degistir: { 'dosya/sonu.js': [['eski', 'yeni']] } yalnız bellekte değiştirir; gecikme: { 'dosya/sonu.json': ms } */
export async function sunucu({ kok = KOK, degistir = {}, gecikme = {}, kural = true } = {}) {
  let agac = {}; const uclar = new Set(), yazilar = [];
  const K = kural ? new RulesDB(compile(kuralDosyasi(join(kok, 'security/database.rules.json')))) : null;
  // kurallar izin veriyor mu? Vermiyorsa kaydeder
  const izin = (tur, uid, yol, sor) => { if (!K) return true; K.data = agac; K.now = Date.now(); const r = sor(uid ? { uid } : null); if (!r.ok) redler.push({ tur, uid, yol, kural: r.log.filter((x) => !x.ok).slice(-1)[0]?.path || '(kural yok)' }); return r.ok; };
  const yazabilir = (tur, uid, yaz) => izin(tur, uid, yaz.map(([p]) => p).join(' + '), (auth) => K.update(auth, '', Object.fromEntries(yaz), { commit: false }));
  const okuyabilir = (uid, yol) => izin('okuma', uid, yol, (auth) => K.read(auth, yol));
  const yay = (ps) => { for (const c of uclar) for (const yol of c.dinle) { const p = parca(yol); if (ps.some((q) => basi(q, p) || basi(p, q))) c.yolla({ t: 'value', path: yol, value: al(agac, p) }); } };
  const uygula = (yaz, kim) => { for (const [p, v] of yaz) { const q = parca(p); agac = koy(agac, q, sunucuDegeri(v, al(agac, q))) || {}; yazilar.push({ at: Date.now(), kim, p, v }); } yay(yaz.map(([p]) => parca(p))); };
  const srv = http.createServer(async (q, s) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    for (const [ad, ms] of Object.entries(gecikme)) if (p.endsWith(ad)) await bekle(ms);
    const f = join(kok, normalize(p));
    if (!f.startsWith(kok) || !existsSync(f) || statSync(f).isDirectory()) { s.writeHead(404); s.end('yok'); return; }
    let b = readFileSync(f);
    for (const [ad, liste] of Object.entries(degistir)) if (p.endsWith(ad)) { let t = b.toString(); for (const [a, y] of liste) { if (!t.includes(a)) { console.error(`        değişiklik yeri yok: ${ad}: ${a}`); s.writeHead(500); s.end(); return; } t = t.replace(a, y); } b = Buffer.from(t); }
    s.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); s.end(b);
  });
  let no = 0;
  srv.on('upgrade', (q, soket) => {
    const c = wsBaglan(q, soket); Object.assign(c, { no: ++no, dinle: new Set(), kopunca: [] }); uclar.add(c);
    c.mesaj = (m) => {
      const yanit = (x) => c.yolla({ t: 'ack', id: m.id, ...x }), ret = () => c.yolla({ t: 'nack', id: m.id });
      if (m.uid !== undefined) c.uid = m.uid;
      if (m.t === 'listen') { if (!okuyabilir(m.uid, m.path)) { c.yolla({ t: 'cancel', path: m.path }); return; } c.dinle.add(m.path); c.yolla({ t: 'value', path: m.path, value: al(agac, parca(m.path)) }); }
      else if (m.t === 'unlisten') c.dinle.delete(m.path);
      else if (m.t === 'get') !okuyabilir(m.uid, m.path) ? ret() : yanit({ value: al(agac, parca(m.path)) });
      else if (m.t === 'write') { if (!yazabilir('yazma', m.uid, m.writes)) { ret(); return; } uygula(m.writes, c.no); yanit({}); }
      else if (m.t === 'cas') { const v = al(agac, parca(m.path)); if (ayni(v, m.old)) { if (!yazabilir('işlem', m.uid, [[m.path, m.val]])) { ret(); return; } uygula([[m.path, m.val]], c.no); yanit({ value: { ok: true, value: al(agac, parca(m.path)) } }); } else yanit({ value: { ok: false, value: v } }); }
      else if (m.t === 'ondis') { if (m.op === 'add') { if (!yazabilir('kopunca', m.uid, m.writes)) { ret(); return; } c.kopunca.push(...m.writes); } else { const y = parca(m.path); c.kopunca = c.kopunca.filter(([p]) => !basi(y, parca(p))); } yanit({}); }
    };
    c.kapanis = () => { uclar.delete(c); const w = c.kopunca; c.kopunca = []; for (const x of w) if (yazabilir('koptu', c.uid, [x])) uygula([x], 'onDisconnect#' + c.no); };
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}/`, yazilar, get: (p) => al(agac, parca(p)), set: (p, v) => uygula([[p, v]], 'deneme'),
    kapat: () => new Promise((r) => { for (const c of uclar) c.kapat(); srv.closeAllConnections?.(); srv.close(() => r()); }) };
}

export const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
/** fn doğru bir değer verene kadar bekler; süre dolarsa null */
export async function kadar(fn, ms = 10000, adim = 80) { const t = Date.now(); while (Date.now() - t < ms) { let v = null; try { v = await fn(); } catch { /* sayfa değişiyor olabilir */ } if (v) return v; await bekle(adim); } return null; }

let tarayici = null;
export async function kur(secenek = {}) {
  const s = await sunucu(secenek);
  tarayici ??= await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-gpu', '--disable-background-networking',
    '--disable-sync', '--disable-component-update', '--no-first-run', '--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
  const baglamlar = [];
  /** bir telefon: kendi depolaması ve oturumu olan tarayıcı bağlamı. ls/ss: localStorage/sessionStorage, init: her sayfada önce çalışan kod */
  const oyuncu = async (uid, ad, { anon = true, ls = {}, ss = {}, ekran = { width: 390, height: 844 }, init = '' } = {}) => {
    const gorunen = ad + ETIKET, cx = await tarayici.newContext({ viewport: ekran, hasTouch: true, isMobile: true, serviceWorkers: 'block', reducedMotion: 'reduce' }); baglamlar.push(cx);
    await cx.route('**/*', (r) => {
      const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue();
      const m = u.href.match(/^https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-(app|auth|database)\.js/);
      return m ? r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(SAHTE + m[1] + '.js', 'utf8') }) : r.abort();
    });
    await cx.addInitScript(({ uid, gorunen, anon, ls, ss }) => {
      try {
        if (!localStorage.getItem('__hazir')) { localStorage.setItem('__hazir', '1'); localStorage.setItem('__fakeAuth', JSON.stringify({ uid, isAnonymous: anon, displayName: gorunen, email: null })); for (const k in ls) localStorage.setItem(k, ls[k]); }
        if (!sessionStorage.getItem('__hazir')) { sessionStorage.setItem('__hazir', '1'); for (const k in ss) sessionStorage.setItem(k, ss[k]); }
      } catch { /* about:blank */ }
    }, { uid, gorunen, anon, ls, ss });
    await cx.addInitScript(() => { try { customElements.define('x-zz', class extends HTMLElement { connectedCallback() { let y = [], e = this.parentElement; while (e && y.length < 4) { y.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : '')); e = e.parentElement; } console.error('HTML-KACAK ' + location.pathname + ' ' + y.join(' > ')); } }); } catch { /* about:blank */ } });
    if (init) await cx.addInitScript(init);
    s.set(`social/users/${uid}`, { uid, username: gorunen }); s.set(`social/profiles/${uid}`, { uid, username: gorunen, displayName: gorunen, key: ad.toLowerCase(), accountType: 'guest', createdAt: 1 }); s.set(`social/usernames/${ad.toLowerCase()}`, uid);
    const olaylar = [];
    return { uid, ad, olaylar, sayfa: async (yol) => {
      const p = await cx.newPage();
      p.on('console', (m) => { const x = m.text(); if (x.startsWith('HTML-KACAK ')) kacaklar.push(x.slice(11)); });
      p.on('pageerror', (e) => olaylar.push('hata: ' + e.message)); p.on('dialog', (d) => { olaylar.push('iletişim kutusu: ' + d.type()); d.accept().catch(() => {}); });
      await p.goto(s.url + yol, { waitUntil: 'domcontentloaded' }); return p;
    } };
  };
  return { s, oyuncu, kapat: async () => { for (const cx of baglamlar) await cx.close().catch(() => {}); await s.kapat(); } };
}
export const bitir = async () => { await tarayici?.close(); tarayici = null; };

/** oyun sayfası bir iframe içinde açılmışsa içeriği taşıyan çerçeve */
export const ic = (p) => { const f = p.frames(); return f.length > 1 ? f[f.length - 1] : p.mainFrame(); };
export const metin = async (p, secici = 'body') => (await ic(p).evaluate((q) => [...document.querySelectorAll(q)].map((e) => e.innerText || '').join(' | '), secici)).replace(/\s+/g, ' ').trim();
export const kop = (p, ms) => ic(p).evaluate((t) => globalThis.__fbRTDB.drop(t), ms);
export const oldur = async (p) => { await kop(p, -1); await p.close(); };
/** eşleştirmenin açtığı oyun adresi */
export const macAdresi = (sayfa, rol, ben, rakip, ad, ek = {}) => `${sayfa}?${new URLSearchParams({ nxAuto: '1', nxRole: rol, nxCode: '4321', nxPartySize: '2', nxName: ad + ETIKET, nxUid: ben, nxOpponent: rakip, nxMatch: 'mac_1', ...ek })}`;
