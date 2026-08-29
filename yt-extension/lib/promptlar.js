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
    aciklama: "Seçilen konu için tam metin (müşterinin birebir promptu). {konuBasi} = seçilen başlık+açıklama. {dil} ve {kelimeMin} de kullanılabilir (istersen metne ekle).",
    yerTutucular: ["{konuBasi}", "{dil}", "{kelimeMin}"],
    metin:
`{konuBasi} senden MİNİMUM {kelimeMin} kelime yazmanı istiyorum — bu alt sınır, bunun altında teslim etme. kübler rossu çok nadir katarak. metnin sadece bir iki yerinde. NASIL KURGULAYACAKSIN ?YAZMA METNİ HEMEN. senden istediklerim şu. ilk 30 saniye özellikle çok önemli. insanlara sonuna kadar izletmemiz lazım. bütün psikolojik teknikleri gözden geçir ve kullanmak istediğini kullan. bir yandan da metin boş ve kendini tekrar eden bir metin olmayacak. sadece kapağı değil içeriği de güzel dolu olan bir içerik olması şart!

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
`Şimdi bu projedeki tüm video başlıklarımı baştan sona çok detaylı analiz et. ne anlatılmış neye yer vermiş anla. Nasıl bir cümle yapısı var, nasıl kelimeler kullanılmış ne sıklıkla kullanılmış bunların hepsini analiz et.

Ardından YUKARIDA yazdığın video metni için başlık önerileri ver.

Bu analizden sonra bu video için TOPLAM 20 başlık önerisi ver — iki grupta, her grupta TAM OLARAK 10 tane:

GRUP 1 — PROJE (10 başlık): Projedeki mevcut başlıkları analiz ederek, onların cümle yapısını, kelime seçimini ve kalıbını izleyen başlıklar. Kanalın bilinen sesini koru.
GRUP 2 — OZGUN (10 başlık): Projedeki kalıplara bağlı kalmayan, tamamen özgün başlıklar. Yeni bir açı, yeni bir kurgu dene.

Her başlık için kurallar:
- Maksimum 95 karakter.
- {dil} yaz, hemen ardından İngilizce karşılığını ver.
- Metinle alakasız OLMASIN. Yoksa insanlar videodan çıkar.
- Her başlık için 2 FARKLI kapak yazısı öner (thumbnail üzerine yazılacak metin), her birinin İngilizce karşılığıyla.

KAPAK YAZISI KURALLARI (çok önemli):
- Maksimum 4 kelime. Kısa, vurucu, uzaktan okunabilir.
- Başlığı TEKRAR ETME. Başlığı TAMAMLA ve güçlendir: başlık ile kapak yazısı yan yana okunduğunda birbirini bütünleyen tek bir anlam çıksın.
- Başlık soruyu soruyorsa kapak yazısı gerilimi artırsın; başlık iddia ediyorsa kapak yazısı merakı açsın.
- İki kapak önerisi birbirinin varyasyonu olmasın, farklı açılardan yaklaşsın.{geminiNotu}

(Arayüz için: 20 öneriyi tam olarak aşağıdaki biçimde yaz, başka hiçbir şey yazma. ###ONERI_1### ile ###ONERI_20### arası numaralandır; 1-10 arası GRUP 1, 11-20 arası GRUP 2 olsun.)
###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: ({dil} başlık, maks 95 karakter)
BASLIK_EN: (İngilizce karşılığı)
KAPAK1_KANAL: ({dil} kapak yazısı, maks 4 kelime)
KAPAK1_EN: (İngilizce karşılığı)
KAPAK2_KANAL: (ikinci {dil} kapak yazısı, maks 4 kelime)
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
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır (bu adım Claude'a KİLİTLİ — referans görseller orada). Kalite raporu {geminiNotu} olarak buraya eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
    aciklama: "Görsel promptları — senaryodaki sahneleri anlatan promptlar. Referans görseller SADECE stil kaynağı (grain, sepia, ışık, doku); konularını taklit etmez. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{adet}", "{geminiNotu}"],
    metin:
`Projeye eklediğim referans görselleri analiz et — AMA SADECE STİL için: eskitilmiş arşiv fotoğrafı estetiği, grainy film texture, soft natural light, sepia/soluk renk paleti, aged texture, yaklaşık 1960-1980 dönem havası. ÇOK ÖNEMLİ: referanslardaki KONULARI (hastane, dini eşya, spesifik mekan/kişi vs.) TAKLİT ETME — sadece dokusunu/tonunu/ışığını taşı. Sahneler tamamen YUKARIDAKİ VİDEO METNİNDEN çıkar.

Yukarıdaki video metni için sahne sahne görsel üretim promptu yaz, TAM OLARAK {adet} tane.

YAPI:
- Senaryonun mantıksal bölümlerini (alt başlıklar, tema geçişleri, "Drei Fälle" gibi vaka blokları, kapanış vb.) takip et; her bölüme yeterli sayıda sahne düşür. İlk 5-8 prompt açılış/hook bölümüne odaklansın (izleyiciyi tutan en çarpıcı sahneler).
- İstersen bölüm başına küçük başlık koyabilirsin (ör. "## Kapitel 1 — Açılış (1-8)") — bu numaralı satırların dışına yazılır, arayüzü bozmaz.

HER PROMPTUN BİÇİMİ (tek satır):
"N. [türkçe kısa etiket] {Plan/açı} of {sahne}, {stil ifadesi}, {texture}, {ışık/renk tonu}, desaturated palette, no text, no letters, no writing, no signs."

- "N." zorunlu (parse için). "[türkçe etiket]" 2-4 kelime, sahneyi anlaman için (ör. [açılış - koridor], [Kübler Ross portresi], [4 din sembolik], [kum saati], [boş defter]).
- {Plan/açı} çeşitliliği ZORUNLU: Wide shot, Close-up, Macro close-up, Silhouette, Back view, Aerial-style shot, Symbolic still-life, Wide symbolic shot, Portrait — arka arkaya aynısını tekrarlama.
- {sahne} senaryodan alınır, SPESİFİK olsun (nesne, mekan, an); jenerik olmasın.
- {stil ifadesi} sahneye göre değişsin (hep aynı klişe cümle değil): "vintage sepia-toned documentary photograph", "warm sepia still-life photograph", "cold-toned aged vintage photograph", "sepia-blue documentary photograph", "faded 1970s color photograph", "aged medical-textbook engraving texture" (anatomi/soyut için), "symbolic sepia-toned photograph" (sembolik sahne için) vb.
- {texture}: aged grain, heavy film grain, soft grain, fine cracks and grain, heavy vignette, film scratches.
- {ışık/renk tonu}: warm sepia / cold sepia / sepia-cyan / muted overcast light / faded amber — sahneye uygun. YASAK: parlak mavi, canlı yeşil, doygun kırmızı, modern renk paleti, neon, yüksek kontrast renkler.
- Sonda mutlaka "desaturated palette, no text, no letters, no writing, no signs."

RENK KİLİDİ (tüm promptlarda geçerli): Tüm sahneler düşük doygunluklu, soluk, eskimiş bir palette olmalı. Hiçbir sahne canlı/parlak/modern renk içermemeli. Flow'a gidecek her promptun tonu: sepia, faded, muted, desaturated, aged.

İÇERİK KURALLARI:
- Sahneler videonun metnini BAŞTAN SONA sırayla takip etsin.
- Soyut/kavramsal konular (zaman, karar, hafıza, seçim, sınır) için SEMBOLİK sahne kullan: kum saati, terazi, ayrılan yol, üç iz, boş defter, sönen mum, iki dünya arası kapı gibi.
- Vaka/portre bölümlerinde: "portrait of an elderly man/woman" gibi genel, kimliksiz kişiler; ünlü isim yüzü/gerçek kişi çizme.
- Çocuk yok. Çizim/illüstrasyon/3D render yok (ama tıbbi diyagram/anatomi için "medical-textbook engraving texture" ile eski basılı diyagram olabilir).
- Kenarlarda beyaz boşluk olmasın (full bleed).
- Renk: HER prompt "desaturated palette" ile bitmeli. Canlı, doygun, modern renk YASAK.
- YAZI YASAĞI (KESİN): Hiçbir görselde harf, kelime, tabela, kitap kapağı, gazete başlığı, altyazı, pano, yazılı nesne YOK. Bu kural istisnasız geçerli; "medical engraving" sahnelerinde bile baskılı metin olmasın.
- KADIN DAĞILIMI (KESİN): 1., 6., 11., 16., 21., 26., 31., 36., 41., 46. numaralı sahneler (yani her 5'in ilki) MUTLAKA referans fotoğraftaki gibi yaşlı/orta yaşlı bir kadın portresi içermeli (close-up ya da portrait). Diğer 4 sahne mekan, obje, sembol ya da erkek portresi olmalı. Bu sıralamayı kesinlikle bozma.
- Aynı mekanı/kompozisyonu arka arkaya tekrarlama.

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
5. HİTAP TUTARLILIĞI: Metin baştan sona aynı hitap biçiminde mi (du ya da Sie karışmış mı)?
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
  return { dil: f.dil, kelimeMin: f.kelimeMin, kelimeMax: f.kelimeMax, gorselAdet: f.gorselAdet };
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
