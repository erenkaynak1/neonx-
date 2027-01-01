/* NEON XI Imposter design skin. Visual-only: keep the canonical room, turn, vote
   and paper-peel implementations intact. Install after all online game patches. */
(()=>{
  'use strict';
  if(typeof render!=='function'||typeof el!=='function'||typeof state==='undefined') return;
  const icons={
    shirt:'<path d="M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z"/><path d="M10 11h4m-2 0v5"/>',
    mask:'<path d="M2 7q5-2 10 1 5-3 10-1l-1 7q-1 6-9 1-8 5-9-1Z"/><path d="m6 11 3 1m9-1-3 1"/>',
    phone:'<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M10 5h4M11 18.5h2"/>',
    friends:'<circle cx="9" cy="8.5" r="3.1"/><path d="M3.5 20v-2c0-3.5 2.3-5.4 5.5-5.4s5.5 1.9 5.5 5.4v2M17 6a3 3 0 0 1 0 5.8m1.2 2c2 .6 3 2.2 3 4.6V20"/>',
    search:'<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.5h5m-2.5-2.5v5"/>',
    arrow:'<path d="m8 5 7 7-7 7M4 12h11"/>'
  };
  const glyph=(name)=>'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+icons[name]+'</svg>';
  const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  function mode(label,description,icon,action){
    const b=make('button','nx-imp-mode');b.type='button';b.setAttribute('aria-label',label+'. '+description);
    const inside=make('span','nx-imp-mode-inside');
    const pict=make('span','nx-imp-mode-icon');pict.innerHTML=glyph(icon);
    const words=make('span','nx-imp-mode-copy');
    words.append(make('strong','',label),make('small','',description));
    const arrow=make('span','nx-imp-mode-arrow');arrow.innerHTML=glyph('arrow');
    inside.append(pict,words,arrow);b.append(inside);b.addEventListener('click',action);return b;
  }
  function chooseOnline(choice){
    const bridge=window.NEON_ARCADE_UI;
    if(bridge&&typeof bridge.choose==='function'){bridge.choose('imposter',choice);return}
    state.screen='online-choice';render();
  }
  // The three user-visible actions use the existing state machine and social bridge.
  renderMenu=function(root){
    root.classList.add('nx-imp-menu');
    const logo=make('a','nx-imp-logo');logo.href='./index.html';logo.setAttribute('aria-label','Yan oyunlara dön');
    logo.innerHTML='<div class="nx-imp-logo-art"><img src="../assets/ui/logo-neon-xi.svg" alt="NEON XI"></div><span>YAN OYUNLAR</span>';
    root.append(logo);
    const title=make('div','title-wrap nx-imp-hero');
    title.append(make('div','crest','NEON XI · YAN OYUN'));
    const headline=make('h1','title');headline.innerHTML='FUTBOL <span>IMPOSTER</span>';
    title.append(headline,make('div','subtitle','Bir kişi futbolcuyu bilmiyor. İpuçlarını dinle, imposteri bul.'));
    root.append(title);
    const symbol=make('img','nx-imp-symbol');
    symbol.src='./assets/imposter-emblem-v2.svg';symbol.alt='';symbol.decoding='async';symbol.draggable=false;
    symbol.setAttribute('aria-hidden','true');root.append(symbol);
    root.append(make('span','imp-count-tag','3–12 OYUNCU'));
    const panel=make('section','nx-imp-menu-panel');
    panel.setAttribute('aria-label','Oyun modu seç');
    panel.append(make('h2','nx-imp-menu-heading','OYUN MODUNU SEÇ'));
    const grid=make('div','nx-imp-mode-grid');
    grid.append(
      mode('TEK TELEFON','Aynı cihazda sırayla oynayın','phone',()=>{state.screen='local-setup';render()}),
      mode('ARKADAŞLARINLA OYNA','Partine katıl, birlikte oyna','friends',()=>chooseOnline('friends')),
      mode('RAKİP ARA','Çevrimiçi bir gruba katıl','search',()=>chooseOnline('match'))
    );
    panel.append(grid);root.append(panel);
  };
  // Single-phone setup: the shared NEON XI settings sheet (.sgm-panel + .sgm-sheet, sidegame-skin-v2.css), not a
  // screen of its own. Same state and start function as before.
  renderLocalSetup=function(root){
    syncLocalNames();
    const L=state.local;
    root.classList.add('nx-imp-setup');
    const frame=make('div','sgm');
    frame.innerHTML='<a class="sgm-logo" href="./index.html" aria-label="Yan oyunlara dön"><img src="../assets/ui/logo-neon-xi.svg" alt="NEON XI"><span>YAN OYUNLAR</span></a>'+
      '<div class="sgm-hero"><h1>FUTBOL<br><span>IMPOSTER</span></h1><p>Bir kişi futbolcuyu bilmiyor. İpuçlarını dinle, imposteri bul.</p></div>'+
      '<img class="sgm-emblem" src="./assets/imposter-emblem-v2.svg" alt="" aria-hidden="true" decoding="async" draggable="false">';
    const panel=make('section','sgm-panel');panel.setAttribute('aria-label','Tek telefon');
    const head=make('h2','sgm-heading','TEK TELEFON');
    const back=make('button','sgm-back','← GERİ');back.type='button';back.onclick=()=>{state.screen='menu';render()};
    head.append(back);panel.append(head);
    const sheet=make('div','sgm-sheet');
    // player count
    const cf=make('div','sgm-field nx-imp-count');
    const cl=make('label','','OYUNCU SAYISI');cl.id='nxImpCountLbl';
    const row=make('div','nx-imp-stepper');row.setAttribute('role','group');row.setAttribute('aria-labelledby','nxImpCountLbl');
    const minus=make('button','','−');minus.type='button';minus.setAttribute('aria-label','Bir oyuncu azalt');minus.disabled=L.count<=3;
    const out=make('output','',String(L.count));out.setAttribute('aria-live','polite');
    const plus=make('button','','+');plus.type='button';plus.setAttribute('aria-label','Bir oyuncu ekle');plus.disabled=L.count>=12;
    minus.onclick=()=>{if(L.count>3){L.count--;syncLocalNames();render();}};
    plus.onclick=()=>{if(L.count<12){L.count++;syncLocalNames();render();}};
    row.append(minus,out,plus);cf.append(cl,row,make('small','','3 ile 12 kişi arası'));sheet.append(cf);
    // names (optional), two per row
    const nf=make('div','sgm-field nx-imp-names');
    nf.append(make('label','','İSİMLER (İSTEĞE BAĞLI)'));
    const grid=make('div','nx-imp-name-grid');
    L.names.forEach((n,i)=>{
      const w=make('label','nx-imp-name');
      w.append(make('b','',String(i+1)));
      const input=make('input');input.type='text';input.maxLength=14;input.autocomplete='off';input.placeholder='Oyuncu '+(i+1);input.value=n;
      input.setAttribute('aria-label',(i+1)+'. oyuncunun adı');
      input.oninput=(e)=>{L.names[i]=e.target.value};
      input.onkeydown=(e)=>{if(e.key==='Enter'){const nx=grid.querySelectorAll('input')[i+1];if(nx)nx.focus();else startLocalGame();}};
      w.append(input);grid.append(w);
    });
    nf.append(grid);sheet.append(nf);
    const go=make('button','sgm-btn primary','OYUNU BAŞLAT');go.type='button';go.onclick=()=>startLocalGame();
    sheet.append(go);
    sheet.append(make('p','sgm-note','Telefonu sırayla elden ele verin. Herkes kendi kartına gizlice baksın.'));
    panel.append(sheet);frame.append(panel);root.append(frame);
  };
  // The hint lives on the opaque cover. It never calls the game's drag handlers
  // or animates the real fold, even when the card is recreated by an online update.
  function addSwipeGuide(wrap){
    const front=wrap.querySelector('.top-paper-front');
    const art=make('div','imp-swipe');
    art.setAttribute('aria-hidden','true');
    art.innerHTML=`<svg viewBox="0 0 144 144" fill="none">
      <path d="M116 116 17 17" stroke="#02060a" stroke-width="5" stroke-linecap="round"/>
      <path d="M116 116 17 17" stroke="currentColor" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round"/>
      <path d="M12 34V12H34" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="116" cy="116" r="19" fill="#0b120c" stroke="currentColor" stroke-width="2"/>
      <circle cx="116" cy="116" r="7" fill="currentColor"/>
      <g class="imp-finger">
        <circle cx="116" cy="116" r="15" fill="currentColor" fill-opacity=".36"/>
        <path d="M112 130v-13a4 4 0 0 1 8 0v6a4 4 0 0 1 7 2 4 4 0 0 1 7 2q7-1 7 6v7l-5 10h-19l-14-17q-2-5 3-6z" fill="white" stroke="#0c151b" stroke-width="2" stroke-linejoin="round" transform="rotate(-22 116 116)"/>
      </g></svg>`;
    front.append(art);
    // The desktop peel intercepts pointerdown at the target. Observe its parent.
    wrap.addEventListener('pointerdown',e=>{
      if(e.target.closest('.peel-hit-zone')&&e.button===0)wrap.classList.add('imp-drag');
    },true);
  }
  function syncCard(wrap,opened){
    wrap.classList.remove('imp-drag');
    wrap.classList.toggle('imp-open',opened);
    wrap.querySelector('.bottom-paper').setAttribute('aria-hidden',String(!opened));
    wrap.querySelector('.top-paper-front').setAttribute('aria-hidden',String(opened));
    const caption=wrap.parentElement?.querySelector('.peel-caption');
    if(caption)caption.textContent=opened?'Rolünü kimseye gösterme.':'Sağ alt köşeden sol üste kaydır';
  }
  function decorateTurn(root,local){
    const wrap=root.querySelector('.peel-wrap');
    if(!wrap)return;
    root.classList.add('imp-turn');
    const heading=root.querySelector('.title-wrap');
    if(local){
      const {order,idx}=state.local;
      heading.querySelector('.crest').textContent='SIRA SENDE  ·  '+(idx+1)+' / '+order.length;
      heading.querySelector('.subtitle').textContent='Ekrana yalnızca sen bak.';
      const dots=root.querySelector('.progress-dots');
      if(dots)heading.before(dots);
      const next=root.querySelector('.btn.solid');
      if(next)next.textContent=idx+1===order.length?'KARTI KAPAT VE TARTIŞMAYA GEÇ':'KARTI KAPAT VE SIRAYI VER';
    }
    syncCard(wrap,wrap.classList.contains('imp-open'));
  }
  const coreRender=render;
  render=function(...args){
    const result=coreRender.apply(this,args);
    // A class on body controls styling without changing or duplicating any secret card.
    const screen=String(state.screen||'menu');
    document.body.dataset.nxImpScreen=screen;
    document.body.classList.toggle('sg-skin',screen==='local-setup');   // the shared menu skin only on the setup sheet
    const root=document.querySelector('#app > .screen');
    if(root&&screen!=='menu')root.classList.add('nx-imp-active');
    if(root&&root.querySelector('.peel-wrap'))decorateTurn(root,screen==='local-reveal');
    return result;
  };
  // Keep existing once-per-card effects and pass the original reveal callback through.
  if(typeof buildPeelCard==='function'){
    const corePeel=buildPeelCard;
    buildPeelCard=function(revealed,isImposter,footballer,onChange){
      let wrap=null;
      wrap=corePeel.call(this,revealed,isImposter,footballer,function(opened){
        if(wrap)syncCard(wrap,opened);
        const F=window.NXFX;
        if(opened&&F&&wrap&&!wrap.dataset.nxFx){
          wrap.dataset.nxFx='1';
          const t=wrap.querySelector('.bottom-paper .player-name')||wrap;
          if(isImposter){F.burst(t,{tone:'red',size:300});F.shake(wrap);F.vibrate(25);}   // the same buzz as everyone: a longer one told the table who it was
          else{F.burst(t,{tone:'lime',size:260});F.pop(t);F.vibrate(25);}
        }
        return typeof onChange==='function'?onChange.apply(this,arguments):undefined;
      });
      const badge=make('span','imp-role-icon');
      badge.innerHTML=glyph(isImposter?'mask':'shirt');
      wrap.querySelector('.bottom-paper').prepend(badge);
      const title=wrap.querySelector('.paper-top-title');
      title.textContent='ROLÜNÜ AÇ';
      wrap.querySelector('.paper-top-hint').textContent='GİZLİ KART';
      if(!revealed)addSwipeGuide(wrap);
      syncCard(wrap,revealed);
      return wrap;
    };
  }
  render();
})();