// NEON XI — question pools that stay current inside the store app.
// The app carries its own copy of the game files, so a corrected or new question used to wait for a store update. Here
// the app keeps playing with what it has (its own copy, or a newer one it downloaded before) and, once the game is up,
// looks at a small list on neonfootball.com; a newer pool is downloaded in the background and used from the next start.
// Nothing waits for the network, and offline play keeps working. Only data (JSON) is ever loaded this way, never code.
// The site itself always serves the current files: there this module just returns them.
//
// havuz-surum.json (scripts/build_havuz_surum.mjs) lists each pool: v (grows with every content change), sha (checked
// after the download, so a half-updated cache is never used) and sema (raise it when the game code must change to read
// the new data: older apps then keep their own copy).
const SITE = 'https://neonfootball.com/side-games/';
const LISTE = 'havuz-surum.json';
const DEPO = 'nx-havuz-v1';
const nerede = (yol) => new URL(yol, import.meta.url).href;

export function uygulamada(w = globalThis) {
  const l = w.location || {};
  // the app's own address; a page opened inside Instagram's browser is still the site
  return l.protocol === 'capacitor:' || (l.hostname === 'localhost' && !l.port);
}
const kayit = {
  oku(ad) { try { const k = JSON.parse(localStorage.getItem('nxHavuz:' + ad) || 'null'); return Number.isFinite(k?.v) ? k : null; } catch { return null; } },
  yaz(ad, k) { try { localStorage.setItem('nxHavuz:' + ad, JSON.stringify(k)); return true; } catch { return false; } },
  sil(ad) { try { localStorage.removeItem('nxHavuz:' + ad); } catch { /* nothing stored */ } },
};
let yerelListe = null;
const paketListesi = () => (yerelListe ||= fetch(nerede(LISTE)).then((r) => { if (!r.ok) throw new Error('liste'); return r.json(); }));
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const anahtar = (ad) => `${SITE}${ad}.indirilen`;

/**
 * The newest usable copy of a pool.
 * ad: name in havuz-surum.json · paketten: () => the copy that came with the game · gecerli: (data) => is it usable
 */
export async function havuz(ad, paketten, gecerli = () => true) {
  if (!uygulamada()) return paketten();
  let veri = null;
  try {
    const paket = (await paketListesi()).havuzlar[ad], k = kayit.oku(ad);
    if (k && paket && k.sema === paket.sema && k.v > paket.v) {
      const r = await (await caches.open(DEPO)).match(anahtar(ad));
      const d = r ? await r.json() : null;
      if (d && gecerli(d)) veri = d; else kayit.sil(ad);
    } else if (k) kayit.sil(ad);   // an app update brought the same data or newer
  } catch { veri = null; }
  setTimeout(() => { havuzTazele(ad, gecerli).catch(() => {}); }, 6000);
  return veri ?? paketten();
}

/** Downloads the pool if the site has a newer one. Resolves to the new data, or null when there is nothing to change. */
export async function havuzTazele(ad, gecerli = () => true) {
  if (!uygulamada() || globalThis.navigator?.onLine === false) return null;
  const paket = (await paketListesi()).havuzlar[ad];
  const r = await fetch(SITE + LISTE, { cache: 'no-cache', credentials: 'omit' });
  if (!paket || !r.ok) return null;
  const yeni = (await r.json())?.havuzlar?.[ad], k = kayit.oku(ad);
  const eldeki = Math.max(paket.v, k?.sema === paket.sema ? k.v : 0);
  if (!yeni || yeni.sema !== paket.sema || !(yeni.v > eldeki) || !/^[a-z0-9/_.-]+\.json$/i.test(yeni.yol) || yeni.yol.includes('..')) return null;
  const f = await fetch(`${SITE}${yeni.yol}?v=${yeni.v}`, { credentials: 'omit' });
  if (!f.ok) return null;
  const bayt = await f.arrayBuffer();
  if (hex(await crypto.subtle.digest('SHA-256', bayt)) !== yeni.sha) return null;
  const veri = JSON.parse(new TextDecoder().decode(bayt));
  if (!gecerli(veri)) return null;
  await (await caches.open(DEPO)).put(anahtar(ad), new Response(bayt, { headers: { 'content-type': 'application/json' } }));
  kayit.yaz(ad, { v: yeni.v, sema: yeni.sema });
  return veri;
}
