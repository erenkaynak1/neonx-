// Stub the Capacitor boundary. No traffic to ad networks.
const fs = require('node:fs');
async function test(src) {
 const config = JSON.parse(fs.readFileSync('neon-ads-v1.json','utf8'));
 const handlers={}, memory=new Map(), calls=[];
 const localStorage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
 let earned=false, panel, active, exits=0;
 const window={Capacitor:{getPlatform:()=> 'android',nativePromise:async (name,method,args)=>{calls.push({method,args}); if(method==='policy')return config;return {ok:!args.reward||earned}}},addEventListener:(k,v)=>handlers[k]=v};
 window.top=window;
 const document={addEventListener:window.addEventListener,querySelector:s=>s===active?panel:null,createElement:()=>({style:{},setAttribute(){},remove(){}}),body:{append(){}}};
 const location={pathname:'/side-games/football-xox/index.html'};
 const boot=new Function('window','document','location','localStorage','setInterval','setTimeout',src);
 boot(window,document,location,localStorage,()=>{},()=>{});
 const assert=(test,msg)=>{if(!test)throw Error(msg)};
 handlers.DOMContentLoaded();await Promise.resolve();await Promise.resolve();
 const click=async(game,screen,button)=>{
   panel={isConnected:true};active=screen;
   const target={matches:s=>s.split(',').includes(button),click:()=>exits++,isConnected:true};
   handlers.pointerup({isTrusted:true});handlers.pointerup({isTrusted:true});
   await handlers.click({isTrusted:true,detail:1,target:{closest:()=>target},stopImmediatePropagation(){},preventDefault(){}});
 };
 const cases=[['draft','#son:not([hidden])','#son .son-tuslar button'],['xox','.matchResult','.matchResult .newBoardBtn'],['higher','.hl-over','#hlAgain'],['auction','.aa-result[data-final]','#aaNew'],['fethet','.fx-end','#fxAgain'],['imposter','[data-imposter-end]','[data-imposter-end]'],['career','.ctv-final','.ctv-final ~ button.btn'],['wordle','#result.show','#againBtn'],['en11','.finalPanel','#rematch'],['reverse','#result-panel:not([hidden])','#next-turn']];
 for(const row of cases){
  const start=exits;
  for(let j=1;j<=config.every[row[0]];j++){await click(...row);assert(exits===start+Number(j===config.every[row[0]]),row[0]+' exit '+j);}
 }
 assert(!await window.NXAds.reward({isTrusted:true}),'cancel');
 earned=true;assert(await window.NXAds.reward({isTrusted:true}),'earn');
 assert(!await window.NXAds.reward({isTrusted:false}),'synthetic click');
 await click('xox','.matchResult','.reviewToggle');assert(exits===10,'review');
 config.enabled=false;memory.clear();handlers.DOMContentLoaded();await Promise.resolve();await Promise.resolve();await Promise.resolve();
 assert(!window.NXAds.rewards,'remote off');await click(...cases[0]);assert(exits===10,'off');
 const web={Capacitor:{getPlatform:()=> 'web'}};boot(web,{},location,localStorage);assert(!web.NXAds,'web');
 return '10 frequencies, reward/cancel, click, review, remote off, web: OK';
}
test(fs.readFileSync('neon-android-ads.js','utf8')).then(console.log).catch(e => { console.error(e); process.exitCode=1; });
