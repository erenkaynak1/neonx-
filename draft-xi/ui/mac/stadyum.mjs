// All distances below are display pixels. No simulation object or match RNG reaches this module.
import { PITCH } from './saha.mjs?v=2';
const accent = ['#baff18','#2fe0ff'];
const ratio = PITCH.w / PITCH.l;
const clamp = (n,a,b) => Math.max(a, Math.min(b,n));

// On phones CSS adds 7 px at each end from panel gutters. Fit the pitch in its original footprint.
export function stadiumLayout(width, height, mobile) {
  const originalHeight = mobile ? height - 14 : height;
  const originalWidth = mobile ? Math.min(width, originalHeight * ratio) : width;
  const m = originalWidth < 330 ? 6 : 14;
  const h = mobile ? Math.min(originalHeight - 2*m, (originalWidth - 2*m)/ratio)
    : Math.min(height/1.118, width/.945);
  const w = ratio*h, x = (width-w)/2, y = (height-h)/2;
  const board = Math.min(h*.029, y - 2*h/PITCH.l - 1, x*.46);
  const gap = Math.min(h*.066, x*.22);
  const edge = x-gap-board;
  const top = y-Math.min(y-board, h*.029)-board;
  return { x,y,w,h,board,edge,top,stand:Math.min(h*.126,edge),width,height };
}

function noise(i) {
  let n = Math.imul(i+129, 0x45d9f3b);
  n = Math.imul(n ^ (n>>>16),0x45d9f3b);
  return ((n ^ (n>>>16))>>>0)/4294967296;
}

export function turf(g, b) {
  const {x,y,w,h,edge,top,board,width,height} = b;
  g.fillStyle = '#080c0d';
  g.fillRect(0,0,width,height);
  g.save();
  g.beginPath();
  g.rect(edge,top,width-2*edge,height-2*top);
  g.clip();
  // a night match: the grass is dark towards the stands and the floodlights leave their light on the middle of the pitch
  // (the white LED lines in cizim.mjs are the brightest thing on it)
  const light = g.createRadialGradient(width/2,height/2,0,width/2,height/2,h*.7);
  light.addColorStop(0,'#1b4522');
  light.addColorStop(.45,'#133619');
  light.addColorStop(.8,'#0a2010');
  light.addColorStop(1,'#050f09');
  g.fillStyle=light;
  g.fillRect(0,0,width,height);
  g.fillStyle='#01060599';   // round the pitch it is darker still
  g.fillRect(edge,0,x-edge,height);
  g.fillRect(x+w,0,x-edge,height);
  g.fillRect(x,0,w,y);
  g.fillRect(x,y+h,w,y);
  g.fillStyle='#a8e6c20e';
  for(let i=0;i<14;i+=2) g.fillRect(x+i*w/14,y,w/14,h);
  const tile=document.createElement('canvas');
  tile.width=tile.height=160;
  const t=tile.getContext('2d'), d=t.createImageData(160,160);
  for(let i=0;i<d.data.length;i+=4) {
    const v=noise(i);
    d.data[i]=d.data[i+1]=d.data[i+2]=v>.5?255:0;
    d.data[i+3]=Math.abs(v-.5)*(v>.5?17:68);
  }
  t.putImageData(d,0,0);
  g.scale(.65,.65);
  g.fillStyle=g.createPattern(tile,'repeat');
  g.fillRect(0,0,width/.65,height/.65);
  g.restore();
  g.strokeStyle='#05090b';
  g.lineWidth=board+2;
  g.strokeRect(edge+board/2,top+board/2,width-2*edge-board,height-2*top-board);
}

// Only local creatives. Optional logo is a relative filename alongside the module.
export const campaigns = [
  { label:'NEON XI', duration:12 },
  { label:'DRAFT XI', duration:8 }
];

function boards(g,b,time,goal,ads) {
  const {edge,top,width,height,board:t}=b;
  const w=width-edge*2, h=height-top*2;
  const period=ads.reduce((sum,a)=>sum+a.duration,0);
  let elapsed=time%period;
  const ad=ads.find(a=> (elapsed-=a.duration)<0) || ads[0];
  function panel(x,y,angle,length,side) {
    g.save();
    g.translate(x,y);
    g.rotate(angle);
    g.beginPath(); g.rect(0,0,length,t); g.clip();
    g.fillStyle='#101519'; g.fillRect(0,0,length,t);
    const n=Math.max(2,Math.round(length/(t*7))), cell=length/n;
    g.font='italic 900 '+t*.67+'px "Barlow Condensed",Arial,sans-serif';
    g.textBaseline='middle'; g.textAlign='center';
    for(let i=0;i<n;i++) {
      const c=accent[goal ?? side ?? i%2], left=i*cell;
      const bright=goal!=null || i%3===1;
      if(bright) {
        g.fillStyle=c;
        g.beginPath();g.moveTo(left+t*.4,0);g.lineTo(left+cell,0);
        g.lineTo(left+cell-t*.4,t);g.lineTo(left,t);g.fill();
      }
      g.fillStyle=bright?'#091112':'#f4f6fc';
      const im=ad.image;
      if(goal==null && im?.naturalWidth) {
        const k=Math.min(cell*.8/im.naturalWidth,t*.9/im.naturalHeight);
        g.drawImage(im,left+(cell-im.naturalWidth*k)/2,(t-im.naturalHeight*k)/2,im.naturalWidth*k,im.naturalHeight*k);
      } else g.fillText(goal!=null?'GOOOL!':ad.label,left+cell*.5,t*.54,cell*.74);
      g.fillStyle=bright?'#172423':c;
      g.fillText('»',left+cell*.91,t*.5,t*.7);
    }
    const sweep=(time*.17%1)*1.5-.25;
    g.fillStyle='#ffffff24';
    g.fillRect(length*sweep,0,t*2,t);
    g.fillStyle='#090b1055';
    for(let j=1;j<t;j+=2) g.fillRect(0,j,length,.5);
    g.restore();
  }
  panel(edge,top,0,w);
  panel(edge,height-top-t,0,w);
  panel(edge,height-top-t,-Math.PI/2,h-2*t,0);
  panel(width-edge,top+t,Math.PI/2,h-2*t,1);
}

function flag(g,x,y,size,color,t) {
  g.save();
  g.translate(x,y); g.rotate(-.28+.17*Math.sin(t));
  g.fillStyle='#abb4ad';g.fillRect(0,-size,size*.05,size*1.6);
  const wave=i=>size*.09*Math.sin(i*.4-t*2);
  for(let i=0;i<16;i++) for(let j=0;j<4;j++) {
    g.fillStyle=(Math.floor(i/4)+j)%2?color:'#14191f';
    const x=i*size/12, y=(j/4-1)*size;
    g.beginPath();
    g.moveTo(x,y+wave(i));
    g.lineTo(x+size/12+.42,y+wave(i+1));
    g.lineTo(x+size/12+.42,y+wave(i+1)+size/4+.45);
    g.lineTo(x,y+wave(i)+size/4+.45);
    g.fill();
  }
  g.restore();
}

// Bake only the two narrow strips at 16 Hz. Each spectator has its own phase and gesture.
function stand(b,side,dpr) {
  const strip=document.createElement('canvas');
  const w=b.stand, h=b.height;
  strip.width=Math.ceil(w*dpr); strip.height=Math.ceil(h*dpr);
  const g=strip.getContext('2d');
  g.scale(dpr,dpr);
  const rows=clamp(Math.round(w/(b.h*.021)),1,6), step=w/rows;
  const pitch=clamp(step*1.23,8,b.h*.032);
  const fans=[];
  for(let i=0;i<rows;i++) for(let j=0;j<h/pitch;j++) {
    const k=(i*500+j+side*5000)*8;
    fans.push({x:step*(i+.29+noise(k)*.34),y:pitch*(j+.24+(i%2)*.45+noise(k+1)*.16),
      variant:side*4+Math.floor(noise(k+2)*4),phase:noise(k+3)*6.28,
      speed:4+noise(k+4)*3,decay:noise(k+5),turn:noise(k+6)-.5});
  }
  function paint(atlas,t,energy,reaction) {
    g.fillStyle='#101419'; g.fillRect(0,0,w,h);
    for(let i=0;i<rows;i++) {
      g.fillStyle='#020407';g.fillRect(i*step,0,step*.22,h);
    }
    if(!atlas.naturalWidth) return;
    const size=Math.min(pitch*1.71,step*2.2);
    for(const f of fans) {
      const beat=t*f.speed+f.phase;
      const group=Math.sin(t*2+Math.floor(f.y/(pitch*6)));
      const lively=energy+group*.18>f.decay;
      let pose=0, jump=0;
      if(reaction<0) pose=f.decay>.32?7:0;
      else if(reaction>0 || lively) {
        const a=Math.sin(beat);
        pose=f.decay<.13?6:a>.4?5:a>-.4?4:3;
        jump=Math.max(0,a)*pitch*(reaction>0 ? .28 : .12);
      } else if(Math.sin(.94*t+f.phase)>.23) pose=Math.cos(beat)>0?1:2;
      else if(f.decay<.22) pose=6;
      const shift=Math.sin(beat*.42)*size*.032;
      g.save();
      g.translate(f.x+shift,f.y-jump);
      g.rotate(f.turn*.78+.11*Math.sin(beat*.6));
      g.scale(1.22,1);
      g.drawImage(atlas,pose*96,f.variant*96,96,96,-size/2,-size/2,size,size);
      g.restore();
    }
    // the stand lies in the dark, darkest at the back; its flags and the boards in front of it keep their light
    const shade=g.createLinearGradient(0,0,w,0);
    shade.addColorStop(0,'rgba(2,5,9,.74)'); shade.addColorStop(1,'rgba(2,5,9,.38)');
    g.fillStyle=shade; g.fillRect(0,0,w,h);
    if(w>=pitch*1.85) {
      for(let k=0;k<4;k++) flag(g,w*.23,h*(.09+.254*k+side*.04),Math.min(w*.4,pitch*(reaction>0?1.88:1.26)),accent[side],t*(reaction>0?4:2)+k);
    }
  }
  return {strip,paint};
}

export function stadium(b,dpr,reduced,creatives=campaigns) {
  const atlas=new Image();
  atlas.src=new URL('./tribun.webp?v=1',import.meta.url).href;
  const ads=creatives.map(ad=>{
    if(!ad.logo) return ad;
    const image=new Image();
    image.src=new URL(ad.logo,import.meta.url).href;
    return {...ad,image};
  });
  const stands=b.stand>=4?[0,1].map(s=>stand(b,s,dpr)):[];
  let last=-Infinity, event=null, loaded=false;
  return {
    react(team,goal,minute,margin) {
      const late=minute>=80 && Math.abs(margin)<=1;
      event={team,goal,until:performance.now()+(goal?(late?4600:3500):1250)};
    },
    draw(g,now,y,minute,score) {
      const quiet=reduced.matches, t=quiet?0:now/1000;
      const response=event && now<event.until ? event : null;
      boards(g,b,t,response?.goal?response.team:null,ads);
      const redraw=(quiet?last!==0:t-last>=1/16) || (!loaded && atlas.naturalWidth);
      for(const [side,s] of stands.entries()) {
        if(redraw) {
          const attack=side===0?y:100-y;
          const pressure=attack>75 ? .48 : attack>60 ? .24 : .12;
          const energy=pressure+(minute>78 && score[side]<=score[1-side] ? .14 : 0);
          const reaction=response?(response.team===side?1:-1)*(response.goal?1:-1):0;
          s.paint(atlas,t,quiet?0:energy,quiet?0:reaction);
        }
        g.save();
        if(side) { g.translate(b.width,0);g.scale(-1,1); }
        g.drawImage(s.strip,b.edge-b.stand,0,b.stand,b.height);
        g.restore();
      }
      if(redraw) {last=t;loaded=!!atlas.naturalWidth;}
    }
  };
}
