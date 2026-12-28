# NEON XI güvenlik değişiklikleri

Bu dal test ortamı içindir. Firebase kurallarını tek başına yayımlamayın.

## Kurulum sırası

1. Canlı kuralları salt okunur olarak dışarı aktarın. Yönetici ve moderasyon farklarını karşılaştırın. Canlı verilerin yedeğini doğrulayın. Test için sentetik hesaplar kullanın.
2. Ayrı Firebase projesinde veritabanı adresini ve instance adını test projesine ayarlayın. backend içinde npm ci çalıştırın. Eşleştirme, Auth silme ve zamanlanmış temizlik işlerini kurun. Silme tetikleyicisi birinci nesil, diğer işlevler ikinci nesildir. Maliyet, bölge, yetki, kota ve günlükleri kontrol edin. Eski bildirimleri silen görevi yalnız saklama süresi ve yedek onaylandıktan sonra etkinleştirin. Saatte en fazla 500 tarihli kayıt işlenir.
3. Yeni istemci ve kuralları test ortamında birlikte deneyin. İki cihazla davet, lider ayrılması, kuyruk iptali, manuel oda kodu, tekrar bağlanma, her oyun modu, misafir ve eski mobil sürüm uyumluluğunu kontrol edin. Katılımcı listesini taşımayan eski bağlantılar reddedilebilir. Eski istemcileri güncellemeden canlı geçiş yapmayın.
4. Hakem Worker için Durable Object bağlamasını ve geçişini ayrı ortamda kurun. Anonim hesaplar ücretli hakemi kullanamaz. IP ve toplam limitlerini trafik ve bütçeye göre gözden geçirin. Draft doğrulama anahtarını yalnız sunucuda saklayın. Yönetim panelinde Google oturumu ve Firebase bağlantısını tarayıcıda sınayın.
5. Geri dönüşte eski istemci ve kuralların uyumunu birlikte değerlendirin. Gerekirse sorunlu özelliği bakım modunda tutun. Silinmiş veriler kodu geri almakla kurtarılamaz.

## Eski profil verileri

Tam profil yalnızca profil sahibi ve yöneticiye açılır. Diğer istemciler gösterim için tek tek oyun adı, avatar, hesap türü ve Higher or Lower rekorunu okuyabilir. Profil listesini dışarı aktarma izni verilmez.

Yetkili bakım ortamında `node backend/profile-maintenance.cjs PROJE_KIMLIGI` yalnızca sayım yapar. Araç Avrupa bölgesindeki varsayılan veritabanını hedefler ve uygulamanın varsayılan kimlik bilgilerini kullanır. Yedek ve saklama kararı doğrulandıktan sonra aynı komuta `--apply` eklenmesi yalnızca googleEmail ve displayName alanlarını kaldırır. Sonucu tekrar sayım yaparak kontrol edin. Araç hesap adlarını ve kişisel değerleri yazdırmaz.

## Açık işler

- Football XOX çevrimiçi tahtalarını xoxTurn yönetir. İlk açılışta ve veri güncellemesinde `node scripts/stage_hl_backend.cjs` çalıştırın. İki gerçek cihazla parti ve rastgele eşleşmeyi, eski istemcileri, yeniden bağlanmayı, 45 saniyelik bekleme süresini ve rövanşı sınayın. Oyun sırasında tek taraflı tahta sıfırlanamaz. Pes etme veya bağlantı kopmasıyla biten maçta kazanan en az bir doğru hücre almamışsa sıralama puanı verilmez. Sunucunun hamle denetimi, bilerek kötü oynayan iki hesabı tek başına tespit edemez.
- Diğer çok oyunculu oyunlarda sunucu, kayıtlı maçın katılımcılarının birbirini doğrulayan bildirimlerini bekler. Tüm oyuncular rapor vermezse veya bildirimler çelişirse puan yazılmaz. Hükmen sonuçlar da iki bildirim gerektirir. Maç süresi 6 saat ile sınırlıdır. Turnuvalar bu akışın dışındadır. Oyunların hamleleri sunucuda yeniden oynatılmadığı için anlaşmalı hesaplar ve eksik bildirimler ayrıca ele alınmalı. Higher or Lower için sunucu her çifti seçer ve cevabı denetler. Önceden depolanmış rekorlar yeniden doğrulanmadı. Veri dosyaları değiştiğinde sunucu ve istemci birlikte güncellenmeli.
- Ücretli hakemin App Check bağlantısı için worker/README.md adımları gerekir. Anahtarlar tanımlanıncaya kadar ücretli hakem çağrısı kapalı kalır. Kuyrukta yalnızca kendi kaydınız ve toplam sayı okunabilir. Eski profil alanlarının temizliği, ses kayıtlarının saklama süresi ve eski kayıtların uyumluluğu ayrıca incelenmeli.
- PeerJS için bütünlük doğrulaması ve yönetim paneli için CSP eklendi. Oyun genelinde CSP ve Firebase modüllerinin yerel paketlenmesi açık.
- Emülatör ve sahte servis testleri canlı dağıtımı, kullanıcı verilerinin silindiğini veya gerçek cihazlarda eşleştirmeyi doğrulamaz.
