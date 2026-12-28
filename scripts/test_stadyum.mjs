import './test_draft_xi_gorsel.mjs?v=1';
import assert from 'node:assert/strict';
import { stadiumLayout, campaigns } from '../draft-xi/ui/mac/stadyum.mjs?v=1';
import { GOAL_HALF, PITCH, metres } from '../draft-xi/ui/mac/saha.mjs?v=2';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7, x+' ≠ '+y);
for (const [w,h,mobile] of [[374,844*.58+14,true],[344,350+14,true],[414,530+14,true],
  [304,320+14,true],[700,240,true],[800,775,false],[460,702,false],[1260,970,false]]) {
  const b=stadiumLayout(w,h,mobile);
  const unit=b.w/PITCH.w;
  near(b.h/unit,105);
  near(b.w*GOAL_HALF*2/100/unit,7.32);
  near(Math.hypot(.23*b.w,.45*b.h)/unit,metres({x:0,y:0},{x:23,y:45}));
  near(b.x*2+b.w,w);
  near(b.y*2+b.h,h);
  assert.ok(b.top>=-1e-8 && b.edge>=b.stand && b.stand>0);
  assert.ok(b.edge+b.board<b.x && b.top+b.board+2*unit<b.y);
  if(mobile) {
    const oldHeight=h-14, oldWidth=Math.min(w,oldHeight*68/105);
    const margin=oldWidth<330?6:14;
    near(b.w,Math.min(oldWidth-2*margin,(oldHeight-2*margin)*68/105));
  }
}
assert.ok(campaigns.length && campaigns.every(a=>a.label && a.duration>0));
console.log('Stadyum: saha oranı, kale, mesafe, mobil boyut ve LED sınırları doğru.');
