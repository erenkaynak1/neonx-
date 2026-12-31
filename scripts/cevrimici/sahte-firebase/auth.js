// sahte firebase-auth: oturum localStorage.__fakeAuth içinde; geri yükleme gecikmesi localStorage.__authDelay
const read=()=>{try{return JSON.parse(localStorage.getItem('__fakeAuth')||'null')}catch{return null}};
const write=u=>{if(u)localStorage.setItem('__fakeAuth',JSON.stringify(u));else localStorage.removeItem('__fakeAuth')};
const wrap=u=>u?{...u,providerData:u.isAnonymous?[]:[{providerId:'google.com'}],getIdToken:async()=>'fake-token',reload:async()=>{}}:null;
const auths=globalThis.__fbAuths||(globalThis.__fbAuths=new WeakMap());
class Auth{
  constructor(app){this.app=app;this.currentUser=null;this._obs=new Set();this._ready=new Promise(r=>{const d=Number(localStorage.getItem('__authDelay')||20);setTimeout(()=>{this.currentUser=wrap(read());this._init=true;r();this._fire()},d)})}
  _fire(){for(const f of [...this._obs])try{f(this.currentUser)}catch(e){console.error('auth obs',e)}}
  async authStateReady(){await this._ready}
}
export function getAuth(app){const a=app||[...globalThis.__fbApps.values()][0];if(!auths.has(a))auths.set(a,new Auth(a));return auths.get(a)}
export const initializeAuth=getAuth;
export function onAuthStateChanged(auth,next){const f=typeof next==='function'?next:next.next;auth._obs.add(f);if(auth._init)setTimeout(()=>auth._obs.has(f)&&f(auth.currentUser),0);return()=>auth._obs.delete(f)}
export const onIdTokenChanged=onAuthStateChanged;
// gerçek SDK gibi: önce ilk yüklemeyi bekler, yalnızca ANONİM kullanıcı varsa onu geri verir, yoksa yeni hesap açar
export async function signInAnonymously(auth){await auth._ready;if(auth.currentUser?.isAnonymous)return{user:auth.currentUser};const u={uid:'anon-'+Math.random().toString(36).slice(2,10),isAnonymous:true,displayName:null,email:null};(globalThis.__authLog||(globalThis.__authLog=[])).push({at:Date.now(),onceki:auth.currentUser?.uid||null,yeni:u.uid});write(u);auth.currentUser=wrap(u);auth._fire();return{user:auth.currentUser}}
export async function signOut(auth){write(null);auth.currentUser=null;auth._fire()}
export class GoogleAuthProvider{static credentialFromError(){return null}static credential(){return{}}setCustomParameters(){return this}addScope(){return this}}
const google=async auth=>{await auth._ready;const u={uid:'g-'+Math.random().toString(36).slice(2,10),isAnonymous:false,displayName:'Google',email:'x@example.invalid'};write(u);auth.currentUser=wrap(u);auth._fire();return{user:auth.currentUser}};
export const signInWithPopup=google,signInWithCredential=google;
export async function linkWithPopup(user){return{user}}
export async function getRedirectResult(){return null}
export async function setPersistence(){}
export const inMemoryPersistence={},browserLocalPersistence={},indexedDBLocalPersistence={};
export async function deleteUser(){}
export async function reauthenticateWithPopup(u){return{user:u}}
export async function getIdToken(){return'fake-token'}
export async function updateProfile(){}
