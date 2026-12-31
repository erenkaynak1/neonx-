// Draft XI simülasyonları: tek maçı oynatır, olay kaydını denetler ve özet satırı üretir. (kos.mjs iş parçacıkları kullanır)
// DXI_MOTOR: aynı koşuyu başka bir motor kopyasıyla yapmak için (tam yol)
const { simulateMatch } = await import(process.env.DXI_MOTOR || '../../draft-xi/engine/match.mjs');
import { TAKTIK, PLANLAR, planTaktik } from '../../draft-xi/ui/ortak.mjs';

export const PLAN_ID = PLANLAR.map(([id]) => id);
/** her ayarın seçenekleri, ekrandaki sırayla */
export const AYAR = Object.fromEntries(TAKTIK.map((s) => [s.k, s.o.map((o) => o[0])]));
export const AYAR_AD = Object.fromEntries(TAKTIK.map((s) => [s.k, { ad: s.ad, o: Object.fromEntries(s.o.map((o) => [o[0], o[1]])) }]));
export const rastgeleTaktik = (r) => Object.fromEntries(Object.entries(AYAR).map(([k, o]) => [k, o[Math.floor(r() * o.length)]]));
export { planTaktik };

const TOPLU = new Set(['shot', 'goal', 'dribble', 'carry', 'cross', 'through', 'press_win', 'intercept', 'reshape', 'second_ball', 'loose_ball']);

/** Olay kaydı ile istatistiklerin tutarlılığı; bulunan sorunların listesi (boş = sağlam) */
export function denetle(m) {
  const H = [], { events, stats, score } = m;
  const gol = [0, 0], sut = [0, 0], atilan = new Map(), sari = new Map(); let onceki = -1;
  for (const e of events) {
    if (!(e.t >= onceki)) H.push(`zaman geri gitti: ${e.type} ${onceki}→${e.t}`); onceki = e.t;
    if (e.type === 'goal') gol[e.team]++;
    // penaltı ve doğrudan serbest vuruşun ayrı bir 'shot' olayı yoktur (draft-xi/ui/mac/durum.mjs createStats ile aynı kural)
    const duran = e.shotType === 'fk' || e.shotType === 'pen';
    if (e.type === 'shot' || (duran && ['goal', 'miss', 'post'].includes(e.type))) sut[e.team]++;
    if (e.type === 'save' && (e.kind === 'penalty' || e.kind === 'fk')) sut[1 - e.team]++;
    if (e.type === 'foul') {
      if (e.card === 'yellow') { if (sari.has(e.p)) H.push('ikinci sarı kırmızıya dönmedi: ' + e.p); sari.set(e.p, e.t); }
      if (e.card === 'red') { if (atilan.has(e.p)) H.push('iki kez atıldı: ' + e.p); atilan.set(e.p, e.t); }
    } else if (e.p != null && atilan.has(e.p) && TOPLU.has(e.type) && e.t > atilan.get(e.p)) H.push(`atılan oyuncu oynadı: ${e.type} ${e.p}`);
  }
  for (const s of [0, 1]) {
    const x = stats[s];
    if (gol[s] !== score[s] || x.goals !== score[s]) H.push(`gol sayısı tutmuyor: olay ${gol[s]}, istatistik ${x.goals}, skor ${score[s]}`);
    if (sut[s] !== x.shots) H.push(`şut sayısı tutmuyor: olay ${sut[s]}, istatistik ${x.shots}`);
    for (const [a, b] of [['onTarget', 'shots'], ['passesOk', 'passes'], ['longOk', 'longPasses'], ['crossesOk', 'crosses'], ['dribblesOk', 'dribbles'], ['throughsOk', 'throughs'], ['pressWins', 'presses']]) if (x[a] > x[b]) H.push(`${a} ${x[a]} > ${b} ${x[b]}`);
    for (const [k, v] of Object.entries(x)) if (!Number.isFinite(v) || v < 0) H.push(`${k} geçersiz: ${v}`);
  }
  const reds = stats[0].reds + stats[1].reds; if (reds !== atilan.size) H.push(`kırmızı kart tutmuyor: ${reds} / ${atilan.size}`);
  if (events[events.length - 1]?.type !== 'ratings') H.push('maç bitiş düdüğü olmadan durdu');
  const dk = Math.max(...events.filter((e) => e.type === 'full_time').map((e) => e.t)); if (!(dk >= 54000 && dk < 63000)) H.push('maç süresi olağan dışı: ' + dk / 600);
  return H;
}

export function oyna(ev, dep, tohum, tEv, tDep, motor = simulateMatch, ek = {}) {
  return motor({ home: ev, away: dep, seed: tohum, tacticHome: tEv, tacticAway: tDep, log: true, ...ek });
}

/** oyun saatiyle dakika (devre arası uzatması çıkarılmış) */
export function dakika(m) {
  const ht = m.events.find((e) => e.type === 'half_time')?.t ?? 27000;
  return (t) => (t <= ht ? Math.min(45, t / 600) : Math.min(90, 45 + (t - ht) / 600));
}
