// Compare shape, not player recruitment: synthetic 75-rated players in their
// natural roles, identical tactics, both sides, against a fixed 4-3-3.
import { FORMATIONS } from '../formations.mjs';
import { fixture } from './squads.mjs';
import { draftWorld,duration } from './draft.mjs';
import { step } from './play.mjs';
import { HZ } from './physics.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import assert from 'node:assert/strict';
const sample=Object.values(fixture()[0].players)[0];
export function formationSquad(formation,side=0) {
  return {name:formation,formation,players:Object.fromEntries(FORMATIONS[formation].map(([slot,,role],i)=>[slot,{
    ...sample,id:`test-${side}-${i}`,name:slot,positions:[role],nation:`n-${i}`,club:`c-${i}`,league:`l-${i}`,former:[],
    attrs:Object.fromEntries(Object.keys(sample.attrs).map(k=>[k,75]))}]))};
}
function measure(formation,seed,s) {
  const squads=[0,1].map(i=>formationSquad(i===s?formation:'4-3-3',i));
  const w=draftWorld({home:squads[0],away:squads[1],seed,tacticHome:planTaktik('dengeli'),tacticAway:planTaktik('dengeli')});
  const row={games:1,gf:0,ga:0,attackSamples:0,defSamples:0,wide:0,behind:0,backDepth:0,backAhead:0};
  const depth=y=>s?105-y:y;
  while(w.tick<duration*HZ&&!w.ended) {
    step(w);
    if(w.tick%HZ!==0||w.restart||!w.owner)continue;
    const d=depth(w.ball.y),team=w.teams[s].filter(p=>!p.gk);
    const backs=team.filter(p=>['LB','RB','LWB','RWB'].includes(p.role));
    if(w.side===s&&d>=40&&d<=85) {
      row.attackSamples++;
      row.wide+=team.filter(p=>Math.abs(p.x-34)>20&&depth(p.y)>d-8).length;
      row.behind+=team.filter(p=>depth(p.y)<d-8).length;
      row.backAhead+=backs.filter(p=>depth(p.y)>d).length;
    }else if(w.side!==s&&d<60) {
      row.defSamples++;
      row.backDepth+=backs.reduce((n,p)=>n+depth(p.y),0)/(backs.length||1);
    }
  }
  assert.ok(w.tick===duration*HZ||w.ended==='abandoned');
  assert.ok(w.players.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)));
  assert.equal(w.events.filter(e=>e.kind==='goal').length,w.score[0]+w.score[1]);
  row.gf=w.score[s];row.ga=w.score[1-s];return row;
}
if(process.argv[1]?.endsWith('/formation-report.mjs')) {
  const first=Number(process.argv[2]??1),last=Number(process.argv[3]??2);
  for(const formation of Object.keys(FORMATIONS)) {
    const totals={};
    for(let seed=first;seed<=last;seed++)for(const side of [0,1]) {
      const r=measure(formation,seed,side);
      for(const [k,v] of Object.entries(r)) totals[k]=(totals[k]??0)+v;
    }
    const {attackSamples:a,defSamples:d}=totals;
    console.log(JSON.stringify({formation,...totals,wideMean:totals.wide/(a||1),behindMean:totals.behind/(a||1),
      backAheadMean:totals.backAhead/(a||1),backDepthMean:totals.backDepth/(d||1)}));
  }
}
