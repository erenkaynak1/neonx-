import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { KONULAR } from '../side-games/acik-artirma/konular.mjs';
const out=resolve('artifacts/auction-visual');await mkdir(out,{recursive:true});
const roots={before:resolve(process.argv[2]),after:resolve('.')};
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.mp3':'audio/mpeg'};
const server=createServer(async(req,res)=>{try{const [_,v,...parts]=decodeURIComponent(new URL(req.url,'http://localhost').pathname).split('/');const root=roots[v],p=resolve(root,...parts);if(!p.startsWith(root+sep))throw Error('path');const data=await readFile(p);res.writeHead(200,{'content-type':mime[extname(p)]||'application/octet-stream','cache-control':'no-store'});res.end(data);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const fixture=`
window.__aa = {
 setup(mode,name,filled=false){
  stopTimer();NET.role=mode==='local'?'off':mode;NET.me=mode==='guest'?1:0;
  const items=[name,'2023-24 Galatasaray','Pepe','Kaká','Hakan Çalhanoğlu','Paris Saint-Germain 2024-25','Emre Belözoğlu','Galatasaray 2001-02','Cristiano Ronaldo','Arda Güler'].map((ad,i)=>({id:'qa-'+i,ad,kunye:'Teknik direktör · Lig şampiyonu'}));
  S=yeniOyun({konu:{id:'qa',baslik:'TARİHİN EN İYİ FUTBOLCULARI',yon:'iyi',maddeler:items},maddeler:items,adlar:['Eren','Mert'],rnd:()=>.1});
  if(filled){S.oyuncular[0].secimler=items.slice(1,5).map(m=>({...m,fiyat:2}));S.oyuncular[1].secimler=items.slice(5,9).map(m=>({...m,fiyat:2}));S.oyuncular.forEach(p=>p.para=12);}
  setSkin(false);busy=false;oyunEkrani();kartiCiz({i:0,madde:items[0],acan:0});sirayiBaslat();
 },
 async move(h){await uygula(h,false);stopTimer();},
 urgent(){sirayiBaslat();timer.end=performance.now()+2500;},
 freeze(){stopTimer();},
 lot(ad,kunye){kartiCiz({i:0,madde:{ad,kunye},acan:0});},
 slot(ad){const e=app.querySelector('.aa-slot.full b');e.textContent=ad;e.title=ad;if(typeof slotSigdir==='function')slotSigdir(e.parentElement);}
};`;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const rows=[],audit=[],errors=[],sizes=[{width:390,height:844},{width:360,height:640},{width:768,height:1024}];
const metrics=()=>{const box=e=>{const c=getComputedStyle(e),r=e.getBoundingClientRect();return {text:e.textContent.trim(),font:parseFloat(c.fontSize),lineHeight:parseFloat(c.lineHeight),width:e.clientWidth,height:e.clientHeight,scrollWidth:e.scrollWidth,scrollHeight:e.scrollHeight,clipped:e.classList.contains('aa-fit-clipped'),breakWord:e.classList.contains('aa-break-word'),top:r.top,bottom:r.bottom,color:c.color};};const g=document.querySelector('.aa-game'),a=document.querySelector('#aaActions'),f=document.querySelector('#nx-arcade-footer'),card=document.querySelector('.aa-card');return {name:box(card.querySelector('h2')),subtitle:box(card.querySelector('p')),card:box(card),active:document.querySelector('.aa-who.turn')?.id,turn:g.dataset.sira??null,turnText:document.querySelector('#aaTurn').textContent,ring:getComputedStyle(document.querySelector('#aaRing')).stroke,bar:getComputedStyle(a).borderTopColor,button:getComputedStyle(a.querySelector('.raise')).borderTopColor,bid:box(document.querySelector('#aaBidNum')),bidWho:box(document.querySelector('#aaBidWho')),bidLabel:document.querySelector('#aaBidLabel')?.textContent,slots:[...document.querySelectorAll('.aa-slot.full b')].map(box),headers:[...document.querySelectorAll('.aa-who .aa-player-name')].map(box),disabled:[...a.querySelectorAll('button')].every(b=>b.disabled),footerTop:f?.getBoundingClientRect().top??innerHeight,actionsBottom:a.getBoundingClientRect().bottom,overflowX:document.documentElement.scrollWidth>innerWidth+1,overflowY:document.documentElement.scrollHeight>innerHeight+1};};
async function snap(page,v,size,mode,state){const file=v+'-'+size.width+'x'+size.height+'-'+mode+'-'+state+'.png';await page.screenshot({path:resolve(out,file)});const m=await page.evaluate(metrics);rows.push({v,size,mode,state,file,...m});if(v!=='after')return;const fail=s=>errors.push(file+': '+s);
if(m.overflowX||m.overflowY||m.actionsBottom>m.footerTop+2)fail('viewport overflow / footer overlap');
if(m.name.scrollWidth>m.name.width+1||m.name.clipped||m.name.height>Math.ceil(m.name.lineHeight*2)+1)fail('lot overflow');
if(m.subtitle.font<11)fail('subtitle below 11px');
if(m.slots.some(s=>s.font<10||s.scrollWidth>s.width+1||s.clipped))fail('slot overflow / clipping');
if(state==='opening'&&size.width===390&&m.name.font<28)fail('Emre below 28px');
if(state==='opening'&&size.width===360&&m.name.font<22)fail('Galatasaray below 22px');
if(['opening','bid','urgent'].includes(state)){const i=state==='opening'?0:1,cyan='rgb(58, 214, 255)',orange='rgb(255, 154, 60)',color=i?orange:cyan;if(m.turn!==String(i)||m.active!=='aaWho'+i||m.bar!==color)fail('turn mismatch');if(state!=='urgent'&&m.ring!==color)fail('ring mismatch');if(state==='urgent'&&m.ring!=='rgb(255, 107, 125)')fail('urgent ring mismatch');if(state!=='opening'&&(m.bid.color!==cyan||m.bidWho.color!==cyan||m.bidLabel!=='SON TEKLİF'))fail('last bid mismatch');if(mode!=='local'&&m.disabled!==(mode==='host'?i!==0:i!==1))fail('online buttons mismatch');}}
try{for(const v of ['before','after'])for(const size of sizes)for(const mode of ['local','host','guest']){
 const ctx=await browser.newContext({viewport:size,deviceScaleFactor:1}),page=await ctx.newPage();
 await page.route('**/*',async route=>{const url=route.request().url();if(!url.startsWith(origin+'/'))return route.abort();if(/\/aa-ui\.mjs(?:\?|$)/.test(url)){const s=await readFile(resolve(roots[v],'side-games/acik-artirma/aa-ui.mjs'),'utf8'),start="if (AUTO) { if (AUTO.role === 'host') hostOnline(); else guestOnline(); } else menu();";if(!s.includes(start))throw Error('fixture anchor');return route.fulfill({contentType:'text/javascript',body:s.replace(start,fixture)});}if(/firebase-peer-shim|\/social\/.*\.js|sidegame-loader-v1\.js/.test(url))return route.fulfill({contentType:'text/javascript',body:''});return route.continue();});
 await page.goto(origin+'/'+v+'/side-games/acik-artirma/index.html');await page.waitForFunction(()=>!!window.__aa);
 const name=size.width===360?'2023-24 Galatasaray':'Emre Belözoğlu';
 await page.evaluate(({mode,name})=>window.__aa.setup(mode,name),{mode,name});await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(850);await snap(page,v,size,mode,'opening');
 await page.evaluate(()=>window.__aa.move('1'));await page.waitForTimeout(400);await snap(page,v,size,mode,'bid');
 await page.evaluate(()=>window.__aa.urgent());await page.waitForFunction(()=>document.querySelector('.aa-bid.hurry'));await page.waitForTimeout(320);await page.evaluate(()=>window.__aa.freeze());await snap(page,v,size,mode,'urgent');
 const sale=page.evaluate(()=>window.__aa.move('pas'));await page.waitForSelector('.aa-card.sold');await snap(page,v,size,mode,'sale');await sale;
 await page.evaluate(({mode,name})=>window.__aa.setup(mode,name,true),{mode,name});await page.waitForTimeout(850);await snap(page,v,size,mode,'filled');await page.evaluate(()=>window.__aa.freeze());
 if(v==='after'&&mode==='local'){const a=await page.evaluate(items=>{const failures=[],sizes=[];for(const m of items){window.__aa.lot(m.ad,m.kunye);window.__aa.slot(m.ad);const info=e=>({font:parseFloat(getComputedStyle(e).fontSize),overflow:e.scrollWidth>e.clientWidth+1,clipped:e.classList.contains('aa-fit-clipped'),breakWord:e.classList.contains('aa-break-word')});const t=info(document.querySelector('.aa-card h2')),s=info(document.querySelector('.aa-slot.full b'));sizes.push([t.font,s.font]);if(t.overflow||s.overflow||t.clipped||s.clipped)failures.push({ad:m.ad,title:t,slot:s});}return {count:items.length,failures,minTitle:Math.min(...sizes.map(x=>x[0])),minSlot:Math.min(...sizes.map(x=>x[1]))};},KONULAR.flatMap(k=>k.maddeler));audit.push({size,...a});for(const f of a.failures)errors.push(size.width+' exhaustive '+f.ad+' '+JSON.stringify(f));}
 await ctx.close();
}}catch(e){errors.push(String(e.stack||e));}finally{await browser.close();server.close();await writeFile(resolve(out,'measurements.json'),JSON.stringify({rows,audit,errors},null,2));const table=['| Viewport | Name | Before px | After px | Filled slots min before → after |','|---|---|---:|---:|---:|'];for(const size of sizes){const find=(v,state)=>rows.find(r=>r.v===v&&r.mode==='local'&&r.size.width===size.width&&r.state===state),b=find('before','opening'),a=find('after','opening'),bf=find('before','filled'),af=find('after','filled');if(b&&a&&bf&&af)table.push('| '+size.width+'×'+size.height+' | '+a.name.text+' | '+b.name.font+' | '+a.name.font+' | '+Math.min(...bf.slots.map(s=>s.font))+' → '+Math.min(...af.slots.map(s=>s.font))+' |');}const md=['# Auction visual verification','',...table,'','Screenshots: '+rows.length+' (actual page with deterministic local/host/guest UI fixtures; no live Firebase).','Bank checks: '+audit.map(a=>a.size.width+'px: '+a.count+' names, '+a.failures.length+' failures').join('; '),'','Violations: '+errors.length,...errors.slice(0,25).map(x=>'- '+x)].join('\n');await writeFile(resolve(out,'summary.md'),md);console.log(md);}
if(errors.length)process.exitCode=1;
