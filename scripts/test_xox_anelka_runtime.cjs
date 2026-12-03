'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const data = name => JSON.parse(fs.readFileSync(path.join(root,'side-games/data/master',name),'utf8'));
const source = name => fs.readFileSync(path.join(root,'side-games/football-xox',name),'utf8');
const players = data('xox-players.json');
const anelka = players.find(p => p.id === 3226);
assert(anelka);
const corrections = data('xox-player-corrections.json');
const supplement = data('xox-club-supplement.json');
const fetch = async url => new Response(JSON.stringify(
  url.includes('corrections') ? corrections : url.includes('supplement') ? supplement : [anelka]
), {headers:{'content-type':'application/json'}});
const window = {fetch};
const context = vm.createContext({window, Response, Headers, console});
vm.runInContext(source('xox-data-integrity-v1.js'), context);
(async () => {
  const response = await window.fetch('../data/master/xox-players.json');
  const [p] = await response.json();
  const matchesSource = source('game-v2.js').split('\n').find(l=>l.trim().startsWith('function matches('));
  assert(matchesSource);
  const matches = vm.runInContext('('+matchesSource.trim()+')', context);
  for (const club of corrections.players['3226'].addClubs) assert(matches(p,{type:'club',value:club}),club);
  for (const league of corrections.players['3226'].addLeagues) assert(matches(p,{type:'league',value:league}),league);
  assert(matches(p,{type:'nationality',value:'Fransa'}));
  assert(!matches(p,{type:'club',value:'Galatasaray'}));
  assert(!matches(p,{type:'league',value:'Bundesliga'}));
  assert(window.NX_XOX_DATA_INTEGRITY.verifiedCorrections >= 1);
  console.log('Anelka: production runtime accepts all verified criteria; negative cases rejected.');
})().catch(error=>{console.error(error);process.exitCode=1});
