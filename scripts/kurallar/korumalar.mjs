// security/database.rules.json'ın bugün sağladığı korumalar: kim yazamaz, okuyamaz, silemez; hangi değer geçmez.
// Aynı liste gerçek emülatörde (moderation-rules.yml, kurallar değişince) ve emülatörsüz (runtime-integrity.yml, her PR'da) çalışır.
// Yeni bir kural eklerken buraya satırını ekle: scripts/test_kural_kapsami.mjs hiçbir satırın korumadığı kuralı adıyla söyler.
const GUN = 86400000, uzun = (n) => 'x'.repeat(n);

/** f: '@firebase/rules-unit-testing' ve 'firebase/database' işlevleri · rules: kural dosyasının metni (ya da derlenmişi) */
export async function korumalar(f, rules, projectId = 'demo-neonxi-korumalar') {
  const { get, set, update } = f, an = f.serverTimestamp(), ref = (d, yol) => (yol ? f.ref(d, yol) : f.ref(d));   // gerçek SDK boş yolu kabul etmez
  const env = await f.initializeTestEnvironment({ projectId, database: { rules } });
  const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).database();
  let sayi = 0;
  const iddia = async (ad, beklenen, is) => { sayi++; try { await (beklenen ? f.assertSucceeds(is) : f.assertFails(is)); } catch (e) { throw Object.assign(new Error(`${ad}: ${beklenen ? 'izin verilmeliydi, reddedildi' : 'reddedilmeliydi, izin verildi'}`), { cause: e, iddia: true }); } };

  // ali ve veli sıradan iki oyuncu, can üçüncü kişi; patron ve mudur yönetici, robot bildirim botu.
  // kacak süresiz, bekleyen 1 günlük askıda; donmus'un askısı bitti, affedilen'inki kaldırıldı;
  // adli'den yeni ad istendi, uslu adını değiştirdi; garip'in adı kurala uymuyor, kopuk'un anahtarı veli'ye ait
  const taban = () => { const t = Date.now(), uyari = { actor: 'patron', at: 1, reason: 'x' }; return {
    adminRoles: { patron: 'admin', mudur: 'admin', robot: 'bot' },
    gameControl: { settings: { actor: 'patron', at: 1, maintenance: false, announcement: '', adInterval: 0 } },
    moderation: { suspensions: { kacak: { ...uyari, durationMs: -1 }, bekleyen: { ...uyari, at: t - 1000, durationMs: GUN }, donmus: { ...uyari, at: t - 2 * GUN, durationMs: GUN }, affedilen: { ...uyari, durationMs: 0 } },
      renameRequests: { adli: { ...uyari, oldName: 'KotuAd', active: true }, uslu: { ...uyari, oldName: 'EskiAd', active: true } }, warnings: { ali: { w0: uyari } }, suspensionHistory: { ali: { e0: { ...uyari, durationMs: GUN } } }, adminHistory: { ali: { h0: { ...uyari, action: 'warn', detail: '' } } } },
    moderationBot: { cursor: 'r0' },
    social: { profiles: Object.fromEntries(['ali', 'veli', 'can', 'kacak', 'mudur', 'patron'].map((u) => [u, { username: u, key: u, higherLowerBest: 9, usernameChangeUsed: true }]).concat([['adli', { username: 'KotuAd', key: 'kotuad' }], ['uslu', { username: 'YeniAd1', key: 'yeniad1' }], ['garip', { username: 'ga rip', key: 'garip' }], ['kopuk', { username: 'kopuk', key: 'veli' }]])),
      usernames: { ali: 'ali', veli: 'veli', can: 'can', kacak: 'kacak', mudur: 'mudur', patron: 'patron', kotuad: 'adli', yeniad1: 'uslu', garip: 'garip', garip2: 'garip', Buyuk: 'ali' }, presence: { ali: { state: 'online' }, kacak: { state: 'online' } },
      leaderboards: { allTime: tablo('wins'), weekly: { '2026-W53': tablo('wins') } }, higherLower: { allTime: tablo('best'), weekly: { '2026-W53': tablo('best') } },
      ...Object.fromEntries(['stats', 'resultReceipts', 'headToHead'].map((k) => [k, { ali: { wins: 5 }, kacak: { wins: 1 } }])), weeklyStats: { '2026-W53': { ali: { wins: 5 }, kacak: { wins: 1 } } },
      friends: { ali: { veli: true, kacak: true } }, friendRequests: { ali: { can: { username: 'can' }, kacak: { username: 'kacak' } } }, userParty: { ali: 'p1', veli: 'p1', can: 'p1' }, partyInvites: { ali: { p1: { fromUid: 'veli' } }, can: { p1: { fromUid: 'veli' } } },
      parties: { p1: { leaderUid: 'veli', members: { veli: { username: 'veli' }, ali: { username: 'ali' } } } }, partyPending: { p1: { hostUid: 'veli' } }, blocks: { ali: { can: true } }, reports: { r1: { by: 'ali', kind: 'player', at: 1 } } },
    rooms: { oda: { status: 'waiting' } }, reverseXI: { rooms: { oda: { hostUid: 'ali' } } } }; };
  function tablo(k) { return Object.fromEntries(['ali', 'mudur', 'kacak'].map((u) => [u, { username: u, [k]: 9, ...(k === 'wins' ? { hlBest: 9, hlAt: 1, hlQuestionLabel: 'x' } : {}) }])); }
  const sifirla = () => env.withSecurityRulesDisabled((c) => set(ref(c.database()), taban()));
  const yazar = async (kim, yol, deger) => { await iddia(`${kim ?? 'oturumsuz'} → ${yol} = ${JSON.stringify(deger)?.slice(0, 90)}`, true, set(ref(db(kim), yol), deger)); await sifirla(); };
  const yazamaz = (kim, yol, deger) => iddia(`${kim ?? 'oturumsuz'} → ${yol} = ${JSON.stringify(deger)?.slice(0, 90)}`, false, set(ref(db(kim), yol), deger));
  const okur = (kim, yol) => iddia(`${kim ?? 'oturumsuz'} okur ${yol || '/'}`, true, get(ref(db(kim), yol))), okuyamaz = (kim, yol) => iddia(`${kim ?? 'oturumsuz'} okur ${yol || '/'}`, false, get(ref(db(kim), yol)));

  /** bir kayıt türü: geçerli hâli yazılır; yetkisizler, eksik ve bozuk alanlar, fazladan alan, silme ve ikinci kez yazma reddedilir */
  async function kayit({ yol, kim, deger, zorunlu = [], iyi = {}, bozuk = {}, kapali, engelli = [], silinmez, birKez, yasakYollar = [], okuyan = [], okuyamayan = [] }) {
    const d = (u) => (typeof deger === 'function' ? deger(u) : deger);
    await yazar(kim, yol, d(kim));
    for (const u of engelli) await yazamaz(u, yol, d(u));
    for (const y of yasakYollar) await yazamaz(kim, y, d(kim));
    for (const k of zorunlu) { const v = { ...d(kim) }; delete v[k]; await yazamaz(kim, yol, Object.keys(v).length ? v : { bos: 1 }); }
    for (const [k, liste] of Object.entries(iyi)) for (const b of liste) await yazar(kim, yol, { ...d(kim), [k]: b });
    for (const [k, liste] of Object.entries(bozuk)) for (const b of liste) await yazamaz(kim, yol, { ...d(kim), [k]: b });
    if (kapali) await yazamaz(kim, yol, { ...d(kim), baska: 1 });
    if (silinmez || birKez) { await iddia(`${kim} → ${yol} (ilk yazış)`, true, set(ref(db(kim), yol), d(kim))); if (silinmez) await yazamaz(kim, yol, null); if (birKez) await yazamaz(kim, yol, d(kim)); await sifirla(); }
    for (const u of okuyan) await okur(u, yol); for (const u of okuyamayan) await okuyamaz(u, yol);
  }

  try {
    await env.clearDatabase(); await sifirla();
    // ── yönetim: yalnız yönetici, kendisine ve öteki yöneticilere değil, geçmiş değiştirilemez ──
    const SIRADAN = ['ali', 'veli', 'robot', null], zaman = [1, 'x', GUN * 1e6], sebep = ['', uzun(301), 5], temel = (u) => ({ actor: u ?? 'patron', at: an, reason: 'x' });
    const sure = { deger: (u) => ({ ...temel(u), durationMs: GUN }), zorunlu: ['actor', 'at', 'durationMs', 'reason'], iyi: { durationMs: [-1, 0, 7 * GUN, 30 * GUN] }, bozuk: { actor: ['mudur', 7], at: zaman, durationMs: [1, GUN + 1, 'x'], reason: sebep }, kapali: true, kim: 'patron', engelli: SIRADAN };
    const baskasi = (ne, ek = '') => ['patron', 'mudur', 'robot'].map((u) => `moderation/${ne}/${u}${ek}`);
    await kayit({ ...sure, yol: 'moderation/suspensions/ali', silinmez: true, yasakYollar: baskasi('suspensions'), okuyan: ['ali', 'patron'], okuyamayan: ['veli', 'robot', null] });
    await kayit({ ...sure, yol: 'moderation/suspensionHistory/ali/e1', birKez: true, silinmez: true, yasakYollar: baskasi('suspensionHistory', '/e1') });
    await kayit({ yol: 'moderation/warnings/ali/w1', kim: 'patron', deger: temel, zorunlu: ['actor', 'at', 'reason'], bozuk: { actor: ['mudur'], at: zaman, reason: sebep }, kapali: true, engelli: SIRADAN, birKez: true, silinmez: true, yasakYollar: baskasi('warnings', '/w1') });
    await kayit({ yol: 'moderation/renameRequests/ali', kim: 'patron', deger: (u) => ({ ...temel(u), oldName: 'ali', active: true }), zorunlu: ['actor', 'at', 'reason', 'oldName', 'active'],
      bozuk: { actor: ['mudur'], at: zaman, reason: sebep, oldName: ['', uzun(25), 5], active: ['evet', 1] }, kapali: true, engelli: SIRADAN, silinmez: true, yasakYollar: baskasi('renameRequests'), okuyan: ['ali', 'patron'], okuyamayan: ['veli', 'robot', null] });
    await kayit({ yol: 'moderation/adminHistory/ali/h1', kim: 'patron', deger: (u) => ({ ...temel(u), action: 'warn', detail: 'x' }), zorunlu: ['actor', 'at', 'reason', 'action', 'detail'], iyi: { action: ['rename', 'rename_cancel', 'hl_reset', 'direct_rename'] },
      bozuk: { actor: ['mudur'], at: zaman, reason: sebep, action: ['ban', 5], detail: [uzun(121), 5] }, kapali: true, engelli: SIRADAN, birKez: true, silinmez: true, yasakYollar: baskasi('adminHistory', '/h1') });
    await kayit({ yol: 'moderation/reviews/r1/e1', kim: 'patron', deger: (u) => ({ actor: u ?? 'patron', at: an, status: 'resolved', note: '' }), zorunlu: ['actor', 'at', 'status', 'note'], iyi: { status: ['pending', 'reviewed', 'dismissed'] },
      bozuk: { actor: ['mudur', 7], at: zaman, status: ['bitti', 5], note: [uzun(501), 5] }, kapali: true, engelli: SIRADAN, birKez: true, silinmez: true, yasakYollar: ['moderation/reviews/yok/e1'] });
    for (const u of ['patron', 'robot']) await okur(u, 'moderation/reviews'); for (const u of ['ali', null]) await okuyamaz(u, 'moderation/reviews');
    await okur('ali', 'moderation/warnings/ali'); await okur('patron', 'moderation/warnings/ali'); for (const u of ['veli', 'robot', null]) await okuyamaz(u, 'moderation/warnings/ali');
    for (const y of ['moderation/suspensionHistory/ali', 'moderation/adminHistory/ali']) { await okur('patron', y); for (const u of ['ali', 'robot', null]) await okuyamaz(u, y); }
    await okur('patron', 'adminRoles/patron'); for (const [u, y] of [['ali', 'adminRoles/patron'], [null, 'adminRoles/patron'], ['patron', 'adminRoles']]) await okuyamaz(u, y);
    for (const [u, v] of [['ali', 'admin'], ['robot', 'admin'], ['patron', 'admin'], [null, 'admin']]) await yazamaz(u, 'adminRoles/ali', v);
    await yazar('robot', 'moderationBot/cursor', 'r1'); for (const v of [5, uzun(129), null]) await yazamaz('robot', 'moderationBot/cursor', v);
    for (const u of ['patron', 'ali', null]) { await yazamaz(u, 'moderationBot/cursor', 'r1'); await okuyamaz(u, 'moderationBot/cursor'); } await okur('robot', 'moderationBot/cursor');
    await kayit({ yol: 'gameControl/settings', kim: 'patron', deger: (u) => ({ actor: u ?? 'patron', at: an, maintenance: true, announcement: 'x', adInterval: 3 }), zorunlu: ['actor', 'at', 'maintenance', 'announcement', 'adInterval'],
      bozuk: { actor: ['mudur'], at: zaman, maintenance: ['evet', 1], announcement: [uzun(501), 5], adInterval: [-1, 21, 1.5, 'x'] }, kapali: true, engelli: SIRADAN, silinmez: true });
    await okur(null, 'gameControl'); await yazamaz('patron', 'gameControl/baska', 1);

    // ── profil ve kullanıcı adı: sahibi yazar; yönetici yalnız ad, anahtar ve rekor alanlarında, belirli biçimde ──
    await kayit({ yol: 'social/profiles/ali', kim: 'ali', deger: { username: 'Ali', key: 'ali', higherLowerBest: 10, avatar: 'x' }, zorunlu: ['username'], bozuk: { username: [uzun(25), 5], higherLowerBest: [-1, 10001, 'x'] }, engelli: ['veli', 'robot', 'patron', null], okuyan: ['veli', null] });
    for (const [alan, iyi, kotu] of [['higherLowerBest', null, 10], ['usernameChangeUsed', false, true]]) { await yazar('patron', 'social/profiles/ali/' + alan, iyi); await yazamaz('patron', 'social/profiles/ali/' + alan, kotu);
      for (const u of ['veli', 'robot', null]) await yazamaz(u, 'social/profiles/ali/' + alan, iyi); await yazamaz('patron', 'social/profiles/mudur/' + alan, iyi); }
    for (const [alan, v] of [['username', 'Baska'], ['key', 'ali']]) { for (const u of ['veli', 'robot', null]) await yazamaz(u, 'social/profiles/ali/' + alan, v); await yazamaz('patron', 'social/profiles/mudur/' + alan, alan === 'key' ? 'mudur' : v); }
    await yazar('patron', 'social/profiles/ali/username', 'YeniAd'); for (const [u, alan, v] of [['ali', 'username', 'Yeni Ad'], ['kopuk', 'username', 'Kopuk1'], ['ali', 'key', 'Buyuk'], ['ali', 'key', 'veli'], ['garip', 'key', 'garip2']]) await yazamaz('patron', `social/profiles/${u}/${alan}`, v);
    const ad = (uid, eski, yeni, username = yeni) => ({ [`social/profiles/${uid}/username`]: username, [`social/profiles/${uid}/key`]: yeni, ['social/usernames/' + yeni]: uid, ['social/usernames/' + eski]: null });
    const adDegis = (kim, yama, beklenen, not) => iddia(`${kim} ad değiştirir (${not})`, beklenen, update(ref(db(kim)), yama));
    await adDegis('patron', ad('ali', 'ali', 'yeniad', 'YeniAd'), true, 'kurala uygun'); await sifirla();
    for (const [kim, yama, not] of [['veli', ad('ali', 'ali', 'yeniad'), 'başka oyuncu'], ['robot', ad('ali', 'ali', 'yeniad'), 'bot'], [null, ad('ali', 'ali', 'yeniad'), 'oturumsuz'], ['patron', ad('mudur', 'mudur', 'yeniad'), 'öteki yönetici'], ['patron', ad('yok', 'yok', 'yeniad'), 'profili olmayan'],
      ['patron', ad('ali', 'ali', 'yeniad', 'Yeni Ad'), 'boşluklu ad'], ['patron', ad('ali', 'ali', 'yeniad', '<b>ad</b>'), 'işaretli ad'], ['patron', ad('ali', 'ali', 'yeniad', 5), 'sayı ad'], ['patron', ad('ali', 'ali', 'YeniAd'), 'büyük harfli anahtar'], ['patron', ad('ali', 'ali', 'veli'), 'dolu ad'],
      ['patron', { ...ad('ali', 'ali', 'yeniad'), 'social/usernames/yeniad': 'veli' }, 'ad başkasına yazılmış'], ['patron', { 'social/profiles/ali/username': 'Baska', 'social/profiles/ali/key': 'baska' }, 'ad kaydı yok'],
      ['patron', { 'social/profiles/ali/key': 'yeniad', 'social/usernames/yeniad': 'ali', 'social/usernames/ali': null, 'social/profiles/ali/username': null }, 'ad silinmiş'], ['patron', { 'social/usernames/yeniad': 'ali' }, 'profil eski adda'], ['patron', { 'social/usernames/ali': null }, 'kullanılan ad boşaltılıyor']]) await adDegis(kim, yama, false, not);
    await yazar('ali', 'social/usernames/bosad', 'ali'); await yazar('ali', 'social/usernames/ali', null);
    for (const [u, k, v] of [['ali', 'ali', 'veli'], ['ali', 'bosad', 'veli'], ['ali', 'veli', 'ali'], ['ali', 'veli', null], ['ali', 'bosad', 5], [null, 'bosad', 'ali'], [null, 'ali', null], ['robot', 'ali', null], ['patron', 'mudur', null], ['patron', 'bosad', 'mudur'], ['patron', 'Buyuk', null]]) await yazamaz(u, 'social/usernames/' + k, v);
    await okur(null, 'social/usernames');

    // ── kendi kaydı: başkası yazamaz ve silemez; askıdaki oyuncu yazamaz ama kaydını silebilir ──
    const kendi = async (yol, deger, { okunur = false, sil = true } = {}) => { const y = (u) => yol.replace('$uid', u);
      await yazar('ali', y('ali'), deger); for (const u of ['veli', 'robot', null]) { await yazamaz(u, y('ali'), deger); await yazamaz(u, y('ali'), null); } for (const u of ['kacak', 'bekleyen']) await yazamaz(u, y(u), deger); for (const u of ['donmus', 'affedilen']) await yazar(u, y(u), deger);
      if (sil) await yazar('kacak', y('kacak'), null); if (okunur) return; await okur('ali', y('ali')); for (const u of ['veli', 'patron', null]) await okuyamaz(u, y('ali')); };
    const SAYILAR = { wins: 6, losses: 1, draws: 1, games: 8, seri: 2 };
    await kendi('social/presence/$uid', { state: 'online' }, { okunur: true }); await okur(null, 'social/presence');
    for (const k of ['stats', 'resultReceipts', 'headToHead']) await kendi(`social/${k}/$uid`, SAYILAR); await kendi('social/weeklyStats/2026-W53/$uid', SAYILAR);
    for (const [k, v] of [['wins', 300001], ['losses', 300001], ['draws', 300001], ['games', 900001]]) for (const b of [-1, v, 'x']) await yazamaz('ali', 'social/stats/ali', { [k]: b });
    await yazar('ali', 'social/blocks/ali', { veli: true }); for (const u of ['veli', 'patron', null]) { await yazamaz(u, 'social/blocks/ali', { veli: true }); await okuyamaz(u, 'social/blocks/ali'); } await okur('ali', 'social/blocks/ali');

    // ── sıralamalar: aralık dışı ve geriye giden rekor geçmez; yönetici yalnız siler ──
    for (const [t, tum] of [['allTime', true], ['weekly/2026-W53', false]]) {
      const L = `social/leaderboards/${t}/`, H = `social/higherLower/${t}/`;
      await kendi(L + '$uid', { username: 'Ali', ...SAYILAR, hlBest: 9 }, { okunur: true }); await kendi(H + '$uid', { username: 'Ali', best: 9, question: 'goals', questionLabel: 'Gol', at: 1 }, { okunur: true }); await okur(null, `social/leaderboards/${t}`); await okur(null, `social/higherLower/${t}`);
      await yazamaz('veli', L + 'veli', { username: 'Veli', hlBest: -1 }); await yazamaz('veli', H + 'veli', { username: 'Veli', best: -1 }); await yazamaz('ali', L + 'ali', { wins: 6 }); await yazamaz('ali', H + 'ali', { best: 9 }); await yazamaz('ali', H + 'ali', { username: 'Ali' });
      for (const [k, liste] of Object.entries({ wins: [-1, 100001, 'x'], losses: [-1, 100001, 'x'], draws: [-1, 100001, 'x'], games: [-1, 300001, 'x'], hlBest: [-1, 10001, 'x', ...(tum ? [8] : [])], username: [uzun(25), 5] })) for (const b of liste) await yazamaz('ali', L + 'ali', { username: 'Ali', wins: 6, hlBest: 9, [k]: b });
      for (const [k, liste] of Object.entries({ best: [-1, 10001, 'x', ...(tum ? [8] : [])], username: [uzun(25), 5], question: [uzun(9), 5], questionLabel: [uzun(81), 5], at: ['x'], baska: [1] })) for (const b of liste) await yazamaz('ali', H + 'ali', { username: 'Ali', best: 9, [k]: b });
      for (const [k, v] of [['hlBest', 10], ['hlAt', 2], ['hlQuestionLabel', 'y']]) { await yazar('patron', `${L}ali/${k}`, null); await yazamaz('patron', `${L}ali/${k}`, v); await yazamaz('patron', `${L}mudur/${k}`, null); await yazamaz('robot', `${L}ali/${k}`, null); }
      await yazar('patron', H + 'ali', null); await yazamaz('patron', H + 'ali', { username: 'Ali', best: 10 }); await yazamaz('patron', H + 'mudur', null); await yazamaz('patron', L + 'ali', null);
    }

    // ── arkadaşlık, parti, davet ──
    const iki = async (yol, izinli, deger) => { for (const u of izinli) await yazar(u, yol, deger); for (const u of ['can', 'robot', null]) { await yazamaz(u, yol, deger); await yazamaz(u, yol, null); } };
    await iki('social/friends/ali/veli', ['ali', 'veli'], true); for (const u of ['donmus', 'affedilen']) { await yazar(u, 'social/friends/ali/' + u, true); await yazar(u, 'social/friendRequests/ali/' + u, { username: u }); await yazar(u, 'social/userParty/' + u, 'p2'); await yazar(u, 'social/partyInvites/ali/p9', { fromUid: u }); await okur(u, 'social/userParty/ali'); await okur(u, 'social/partyInvites/' + u); await okur(u, 'social/partyInvites/ali/p1'); } for (const u of ['kacak', 'bekleyen']) { await yazamaz(u, 'social/friends/ali/' + u, { a: 1 }); await yazamaz(u, 'social/friendRequests/veli/' + u, { username: u }); } await yazar('kacak', 'social/friends/ali/kacak', null);
    await okur('ali', 'social/friends/ali'); await okur('veli', 'social/friends/ali/veli'); for (const [u, y] of [['veli', 'ali'], ['can', 'ali/veli'], [null, 'ali/veli']]) await okuyamaz(u, 'social/friends/' + y);
    await yazar('veli', 'social/friendRequests/ali/veli', { username: 'veli' }); await yazamaz('veli', 'social/friendRequests/ali/veli', { ad: 'veli' }); for (const u of ['ali', 'can', null]) await yazamaz(u, 'social/friendRequests/ali/veli', { username: 'veli' });
    for (const u of ['ali', 'can']) await yazar(u, 'social/friendRequests/ali/can', null); for (const u of ['veli', null]) await yazamaz(u, 'social/friendRequests/ali/can', null); await yazar('kacak', 'social/friendRequests/ali/kacak', null);
    await okur('ali', 'social/friendRequests/ali'); await okur('can', 'social/friendRequests/ali/can'); for (const [u, y] of [['veli', 'ali'], ['veli', 'ali/can'], [null, 'ali/can']]) await okuyamaz(u, 'social/friendRequests/' + y);
    await yazar('ali', 'social/userParty/ali', 'p2'); await yazar('veli', 'social/userParty/ali', null); await yazar('ali', 'social/userParty/can', null); for (const [u, v] of [['veli', 'p2'], ['can', null], ['can', 'p2'], [null, null]]) await yazamaz(u, 'social/userParty/ali', v);
    await yazar('veli', 'social/partyInvites/can/p1', { fromUid: 'veli' }); for (const [u, kime] of [['ali', 'ali'], ['veli', 'ali'], ['ali', 'can']]) await yazar(u, `social/partyInvites/${kime}/p1`, null); for (const [u, v] of [['can', { fromUid: 'veli' }], ['can', null], [null, null]]) await yazamaz(u, 'social/partyInvites/ali/p1', v);
    await okur('ali', 'social/userParty/ali'); await okur('veli', 'social/partyInvites/ali/p1'); await okur('ali', 'social/partyInvites/ali'); for (const u of ['veli', null]) await okuyamaz(u, 'social/partyInvites/ali');
    for (const y of ['social/userParty/ali', 'social/partyInvites/ali/p1']) for (const u of ['kacak', 'bekleyen', null]) await okuyamaz(u, y); for (const u of ['kacak', 'bekleyen']) { await okuyamaz(u, 'social/partyInvites/' + u); await yazamaz(u, 'social/userParty/' + u, 'p2'); await yazamaz(u, 'social/partyInvites/can/p9', { fromUid: u }); }

    // ── ortak alanlar: oturumsuz, askıdaki ve yeni ad seçmemiş oyuncu giremez; bakımda yalnız yönetici yazar ──
    const bakim = (acik) => env.withSecurityRulesDisabled((c) => set(ref(c.database(), 'gameControl/settings/maintenance'), acik));
    for (const y of ['rooms/oda', 'reverseXI/rooms/oda', 'social/partyPending/p1', 'social/partyRoomLeases/xox/K1', 'social/matchQueues/xox', 'social/universalQueuesV2/en11']) {
      for (const u of ['ali', 'donmus', 'affedilen', 'uslu']) { await yazar(u, y, { deneme: u }); await okur(u, y); } for (const u of ['kacak', 'bekleyen', null]) { await yazamaz(u, y, { deneme: 1 }); await yazamaz(u, y, null); await okuyamaz(u, y); } await yazamaz('adli', y, { deneme: 1 });
      await bakim(true); await yazamaz('ali', y, { deneme: 1 }); await yazar('patron', y, { deneme: 1 });
    }
    // ── parti: var olan partiyi yalnız lideri (veli) ya da üyesi (ali) değiştirir; yeni partiyi oturumu açık herkes kurar ──
    for (const u of ['ali', 'veli']) { await yazar(u, 'social/parties/p1', { deneme: u }); await yazar(u, 'social/parties/p1', null); await okur(u, 'social/parties/p1'); }
    for (const u of ['can', 'donmus', 'affedilen', 'uslu']) { await yazamaz(u, 'social/parties/p1', { deneme: u }); await yazamaz(u, 'social/parties/p1', null); await yazamaz(u, 'social/parties/p1/leaderUid', u); await okur(u, 'social/parties/p1'); await yazar(u, 'social/parties/p9', { leaderUid: u }); }
    for (const u of ['kacak', 'bekleyen', null]) { await yazamaz(u, 'social/parties/p1', { deneme: 1 }); await yazamaz(u, 'social/parties/p1', null); await okuyamaz(u, 'social/parties/p1'); }
    await yazamaz('adli', 'social/parties/p9', { leaderUid: 'adli' });
    await bakim(true); await yazamaz('ali', 'social/parties/p1', { deneme: 1 }); await yazamaz('patron', 'social/parties/p1', { deneme: 1 }); await bakim(false);
    await yazamaz('adli', 'social/partyInvites/can/p9', { fromUid: 'adli' }); await yazar('uslu', 'social/partyInvites/can/p9', { fromUid: 'uslu' }); await bakim(true); await yazamaz('ali', 'social/partyInvites/can/p9', { fromUid: 'ali' }); await yazar('patron', 'social/partyInvites/can/p9', { fromUid: 'patron' });

    // ── şikâyet: kendi adına, bir kez; yazan bile geri okuyamaz ──
    await kayit({ yol: 'social/reports/r2', kim: 'ali', deger: { by: 'ali', kind: 'player', at: 1, text: 'x' }, zorunlu: ['by', 'kind', 'at'], bozuk: { by: ['veli'], kind: [uzun(17), 5], text: [uzun(601), 5] }, engelli: ['veli', null], birKez: true, silinmez: true, okuyan: ['patron', 'robot'], okuyamayan: ['ali', null] });
    await yazar('kacak', 'social/reports/r2', { by: 'kacak', kind: 'content', at: 1 });

    // ── toplu okuma ve tanımsız yerler kapalı ──
    for (const y of ['', 'social', 'rooms', 'reverseXI/rooms', 'moderation', 'moderation/suspensions', 'social/friends', 'social/friendRequests', 'social/stats', 'social/resultReceipts', 'social/headToHead', 'social/userParty', 'social/partyInvites', 'social/parties', 'social/partyPending', 'social/blocks', 'social/matchQueues', 'social/yeni', 'yeni'])
      for (const u of ['ali', 'patron', null]) await okuyamaz(u, y);
    for (const y of ['', 'social', 'social/profiles', 'social/leaderboards', 'social/yeni', 'yeni', 'rooms', 'moderation']) for (const u of ['ali', 'patron', 'robot', null]) await yazamaz(u, y, { x: 1 });
    return sayi;
  } finally { await env.cleanup(); }
}
