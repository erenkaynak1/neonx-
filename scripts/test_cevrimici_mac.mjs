// Çevrimiçi maçlar uçtan uca: oyunun gerçek sayfaları, iki ya da üç "telefon", bellekteki sahte Firebase (scripts/cevrimici/duzenek.mjs).
//   node scripts/test_cevrimici_mac.mjs [ad parçası]     hepsi ya da adı eşleşen senaryolar (KAYNAK_KOK=başka çalışma ağacı)
// Her senaryo 31 Aralık 2026 denetiminde yeniden üretilmiş bir hatadır; ayrıntılar docs/CEVRIMICI_DAYANIKLILIK.md.
// Veri tabanı security/database.rules.json kurallarını uygular: kuralın reddettiği bir okuma ya da yazma senaryoyu düşürür (adı "kurallar:" ile başlayanlar dışında).
import assert from 'node:assert/strict';
import { ETIKET, bekle, bitir, ic, kacaklar, kadar, kop, kur, macAdresi, metin, oldur, redler } from './cevrimici/duzenek.mjs';

const OYUN = {
  xox: ['side-games/football-xox/index.html', 'rooms/XOX-4321', /Pas geç/],
  twin: ['side-games/career-twin/index.html', 'rooms/CT-4321', /HEDEF FUTBOLCU/],
  en11: ['side-games/en11/index.html', 'rooms/E11-4321', /SEÇİM 0\/14/],
  fethet: ['side-games/fethet/index.html', 'rooms/FX-4321', /YERLEŞME/],
  auction: ['side-games/acik-artirma/index.html', 'rooms/AA-4321', /MADDE 1/],
};
const KISA_SURE = { 'social/match-forfeit-v1.js': [['const GRACE_MS = 45000', 'const GRACE_MS = 4000'], ['const BACK_CHECK_MS = 10000', 'const BACK_CHECK_MS = 1500']] };
const makbuz = (k) => { const r = k.s.get('social/resultReceipts') || {}; return Object.fromEntries(Object.entries(r).map(([u, m]) => [u, Object.values(m).map((x) => x.result).join(',')])); };
const armali = (p) => ic(p).evaluate(() => window.NEON_FORFEIT?.armed === true);
const kutu = (p) => metin(p, '.nxff-box');
const kok = process.env.KAYNAK_KOK ? { kok: process.env.KAYNAK_KOK } : {};

/** iki telefonda başlamış ve koruması kurulmuş bir maç */
async function mac(oyun, secenek = {}) {
  const k = await kur({ ...kok, ...secenek }), [sayfa, oda, baslar] = OYUN[oyun];
  const A = await k.oyuncu('u1', 'Ali'), B = await k.oyuncu('u2', 'Veli');
  const ev = await A.sayfa(macAdresi(sayfa, 'host', 'u1', 'u2', 'Ali')); assert.ok(await kadar(() => k.s.get(oda), 20000), oyun + ': oda kurulmadı');
  const mis = await B.sayfa(macAdresi(sayfa, 'guest', 'u2', 'u1', 'Veli'));
  for (const [ad, p] of [['ev sahibi', ev], ['misafir', mis]]) assert.ok(await kadar(async () => baslar.test(await metin(p)), 25000), `${oyun}: maç ${ad} telefonunda başlamadı: ${(await metin(p)).slice(0, 160)}`);
  assert.ok(await kadar(async () => await armali(ev) && await armali(mis), 15000), oyun + ': hükmen koruması kurulmadı');
  return { k, A, B, ev, mis, oda };
}

const SENARYO = {
  // Misafir odaya hiç giremiyordu (tanımsız değişken).
  async 'xox: misafir odaya girer, maç iki telefonda da başlar'() { const m = await mac('xox'); await m.k.kapat(); },
  async 'xox: oda yoksa ekran sessizce beklemez, çıkış yolu gösterir'() {
    const k = await kur({ ...kok, degistir: { 'football-xox/game-v2.js': [['i<30&&!found', 'i<3&&!found']] } }), p = await (await k.oyuncu('u2', 'Veli')).sayfa(macAdresi(OYUN.xox[0], 'guest', 'u2', 'u1', 'Veli'));
    assert.ok(await kadar(async () => /odası bulunamadı.*ANA MENÜ/.test(await metin(p)), 15000), await metin(p)); await k.kapat();
  },

  async 'twin: rakip hiç gelmezse ev sahibi sonsuza dek beklemez'() {
    const k = await kur({ ...kok, degistir: { 'career-twin/game-loader-v2.js': [['},60000)', '},1500)']] } }), p = await (await k.oyuncu('u1', 'Ali')).sayfa(macAdresi(OYUN.twin[0], 'host', 'u1', 'u2', 'Ali'));
    assert.ok(await kadar(async () => /maça bağlanamadı.*ANA MENÜ/.test(await metin(p)), 12000), await metin(p)); await k.kapat();
  },

  // Sunucu, ev sahibinin bağlantısı bir an düşünce odayı siliyordu; maç iki tarafta da ölüyor, çıkan masum misafir mağlup yazılıyordu.
  ...Object.fromEntries(Object.keys(OYUN).map((g) => [`${g}: ev sahibi 3 sn kopar, maç sürer`, async () => {
    const { k, ev, mis, oda } = await mac(g); await kop(ev, 3000); await bekle(1200);
    assert.ok(k.s.get(oda), 'oda silindi'); assert.doesNotMatch(await metin(mis), /bağlantı (kesildi|koptu)$|kapatıldı|ayrıldı/i, 'misafirde maç bitti');
    await bekle(5000);
    assert.notEqual(k.s.get(oda)?.hostConnected ?? k.s.get(oda)?.host_connected, false, 'ev sahibi döndü ama oda onu çıkmış sanıyor');
    assert.match(await metin(mis), g === 'fethet' ? /köy/ : g === 'auction' ? /MADDE/ : OYUN[g][2], 'misafir oyundan düştü'); assert.deepEqual(makbuz(k), {}); await k.kapat();
  }])),
  async 'en11: ev sahibi hiç dönmezse misafir galip, oda silinir'() {
    const { k, ev, mis, oda } = await mac('en11', { degistir: { ...KISA_SURE, 'career-twin/firebase-peer-shim-v1.js': [['const HOST_GRACE_MS=45000', 'const HOST_GRACE_MS=4000']] } });
    await oldur(ev); assert.ok(await kadar(async () => /HÜKMEN GALİBİYET/.test(await kutu(mis)), 12000), await kutu(mis));
    assert.ok(await kadar(() => makbuz(k).u2 === 'wins', 5000)); assert.ok(await kadar(() => !k.s.get(oda), 5000), 'oda kaldı'); await k.kapat();
  },
  // Uzun kopan oyuncu dönünce, çıkmış rakibini bekleyip o da galip oluyordu.
  async 'en11: 9 sn kopan (süre 4 sn) mağlup, bekleyen galip; ikisi birden kazanmaz'() {
    const { k, ev, mis } = await mac('en11', { degistir: KISA_SURE }); await kop(mis, 9000);
    assert.ok(await kadar(async () => /Bağlantın koptu/.test(await metin(mis, '.nxff-banner')), 3000), 'kopan oyuncuya haber verilmiyor');
    assert.ok(await kadar(async () => /HÜKMEN GALİBİYET/.test(await kutu(ev)), 9000));
    await ic(ev).evaluate(() => document.querySelector('.nxff-box a').click());   // galip, rakip dönmeden ana sayfaya gider
    assert.ok(await kadar(async () => /HÜKMEN MAĞLUBİYET/.test(await kutu(mis)), 14000), await metin(mis)); await kadar(() => makbuz(k).u2, 4000);
    assert.deepEqual(makbuz(k), { u1: 'wins', u2: 'losses' }); await k.kapat();
  },

  // "‹" ile çıkan hiçbir şey yazmıyor, sonra ayrılan masum oyuncu mağlup oluyordu.
  ...Object.fromEntries([['misafir', 'mis', 'ev', { u1: 'wins', u2: 'losses' }], ['ev sahibi', 'ev', 'mis', { u1: 'losses', u2: 'wins' }]].map(([ad, cikan, kalan, sonuc]) => [`auction: oyun içinden çıkan ${ad} mağlup, kalan galip`, async () => {
    const m = await mac('auction'); await ic(m[cikan]).evaluate(() => document.getElementById('aaQuit').click());
    assert.match(await kutu(m[cikan]), /hükmen mağlup/); await ic(m[cikan]).evaluate(() => document.querySelector('.nxff-leave').click());
    assert.ok(await kadar(async () => /HÜKMEN GALİBİYET/.test(await kutu(m[kalan])), 8000)); assert.ok(await kadar(async () => /OYUN MODUNU SEÇ/i.test(await metin(m[cikan])), 5000), 'çıkan menüye dönmedi');
    await kadar(() => Object.keys(makbuz(m.k)).length === 2, 4000); assert.deepEqual(makbuz(m.k), sonuc); await m.k.kapat();
  }])),
  async 'en11: rakip kopmuşken çıkan oyuncu mağlup yazılmaz'() {
    const { k, ev, mis } = await mac('en11'); await kop(ev, -1); assert.ok(await kadar(async () => /Rakibinin bağlantısı koptu/.test(await metin(mis, '.nxff-banner')), 5000));
    await ic(mis).evaluate(() => [...document.querySelectorAll('a[href]')].find((a) => /index\.html/.test(a.href)).click());
    assert.match(await kutu(mis), /sonuçsuz kalır/); await ic(mis).evaluate(() => document.querySelector('.nxff-leave').click()); await bekle(1500); assert.deepEqual(makbuz(k), {}); await k.kapat();
  },
  async 'auction: ağ yokken de çıkılabilir, mağlubiyet sonradan yazılır'() {
    const { k, B, mis } = await mac('auction'); await kop(mis, -1); await ic(mis).evaluate(() => document.getElementById('aaQuit').click()); await ic(mis).evaluate(() => document.querySelector('.nxff-leave').click());
    assert.ok(await kadar(async () => /OYUN MODUNU SEÇ/i.test(await metin(mis)), 9000), 'KAYDEDİLİYOR… ekranında kaldı'); await mis.close();
    await B.sayfa('side-games/acik-artirma/index.html'); assert.ok(await kadar(() => makbuz(k).u2 === 'losses', 9000), 'sonraki girişte yazılmadı'); await k.kapat();
  },

  // Sahipsiz bir oda düğümü aynı kodu kalıcı kilitliyordu.
  async 'auction: sahipsiz kalan oda kodu yeniden kullanılır'() {
    const k = await kur(kok); k.s.set('rooms/AA-4321/actions/x', { kind: 'data', from: 'a', to: 'b' });
    await (await k.oyuncu('u3', 'Can')).sayfa(macAdresi(OYUN.auction[0], 'host', 'u3', 'u9', 'Can')); assert.ok(await kadar(() => k.s.get('rooms/AA-4321/hostUid') === 'u3', 9000)); await k.kapat();
  },

  // Draft bitince oyunun kendi sayfa geçişi "maçtan kaçtı" sayılıyordu; Rally de bu yüzden bitmiyordu.
  async 'draftxi: draft → taktik → maç geçişi hükmen sayılmaz, Rally puanı yazılır'() {
    const k = await kur(kok), parti = { partyId: 'p1', leaderUid: 'u1', createdAt: 1, members: { u1: { username: 'Ali', ready: true }, u2: { username: 'Veli', ready: true } },
      rally: { id: 'r_1', games: ['xox', 'twin', 'auction', 'draftxi'], index: 3, status: 'playing', leaderUid: 'u1', startedAt: 1, points: { u1: 3, u2: 3 }, names: { u1: 'Ali', u2: 'Veli' } } };
    k.s.set('social/parties/p1', parti); k.s.set('social/userParty/u1', 'p1'); k.s.set('social/userParty/u2', 'p1');
    const A = await k.oyuncu('u1', 'Ali'), B = await k.oyuncu('u2', 'Veli'), ek = { nxParty: 'p1' };
    const ev = await A.sayfa(macAdresi('draft-xi/draft.html', 'host', 'u1', 'u2', 'Ali', ek)), mis = await B.sayfa(macAdresi('draft-xi/draft.html', 'guest', 'u2', 'u1', 'Veli', ek));
    const hepsi = [ev, mis], sayfada = (re) => kadar(async () => hepsi.every((p) => re.test(ic(p).url())), 60000, 60);
    const sec = setInterval(() => hepsi.forEach((p) => ic(p).evaluate(() => { const b = document.getElementById('otomatik'); if (b?.offsetParent && !b.disabled) b.click(); }).catch(() => {})), 70);
    assert.ok(await sayfada(/taktik\.html/), 'draft bitmedi'); clearInterval(sec); await bekle(1500);
    for (const p of hepsi) { assert.equal(await kutu(p), ''); assert.ok(await kadar(() => ic(p).evaluate(() => { const b = document.getElementById('hazir'); if (!b?.offsetParent) return false; b.click(); return true; }), 8000)); }
    assert.ok(await sayfada(/mac\.html\?draft=1&nxParty=p1/), 'maç sayfası partiyi taşımıyor: ' + ic(ev).url());
    assert.ok(await kadar(async () => (await Promise.all(hepsi.map((p) => metin(p, '#izlemeDurum')))).every((t) => !/bekleniyor/.test(t)), 15000), 'taktikler anlaşılamadı'); await bekle(1500);
    assert.deepEqual(makbuz(k), {}, 'maç oynanmadan hükmen sonuç yazıldı'); assert.deepEqual([...A.olaylar, ...B.olaylar].filter((x) => /iletişim/.test(x)), [], '"siteden ayrılınsın mı" sorusu çıktı');
    for (const p of hepsi) assert.ok(!/HÜKMEN|Yarıda bıraktığın/.test(await metin(p)));
    await ic(ev).evaluate(() => document.dispatchEvent(new CustomEvent('neon-match-result', { detail: { matchId: 'mac_1', mode: 'draftxi', result: 'wins', opponentUid: 'u2' } })));
    assert.ok(await kadar(() => k.s.get('social/parties/p1/rally/results/3/u1/result') === 'wins', 6000), 'Rally sonucu yazılmadı'); await k.kapat();
  },

  // Bir oyuncu kapanınca rol ekranı ve oylama sonsuza dek bekliyordu.
  async 'imposter: kapanan oyuncu çıkarılır, kalan üç kişi oylamayı bitirir'() {
    const k = await kur({ ...kok, degistir: { 'side-games/online-v2.js': [['DROP_MS=30000', 'DROP_MS=2500']] } }), adlar = ['Ali', 'Veli', 'Can', 'Ece'], sayfalar = [];
    const adres = (i) => `side-games/futbol-imposter.html?nxAuto=1&nxRole=${i ? 'guest' : 'host'}&nxCode=ABCDE&nxPartySize=4&nxName=${adlar[i]}&nxUid=u${i + 1}&nxMatch=mac_1`, durum = () => JSON.parse(k.s.get('rooms/IMP-ABCDE/state_json') || '{}');
    for (let i = 0; i < 4; i++) { sayfalar.push(await (await k.oyuncu('u' + (i + 1), adlar[i])).sayfa(adres(i))); if (!i) assert.ok(await kadar(() => k.s.get('rooms/IMP-ABCDE'), 15000)); }
    assert.ok(await kadar(() => durum().gamePhase === 'reveal', 20000), 'oyun başlamadı');
    const T = (p, f, a) => ic(p).evaluate(f, a), imp = durum().imposterId; let kapanan = -1;
    for (let i = 1; i < 4; i++) if (await T(sayfalar[i], () => state.online.myId) !== imp) kapanan = i;
    await oldur(sayfalar[kapanan]); const kalan = sayfalar.filter((_, i) => i !== kapanan);
    for (const p of kalan) await T(p, () => { const o = state.online; if (o.isHost) { if (!o.readyPlayers.includes(o.myId)) o.readyPlayers.push(o.myId); broadcastLobbyState(); render(); } else p2pHostConnection.send({ type: 'game-action', action: { type: 'ready' } }); });
    assert.ok(await kadar(() => durum().players.length === 3 && durum().readyPlayers.length === 3, 9000), 'kapanan oyuncu listede kaldı: ' + JSON.stringify([durum().players.map((x) => x.name), durum().readyPlayers.length]));
    assert.ok(await kadar(() => T(kalan[0], () => { const b = [...document.querySelectorAll('button')].find((x) => /TARTIŞMAYI/.test(x.textContent)); if (!b || b.disabled) return false; b.click(); return true; }), 4000), 'tartışma başlatılamıyor');
    // iki ipucu turu ve emoji turu: sırası gelen yazar; tur sırası oyuncu sayısı değişse de bozulmaz
    const turlar = []; const oyna = setInterval(async () => { for (const p of kalan) await T(p, () => { const i = document.querySelector('#app input'), e = document.querySelector('.og-em'); if (e && !e.disabled) e.click(); else if (i && !i.disabled) { i.value = 'top'; [...document.querySelectorAll('#app button')].find((b) => /GÖNDER/.test(b.textContent))?.click(); } }).catch(() => {}); }, 250);
    assert.ok(await kadar(() => { const d = durum(); turlar.push(d.gamePhase + d.talkRound); return d.gamePhase === 'voting'; }, 40000), 'oylamaya geçilmedi: ' + durum().gamePhase); clearInterval(oyna);
    assert.deepEqual(durum().responses.map((r) => r.roundKey), ['round-1', 'round-1', 'round-1', 'round-2', 'round-2', 'round-2', 'emoji', 'emoji', 'emoji']);
    for (const p of kalan) await T(p, () => document.querySelector('.og-vote').click()); assert.ok(await kadar(() => ['result', 'tiebreak'].includes(durum().gamePhase), 6000), 'oylama bitmedi: ' + durum().voteCount);
    // ilk konuşan hep ev sahibiydi: yeni turda sıra rastgele bir oyuncudan başlar, çember bozulmaz
    const ilk = await T(sayfalar[0], () => { const s = {}; for (let i = 0; i < 60; i++) { startOnlineRound(); const l = state.online.players.map((p) => p.id); s[l[0]] = [...l, ...l].join(' '); } return s; });
    assert.equal(Object.keys(ilk).length, 3, 'konuşmaya hep aynı oyuncu başlıyor'); for (const [id, l] of Object.entries(ilk)) assert.ok(l.startsWith(id) && Object.values(ilk).every((x) => x.includes(l.split(' ').slice(0, 2).join(' '))), 'oyuncu sırası karıştı: ' + JSON.stringify(ilk)); await k.kapat();
  },
  // Lobi hazırken yükleme ekranı ev sahibinde 20 saniye açık kalıyor, oyun başlasa da rolünü göremiyordu.
  async 'imposter: yükleme ekranı lobi gelince kalkar'() {
    const k = await kur(kok), p = await (await k.oyuncu('u1', 'Ali')).sayfa('side-games/futbol-imposter.html?nxAuto=1&nxRole=host&nxCode=ABCDE&nxPartySize=3&nxName=Ali&nxUid=u1&nxMatch=mac_1');
    assert.ok(await kadar(async () => /LOBİ SAHİBİSİN/.test(await metin(p)), 12000)); assert.ok(await kadar(() => ic(p).evaluate(() => !document.querySelector('.nx-sgl:not(.hide)')), 2500), 'yükleme ekranı lobinin üstünde duruyor'); await k.kapat();
  },
  // EN 11'in yeni bekleme ekranı, yükleme perdesinin altında 20 saniye kalıyordu.
  async 'bütün oyunlar: rakip beklerken yükleme perdesi ekranı örtmez'() {
    const k = await kur(kok), A = await k.oyuncu('u1', 'Ali');
    for (const yol of [...Object.values(OYUN).map((x) => x[0]), 'side-games/futbol-imposter.html', 'side-games/reverse-xi/index.html', 'draft-xi/draft.html']) for (const rol of ['host', 'guest']) {
      const p = await A.sayfa(macAdresi(yol, rol, 'u1', 'u9', 'Ali', /imposter|reverse/.test(yol) ? { nxCode: 'ABCDEF' } : {}));
      assert.ok(await kadar(() => ic(p).evaluate(() => document.body && !document.querySelector('.nx-sgl:not(.hide)')), 12000), `${yol} (${rol}): yükleme perdesi kalkmadı`); await p.close();
    }
    await k.kapat();
  },
  // Sahte veri tabanı kuralları gerçekten uyguluyor mu, oyun reddi oyuncuya anlatıyor mu?
  async 'kurallar: askıdaki oyuncu ve bakım modu oda kuramaz, nedeni ekranda yazar'() {
    const k = await kur(kok); k.s.set('moderation/suspensions/u1', { actor: 'x', at: Date.now(), durationMs: 86400000, reason: 'deneme sebebi' });
    const dene = async (o, neden) => { for (const yol of [OYUN.xox[0], OYUN.en11[0], OYUN.fethet[0]]) { const p = await o.sayfa(macAdresi(yol, 'host', o.uid, 'u9', o.ad)); assert.ok(await kadar(async () => { const t = await metin(p); return /Oda kurulamadı/.test(t) && neden.test(t); }, 15000), `${yol}: ${(await metin(p)).slice(0, 200)}`); await p.close(); } assert.equal(k.s.get('rooms'), null); };
    await dene(await k.oyuncu('u1', 'Ali'), /askıya alındı: deneme sebebi/); k.s.set('gameControl/settings', { maintenance: true }); await dene(await k.oyuncu('u2', 'Veli'), /bakımda/); await k.kapat();
  },
  // Her oyuncunun adında bir HTML etiketi vardır (düzenek); yukarıdaki maçların hepsi bunu da dener. Burada maç dışı ekranlar: başka oyuncunun yazabildiği her metin.
  async 'sosyal ekranlar: başka oyuncunun yazdığı ad ve metin HTML olarak işlenmez'() {
    const k = await kur(kok), A = await k.oyuncu('u1', 'Ali', { anon: false }), simdi = Date.now(), H = (x) => x + ETIKET, koy = (y, v) => k.s.set(y, v), g = new Date(), pzt = new Date(g); pzt.setUTCDate(g.getUTCDate() - ((g.getUTCDay() + 6) % 7));
    for (const u of ['u2', 'u3', 'u4']) { koy(`social/profiles/${u}`, { uid: u, username: H('ad' + u), displayName: H('gor'), key: u, avatar: H('a06'), accountType: 'guest', createdAt: 1, higherLowerBest: 7 }); koy(`social/presence/${u}`, { connections: { a: true }, lastSeen: simdi }); }
    koy('social/friends/u1', { u2: true, u3: true }); koy('social/friendRequests/u1/u4', { from: 'u4', username: H('istek'), createdAt: simdi }); koy('social/partyInvites/u1/p9', { from: 'u2', fromName: H('davet'), partyId: 'p9', createdAt: simdi, expiresAt: simdi + 9e6 });
    koy('social/parties/p1', { partyId: 'p1', leaderUid: 'u2', createdAt: simdi, updatedAt: simdi, members: { u1: { username: 'Ali', ready: false, joinedAt: 1 }, u2: { username: H('lider'), ready: true, joinedAt: 1 }, u3: { username: H('uye'), ready: true, joinedAt: 2 } },
      rally: { id: 'r_1', games: ['xox', 'twin', 'auction'], index: 1, status: 'playing', leaderUid: 'u2', startedAt: simdi, points: { u1: 3, u2: 3, u3: 1 }, names: { u1: 'Ali', u2: H('lider'), u3: H('uye') } } });
    const tablo = { u2: { username: H('birinci'), wins: 9, draws: 1, losses: 0, games: 10, points: 28, hlBest: 30, hlQuestionLabel: H('soru') }, u3: { username: H('ikinci'), wins: 8, draws: 1, losses: 1, games: 10, points: 25, hlBest: 20 } }, rekor = { u2: { username: H('rekor'), best: 30, question: 'caps', questionLabel: H('soru') } };
    for (const y of ['allTime', 'weekly/' + pzt.toISOString().slice(0, 10)]) { koy('social/leaderboards/' + y, tablo); koy('social/higherLower/' + y, rekor); }
    const gorunen = new Set(), bak = async (p) => { await bekle(900); for (const f of p.frames()) for (const x of (await f.evaluate(() => document.body?.innerText || '').catch(() => '')).match(/\p{L}+(?=u?\d?'"><x-zz>)/giu) || []) gorunen.add(x.toLocaleLowerCase('tr')); };
    for (const parti of [null, 'p1']) {
      koy('social/userParty/u1', parti); const p = await A.sayfa('index.html'), c = () => p.frames().at(-1); assert.ok(await kadar(() => c().evaluate(() => !!window.NEON_SOCIAL?.open), 15000), 'sosyal panel açılmadı'); await bekle(1500); await bak(p);
      for (const s of ['friends', 'party', 'leaderboard', 'profile']) { await c().evaluate((x) => { window.NEON_SOCIAL.open(x); document.querySelector(`[data-tab="${x}"]`)?.click(); }, s); await bak(p); }
      await c().evaluate(() => document.querySelector('[data-lb-player="u2"]')?.click()); await bak(p); await p.close();
    }
    const p = await A.sayfa('side-games/higher-lower/index.html'); await kadar(() => ic(p).evaluate(() => !!document.querySelector('[data-lb-player]')), 8000); await bak(p);
    for (const x of ['istek', 'davet', 'lider', 'uye', 'rekor']) assert.ok(gorunen.has(x), `deneme metni hiç görünmedi, senaryo bir şey sınamıyor: ${x} (görünenler: ${[...gorunen]})`); await k.kapat();
  },
  async 'imposter: oyuncu adı kod olarak çalışmaz'() {
    const k = await kur(kok), init = 'window.a=()=>{window.top.__xss=1}', adres = (r, u, ad) => `side-games/futbol-imposter.html?nxAuto=1&nxRole=${r}&nxCode=ABCDE&nxPartySize=5&nxName=${encodeURIComponent(ad)}&nxUid=${u}&nxMatch=mac_1`;
    const ev = await (await k.oyuncu('u1', 'Ali', { init })).sayfa(adres('host', 'u1', 'Ali')); assert.ok(await kadar(() => k.s.get('rooms/IMP-ABCDE'), 15000)); const mis = await (await k.oyuncu('u2', 'Veli', { init })).sayfa(adres('guest', 'u2', 'Veli'));
    await bekle(1500); await (await k.oyuncu('u3', 'Can')).sayfa(adres('guest', 'u3', '<img src=x onerror=a()>')); assert.ok(await kadar(async () => /onerror|img src/.test(await metin(ev)), 8000), 'ad listede yok');
    const st = JSON.parse(k.s.get('rooms/IMP-ABCDE/state_json')); st.players[0].name = '<img src=x onerror="window.top.__xss=2">uzun'; k.s.set('rooms/IMP-ABCDE/state_json', JSON.stringify(st)); await bekle(2500);
    for (const p of [ev, mis]) { assert.equal(await p.evaluate(() => window.top.__xss), undefined, 'ad HTML olarak çalıştı'); assert.equal(await ic(p).evaluate(() => document.querySelectorAll('.player-list img').length), 0); } await k.kapat();
  },
};

const suz = process.argv[2] || '', liste = Object.entries(SENARYO).filter(([ad]) => ad.includes(suz)); let kotu = 0;
for (const [ad, f] of liste) {
  const t = Date.now(); let hata = null; redler.length = kacaklar.length = 0;
  try { await Promise.race([f(), bekle(110000).then(() => { throw new Error('110 sn içinde bitmedi'); })]); if (!ad.startsWith('kurallar:')) assert.deepEqual([...new Set(redler.map((r) => `${r.tur} ${r.uid} ${r.yol.slice(0, 120)}`))], [], 'kurallar oyunun yaptığı işi reddetti'); } catch (e) { hata = e; }
  if (kacaklar.length) hata = 'başka oyuncunun yazdığı metin HTML olarak işlendi: ' + [...new Set(kacaklar)].join('\n');
  if (hata) kotu++;
  console.log(`${hata ? 'HATA  ' : 'geçti '}${((Date.now() - t) / 1000).toFixed(1).padStart(5)} sn  ${ad}${hata ? '\n        ' + String(hata.stack || hata).split('\n').slice(0, 4).join('\n        ') : ''}`);
}
await bitir();
console.log(`Çevrimiçi maçlar: ${liste.length - kotu} / ${liste.length} senaryo geçti`);
process.exit(kotu ? 1 : 0);
