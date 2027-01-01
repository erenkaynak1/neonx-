// Draft XI simülasyonları için kadro üretici: gerçek havuzdan (havuz-neon.mjs) tohumlu, tekrar üretilebilir takımlar.
// Oyundaki botun seçim mantığını izler (draft-xi/ui/draft.mjs `choose`): mevkiye uygunluk, mevki ortalamasına göre
// sıra, oyun tarzının özellikleri ve kimya. Aynı tohum aynı kadroları verir; iki takım aynı havuzdan sırayla seçer.
import { FORMATIONS } from '../../draft-xi/engine/formations.mjs';
import { guc, uygun, kimya, etkinGuc } from '../../draft-xi/ui/ortak.mjs';

// DXI_HAVUZ: başka bir havuz dosyasıyla (örneğin önceki sürümle) karşılaştırmak için
const { HAVUZ } = await import(process.env.DXI_HAVUZ || '../../draft-xi/data/havuz-neon.mjs');
export { HAVUZ };

export function rng(a) { a >>>= 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const FORMS = Object.keys(FORMATIONS);
export const MEVKILER = [...new Set(FORMS.flatMap((f) => FORMATIONS[f].map(([, , m]) => m)))];
const GERI = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB', 'DM', 'GK']);

/** Kadro profilleri. deger(oyuncu, mevki): seçim puanına eklenen tercih; gen: kaç aday arasından rastgele seçilir. */
export const PROFILLER = {
  yildiz: { ad: 'Yıldızlar (zor bot)', gen: 1, deger: () => 0 },
  denge: { ad: 'Dengeli (orta bot)', gen: 6, deger: () => 0 },
  siradan: { ad: 'Sıradan oyuncular', gen: 25, ofset: 60, deger: () => 0 },
  hiz: { ad: 'Hız', gen: 4, deger: (p) => 0.6 * ((p.attrs.pac + p.attrs.dri) / 2 - 70) },
  teknik: { ad: 'Teknik / pas', gen: 4, deger: (p) => 0.6 * ((p.attrs.sp + p.attrs.vis + p.attrs.ft) / 3 - 70) },
  hava: { ad: 'Hava topu / orta', gen: 4, deger: (p, m) => 0.6 * ((['LW', 'RW', 'LM', 'RM', 'LB', 'RB', 'LWB', 'RWB'].includes(m) ? p.attrs.cro : p.attrs.hed) - 65) },
  savunma: { ad: 'Güçlü savunma, zayıf hücum', gen: 3, deger: (p, m) => (GERI.has(m) ? 0 : -1.2 * Math.max(0, guc(p, m) - 72)) },
  hucum: { ad: 'Güçlü hücum, zayıf savunma', gen: 3, deger: (p, m) => (GERI.has(m) && m !== 'GK' ? -1.2 * Math.max(0, guc(p, m) - 72) : 0) },
};

const ORT = {}, ADAY = {};   // mevki → ortalama uygunluk; mevki → oynayabilen oyuncular (uygunluğa göre)
for (const m of MEVKILER) {
  const ana = HAVUZ.filter((p) => p.positions[0] === m).map((p) => guc(p, m));
  const c = HAVUZ.filter((p) => uygun(p, m)).map((p) => ({ p, g: guc(p, m) })).sort((a, b) => b.g - a.g || (a.p.id < b.p.id ? -1 : 1));
  ORT[m] = ana.length ? ana.reduce((a, b) => a + b, 0) / ana.length : 70; ADAY[m] = c;
}
const LISTE = {};   // profil + mevki → puanlı aday sırası
function liste(profil, m) {
  const k = profil + m; if (LISTE[k]) return LISTE[k];
  const { deger } = PROFILLER[profil];
  return (LISTE[k] = ADAY[m].map(({ p, g }) => ({ p, m, s: g - ORT[m] + deger(p, m) })).sort((a, b) => b.s - a.s || (a.p.id < b.p.id ? -1 : 1)));
}
const kimyaToplam = (f, o) => Object.values(kimya(f, o)).reduce((a, b) => a + b, 0);

function sec(r, takim, alinan) {
  const { profil } = takim, P = PROFILLER[profil], bos = FORMATIONS[takim.formation].filter(([s]) => !takim.players[s]);
  const cs = [];
  for (const [slot, , m] of bos) {
    let atla = P.ofset ? Math.floor(r() * P.ofset) : 0, n = 0;
    for (const x of liste(profil, m)) { if (alinan.has(x.p.id)) continue; if (atla-- > 0) continue; cs.push({ slot, ...x }); if (++n >= 6) break; }
  }
  if (!cs.length) return false;
  const temel = kimyaToplam(takim.formation, takim.players);
  cs.sort((a, b) => b.s - a.s);
  const puanli = cs.slice(0, 14).map((c) => ({ ...c, t: c.s + 1.2 * (kimyaToplam(takim.formation, { ...takim.players, [c.slot]: c.p }) - temel) })).sort((a, b) => b.t - a.t);
  const c = puanli[Math.floor(r() * Math.min(P.gen, puanli.length))];
  takim.players[c.slot] = c.p; alinan.add(c.p.id); return true;
}

/** İki takımlık draft (yılan sırası). → [ev, deplasman], her biri { name, formation, players, profil, guc } */
export function ikiKadro(tohum, profilA, profilB, formA, formB) {
  const r = rng(tohum), alinan = new Set();
  const T = [[profilA, formA], [profilB, formB]].map(([profil, f], i) => ({ name: i ? 'Deplasman' : 'Ev', profil, formation: f || FORMS[Math.floor(r() * FORMS.length)], players: {} }));
  for (let tur = 0; tur < 11; tur++) for (const i of tur % 2 ? [1, 0] : [0, 1]) if (!sec(r, T[i], alinan)) throw new Error('kadro kurulamadı');
  for (const t of T) t.guc = etkinGuc(t);
  return T;
}
