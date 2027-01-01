// Draft XI — party tournament room on Firebase (rooms/DX-<code>, the path the party broker leases for Draft XI).
// The party leader's phone opens the room; the broker then brings the other members in with the same code. Every
// phone writes only through transactions that check the rules (./oda-ortak.mjs), so two phones cannot both take a
// pick. Bot picks, picks for a player whose clock ran out, default tactics and match results are written by one
// "duty" phone: the first human team (room numbering) whose player is online — the leader, or whoever is still here.
// The Firebase SDK is loaded only when a room is opened (odaAc): a static import made every Draft XI page (bot draft,
// tactics, match) wait for three files from gstatic.com before it could show anything, and fail with no network.
import { POOL_VERSION } from '../data/havuz-neon.mjs?v=20261231-neon27';
const FB = 'https://www.gstatic.com/firebasejs/12.16.0/';
let sdk = null;
const firebase = () => (sdk ||= Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-database.js'].map((f) => import(FB + f)))
  .then(([a, b, c]) => ({ ...a, ...b, ...c }))
  .catch((e) => { sdk = null; throw new Error('Online bağlantı kurulamadı. İnternetini kontrol edip yeniden dene.', { cause: e }); }));
import { logDizi, secimGecerli, dizilisGecerli, draftBitti, turnuvaDurumu, macOyna, eksikTaktik, TAKTIK_SURE } from './oda-ortak.mjs?v=20270101-motor10';

const CONFIG = { apiKey: 'AIzaSyBLpXHGGTHXykKrnu8_Hv1i71oc3tpTNvY', authDomain: 'neonxi.firebaseapp.com', databaseURL: 'https://neonxi-default-rtdb.europe-west1.firebasedatabase.app', projectId: 'neonxi', storageBucket: 'neonxi.firebasestorage.app', messagingSenderId: '667191549799', appId: '1:667191549799:web:1e40feacbee09ed7f3d9c2' };
const KEY = 'draftxi-oda';
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

/** a party of three or more opened Draft XI (?nxAuto=1&nxPartySize=3..8&nxCode=…): the room info, kept for the session */
export function odaBilgiUrl() {
  const q = new URLSearchParams(location.search), size = Number(q.get('nxPartySize')) || 0;
  if (q.get('nxAuto') !== '1' || size < 3 || !/^\d{4}$/.test(q.get('nxCode') || '')) return null;
  const info = { code: q.get('nxCode'), host: q.get('nxRole') === 'host', uid: clean(q.get('nxUid'), 64), name: clean(q.get('nxName'), 16) || 'NEON Oyuncu', size: Math.min(8, size), match: clean(q.get('nxMatch'), 120) };
  try { sessionStorage.setItem(KEY, JSON.stringify(info)); } catch { /* the bracket page then shows the way back */ }
  return info;
}
/** the room of the party tournament this tab is in (draft → bracket → tactics → match), or null */
export function odaBilgi() { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } }
export function odaUnut() { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } }

function kullanici(auth, onAuthStateChanged, timeout = 8000) {
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    let off = () => {}, bitti = false;
    const son = (u) => { if (bitti) return; bitti = true; try { off(); } catch { /* ignore */ } resolve(u || auth.currentUser || null); };
    off = onAuthStateChanged(auth, (u) => { if (u) son(u); }, () => son(null));   // a null first answer may come before the session is restored
    setTimeout(() => son(auth.currentUser), timeout);
  });
}

/** opens the room: { uid, izle(cb), katil(), kur(meta), olay(ev), tak(tur, i, v), sonuc(tur, j, v), kapat() } */
export async function odaAc(info) {
  const { initializeApp, getApp, getApps, getAuth, onAuthStateChanged, getDatabase, ref, onValue, runTransaction, update, onDisconnect, serverTimestamp } = await firebase();
  const app = getApps().length ? getApp() : initializeApp(CONFIG), auth = getAuth(app), db = getDatabase(app);
  const user = await kullanici(auth, onAuthStateChanged);
  if (!user) throw new Error('Oturum açılamadı. Ana menüden yeniden giriş yap.');
  const yol = `rooms/DX-${info.code}`, kok = ref(db, yol), uid = user.uid;
  const offs = [];
  const api = {
    uid,
    /** every change of the whole room (small: ≤ 100 draft events, a few rounds) */
    izle(cb) { offs.push(onValue(kok, (s) => cb(s.val() || {}), () => cb(null))); },
    /** the leader opens the room the broker is waiting for */
    async ac() {
      await runTransaction(kok, (cur) => {
        if (cur && cur.match === info.match) return;   // already open for this launch (reload)
        return { gameType: 'draftxi', mode: 'turnuva', status: 'lobby', hostUid: uid, match: info.match || '', size: info.size, createdAt: Date.now(), expiresAt: Date.now() + 6 * 3600 * 1000 };
      }, { applyLocally: false });
    },
    /** this player is in (and marked offline when the tab closes) */
    async katil(name) {
      const pr = ref(db, `${yol}/players/${uid}`);
      await update(pr, { name: clean(name, 16) || 'NEON Oyuncu', pool: POOL_VERSION, on: true, at: serverTimestamp() });
      // After a short drop the server has written on:false. Without taking it back the player lost their turn on duty, and once
      // everybody had dropped once nobody was on duty: the tournament stopped.
      let ilk = true;
      offs.push(onValue(ref(db, '.info/connected'), (s) => {
        if (s.val() !== true) return;
        onDisconnect(pr).update({ on: false }).catch(() => {});
        if (!ilk) update(pr, { on: true }).catch(() => {});
        ilk = false;
      }));
    },
    /** the set-up, once (the first writer wins; a reload keeps it) */
    async kur(meta) { await runTransaction(ref(db, `${yol}/meta`), (cur) => (cur ? undefined : meta), { applyLocally: false }); await update(kok, { status: 'draft' }); },
    /** a draft event, only if the rules allow it at this point of the log */
    async olay(meta, ev) {
      const tx = await runTransaction(ref(db, `${yol}/log`), (cur) => {
        const list = logDizi(cur);
        const ok = ev.k === 'p' ? secimGecerli(meta, list, ev) : dizilisGecerli(meta, list, ev);
        if (!ok) return;
        return [...list, ev];
      }, { applyLocally: false });
      return tx.committed;
    },
    /** a team's set-up for a round (kept if one is already there: the duty phone's default after the clock) */
    async tak(tur, i, v) {
      const tx = await runTransaction(ref(db, `${yol}/tak/${tur}/${i}`), (cur) => (cur ? undefined : v), { applyLocally: false });
      return tx.committed;
    },
    /** an official result, once */
    async sonuc(tur, j, v) { await runTransaction(ref(db, `${yol}/res/${tur}/${j}`), (cur) => (cur ? undefined : v), { applyLocally: false }); },
    async durum(s) { await update(kok, { status: s }); },
    kapat() { offs.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } }); },
  };
  return api;
}

/** the phone that does the room's chores: the first human team whose player is online (before the set-up: the leader) */
export function gorevliMi(oda, uid) {
  const P = oda?.players || {}, meta = oda?.meta;
  if (!meta) return oda?.hostUid === uid;
  const ilk = meta.teams.find((t) => !t.bot && P[t.uid]?.on);
  return ilk ? ilk.uid === uid : meta.hostUid === uid;
}

/** the duty phone's tournament chores (bracket page and match page both run it): the result of every match whose two
 *  sides are set, and the default plan for a player who has not set up within the round's time. Returns the bracket. */
const yazildi = new Set();
export function turnuvaGorevi(api, info, room) {
  if (!room?.meta || room.meta.poolVersion!==POOL_VERSION || !draftBitti(room.meta, room.log)) return null;
  const st = turnuvaDurumu(room.meta, room.log, room.res);
  if (st.sampiyon != null || !gorevliMi(room, api.uid)) return st;
  const key = `draftxi-oda-tur-${info.code}-${info.match || ''}-${st.tur}`;
  let bas = 0;
  try { bas = Number(sessionStorage.getItem(key)) || 0; if (!bas) { bas = Date.now(); sessionStorage.setItem(key, String(bas)); } } catch { bas = bas || Date.now(); }
  st.turlar[st.tur].forEach((m, j) => {
    const k = `${st.tur}:${j}`;
    if (m.kazanan != null || yazildi.has(k)) return;
    const r = macOyna(st, room.tak, j);
    if (r) { yazildi.add(k); api.sonuc(st.tur, j, JSON.parse(JSON.stringify(r))).catch(() => yazildi.delete(k)); }
  });
  if (Date.now() - bas > TAKTIK_SURE * 1000) eksikTaktik(st, room.tak).forEach((i) => api.tak(st.tur, i, { plan: 'dengeli', varsayilan: true }).catch(() => {}));
  return st;
}
