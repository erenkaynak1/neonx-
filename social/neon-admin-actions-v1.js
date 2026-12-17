import {ref,get,push,update,serverTimestamp} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';
export const DURATIONS=Object.freeze({'0':'Banı kaldır','86400000':'24 saat ban','604800000':'7 gün ban','2592000000':'30 gün ban','-1':'Kalıcı ban'});
export function isSuspended(r,now=Date.now()){return !!r&&(r.durationMs===-1||(r.durationMs>0&&Number.isFinite(r.at)&&r.at+r.durationMs>now));}
export async function changeSuspension(db,actor,uid,durationMs,reason){
 if(!actor||actor===uid||typeof uid!=='string'||!/^[-\w]{1,128}$/.test(uid)||!Object.hasOwn(DURATIONS,String(durationMs)))throw Error('Geçersiz hedef veya işlem.');
 reason=String(reason||'').trim();if(!reason||reason.length>300)throw Error('1–300 karakter arası gerekçe yaz.');
 if((await get(ref(db,'adminRoles/'+actor))).val()!=='admin')throw Error('Yönetici yetkisi yok.');
 const event=push(ref(db,'moderation/suspensionHistory/'+uid)).key;
 const data={actor,at:serverTimestamp(),durationMs,reason};
 await update(ref(db),{['moderation/suspensions/'+uid]:data,['moderation/suspensionHistory/'+uid+'/'+event]:data});
}
export function openSuspensionDialog(db,actor,uid,name){
 document.getElementById('nx-admin-sanction')?.remove();
 const d=document.createElement('dialog');d.id='nx-admin-sanction';d.style.cssText='width:min(400px,90vw);background:#10191e;color:#e8efe9;border:1px solid #BAFF18;border-radius:14px;padding:20px;font:15px system-ui';
 const h=document.createElement('h3');h.textContent='Yönetici · '+(name?'@'+name:uid);
 const status=document.createElement('p');status.textContent='Durum okunuyor…';
 const select=document.createElement('select');select.style.cssText='display:block;width:100%;padding:10px;margin:12px 0';
 for(const k of ['86400000','604800000','2592000000','-1','0']){const o=document.createElement('option');o.value=k;o.textContent=DURATIONS[k];select.append(o);}
 const note=document.createElement('textarea');note.placeholder='Zorunlu gerekçe';note.maxLength=300;note.style.cssText='width:100%;min-height:75px;box-sizing:border-box;margin:10px 0';
 const msg=document.createElement('p');msg.setAttribute('role','status');
 const cancel=document.createElement('button');cancel.textContent='Vazgeç';cancel.onclick=()=>d.close();
 const ok=document.createElement('button');ok.textContent='Onayla';ok.style.cssText='margin-left:8px;padding:8px;background:#BAFF18;color:#111;border:0;border-radius:6px';ok.disabled=true;
 d.append(h,status,select,note,msg,cancel,ok);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();
 get(ref(db,'moderation/suspensions/'+uid)).then(s=>{const v=s.val();status.textContent=isSuspended(v)?'Şu anda banlı: '+DURATIONS[v.durationMs]:'Aktif ban yok';ok.disabled=false;}).catch(()=>{status.textContent='Yetki veya bağlantı hatası; işlem kapalı.';});
 ok.onclick=async()=>{if(!confirm(DURATIONS[select.value]+' işlemi uygulansın mı?'))return;ok.disabled=true;try{await changeSuspension(db,actor,uid,Number(select.value),note.value);msg.textContent='İşlem kaydedildi.';setTimeout(()=>d.close(),900);}catch(e){msg.textContent=e.message||'İşlem başarısız.';ok.disabled=false;}};
}

function isoWeek(){const d=new Date(),t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()));t.setUTCDate(t.getUTCDate()-(t.getUTCDay()||7)+1);return t.toISOString().slice(0,10);}
export async function adminAction(db,actor,uid,action,reason,week=isoWeek()){
 if(!actor||actor===uid||!/^[-\w]{1,128}$/.test(uid)||!['warn','rename','rename_cancel','hl_reset'].includes(action))throw Error('Geçersiz işlem.');
 reason=String(reason||'').trim();if(!reason||reason.length>300)throw Error('Gerekçe zorunlu (1–300 karakter).');
 if((await get(ref(db,'adminRoles/'+actor))).val()!=='admin')throw Error('Yönetici yetkisi yok.');
 const profile=(await get(ref(db,'social/profiles/'+uid))).val();if(!profile?.username)throw Error('Oyuncu profili bulunamadı.');
 const stamp=serverTimestamp(),event=push(ref(db,'moderation/adminHistory/'+uid)).key,fields={actor,at:stamp,reason};
 const changes={['moderation/adminHistory/'+uid+'/'+event]:{...fields,action,detail:action==='hl_reset'?week:String(profile.username).slice(0,24)}};
 if(action==='warn')changes['moderation/warnings/'+uid+'/'+event]=fields;
 if(action==='rename'||action==='rename_cancel'){
  if(action==='rename'&&profile.accountType==='guest')throw Error('Misafir hesabında önce Google hesabı gerekli.');
  changes['moderation/renameRequests/'+uid]={...fields,oldName:profile.username,active:action==='rename'};
  if(action==='rename')changes['social/profiles/'+uid+'/usernameChangeUsed']=false;
 }
 if(action==='hl_reset'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(week))throw Error('Geçersiz hafta.');
  changes['social/higherLower/allTime/'+uid]=null;
  changes['social/higherLower/weekly/'+week+'/'+uid]=null;
  changes['social/profiles/'+uid+'/higherLowerBest']=null;
  for(const path of ['social/leaderboards/allTime/','social/leaderboards/weekly/'+week+'/']){
   for(const k of ['hlBest','hlAt','hlQuestionLabel'])changes[path+uid+'/'+k]=null;
  }
 }
 await update(ref(db),changes);
}
export function openAdminTools(db,actor,uid,name){
 const existing=document.getElementById('nx-admin-tools');if(existing)existing.remove();
 const d=document.createElement('dialog');d.id='nx-admin-tools';d.style.cssText='width:min(420px,90vw);background:#10191e;color:#e8efe9;border:1px solid #BAFF18;border-radius:14px;padding:20px;font:15px system-ui';
 const h=document.createElement('h3');h.textContent='Oyuncu yönetimi · '+(name?'@'+name:uid);
 const select=document.createElement('select');select.style.cssText='display:block;width:100%;padding:10px;margin:12px 0';const labels={ban:'Ban / ban kaldır',warn:'Uyarı gönder',direct_rename:'Kullanıcı adını doğrudan değiştir',rename:'İsim değişikliğini zorunlu kıl',rename_cancel:'İsim zorunluluğunu kaldır',hl_reset:'Higher or Lower rekorunu sıfırla'};
 for(const [v,t] of Object.entries(labels)){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o);}
 const note=document.createElement('textarea');note.placeholder='İşlem gerekçesi';note.maxLength=300;note.style.cssText='width:100%;min-height:70px;box-sizing:border-box;margin:10px 0';
 const week=document.createElement('input');week.type='date';week.value=isoWeek();week.hidden=true;week.setAttribute('aria-label','Sıfırlanacak haftanın pazartesi tarihi');
 const newName=document.createElement('input');newName.type='text';newName.maxLength=20;newName.placeholder='Yeni oyuncu adı';newName.setAttribute('aria-label','Yeni oyuncu adı');newName.style.cssText='width:100%;box-sizing:border-box;padding:10px;margin:8px 0';
 select.onchange=()=>{week.hidden=select.value!=='hl_reset';note.hidden=select.value==='ban';newName.hidden=select.value!=='direct_rename';};select.onchange();
 const msg=document.createElement('p');msg.setAttribute('role','status');const cancel=document.createElement('button');cancel.textContent='Vazgeç';cancel.onclick=()=>d.close();const ok=document.createElement('button');ok.textContent='Devam';ok.style.cssText='margin-left:8px;padding:8px;background:#BAFF18;color:#111;border:0;border-radius:6px';
 d.append(h,select,newName,note,week,msg,cancel,ok);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();
 ok.onclick=async()=>{if(select.value==='ban'){d.close();openSuspensionDialog(db,actor,uid,name);return;}if(!confirm(labels[select.value]+' işlemi uygulansın mı?'))return;ok.disabled=true;try{if(select.value==='direct_rename')await directRename(db,actor,uid,newName.value,note.value);else await adminAction(db,actor,uid,select.value,note.value,week.value);msg.textContent='İşlem kaydedildi.';setTimeout(()=>d.close(),900);}catch(e){msg.textContent=e.message||'İşlem başarısız.';ok.disabled=false;}};
}

export const normalizeAdminName=s=>String(s||'').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^a-z0-9_]/g,'').slice(0,20);
export async function directRename(db,actor,uid,newName,reason){
 if(!actor||actor===uid||!/^[-\w]{1,128}$/.test(uid))throw Error('Geçersiz oyuncu.');
 const username=String(newName||'').trim(),key=normalizeAdminName(username);
 if(!/^[A-Za-zÇĞİÖŞÜçğıöşü0-9_]{3,20}$/.test(username)||key.length<3)throw Error('Oyuncu adı 3–20 harf, rakam veya alt çizgi içermeli.');
 reason=String(reason||'').trim();if(!reason||reason.length>300)throw Error('İşlem gerekçesi zorunlu.');
 if((await get(ref(db,'adminRoles/'+actor))).val()!=='admin')throw Error('Yönetici yetkisi yok.');
 const profile=(await get(ref(db,'social/profiles/'+uid))).val();if(!profile?.username||!profile.key||!/^[a-z0-9_]{1,20}$/.test(profile.key))throw Error('Profil veya mevcut ad eşleştirmesi eksik.');
 if(key.startsWith('misafir')&&profile.accountType!=='guest')throw Error('Misafir adları misafir hesaplarına ayrılmıştır.');
 if(username===profile.username)throw Error('Yeni ad mevcut ad ile aynı.');
 const reserved=(await get(ref(db,'social/usernames/'+key))).val();if(reserved&&reserved!==uid)throw Error('Bu isim başka oyuncuya ait.');
 const old=(await get(ref(db,'social/usernames/'+profile.key))).val();if(old&&old!==uid)throw Error('Eski isim eşleştirmesi tutarsız; işlem iptal edildi.');
 const event=push(ref(db,'moderation/adminHistory/'+uid)).key;
 const changes={['social/profiles/'+uid+'/username']:username,['social/profiles/'+uid+'/key']:key,['social/usernames/'+key]:uid,['moderation/adminHistory/'+uid+'/'+event]:{actor,at:serverTimestamp(),reason,action:'direct_rename',detail:profile.username+' → '+username}};
 if(profile.key!==key&&old===uid)changes['social/usernames/'+profile.key]=null;
 await update(ref(db),changes);
}
