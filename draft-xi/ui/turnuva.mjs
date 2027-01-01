// Draft XI — tournament page. The next match (both sides, strength, plan, the rival's best players and his road so far),
// the stages, a connected knockout bracket, a sheet for every played match (scorers, numbers, penalties, watch it
// again), the round's results revealed one by one, top scorers, the teams, and the champion's story.
// Your match → tactics screen → match screen → back here; every other match is played here by the same engine.
// The tournament is kept on the device (localStorage), so closing the app does not lose it.
import { HAVUZ_BY_ID, POOL_VERSION } from '../data/havuz-neon.mjs?v=20261231-neon27';
import {
  kur, oyna, sonucYaz, ilerle, benimMac, elendi, kazanan, TUR_ADI, TUR_KISA, renk, planAdi, oyuncular, takimGucu,
  yol, golKralligi, turnuvaYildizi, izleVerisi, gecerliMi, dizilisDegis, uygunDizilisler,
} from './turnuva-ortak.mjs?v=20270101-motor10';
import { esc, planTaktik, kisaAd, kisaAdlar } from './ortak.mjs?v=9';
import { odaBilgi, odaAc, odaUnut, turnuvaGorevi } from './oda.mjs?v=20270101-motor10';
import { turnuvaDurumu, sirala, yerel, draftBitti } from './oda-ortak.mjs?v=20270101-motor10';

const $ = (id) => document.getElementById(id);
const KEY = 'draftxi-turnuva';
const sOku = (k) => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch { return null; } };
const sYaz = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* the page still works until reload */ } };
const sSil = (k) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } };
// the tournament itself lives on the device; an older one kept for the session only is moved over
const kayitOku = () => { try { const v = localStorage.getItem(KEY); if (v) return JSON.parse(v); } catch { /* blocked storage */ } return sOku(KEY); };
const kayitYaz = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); sSil(KEY); } catch { sYaz(KEY, v); } };
const kayitSil = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } sSil(KEY); };

let st = kayitOku();
const Q = new URLSearchParams(location.search);
if (Q.has('yeni')) {
  const y = sOku('draftxi-turnuva-yeni');
  if (y?.teams?.length >= 4) { st = kur(y.teams, (Date.now() % 100000) + 1); st.zor = y.zor; kayitYaz(st); }
  sSil('draftxi-turnuva-yeni');
  history.replaceState(null, '', './turnuva.html');
}
// ── party tournament: the room keeps the bracket; this phone shows it from its own side (own team = 0) ──
const ODA = { on: false, info: null, api: null, oda: null, map: null, ui: null };
const izlenenKey = 'draftxi-oda-izlendi';
const izlendi = (tur) => { try { return (JSON.parse(sessionStorage.getItem(izlenenKey) || '[]')).includes(`${ODA.info?.code}:${ODA.info?.match}:${tur}`); } catch { return false; } };
const dizKey = () => `draftxi-oda-diz-${ODA.info?.code}-${ODA.info?.match}`;
function odaYerel(room) {
  const g = turnuvaDurumu(room.meta, room.log, room.res), v = yerel(g, ODA.map);
  // this round's formation chosen here (before the tactics screen) stays until the match is played
  const d = sOku(dizKey());
  if (d && d.tur === v.tur && v.teams[0]) v.teams[0] = { ...v.teams[0], formation: d.formation, slots: d.slots };
  v.oda = { tak: room.tak || {}, G: ODA.map.G };
  return v;
}
async function odaBasla(info) {
  ODA.on = true; ODA.info = info;
  $('ekran').hidden = false; $('cik').hidden = false; $('hero').innerHTML = '<p class="tv-hero-yazi">Turnuva odasına bağlanılıyor…</p>';
  try { ODA.api = await odaAc(info); await ODA.api.katil(info.name); } catch (e) { $('hero').innerHTML = `<p class="tv-hero-yazi">${esc(e?.message || 'Turnuva odasına bağlanılamadı.')}</p>`; return; }
  ODA.api.izle((room) => {
    if (!room?.meta || !draftBitti(room.meta, room.log)) { $('hero').innerHTML = '<p class="tv-hero-yazi">Draft sürüyor ya da oda kapandı.</p><div class="tv-tuslar"><a class="tv-btn" href="../index.html">ANA MENÜ</a></div>'; return; }
    if(room.meta.poolVersion!==POOL_VERSION){$('hero').innerHTML='<p>Turnuvanın oyuncu havuzu sürümü farklı. Yeni turnuva açın.</p>';return;}
    ODA.oda = room; ODA.map = ODA.map || sirala(room.meta, ODA.api.uid);
    if (!ODA.map) { $('hero').innerHTML = '<p class="tv-hero-yazi">Bu turnuvada takımın yok.</p>'; return; }
    turnuvaGorevi(ODA.api, info, room);
    st = odaYerel(room);
    if (!ODA.ui) ODA.ui = baslat(); else ODA.ui.yenile();
  });
  setInterval(() => { if (ODA.oda) turnuvaGorevi(ODA.api, info, ODA.oda); }, 10000);   // the tactics clock runs even when nothing changes
}
if (Q.has('oda') && odaBilgi()) odaBasla(odaBilgi());
else if (!gecerliMi(st)) {
  $('yok').hidden = false; $('ustYazi').textContent = 'DRAFT XI';
} else {
  $('ekran').hidden = false; $('cik').hidden = false;
  baslat();
}

function baslat() {
  let son = null;   // the round just finished: { tur, list } — revealed on top, its matches glow in the bracket

  // your result from the match screen (a replay writes nothing; a party tournament's results come from the room)
  if (!ODA.on) {
    const r = sOku('draftxi-turnuva-sonuc'), m = benimMac(st);
    if (r && m && r.tur === st.tur && m.seed === r.seed && m.kazanan == null && Array.isArray(r.skor)) {
      const d = sOku('draftxi-mac'), benim = d && (m.a === 0 ? d.home : d.away);
      if (benim?.tactic) { st.teams[0].tactic = benim.tactic; st.teams[0].plan = benim.plan; }   // your tactic carries over
      if (d?.home && d?.away) m.tak = [d.home.tactic || planTaktik(d.home.plan), d.away.tactic || planTaktik(d.away.plan)];   // to watch it again
      sonucYaz(st, m, r.skor, r.ozet && Array.isArray(r.ozet.goller) ? r.ozet : null);
      son = turuBitir();
    }
    sSil('draftxi-turnuva-sonuc');
  }

  /** plays the other matches of the round and moves on; returns the finished round */
  function turuBitir() {
    const tur = st.tur, list = st.turlar[tur];
    for (const m of list) if (m.kazanan == null && m.a !== 0 && m.b !== 0) oyna(st, m);
    const bitti = { tur, list: list.map((m) => ({ ...m })) };
    ilerle(st); kayitYaz(st);
    return bitti;
  }

  // ── pieces ──
  const N0 = st.teams.length;
  const turBoy = (k) => N0 / 2 ** k;                       // teams left in round k
  const turAdi = (k) => TUR_ADI[turBoy(k)] || `${turBoy(k)} TAKIM`;
  const ad = (i) => esc(st.teams[i]?.name ?? '—');
  const ADLAR = kisaAdlar(st.teams.flatMap((t) => Object.values(t.slots || {}).map((id) => HAVUZ_BY_ID[id])));
  const kisa = (id) => ADLAR.get(id) || kisaAd(HAVUZ_BY_ID[id]) || String(id);
  const harf = (i) => { const w = String(st.teams[i]?.name || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean); return ((w[0]?.[0] || '?') + (w[1]?.[0] || w[0]?.[1] || '')).toLocaleUpperCase('tr'); };
  // a shield in the team's colour with its initials (bots are fictional clubs: no real crests)
  const arma = (i, cls = '') => {
    const c = renk(i), id = `g${i}${cls.replace(/\W/g, '')}`;
    return `<svg class="arma ${cls}" viewBox="0 0 40 46" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".38"/><stop offset="1" stop-color="${c}" stop-opacity=".08"/></linearGradient></defs>
      <path d="M20 2 37 8v14c0 11-7.4 18.6-17 22C10.4 40.6 3 33 3 22V8z" fill="url(#${id})" stroke="${c}" stroke-width="2"/>
      <text x="20" y="27.5" text-anchor="middle" font-size="13" font-weight="800" fill="${c}" font-family="'Barlow Condensed',system-ui">${esc(harf(i))}</text></svg>`;
  };
  const skorYazi = (m) => (!m.skor ? 'v' : `${m.skor[0]} – ${m.skor[1]}`);
  const penYazi = (m) => (m.pen ? `pen. ${m.pen.skor[0]}-${m.pen.skor[1]}` : '');
  const benimMi = (m) => m && (m.a === 0 || m.b === 0);

  // what happened to team i in match m, in one line ("Volt United'ı 2-1 yendi", "penaltılarla geçti")
  function sonucCumle(i, m) {
    const rakip = m.a === i ? m.b : m.a, gs = m.a === i ? m.skor[0] : m.skor[1], ys = m.a === i ? m.skor[1] : m.skor[0];
    if (kazanan(m) === i) return m.pen ? `${ad(rakip)} ile ${gs}-${ys} berabere kaldı, penaltılarda geçti` : `${ad(rakip)} karşısında ${gs}-${ys} kazandı`;
    return m.pen ? `${ad(rakip)} ile ${gs}-${ys} berabere kaldı, penaltılarda elendi` : `${ad(rakip)} karşısında ${gs}-${ys} kaybetti`;
  }

  // ── the stages ──
  function adimlar() {
    const turSay = Math.log2(N0), out = [];
    for (let k = 0; k < turSay; k++) {
      const durum = st.sampiyon != null || k < st.tur ? 'bitti' : k === st.tur ? 'simdi' : '';
      out.push(`<li class="${durum}"><span>${TUR_KISA[turBoy(k)] || turBoy(k)}</span></li>`);
    }
    out.push(`<li class="kupa ${st.sampiyon != null ? 'simdi' : ''}"><span aria-label="Şampiyon">KUPA</span></li>`);
    $('adim').innerHTML = out.join('');
  }

  // ── the hero: your next match, or the end ──
  function hero() {
    const m = benimMac(st), out = elendi(st);
    if (st.sampiyon != null) return sampiyonKart();
    if (ODA.on) { const h = odaHero(m, out); if (h != null) return h; }
    if (out) {
      const kim = yol(st, 0).filter((x) => x.m.kazanan != null).pop();
      return `<p class="tv-kicker kotu">TURNUVA SENİN İÇİN BİTTİ</p><h2 class="tv-hero-baslik">ELENDİN</h2>
        <p class="tv-hero-yazi">${kim ? `${turAdi(kim.tur)}: ${sonucCumle(0, kim.m)}.` : ''} Kalan maçlar aynı motorla oynanır; şampiyonu görmek için devam et.</p>
        <div class="tv-tuslar"><button type="button" class="tv-btn" id="sonrakiTur">SONRAKİ TURU OYNAT</button><button type="button" class="tv-btn ikincil" id="kalan">HEPSİNİ OYNAT</button></div>`;
    }
    if (!m) return '';
    const r = m.a === 0 ? m.b : m.a, ben = st.teams[0], o = st.teams[r];
    const gb = takimGucu(ben), go = takimGucu(o), fark = gb - go;
    const yildiz = oyuncular(o).slice(0, 3);
    const rakipYol = yol(st, r).filter((x) => x.m.kazanan != null);
    const tahmin = Math.abs(fark) <= 1 ? 'Güçler denk: taktik farkı belirler.' : fark > 0 ? `Kâğıt üstünde favorisin (+${fark}).` : `Rakip kâğıt üstünde önde (${fark}); taktiğin farkı kapatabilir.`;
    const taraf = (i, t, g, cls) => `<div class="tv-taraf ${cls}">${arma(i, 'buyuk')}<b>${ad(i)}</b><small>${esc(t.formation)} · ${esc(planAdi(t))}</small><strong aria-label="Güç ${g}">${g}</strong></div>`;
    return `<div class="tv-vs" style="--rk:${renk(r)}">${taraf(0, ben, gb, 'a')}<div class="vs" aria-hidden="true">VS</div>${taraf(r, o, go, 'b')}</div>
      <div class="tv-gucbar" style="--rk:${renk(r)}" data-yazi="GÜÇ" role="img" aria-label="Takım gücü: sen ${gb}, rakip ${go}"><i style="width:${(100 * gb) / (gb + go || 1)}%"></i></div>
      <p class="tv-tahmin">${tahmin}</p>
      <div class="tv-scout" style="--rk:${renk(r)}"><h3 class="dx-label">RAKİBİN YILDIZLARI</h3><ul>${yildiz.map((p) => `<li><i>${esc(p.mevki)}</i><b>${p.guc}</b><span>${esc(kisa(p.id))}</span></li>`).join('')}</ul></div>
      ${rakipYol.length ? `<p class="tv-rakip-yol"><b>Rakibin yolu:</b> ${rakipYol.map((x) => `${turAdi(x.tur).toLocaleLowerCase('tr')}de ${sonucCumle(r, x.m)}`).join('; ')}.</p>` : ''}
      <div class="tv-diz"><h3 class="dx-label">DİZİLİŞİN</h3><div class="tv-diz-sec" role="radiogroup" aria-label="Bu maçın dizilişi">${uygunDizilisler(ben).map((x) => `<button type="button" role="radio" data-diz="${esc(x.f)}" aria-checked="${x.f === ben.formation}"><b>${esc(x.f)}</b><small>GÜÇ ${x.guc}</small></button>`).join('')}</div>
        <p class="tv-ipucu">Kadron aynı kalır; oyuncuların yeni dizilişte en güçlü oldukları yerlere geçer. Planı ve ayarları sonraki ekranda her maç için yeniden seçebilirsin.</p></div>
      <div class="tv-tuslar"><button type="button" class="tv-btn" id="hazirlan">TAKTİĞİNİ KUR · MAÇA ÇIK</button></div>`;
  }

  // party tournament: where your match stands (set up, waiting for the rival, played and waiting to be watched)
  function odaHero(m, out) {
    const bekleyen = st.turlar[st.tur].filter((x) => x.kazanan == null).length;
    if (out) return `<p class="tv-kicker kotu">TURNUVA SENİN İÇİN BİTTİ</p><h2 class="tv-hero-baslik">ELENDİN</h2><p class="tv-hero-yazi">Turnuva sürüyor${bekleyen ? `: ${turAdi(st.tur).toLocaleLowerCase('tr')}de ${bekleyen} maç oynanacak` : ''}. Oynanan maçlara dokunup izleyebilirsin.</p>`;
    if (!m) return null;
    const r = m.a === 0 ? m.b : m.a, tak = st.oda.tak?.[st.tur] || {}, benG = st.oda.G[0], rakG = st.oda.G[r];
    if (m.kazanan != null && !izlendi(st.tur)) {
      return `<p class="tv-kicker">${turAdi(st.tur)} · SENİN MAÇIN</p><h2 class="tv-hero-baslik">MAÇIN OYNANDI</h2>
        <p class="tv-hero-yazi">${ad(0)} – ${ad(r)}. Sonucu görmeden önce izle.</p><div class="tv-tuslar"><button type="button" class="tv-btn" data-izle="${st.tur}:${st.turlar[st.tur].indexOf(m)}">MAÇINI İZLE</button></div>`;
    }
    if (m.kazanan != null) return `<p class="tv-kicker">${turAdi(st.tur)}</p><h2 class="tv-hero-baslik">TUR ATLADIN</h2><p class="tv-hero-yazi">Diğer ${bekleyen} maç bitince ${turAdi(st.tur + 1).toLocaleLowerCase('tr')} eşleşmesi burada.</p>`;
    if (tak[benG]) {
      const rakipHazir = st.teams[r].bot || tak[rakG];
      return `<p class="tv-kicker">${turAdi(st.tur)} · SENİN MAÇIN</p><h2 class="tv-hero-baslik">TAKTİĞİN HAZIR</h2>
        <p class="tv-hero-yazi">${tak[benG].varsayilan ? 'Süre dolduğu için dengeli planla çıkıyorsun. ' : ''}${rakipHazir ? 'Rakibin de hazır: maç birazdan oynanır.' : `${ad(r)} taktiğini seçiyor.`}</p>
        <div class="tv-tuslar"><button type="button" class="tv-btn" id="hazirlan">MAÇ EKRANINA GİT</button></div>`;
    }
    return null;   // not set up yet: the usual match preview with the formation and the tactics button
  }

  function sampiyonKart() {
    const s = st.sampiyon, sen = s === 0, kr = golKralligi(st)[0], yz = turnuvaYildizi(st);
    const yolu = yol(st, s).filter((x) => x.m.kazanan != null);
    return `<div class="tv-sampiyon${sen ? ' sen' : ''}" style="--rk:${renk(s)}">
      <div class="tv-sahne" aria-hidden="true"><img class="tv-kupa" src="./ui/kupa-v1.webp" width="540" height="604" alt=""></div>
      <p class="tv-kicker altin">ŞAMPİYON</p>
      <h2 class="tv-hero-baslik">${ad(s)}</h2>
      <p class="tv-hero-yazi">${sen ? 'Kupa senin! Draft ettiğin takım turnuvayı kazandı.' : 'Turnuva bitti.'}</p>
      <ol class="tv-yol">${yolu.map((x) => { const ev = x.m.a === s, rk = ev ? x.m.b : x.m.a; return `<li><span>${TUR_KISA[turBoy(x.tur)] || ''}</span>${arma(rk, 'kucuk')}<em>${ad(rk)}${x.m.pen ? `<small>penaltılarla ${x.m.pen.skor[ev ? 0 : 1]}-${x.m.pen.skor[ev ? 1 : 0]}</small>` : ''}</em><b>${x.m.skor[ev ? 0 : 1]} – ${x.m.skor[ev ? 1 : 0]}</b></li>`; }).join('')}</ol>
      <div class="tv-odul">${kr ? `<div><small>GOL KRALI</small><b>${esc(kisa(kr.id))}</b><span>${ad(kr.takim)} · ${kr.gol} gol</span></div>` : ''}${yz ? `<div><small>TURNUVANIN YILDIZI</small><b>${esc(kisa(yz.id))}</b><span>${ad(yz.takim)} · ort. ${yz.ort.toFixed(1)}</span></div>` : ''}</div>
      <div class="tv-tuslar"><a class="tv-btn" href="${ODA.on ? '../index.html' : './draft.html?mod=turnuva'}">${ODA.on ? 'ANA MENÜ' : 'YENİ TURNUVA'}</a></div></div>`;
  }

  // ── the round just finished (yours on top, then the rest one by one) ──
  function sonKart() {
    if (!son) return '';
    const mine = son.list.find(benimMi), diger = son.list.filter((m) => m !== mine);
    let ust = '';
    if (mine && ODA.on && !izlendi(son.tur)) {
      ust = `<p class="tv-sonuc">MAÇIN OYNANDI</p><div class="tv-tuslar"><button type="button" class="tv-btn" data-izle="${son.tur}:${son.list.indexOf(mine)}">MAÇINI İZLE</button></div>`;
    } else if (mine) {
      const kaz = kazanan(mine) === 0;
      ust = `<p class="tv-sonuc ${kaz ? 'iyi' : 'kotu'}">${kaz ? (st.sampiyon === 0 ? 'ŞAMPİYONSUN!' : 'TUR ATLADIN') : 'ELENDİN'}</p>
        <button type="button" class="tv-skor" data-mac="${son.tur}:${son.list.indexOf(mine)}">${arma(mine.a)}<span>${ad(mine.a)}</span><b>${skorYazi(mine)}${mine.pen ? `<small>${penYazi(mine)}</small>` : ''}</b><span>${ad(mine.b)}</span>${arma(mine.b)}</button>
        ${golcu(mine)}${mine.pen ? penSira(mine) : ''}`;
    }
    return `<h2 class="dx-label">${turAdi(son.tur)} SONUÇLARI</h2>${ust}
      ${diger.length ? `<ul class="tv-diger">${diger.map((m, n) => `<li style="--n:${n}"><button type="button" data-mac="${son.tur}:${son.list.indexOf(m)}"><span class="${kazanan(m) === m.a ? 'kaz' : ''}">${ad(m.a)}</span><b>${skorYazi(m)}${m.pen ? `<small>${penYazi(m)}</small>` : ''}</b><span class="${kazanan(m) === m.b ? 'kaz' : ''}">${ad(m.b)}</span></button></li>`).join('')}</ul>` : ''}`;
  }
  const golcu = (m) => {
    const g = m.ozet?.goller || [];
    if (!g.length) return '';
    const yan = (s) => g.filter((x) => x.s === s).map((x) => `${esc(kisa(x.id))} ${x.dk}'${x.tip === 'pen' ? ' (P)' : x.tip === 'own' ? ' (K.K.)' : ''}`).join(', ');
    return `<p class="tv-golcu"><span>${yan(0) || '—'}</span><span>${yan(1) || '—'}</span></p>`;
  };
  function penSira(m) {
    const sira = (s) => m.pen.sira[s].map((x) => `<i class="${x.ok ? 'gol' : 'kacti'}" title="${esc(HAVUZ_BY_ID[x.id]?.name || '')}">${x.ok ? '●' : '○'}</i>`).join('');
    return `<div class="tv-pen"><span>${ad(m.a)}</span><span class="dz">${sira(0)}</span><span>${ad(m.b)}</span><span class="dz">${sira(1)}</span></div>`;
  }

  // ── the bracket: pairs of matches joined to the next round's match ──
  function agac() {
    // the road your team has taken: lit lines from match to match up to the cup
    const yolum = (m, k) => (!benimMi(m) || (ODA.on && m.skor && !izlendi(k)) ? '' : `${k > 0 ? ' geldim' : ''}${kazanan(m) === 0 ? ' gectim' : ''}`);
    const turSay = Math.log2(N0), yeni = new Set(son ? son.list.map((_, j) => `${son.tur}:${j}`) : []), cols = [];
    for (let k = 0; k < turSay; k++) {
      const list = st.turlar[k] || Array.from({ length: turBoy(k) / 2 }, () => null);
      const ciftler = [];
      for (let j = 0; j < list.length; j += 2) ciftler.push(list.slice(j, j + 2).map((m, x) => [m, j + x]));
      cols.push(`<div class="tv-tur${k === 0 ? ' ilk' : ''}${k === turSay - 1 ? ' son' : ''}" role="listitem"><h3>${turAdi(k)}</h3><div class="tv-tur-ic">${ciftler.map((c) => `<div class="cift${c.length === 1 ? ' tek' : ''}">${c.map(([m, j]) => `<div class="yuva${yolum(m, k)}">${macKart(m, k, j, yeni.has(`${k}:${j}`))}</div>`).join('')}</div>`).join('')}</div></div>`);
    }
    const s = st.sampiyon;
    cols.push(`<div class="tv-tur kupa-kol" role="listitem"><h3>ŞAMPİYON</h3><div class="tv-tur-ic"><div class="cift tek"><div class="yuva${s === 0 ? ' geldim' : ''}"><div class="tv-kupa-kart${s === 0 ? ' sen' : ''}${s == null ? ' bos' : ''}">${s == null ? '<span>?</span>' : `${arma(s)}<b>${ad(s)}</b>`}</div></div></div></div></div>`);
    $('agac').innerHTML = cols.join('');
    const kol = $('agac').children[st.sampiyon != null ? turSay : st.tur], kap = kol?.closest('.tv-agac-kap');   // the round being played is in view
    if (kap) kap.scrollLeft = st.sampiyon == null && st.tur === 0 ? 0 : kol.offsetLeft + kol.offsetWidth - kap.clientWidth + 16;
  }
  function macKart(m, k, j, yeni) {
    if (m && ODA.on && benimMi(m) && m.skor && !izlendi(k)) m = { ...m, skor: null, pen: null, kazanan: null };   // watch it first
    if (!m) return '<div class="tv-mac bos"><span class="sat"><i class="nokta"></i><span class="ad">—</span></span><span class="sat"><i class="nokta"></i><span class="ad">—</span></span></div>';
    const w = kazanan(m), cls = (i) => `${i === 0 ? ' sen' : ''}${w == null ? '' : w === i ? ' kaz' : ' el'}`;
    const sat = (i, g) => `<span class="sat${cls(i)}">${arma(i, 'kucuk')}<span class="ad">${ad(i)}</span><b class="sk">${g ?? ''}</b></span>`;
    const ic = `${sat(m.a, m.skor?.[0])}${sat(m.b, m.skor?.[1])}${m.pen ? `<small class="pen">${penYazi(m)}</small>` : ''}`;
    const sinif = `tv-mac${benimMi(m) ? ' benim' : ''}${m.skor ? ' oynandi' : ''}${yeni ? ' yeni' : ''}`;
    const etiket = m.skor ? `${st.teams[m.a].name} ${m.skor[0]}, ${st.teams[m.b].name} ${m.skor[1]}${m.pen ? `, ${penYazi(m)}` : ''}: ayrıntılar` : `${st.teams[m.a].name} – ${st.teams[m.b].name}, oynanmadı`;
    return m.skor ? `<button type="button" class="${sinif}" data-mac="${k}:${j}" aria-label="${esc(etiket)}">${ic}</button>` : `<div class="${sinif}" aria-label="${esc(etiket)}">${ic}</div>`;
  }

  // ── top scorers, teams ──
  function krallik() {
    const list = golKralligi(st).slice(0, 6);
    $('krallik').innerHTML = list.length ? list.map((x, n) => `<li><span class="sira">${n + 1}</span>${arma(x.takim, 'kucuk')}<span class="ad">${esc(kisa(x.id))}<small>${ad(x.takim)}</small></span><b>${x.gol}</b></li>`).join('')
      : '<li class="bos">Henüz gol yok. İlk maçtan sonra burada.</li>';
  }
  function takimlar() {
    const durum = (i) => (st.sampiyon === i ? ['ŞAMPİYON', 'altin'] : st.turlar.some((tur) => tur.some((m) => m.kazanan != null && (m.a === i || m.b === i) && m.kazanan !== i)) ? ['ELENDİ', 'el'] : ['DEVAM', 'devam']);
    const sira = st.teams.map((_, i) => i).sort((x, y) => (x === 0 ? -1 : y === 0 ? 1 : takimGucu(st.teams[y]) - takimGucu(st.teams[x])));
    $('takimlar').innerHTML = sira.map((i) => { const t = st.teams[i], [d, c] = durum(i); return `<li class="${i === 0 ? 'sen' : ''}">${arma(i)}<span class="ad">${ad(i)}<small>${esc(t.formation)} · ${esc(planAdi(t))}</small></span><span class="guc">${takimGucu(t)}</span><i class="durum ${c}">${d}</i></li>`; }).join('');
  }

  function render() {
    const turSay = Math.log2(N0);
    $('ustYazi').textContent = `TURNUVA · ${N0} TAKIM`;
    $('boyYazi').textContent = st.sampiyon != null ? 'TURNUVA BİTTİ' : turAdi(st.tur);
    $('turNo').innerHTML = st.sampiyon != null ? '' : `0${st.tur + 1} <span>/ 0${turSay}</span>`;
    adimlar();
    $('hero').innerHTML = hero();
    $('hero').classList.toggle('kupa', st.sampiyon != null);
    $('son').hidden = !son; $('son').innerHTML = sonKart();
    agac(); krallik(); takimlar();
  }

  // ── the match sheet ──
  function sheetAc(k, j) {
    const m = st.turlar[k]?.[j]; if (!m?.skor) return;
    const o = m.ozet, bar = (adi, a, b, yuzde = false) => { const t = (a + b) || 1; return `<div class="st"><span>${a}${yuzde ? '%' : ''}</span><em>${adi}</em><span>${b}${yuzde ? '%' : ''}</span><div class="bar"><i style="width:${(100 * a) / t}%"></i><u style="width:${(100 * b) / t}%"></u></div></div>`; };
    const motm = o?.motm && HAVUZ_BY_ID[o.motm] ? `<p class="tv-motm">★ Maçın oyuncusu: <b>${esc(HAVUZ_BY_ID[o.motm].name)}</b>${o.puan?.[o.motm] ? ` (${o.puan[o.motm].toFixed(1)})` : ''}</p>` : '';
    $('sheetIcerik').innerHTML = `<p class="tv-kicker" id="sheetBaslik">${turAdi(k)}</p>
      <div class="tv-sheet-skor">${arma(m.a, 'buyuk')}<span class="${kazanan(m) === m.a ? 'kaz' : ''}">${ad(m.a)}</span><b>${skorYazi(m)}</b><span class="${kazanan(m) === m.b ? 'kaz' : ''}">${ad(m.b)}</span>${arma(m.b, 'buyuk')}</div>
      ${golcu(m)}${m.pen ? penSira(m) : ''}
      ${o ? `<div class="tv-ist">${bar('Topla oynama', o.ist.top[0], o.ist.top[1], true)}${bar('Şut', o.ist.sut[0], o.ist.sut[1])}${bar('İsabetli şut', o.ist.isabet[0], o.ist.isabet[1])}${bar('Korner', o.ist.korner[0], o.ist.korner[1])}${bar('Kart', o.ist.kart[0], o.ist.kart[1])}</div>${motm}` : '<p class="tv-hero-yazi">Bu maçın özeti yok (eski bir turnuvadan).</p>'}
      <div class="tv-tuslar"><button type="button" class="tv-btn" data-izle="${k}:${j}">MAÇI İZLE</button></div>
      <p class="tv-ipucu">Tekrar: aynı maç baştan oynanır, sonuç değişmez.</p>`;
    const d = $('sheet');
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  const sheetKapat = (d) => { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); };

  document.addEventListener('click', (e) => {
    const t = e.target;
    const mac = t.closest('[data-mac]'); if (mac) { const [k, j] = mac.dataset.mac.split(':').map(Number); sheetAc(k, j); return; }
    const iz = t.closest('[data-izle]');
    if (iz) {
      const [k, j] = iz.dataset.izle.split(':').map(Number), m = st.turlar[k]?.[j]; if (!m) return;
      const v = izleVerisi(st, m);
      if (ODA.on) {
        [['home', 0], ['away', 1]].forEach(([k2, s2]) => { const dz2 = m.diz?.[s2]; if (dz2?.slots) v[k2] = { ...v[k2], formation: dz2.formation, slots: dz2.slots }; });
        v.turnuva = { ...v.turnuva, oda: { tur: k, izle: true } };
      }
      sYaz('draftxi-mac', v); location.href = './mac.html?draft=1'; return;
    }
    if (t.closest('#sheetKapat')) { sheetKapat($('sheet')); return; }
    const dz = t.closest('[data-diz]');
    if (dz) {
      const d = dizilisDegis(st.teams[0], dz.dataset.diz);
      if (d && ODA.on) sYaz(dizKey(), { tur: st.tur, formation: d.formation, slots: d.slots });
      if (d) { st.teams[0].formation = d.formation; st.teams[0].slots = d.slots; if (!ODA.on) kayitYaz(st); render(); document.querySelector(`[data-diz="${CSS.escape(d.formation)}"]`)?.focus(); }
      return;
    }
    if (t.closest('#hazirlan')) {
      const m = benimMac(st); if (!m) return;
      const T = (i) => ({ ...st.teams[i] });
      const oda = ODA.on ? { tur: st.tur, j: st.turlar[st.tur].indexOf(m), ben: m.a === 0 ? 0 : 1, g: [st.oda.G[m.a], st.oda.G[m.b]] } : undefined;
      sYaz('draftxi-mac', { mod: 'turnuva', home: T(m.a), away: T(m.b), online: null, turnuva: { tur: st.tur, seed: m.seed, oda } });
      // already set up (came back to the bracket): straight to the match screen, which waits for the rival
      location.href = ODA.on && st.oda.tak?.[st.tur]?.[st.oda.G[0]] ? './mac.html?draft=1' : './taktik.html'; return;
    }
    if (t.closest('#sonrakiTur')) { son = turuBitir(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (t.closest('#kalan')) {
      $('hero').innerHTML = '<p class="tv-hero-yazi">Maçlar oynanıyor…</p>';
      setTimeout(() => { while (st.sampiyon == null) son = turuBitir(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }, 30);
      return;
    }
    if (t.closest('#cik')) { const d = $('onay'); if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); return; }
    if (t.closest('#onayHayir')) { sheetKapat($('onay')); return; }
    if (t.closest('#onayEvet')) { if (ODA.on) { ODA.api?.kapat(); odaUnut(); location.href = '../index.html'; return; } kayitSil(); location.href = './draft.html?mod=turnuva'; return; }
    // a tap on the dimmed backdrop closes a sheet
    if (t.tagName === 'DIALOG') sheetKapat(t);
  });
  // party tournament: a round that finished since this phone last looked is revealed on top
  const gorulenKey = () => `draftxi-oda-gorulen-${ODA.info?.code}-${ODA.info?.match}`;
  function odaSon() {
    const isaret = `${st.tur}|${st.sampiyon != null ? 's' : ''}`, eski = sOku(gorulenKey());
    sYaz(gorulenKey(), isaret);
    if (!eski || eski === isaret) return son;
    const k = st.sampiyon != null ? st.tur : st.tur - 1;
    return k >= 0 ? { tur: k, list: st.turlar[k].map((m) => ({ ...m })) } : son;
  }
  if (ODA.on) son = odaSon();
  render();
  return { yenile() { son = odaSon(); render(); } };
}

// first screen is set: show the page (see the dx-hazir guard in the page's <head>)
document.documentElement.classList.add('dx-hazir');
