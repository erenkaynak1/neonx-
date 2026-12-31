// Same attributes, role, tactic and seed; change only squad links on one side.
// Opponent is identical between trials. Each side receives both treatments.
import { fixture } from './squads.mjs';
import { session } from './session.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { strict as assert } from 'node:assert';
const first = Number(process.argv[2] ?? 1), last = Number(process.argv[3] ?? 12);
const teams = fixture();
function linked(team, high) {
  return { ...team, players: Object.fromEntries(Object.entries(team.players).map(([slot,p],i) => {
    const tag = high ? 'common' : String(i);
    return [slot, {...p, club: 'club-'+tag, nation: 'nation-'+tag, league:'league-'+tag, former:['former-'+tag]}];
  })) };
}
const totals = {};
for (let seed=first;seed<=last;seed++) for (const s of [0,1]) for (const high of [false,true]) {
  const squads=teams.map((team,i)=>i===s?linked(team,high):team);
  const sim=session({home:squads[0],away:squads[1],seed,tacticHome:planTaktik(s===0?'dengeli':'pres'),tacticAway:planTaktik(s===1?'dengeli':'pres')});
  assert.ok(sim.advance(sim.end));
  const {w,T}=sim, stats=T[s];
  const row=totals[high?'linked':'unlinked'] ??= {matches:0,passes:0,received:0,combinationPasses:0,pressuredPasses:0,pressuredReceived:0,shots:0,gf:0,ga:0};
  row.matches++; row.passes+=stats.passes;row.received+=stats.passesOk;row.shots+=stats.shots;
  row.gf+=w.score[s];row.ga+=w.score[1-s];
  for(const [i,e] of w.events.entries()) {
    if(e.kind!=='pass'||w.players[e.player]?.s!==s||e.restart)continue;
    if(['oneTwo','thirdMan'].includes(e.pattern))row.combinationPasses++;
    if(e.cross||!(e.pressure>.25))continue;
    row.pressuredPasses++;
    const next=w.events.slice(i+1).find(q=>['receive','intercept','heavy','out','deflect','offside','tackle','pass','clearance','goal','loose','keeper'].includes(q.kind));
    if(next?.kind==='receive'&&next.player===e.to&&next.from===e.player)row.pressuredReceived++;
  }
}
for(const row of Object.values(totals)) {
  row.completionPct=100*row.received/(row.passes||1);
  row.pressuredPct=100*row.pressuredReceived/(row.pressuredPasses||1);
}
console.table(totals);
