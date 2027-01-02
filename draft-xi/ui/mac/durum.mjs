// Draft XI 2D — game state (prompt §1 Game State, §10 statistics).
// Built once from the engine result: the event log with each event's ball and player positions (normalized), who
// holds the ball after every event, possession chains, live team and player statistics (counted only from engine
// events, so the screen can never show something that did not happen) and the highlight reel the director plays.
import { fromEngine } from './saha.mjs?v=2';
import { FORMATIONS } from '../../engine/formations.mjs?v=3';

// who has the ball once the event is over (null: the ball is in flight or dead)
const HOLDER_AFTER = { possession: 'p', pass: 'to', through: 'to', carry: 'p', dribble: 'p', tackle: 'p', intercept: 'p', press_win: 'p',
  aerial: 'p', second_ball: 'p', loose_ball: 'p', keeper_rush: 'p', corner: 'p', corner_short: 'p', lost_control: 'by', claim: 'p' };

export function buildState(r) {
  const E = r.events.filter((e) => e.type !== 'ratings');
  const F = r.frames.slice(0, E.length).map((f) => ({
    t: f.t / 10, b: fromEngine(f.b[0], f.b[1]),
    p: f.p.map((team) => team.map((q) => (q ? fromEngine(q[0], q[1]) : null))),
  }));
  // the engine hands over its lineup as it is at the final whistle: after a red card the most attacking man has taken
  // the sent-off player's place (mevki) — the screen used that from the first minute (a striker drawn as a right-back
  // all match). The lineup starts from the formation's own positions; the changes are replayed when they happen
  // (`changes`, applied by the director). `pos` is the formation slot a man's shape comes from (his shirt keeps `slot`).
  const lineup = r.teams.map((tm) => {
    const tpl = Object.fromEntries((FORMATIONS[tm.formation] || []).map((s) => [s[0], s[2]]));
    return tm.lineup.map((pl) => ({ ...pl, mevki: tpl[pl.slot] || pl.mevki, mevki0: tpl[pl.slot] || pl.mevki, pos: pl.slot }));
  });
  const where = {};
  lineup.forEach((list, side) => list.forEach((pl, i) => { where[pl.id] = { side, i }; }));
  const changes = lineupChanges(r, E, lineup, where);
  // holder and side in possession after each event
  const holder = new Array(E.length).fill(null), poss = new Array(E.length).fill(null);
  let h = null, ps = 0;
  E.forEach((e, k) => {
    const key = HOLDER_AFTER[e.type];
    if (key && e[key] && where[e[key]]) h = e[key];
    else if (['pass_bad', 'clear', 'shot', 'cross', 'cross_bad', 'miss', 'goal', 'post', 'block', 'save', 'foul', 'offside', 'half_time', 'full_time', 'chase_lost', 'cross_block', 'punch'].includes(e.type)) h = e.type === 'save' && (e.kind === 'hold' || (e.kind === 'penalty' && !e.parry)) ? e.p : null;
    if (h) ps = where[h].side; else if (e.team != null) ps = e.type === 'intercept' || e.type === 'tackle' ? e.team : ps;
    holder[k] = h; poss[k] = ps;
  });
  // possession chains: a new chain whenever the side in possession changes or play restarts
  const chain = new Array(E.length).fill(0);
  let c = 0;
  E.forEach((e, k) => { if (k && (poss[k] !== poss[k - 1] || (e.type === 'possession' && ['kickoff', 'freekick', 'goalkick', 'corner'].includes(e.how)))) c++; chain[k] = c; });
  return { r, E, F, lineup, where, holder, poss, chain, changes, names: r.teams.map((t) => t.name), tactic: r.teams.map((t) => ({ ...(t.tactic || {}) })) };
}

// position changes during the match, in event order: a 'reshape' (the most attacking man drops into a sent-off
// player's place: his mevki and formation slot) and a keeper sent off (an outfield player goes in goal; the engine
// logs no reshape for that, only his mevki at the end)
function lineupChanges(r, E, lineup, where) {
  const cur = lineup.map((list) => list.map((pl) => ({ mevki: pl.mevki, pos: pl.pos })));
  const endMevki = r.teams.map((tm) => tm.lineup.map((pl) => pl.mevki));
  const out = [], off = new Set();
  E.forEach((e, k) => {
    if (e.type === 'foul' && e.card === 'red' && where[e.p]) {
      const { side, i } = where[e.p];
      off.add(e.p);
      if (cur[side][i].mevki === 'GK') {
        const j = endMevki[side].findIndex((m, n) => m === 'GK' && n !== i && cur[side][n].mevki !== 'GK' && !off.has(lineup[side][n].id));
        if (j >= 0) { cur[side][j] = { mevki: 'GK', pos: cur[side][i].pos }; out.push({ k, side, i: j, ...cur[side][j] }); }
      }
    } else if (e.type === 'reshape' && where[e.p]) {
      const { side, i } = where[e.p];
      const gone = lineup[side].findIndex((pl, n) => n !== i && cur[side][n].pos === e.into);
      cur[side][i] = { mevki: gone >= 0 ? cur[side][gone].mevki : cur[side][i].mevki, pos: e.into || cur[side][i].pos };
      out.push({ k, side, i, ...cur[side][i] });
    }
  });
  return out;
}
/** Put the lineup (mevki and formation slot) in the state it is in after event k (changes up to k, in order). */
export function applyChanges(S, lineup, k) {
  for (const c of S.changes || []) {
    if (c.k > k) break;
    const pl = lineup[c.side][c.i];
    pl.mevki = c.mevki; pl.pos = c.pos;
  }
}

/** Live statistics: call add(k) once for every event, in order. */
export function createStats(S) {
  const team = () => ({ possession: 0, passes: 0, passesOk: 0, shots: 0, onTarget: 0, goals: 0, dribbles: 0, wins: 0, losses: 0,
    fouls: 0, yellows: 0, reds: 0, corners: 0, offsides: 0, saves: 0 });
  const T = [team(), team()];
  const P = {};
  const pl = (id) => (P[id] ||= { passes: 0, passesOk: 0, shots: 0, onTarget: 0, goals: 0, assists: 0, dribbles: 0, wins: 0, losses: 0, fouls: 0, saves: 0 });
  const sideOf = (id) => S.where[id]?.side;
  let done = -1;
  function add(k) {
    if (k <= done) return;
    for (let j = done + 1; j <= k; j++) one(j);
    done = k;
  }
  function one(k) {
    const e = S.E[k], next = S.E[k + 1];
    if (next && S.poss[k] != null && e.type !== 'half_time') T[S.poss[k]].possession += Math.max(0, next.t - e.t);
    const s = e.team, p = e.p;
    switch (e.type) {
      case 'pass': T[s].passes++; T[s].passesOk++; pl(p).passes++; pl(p).passesOk++; break;  // through balls are counted apart (as in the engine)
      case 'pass_bad': T[s].passes++; T[s].losses++; pl(p).passes++; pl(p).losses++; break;
      case 'intercept': T[s].wins++; pl(p).wins++; if (e.from && e.kind !== 'through' && sideOf(e.from) != null) { const o = sideOf(e.from); T[o].passes++; T[o].losses++; pl(e.from).passes++; pl(e.from).losses++; } break;
      case 'tackle': case 'press_win': T[s].wins++; pl(p).wins++; if (e.on && sideOf(e.on) != null) { T[sideOf(e.on)].losses++; pl(e.on).losses++; } break;
      case 'lost_control': T[s].losses++; pl(p).losses++; if (e.by && sideOf(e.by) != null) { T[sideOf(e.by)].wins++; pl(e.by).wins++; } break;
      case 'dribble': T[s].dribbles++; pl(p).dribbles++; break;
      case 'cross_bad': T[s].losses++; pl(p).losses++; break;
      case 'shot': T[s].shots++; pl(p).shots++; break;
      case 'post': case 'miss': if (e.shotType === 'fk' || e.shotType === 'pen') { T[s].shots++; pl(p).shots++; } break;   // direct free kicks and penalties have no 'shot' event
      case 'goal': if (e.own) { T[s].goals++; pl(p).ownGoals = (pl(p).ownGoals || 0) + 1; break; }   // 0.7: own goal (p: the defender)
        if (e.shotType === 'fk' || e.shotType === 'pen') { T[s].shots++; pl(p).shots++; }
        T[s].goals++; T[s].onTarget++; pl(p).goals++; pl(p).onTarget++; if (e.assist && sideOf(e.assist) === s) pl(e.assist).assists++; break;
      case 'save': T[s].saves++; pl(p).saves++;
        if (e.kind === 'fk') {
          T[1 - s].shots++; T[1 - s].onTarget++;
          if (e.by != null) { pl(e.by).shots++; pl(e.by).onTarget++; }
        }
        else if (e.by && sideOf(e.by) != null) { const o = sideOf(e.by); T[o].onTarget++; pl(e.by).onTarget++; if (e.kind === 'penalty') { T[o].shots++; pl(e.by).shots++; } }
        break;
      case 'foul': T[s].fouls++; pl(p).fouls++; if (e.card === 'yellow') T[s].yellows++; if (e.card === 'red') T[s].reds++; break;
      case 'corner': case 'corner_short': T[s].corners++; break;
      case 'offside': T[s].offsides++; break;
      default: break;
    }
  }
  return { add, T, P, get done() { return done; } };
}

// ── highlight reel (prompt §11: decide what to show once, not every frame) ──
// A match logs ~1,300 events; the reel shows the moments that matter in full, at a watchable pace: every goal,
// penalty and red card, then shots, big chances, corners and cards by importance until the time budget is used.
// Each highlight starts a few moves before its key event (inside the same attack) so the build-up is visible.
const OUT_CAUSE = new Set(['cross_bad', 'cross_block', 'save', 'block', 'clear', 'miss']);
const PASSY = new Set(['pass', 'through', 'pass_bad', 'cross', 'corner_short']);
const RESTART = new Set(['freekick', 'goalkick', 'goalkick_short', 'goalkick_long', 'throw', 'corner', 'keeper']);
const WEIGHT = { goal: 100, save: 40, post: 45, miss: 28, block: 22, through: 14, corner: 10, offside: 6, keeper_rush: 12 };
export function highlights(S, { budget = 300, lead = 6 } = {}) {
  const { E, chain } = S;
  const cand = [];
  E.forEach((e, k) => {
    let w = WEIGHT[e.type] || 0;
    if (e.type === 'foul' && e.card === 'red') w = 60;
    else if (e.type === 'foul' && e.card === 'yellow') w = 9;
    if (e.type === 'shot' && e.shotType === 'pen') w = 80;
    if (!w) return;
    // an outcome (save, miss, post, block, goal) belongs to the shot just before it: the attack is anchored there
    let anchor = k;
    if (['save', 'miss', 'post', 'block', 'goal'].includes(e.type) && E[k - 1]?.type === 'shot') anchor = k - 1;
    // a corner is shown from what put the ball out (blocked or wild cross, parried or blocked shot, clearance)
    if (e.type === 'corner' && k > 0) { anchor = k - 1; if (OUT_CAUSE.has(E[anchor].type) && E[anchor - 1]?.type === 'shot') anchor--; }
    // start: the build-up inside the same attack, counted in passes (`lead` passes, at most twice as many events), back
    // to the duel or interception that won the ball when it is that close; a very short attack also shows how it was won
    let a = anchor, passes = 0;
    const wall = (x) => ['half_time', 'goal', 'full_time'].includes(x.type) || (x.type === 'possession' && x.how === 'kickoff');
    // (the anchor can itself be a goal: penalties, direct free kicks and own goals have no shot event before them. It was
    // taken for a wall, so those goals were shown without the foul, the cross or the move that led to them)
    const blocked = () => wall(E[a - 1]) || (a !== anchor && wall(E[a]));
    while (a > 0 && anchor - a < lead * 2 && passes < lead && chain[a - 1] === chain[anchor] && !blocked()) { a--; if (PASSY.has(E[a].type)) passes++; }
    // a short attack: keep going back through how the ball was won (the other side's move that broke down, the tackle
    // or interception that ended it), so a highlight has a passing move and a duel in it, not just the last touches;
    // a restart (free kick, goal kick, throw-in, corner) is a natural start
    const restart = (x) => x.type === 'possession' && RESTART.has(x.how);
    while (a > 0 && anchor - a < lead * 2 && passes < lead && !blocked() && !restart(E[a])) { a--; if (PASSY.has(E[a].type)) passes++; }
    if (anchor - a < 2) while (a > 0 && anchor - a < 3 && !blocked()) a--;
    // end: the outcome and what follows it (a goal keeps the celebration and stops before the kick-off)
    let b = k;
    const stop = (x) => !x || ['half_time', 'full_time'].includes(x.type) || (x.type === 'possession' && x.how === 'kickoff');
    while (b + 1 < E.length && b - k < 4 && E[b + 1].t - E[k].t < 60 && E[b + 1].type !== 'possession' && !stop(E[b + 1])) b++;
    if (E[b + 1]?.type === 'possession' && !stop(E[b + 1]) && b - k < 4 && e.type !== 'goal') b++;
    cand.push({ a, b, k, w: w + (e.t > 52000 ? 4 : 0) });
  });
  const cost = (h) => 4 + (h.b - h.a + 1) * 2.2 + (E[h.k].type === 'goal' ? 7 : 0); // match seconds, roughly
  cand.sort((x, y) => y.w - x.w || x.k - y.k);
  const chosen = [];
  let used = 0;
  for (const h of cand) {
    if (chosen.some((c) => h.a <= c.b + 1 && h.b >= c.a - 1)) {   // overlaps: merge into the existing highlight
      const c = chosen.find((c2) => h.a <= c2.b + 1 && h.b >= c2.a - 1);
      if (h.w >= 40 || used + 3 < budget) { used -= cost(c); c.a = Math.min(c.a, h.a); c.b = Math.max(c.b, h.b); c.w = Math.max(c.w, h.w); used += cost(c); }
      continue;
    }
    if (h.w < 60 && used + cost(h) > budget) continue;
    chosen.push({ ...h }); used += cost(h);
  }
  chosen.sort((x, y) => x.a - y.a);
  // the opening kick-off is always shown briefly
  // both kick-offs (start of the match and of the second half) are always shown: teams lined up in their halves
  for (let k = 0; k < E.length; k++) {
    const x = E[k];
    if (x.type === 'possession' && x.how === 'kickoff' && (k === 0 || E[k - 1].type === 'half_time') && !chosen.some((c) => c.a <= k && k <= c.b)) {
      let b = k; while (b + 1 < E.length && b - k < 4 && !['goal', 'half_time', 'shot'].includes(E[b + 1].type)) b++;
      chosen.push({ a: k, b, k, w: 1 });
    }
  }
  chosen.sort((x, y) => x.a - y.a);
  // a highlight that grew while merging can reach into the next one: join them so no event is played twice
  const out = [];
  for (const h of chosen) {
    const last = out[out.length - 1];
    if (last && h.a <= last.b) { last.b = Math.max(last.b, h.b); if (h.w > last.w) { last.w = h.w; last.k = h.k; } }
    else out.push({ ...h });
  }
  return out;
}
