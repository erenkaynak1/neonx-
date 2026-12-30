// Loaded in the persistent top document. Firebase Auth reports the active account
// from the same-origin game frame. No optional tags run before that account opts in.
(() => {
  'use strict';
  if (self !== top || window.NEON_CONSENT?.account) return;
  const base = new URL('.', document.currentScript?.src || location.href);
  const inApp = /; wv\)/.test(navigator.userAgent) || location.protocol === 'capacitor:' ||
    !!window.Capacitor?.isNativePlatform?.() || (location.hostname === 'localhost' && !location.port);
  const android = window.Capacitor?.getPlatform?.() === 'android' || /; wv\)/.test(navigator.userAgent);
  const prefix = 'neon-consent-v2:' + (inApp ? 'app:' : 'web:');
  let key = '', choice = null, dialog = null, analyticsLoaded = false, adsLoaded = false;
  function read() {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value?.v === 2 && typeof value.ads === 'boolean' && typeof value.analytics === 'boolean'
        ? value : null;
    } catch { return null; }
  }
  function signal(operation) {
    const ga = choice?.analytics && !inApp ? 'granted' : 'denied';
    const ads = choice?.ads && !inApp ? 'granted' : 'denied';
    window.gtag('consent', operation, {
      analytics_storage: ga, ad_storage: ads, ad_user_data: ads, ad_personalization: ads,
      functionality_storage: 'granted', security_storage: 'granted'
    });
  }
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  signal('default');
  function script(src) {
    const tag = document.createElement('script');
    tag.async = true; tag.crossOrigin = 'anonymous'; tag.src = src;
    document.head.appendChild(tag);
  }
  function sync() {
    signal('update');
    window.dispatchEvent(new Event('nx-consent-change'));
    if (inApp) return;
    window['ga-disable-G-GC90PB01KV'] = !choice?.analytics;
    if (adsLoaded) window.adsbygoogle.pauseAdRequests = choice?.ads ? 0 : 1;
    // Already executed third-party code cannot be unloaded by removing its script tag.
    if ((analyticsLoaded && !choice?.analytics) || (adsLoaded && !choice?.ads)) {
      if (key) location.reload();
      return;
    }
    if (choice?.analytics && !analyticsLoaded) {
      analyticsLoaded = true;
      script('https://www.googletagmanager.com/gtag/js?id=G-GC90PB01KV');
    }
    if (choice?.ads && !adsLoaded) {
      adsLoaded = true;
      window.adsbygoogle = window.adsbygoogle || [];
      script('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9122955016876770');
    }
  }
  function close() {
    if (!dialog) return;
    dialog.close(); dialog.remove(); dialog = null;
  }
  function account(uid) {
    const next = uid ? prefix + uid : '';
    if (key === next) return;
    close(); key = next;
    choice = key ? read() : null;
    sync();
    if (key && !choice && (!inApp || android)) open();
  }
  function open() {
    if (!key || dialog || (inApp && !android)) return;
    const owner = key;
    const policy = new URL('gizlilik.html', base).href;
    const cookies = new URL('kvkk.html#cerezler', base).href;
    const box = document.createElement('dialog');
    dialog = box;
    box.id = 'neon-consent';
    box.setAttribute('aria-label','NEON XI gizlilik tercihleri');
    box.style.cssText = 'padding:0;border:1px solid #435448;border-radius:20px;width:min(430px,92vw);max-height:86dvh;overflow:auto;background:#0b1115;color:#f0f5f2;box-shadow:0 18px 80px #000a;margin:auto';
    const root = document.createElement('div');
    box.append(root);
    const ui = root.attachShadow({mode:'open'});
    ui.innerHTML = `
      <style>
        section{font:15px/1.48 system-ui,sans-serif;padding:clamp(17px,5vw,26px)}
        header{font-size:12px;letter-spacing:.14em;color:#baff18;font-weight:900}
        h2{margin:9px 0;font-size:23px;line-height:1.15}p{margin:10px 0;color:#ced7da}
        small{font-size:13px;color:#bbc6c8}a{color:#c3ff52;text-underline-offset:3px}
        label{display:flex;gap:10px;padding:10px 0;align-items:center}
        input{accent-color:#baff18;width:20px;height:20px}
        footer{display:flex;gap:10px;margin-top:18px}
        button{font:700 14px system-ui;min-height:46px;cursor:pointer;border:0;border-radius:12px;flex:1;background:#baff18;color:#0a1200}
        #more{background:none;color:#ebf2ed;text-decoration:underline;width:100%;margin-top:6px}
        :focus-visible{outline:2px solid white;outline-offset:2px}
      </style>
      <section lang="tr">
        <header>NEON XI</header>
        <h2>Gizlilik tercihlerin</h2>
        <p>${inApp
          ? 'Google AdMob’un reklam göstermek ve ölçmek için IP adresini, cihaz tanımlayıcılarını, etkileşim ve tanılama verilerini işlemesine izin veriyor musun?'
          : 'Giriş ve oyun ayarları için gerekli kayıtları kullanıyoruz. İzin verirsen Google Analytics ile kullanımı ölçer, Google AdSense ile ilgi alanlarına göre reklam göstermek için çerez kullanırız.'}</p>
        <p>Reddetsen de oynayabilirsin. Seçimini Hesap ve Gizlilik bölümünden değiştirebilirsin.</p>
        <small><a href="${policy}" target="_blank" rel="noopener">Gizlilik politikası</a> · <a href="${cookies}" target="_blank" rel="noopener">KVKK ve çerezler</a></small>
        ${inApp ? '' : `<div id="options" hidden>
          <label><input type="checkbox" id="analytics">Kullanım istatistikleri</label>
          <label><input type="checkbox" id="ads">Kişiselleştirilmiş reklamlar</label>
        </div>`}
        <footer><button id="no" type="button">Reddet</button><button id="yes" type="button">Kabul et</button></footer>
        ${inApp ? '' : '<button id="more" type="button">Tercihleri düzenle</button>'}
      </section>`;
    const el = id => ui.getElementById(id);
    function save(analytics, ads) {
      if (key !== owner || dialog !== box) return;
      choice = { v: 2, analytics: !inApp && analytics, ads, at: Date.now() };
      try { localStorage.setItem(key, JSON.stringify(choice)); } catch { /* keep session choice */ }
      close(); sync();
    }
    el('yes').onclick = () => save(true,true);
    el('no').onclick = () => save(false,false);
    if (!inApp) {
      el('analytics').checked = !!choice?.analytics;
      el('ads').checked = !!choice?.ads;
      el('more').onclick = () => {
        if (!el('options').hidden) return save(el('analytics').checked,el('ads').checked);
        el('options').hidden = false;
        el('more').textContent = 'Seçimlerimi kaydet';
        el('analytics').focus();
      };
    }
    box.addEventListener('cancel', e => {
      e.preventDefault();
      if (choice) close(); else save(false,false);
    });
    document.documentElement.appendChild(box);
    box.showModal();
  }
  window.NEON_CONSENT = { inApp, supported: !inApp || android, account, open, get: () => choice && {...choice} };
  window.addEventListener('storage', event => {
    if (key && (event.key === key || event.key === null)) {
      close(); choice = read(); sync();
      if (!choice) open();
    }
  });
})();
