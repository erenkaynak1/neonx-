import {getApp,getApps} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import {getDatabase,get,onDisconnect,onValue,ref,remove,runTransaction,set,update} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';
import {isFresh,countOthers,waitLoop,waitPanel} from './match-wait-v1.js';

const MODES={
  draftxi:{label:'Draft XI',path:'draft-xi/draft.html',players:2},
  xox:{label:'Futbol XOX',path:'side-games/football-xox/index.html',players:2},
  twin:{label:'Kariyer İkizi',path:'side-games/career-twin/index.html',players:2},
  imposter:{label:'Futbol Imposter',path:'side-games/futbol-imposter.html',players:3},
  wordle:{label:'Football Wordle',path:'side-games/football-wordle/online.html',players:2},
  reverse:{label:'RE:VERSE',path:'side-games/reverse-xi/index.html',players:2},
  en11:{label:'EN 11',path:'side-games/en11/index.html',players:2},
  fethet:{label:'Saha Fethi',path:'side-games/fethet/index.html',players:2},
  auction:{label:'Açık Artırma',path:'side-games/acik-artirma/index.html',players:2}
};
// Two-player games share social/matchQueues/{mode} with neon-social.js, so a player searching from the home
// screen and one searching from a game page land in the same queue.
const NOT_MATCHED=new Set(['draft','wordle']);
const LEGACY_MATCH_MODES=new Set(['draftxi','draft','xox','twin','reverse','en11','fethet','auction']);
// Random game shares one queue with neon-social.js (queuePath('random') = social/universalQueuesV2/random);
// the pair completer picks the game for both.
const RANDOM_GAMES=['draftxi','xox','twin','en11','fethet','auction'];
const base=new URL('../',import.meta.url);
const state={
  auth:null,db:null,user:null,
  queue:null,queueOff:null,
  requestOff:null,inviteOff:null,
  requestCount:0,inviteCount:0,
  patchedOpen:false,badgeObserver:null
};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Draft XI players meet only on the same match engine (see DRAFT_XI_ENGINE in neon-social.js; keep both equal)
const DRAFT_XI_ENGINE='0.10.2';
const queueName=mode=>mode==='draftxi'?`draftxi_${DRAFT_XI_ENGINE.replace(/\./g,'_')}`:mode;
// … and on the same player pool (DRAFT_XI_POOL there)
const DRAFT_XI_POOL='NeonXI-20261231';
const DRAFT_XI_BUILD=`${DRAFT_XI_ENGINE}-${DRAFT_XI_POOL}`;
const queueKey=mode=>mode==='draftxi'?`${queueName(mode)}_${DRAFT_XI_POOL.replace(/\W/g,'_')}`:mode;
const queuePath=mode=>LEGACY_MATCH_MODES.has(mode)?`social/matchQueues/${queueKey(mode)}`:`social/universalQueuesV2/${mode}`;

function profile(){return window.NEON_SOCIAL?.profile||null}
function identity(){
  const p=profile(),u=state.auth?.currentUser;
  if(!u||!p?.username)return null;
  try{localStorage.setItem('nxSocialUsername',p.username);localStorage.setItem('nxSocialUid',u.uid)}catch{}
  window.NEON_IDENTITY={uid:u.uid,username:p.username,guest:Boolean(u.isAnonymous)};
  return {uid:u.uid,username:p.username};
}
function status(text,error=false){
  const el=document.querySelector('.nx-social-status');
  if(!el)return;
  if(el.textContent!==text)el.textContent=text;
  el.classList.toggle('error',Boolean(error));
}
function addStyle(){
  if(document.getElementById('nx-social-safe-v4-style'))return;
  const s=document.createElement('style');s.id='nx-social-safe-v4-style';s.textContent=`
    .nx-safe-toast-stack{position:fixed;z-index:500600;right:14px;top:max(14px,env(safe-area-inset-top));width:min(360px,calc(100vw - 28px));display:grid;gap:8px;pointer-events:none;font-family:system-ui,sans-serif}
    .nx-safe-toast{pointer-events:auto;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;border:1px solid rgba(186,255,24,.46);border-radius:14px;background:linear-gradient(180deg,rgba(8,22,15,.98),rgba(2,9,6,.98));box-shadow:0 18px 48px rgba(0,0,0,.46),0 0 22px rgba(186,255,24,.09);padding:11px 12px;color:#f5fff7}
    .nx-safe-toast b{display:block;color:#cfff54;font-size:10px;letter-spacing:.08em;margin-bottom:3px}.nx-safe-toast span{font-size:12px;line-height:1.35}.nx-safe-toast button{min-height:34px;padding:0 10px;border:1px solid rgba(186,255,24,.42);border-radius:9px;background:rgba(186,255,24,.08);color:#dcff76;font-weight:850;font-size:10px;cursor:pointer}
    .nx-safe-match-hint{margin:-1px 0 10px;color:#8fa297;font-size:11px;text-align:center}
    .nx-safe-home-badge{position:absolute;z-index:30;left:16.7%;top:3.05%;min-width:25px;height:25px;padding:0 6px;border:2px solid #08120c;border-radius:999px;background:#ff496b;color:#fff;display:none;place-items:center;font:900 11px/1 system-ui,sans-serif;box-shadow:0 0 13px rgba(255,73,107,.56);pointer-events:none}.nx-safe-home-badge.show{display:grid}
    @media(max-width:560px){.nx-safe-toast-stack{left:10px;right:10px;width:auto}}
  `;document.head.appendChild(s);
}
function toast(title,text,tab='play',ttl=6500){
  let stack=document.querySelector('.nx-safe-toast-stack');
  if(!stack){stack=document.createElement('div');stack.className='nx-safe-toast-stack';document.body.appendChild(stack)}
  const item=document.createElement('div');item.className='nx-safe-toast';
  item.innerHTML=`<div><b>${esc(title)}</b><span>${esc(text)}</span></div><button type="button">GÖR</button>`;
  item.querySelector('button').onclick=()=>{item.remove();window.NEON_SOCIAL?.open?.(tab)};
  stack.appendChild(item);setTimeout(()=>item.remove(),ttl);
}
function ensureBadge(){
  const canvas=document.querySelector('#bootHome.nx-approved-home-v1 .nx-approved-canvas');if(!canvas)return false;
  let b=canvas.querySelector('.nx-safe-home-badge');
  if(!b){b=document.createElement('div');b.className='nx-safe-home-badge';canvas.appendChild(b)}
  const count=state.requestCount+state.inviteCount;
  const text=count>99?'99+':String(count);
  if(b.textContent!==text)b.textContent=text;
  b.classList.toggle('show',count>0);
  return true;
}
function ensureBadgeTarget(){
  if(ensureBadge()){state.badgeObserver?.disconnect();state.badgeObserver=null;return}
  if(state.badgeObserver)return;
  state.badgeObserver=new MutationObserver(()=>{if(ensureBadge()){state.badgeObserver?.disconnect();state.badgeObserver=null}});
  state.badgeObserver.observe(document.documentElement,{subtree:true,childList:true});
}
function seen(type,uid,key){const k=`nxSeenV4:${type}:${uid}:${key}`;if(sessionStorage.getItem(k))return true;sessionStorage.setItem(k,'1');return false}
function bindNotifications(user){
  state.requestOff?.();state.inviteOff?.();
  state.requestOff=onValue(ref(state.db,`social/friendRequests/${user.uid}`),s=>{
    const data=s.val()||{};state.requestCount=Object.keys(data).length;ensureBadgeTarget();
    for(const [fromUid,x] of Object.entries(data)){if(seen('friend',user.uid,fromUid))continue;toast('ARKADAŞLIK İSTEĞİ',`${x?.username||'Bir oyuncu'} arkadaşın olmak istiyor.`,'invites')}
  });
  let inviteSnapshotLoaded=false;
  state.inviteOff=onValue(ref(state.db,`social/partyInvites/${user.uid}`),s=>{
    const liveUpdate=inviteSnapshotLoaded;
    inviteSnapshotLoaded=true;
    const data=s.val()||{};state.inviteCount=Object.keys(data).length;ensureBadgeTarget();
    let freshInvite=false;
    for(const [partyId,x] of Object.entries(data)){
      if(seen('party',user.uid,`${partyId}:${x?.createdAt||''}`))continue; // a second invitation to the same party is news again
      toast('PARTİ DAVETİ',`${x?.fromName||'Bir oyuncu'} seni partisine çağırıyor.`,'invites');
      freshInvite=true;
    }
    // Keep pending invites visible on entry, but don't replay a chime on login/reload.
    if(liveUpdate&&freshInvite&&!document.hidden)window.NXFX?.playSound('invite');
  });
}
// Internal transport id for the match room; players never see or type it. Each game validates its own
// format (XOX, Career Twin, EN 11, Saha Fethi and Açık Artırma take four digits), so the id must be made for the game that will open.
const NUMERIC_ROOM_GAMES=new Set(['draftxi','xox','twin','en11','fethet','auction']);
function code(game){return NUMERIC_ROOM_GAMES.has(game)?String(Math.floor(1000+Math.random()*9000)):[...Array(6)].map(()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*32)]).join('')}
function targetUrl(mode,data,me){
  const c=MODES[mode];if(!c)return null;
  const members=Array.isArray(data.members)?data.members:[me.uid,data.opponentUid].filter(Boolean),others=members.filter(x=>x!==me.uid);
  const u=new URL(c.path,base),role=data.role||(data.hostUid===me.uid?'host':'guest');
  const params={nxAuto:'1',nxRole:role,nxCode:data.roomCode||data.code||'',nxName:me.username,nxUid:me.uid,nxOpponent:data.opponentUid||others[0]||'',nxMatch:data.matchId||'',nxPartySize:String(members.length||c.players),nxPlayers:members.join(',')};
  Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,String(v)));
  return u.href;
}
function searchingMarkup(mode){
  const v=document.querySelector('.nx-social-view[data-view="play"]');if(!v)return;
  const c=mode==='random'?{label:'Rastgele oyun',players:2}:MODES[mode];
  v.dataset.nxSafeSearching='1';
  v.innerHTML=`<div class="nx-social-searching"><b>${esc(c.label)}</b><div class="nx-search-pitch" aria-hidden="true"><span class="nx-search-goal left"></span><span class="nx-search-ball"></span><span class="nx-search-goal right"></span></div><div>${c.players===2?'Rakip':'Oyuncular'} aranıyor…</div><small style="display:block;margin:7px 0 13px;color:#91a397">${mode==='random'?'Rakip bulununca oyun rastgele seçilir.':'Arkadaş olmanız gerekmez'+(c.players>2?` · ${c.players} oyuncu olduğunda oyun başlayacak.`:'.')}</small><button class="nx-social-btn nx-social-danger" type="button" data-nx-safe-cancel>ARAMAYI İPTAL ET</button></div>`;
  v.querySelector('[data-nx-safe-cancel]').onclick=()=>cancelSearch(true);
  const q=state.queue;if(q)q.panel=waitPanel(v.querySelector('.nx-social-searching'),{mode,gamePath:MODES[mode]?.path,startedAt:q.startedAt,base,players:c.players,count:q.count,cancel:()=>cancelSearch(false)});
}
async function clearQueueEntries(mode,uid){
  if(!state.db||!mode||!uid)return;
  await Promise.allSettled([
    remove(ref(state.db,`social/matchQueues/${queueKey(mode)}/${uid}`)),
    remove(ref(state.db,`social/universalQueuesV2/${mode}/${uid}`))
  ]);
}
// neon-social.js repaints the play view on any social update; while this layer is searching it asks here first
window.NX_SAFE_SEARCH=()=>{if(!state.queue)return false;const v=document.querySelector('.nx-social-view[data-view="play"]');if(v&&!v.querySelector('.nx-social-searching'))searchingMarkup(state.queue.mode);return true};
async function cancelSearch(reopen=false){
  const q=state.queue;state.queue=null;q?.stop?.();state.queueOff?.();state.queueOff=null;
  if(q)await clearQueueEntries(q.mode,q.uid);
  if(reopen){status('Eşleşme araması iptal edildi.');window.NEON_SOCIAL?.open?.('play');setTimeout(patchPlay,0)}
}
async function startSearch(mode){
  const c=mode==='random'?{label:'Rastgele oyun',players:2}:MODES[mode],me=identity();if(!c)return;if(!me){window.NEON_SOCIAL?.open?.('friends');return}
  await cancelSearch(false);
  const path=queuePath(mode),self=ref(state.db,`${path}/${me.uid}`),joinedAt=Date.now(),legacy=LEGACY_MATCH_MODES.has(mode)||mode==='random';
  state.queue={mode,uid:me.uid,path,startedAt:joinedAt,count:null,stop:null,panel:null};const mine=state.queue;await clearQueueEntries(mode,me.uid);await set(self,{uid:me.uid,username:me.username,status:'waiting',joinedAt,seenAt:joinedAt,...(mode==='random'?{dx:DRAFT_XI_BUILD}:{})});onDisconnect(self).remove().catch(()=>{});
  searchingMarkup(mode);status(`${c.label}: eşleşme aranıyor…`);
  // re-run every few seconds while waiting (match-wait-v1.js): refresh seenAt, then try to match
  const attempt=async()=>(await runTransaction(ref(state.db,path),q=>{
    q=q||{};if(q[me.uid]?.status!=='waiting')return q;
    const now=Date.now();q[me.uid]={...q[me.uid],seenAt:now};
    if(legacy){
      const other=Object.values(q).filter(x=>x&&x.uid!==me.uid&&isFresh(x,now)).sort((a,b)=>Number(a.joinedAt||0)-Number(b.joinedAt||0))[0];
      if(!other)return q;
      const host=Number(other.joinedAt||joinedAt)<=joinedAt?other.uid:me.uid,matchId=`m_${Math.min(joinedAt,Number(other.joinedAt||joinedAt))}_${host.slice(0,7)}`;
      const games=other.dx===DRAFT_XI_BUILD?RANDOM_GAMES:RANDOM_GAMES.filter(g=>g!=='draftxi'),gameMode=mode==='random'?games[Math.floor(Math.random()*games.length)]:undefined,extra=gameMode?{gameMode}:{},roomCode=code(gameMode||mode);
      q[me.uid]={...q[me.uid],...extra,status:'matched',matchId,roomCode,role:me.uid===host?'host':'guest',opponentUid:other.uid};
      q[other.uid]={...q[other.uid],...extra,status:'matched',matchId,roomCode,role:other.uid===host?'host':'guest',opponentUid:me.uid};
      return q;
    }
    const waiting=Object.values(q).filter(x=>x&&isFresh(x,now)).sort((a,b)=>Number(a.joinedAt||0)-Number(b.joinedAt||0));
    if(waiting.length<c.players)return q;
    const group=waiting.slice(0,c.players),members=group.map(x=>x.uid);if(!members.includes(me.uid))return q;
    const hostUid=members[0],stamp=Math.min(...group.map(x=>Number(x.joinedAt||now))),matchId=`m2_${mode}_${stamp}_${hostUid.slice(0,7)}`,roomCode=code(mode);
    for(const p of group)q[p.uid]={...q[p.uid],status:'matched',members,hostUid,matchId,roomCode};
    return q;
  },{applyLocally:false})).snapshot.val();
  const seen=q=>{mine.count=countOthers(q,me.uid);mine.panel?.setCount(mine.count)};
  seen(await attempt());if(state.queue!==mine)return;
  mine.stop=waitLoop(attempt,q=>{if(state.queue===mine)seen(q)});
  state.queueOff=onValue(self,s=>{
    const data=s.val();if(data?.status!=='matched')return;
    const game=mode==='random'?data.gameMode:mode;if(!MODES[game])return;
    const url=targetUrl(game,data,me);state.queueOff?.();state.queueOff=null;mine.stop?.();state.queue=null;status(mode==='random'?`Eşleşme bulundu · ${MODES[game].label} açılıyor…`:'Eşleşme bulundu. Oyun açılıyor…');
    if(url)setTimeout(()=>{location.href=url},250);
  });
}
async function leaveParty(){
  const me=identity();if(!me)return;
  const partyId=String((await get(ref(state.db,`social/userParty/${me.uid}`))).val()||'');if(!partyId){status('Aktif bir partide değilsin.');return}
  const party=(await get(ref(state.db,`social/parties/${partyId}`))).val();
  if(!party){await remove(ref(state.db,`social/userParty/${me.uid}`));status('Eski parti kaydı temizlendi.');window.NEON_SOCIAL?.open?.('party');return}
  const remaining=Object.keys(party.members||{}).filter(uid=>uid!==me.uid),changes={[`social/userParty/${me.uid}`]:null};
  if(!remaining.length)changes[`social/parties/${partyId}`]=null;
  else{changes[`social/parties/${partyId}/members/${me.uid}`]=null;if(party.leaderUid===me.uid)changes[`social/parties/${partyId}/leaderUid`]=remaining[0]}
  await update(ref(state.db),changes);status('Partiden ayrıldın.');toast('PARTİ','Partiden ayrıldın.','party',3200);setTimeout(()=>window.NEON_SOCIAL?.open?.('party'),80);
}
function patchPlay(){
  const v=document.querySelector('.nx-social-view[data-view="play"]');if(!v||!v.classList.contains('active'))return;
  identity();
  if(state.queue){if(!v.dataset.nxSafeSearching)searchingMarkup(state.queue.mode);return}
  const select=v.querySelector('#nxMode');if(!select)return;
  if(!select.querySelector('option[value="random"]')){const r=document.createElement('option');r.value='random';r.textContent='Rastgele oyun · oyun otomatik seçilir';select.prepend(r)}
  // not offered for a random opponent: the classic Draft XI (retired) and Football Wordle (a game played alone)
  select.querySelectorAll('option[value="draft"],option[value="wordle"]').forEach((o)=>o.remove());
  for(const [key,c] of Object.entries(MODES))if(!NOT_MATCHED.has(key)&&!select.querySelector(`option[value="${key}"]`)){const o=document.createElement('option');o.value=key;o.textContent=c.label;select.appendChild(o)}
  const match=v.querySelector('[data-act="match"]');if(match&&match.textContent!=='RAKİP ARA')match.textContent='RAKİP ARA';
  if(!v.querySelector('.nx-safe-match-hint')){const h=document.createElement('div');h.className='nx-safe-match-hint';h.textContent='Arkadaş gerekmez · seçtiğin oyunda çevrimiçi oyuncularla otomatik eşleşirsin.';v.querySelector('.nx-social-choice')?.after(h)}
}
function bindClicks(){
  document.addEventListener('click',e=>{
    const leave=e.target.closest('.nx-social-shade [data-act="leave-party"]');if(leave){e.preventDefault();e.stopImmediatePropagation();leaveParty().catch(err=>status(err?.message||'Partiden çıkılamadı.',true));return}
    const match=e.target.closest('.nx-social-shade [data-act="match"]');if(match){const select=document.querySelector('.nx-social-view[data-view="play"] #nxMode');if(!select)return;e.preventDefault();e.stopImmediatePropagation();startSearch(select.value).catch(err=>{status(err?.message||'Eşleşme başlatılamadı.',true);window.NEON_SOCIAL?.open?.('play')});return}
    const online=e.target.closest('#bootHome.nx-approved-home-v1 .h-online');if(online){e.preventDefault();e.stopImmediatePropagation();window.NEON_SOCIAL?.open?.('play');setTimeout(patchPlay,0);return}
    if(e.target.closest('.nx-social-shade [data-tab="play"]'))setTimeout(patchPlay,0);
  },true);
}
function patchOpen(){
  if(state.patchedOpen||!window.NEON_SOCIAL?.open)return;
  const original=window.NEON_SOCIAL.open.bind(window.NEON_SOCIAL);
  window.NEON_SOCIAL.open=(tab='play')=>{original(tab);if(tab==='play')setTimeout(patchPlay,0)};state.patchedOpen=true;
}
function boot(){
  addStyle();bindClicks();ensureBadgeTarget();
  const wait=setInterval(()=>{
    if(!window.NEON_SOCIAL||!getApps().length)return;
    clearInterval(wait);state.auth=getAuth(getApp());state.db=getDatabase(getApp());patchOpen();patchPlay();
    onAuthStateChanged(state.auth,user=>{state.user=user;state.requestOff?.();state.inviteOff?.();state.requestCount=0;state.inviteCount=0;ensureBadgeTarget();if(user){identity();bindNotifications(user)}});
  },80);
}
window.addEventListener('beforeunload',()=>{if(state.queue)clearQueueEntries(state.queue.mode,state.queue.uid);state.badgeObserver?.disconnect()});
boot();
