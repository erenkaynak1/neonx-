/* NEON XI • Practice stays isolated from matches. Only the seen flag syncs. */
(() => {
  'use strict';
  const key = document.currentScript.dataset.lesson;
  const lessons = {
    draft: {
      title:'DRAFT XI', color:'#bdff27',
      intro:['İlk 11’ini kur','Boş bir mevkiye uygun oyuncu seç. Sırayla seçim yaparken rakibinin aldığı futbolcuyu tekrar alamazsın.'],
      task:['Kimyayı artır','Yanındaki oyuncuyla başka hiçbir ortak bağı yoksa hangi seçim daha çok kimya getirir?'],
      options:['Aynı lig','Aynı kulüp'], right:1, hint:'Aynı lig +2, aynı kulüp +3 verir. Daha yüksek puanı seç.',
      end:['Bağlantı kuruldu','Aynı kulüp +3 getirir. Kadron tamamlanınca oyun planını seç, istersen ince ayar yap. Maçta daha çok gol atan kazanır.']
    },
    en11: {
      title:'EN 11', color:'#61ebff',
      intro:['Görevi oku','Her maçın ölçütü değişir. Yedi kişilik kadrona bir kaleci, iki savunmacı, iki orta saha ve iki forvet al.'],
      task:['Son forveti seç','Örnek görev en çok golü toplamak. Bu iki adaydan hangisi toplamını daha fazla artırır?'],
      options:['38 gol','21 gol'],right:0,hint:'Bu turda büyük sayı avantajlı. Gol sayılarını karşılaştır.',
      end:['Yedi oyuncu hazır','38 gol ekledin. Maçın başında gösterilen ölçüte göre daha iyi sonuç alan kadro kazanır. Bazı görevlerde düşük değer avantajlıdır.']
    },
    higherlower: {
      title:'HIGHER OR LOWER',color:'#6fe6ff',
      intro:['Soruyu takip et','İki karttan soruya uyanı seç. Bu örnekte boyları görebiliyorsun. Gerçek oyunda değerler seçimden sonra açılır.'],
      task:['Hangisi daha uzun?','Birinci oyuncu 178 cm, ikinci oyuncu 191 cm. Doğru kartı seçerek seriyi başlat.'],
      options:['A · 178 cm','B · 191 cm'],right:1,hint:'Daha uzun olanı arıyoruz. 191, 178’den büyük.',
      end:['Serin başladı','Doğru kart kalır, karşısına yeni bir rakip gelir. Aynı soruya yanıt vererek serini uzat. İlk yanlışta oyun biter.']
    },
    fethet: {
      title:'SAHA FETHİ',color:'#6fffb6',
      intro:['Sınırını genişlet','Üç köyle başlarsın. İlk dört tahmin sorusunda hedefe yaklaşarak köy kazan. Savaşta komşu bir bölge seç.'],
      task:['Rakibe saldır','İkiniz de soruyu doğru yanıtladınız. Ek soruda hedef 50. Hangi tahminle bu düelloyu kazanırsın?'],
      options:['48','56'],right:0,hint:'Hedeften ne kadar uzak olduğuna bak. Farkı küçük olan kazanır.',
      end:['Bölge senin','48 yalnızca 2 uzakta. Rakibin ana stadyumundaki üç kaleyi de düşürürsen toprakları sana geçer. Tur sınırında en çok köyü olan kazanır.']
    },
    auction: {
      title:'AÇIK ARTIRMA',color:'#ffd36b',
      intro:['Bütçeni planla','20 NP ile başlarsın. On madde sırayla satışa çıkar. Açılışı sen yapıyorsan en az 1 NP teklif et.'],
      task:['Teklifi yükselt','Rakip 3 NP teklif etti. Bu maddeye tam 5 NP teklif etmek istiyorsun. Hangi artışı seçersin?'],
      options:['+3 NP','+2 NP'],right:1,hint:'Artışı mevcut teklife ekle. 3’ü 5’e tamamlıyorsun.',
      end:['Satıldı!','Rakip pas geçti. 5 NP ödedin, 15 NP kaldı. Beş seçimini tamamla. Hakem en iyi seti, ↓ işaretli konularda en kötü seti seçer.']
    },
    reverse: {
      title:'RE:VERSE',color:'#c1a1ff',
      intro:['İsmi kaydet','İlk oyuncu bir futbolcu adı söyler ve ekrandaki yazımı kontrol eder. İkinci oyuncu kaydın tersini dinler.'],
      task:['Duyduğunu taklit et','İkinci oyuncu sensin. Ters kaydı dinledin. Şimdi hangi sesi kaydetmelisin?'],
      options:['Duyduğum sesi','Kendi tahminimi'],right:0,hint:'Henüz ismi tahmin etme. Duyduğun sesleri aynı sırayla tekrarla.',
      end:['Şimdi tahmin et','Taklidin de ters çevrilir. Yeni kaydı dinleyip futbolcunun adını yaz. Tur sonunda roller değişir. Bu örnekte mikrofon açılmaz.']
    },
    xox: {
      title:'FUTBOL XOX',color:'#bcff28',
      intro:['İki koşulu birleştir','Boş bir kutuya dokun. Satır ve sütundaki iki koşulu da sağlayan futbolcuyu bul.'],
      task:['Çaprazı tamamla','Son kutu için Arjantinli ve Barcelona’da oynamış bir futbolcu gerekiyor. Kimi seçersin?'],
      options:['Haaland','Messi'],right:1,hint:'Barcelona’da oynayan Arjantinli 10 numarayı düşün.',
      end:['Üçlü tamamlandı','Messi iki koşula da uyuyor. Yatay, dikey veya çapraz üç işareti birleştiren kazanır. Aynı oyuncu bir tahtada yalnız bir kez kullanılabilir.']
    },
    twin: {
      title:'KARİYER İKİZİ',color:'#68dcff',
      intro:['Hedefi tanı','Hedef futbolcu aynı kalır, ölçüt her tur değişir. Havuzdan o ölçütte hedefe en yakın futbolcuyu bul.'],
      task:['Hedef 183 cm','Bu turda boyları karşılaştırıyorsun. Hangisi 183 cm’ye daha yakın?'],
      options:['181 cm','188 cm'],right:0,hint:'Biri 2 cm, diğeri 5 cm uzakta. Küçük farkı seç.',
      end:['Fark yalnızca 2 cm','Rakibinin farkı 5 cm olduğu için puan senin. Eşit farkta puan verilmez. Turlar sonunda en çok puanı toplayan kazanır.']
    },
    imposter: {
      title:'FUTBOL IMPOSTER',color:'#ff8996',
      intro:['Kartını gizli tut','Bir kişi hariç herkes aynı futbolcuyu görür. Rolünü kimseye göstermeden kartını kapat. Imposter ismi öğrenemez.'],
      task:['İpucunu seç','Kartında Messi yazıyor. İsmi açık etmeden gruba hangi ipucunu verirsin?'],
      options:['Lionel Messi','Sol ayak'],right:1,hint:'İsmi söylersen imposter da cevabı öğrenir. Bir özellik seç.',
      end:['Şüpheliyi bul','İpuçlarını dinleyip şüpheliye oy verin. Grubun amacı imposteri bulmak. Impostersan ipuçlarından ismi çıkarıp kendini gizle.']
    },
    wordle: {
      title:'FOOTBALL WORDLE',color:'#baff42',
      intro:['İlk sırayı doldur','Kutulara harfleri yazıp ENTER’a bas. Gizli soyadı bulmak için altı hakkın var. Örnekte ilk denemen SALAH.'],
      task:['Sarı harfi taşı','S sarı, diğer harfler koyu. Bir sonraki denemende S harfini ne yapmalısın?'],
      options:['Yerini değiştir','İlk sırada tut'],right:0,hint:'Sarı harf soyadında var ama bulunduğu yerde değil.',
      end:['Soyadı buldun','MESSI doğru cevap. Yeşil harfi yerinde tut, sarıyı başka yerde dene. Koyu harfler için diğer kutulardaki tekrarları da kontrol et.']
    }
  };

  // All diagrams share a 340 × 180 drawing surface. Numbers are practice examples.
  const lime='var(--accent)', white='#f5f8fb', muted='#a1b4c3', blue='#39d4ff', dark='#081117';
  const rect=(x,y,w,h,fill,stroke='none',r=9)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="1.4"/>';
  const txt=(x,y,s,size=13,fill=white)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" text-anchor="middle" fill="'+fill+'">'+s+'</text>';
  const path=(d,color,w=2,attr='')=>'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" '+attr+'/>';
  const dot=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
  const motion=(kind,delay,svg)=>'<g class="'+kind+'" style="--delay:'+delay+'ms">'+svg+'</g>';
  const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const tag=(x,y,label,w=94,c=lime)=>rect(x-w/2,y-15,w,24,dark,c,12)+txt(x,y+1,label,11,c);
  function pitch(id,step){
    const draft=id==='draft';
    const shape=draft?[[170,148],[80,116],[140,116],[200,116],[260,116],[101,82],[170,82],[239,82],[95,46],[245,46],[170,39]]:
      [[170,146],[122,113],[218,113],[107,79],[233,79],[118,42],[222,42]];
    const last=shape.length-1;
    let field=rect(42,8,256,164,'#0b3327','#4b7767')+many(4,i=>rect(46+i*63,10,29,159,'#113c2c','none',0))+
      path('M43 90H297 M122 9V31H218V9 M122 171V149H218V171','#538571',1.2)+'<circle cx="170" cy="90" r="24" fill="none" stroke="#538571"/>';
    if(step===2)field+=motion('trace',450,path(draft?'M101 82L170 39L239 82':'M118 42L222 42L233 79',lime,3,'pathLength="1"'));
    field+=shape.map(([x,y],i)=>{
      if(i===last&&step<2)return motion('pulse',0,dot(x,y,15,dark)+txt(x,y+6,'+',20,lime));
      return motion('pop',i*54,'<g transform="translate('+x+' '+y+')"><path d="M-5 -10L-15 -6L-11 1L-8 -1V11H8V-1L11 1L15 -6L5 -10Q0 -5 -5 -10" fill="'+(i===0?white:lime)+'" stroke="#081117" stroke-width="1.5"/>'+txt(0,5,i+1,10,dark)+'</g>');
    }).join('');
    return field+tag(264,151,step===2?(draft?'+3 KİMYA':'+38 GOL'):last+' / '+shape.length,88);
  }
  function diagram(id,step){
    const win=step===2;
    switch(id){
      case 'draft':case 'en11':return pitch(id,step);
      case 'xox':return many(9,i=>{
        const x=125+i%3*52,y=36+Math.floor(i/3)*52;
        let mark='';
        if(i===0||i===4||(i===8&&win))mark=path('M'+(x-10)+' '+(y-10)+'l20 20m0 -20l-20 20',lime,4);
        else if(i===2||i===3)mark=dot(x,y,13,blue)+dot(x,y,9,dark);
        else if(i===8)mark=motion('pulse',0,txt(x,y+7,'?',22,lime));
        return rect(x-23,y-23,46,46,i===8?'#263917':'#14212b',i===8?lime:'#2b414e')+motion('pop',i*70,mark);
      })+txt(53,144,'ARJANTİN',12,white)+txt(286,123,'BARÇA',12,white)+path('M86 140h10M260 137h27v-6',muted,1.5)+
        (win?motion('trace',760,path('M105 16L249 160',lime,4,'pathLength="1"')):'');
      case 'wordle':return ['SALAH','MESSI'].map((s,row)=>many(5,i=>{
        const visible=!row||win,x=39+i*54,y=27+row*61;
        const c=row?lime:i===0?'#ffcd56':'#334353';
        return rect(x,y,47,50,dark,'#354653',6)+(visible?motion('flip',i*135+row*680,rect(x,y,47,50,c,'none',6)+txt(x+23.5,y+34,s[i],25,row||!i?dark:white)): (step===1&&i===2?motion('pulse',0,txt(x+23,y+34,'S',25,lime)):''));
      })).join('')+txt(170,161,win?'2 / 6  ·  DOĞRU':'1 / 6  ·  DENEME',12,win?lime:muted);
      case 'higherlower':case 'twin':{
        const twin=id==='twin';
        return tag(170,25,twin?'HEDEF  ·  183 CM':'KİM DAHA UZUN?',153)+many(2,i=>{
          const v=(twin?[181,188]:[178,191])[i],x=104+i*132,h=48+(v-175)*2.3,active=win&&i===(twin?0:1);
          return rect(x-54,47,108,119,'#0c1822',active?lime:'#354655')+
            motion('grow',i*250,rect(x-25,137-h,50,h,active?lime:'#27546b','none',5))+
            txt(x,125,v,20,active?dark:white)+txt(x,155,win?(twin?'FARK  '+Math.abs(183-v):active?'KALDI':'ELENDİ'):i?'B':'A',11,active?lime:muted);
        })+(twin?path('M45 70H295',lime,1.3,'stroke-dasharray="4 5"'):txt(170,109,'›',22,lime));
      }
      case 'auction':return many(5,i=>motion('pop',i*80,rect(42+i*52,18,46,47,win&&i===0?'#503a15':'#14202a',win&&i===0?lime:'#324355')+txt(65+i*52,48,win&&i===0?'✓':i+1,18,win&&i===0?lime:muted)))+
        txt(170,91,win?'KALAN BÜTÇE':step?'RAKİBİN TEKLİFİ':'BAŞLANGIÇ BÜTÇESİ',11,muted)+
        motion('pop',240,txt(170,132,win?'15 NP':step?'3 NP':'20 NP',36,lime))+
        many(20,i=>motion('grow',i*32,rect(61+i*11,150,8,6,win&&i>=15?'#34434d':lime,'none',3)));
      case 'reverse':return tag(170,27,win?'TAHMİN':step?'TAKLİT':'KAYIT',108)+
        many(37,i=>{const h=10+Math.abs(Math.sin(i*.38)*Math.cos(i*.16))*73;return motion('wave',(step===1?36-i:i)*28,rect(24+i*8,91-h/2,4.5,h,i%4?lime:white,'none',2));})+
        path(step===1?'M268 144H72l9 -7M72 144l9 7':'M72 144H268l-9 -7M268 144l-9 7',muted)+txt(170,168,win?'FUTBOLCU KİM?':step?'B  ·  TERS SES':'A  ·  NORMAL SES',11);
      case 'imposter':return many(3,i=>{
        const x=64+i*106,reveal=win||i===0;
        return motion('flip',i*180,rect(x-45,28,90,125,'#12202c',win&&i===2?lime:'#34475c')+
          dot(x,70,15,reveal?i===2?lime:white:'#41556a')+path('M'+(x-24)+' 108q0 -28 24 -28t24 28',reveal?i===2?lime:white:'#41556a',8)+
          txt(x,137,reveal?i===2?'IMPOSTER':'MESSI':'?',13,i===2?lime:white));
      });
      case 'fethet':return many(15,i=>{
        const col=i%5,row=Math.floor(i/5),x=54+col*53+row%2*26,y=47+row*44;
        const mine=[0,5,10].includes(i)||(win&&i===6),enemy=[4,9,14].includes(i)||(!win&&i===6);
        const c=mine?lime:enemy?'#ff8790':'#415468';
        return motion('pop',i*35,'<g transform="translate('+x+' '+y+')"><path d="M0 -27L24 -14V14L0 27L-24 14V-14Z" fill="'+c+'" fill-opacity=".2" stroke="'+c+'"/>'+txt(0,6,i===5||i===9?'♜':i===6?win?'✓':'?':'·',21,c)+'</g>');
      })+motion('trace',550,path('M90 91h27l-6 -6m6 6l-6 6',lime,3,'pathLength="1"'));
    }
  }

  const css = `
    :host{all:initial;color-scheme:dark}
    *{box-sizing:border-box}
    dialog{width:min(94vw,420px);max-width:100%;max-height:calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
      padding:0;margin:auto;overflow:auto;overscroll-behavior:contain;background:#0c1219;color:#f2f6fa;
      border:1px solid #34414d;border-radius:22px;box-shadow:0 28px 90px #000b;
      font:500 15px/1.45 Barlow,system-ui,sans-serif;text-align:left}
    dialog::backdrop{background:#000a;backdrop-filter:blur(5px)}
    dialog[open]{animation:enter .22s ease-out}
    header,footer,.answers,.progress,.meta{display:flex;align-items:center;gap:9px}
    header{justify-content:space-between;padding:6px 12px 4px 20px}
    .name{color:var(--accent);font:800 17px/1 'Barlow Condensed',system-ui;letter-spacing:.04em}
    button{min-height:46px;min-width:44px;font:700 15px/1.15 Barlow,system-ui;color:white;background:#19242e;
      border:1px solid #374753;border-radius:11px;cursor:pointer;padding:9px 12px;touch-action:manipulation}
    button:hover{border-color:var(--accent)}button:focus-visible{outline:2px solid white;outline-offset:2px}
    button:active{transform:scale(.98)}
    .skip{color:#bbcbd7;background:none;border:0;font-size:14px}
    .progress{gap:5px;padding:0 20px 16px}
    .progress i{height:3px;background:#293442;flex:1;border-radius:4px}
    .progress .lit,.next{background:var(--accent);border-color:var(--accent);color:#061011}
    .stage{background:radial-gradient(ellipse at 50% 100%,#192e3a,transparent 85%),#080e14;position:relative;isolation:isolate;
      border-block:1px solid #23313c;overflow:hidden}
    .stage:before{content:'';position:absolute;inset:0;background-image:linear-gradient(90deg,#fff1 1px,transparent 1px),linear-gradient(#fff1 1px,transparent 1px);background-size:24px 24px;opacity:.32;z-index:-1}
    svg{width:100%;height:auto;display:block;max-height:29dvh;font:800 14px Barlow,system-ui,sans-serif}
    .copy{padding:18px 20px 4px}
    .meta{font-size:11px;font-weight:800;letter-spacing:.12em;color:var(--accent);justify-content:space-between}
    .meta span{color:#a4b4c2;font-variant-numeric:tabular-nums}
    h2{margin:7px 0 8px;font:800 27px/1.08 'Barlow Condensed',system-ui;letter-spacing:-.02em}
    p{margin:0;color:#c4d0da;min-height:4.4em}
    footer{padding:16px 20px 20px}
    .answers,.answers button,.next{flex:1}
    .answers{align-items:stretch}
    .answers button{padding-inline:5px}
    .answers button[aria-invalid=true]{border-color:#ff8692;color:#ffabb4}
    .back{font-size:20px;padding:6px}
    .hint{color:#ffb6ba;display:block;margin-top:8px}
    .hint:empty{display:none}
    .pop,.flip,.grow,.wave,.pulse{transform-origin:center;transform-box:fill-box}
    .pop{animation:pop .36s var(--delay) cubic-bezier(.18,.73,.45,1.3) both}
    .flip{animation:flip .5s var(--delay) ease-out both}
    .grow{transform-origin:center bottom;animation:grow .65s var(--delay) ease-out both}
    .wave{animation:wave .68s var(--delay) ease-in-out 4 alternate}
    .pulse{animation:pulse .75s ease-in-out 4 alternate}
    .trace path{stroke-dasharray:1;animation:trace .75s var(--delay) ease-out both}
    @keyframes enter{from{opacity:0;transform:translateY(12px)}}
    @keyframes pop{from{opacity:0;transform:translateY(8px) scale(.65)}}
    @keyframes flip{from{opacity:0;transform:scaleX(.04)}}
    @keyframes grow{from{transform:scaleY(.05)}}
    @keyframes wave{to{transform:scaleY(.25)}}
    @keyframes pulse{to{transform:scale(1.16);opacity:.65}}
    @keyframes trace{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
    @media(max-height:500px) and (min-width:565px){
      dialog{width:min(95vw,740px)}.body{display:grid;grid-template-columns:42% 58%}
      .stage{grid-row:span 2;display:grid;place-items:center;border-bottom:none}
      svg{max-height:48dvh}.copy{padding:10px 14px 0}h2{font-size:22px}p{font-size:14px;min-height:0}
      .progress{padding-bottom:8px}footer{padding:10px 14px 14px}
    }
    @media(prefers-reduced-motion:reduce){*,dialog[open],.trace path{animation:none!important}}
  `;
  // Only unsigned visitors inherit v1 device flags. A previous device user
  // must never dismiss a new account's first lesson.
  const cacheKey=account=>account
    ? 'nx.tutorial.v2.'+encodeURIComponent(account.uid)+'.'+key
    : 'nx.tutorial.v1.'+key;
  function cached(account){try{return localStorage.getItem(cacheKey(account));}catch{return null;}}
  function cache(account,value){try{localStorage.setItem(cacheKey(account),value);}catch{}}
  function remember(account){
    if(!account)return cache(null,'1');
    // Keep a local receipt immediately, even when the page is closed mid-lesson.
    cache(account,'pending');
    account.mark().then(()=>cache(account,'1')).catch(()=>{}); // Retry on next visit.
  }
  let active=false;
  function open(id){
    const game=lessons[id];
    if(active||!Object.hasOwn(lessons,id))return;
    const host=document.createElement('div');
    const root=host.attachShadow({mode:'open'});
    root.innerHTML='<style>'+css+'</style><dialog aria-label="'+game.title+' öğreticisi"></dialog>';
    const dialog=root.querySelector('dialog');
    if(typeof dialog.showModal!=='function')return;
    const previous=document.activeElement;
    const scroll=document.documentElement.style.overflow;
    dialog.style.setProperty('--accent',game.color);
    host.setAttribute('data-nx-tutorial',id);
    document.body.append(host);
    active=true;
    let step=0;
    function draw(){
      const [title,body]=[game.intro,game.task,game.end][step];
      const action=step===1?'<div class="answers">'+game.options.map((s,i)=>'<button data-answer="'+i+'">'+s+'</button>').join('')+'</div>':
        '<button class="next" data-next>'+(step===0?'Dene →':'Tamamla  ✓')+'</button>';
      dialog.innerHTML='<header><strong class="name">'+game.title+'</strong><button class="skip" data-close>'+(step===2?'Kapat':'Atla')+'</button></header>'+
        '<div class="progress" aria-hidden="true">'+many(3,i=>'<i class="'+(i<=step?'lit':'')+'"></i>')+'</div>'+
        '<div class="body"><div class="stage"><svg viewBox="0 0 340 180" aria-hidden="true">'+diagram(id,step)+'</svg></div>'+
        '<div class="copy"><div class="meta">'+['NASIL OYNANIR?','SIRA SENDE','DOĞRU HAMLE'][step]+'<span>0'+(step+1)+' / 03</span></div>'+
        '<h2 tabindex="-1">'+title+'</h2><p>'+body+'</p><small role="status" class="hint"></small></div>'+
        '<footer>'+(step?'<button class="back" aria-label="Önceki adım" data-back>←</button>':'')+action+'</footer></div>';
      dialog.scrollTop=0;
      if(dialog.open)dialog.querySelector('h2').focus({preventScroll:true});
    }
    dialog.addEventListener('close',()=>{
      document.documentElement.style.overflow=scroll;
      host.remove();active=false;
      if(previous?.isConnected)previous.focus({preventScroll:true});
    },{once:true});
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    dialog.addEventListener('click',e=>{
      e.stopPropagation();
      const b=e.target.closest('button');
      if(!b)return;
      if(b.hasAttribute('data-close')||b.hasAttribute('data-next')&&step===2)return dialog.close();
      if(b.hasAttribute('data-answer')&&Number(b.dataset.answer)!==game.right){
        b.setAttribute('aria-invalid','true');
        dialog.querySelector('.hint').textContent=game.hint;
        return;
      }
      step+=b.hasAttribute('data-back')?-1:1;
      draw();
    });
    draw();
    dialog.showModal();
    if(key!=='guide'){
      shown=true;
      if(account!==undefined)remember(account);
    }
    document.documentElement.style.overflow='hidden';
    dialog.querySelector('h2').focus({preventScroll:true});
  }

  // The guide can be rebuilt on each tab click. Keep its listener delegated.
  if(key==='guide'){
    document.addEventListener('click',e=>{
      const b=e.target.closest('[data-tutorial]');
      if(b)open(b.dataset.tutorial);
    });
    return;
  }
  if(!Object.hasOwn(lessons,key))return;
  const selector=({imposter:'.nx-imp-menu-panel',twin:'.howCopy',draft:'#nasil > div:last-child, #ayar'})[key]||'.sgm-how > div:last-child';
  // Only first visits to a plain local menu may open automatically. Never
  // interrupt an invitation, a running turn, an overlay or a room deep link.
  const params=new URLSearchParams(location.search);
  let auto=!location.hash&&[...params].every(([k,v])=>key==='draft'&&k==='mod'&&['bot','iki','turnuva'].includes(v));
  let account, ready=false, shown=false;
  async function resolveAccount(current){
    const first=account===undefined;
    account=current;
    ready=false;
    if(!first)cancelAuto(); // Do not interrupt a user switching accounts in a menu.
    if(first&&shown){remember(current);return;}
    if(!auto)return;
    const flag=cached(current);
    if(flag==='pending'&&current)remember(current);
    if(flag==='1'||flag==='pending')return;
    if(current){
      // Offline reads can stay pending. Never block the actual game on Firebase.
      const seen=await Promise.race([
        current.seen().catch(()=>false),
        new Promise(resolve=>setTimeout(()=>resolve(false),3000))
      ]);
      if(seen){cache(current,'1');return;}
    }
    if(account!==current||!auto)return;
    ready=true;
    schedule();
  }
  function connect(){
    // Deferred scripts and the social module can finish in either order.
    if(window.NEON_SOCIAL?.watchTutorial)window.NEON_SOCIAL.watchTutorial(key,resolveAccount);
    else resolveAccount(null);
  }
  const cancelAuto=()=>{auto=false;};
  if(auto){
    document.addEventListener('pointerdown',cancelAuto,{once:true,capture:true});
    document.addEventListener('keydown',cancelAuto,{once:true,capture:true});
  }
  function install(menu){
    if(menu.querySelector('[data-nx-learn]'))return;
    const b=document.createElement('button');
    b.type='button';b.dataset.nxLearn=key;b.textContent='▶  Animasyonlu anlatım';
    b.style.cssText='display:block;position:relative;margin:8px auto 0 0;min-height:44px;padding:8px 12px;border:1px solid #465466;border-radius:10px;background:#101920;color:'+lessons[key].color+';font:700 14px/1.15 Barlow,system-ui;cursor:pointer;max-width:100%';
    b.addEventListener('click',e=>{e.stopPropagation();auto=false;open(key);});
    menu.append(b);
  }
  function refresh(){
    const menus=[...document.querySelectorAll(selector)];
    menus.forEach(install);
    if(!ready||!auto||document.hidden||document.querySelector('#nx-sgl-wait,.nx-sgl'))return;
    const overlays=document.querySelectorAll('dialog[open],[aria-modal="true"]');
    if([...overlays].some(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible'))return;
    if(menus.some(m=>m.getClientRects().length&&getComputedStyle(m).visibility==='visible')){
      if(cached(account))return;
      auto=false;
      open(key);
    }
  }
  let queued=false;
  function schedule(){
    if(queued)return;
    queued=true;requestAnimationFrame(()=>{queued=false;refresh();});
  }
  // Menus may arrive after an asynchronous data load or a local rematch.
  const observer=new MutationObserver(changes=>{
    if(changes.some(c=>[...c.addedNodes].some(n=>n instanceof HTMLElement&&(n.matches(selector)||(n.childElementCount&&n.querySelector(selector))))||
      (auto&&[...c.removedNodes].some(n=>n.id==='nx-sgl-wait'||n.classList?.contains('nx-sgl')))))schedule();
  });
  observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('visibilitychange',schedule);
  if(document.readyState==='complete')connect();
  else document.addEventListener('DOMContentLoaded',connect,{once:true});
  schedule();
})();
