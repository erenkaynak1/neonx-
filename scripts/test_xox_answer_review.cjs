const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('side-games/football-xox/game-v2.js', 'utf8');
function element(tag, cls, html) {
  return {tag, cls, html, children: [], hidden: false, attrs: {},
    classList: {add() {}, toggle() {}},
    removeAttribute(key) { delete this.attrs[key]; },
    querySelector() { return this.children.find(x => x.cls === 'answerCount'); },
    append(...nodes) { nodes.forEach(node => { node.remove = () => { this.children = this.children.filter(child => child !== node); }; this.children.push(node); }); },
    appendChild(node) { this.children.push(node); return node; },
    setAttribute(key, value) { this.attrs[key] = value; },
    get childElementCount() { return this.children.length; }};
}
const players = JSON.parse(fs.readFileSync('side-games/data/master/xox-players.json'));
// `window` without NXAds: on the web the answers open without a rewarded ad
const context = vm.createContext({window: {}, PLAYERS: players, E: element, B: (text, primary, onclick) => Object.assign(element('button'), {textContent:text, onclick}), esc: value => value});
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
assert(vm.runInContext('remainingAnswers(g,1).some(p=>p.id===SAMPLE_ID)', context));
function draw() {
  const cells=Array.from({length:9},()=>element('button'));
  context.grid={querySelectorAll:()=>cells,classList:{toggle(){}}};
  context.container=element('div');
  vm.runInContext('appendAnswerReview(container,g,grid)',context);
  return {cells,button:context.container.children[0]};
}
game.over=false;
assert.equal(draw().button,undefined);
game.over=true;
const {cells,button}=draw();
assert.equal(button.textContent,'Cevapları Gör');
assert(cells.every(c=>c.disabled));
button.onclick();
assert.equal(button.attrs['aria-pressed'],'true');
assert(cells.every(c=>!c.disabled && c.children.length===1 && c.attrs['aria-haspopup']==='dialog'));
assert.equal(Number(cells[1].children[0].html), Number(cells[0].children[0].html)+1);
button.onclick();
assert(cells.every(c=>c.disabled && !c.children.length && !c.onclick));
button.onclick();
assert(draw().cells.every(c=>!c.disabled));
game.matchRound='test-2';
assert(draw().cells.every(c=>c.disabled));
game.board.fill({playerId:SAMPLE_ID,mark:'X'});
const full=draw();
full.button.onclick();
assert(full.cells.every(c=>!c.disabled && c.children.length===1));
console.log('PASS: used players, own answer, game-over gate, counts, hide, refresh, new round and full board');
