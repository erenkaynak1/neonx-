// Firebase presence is connection-based, not an inactivity or gameplay detector.
export function onlineAccounts(presence){
 return Object.entries(presence||{}).filter(([uid,p])=>/^[-\w]{1,128}$/.test(uid)&&p&&typeof p.connections==='object'&&p.connections!==null&&Object.values(p.connections).some(v=>v===true)).map(([uid])=>uid).sort();
}
export function playerRows(ids,profiles,search='',type=''){
 const normalized=s=>String(s||'').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
 const term=normalized(search.trim().replace(/^@/,''));
 return ids.map(uid=>{const p=profiles.get(uid);return {uid,name:typeof p?.username==='string'&&p.username?p.username:'',type:p?.accountType==='google'?'google':p?.accountType==='guest'?'guest':'unknown'};}).filter(p=>(!type||p.type===type)&&(!term||normalized(p.name).includes(term)||normalized(p.uid).includes(term))).sort((a,b)=>Number(!a.name)-Number(!b.name)||a.name.localeCompare(b.name,'tr')||a.uid.localeCompare(b.uid));
}
