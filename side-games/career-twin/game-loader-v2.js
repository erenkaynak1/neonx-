'use strict';
(async()=>{
  // the same cache rules as for this file: a fresh game.js under a cached loader no longer fits the patches below
  const res=await fetch('./game.js?v=20261231-online');
  if(!res.ok) throw new Error('Career Twin core could not load');
  let src=await res.text();
  if(!src.includes('configureMetrics')||!src.includes('data/players.json')){
    throw new Error('Career Twin player pool build is missing');
  }

  // Keep the canonical game source compact while applying the search hot-path
  // optimization before evaluation. Every boundary is asserted so a future
  // source change fails loudly instead of silently applying a stale patch.
  const replaceBlock=(label,start,end,replacement)=>{
    const from=src.indexOf(start),to=from<0?-1:src.indexOf(end,from+start.length);
    if(from<0||to<0) throw new Error('Career Twin performance patch mismatch: '+label);
    src=src.slice(0,from)+replacement+'\n'+src.slice(to);
  };

  replaceBlock(
    'room-create',
    "  async function createRoom(name,forcedCode=''){",
    "  function tryHost(attempt,forcedCode=''){",
    `  async function createRoom(name,forcedCode=''){if(!name){S.error='Önce adını yaz.';render();return}cleanup();S.name=name;S.role='host';S.screen='lobby';S.error='';render();try{await loadPeer();await tryHost(0,forcedCode);const mine=peer;setTimeout(()=>{if(peer===mine&&S.screen==='lobby'&&!hostGame&&!S.error){S.error='Rakibin maça bağlanamadı. Yeniden eşleşebilirsin.';render()}},60000)}catch(e){console.error('Career Twin room create failed',e);const code=String(e?.code||'').toLowerCase(),detail=String(e?.message||'').trim(),low=detail.toLowerCase();if(code.includes('permission')||low.includes('permission'))S.error='Oda kurulamadı · Firebase erişimi reddetti.';else if(code.includes('network')||low.includes('network'))S.error='Oda kurulamadı · Ağ bağlantısı kurulamadı.';else if(low.includes('room-code-in-use'))S.error='Oda kodu kullanımda · Partiyi yeniden başlat.';else S.error='Oda kurulamadı · '+(detail||code||'Bilinmeyen bağlantı hatası.').slice(0,96);render()}}`
  );

  replaceBlock(
    'picker',
    '  function picker(v,target){',
    '  function renderPass(v){',
    `  function picker(v,target){if(S.localPass)return renderPass(v);if(v.ownPick||S.pending){const waiting=E('div','statusBox pickWaiting',S.pending?'Seçimin kaydediliyor…':'Seçimin kilitlendi. Rakibin seçimi bekleniyor.');waiting.setAttribute('role','status');app.appendChild(waiting);return}const c=E('section','card pickerCard'),h=E('div','searchHead','<b>FUTBOLCU ARA</b><span>SEÇİM KİLİTLENİR</span>'),i=E('input','field');i.placeholder='Oyuncu ismi yaz…';i.autocomplete='off';i.spellcheck=false;i.value=S.search;i.setAttribute('aria-label','Futbolcu ara');const r=E('div','results');r.setAttribute('aria-live','polite');let searchTimer=null;i.oninput=()=>{S.search=i.value;c.classList.toggle('has-query',!!i.value.trim());clearTimeout(searchTimer);searchTimer=setTimeout(()=>{searchTimer=null;fillResults(r,v,target)},45)};c.classList.toggle('has-query',!!i.value.trim());c.append(h,i,r);fillResults(r,v,target);app.appendChild(c)}`
  );

  replaceBlock(
    'fillResults',
    '  function fillResults(box,v,target){',
    '  function reveal(v,target,m){',
    `  function fillResults(box,v,target){const q=normName(S.search.trim());box.innerHTML='';if(!q){box.appendChild(E('div','statusBox','Oyuncu ismi yazdığında eşleşen futbolcular burada görünecek.'));return}const used=new Set(v.used||[]),m=metricFor(v);if(!m)return;const metricIndex=GAME_METRICS.findIndex(x=>x.key===m.key),metricBit=metricIndex<0?0:(1<<metricIndex);if(!metricBit)return;const list=window.NeonSearch.find(SEARCH_PLAYERS.filter(p=>p.id!==target.id&&!used.has(p.id)&&(p._ctMetricMask&metricBit)),q,{name:p=>p._ctSearchName,score:p=>p._ctRecognition,limit:14});if(!list.length){box.appendChild(E('div','statusBox','Bu parametre için verisi olan eşleşen oyuncu bulunamadı.'));return}const frag=document.createDocumentFragment();list.forEach(p=>{const b=E('button','playerBtn');b.type='button';b.innerHTML='<b>'+esc(p.name)+'</b><span class="chooseCopy">SEÇ</span>';b.setAttribute('aria-label',p.name+' oyuncusunu seç');b.onclick=()=>submit(p.id);frag.appendChild(b)});box.appendChild(frag)}`
  );

  replaceBlock(
    'init',
    '  async function init(){',
    "  window.addEventListener('beforeunload',cleanup);",
    `  async function init(){injectCss();const auto=new URLSearchParams(location.search).get('nxAuto')==='1';if(!auto)S.screen='menu';render();try{let master;
    const ready=p=>{p._ctSearchName=normName(p.name);p._ctRecognition=Number(p.recognition_score)||0;p._ctBits=metricBits(p)};
    try { master=await window.loadPlayerRows('./data/players.slim.json',{each:ready}); }
    catch (error) {
      const response=await fetch('./data/players.json',{cache:'no-cache'});
      if(!response.ok)throw error;
      master=await response.json();
      if(window.NXCareer)await window.NXCareer.enrich(master,'twin');
    }
    // Her iki veri biçimi için aynı ek kayıtlar. Ana havuz her zaman öncelikli.
    try {
      const response=await fetch('./data/career-additions.json?v=20261228-1',{cache:'no-cache'});
      if(!response.ok)throw new Error('Ek havuz erişilemiyor');
      const additions=await response.json();
      for(const player of master){
        const extra=additions[player.id];
        if(!extra || !player.birth_date || extra.birth_date!==player.birth_date)continue;
        for(const key of ['height_cm','weight_kg','club_all_goals','club_all_yellow_cards','club_all_red_cards']){
          const value=extra[key];
          if(player[key]!=null || !Number.isSafeInteger(value) || value<0)continue;
          if(key==='height_cm' && (value<130 || value>230))continue;
          if(key==='weight_kg' && (value<35 || value>160))continue;
          player[key]=value;player._ctBits=undefined;
        }
      }
    } catch(error){console.warn('Ana oyuncu havuzuyla devam ediliyor',error)}
    const all=new Map();master.forEach(p=>{if(p&&p.id&&p.name)all.set(Number(p.id),p)});PLAYERS=[...all.values()];BY_ID=all;for(const p of PLAYERS)if(p._ctBits===undefined)ready(p);
    const configured=configureMetrics(PLAYERS,PLAYERS.map(p=>p._ctBits));GAME_METRICS=configured.metrics;TARGET_PLAYERS=configured.targets;
    const order=GAME_METRICS.map(m=>METRICS.indexOf(m));
    for(const p of PLAYERS)p._ctMetricMask=order.reduce((mask,bit,idx)=>p._ctBits>>bit&1?mask|(1<<idx):mask,0);
    SEARCH_PLAYERS=PLAYERS.slice();SEARCH_PLAYERS.sort((a,b)=>b._ctRecognition-a._ctRecognition);if(GAME_METRICS.length<5||TARGET_PLAYERS.length<20||SEARCH_PLAYERS.length<100)throw new Error('empty');LOADED=true;if(STARTING&&S.screen==='menu')startLocal();else if(auto){S.screen='menu';render()}const q=new URLSearchParams(location.search);if(q.get('nxAuto')==='1'){const name=String(q.get('nxName')||'NEON Oyuncu').slice(0,24),code=String(q.get('nxCode')||'');if(q.get('nxRole')==='host')await createRoom(name,code);else{S.screen='lobby';S.name=name;S.code=code;render();S.autoJoin=true;for(let attempt=0;attempt<9&&S.screen!=='game';attempt++){S.error='';await joinRoom(code,name);for(let i=0;i<26&&S.screen!=='game';i++)await new Promise(r=>setTimeout(r,250));if(S.screen!=='game'&&attempt<8){S.error='';render()}}if(S.screen!=='game'){S.autoJoin=false;S.error='Rakibe bağlanılamadı. Menüden tekrar rakip ara.';render()}}}}catch(e){console.error(e);app.innerHTML='';top();brand('Oyuncu verileri yüklenemedi');app.appendChild(E('div','card center','<div class="error">Oyuncu havuzu açılamadı. Biraz sonra tekrar dene.</div>'))}}`
  );

  new Function(src);
  (0,eval)(src+'\n//# sourceURL=career-twin/game-transfermarkt-master-search-perf-v1.js');
})().catch(err=>{
  console.error(err);
  const app=document.getElementById('app');
  if(app)app.innerHTML='<div class="card center"><div class="error">Oyun kodu yüklenemedi. Sayfayı yenile.</div></div>';
});
