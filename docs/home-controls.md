# Ana ekran v2 — kontroller ve bağlantılar

Dosyalar: `side-games/neon-home-v2.js`, `side-games/neon-home-v2.css`.
Ortak parçalar (token, font, alt navigasyon, ikonlar): `side-games/neon-arcade-ui-v1.css/.js`.
Tasarım kuralları: `docs/DESIGN_SYSTEM.md`.

Ana ekran artık tek parça bir görsel + SVG "hotspot" haritası değildir; canlı HTML/CSS'tir.
Eski ana ekran işaretlemesi silinmez: `.nx-approved-legacy` içinde gizli ve `inert` tutulur,
yeni kontroller aynı düğmeleri tetikler. Böylece oyun akışları değişmeden çalışır.

## Yerleşim (mobil, yukarıdan aşağı)

1. Üst çubuk: profil (sol) · bildirim zili + ayarlar (sağ)
2. Logo + "FUTBOL YÖNETİMİ"
3. Aktif parti göstergesi (yalnızca partideyken) / misafir için Google bağlama kartı
4. **Draft XI hero — tam genişlik**, tek dolu lime eylem HEMEN BAŞLA; altında 2×2 mod listesi
   (ikon + 14px etiket: Bota karşı · Aynı telefon · Online · Turnuva)
5. "YAN OYUNLAR": 9 görsel karo, 2 sütun; tek kalan son karo satırı boydan kaplar
6. Nasıl oynanır · Klasik Draft XI · Şikayet ve öneri (dikey liste)
7. Sabit alt navigasyon: Ana sayfa · Sosyal · Oyna · Liderlik · Profil
   (ana ekranda Oyna dolgusuz — ekrandaki tek dolu lime HEMEN BAŞLA)

Tablet (≥600px): hero tam genişlik, modlar 4 sütun, karolar 3 sütun.
Masaüstü (≥900px): solda yapışkan (sticky) hero + yardım satırı, sağda kaydırılan oyun rafı, altta yüzen navigasyon.

Hero görseli %148 genişlikte sola yaslıdır: oyuncu görselin ortasında olduğu için bu, oyuncuyu ve forma yazısını
sağa, başlığın dışına iter. Başlık hiçbir genişlikte görseldeki yazıların üstüne binmez.

## Eylem tablosu

| Kontrol | `data-action` | Tetiklenen mevcut işlev |
| --- | --- | --- |
| Hemen başla, Tek oyunculu | `single` | `#singleModeBtn` |
| Bota karşı | `bot` | `#botModeBtn` |
| Online | `online` | `NEON_ARCADE_UI.openChoice('draft')` (yedek: `#onlineModeBtn`) |
| Turnuva | `tournament` | `.neonHomeQuickRow button` → `NEON_MENU.openTournament` |
| Ayarlar | `settings` | `[data-open-neon-settings]`; `?nxOpenSettings=1` derin bağlantısı korunur |
| Profil | `profile` | Giriş yoksa giriş paneli; varsa hesap kartı (çıkış, Google'a bağla) |
| Bildirimler | `notifications` | `NEON_SOCIAL.open('invites')` → çekmece › Davetler |
| Sosyal | `friends` | `NEON_SOCIAL.open('friends')` → çekmece › Arkadaşlar |
| Lobi, Aktif parti göstergesi | `lobby` | `NEON_SOCIAL.open('party')` → çekmece › Lobi |
| Oyna | `play` | `NEON_SOCIAL.open('play')` → eşleşme paneli |
| Liderlik | `leaderboard` | `NEON_SOCIAL.open('leaderboard')` |
| Ana sayfa | `home` | En üste kaydırır |
| Quiz karoları | — | `./side-games/...` bağlantıları |

## Canlı durum (yalnızca okunur)

- İsim/avatar: `NEON_SOCIAL.profile.username`
- Rozet (Sosyal düğmesi + zil): sosyal çekirdeğin `.nx-social-launch[data-count]` değeri
  (arkadaşlık istekleri + parti davetleri). `MutationObserver` ile izlenir, yoklama yoktur.
- Aktif parti: `NEON_SOCIAL.party` → üye sayısı ve lider adı.

## Sosyal çekmece

- Sekmeler: **Arkadaşlar · Davetler** (iki ana bölüm) + kompakt **Lobi**.
- Arkadaş menüsü (•••) yalnızca: PARTİYE DAVET ET · ARKADAŞLIKTAN ÇIKAR.
- Gelen parti daveti: bildirim (toast) + rozet; "GÖR" Davetler bölümünü açar; KABUL / RED orada kalır.

## Uyumluluk kancaları (değiştirmeyin)

`#bootHome.nx-approved-home-v1`, `.nx-home.nx-approved-canvas` (çekmecenin bağlandığı yer),
`.nx-home-map`, `.nx-hotspot[data-action="friends"]`, `[data-action="online"]`,
`[data-action="settings"]`, `.nx-approved-status`.

## Doğrulama

`node scripts/test_home_v2.cjs` ve `node scripts/test_arcade_navigation.cjs` (çevrimdışı sözleşme testleri).
