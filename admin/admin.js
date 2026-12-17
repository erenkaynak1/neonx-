import {initializeApp} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged,setPersistence,inMemoryPersistence} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import {getDatabase,ref,get,onValue,push,set,serverTimestamp,query,orderByKey,startAt,endAt,limitToFirst} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';
import {openAdminTools,normalizeAdminName} from '../social/neon-admin-actions-v1.js';
import {onlineAccounts,playerRows} from './presence.mjs?v=20261217-live';
const app=initializeApp({
    apiKey: "AIzaSyBLpXHGGTHXykKrnu8_Hv1i71oc3tpTNvY",
    authDomain: "neonxi.firebaseapp.com",
    databaseURL: "https://neonxi-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "neonxi",
    storageBucket: "neonxi.firebasestorage.app",
    messagingSenderId: "667191549799",
    appId: "1:667191549799:web:1e40feacbee09ed7f3d9c2"
  },'neon-moderation');
const auth=getAuth(app),db=getDatabase(app);
const $=id=>document.getElementById(id), el=(tag,text='',className='')=>{const e=document.createElement(tag);e.textContent=text;if(className)e.className=className;return e;};
const kinds={player:'Oyuncu şikâyeti',ai:'Yapay zekâ',content:'İçerik',bug:'Teknik hata',complaint:'Genel şikâyet',suggestion:'Öneri',note:'Not / diğer'};
const labels={pending:'Bekliyor',reviewed:'İncelendi',resolved:'Çözüldü',dismissed:'Reddedildi'}, reasons={name:'Uygunsuz kullanıcı adı',abuse:'Hakaret / taciz',cheat:'Hile',other:'Diğer'};
let reports={},reviews={},stops=[],generation=0,authorized=false,searchGeneration=0;const profileCache=new Map();
let onlineIds=[],presenceReady=false,connected=false,activePanel='players';const onlineProfiles=new Map(),onlineStops=new Map();let onlineRenderQueued=false;
const fmt=v=>Number.isFinite(v)&&Math.abs(v)<=8.64e15?new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'medium',timeZone:'Europe/Istanbul'}).format(v):'Bilinmiyor';
const entries=id=>Object.values(reviews[id]||{}).filter(x=>x&&labels[x.status]).sort((a,b)=>Number(b.at)-Number(a.at));
const state=id=>entries(id)[0]?.status||'pending';
const message=t=>{$('message').textContent=t;};
function clear(){authorized=false;stopOnline();$('onlineCount').textContent='—';$('pendingCount').textContent='—';$('gameState').textContent='—';$('inboxBadge').hidden=true;++searchGeneration;profileCache.clear();$('playerResults').replaceChildren();$('playerSearchStatus').textContent='';for(const stop of stops)stop();stops=[];reports={};reviews={};$('panel').hidden=true;$('list').replaceChildren();$('metrics').replaceChildren();}
await setPersistence(auth,inMemoryPersistence);
$('login').onclick=async()=>{try{await signInWithPopup(auth,new GoogleAuthProvider());}catch{message('Google girişi başarısız.');}};
$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async user=>{
 const gen=++generation;clear();$('logout').hidden=!user;$('login').hidden=!!user;
 if(!user){message('Yönetici girişi gerekli.');return;}
 try{
 const role=await get(ref(db,'adminRoles/'+user.uid));if(gen!==generation)return;
 if(role.val()!=='admin'){message('Bu hesap yönetici olarak yetkilendirilmemiş.');return;}
 authorized=true;$('panel').hidden=false;setPanel(requested?'inbox':'players');
 stops.push(onValue(ref(db,'gameControl/settings'),s=>{const v=s.val()||{};$('maintenance').checked=v.maintenance===true;$('announcement').value=v.announcement||'';$('adInterval').value=v.adInterval||0;$('gameState').textContent=v.maintenance===true?'Bakımda':'Açık';$('gameState').classList.toggle('maintenance',v.maintenance===true);},()=>message('Oyun ayarları okunamadı.')));message('Yönetici bağlantısı etkin. Kayıtlar yükleniyor.');
 const fail=()=>{if(gen===generation){++generation;clear();message('Veri erişimi reddedildi veya bağlantı koptu.');}};
 stops.push(onValue(ref(db,'adminRoles/'+user.uid),s=>{if(s.val()!=='admin')fail();},fail));
 stops.push(onValue(ref(db,'social/reports'),s=>{reports=s.val()||{};profileCache.clear();render();message('Bildirimler güncel.');},fail));
 stops.push(onValue(ref(db,'moderation/reviews'),s=>{reviews=s.val()||{};render();},fail));
 startOnline(gen);
 }catch{if(gen===generation)message('Yetki doğrulanamadı. Firebase kuralları ve yönetici rolünü kontrol edin.');}
});
for(const id of ['search','status','kind'])$(id).addEventListener('input',render);
function setPanel(name){if(!['players','search','inbox','control'].includes(name))return;activePanel=name;for(const button of document.querySelectorAll('[data-panel]'))button.setAttribute('aria-pressed',String(button.dataset.panel===name));for(const section of document.querySelectorAll('[data-view]'))section.hidden=section.dataset.view!==name;}
for(const button of document.querySelectorAll('[data-panel],[data-open-panel]'))button.addEventListener('click',()=>setPanel(button.dataset.panel||button.dataset.openPanel));
for(const id of ['onlineSearch','onlineType'])$(id).addEventListener('input',renderOnline);
function stopOnline(){for(const unsub of onlineStops.values())unsub();onlineStops.clear();onlineProfiles.clear();onlineIds=[];presenceReady=false;connected=false;$('onlineList').replaceChildren();$('onlineSummary').textContent='Bağlantı bekleniyor…';$('presenceState').textContent='Bağlanılıyor…';}
function scheduleOnline(){if(onlineRenderQueued)return;onlineRenderQueued=true;queueMicrotask(()=>{onlineRenderQueued=false;renderOnline();});}
function startOnline(gen){
 const current=()=>authorized&&gen===generation;
 stops.push(onValue(ref(db,'.info/connected'),snap=>{if(!current())return;connected=snap.val()===true;scheduleOnline();},()=>{if(current()){connected=false;scheduleOnline();}}));
 stops.push(onValue(ref(db,'social/presence'),snap=>{if(!current())return;presenceReady=true;onlineIds=onlineAccounts(snap.val());const desired=new Set(onlineIds);
  for(const [uid,off] of onlineStops){if(!desired.has(uid)){off();onlineStops.delete(uid);onlineProfiles.delete(uid);}}
  for(const uid of onlineIds){if(onlineStops.has(uid))continue;
   const off=onValue(ref(db,'social/profiles/'+uid),s=>{if(!current()||!onlineIds.includes(uid))return;const p=s.val();onlineProfiles.set(uid,p?{username:p.username,accountType:p.accountType}:null);scheduleOnline();},()=>{if(current()){onlineProfiles.set(uid,null);scheduleOnline();}});
   onlineStops.set(uid,off);
  }
  scheduleOnline();
 },()=>{if(current()){presenceReady=false;scheduleOnline();}}));
}
function renderOnline(){
 if(!authorized)return;
 const list=$('onlineList');list.replaceChildren();
 if(!connected||!presenceReady){$('onlineCount').textContent='—';$('presenceState').textContent=connected?'Veri bekleniyor / erişim yok':'Bağlantı yok';$('onlineSummary').textContent='Canlı veri alınamıyor; eski sayı gösterilmiyor.';return;}
 $('onlineCount').textContent=String(onlineIds.length);$('presenceState').textContent='Firebase · anlık bağlantılar';
 const rows=playerRows(onlineIds,onlineProfiles,$('onlineSearch').value,$('onlineType').value);
 const total=playerRows(onlineIds,onlineProfiles),google=total.filter(p=>p.type==='google').length,guest=total.filter(p=>p.type==='guest').length;
 $('onlineSummary').textContent=onlineIds.length+' çevrimiçi · '+google+' Google · '+guest+' misafir'+(onlineIds.length-google-guest?' · '+(onlineIds.length-google-guest)+' türü bilinmeyen':'')+(rows.length!==onlineIds.length?' · '+rows.length+' eşleşme':'');
 if(!rows.length){list.append(el('p',onlineIds.length?'Bu filtrede oyuncu yok.':'Şu anda çevrimiçi oyuncu yok.','empty'));return;}
 for(const p of rows){const row=el('div','','online-row'),avatar=el('span',p.name?p.name.charAt(0).toLocaleUpperCase('tr-TR'):'?','player-avatar'),identity=el('div','','online-identity'),name=el('strong',p.name?'@'+p.name:'Profil yükleniyor / bulunamadı'),meta=el('span',p.type==='google'?'Google hesabı':p.type==='guest'?'Misafir':'Hesap türü bilinmiyor','muted'),tag=el('span','Çevrimiçi','online-tag');identity.append(name,meta);const b=el('button','YÖNET','manage-button');b.disabled=!p.name||p.uid===auth.currentUser?.uid;b.onclick=()=>{if(authorized&&auth.currentUser&&onlineIds.includes(p.uid)&&p.uid!==auth.currentUser.uid)openAdminTools(db,auth.currentUser.uid,p.uid,p.name);};row.append(avatar,identity,tag,b);list.append(row);}
}
const validUid=v=>typeof v==='string'&&/^[-\w]{1,128}$/.test(v);
async function lookupProfile(uid){if(!validUid(uid))return null;const snap=await get(ref(db,'social/profiles/'+uid));const v=snap.val();return v&&typeof v.username==='string'?v:null;}
function showPlayer(container,uid,name){const row=el('div','','player-result');row.append(el('strong','@'+name),el('small',uid,'muted'));const b=el('button','YÖNET');b.onclick=()=>{if(authorized&&auth.currentUser&&auth.currentUser.uid!==uid)openAdminTools(db,auth.currentUser.uid,uid,name);};b.disabled=uid===auth.currentUser?.uid;row.append(b);container.append(row);}
$('playerSearchForm').onsubmit=async e=>{e.preventDefault();if(!authorized||!auth.currentUser)return;
 const g=++searchGeneration,gen=generation,raw=$('playerUid').value.trim(),key=normalizeAdminName(raw.replace(/^@/,'')),out=$('playerResults'),status=$('playerSearchStatus');out.replaceChildren();status.textContent='Aranıyor…';
 if(!raw){status.textContent='Oyuncu adı veya UID yaz.';return;}
 try{const found=new Map();
 if(validUid(raw)&&!raw.startsWith('@')){const p=await lookupProfile(raw);if(p)found.set(raw,p);}
 if(key.length>=3){const snap=await get(query(ref(db,'social/usernames'),orderByKey(),startAt(key),endAt(key+'\uf8ff'),limitToFirst(30)));const ids=[...new Set(Object.values(snap.val()||{}).filter(validUid))];const profiles=await Promise.all(ids.map(async uid=>[uid,await lookupProfile(uid)]));for(const [uid,p] of profiles)if(p)found.set(uid,p);}
 if(!authorized||g!==searchGeneration||gen!==generation)return;
 for(const [uid,p] of found)showPlayer(out,uid,p.username);
 status.textContent=found.size?found.size+' oyuncu bulundu (en fazla 30 isim eşleşmesi).':'Oyuncu bulunamadı. İsmin ilk üç harfini veya tam adını dene.';
 }catch{if(authorized&&g===searchGeneration&&gen===generation)status.textContent='Oyuncu araması başarısız; bağlantıyı kontrol et.';}
};
function resolveDisplay(uid,element,prefix){if(!validUid(uid))return;const gen=generation;let promise=profileCache.get(uid);if(!promise){promise=lookupProfile(uid).catch(()=>null);profileCache.set(uid,promise);}promise.then(p=>{if(!authorized||gen!==generation||!element.isConnected)return;element.textContent=prefix+(p?'@'+p.username:'Profil bulunamadı');});}

$('saveControl').onclick=async()=>{if(!authorized||!auth.currentUser)return;if(!confirm('Genel ayarlar kaydedilsin mi? Bakım modu açıkken çevrimiçi oyun yazmaları engellenir.'))return;try{const interval=Number($('adInterval').value);if(!Number.isInteger(interval)||interval<0||interval>20)throw Error('Reklam aralığı 0–20 olmalı.');await set(ref(db,'gameControl/settings'),{actor:auth.currentUser.uid,at:serverTimestamp(),maintenance:$('maintenance').checked,announcement:$('announcement').value.trim(),adInterval:interval});message('Ayarlar kaydedildi.');}catch(e){message(e.message||'Ayarlar kaydedilemedi.');}};
const requested=new URLSearchParams(location.search).get('report');
if(requested)$('search').value=requested;
function render(){
 if(!authorized)return;
 const rows=Object.entries(reports).filter(([,v])=>v&&typeof v==='object').sort((a,b)=>Number(b[1].at)-Number(a[1].at));
 const pending=rows.filter(([id])=>state(id)==='pending').length;$('pendingCount').textContent=String(pending);$('inboxBadge').textContent=String(pending);$('inboxBadge').hidden=!pending;
 $('metrics').replaceChildren(...[['Toplam',rows.length],...Object.entries(labels).map(([k,v])=>[v,rows.filter(([id])=>state(id)===k).length])].map(([label,n])=>{const box=el('div','','metric');box.append(el('strong',String(n)),el('span',label));return box;}));
 const search=$('search').value.toLocaleLowerCase('tr-TR').trim(), status=$('status').value,kind=$('kind').value;
 const visible=rows.filter(([id,r])=>(!status||state(id)===status)&&(!kind||r.kind===kind)&&(!search||[id,r.name,r.target,r.by,r.text,r.reason].join(' ').toLocaleLowerCase('tr-TR').includes(search)));
 const list=$('list');list.replaceChildren();
 if(!visible.length)list.append(el('p','Bu filtrede kayıt yok.'));
 for(const [id,r] of visible.slice(0,200)){
  const card=el('article','','card'), h=el('h2',r.name?'@'+r.name:(kinds[r.kind]||'Bildirim'));card.append(h,el('p',labels[state(id)]+' · '+(reasons[r.reason]||(r.reason==='feedback'?kinds[r.kind]:r.reason)||kinds[r.kind]||r.kind||'Diğer')+' · '+fmt(r.at),'badge'),el('p',String(r.text||'Açıklama yok')));
  const info=el('details');info.append(el('summary','Kayıt bilgileri'),el('pre','Kayıt: '+id+'\nHedef: '+(r.target||'—')+'\nBildiren: '+(r.by||'—')+'\nSayfa: '+(r.page||'—')));
  const sender=el('p','Gönderen: '+(r.by?'yükleniyor…':'Bilinmiyor'),'muted');card.append(sender);resolveDisplay(r.by,sender,'Gönderen: ');
  if(validUid(r.target)&&r.kind==='player'){const target=el('p','Güncel hedef adı yükleniyor…','muted');card.append(target);resolveDisplay(r.target,target,'Hedef: ');}
  const history=el('details');history.append(el('summary','İşlem geçmişi ('+entries(id).length+')'));
  for(const e of entries(id))history.append(el('p',fmt(e.at)+' · '+labels[e.status]+' · '+(e.note||'Not yok')+' · '+e.actor,'muted'));
  const note=el('textarea');note.placeholder='Yönetici notu (en fazla 500 karakter)';note.maxLength=500;note.setAttribute('aria-label','Yönetici notu');
  const actions=el('div','','actions');
  for(const [key,label] of Object.entries(labels)){
   const b=el('button',label);b.onclick=async()=>{if(!authorized||!auth.currentUser)return;if(!confirm('Şikâyet durumu '+label+' olarak kaydedilsin mi?'))return;for(const btn of actions.children)btn.disabled=true;
    try{await set(push(ref(db,'moderation/reviews/'+id)),{actor:auth.currentUser.uid,status:key,note:note.value.trim(),at:serverTimestamp()});message('İşlem kaydedildi.');}
    catch{message('İşlem kaydedilemedi. Yetki veya bağlantıyı kontrol edin.');for(const btn of actions.children)btn.disabled=false;}
   };actions.append(b);
  }
  if(r.target){const b=el('button','Oyuncu profilini getir');b.onclick=async()=>{if(!authorized||!/^[-\w]{1,128}$/.test(r.target))return;try{const snap=await get(ref(db,'social/profiles/'+r.target));if(!authorized)return;const p=snap.val();info.append(el('p',p?'Güncel kullanıcı adı: '+String(p.username||'—'):'Profil bulunamadı'));info.open=true;}catch{message('Profil okunamadı.');}};actions.append(b);}
  if(r.kind==='player'&&r.target&&/^[-\w]{1,128}$/.test(r.target)&&r.target!==auth.currentUser?.uid){const b=el('button','Oyuncuyu yönet');b.onclick=()=>{if(authorized&&auth.currentUser)openAdminTools(db,auth.currentUser.uid,r.target,r.name);};actions.append(b);}
  if(validUid(r.by)&&r.by!==auth.currentUser?.uid){const b=el('button','Göndereni yönet');b.onclick=async()=>{const gen=generation;try{const p=await lookupProfile(r.by);if(authorized&&gen===generation&&auth.currentUser&&p)openAdminTools(db,auth.currentUser.uid,r.by,p.username);else if(authorized&&gen===generation)message('Gönderen profili bulunamadı.');}catch{message('Profil okunamadı.');}};actions.append(b);}
  card.append(info,history,note,actions);list.append(card);
 }
 if(visible.length>200)list.append(el('p','İlk 200 kayıt gösteriliyor. Arama veya filtre ile daraltın.'));
}