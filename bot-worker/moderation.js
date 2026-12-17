// Dedicated Firebase Auth account; no service account/admin secret. Rules grant only bot role access.
const DB='https://neonxi-default-rtdb.europe-west1.firebasedatabase.app';
const reasons={name:'Uygunsuz kullanıcı adı',abuse:'Hakaret / taciz',cheat:'Hile',other:'Diğer'};
export function enabled(env){return !!(env.MOD_BOT_EMAIL&&env.MOD_BOT_PASSWORD&&env.MOD_FIREBASE_API_KEY);}
async function token(env){
 const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(env.MOD_FIREBASE_API_KEY),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:env.MOD_BOT_EMAIL,password:env.MOD_BOT_PASSWORD,returnSecureToken:true}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Firebase bot sign-in failed: '+r.status);const v=await r.json();if(!v.idToken)throw Error('Firebase bot token missing');return v.idToken;
}
async function db(id,path,params={},method='GET',body){
 const u=new URL(DB+'/'+path+'.json');u.searchParams.set('auth',id);for(const [k,v] of Object.entries(params))u.searchParams.set(k,JSON.stringify(v));
 const r=await fetch(u,{method,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Moderation database request failed: '+r.status);return r.json();
}
const link=id=>'https://neonfootball.com/admin/?report='+encodeURIComponent(id);
export const format=(id,r)=>{const date=Number.isFinite(r.at)&&Math.abs(r.at)<=8.64e15?new Intl.DateTimeFormat('tr-TR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Istanbul'}).format(r.at):'Bilinmiyor';return 'NEON XI | Yeni bildirim\nTür: '+String(r.kind||'diğer').slice(0,16)+'\nSebep: '+(reasons[r.reason]||'Diğer')+'\nTarih: '+date+'\nAyrıntılar (yönetici girişi): '+link(id);};
export async function notify(env,send){
 if(!enabled(env)||!/^\d+$/.test(String(env.TELEGRAM_CHAT_ID||'')))return;
 const id=await token(env), cursor=await db(id,'moderationBot/cursor');
 const params={orderBy:'$key',limitToFirst:11};if(typeof cursor==='string'&&cursor)params.startAt=cursor;
 const reports=await db(id,'social/reports',params)||{};
 const keys=Object.keys(reports).sort().filter(k=>typeof cursor!=='string'||k>cursor).slice(0,10);
 for(const key of keys){
  if(!await send(format(key,reports[key]||{})))throw Error('Telegram delivery failed; cursor retained');
  await db(id,'moderationBot/cursor',{},'PUT',key);
 }
}
export async function summary(env,command){
 if(!enabled(env))return 'Moderasyon botu henüz yapılandırılmadı.';
 const id=await token(env);
 const [reports,reviews]=await Promise.all([db(id,'social/reports',{orderBy:'$key',limitToLast:100}),db(id,'moderation/reviews')]);
 const rows=Object.entries(reports||{}).sort((a,b)=>b[0].localeCompare(a[0])).map(([key,r])=>({key,r:r||{},status:Object.values((reviews||{})[key]||{}).sort((a,b)=>Number(b.at)-Number(a.at))[0]?.status||'pending'}));
 const pending=rows.filter(x=>x.status==='pending');
 if(command==='/istatistik')return 'Son '+rows.length+' bildirim: '+pending.length+' bekliyor, '+rows.filter(x=>x.status==='reviewed').length+' incelendi, '+rows.filter(x=>x.status==='resolved').length+' çözüldü, '+rows.filter(x=>x.status==='dismissed').length+' reddedildi.';
 const selected=pending.filter(x=>command!=='/hatalar'||x.r.kind==='bug');
 return (command==='/hatalar'?'Teknik hata':'Bekleyen şikâyet')+' (son 100 kayıt): '+selected.length+'\n'+selected.slice(0,5).map(x=>link(x.key)).join('\n')+'\nhttps://neonfootball.com/admin/';
}