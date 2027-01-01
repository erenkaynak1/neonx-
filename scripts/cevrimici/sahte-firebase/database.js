// sahte firebase-database: ws ile yerel sunucuya bağlı, SDK davranışlarının denetim için gereken kısmı
const parts=p=>String(p||'').split('/').filter(Boolean);
const clone=v=>v==null?null:JSON.parse(JSON.stringify(v));
const same=(a,b)=>JSON.stringify(sort(a))===JSON.stringify(sort(b));
function sort(v){if(v==null)return null;if(typeof v!=='object')return v;if(Array.isArray(v))return sort(Object.fromEntries(v.map((x,i)=>[i,x]).filter(([,x])=>x!=null)));const o={};for(const k of Object.keys(v).sort())if(v[k]!=null)o[k]=sort(v[k]);return Object.keys(o).length?o:null}
function norm(v){ // sunucudaki gibi: null ve boş düğüm yok
  if(v===undefined||v===null)return null;if(typeof v!=='object')return v;
  if('.sv' in v)return v;
  const o={};for(const [k,x] of Object.entries(v)){const n=norm(x);if(n!==null)o[k]=n}return Object.keys(o).length?o:null}
function asJs(v){if(v==null||typeof v!=='object')return v==null?null:v;const ks=Object.keys(v);const o={};for(const k of ks)o[k]=asJs(v[k]);
  if(ks.length&&ks.every(k=>/^(0|[1-9]\d*)$/.test(k))){const max=Math.max(...ks.map(Number));if(max<ks.length*2){const a=[];for(const k of ks)a[+k]=o[k];return a}}return o}
function getAt(root,ps){let v=root;for(const k of ps){if(v==null||typeof v!=='object')return null;v=v[k]}return v===undefined?null:v}
function setAt(root,ps,val){if(!ps.length)return norm(val);const o=root&&typeof root==='object'?{...root}:{};const c=setAt(o[ps[0]],ps.slice(1),val);if(c===null)delete o[ps[0]];else o[ps[0]]=c;return Object.keys(o).length?o:null}
const isPrefix=(a,b)=>a.length<=b.length&&a.every((x,i)=>x===b[i]);
let S=globalThis.__fbRTDB;
if(!S){
  S=globalThis.__fbRTDB={ws:null,connected:false,wantOnline:true,seq:1,subs:new Map(),pending:[],calls:new Map(),info:new Set(),offset:Number(localStorage.getItem('__clockSkew')||0)*-1,stats:{listens:0,unlistens:0,gets:0,sets:0,tx:0},log:[]};
  const kimlik=()=>{try{return JSON.parse(localStorage.getItem('__fakeAuth')||'null')?.uid??null}catch{return null}};   // kurallar için: kim istiyor
  S.send=m=>{if(S.connected)S.ws.send(JSON.stringify({...m,uid:kimlik()}))};
  S.open=()=>{
    if(!S.wantOnline||S.ws)return;
    const ws=S.ws=new WebSocket(`ws://${location.hostname}:${location.port}/rtdb`);
    ws.onopen=()=>{S.connected=true;for(const [path] of S.subs)S.send({t:'listen',path});for(const [,c] of S.calls)S.send(c.msg);for(const w of S.pending)S.send(w.msg);S.fireInfo()};
    ws.onclose=()=>{const was=S.connected;S.connected=false;S.ws=null;if(was)S.fireInfo();if(S.wantOnline)setTimeout(S.open,300)};
    ws.onmessage=e=>{const m=JSON.parse(e.data);
      if(m.t==='cancel'){const s=S.subs.get(m.path);if(s)for(const l of [...s.cbs])l.red?.(Object.assign(new Error('permission_denied at /'+m.path+': Client doesn\'t have permission to access the desired data.'),{code:'PERMISSION_DENIED'}))}
      else if(m.t==='value'){const s=S.subs.get(m.path);if(s){s.server=m.value;s.loaded=true;S.flush()}}
      else if(m.t==='ack'){const i=S.pending.findIndex(w=>w.msg.id===m.id);if(i>=0){const w=S.pending[i];S.pending.splice(i,1);w.res();S.flush()}else{const c=S.calls.get(m.id);if(c){S.calls.delete(m.id);c.res(m.value)}}}
      else if(m.t==='nack'){const i=S.pending.findIndex(w=>w.msg.id===m.id);const er=Object.assign(new Error('PERMISSION_DENIED'),{code:'PERMISSION_DENIED'});if(i>=0){const w=S.pending[i];S.pending.splice(i,1);w.rej(er);S.flush()}else{const c=S.calls.get(m.id);if(c){S.calls.delete(m.id);c.rej(er)}}}
    };
  };
  S.fireInfo=()=>{for(const l of [...S.info])if(l.kind==='connected')l.cb(S.connected)};
  // deneme düğmeleri
  S.drop=ms=>{S.wantOnline=false;S.ws?.close();if(ms>=0)setTimeout(()=>{S.wantOnline=true;S.open()},ms)};
  S.online=()=>{S.wantOnline=true;S.open()};
  S.now=()=>Date.now()+S.offset;
  S.resolveSv=v=>{if(v==null||typeof v!=='object')return v;if(v['.sv']==='timestamp')return S.now();if(v['.sv']?.increment!=null)return v;const o=Array.isArray(v)?[]:{};for(const k in v)o[k]=S.resolveSv(v[k]);return o};
  // görünür değer: en özel yüklü dinleyici + bekleyen yazmalar
  S.base=ps=>{let best=null;for(const [path,s] of S.subs){const pp=parts(path);if(s.loaded&&isPrefix(pp,ps)&&(!best||pp.length>best.pp.length))best={pp,s}}return best?{known:true,v:clone(getAt(best.s.server,ps.slice(best.pp.length)))}:{known:false,v:null}};
  S.view=ps=>{const b=S.base(ps);let v=b.v,known=b.known;for(const w of S.pending){if(w.hidden)continue;for(const [wp,wv] of w.writes){const q=parts(wp);if(isPrefix(q,ps)){v=norm(getAt(S.resolveSv(wv),ps.slice(q.length)));known=true}else if(isPrefix(ps,q))v=setAt(v,q.slice(ps.length),S.resolveSv(wv))}}return{known,v}};
  S.flush=()=>{for(const [path,s] of [...S.subs]){const r=S.view(parts(path));if(!s.loaded&&!r.known)continue;for(const l of [...s.cbs]){if(!s.cbs.has(l))continue;l.see(r.v)}}};
  S.listen=(path,l)=>{let s=S.subs.get(path);if(!s){s={cbs:new Set(),server:null,loaded:false};const cov=S.base(parts(path));if(cov.known){s.server=cov.v;s.loaded=true}S.subs.set(path,s);S.stats.listens++;S.send({t:'listen',path})}s.cbs.add(l);if(s.loaded||S.view(parts(path)).known)queueMicrotask(()=>{if(s.cbs.has(l))l.see(S.view(parts(path)).v)});return()=>{if(!s.cbs.delete(l))return;if(!s.cbs.size&&S.subs.get(path)===s){S.subs.delete(path);S.stats.unlistens++;S.send({t:'unlisten',path})}}};
  S.write=(t,path,writes,hidden)=>new Promise((res,rej)=>{const w={msg:{t,id:S.seq++,path,writes},writes,hidden,res,rej};S.pending.push(w);S.stats.sets++;S.send(w.msg);if(!hidden)S.flush()});
  S.call=msg=>new Promise((res,rej)=>{msg.id=S.seq++;S.calls.set(msg.id,{msg,res,rej});S.send(msg)});
  S.open();
}
class Ref{constructor(path,q=null){this._path=parts(path).join('/');this._q=q}get key(){const p=parts(this._path);return p.length?p[p.length-1]:null}get ref(){return new Ref(this._path)}get parent(){const p=parts(this._path);return p.length?new Ref(p.slice(0,-1).join('/')):null}toString(){return 'fake://'+this._path}}
class Snap{constructor(ref,v,order){this.ref=ref;this._v=v;this._order=order}get key(){return this.ref.key}val(){return asJs(clone(this._v))}exists(){return this._v!=null}child(p){return new Snap(new Ref(this.ref._path+'/'+p),getAt(this._v,parts(p)))}hasChild(p){return getAt(this._v,parts(p))!=null}hasChildren(){return this._v&&typeof this._v==='object'}get size(){return this._v&&typeof this._v==='object'?Object.keys(this._v).length:0}forEach(cb){const ks=this._order||(this._v&&typeof this._v==='object'?Object.keys(this._v).sort():[]);for(const k of ks)if(cb(this.child(k))===true)return true;return false}toJSON(){return this.val()}}
const rank=v=>v==null?0:v===false?1:v===true?2:typeof v==='number'?3:typeof v==='string'?4:5;
const cmp=(a,b)=>rank(a)-rank(b)||(a<b?-1:a>b?1:0);
function applyQ(v,q){if(!q||!v||typeof v!=='object')return[v,null];const key=k=>q.order==='key'?k:q.order==='child'?getAt(v[k],parts(q.child)):v[k];let ks=Object.keys(v).sort((a,b)=>cmp(key(a),key(b))||(a<b?-1:1));
  if('start' in q)ks=ks.filter(k=>cmp(key(k),q.start)>=0);if('end' in q)ks=ks.filter(k=>cmp(key(k),q.end)<=0);if('eq' in q)ks=ks.filter(k=>cmp(key(k),q.eq)===0);
  if(q.last)ks=ks.slice(-q.last);if(q.first)ks=ks.slice(0,q.first);const o={};for(const k of ks)o[k]=v[k];return[ks.length?o:null,ks]}
const mk=(r,v)=>{const [x,o]=applyQ(v,r._q);return new Snap(new Ref(r._path),x,o)};
export function getDatabase(){return{app:[...globalThis.__fbApps.values()][0]}}
export function ref(db,path=''){return path instanceof Ref?path:new Ref(path)}
export function child(r,p){return new Ref(r._path+'/'+p)}
export function query(r,...c){const q={...(r._q||{order:'priority'})};for(const f of c)f(q);return new Ref(r._path,q)}
export const orderByChild=c=>q=>{q.order='child';q.child=c},orderByKey=()=>q=>{q.order='key'},orderByValue=()=>q=>{q.order='value'},limitToLast=n=>q=>{q.last=n},limitToFirst=n=>q=>{q.first=n},startAt=v=>q=>{q.start=v},endAt=v=>q=>{q.end=v},equalTo=v=>q=>{q.eq=v};
export async function get(r){S.stats.gets++;(S.stats.getPaths||(S.stats.getPaths={}))[r._path]=(S.stats.getPaths[r._path]||0)+1;if(!S.connected&&S.view(parts(r._path)).known)return mk(r,S.view(parts(r._path)).v);const v=await S.call({t:'get',path:r._path});return mk(r,v)}
export function onValue(r,cb,err,opts){const o=typeof err==='object'?err:opts;
  if(r._path==='.info/connected'){const l={kind:'connected',cb:v=>cb(new Snap(r,v))};S.info.add(l);queueMicrotask(()=>S.info.has(l)&&l.cb(S.connected));return()=>S.info.delete(l)}
  if(r._path==='.info/serverTimeOffset'){queueMicrotask(()=>cb(new Snap(r,S.offset)));return()=>{}}
  let last,first=true,off;const l={red:typeof err==='function'?err:null,see:v=>{const sn=mk(r,v);if(!first&&same(sn._v,last))return;first=false;last=clone(sn._v);if(o?.onlyOnce)off?.();try{cb(sn)}catch(e){console.error('onValue cb',r._path,e);setTimeout(()=>{throw e})}}};off=S.listen(r._path,l);return off}
export function onChildAdded(r,cb){const seen=new Set();const l={see:v=>{const [x,ks]=applyQ(v,r._q||{order:'key'});for(const k of [...seen])if(!x||x[k]==null)seen.delete(k);for(const k of ks||[]){if(seen.has(k))continue;seen.add(k);try{cb(new Snap(new Ref(r._path+'/'+k),x[k]))}catch(e){console.error('childAdded',e)}}}};return S.listen(r._path,l)}
export function onChildRemoved(r,cb){let prev={};const l={see:v=>{const cur=v||{};for(const k in prev)if(cur[k]==null)cb(new Snap(new Ref(r._path+'/'+k),prev[k]));prev=clone(cur)||{}}};return S.listen(r._path,l)}
export function onChildChanged(r,cb){let prev=null;const l={see:v=>{const cur=v||{};if(prev)for(const k in cur)if(prev[k]!=null&&!same(prev[k],cur[k]))cb(new Snap(new Ref(r._path+'/'+k),cur[k]));prev=clone(cur)||{}}};return S.listen(r._path,l)}
export function off(){}
const chk=v=>{const s=JSON.stringify(v,(k,x)=>{if(x===undefined)throw new Error('set failed: value argument contains undefined in property '+k);return x});return v};
export async function set(r,v){chk(v);await S.write('write',r._path,[[r._path,v]])}
export async function update(r,vals){chk(vals);await S.write('write',r._path,Object.entries(vals).map(([k,v])=>[(r._path?r._path+'/':'')+parts(k).join('/'),v]))}
export async function remove(r){await S.write('write',r._path,[[r._path,null]])}
let lastPush=0,cnt=0;
export function push(r,v){const t=Math.max(Date.now(),lastPush);cnt=t===lastPush?cnt+1:0;lastPush=t;const key='-'+t.toString(36).padStart(9,'0')+cnt.toString(36).padStart(4,'0')+Math.random().toString(36).slice(2,8);const n=new Ref(r._path+'/'+key);const p=v===undefined?Promise.resolve(n):set(n,v).then(()=>n);n.then=p.then.bind(p);n.catch=p.catch.bind(p);const plain=new Ref(n._path);const out=Object.create(plain);Object.defineProperty(out,'then',{value:(a,b)=>p.then(()=>plain).then(a,b)});Object.defineProperty(out,'catch',{value:b=>p.catch(b)});return out}
export const serverTimestamp=()=>({'.sv':'timestamp'}),increment=n=>({'.sv':{increment:n}});
export async function runTransaction(r,fn,opts={}){
  S.stats.tx++;const l={see(){}};const un=S.listen(r._path,l);const ps=parts(r._path);
  try{let cur=S.view(ps).v; // SDK: önbellekteki değer, yoksa null
    for(let i=0;i<25;i++){
      const inp=clone(cur);const out=fn(asJs(inp));
      if(out===undefined)return{committed:false,snapshot:new Snap(new Ref(r._path),cur),_runs:i+1};
      chk(out);
      const a=await S.call({t:'cas',path:r._path,old:cur,val:out});
      if(a.ok)return{committed:true,snapshot:new Snap(new Ref(r._path),a.value),_runs:i+1};
      cur=a.value;
    }
    throw new Error('maxretry');
  }finally{un()}
}
export function onDisconnect(r){const go=(op,writes)=>S.call({t:'ondis',op,path:r._path,writes});return{set:v=>go('add',[[r._path,v]]),update:v=>go('add',Object.entries(v).map(([k,x])=>[r._path+'/'+parts(k).join('/'),x])),remove:()=>go('add',[[r._path,null]]),cancel:()=>go('cancel',[])}}
export function goOffline(){S.drop(-1)}export function goOnline(){S.online()}
export function connectDatabaseEmulator(){}
