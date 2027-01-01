// Statik denetim: oyunu çalıştırmadan görülebilen hatalar.   node scripts/test_statik.mjs   (KAYNAK_KOK=başka çalışma ağacı)
//   1. Tanımsız ad: bir betiğin kullandığı, ama ne tarayıcıda ne kendisinde ne de aynı sayfadaki başka bir betikte olan ad.
//      Futbol XOX'ta misafiri odaya sokmayan hata buydu: `rt` tanımlı değildi ve yalnız çevrimiçi maçta çalışan bir satırdaydı.
//   2. Olmayan dosyadan ya da dışa aktarılmayan adla import.
//   3. Aynı dosyayı iki farklı ?v= etiketiyle çağıran sayfalar: dosya iki kez iner, biri eski kalabilir.
//   4. ESLint'in yalnız gerçek hataları bulan kuralları (yinelenen anahtar, ulaşılamayan kod, sabite atama, hep aynı sonucu veren karşılaştırma…).
// Biçim ve üslup kuralı yoktur. Gereken tek araç eslint: npm install --no-save --package-lock=false --ignore-scripts eslint@10.16.0
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const { Linter } = createRequire(import.meta.url)('eslint');
const KOK = process.env.KAYNAK_KOK || join(dirname(fileURLToPath(import.meta.url)), '..');
const oku = (f) => readFileSync(join(KOK, f), 'utf8');

/** Derleme şablonu: içindeki yer tutucular doldurulmadan JavaScript değildir. */
const SABLON = new Set(['worker/hakem-worker.src.js']);
/** Tarayıcının bu depoda kullanılan adları. Yeni bir tarayıcı özelliği kullanan kod burada adını ekler; yazım hatası eklenmez. */
const TARAYICI = new Set(`window self globalThis top parent opener document location history navigator screen visualViewport performance crypto caches indexedDB localStorage sessionStorage
  console fetch alert confirm prompt open close focus blur scrollTo scrollY scrollX innerWidth innerHeight devicePixelRatio matchMedia getComputedStyle CSS print status origin isSecureContext
  addEventListener removeEventListener dispatchEvent postMessage setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback
  queueMicrotask structuredClone atob btoa reportError createImageBitmap getSelection event
  Event CustomEvent MessageEvent KeyboardEvent MouseEvent PointerEvent TouchEvent ErrorEvent StorageEvent PopStateEvent AbortController AbortSignal EventTarget MessageChannel BroadcastChannel
  Node NodeFilter Element HTMLElement HTMLImageElement HTMLInputElement HTMLDialogElement HTMLMediaElement HTMLAudioElement HTMLVideoElement HTMLCanvasElement HTMLLinkElement SVGElement Document
  DocumentFragment ShadowRoot Image Audio Option DOMParser DOMException DOMRect DOMMatrix Path2D OffscreenCanvas ImageData ImageBitmap CanvasRenderingContext2D CSSStyleSheet FontFace Range
  MutationObserver ResizeObserver IntersectionObserver PerformanceObserver Storage Animation KeyframeEffect ViewTransition
  URL URLSearchParams Headers Request Response FormData Blob File FileReader XMLHttpRequest WebSocket Worker SharedWorker EventSource TextEncoder TextDecoder
  ReadableStream WritableStream TransformStream CompressionStream DecompressionStream TextDecoderStream TextEncoderStream
  AudioContext webkitAudioContext OfflineAudioContext AudioBuffer AudioWorkletNode MediaRecorder MediaStream MediaMetadata SpeechSynthesisUtterance speechSynthesis SpeechRecognition webkitSpeechRecognition
  Notification WebAssembly customElements IdleDeadline`.split(/\s+/));
/** service worker */
const ISCI = new Set(['clients', 'registration', 'skipWaiting', 'importScripts']);
const NODE = new Set(['process', 'Buffer', 'global', 'setImmediate', 'clearImmediate', 'require', 'module', 'exports', '__dirname', '__filename']);

const KURAL = Object.fromEntries(['constructor-super', 'for-direction', 'getter-return', 'no-async-promise-executor', 'no-class-assign', 'no-compare-neg-zero', 'no-const-assign', 'no-constant-binary-expression',
  'no-dupe-args', 'no-dupe-class-members', 'no-dupe-else-if', 'no-dupe-keys', 'no-duplicate-case', 'no-empty-pattern', 'no-ex-assign', 'no-import-assign', 'no-invalid-regexp', 'no-loss-of-precision',
  'no-misleading-character-class', 'no-new-native-nonconstructor', 'no-obj-calls', 'no-self-assign', 'no-setter-return', 'no-sparse-arrays', 'no-this-before-super', 'no-unassigned-vars', 'no-unreachable',
  'no-unsafe-finally', 'no-unsafe-negation', 'no-unsafe-optional-chaining', 'use-isnan', 'valid-typeof'].map((k) => [k, 2]));
KURAL['no-constant-condition'] = [2, { checkLoops: false }]; KURAL['array-callback-return'] = [2, { allowImplicit: true }];

const hata = [];
const dosyalar = execFileSync('git', ['-C', KOK, 'ls-files'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((f) => f && !f.startsWith('.claude/') && existsSync(join(KOK, f)));
const depoda = new Set(dosyalar), arac = (f) => /^(scripts|worker|backend|security|functions|tools)\//.test(f) || /\/scripts\//.test(f) || /\.cjs$/.test(f);

// ── her betik bir kez okunur: tanımladığı, kullanıp tanımlamadığı, içe ve dışa aktardığı adlar ──
const linter = new Linter({ configType: 'flat' }), bellek = new Map();
function coz(ad, kod, modul) {
  const anahtar = `${ad}|${modul}`; if (bellek.has(anahtar)) return bellek.get(anahtar);
  const r = { tanimli: new Set(), eksik: [], pencere: new Set(), ice: [], disa: new Set(), yildiz: [] }; bellek.set(anahtar, r);
  for (const m of linter.verify(kod, [{ files: ['**/*'], languageOptions: { ecmaVersion: 'latest', sourceType: modul ? 'module' : ad.endsWith('.cjs') ? 'commonjs' : 'script' }, linterOptions: { reportUnusedDisableDirectives: 'off' }, rules: KURAL }], { filename: 'x.js', allowInlineConfig: true }))
    hata.push(`${ad}:${m.line} ${m.ruleId || 'ayrıştırılamadı'}: ${m.message}`);
  const kaynak = linter.getSourceCode(); if (!kaynak?.scopeManager) return r;
  const genel = kaynak.scopeManager.globalScope;
  for (const v of genel.variables) if (v.defs.length) r.tanimli.add(v.name);
  for (const x of genel.through) {
    const u = x.identifier, ust = u.parent; if (ust?.type === 'UnaryExpression' && ust.operator === 'typeof') continue;
    if (!modul && x.isWrite() && !x.from.isStrict) { r.tanimli.add(u.name); continue; }   // klasik betikte bildirimsiz atama genel ad yaratır
    if (/eslint-disable-next-line no-undef/.test(kaynak.lines[u.loc.start.line - 2] || '')) continue;
    r.eksik.push([u.name, u.loc.start.line]);
  }
  for (const m of kod.matchAll(/(?:\bwindow|\bglobalThis|\bself|\broot|\bw|\bW)\.([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\|\|=|\?\?=)/g)) r.pencere.add(m[1]);
  const isim = (n) => n.name ?? n.value;
  const baglar = (p) => (!p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap((q) => baglar(q.value || q.argument)) : p.type === 'ArrayPattern' ? p.elements.flatMap(baglar) : p.type === 'AssignmentPattern' ? baglar(p.left) : p.type === 'RestElement' ? baglar(p.argument) : []);
  for (const n of kaynak.ast.body) {
    if (n.type === 'ImportDeclaration') r.ice.push({ kaynak: n.source.value, adlar: n.specifiers.flatMap((s) => (s.type === 'ImportSpecifier' ? [isim(s.imported)] : s.type === 'ImportDefaultSpecifier' ? ['default'] : [])), satir: n.loc.start.line });
    else if (n.type === 'ExportDefaultDeclaration') r.disa.add('default');
    else if (n.type === 'ExportAllDeclaration') { if (n.exported) r.disa.add(isim(n.exported)); else r.yildiz.push(n.source.value); r.ice.push({ kaynak: n.source.value, adlar: [], satir: n.loc.start.line }); }
    else if (n.type === 'ExportNamedDeclaration') {
      for (const s of n.specifiers) r.disa.add(isim(s.exported));
      if (n.source) r.ice.push({ kaynak: n.source.value, adlar: n.specifiers.map((s) => isim(s.local)), satir: n.loc.start.line });
      if (n.declaration) for (const d of n.declaration.declarations || [n.declaration]) for (const b of baglar(d.id)) r.disa.add(b);
    }
  }
  for (const m of kod.matchAll(/\bimport\(\s*(['"])(\.{1,2}\/[^'"`]+)\1\s*\)/g)) r.ice.push({ kaynak: m[2], adlar: [], satir: kod.slice(0, m.index).split('\n').length });
  return r;
}

// ── sayfalar: aynı sayfadaki klasik betikler adlarını paylaşır ──
const ETIKET = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
function betikler(sayfa, html) {
  const liste = [], yol = dirname(sayfa);
  for (const m of html.matchAll(ETIKET)) {
    const oz = m[1], tur = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(oz)?.[1]?.toLowerCase() || '', src = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(oz)?.[1];
    if (tur && !/^(module|text\/javascript|application\/javascript)$/.test(tur)) continue;
    const modul = tur === 'module';
    if (src) { if (/^(https?:)?\/\//.test(src)) continue; const f = normalize(join(src.startsWith('/') ? '.' : yol, src.replace(/[?#].*$/, ''))); if (!depoda.has(f)) hata.push(`${sayfa} olmayan betiği çağırıyor: ${src}`); else liste.push({ ad: f, kod: oku(f), modul }); }
    else if (m[2].trim()) { const satir = html.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length; liste.push({ ad: `${sayfa} (satır ${satir})`, kod: '\n'.repeat(satir - 1) + m[2], modul }); }
  }
  return liste;
}
/** Futbol Imposter ve çevrimiçi Wordle sayfalarını parçalardan kendileri kurar. Kurucu betik burada da çalıştırılır, yazdığı belge denetlenir. */
const KURUCU = /html=html\.replace\([\s\S]*document\.write\(html\)/;
async function kurulan(sayfa, html) {
  if (!KURUCU.test(html)) return null;
  let cikti = '', bitti; const son = new Promise((r) => { bitti = r; });
  const belge = { open() {}, write: (h) => { cikti += h; }, close: () => bitti(), body: {} };
  for (const m of html.matchAll(ETIKET)) if (KURUCU.test(m[2])) vm.runInNewContext(m[2], { document: belge, console, Error, Promise, fetch: async (u) => ({ ok: true, text: async () => oku(normalize(join(dirname(sayfa), u.replace(/[?#].*$/, '')))) }) });
  await Promise.race([son, new Promise((_, red) => setTimeout(() => red(new Error(`${sayfa}: kurucu betik belge yazmadı`)), 5000))]);
  return cikti;
}

/** Kariyer İkizi: yükleyici, game.js'in dört işlevini metin olarak değiştirip sonucu çalıştırır. Aynı yükleyici burada çalıştırılır, ürettiği kod denetlenir. */
async function uretilen(liste) {
  for (const b of liste.filter((x) => /\(0,\s*eval\)\(src/.test(x.kod))) {
    const baglam = vm.createContext({ console: { error: (e) => hata.push(`${b.ad} kod üretemedi: ${e?.message || e}`) }, document: { getElementById: () => null }, fetch: async (u) => ({ ok: true, text: async () => oku(normalize(join(dirname(b.ad), u.replace(/[?#].*$/, '')))) }) });
    let kod = ''; baglam.eval = (k) => { kod = k; }; await vm.runInContext(b.kod, baglam); await new Promise((r) => setTimeout(r, 20));
    if (kod) liste.push({ ad: `${b.ad} › üretilen kod`, kod, modul: false }); else hata.push(`${b.ad}: üretilen kod denetlenemedi`);
  }
  return liste;
}

const sayfalar = [];
for (const f of dosyalar.filter((x) => x.endsWith('.html'))) { const html = oku(f); sayfalar.push([f, await uretilen(betikler(f, html))]); const k = await kurulan(f, html); if (k) sayfalar.push([f, betikler(f + ' › kurulan', k)]); }

// Ağaç: sayfadan ulaşılan modüller sayfanındır; ulaşılmayanlar araç ya da işçi betiğidir.
const sayfada = new Map(), hedef = (f, k) => normalize(join(dirname(f.replace(/ .*$/, '')), k.replace(/[?#].*$/, '')));
const ekle = (ad, kod, modul) => { if (sayfada.has(ad)) return; const r = coz(ad, kod, modul); sayfada.set(ad, r); for (const i of r.ice) if (/^\.{1,2}\//.test(i.kaynak)) { const h = hedef(ad, i.kaynak); if (depoda.has(h)) ekle(h, oku(h), true); } };
for (const [, l] of sayfalar) for (const b of l) ekle(b.ad, b.kod, b.modul);
const diger = new Map();
for (const f of dosyalar.filter((x) => /\.(js|mjs|cjs)$/.test(x) && !SABLON.has(x) && !sayfada.has(x))) { const kod = oku(f); diger.set(f, coz(f, kod, f.endsWith('.mjs') || (f.endsWith('.js') && /^\s*(import\s[^(]|export\s)/m.test(kod)))); }

const pencere = new Set([...sayfada.values(), ...diger.values()].flatMap((r) => [...r.pencere]));
const dil = new Set([...Object.getOwnPropertyNames(vm.runInNewContext('globalThis')), 'undefined', 'arguments']);
const bilinen = (ad) => dil.has(ad) || TARAYICI.has(ad) || pencere.has(ad);
const say = { ad: 0, ice: 0 };
const adDenetle = (yer, r, izin) => { for (const [ad, satir] of r.eksik) { say.ad++; if (!bilinen(ad) && !izin(ad)) hata.push(`${yer.includes('(satır') ? yer.replace(/\(satır \d+\)/, '').trim() : yer}:${satir} tanımsız ad: ${ad}`); } };
// Klasik betik, kendisini yükleyen sayfaların her birinde çalışır: adı o sayfalardan birinde eksikse hatadır.
for (const [s, l] of sayfalar) { const ortak = new Set(l.filter((b) => !b.modul).flatMap((b) => [...coz(b.ad, b.kod, false).tanimli])); for (const b of l) adDenetle(b.ad, coz(b.ad, b.kod, b.modul), (ad) => ortak.has(ad)); }
const modulSayfada = [...sayfada].filter(([ad]) => depoda.has(ad) && !sayfalar.some(([, l]) => l.some((b) => b.ad === ad)));
for (const [ad, r] of modulSayfada) adDenetle(ad, r, () => false);
// Araçlar Node'da çalışır, ama page.evaluate içindeki kod sayfanındır: sayfadaki herhangi bir ad kullanılabilir.
const hepsi = new Set(sayfalar.flatMap(([, l]) => l.filter((b) => !b.modul).flatMap((b) => [...coz(b.ad, b.kod, false).tanimli])));
for (const [f, r] of diger) adDenetle(f, r, (ad) => ISCI.has(ad) || NODE.has(ad) || ((arac(f) || /\.test\.mjs$/.test(f)) && hepsi.has(ad)));

// ── import edilen dosya ve ad var mı? ──
const disaAktarilan = (f, gor = new Set()) => { if (gor.has(f)) return new Set(); gor.add(f); const r = sayfada.get(f) || diger.get(f); if (!r) return null; const s = new Set(r.disa); for (const y of r.yildiz) for (const x of disaAktarilan(hedef(f, y), gor) || []) if (x !== 'default') s.add(x); return s; };
for (const [f, r] of [...sayfada, ...diger]) for (const i of r.ice) {
  if (!/^\.{1,2}\//.test(i.kaynak)) continue; say.ice++;
  const h = hedef(f, i.kaynak); if (/\.json$/.test(h)) { if (!depoda.has(h)) hata.push(`${f}:${i.satir} olmayan dosya: ${i.kaynak}`); continue; }
  if (!depoda.has(h)) { hata.push(`${f}:${i.satir} olmayan dosya: ${i.kaynak}`); continue; }
  const d = disaAktarilan(h); if (d && /\.m?js$/.test(h)) for (const a of i.adlar) if (!d.has(a)) hata.push(`${f}:${i.satir} ${h} içinde böyle bir dışa aktarım yok: ${a}`);
}

// ── ortak dosya her sayfada aynı sürüm etiketiyle çağrılır ──
const etiket = new Map();
for (const f of new Set([...dosyalar.filter((x) => x.endsWith('.html') || x.startsWith('side-games/parts/')), ...sayfada.keys()])) {
  if (!depoda.has(f) || /(^|\/)(inceleme|test)\.html$|\/engine\/live\//.test(f)) continue;   // geliştirici sayfaları
  for (const m of oku(f).matchAll(/["'(`]((?:\.{1,2}\/)*[\w./-]+\.(?:js|mjs|css))\?v=([\w.-]+)["')`]/g)) { const h = hedef(f.startsWith('side-games/parts/') ? 'side-games/futbol-imposter.html' : f, m[1]); if (depoda.has(h)) { if (!etiket.has(h)) etiket.set(h, new Map()); etiket.get(h).set(m[2], f); } }
}
for (const [h, v] of etiket) if (v.size > 1) hata.push(`${h} iki ayrı sürüm etiketiyle çağrılıyor: ${[...v].map(([e, f]) => `?v=${e} (${f})`).join(', ')}`);

if (!process.env.KAYNAK_KOK && (sayfalar.length < 25 || say.ad < 5000 || say.ice < 300)) hata.push(`denetim eksik çalıştı: ${sayfalar.length} sayfa, ${say.ad} dış ad, ${say.ice} import`);
const tek = [...new Set(hata)];
if (tek.length) { console.error(tek.join('\n')); console.error(`\nStatik denetim: ${tek.length} hata. Ad gerçekten tarayıcının bir özelliğiyse scripts/test_statik.mjs içindeki TARAYICI listesine ekleyin.`); process.exit(1); }
console.log(`Statik denetim: ${sayfalar.length} sayfa, ${sayfada.size + diger.size} betik, ${say.ad} dış ad ve ${say.ice} import, ${etiket.size} etiketli dosya; tanımsız ad, kırık bağ ya da çift etiket yok`);
