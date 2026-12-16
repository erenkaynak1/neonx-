# NEON XI — yayın öncesi denetim (16 Aralık 2026)

Kapsam: güvenlik (istemci, Firebase kuralları, Worker'lar), telif/lisans, Play ve AdSense politikaları.
Bu dalda düzeltilenler ✅, kararı ya da paneli sana ait olanlar ⏳ ile işaretli.

## Güvenlik
- ✅ XSS: parti daveti anahtarı (social/neon-social.js), Rally puanları (social/party-rally-v1.js), eski çekirdek
  online maçta rakipten gelen HTML ve takım adları (neon-xi-core.html), Kariyer İkizi skorları, XOX işareti,
  Imposter oy sayısı. Başka oyuncunun yazdığı veri artık sayfada kod çalıştıramaz.
- ✅ Firebase kuralları (security/database.rules.json, **henüz yayında değil**):
  - `parties/$pid` yazma kuralı her zaman doğru dönüyordu; artık yalnızca lider ve üyeler yazabilir.
  - Partiye katılmak için o partiden davet gerekir.
  - Kimse kendini başkasının arkadaş listesine istek olmadan ekleyemez.
  Yayın: Actions → "Firebase rules" → önce `check`, sonra `deploy`.
- ✅ Hakem Worker: aşırı istekte herkesin sınırını sıfırlayan `sayac.clear()` kaldırıldı; hakem kimliği prototip kontrolü.
- ✅ Analytics: maç linkindeki oyuncu kimliği ve adı (nxUid, nxName, nxOpponent, davet) artık GA'ya gitmiyor.
- ⏳ Hakem maliyeti: Cloudflare Rate Limiting kuralı + Gemini/DeepSeek panelinde günlük bütçe sınırı.
- ⏳ Firebase: API anahtarını Google Cloud'da alan adı + Android uygulamasıyla sınırla, App Check aç.
- ⏳ Rooms, matchQueues, partyPending: giriş yapan herkes yazabiliyor (misafir dahil). Oda kodu bilen biri maçı bozabilir.
- ⏳ Açık Artırma hakem kararı ev sahibi tarafından değiştirilebilir (imzalı karar gerekir).
- ⏳ social/neon-profile-v1.js içindeki iki e-posta özeti tahminle çözülebilir; özel avatar yetkisini kurallara taşı.
- ⏳ Skor tablosu: oyuncu kendi skorunu üst sınıra kadar yazabilir (bilinen risk, ABUSE-ASSESSMENT.md).

## Telif / lisans
- ⏳ YÜKSEK: Draft XI havuzu (draft-xi/data/havuz-fm.mjs, 1.947 oyuncu) Football Manager özelliklerinden türetilmiş.
  Ham FM değerleri draft-xi/data/fm-kaynak/ ve eren-oyuncu-havuzu.xlsx herkese açık. FM26 CA değerleri
  neon-xi-core.html (FMINSIDE_EXPANSION_2026) ve superlig-player-data-fm26-refresh-20260904.js içinde.
  public-source-ui-guard-v1.js kaynak adlarını ekrandan gizliyor. Bir anlaşmazlıkta bu, gizleme olarak görünür.
  Öneri: puanları açık istatistiklerden kendi formülünle üret (havuz.mjs hattı var), FM dosyalarını sil, git geçmişinden temizle.
- ⏳ ORTA: Transfermarkt master JSON (88 MB, piyasa değerleri) herkese açık; reklamlı ticari kullanım riskli.
- ⏳ ORTA: Fjelstul World Cup verisi CC BY-SA 4.0: uygulamada kaynakça ekranı gerekiyor.
- ⏳ ORTA: "Football Wordle" adı NYT markası; yeniden adlandır.
- ⏳ ORTA: İMPARATOR hakem görseli gerçek bir kişiye benziyor; yazılı izni sakla ya da kurgusal karaktere geç.
- ⏳ ORTA: Ses kaynakları: menü müziği ElevenLabs (ticari plan gerekli); gol-spiker, hakem-faul, mac_sesi_1 kaynağı belgesiz.
- Temiz: kulüp/lig logosu, forma, oyuncu fotoğrafı bulunmadı. Fontlar OFL, ikonlar MIT, Wikidata ve Reep CC0.

## Play / AdSense
- ⏳ YÜKSEK: index.html uygulamada da AdSense + GA yüklüyor, Play beyanı "Reklam: Hayır". Ya uygulamada reklamı kapat
  ya da Play Console'da "Reklam içerir" + Veri güvenliği formunu güncelle.
- ⏳ YÜKSEK: Çerez/rıza ekranı yok (AB/İngiltere için AdSense "Gizlilik ve mesajlaşma" CMP zorunlu).
- ⏳ YÜKSEK: gizlilik.html ve hesap-silme.html'de iletişim e-postası yok ("yakında eklenecek").
- ⏳ YÜKSEK: Kariyer İkizi'nde filtresiz serbest metin sohbet var; IARC'de "sohbet yok" denmiş.
- ⏳ DÜŞÜK: .well-known/assetlinks.json yok (uygulamada adres çubuğu görünür); Google Fonts'u kendi sunucundan yükle;
  uygulama içinde "FIFA, UEFA, kulüpler, Transfermarkt ve SI/SEGA ile bağlantılı değildir" notu.
