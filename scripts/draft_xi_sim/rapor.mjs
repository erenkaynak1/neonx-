// Simülasyon sonucunu okunur Türkçe özete çevirir. Tek başına: node scripts/draft_xi_sim/rapor.mjs sonuc.json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AYAR, AYAR_AD, PLAN_ID } from './olcum.mjs';
import { PROFILLER } from './kadro.mjs';

const y = (v, h = 1) => '%' + (100 * v).toFixed(h).replace('.', ',');
const s = (v, h = 2) => v.toFixed(h).replace('.', ',');
const isaret = (v, h = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(h).replace('.', ',');
export const ort = (x) => x.gd / x.n;
/** ortalama averajın %95 güven aralığının yarısı */
export const pay = (x) => 1.96 * Math.sqrt(Math.max(0, x.gd2 / x.n - (x.gd / x.n) ** 2) / x.n);
export const puan = (x) => (3 * x.w + x.d) / x.n;
// kos.mjs iki sıralama için farklı kadrolar ve tohumlar kullanır.
// İkinci grubu ilk planın gözünden say. Aynı planı iki kez sayma.
export function eslesme(matris, a, b) {
  const x = matris[a + '|' + b], y = matris[b + '|' + a];
  if (a === b) return x;
  return {
    n: x.n + y.n, w: x.w + (y.n - y.w - y.d), d: x.d + y.d,
    gd: x.gd - y.gd, gd2: x.gd2 + y.gd2, gf: x.gf + (y.gf - y.gd),
  };
}
const tablo = (bas, sat) => `| ${bas.join(' | ')} |\n|${bas.map((_, i) => (i ? '---:' : '---')).join('|')}|\n` + sat.map((r) => `| ${r.join(' | ')} |`).join('\n');

export function rapor(J) {
  const o = [`## Draft XI simülasyonu: ${J.mod} · motor ${J.motor} · tohum ${J.tohum} · ${(J.mac || 0).toLocaleString('tr-TR')} maç · ${J.sureSn} sn`];
  o.push(J.sorun?.length ? `**Tutarlılık hatası: ${J.sorun.length}**\n` + J.sorun.slice(0, 20).map((x) => '- ' + x).join('\n') : 'Tutarlılık denetimi: bütün maçlarda olay kaydı ile istatistikler birbirini tuttu.');
  if (J.mod === 'genel') {
    const n = J.mac, S = J.ist, t = (k) => S[k] / (2 * n), gol = S.goals / n, sd = Math.sqrt(J.golMac2 / n - gol ** 2);
    o.push('### Kalibrasyon\n' + tablo(['Ölçü', 'Motor', 'Gerçek futbol (yaklaşık)'], [
      ['Gol / maç', `${s(gol)} (± ${s((1.96 * sd) / Math.sqrt(n))})`, '2,6–2,9'], ['Ev / beraberlik / deplasman', [J.evG, J.ber, J.depG].map((v) => y((v || 0) / n)).join(' / '), 'tarafsız saha: beraberlik %23–27'],
      ['Golsüz maç', y((J.golsuz || 0) / n), '%6–8'], ['Fark 4+', y((J.fark4 || 0) / n), '%4–6'], ['Şut / takım', s(t('shots'), 1), '12–14'], ['İsabetli şut / takım', s(t('onTarget'), 1), '4–5'],
      ['xG / gol', s(S.xg / 10000 / S.goals), '1,00'], ['Pas / takım', s(t('passes'), 0), '400–500'], ['Pas isabeti', y(S.passesOk / S.passes), '%78–85'], ['Orta / takım', s(t('crosses'), 1), '14–18'], ['Orta isabeti', y(S.crossesOk / S.crosses), '%20–28'],
      ['Faul / takım', s(t('fouls'), 1), '10–12'], ['Sarı kart / takım', s(t('yellows'), 2), '1,8–2,2'], ['Kırmızı kart / maç', s(S.reds / n, 3), '0,10–0,20'], ['Penaltı / maç', s(S.penalties / n, 2), '0,25–0,30'], ['Ofsayt / takım', s(t('offsides'), 2), '1,5–2,0'], ['Korner / takım', s(t('corners'), 2), '4,5–5,5'], ['Üç gollü oyuncu / maç', s((J.hatTrick || 0) / n, 3), '0,02–0,04'],
    ]));
    o.push('### Gollerin dakikası\n' + tablo(['Dakika', 'Pay'], [...Array(9).keys()].map((i) => [`${i * 10 + 1}–${i * 10 + 10}`, y((J.golDk[i] || 0) / S.goals)])));
    o.push('### Golü atanın mevkisi\n' + tablo(['Mevki', 'Pay'], Object.entries(J.golMevki).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, y(v / S.goals)])));
    o.push('### Güç farkı (kimyalı uygunluk puanı) → sonuç\n' + tablo(['Fark', 'Maç', 'Güçlü kazandı', 'Beraberlik', 'Averaj'], Object.entries(J.guc).sort((a, b) => a[0] - b[0]).map(([k, x]) => [k === '12' ? '12+' : k, x.n, y(x.w / x.n), y(x.d / x.n), isaret(ort(x))])));
    if (J.ayar) {
      o.push('### Tek ayarın etkisi (öteki her şey rastgele; ± %95 güven payı)\n' + tablo(['Ayar', 'Seçenek', 'Averaj', 'Puan / maç'], Object.keys(AYAR).flatMap((k) => AYAR[k].map((v) => { const x = J.ayar[k][v]; return [AYAR_AD[k].ad, AYAR_AD[k].o[v], `${isaret(ort(x))} ± ${s(pay(x))}`, s(puan(x))]; }))));
      const K = []; for (const [k, a] of Object.entries(J.karsi)) for (const [k2, b] of Object.entries(a)) for (const [c, x] of Object.entries(b)) { const [v, v2] = c.split('|'); const bek = ort(J.ayar[k][v]) - ort(J.ayar[k2][v2]); K.push({ ad: `${AYAR_AD[k].ad}: ${AYAR_AD[k].o[v]} ↔ rakip ${AYAR_AD[k2].ad.toLocaleLowerCase('tr')}: ${AYAR_AD[k2].o[v2]}`, etki: ort(x) - bek, p: pay(x), n: x.n }); }
      K.sort((a, b) => b.etki - a.etki); const an = K.filter((x) => Math.abs(x.etki) > 1.5 * x.p);
      o.push(`### Karşı taktikler: iki ayarın tek başına etkilerinin ötesindeki kazanç (${an.length} anlamlı ilişki)\n` + tablo(['Eşleşme', 'Ek averaj', '±'], [...an.slice(0, 14), ...an.slice(-14)].filter((x, i, l) => l.indexOf(x) === i).map((x) => [x.ad, isaret(x.etki), s(x.p)])));
      const I = []; for (const [kk, b] of Object.entries(J.ikili)) { const [k, k2] = kk.split('+'); for (const [c, x] of Object.entries(b)) { const [v, v2] = c.split('|'); I.push({ ad: `${AYAR_AD[k].ad}: ${AYAR_AD[k].o[v]} + ${AYAR_AD[k2].ad.toLocaleLowerCase('tr')}: ${AYAR_AD[k2].o[v2]}`, t: ort(x), etki: ort(x) - ort(J.ayar[k][v]) - ort(J.ayar[k2][v2]), p: pay(x) }); } }
      I.sort((a, b) => b.t - a.t); o.push('### Aynı takımda en iyi ve en kötü ikili ayarlar\n' + tablo(['İkili', 'Averaj', 'Birlikte ek etki', '±'], [...I.slice(0, 8), ...I.slice(-8)].map((x) => [x.ad, isaret(x.t), isaret(x.etki), s(x.p)])));
    }
    if (J.planlar) o.push('### Hazır planlar (rastgele kadrolar; satır sütuna karşı averaj)\n' + tablo(['', ...PLAN_ID], PLAN_ID.map((a) => [a, ...PLAN_ID.map((b) => (J.planlar[a + '|' + b] ? isaret(ort(J.planlar[a + '|' + b])) : '—'))])));
    o.push('### Dizilişler\n' + tablo(['Diziliş', 'Maç', 'Averaj', '±', 'Puan'], Object.entries(J.dizilis).sort((a, b) => ort(b[1]) - ort(a[1])).map(([k, x]) => [k, x.n, isaret(ort(x)), s(pay(x)), s(puan(x))])));
  }
  if (J.mod === 'plan') {
    const M = J.matris; o.push('### Plan matrisi (iki sıralama birlikte): satırdaki planın sütundakine karşı averajı (± %95)\n' + tablo(['', ...PLAN_ID, 'Ortalama puan'], PLAN_ID.map((a) => { const h = PLAN_ID.filter((b) => b !== a).map((b) => eslesme(M, a, b)); return [a, ...PLAN_ID.map((b) => { const x = eslesme(M, a, b); return a === b ? '—' : `${isaret(ort(x))} ± ${s(pay(x))}`; }), s(h.reduce((t, x) => t + puan(x), 0) / h.length)]; })));
    if (J.xg) {
      o.push('### Maç başına beklenen gol farkı (xG, iki sıralama birlikte)\n' +
        tablo(['Plan', ...PLAN_ID], PLAN_ID.map(a => [a, ...PLAN_ID.map(b => {
          if (a === b) return '—';
          const fark = J.xg[a + '|' + b] - J.xg[b + '|' + a];
          return isaret(fark / eslesme(M, a, b).n);
        })])));
    }
    o.push('### Kadro profiline göre planın ortalama averajı (diğer beş plana karşı)\n' + tablo(['Plan', ...J.profiller.map((p) => PROFILLER[p].ad)], PLAN_ID.map((a) => [a, ...J.profiller.map((p) => { const h = PLAN_ID.filter((b) => b !== a).map((b) => eslesme(J.profilMatris[p], a, b)); return isaret(h.reduce((t, x) => t + ort(x), 0) / h.length); })])));
  }
  if (J.mod === 'kirmizi') o.push('### Kırmızı kart: karttan sonraki sürede gol hızı (aynı maçın 11 kişilik hali = 1,00)\n' + tablo(['Grup', 'Senaryo', 'Eksik takımın golü', 'Rakibin golü', 'Kazanma: 11 kişi → eksik', 'Beraberlik'], Object.entries(J.kirmizi).map(([k, { tam: a, eksik: b }]) => { const h = (x, f) => x[f] / x.sure; return [k, b.n, `×${s(h(b, 'gol') / h(a, 'gol'))}`, `×${s(h(b, 'yenen') / h(a, 'yenen'))}`, `${y(a.w / a.n)} → ${y(b.w / b.n)}`, `${y(a.d / a.n)} → ${y(b.d / b.n)}`]; })));
  if (J.mod === 'guc') o.push('### Güç merdiveni: bütün özelliklere eklenen puan → sonuç\n' + tablo(['Ek puan', 'Maç', 'Kazandı', 'Berabere', 'Kaybetti', 'Averaj'], Object.entries(J.merdiven).map(([k, x]) => ['+' + k, x.n, y(x.w / x.n), y(x.d / x.n), y(1 - (x.w + x.d) / x.n), isaret(ort(x))])));
  return o.join('\n\n');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(rapor(JSON.parse(readFileSync(process.argv[2], 'utf8'))));
