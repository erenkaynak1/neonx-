/* NEON XI — avatar pool.
   16 original illustrated footballers (assets/avatars/portraits/aNN.webp) plus two restricted photo avatars (a17 Admin, a18 Karaboğa).
   window.NEON_AVATARS.html(id) returns the markup; pick(uid) gives a stable default so nobody shows bare
   initials before choosing one. Pure presentation: no Firebase access here. */
(() => {
  'use strict';
  if (window.NEON_AVATARS) return;
  // Resolve the portrait relative to this script, not the current page route.
  const BASE = document.currentScript?.src || location.href;
  const PORTRAIT_VERSION = '20261229-portraits1';
  // Photo avatars (personal portraits) plus the illustrated portrait pool, all served as files.
  const IMAGE_AVATARS = {
    a17: new URL('../assets/avatars/admin.jpg?v=20261115-admin3', BASE).href,
    a18: new URL('../assets/avatars/karaboga.jpg?v=20261116-karaboga2', BASE).href
  };
  // name, skin, hair style, hair colour, kit, number, extras, cyber detail
  const LIST = [
    ['Volt', 1, 'quiff', 'black', 'lime', 9, '', 'visor'],
    ['Kaptan', 2, 'buzz', 'black', 'cyan', 4, 'band', 'lines'],
    ['Maestro', 0, 'long', 'brown', 'white', 10, 'headband', 'eye'],
    ['Duvar', 3, 'bald', 'black', 'orange', 5, 'beard', 'lines'],
    ['Kanat', 4, 'afro', 'black', 'gold', 7, '', 'headset'],
    ['Kaleci', 1, 'cap', 'black', 'violet', 1, 'gloves', 'visor'],
    ['Sihirbaz', 0, 'bun', 'blond', 'red', 8, '', 'eye'],
    ['Tank', 2, 'mohawk', 'black', 'black', 6, '', 'mask'],
    ['Roket', 3, 'twists', 'black', 'lime', 11, '', 'shades'],
    ['Profesör', 0, 'side', 'white', 'cyan', 3, 'beard', 'eye'],
    ['Glitch', 1, 'curly', 'red', 'orange', 14, '', 'visor'],
    ['Neon', 2, 'mohawk', 'blue', 'violet', 99, '', 'lines'],
    ['Libero', 4, 'buzz', 'black', 'white', 2, 'beard', 'headset'],
    ['Usta', 1, 'side', 'brown', 'gold', 23, 'headband', 'shades'],
    ['Çaylak', 0, 'curly', 'blond', 'lime', 17, '', 'headset'],
    ['Gölge', 3, 'hood', 'hood', 'violet', 0, '', 'mask'],
    ['Admin', 0, 'curly', 'brown', 'lime', 1, 'beard', 'eye'],
    ['Karaboğa', 0, 'side', 'black', 'lime', 1, 'beard', 'eye']
  ];
  const ids = LIST.map((_, i) => 'a' + String(i + 1).padStart(2, '0'));
  ids.forEach(id => { if (!IMAGE_AVATARS[id]) IMAGE_AVATARS[id] = new URL(`../assets/avatars/portraits/${id}.webp?v=${PORTRAIT_VERSION}`, BASE).href; });
  // Restricted avatars are never handed out as defaults and only appear in the picker for allowed accounts
  // (see neon-profile-v1.js). The authoritative check must live in the Firebase Database rules.
  const RESTRICTED = new Set(['a17', 'a18']);
  const publicIds = ids.filter(id => !RESTRICTED.has(id));

  function hash(text) { let h = 2166136261; for (const ch of String(text || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const pick = uid => publicIds[hash(uid) % publicIds.length];
  const valid = id => ids.includes(id);
  const resolve = (id, uid) => (valid(id) ? id : pick(uid || 'neon'));
  // `size` is kept for API compatibility; every avatar is a single image file.
  const html = id => {
    const key = valid(id) ? id : ids[0];
    const shape = RESTRICTED.has(key) ? '' : ' style="border-radius:50%;image-rendering:auto"';
    return `<img class="nx-avatar-img"${shape} src="${IMAGE_AVATARS[key]}" alt="${LIST[ids.indexOf(key)][0]} avatarı" draggable="false" decoding="async">`;
  };
  window.NEON_AVATARS = Object.freeze({ ids, publicIds, restricted: id => RESTRICTED.has(id), names: Object.fromEntries(ids.map((id, i) => [id, LIST[i][0]])), html, pick, valid, resolve });
})();
