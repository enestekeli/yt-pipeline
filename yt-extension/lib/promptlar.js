// Merkezi prompt şablonları. Tüm adımların promptları burada; {yerTutucu}'lar çalışma anında
// doldurulur. Kullanıcı bunları tarayıcı editöründen (promptlar.html) override edebilir;
// override'lar ayarlar.promptlar altında saklanır. Boşsa aşağıdaki VARSAYILAN kullanılır.

import * as state from "./state.js";
import * as format from "./format.js";

// Her şablon: { ad, aciklama, yerTutucular:[...], metin }. Sıra editör sayfasındaki sıradır.
export const VARSAYILAN = {
  konu: {
    ad: "Konu bulma (15 fikir · 3 kategori)",
    sira: "1",
    nezaman: "En başta çalışır. Konu kutusu boşsa Claude projeyi/kanalı analiz edip 15 fikir üretir (5 benzer + 5 farklı + 5 viral) → operatör birini seçer.",
    aciklama: "Kanalı analiz edip 15 video fikri önerir: 5 kanala benzer, 5 sınırın biraz dışında, 5 viral/FOMO. {yasak} = zaten yapılmış videoların 'tekrarlama' listesi (otomatik eklenir). {kanalStilBloku} = kanal niş/stil açıklaması (ayarlardan gelir, boşsa hiçbir şey eklenmez).",
    yerTutucular: ["{yasak}", "{kanalStilBloku}"],
    metin:
`{kanalStilBloku}Merhaba! YouTube kanalım için video içerikleri hazırlıyorum. youtube videosu metni yazacaksın. Bu projedeki tüm video başlık ve metinlerimi detaylı şekilde analiz et. Baştan sona çok detaylı analiz et. zamanımız bol. Şunlara dikkat et: - Hangi konuları işliyorum - Hedef kitlem kimler olabilir - Ton ve üslubum nasıl - Hikaye anlatım tarzım ne - İçeriklerimde öne çıkan temalar neler

Bu analizden sonra TOPLAM 15 video fikri öner — üç ayrı kategoride, her kategoride TAM OLARAK 5 tane:

KATEGORI 1 — BENZER (5 fikir): Mevcut tarzıma ve konularıma birebir uygun, kanalın bilinen çizgisinde. Güvenli oyun.
KATEGORI 2 — FARKLI (5 fikir): Kanalın çizgisinin biraz DIŞINA çıkan, ama hedef kitlemi kaybetmeyecek komşu konular. Kanalı büyütecek yeni açılar.
KATEGORI 3 — VIRAL (5 fikir): Viral potansiyeli çok yüksek. FOMO (kaçırma korkusu) ve curiosity gap (merak boşluğu) yaratan, tıklanmadan durulamayacak fikirler. Başlık okunduğunda cevabı öğrenmeden geçilemesin. Yine de clickbait tuzağına düşme: içerik başlığın vaadini karşılayabilmeli.

Her öneri için: - Video başlığı - Kısa açıklama (ne anlatacağım) - Neden bu konunun kanalıma uyduğunu açıkla. Hazır mısın?{yasak}

Ek olarak, önerdiğin 15 fikri EN SONDA tam olarak şu biçimde de tekrarla (arayüzde seçim yapabilmem için, her fikir için ayrı blok, 15 kez):
###FIKIR###
KATEGORI: (yalnızca şu üç kelimeden biri: BENZER / FARKLI / VIRAL)
BASLIK: (video başlığı — kanal dili olan {dil})
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
NEDEN: (neden kanala uyduğu — TÜRKÇE)
###BITIS###`
  },

  konuTest: {
    ad: "Konu önerisi — TEST (tek fikir)",
    sira: "1t",
    nezaman: "Yalnızca TEST işlerinde çalışır. Yayın işlerinde 15 fikirlik normal 'konu' promptu kullanılır.",
    aciklama: "Deneme videosu için tek fikir. Normal konu promptu projeyi baştan sona analiz ettirip 15 fikir + 3 kategori istiyor; deneme turunda bunun tamamı boşa gidiyor. Yasak listesi de gönderilmiyor: aynı konunun ikinci kez çıkması testte zarar değil.",
    yerTutucular: ["{kanalStilBloku}"],
    metin:
`{kanalStilBloku}Bu kanal için TEK bir video fikri ver. Bu bir DENEME videosu, yayınlanmayacak — uzun analiz yazma, doğrudan fikri ver.

Fikir kanalın çizgisinde olsun ve ÇİZİLEBİLİR somut bir çapası olsun — belirli bir olay, nesne, yer ya da tek bir kelime. Genel/soyut tema seçme: çizilecek bir şeyi olmayan konu görsel üretimini zayıflatıyor.

Metin {dil} olacak.

Yalnızca şu biçimde yaz, başka hiçbir şey yazma:
###FIKIR###
BASLIK: (video başlığı)
ACIKLAMA: (tek cümle — ne anlatılacak)
NEDEN: (tek cümle — neden kanala uyuyor)
KATEGORI: BENZER
###BITIS###`
  },

  konuYenile: {
    ad: "Farklı fikirler (yenile)",
    sira: "1↻",
    nezaman: "Opsiyonel. Operatör 15 fikri beğenmeyip '↻ Farklı fikirler'e basınca çalışır; öncekilerden farklı 15 fikir üretir.",
    aciklama: "'↻ Farklı fikirler'e basınca çalışır. {liste} = şimdiye dek gösterilen + mevcut kanal videoları (dışlanır).",
    yerTutucular: ["{liste}"],
    metin:
`Bu önerdiğin fikirleri beğenmedim. Şimdi bana TAMAMEN FARKLI 15 yeni video fikri öner. Aşağıdaki başlıklarla aynı ya da onlara benzer OLMASIN, yeni açılar bul:
{liste}

Yine aynı üç kategoride, her kategoride TAM OLARAK 5 tane:
KATEGORI 1 — BENZER (5): kanalın bilinen çizgisinde.
KATEGORI 2 — FARKLI (5): çizginin biraz dışında, komşu konular.
KATEGORI 3 — VIRAL (5): FOMO ve curiosity gap yaratan, yüksek tıklanma potansiyelli.

Her fikir için Video başlığı, Kısa açıklama ve neden kanalıma uyduğu. Ayrıca 15 fikri EN SONDA yine şu biçimde blok blok tekrarla:
###FIKIR###
KATEGORI: (yalnızca şu üç kelimeden biri: BENZER / FARKLI / VIRAL)
BASLIK: (video başlığı — kanal dili olan {dil})
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
NEDEN: (neden kanala uyduğu — TÜRKÇE)
###BITIS###`
  },

  senaryo: {
    ad: "Senaryo yazımı",
    sira: "2",
    nezaman: "Konu seçildikten sonra çalışır; Claude seçiliyse aynı sohbette devam eder. Seslendirilecek tam metni üretir.",
    aciklama: "Seçilen konu için tam metin (müşterinin birebir promptu). {konuBasi} = seçilen başlık+açıklama. {dil}, {kelimeMin}, {personaBloku} ve {kanalStilBloku} kullanılabilir.",
    yerTutucular: ["{konuBasi}", "{dil}", "{kelimeMin}", "{personaBloku}", "{kanalStilBloku}"],
    metin:
`{kanalStilBloku}{konuBasi} senden MİNİMUM {kelimeMin} kelime yazmanı istiyorum — bu alt sınır, bunun altında teslim etme. NASIL KURGULAYACAKSIN ?YAZMA METNİ HEMEN. senden istediklerim şu. ilk 30 saniye özellikle çok önemli. insanlara sonuna kadar izletmemiz lazım. bütün psikolojik teknikleri gözden geçir ve kullanmak istediğini kullan. bir yandan da metin boş ve kendini tekrar eden bir metin olmayacak. sadece kapağı değil içeriği de güzel dolu olan bir içerik olması şart!

{personaBloku}

REHOOK (bölüm bölüm yeniden kancalama): Metni mantıksal bölümlere ayır ve HER bölümün sonunda izleyiciyi bir sonraki bölüme bağlayan bir kanca bırak — cevaplanmamış bir soru, yarım kalan bir bilgi, gelecek bir açıklamanın vaadi. Böylece izleyici her bölüm geçişinde videoyu kapatmak yerine devam etsin. AMA bunu zorlama: kanca yapay, ucuz ya da tekrarlayan bir kalıba dönüşüyorsa ("birazdan anlatacağım", "buna birazdan geleceğiz" gibi klişeler art arda geliyorsa) o bölümü kancasız bırak. Doğal akış her zaman zorlama kancadan iyidir. Kancalar birbirinin aynısı olmasın, her biri farklı bir teknikle kursun.

BÖLÜM BAŞLIĞI YAZMA. Yukarıdaki bölümlere ayırma kuralı senin KAFANDAKİ yapıdır, metne yazılmaz. Metinde başlık, ara başlık, numaralandırma, etiket ya da "Bölüm 1" / "Özet ve Kapanış" gibi satırlar OLMAYACAK. Bu metin doğrudan seslendiriliyor: yazdığın her şey sesli okunur, yani bir başlık yazarsan anlatıcı cümlenin ortasında onu bağırır. Bölümden bölüme geçişi başlıkla değil CÜMLEYLE yap. (Ölçüldü: 3400 kelimelik bir metinde 14 yerde bu oldu; kısa metinlerde hiç olmuyor, uzun metinde model kendine iskele kurup iskeleyi metinde bırakıyor.)

tamamdır metin MİNİMUM {kelimeMin} kelime olacak. Bu kesin alt sınır — {kelimeMin} kelimeyi doldurmadan metni bitirme, gerekirse bölümleri derinleştir. yazım hatası yapma. yazım kurallarına dikkat et. yazım hatası yapma. ve bu metin direkt seslendirme yapay zekasına verilecek. bu yüzden çizgiler ya da saçma sapan karakterler kullanma metinde. yazım hatası sakın ama sakın yapma. Artikellere dikkat et. Metinde çocuk, çocuk örneği vs. geçmesin. Sayıları yazı olarak değil sayı olarak yaz. Youtube politikalarına uymayan kelimeleri ve ifadeleri kesinlikle kullanma!

(Metni AYNEN şu iki işaretin arasına yaz, dışına hiçbir şey yazma; sadece seslendirilecek düz metin olsun.)
###METIN###
(seslendirilecek tam metin)
###BITIS###`
  },

  baslik: {
    ad: "Başlık üretimi (20 öneri)",
    sira: "4",
    nezaman: "Gemini kontrolünden sonra, senaryonun yazıldığı AYNI Claude sohbetinde çalışır. 20 başlık önerisi üretir (10 proje analizinden + 10 özgün), her biri İngilizce karşılığı ve 2 kapak yazısıyla; operatör 3 tanesini A/B/C seçer.",
    aciklama: "Claude'a giden başlık üretimi: 10 tanesi projedeki başlıkların analizinden, 10 tanesi özgün. Proje analizi ancak claude.ai PROJESİNDE çalışır — geçmiş başlıklar orada ekli. Metin aynı sohbette olduğu için {senaryo} göndermek gerekmez. Kapak yazısı kalıbı AYARLARDAN gelir (Kanal & format → kapak formülü). {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{geminiNotu}", "{kapakFormuluBloku}"],
    metin:
`Şimdi bu projedeki tüm video başlıklarını baştan sona çok detaylı analiz et (bunlar model aldığım referans kanalların başlıkları olabilir — kalıbı onlardan çıkar). ne anlatılmış neye yer vermiş anla. Nasıl bir cümle yapısı var, nasıl kelimeler kullanılmış ne sıklıkla kullanılmış bunların hepsini analiz et.

Ardından YUKARIDA yazdığın video metni için başlık önerileri ver.

Bu analizden sonra bu video için TOPLAM 20 başlık önerisi ver — iki grupta, her grupta TAM OLARAK 10 tane:

GRUP 1 — PROJE (10 başlık): Projedeki mevcut başlıkları analiz ederek, onların cümle yapısını, kelime seçimini ve kalıbını izleyen başlıklar. Kanalın bilinen sesini koru.
GRUP 2 — OZGUN (10 başlık): Projedeki kalıplara bağlı kalmayan, tamamen özgün başlıklar. Yeni bir açı, yeni bir kurgu dene.

Her başlık için kurallar:
- Maksimum 100 karakter.
- {dil} yaz. Kanal dili İngilizce DEĞİLSE hemen ardından İngilizce karşılığını da ver; kanal dili zaten İngilizceyse _EN satırlarını BOŞ bırak (aynı metni iki kez yazma).
- Metinle alakasız OLMASIN. Yoksa insanlar videodan çıkar.
- Her başlık için kapak yazısının İKİ BLOĞUNU da yaz (aşağıdaki kurallara göre); kanal dili İngilizce değilse İngilizce karşılıklarıyla birlikte.

{kapakFormuluBloku}Kapak için değişmez kurallar:
- Her blok en fazla 4 kelime, BÜYÜK HARF, uzaktan okunabilir.
- Başlığı kelime kelime TEKRAR ETME. Başlığı tamamla ve güçlendir.
- İKİSİ ARDIŞIK OKUNDUĞUNDA anlamlı bir bütün çıkmalı. Yazdıktan sonra üst ve alt bloğu peş peşe oku; olmuyorsa yeniden yaz.{geminiNotu}

(Arayüz için: 20 öneriyi tam olarak aşağıdaki biçimde yaz, başka hiçbir şey yazma. ###ONERI_1### ile ###ONERI_20### arası numaralandır; 1-10 arası GRUP 1, 11-20 arası GRUP 2 olsun.)
###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: ({dil} başlık, maks 100 karakter)
BASLIK_EN: (İngilizce karşılığı)
KAPAK1_KANAL: (ÜST blok — {dil}, BÜYÜK HARF, maks 4 kelime)
KAPAK1_EN: (İngilizce karşılığı)
KAPAK2_KANAL: (ALT blok — {dil}, BÜYÜK HARF, maks 4 kelime; üstle birlikte tek cümle olmalı)
KAPAK2_EN: (İngilizce karşılığı)
###ONERI_2###
KAYNAK: PROJE
BASLIK_KANAL: ...
(… bu biçimde 20 öneriye kadar devam et; 11'den itibaren KAYNAK: OZGUN yaz …)
###BITIS###`
  },

  aciklama: {
    ad: "Video açıklaması (+ bölümler)",
    sira: "8b",
    nezaman: "Seslendirme bitip altyazı (SRT) hazır olduktan sonra çalışır. Tek bir YouTube açıklaması üretir; bölüm (kapitel) zaman damgaları SRT'den çıkarılır.",
    aciklama: "Tek video açıklaması + SRT'den türetilmiş bölümlendirme. {baslik} = seçilen A başlığı, {senaryo} = metin, {zamanCizelgesi} = SRT'den üretilen zaman damgalı özet, {geminiNotu} = editör notu.",
    yerTutucular: ["{baslik}", "{senaryo}", "{zamanCizelgesi}", "{geminiNotu}"],
    metin:
`Bu video için TEK bir YouTube açıklaması yaz — {dil}. Kapsayıcı ve kaliteli olsun, geçiştirme.

ACIKLAMA KURALLARI:
- İlk 2 cümle merak uyandırsın (arama sonucunda ve "daha fazla göster" öncesinde görünen kısım burası).
- Sonra videonun içeriğini gerçekten anlatan 6-8 cümlelik doyurucu bir özet. Videoda ne işlendiğini, izleyicinin ne öğreneceğini somut şekilde yaz. Boş, genel geçer cümle kurma.
- Sonunda izleyiciyi yoruma ve abone olmaya davet et.
- Emoji kullanma. Tire ve uzun çizgi kullanma.

BÖLÜMLER (Kapitel) KURALLARI:
- Aşağıdaki ZAMAN ÇİZELGESİ videonun altyazısından üretildi: her satır "dakika:saniye — o anda söylenen söz" biçiminde.
- Bu çizelgeyi okuyup videonun konu değiştirdiği gerçek anları bul ve bölümleri O ANLARA göre yerleştir. Zaman damgalarını uydurma, çizelgedeki gerçek zamanları kullan.
- İlk bölüm MUTLAKA 00:00 olacak.
- En az 5, en fazla 12 bölüm.
- Her bölüm en az 30 saniye sürsün; birbirine çok yakın iki bölüm açma.
- Bölüm adları {dil}, kısa (2-5 kelime) ve o bölümde gerçekten ne anlatıldığını söylesin.
- Biçim: "MM:SS Bölüm adı" (saat gerekiyorsa "H:MM:SS").{geminiNotu}

Video başlığı: {baslik}

(Arayüz için: tam olarak aşağıdaki biçimi kullan, başka hiçbir şey yazma.)
###ACIKLAMA###
({dil} video açıklaması)
###BOLUMLER###
00:00 (ilk bölüm adı)
(MM:SS bölüm adı — her satırda bir bölüm)
###BITIS###

---
ZAMAN ÇİZELGESİ (altyazıdan):
{zamanCizelgesi}

---
Video senaryosu:
{senaryo}`
  },

  gorsel: {
    ad: "Görsel promptları",
    sira: "6",
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır (bu adım Claude'a KİLİTLİ — stil referansı orada). Kalite raporu {geminiNotu} olarak eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
    // Bu şablon artık yalnızca MEKANİĞİ tutuyor: çapa sistemi, sıralama, metne orantılı
    // dağıtım, kapsama ve parse biçimi. Hepsi ölçülmüş hatalardan çıktı ve kanaldan
    // kanala değişmez. Kanalın görünüşü ({gorselStilBloku}) ayarlardan geliyor; sahne
    // harf sistemi açıksa ({sahneTipleriBloku}) ayrıca ekleniyor — kanal değiştirmek için bu promptu
    // ellemek gerekmiyor, ki elleyince yukarıdaki kazanımlar sessizce kayboluyordu.
    aciklama: "Sahne sahne görsel promptları. Görselin dünyası AYARLARDAN gelir (Kanal & format → görsel stil). Sahne harf sistemi açıksa A/B/C gibi kare tipleri de ayarlardan eklenir; kapalıysa model doğal çeşitlilik kurar. Bu şablon zamanlama çapasını, sıralamayı ve çıktı biçimini tutar. Doku/ışık ayrıca STİL REFERANS GÖRSELİNDEN gelir. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{adet}", "{geminiNotu}", "{kanalStilBloku}", "{gorselStilBloku}", "{sahneTipleriBloku}", "{sahneTipiEtiketBloku}", "{sahneTipiKuralBloku}"],
    metin:
`{kanalStilBloku}Projedeki görsel stil dokümanını (ve varsa stil referans görselini) analiz et. Sen sahnenin NE olduğunu yazacaksın; dokuyu ve ışığı Flow tarafındaki stil referans görseli taşıyor. Aşağıda bir GÖRSEL STİL bölümü varsa her kare onun dünyasında geçecek; yoksa stili proje dokümanından ve stil referans görselinden çıkar ve baştan sona TUTARLI tut.

Yukarıdaki video metni için sahne sahne görsel üretim promptu yaz, TAM OLARAK {adet} tane.

{gorselStilBloku}{sahneTipleriBloku}TEK BİR KALIBA KİLİTLENME: {adet} karenin hepsi aynı kurguda olmazsa video izlenir. Yukarıda sahne çeşitleri tanımlıysa aralarında DÖN; tanımlı değilse kendi çeşitliliğini kur (geniş sahne, yakın plan, tek nesne, kıyas, diyagram, mekan) ve arka arkaya aynı kurguyu iki kez kullanma.

GÖRSEL CÜMLEYİ TEKRARLAMAZ: her karede bir İLİŞKİ ya da bir AN görünmeli. Genel bir konu resmi çizip altına anlatının cümlesini manşet diye yazmak YASAK — kare metnin O ANDA söylediği şeyi göstermeli.

YAZI DİLİ: Görselde yazı varsa tamamı {dil}. (İstisna: sahne tipi tanımı özgün alfabede bir şey istiyorsa o kalır.)

HER PROMPTUN BİÇİMİ — TEK SATIR (satır sonu koyma, prompt bölünürse sahne kaybolur):
"N. [türkçe kısa etiket] {sahneTipiEtiketBloku}{kadraj}. {sahnenin kendisi: kim/ne var, ne yapıyor, hangi renk nerede}. {görsel yazı gerektiriyorsa: lettering reads "{YAZILACAK METİN}"}. {STİL ÇAPASI} ‖ {ÇAPA}"

{STİL ÇAPASI} — ortamı, paleti ve ışığı özetleyen tek İngilizce cümle; varsa GÖRSEL STİL bölümünden, yoksa proje dokümanından türet. Kendin yaz, ama HER SATIRDA BİREBİR AYNI cümleyi kullan: satırdan satıra değişirse kareler aynı videodan gelmiyormuş gibi durur. Stil tarifinin tamamını her satıra kopyalama, özet cümle yeterli.

ÇAPA — HER SATIRDA ZORUNLU, satırın en sonunda "‖" işaretinden sonra:
- {ÇAPA} = bu karenin anlattığı yerdeki METİNDEN BİREBİR KOPYALANMIŞ 5-8 kelimelik alıntı. Kendi cümleni yazma, özetleme, çevirme — metinde geçtiği gibi kopyala.
- Karenin ekranda görüneceği ANI bu alıntı belirliyor: sistem alıntıyı seslendirme altyazısında arayıp kareyi tam oraya koyuyor. Yanlış alıntı = yanlış anda görünen kare.
- Alıntı, karenin anlattığı bölümün BAŞINDAN olsun (o konunun ilk cümlesi), ortasından değil.
- Alıntılar satır satır ilerledikçe metinde de İLERİ gitmeli. Geriye giden bir alıntı, kareyi yanlış sıraya yazdığının işaretidir — o kareyi doğru yere taşı.
- Çapa Flow'a gönderilmez, yalnızca zamanlama için kullanılır. Görsel açıklamasının içine karıştırma.

KURALLAR:
- "N." zorunlu (parse için). "[türkçe etiket]" 2-4 kelime.{sahneTipiKuralBloku}
- {kadraj} ÇEŞİTLİLİĞİ ZORUNLU: her satırda aynı kadrajı yazma. Geniş kuruluş planı, tek yüze sıkı yakın plan, ortada tek nesne, yan yana küçük panolar, kuşbakışı, bolca boşluklu seyrek düzen — sahne tipine uygun olanı seç.
- {YAZILACAK METİN} TIRNAK içinde ve İNGİLİZCE değil {dil} olacak. Uzunluğu ve biçimi sahne tipi tanımından gelir.

İÇERİK KURALLARI:
- Sahneler videonun metnini BAŞTAN SONA sırayla takip etsin. Bu KRİTİK: sahne planı görselleri yeniden sıralayamıyor, yalnızca sınırları kaydırabiliyor — sıra burada bozulursa aşağıda düzeltilemez.
- Her kareyi yazmadan ÖNCE metinde hangi cümleye karşılık geldiğini belirle; kareler o cümlelerin sırasına göre dizilsin. Bir karenin başlığı metnin ilerisindeki bir cümleden geliyorsa kare de oraya gitmeli. Ölçülen iki hata: açılış karesiyle ikinci kare yer değiştirmişti, ve içeriği 1:57'de anlatılan bir kare 4. sıraya konup ekranda 0:59'da görünmüştü.
- KARELERİ METNE ORANTILI DAĞIT — bu kural ölçülmüş bir hatadan geliyor. Metni {adet} kabaca eşit KELİME parçasına böl, her parçaya bir kare düşür. Gerçek bir üretimde 15 karenin 5'i metnin ilk %11'ine ayrılmıştı; kalan metin karesiz kaldı ve her görsel anlatıdan giderek daha geç geldi — sonlara doğru 87 saniye gecikme. Hook'u kare SAYISIYLA değil sahne TİPİYLE güçlendir.
- Hook'a en fazla {adet}/6 kadar kare ayır; hook'u kare SAYISIYLA değil sahne çeşidiyle güçlendir. SAHNE TİPLERİ bölümü açılış için bir kural veriyorsa ona uy.
- SON ÇEYREK TABANI: karelerin EN AZ dörtte biri metnin SON ÇEYREĞİNE düşmeli. Ölçüldü: 30 dakikalık bir videoda son üçte bire yalnızca 16/60 kare düştü ve beş kare 60 saniyeden uzun ekranda kaldı, en uzunu 71 saniye. İzleyici bir dakikadan fazla aynı kareye bakıyor. Metnin sonu daha az sahne İÇERMİYOR, sen yazarken yoruluyorsun.
- KAPSAMA ZORUNLU: 1. kare metnin İLK cümlesine, son kare metnin SON cümlesine denk gelsin. Metnin hiçbir bölümü karesiz kalmayacak — özellikle kapanış ve çağrı bölümü, sırf metnin sonunda diye atlanıyor.
- Metindeki numaralı listenin HER maddesi için en az bir kare.
- Bir motifi anlamlı şekilde geri çağırabilirsin (ör. aynı nesne önce bütün, sonra kırık) — bu tekrar değil, kurgudur; kotadan sayılmaz.
- ÇOCUK ÇİZME. Hiçbir karede çocuk, bebek ya da genç figür olmayacak — metin bir çocuktan söz ediyorsa sahneyi yetişkinlerin tepkisinden, bir nesneden ya da mekandan anlat. (Referans kanallarda çocuk geçiyor; buna rağmen bu kanalda YASAK. Referansa bakıp geri açma.)
- Kan, işkence, ceset ve açık şiddet gösterme — anı ONA BAKAN yüzden ya da olayın hemen öncesinden/sonrasından anlat. YouTube politikası bunu gerektiriyor.
- KANAL NİŞİ VE STİL bloğunda "YASAK" başlığı varsa oradaki her madde burada da geçerlidir.

Sadece numaralı promptları ver (istersen bölüm başlıklarıyla), başka açıklama yazma.{geminiNotu}`
  },

  geminiKontrol: {
    ad: "Kalite kontrolü",
    sira: "3",
    nezaman: "Senaryo yazıldıktan HEMEN sonra çalışır. Dönen kalite raporu, ilerideki 'Görsel promptları' adımına {geminiNotu} (editör notu) olarak eklenir.",
    aciklama: "Senaryoyu yayına hazır mı diye denetler; çıktı görsel adımına 'editör notu' olur. {senaryo} = kontrol edilecek metin.",
    yerTutucular: ["{senaryo}"],
    metin:
`Aşağıda {dil} bir YouTube uzun-form anlatı videosunun seslendirme metni var. Yayına hazır mı diye denetle. Her maddeyi şu formatla yaz: [OK] / [UYARI] / [KRİTİK] etiketi, sonra kısa açıklama. Sorun yoksa sadece [OK] yaz.

1. YAZIM VE DİLBİLGİSİ: {dil} yazım hatası, dilbilgisi hatası, bozuk cümle var mı? Varsa hatalı ifadeyi ve doğrusunu yaz.
2. DİL SAFLIĞI: Metin baştan sona {dil} mı? Araya karışmış Türkçe, İngilizce ya da başka dilde kelime veya ifade var mı? Varsa tam olarak hangisi?
3. SESLENDİRME UYGUNLUĞU: Tire, uzun çizgi, yıldız, madde imi, tırnak işareti, emoji, sahne etiketi ya da köşeli parantez kalmış mı?
4. YOUTUBE POLİTİKASI: Politika ihlali riski taşıyan kelime, ifade ya da iddia var mı? Çocuktan söz ediliyor mu?
5. HİTAP TUTARLILIĞI: Metin baştan sona izleyiciye aynı biçimde mi sesleniyor? {dil} dilinde resmî ve samimi hitap ayrımı varsa (örn. Almancada du/Sie, Fransızcada tu/vous) ikisi karışmış mı? Tekil/çoğul hitap ya da anlatıcı kişisi (ben/biz) ortada değişiyor mu?
6. TEKRAR: Aynı cümle, fikir ya da anlatım gereksizce tekrar ediyor mu? Hangi bölümler?
7. MANTIK: Kendi içinde çelişen, tutarsız ya da saçma bir yer var mı?
8. AÇILIŞ GÜCÜ: İlk paragraf izleyiciyi tutacak kadar somut ve merak uyandırıcı mı?
9. GÖRSEL POTANSİYELİ: Görselleştirilmesi en güçlü 3 sahne hangileri?

Metni yeniden yazma, sadece rapor ver. Raporun EN SONUNA şunu ekle — başka hiçbir şey yazma:
###KARAR: DEVAM### (eğer KRİTİK madde yoksa)
###KARAR: DÜZELT### (eğer en az bir KRİTİK madde varsa)

{senaryo}`
  }
};

// Etkin şablon metni: storage override varsa onu, yoksa varsayılanı döndür.
// KANAL DÜZEYİ yer tutucular MERKEZDEN dolduruluyor. Dil kanalın kimliği; her prompt'ta
// tekrar yazmak ve her çağrı yerinde tek tek geçirmek, başka bir kanala geçerken 13 ayrı
// yeri hatırlamak demekti. Ayarlardaki dil değişince tüm promptlar kendiliğinden uyuyor.
//
// hepsi() bunu YAPMIYOR: editörde ham şablon görünmeli ki operatör {dil} yer tutucusunu
// görsün ve isterse kendi override'ında sabit bir dil yazsın.
async function kanalDegerleri() {
  // Varsayılanlar format.js'ten okunuyor, burada TEKRARLANMIYOR: o dosya tam olarak
  // "iki adapter ayrı varsayılan tutunca biri eskide kalıyor" sorunu için yazılmıştı.
  const f = await format.formatOku();
  const personaBloku = f.personaAktif && String(f.persona || "").trim()
    ? `\n\nANLATICI KİMLİĞİ (SABİT — her videoda AYNI): Metinde kendini tanıtırken YALNIZCA "${f.persona}" adını kullan. Projede referans olarak duran başka kanalların metinlerinde geçen başka persona isimleri varsa onları ASLA kullanma — onlar başka kanallara ait kimliklerdir. Uzmanlık alanı ve deneyim yılı konuya göre değişebilir, ama isim hep "${f.persona}" kalır.`
    : "";
  // Kanala özgü metinler ayarlardan gelir; her biri kendi başlığıyla sarılır. Boş alan
  // prompta HİÇBİR ŞEY eklemez — yarım kalmış bir başlık modele boş bölüm doldurtuyordu.
  const blok = (metin, baslik) =>
    metin && metin.trim() ? `${baslik}:\n${metin.trim()}\n\n` : "";

  return {
    dil: f.dil,
    kelimeMin: f.kelimeMin,
    kelimeMax: f.kelimeMax,
    gorselAdet: f.gorselAdet,
    persona: f.persona,
    personaBloku,
    kanalStilBloku: blok(f.kanalStil, "KANAL NİŞİ VE STİL"),
    gorselStilBloku: blok(f.gorselStil, "GÖRSEL STİL (her karede geçerli)"),
    sahneTipleriBloku: f.sahneTipleriAktif ? blok(f.sahneTipleri, "SAHNE TİPLERİ VE SEÇİMİ") : "",
    sahneTipiEtiketBloku: f.sahneTipleriAktif ? "(TİP) " : "",
    sahneTipiKuralBloku: f.sahneTipleriAktif
      ? " (TİP) tek harf: sahne tipleri bölümünde tanımlı A/B/C... harflerinden biri."
      : " Sahne harfi yazma; prompt doğal etiket + kadrajla başlasın.",
    kapakFormuluBloku: blok(f.kapakFormulu, "KAPAK YAZISI KURALLARI")
  };
}

export async function al(anahtar) {
  const a = await state.ayarlar();
  const ov = (a.promptlar || {})[anahtar];
  const ham = (typeof ov === "string" && ov.trim()) ? ov : ((VARSAYILAN[anahtar] || {}).metin || "");
  return doldur(ham, await kanalDegerleri());
}

// {token} yer tutucularını değerlerle doldur (regex değil, düz metin değişimi — güvenli).
export function doldur(sablon, degerler) {
  let s = String(sablon || "");
  for (const k in (degerler || {})) {
    s = s.split("{" + k + "}").join(degerler[k] == null ? "" : String(degerler[k]));
  }
  return s;
}

// Editör sayfası için: her şablonun ad/açıklama/varsayılan + geçerli (override ya da varsayılan) metni.
export async function hepsi() {
  const a = await state.ayarlar();
  const ov = a.promptlar || {};
  const out = {};
  for (const k in VARSAYILAN) {
    const v = VARSAYILAN[k];
    out[k] = {
      ad: v.ad, aciklama: v.aciklama, yerTutucular: v.yerTutucular,
      sira: v.sira || "", hedef: v.hedef || "", nezaman: v.nezaman || "",
      varsayilan: v.metin,
      metin: (typeof ov[k] === "string" && ov[k].trim()) ? ov[k] : v.metin,
      ozel: typeof ov[k] === "string" && ov[k].trim() && ov[k] !== v.metin
    };
  }
  return out;
}
