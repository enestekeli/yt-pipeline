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
    ad: "Görsel promptları (kara tahta)",
    sira: "6",
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır (bu adım Claude'a KİLİTLİ — stil referansı orada). Kalite raporu {geminiNotu} olarak eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
    aciklama: "Kara tahta üzerine tebeşir diyagramı promptları. Değişmez görünüş (tahta dokusu, tebeşir tanesi, ışık) her prompta eklenen STİL REFERANS GÖRSELİNDEN gelir; prompt metni yalnızca sahnenin kendisini taşır. Bu yüzden promptlar tek satır ve kısa. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{adet}", "{geminiNotu}"],
    metin:
`Projedeki görsel stil dokümanını (ve varsa stil referans görselini) analiz et: otantik, yıpranmış bir KARA TAHTA üzerine tebeşirle çizilmiş eğitim panosu. Üretilecek her görsel bu dünyanın içinde geçecek — sen sahnenin NE olduğunu yazacaksın, tahtanın dokusunu ve ışığını Flow tarafındaki stil referans görseli taşıyor.

Yukarıdaki video metni için sahne sahne görsel üretim promptu yaz, TAM OLARAK {adet} tane.

DEĞİŞMEZ STİL (her promptta geçerli, tekrar tekrar uzun uzun yazma — kısa çapa cümlesi yeterli):
- Zemin: yıpranmış koyu kömür-siyahı kara tahta; tebeşir tozu lekeleri, silgi izleri, çizikler. Düz dijital siyah DEĞİL.
- YALNIZCA ÜÇ TEBEŞİR RENGİ: beyaz (ana çizgi ve ana metin), açık mavi/turkuaz (vurgu, etiket, kritik bölge), sıcak turuncu-kırmızı (YALNIZCA hasar/tehlike/ısı/iltihap için, seyrek). Başka renk YOK.
- Yazı: kalın, eşit kalınlıkta, düzgün hizalanmış BÜYÜK HARF blok tebeşir yazısı. Tebeşir tanesi belli ama harfler net ve okunaklı — dağınık el yazısı DEĞİL.
- Çizgi: temiz, kendinden emin çizgi çalışması; karalama değil.
- Işık: düz, eşit sınıf ışığı, hafif vinyet, tam karşıdan çekim, 16:9.

YAZI ZORUNLU (eski kuralın TERSİ): Bu kanalın görsel dili ETİKETLİ TEBEŞİR DİYAGRAMIDIR. Her görselde tebeşirle yazılmış metin OLACAK. Metnin tamamı {dil}.

HER PROMPTUN BİÇİMİ — TEK SATIR (satır sonu koyma, prompt bölünürse sahne kaybolur):
"N. [türkçe kısa etiket] Worn dark chalkboard, {kadraj}. {diyagram: beyaz tebeşir çizimi, açık mavi ile vurgulanan kritik bölge, gerekiyorsa turuncu-kırmızı dalgalı çizgilerle hasar}. Bold block chalk capitals read "{BAŞLIK METNİ}", the word "{VURGU}" underlined in {white/light-blue/orange-red} chalk. {opsiyonel: sağda kısa tebeşir listesi ya da etiketli ok}. Three chalk colours only, clean confident linework, even classroom light, slight vignette."

KURALLAR:
- "N." zorunlu (parse için). "[türkçe etiket]" 2-4 kelime, sahneyi anlaman için (ör. [retina kesiti], [tansiyon eğrisi], [doktor-hasta sahnesi], [3 ilaç çarpı]).
- {kadraj} çeşitliliği ZORUNLU, arka arkaya aynısını tekrarlama: full-frame close-up of the board / wide shot showing the worn wooden frame and chalk tray with chalk sticks and a grey felt eraser / tight crop on one diagram / board filling the frame with a two-column layout.
- {BAŞLIK METNİ} en fazla 10 kelime. Görsel üretici uzun metinde harf hatası yapıyor; kısa tut. Metni TIRNAK içinde ve BÜYÜK HARF yaz.
- {VURGU} başlıktaki tek bir kelime olmalı ve gerçekten başlıkta geçmeli.
- Opsiyonel liste en fazla 3 madde, her madde en fazla 4 kelime; anahtar terimler açık mavi tebeşirle.
- Turuncu-kırmızı SEYREK: yalnızca gerçekten hasar/tehlike/iltihap anlatan sahnelerde. Her sahnede kullanırsan uyarı rengi anlamını kaybeder.

İÇERİK KURALLARI:
- Sahneler videonun metnini BAŞTAN SONA sırayla takip etsin; bölüm geçişlerinde tahtanın düzeni de değişsin.
- İlk 5-8 prompt açılış/hook bölümüne odaklansın — izleyiciyi tutan en çarpıcı tahta kareleri.
- Metindeki numaralı mekanizma listesinin HER maddesi için en az bir tahta karesi olsun; maddenin başlığı tahtada yazılı görünsün (ör. "SIGNAL ONE", "MISTAKE 3").
- İstatistik ve yüzde geçen yerlerde tahtada basit tebeşir grafiği olsun (eğri, çubuk, ok) — sayı tebeşirle yazılı.
- Vaka öyküsü bölümlerinde tahta üzerinde çizilmiş doktor-hasta sahnesi ya da çubuk figür anlatısı kullan; kimliksiz, genel kişiler. Gerçek kişi ya da ünlü yüzü çizme.
- Anatomi/mekanizma sahnelerinde şematik kesit + etiketli oklar (düz ya da noktalı) kullan.
- Boş alanlarda küçük tebeşir doodle'ları (yıldız, dişli, spiral) olabilir.
- Çocuk yok. Fotoğraf, 3D render, modern illüstrasyon yok — her şey tahtanın üzerinde tebeşir.
- Kenarlarda beyaz boşluk olmasın (full bleed).
- Aynı diyagramı ya da kompozisyonu arka arkaya tekrarlama.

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
