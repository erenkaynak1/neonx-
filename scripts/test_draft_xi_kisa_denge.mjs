// Deterministic smoke sample, not a calibration target. Each plan plays every
// other plan on both sides with the same seed and two fixed squads.
import assert from 'node:assert/strict';
import { simulateMatch } from '../draft-xi/engine/match.mjs';
import { SQUADS, BY_ID } from '../draft-xi/engine/sample-players.mjs';
import { buildState, createStats } from '../draft-xi/ui/mac/durum.mjs';
import { PLANLAR, planTaktik } from '../draft-xi/ui/ortak.mjs';

const squad = key => {
  const {name, formation, slots} = SQUADS[key];
  return {name, formation, players: Object.fromEntries(Object.entries(slots).map(([s,id]) => [s,BY_ID[id]]))};
};
const plans = PLANLAR.map(([id]) => id);
assert.equal(new Set(plans).size, plans.length);
const shares = [];
let matches = 0;
for (const [i,a] of plans.entries()) for (const b of plans.slice(i+1)) {
  const shots = [0,0], goals = [0,0], seed = 9100 + matches;
  for (const swap of [0,1]) {
    const [h,w] = swap ? [b,a] : [a,b];
    const r = simulateMatch({home:squad('A'), away:squad('B'), seed, frames:true,
      tacticHome:planTaktik(h), tacticAway:planTaktik(w)});
    const S = buildState(r), screen = createStats(S);
    screen.add(S.E.length-1);
    for (const side of [0,1]) {
      const team = r.stats[side];
      for (const key of ['shots','onTarget','goals','passes','passesOk','corners','offsides','fouls','yellows','reds']) {
        assert.equal(screen.T[side][key], team[key], [seed,h,w,side,key].join(' '));
      }
      shots[side ^ swap] += team.shots;
      goals[side ^ swap] += team.goals;
      for (const key of ['shots','onTarget']) {
        const sum = S.lineup[side].reduce((v,p) => v + (screen.P[p.id]?.[key] || 0), 0);
        assert.equal(sum, team[key], [seed,h,w,side,key,'oyuncu toplamı'].join(' '));
      }
      const scored = S.lineup[side].reduce((v,p) => v + (screen.P[p.id]?.goals || 0), 0);
      const own = S.lineup[1-side].reduce((v,p) => v + (screen.P[p.id]?.ownGoals || 0), 0);
      assert.equal(scored + own, team.goals, [seed,h,w,side,'gol toplamı'].join(' '));
      if (team.shots) {
        const top = Math.max(...S.lineup[side].map(p => screen.P[p.id]?.shots || 0));
        assert.ok(top > 0 && top <= team.shots);
        shares.push(top/team.shots);
      }
    }
    matches++;
  }
  console.log(a,b,'iki maç toplam şut',shots,'gol',goals);
}
assert.ok(matches > 0 && shares.length > 0);
shares.sort((a,b) => a-b);
const mid = shares.length/2;
console.log(matches,'maç · en yüksek bireysel şut payı medyanı %' +
  (50*(shares[Math.floor(mid)] + shares[Math.ceil(mid)-1])).toFixed(2));
