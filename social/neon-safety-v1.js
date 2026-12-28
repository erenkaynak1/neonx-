/* NEON XI — account and safety tools (Google Play requirements: account deletion inside the app, reporting and
   blocking other players, reporting AI-generated content).
   - "HESABIMI SİL" under the profile's sign-out button: deletes every record the player owns (profile, name
     reservation, presence, friends — and his entry in each friend's list —, requests, party membership, stats,
     leaderboard and Higher or Lower records, blocks) and then the sign-in account itself.
   - BİLDİR / ENGELLE on another player's card and in the friend menu; requests from a blocked player are hidden
     and declined. Reports go to social/reports (write-only: read in the Firebase console).
   - window.NEON_SAFETY.report({kind, target, name, text}) for other screens (the Açık Artırma AI judge).
   - The public profile no longer carries the Google e-mail / display name: removed from the player's own profile
     when he signs in (social/neon-social.js stopped writing them). */
import {getApp,getApps} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {getAuth,onAuthStateChanged,deleteUser,reauthenticateWithPopup,GoogleAuthProvider} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import {getDatabase,get,onValue,push,ref,remove,serverTimestamp,set,update,onDisconnect} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';

import {openAdminTools,isSuspended} from './neon-admin-actions-v1.js';
const S = { warnings:{}, renameRequest:null, control:null, offExtra:[], profileName:'', admin:false, offRole:null, offSuspension:null, suspension:null, serverOffset:0, app: null, auth: null, db: null, user: null, blocked: {}, offBlocks: null, lastCard: null };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const base = new URL('../', import.meta.url);
// pages meant for the browser (privacy policy): from the app (capacitor:// or https://localhost) use the public site
const inApp = window.NEON_IN_APP === true || !/^https?:$/.test(location.protocol) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const webBase = inApp ? new URL('https://neonfootball.com/') : base;
const weekKey = (date) => { const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())), day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() - day + 1); return d.toISOString().slice(0, 10); };

function boot() {
  if (!getApps().length) { setTimeout(boot, 400); return; }   // neon-social.js initialises the app
  S.app = getApp(); S.auth = getAuth(S.app); S.db = getDatabase(S.app);
  onAuthStateChanged(S.auth, (user) => {
    S.offBlocks?.(); S.offBlocks = null; S.blocked = {}; S.user = user || null;
    for(const off of S.offExtra)off();S.offExtra=[];S.warnings={};S.renameRequest=null;S.profileName='';
    S.offRole?.();S.offSuspension?.();S.offRole=null;S.offSuspension=null;S.admin=false;S.suspension=null;schedule();
    if (!user) return;
    S.offRole=onValue(ref(S.db,'adminRoles/'+user.uid),s=>{S.admin=s.val()==='admin';schedule();},()=>{S.admin=false;schedule();});
    S.offSuspension=onValue(ref(S.db,'moderation/suspensions/'+user.uid),s=>{S.suspension=s.val();schedule();},()=>{});
    S.offExtra.push(onValue(ref(S.db,'moderation/warnings/'+user.uid),s=>{S.warnings=s.val()||{};schedule();},()=>{}));
    S.offExtra.push(onValue(ref(S.db,'moderation/renameRequests/'+user.uid),s=>{S.renameRequest=s.val();schedule();},()=>{}));
    S.offExtra.push(onValue(ref(S.db,'social/profiles/'+user.uid+'/username'),s=>{S.profileName=s.val()||'';schedule();},()=>{}));
    S.offBlocks = onValue(ref(S.db, `social/blocks/${user.uid}`), (snap) => { S.blocked = snap.val() || {}; schedule(); }, () => {});
    // the public profile must not carry the Google e-mail or display name
    get(ref(S.db, `social/profiles/${user.uid}`)).then((s) => { const p = s.val(); if (p && (p.googleEmail != null || p.displayName != null)) update(ref(S.db, `social/profiles/${user.uid}`), { googleEmail: null, displayName: null }).catch(() => {}); }).catch(() => {});
  });
  onValue(ref(S.db,'gameControl/settings'),s=>{S.control=s.val();schedule();},()=>{});
  onValue(ref(S.db,'.info/serverTimeOffset'),s=>{S.serverOffset=Number(s.val())||0;schedule();},()=>{});
  setInterval(schedule,30000);
  new MutationObserver(() => schedule()).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', onClick, true);
  style();
  sweep();
}

// ── page decoration ──
// at most once a frame, and only writes what changed (its own writes must not keep re-triggering the observer)
let queued = false;
function schedule() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sweep(); }); }
const setHTML = (el, html) => { if (el.innerHTML !== html) el.innerHTML = html; };
function sweep() {
  document.querySelectorAll('[data-feedback-mount]').forEach(mountFeedback);
  // account card under every sign-out button (profile sheet, social panel)
  document.querySelectorAll('[data-act="logout"]').forEach((btn) => {
    if (btn.nextElementSibling?.classList.contains('nx-safe-card')) return;
    const card = document.createElement('div');
    card.className = 'nx-safe-card';
    card.innerHTML = accountCard();
    btn.after(card);
  });
  const bl = blockedList(), n = Object.keys(S.blocked).length;
  document.querySelectorAll('.nx-safe-blocked').forEach((el) => setHTML(el, bl));
  document.querySelectorAll('.nx-safe-details summary').forEach((el) => { const t = `Engellenen oyuncular (${n})`; if (el.textContent !== t) el.textContent = t; });
  // friend menus: report / block
  document.querySelectorAll('[data-nx-friend-menu]').forEach((menu) => {
    if (menu.querySelector('[data-safe-report]')) return;
    const uid = menu.dataset.nxFriendMenu, name = menu.closest('[data-nx-friend-row]')?.querySelector('b,strong,.nx-drawer-name')?.textContent?.replace(/^@/, '') || '';
    menu.insertAdjacentHTML('beforeend', actionButtons(uid, name, 'nx-drawer-action'));
  });
  // friend requests from blocked players: hidden (and declined)
  document.querySelectorAll('[data-nx-friend-accept],[data-accept]').forEach((b) => {
    const uid = b.dataset.nxFriendAccept || b.dataset.accept;
    if (!uid || !S.blocked[uid]) return;
    const row = b.closest('.nx-drawer-invite,.nx-social-item,li,div') || b;
    if (row.style.display === 'none') return;
    row.style.display = 'none';
    if (S.user) remove(ref(S.db, `social/friendRequests/${S.user.uid}/${uid}`)).catch(() => {});
  });
  // a player's card (leaderboard / profile pop-up)
  const card = document.querySelector('.nx-pc');
  if (card && S.lastCard && !card.querySelector('[data-safe-report]') && !card.querySelector('.nx-pc-loading') && S.user && S.lastCard.uid !== S.user.uid) {
    const body = card.querySelector('.nx-pc-body') || card;
    body.insertAdjacentHTML('beforeend', `<div class="nx-safe-row">${actionButtons(S.lastCard.uid, S.lastCard.name, 'nx-safe-btn')}</div>`);
  }
  document.querySelectorAll('[data-safe-admin]').forEach(b=>{if(!S.admin)b.remove();});
  document.querySelectorAll('[data-safe-report]').forEach(b=>{
    if(!S.admin||!S.user||b.dataset.safeReport===S.user.uid||b.nextElementSibling?.hasAttribute('data-safe-admin'))return;
    const a=document.createElement('button');a.type='button';a.className=b.className;a.dataset.safeAdmin=b.dataset.safeReport;a.dataset.safeName=b.dataset.safeName||'';a.textContent='YÖNET';b.after(a);
  });
  if(S.admin&&S.user)document.querySelectorAll('#nxFindResult [data-add]').forEach(b=>{
    const uid=b.dataset.add;if(!uid||uid===S.user.uid||b.nextElementSibling?.hasAttribute('data-safe-admin'))return;
    const a=document.createElement('button');a.type='button';a.className=b.className;a.dataset.safeAdmin=uid;a.dataset.safeName=b.parentElement?.querySelector('b')?.textContent?.replace(/^@/,'')||'';a.textContent='YÖNET';b.after(a);
  });
  document.querySelectorAll('[data-safe-admin-panel]').forEach(a=>{if(!S.admin)a.remove();});
  if(S.admin)document.querySelectorAll('.nx-safe-card').forEach(c=>{if(!c.querySelector('[data-safe-admin-panel]')){const a=document.createElement('a');a.dataset.safeAdminPanel='1';a.className='nx-safe-link';a.href=new URL('admin/',base).href;a.textContent='YÖNETİCİ PANELİ';c.prepend(a);}});
  const latest=Object.entries(S.warnings).sort((a,b)=>Number(b[1]?.at)-Number(a[1]?.at))[0];
  const warningKey=latest&&S.user?'nx-warning-'+S.user.uid+'-'+latest[0]:'';
  let dismissed=false;try{dismissed=!!warningKey&&localStorage.getItem(warningKey)==='1';}catch{}
  const renameDue=S.renameRequest?.active===true&&S.profileName===S.renameRequest.oldName;
  const texts=[S.control?.maintenance?'Çevrimiçi oyunlar bakımda.':'',S.control?.announcement||'',renameDue?'Oyuncu adını değiştirmen gerekiyor. Profilinden yeni isim seç: '+S.renameRequest.reason:'',latest&&!dismissed?'Yönetici uyarısı: '+String(latest[1]?.reason||''):''].filter(Boolean);
  let banner=document.getElementById('nx-admin-notice');
  if(texts.length){if(!banner){banner=document.createElement('aside');banner.id='nx-admin-notice';banner.style.cssText='position:fixed;bottom:100px;left:10px;right:10px;z-index:2147482998;background:#19272d;color:white;border:1px solid #BAFF18;padding:10px;border-radius:8px;font:14px system-ui';banner.setAttribute('role','status');document.body.append(banner);}
    const signature=JSON.stringify([texts,warningKey]);if(banner.dataset.signature!==signature){banner.dataset.signature=signature;banner.replaceChildren();for(const text of texts){const line=document.createElement('p');line.textContent=text;banner.append(line);}if(latest&&!dismissed){const b=document.createElement('button');b.textContent='Uyarıyı okudum';b.onclick=()=>{try{localStorage.setItem(warningKey,'1');}catch{}schedule();};banner.append(b);}}
  }else banner?.remove();
  const suspended=isSuspended(S.suspension,Date.now()+S.serverOffset);let notice=document.getElementById('nx-suspension-notice');
  if(suspended&&!notice){notice=document.createElement('div');notice.id='nx-suspension-notice';notice.setAttribute('role','alert');notice.style.cssText='position:fixed;top:0;left:0;right:0;z-index:2147482999;padding:10px;background:#40222b;color:white;text-align:center;font:600 14px system-ui';document.body.append(notice);}
  if(suspended){const t='Çevrimiçi erişim askıya alındı: '+String(S.suspension.reason||'Kurallar ihlali');if(notice.textContent!==t)notice.textContent=t;}else notice?.remove();
}
function actionButtons(uid, name, cls) {
  const b = !!S.blocked[uid];
  return `<button type="button" class="${cls}" data-safe-report="${esc(uid)}" data-safe-name="${esc(name)}">BİLDİR</button>`
    + `<button type="button" class="${cls} danger" data-safe-block="${esc(uid)}" data-safe-name="${esc(name)}" data-on="${b ? 1 : 0}">${b ? 'ENGELİ KALDIR' : 'ENGELLE'}</button>`;
}
function consentApi() { try { return top.NEON_CONSENT || window.NEON_CONSENT || null; } catch (_) { return window.NEON_CONSENT || null; } }
function accountCard() {
  const n = Object.keys(S.blocked).length;
  return `<span class="nx-safe-label">HESAP VE GİZLİLİK</span>
    <a class="nx-safe-link" href="${new URL('gizlilik.html', webBase).href}" target="_blank" rel="noopener">Gizlilik politikası</a>
    <a class="nx-safe-link" href="${new URL('kvkk.html', webBase).href}" target="_blank" rel="noopener">KVKK aydınlatma metni</a>
    ${consentApi()?.inApp ? '' : '<a class="nx-safe-link" href="#" data-safe-consent>Çerez tercihleri</a>'}
    <details class="nx-safe-details"><summary>Engellenen oyuncular (${n})</summary><div class="nx-safe-blocked">${blockedList()}</div></details>
    <button type="button" class="nx-safe-delete" data-safe-delete>HESABIMI SİL</button>`;
}
function blockedList() {
  const list = Object.entries(S.blocked);
  return list.length ? list.map(([uid, x]) => `<div class="nx-safe-bl"><span>@${esc(x?.username || 'oyuncu')}</span><button type="button" data-safe-block="${esc(uid)}" data-safe-name="${esc(x?.username || '')}" data-on="1">KALDIR</button></div>`).join('') : '<small>Engellediğin oyuncu yok.</small>';
}

// ── actions ──
async function onClick(e) {
  const lb = e.target.closest?.('[data-lb-player]');
  if (lb) S.lastCard = { uid: lb.dataset.lbPlayer, name: lb.dataset.lbName || '' };
  const adm=e.target.closest?.('[data-safe-admin]');
  if(adm){e.preventDefault();e.stopPropagation();if(S.admin&&S.user)openAdminTools(S.db,S.user.uid,adm.dataset.safeAdmin,adm.dataset.safeName);return;}
  const consent = e.target.closest?.('[data-safe-consent]');
  if (consent) {
    // the consent box lives in the top page (neon-consent-v1.js); from a game page without it, the next home visit asks again
    e.preventDefault(); e.stopPropagation();
    const c = consentApi();
    if (c) c.reset(); else { try { localStorage.removeItem('neon-consent-v1'); } catch (_) {} }
    return;
  }
  const rep = e.target.closest?.('[data-safe-report]'), blk = e.target.closest?.('[data-safe-block]'), del = e.target.closest?.('[data-safe-delete]');
  if (!rep && !blk && !del) return;
  e.preventDefault(); e.stopPropagation();
  if (rep) return reportDialog(rep.dataset.safeReport, rep.dataset.safeName);
  if (blk) return toggleBlock(blk.dataset.safeBlock, blk.dataset.safeName, blk.dataset.on === '1');
  if (del) return deleteDialog();
}

const REASONS = [['name', 'Uygunsuz kullanıcı adı'], ['abuse', 'Hakaret / taciz'], ['cheat', 'Hile'], ['other', 'Diğer']];
const FEEDBACK_KINDS=Object.freeze({complaint:'Şikâyet',bug:'Teknik sorun',suggestion:'Öneri',note:'Not / diğer'});
async function submitFeedback(kind,rawText){
 const text=String(rawText||'').trim();
 if(!S.user)throw Error('Mesaj göndermek için önce oyuna giriş yap. Misafir hesabı da kullanılabilir.');
 if(!Object.hasOwn(FEEDBACK_KINDS,kind)||!text||text.length>600)throw Error('Lütfen 1–600 karakter arasında bir mesaj yaz.');
 await report({kind,reason:'feedback',text});
}
function mountFeedback(host){
 if(host.querySelector('form[data-nx-feedback-form]'))return;
 const form=document.createElement('form');form.dataset.nxFeedbackForm='1';
 form.innerHTML=`<p class="nx-feedback-intro">Mesajın doğrudan NEON XI yönetimine ulaşır. Kişisel bilgi veya şifre paylaşma.</p>
 <label>Bildirim türü<select class="nx-safe-input" data-feedback-kind>${Object.entries(FEEDBACK_KINDS).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label>
 <label>Mesajın<textarea class="nx-safe-note" data-feedback-text maxlength="600" required placeholder="Şikâyetini veya önerini buraya yaz…"></textarea></label>
 <div class="nx-feedback-bottom"><small data-feedback-count>0 / 600</small><button type="submit" class="nx-feedback-send">GÖNDER</button></div><p class="nx-feedback-status" role="status" aria-live="polite"></p>`;
 const input=form.querySelector('[data-feedback-text]'),kind=form.querySelector('[data-feedback-kind]'),status=form.querySelector('.nx-feedback-status'),button=form.querySelector('button[type="submit"]'),count=form.querySelector('[data-feedback-count]');
 input.addEventListener('input',()=>{count.textContent=input.value.length+' / 600';});
 form.addEventListener('submit',async e=>{e.preventDefault();if(button.disabled)return;button.disabled=true;status.classList.remove('err');status.textContent='Gönderiliyor…';
 try{await submitFeedback(kind.value,input.value);input.value='';count.textContent='0 / 600';status.textContent='Mesajın yönetim ekibine ulaştı. Teşekkürler!';}
 catch(err){status.classList.add('err');status.textContent=err?.message||'Mesaj gönderilemedi. Tekrar dene.';}finally{button.disabled=false;}
 });
 host.replaceChildren(form);
}
function openFeedback(){
 const section=document.querySelector('[data-nx-feedback]');if(!section){toast('Şikâyet ve öneri sekmesini ana menüden aç.');return;}
 section.open=true;mountFeedback(section.querySelector('[data-feedback-mount]'));section.scrollIntoView({block:'nearest'});
}
function reportDialog(uid, name) {
  modal(`<h3>@${esc(name || 'oyuncu')} bildir</h3><p>Neden bildiriyorsun?</p>
    <div class="nx-safe-reasons">${REASONS.map(([k, t], i) => `<label><input type="radio" name="nxr" value="${k}"${i ? '' : ' checked'}> ${t}</label>`).join('')}</div>
    <textarea class="nx-safe-note" maxlength="300" placeholder="İstersen kısa bir not ekle (en fazla 300 karakter)"></textarea>
    <div class="nx-safe-actions"><button type="button" data-x>VAZGEÇ</button><button type="button" class="primary" data-ok>GÖNDER</button></div>`, async (box) => {
    const reason = box.querySelector('input[name="nxr"]:checked')?.value || 'other';
    await report({ kind: 'player', target: uid, name, reason, text: box.querySelector('.nx-safe-note').value });
    return 'Bildirimin alındı. Teşekkürler; inceleyeceğiz.';
  });
}
/** report({kind:'player'|'ai'|'content', target?, name?, reason?, text?}) → writes social/reports/{id} */
async function report({ kind = 'content', target = '', name = '', reason = '', text = '' } = {}) {
  if (!S.user) throw new Error('Bildirmek için giriş yapmalısın.');
  await set(push(ref(S.db, 'social/reports')), {
    by: S.user.uid, kind: String(kind).slice(0, 16), target: String(target || '').slice(0, 128), name: String(name || '').slice(0, 40),
    reason: String(reason || '').slice(0, 24), text: String(text || '').slice(0, 600), page: location.pathname.slice(0, 120), at: serverTimestamp(),
  });
  return true;
}
async function toggleBlock(uid, name, on) {
  if (!S.user || !uid || uid === S.user.uid) return;
  if (on) { await remove(ref(S.db, `social/blocks/${S.user.uid}/${uid}`)).catch(() => {}); toast(`@${name} engeli kaldırıldı.`); return; }
  if (!confirm(`@${name} engellensin mi? Arkadaşlıktan çıkarılır, sana istek ve davet gönderemez.`)) return;
  const me = S.user.uid;
  await set(ref(S.db, `social/blocks/${me}/${uid}`), { username: String(name || '').slice(0, 24), at: serverTimestamp() });
  await Promise.allSettled([remove(ref(S.db, `social/friends/${me}/${uid}`)), remove(ref(S.db, `social/friends/${uid}/${me}`)), remove(ref(S.db, `social/friendRequests/${me}/${uid}`))]);
  toast(`@${name} engellendi.`);
  document.querySelector('.nx-pc-shade')?.remove();
}

function deleteDialog() {
  if (!S.user) return;
  const guest = S.user.isAnonymous;
  modal(`<h3>Hesabını sil</h3><p>Oyuncu adın, arkadaşların, istatistiklerin, liderlik ve rekor kayıtların ve giriş hesabın <b>kalıcı olarak silinir</b>. Bu işlem geri alınamaz.</p>
    ${guest ? '' : '<p class="nx-safe-muted">Güvenlik için Google hesabınla bir kez daha doğrulaman istenebilir.</p>'}
    <label class="nx-safe-confirm">Onaylamak için <b>SİL</b> yaz: <input class="nx-safe-input" autocomplete="off" maxlength="4"></label>
    <div class="nx-safe-actions"><button type="button" data-x>VAZGEÇ</button><button type="button" class="danger" data-ok>HESABIMI SİL</button></div>`, async (box) => {
    if (box.querySelector('.nx-safe-input').value.trim().toLocaleUpperCase('tr') !== 'SİL') throw new Error('Onay için SİL yazmalısın.');
    await deleteAccount();
    setTimeout(() => location.reload(), 1800);
    return 'Hesabın ve verilerin silindi.';
  });
}
async function deleteAccount() {
  const user = S.auth.currentUser; if (!user) throw new Error('Giriş yapılmamış.');
  const uid = user.uid, db = S.db, r = (p) => ref(db, p);
  // Google accounts may need a fresh sign-in before the account can be deleted: ask first, so the data is not
  // removed while the account itself stays
  if (!user.isAnonymous && Date.now() - Date.parse(user.metadata?.lastSignInTime || 0) > 4 * 60 * 1000) {
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
  }
  const val = async (p) => { try { return (await get(r(p))).val(); } catch { return null; } };
  const [profile, friends, party] = await Promise.all([val(`social/profiles/${uid}`), val(`social/friends/${uid}`), val(`social/userParty/${uid}`)]);
  try { await onDisconnect(r(`social/presence/${uid}`)).cancel(); } catch { /* none set */ }
  const paths = [`social/profiles/${uid}`, `social/presence/${uid}`, `social/leaderboards/allTime/${uid}`, `social/higherLower/allTime/${uid}`, `social/stats/${uid}`,
    `social/resultReceipts/${uid}`, `social/headToHead/${uid}`, `social/friends/${uid}`, `social/friendRequests/${uid}`, `social/userParty/${uid}`, `social/partyInvites/${uid}`, `social/blocks/${uid}`];
  if (profile?.key) paths.push(`social/usernames/${profile.key}`);
  for (const fid of Object.keys(friends || {})) paths.push(`social/friends/${fid}/${uid}`);
  const pid = typeof party === 'string' ? party : party?.id || party?.pid;
  if (pid) paths.push(`social/parties/${pid}/members/${uid}`);
  // weekly tables: this week and the past year
  for (let w = 0; w < 53; w++) { const k = weekKey(new Date(Date.now() - w * 7 * 864e5)); paths.push(`social/leaderboards/weekly/${k}/${uid}`, `social/higherLower/weekly/${k}/${uid}`, `social/weeklyStats/${k}/${uid}`); }
  await Promise.allSettled(paths.map((p) => remove(r(p))));
  await deleteUser(user);
  try { localStorage.removeItem('nxGuestName'); } catch { /* ignore */ }
}

// ── small UI ──
function modal(html, onOk) {
  document.querySelector('.nx-safe-shade')?.remove();
  const el = document.createElement('div');
  el.className = 'nx-safe-shade'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="nx-safe-box">${html}<p class="nx-safe-msg" aria-live="polite"></p></div>`;
  document.body.appendChild(el);
  const msg = el.querySelector('.nx-safe-msg'), ok = el.querySelector('[data-ok]');
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-x]')) el.remove(); });
  ok?.addEventListener('click', async () => {
    ok.disabled = true; msg.textContent = 'İşleniyor…'; msg.classList.remove('err');
    try { msg.textContent = await onOk(el.querySelector('.nx-safe-box')); setTimeout(() => el.remove(), 1600); }
    catch (err) { msg.textContent = err?.code === 'auth/popup-closed-by-user' ? 'Doğrulama penceresi kapatıldı; hesap silinmedi.' : err?.message || 'İşlem yapılamadı.'; msg.classList.add('err'); ok.disabled = false; }
  });
}
function toast(t) { const d = document.createElement('div'); d.className = 'nx-safe-toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); }
function style() {
  if (document.getElementById('nx-safe-style')) return;
  const s = document.createElement('style'); s.id = 'nx-safe-style';
  s.textContent = `.nx-safe-card{margin:14px 0 4px;padding:14px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);display:grid;gap:10px;text-align:left}
.nx-safe-label{font:800 11px/1 system-ui;letter-spacing:.18em;color:#9aa79f}
.nx-safe-link{color:#baff18;font:700 14px system-ui;text-decoration:none}.nx-safe-link:hover{text-decoration:underline}
.nx-safe-details summary{cursor:pointer;color:#e8efe9;font:600 14px system-ui}.nx-safe-blocked{display:grid;gap:6px;margin-top:8px}.nx-safe-blocked small{color:#9aa79f}
.nx-safe-bl{display:flex;justify-content:space-between;align-items:center;gap:8px;color:#e8efe9;font:600 14px system-ui}
.nx-safe-bl button,.nx-safe-btn{min-height:36px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#e8efe9;font:800 12px system-ui;letter-spacing:.08em;cursor:pointer}
.nx-safe-btn.danger{border-color:rgba(255,107,125,.5);color:#ff8a98}.nx-safe-row{display:flex;gap:8px;justify-content:center;margin-top:12px}
.nx-safe-delete{min-height:42px;border-radius:12px;border:1px solid rgba(255,107,125,.55);background:rgba(255,107,125,.08);color:#ff8a98;font:800 13px system-ui;letter-spacing:.12em;cursor:pointer}
.nx-safe-shade{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:16px;background:rgba(3,5,7,.78);backdrop-filter:blur(6px)}
.nx-safe-box{width:min(420px,100%);max-height:90vh;overflow:auto;padding:20px;border-radius:18px;background:#0f1418;border:1px solid rgba(255,255,255,.1);color:#e8efe9;font:15px/1.45 system-ui;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.nx-safe-box h3{margin:0 0 8px;font:800 20px system-ui}.nx-safe-box p{margin:0 0 10px;color:#c9d3cc}.nx-safe-muted{color:#9aa79f!important;font-size:13px}
.nx-safe-reasons{display:grid;gap:8px;margin:8px 0 12px}.nx-safe-reasons label{display:flex;gap:8px;align-items:center}
.nx-safe-note,.nx-safe-input{width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#070a0c;color:#fff;font:15px system-ui;padding:10px}
.nx-safe-note{min-height:70px;resize:vertical}.nx-safe-confirm{display:grid;gap:6px;margin:6px 0 12px;font-size:14px}
.nx-safe-actions{display:flex;gap:10px;justify-content:flex-end}.nx-safe-actions button{min-height:42px;padding:0 16px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#e8efe9;font:800 13px system-ui;letter-spacing:.08em;cursor:pointer}
.nx-safe-actions .primary{background:#baff18;color:#0a0f02;border:0}.nx-safe-actions .danger{background:#ff6b7d;color:#1a0306;border:0}.nx-safe-actions button:disabled{opacity:.5}
.nx-safe-msg{min-height:1.2em;margin:10px 0 0!important;color:#baff18!important;font-size:14px}.nx-safe-msg.err{color:#ff8a98!important}
.nx-safe-toast{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483001;padding:10px 16px;border-radius:12px;background:#141a20;border:1px solid rgba(186,255,24,.4);color:#e8efe9;font:700 14px system-ui}`;
  document.head.appendChild(s);
}

window.NEON_SAFETY = Object.freeze({ report, openFeedback, get blocked() { return { ...S.blocked }; } });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
