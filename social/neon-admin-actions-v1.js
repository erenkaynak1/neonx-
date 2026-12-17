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
