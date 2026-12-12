import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeBall, kick, stepBall} from '../draft-xi/ui/mac/fizik.mjs';

const b = makeBall();
Object.assign(b, {x:20, y:20, z:0});
kick(b, {x:60, y:60}, 2, 'air', 4);
stepBall(b, 1);
assert.equal(b.z, 4);
assert.notEqual(b.x, 40);
stepBall(b, 1);
assert.deepEqual([b.x,b.y,b.z], [60,60,0]);
const other = structuredClone(b);
stepBall(b, .1);
for (let i=0;i<5;i++) stepBall(other,.02);
assert.ok(Math.hypot(b.x-other.x,b.y-other.y)<1e-8);

const load = path => readFileSync(new URL('../side-games/fethet/'+path, import.meta.url),'utf8');
const code = load('fethet-game-v2.js');
const filter = Function(code.slice(code.indexOf('function consistentQuestions'),code.indexOf('async function load()'))+'return consistentQuestions')();
const rows = JSON.parse(load('data/questions.json')).questions;
const valid = filter(rows);
assert.ok(!valid.some(r=>r.q==='Luis Suárez kaç A milli maça çıktı?'));
for(const type of new Set(rows.map(r=>r.type))) assert.ok(valid.some(r=>r.type===type),type);
assert.ok(valid.length>rows.length*.97);
console.log(valid.length, 'valid of', rows.length);
