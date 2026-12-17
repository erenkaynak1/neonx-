/* NEON XI rewarded ad adapter. Production is intentionally OFF pending H5 approval, consent and app integration.
   Test mode is only permitted on localhost. No ad impressions or simulated rewards in production while off. */
(() => {
 'use strict';
 const MODE='off'; // 'web' only after H5 Games Ads approval, consent checks and TWA/native separation; 'test' on localhost only.
 const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 const appContext=/^android-app:/.test(document.referrer)||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
 const enabled=(MODE==='web'&&!appContext)||(MODE==='test'&&local);
 let ready=false,busy=false;
 if(enabled){
  window.adsbygoogle=window.adsbygoogle||[];
  window.adBreak=window.adConfig=function(o){window.adsbygoogle.push(o);};
  const tag=document.createElement('script');tag.async=true;tag.crossOrigin='anonymous';tag.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9122955016876770';if(MODE==='test')tag.setAttribute('data-adbreak-test','on');
  tag.onerror=()=>{ready=false;};document.head.appendChild(tag);
  window.adConfig({preloadAdBreaks:'on',sound:'off',onReady:()=>{ready=true;}});
 }
 function request(placement,prompt){
  if(!['xox_answer_review','hl_continue'].includes(placement)||typeof prompt!=='string')return Promise.resolve('unavailable');
  if(!enabled||!ready||typeof window.adBreak!=='function'||busy)return Promise.resolve('unavailable');
  busy=true;
  return new Promise(resolve=>{
   let finished=false,shown=false,viewed=false,dismissed=false;
   let timer=setTimeout(()=>finish('unavailable'),12000);
   function finish(value){if(finished)return;finished=true;clearTimeout(timer);busy=false;resolve(value);}
   try{window.adBreak({type:'reward',name:placement,
    beforeReward:showAd=>{if(finished)return;if(!confirm(prompt)){finish('cancelled');return;}shown=true;clearTimeout(timer);timer=setTimeout(()=>finish('unavailable'),180000);try{showAd();}catch{finish('unavailable');}},
    adViewed:()=>{if(!finished&&shown&&!dismissed)viewed=true;},
    adDismissed:()=>{dismissed=true;},
    adBreakDone:()=>finish(viewed&&!dismissed?'viewed':dismissed?'dismissed':'unavailable')
   });}catch{finish('unavailable');}
  });
 }
 window.NX_REWARDED_ADS=Object.freeze({enabled,request});
})();
