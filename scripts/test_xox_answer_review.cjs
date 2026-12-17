const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('side-games/football-xox/game-v2.js', 'utf8');
function element(tag, cls, html) {
  return {tag, cls, html, children: [], hidden: false, attrs: {},
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); return node; },
    setAttribute(key, value) { this.attrs[key] = value; },
    get childElementCount() { return this.children.length; }};
}
const players = JSON.parse(fs.readFileSync('side-games/data/master/xox-players.json'));
const context = vm.createContext({PLAYERS: players, E: element, B: (text, primary, onclick) => Object.assign(element('button'), {textContent:text, onclick}), esc: value => value});
vm.runInContext(source.slice(source.indexOf('  function matches('), source.indexOf('  function conditionKey(')) + source.slice(source.indexOf('  let revealedAnswerRound'), source.indexOf('  function renderGame(')), context);
// Any real nationality + club pair from the current pool (the pool refreshes weekly, so no hard-coded player).
const sample = players.find(p => p.nationality && p.clubs && p.clubs.length && p.status === 'active');
assert(sample, 'pool needs an active player with nationality and clubs');
const game = {over: true, matchRound: 'test-1', used: [], board: Array(9).fill(null), challenge: {rows: Array(3).fill({type:'nationality',value:sample.nationality}),cols: Array(3).fill({type:'club',value:sample.clubs[0]})}};
context.g = game;
const SAMPLE_ID = sample.id;
context.SAMPLE_ID = SAMPLE_ID;
assert(vm.runInContext('remainingAnswers(g,0).some(p=>p.id===SAMPLE_ID)', context));
game.used = [SAMPLE_ID];
assert(!vm.runInContext('remainingAnswers(g,0).some(p=>p.id===SAMPLE_ID)', context));
game.used=[]; game.board[1]={playerId:SAMPLE_ID,mark:'X'};
assert(!vm.runInContext('remainingAnswers(g,0).some(p=>p.id===SAMPLE_ID)', context));
assert.equal(vm.runInContext('remainingAnswers(g,1).length', context),0);
game.over=false;
const hidden=element('div');context.container=hidden;vm.runInContext('appendAnswerReview(container,g)',context);assert.equal(hidden.children.length,0);
game.over=true;
const review=element('div');context.container=review;vm.runInContext('appendAnswerReview(container,g)',context);
const [button,panel]=review.children;
assert.equal(button.textContent,'Cevapları Gör');assert(panel.hidden);button.onclick();assert(!panel.hidden);assert.equal(panel.children.length,9);assert.equal(button.attrs['aria-expanded'],'true');button.onclick();assert(panel.hidden);
button.onclick();const refreshed=element('div');context.container=refreshed;vm.runInContext('appendAnswerReview(container,g)',context);assert(!refreshed.children[1].hidden);
game.matchRound='test-2';const next=element('div');context.container=next;vm.runInContext('appendAnswerReview(container,g)',context);assert(next.children[1].hidden);
game.board.fill({playerId:SAMPLE_ID,mark:'X'});const full=element('div');context.container=full;vm.runInContext('appendAnswerReview(container,g)',context);assert.equal(full.children.length,1);assert.equal(full.children[0].cls,'hint');
// The reward gate is tested independently from a real ad provider.
(async()=>{
 game.board=Array(9).fill(null);game.matchRound='reward-1';
 context.S={game};context.render=()=>{};let result='dismissed',calls=0;
 context.NX_REWARDED_ADS={enabled:true,request:async()=>{calls++;return result}};
 const draw=()=>{const c=element('div');context.container=c;vm.runInContext('appendAnswerReview(container,g)',context);return c};
 let c=draw();assert.equal(c.children[0].textContent,'Reklam İzle · Cevapları Gör');assert(c.children[1].hidden);assert.equal(c.children[1].children.length,0);
 await c.children[0].onclick();c=draw();assert(c.children[1].hidden);
 result='unavailable';await c.children[0].onclick();c=draw();assert(c.children[1].hidden);
 result='viewed';await c.children[0].onclick();c=draw();assert(!c.children[1].hidden);assert.equal(c.children[1].children.length,10);
 await c.children[0].onclick();assert(c.children[1].hidden);await c.children[0].onclick();assert(!c.children[1].hidden);assert.equal(calls,3);
 game.matchRound='reward-2';c=draw();assert(c.children[1].hidden);assert.equal(c.children[1].children.length,0);
 console.log('PASS: eligibility, ordinary review, reward completion only, dismissal, no-fill, reopen, new round');
})().catch(e=>{console.error(e);process.exitCode=1});
