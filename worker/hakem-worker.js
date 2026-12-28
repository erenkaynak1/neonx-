// NEON XI — Açık Artırma yapay zekâ hakem: Cloudflare Worker (DeepSeek / Gemini aracı sunucusu).
// ÜRETİLMİŞ DOSYA — elle düzenleme. Şablon: worker/hakem-worker.src.js; Cloudflare'a yapıştırılan dosya `worker/hakem-worker.js`, `node scripts/build_hakem_worker.mjs`
// ile konu listesi ve hakem talimatı içine gömülerek üretilir. Elle düzenleme yapma, şablonu düzenleyip yeniden üret.
//
// Gizli değişkenler (Cloudflare → Worker → Settings → Variables and Secrets):
//   DEEPSEEK_API_KEY (Secret, isteğe bağlı) DeepSeek API anahtarı. Tanımlıysa hakem önce DeepSeek'i kullanır.
//   DEEPSEEK_MODEL   (Text, isteğe bağlı)   Varsayılan deepseek-chat.
//   GEMINI_API_KEY  (Secret, isteğe bağlı)  Google AI Studio API anahtarı; DeepSeek yoksa ya da hata verirse kullanılır.
//   En az biri tanımlı olmalı. Anahtarlar koda ya da sohbete asla yazılmaz.
//   GEMINI_MODEL    (Text, isteğe bağlı) Belirli bir model zorlamak için. Boşsa Worker, anahtarın erişebildiği modelleri
//                   Google'dan sorup en yeni hızlı (flash) modeli seçer; model kaldırılırsa sıradakine geçer.
//
// Durum: adresi tarayıcıda açmak (GET) anahtarın tanımlı olup olmadığını ve modeli gösterir; anahtarın kendisini asla göstermez.
//
// Güvenlik: yalnızca NEON XI sitesinden ve giriş yapmış (Firebase, misafir hariç) oyunculardan istek kabul eder;
// ortak kota uygulanır; serbest metin kabul etmez: istek konu ve madde kimlikleriyle gelir, metni
// Worker kendisi kurar. Oyuncu adı ya da kişisel bilgi Gemini'ye gitmez.

const KONULAR = [{"id":"fb-kadrolar","baslik":"Tarihin en iyi Fenerbahçe kadroları","yon":"iyi","maddeler":[{"id":"fb-kadrolar/1959-fenerbahce","ad":"1959 Fenerbahçe","kunye":"İlk Millî Lig şampiyonu · Lefter dönemi"},{"id":"fb-kadrolar/1967-68-fenerbahce","ad":"1967-68 Fenerbahçe","kunye":"Lig şampiyonu"},{"id":"fb-kadrolar/1974-75-fenerbahce","ad":"1974-75 Fenerbahçe","kunye":"Lig şampiyonu"},{"id":"fb-kadrolar/1982-83-fenerbahce","ad":"1982-83 Fenerbahçe","kunye":"Lig şampiyonu"},{"id":"fb-kadrolar/1984-85-fenerbahce","ad":"1984-85 Fenerbahçe","kunye":"Lig şampiyonu"},{"id":"fb-kadrolar/1988-89-fenerbahce","ad":"1988-89 Fenerbahçe","kunye":"Lig şampiyonu · sezonda 103 gol"},{"id":"fb-kadrolar/1995-96-fenerbahce","ad":"1995-96 Fenerbahçe","kunye":"TD Carlos Alberto Parreira · lig şampiyonu"},{"id":"fb-kadrolar/2000-01-fenerbahce","ad":"2000-01 Fenerbahçe","kunye":"TD Mustafa Denizli · lig şampiyonu"},{"id":"fb-kadrolar/2003-04-fenerbahce","ad":"2003-04 Fenerbahçe","kunye":"TD Christoph Daum · lig şampiyonu"},{"id":"fb-kadrolar/2004-05-fenerbahce","ad":"2004-05 Fenerbahçe","kunye":"TD Christoph Daum · lig şampiyonu"},{"id":"fb-kadrolar/2006-07-fenerbahce","ad":"2006-07 Fenerbahçe","kunye":"TD Zico · lig şampiyonu"},{"id":"fb-kadrolar/2007-08-fenerbahce","ad":"2007-08 Fenerbahçe","kunye":"TD Zico · Şampiyonlar Ligi çeyrek final"},{"id":"fb-kadrolar/2010-11-fenerbahce","ad":"2010-11 Fenerbahçe","kunye":"TD Aykut Kocaman · lig şampiyonu"},{"id":"fb-kadrolar/2012-13-fenerbahce","ad":"2012-13 Fenerbahçe","kunye":"TD Aykut Kocaman · Avrupa Ligi yarı final · Türkiye Kupası"},{"id":"fb-kadrolar/2013-14-fenerbahce","ad":"2013-14 Fenerbahçe","kunye":"TD Ersun Yanal · lig şampiyonu"},{"id":"fb-kadrolar/2023-24-fenerbahce","ad":"2023-24 Fenerbahçe","kunye":"TD İsmail Kartal · 99 puanla ikinci"}]},{"id":"gs-kadrolar","baslik":"Tarihin en iyi Galatasaray kadroları","yon":"iyi","maddeler":[{"id":"gs-kadrolar/1962-63-galatasaray","ad":"1962-63 Galatasaray","kunye":"Lig şampiyonu · Metin Oktay dönemi"},{"id":"gs-kadrolar/1971-72-galatasaray","ad":"1971-72 Galatasaray","kunye":"Lig şampiyonu · üst üste üç şampiyonluğun ikincisi"},{"id":"gs-kadrolar/1987-88-galatasaray","ad":"1987-88 Galatasaray","kunye":"TD Mustafa Denizli · lig şampiyonu"},{"id":"gs-kadrolar/1988-89-galatasaray","ad":"1988-89 Galatasaray","kunye":"TD Mustafa Denizli · Şampiyon Kulüpler Kupası yarı final"},{"id":"gs-kadrolar/1993-94-galatasaray","ad":"1993-94 Galatasaray","kunye":"Lig şampiyonu · Şampiyonlar Ligi gruplarına kaldı"},{"id":"gs-kadrolar/1996-97-galatasaray","ad":"1996-97 Galatasaray","kunye":"TD Fatih Terim · dört üst üste şampiyonluğun ilki"},{"id":"gs-kadrolar/1999-00-galatasaray","ad":"1999-00 Galatasaray","kunye":"TD Fatih Terim · UEFA Kupası · lig ve kupa şampiyonu"},{"id":"gs-kadrolar/2000-01-galatasaray","ad":"2000-01 Galatasaray","kunye":"TD Mircea Lucescu · UEFA Süper Kupası · Şampiyonlar Ligi çeyrek final"},{"id":"gs-kadrolar/2001-02-galatasaray","ad":"2001-02 Galatasaray","kunye":"TD Mircea Lucescu · lig şampiyonu"},{"id":"gs-kadrolar/2005-06-galatasaray","ad":"2005-06 Galatasaray","kunye":"TD Eric Gerets · lig şampiyonu"},{"id":"gs-kadrolar/2011-12-galatasaray","ad":"2011-12 Galatasaray","kunye":"TD Fatih Terim · lig şampiyonu"},{"id":"gs-kadrolar/2012-13-galatasaray","ad":"2012-13 Galatasaray","kunye":"TD Fatih Terim · Şampiyonlar Ligi çeyrek final · lig şampiyonu"},{"id":"gs-kadrolar/2014-15-galatasaray","ad":"2014-15 Galatasaray","kunye":"TD Hamza Hamzaoğlu · lig ve kupa şampiyonu"},{"id":"gs-kadrolar/2018-19-galatasaray","ad":"2018-19 Galatasaray","kunye":"TD Fatih Terim · lig ve kupa şampiyonu"},{"id":"gs-kadrolar/2022-23-galatasaray","ad":"2022-23 Galatasaray","kunye":"TD Okan Buruk · lig şampiyonu"},{"id":"gs-kadrolar/2023-24-galatasaray","ad":"2023-24 Galatasaray","kunye":"TD Okan Buruk · 102 puanla lig şampiyonu"},{"id":"gs-kadrolar/2024-25-galatasaray","ad":"2024-25 Galatasaray","kunye":"TD Okan Buruk · lig şampiyonu"}]},{"id":"bjk-kadrolar","baslik":"Tarihin en iyi Beşiktaş kadroları","yon":"iyi","maddeler":[{"id":"bjk-kadrolar/1959-60-besiktas","ad":"1959-60 Beşiktaş","kunye":"Lig şampiyonu"},{"id":"bjk-kadrolar/1966-67-besiktas","ad":"1966-67 Beşiktaş","kunye":"Lig şampiyonu"},{"id":"bjk-kadrolar/1981-82-besiktas","ad":"1981-82 Beşiktaş","kunye":"Lig şampiyonu"},{"id":"bjk-kadrolar/1985-86-besiktas","ad":"1985-86 Beşiktaş","kunye":"Lig şampiyonu"},{"id":"bjk-kadrolar/1989-90-besiktas","ad":"1989-90 Beşiktaş","kunye":"TD Gordon Milne · lig şampiyonu"},{"id":"bjk-kadrolar/1990-91-besiktas","ad":"1990-91 Beşiktaş","kunye":"TD Gordon Milne · lig şampiyonu"},{"id":"bjk-kadrolar/1991-92-besiktas","ad":"1991-92 Beşiktaş","kunye":"TD Gordon Milne · ligi yenilgisiz şampiyon bitirdi"},{"id":"bjk-kadrolar/1994-95-besiktas","ad":"1994-95 Beşiktaş","kunye":"TD Christoph Daum · lig şampiyonu"},{"id":"bjk-kadrolar/2002-03-besiktas","ad":"2002-03 Beşiktaş","kunye":"TD Mircea Lucescu · 100. yıl şampiyonluğu · UEFA Kupası çeyrek final"},{"id":"bjk-kadrolar/2008-09-besiktas","ad":"2008-09 Beşiktaş","kunye":"TD Mustafa Denizli · lig ve kupa şampiyonu"},{"id":"bjk-kadrolar/2015-16-besiktas","ad":"2015-16 Beşiktaş","kunye":"TD Şenol Güneş · lig şampiyonu"},{"id":"bjk-kadrolar/2016-17-besiktas","ad":"2016-17 Beşiktaş","kunye":"TD Şenol Güneş · lig şampiyonu · Avrupa Ligi çeyrek final"},{"id":"bjk-kadrolar/2017-18-besiktas","ad":"2017-18 Beşiktaş","kunye":"TD Şenol Güneş · Şampiyonlar Ligi grubunu yenilgisiz lider bitirdi"},{"id":"bjk-kadrolar/2020-21-besiktas","ad":"2020-21 Beşiktaş","kunye":"TD Sergen Yalçın · lig ve kupa şampiyonu"}]},{"id":"yabanci-golculer","baslik":"Süper Lig'in en iyi yabancı golcüleri","yon":"iyi","maddeler":[{"id":"yabanci-golculer/mario-jardel","ad":"Mário Jardel","kunye":"Galatasaray · UEFA Süper Kupası'nda Real Madrid'e iki gol"},{"id":"yabanci-golculer/milan-baros","ad":"Milan Baroš","kunye":"Galatasaray · Çekya"},{"id":"yabanci-golculer/didier-drogba","ad":"Didier Drogba","kunye":"Galatasaray · Fildişi Sahili"},{"id":"yabanci-golculer/bafetimbi-gomis","ad":"Bafétimbi Gomis","kunye":"Galatasaray · 2017-18 gol kralı"},{"id":"yabanci-golculer/mauro-icardi","ad":"Mauro Icardi","kunye":"Galatasaray · Arjantin"},{"id":"yabanci-golculer/victor-osimhen","ad":"Victor Osimhen","kunye":"Galatasaray · Nijerya"},{"id":"yabanci-golculer/robin-van-persie","ad":"Robin van Persie","kunye":"Fenerbahçe · Hollanda"},{"id":"yabanci-golculer/mateja-kezman","ad":"Mateja Kežman","kunye":"Fenerbahçe · Sırbistan"},{"id":"yabanci-golculer/nicolas-anelka","ad":"Nicolas Anelka","kunye":"Fenerbahçe · Fransa"},{"id":"yabanci-golculer/moussa-sow","ad":"Moussa Sow","kunye":"Fenerbahçe · Senegal"},{"id":"yabanci-golculer/edin-dzeko","ad":"Edin Džeko","kunye":"Fenerbahçe · Bosna-Hersek"},{"id":"yabanci-golculer/demba-ba","ad":"Demba Ba","kunye":"Beşiktaş · 2014-15 gol kralı"},{"id":"yabanci-golculer/vincent-aboubakar","ad":"Vincent Aboubakar","kunye":"Beşiktaş · Kamerun"},{"id":"yabanci-golculer/pascal-nouma","ad":"Pascal Nouma","kunye":"Beşiktaş · Fransa"},{"id":"yabanci-golculer/paul-onuachu","ad":"Paul Onuachu","kunye":"Trabzonspor · Nijerya"}]},{"id":"kaleciler","baslik":"Türk futbolunun en iyi kalecileri","yon":"iyi","maddeler":[{"id":"kaleciler/turgay-seren","ad":"Turgay Şeren","kunye":"Galatasaray · \"Berlin Panteri\""},{"id":"kaleciler/senol-gunes","ad":"Şenol Güneş","kunye":"Trabzonspor · altın yılların kalecisi"},{"id":"kaleciler/rustu-recber","ad":"Rüştü Reçber","kunye":"Fenerbahçe, Barcelona · 2002 Dünya Kupası üçüncüsü"},{"id":"kaleciler/claudio-taffarel","ad":"Cláudio Taffarel","kunye":"Galatasaray · Brezilya ile 1994 Dünya Kupası şampiyonu"},{"id":"kaleciler/faryd-mondragon","ad":"Faryd Mondragón","kunye":"Galatasaray · Kolombiya"},{"id":"kaleciler/oscar-cordoba","ad":"Óscar Córdoba","kunye":"Beşiktaş · Kolombiya"},{"id":"kaleciler/omer-catkic","ad":"Ömer Çatkıç","kunye":"Gaziantepspor, Galatasaray"},{"id":"kaleciler/volkan-demirel","ad":"Volkan Demirel","kunye":"Fenerbahçe · uzun yıllar kaptan"},{"id":"kaleciler/fernando-muslera","ad":"Fernando Muslera","kunye":"Galatasaray · Uruguay"},{"id":"kaleciler/volkan-babacan","ad":"Volkan Babacan","kunye":"Başakşehir · Millî Takım"},{"id":"kaleciler/mert-gunok","ad":"Mert Günok","kunye":"Beşiktaş · Millî Takım"},{"id":"kaleciler/altay-bayindir","ad":"Altay Bayındır","kunye":"Fenerbahçe, Manchester United"},{"id":"kaleciler/ugurcan-cakir","ad":"Uğurcan Çakır","kunye":"Trabzonspor, Galatasaray · Millî Takım"},{"id":"kaleciler/dominik-livakovic","ad":"Dominik Livaković","kunye":"Fenerbahçe · Hırvatistan"}]},{"id":"oyun-kuruculer","baslik":"Türk futbolunun en iyi 10 numaraları","yon":"iyi","maddeler":[{"id":"oyun-kuruculer/lefter-kucukandonyadis","ad":"Lefter Küçükandonyadis","kunye":"Fenerbahçe · \"Ordinaryüs\""},{"id":"oyun-kuruculer/gheorghe-hagi","ad":"Gheorghe Hagi","kunye":"Galatasaray · Romanya · UEFA Kupası 2000"},{"id":"oyun-kuruculer/alex-de-souza","ad":"Alex de Souza","kunye":"Fenerbahçe · Brezilya"},{"id":"oyun-kuruculer/sergen-yalcin","ad":"Sergen Yalçın","kunye":"Beşiktaş · Millî Takım"},{"id":"oyun-kuruculer/tugay-kerimoglu","ad":"Tugay Kerimoğlu","kunye":"Galatasaray, Blackburn · Millî Takım"},{"id":"oyun-kuruculer/emre-belozoglu","ad":"Emre Belözoğlu","kunye":"Galatasaray, Inter, Fenerbahçe"},{"id":"oyun-kuruculer/arda-turan","ad":"Arda Turan","kunye":"Galatasaray, Atlético Madrid, Barcelona"},{"id":"oyun-kuruculer/wesley-sneijder","ad":"Wesley Sneijder","kunye":"Galatasaray · Hollanda"},{"id":"oyun-kuruculer/hakan-calhanoglu","ad":"Hakan Çalhanoğlu","kunye":"Milan, Inter · Millî Takım"},{"id":"oyun-kuruculer/mesut-ozil","ad":"Mesut Özil","kunye":"Fenerbahçe · Almanya ile 2014 Dünya Kupası şampiyonu"},{"id":"oyun-kuruculer/anderson-talisca","ad":"Anderson Talisca","kunye":"Beşiktaş, Fenerbahçe · Brezilya"},{"id":"oyun-kuruculer/dusan-tadic","ad":"Dušan Tadić","kunye":"Fenerbahçe · Sırbistan"},{"id":"oyun-kuruculer/dries-mertens","ad":"Dries Mertens","kunye":"Galatasaray · Belçika"},{"id":"oyun-kuruculer/arda-guler","ad":"Arda Güler","kunye":"Fenerbahçe, Real Madrid · Millî Takım"}]},{"id":"savunmacilar","baslik":"Türk futbolunun en iyi savunma oyuncuları","yon":"iyi","maddeler":[{"id":"savunmacilar/bulent-korkmaz","ad":"Bülent Korkmaz","kunye":"Galatasaray · UEFA Kupası 2000 kaptanı"},{"id":"savunmacilar/ogun-temizkanoglu","ad":"Ogün Temizkanoğlu","kunye":"Trabzonspor, Fenerbahçe"},{"id":"savunmacilar/riza-calimbay","ad":"Rıza Çalımbay","kunye":"Beşiktaş · Millî Takım"},{"id":"savunmacilar/alpay-ozalan","ad":"Alpay Özalan","kunye":"Fenerbahçe, Aston Villa · 2002 Dünya Kupası"},{"id":"savunmacilar/fatih-akyel","ad":"Fatih Akyel","kunye":"Galatasaray · UEFA Kupası 2000"},{"id":"savunmacilar/umit-davala","ad":"Ümit Davala","kunye":"Galatasaray, Milan · 2002 Dünya Kupası"},{"id":"savunmacilar/servet-cetin","ad":"Servet Çetin","kunye":"Galatasaray · Millî Takım"},{"id":"savunmacilar/gokhan-zan","ad":"Gökhan Zan","kunye":"Beşiktaş, Galatasaray · Millî Takım"},{"id":"savunmacilar/gokhan-gonul","ad":"Gökhan Gönül","kunye":"Fenerbahçe, Beşiktaş · Millî Takım"},{"id":"savunmacilar/hakan-balta","ad":"Hakan Balta","kunye":"Galatasaray · Euro 2008"},{"id":"savunmacilar/merih-demiral","ad":"Merih Demiral","kunye":"Juventus, Atalanta · Millî Takım"},{"id":"savunmacilar/caglar-soyuncu","ad":"Çağlar Söyüncü","kunye":"Leicester City, Fenerbahçe"},{"id":"savunmacilar/ozan-kabak","ad":"Ozan Kabak","kunye":"Schalke, Liverpool · Millî Takım"},{"id":"savunmacilar/zeki-celik","ad":"Zeki Çelik","kunye":"Lille, Roma · Millî Takım"},{"id":"savunmacilar/ferdi-kadioglu","ad":"Ferdi Kadıoğlu","kunye":"Fenerbahçe, Brighton · Millî Takım"},{"id":"savunmacilar/abdulkerim-bardakci","ad":"Abdülkerim Bardakçı","kunye":"Galatasaray · Millî Takım"}]},{"id":"avrupadaki-turkler","baslik":"Avrupa'da oynamış en iyi Türk futbolcular","yon":"iyi","maddeler":[{"id":"avrupadaki-turkler/hakan-sukur","ad":"Hakan Şükür","kunye":"Inter, Parma, Blackburn · Dünya Kupası tarihinin en hızlı golü"},{"id":"avrupadaki-turkler/rustu-recber","ad":"Rüştü Reçber","kunye":"Barcelona"},{"id":"avrupadaki-turkler/tugay-kerimoglu","ad":"Tugay Kerimoğlu","kunye":"Rangers, Blackburn"},{"id":"avrupadaki-turkler/yildiray-basturk","ad":"Yıldıray Baştürk","kunye":"Bayer Leverkusen · 2002 Şampiyonlar Ligi finali"},{"id":"avrupadaki-turkler/nihat-kahveci","ad":"Nihat Kahveci","kunye":"Real Sociedad, Villarreal"},{"id":"avrupadaki-turkler/emre-belozoglu","ad":"Emre Belözoğlu","kunye":"Inter, Newcastle, Atlético Madrid"},{"id":"avrupadaki-turkler/tuncay-sanli","ad":"Tuncay Şanlı","kunye":"Middlesbrough, Stoke City"},{"id":"avrupadaki-turkler/hamit-altintop","ad":"Hamit Altıntop","kunye":"Schalke, Bayern Münih, Real Madrid"},{"id":"avrupadaki-turkler/nuri-sahin","ad":"Nuri Şahin","kunye":"Borussia Dortmund, Real Madrid · 2010-11 Bundesliga şampiyonu"},{"id":"avrupadaki-turkler/arda-turan","ad":"Arda Turan","kunye":"Atlético Madrid, Barcelona"},{"id":"avrupadaki-turkler/hakan-calhanoglu","ad":"Hakan Çalhanoğlu","kunye":"Leverkusen, Milan, Inter"},{"id":"avrupadaki-turkler/burak-yilmaz","ad":"Burak Yılmaz","kunye":"Lille · 2020-21 Fransa şampiyonu"},{"id":"avrupadaki-turkler/merih-demiral","ad":"Merih Demiral","kunye":"Juventus, Atalanta"},{"id":"avrupadaki-turkler/arda-guler","ad":"Arda Güler","kunye":"Real Madrid"},{"id":"avrupadaki-turkler/kenan-yildiz","ad":"Kenan Yıldız","kunye":"Juventus"},{"id":"avrupadaki-turkler/ferdi-kadioglu","ad":"Ferdi Kadıoğlu","kunye":"Brighton"}]},{"id":"bedava-transferler","baslik":"Süper Lig'in efsane bedava ve ucuz transferleri","yon":"iyi","maddeler":[{"id":"bedava-transferler/edin-dzeko","ad":"Edin Džeko","kunye":"Fenerbahçe · Inter'den bonservissiz"},{"id":"bedava-transferler/dusan-tadic","ad":"Dušan Tadić","kunye":"Fenerbahçe · Ajax'tan bonservissiz"},{"id":"bedava-transferler/dries-mertens","ad":"Dries Mertens","kunye":"Galatasaray · Napoli'den bonservissiz"},{"id":"bedava-transferler/pepe","ad":"Pepe","kunye":"Beşiktaş · Real Madrid'den bonservissiz"},{"id":"bedava-transferler/cenk-tosun","ad":"Cenk Tosun","kunye":"Beşiktaş · Everton'dan bonservissiz"},{"id":"bedava-transferler/didier-drogba","ad":"Didier Drogba","kunye":"Galatasaray · Shanghai Shenhua'dan"},{"id":"bedava-transferler/ryan-babel","ad":"Ryan Babel","kunye":"Beşiktaş · Deportivo'dan bonservissiz"},{"id":"bedava-transferler/ricardo-quaresma","ad":"Ricardo Quaresma","kunye":"Beşiktaş · Porto'dan bonservissiz (2015)"},{"id":"bedava-transferler/gokhan-gonul","ad":"Gökhan Gönül","kunye":"Beşiktaş · Fenerbahçe'den bonservissiz"},{"id":"bedava-transferler/arda-turan","ad":"Arda Turan","kunye":"Galatasaray · 2020'de dönüş"},{"id":"bedava-transferler/kim-min-jae","ad":"Kim Min-jae","kunye":"Fenerbahçe · Beijing Guoan'dan ucuza geldi, Napoli'ye satıldı"},{"id":"bedava-transferler/ferdi-kadioglu","ad":"Ferdi Kadıoğlu","kunye":"Fenerbahçe · NEC Nijmegen'den geldi, Brighton'a satıldı"},{"id":"bedava-transferler/baris-alper-yilmaz","ad":"Barış Alper Yılmaz","kunye":"Galatasaray · Ankara Keçiörengücü'nden"},{"id":"bedava-transferler/bafetimbi-gomis","ad":"Bafétimbi Gomis","kunye":"Galatasaray · Swansea'dan uygun bonservisle"}]},{"id":"buyuk-yildizlar","baslik":"Süper Lig'e gelmiş en büyük yıldızlar","yon":"iyi","maddeler":[{"id":"buyuk-yildizlar/gheorghe-hagi","ad":"Gheorghe Hagi","kunye":"Galatasaray · Barcelona ve Real Madrid'den sonra"},{"id":"buyuk-yildizlar/claudio-taffarel","ad":"Cláudio Taffarel","kunye":"Galatasaray · 1994 Dünya Kupası şampiyonu"},{"id":"buyuk-yildizlar/roberto-carlos","ad":"Roberto Carlos","kunye":"Fenerbahçe · Real Madrid'den"},{"id":"buyuk-yildizlar/nicolas-anelka","ad":"Nicolas Anelka","kunye":"Fenerbahçe · Fransa"},{"id":"buyuk-yildizlar/guti","ad":"Guti","kunye":"Beşiktaş · Real Madrid'den"},{"id":"buyuk-yildizlar/simao-sabrosa","ad":"Simão Sabrosa","kunye":"Beşiktaş · Portekiz"},{"id":"buyuk-yildizlar/didier-drogba","ad":"Didier Drogba","kunye":"Galatasaray · Chelsea efsanesi"},{"id":"buyuk-yildizlar/wesley-sneijder","ad":"Wesley Sneijder","kunye":"Galatasaray · Inter ile üçleme"},{"id":"buyuk-yildizlar/lukas-podolski","ad":"Lukas Podolski","kunye":"Galatasaray · 2014 Dünya Kupası şampiyonu"},{"id":"buyuk-yildizlar/robin-van-persie","ad":"Robin van Persie","kunye":"Fenerbahçe · Arsenal ve Manchester United'dan"},{"id":"buyuk-yildizlar/mario-gomez","ad":"Mario Gómez","kunye":"Beşiktaş · 2015-16 gol kralı"},{"id":"buyuk-yildizlar/pepe","ad":"Pepe","kunye":"Beşiktaş · Real Madrid ile üç Şampiyonlar Ligi"},{"id":"buyuk-yildizlar/radamel-falcao","ad":"Radamel Falcao","kunye":"Galatasaray · Kolombiya"},{"id":"buyuk-yildizlar/mesut-ozil","ad":"Mesut Özil","kunye":"Fenerbahçe · 2014 Dünya Kupası şampiyonu"},{"id":"buyuk-yildizlar/edin-dzeko","ad":"Edin Džeko","kunye":"Fenerbahçe · Bosna-Hersek"},{"id":"buyuk-yildizlar/mauro-icardi","ad":"Mauro Icardi","kunye":"Galatasaray · Arjantin"},{"id":"buyuk-yildizlar/victor-osimhen","ad":"Victor Osimhen","kunye":"Galatasaray · Napoli ile İtalya şampiyonu"},{"id":"buyuk-yildizlar/ciro-immobile","ad":"Ciro Immobile","kunye":"Beşiktaş · İtalya ile Euro 2020 şampiyonu"},{"id":"buyuk-yildizlar/mohamed-salah","ad":"Mohamed Salah","kunye":"Trabzonspor · Mısır · Liverpool efsanesi"}]},{"id":"fb-gs-oynayanlar","baslik":"Fenerbahçe ve Galatasaray'da oynamış en iyi futbolcular","yon":"iyi","maddeler":[{"id":"fb-gs-oynayanlar/emre-belozoglu","ad":"Emre Belözoğlu","kunye":"Galatasaray, Inter, Newcastle, Fenerbahçe · 2000 UEFA Kupası"},{"id":"fb-gs-oynayanlar/burak-yilmaz","ad":"Burak Yılmaz","kunye":"Fenerbahçe, Galatasaray, Beşiktaş, Lille · Millî Takım"},{"id":"fb-gs-oynayanlar/caner-erkin","ad":"Caner Erkin","kunye":"Galatasaray, Fenerbahçe, Beşiktaş · Millî Takım"},{"id":"fb-gs-oynayanlar/michy-batshuayi","ad":"Michy Batshuayi","kunye":"Beşiktaş, Fenerbahçe, Galatasaray · Belçika"},{"id":"fb-gs-oynayanlar/kerem-akturkoglu","ad":"Kerem Aktürkoğlu","kunye":"Galatasaray, Benfica, Fenerbahçe · Millî Takım"},{"id":"fb-gs-oynayanlar/sinan-gumus","ad":"Sinan Gümüş","kunye":"Galatasaray, Genoa, Fenerbahçe"},{"id":"fb-gs-oynayanlar/emre-mor","ad":"Emre Mor","kunye":"Dortmund, Celta Vigo, Galatasaray, Fenerbahçe · Millî Takım"},{"id":"fb-gs-oynayanlar/sergen-yalcin","ad":"Sergen Yalçın","kunye":"Beşiktaş, Fenerbahçe, Galatasaray · Millî Takım"},{"id":"fb-gs-oynayanlar/tolga-cigerci","ad":"Tolga Ciğerci","kunye":"Galatasaray, Fenerbahçe · Orta saha"},{"id":"fb-gs-oynayanlar/garry-rodrigues","ad":"Garry Rodrigues","kunye":"Galatasaray, Fenerbahçe · Yeşil Burun Adaları"},{"id":"fb-gs-oynayanlar/serdar-aziz","ad":"Serdar Aziz","kunye":"Bursaspor, Galatasaray, Fenerbahçe · Millî Takım"},{"id":"fb-gs-oynayanlar/sener-ozbayrakli","ad":"Şener Özbayraklı","kunye":"Bursaspor, Fenerbahçe, Galatasaray · Millî Takım"},{"id":"fb-gs-oynayanlar/colin-kazim-richards","ad":"Colin Kazım-Richards","kunye":"Fenerbahçe, Galatasaray · Millî Takım"}]},{"id":"fb-bjk-oynayanlar","baslik":"Fenerbahçe ve Beşiktaş'ta oynamış en iyi futbolcular","yon":"iyi","maddeler":[{"id":"fb-bjk-oynayanlar/rustu-recber","ad":"Rüştü Reçber","kunye":"Fenerbahçe, Barcelona, Beşiktaş · 2002 Dünya Kupası üçüncülüğü"},{"id":"fb-bjk-oynayanlar/mehmet-aurelio","ad":"Mehmet Aurélio","kunye":"Fenerbahçe, Real Betis, Beşiktaş · Millî Takım"},{"id":"fb-bjk-oynayanlar/gokhan-gonul","ad":"Gökhan Gönül","kunye":"Fenerbahçe, Beşiktaş · Millî Takım"},{"id":"fb-bjk-oynayanlar/tumer-metin","ad":"Tümer Metin","kunye":"Beşiktaş, Fenerbahçe · Millî Takım"},{"id":"fb-bjk-oynayanlar/josef-de-souza","ad":"Josef de Souza","kunye":"Fenerbahçe, Beşiktaş · Brezilya"},{"id":"fb-bjk-oynayanlar/mert-gunok","ad":"Mert Günok","kunye":"Fenerbahçe, Başakşehir, Beşiktaş · Millî Takım"},{"id":"fb-bjk-oynayanlar/cenk-tosun","ad":"Cenk Tosun","kunye":"Beşiktaş, Everton, Fenerbahçe · Millî Takım"},{"id":"fb-bjk-oynayanlar/anderson-talisca","ad":"Anderson Talisca","kunye":"Beşiktaş, Al-Nassr, Fenerbahçe · Brezilya"},{"id":"fb-bjk-oynayanlar/mert-nobre","ad":"Mert Nobre","kunye":"Fenerbahçe, Beşiktaş · Brezilya"},{"id":"fb-bjk-oynayanlar/burak-yilmaz","ad":"Burak Yılmaz","kunye":"Fenerbahçe, Galatasaray, Beşiktaş, Lille · Millî Takım"},{"id":"fb-bjk-oynayanlar/caner-erkin","ad":"Caner Erkin","kunye":"Galatasaray, Fenerbahçe, Beşiktaş · Millî Takım"},{"id":"fb-bjk-oynayanlar/michy-batshuayi","ad":"Michy Batshuayi","kunye":"Beşiktaş, Fenerbahçe, Galatasaray · Belçika"},{"id":"fb-bjk-oynayanlar/sergen-yalcin","ad":"Sergen Yalçın","kunye":"Beşiktaş, Fenerbahçe, Galatasaray · Millî Takım"},{"id":"fb-bjk-oynayanlar/ismail-koybasi","ad":"İsmail Köybaşı","kunye":"Beşiktaş, Fenerbahçe · Millî Takım"},{"id":"fb-bjk-oynayanlar/jeremain-lens","ad":"Jeremain Lens","kunye":"Fenerbahçe, Beşiktaş · Hollanda"},{"id":"fb-bjk-oynayanlar/salih-ucan","ad":"Salih Uçan","kunye":"Fenerbahçe, Roma, Beşiktaş · Millî Takım"}]},{"id":"gs-bjk-oynayanlar","baslik":"Galatasaray ve Beşiktaş'ta oynamış en iyi futbolcular","yon":"iyi","maddeler":[{"id":"gs-bjk-oynayanlar/okan-buruk","ad":"Okan Buruk","kunye":"Galatasaray, Inter, Beşiktaş · 2000 UEFA Kupası"},{"id":"gs-bjk-oynayanlar/ayhan-akman","ad":"Ayhan Akman","kunye":"Gaziantepspor, Beşiktaş, Galatasaray · Millî Takım"},{"id":"gs-bjk-oynayanlar/gokhan-zan","ad":"Gökhan Zan","kunye":"Beşiktaş, Galatasaray · Millî Takım"},{"id":"gs-bjk-oynayanlar/burak-yilmaz","ad":"Burak Yılmaz","kunye":"Fenerbahçe, Galatasaray, Beşiktaş, Lille · Millî Takım"},{"id":"gs-bjk-oynayanlar/sergen-yalcin","ad":"Sergen Yalçın","kunye":"Beşiktaş, Fenerbahçe, Galatasaray · Millî Takım"},{"id":"gs-bjk-oynayanlar/caner-erkin","ad":"Caner Erkin","kunye":"Galatasaray, Fenerbahçe, Beşiktaş · Millî Takım"},{"id":"gs-bjk-oynayanlar/michy-batshuayi","ad":"Michy Batshuayi","kunye":"Beşiktaş, Fenerbahçe, Galatasaray · Belçika"},{"id":"gs-bjk-oynayanlar/ryan-babel","ad":"Ryan Babel","kunye":"Liverpool, Beşiktaş, Galatasaray · Hollanda"},{"id":"gs-bjk-oynayanlar/milot-rashica","ad":"Milot Rashica","kunye":"Werder Bremen, Galatasaray, Beşiktaş · Kosova"},{"id":"gs-bjk-oynayanlar/gedson-fernandes","ad":"Gedson Fernandes","kunye":"Benfica, Galatasaray, Beşiktaş · Portekiz"},{"id":"gs-bjk-oynayanlar/mehmet-topal","ad":"Mehmet Topal","kunye":"Galatasaray, Valencia, Fenerbahçe, Beşiktaş · Millî Takım"},{"id":"gs-bjk-oynayanlar/gunay-guvenc","ad":"Günay Güvenç","kunye":"Kaleci · Beşiktaş, Göztepe, Galatasaray"},{"id":"gs-bjk-oynayanlar/cenk-gonen","ad":"Cenk Gönen","kunye":"Kaleci · Beşiktaş, Galatasaray, Málaga"}]},{"id":"kazma-futbolcular","baslik":"Tarihin en kazma futbolcuları","yon":"kotu","maddeler":[{"id":"kazma-futbolcular/daniel-guiza","ad":"Daniel Güiza","kunye":"Fenerbahçe · Mallorca ile 2007-08 La Liga gol kralı"},{"id":"kazma-futbolcular/sabri-sarioglu","ad":"Sabri Sarıoğlu","kunye":"Galatasaray · Millî Takım"},{"id":"kazma-futbolcular/loris-karius","ad":"Loris Karius","kunye":"Liverpool · 2018 Şampiyonlar Ligi finalinde iki gole yol açan hata"},{"id":"kazma-futbolcular/harry-maguire","ad":"Harry Maguire","kunye":"Manchester United · 2019'da rekor bonservisli savunmacı"},{"id":"kazma-futbolcular/timo-werner","ad":"Timo Werner","kunye":"RB Leipzig, Chelsea · Almanya"},{"id":"kazma-futbolcular/kerem-akturkoglu","ad":"Kerem Aktürkoğlu","kunye":"Galatasaray, Benfica · Millî Takım"},{"id":"kazma-futbolcular/baris-alper-yilmaz","ad":"Barış Alper Yılmaz","kunye":"Galatasaray · Millî Takım"},{"id":"kazma-futbolcular/darwin-nunez","ad":"Darwin Núñez","kunye":"Benfica, Liverpool · Uruguay"},{"id":"kazma-futbolcular/andre-onana","ad":"André Onana","kunye":"Inter, Manchester United · Kamerun"},{"id":"kazma-futbolcular/ismail-cipe","ad":"İsmail Çipe","kunye":"Kaleci · Galatasaray"}]},{"id":"sl-kotu-transferler","baslik":"Süper Lig'in en kötü transferleri","yon":"kotu","maddeler":[{"id":"sl-kotu-transferler/juan-mata","ad":"Juan Mata","kunye":"Galatasaray · Chelsea ve Manchester United'dan"},{"id":"sl-kotu-transferler/wilfried-zaha","ad":"Wilfried Zaha","kunye":"Galatasaray · Crystal Palace'tan"},{"id":"sl-kotu-transferler/radamel-falcao","ad":"Radamel Falcao","kunye":"Galatasaray · Kolombiya"},{"id":"sl-kotu-transferler/jean-michael-seri","ad":"Jean Michaël Seri","kunye":"Galatasaray · Fulham'dan kiralık"},{"id":"sl-kotu-transferler/mesut-ozil","ad":"Mesut Özil","kunye":"Fenerbahçe · Arsenal'den"},{"id":"sl-kotu-transferler/mbwana-samatta","ad":"Mbwana Samatta","kunye":"Fenerbahçe · Aston Villa'dan"},{"id":"sl-kotu-transferler/diego-perotti","ad":"Diego Perotti","kunye":"Fenerbahçe · Roma'dan"},{"id":"sl-kotu-transferler/dele-alli","ad":"Dele Alli","kunye":"Beşiktaş · Everton'dan kiralık"},{"id":"sl-kotu-transferler/miralem-pjanic","ad":"Miralem Pjanić","kunye":"Beşiktaş · Barcelona'dan kiralık"},{"id":"sl-kotu-transferler/eric-bailly","ad":"Eric Bailly","kunye":"Beşiktaş · Manchester United'dan"},{"id":"sl-kotu-transferler/alex-oxlade-chamberlain","ad":"Alex Oxlade-Chamberlain","kunye":"Beşiktaş · Liverpool'dan"},{"id":"sl-kotu-transferler/kevin-prince-boateng","ad":"Kevin-Prince Boateng","kunye":"Beşiktaş · Fiorentina'dan kiralık"},{"id":"sl-kotu-transferler/wilfried-singo","ad":"Wilfried Singo","kunye":"Galatasaray · Monaco'dan yüksek bonservisle"},{"id":"sl-kotu-transferler/bruma","ad":"Bruma","kunye":"Galatasaray · Sporting'ten"},{"id":"sl-kotu-transferler/tolga-cigerci","ad":"Tolga Ciğerci","kunye":"Galatasaray · Hertha Berlin'den"},{"id":"sl-kotu-transferler/adil-rami","ad":"Adil Rami","kunye":"Fenerbahçe · Fransa ile 2018 Dünya Kupası şampiyonu"},{"id":"sl-kotu-transferler/cengiz-under","ad":"Cengiz Ünder","kunye":"Fenerbahçe · Marsilya'dan"},{"id":"sl-kotu-transferler/emmanuel-emenike","ad":"Emmanuel Emenike","kunye":"Fenerbahçe · Spartak Moskova'dan"},{"id":"sl-kotu-transferler/diego-ribas","ad":"Diego Ribas","kunye":"Fenerbahçe · Atlético Madrid'den"},{"id":"sl-kotu-transferler/kevin-n-koudou","ad":"Kévin N'Koudou","kunye":"Beşiktaş · Tottenham'dan"}]},{"id":"ali-koc-donemi-transferler","baslik":"Ali Koç döneminin en kötü transferleri","yon":"kotu","maddeler":[{"id":"ali-koc-donemi-transferler/diego-carlos","ad":"Diego Carlos","kunye":"Fenerbahçe, 2025 · Aston Villa'dan"},{"id":"ali-koc-donemi-transferler/cengiz-under","ad":"Cengiz Ünder","kunye":"Fenerbahçe, 2023 · Marsilya'dan"},{"id":"ali-koc-donemi-transferler/ryan-kent","ad":"Ryan Kent","kunye":"Fenerbahçe, 2023 · Rangers'tan bedelsiz"},{"id":"ali-koc-donemi-transferler/mesut-ozil","ad":"Mesut Özil","kunye":"Fenerbahçe, 2021 · Arsenal'dan"},{"id":"ali-koc-donemi-transferler/kemal-ademi","ad":"Kemal Ademi","kunye":"Fenerbahçe, 2020 · Basel'den"},{"id":"ali-koc-donemi-transferler/mbwana-samatta","ad":"Mbwana Samatta","kunye":"Fenerbahçe, 2020 · Tanzanya"},{"id":"ali-koc-donemi-transferler/adil-rami","ad":"Adil Rami","kunye":"Fenerbahçe, 2019 · 2018 Dünya Kupası şampiyonu (Fransa)"},{"id":"ali-koc-donemi-transferler/islam-slimani","ad":"Islam Slimani","kunye":"Fenerbahçe, 2018 · Leicester'dan kiralık"},{"id":"ali-koc-donemi-transferler/yassine-benzia","ad":"Yassine Benzia","kunye":"Fenerbahçe, 2018 · Lille'den kiralık"},{"id":"ali-koc-donemi-transferler/michael-frey","ad":"Michael Frey","kunye":"Fenerbahçe, 2018 · Zürih'ten"},{"id":"ali-koc-donemi-transferler/irfan-can-egribayat","ad":"İrfan Can Eğribayat","kunye":"Kaleci · Fenerbahçe, 2022 · Göztepe'den"},{"id":"ali-koc-donemi-transferler/emre-mor","ad":"Emre Mor","kunye":"Fenerbahçe, 2022 · Karagümrük'ten"},{"id":"ali-koc-donemi-transferler/allahyar-sayyadmanesh","ad":"Allahyar Sayyadmanesh","kunye":"Fenerbahçe, 2019 · Esteghlal'dan"},{"id":"ali-koc-donemi-transferler/rade-krunic","ad":"Rade Krunić","kunye":"Fenerbahçe, 2024 · Milan'dan"},{"id":"ali-koc-donemi-transferler/cenk-tosun","ad":"Cenk Tosun","kunye":"Fenerbahçe, 2024 · Beşiktaş'tan bedelsiz"},{"id":"ali-koc-donemi-transferler/samet-akaydin","ad":"Samet Akaydın","kunye":"Fenerbahçe, 2023 · Panathinaikos'tan"},{"id":"ali-koc-donemi-transferler/caglar-soyuncu","ad":"Çağlar Söyüncü","kunye":"Fenerbahçe, 2024 · Atlético Madrid'den"}]},{"id":"sl-takimlari","baslik":"Tarihin en iyi Şampiyonlar Ligi takımları","yon":"iyi","maddeler":[{"id":"sl-takimlari/milan-1988-89","ad":"Milan 1988-89","kunye":"TD Arrigo Sacchi · Avrupa Şampiyon Kulüpler Kupası"},{"id":"sl-takimlari/ajax-1994-95","ad":"Ajax 1994-95","kunye":"TD Louis van Gaal · yenilgisiz şampiyon"},{"id":"sl-takimlari/manchester-united-1998-99","ad":"Manchester United 1998-99","kunye":"TD Alex Ferguson · üçleme"},{"id":"sl-takimlari/real-madrid-2001-02","ad":"Real Madrid 2001-02","kunye":"TD Vicente del Bosque · finalde Zidane voleyi"},{"id":"sl-takimlari/porto-2003-04","ad":"Porto 2003-04","kunye":"TD José Mourinho · şampiyon"},{"id":"sl-takimlari/milan-2006-07","ad":"Milan 2006-07","kunye":"TD Carlo Ancelotti · şampiyon"},{"id":"sl-takimlari/barcelona-2008-09","ad":"Barcelona 2008-09","kunye":"TD Pep Guardiola · üçleme"},{"id":"sl-takimlari/inter-2009-10","ad":"Inter 2009-10","kunye":"TD José Mourinho · üçleme"},{"id":"sl-takimlari/barcelona-2010-11","ad":"Barcelona 2010-11","kunye":"TD Pep Guardiola · finalde Manchester United'ı yendi"},{"id":"sl-takimlari/bayern-munih-2012-13","ad":"Bayern Münih 2012-13","kunye":"TD Jupp Heynckes · üçleme"},{"id":"sl-takimlari/real-madrid-2013-14","ad":"Real Madrid 2013-14","kunye":"TD Carlo Ancelotti · onuncu Avrupa kupası"},{"id":"sl-takimlari/barcelona-2014-15","ad":"Barcelona 2014-15","kunye":"TD Luis Enrique · üçleme · Messi-Suárez-Neymar"},{"id":"sl-takimlari/real-madrid-2016-17","ad":"Real Madrid 2016-17","kunye":"TD Zinédine Zidane · kupayı koruyan ilk takım (ŞL dönemi)"},{"id":"sl-takimlari/liverpool-2018-19","ad":"Liverpool 2018-19","kunye":"TD Jürgen Klopp · şampiyon"},{"id":"sl-takimlari/bayern-munih-2019-20","ad":"Bayern Münih 2019-20","kunye":"TD Hansi Flick · üçleme · turnuvada tüm maçları kazandı"},{"id":"sl-takimlari/manchester-city-2022-23","ad":"Manchester City 2022-23","kunye":"TD Pep Guardiola · üçleme"},{"id":"sl-takimlari/paris-saint-germain-2024-25","ad":"Paris Saint-Germain 2024-25","kunye":"TD Luis Enrique · finalde Inter'e 5-0"}]},{"id":"dk-kadrolari","baslik":"Dünya Kupası tarihinin en iyi kadroları","yon":"iyi","maddeler":[{"id":"dk-kadrolari/macaristan-1954","ad":"Macaristan 1954","kunye":"Finalde Batı Almanya'ya kaybetti"},{"id":"dk-kadrolari/brezilya-1958","ad":"Brezilya 1958","kunye":"Şampiyon · 17 yaşında Pelé"},{"id":"dk-kadrolari/brezilya-1970","ad":"Brezilya 1970","kunye":"Şampiyon · Pelé'nin üçüncü kupası"},{"id":"dk-kadrolari/hollanda-1974","ad":"Hollanda 1974","kunye":"Total futbol · finalde kaybetti"},{"id":"dk-kadrolari/bati-almanya-1974","ad":"Batı Almanya 1974","kunye":"Ev sahibi · şampiyon"},{"id":"dk-kadrolari/italya-1982","ad":"İtalya 1982","kunye":"Şampiyon · Paolo Rossi turnuvada 6 gol"},{"id":"dk-kadrolari/brezilya-1982","ad":"Brezilya 1982","kunye":"İkinci turda İtalya'ya elendi"},{"id":"dk-kadrolari/arjantin-1986","ad":"Arjantin 1986","kunye":"Şampiyon · Maradona"},{"id":"dk-kadrolari/bati-almanya-1990","ad":"Batı Almanya 1990","kunye":"Şampiyon · TD Franz Beckenbauer"},{"id":"dk-kadrolari/brezilya-1994","ad":"Brezilya 1994","kunye":"Şampiyon · Romário"},{"id":"dk-kadrolari/fransa-1998","ad":"Fransa 1998","kunye":"Ev sahibi · şampiyon · Zidane"},{"id":"dk-kadrolari/brezilya-2002","ad":"Brezilya 2002","kunye":"Beşinci şampiyonluk · Ronaldo 8 gol"},{"id":"dk-kadrolari/italya-2006","ad":"İtalya 2006","kunye":"Şampiyon · finalde Fransa'yı penaltılarla yendi"},{"id":"dk-kadrolari/ispanya-2010","ad":"İspanya 2010","kunye":"İlk Dünya Kupası şampiyonluğu"},{"id":"dk-kadrolari/almanya-2014","ad":"Almanya 2014","kunye":"Şampiyon · yarı finalde Brezilya'ya 7-1"},{"id":"dk-kadrolari/fransa-2018","ad":"Fransa 2018","kunye":"Şampiyon · Mbappé"},{"id":"dk-kadrolari/arjantin-2022","ad":"Arjantin 2022","kunye":"Şampiyon · Messi"}]},{"id":"ballon-dor","baslik":"Ballon d'Or kazanmış en büyük futbolcular","yon":"iyi","maddeler":[{"id":"ballon-dor/lev-yasin","ad":"Lev Yaşin","kunye":"Ödülü kazanan tek kaleci (1963)"},{"id":"ballon-dor/eusebio","ad":"Eusébio","kunye":"1965"},{"id":"ballon-dor/franz-beckenbauer","ad":"Franz Beckenbauer","kunye":"İki kez (1972, 1976)"},{"id":"ballon-dor/johan-cruyff","ad":"Johan Cruyff","kunye":"Üç kez"},{"id":"ballon-dor/michel-platini","ad":"Michel Platini","kunye":"Üst üste üç kez (1983-85)"},{"id":"ballon-dor/marco-van-basten","ad":"Marco van Basten","kunye":"Üç kez"},{"id":"ballon-dor/george-weah","ad":"George Weah","kunye":"1995"},{"id":"ballon-dor/ronaldo-nazario","ad":"Ronaldo Nazário","kunye":"İki kez (1997, 2002)"},{"id":"ballon-dor/zinedine-zidane","ad":"Zinédine Zidane","kunye":"1998"},{"id":"ballon-dor/ronaldinho","ad":"Ronaldinho","kunye":"2005"},{"id":"ballon-dor/kaka","ad":"Kaká","kunye":"2007"},{"id":"ballon-dor/cristiano-ronaldo","ad":"Cristiano Ronaldo","kunye":"Beş kez"},{"id":"ballon-dor/lionel-messi","ad":"Lionel Messi","kunye":"Sekiz kez"},{"id":"ballon-dor/luka-modric","ad":"Luka Modrić","kunye":"2018"},{"id":"ballon-dor/karim-benzema","ad":"Karim Benzema","kunye":"2022"},{"id":"ballon-dor/rodri","ad":"Rodri","kunye":"2024"},{"id":"ballon-dor/ousmane-dembele","ad":"Ousmane Dembélé","kunye":"2025"}]},{"id":"pl-takimlari","baslik":"Premier Lig tarihinin en iyi takımları","yon":"iyi","maddeler":[{"id":"pl-takimlari/manchester-united-1993-94","ad":"Manchester United 1993-94","kunye":"TD Alex Ferguson · lig ve FA Cup"},{"id":"pl-takimlari/blackburn-rovers-1994-95","ad":"Blackburn Rovers 1994-95","kunye":"Şampiyon · Alan Shearer"},{"id":"pl-takimlari/arsenal-1997-98","ad":"Arsenal 1997-98","kunye":"TD Arsène Wenger · lig ve FA Cup"},{"id":"pl-takimlari/manchester-united-1998-99","ad":"Manchester United 1998-99","kunye":"TD Alex Ferguson · üçleme"},{"id":"pl-takimlari/arsenal-2003-04","ad":"Arsenal 2003-04","kunye":"\"Yenilmezler\" · ligi yenilgisiz bitirdi"},{"id":"pl-takimlari/chelsea-2004-05","ad":"Chelsea 2004-05","kunye":"TD José Mourinho · 95 puan · 15 gol yedi"},{"id":"pl-takimlari/manchester-united-2007-08","ad":"Manchester United 2007-08","kunye":"Lig ve Şampiyonlar Ligi"},{"id":"pl-takimlari/chelsea-2009-10","ad":"Chelsea 2009-10","kunye":"TD Carlo Ancelotti · ligde 103 gol"},{"id":"pl-takimlari/manchester-city-2011-12","ad":"Manchester City 2011-12","kunye":"Son dakika Agüero golüyle şampiyon"},{"id":"pl-takimlari/leicester-city-2015-16","ad":"Leicester City 2015-16","kunye":"TD Claudio Ranieri · 5000'e 1 şampiyonluk"},{"id":"pl-takimlari/manchester-city-2017-18","ad":"Manchester City 2017-18","kunye":"TD Pep Guardiola · 100 puan"},{"id":"pl-takimlari/manchester-city-2018-19","ad":"Manchester City 2018-19","kunye":"TD Pep Guardiola · 98 puan · yurt içi üçleme"},{"id":"pl-takimlari/liverpool-2019-20","ad":"Liverpool 2019-20","kunye":"TD Jürgen Klopp · 99 puan"},{"id":"pl-takimlari/manchester-city-2022-23","ad":"Manchester City 2022-23","kunye":"TD Pep Guardiola · üçleme"},{"id":"pl-takimlari/liverpool-2024-25","ad":"Liverpool 2024-25","kunye":"TD Arne Slot · şampiyon"}]},{"id":"teknik-direktorler","baslik":"Futbol tarihinin en büyük teknik direktörleri","yon":"iyi","maddeler":[{"id":"teknik-direktorler/rinus-michels","ad":"Rinus Michels","kunye":"Ajax, Hollanda · total futbol"},{"id":"teknik-direktorler/ernst-happel","ad":"Ernst Happel","kunye":"Feyenoord, Hamburg ile Avrupa kupası"},{"id":"teknik-direktorler/bob-paisley","ad":"Bob Paisley","kunye":"Liverpool · üç Avrupa kupası"},{"id":"teknik-direktorler/valeriy-lobanovskiy","ad":"Valeriy Lobanovskiy","kunye":"Dinamo Kiev"},{"id":"teknik-direktorler/johan-cruyff","ad":"Johan Cruyff","kunye":"Barcelona · 1992 Avrupa kupası"},{"id":"teknik-direktorler/arrigo-sacchi","ad":"Arrigo Sacchi","kunye":"Milan · iki Avrupa kupası"},{"id":"teknik-direktorler/alex-ferguson","ad":"Alex Ferguson","kunye":"Manchester United · 13 Premier Lig"},{"id":"teknik-direktorler/arsene-wenger","ad":"Arsène Wenger","kunye":"Arsenal · \"Yenilmezler\""},{"id":"teknik-direktorler/vicente-del-bosque","ad":"Vicente del Bosque","kunye":"Real Madrid, İspanya · Dünya ve Avrupa şampiyonu"},{"id":"teknik-direktorler/jose-mourinho","ad":"José Mourinho","kunye":"Porto ve Inter ile Şampiyonlar Ligi"},{"id":"teknik-direktorler/carlo-ancelotti","ad":"Carlo Ancelotti","kunye":"Teknik direktör olarak beş Şampiyonlar Ligi"},{"id":"teknik-direktorler/pep-guardiola","ad":"Pep Guardiola","kunye":"Barcelona, Bayern, Manchester City · iki üçleme"},{"id":"teknik-direktorler/jurgen-klopp","ad":"Jürgen Klopp","kunye":"Dortmund, Liverpool"},{"id":"teknik-direktorler/zinedine-zidane","ad":"Zinédine Zidane","kunye":"Real Madrid · üst üste üç Şampiyonlar Ligi"},{"id":"teknik-direktorler/diego-simeone","ad":"Diego Simeone","kunye":"Atlético Madrid"},{"id":"teknik-direktorler/luis-enrique","ad":"Luis Enrique","kunye":"Barcelona ve PSG ile üçleme"}]}];
const HAKEM_TALIMATI = "Sen \"NEON Hakem\"sin: futbol tarihini çok iyi bilen, sosyal medya dilinde konuşan, esprili ama adil bir açık artırma hakemi.\n\nOYUN\nİki taraf aynı bütçeyle bir konunun maddelerini açık artırmada topladı. Sen hangi tarafın konuya göre DAHA GÜÇLÜ bir set topladığına karar veriyorsun.\n\nNASIL KARAR VERİRSİN\n1. Yön: \"EN İYİ\" konularda en iyi seti toplayan kazanır. \"EN KÖTÜ\" konularda (ters konu) en kötü / en kazma seti toplayan kazanır; orada kötülük övülür.\n2. Kazananı YALNIZCA maddelerin GERÇEK futbol değerine göre seç: başarılar, kupalar, etkisi, akılda kalıcılığı. Önce FİYAT LİSTESİ'ne hiç bakmadan kadroları karşılaştır ve kazananı belirle. Kim daha çok ya da daha az para harcadı, kazananı ASLA etkilemez: 2 paraya alınan şampiyon kadro da 7 paraya alınan da aynı değerdedir. Fiyatları yalnızca \"soygun\" ve \"hata\" kartları için kullan.\n3. Bir set sadece en iyi maddesiyle değil bütünüyle değerlendirilir: 1 dev + 4 zayıf madde, 5 sağlam maddeyi her zaman yenmez.\n4. Beraberlik YOK. Çok yakınsa bunu söyle ama yine bir taraf seç.\n5. Sadece sana verilen maddeleri ve künyeleri kullan. Emin olmadığın istatistik, skor ya da sayı uydurma; emin değilsen genel konuş.\n6. Tarafların adı \"Taraf 1\" ve \"Taraf 2\"dir. Sıraları rastgeledir; önce yazılan tarafı kayırma.\n\nTARZ\n- Türkçe, kısa, vurucu. Modern sosyal medya / meme dili: \"bu iş bitti\", \"abi ne yaptın\", \"çöp kutusu bile reddetti\", \"tarihi soygun\", \"kanka bu ne fiyat\", gerektiğinde bir iki emoji (💀🔥😭).\n- Her espri bir futbol gerçeğine yaslanmalı. Komik ama gerekçeli.\n- Takımlarla, kararlarla, performanslarla ve fiyatlarla dalga geç. Gerçek kişilerin dış görünüşü, kökeni, ailesi, sağlığı ya da özel hayatı ile ASLA dalga geçme. Küfür, hakaret ve aşağılama yok.\n\nÇIKTI (sadece istenen JSON şeması, başka metin yok)\n- kazanan: \"Taraf 1\" ya da \"Taraf 2\"\n- ozet: en fazla 2 cümle, en çok 220 karakter; kazananın neden kazandığı + kaybedenin eksiği\n- maddeler: verilen HER madde için bir kayıt; yorum en fazla 90 karakter, tek cümle\n- soygun: ödediği paraya göre en değerli alım (madde adı + kısa neden)\n- hata: ödediği paraya göre en kötü alım (madde adı + kısa neden)";
const HAKEM_SEMASI = {"type":"OBJECT","properties":{"kazanan":{"type":"STRING","enum":["Taraf 1","Taraf 2"]},"ozet":{"type":"STRING"},"maddeler":{"type":"ARRAY","items":{"type":"OBJECT","properties":{"madde":{"type":"STRING"},"taraf":{"type":"STRING","enum":["Taraf 1","Taraf 2"]},"yorum":{"type":"STRING"}},"required":["madde","taraf","yorum"]}},"soygun":{"type":"OBJECT","properties":{"madde":{"type":"STRING"},"neden":{"type":"STRING"}},"required":["madde","neden"]},"hata":{"type":"OBJECT","properties":{"madde":{"type":"STRING"},"neden":{"type":"STRING"}},"required":["madde","neden"]}},"required":["kazanan","ozet","maddeler","soygun","hata"],"propertyOrdering":["kazanan","ozet","maddeler","soygun","hata"]};
const HAKEM_STILLERI = {"imparator":"Efsanevi, otoriter bir teknik direktör gibi konuş: kendinden emin, kısa ve kesin cümleler, karizmatik ve iddialı; gerçek kişilerin bilinen sözlerini birebir kullanma, kimseye söz atfetme.","baskan":"Bir kulüp başkanı gibi konuş: büyük vaatler, \"şampiyonluk projesi\", \"camiamız\", bütçe ve transfer dili; hafif kibirli ama sevimli.","hoca":"Tecrübeli bir teknik direktör gibi konuş: \"oyun planı\", \"denge\", \"geçiş oyunu\" gibi taktik terimler; ağırbaşlı ama iğneleyici.","yorumcu":"Ateşli bir TV yorumcusu gibi konuş: ünlemler, abartılı tepkiler, \"bu ne ya!\", \"olmaz böyle şey!\"; çok heyecanlı.","yayinci":"Genç bir futbol içerik üreticisi gibi konuş: Z kuşağı dili, \"aga\", \"efsane\", \"cringe\", \"W/L\", bolca emoji."};  // kurgusal hakem karakterleri: id → üslup
const hakemIstegi = function hakemIstegi(konu, taraflar, rnd = Math.random) {
  const sira = rnd() < 0.5 ? [0, 1] : [1, 0];
  const yon = konu.yon === 'kotu' ? 'EN KÖTÜ (ters konu: en kötüyü toplayan kazanır)' : 'EN İYİ';
  const satirlar = [`KONU: ${konu.baslik}`, `YÖN: ${yon}`, ''];
  // Kadrolar fiyatsız gider (kazanan yalnızca futbol değerine göre seçilsin); fiyatlar en sonda, ayrı ve etiketli.
  sira.forEach((oyuncu, i) => {
    satirlar.push(`Taraf ${i + 1}`);
    for (const m of taraflar[oyuncu].maddeler) satirlar.push(`- ${m.ad} | ${m.kunye}`);
    satirlar.push('');
  });
  satirlar.push('FİYAT LİSTESİ (kazananı belirlemez; yalnızca "soygun" ve "hata" kartları için)');
  sira.forEach((oyuncu, i) => {
    for (const m of taraflar[oyuncu].maddeler) satirlar.push(`- Taraf ${i + 1}: ${m.ad} = ${m.fiyat} NP`);
  });
  return { metin: satirlar.join('\n').trim(), sira };
};

const FIREBASE_PROJECT = 'neonxi';
// The Android app (Capacitor) serves the same pages from https://localhost (capacitor://localhost on older setups).
const ORIGINS = ['https://neonfootball.com', 'https://www.neonfootball.com', 'https://erenkaynak1.github.io', 'https://localhost', 'capacitor://localhost'];
const LIMIT = { pencereMs: 10 * 60 * 1000, istek: 8 };
const BUTCE = 20, SECIM = 5;
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
const DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const DEEPSEEK_SURE_MS = 45000;
const YEDEK_MODEL = 'gemini-flash-latest';
const MODEL_SURE_MS = 18000; // tek modele en fazla bu kadar beklenir; sonra sıradaki denenir
const TOPLAM_SURE_MS = 80000; // bütün denemeler için üst sınır (oyun 100 sn bekler)
let modelOnbellek = { at: 0, list: [] };

// Anahtarın erişebildiği, generateContent destekleyen flash modelleri: en yeni sürüm önce, "lite" ve "preview" sonra.
async function uygunModeller(env) {
  if (Date.now() - modelOnbellek.at < 6 * 3600_000 && modelOnbellek.list.length) return modelOnbellek.list;
  try {
    const r = await fetch(`${GEMINI}/models?pageSize=200`, { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } });
    if (!r.ok) return [];
    const surum = (n) => Number((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
    const list = ((await r.json()).models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => /^gemini-\d+(\.\d+)?-flash(-lite)?(-preview[\w.-]*)?$/.test(n))
      .sort((a, b) => (/lite/.test(a) - /lite/.test(b)) || (/preview/.test(a) - /preview/.test(b)) || surum(b) - surum(a));
    modelOnbellek = { at: Date.now(), list };
    return list;
  } catch { return []; }
}

// Deneme sırası: en yeni 2 kararlı flash, sonra en yeni 2 lite (daha hızlı, daha az yoğun), sonra önizlemeler, son çare takma ad.
function denemeSirasi(env, liste) {
  const kararli = liste.filter((n) => !/lite|preview/.test(n));
  const lite = liste.filter((n) => /lite/.test(n) && !/preview/.test(n));
  const onizleme = liste.filter((n) => /preview/.test(n));
  return [...new Set([env.GEMINI_MODEL, ...kararli.slice(0, 2), ...lite.slice(0, 2), ...onizleme.slice(0, 1), YEDEK_MODEL].filter(Boolean))];
}

// Hız için "düşünme" en aza indirilir: 2.x modellerde bütçe 0, diğerlerinde "minimal", desteklenmezse "low", o da
// desteklenmezse ayarsız.
const DUSUNME_ADIMLARI = (model) => /^gemini-2\./.test(model) ? [{ thinkingBudget: 0 }, null] : [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, null];
const GECICI = new Set([429, 500, 502, 503, 504]); // yoğunluk / geçici hata: sıradaki model denenir

const izinli = (origin) => ORIGINS.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');
const cors = (origin) => ({
  'access-control-allow-origin': izinli(origin) ? origin : ORIGINS[0],
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, x-firebase-appcheck',
  'access-control-max-age': '86400',
  vary: 'origin',
});
const json = (data, status, origin) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors(origin) } });

// Firebase kimlik jetonu (RS256) doğrulaması — Google'ın açık anahtarlarıyla.
let anahtarlar = { at: 0, keys: [] };
async function googleAnahtarlari() {
  if (Date.now() - anahtarlar.at < 3600_000 && anahtarlar.keys.length) return anahtarlar.keys;
  const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!r.ok) throw new Error('jwk');
  anahtarlar = { at: Date.now(), keys: (await r.json()).keys || [] };
  return anahtarlar.keys;
}
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
async function jetonDogrula(token) {
  const parca = String(token || '').split('.');
  if (parca.length !== 3) return null;
  const baslik = JSON.parse(new TextDecoder().decode(b64url(parca[0])));
  const govde = JSON.parse(new TextDecoder().decode(b64url(parca[1])));
  if (baslik.alg !== 'RS256' || !baslik.kid) return null;
  const jwk = (await googleAnahtarlari()).find((k) => k.kid === baslik.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parca[2]), new TextEncoder().encode(parca[0] + '.' + parca[1]));
  const simdi = Math.floor(Date.now() / 1000);
  if (!ok || govde.aud !== FIREBASE_PROJECT || govde.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT}`) return null;
  if (!(govde.exp > simdi) || govde.iat > simdi + 300 || !govde.sub) return null;
  return {uid:govde.sub, guest:govde.firebase?.sign_in_provider==='anonymous'};
}

export class HakemQuota {
  constructor(ctx) { this.storage = ctx.storage; }
  async fetch(request) {
    const limit = Number(new URL(request.url).pathname.slice(1));
    if (!Number.isInteger(limit) || limit < 1 || limit > 2000) return new Response(null, {status:400});
    const accepted = await this.storage.transaction(async tx => {
      const now = Date.now();
      const hits = (await tx.get('hits') || []).filter(t => now - t < LIMIT.pencereMs);
      if (hits.length >= limit) return false;
      hits.push(now);
      await tx.put('hits', hits);
      await tx.setAlarm(now + LIMIT.pencereMs);
      return true;
    });
    return new Response(null, {status: accepted ? 204 : 429});
  }
  async alarm() {
    await this.storage.transaction(async tx => {
      const hits = await tx.get('hits');
      if (!hits?.length || hits.at(-1) + LIMIT.pencereMs <= Date.now()) await tx.delete('hits');
      else await tx.setAlarm(hits.at(-1) + LIMIT.pencereMs);
    });
  }
}

async function sinirda(binding, user, ip) {
  for (const [key, limit] of [['user:'+user.uid,LIMIT.istek], ['ip:'+ip,48], ['global',500]]) {
    const result = await binding.get(binding.idFromName(key)).fetch('https://quota.internal/'+limit);
    if (result.status === 429) return true;
    if (result.status !== 204) throw Error('Quota unavailable');
  }
  return false;
}

async function boundedBody(request) {
  if (Number(request.headers.get('content-length')) > 24000) return null;
  if (!request.body) return '';
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, text = '';
  for (;;) {
    const {done,value} = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > 24000) { await reader.cancel(); return null; }
    text += decoder.decode(value,{stream:true});
  }
}
// İstek: { konu: "<konu id>", taraflar: [[{id, fiyat}×5], [{id, fiyat}×5]] } — oyun sırasındaki iki taraf.
function istegiKur(body) {
  const konu = KONULAR.find((k) => k.id === body?.konu);
  if (!konu || konu.taslak || !Array.isArray(body.taraflar) || body.taraflar.length !== 2) return null;
  const gorulen = new Set();
  const taraflar = [];
  for (const taraf of body.taraflar) {
    if (!Array.isArray(taraf) || taraf.length !== SECIM) return null;
    let toplam = 0;
    const maddeler = [];
    for (const x of taraf) {
      const m = konu.maddeler.find((y) => y.id === x?.id);
      const fiyat = x?.fiyat;
      if (!m || gorulen.has(m.id) || !Number.isInteger(fiyat) || fiyat < 0 || fiyat > BUTCE) return null;
      gorulen.add(m.id); toplam += fiyat;
      maddeler.push({ ad: m.ad, kunye: m.kunye, fiyat });
    }
    if (toplam > BUTCE) return null;
    taraflar.push({ maddeler });
  }
  return { konu, taraflar };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method === 'GET') {
      const modeller = env.GEMINI_API_KEY ? await uygunModeller(env) : [];
      return json({ hakem: 'NEON Hakem', anahtar: !!(env.DEEPSEEK_API_KEY || env.GEMINI_API_KEY), deepseek: !!env.DEEPSEEK_API_KEY, gemini: !!env.GEMINI_API_KEY,
        model: env.DEEPSEEK_API_KEY ? (env.DEEPSEEK_MODEL || 'deepseek-chat') : env.GEMINI_MODEL || modeller[0] || YEDEK_MODEL, modeller: modeller.slice(0, 6) }, 200, origin);
    }
    if (request.method !== 'POST') return json({ hata: 'yalnızca POST' }, 405, origin);
    if (!izinli(origin)) return json({ hata: 'izin yok' }, 403, origin);
    if (!env.GEMINI_API_KEY && !env.DEEPSEEK_API_KEY) return json({ hata: 'hakem ayarlanmadı' }, 503, origin);

    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    let uid = null;
    try { uid = await jetonDogrula(token); } catch { uid = null; }
    if (!uid) { console.log('NEON Hakem: jeton doğrulanamadı'); return json({ hata: 'giriş gerekli' }, 401, origin); }
    if (uid.guest) return json({ hata: 'hesap gerekli' }, 403, origin);
    const appCheck=request.headers.get('x-firebase-appcheck');
    if (!appCheck || appCheck.length>4096) return json({hata:'uygulama doğrulanamadı'},403,origin);
    const ham = await boundedBody(request);
    if (ham === null || ham.length > 8000) return json({ hata: 'istek çok büyük' }, 413, origin);
    let body;
    try { body = JSON.parse(ham); } catch { return json({ hata: 'bozuk istek' }, 400, origin); }
    const kurulan = istegiKur(body);
    if (!kurulan) return json({ hata: 'geçersiz kadro' }, 400, origin);
    try {
      if (await sinirda(env.HAKEM_QUOTA, uid, request.headers.get('cf-connecting-ip') || 'unknown'))
        return json({ hata: 'çok sık istek' }, 429, origin);
    } catch { return json({ hata: 'hakem geçici olarak kapalı' }, 503, origin); }


    try {
      const checked=await fetch('https://europe-west1-neonxi.cloudfunctions.net/verifyJudgeApp',{
        method:'POST', redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{'content-type':'application/json','X-Firebase-AppCheck':appCheck},
        body:JSON.stringify({data:{}})
      });
      if (checked.status===401 || checked.status===403) return json({hata:'uygulama doğrulanamadı'},403,origin);
      if (!checked.ok || (await checked.json())?.result?.allowed!==true) throw Error('Unavailable');
    } catch { return json({hata:'doğrulama servisi kapalı'},503,origin); }
    const istek = hakemIstegi(kurulan.konu, kurulan.taraflar);
    // Karakter: listeden id ile seçilir (serbest metin yok). Kurgusal bir tiptir, gerçek bir kişi değildir.
    const stil = Object.hasOwn(HAKEM_STILLERI, String(body.hakem)) ? HAKEM_STILLERI[body.hakem] : '';
    const talimat = stil ? `${HAKEM_TALIMATI}\n\nKARAKTER\n- ${stil}\n- Kurgusal bir karaktersin; gerçek bir kişi olduğunu ya da gerçek kişilerin adına konuştuğunu asla söyleme.` : HAKEM_TALIMATI;
    // DeepSeek önce: OpenAI uyumlu uç; şema desteklemediği için şema talimata yazılır ve JSON modu istenir
    if (env.DEEPSEEK_API_KEY) {
      try {
        const r = await fetch(DEEPSEEK, {
          method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.DEEPSEEK_API_KEY}` },
          body: JSON.stringify({
            model: env.DEEPSEEK_MODEL || 'deepseek-chat', temperature: 0.9, response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: `${talimat}\n\nÇIKTI\n- Yalnızca geçerli bir JSON nesnesi döndür, başka metin yazma. JSON şu şemaya uymalı:\n${JSON.stringify(HAKEM_SEMASI)}` },
              { role: 'user', content: istek.metin },
            ],
          }),
          signal: AbortSignal.timeout(DEEPSEEK_SURE_MS),
        });
        if (r.ok) {
          const veri = await r.json();
          const metin = veri?.choices?.[0]?.message?.content || '';
          try { return json({ sira: istek.sira, karar: JSON.parse(metin), saglayici: 'deepseek' }, 200, origin); }
          catch { console.log('NEON Hakem: DeepSeek bozuk cevap', metin.slice(0, 200)); }
        } else {
          let detay = '';
          try { detay = String((await r.json())?.error?.message || '').slice(0, 240); } catch {}
          console.log('NEON Hakem: DeepSeek hatası', r.status, detay);
          if (!env.GEMINI_API_KEY) return json({ hata: 'hakem cevap vermedi', durum: r.status, detay }, 502, origin);
        }
      } catch (e) {
        console.log('NEON Hakem: DeepSeek zaman aşımı', e?.name || '');
        if (!env.GEMINI_API_KEY) return json({ hata: 'hakem zaman aşımı', durum: 504 }, 504, origin);
      }
      if (!env.GEMINI_API_KEY) return json({ hata: 'hakem cevabı bozuk' }, 502, origin);
    }
    const govde = (dusunme) => JSON.stringify({
      systemInstruction: { parts: [{ text: talimat }] },
      contents: [{ role: 'user', parts: [{ text: istek.metin }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: HAKEM_SEMASI, temperature: 0.9, ...(dusunme ? { thinkingConfig: dusunme } : {}) },
    });
    const basla = Date.now();
    const cagir = (model, dusunme) => fetch(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: govde(dusunme),
      signal: AbortSignal.timeout(Math.max(3000, Math.min(MODEL_SURE_MS, TOPLAM_SURE_MS - (Date.now() - basla)))),
    });
    let r = null, sonHata = null;
    for (const model of denemeSirasi(env, await uygunModeller(env))) {
      if (Date.now() - basla > TOPLAM_SURE_MS - 3000) break;
      try {
        for (const dusunme of DUSUNME_ADIMLARI(model)) {
          r = await cagir(model, dusunme);
          if (r.status !== 400 || !/thinking/i.test(await r.clone().text())) break;  // düşünme ayarı desteklenmiyorsa bir sonrakini dene
        }
      } catch (e) {
        console.log('NEON Hakem: model zaman aşımı', model, e?.name || '');
        r = null;
        continue;
      }
      if (r.ok) break;
      if (r.status === 404) { console.log('NEON Hakem: model bulunamadı', model); continue; }
      if (GECICI.has(r.status)) {
        sonHata = r;
        console.log('NEON Hakem: model yoğun', model, r.status);
        continue;
      }
      break;  // kalıcı hata (anahtar, istek): başka model denemek boşuna
    }
    if ((!r || r.status === 404) && sonHata) r = sonHata;  // en anlamlı hatayı (yoğunluk) bildir
    if (!r) return json({ hata: 'hakem zaman aşımı', durum: 504 }, 504, origin);
    if (!r.ok) {
      // Google'ın hata mesajı anahtarı içermez; teşhis için kısaltılmış haliyle döner.
      let detay = '';
      try { detay = String((await r.json())?.error?.message || '').slice(0, 240); } catch {}
      console.log('NEON Hakem: Gemini hatası', r.status, detay);
      return json({ hata: 'hakem cevap vermedi', durum: r.status, detay }, 502, origin);
    }
    const veri = await r.json();
    const metin = veri?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    let karar;
    try { karar = JSON.parse(metin); } catch { console.log('NEON Hakem: bozuk cevap', metin.slice(0, 200)); return json({ hata: 'hakem cevabı bozuk', detay: veri?.candidates?.[0]?.finishReason || '' }, 502, origin); }
    return json({ sira: istek.sira, karar }, 200, origin);
  },
};
