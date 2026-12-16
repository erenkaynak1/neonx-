const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const no = () => {};
const el = () => ({
  classList: { add: no, remove: no }, style: {}, textContent: '',
  getBoundingClientRect() { return { left: 0, top: 0, width: 12, height: 12 }; },
  insertAdjacentHTML: no, querySelector: el
});

function testGame() {
  const audio = [], timers = [], mem = new Map();
  const app = { querySelector: el, querySelectorAll: () => [] };
  const env = {
    document: { getElementById: id => id === 'app' ? app : el(), body: { appendChild: no }, createElement: el },
    window: { NXFX: { playSound: n => audio.push(n), winnerSound: () => audio.push('winner'), burst: no } },
    localStorage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) },
    navigator: {}, performance: { now: () => 0 },
    matchMedia: () => ({ matches: true }),
    setTimeout: (f, ms) => timers.push({ f, ms }),
  };
  const source = read('side-games/higher-lower/hl-game-v1.js');
  const marker = '  init();';
  assert(source.includes(marker));
  vm.runInNewContext(source.replace(marker, '  globalThis.game = { S, pick, gameOver, QUESTIONS };'), env);
  const { S, pick, gameOver, QUESTIONS } = env.game;
  const prep = (streak = 0) => Object.assign(S, {
    screen: 'game', busy: false, q: QUESTIONS[0], streak,
    stay: { id: 1, caps: 50 }, chal: { id: 2, caps: 20 }
  });
  const tick = ms => {
    const i = timers.findIndex(t => t.ms === ms);
    assert(i >= 0, `missing ${ms} ms timer`);
    timers.splice(i, 1)[0].f();
  };
  prep(); pick(1); pick(1);
  assert.equal(timers.filter(t => t.ms === 950).length, 1);
  assert.deepEqual(audio, []);
  tick(950);
  assert.deepEqual(audio, ['answer']);
  prep(1); pick(2); tick(950); tick(1500);
  assert.deepEqual(audio, ['answer', 'wrong', 'record']);
  prep(1); gameOver(false);
  assert.deepEqual(audio, ['answer', 'wrong', 'record']);
  prep(1); gameOver(true);
  assert.deepEqual(audio, ['answer', 'wrong', 'record', 'winner']);
}

function testInvites() {
  const sound = [], toasts = [], db = new Map(), seen = new Set();
  const source = read('social/neon-social-safe-v4.js');
  const block = source.slice(source.indexOf('function bindNotifications('), source.indexOf('// Internal transport id'));
  const env = {
    state: {}, document: { hidden: false },
    window: { NXFX: { playSound: x => sound.push(x) } },
    ref: (_, p) => p, onValue: (p, listener) => {
      db.set(p, data => listener({ val: () => data }));
      return () => db.delete(p);
    },
    ensureBadgeTarget: no,
    seen: (type, uid, id) => {
      const key = JSON.stringify([type, uid, id]);
      if (seen.has(key)) return true;
      seen.add(key); return false;
    },
    toast: title => toasts.push(title),
  };
  vm.runInNewContext(block + '\nbindNotifications({uid:"t"});', env);
  const invites = () => db.get('social/partyInvites/t');
  invites()({ pending: {} });
  assert.deepEqual(sound, []);
  invites()({ pending: {}, fresh: {} });
  invites()({ pending: {}, fresh: { fromName: 'changed' } });
  assert.deepEqual(sound, ['invite']);
  env.document.hidden = true;
  invites()({ hidden: {} });
  env.document.hidden = false;
  invites()({ hidden: {} });
  assert.deepEqual(sound, ['invite']);
  assert.equal(toasts.length, 3);
  env.bindNotifications({ uid: 't' });
  invites()({ anotherPending: {} });
  assert.deepEqual(sound, ['invite']);
}

testGame();
testInvites();
console.log('Higher or Lower reveal, rapid tap, wrong, record, tie, and invite baseline, duplicate, hidden, and rebind passed.');
