// sahte firebase-app (yalnızca yerel deneme)
const apps=globalThis.__fbApps||(globalThis.__fbApps=new Map());
export function initializeApp(options,name='[DEFAULT]'){const n=typeof name==='object'?(name?.name||'[DEFAULT]'):name;if(apps.has(n))return apps.get(n);const a={name:n,options};apps.set(n,a);return a}
export function getApps(){return [...apps.values()]}
export function getApp(name='[DEFAULT]'){const a=apps.get(name);if(!a)throw Object.assign(new Error('no-app'),{code:'app/no-app'});return a}
export function deleteApp(a){apps.delete(a.name);return Promise.resolve()}
