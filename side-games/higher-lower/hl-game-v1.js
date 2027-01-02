/* NEON XI — Higher or Lower (single player).
   Each game draws one question ("Hangisi daha çok millî maça çıktı?") and keeps it until the first
   mistake. Two players are shown; pick the one with the higher value (or the older/younger one for the
   age questions). Right: the winner stays, the other card is replaced. Wrong: the streak is shown and
   saved as a personal record; hl-records-v1.js adds weekly and all-time leaderboards when signed in.
   A new game always starts with a different question than the last one. */
(() => {
  'use strict';
  const app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
  const today = new Date();
  const ageOf = b => { if (!b) return null; const d = new Date(b + 'T00:00:00Z'); let a = today.getUTCFullYear() - d.getUTCFullYear(); if (today.getUTCMonth() < d.getUTCMonth() || (today.getUTCMonth() === d.getUTCMonth() && today.getUTCDate() < d.getUTCDate())) a--; return a; };
  // The whole birth date: late questions are about players born months apart, and both cards read '28 yaş · 1998'.
  // An age only for players still active (the pool has no dates of death)
  const born = p => (p.st === 'active' ? ageOf(p.b) + ' yaş · ' : '') + p.b.split('-').reverse().join('.');
  const days = b => b ? Date.parse(b + 'T00:00:00Z') / 864e5 : null;
  const POS = { Goalkeeper: 'Kaleci', Defender: 'Defans', Midfield: 'Orta saha', Attack: 'Forvet' };

  /* Question bank. value(p) must return a comparable number or null; higher wins unless low:true. */
  const QUESTIONS = [
    { id: 'caps', q: 'Hangisi daha çok millî maça çıktı?', key: 'caps', fmt: v => nf.format(v) + ' millî maç' },
    { id: 'ig', q: 'Hangisi millî takımda daha çok gol attı?', key: 'ig', fmt: v => nf.format(v) + ' millî gol' },
    { id: 'yc', q: 'Hangisi daha çok sarı kart gördü?', sub: 'Kariyer boyunca tüm resmî kulüp turnuvalarında', key: 'yc', fmt: v => nf.format(v) + ' sarı kart' },
    { id: 'rc', q: 'Hangisi daha çok kırmızı kart gördü?', sub: 'Kariyer boyunca tüm resmî kulüp turnuvalarında', key: 'rc', fmt: v => nf.format(v) + ' kırmızı kart' },
    { id: 'old', q: 'Hangisi daha yaşlı?', key: 'b', value: p => p.b ? -days(p.b) : null, fmt: (v, p) => born(p) },
    { id: 'young', q: 'Hangisi daha genç?', key: 'b', value: p => p.b ? days(p.b) : null, fmt: (v, p) => born(p) },
    { id: 'g', q: 'Hangisi kariyerinde daha çok gol attı?', sub: 'Tüm resmî kulüp turnuvaları · millî takım hariç', key: 'g', fmt: v => nf.format(v) + ' gol' },
    { id: 'a', q: 'Hangisi daha çok asist yaptı?', sub: 'Kariyer boyunca tüm resmî kulüp turnuvalarında', key: 'a', fmt: v => nf.format(v) + ' asist' },
    { id: 'ap', q: 'Hangisi kariyerinde daha çok maça çıktı?', sub: 'Tüm resmî kulüp turnuvaları · millî takım hariç', key: 'ap', fmt: v => nf.format(v) + ' maç' },
    { id: 'h', q: 'Hangisi daha uzun?', key: 'h', fmt: v => nf.format(v) + ' cm' },
    { id: 'short', q: 'Hangisi daha kısa?', key: 'h', value: p => p.h != null ? -p.h : null, fmt: (v, p) => nf.format(p.h) + ' cm' },
    { id: 'cl', q: 'Hangisi daha çok kulüpte forma giydi?', sub: 'A takım kulüpleri (altyapı ve B takımları hariç)', key: 'cl', fmt: v => nf.format(v) + ' kulüp' },
    { id: 'sl', q: "Hangisi Süper Lig'de daha çok maça çıktı?", sub: 'Tüm zamanlar · eski oyuncular dahil', key: 'sl', positive: true, fmt: v => nf.format(v) + ' Süper Lig maçı' },
    { id: 'wc', q: "Hangisi daha çok Dünya Kupası kadrosunda yer aldı?", sub: '1930-2026 · erkekler Dünya Kupası', key: 'wc', positive: true, fmt: v => v + ' Dünya Kupası' }
  ];
  const COUNTS = new Set(['rc', 'cl', 'wc']);
  const valueOf = (q, p) => q.value ? q.value(p) : (typeof p[q.key] === 'number' ? p[q.key] : null);
  const shown = (q, p) => q.fmt(p[q.key], p);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('nxHL:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('nxHL:' + k, JSON.stringify(v)); } catch {} }
  };
  const S = { players: [], meta: null, screen: 'boot', q: null, stay: null, chal: null, streak: 0, used: new Set(), busy: false, lastPick: null, board: 'all' };

  /* ---------- pairing ---------- */
  // positive: only players who have the stat at all (Süper Lig questions skip players who never played there).
  // Explicit player IDs keep weekly imports and same-name players out of the quiz.
  const familiar = new Set([
    8198, 28003, 342229, 418560, // Cristiano Ronaldo, Lionel Messi, Kylian Mbappé, Erling Haaland
    937958, 401923, 17121, 371998, // Lamine Yamal, Victor Osimhen, Pelé, Vinicius Junior
    861410, 683840, 502670, 581678, // Arda Güler, Pedri, Khvicha Kvaratskhelia, Jude Bellingham
    487469, 8024, 357662, 68290, // Vitinha, Diego Maradona, Declan Rice, Neymar
    192565, 28396, 433177, 27992, // Leroy Sané, Edin Dzeko, Bukayo Saka, Luka Modrić
    128223, 288230, 3111, 433049, // Álvaro Morata, Ousmane Dembélé, Zinedine Zidane, Youssef En-Nesyri
    3139, 341429, 204069, 369081, // David Beckham, Davinson Sánchez, Milan Škriniar, Federico Valverde
    39152, 349066, 132098, 503482, // Radamel Falcao, Alexander Isak, Harry Kane, Min-jae Kim
    296622, 33706, 225083, 36139, // Marco Asensio, Nani, N'Golo Kanté, Dušan Tadić
    287579, 598577, 451276, 56416, // Sofyan Amrabat, Florian Wirtz, Dominik Szoboszlai, Dries Mertens
    5023, 580195, 58088, 3455, // Gianluigi Buffon, Jamal Musiala, Fernando Muslera, Zlatan Ibrahimović
    147487, 105521, 53622, 44352, // Vincent Aboubakar, Ciro Immobile, İlkay Gündoğan, Luis Suárez
    179184, 369316, 454567, 398073, // Michy Batshuayi, Ferdi Kadıoğlu, Orkun Kökçü, Achraf Hakimi
    15185, 406625, 495666, 576024, // Lukas Podolski, Lautaro Martínez, William Saliba, Julián Alvarez
    38253, 238223, 217111, 318077, // Robert Lewandowski, Ederson, Hakim Ziyech, Lucas Torreira
    228645, 382528, 207929, 3140, // Wout Weghorst, Kerem Aktürkoğlu, Dele Alli, Ronaldo
    541537, 568177, 68863, 316264, // Barış Alper Yılmaz, Cole Palmer, Mauro Icardi, Martin Ødegaard
    139503, 341647, 3373, 320141, // Enner Valencia, Cengiz Ünder, Ronaldinho, Çağlar Söyüncü
    145988, 88103, 406635, 45671, // Wilfried Zaha, James Rodríguez, Phil Foden, Cenk Tosun
    3979, 119031, 191614, 648195, // Iker Casillas, Kaan Ayhan, Fred, Enzo Fernández
    39333, 292199, 236471, 25557, // Caner Erkin, Uğurcan Çakır, Ozan Tufan, Sergio Ramos
    4257, 480692, 3207, 148455, // Samuel Eto'o, Luis Díaz, Thierry Henry, Mohamed Salah
    44068, 40433, 8021, 216603, // Juan Mata, Alexis Sánchez, Johan Cruyff, İrfan Can Kahveci
    72347, 125781, 10, 7600, // Franz Beckenbauer, Antoine Griezmann, Miroslav Klose, Andrés Iniesta
    82442, 337800, 411295, 238055, // Olivier Giroud, Gedson Fernandes, Raphinha, Rafa Silva
    413112, 96341, 396908, 357565, // Aurélien Tchouaméni, Romelu Lukaku, Yunus Akgün, Rodri
    3163, 18922, 3332, 42460, // Frank Lampard, Karim Benzema, Wayne Rooney, Ivan Perišić
    7607, 118287, 5958, 613725, // Xavi, Rachid Ghezzal, Francesco Totti, İsmail Yüksek
    88755, 48280, 45320, 35664, // Kevin De Bruyne, Edinson Cavani, Ángel Di María, Mesut Özil
    200512, 55605, 51894, 3408, // Sadio Mané, Hasan Ali Kaldırım, Mert Günok, Diego Forlán
    258004, 17259, 7518, 199316, // Rúben Dias, Manuel Neuer, Roberto Carlos, Abdülkerim Bardakcı
    240306, 475413, 475959, 17965, // Bruno Fernandes, Sacha Boey, Josko Gvardiol, Hugo Lloris
    58358, 161056, 314353, 5775, // Thomas Müller, Joshua Kimmich, Trent Alexander-Arnold, Fabio Cannavaro
    91845, 15951, 411975, 258626, // Heung-min Son, Dani Alves, Jules Koundé, Talisca
    7767, 241641, 50202, 3109, // Fernando Torres, Bernardo Silva, Eden Hazard, Steven Gerrard
    4380, 315858, 5817, 3372, // Robin van Persie, Gianluigi Donnarumma, Andrea Pirlo, Rivaldo
    336077, 258923, 7980, 65230, // Altay Bayındır, Marcus Rashford, David Villa, Sergio Busquets
    39381, 22068, 845654, 108390, // Gareth Bale, Franck Ribéry, Kenan Yıldız, Thibaut Courtois
    357164, 3516, 35518, 4360, // Rafael Leão, Edwin van der Sar, David Silva, Arjen Robben
    4673, 29241, 18944, 26399, // Wesley Sneijder, Thiago Silva, Gerard Piqué, Sergio Agüero
    171424, 139208, 32467, 5803, // Riyad Mahrez, Virgil van Dijk, Ivan Rakitic, Paolo Maldini
    3522, 31909, 58864, 326330, // Andriy Shevchenko, Toni Kroos, Pierre-Emerick Aubameyang, Frenkie de Jong
    45146, 5658, 15511, 640428, // Mario Balotelli, Petr Cech, Robinho, Eduardo Camavinga
    4289, 306462, 86792, 38593, // Alessandro Del Piero, Mert Hakan Yandaş, Xherdan Shaqiri, Marek Hamsik
    412363, 7939, 2219, 121483, // Rodrygo, Gheorghe Hagi, Philipp Lahm, Jan Oblak
    3183, 29260, 164770, 122153, // Patrick Vieira, Giorgio Chiellini, Raphaël Varane, Paul Pogba
    34572, 63, 462250, 3924, // Mario Mandzukic, Michael Ballack, João Félix, Didier Drogba
    3182, 2514, 126414, 3226, // Ashley Cole, Bastian Schweinsteiger, Hakan Çalhanoğlu, Nicolas Anelka
    424204, 16306, 39153, 206, // Alphonso Davies, Casemiro, Gonzalo Higuaín, Oliver Kahn
    1397, 26485, 16135, 14132, // Michael Owen, Jérôme Boateng, Ryan Babel, Pepe
    238407, 3406, 4010, 34987, // Alexander Sørloth, Ryan Giggs, Dirk Kuyt, Burak Yilmaz
    21369, 3160, 7476, 77, // Arda Turan, John Terry, Xabi Alonso, Lúcio
    82130, 7594, 57162, 3407, // Gökhan Töre, Carles Puyol, Sofiane Feghouli, Ruud van Nistelrooy
    52920, 3235, 95424, 3363, // Marcelo, Rio Ferdinand, Kyle Walker, Hakan Şükür
    59016, 4188, 8806, 3187, // David Alaba, Ricardo Quaresma, Cesc Fàbregas, Dennis Bergkamp
    7825, 85864, 77966, 22388, // Pepe Reina, Loris Karius, Oğuzhan Özyakup, Bafétimbi Gomis
    101045, 401173, 3216, 44402, // Ruud Gullit, Jadon Sancho, Milan Baros, Mehmet Topal
    602105, 33793, 131789, 186590, // Antony, Gökhan Gönül, Roberto Firmino, John Stones
    44779, 6288, 80562, 39728, // Diego Costa, Mario Gómez, Hulk, Mats Hummels
    86202, 74471, 203460, // Antonio Rüdiger, Marco van Basten, Jack Grealish
    5937, 156617, 16101, 59377, // Cafu, Marcelo Brozović, Atiba Hutchinson, David de Gea
    4077, 177907, 13091, 339808, // Rüştü Reçber, Harry Maguire, Yaya Touré, Theo Hernández
    5800, 7942, 111873, 9594, // Dida, Romário, Emiliano Martínez, Vincent Kompany
    4153, 5782, 206050, 117619, // Roberto Baggio, Emre Belözoglu, Paulo Dybala, Zico
    646740, 35207, 5588, 4385, // Gavi, Marco Reus, Michael Essien, Patrick Kluivert
    5758, 39679, 5813, 85288, // Edgar Davids, Marouane Fellaini, Gennaro Gattuso, Isco
    3397, 4171, 971570, 74857, // Paul Scholes, Alessandro Nesta, Endrick, Marc-André ter Stegen
    546543, 225693, 207834, 4276, // Darwin Núñez, Fabinho, Yassine Bounou, Carlos Tevez
    197838, 40205, 12000, 5876, // Jamie Vardy, Demba Ba, Eric Cantona, Adriano
    340879, 4146, 31095, 46741, // Merih Demiral, David Trezeguet, Nuri Sahin, David Luiz
    466810, 120630, 35537, 6934, // Ansu Fati, Emmanuel Emenike, Felipe Melo, Tuncay Sanli
    60444, 35026, 22382, 3241, // Thiago Alcántara, Selcuk Inan, Moussa Sow, Harry Kewell
    5821, 7079, 13829, 7237, // Filippo Inzaghi, Volkan Demirel, Diego Lugano, Sabri Sarioglu
    5354, 5855, 1792, // Juninho Pernambucano, Cláudio Taffarel, Hamit Altintop
    3129, 7043, 3520, 239878, // Gheorghe Popescu, Semih Sentürk, Pierre van Hooijdonk, Fatih Terim
    6875, 3708, 8186, 7041, // İlhan Mansız, Jay-Jay Okocha, Daniel González Güiza, Servet Cetin
    3380, 5791, 3381, 6102, // Bülent Korkmaz, Okan Buruk, Ümit Davala, Hasan Şaş
    114619, 6904, 6924, // Şenol Güneş, Sergen Yalçın, Fatih Tekke
    175988, 90976, 6914, // Anthony Nwakaeme, Tanju Çolak, İbrahim Üzülmez
    92225, 92222, 37944, // Aykut Kocaman, Rıdvan Dilmen, Bobô
    18537, 3366, // Alex de Souza, Kaká
  ]);
  function quizPlayers(rows) {
    const players = rows.filter(p => familiar.has(p.id)).map(p => {
      // Incomplete historical assist and disciplinary records.
      if (p.id === 18537) return { ...p, n: 'Alex de Souza', a: null, yc: null, rc: null };
      return p;
    });
    // Kaká is missing from the weekly feed. Use only documented metrics.
    if (!players.some(p => p.id === 3366)) {
      players.push({ id: 3366, n: 'Kaká', nat: 'Brezilya', pos: 'Midfield', st: 'legend',
        b: '1982-04-22', h: 186, caps: 92, ig: 29, wc: 3, cl: 4, r: 0 });
    }
    return players;
  }
  function poolFor(q) { return S.players.filter(p => { if (!familiar.has(p.id)) return false; const v = valueOf(q, p); return v != null && (!q.positive || v > 0); }); }
  // Returns a challenger for `stay`. The newcomer is higher or lower than the stayer with equal odds,
  // so "always keep the player on screen" is no strategy. `want` forces a direction ('up'/'down').
  // Gap between two values on a fair scale: counts and money by ratio (so 3 vs 4 cards is as close as
  // 30 vs 40 matches), birth dates in days, heights in cm.
  function gap(q, a, b) {
    if (q.key === 'b') return Math.abs(a - b) / 365;     // years
    if (q.key === 'h') return Math.abs(a - b) / 6;       // 6 cm ≈ one "step"
    return Math.abs(Math.log((Math.abs(a) + 1) / (Math.abs(b) + 1)));
  }
  // Returns a challenger for `stay` whose value is close to the stayer's: the nearest few players on one
  // side (at least minGap apart), chosen among well-known players. The side is random (higher or lower with equal odds), so
  // "always keep the player on screen" is no strategy. The longer the streak, the nearer the pick.
  function pickChallenger(q, stay, want) {
    const pool = S.pool, sv = valueOf(q, stay);
    const dir = want || (Math.random() < 0.5 ? 'up' : 'down');
    const nearest = Math.max(6, 16 - S.streak);          // 16 closest at the start, 6 from streak 10
    // A minimum gap that shrinks as the streak grows: ~35% apart (or 4 cm, 3 years) on the first answers,
    // half of that at streak 7-8, and never below a quarter of it, so long streaks stay fair.
    const minGap = (q.key === 'b' ? 3 : q.key === 'h' ? 0.7 : 0.30) * Math.max(0.25, 1 - S.streak / 15);
    // Red cards, clubs and World Cups are small whole numbers: 1 against 2 is a coin toss nobody can know. Two apart until
    // the streak is long
    const apart = COUNTS.has(q.key) && S.streak < 10 ? 2 : 0;
    const onSide = p => { const v = valueOf(q, p); return dir === 'up' ? v > sv : v < sv; };
    const free = p => p.id !== stay.id && p.n.trim().toLowerCase() !== stay.n.trim().toLowerCase() && !S.used.has(p.id);
    let list = pool.filter(p => free(p) && onSide(p));
    if (!list.length) return null; // nobody on that side (e.g. the stayer is the top value): caller draws a new pair
    list.sort((x, y) => gap(q, valueOf(q, x), sv) - gap(q, valueOf(q, y), sv));
    const wide = list.filter(p => gap(q, valueOf(q, p), sv) >= minGap && Math.abs(valueOf(q, p) - sv) >= apart);
    if (wide.length) list = wide;
    return list[Math.floor(Math.random() * Math.min(list.length, nearest))];
  }
  function chooseQuestion() {
    const active = new Set(S.meta?.active_metrics || []);
    const ok = QUESTIONS.filter(q => active.has(q.key) || (q.key === 'b' && active.has('b')));
    const last = store.get('lastQ', ''), recent = store.get('recentQ', []);
    let options = ok.filter(q => q.id !== last && !recent.slice(-3).includes(q.id));
    if (!options.length) options = ok.filter(q => q.id !== last);
    const q = options[Math.floor(Math.random() * options.length)];
    store.set('lastQ', q.id); store.set('recentQ', recent.concat(q.id).slice(-6));
    return q;
  }

  /* ---------- screens ---------- */
  function initials(name) { return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr-TR'); }
  function card(p, role, reveal) {
    const q = S.q, hidden = !reveal;
    return `<button type="button" class="hl-card ${role}" data-pick="${p.id}" aria-label="${esc(p.n)} seç">
      <img class="hl-holo" src="./assets/hl-holo-${role.startsWith('stay') ? 'lime' : 'cyan'}-v1.webp" alt="" decoding="async">
      <span class="hl-mono">${esc(initials(p.n))}</span>
      <span class="hl-name">${esc(p.n)}</span>
      <span class="hl-meta">${esc([POS[p.pos], p.nat].filter(Boolean).join(' · '))}</span>
      <span class="hl-club">${esc(p.club || (p.st === 'active' ? 'Kulüpsüz' : 'Emekli / eski oyuncu'))}</span>
      <span class="hl-value${hidden ? ' hidden' : ''}" data-value="${p.id}">${hidden ? '?' : esc(shown(q, p))}</span>
    </button>`;
  }
  /* Standard side-game menu (side-games/sidegame-skin-v2.css .sgm), like the other games. The sg-skin
     class is on the body only while the menu is open, so the game screens keep their own look. */
  const SGM_ICONS = {
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M10 5h4M11 18.5h2"/>',
    friends: '<circle cx="9" cy="8.5" r="3.1"/><path d="M3.5 20v-2c0-3.5 2.3-5.4 5.5-5.4s5.5 1.9 5.5 5.4v2M17 6a3 3 0 0 1 0 5.8m1.2 2c2 .6 3 2.2 3 4.6V20"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.5h5m-2.5-2.5v5"/>',
    arrow: '<path d="m9 6 6 6-6 6"/>'
  };
  const sgmIcon = n => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SGM_ICONS[n]}</svg>`;
  const sgmMode = (view, label, detail, icon, disabled) => `<button type="button" class="sgm-mode"${disabled ? ' disabled' : ` data-view="${view}"`} aria-label="${esc(label + '. ' + detail)}"><span class="sgm-mode-icon">${sgmIcon(icon)}</span><span class="sgm-mode-copy"><strong>${esc(label)}</strong><small>${esc(detail)}</small></span>${disabled ? '<span class="sgm-soon">YAKINDA</span>' : `<span class="sgm-mode-arrow">${sgmIcon('arrow')}</span>`}</button>`;
  const sgmFrame = inner => `<div class="sgm"><a class="sgm-logo" href="../index.html" aria-label="Yan oyunlara dön"><img src="../../assets/ui/logo-neon-xi.svg" alt="NEON XI"><span>YAN OYUNLAR</span></a>
    <div class="sgm-hero"><h1>HIGHER<br><span>OR LOWER</span></h1><p>İki futbolcu, tek soru. Doğru olanı seç, seriyi büyüt.</p></div>
    <img class="sgm-emblem" src="../assets/hl-emblem-v1.svg" alt="" aria-hidden="true" decoding="async" draggable="false">${inner}</div>`;
  function renderMenu(view) {document.documentElement.dataset.nxMusic='menu';
    S.screen = 'menu'; S.menuView = view || 'modes'; document.body.classList.remove('hl-oyunda'); document.body.classList.add('sg-skin');
    const best = store.get('best', 0);
    let inner;
    if (S.menuView === 'local') {
      inner = `<section class="sgm-panel" aria-label="Tek telefon"><h2 class="sgm-heading">TEK TELEFON<button type="button" class="sgm-back" id="hlMenuBack">← GERİ</button></h2><div class="sgm-sheet">
        <div class="hl-mybest"><span>KİŞİSEL REKOR</span><b>${best}</b></div>
        <button type="button" class="sgm-btn primary" id="hlPlay">OYUNU BAŞLAT</button>
        <p class="sgm-note">Her yeni oyunda soru değişir. İlk yanlış cevapta oyun biter; serin rekor tablosuna yazılır.</p></div></section>`;
    } else {
      inner = `<section class="sgm-panel" aria-label="Oyun modu seç"><h2 class="sgm-heading">OYUN MODUNU SEÇ</h2><div class="sgm-grid">
        ${sgmMode('local', 'TEK TELEFON', 'Tek başına oyna, serini büyüt', 'phone')}
        ${sgmMode('friends', 'ARKADAŞLARINLA OYNA', 'Partini kur, arkadaşını davet et', 'friends', true)}
        ${sgmMode('match', 'RAKİP ARA', 'Çevrimiçi bir rakiple eşleş', 'search', true)}
        </div></section>
        <section class="sgm-how" aria-label="Nasıl oynanır"><div class="sgm-how-badge" aria-hidden="true">?</div><div><h3>NASIL OYNANIR?</h3><p>Her oyunda bir soru gelir (millî maç, gol, kart, boy…). İki futbolcudan doğru olana dokun; bilirsen kazanan kalır, yeni rakip gelir. İlk hatada oyun biter.</p></div></section>
        <section class="sgm-panel hl-records" aria-label="Rekorlar"><h2 class="sgm-heading">REKORLAR<span class="nxlb-live">CANLI</span></h2>
        <div class="hl-board">
        <div class="hl-tabs"><button type="button" data-board="all" class="${S.board === 'all' ? 'on' : ''}">TÜM ZAMANLAR</button><button type="button" data-board="weekly" class="${S.board === 'weekly' ? 'on' : ''}">HAFTALIK</button></div>
        ${S.board === 'weekly' && window.NEON_LB ? `<p class="hl-board-note">Yeni hafta başlamasına <b>${window.NEON_LB.weekLeft()}</b></p>` : ''}
        <div class="hl-rows" id="hlRows"><div class="hl-empty">Rekorlar yükleniyor…</div></div>
        </div></section>`;
    }
    app.innerHTML = sgmFrame(inner);
    app.querySelectorAll('[data-view]').forEach(b => b.onclick = () => renderMenu(b.dataset.view));
    const back = document.getElementById('hlMenuBack'); if (back) back.onclick = () => renderMenu();
    const play = document.getElementById('hlPlay'); if (play) play.onclick = start;
    app.querySelectorAll('[data-board]').forEach(b => b.onclick = () => { S.board = b.dataset.board; renderMenu(); });
    fillBoard();
  }
  // Live board: re-renders on every database change while the menu is open.
  function fillBoard() {
    S.boardOff?.(); S.boardOff = null;
    const box = document.getElementById('hlRows'); if (!box) return;
    const api = window.NEON_HL_RECORDS, LB = window.NEON_LB;
    if (!api || !LB) { box.innerHTML = '<div class="hl-empty">Rekorlar yükleniyor…</div>'; return; }
    const board = S.board;
    S.boardOff = api.watch(board, (rows, err) => {
      const el = document.getElementById('hlRows'); if (!el || S.board !== board || S.screen !== 'menu') return;
      if (!rows) { el.innerHTML = `<div class="hl-empty">${esc(err && err.message || 'Liderlik tablosu şu an açılamıyor.')}</div>`; return; }
      el.innerHTML = LB.html(rows.map(r => ({ uid: r.uid, username: r.username, score: r.best })), {
        id: 'hl-' + board, me: (rows.find(r => r.me) || {}).uid, unit: 'SERİ', limit: 20,
        empty: board === 'weekly' ? 'Bu hafta henüz rekor yok. İlk sen ol!' : 'Henüz rekor yok.'
      });
      LB.paint(el, uid => api.avatar(uid));
    });
  }
  let loaded = null;   // the menu opens before the players are there: who is quicker waits on the button
  async function start() {
    if (!S.meta) {
      const play = document.getElementById('hlPlay'); if (play) { play.disabled = true; play.textContent = 'OYUNCULAR YÜKLENİYOR…'; }
      if (!(await loaded) || !play?.isConnected) return;
    }
    S.boardOff?.(); S.boardOff = null;
    S.continued = false;
    S.q = chooseQuestion(); S.pool = poolFor(S.q).sort((a, b) => b.r - a.r); S.streak = 0; S.stayRuns = 0; S.used = new Set(); S.busy = false;
    const pair = freshPair();
    if (!pair) { renderMenu(); return; }
    S.stay = pair.stay; S.chal = pair.chal;
    S.revealStay = false; renderGame(true);
    intro();
  }
  function intro() {
    const el = document.createElement('div'); el.className = 'hl-intro';
    el.innerHTML = `<small>BU OYUNUN SORUSU</small><b>${esc(S.q.q)}</b>${S.q.sub ? `<em>${esc(S.q.sub)}</em>` : ''}`;
    document.body.appendChild(el); setTimeout(() => el.classList.add('out'), 1900); setTimeout(() => el.remove(), 2300);
  }
  function renderGame(enter, both) {document.documentElement.dataset.nxMusic='game';
    S.screen = 'game'; document.body.classList.remove('sg-skin'); document.body.classList.add('hl-oyunda'); window.NXFX?.preload();
    app.innerHTML = `<header class="hl-top"><button type="button" class="hl-back" id="hlQuit" aria-label="Oyundan çık">‹</button><div class="hl-streak"><small>SERİ</small><b id="hlStreak">${S.streak}</b></div><div class="hl-best"><small>REKOR</small><b>${store.get('best', 0)}</b></div></header>
      <section class="hl-question"><b>${esc(S.q.q)}</b>${S.q.sub ? `<small>${esc(S.q.sub)}</small>` : ''}</section>
      <section class="hl-duel">${card(S.stay, 'stay' + (both ? ' enter' : ''), S.revealStay)}<div class="hl-vs" aria-label="veya">OR</div>${card(S.chal, 'chal' + (enter ? ' enter' : ''), false)}</section>
      <p class="hl-tip">Doğru olduğunu düşündüğün futbolcuya dokun.</p>`;
    document.getElementById('hlQuit').onclick = () => { if (S.busy) return; if (S.streak > 0) saveRun(); renderMenu(); };
    app.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => pick(Number(b.dataset.pick)));
  }
  function countUp(el, q, p, ms) {
    const target = p[q.key], isDate = q.key === 'b';
    if (isDate && window.NXFX) { window.NXFX.roll(el, shown(q, p), { dur: ms }); return; }
    if (isDate || typeof target !== 'number' || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = shown(q, p); return; }
    const t0 = performance.now();
    const step = now => { const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3); const fake = { ...p, [q.key]: Math.round(target * e * 10) / 10 }; el.textContent = q.fmt(Math.round(target * e), fake); if (t < 1) requestAnimationFrame(step); else { el.textContent = shown(q, p); window.NXFX?.pop(el); } };
    requestAnimationFrame(step);
  }
  function pick(id) {
    if (S.busy || S.screen !== 'game') return; S.busy = true;
    const q = S.q, a = S.stay, b = S.chal, va = valueOf(q, a), vb = valueOf(q, b);
    const winner = va >= vb ? a : b, loser = winner === a ? b : a, correct = va === vb || id === winner.id;
    const cards = { [a.id]: app.querySelector(`.hl-card[data-pick="${a.id}"]`), [b.id]: app.querySelector(`.hl-card[data-pick="${b.id}"]`) };
    app.querySelectorAll('.hl-card').forEach(c => c.disabled = true);
    for (const p of [a, b]) { const el = app.querySelector(`[data-value="${p.id}"]`); el.classList.remove('hidden'); el.classList.add('revealed'); countUp(el, q, p, 900); }
    setTimeout(() => {
      cards[winner.id].classList.add('win'); cards[loser.id].classList.add('lose');
      cards[winner.id].insertAdjacentHTML('beforeend', `<span class="hl-stamp up">▲ ${q.low ? 'DAHA AZ' : 'KAZANAN'}</span>`);
      cards[loser.id].insertAdjacentHTML('beforeend', '<span class="hl-stamp down">▼</span>');
      cards[id].classList.add(correct ? 'right' : 'wrong');
      window.NXFX?.playSound(correct ? 'answer' : 'wrong');
      if (correct) {
        S.streak++; const s = document.getElementById('hlStreak'); s.textContent = S.streak; s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); if (S.streak % 5 === 0) window.NXFX?.burst(s, { tone: 'gold', size: 200, delay: 120 });
        burst(cards[id], true); try { navigator.vibrate?.(18); } catch {}
        setTimeout(() => next(winner, loser), 1150);
      } else {
        burst(cards[id], false); try { navigator.vibrate?.([50, 40, 70]); } catch {}
        app.querySelector('.hl-duel').classList.add('shake');
        setTimeout(gameOver, 1500);
      }
    }, 950);
  }
  function burst(el, good) {
    const r = el.getBoundingClientRect(), fx = document.createElement('div');
    fx.className = 'hl-burst ' + (good ? 'good' : 'bad'); fx.style.left = (r.left + r.width / 2) + 'px'; fx.style.top = (r.top + r.height / 2) + 'px';
    fx.innerHTML = good ? '<b>+1</b>' : '<b>✕</b>';
    window.NXFX?.burst(el, { tone: good ? 'lime' : 'red', size: good ? 240 : 200 });
    document.body.appendChild(fx); setTimeout(() => fx.remove(), 900);
  }
  const MAX_STAYS = 2;
  // Fresh pair: a new stayer (value hidden again) and a challenger for it.
  function freshPair() {
    for (let tries = 0; tries < 40; tries++) {
      const stay = S.pool[Math.floor(Math.random() * S.pool.length)];
      if (!stay || S.used.has(stay.id)) continue;
      const chal = pickChallenger(S.q, stay);
      if (chal) { S.used.add(stay.id); S.used.add(chal.id); return { stay, chal }; }
    }
    return null;
  }
  function next(winner, loser) {
    S.stayRuns = winner === S.stay ? (S.stayRuns || 0) + 1 : 1;
    let chal = S.stayRuns < MAX_STAYS ? pickChallenger(S.q, winner) : null;
    const out = app.querySelector(`.hl-card[data-pick="${loser.id}"]`);
    if (chal) {
      S.stay = winner; S.chal = chal; S.used.add(chal.id); S.revealStay = true; S.busy = false;
      if (out) out.classList.add('leave');
      setTimeout(() => { if (S.screen === 'game') renderGame(true); }, 200);   // not over the menu, if he left meanwhile
      return;
    }
    // The stayer has had its run (or nobody can beat it, like Messi on market value): both cards change.
    const pair = freshPair();
    if (!pair) { gameOver(true); return; }
    S.stay = pair.stay; S.chal = pair.chal; S.stayRuns = 0; S.revealStay = false; S.busy = false;
    app.querySelectorAll('.hl-card').forEach(c => c.classList.add('leave'));
    const tag = document.createElement('div'); tag.className = 'hl-swap'; tag.textContent = 'YENİ İKİLİ';
    document.body.appendChild(tag); setTimeout(() => tag.remove(), 1100);
    setTimeout(() => { if (S.screen === 'game') renderGame(true, true); }, 220);
  }
  // One record for the whole game, whatever the question was. Every answer of a streak was right, so it also counts when
  // he leaves with ‹ (the record was lost before). A run continued after an ad is outside the table.
  function saveRun() {
    const prev = store.get('best', 0), record = !S.continued && S.streak > prev;
    if (S.continued) return { prev, record };
    if (record) store.set('best', S.streak);
    store.set('games', store.get('games', 0) + 1);
    window.NEON_HL_RECORDS?.submit({ streak: S.streak, question: S.q.id, questionLabel: S.q.q }).catch(() => {});
    return { prev, record };
  }
  function gameOver(cleared) {
    S.screen = 'over'; S.busy = false;
    const { prev, record } = saveRun();
    const el = document.createElement('div'); el.className = 'hl-over' + (record ? ' record' : '');
    el.innerHTML = `<div class="hl-over-box">
      <small>${S.continued ? 'İKİNCİ ŞANS · SIRALAMA DIŞI' : cleared ? 'HAVUZ TÜKENDİ!' : 'SERİ BİTTİ'}</small>
      <div class="hl-over-q">${esc(S.q.q)}</div>
      <div class="hl-over-num" id="hlOverNum">0</div>
      <div class="hl-over-label">DOĞRU CEVAP</div>
      ${record ? '<div class="hl-over-rec">★ YENİ KİŞİSEL REKOR ★</div>' : `<div class="hl-over-prev">Rekorun: ${S.continued ? prev : Math.max(prev, S.streak)}</div>`}
      <div class="hl-over-btns"><button type="button" class="hl-play" id="hlAgain">YENİ OYUN · YENİ SORU</button><button type="button" class="hl-ghost" id="hlMenu">REKORLAR</button></div>
    </div>`;
    document.body.appendChild(el);
    if (!cleared && !S.continued && window.NXAds?.rewards) {
      const pair = freshPair();
      const retry = document.createElement('button');
      retry.type = 'button'; retry.className = 'hl-ghost';
      retry.textContent = '▶ Reklam izle · İkinci şans (sıralama dışı)';
      retry.onclick = async event => {
        retry.disabled = true;
        const earned = await window.NXAds.reward(event);
        retry.disabled = false;
        if (!earned || !el.isConnected || S.screen !== 'over') return;
        S.continued = true; S.stay = pair.stay; S.chal = pair.chal;
        S.revealStay = false; S.stayRuns = 0; S.busy = false;
        el.remove(); renderGame(true, true);
      };
      if (pair) el.querySelector('.hl-over-btns').prepend(retry);
    }
    if (record) window.NXFX?.playSound('record');
    else if (cleared) window.NXFX?.winnerSound(el);
    const num = el.querySelector('#hlOverNum'), t0 = performance.now(), dur = Math.min(2200, 500 + S.streak * 90);
    const step = now => { const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3); num.textContent = Math.round(S.streak * e); if (t < 1) requestAnimationFrame(step); else { num.classList.add('done'); if (record) { window.NXFX?.burst(num, { tone: 'gold', size: 300 }); window.NXFX?.vibrate([30, 40, 60]); } } };
    setTimeout(() => requestAnimationFrame(step), 450);
    el.querySelector('#hlAgain').onclick = () => { el.remove(); start(); };
    el.querySelector('#hlMenu').onclick = () => { el.remove(); renderMenu(); };
  }

  async function load() {
    try {
      const meta = await (await fetch('./data/meta.json', { cache: 'no-cache' })).json();
      const rows = await window.loadPlayerRows('./data/players.slim.json');   // with the shared full-career numbers (scripts/build_side_slim.py)
      for(const key of ['g','ap','a','yc','rc','h']){
        meta.coverage[key]=rows.filter(p=>typeof p[key]==='number').length;
        meta.active_metrics=meta.active_metrics.filter(k=>k!==key);
        if(meta.coverage[key]>=150)meta.active_metrics.push(key);
      }
      S.players = quizPlayers(rows); S.meta = meta; return true;
    } catch (e) { app.innerHTML = '<div class="hl-loading">Oyuncu verisi yüklenemedi. Sayfayı yenile.</div>'; return false; }
  }
  window.NEON_HL = { refreshBoard: () => { if (S.screen === 'menu') fillBoard(); }, questions: QUESTIONS };
  function init() { renderMenu(); loaded = load(); }
  init();
})();
