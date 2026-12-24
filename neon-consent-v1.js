// NEON XI çerez onayı (KVKK): Google Analytics ve kişiselleştirilmiş reklamlar yalnızca oyuncu izin verirse çalışır.
// index.html'in <head>'inde, gtag ve AdSense satırlarından ÖNCE, eşzamanlı yüklenir. Karar localStorage'da tutulur;
// müzik çaları için açılan iç çerçeve (aynı index.html) aynı kararı okur, kutuyu yalnızca en üst sayfa gösterir.
// - Analitik: izin yoksa gtag.js hiç indirilmez (sıradaki gtag('config') çağrıları izin verilince işlenir).
// - Uygulama (Android WebView): Analytics yüklenmez, AdSense zaten yüklenmez; kutu gösterilmez (uygulamada AdMob ayrı).
// - Reklam: AdSense her durumda yüklenir (site incelemesi ve reklam gösterimi sürer); izin yoksa kişiselleştirilmemiş
//   reklam istenir (requestNonPersonalizedAds) ve Google Consent Mode sinyalleri "denied" kalır.
(() => {
  const KEY = 'neon-consent-v1';
  const GA_SRC = 'https://www.googletagmanager.com/gtag/js?id=G-GC90PB01KV';
  const POLICY = './kvkk.html#cerezler';
  const inApp = /; wv\)/.test(navigator.userAgent) || location.protocol === 'capacitor:' ||
    !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ||
    (location.hostname === 'localhost' && !location.port);

  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && v.v === 1 ? { analytics: !!v.analytics, ads: !!v.ads, at: v.at || 0 } : null;
    } catch (_) { return null; }
  };
  const state = (on) => (on ? 'granted' : 'denied');

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
  const saved = read();
  window.gtag('consent', 'default', {
    analytics_storage: state(saved && saved.analytics),
    ad_storage: state(saved && saved.ads),
    ad_user_data: state(saved && saved.ads),
    ad_personalization: state(saved && saved.ads),
    functionality_storage: 'granted',
    security_storage: 'granted',
    wait_for_update: 500,
  });
  (window.adsbygoogle = window.adsbygoogle || []).requestNonPersonalizedAds = saved && saved.ads ? 0 : 1;

  let gaLoaded = false;
  function loadAnalytics() {
    if (gaLoaded) return;
    gaLoaded = true;
    const s = document.createElement('script');
    s.async = true;
    s.src = GA_SRC;
    (document.head || document.documentElement).appendChild(s);
  }
  if (saved && saved.analytics && !inApp) loadAnalytics();

  function apply(choice) {
    const value = { v: 1, analytics: !!choice.analytics, ads: !!choice.ads, at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(value)); } catch (_) {}
    window.gtag('consent', 'update', {
      analytics_storage: state(value.analytics),
      ad_storage: state(value.ads),
      ad_user_data: state(value.ads),
      ad_personalization: state(value.ads),
    });
    window.adsbygoogle.requestNonPersonalizedAds = value.ads ? 0 : 1;
    if (value.analytics && !inApp) loadAnalytics();
    return value;
  }

  let host = null;
  function close() { if (host) { host.remove(); host = null; } }
  function open() {
    if (self !== top || host || inApp) return;
    const current = read() || { analytics: false, ads: false };
    host = document.createElement('div');
    host.id = 'neon-consent';
    // kutu <html>'e eklenir: müzik çaları gövdeyi (body) iç çerçeveyle değiştirdiğinde silinmez
    host.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
<style>
.box{pointer-events:auto;box-sizing:border-box;max-width:560px;margin:0 auto 12px;margin-bottom:calc(12px + env(safe-area-inset-bottom));
  background:#0f1418;color:#e8efe9;border:1px solid rgba(186,255,24,.35);border-radius:14px;padding:14px 16px;
  font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.55)}
@media (max-width:600px){.box{margin:0 8px 8px;margin-bottom:calc(8px + env(safe-area-inset-bottom))}}
h2{margin:0 0 4px;font:800 15px/1.3 system-ui,sans-serif;color:#baff18;letter-spacing:.04em}
p{margin:0 0 10px;color:#d3dbd5}a{color:#baff18}
.opts{display:none;margin:0 0 10px;padding:8px 10px;border:1px solid rgba(255,255,255,.09);border-radius:10px}
.opts.on{display:block}label{display:flex;gap:8px;align-items:flex-start;margin:6px 0}
label small{display:block;color:#9aa79f}input{margin-top:3px;accent-color:#baff18}
.row{display:flex;gap:8px;flex-wrap:wrap}
/* KVKK çerez rehberi: Reddet, Kabul et ile aynı görünürlükte */
button{flex:1 1 0;min-width:96px;min-height:40px;border-radius:10px;font:800 13px/1 system-ui,sans-serif;letter-spacing:.04em;cursor:pointer;
  border:1px solid #baff18;background:transparent;color:#baff18}
button.main{background:#baff18;color:#050708}
button:focus-visible{outline:2px solid #fff;outline-offset:2px}
</style>
<div class="box" role="dialog" aria-modal="false" aria-labelledby="t" aria-describedby="d">
  <h2 id="t">ÇEREZLER</h2>
  <p id="d">Oyunun çalışması için gereken kayıtlar her zaman tutulur. İzin verirsen kullanım istatistikleri ve sana göre seçilmiş reklamlar için de çerez kullanırız. Kararını istediğin an değiştirebilirsin. <a href="${POLICY}" target="_blank" rel="noopener">Ayrıntılar</a></p>
  <div class="opts" id="opts">
    <label><input type="checkbox" checked disabled><span>Zorunlu<small>Giriş, oyun ve ayarların çalışması</small></span></label>
    <label><input type="checkbox" id="an"><span>Analitik<small>Google Analytics: hangi oyunların oynandığı, hatalar</small></span></label>
    <label><input type="checkbox" id="ad"><span>Kişiselleştirilmiş reklam<small>Google AdSense: ilgi alanına göre reklam. Kapalıyken de genel reklam gösterilir.</small></span></label>
  </div>
  <div class="row">
    <button type="button" id="set">AYARLA</button>
    <button type="button" class="main" id="no">REDDET</button>
    <button type="button" class="main" id="yes">KABUL ET</button>
  </div>
</div>`;
    const $ = (id) => root.getElementById(id);
    $('an').checked = current.analytics;
    $('ad').checked = current.ads;
    $('yes').onclick = () => { apply({ analytics: true, ads: true }); close(); };
    $('no').onclick = () => { apply({ analytics: false, ads: false }); close(); };
    $('set').onclick = () => {
      const opts = $('opts');
      if (!opts.classList.contains('on')) { opts.classList.add('on'); $('set').textContent = 'KAYDET'; $('an').focus(); return; }
      apply({ analytics: $('an').checked, ads: $('ad').checked });
      close();
    };
    document.documentElement.appendChild(host);
  }

  window.NEON_CONSENT = { inApp, get: read, set: apply, open, reset() { try { localStorage.removeItem(KEY); } catch (_) {} open(); } };
  if (!saved && self === top && !inApp) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open, { once: true });
    else open();
  }
})();
