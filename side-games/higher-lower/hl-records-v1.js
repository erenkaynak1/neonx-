// Ranked streaks are computed by the callable. Legacy boards remain readable.
import {getApp,getApps} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js';
import {getDatabase,get,limitToLast,onValue,orderByChild,query,ref} from 'https://www.gstatic.com/firebasejs/12.16.0/firebase-database.js';

const weekKey=(date=new Date())=>{const d=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())),day=d.getUTCDay()||7;d.setUTCDate(d.getUTCDate()-day+1);return d.toISOString().slice(0,10)};
const denied=e=>/permission|denied/i.test(String(e?.code||'')+' '+String(e?.message||''));
let ctx=null;
async function ready(){
  if(ctx)return ctx;
  for(let i=0;i<200&&!getApps().length;i++)await new Promise(r=>setTimeout(r,100));
  if(!getApps().length)throw new Error('Bağlantı kurulamadı.');
  const app=getApp(),auth=getAuth(app);
  // Wait for the first auth emission so a returning player is not read as signed out.
  await new Promise(res=>{const off=onAuthStateChanged(auth,()=>{off();res()},()=>res());setTimeout(res,6000)});
  ctx={db:getDatabase(app),auth};
  onAuthStateChanged(auth,()=>window.NEON_HL?.refreshBoard());
  return ctx;
}
window.NEON_HL_RECORDS={
  async turn(data){
    const ctrl=new AbortController();
    let timer;
    try{
      return await Promise.race([
        new Promise(resolve=>{timer=setTimeout(()=>{ctrl.abort();resolve(null)},5000)}),
        (async()=>{
          const {auth}=await ready(), user=auth.currentUser;
          if(!user || ctrl.signal.aborted)return null;
          const token=await user.getIdToken();
          const project=auth.app.options.projectId;
          const res=await fetch('https://europe-west1-'+project+'.cloudfunctions.net/higherLowerTurn',{
            method:'POST',signal:ctrl.signal,
            headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
            body:JSON.stringify({data})
          });
          return res.ok && user===auth.currentUser ? (await res.json()).result : null;
        })()
      ]);
    }catch{return null}finally{clearTimeout(timer)}
  },
  async top(board){
    const {db,auth}=await ready(),uid=auth.currentUser?.uid||'',wk=weekKey();
    const rows=new Map(),add=(key,best,username,label)=>{best=Number(best||0);if(!(best>0))return;const old=rows.get(key);if(!old||old.best<best)rows.set(key,{uid:key,username:username||'oyuncu',best,questionLabel:label||'',me:key===uid})};
    let ok=false,lastErr=null;
    const primary=board==='weekly'?`social/higherLower/weekly/${wk}`:'social/higherLower/allTime';
    try{(await get(query(ref(db,primary),orderByChild('best'),limitToLast(20)))).forEach(c=>{const v=c.val()||{};add(c.key,v.best,v.username,v.questionLabel)});ok=true}catch(e){lastErr=e}
    const fallback=board==='weekly'?`social/leaderboards/weekly/${wk}`:'social/leaderboards/allTime';
    try{(await get(query(ref(db,fallback),orderByChild('hlBest'),limitToLast(20)))).forEach(c=>{const v=c.val()||{};add(c.key,v.hlBest,v.username,v.hlQuestionLabel)});ok=true}catch(e){lastErr=lastErr||e}
    if(!ok)throw new Error(denied(lastErr)?'Liderlik tablosu için giriş yapman gerekir.':'Liderlik tablosu şu an açılamıyor.');
    return [...rows.values()].sort((a,b)=>b.best-a.best).slice(0,20);
  },
  // Live board: calls cb(rows) on every change of either source, cb(null, error) if neither can be read.
  // Returns an unsubscribe function.
  watch(board,cb){
    let offs=[],stopped=false;
    ready().then(({db,auth})=>{
      if(stopped)return;
      const wk=weekKey(),src={primary:null,fallback:null},failed={primary:false,fallback:false};
      const emit=()=>{
        if(stopped)return;
        if(failed.primary&&failed.fallback){cb(null,new Error('Liderlik tablosu şu an açılamıyor.'));return}
        if(src.primary===null&&src.fallback===null&&!(failed.primary||failed.fallback))return;
        const uid=auth.currentUser?.uid||'',rows=new Map();
        const add=(key,best,username,label)=>{best=Number(best||0);if(!(best>0))return;const old=rows.get(key);if(!old||old.best<best)rows.set(key,{uid:key,username:username||'oyuncu',best,questionLabel:label||'',me:key===uid})};
        Object.entries(src.primary||{}).forEach(([k,v])=>add(k,v?.best,v?.username,v?.questionLabel));
        Object.entries(src.fallback||{}).forEach(([k,v])=>add(k,v?.hlBest,v?.username,v?.hlQuestionLabel));
        cb([...rows.values()].sort((a,b)=>b.best-a.best));
      };
      const primary=board==='weekly'?`social/higherLower/weekly/${wk}`:'social/higherLower/allTime';
      const fallback=board==='weekly'?`social/leaderboards/weekly/${wk}`:'social/leaderboards/allTime';
      offs.push(onValue(query(ref(db,primary),orderByChild('best'),limitToLast(50)),s=>{src.primary=s.val()||{};emit()},()=>{failed.primary=true;src.primary={};emit()}));
      offs.push(onValue(query(ref(db,fallback),orderByChild('hlBest'),limitToLast(50)),s=>{src.fallback=s.val()||{};emit()},()=>{failed.fallback=true;src.fallback={};emit()}));
    }).catch(e=>cb(null,e));
    return ()=>{stopped=true;offs.forEach(off=>{try{off()}catch{}});offs=[]};
  },
  async avatar(uid){const {db}=await ready();return String((await get(ref(db,`social/profiles/${uid}/avatar`))).val()||'')},
  async me(){const {auth}=await ready();return auth.currentUser?.uid||''}
};
ready().then(()=>window.NEON_HL?.refreshBoard()).catch(()=>window.NEON_HL?.refreshBoard());
