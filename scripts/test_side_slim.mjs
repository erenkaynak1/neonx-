// İnce oyuncu dosyaları (scripts/build_side_slim.py) ve onları indikçe çözen okuyucu (side-games/player-pool-v1.js):
// her oyuncunun her değeri, tam dosyaya oyunun kendi ortak kariyer kuralı (shared-career-v1.js) uygulanınca çıkanla aynı mı.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = (p) => fs.readFileSync('side-games/' + p, 'utf8'), json = (p) => JSON.parse(read(p));
const window = {};
const ortam = (fetch) => ({ window, fetch, performance, setTimeout, MessageChannel, TextDecoder });
// bayt parçaları harflerin ortasından bölünür, gerçek indirmede olduğu gibi
const akis = (b, boy) => { let i = 0; return new Response(new ReadableStream({ pull(c) { if (i >= b.length) c.close(); else c.enqueue(new Uint8Array(b.subarray(i, i += boy))); } })); };
const yukle = async (yol, cevap, secenek) => { vm.runInNewContext(read('player-pool-v1.js'), ortam(async () => cevap(Buffer.from(read(yol))))); return JSON.parse(JSON.stringify(await window.loadPlayerRows(yol, secenek))); };

vm.runInNewContext(read('shared-career-v1.js'), { window, fetch: async (u) => ({ ok: true, json: async () => json(u.split('?')[0].replace('../', '')) }) });
const { records } = await window.NXCareer.load();
const kariyerli = (yol, tur) => window.NXCareer.apply(json(yol), tur, records);
const bosluksuz = (p, haric = []) => Object.fromEntries(Object.entries(p).filter(([k, v]) => v != null && !haric.includes(k)));
const esit = (ad, ince, tam, haric) => {
  assert.equal(ince.length, tam.length, ad);
  for (let i = 0; i < tam.length; i++) assert.deepEqual(ince[i], bosluksuz(tam[i], haric), `${ad} #${i} ${tam[i].name || tam[i].n}`);
  console.log('Tarayıcıda okunan', ad, tam.length, 'oyuncu, tam dosyayla aynı');
};
const parca = (b) => akis(b, 65537);
esit('XOX', await yukle('data/master/xox-players.slim.json', parca), json('data/master/xox-players.json'), ['status', 'nationalTeam']);
const twin = ['id', 'name', 'recognition_score', 'status', 'height_cm', 'weight_kg', 'birth_date', 'club_count', 'trophies', 'career_goals', 'career_assists', 'career_appearances'];
esit('Kariyer İkizi', await yukle('career-twin/data/players.slim.json', parca), kariyerli('career-twin/data/players.json', 'twin').map((p) => Object.fromEntries(twin.map((k) => [k, p[k]]))));
esit('Higher or Lower', await yukle('higher-lower/data/players.slim.json', parca), kariyerli('higher-lower/data/players.json', 'higher'));
const ROL = { Goalkeeper: 'goalkeeper', Defender: 'defender', Midfield: 'midfield', Attack: 'attack' };
for (const [rol, slug] of Object.entries(ROL)) {
  const tam = kariyerli(`en11/data/players-${slug}.json`, 'en11'); assert.ok(tam.every((p) => p.id && p.name && p.position === rol));
  esit('EN 11 ' + rol, await yukle(`en11/data/players-${slug}.slim.json`, parca, { each: (p) => { p.position = rol; } }), tam, ['verifiedCorrection']);   // kaynak notu; düzeltme açılışta corrections.json'dan yeniden uygulanır
}

// Dosyanın öteki biçimleri: satırlara bölünmemiş eski dosya, akış desteklemeyen tarayıcı, çok küçük parçalar, bozuk dosya
const yol = 'higher-lower/data/players.slim.json', dogru = await yukle(yol, parca);
const tekSatir = (b) => Buffer.from(JSON.stringify(JSON.parse(b)));
for (const [ad, cevap] of [['tek satır', (b) => akis(tekSatir(b), 9973)], ['tek satır ve satır sonu', (b) => akis(Buffer.concat([tekSatir(b), Buffer.from('\n')]), 9973)], ['akışsız', (b) => ({ ok: true, json: async () => JSON.parse(b) })], ['ufak parçalar', (b) => akis(b, 331)]])
  assert.deepEqual(await yukle(yol, cevap), dogru, ad);
const bozuk = (d) => () => akis(Buffer.from(typeof d === 'string' ? d : JSON.stringify(d)), 50);
for (const d of [{ keys: ['id', 'name'], rows: [] }, { keys: ['id', 'name'], rows: [[1]] }, { keys: ['name'], rows: [['a']] }, { keys: ['id', 'name', '__proto__'], rows: [[1, 'a', {}]] }, '{"keys":["id","name"],"rows":[\n[1,"a"],\n[2,"b"', '{"keys":["id","name"],"rows":[\n[1,"a"],\n', '{"keys":["id","name"],"rows":[\n[1,"a"]', 'yok'])
  await assert.rejects(yukle(yol, bozuk(d)), undefined, JSON.stringify(d).slice(0, 60));
await assert.rejects(yukle(yol, () => new Response('', { status: 404 })));
await assert.rejects(yukle(yol, (b) => akis(b.subarray(0, b.lastIndexOf(10, b.length / 2) + 1), 65537)), /eksik/, 'satır sonunda yarıda kesilen dosya tam sayılıyor');

// EN 11 dört mevkiyi birer kez ve maçtan önce yükler
const en = read('en11/index.html'), s = en.slice(en.indexOf('function loadRolePool'), en.indexOf('function metricReady'));
let n = 0;
const prepare = vm.runInNewContext(s + ';prepareRoles', {
  ROLE_POOL_FILE: ROL, S: { poolByRole: {}, poolLoads: {} }, norm: (x) => x,
  window: { NX_EN11: { applyCorrections: async () => {} }, loadPlayerRows: async (p) => { assert.match(p, /^\.\/data\/players-(goalkeeper|defender|midfield|attack)\.slim\.json$/); n++; return [{ id: n, name: 'player' }]; } },
});
await Promise.all([prepare(), prepare()]); assert.equal(n, 4);
assert.ok(en.indexOf('await prepareRoles()', en.indexOf('async function startLocal')) < en.indexOf('S.game=makeGame'));
assert.match(en, /if\(AUTO\)\{await prepareRoles\(\);pickRandomMetric\(\);if\(AUTO.role/);
console.log('EN 11 dört rol birer kez hazırlandı');

await import('./test_shared_career.mjs');
