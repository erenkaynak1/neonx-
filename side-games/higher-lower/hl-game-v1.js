/* NEON XI — Higher or Lower (single player).
   Each game draws one question ("Hangisi daha çok millî maça çıktı?") and keeps it until the first
   mistake. Two players are shown; pick the one with the higher value (or the older/younger one for the
   age questions). Right: the winner stays, the other card is replaced. Wrong: the streak is shown and
   saved as a personal record; hl-records-v1.js adds weekly and all-time leaderboards when signed in.
   A new game always starts with a different question than the last one. */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const {QUESTIONS,valueOf,pairing}=window.NeonHLRules;
  const POS = { Goalkeeper: 'Kaleci', Defender: 'Defans', Midfield: 'Orta saha', Attack: 'Forvet' };

  const shown = (q, p) => q.fmt(p[q.key], p);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('nxHL:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('nxHL:' + k, JSON.stringify(v)); } catch {} }
  };
  const S = { players: [], meta: null, screen: 'boot', q: null, stay: null, chal: null, streak: 0, used: new Set(), busy: false, lastPick: null, board: 'all' };

  /* ---------- pairing ---------- */
  // positive: only players who have the stat at all (Süper Lig questions skip players who never played there).
  function poolFor(q) { return S.players.filter(p => { const v = valueOf(q, p); return v != null && (!q.positive || v > 0); }); }
  const {freshPair,pickChallenger,MAX_STAYS}=pairing(S);
  function chooseQuestion() {
    const active = new Set(S.meta?.active_metrics || []);
    const ok = QUESTIONS.filter(q => active.has(q.key) || (q.key === 'b' && active.has('b')));
    const last = store.get('lastQ', ''), recent = store.get('recentQ', []);
    let options = ok.filter(q => q.id !== last && !recent.slice(-3).includes(q.id));
    if (!options.length) options = ok.filter(q => q.id !== last);
    const q = options[Math.floor(Math.random() * options.length)];
    store.set('lastQ', q.id); store.set('recentQ', recent.concat(q.id).slice(-6));
    return q;
  }

  /* ---------- screens ---------- */
  function initials(name) { return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr-TR'); }
  function card(p, role, reveal) {
    const q = S.q, hidden = !reveal;
    return `<button type="button" class="hl-card ${role}" data-pick="${p.id}" aria-label="${esc(p.n)} seç">
      <img class="hl-holo" src="./assets/hl-holo-${role.startsWith('stay') ? 'lime' : 'cyan'}-v1.webp" alt="" decoding="async">
      <span class="hl-mono">${esc(initials(p.n))}</span>
      <span class="hl-name">${esc(p.n)}</span>
      <span class="hl-meta">${esc([POS[p.pos], p.nat].filter(Boolean).join(' · '))}</span>
      <span class="hl-club">${esc(p.club || (p.st === 'active' ? 'Kulüpsüz' : 'Emekli / eski oyuncu'))}</span>
      <span class="hl-value${hidden ? ' hidden' : ''}" data-value="${p.id}">${hidden ? '?' : esc(shown(q, p))}</span>
    </button>`;
  }
  /* Standard side-game menu (side-games/sidegame-skin-v2.css .sgm), like the other games. The sg-skin
     class is on the body only while the menu is open, so the game screens keep their own look. */
  const SGM_ICONS = {
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M10 5h4M11 18.5h2"/>',
    friends: '<circle cx="9" cy="8.5" r="3.1"/><path d="M3.5 20v-2c0-3.5 2.3-5.4 5.5-5.4s5.5 1.9 5.5 5.4v2M17 6a3 3 0 0 1 0 5.8m1.2 2c2 .6 3 2.2 3 4.6V20"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.5h5m-2.5-2.5v5"/>',
    arrow: '<path d="m9 6 6 6-6 6"/>'
  };
  const sgmIcon = n => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SGM_ICONS[n]}</svg>`;
  const sgmMode = (view, label, detail, icon, disabled) => `<button type="button" class="sgm-mode"${disabled ? ' disabled' : ` data-view="${view}"`} aria-label="${esc(label + '. ' + detail)}"><span class="sgm-mode-icon">${sgmIcon(icon)}</span><span class="sgm-mode-copy"><strong>${esc(label)}</strong><small>${esc(detail)}</small></span>${disabled ? '<span class="sgm-soon">YAKINDA</span>' : `<span class="sgm-mode-arrow">${sgmIcon('arrow')}</span>`}</button>`;
  const sgmFrame = inner => `<div class="sgm"><a class="sgm-logo" href="../index.html" aria-label="Yan oyunlara dön"><img src="../../assets/ui/logo-neon-xi.svg" alt="NEON XI"><span>YAN OYUNLAR</span></a>
    <div class="sgm-hero"><h1>HIGHER<br><span>OR LOWER</span></h1><p>İki futbolcu, tek soru. Doğru olanı seç, seriyi büyüt.</p></div>
    <img class="sgm-emblem" src="../assets/hl-emblem-v1.svg" alt="" aria-hidden="true" decoding="async" draggable="false">${inner}</div>`;
  function renderMenu(view) {document.documentElement.dataset.nxMusic='menu';
    S.screen = 'menu'; S.menuView = view || 'modes'; document.body.classList.remove('hl-oyunda'); document.body.classList.add('sg-skin');
    const best = store.get('best', 0);
    let inner;
    if (S.menuView === 'local') {
      inner = `<section class="sgm-panel" aria-label="Tek telefon"><h2 class="sgm-heading">TEK TELEFON<button type="button" class="sgm-back" id="hlMenuBack">← GERİ</button></h2><div class="sgm-sheet">
        <div class="hl-mybest"><span>KİŞİSEL REKOR</span><b>${best}</b></div>
        <button type="button" class="sgm-btn primary" id="hlPlay">OYUNU BAŞLAT</button>
        <p class="sgm-note">Her yeni oyunda soru değişir. İlk yanlış cevapta oyun biter. Sunucunun doğruladığı seriler sıralamaya girer.</p></div></section>`;
    } else {
      inner = `<section class="sgm-panel" aria-label="Oyun modu seç"><h2 class="sgm-heading">OYUN MODUNU SEÇ</h2><div class="sgm-grid">
        ${sgmMode('local', 'TEK TELEFON', 'Tek başına oyna, serini büyüt', 'phone')}
        ${sgmMode('friends', 'ARKADAŞLARINLA OYNA', 'Partini kur, arkadaşını davet et', 'friends', true)}
        ${sgmMode('match', 'RAKİP ARA', 'Çevrimiçi bir rakiple eşleş', 'search', true)}
        </div></section>
        <section class="sgm-how" aria-label="Nasıl oynanır"><div class="sgm-how-badge" aria-hidden="true">?</div><div><h3>NASIL OYNANIR?</h3><p>Her oyunda bir soru gelir (millî maç, gol, kart, boy…). İki futbolcudan doğru olana dokun; bilirsen kazanan kalır, yeni rakip gelir. İlk hatada oyun biter.</p></div></section>
        <section class="sgm-panel hl-records" aria-label="Rekorlar"><h2 class="sgm-heading">REKORLAR<span class="nxlb-live">CANLI</span></h2>
        <div class="hl-board">
        <div class="hl-tabs"><button type="button" data-board="all" class="${S.board === 'all' ? 'on' : ''}">TÜM ZAMANLAR</button><button type="button" data-board="weekly" class="${S.board === 'weekly' ? 'on' : ''}">HAFTALIK</button></div>
        ${S.board === 'weekly' && window.NEON_LB ? `<p class="hl-board-note">Yeni hafta başlamasına <b>${window.NEON_LB.weekLeft()}</b></p>` : ''}
        <div class="hl-rows" id="hlRows"><div class="hl-empty">Rekorlar yükleniyor…</div></div>
        </div></section>`;
    }
    app.innerHTML = sgmFrame(inner);
    app.querySelectorAll('[data-view]').forEach(b => b.onclick = () => renderMenu(b.dataset.view));
    const back = document.getElementById('hlMenuBack'); if (back) back.onclick = () => renderMenu();
    const play = document.getElementById('hlPlay'); if (play) play.onclick = start;
    app.querySelectorAll('[data-board]').forEach(b => b.onclick = () => { S.board = b.dataset.board; renderMenu(); });
    fillBoard();
  }
  // Live board: re-renders on every database change while the menu is open.
  function fillBoard() {
    S.boardOff?.(); S.boardOff = null;
    const box = document.getElementById('hlRows'); if (!box) return;
    const api = window.NEON_HL_RECORDS, LB = window.NEON_LB;
    if (!api || !LB) { box.innerHTML = '<div class="hl-empty">Rekorlar yükleniyor…</div>'; return; }
    const board = S.board;
    S.boardOff = api.watch(board, (rows, err) => {
      const el = document.getElementById('hlRows'); if (!el || S.board !== board || S.screen !== 'menu') return;
      if (!rows) { el.innerHTML = `<div class="hl-empty">${esc(err && err.message || 'Liderlik tablosu şu an açılamıyor.')}</div>`; return; }
      el.innerHTML = LB.html(rows.map(r => ({ uid: r.uid, username: r.username, score: r.best })), {
        id: 'hl-' + board, me: (rows.find(r => r.me) || {}).uid, unit: 'SERİ', limit: 20,
        empty: board === 'weekly' ? 'Bu hafta henüz rekor yok. İlk sen ol!' : 'Henüz rekor yok.'
      });
      LB.paint(el, uid => api.avatar(uid));
    });
  }
  function serverPair(turn) {
    const stay=S.pool.find(p=>p.id===turn.stay), chal=S.pool.find(p=>p.id===turn.chal);
    if(!stay||!chal) return false;
    S.stay=stay; S.chal=chal; S.used.add(stay.id); S.used.add(chal.id);
    S.stayRuns=turn.runs; S.ranked=turn;
    return true;
  }
  async function start() {
    if(S.starting)return;
    S.starting=true;
    const button=document.getElementById('hlPlay');
    if(button){button.disabled=true;button.textContent='HAZIRLANIYOR…';}
    S.boardOff?.(); S.boardOff = null;
    S.q = chooseQuestion(); S.pool = poolFor(S.q).sort((a, b) => b.r - a.r); S.streak = 0; S.stayRuns = 0; S.used = new Set(); S.busy = false;
    S.ranked=null;
    const turn=await window.NEON_HL_RECORDS?.turn({action:'start',question:S.q.id});
    S.starting=false;
    if(turn && serverPair(turn)){
      S.revealStay=false;renderGame(true);intro();return;
    }
    const pair = freshPair();
    if (!pair) { renderMenu(); return; }
    S.stay = pair.stay; S.chal = pair.chal;
    S.revealStay = false; renderGame(true);
    intro();
  }
  function intro() {
    const el = document.createElement('div'); el.className = 'hl-intro';
    el.innerHTML = `<small>BU OYUNUN SORUSU</small><b>${esc(S.q.q)}</b>${S.q.sub ? `<em>${esc(S.q.sub)}</em>` : ''}`;
    document.body.appendChild(el); setTimeout(() => el.classList.add('out'), 1900); setTimeout(() => el.remove(), 2300);
  }
  function renderGame(enter, both) {document.documentElement.dataset.nxMusic='game';
    S.screen = 'game'; document.body.classList.remove('sg-skin'); document.body.classList.add('hl-oyunda'); window.NXFX?.preload();
    app.innerHTML = `<header class="hl-top"><button type="button" class="hl-back" id="hlQuit" aria-label="Oyundan çık">‹</button><div class="hl-streak"><small>SERİ</small><b id="hlStreak">${S.streak}</b></div><div class="hl-best"><small>REKOR</small><b>${store.get('best', 0)}</b></div></header>
      <section class="hl-question"><b>${esc(S.q.q)}</b>${S.q.sub ? `<small>${esc(S.q.sub)}</small>` : ''}</section>
      <section class="hl-duel">${card(S.stay, 'stay' + (both ? ' enter' : ''), S.revealStay)}<div class="hl-vs" aria-label="veya">OR</div>${card(S.chal, 'chal' + (enter ? ' enter' : ''), false)}</section>
      <p class="hl-tip">${S.ranked?'Doğru olduğunu düşündüğün futbolcuya dokun.':'Yerel oyun · Seri yalnızca bu cihazda tutulur.'}</p>`;
    document.getElementById('hlQuit').onclick = () => { if (!S.busy) renderMenu(); };
    app.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => pick(Number(b.dataset.pick)));
  }
  function countUp(el, q, p, ms) {
    const target = p[q.key], isDate = q.key === 'b';
    if (isDate && window.NXFX) { window.NXFX.roll(el, shown(q, p), { dur: ms }); return; }
    if (isDate || typeof target !== 'number' || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = shown(q, p); return; }
    const t0 = performance.now();
    const step = now => { const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3); const fake = { ...p, [q.key]: Math.round(target * e * 10) / 10 }; el.textContent = q.fmt(Math.round(target * e), fake); if (t < 1) requestAnimationFrame(step); else { el.textContent = shown(q, p); window.NXFX?.pop(el); } };
    requestAnimationFrame(step);
  }
  function pick(id) {
    if (S.busy || S.screen !== 'game') return; S.busy = true;
    const q = S.q, a = S.stay, b = S.chal, va = valueOf(q, a), vb = valueOf(q, b);
    const winner = va >= vb ? a : b, loser = winner === a ? b : a, correct = va === vb || id === winner.id;
    const pending=S.ranked && window.NEON_HL_RECORDS.turn({action:'pick',session:S.ranked.session,round:S.streak,pick:id});
    const cards = { [a.id]: app.querySelector(`.hl-card[data-pick="${a.id}"]`), [b.id]: app.querySelector(`.hl-card[data-pick="${b.id}"]`) };
    app.querySelectorAll('.hl-card').forEach(c => c.disabled = true);
    for (const p of [a, b]) { const el = app.querySelector(`[data-value="${p.id}"]`); el.classList.remove('hidden'); el.classList.add('revealed'); countUp(el, q, p, 900); }
    setTimeout(async () => {
      if(pending){
        const result=await pending;
        S.ranked=result && result.score===S.streak+Number(correct) && result.correct===correct ? result : null;
      }
      cards[winner.id].classList.add('win'); cards[loser.id].classList.add('lose');
      cards[winner.id].insertAdjacentHTML('beforeend', `<span class="hl-stamp up">▲ ${q.low ? 'DAHA AZ' : 'KAZANAN'}</span>`);
      cards[loser.id].insertAdjacentHTML('beforeend', '<span class="hl-stamp down">▼</span>');
      cards[id].classList.add(correct ? 'right' : 'wrong');
      window.NXFX?.playSound(correct ? 'answer' : 'wrong');
      if (correct) {
        S.streak++; const s = document.getElementById('hlStreak'); s.textContent = S.streak; s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); if (S.streak % 5 === 0) window.NXFX?.burst(s, { tone: 'gold', size: 200, delay: 120 });
        burst(cards[id], true); try { navigator.vibrate?.(18); } catch {}
        setTimeout(() => next(winner, loser), 1150);
      } else {
        burst(cards[id], false); try { navigator.vibrate?.([50, 40, 70]); } catch {}
        app.querySelector('.hl-duel').classList.add('shake');
        setTimeout(gameOver, 1500);
      }
    }, 950);
  }
  function burst(el, good) {
    const r = el.getBoundingClientRect(), fx = document.createElement('div');
    fx.className = 'hl-burst ' + (good ? 'good' : 'bad'); fx.style.left = (r.left + r.width / 2) + 'px'; fx.style.top = (r.top + r.height / 2) + 'px';
    fx.innerHTML = good ? '<b>+1</b>' : '<b>✕</b>';
    window.NXFX?.burst(el, { tone: good ? 'lime' : 'red', size: good ? 240 : 200 });
    document.body.appendChild(fx); setTimeout(() => fx.remove(), 900);
  }
  function next(winner, loser) {
    if(S.ranked){
      if(S.ranked.done){gameOver(true);return;}
      if(serverPair(S.ranked)){
        S.revealStay=S.stay.id===winner.id;
        S.busy=false;renderGame(true,!S.revealStay);return;
      }
      S.ranked=null;
    }
    S.stayRuns = winner === S.stay ? (S.stayRuns || 0) + 1 : 1;
    let chal = S.stayRuns < MAX_STAYS ? pickChallenger(S.q, winner) : null;
    const out = app.querySelector(`.hl-card[data-pick="${loser.id}"]`);
    if (chal) {
      S.stay = winner; S.chal = chal; S.used.add(chal.id); S.revealStay = true; S.busy = false;
      if (out) out.classList.add('leave');
      setTimeout(() => renderGame(true), 200);
      return;
    }
    // The stayer has had its run (or nobody can beat it, like Messi on market value): both cards change.
    const pair = freshPair();
    if (!pair) { gameOver(true); return; }
    S.stay = pair.stay; S.chal = pair.chal; S.stayRuns = 0; S.revealStay = false; S.busy = false;
    app.querySelectorAll('.hl-card').forEach(c => c.classList.add('leave'));
    const tag = document.createElement('div'); tag.className = 'hl-swap'; tag.textContent = 'YENİ İKİLİ';
    document.body.appendChild(tag); setTimeout(() => tag.remove(), 1100);
    setTimeout(() => renderGame(true, true), 220);
  }
  function gameOver(cleared) {
    S.screen = 'over'; S.busy = false;
    // One record for the whole game, whatever the question was.
    const prev = store.get('best', 0), record = S.streak > prev;
    if (record) store.set('best', S.streak);
    store.set('games', store.get('games', 0) + 1);
    if(S.ranked)window.NEON_HL?.refreshBoard();
    const el = document.createElement('div'); el.className = 'hl-over' + (record ? ' record' : '');
    el.innerHTML = `<div class="hl-over-box">
      <small>${cleared ? 'HAVUZ TÜKENDİ!' : 'SERİ BİTTİ'}</small>
      <div class="hl-over-q">${esc(S.q.q)}</div>
      <div class="hl-over-num" id="hlOverNum">0</div>
      <div class="hl-over-label">DOĞRU CEVAP${S.ranked?'':' · YEREL OYUN'}</div>
      ${record ? '<div class="hl-over-rec">★ YENİ KİŞİSEL REKOR ★</div>' : `<div class="hl-over-prev">Rekorun: ${Math.max(prev, S.streak)}</div>`}
      <div class="hl-over-btns"><button type="button" class="hl-play" id="hlAgain">YENİ OYUN · YENİ SORU</button><button type="button" class="hl-ghost" id="hlMenu">REKORLAR</button></div>
    </div>`;
    document.body.appendChild(el);
    if (record) window.NXFX?.playSound('record');
    else if (cleared) window.NXFX?.winnerSound(el);
    const num = el.querySelector('#hlOverNum'), t0 = performance.now(), dur = Math.min(2200, 500 + S.streak * 90);
    const step = now => { const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3); num.textContent = Math.round(S.streak * e); if (t < 1) requestAnimationFrame(step); else { num.classList.add('done'); if (record) { window.NXFX?.burst(num, { tone: 'gold', size: 300 }); window.NXFX?.vibrate([30, 40, 60]); } } };
    setTimeout(() => requestAnimationFrame(step), 450);
    el.querySelector('#hlAgain').onclick = () => { el.remove(); start(); };
    el.querySelector('#hlMenu').onclick = () => { el.remove(); renderMenu(); };
  }

  async function init() {
    app.innerHTML = '<div class="hl-loading">Oyuncular yükleniyor…</div>';
    try {
      const meta = await (await fetch('./data/meta.json', { cache: 'no-cache' })).json();
      const rows = await (await fetch('./data/players.json?v=' + encodeURIComponent(meta.generated_at || ''), { cache: 'force-cache' })).json();
      S.meta = meta; S.players = rows; renderMenu();
    } catch (e) { app.innerHTML = '<div class="hl-loading">Oyuncu verisi yüklenemedi. Sayfayı yenile.</div>'; }
  }
  window.NEON_HL = { refreshBoard: () => { if (S.screen === 'menu') fillBoard(); }, questions: QUESTIONS };
  init();
})();
