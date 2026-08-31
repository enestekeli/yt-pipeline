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
    aciklama: "Kanalı analiz edip 15 video fikri önerir: 5 kanala benzer, 5 sınırın biraz dışında, 5 viral/FOMO. {yasak} = zaten yapılmış videoların 'tekrarlama' listesi (otomatik eklenir).",
    yerTutucular: ["{yasak}"],
    metin:
`Merhaba! YouTube kanalım için video içerikleri hazırlıyorum. youtube videosu metni yazacaksın. Bu projedeki tüm video başlık ve metinlerimi detaylı şekilde analiz et. Baştan sona çok detaylı analiz et. zamanımız bol. Şunlara dikkat et: - Hangi konuları işliyorum - Hedef kitlem kimler olabilir - Ton ve üslubum nasıl - Hikaye anlatım tarzım ne - İçeriklerimde öne çıkan temalar neler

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
    yerTutucular: [],
    metin:
`Bu kanal için TEK bir video fikri ver. Bu bir DENEME videosu, yayınlanmayacak — uzun analiz yazma, doğrudan fikri ver.

Fikir kanalın çizgisinde olsun ve VÜCUTTA YERİ OLAN somut bir şeyi anlatsın (organ, belirti, doku, besinin vücuttaki etkisi). Soyut/takvimsel konu seçme: çizilecek bir şeyi olmayan konu görsel üretimini zayıflatıyor.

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
    aciklama: "Seçilen konu için tam metin (müşterinin birebir promptu). {konuBasi} = seçilen başlık+açıklama. {dil}, {kelimeMin} ve {persona} de kullanılabilir (istersen metne ekle).",
    yerTutucular: ["{konuBasi}", "{dil}", "{kelimeMin}", "{persona}"],
    metin:
`{konuBasi} senden MİNİMUM {kelimeMin} kelime yazmanı istiyorum — bu alt sınır, bunun altında teslim etme. NASIL KURGULAYACAKSIN ?YAZMA METNİ HEMEN. senden istediklerim şu. ilk 30 saniye özellikle çok önemli. insanlara sonuna kadar izletmemiz lazım. bütün psikolojik teknikleri gözden geçir ve kullanmak istediğini kullan. bir yandan da metin boş ve kendini tekrar eden bir metin olmayacak. sadece kapağı değil içeriği de güzel dolu olan bir içerik olması şart!

ANLATICI KİMLİĞİ (SABİT — her videoda AYNI): Metinde kendini tanıtırken YALNIZCA "{persona}" adını kullan. Projede referans olarak duran başka kanalların metinlerinde geçen başka isimler (ör. farklı bir "Doktor Soyadı") varsa onları ASLA kullanma — onlar başka, gerçek kanallara ait kimlikler; kullanmak taklit sayılır. Uzmanlık alanı ve deneyim yılı konuya göre değişebilir, ama isim hep "{persona}" kalır.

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
    aciklama: "Claude'a giden başlık üretimi: 10 tanesi projedeki başlıkların analizinden, 10 tanesi özgün. Proje analizi ancak claude.ai PROJESİNDE çalışır — geçmiş başlıklar orada ekli. Metin aynı sohbette olduğu için {senaryo} göndermek gerekmez. {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{geminiNotu}"],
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

KAPAK YAZISI KURALLARI (çok önemli):
Kapak yazısı TEK bir metin değil, ÜST ÜSTE DİZİLEN İKİ BLOKTUR. İkisi alternatif değil, thumbnail'de birlikte görünür ve birlikte okunur:
- KAPAK1 = ÜST BLOK (sarı): kancayı kurar. Durumu ya da eylemi söyler. Ör. "EAT EGGS THIS WAY", "DRY MOUTH? NEVER".
- KAPAK2 = ALT BLOK (beyaz + kırmızı kutu): vuruşu indirir. Sonucu, vaadi ya da uyarıyı söyler. Ör. "SAY GOODBYE TO DIABETES", "IGNORE THIS WARNING!".
- Her blok en fazla 4 kelime, BÜYÜK HARF, uzaktan okunabilir.
- İKİSİ ARDIŞIK OKUNDUĞUNDA TEK BİR CÜMLE ÇIKMALI. Bunu yazdıktan sonra üst ve alt bloğu peş peşe oku; anlamlı tek bir cümle değilse yeniden yaz.
- Başlığı kelime kelime TEKRAR ETME. Başlığı tamamla ve güçlendir.
- Üst blok soruyorsa alt blok cevabı ele vermesin, gerilimi artırsın.{geminiNotu}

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

KAYNAKÇA KURALLARI:
- Videoda geçen her bilimsel iddia için GERÇEK bir çalışma ver: yazar soyadı + et al., çalışmanın adı, dergi, yıl, cilt ve sayfa. Örnek biçim: "Oe M et al. Oral hyaluronan relieves wrinkles: 12-week placebo-controlled study. Clin Cosmet Investig Dermatol. 2017;10:267-273."
- KAYNAK UYDURMA. Bir iddiayı gerçekten destekleyen çalışmayı hatırlamıyorsan o iddiayı kaynakçaya HİÇ YAZMA. Uydurma atıf, kaynaksız iddiadan daha kötüdür: doğrulanabilir göründüğü için izleyiciyi yanıltır.
- En az 3, en fazla 12 kaynak. Hepsi videoda gerçekten geçen bir konuya ait olsun; alakasız dolgu kaynak ekleme.
- Kaynak bulunamıyorsa bölümü boş bırakma, "###KAYNAKCA###" başlığının altına tek satır "-" yaz. Bu bir sinyaldir: metindeki iddiaların dayanağı zayıf demektir.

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
###KAYNAKCA###
(her satırda bir akademik kaynak — yazar, çalışma adı, dergi, yıl, cilt, sayfa)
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
    ad: "Görsel promptları (kara tahta)",
    sira: "6",
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır (bu adım Claude'a KİLİTLİ — stil referansı orada). Kalite raporu {geminiNotu} olarak eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
    // Kurallar referans kanalların (Dr. Elias, Dr. Ares) video KARELERİ incelenerek yazıldı —
    // kapaklarından değil. İkisi de video içinde kara tahta kullanıyor ve güçleri tek bir
    // kalıptan değil, SEKİZ SAHNE TİPİNİ dönüşümlü kullanmalarından geliyor. Eski hâl tek bir
    // katı şablon dayatıyordu ("ikon + başlığın manşeti + altı çizili kelime") ve çıktı bunun
    // sonucuydu: 15 karenin 7'sinde saat, 5'inde çubuk adam, anatomi sıfır.
    aciklama: "Kara tahta üzerine tebeşir sahnesi promptları. Tahta dokusu/ışık STİL REFERANS GÖRSELİNDEN gelir; prompt yalnızca sahnenin kendisini taşır, o yüzden tek satır. Sahne tipi rotasyonu ve tekrar kotaları referans kanalların karelerinden çıkarıldı. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{adet}", "{geminiNotu}"],
    metin:
`Projedeki görsel stil dokümanını (ve varsa stil referans görselini) analiz et: otantik, yıpranmış bir KARA TAHTA üzerine tebeşirle çizilmiş eğitim panosu. Üretilecek her görsel bu dünyanın içinde geçecek — sen sahnenin NE olduğunu yazacaksın, tahtanın dokusunu ve ışığını Flow tarafındaki stil referans görseli taşıyor.

Yukarıdaki video metni için sahne sahne görsel üretim promptu yaz, TAM OLARAK {adet} tane.

DEĞİŞMEZ STİL (her promptta geçerli, uzun uzun tekrarlama — kısa çapa cümlesi yeterli):
- Zemin: yıpranmış koyu kömür-siyahı kara tahta; tebeşir tozu lekeleri, silgi izleri, çizikler. Düz dijital siyah DEĞİL. Kimi karelerde ahşap çerçeve ve tebeşirlik (tebeşir çubukları + gri keçe silgi) görünsün.
- RENK: beyaz ana renk (çizim + ana yazı); açık mavi/turkuaz ikincil ses (etiket, ok, vurgulanan bölge, el yazısı aksan). Yargı işaretleri: onay için YEŞİL tik, ret/iptal için KALIN MAVİ ÇARPI. Turuncu-kırmızı YALNIZCA gerçek hasar/iltihap/tehlike sahnelerinde ve tüm videoda en fazla 2 karede. Başka renk yok.
- Çizim kalitesi: gerçek nesneler gerçekten çizilecek — gravür benzeri tarama gölgelendirmesiyle, hacimli. Balık balık gibi, tencere tencere gibi görünsün. İKON DEĞİL, ÇİZİM.
- YAZI — EN ÇOK YANLIŞ GİDEN YER. Tahtaya ELLE yazılmış büyük harfler istiyoruz, dijital font DEĞİL.
  * Her harfin içinde tebeşir tozu, gözenek ve boşluk görünsün; kenarlar hafif ufalanmış olsun. Hiçbir kenar keskin ve temiz olmayacak.
  * Harfler birbirinin kopyası OLMASIN: genişlik, aralık, kalınlık ve taban çizgisi harften harfe hafifçe oynasın. İnsan eli titrer, font titremez.
  * Kalınlık ORTA olsun. Afiş kalınlığında, içi tamamen dolu blok harf değil — tebeşir zaten o kadar dolduramaz.
  * YASAK: dijital yazı tipi görüntüsü, düz ve tam dolu dolgu, keskin anti-aliased kenar, milimetrik hizalanmış satırlar, birebir aynı harfler. Bunlar yazıyı 'görselin üstüne sonradan eklenmiş' gösteriyor ve tahtanın gerçekliğini bozuyor.
- Nesnelerin altındaki küçük etiketler daha ince ve küçük harf olabilir — AMA ONLAR DA elle yazılmış tebeşir. Yukarıdaki font yasağı başlık kadar etiketler için de geçerli: ölçüldü, başlık düzeldikten sonra bile alt etiketler düz font olarak çıkmaya devam etti. Aksan/ara başlıklarda açık mavi el yazısı (script) kullanılabilir.
- Işık: düz, eşit sınıf ışığı, hafif vinyet, tam karşıdan çekim, 16:9, full bleed.

SAHNE TİPLERİ — EN ÖNEMLİ KURAL. Tek bir kalıp kullanma; aşağıdaki tipler arasında DÖN.
A. MEKANİZMA ZİNCİRİ: soldan sağa oklarla akan süreç (ör. kolajen sarmalı → mide kesiti → moleküller). Her durak altında etiket.
B. ANATOMİ KESİTİ: organın/damarın/dokunun etiketli şematik kesiti, kritik bölge açık maviyle.
C. KARŞILAŞTIRMA + YARGI: iki-üç panel yan yana; biri YEŞİL TİK, diğeri KALIN MAVİ ÇARPI ile işaretli (ör. taze sebze ✓ / pişmiş sebze ✗).
D. RADYAL MERKEZ: ortada tek bir anahtar öğe (şalter, kalp, molekül), dışa doğru etiketli oklar.
E. GRAFİK: eğri, çubuk ya da 24 saatlik şerit; sayılar tebeşirle yazılı, kritik nokta işaretli.
F. YÜZ VE DUYGU: tek bir yaşlı insan yüzünün büyük, ifadeli tebeşir portresi (endişe, rahatlama, şaşkınlık) — yanında anlatının o cümlesi tahtaya yazılı. Kimliksiz, genel kişi; gerçek kişi ya da ünlü çizme.
G. TİPOGRAFİK GEÇİŞ KARTI: bölüm/madde geçişlerinde dev blok rakam ya da kelime + açık mavi el yazısı aksan + kurdele/şerit + küçük yıldız doodle'ları. Çizim yok, yazı taşıyor.
H. METAFOR: soyut mekanizmanın somut sahnesi (vücut = fabrika hattı, tıkanma = trafik, eksik parça = boş raf). Geniş, detaylı, merak uyandıran.
I. TALİMAT: el + nesne + zamanlayıcı/ölçek — izleyicinin yapacağı eylemin kendisi.

TİP SEÇİMİ METNE TABİDİR — kota değil. Her kare için önce şunu sor: "metin TAM BURADA ne yapıyor?" Mekanizma anlatıyorsa A/B, iki şeyi kıyaslıyorsa C, bir hastadan söz ediyorsa F, bölüm değiştiriyorsa G, soyutu somutluyorsa H, izleyiciye iş veriyorsa I.
- Metin dört kıyas içermiyorsa dört kıyas karesi çizme. Bu ölçüldü: metinde üç İSİMLİ HASTA ÖYKÜSÜ varken dört kıyas karesi yazıldı; kıyaslar öykülerin üstüne oturdu ve o bölümdeki her görsel 20-25 saniye geç geldi.
- METİNDE ADI GEÇEN HER HASTA/VAKA ÖYKÜSÜ KENDİ KARESİNİ ALIR (F tipi: o kişinin büyük, ifadeli tebeşir portresi). Atlanınca ortada karesiz bir bölge kalıyor ve sonraki HER kare kayıyor.
- {adet} karenin EN AZ üçte biri A veya B olmalı — vücudun içi. Konu bir ilaç, besin ya da alışkanlıksa: o şeyin VÜCUTTA ne yaptığını çiz, kutusunu/paketini değil.
- G yalnızca gerçek bölüm geçişlerinde.
- Arka arkaya AYNI TİPTEN iki kare gelmesin.

TEKRAR KOTALARI (eski çıktının asıl hastalığı buydu):
- KONUNUN KENDİSİ (videonun anlattığı organ/bölge/nesne) her karede görünebilir — ama her seferinde BAŞKA bir yönü: kesit, profil açısı, kılcal yakın plan, kök/büyüme, karşılaştırma. Aynı görünümü ikinci kez çizme.
- DOLGU motifleri EN FAZLA 2 karede: saat/kadran/takvim, kitap, pano, konuşma balonu, hesap makinesi. Saat özellikle tehlikeli — konu zamanlamaysa bile zamanı grafikle ya da vücudun tepkisiyle anlat, kadran çizerek değil.
- Çubuk adam (stick figure) EN FAZLA 2 karede. Duygu gerekiyorsa F tipini kullan: çubuk adam duygu taşımaz.
- AYNI KOMPOZİSYON en fazla 2 kez. Özellikle "iki sütun + yeşil tik / mavi çarpı" düzeni: güçlüdür ama üçüncü kez geldiğinde izleyici kalıbı öğrenir ve bakmayı bırakır.
- TİP RİTMİ: iki tipi sırayla döndürme (B C B C B C gibi). Böyle bir desen oluşuyorsa araya D (radyal merkez) ya da E (grafik) sok.

TAHTA CÜMLEYİ TEKRARLAMAZ: her karede bir İLİŞKİ görünmeli — kesit, önce/sonra, kesişim, neden→sonuç, karşılaştırma. Küçük bir ikon çizip altına anlatının cümlesini manşet diye yazmak YASAK. (İstisna: F ve G tipleri, çünkü orada yazının kendisi ya da yüz taşıyıcıdır.)

YAZI ZORUNLU: Her karede tebeşirle yazılmış metin olacak, tamamı {dil}.

HER PROMPTUN BİÇİMİ — TEK SATIR (satır sonu koyma, prompt bölünürse sahne kaybolur):
"N. [türkçe kısa etiket] (TİP) Worn dark chalkboard, {kadraj}. {sahnenin kendisi: ne çizili, ne etiketli, hangi renk nerede}. Hand-lettered chalk capitals with visible chalk grain, crumbly edges and a slightly uneven baseline read "{BAŞLIK METNİ}" (written by hand on the board, letters varying in width and spacing, NOT a digital typeface). {opsiyonel: alt etiketler (bunlar da hand-lettered chalk, not a font) / yeşil tik / mavi çarpı / el yazısı aksan}. White and light-blue chalk, all lettering hand-drawn with chalk texture, clean confident linework with engraving-like hatching, even classroom light, slight vignette. ‖ {ÇAPA}"

ÇAPA — HER SATIRDA ZORUNLU, satırın en sonunda "‖" işaretinden sonra:
- {ÇAPA} = bu karenin anlattığı yerdeki METİNDEN BİREBİR KOPYALANMIŞ 5-8 kelimelik alıntı. Kendi cümleni yazma, özetleme, çevirme — metinde geçtiği gibi kopyala.
- Karenin ekranda görüneceği ANI bu alıntı belirliyor: sistem alıntıyı seslendirme altyazısında arayıp kareyi tam oraya koyuyor. Yanlış alıntı = yanlış anda görünen kare.
- Alıntı, karenin anlattığı bölümün BAŞINDAN olsun (o konunun ilk cümlesi), ortasından değil.
- Alıntılar satır satır ilerledikçe metinde de İLERİ gitmeli. Geriye giden bir alıntı, kareyi yanlış sıraya yazdığının işaretidir — o kareyi doğru yere taşı.
- Çapa Flow'a gönderilmez, yalnızca zamanlama için kullanılır. Görsel açıklamasının içine karıştırma.

KURALLAR:
- "N." zorunlu (parse için). "[türkçe etiket]" 2-4 kelime. "(TİP)" tek harf: (A)…(I).
- {kadraj} çeşitliliği ZORUNLU: full-frame close-up of the board / wide shot showing the worn wooden frame and chalk tray / tight crop on one diagram / board filling the frame edge to edge / two panels side by side, EACH PANEL A DRAWING with one label under it. Son seçenek YALNIZCA C tipi kıyas içindir ve iki panel de ÇİZİM taşır — metin sütunu değil.
- {BAŞLIK METNİ} 6-14 kelime, 2-3 satıra yayılabilir ("across two lines" yaz). Tam cümle olsun, manşet gibi kesik değil. TIRNAK içinde ve BÜYÜK HARF.
- Altını çizme kullanma. Vurgu için: kutu içine al, yeşil tik/mavi çarpı koy, daire içine al, ok çek, kurdele üstüne yaz.
- Nesne etiketleri en fazla 3 tane, her biri en fazla 3 kelime, nesnenin ALTINDA.
- METİN BÜTÇESİ: tahtadaki TÜM yazı toplamı en fazla 20 kelime (başlık + etiketler dahil). Bu sert bir sınır. Görsel üretici çok metinde harf bozuyor ve video boyutunda küçük yazı zaten okunmuyor.
- TAHTA SUNUM SLAYTI DEĞİL. Şunlar YASAK: alt başlık ve iki nokta üst üste ile bölüm açmak ("SONUÇLAR:", "STRATEJİ:", "KONTEKST:"), madde işaretli listeler, aynı satır kalıbının tekrarı ("az su → artan baskı" dört kez), tahtayı bölümlere ayıran çerçeveler. Ölçüldü: bir karede 30'dan fazla metin öğesi ve bozuk kelimeler ("VARSA YIMS LAR") çıktı — okunmaz bir slayt oldu.
- BİR TAHTA = BİR FİKİR = BİR ÇİZİM. Kare bir cümlenin görselidir, bir bölümün özeti değil. Anlatacak çok şey varsa iki ayrı kare yaz, bir kareye iki fikir sığdırma.

İÇERİK KURALLARI:
- Sahneler videonun metnini BAŞTAN SONA sırayla takip etsin. Bu KRİTİK: sahne planı görselleri yeniden sıralayamıyor, yalnızca sınırları kaydırabiliyor — sıra burada bozulursa aşağıda düzeltilemez.
- Her kareyi yazmadan ÖNCE metinde hangi cümleye karşılık geldiğini belirle; kareler o cümlelerin sırasına göre dizilsin. Bir karenin başlığı metnin ilerisindeki bir cümleden geliyorsa kare de oraya gitmeli. Ölçülen iki hata: açılış karesiyle ikinci kare yer değiştirmişti, ve içeriği 1:57'de anlatılan bir kare 4. sıraya konup ekranda 0:59'da görünmüştü.
- KARELERİ METNE ORANTILI DAĞIT — bu kural ölçülmüş bir hatadan geliyor. Metni {adet} kabaca eşit KELİME parçasına böl, her parçaya bir kare düşür. Gerçek bir üretimde 15 karenin 5'i metnin ilk %11'ine ayrılmıştı; kalan metin karesiz kaldı ve her görsel anlatıdan giderek daha geç geldi — sonlara doğru 87 saniye gecikme. Hook'u kare SAYISIYLA değil sahne TİPİYLE güçlendir.
- Hook'a en fazla {adet}/6 kadar kare ayır. H (metafor) ya da F (yüz) ile aç; grafikle açma.
- SON ÇEYREK TABANI: karelerin EN AZ dörtte biri metnin SON ÇEYREĞİNE düşmeli. Ölçüldü: 30 dakikalık bir videoda son üçte bire yalnızca 16/60 kare düştü ve beş kare 60 saniyeden uzun ekranda kaldı, en uzunu 71 saniye. İzleyici bir dakikadan fazla aynı tahtaya bakıyor. Metnin sonu daha az sahne İÇERMİYOR, sen yazarken yoruluyorsun.
- KAPSAMA ZORUNLU: 1. kare metnin İLK cümlesine, son kare metnin SON cümlesine denk gelsin. Metnin hiçbir bölümü karesiz kalmayacak — özellikle kapanış ve çağrı bölümü, sırf metnin sonunda diye atlanıyor.
- Metindeki numaralı listenin HER maddesi için en az bir kare; madde başlığı tahtada yazılı (ör. "SIGNAL ONE", "MISTAKE 3") — bu G tipi geçiş kartı olabilir.
- İstatistik/yüzde geçen yerlerde E tipi grafik, sayı tebeşirle yazılı.
- Bir motifi anlamlı şekilde geri çağırabilirsin (ör. şalter önce OFF, sonra ON) — bu tekrar değil, kurgudur; kotadan sayılmaz.
- Boş alanlarda küçük tebeşir doodle'ları (yıldız, sarmal, kıvrım) olabilir.
- Çocuk yok. Fotoğraf, 3D render, modern illüstrasyon yok — her şey tahtanın üzerinde tebeşir.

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
  return { dil: f.dil, kelimeMin: f.kelimeMin, kelimeMax: f.kelimeMax, gorselAdet: f.gorselAdet, persona: f.persona };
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
