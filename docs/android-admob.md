# NeonXI Android reklamları

Android uygulama kimliği `ca-app-pub-9122955016876770~9960223133`. Kaynak olarak NeonAdsPlugin.java içindeki kimlikleri kullanın. Web ve iOS bu köprüyü çalıştırmaz. Debug sürümleri Google deneme kimliklerini kullanır. Canlı reklamlara test için tıklamayın.

## Yönetim

`https://neonfootball.com/neon-ads-v1.json` dosyasını yayımlayın. Uygulama ön planda beş dakikada bir okur. Yalnızca yapılandırma kabul edilir. Uzak dosya ulaşılmazsa son geçerli ayarlar veya paket varsayılanları geçerlidir. Tam kapatma için enabled değerini false yapın. Bir türü kapatmak için banner, rewarded veya interstitial değerini false yapın. every içindeki değer tamamlanmış sonuç ekranından çıkış sayısıdır. 0 ilgili oyunun geçiş reklamını kapatır. Bu değişiklikler açık reklamı yarıda kesmez.

## Yayın kontrolü

- UMP Avrupa mesajını ve gizlilik bağlantısını AdMob'da kontrol edin. Play Console reklam, reklam kimliği, hedef kitle ve veri güvenliği beyanlarını ve gizlilik metnini SDK'larla eşleştirin.
- Android test cihazında temiz kurulum ve eski sürüm üstüne yükleme yapın. Rıza, geri çekme, ağ yok, reklam yok, uygulamayı arka plana alma ve dönüş senaryolarını deneyin.
- Maç izleme dışındaki ekranlarda banner olmamalı. Dar cihazda veya yetersiz yükseklikte gizlenir. Dönüşte saha, alt kontroller ve sistem çubuğu ile örtüşme olmamalı.
- XOX'ta iptal, başarı, tekrar açma, yeni tahta ve iki istemci deneyin. Higher or Lower ikinci şanslı devamı sıralamaya göndermez. Bot Draft'ta pozisyona uygun son seçimi bir kez değiştirin. Saha Fethi bot modunda jokerle başlayıp ilk uygun soruyu kontrol edin.
- Geçiş reklamı sonuçtan sonraki bilinçli hareketi bekler. Yüklenmemiş reklam atlanır. Sonucu olmayan çevrimiçi roller ve otomatik geçişler reklamla kesilmez.
- Android AAB iş akışında sürüm adını ve Play'deki son koddan büyük sürüm kodunu verin. İmza doğrulamasını kontrol edin.
