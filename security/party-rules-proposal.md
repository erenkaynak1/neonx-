# Çevrimdışı RTDB taslağı

`node security/propose-party-rules.cjs` mevcut kurallardan aday JSON üretir. Canlıya yüklemeyin. `node scripts/test_party_proposal.cjs` sahte anlık görüntülerle üst düğüm izinleri dahil erişim koşullarını sınar. Firebase derleyicisi ve çok konumlu yazmalar için ayrıca yerel emülatör testi gerekir.

- Lider üyeliğini doğrulayan davet ile katılım, üyenin kendi kaydı ve kendi başlatma onayı desteklenir. Liderin parti üzerindeki tam yetkisi ve davet iptali akışı ayrıca incelenmelidir.
- Mevcut iki kuyrukta istemci üst düğümde işlem yaparak diğerlerinin biletlerini de değiştiriyor. Önce eşleştirme ve bekleyen sayısı güvenilir bir sunucuya taşınmalı. İstemci yalnızca kendi bekleme biletini ve sunucu zamanını yazmalı.
- Oda kurucusu hostUid ile sabitlenir. Üyeler members/uid altında tutulmalı, hamleler inputs/uid altına geçmeli. Bu model tüm oyunlarda henüz yok. Güvenilir sunucu oda tahsisini ve hamle geçerliliğini doğrulamadan bu taslak hile koruması sağlamaz.
- Önce davet, lider devri, yeniden bağlanma, eşzamanlı eşleşme, kopma, oda temizliği ve eski istemci geçişlerini emülatörde sınayın. Canlı kurallar değişmedi.
