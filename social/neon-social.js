import {socialIcon, activateDialog, deactivateDialog} from './neon-social-presentation.js';
import {isFresh,countOthers,waitLoop,waitPanel} from './match-wait-v1.js';
import {initializeApp,getApp,getApps} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {GoogleAuthProvider,getAuth,getRedirectResult,linkWithPopup,onAuthStateChanged,signInAnonymously,signInWithCredential,signInWithPopup,signOut} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import {getDatabase,get,limitToLast,onDisconnect,onValue,orderByChild,query,ref,remove,runTransaction,serverTimestamp,set,update} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';

const CONFIG={apiKey:'AIzaSyBLpXHGGTHXykKrnu8_Hv1i71oc3tpTNvY',authDomain:'neonxi.firebaseapp.com',databaseURL:'https://neonxi-default-rtdb.europe-west1.firebasedatabase.app',projectId:'neonxi',storageBucket:'neonxi.firebasestorage.app',messagingSenderId:'667191549799',appId:'1:667191549799:web:1e40feacbee09ed7f3d9c2'};
// retired from every chooser: the classic Draft XI (the new Draft XI is the game); old links still open
const RETIRED=new Set(['draft']);   // the classic Draft is gone; a party that still has it selected falls back to Draft XI
const MODES={draftxi:{label:'Draft XI',path:'draft-xi/draft.html',code:'numeric4',matchable:true,minParty:2,maxParty:8},xox:{label:'Futbol XOX',path:'side-games/football-xox/index.html',code:'numeric4',matchable:true},twin:{label:'Career Twin',path:'side-games/career-twin/index.html',code:'numeric4',matchable:true},imposter:{label:'Futbol Imposter',path:'side-games/futbol-imposter.html',code:'alpha5',matchable:true,minParty:3,maxParty:12},reverse:{label:'RE:VERSE',path:'side-games/reverse-xi/index.html',code:'alpha6',matchable:true,minParty:2,maxParty:2},en11:{label:'EN 11',path:'side-games/en11/index.html',code:'numeric4',matchable:true,minParty:2,maxParty:2},fethet:{label:'Saha Fethi',path:'side-games/fethet/index.html',code:'numeric4',matchable:true,minParty:2,maxParty:4},auction:{label:'Açık Artırma',path:'side-games/acik-artirma/index.html',code:'numeric4',matchable:true,minParty:2,maxParty:2}};
const base=new URL('../',import.meta.url),app=getApps().length?getApp():initializeApp(CONFIG),auth=getAuth(app),db=getDatabase(app);
const state={user:null,profile:null,friends:{},requests:{},invites:{},party:null,partyId:'',queueOff:null,partyOff:null,userOffs:[],friendOffs:[],presenceOff:null,presenceConnection:null,friendPresence:{},headToHead:{},weekly:{},allTime:{},hlAll:{},hlBoard:{},lbMine:{},lbReady:{},launchNonce:'',tab:'play',preferredMode:'draftxi'};
let statusEl,shade,button;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^a-z0-9_]/g,'').slice(0,20);
const clean=s=>String(s||'').replace(/[^A-Za-zÇĞİÖŞÜçğıöşü0-9_]/g,'').slice(0,20);
// Objectionable player names are refused before they are reserved (Reports and admin renames handle the rest).
// The key is already lower-case a-z0-9_; digits used as letters are mapped back and repeats collapsed (orrospu).
// ANY: refused anywhere in the name. WORD: refused only as a whole part, because inside a longer word they are
// innocent (nazi → nazif, sik → isik, got → gotik).
const BAD_ANY=['orospu','orosbu','pezevenk','kahpe','yarrak','yarag','sikerim','sikeyim','sikik','siktir','siktig','amcik','aminako','ananisik','gotveren','kaltak','fahise','gavat','yavsak','serefsiz','ibne','fuck','bitch','cunt','nigger','nigga','whore','faggot','asshole','motherf','porno','hitler','pedofil','tecavuz'];
const BAD_WORD=['amk','aq','mk','oc','pust','sik','got','nazi','sex','seks','anan','gay','dick','cock','pussy','slut','rape','isis'];
const badName=key=>{const k=String(key||'').replace(/[0134578]/g,c=>({0:'o',1:'i',3:'e',4:'a',5:'s',7:'t',8:'b'})[c]).replace(/(.)\1+/g,'$1');
  const flat=k.replace(/_/g,''),parts=String(key||'').split('_').map(w=>w.replace(/[0-9]+$/,'').replace(/[0134578]/g,c=>({0:'o',1:'i',3:'e',4:'a',5:'s',7:'t',8:'b'})[c]).replace(/(.)\1+/g,'$1')).filter(Boolean);
  return BAD_ANY.some(w=>flat.includes(w.replace(/(.)\1+/g,'$1')))||parts.some(w=>BAD_WORD.includes(w))};
const BAD_NAME_MSG='Bu oyuncu adı uygun değil. Başka bir ad dene.';
// Draft XI online: both phones play the match from one seed, each with its own engine, so only players on the same engine
// may meet. The store app carries its own copy of the game and can be older than the site: the engine version is part of
// the queue name. Must equal ENGINE_VERSION in draft-xi/engine/match.mjs (scripts/test_draft_xi_online.cjs checks it).
const DRAFT_XI_ENGINE='0.10.2';
const queueName=mode=>mode==='draftxi'?`draftxi_${DRAFT_XI_ENGINE.replace(/\./g,'_')}`:mode;
// The same holds for the player pool (POOL_VERSION in draft-xi/data/havuz-neon.mjs): with different pools the match was
// refused only in the room, after both players had been paired.
const DRAFT_XI_POOL='NeonXI-20261231';
const DRAFT_XI_BUILD=`${DRAFT_XI_ENGINE}-${DRAFT_XI_POOL}`;
const queueKey=mode=>mode==='draftxi'?`${queueName(mode)}_${DRAFT_XI_POOL.replace(/\W/g,'_')}`:mode;
// imposter groups of three use their own queue; every two-player game shares social/matchQueues/${queueKey(mode)}
const queuePath=mode=>mode==='random'?RANDOM_QUEUE:mode==='imposter'?`social/universalQueuesV2/${mode}`:`social/matchQueues/${queueKey(mode)}`;
const modeUrl=(mode,params={})=>{const u=new URL(MODES[mode].path,base);Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));return u.href};
const codeFor=mode=>MODES[mode].code==='numeric4'?String(Math.floor(1000+Math.random()*9000)):[...Array(MODES[mode].code==='alpha5'?5:6)].map(()=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random()*32)]).join('');
const emptyStats=()=>({wins:0,losses:0,draws:0,games:0});
const weekKey=(date=new Date())=>{const d=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())),day=d.getUTCDay()||7;d.setUTCDate(d.getUTCDate()-day+1);return d.toISOString().slice(0,10)};
const statValue=(stats,key)=>Number(stats?.[key]||0);
const winRate=stats=>statValue(stats,'games')?Math.round(statValue(stats,'wins')/statValue(stats,'games')*100):0;
const safeKey=value=>String(value||'match').replace(/[.#$\[\]/]/g,'_').slice(0,180);

function message(text,error=false){if(!statusEl)return;statusEl.textContent=text;statusEl.classList.toggle('error',error)}
const googleProvider=new GoogleAuthProvider();googleProvider.setCustomParameters({prompt:'select_account'});
// Warm the Firebase auth helper iframe right away. If it is still loading when the player taps,
// the Google window opens too late, the browser blocks it, and a later "allow" opens a tab that
// fails with "missing initial state". getRedirectResult only initialises the helper here.
getRedirectResult(auth).catch(()=>null);
const IN_APP_BROWSER=/FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|TikTok|musical_ly|Snapchat|GSA\/|; wv\)/i.test(navigator.userAgent||'');
// The Android app (Capacitor WebView): Google does not allow its sign-in page inside app WebViews, so the web popup
// cannot work there until the app gets a native Google sign-in. Say so plainly instead of "open it in Chrome".
const IN_NATIVE_APP=window.NEON_IN_APP===true||!!(window.Capacitor?.isNativePlatform?.())||location.protocol==='capacitor:'||(location.hostname==='localhost'&&!location.port);
const WHERE=IN_NATIVE_APP?'bu cihazda':'bu tarayıcıda';
const authHelp=code=>IN_NATIVE_APP&&code&&code!=='auth/popup-closed-by-user'&&code!=='auth/cancelled-popup-request'
  ?'Uygulamada Google ile giriş henüz çalışmıyor. Şimdilik misafir olarak oynayabilirsin; Google hesabınla neonfootball.com üzerinden girebilirsin.'
  :code==='auth/popup-blocked'
  ?(IN_APP_BROWSER?'Bu uygulama içi tarayıcı Google penceresini engelliyor. Sayfayı Safari veya Chrome\'da açıp tekrar dene.'
    :'Tarayıcı Google penceresini engelledi. Tarayıcının "izin ver" uyarısını kullanma; "Google ile devam et" butonuna bir kez daha dokun.')
  :code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request'?'Google giriş penceresi kapatıldı.'
  :code==='auth/unauthorized-domain'?'Bu alan adı Firebase Google girişinde yetkilendirilmemiş.'
  :code==='auth/operation-not-allowed'?'Firebase panelinde Google giriş sağlayıcısı etkinleştirilmemiş.'
  :code==='auth/network-request-failed'?'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.'
  :code==='auth/web-storage-unsupported'?'Tarayıcın site verilerini engelliyor. Gizli sekmeden çıkıp veya çerezlere izin verip tekrar dene.'
  :'';

async function signInGoogle(){
  // Android app (WebView): Google blocks its sign-in page inside apps, so the web popup cannot work there yet
  if(window.NEON_IN_APP===true||/; wv\)/.test(navigator.userAgent||'')){message('Uygulamada Google ile giriş yakında geliyor. Şimdilik "Misafir olarak devam et" ile oynayabilirsin.',true);return}
  message('Google hesabı açılıyor…');
  const current=auth.currentUser,guestUid=current?.isAnonymous?current.uid:'';
  try{
    // The popup must open in this same tap: no awaits before it.
    let result;
    try{result=current?.isAnonymous?await linkWithPopup(current,googleProvider):await signInWithPopup(auth,googleProvider)}
    catch(e){
      if(e?.code!=='auth/credential-already-in-use'&&e?.code!=='auth/email-already-in-use')throw e;
      // That Google account already owns a profile: reuse the credential, no second popup (it would be blocked).
      const credential=GoogleAuthProvider.credentialFromError(e);
      if(!credential)throw e;
      result=await signInWithCredential(auth,credential);
      state.user=result.user;message('Bu Google hesabındaki mevcut oyuncu profili açıldı.');return result;
    }
    state.user=result.user;
    if(guestUid&&result.user.uid===guestUid&&state.profile)await update(ref(db,`social/profiles/${guestUid}`),{accountType:'google',googleEmail:null,displayName:null,updatedAt:serverTimestamp()});
    message('Google hesabınla giriş yapıldı.');
    return result;
  }catch(e){
    message(authHelp(e?.code)||e?.message||'Google ile giriş yapılamadı.',true);
    if(e&&typeof e==='object')e.neonMessage=authHelp(e.code);
    throw e;
  }
}
async function continueAsGuest(){message('Yeni misafir hesabı hazırlanıyor…');try{if(auth.currentUser)await signOut(auth);const result=await signInAnonymously(auth);state.user=result.user;message('Yeni misafir hesabın hazır. Şimdi oyun içi adını seç.');return result}catch(e){const detail=e?.code==='auth/operation-not-allowed'?'Firebase panelinde Anonim giriş sağlayıcısı etkinleştirilmemiş.':(e?.message||'Misafir hesabı oluşturulamadı.');message(detail,true);throw e}}
async function signOutGoogle(){await stopPresence();await signOut(auth);message('Hesaptan çıkış yapıldı.')}

function shell(){
  document.head.insertAdjacentHTML('beforeend',`<link rel="stylesheet" href="${new URL('neon-social.css?v=20260918-social-polish',import.meta.url).href}">`);document.head.insertAdjacentHTML('beforeend',`<link rel="stylesheet" href="${new URL('neon-play-v1.css?v=3',import.meta.url).href}">`);
  button=document.createElement('button');button.className='nx-social-launch';button.type='button';button.textContent='SOSYAL';button.dataset.count='0';button.onclick=()=>open('play');document.body.appendChild(button);
  shade=document.createElement('div');shade.className='nx-social-shade';shade.innerHTML=`<section class="nx-social-panel" role="dialog" aria-modal="true" aria-label="NEON XI Sosyal"><div class="nx-social-head"><div class="nx-social-brand">${socialIcon("users")}<span><small>NEON XI</small><strong>Sosyal</strong></span></div><button class="nx-social-close" type="button" aria-label="Kapat">${socialIcon("x")}</button></div><div class="nx-social-tabs"><button type="button" data-tab="play">${socialIcon("device-gamepad-2")}<span>Oyna</span></button><button type="button" data-tab="friends">${socialIcon("users")}<span>Arkadaşlar</span></button><button type="button" data-tab="party">${socialIcon("users")}<span>Parti</span></button><button type="button" data-tab="leaderboard">${socialIcon("chart-bar")}<span>Liderlik</span></button></div><div class="nx-social-view" data-view="play"></div><div class="nx-social-view" data-view="friends"></div><div class="nx-social-view" data-view="party"></div><div class="nx-social-view" data-view="leaderboard"></div><div class="nx-social-status" role="status"></div></section>`;
  document.body.appendChild(shade);statusEl=shade.querySelector('.nx-social-status');shade.querySelector('.nx-social-close').onclick=close;
  shade.addEventListener('click',e=>{if(e.target===shade)close();const tab=e.target.closest('[data-tab]');if(tab)render(tab.dataset.tab)});
}
function open(tab='play'){shade.classList.add('open');render(tab);activateDialog(shade,close)}
function close(){shade.classList.remove('open');deactivateDialog(shade)}
function requireProfile(){if(!state.user){message('Önce Google hesabınla giriş yap veya misafir olarak devam et.',true);render('friends');return false}if(state.profile)return true;message('Önce benzersiz oyuncu adını oluştur.',true);render('friends');return false}
function signedOutMarkup(){return `<div class="nx-auth-welcome">
  <div class="nx-auth-emblem" aria-hidden="true">${socialIcon('users')}</div>
  <h2>Birlikte oynamaya başla</h2>
  <p class="nx-auth-intro">Arkadaşlarını bul, partini kur ve sahaya çık.</p>
  <button type="button" class="nx-social-btn nx-auth-google" data-act="google-login"><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" width="24" height="24" alt="">Google ile devam et</button>
  <p class="nx-auth-note">Google ile ilerlemen hesabında saklanır.</p>
  <div class="nx-auth-divider"><span>veya</span></div>
  <button type="button" class="nx-social-btn nx-auth-guest" data-act="guest-login">${socialIcon('user')}Misafir olarak devam et</button>
  <p class="nx-auth-note">Misafir ilerlemesi yalnızca ${WHERE} korunur.</p>
</div>`}
async function runAuthAction(action){
  if(shade.dataset.authBusy==='true')return;
  shade.dataset.authBusy='true';
  const buttons=[...shade.querySelectorAll('[data-act="google-login"],[data-act="guest-login"]')];
  buttons.forEach(b=>{b.disabled=true;b.setAttribute('aria-busy','true')});
  try{await action()}catch{}finally{delete shade.dataset.authBusy;buttons.forEach(b=>{b.disabled=false;b.removeAttribute('aria-busy')})}
}

function render(tab=state.tab){
  state.tab=tab;shade.classList.toggle('nx-auth-mode',!state.user);shade.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));shade.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===tab));
  // A closed sheet has nothing to draw. Every account listener calls render() on every page: four hidden views and nine
  // queue reads each time. open() draws it. Only the automatic guest name does not wait for the sheet.
  if(!shade.classList.contains('open')){if(state.user?.isAnonymous)claimGuestName();return}
  if(!state.user){shade.querySelectorAll('[data-view]').forEach(v=>{v.innerHTML=signedOutMarkup();v.querySelector('[data-act="google-login"]').onclick=()=>runAuthAction(signInGoogle);v.querySelector('[data-act="guest-login"]').onclick=()=>runAuthAction(continueAsGuest)});return}
  if(tab==='leaderboard')bindBoards();
  renderPlay();renderFriends();renderParty();renderLeaderboard();
}
// OYNA: a shelf of the games with their own pictures. Tap a game, then RAKİP ARA (a random opponent in that game),
// ARKADAŞLARINLA OYNA (the party, that game preselected) or OYUNU AÇ (the game's own menu: alone, same phone, bots).
// The #nxMode select stays in the view (hidden): other layers read it and set it.
const PLAY_SHELF=[
  {mode:'random',name:'Rastgele',tag:'OYUN OTOMATİK SEÇİLİR'},
  {mode:'draftxi',name:'Draft XI',tag:'ANA OYUN · 2 KİŞİ',art:'assets/ui/hero-draft-v2.webp'},
  {mode:'xox',name:'Futbol XOX',tag:'KESİŞİM · 2 KİŞİ',art:'assets/ui/thumb-xox-v2.webp'},
  {mode:'twin',name:'Kariyer İkizi',tag:'EŞLEŞTİRME · 2 KİŞİ',art:'assets/ui/thumb-twin.webp'},
  {mode:'en11',name:'EN 11',tag:'KADRO DRAFTI · 2 KİŞİ',art:'assets/ui/thumb-en11.webp'},
  {mode:'fethet',name:'Saha Fethi',tag:'FETİH · 2–4 KİŞİ',art:'assets/ui/thumb-fethet-v2.webp'},
  {mode:'auction',name:'Açık Artırma',tag:'TEKLİF · 2 KİŞİ',art:'assets/ui/thumb-auction-v2.webp'},
  {mode:'reverse',name:'RE:VERSE',tag:'SES TAKLİDİ · 2 KİŞİ',art:'assets/ui/thumb-reverse.webp'},
  {mode:'imposter',name:'Futbol Imposter',tag:'SOSYAL TAHMİN · 3+ KİŞİ',art:'assets/ui/thumb-imposter.webp'},
  {mode:'solo-hl',solo:'side-games/higher-lower/index.html',name:'Higher or Lower',tag:'TEK KİŞİLİK',art:'assets/ui/thumb-higherlower-v3.webp'},
  {mode:'solo-wordle',solo:'side-games/football-wordle/index.html',name:'Football Wordle',tag:'TEK KİŞİLİK',art:'assets/ui/thumb-wordle.webp'}
];
const RANDOM_ART=['assets/ui/thumb-xox-v2.webp','assets/ui/thumb-twin.webp','assets/ui/thumb-fethet-v2.webp','assets/ui/thumb-auction-v2.webp'];
const playArt=src=>new URL(src,base).href;
const shelfItem=mode=>PLAY_SHELF.find(g=>g.mode===mode)||PLAY_SHELF[1];
const shelfUrl=g=>g.solo?new URL(g.solo,base).href:MODES[g.mode]?modeUrl(g.mode):'';
// how many players are waiting in each queue right now (read when the sheet opens, at most every 20 s)
const playWaiting={at:0,counts:{}};
async function refreshWaiting(){
  if(!state.user||Date.now()-playWaiting.at<20000)return;playWaiting.at=Date.now();
  const me=state.user.uid,now=Date.now(),count=q=>countOthers(q,me,now);
  const paths=PLAY_SHELF.filter(g=>!g.solo).map(g=>[g.mode,queuePath(g.mode)]);
  await Promise.all(paths.map(([mode,path])=>get(ref(db,path)).then(x=>{playWaiting.counts[mode]=count(x.val())},()=>{})));
  paintWaiting();
}
function paintWaiting(){
  const v=shade?.querySelector('[data-view="play"]');if(!v)return;
  v.querySelectorAll('.nx-play-card[data-mode]').forEach(c=>{const n=playWaiting.counts[c.dataset.mode]||0,b=c.querySelector('.nx-play-bekleyen');b.hidden=!n;b.textContent=n?`${n} KİŞİ ARIYOR`:''});
}
// on a game's own page OYNA starts on that game; elsewhere on the game picked last time
function pageGame(){const here=location.pathname.replace(/index\.html$/,'');const g=PLAY_SHELF.find(x=>{const u=shelfUrl(x);return u&&new URL(u).pathname.replace(/index\.html$/,'')===here});return g?.mode||''}
const lastPlay=()=>{try{return localStorage.getItem('nx-oyna-son')||''}catch{return ''}};
function selectPlay(v,mode,remember=false){
  const g=shelfItem(mode);if(!g.solo)state.preferredMode=g.mode;v.dataset.playSelected=g.mode;if(remember){try{localStorage.setItem('nx-oyna-son',g.mode)}catch{}}
  v.querySelectorAll('.nx-play-card').forEach(c=>{const on=c.dataset.mode===g.mode;c.classList.toggle('on',on);c.setAttribute('aria-checked',String(on))});
  const sel=v.querySelector('#nxMode');if(sel&&!g.solo&&[...sel.options].some(o=>o.value===g.mode))sel.value=g.mode;
  const bar=v.querySelector('.nx-play-bar'),url=shelfUrl(g);
  bar.classList.toggle('solo',!!g.solo);bar.classList.toggle('rastgele',g.mode==='random');
  bar.querySelector('.nx-play-sel b').textContent=g.name;bar.querySelector('.nx-play-sel small').textContent=g.solo?'TEK KİŞİLİK OYUN':g.mode==='random'?'RAKİPLE BİRLİKTE OYUN SEÇİLİR':'SEÇİLİ OYUN';
  const art=bar.querySelector('.nx-play-sel i');art.style.backgroundImage=g.art?`url("${playArt(g.art)}")`:'';art.classList.toggle('zar',!g.art);
  const open=bar.querySelector('.nx-play-open');if(url){open.href=url;open.hidden=false}else{open.hidden=true;open.removeAttribute('href')}
  const go=bar.querySelector('.nx-play-go');if(url)go.href=url;
}
const SKEL=(n,label)=>`<div class="nxm-skel" role="status" aria-label="${label}">${'<i></i>'.repeat(n)}</div>`;
const profilePending=()=>!state.profile&&!state.profileReady;
function renderPlay(){
  if(window.NX_SAFE_SEARCH?.())return;
  if(state.search){if(!shade.querySelector('[data-view="play"] .nx-social-searching'))renderSearching(state.search.mode);return}
  const v=shade.querySelector('[data-view="play"]');
  const panel=shade.querySelector('.nx-social-panel'),keep=panel?.scrollTop||0;
  const pick=[v.dataset.playSelected,pageGame(),lastPlay(),state.preferredMode].find(m=>m&&PLAY_SHELF.some(g=>g.mode===m))||'draftxi';
  const card=g=>`<button type="button" class="nx-play-card${g.mode==='random'?' rastgele':''}${g.solo?' solo':''}" role="radio" aria-checked="false" data-mode="${g.mode}"><span class="nx-play-art">${g.art?`<img src="${playArt(g.art)}" alt="" loading="lazy" decoding="async">`:RANDOM_ART.map(a=>`<img src="${playArt(a)}" alt="" loading="lazy" decoding="async">`).join('')+'<em aria-hidden="true">?</em>'}</span><span class="nx-play-txt"><b>${g.name}</b><small>${g.tag}</small></span><span class="nx-play-bekleyen" hidden></span><span class="nx-play-tik" aria-hidden="true"></span></button>`;
  v.innerHTML=`<div class="nx-play"><div class="nx-play-ust"><b>OYUN SEÇ</b><span>Oyuna dokun, sonra nasıl oynayacağını seç.</span></div><div class="nx-play-grid" role="radiogroup" aria-label="Oyun seç">${PLAY_SHELF.map(card).join('')}</div><div class="nx-play-bar"><div class="nx-play-sel"><i aria-hidden="true"></i><span><small></small><b></b></span><a class="nx-play-open">OYUNU AÇ<span aria-hidden="true">›</span></a></div><div class="nx-social-choice"><button class="nx-social-btn primary" data-act="match">RAKİP ARA</button><button class="nx-social-btn" data-act="party-play">ARKADAŞLARINLA OYNA</button></div><a class="nx-social-btn primary nx-play-go">OYUNU AÇ</a><p class="nx-safe-match-hint">Rakip ara: bu oyunda bekleyen biriyle hemen eşleşirsin.</p></div><label class="nx-play-gizli"><span>OYUN MODU</span><select class="nx-social-select" id="nxMode" tabindex="-1"><option value="random" ${state.preferredMode==='random'?'selected':''}>Rastgele oyun · oyun otomatik seçilir</option>${Object.entries(MODES).filter(([k,m])=>m.matchable&&!RETIRED.has(k)).map(([k,m])=>`<option value="${k}" ${k===state.preferredMode?'selected':''}>${m.label}</option>`).join('')}</select></label></div>`;
  if(panel)panel.scrollTop=keep;
  v.querySelector('.nx-play-grid').onclick=e=>{const c=e.target.closest('.nx-play-card');if(c)selectPlay(v,c.dataset.mode,true)};
  v.querySelector('[data-act="party-play"]').onclick=()=>{if(!requireProfile())return;render('party')};v.querySelector('[data-act="match"]').onclick=()=>startMatch(v.querySelector('#nxMode').value);
  // other layers set the select (the home ONLINE button preselects Draft XI): follow it
  v.querySelector('#nxMode').onchange=e=>{state.preferredMode=e.target.value;selectPlay(v,e.target.value)};
  selectPlay(v,pick);paintWaiting();refreshWaiting();
}
function renderFriends(){
  const v=shade.querySelector('[data-view="friends"]'),guest=state.user.isAnonymous,accountLabel=guest?'MİSAFİR HESABI':'GOOGLE HESABI',accountText=guest?`Yalnızca ${WHERE} korunur`:(state.user.email||state.user.displayName||'Bağlı'),connect=guest?'<button class="nx-social-btn primary" data-act="connect-google">GOOGLE’A BAĞLA</button>':'';
  if(profilePending()){v.innerHTML=SKEL(4,'Profil yükleniyor');v.dataset.skel='1';return}
  if(!state.profile){
    // Listener snapshots re-render this view; keep what the player already typed (and focus) instead of resetting it.
    const prev=v.querySelector('#nxUsername'),typed=prev?prev.value:null,hadFocus=Boolean(prev&&document.activeElement===prev);
    const suggested=typed??clean(state.user.displayName||'').replace(/\s/g,'');
    v.innerHTML=`<div class="nx-social-card"><span class="nx-social-label">${accountLabel}</span><b>${esc(accountText)}</b>${guest?`<p class="nx-social-muted">${IN_NATIVE_APP?'Uygulama silinirse':'Tarayıcı verileri silinirse'} bu hesaba tekrar ulaşılamaz.</p>`:''}${connect}</div>${guest?`<div class="nx-social-card nx-username-gate"><label class="nx-social-label">MİSAFİR ADI</label><p class="nx-social-muted">Misafir hesaplara otomatik bir ad verilir (ör. Misafir4821). Kendine özel, kalıcı bir oyuncu adı almak için Google ile giriş yap.</p><button class="nx-social-btn primary" data-act="claim">MİSAFİR ADIMI AL</button></div>`:`<div class="nx-social-card nx-username-gate"><label class="nx-social-label">OYUN İÇİ KULLANICI ADINI SEÇ</label><div class="nx-social-row"><input class="nx-social-input" id="nxUsername" maxlength="20" value="${esc(suggested)}" placeholder="oyuncu_adi"><button class="nx-social-btn primary" data-act="claim">OLUŞTUR</button></div><div class="nx-social-muted">3–20 karakter; harf, rakam ve alt çizgi. Bu ad arkadaş aramasında ve liderlikte görünecek.</div></div>`}<button class="nx-social-btn nx-social-danger" data-act="logout">ÇIKIŞ YAP</button>`;
    if(hadFocus){const input=v.querySelector('#nxUsername');input.focus();input.setSelectionRange(input.value.length,input.value.length)}
    v.querySelector('[data-act="claim"]').onclick=()=>guest?claimGuestName():claim(v.querySelector('#nxUsername').value);v.querySelector('[data-act="connect-google"]')?.addEventListener('click',()=>signInGoogle().catch(()=>{}));v.querySelector('[data-act="logout"]').onclick=signOutGoogle;if(guest)claimGuestName();return;
  }
  const req=Object.entries(state.requests||{}),friends=Object.entries(state.friends||{});
  v.innerHTML=`<div class="nx-social-card"><span class="nx-social-label">OYUNCU ADIN</span><b>@${esc(state.profile.username)}</b><br><small class="nx-social-muted">${esc(guest?'Misafir · yalnızca '+WHERE.replace(/da$|de$/,''):(state.user.email||'Google hesabı'))}</small>${connect}</div><div class="nx-social-card"><label class="nx-social-label">İSİMLE ARKADAŞ ARA</label><div class="nx-social-row"><input class="nx-social-input" id="nxFind" placeholder="tam oyuncu adı"><button class="nx-social-btn" data-act="find">ARA</button></div><div id="nxFindResult"></div></div><div class="nx-social-card"><span class="nx-social-label">İSTEKLER (${req.length})</span><div class="nx-social-list">${req.length?req.map(([uid,x])=>friendItem(uid,x.username,'request')).join(''):'<span class="nx-social-muted">Bekleyen istek yok.</span>'}</div></div><div class="nx-social-card"><span class="nx-social-label">ARKADAŞLAR (${friends.length})</span><div class="nx-social-list">${friends.length?friends.map(([uid,x])=>friendItem(uid,x.username,'friend')).join(''):'<span class="nx-social-muted">Henüz arkadaş eklenmedi.</span>'}</div></div><button class="nx-social-btn nx-social-danger" data-act="logout">ÇIKIŞ YAP</button>`;
  v.querySelector('[data-act="find"]').onclick=()=>findPlayer(v.querySelector('#nxFind').value);v.querySelectorAll('[data-accept]').forEach(b=>b.onclick=()=>acceptFriend(b.dataset.accept));v.querySelectorAll('[data-reject]').forEach(b=>b.onclick=()=>remove(ref(db,`social/friendRequests/${state.user.uid}/${b.dataset.reject}`)));v.querySelectorAll('[data-invite]').forEach(b=>b.onclick=()=>invite(b.dataset.invite));v.querySelector('[data-act="connect-google"]')?.addEventListener('click',()=>signInGoogle().catch(()=>{}));v.querySelector('[data-act="logout"]').onclick=signOutGoogle;
}
function friendItem(uid,name,type){
  if(type!=='friend')return `<div class="nx-social-item"><div><b>@${esc(name)}</b><br><small>Arkadaşlık isteği</small></div><div class="nx-social-actions"><button class="nx-social-btn primary" data-accept="${esc(uid)}">KABUL</button><button class="nx-social-btn nx-social-danger" data-reject="${esc(uid)}">RED</button></div></div>`;
  const online=Object.keys(state.friendPresence[uid]?.connections||{}).length>0,stats=state.headToHead[uid]||emptyStats();
  return `<div class="nx-social-item nx-friend-item"><div class="nx-friend-copy"><b>@${esc(name)}</b><span class="nx-presence ${online?'online':'offline'}"><i aria-hidden="true"></i>${online?'Çevrimiçi':'Çevrimdışı'}</span><small>${statValue(stats,'wins')} G · ${statValue(stats,'losses')} M · %${winRate(stats)} kazanma</small></div><div class="nx-social-actions"><button class="nx-social-btn" data-invite="${esc(uid)}">PARTİYE ÇAĞIR</button></div></div>`;
}
function renderParty(){
  const v=shade.querySelector('[data-view="party"]'),inv=Object.entries(state.invites||{}).filter(([id])=>/^[\w-]{1,64}$/.test(id));if(profilePending()){v.innerHTML=SKEL(3,'Parti yükleniyor');return}if(!state.profile){v.innerHTML='<div class="nx-social-card nx-social-muted">Parti için önce Arkadaşlar sekmesinden oyuncu adı oluştur.</div>';return}
  if(!state.party){v.innerHTML=`${inv.map(([id,x])=>`<div class="nx-social-card"><b>@${esc(x.fromName)}</b> seni partisine çağırdı.<div class="nx-social-actions"><button class="nx-social-btn primary" data-party-accept="${esc(id)}">KABUL</button><button class="nx-social-btn" data-party-reject="${esc(id)}">RED</button></div></div>`).join('')}<button class="nx-social-btn primary" data-act="create-party">YENİ PARTİ KUR</button>`;v.querySelector('[data-act="create-party"]').onclick=createParty;v.querySelectorAll('[data-party-accept]').forEach(b=>b.onclick=()=>acceptParty(b.dataset.partyAccept).catch(e=>message(e?.message||'Partiye katılınamadı.',true)));v.querySelectorAll('[data-party-reject]').forEach(b=>b.onclick=()=>remove(ref(db,`social/partyInvites/${state.user.uid}/${b.dataset.partyReject}`)));return}
  const members=Object.entries(state.party.members||{}),leader=state.party.leaderUid===state.user.uid;
  v.innerHTML=`<div class="nx-social-card"><span class="nx-social-label">KALICI PARTİ</span><span class="nx-social-pill">${leader?'LİDER':'ÜYE'}</span><div class="nx-social-list">${members.map(([uid,x])=>`<div class="nx-social-item"><b>@${esc(x.username)}</b>${uid===state.party.leaderUid?'<small>Lider</small>':''}</div>`).join('')}</div></div>${leader?`<div class="nx-social-card"><label class="nx-social-label">PARTİYLE MODA GEÇ</label><select class="nx-social-select" id="nxPartyMode">${Object.entries(MODES).filter(([k])=>!RETIRED.has(k)).map(([k,m])=>`<option value="${k}" ${k===(state.party.selectedMode||state.preferredMode)?'selected':''}>${k==='draftxi'?'Draft XI · 1v1 / Turnuva':m.label}</option>`).join('')}</select><small class="nx-social-muted" style="display:block;margin:6px 0 8px">Draft XI: 2 kişi online 1v1 · 3–8 kişi <b style="color:#c9ff3d">arkadaş turnuvası</b> (botlar 4 ya da 8 takıma tamamlar)</small><button class="nx-social-btn primary" data-act="launch-party">OYUNU OTOMATİK BAŞLAT</button></div>`:'<div class="nx-social-card nx-social-muted">Parti lideri oyun seçtiğinde herkes otomatik olarak aynı maça alınır.</div>'}<button class="nx-social-btn" data-act="invite-friends">ARKADAŞ DAVET ET</button><button class="nx-social-btn nx-social-danger" data-act="leave-party">PARTİDEN AYRIL</button>`;
  v.querySelector('[data-act="launch-party"]')?.addEventListener('click',()=>launchParty(v.querySelector('#nxPartyMode').value));v.querySelector('[data-act="invite-friends"]')?.addEventListener('click',()=>render('friends'));v.querySelector('[data-act="leave-party"]').onclick=leaveParty;
}
// Leaderboards use the shared view (social/neon-leaderboard-v1.js): podium with gold/silver/bronze frames,
// avatars, live movement markers and a pinned "your rank" row. Loaded on demand.
let lbLoading=null;
function ensureLeaderboardView(){if(window.NEON_LB)return Promise.resolve();if(!lbLoading)lbLoading=new Promise(res=>{const s=document.createElement('script');s.src=new URL('./neon-leaderboard-v1.js?v=20261216-ilk50',import.meta.url).href;s.onload=res;s.onerror=res;document.head.appendChild(s)});return lbLoading}
const LB_TOP=50,LB_TABS=[['allTime','TÜM ZAMANLAR'],['weekly','HAFTALIK'],['hl','HIGHER OR LOWER']];
function leaderboardData(tab){
  if(tab==='hl'){
    const rows=new Map(),add=(uid,best,username)=>{best=Number(best||0);if(best>0&&!(rows.get(uid)?.score>=best))rows.set(uid,{uid,username:username||'Oyuncu',score:best})};
    Object.entries(state.hlAll||{}).forEach(([uid,x])=>add(uid,x?.best,x?.username));
    Object.entries(state.hlBoard||{}).forEach(([uid,x])=>add(uid,x?.hlBest,x?.username));
    const me=state.user?.uid;if(me){add(me,state.lbMine?.hl?.best,state.lbMine?.hl?.username);add(me,state.lbMine?.allTime?.hlBest,state.lbMine?.allTime?.username)}
    rows.forEach(r=>{r.username=nameFor(r.uid,r.username)});
    return {rows:[...rows.values()],unit:'SERİ',empty:'Henüz Higher or Lower rekoru yok.'};
  }
  const data={...(tab==='weekly'?state.weekly:state.allTime)},me=state.user?.uid,mine=state.lbMine?.[tab];
  if(me&&mine&&!data[me])data[me]=mine;
  const rows=Object.entries(data||{}).map(([uid,x])=>({uid,...x})).filter(row=>statValue(row,'games')>0)
    .sort((a,b)=>statValue(b,'wins')-statValue(a,'wins')||winRate(b)-winRate(a)||statValue(b,'games')-statValue(a,'games'))
    .map(row=>({uid:row.uid,username:nameFor(row.uid,row.username),score:statValue(row,'wins'),sub:`${statValue(row,'wins')}G · ${statValue(row,'losses')}M · ${statValue(row,'draws')}B · %${winRate(row)} · ${statValue(row,'games')} maç`,podSub:`%${winRate(row)} · ${statValue(row,'games')} maç`}));
  return {rows,unit:'G',empty:'Henüz tamamlanmış maç yok.'};
}
function leaderboardSummary(tab,rows){
  const me=rows.find(r=>r.uid===state.user?.uid);
  if(tab==='hl')return me?`Senin rekorun <b>${me.score}</b>`:'Rekor tablosuna girmek için Higher or Lower oyna.';
  const at=[...rows].sort((a,b)=>b.score-a.score).findIndex(r=>r.uid===me?.uid);
  return `${rows.length>=LB_TOP?`İlk ${LB_TOP} oyuncu`:`${rows.length} oyuncu`}${me?(at<LB_TOP?` · Sen <b>${at+1}.</b> sıradasın`:` · Sen ilk ${LB_TOP} dışındasın`):''}`;
}
function renderLeaderboard(){
  const v=shade.querySelector('[data-view="leaderboard"]');if(profilePending()){v.innerHTML=`<div class="nx-social-card nx-lb-card">${SKEL(5,'Liderlik tablosu yükleniyor')}</div>`;v.dataset.skel='1';return}if(!state.profile){v.innerHTML='<div class="nx-social-card nx-social-muted">Liderlik listesini görmek için önce oyuncu adını oluştur.</div>';return}
  const tab=state.lbTab||'allTime',ready=tab==='hl'?(state.lbReady.hlAll||state.lbReady.hlBoard):state.lbReady[tab];
  // until the board answers, grey placeholder rows hold its place; the real rows then fade in over them
  if(!window.NEON_LB||!ready){
    v.innerHTML=`<div class="nx-social-card nx-lb-card" aria-busy="true"><div class="nx-lb-head"><span class="nx-social-label">LİDERLİK TABLOSU</span></div><div class="nxm-skel" role="status" aria-label="Liderlik tablosu yükleniyor">${'<i></i>'.repeat(5)}</div></div>`;
    v.dataset.skel='1';if(!window.NEON_LB)ensureLeaderboardView().then(()=>{if(state.tab==='leaderboard')renderLeaderboard()});return}
  const {rows,unit,empty}=leaderboardData(tab),LB=window.NEON_LB;
  // the first real draw after the placeholders fades in; the boards answer one by one, so keep it for a moment
  if(v.dataset.skel==='1'){delete v.dataset.skel;v.dataset.handoff=String(Date.now()+700)}const handoff=Number(v.dataset.handoff||0)>Date.now();
  const note=tab==='weekly'?`Pazartesi başlayan haftanın en çok kazananları · Sıfırlanmaya <b>${LB.weekLeft()}</b>`:tab==='allTime'?'Tamamlanan online maçların kalıcı sıralaması.':'Higher or Lower en uzun seriler · tüm sorular tek tabloda.';
  v.innerHTML=`<div class="nx-social-card nx-lb-card${handoff?' nxm-handoff':''}"><div class="nx-lb-head"><span class="nx-social-label">LİDERLİK TABLOSU</span>${rows.length?'<span class="nxlb-live">CANLI</span>':''}</div>
    <div class="nx-lb-tabs" role="tablist">${LB_TABS.map(([id,label])=>`<button type="button" role="tab" data-lb-tab="${id}" aria-selected="${id===tab}" class="${id===tab?'on':''}">${label}</button>`).join('')}</div>
    <p class="nx-social-muted nx-lb-note">${note}</p>
    ${LB.html(rows,{id:'social-'+tab,me:state.user?.uid,unit,empty,limit:LB_TOP,top:LB_TOP})}
    <p class="nx-social-muted nx-lb-sum">${leaderboardSummary(tab,rows)}</p></div>`;
  v.querySelectorAll('[data-lb-tab]').forEach(b=>b.onclick=()=>{state.lbTab=b.dataset.lbTab;renderLeaderboard()});
  LB.paint(v,uid=>get(ref(db,`social/profiles/${uid}/avatar`)).then(s=>String(s.val()||'')));
  freshNames(rows);
}
// Board entries keep a copy of the name from the player's last result, so a renamed player who has not
// played since would still show the old name. The shown places read the current name from the profile once.
const liveNames=new Map(),namesLoading=new Set();
function nameFor(uid,stored){return liveNames.get(uid)||stored||'Oyuncu'}
function freshNames(rows){
  const want=[...rows].sort((a,b)=>b.score-a.score).slice(0,LB_TOP).map(r=>r.uid).filter(uid=>!liveNames.has(uid)&&!namesLoading.has(uid));
  if(!want.length)return;want.forEach(uid=>namesLoading.add(uid));
  Promise.all(want.map(uid=>get(ref(db,`social/profiles/${uid}/username`)).then(s=>{const n=s.val();liveNames.set(uid,typeof n==='string'&&n?n:'');return !!n&&rows.some(r=>r.uid===uid&&r.username!==n)}).catch(()=>{liveNames.set(uid,'');return false}).finally(()=>namesLoading.delete(uid))))
    .then(changed=>{if(changed.some(Boolean)&&state.tab==='leaderboard')renderLeaderboard()});
}
// After a rename the copies of the name kept elsewhere (boards, friends' lists, the party) are brought
// up to date by the player's own client, once per name; only entries that already exist are touched.
let nameSyncSig='';
async function syncMyName(){
  const u=state.user,name=state.profile?.username;if(!u||!name)return;
  const friends=Object.keys(state.friends||{}),sig=`${u.uid}|${name}|${friends.join(',')}`;if(nameSyncSig===sig)return;nameSyncSig=sig;
  liveNames.set(u.uid,name);
  const wk=weekKey(),paths=[`social/leaderboards/allTime/${u.uid}`,`social/leaderboards/weekly/${wk}/${u.uid}`,`social/higherLower/allTime/${u.uid}`,`social/higherLower/weekly/${wk}/${u.uid}`,...friends.map(f=>`social/friends/${f}/${u.uid}`)];
  const writes=[];
  await Promise.all(paths.map(path=>get(ref(db,`${path}/username`)).then(s=>{if(s.exists()&&s.val()!==name)writes.push(`${path}/username`)}).catch(()=>{})));
  const member=state.partyId&&state.party?.members?.[u.uid];if(member&&member.username!==name)writes.push(`social/parties/${state.partyId}/members/${u.uid}/username`);
  // One write per path: a path the rules refuse must not block the others.
  await Promise.allSettled(writes.map(path=>set(ref(db,path),name)));
}
// The profile is authoritative. Keep one live subscription per current friend;
// both social surfaces already watch our own cached friend entries.
const friendNameBindings=new Map();
function clearFriendNameBindings(){
  for(const [fid,binding] of friendNameBindings){
    friendNameBindings.delete(fid);
    binding.off?.();
  }
}
function bindFriendNames(){
  const uid=state.user?.uid;if(!uid)return;
  for(const [fid,binding] of friendNameBindings){
    if(Object.hasOwn(state.friends,fid))continue;
    friendNameBindings.delete(fid);
    binding.off?.();
  }
  for(const fid of Object.keys(state.friends)){
    if(friendNameBindings.has(fid))continue;
    const binding={off:null,name:null};
    friendNameBindings.set(fid,binding);
    const active=()=>state.user?.uid===uid&&friendNameBindings.get(fid)===binding&&Object.hasOwn(state.friends,fid);
    binding.off=onValue(ref(db,`social/profiles/${fid}/username`),snap=>{
      const name=snap.val();
      if(!active())return;
      binding.name=typeof name==='string'&&name?name:null;
      if(!binding.name||state.friends[fid]?.username===name)return;
      // Do not resurrect a friendship removed while an update is in flight.
      runTransaction(ref(db,`social/friends/${uid}/${fid}`),current=>{
        if(!active()||binding.name!==name||!current||typeof current!=='object'||current.username===name)return;
        return {...current,username:name};
      }).catch(()=>{});
    },()=>{});
  }
}

// Custom player names are a Google-account privilege. Guests get an automatic "MisafirNNNN" name:
// a guest account cannot be recovered once the browser data is gone, so letting guests reserve
// custom names allowed anyone to burn names forever by opening throwaway guest accounts.
const GUEST_PREFIX='misafir';
async function writeProfile(username,key,extra={}){await update(ref(db),{[`social/profiles/${state.user.uid}`]:{...(state.profile||{}),username,key,accountType:state.user.isAnonymous?'guest':'google',googleEmail:null,displayName:null,updatedAt:serverTimestamp(),...extra}})}
async function reserve(key){const result=await runTransaction(ref(db,`social/usernames/${key}`),v=>v&&v!==state.user.uid?undefined:state.user.uid,{applyLocally:false});return result.committed}
async function claim(raw){if(state.user?.isAnonymous)return claimGuestName();const username=clean(raw),key=norm(username);if(key.length<3){message('Oyuncu adı en az 3 karakter olmalı.',true);return}if(badName(key)){message(BAD_NAME_MSG,true);return}if(key.startsWith(GUEST_PREFIX)){message('"Misafir" ile başlayan adlar misafir hesaplarına ayrılmıştır.',true);return}try{if(!await reserve(key))throw new Error('Bu oyuncu adı kullanılıyor.');await writeProfile(username,key,{guestAuto:null});message(`@${username} oluşturuldu.`)}catch(e){message(e.message||'Oyuncu adı oluşturulamadı.',true)}}
let guestClaimBusy=false,guestClaimedFor='';
// Once a guest name is written, the profile listener may lag a moment; never claim a second name for the same account.
async function claimGuestName(){if(guestClaimBusy||!state.user||state.profile||!state.profileReady||guestClaimedFor===state.user.uid)return;guestClaimBusy=true;message('Misafir adın hazırlanıyor…');try{for(let i=0;i<12;i++){const username='Misafir'+String(Math.floor(1000+Math.random()*9000))+(i>6?String(Math.floor(Math.random()*10)):''),key=norm(username);if(await reserve(key)){await writeProfile(username,key,{guestAuto:true});guestClaimedFor=state.user.uid;message(`@${username} adıyla misafir olarak oynuyorsun.`);return}}throw new Error('Misafir adı oluşturulamadı. Tekrar dene.')}catch(e){message(e.message||'Misafir adı oluşturulamadı.',true)}finally{guestClaimBusy=false}}
// A guest who links Google keeps the same account and can now pick a permanent custom name.
async function renameUsername(raw){if(!state.user||!state.profile)return;if(state.user.isAnonymous){message('Oyuncu adını değiştirmek için Google hesabınla giriş yapmalısın.',true);return false}if(state.profile.usernameChangeUsed){message('Tek seferlik oyuncu adı değiştirme hakkını zaten kullandın.',true);return}const username=clean(raw),key=norm(username),oldKey=state.profile.key;if(key.length<3){message('Oyuncu adı en az 3 karakter olmalı.',true);return}if(badName(key)){message(BAD_NAME_MSG,true);return}if(key.startsWith(GUEST_PREFIX)){message('"Misafir" ile başlayan adlar misafir hesaplarına ayrılmıştır.',true);return}if(key===oldKey){message('Yeni oyuncu adı mevcut adınla aynı.',true);return}try{if(!await reserve(key))throw new Error('Bu oyuncu adı kullanılıyor.');const tx=await runTransaction(ref(db,`social/profiles/${state.user.uid}`),current=>{if(!current||current.usernameChangeUsed)return;return {...current,username,key,accountType:'google',guestAuto:null,usernameChangeUsed:true,updatedAt:Date.now()}},{applyLocally:false});if(!tx.committed){await runTransaction(ref(db,`social/usernames/${key}`),v=>v===state.user.uid?null:undefined,{applyLocally:false}).catch(()=>{});throw new Error('Tek seferlik değiştirme hakkı daha önce kullanılmış veya profil güncellenememiş.')}if(oldKey)await runTransaction(ref(db,`social/usernames/${oldKey}`),v=>v===state.user.uid?null:undefined,{applyLocally:false}).catch(()=>{});message(`Oyuncu adın @${username} olarak değiştirildi. Bu hakkı tekrar kullanamazsın.`);return true}catch(e){message(e.message||'Oyuncu adı değiştirilemedi.',true);return false}}
async function findPlayer(raw){const key=norm(raw),box=shade.querySelector('#nxFindResult');if(!key){message('Aranacak oyuncu adını yaz.',true);return}const s=await get(ref(db,`social/usernames/${key}`)),uid=s.val();if(!uid||uid===state.user.uid){box.innerHTML='<div class="nx-social-muted">Oyuncu bulunamadı.</div>';return}const p=(await get(ref(db,`social/profiles/${uid}`))).val();box.innerHTML=`<div class="nx-social-item"><b>@${esc(p?.username||raw)}</b><button class="nx-social-btn primary" data-add="${uid}">EKLE</button></div>`;box.querySelector('[data-add]').onclick=()=>sendFriend(uid,p.username)}
async function sendFriend(uid,username){await set(ref(db,`social/friendRequests/${uid}/${state.user.uid}`),{username:state.profile.username,createdAt:serverTimestamp()});message(`@${username} arkadaşlık isteği gönderildi.`)}
async function acceptFriend(uid){const req=state.requests[uid];await update(ref(db),{[`social/friends/${state.user.uid}/${uid}`]:{username:req.username,since:serverTimestamp()},[`social/friends/${uid}/${state.user.uid}`]:{username:state.profile.username,since:serverTimestamp()},[`social/friendRequests/${state.user.uid}/${uid}`]:null});message(`@${req.username} arkadaşlara eklendi.`)}
async function currentPartyMembership(){const uid=state.user?.uid;if(!uid)return '';const pointer=ref(db,`social/userParty/${uid}`),id=String((await get(pointer)).val()||'');if(!id)return '';const party=(await get(ref(db,`social/parties/${id}`))).val();if(party?.members?.[uid])return id;await remove(pointer);return ''}
async function createParty(){const existing=await currentPartyMembership();if(existing){message('Zaten aktif bir partidesin.');return existing}const id=`p_${state.user.uid.slice(0,8)}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2,6)}`;await update(ref(db),{[`social/parties/${id}`]:{leaderUid:state.user.uid,createdAt:serverTimestamp(),members:{[state.user.uid]:{username:state.profile.username,joinedAt:serverTimestamp()}}},[`social/userParty/${state.user.uid}`]:id});message('Kalıcı parti kuruldu.');return id}
async function invite(uid){const partyId=state.party?.members?state.partyId:await createParty();await set(ref(db,`social/partyInvites/${uid}/${partyId}`),{fromUid:state.user.uid,fromName:state.profile.username,createdAt:serverTimestamp()});message('Parti daveti gönderildi.');render('party')}
async function acceptParty(id){const uid=state.user.uid,existing=await currentPartyMembership();if(existing===id){await remove(ref(db,`social/partyInvites/${uid}/${id}`));message('Zaten bu partidesin.');return}if(existing)throw new Error('Zaten aktif bir partidesin.');const partyRef=ref(db,`social/parties/${id}`),ps=(await get(partyRef)).val();if(!ps)throw new Error('Parti artık mevcut değil.');const pointer=ref(db,`social/userParty/${uid}`),claim=await runTransaction(pointer,value=>!value||value===id?id:undefined,{applyLocally:false});if(!claim.committed)throw new Error('Başka bir parti üyeliği aynı anda etkinleşti.');const fresh=(await get(partyRef)).val();if(!fresh){await runTransaction(pointer,value=>value===id?null:value,{applyLocally:false});throw new Error('Parti artık mevcut değil.');}await update(ref(db),{[`social/parties/${id}/members/${uid}`]:{username:state.profile.username,joinedAt:serverTimestamp()},[`social/partyInvites/${uid}/${id}`]:null});message('Partiye katıldın.')}
async function leaveParty(){if(!state.partyId)return;const id=state.partyId,leader=state.party.leaderUid===state.user.uid,members=Object.keys(state.party.members||{}).filter(x=>x!==state.user.uid);const changes={[`social/userParty/${state.user.uid}`]:null,[`social/parties/${id}/members/${state.user.uid}`]:null};if(leader&&members.length)changes[`social/parties/${id}/leaderUid`]=members[0];if(!members.length)changes[`social/parties/${id}`]=null;await update(ref(db),changes);message('Partiden ayrıldın.')}
async function launchParty(mode){const nonce=`${Date.now()}_${Math.random().toString(36).slice(2,7)}`,members=Object.keys(state.party.members||{}),config=MODES[mode];if(config.matchable&&!config.minParty&&members.length!==2){message('Bu 1v1 mod için partide tam iki oyuncu olmalı.',true);return}if(config.minParty&&members.length<config.minParty){message(`${config.label} için partide en az ${config.minParty} oyuncu olmalı.`,true);return}if(config.maxParty&&members.length>config.maxParty){message(`${config.label} en fazla ${config.maxParty} oyuncuyu destekliyor.`,true);return}const launch={mode,nonce,matchId:`p_${state.partyId}_${nonce}`,at:serverTimestamp(),roomCode:codeFor(mode),partySize:members.length,roles:Object.fromEntries(members.map(uid=>[uid,uid===state.party.leaderUid?'host':'guest']))};await set(ref(db,`social/parties/${state.partyId}/launch`),launch);navigateParty(launch)}
// A launch left over from an earlier session must not throw the player into a match that ended long ago (server clock, wide margin).
let clockOffset=0;onValue(ref(db,'.info/serverTimeOffset'),s=>{clockOffset=Number(s.val())||0},()=>{});
const staleLaunch=launch=>{const at=Number(launch?.at);return Number.isFinite(at)&&Date.now()+clockOffset-at>300000};
function navigateParty(launch){const {mode,nonce}=launch||{};if(!mode||!nonce||staleLaunch(launch)||state.launchNonce===nonce||sessionStorage.getItem('nxPartyLaunch')===nonce)return;const members=Object.keys(launch.roles||{}),opponent=members.find(uid=>uid!==state.user.uid)||'',params={nxParty:state.partyId,nxLaunch:nonce};if(launch.roomCode&&launch.roles?.[state.user.uid])Object.assign(params,{nxAuto:'1',nxRole:launch.roles[state.user.uid],nxCode:launch.roomCode,nxPartySize:String(launch.partySize||members.length),nxName:state.profile?.username||state.party?.members?.[state.user.uid]?.username||'NEON Oyuncu',nxUid:state.user.uid,nxOpponent:opponent,nxMatch:launch.matchId||`p_${state.partyId}_${nonce}`});if(launch.tournament===true)Object.assign(params,{nxTournament:'1',nxTournamentSize:String(launch.tournamentSize||4)});const target=modeUrl(mode,params);state.launchNonce=nonce;sessionStorage.setItem('nxPartyLaunch',nonce);location.href=target}
async function startMatch(mode){
  if(!requireProfile())return;
  if(mode==='random')return startRandomMatch();
  const config=MODES[mode];
  if(!config?.matchable){message('Bu mod için çevrimiçi eşleştirme henüz bulunmuyor.',true);return}
  state.preferredMode=mode;
  const needed=mode==='imposter'?3:2,path=queuePath(mode),uid=state.user.uid,joinedAt=Date.now();
  stopSearch();
  message(needed===3?'Üç kişilik Imposter rakibi aranıyor…':'Uygun rakip aranıyor…');
  try{
    await set(ref(db,`${path}/${uid}`),{uid,username:state.profile.username,status:'waiting',joinedAt,seenAt:joinedAt});
    onDisconnect(ref(db,`${path}/${uid}`)).remove().catch(()=>{});
    // re-run every few seconds while waiting (match-wait-v1.js): refresh seenAt, then try to form a group
    const attempt=async()=>(await runTransaction(ref(db,path),q=>{
      q=q||{};if(q[uid]?.status!=='waiting')return q;
      const now=Date.now();q[uid]={...q[uid],seenAt:now};
      const others=Object.values(q).filter(x=>x&&x.uid!==uid&&isFresh(x,now)).sort((a,b)=>a.joinedAt-b.joinedAt).slice(0,needed-1);
      if(others.length!==needed-1)return q;
      const group=[...others,q[uid]].sort((a,b)=>a.joinedAt-b.joinedAt);
      const host=group[0].uid,members=group.map(x=>x.uid),matchId=`m_${mode}_${joinedAt}_${host.slice(0,7)}`,roomCode=codeFor(mode);
      for(const p of group)q[p.uid]={...q[p.uid],status:'matched',matchId,roomCode,role:p.uid===host?'host':'guest',hostUid:host,members,opponentUid:group.find(x=>x.uid!==p.uid)?.uid||'',partySize:needed};
      return q;
    },{applyLocally:false})).snapshot.val();
    state.search={mode,path,uid,startedAt:joinedAt,count:countOthers(await attempt(),uid),stop:null,panel:null};
    state.search.stop=waitLoop(attempt,q=>{if(state.search){state.search.count=countOthers(q,uid);state.search.panel?.setCount(state.search.count)}});
    state.queueOff?.();
    state.queueOff=onValue(ref(db,`${path}/${uid}`),snapshot=>{
      const x=snapshot.val();if(x?.status!=='matched')return;
      state.queueOff?.();state.queueOff=null;stopSearch();
      message('Rakip bulundu. Oyun otomatik başlatılıyor…');
      setTimeout(()=>{location.href=modeUrl(mode,{nxAuto:'1',nxRole:x.role||(x.hostUid===uid?'host':'guest'),nxCode:x.roomCode,nxPartySize:String(x.partySize||x.members?.length||needed),nxName:state.profile.username,nxUid:uid,nxOpponent:x.opponentUid||x.members?.find(member=>member!==uid)||'',nxMatch:x.matchId})},350);
    });
    renderSearching(mode);
  }catch(e){stopSearch();message(e?.message||'Rakip araması başlatılamadı.',true);throw e}
}
function stopSearch(){state.search?.stop?.();state.search=null}
async function cancelSearch(){const q=state.search;state.queueOff?.();state.queueOff=null;stopSearch();if(q)await remove(ref(db,`${q.path}/${q.uid}`)).catch(()=>{})}
function renderSearching(mode){const v=shade.querySelector('[data-view="play"]'),label=mode==='random'?'Rastgele oyun':MODES[mode].label;v.innerHTML=`<div class="nx-social-searching"><b>${esc(label)}</b><div class="nx-search-pitch" aria-hidden="true"><span class="nx-search-goal left"></span><span class="nx-search-ball"></span><span class="nx-search-goal right"></span></div><div>Rakip aranıyor…</div>${mode==='random'?'<small class="nx-search-note">Rakip bulununca oyun rastgele seçilir.</small>':''}<button class="nx-social-btn nx-social-danger" data-act="cancel">ARAMAYI İPTAL ET</button></div>`;v.querySelector('[data-act="cancel"]').onclick=async()=>{await cancelSearch();message('Arama iptal edildi.');render('play')};
  const sr=state.search;if(sr)sr.panel=waitPanel(v.querySelector('.nx-social-searching'),{mode,gamePath:MODES[mode]?.path,startedAt:sr.startedAt,base,players:mode==='imposter'?3:2,count:sr.count,cancel:cancelSearch})}
// Random game: players who choose it meet in one shared queue; whoever completes the pair picks
// the game for both, so they always land in the same game. Two-player matchable modes only.
const RANDOM_QUEUE='social/universalQueuesV2/random',RANDOM_GAMES=['draftxi','xox','twin','en11','fethet','auction'];
async function startRandomMatch(){
  state.preferredMode='random';
  const uid=state.user.uid,joinedAt=Date.now();
  stopSearch();
  message('Rastgele oyun için rakip aranıyor…');
  try{
    await set(ref(db,`${RANDOM_QUEUE}/${uid}`),{uid,username:state.profile.username,status:'waiting',joinedAt,seenAt:joinedAt,dx:DRAFT_XI_BUILD});
    onDisconnect(ref(db,`${RANDOM_QUEUE}/${uid}`)).remove().catch(()=>{});
    const attempt=async()=>(await runTransaction(ref(db,RANDOM_QUEUE),q=>{
      q=q||{};if(q[uid]?.status!=='waiting')return q;
      const now=Date.now();q[uid]={...q[uid],seenAt:now};
      const other=Object.values(q).filter(x=>x&&x.uid!==uid&&isFresh(x,now)).sort((a,b)=>a.joinedAt-b.joinedAt)[0];
      if(!other)return q;
      const host=Number(other.joinedAt||joinedAt)<=joinedAt?other.uid:uid,games=other.dx===DRAFT_XI_BUILD?RANDOM_GAMES:RANDOM_GAMES.filter(g=>g!=='draftxi'),gameMode=games[Math.floor(Math.random()*games.length)],roomCode=codeFor(gameMode),matchId=`m_random_${gameMode}_${Math.min(joinedAt,Number(other.joinedAt||joinedAt))}_${host.slice(0,7)}`;
      for(const p of [q[uid],other])q[p.uid]={...q[p.uid],status:'matched',gameMode,matchId,roomCode,role:p.uid===host?'host':'guest',hostUid:host,members:[uid,other.uid],opponentUid:p.uid===uid?other.uid:uid,partySize:2};
      return q;
    },{applyLocally:false})).snapshot.val();
    state.search={mode:'random',path:RANDOM_QUEUE,uid,startedAt:joinedAt,count:countOthers(await attempt(),uid),stop:null,panel:null};
    state.search.stop=waitLoop(attempt,q=>{if(state.search){state.search.count=countOthers(q,uid);state.search.panel?.setCount(state.search.count)}});
    state.queueOff?.();
    state.queueOff=onValue(ref(db,`${RANDOM_QUEUE}/${uid}`),snapshot=>{
      const x=snapshot.val();if(x?.status!=='matched'||!MODES[x.gameMode])return;
      state.queueOff?.();state.queueOff=null;stopSearch();
      message(`Rakip bulundu · ${MODES[x.gameMode].label} açılıyor…`);
      setTimeout(()=>{location.href=modeUrl(x.gameMode,{nxAuto:'1',nxRole:x.role||(x.hostUid===uid?'host':'guest'),nxCode:x.roomCode,nxPartySize:'2',nxName:state.profile.username,nxUid:uid,nxOpponent:x.opponentUid||'',nxMatch:x.matchId})},600);
    });
    renderSearching('random');
  }catch(e){stopSearch();message(e?.message||'Rakip araması başlatılamadı.',true);throw e}
}

async function chooseMode(mode,choice){
  if(!MODES[mode])throw new Error('Geçersiz oyun modu.');
  state.preferredMode=mode;
  if(!requireProfile()){open('friends');return}
  if(choice==='match'){open('play');await startMatch(mode);return}
  if(choice!=='friends')throw new Error('Geçersiz oyun seçimi.');
  const integrity=window.NEON_SOCIAL_CONSISTENCY;
  if(integrity?.ensureParty)await integrity.ensureParty();
  else await createParty();
  if(integrity?.setPartyMode){
    try{await integrity.setPartyMode(mode)}catch(e){message('Oyun modunu yalnızca parti lideri değiştirebilir. Mevcut lobi açıldı.',true)}
  }
  open('party');
  const selector=shade.querySelector('#nxPartyMode');if(selector)selector.value=mode;
}
async function startPresence(user){
  await stopPresence();
  const session=(globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random()}`).replace(/[^a-zA-Z0-9_-]/g,''),connection=ref(db,`social/presence/${user.uid}/connections/${session}`),lastSeen=ref(db,`social/presence/${user.uid}/lastSeen`);
  state.presenceConnection=connection;
  state.presenceOff=onValue(ref(db,'.info/connected'),async snap=>{if(snap.val()!==true)return;try{await onDisconnect(connection).remove();await onDisconnect(lastSeen).set(serverTimestamp());await set(connection,true);await set(lastSeen,serverTimestamp())}catch(e){console.warn('Presence kurulamadı',e)}});
}
async function stopPresence(){state.presenceOff?.();state.presenceOff=null;if(state.presenceConnection){try{await remove(state.presenceConnection)}catch{}state.presenceConnection=null}}
function bindFriendDetails(){
  state.friendOffs.splice(0).forEach(off=>{try{off()}catch{}});state.friendPresence={};state.headToHead={};
  for(const uid of Object.keys(state.friends||{})){
    state.friendOffs.push(onValue(ref(db,`social/presence/${uid}`),s=>{state.friendPresence[uid]=s.val()||{};if(state.tab==='friends')renderFriends()}));
    state.friendOffs.push(onValue(ref(db,`social/headToHead/${state.user.uid}/${uid}`),s=>{state.headToHead[uid]=s.val()||emptyStats();if(state.tab==='friends')renderFriends()}));
  }
}
async function incrementStats(path,result){
  return runTransaction(ref(db,path),current=>{const next={...emptyStats(),...(current||{})};next[result]=statValue(next,result)+1;next.games=statValue(next,'games')+1;next.updatedAt=Date.now();return next},{applyLocally:false});
}
async function recordResult(detail={}){
  if(!state.user||!state.profile)return;
  const result=['wins','losses','draws'].includes(detail.result)?detail.result:null,rawMatch=detail.matchId||new URLSearchParams(location.search).get('nxMatch'),matchId=rawMatch?safeKey(rawMatch):'';
  if(!result||!matchId)return;
  const receipt=await runTransaction(ref(db,`social/resultReceipts/${state.user.uid}/${matchId}`),value=>value?undefined:{result,mode:String(detail.mode||''),at:Date.now()},{applyLocally:false});
  if(!receipt.committed)return;
  const own=await incrementStats(`social/stats/${state.user.uid}`,result),opponentUid=String(detail.opponentUid||new URLSearchParams(location.search).get('nxOpponent')||'');
  if(opponentUid&&opponentUid!==state.user.uid)await incrementStats(`social/headToHead/${state.user.uid}/${opponentUid}`,result);
  const stats=own.snapshot.val()||emptyStats(),entry={username:state.profile.username,wins:statValue(stats,'wins'),losses:statValue(stats,'losses'),draws:statValue(stats,'draws'),games:statValue(stats,'games'),winRate:winRate(stats),updatedAt:serverTimestamp()};
  // Field-level paths so values other games keep on the entry (Higher or Lower: hlBest…) survive.
  const flat=(base,obj)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[`${base}/${k}`,v]));
  await update(ref(db),{...flat(`social/leaderboards/allTime/${state.user.uid}`,entry),...flat(`social/leaderboards/weekly/${weekKey()}/${state.user.uid}`,await weeklyEntry(result,entry))});
}
async function weeklyEntry(result,identity){
  const path=`social/weeklyStats/${weekKey()}/${state.user.uid}`,tx=await incrementStats(path,result),stats=tx.snapshot.val()||emptyStats();
  return {...identity,wins:statValue(stats,'wins'),losses:statValue(stats,'losses'),draws:statValue(stats,'draws'),games:statValue(stats,'games'),winRate:winRate(stats)};
}
// The profile and the match card can become ready in either order.
// Only a profile read may supply a personal portrait for the opponent.
const draftPeers = new Map();
function syncDraftFaces() {
  const avatars = window.NEON_AVATARS, user = state.user;
  if (!avatars || !user || !state.profileReady) return;
  for (const face of document.querySelectorAll('[data-draft-owner]')) {
    const owner = face.dataset.draftOwner;
    const uid = owner === 'self' ? user.uid : owner;
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) continue;
    if (uid !== user.uid && !draftPeers.has(uid)) {
      draftPeers.set(uid, null);
      state.userOffs.push(onValue(ref(db, `social/profiles/${uid}/avatar`), snap => {
        if (state.user !== user) return;
        draftPeers.set(uid, snap.val() || '');
        syncDraftFaces();
      }, () => { /* Keep the public portrait sent by the other phone when offline. */ }));
    }
    const id = uid === user.uid ? state.profile?.avatar : draftPeers.get(uid);
    if (uid !== user.uid && id == null) continue;
    const resolved = avatars.resolve(id, uid);
    if (face.dataset.draftPortrait !== resolved) {
      face.innerHTML = avatars.html(resolved);
      face.dataset.draftPortrait = resolved;
    }
  }
}
function clearUserBindings(){draftPeers.clear();clearFriendNameBindings();state.boardsFor='';state.lbReady={};state.userOffs.splice(0).forEach(off=>{try{off()}catch{}});state.friendOffs.splice(0).forEach(off=>{try{off()}catch{}});state.partyOff?.();state.partyOff=null;Object.assign(state,{profile:null,friends:{},requests:{},invites:{},party:null,partyId:'',friendPresence:{},headToHead:{},weekly:{},allTime:{},hlAll:{},hlBoard:{},lbMine:{}})}
function bindUser(user){
  clearUserBindings();state.user=user;state.profile=null;state.profileReady=false;button.textContent='SOSYAL';startPresence(user);
  const watch=(path,fn)=>state.userOffs.push(onValue(ref(db,path),fn,e=>message(`Sosyal bağlantı hatası: ${e.message}`,true)));
  watch(`social/profiles/${user.uid}`,s=>{state.profile=s.val();state.profileReady=true;syncDraftFaces();syncMyName();if(!state.profile){if(shade.classList.contains('open'))render('friends');message(user.isAnonymous?'Misafir moduna geçtin. Devam etmek için benzersiz oyuncu adını seç.':'Google hesabın bağlandı. Devam etmek için benzersiz oyuncu adını seç.')}else render()});
  watch(`social/friends/${user.uid}`,s=>{state.friends=s.val()||{};bindFriendDetails();syncMyName();bindFriendNames();render()});
  watch(`social/friendRequests/${user.uid}`,s=>{state.requests=s.val()||{};button.dataset.count=String(Object.keys(state.requests).length+Object.keys(state.invites).length);render()});
  watch(`social/partyInvites/${user.uid}`,s=>{state.invites=s.val()||{};button.dataset.count=String(Object.keys(state.requests).length+Object.keys(state.invites).length);render()});
  watch(`social/userParty/${user.uid}`,s=>{state.partyId=s.val()||'';state.partyOff?.();state.party=null;if(!state.partyId){render();return}state.partyOff=onValue(ref(db,`social/parties/${state.partyId}`),p=>{state.party=p.val();const l=state.party?.launch;if(l?.mode&&l?.nonce)navigateParty(l);render()})});
}
// Boards download only the top LB_TOP places (indexed queries), plus the player's own entry for the
// "your rank" row, so the traffic stays the same however many players there are. They are read when LİDERLİK is opened
// for the first time; before, every page of every signed-in player listened to all of them (about 200 rows).
function bindBoards(){
  const user=state.user;if(!user||state.boardsFor===user.uid)return;state.boardsFor=user.uid;
  const top=(path,child,key)=>state.userOffs.push(onValue(query(ref(db,path),orderByChild(child),limitToLast(LB_TOP)),s=>{state[key]=s.val()||{};state.lbReady[key]=true;if(state.tab==='leaderboard')renderLeaderboard()},()=>{state[key]={};state.lbReady[key]=true;if(state.tab==='leaderboard')renderLeaderboard()}));
  const own=(path,key)=>state.userOffs.push(onValue(ref(db,path),s=>{state.lbMine[key]=s.val();if(state.tab==='leaderboard')renderLeaderboard()},()=>{}));
  top(`social/leaderboards/weekly/${weekKey()}`,'wins','weekly');own(`social/leaderboards/weekly/${weekKey()}/${user.uid}`,'weekly');
  top('social/leaderboards/allTime','wins','allTime');own(`social/leaderboards/allTime/${user.uid}`,'allTime');
  // Higher or Lower records; this path may be closed by the rules (then the boards' hlBest is used), so stay quiet on errors.
  top('social/higherLower/allTime','best','hlAll');top('social/leaderboards/allTime','hlBest','hlBoard');own(`social/higherLower/allTime/${user.uid}`,'hl');
}
function bind(){onAuthStateChanged(auth,user=>{
  // The music frame changes on navigation. The top page owns the active consent.
  try {
    if (window.top.NEON_CONSENT) window.top.NEON_CONSENT.account(user?.uid);
    else if (window === window.top) {
      const tag = document.createElement('script');
      tag.src = new URL('../neon-consent-v1.js?v=20261229-account', import.meta.url).href;
      tag.onload = () => window.NEON_CONSENT?.account(auth.currentUser?.uid);
      document.head.appendChild(tag);
    }
  } catch (error) { console.warn('Privacy settings unavailable', error.name); }
  if(user)bindUser(user);else{stopPresence();clearUserBindings();state.user=null;button.textContent='GİRİŞ';button.dataset.count='0';render()}})}

shell();bind();
// Player card: opens from any leaderboard place ([data-lb-player]) with avatar, stats, head-to-head and
// a friend button (add / accept / already friends).
const sentRequests=new Set();
async function showPlayer(uid,name){
  if(!uid)return;
  await ensureLeaderboardView();
  document.querySelector('.nx-pc-shade')?.remove();
  playerCardStyle();
  const el=document.createElement('div');el.className='nx-pc-shade';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label',`@${name} profili`);
  el.innerHTML=`<div class="nx-pc"><button type="button" class="nx-pc-x" aria-label="Kapat">✕</button><div class="nx-pc-body"><div class="nx-pc-loading nxm-skel" role="status" aria-label="Profil yükleniyor"><i></i><i></i><i></i></div></div></div>`;
  document.body.appendChild(el);
  const close=()=>{el.remove();document.removeEventListener('keydown',esc_)},esc_=e=>{if(e.key==='Escape')close()};
  el.addEventListener('click',e=>{if(e.target===el||e.target.closest('.nx-pc-x'))close()});document.addEventListener('keydown',esc_);
  const read=path=>get(ref(db,path)).then(x=>x.val()).catch(()=>null),me=state.user?.uid||'';
  const [profile,board,hl,h2h]=await Promise.all([read(`social/profiles/${uid}`),read(`social/leaderboards/allTime/${uid}`),read(`social/higherLower/allTime/${uid}/best`),me&&me!==uid?read(`social/headToHead/${me}/${uid}`):null]);
  if(!el.isConnected)return;
  const username=profile?.username||board?.username||name||'Oyuncu',st=board||{},hlBest=Math.max(Number(hl)||0,Number(st.hlBest)||0,Number(profile?.higherLowerBest)||0);
  const friend=!!state.friends?.[uid],incoming=!!state.requests?.[uid],sent=sentRequests.has(uid);
  const action=uid===me?'<div class="nx-pc-note">Bu senin profilin.</div>'
    :!state.profile?'<div class="nx-pc-note">Arkadaş eklemek için önce oyuncu adını oluştur.</div>'
    :friend?`<button type="button" class="nx-pc-btn done" disabled>✓ ARKADAŞSINIZ</button><button type="button" class="nx-pc-btn ghost" data-pc="invite">PARTİYE ÇAĞIR</button>`
    :incoming?`<button type="button" class="nx-pc-btn" data-pc="accept">İSTEĞİ KABUL ET</button>`
    :sent?'<button type="button" class="nx-pc-btn done" disabled>İSTEK GÖNDERİLDİ</button>'
    :`<button type="button" class="nx-pc-btn" data-pc="add">＋ ARKADAŞ EKLE</button>`;
  const stat=(label,value,cls='')=>`<div class="nx-pc-stat ${cls}"><b>${value}</b><small>${label}</small></div>`;
  el.querySelector('.nx-pc-body').innerHTML=`<span class="nxlb-av nx-pc-av" data-lb-uid="${esc(uid)}"><b>${esc(username.slice(0,1).toUpperCase())}</b></span>
    <h3 class="nx-pc-name">@${esc(username)}</h3>
    <div class="nx-pc-tag">${statValue(st,'games')?`${statValue(st,'games')} online maç`:'Henüz online maç yok'}${profile?.accountType==='guest'?' · Misafir':''}</div>
    <div class="nx-pc-stats">${stat('GALİBİYET',statValue(st,'wins'),'lime')}${stat('MAĞLUBİYET',statValue(st,'losses'))}${stat('BERABERLİK',statValue(st,'draws'))}${stat('KAZANMA','%'+winRate(st),'lime')}</div>
    <div class="nx-pc-row"><span>HIGHER OR LOWER REKORU</span><b>${hlBest||'—'}</b></div>
    ${h2h&&statValue(h2h,'games')?`<div class="nx-pc-row"><span>ARANIZDAKİ MAÇLAR</span><b>${statValue(h2h,'wins')}G · ${statValue(h2h,'losses')}M · ${statValue(h2h,'draws')}B</b></div>`:''}
    <div class="nx-pc-actions">${action}</div><div class="nx-pc-status" role="status"></div>`;
  window.NEON_LB?.paint(el,u=>read(`social/profiles/${u}/avatar`).then(v=>String(v||'')));
  const status=(t,bad)=>{const x=el.querySelector('.nx-pc-status');x.textContent=t;x.classList.toggle('bad',!!bad)};
  el.querySelector('[data-pc="add"]')?.addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{await sendFriend(uid,username);sentRequests.add(uid);b.classList.add('done');b.textContent='İSTEK GÖNDERİLDİ';status(`@${username} arkadaşlık isteğini görecek.`)}catch(x){b.disabled=false;status(x?.message||'İstek gönderilemedi.',true)}});
  el.querySelector('[data-pc="accept"]')?.addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{await acceptFriend(uid);b.classList.add('done');b.textContent='✓ ARKADAŞSINIZ'}catch(x){b.disabled=false;status(x?.message||'İstek kabul edilemedi.',true)}});
  el.querySelector('[data-pc="invite"]')?.addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{await invite(uid);b.textContent='DAVET GÖNDERİLDİ'}catch(x){b.disabled=false;status(x?.message||'Davet gönderilemedi.',true)}});
  el.querySelector('.nx-pc-x').focus();
}
document.addEventListener('click',e=>{const p=e.target.closest('[data-lb-player]');if(p){e.preventDefault();showPlayer(p.dataset.lbPlayer,p.dataset.lbName)}});
document.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const p=e.target.closest?.('[data-lb-player]');if(p){e.preventDefault();showPlayer(p.dataset.lbPlayer,p.dataset.lbName)}});
let pcStyled=false;
function playerCardStyle(){
  if(pcStyled)return;pcStyled=true;const st=document.createElement('style');
  st.textContent=`.nx-pc-shade{position:fixed;inset:0;z-index:2147481000;display:grid;place-items:end center;padding:12px;background:rgba(3,5,7,.7);backdrop-filter:blur(5px);animation:nxpcIn .2s ease both}
@media(min-width:620px){.nx-pc-shade{place-items:center}}
.nx-pc{position:relative;width:min(100%,400px);max-height:calc(100dvh - 24px);overflow:auto;border-radius:22px;background:radial-gradient(120% 60% at 50% 0,rgba(186,255,24,.12),transparent 60%),linear-gradient(180deg,#141a20,#0a0e12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 24px 60px rgba(0,0,0,.6);color:#fff;font-family:var(--nxu-body,"Barlow",system-ui,sans-serif);animation:nxpcUp .3s cubic-bezier(.2,.8,.2,1) both}
.nx-pc-x{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:50%;background:rgba(255,255,255,.07);color:#fff;font-size:15px;cursor:pointer}
.nx-pc-body{display:grid;justify-items:center;gap:10px;padding:26px 18px 18px;text-align:center}
.nx-pc-loading{padding:8px 0;color:rgba(255,255,255,.6)}
.nx-pc-av{width:96px!important;height:96px!important;font-size:34px!important;box-shadow:0 0 0 3px #090c10,0 0 0 6px #baff18,0 0 30px rgba(186,255,24,.35)}
.nx-pc-name{margin:4px 0 0;font:italic 900 30px/1 var(--nxu-display,"Barlow Condensed",sans-serif);letter-spacing:.02em;word-break:break-word}
.nx-pc-tag{color:rgba(255,255,255,.55);font-size:12px}
.nx-pc-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;width:100%;margin-top:4px}
.nx-pc-stat{display:grid;gap:4px;padding:10px 4px;border-radius:12px;background:rgba(255,255,255,.045);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06)}
.nx-pc-stat b{font:italic 900 24px/1 var(--nxu-display,"Barlow Condensed",sans-serif)}.nx-pc-stat.lime b{color:#baff18}
.nx-pc-stat small{color:rgba(255,255,255,.5);font:700 9px/1 var(--nxu-display,"Barlow Condensed",sans-serif);letter-spacing:.12em}
.nx-pc-row{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;padding:11px 12px;border-radius:12px;background:rgba(255,255,255,.035)}
.nx-pc-row span{color:rgba(255,255,255,.55);font:700 11px/1 var(--nxu-display,"Barlow Condensed",sans-serif);letter-spacing:.14em}.nx-pc-row b{color:#00eaff;font:italic 900 20px/1 var(--nxu-display,"Barlow Condensed",sans-serif)}
.nx-pc-actions{display:grid;gap:8px;width:100%;margin-top:6px}
.nx-pc-btn{min-height:48px;border:0;border-radius:14px;background:#baff18;color:#0a0f02;font:800 14px/1 var(--nxu-display,"Barlow Condensed",sans-serif);letter-spacing:.12em;cursor:pointer;box-shadow:0 0 22px rgba(186,255,24,.3)}
.nx-pc-btn.ghost{background:transparent;color:#baff18;box-shadow:inset 0 0 0 1px rgba(186,255,24,.6)}.nx-pc-btn.done{background:rgba(186,255,24,.12);color:#baff18;box-shadow:inset 0 0 0 1px rgba(186,255,24,.4)}
.nx-pc-note{padding:12px;border-radius:12px;background:rgba(255,255,255,.04);color:rgba(255,255,255,.65);font-size:13px}
.nx-pc-status{min-height:16px;color:rgba(255,255,255,.65);font-size:12px}.nx-pc-status.bad{color:#ff7a8a}
@keyframes nxpcIn{from{opacity:0}}@keyframes nxpcUp{from{opacity:0;transform:translateY(24px)}}`;
  document.head.appendChild(st);
}
// Forfeits for online 1v1 matches: leave warning, disconnect countdown, forfeit win/loss (social/match-forfeit-v1.js).
{
  const here=location.pathname.replace(/\/$/,'/index.html'),modeHere=Object.keys(MODES).find(k=>new URL(MODES[k].path,base).pathname===here)||'';
  import('./match-forfeit-v1.js?v=20261231-online').then(m=>m.initForfeit({db,auth,mode:modeHere,recordResult,getProfile:()=>state.profile,onAuth:cb=>onAuthStateChanged(auth,cb)})).catch(e=>console.warn('Hükmen modülü yüklenemedi',e));
}
// Tutorial progress belongs to the account, never to its public profile.
// Keep each game at a separate leaf so writes cannot replace scores or other games.
function watchTutorial(game, notify) {
  if (!/^(draft|en11|higherlower|fethet|auction|reverse|xox|twin|imposter|wordle)$/.test(game)) return;
  return onAuthStateChanged(auth, user => {
    if (!user) return notify(null);
    const progress = ref(db, `social/stats/${user.uid}/tutorials/${game}`);
    notify({
      uid: user.uid,
      seen: async () => (await get(progress)).val() === true,
      mark: () => set(progress, true)
    });
  });
}
window.NEON_SOCIAL={syncDraftFaces,get profileUid(){return state.user?.uid},watchTutorial,showPlayer,open,close,chooseMode,signIn:signInGoogle,continueAsGuest,signOut:signOutGoogle,renameUsername,recordResult,modes:MODES,get profile(){return state.profile},get party(){return state.party}};
document.addEventListener('neon-match-result',e=>recordResult(e.detail||{}).catch(error=>{console.error('Maç sonucu kaydedilemedi',error);message('Maç sonucu liderliğe kaydedilemedi.',true)}));
document.addEventListener('click',e=>{const b=e.target.closest('[data-neon-social]');if(b){e.preventDefault();open(b.dataset.neonSocial||'play')}});
window.addEventListener('beforeunload',()=>{if(state.presenceConnection&&state.user){set(ref(db,`social/presence/${state.user.uid}/lastSeen`),serverTimestamp()).catch(()=>{});remove(state.presenceConnection).catch(()=>{})}});   // lastSeen = the moment you left, so a page change is not read as a long absence

document.addEventListener('keydown',e=>{if(e.key==='Escape'&&shade.classList.contains('open'))close()});
