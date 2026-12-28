// Only active inside the Android Capacitor bridge. Keep the web and iOS builds ad-free.
(() => {
  'use strict';
  // The app shows every page inside the top page's frame (side-games/neon-menu-music-v1.js), and Capacitor drops plugin
  // calls that come from a frame: they are sent through the top page's own bridge.
  let host = window;
  try { if (window.top !== window && window.top.location.origin === location.origin) host = window.top; } catch { return; }
  if (window.top !== window && host === window) return;
  const cap = host.Capacitor;
  if (cap?.getPlatform?.() !== 'android' || !cap.nativePromise) return;
  const call = async (method, args = {}) => {
    try { return await cap.nativePromise('NeonAds', method, args) || {}; }
    catch { return {}; }
  };
  const read = (key) => { try { return JSON.parse(localStorage.getItem('nx.ads.'+key)); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem('nx.ads.'+key, JSON.stringify(value)); } catch {} };
  const defaults = {
  "version": 1,
  "enabled": true,
  "banner": true,
  "rewarded": true,
  "interstitial": true,
  "every": {
    "draft": 1,
    "xox": 2,
    "higher": 2,
    "auction": 1,
    "fethet": 1,
    "imposter": 3,
    "en11": 2,
    "career": 2,
    "reverse": 2,
    "wordle": 2
  }
};
  function validate(raw) {
    if (raw?.version !== 1 || typeof raw.enabled !== 'boolean') return null;
    const config = { version: 1, enabled: raw.enabled, every: {} };
    for (const type of ['banner','rewarded','interstitial']) config[type] = raw[type] === true;
    for (const [game,min] of Object.entries(defaults.every)) {
      const n = raw.every?.[game];
      config.every[game] = Number.isInteger(n) && n >= 0 && n <= 100 ? n : min;
    }
    return config;
  }
  let cfg = validate(read('config')) || defaults;
  let busy = false, watching = false, privacy = false, started = false;
  const mode = location.pathname.split('/').slice(-2).join('/');
  const match = mode === 'draft-xi/mac.html';
  const rewards = ['football-xox/index.html','higher-lower/index.html','fethet/index.html','draft-xi/draft.html'].includes(mode);
  const optedIn = () => host.NEON_CONSENT?.get()?.ads === true;
  const enabled = type => optedIn() && cfg.enabled && cfg[type];
  const prepare = () => call('prepare', {
    interstitial: enabled('interstitial') && (match || location.pathname.startsWith('/side-games/')),
    rewarded: enabled('rewarded') && rewards
  });
  function banner() {
    if (match && started) call('banner', { visible: !!(watching && enabled('banner') && !document.hidden) });
  }
  function privacyButton() {
    const foot = document.querySelector('.nxh-foot');
    if (!foot || !privacy || foot.querySelector('#nxPrivacy')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'nxPrivacy'; b.className = 'nxh-link';
    b.textContent = 'Reklam gizliliği';
    b.onclick = async () => { b.disabled = true; await call('privacy'); b.disabled = false; };
    foot.append(b);
  }
  async function apply() {
    if (!optedIn()) return;
    if (!started) {
      started = true;
      const status = await call('start');
      privacy = status.privacy; privacyButton();
    }
    if (optedIn()) { prepare(); banner(); }
  }
  async function refresh() {
    if (!optedIn()) return;
    const time = read('checked');
    if (time && Date.now() >= time && Date.now()-time < 300000) return;
    const next = validate(await call('policy'));
    if (next) {
      save('checked',Date.now()); save('config',next);
      const changed = JSON.stringify(cfg) !== JSON.stringify(next);
      cfg = next; if (changed) apply();
    }
  }
  function message(text) {
    const el = document.createElement('div');
    el.setAttribute('role','status'); el.textContent = text;
    el.style.cssText = 'position:fixed;z-index:2147483646;bottom:12%;left:50%;transform:translateX(-50%);background:#101923;color:#fff;padding:14px;border-radius:12px;font:600 14px system-ui;text-align:center;width:min(80vw,320px);pointer-events:none';
    document.body.append(el); setTimeout(() => el.remove(), 3000);
  }
  // Only explicit, trusted gestures can redeem a reward. Completion alone is not a reward.
  async function reward(event) {
    if (!event?.isTrusted || busy || !enabled('rewarded')) return false;
    busy = true;
    const result = await call('show', { reward: true });
    busy = false;
    if (!result.ok) message('Ödül alınamadı. Reklam hazır olduğunda sonuna kadar izle.');
    return result.ok === true;
  }
  window.NXAds = {
    reward,
    get rewards() { return enabled('rewarded') && rewards; },
    watch(show) { watching = show; banner(); }
  };

  // Match ends are counted at a deliberate exit, never on render, reload, or a quit mid-game.
  const exits = [
    ['draft','#son:not([hidden])','#son .son-tuslar button,#sonLink a'],
    ['xox','.matchResult','.matchResult .newBoardBtn,.topbar a.back'],
    ['higher','.hl-over','#hlAgain,#hlMenu'],
    ['auction','.aa-result[data-final]','#aaNew,#aaMenu,#aaLobby,#aaHome'],
    ['fethet','.fx-end','#fxAgain,#fxMenu,#fxLobby'],
    ['wordle','#result.show','#againBtn,#backBtn,#newBtn'],
    ['en11','.finalPanel','#rematch'],
    ['career','.ctv-final','.topbar a.back,.ctv-final ~ button.btn'],
    ['reverse','#result-panel:not([hidden])','#next-turn'],
    ['imposter','[data-imposter-end]','[data-imposter-end]']
  ];
  const seen = new WeakSet();
  let gestures = 0;
  document.addEventListener('pointerup', e => { if (e.isTrusted) gestures++; }, true);
  document.addEventListener('click', async e => {
    if (!e.isTrusted || !enabled('interstitial') || document.hidden) return;
    if (e.detail === 0) gestures++;
    const target = e.target.closest?.('button,a');
    if (!target) return;
    const rule = exits.find(([,screen,selector]) => target.matches(selector) && document.querySelector(screen));
    if (!rule) return;
    const [key,screen] = rule;
    const panel = document.querySelector(screen);
    if (busy) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (seen.has(panel)) return;
    // RE:VERSE reuses its result panel across rounds.
    if (key !== 'reverse' && key !== 'wordle') seen.add(panel);
    const every = cfg.every[key];
    if (!every) return;
    const n = (Number(read(key)) || 0) + 1;
    save(key,n >= every ? 0 : n);
    if (n < every || gestures < 2) return;
    e.preventDefault(); e.stopImmediatePropagation(); busy = true;
    const result = await call('show',{reward:false});
    if (result.ok) gestures = 0;
    busy = false;
    if (target.isConnected && panel.isConnected && !panel.hidden) target.click();
  }, true);
  window.addEventListener('pageshow', e => {
    if (e.persisted) { host.addEventListener('nx-consent-change', onChoice); onChoice(); }
    if (e.persisted && match) { watching = !!document.querySelector('#mac:not([hidden])'); banner(); }
  });
  function onChoice() {
    if (optedIn()) { apply(); refresh(); }
    else if (started) {
      // Stop prefetching and remove an active banner on logout or withdrawal.
      prepare(); call('banner', {visible:false});
    }
  }
  window.addEventListener('pagehide', () => {
    host.removeEventListener('nx-consent-change', onChoice);
    watching=false;
    if (started) banner();
  });
  window.addEventListener('orientationchange', () => setTimeout(banner, 350));
  document.addEventListener('visibilitychange', () => {
    if (optedIn() && !document.hidden) { refresh(); prepare(); }
  });
  document.addEventListener('DOMContentLoaded', () => {
    host.addEventListener('nx-consent-change', onChoice);
    onChoice();
    if (location.pathname === '/' || location.pathname === '/index.html') {
      const observer = new MutationObserver(privacyButton);
      observer.observe(document.body,{childList:true,subtree:true});
    }
    setInterval(() => { if (optedIn() && !document.hidden && !busy) { refresh(); prepare(); } }, 60000);
  }, {once:true});
})();
