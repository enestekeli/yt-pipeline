// Merkezi prompt şablonları. Tüm adımların promptları burada; {yerTutucu}'lar çalışma anında
// doldurulur. Kullanıcı bunları tarayıcı editöründen (promptlar.html) override edebilir;
// override'lar ayarlar.promptlar altında saklanır. Boşsa aşağıdaki VARSAYILAN kullanılır.

import * as state from "./state.js";

// Her şablon: { ad, aciklama, yerTutucular:[...], metin }. Sıra editör sayfasındaki sıradır.
export const VARSAYILAN = {
  konu: {
    ad: "Konu bulma (7 fikir)",
    sira: "1", hedef: "Claude",
    nezaman: "En başta çalışır. Konu kutusu boşsa Claude projeyi/kanalı analiz edip 7 fikir üretir → operatör birini seçer.",
    aciklama: "Kanalı analiz edip 7 video fikri önerir. {yasak} = zaten yapılmış videoların 'tekrarlama' listesi (otomatik eklenir).",
    yerTutucular: ["{yasak}"],
    metin:
`Merhaba! YouTube kanalım için video içerikleri hazırlıyorum. youtube videosu metni yazacaksın. Bu projedeki tüm video başlık ve metinlerimi detaylı şekilde analiz et. Baştan sona çok detaylı analiz et. zamanımız bol. Şunlara dikkat et: - Hangi konuları işliyorum - Hedef kitlem kimler olabilir - Ton ve üslubum nasıl - Hikaye anlatım tarzım ne - İçeriklerimde öne çıkan temalar neler Bu analizden sonra, mevcut tarzıma ve konularıma uygun ve benzer 7 yeni video fikri öner. Her öneri için: - Video başlığı - Kısa açıklama (ne anlatacağım) - Neden bu konunun kanalıma uyduğunu açıkla. Hazır mısın?{yasak}

Ek olarak, önerdiğin 7 fikri EN SONDA tam olarak şu biçimde de tekrarla (arayüzde seçim yapabilmem için, her fikir için ayrı blok, 7 kez):
###FIKIR###
BASLIK: (video başlığı — kanal dili olan Almanca)
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
NEDEN: (neden kanala uyduğu — TÜRKÇE)
###BITIS###`
  },

  konuYenile: {
    ad: "Farklı fikirler (yenile)",
    sira: "1↻", hedef: "Claude",
    nezaman: "Opsiyonel. Operatör 7 fikri beğenmeyip '↻ Farklı fikirler'e basınca çalışır; öncekilerden farklı 7 fikir üretir.",
    aciklama: "'↻ Farklı fikirler'e basınca çalışır. {liste} = şimdiye dek gösterilen + mevcut kanal videoları (dışlanır).",
    yerTutucular: ["{liste}"],
    metin:
`Bu önerdiğin fikirleri beğenmedim. Şimdi bana TAMAMEN FARKLI 7 yeni video fikri öner. Aşağıdaki başlıklarla aynı ya da onlara benzer OLMASIN, yeni açılar bul:
{liste}

Yine aynı biçimde: her fikir için Video başlığı, Kısa açıklama ve neden kanalıma uyduğu. Ayrıca 7 fikri EN SONDA yine şu biçimde blok blok tekrarla:
###FIKIR###
BASLIK: (video başlığı — kanal dili olan Almanca)
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
NEDEN: (neden kanala uyduğu — TÜRKÇE)
###BITIS###`
  },

  senaryo: {
    ad: "Senaryo yazımı",
    sira: "2", hedef: "Claude",
    nezaman: "Konu seçildikten sonra, aynı Claude sohbetinde çalışır. Seslendirilecek tam metni üretir.",
    aciklama: "Seçilen konu için tam metin (müşterinin birebir promptu). {konuBasi} = seçilen başlık+açıklama. {dil} ve {kelimeMin} de kullanılabilir (istersen metne ekle).",
    yerTutucular: ["{konuBasi}", "{dil}", "{kelimeMin}"],
    metin:
`{konuBasi} senden MİNİMUM {kelimeMin} kelime yazmanı istiyorum — bu alt sınır, bunun altında teslim etme. kübler rossu çok nadir katarak. metnin sadece bir iki yerinde. NASIL KURGULAYACAKSIN ?YAZMA METNİ HEMEN. senden istediklerim şu. ilk 30 saniye özellikle çok önemli. insanlara sonuna kadar izletmemiz lazım. bütün psikolojik teknikleri gözden geçir ve kullanmak istediğini kullan. bir yandan da metin boş ve kendini tekrar eden bir metin olmayacak. sadece kapağı değil içeriği de güzel dolu olan bir içerik olması şart!

tamamdır metin MİNİMUM {kelimeMin} kelime olacak. Bu kesin alt sınır — {kelimeMin} kelimeyi doldurmadan metni bitirme, gerekirse bölümleri derinleştir. yazım hatası yapma. yazım kurallarına dikkat et. yazım hatası yapma. ve bu metin direkt seslendirme yapay zekasına verilecek. bu yüzden çizgiler ya da saçma sapan karakterler kullanma metinde. yazım hatası sakın ama sakın yapma. Artikellere dikkat et. Metinde çocuk, çocuk örneği vs. geçmesin. Sayıları yazı olarak değil sayı olarak yaz. Youtube politikalarına uymayan kelimeleri ve ifadeleri kesinlikle kullanma!

(Metni AYNEN şu iki işaretin arasına yaz, dışına hiçbir şey yazma; sadece seslendirilecek düz metin olsun.)
###METIN###
(seslendirilecek tam metin)
###BITIS###`
  },

  baslik: {
    ad: "Başlık üretimi (6 öneri)",
    sira: "4", hedef: "Gemini",
    nezaman: "Gemini kontrolünden sonra Gemini'ye gider. Senaryo ve editör notuna dayanarak 6 başlık önerisi üretir; operatör 3 tanesini A/B/C seçer.",
    aciklama: "Gemini'ye giden başlık üretimi. {senaryo} = video metni, {geminiNotu} = Gemini editör notu (varsa).",
    yerTutucular: ["{senaryo}", "{geminiNotu}"],
    metin:
`Şimdi projedeki tüm başlıkları baştan sona çok detaylı analiz et. ne anlatılmış neye yer vermiş anla. Nasıl bir cümle yapısı var, nasıl kelimeler kullanılmış ne sıklıkla kullanılmış bunların hepsini analiz et. o başlıklardan yola çıkarak bu video için başlık önerileri ver ingilizce karşılıklarıyla. Maksimum 95 karakter olacak. Vereceğin başlık önerileri metinle alakasız olmasın. Yoksa insanlar videodan çıkar. TAM OLARAK 6 başlık öner — daha fazla daha az değil.{geminiNotu}

(Arayüz için: 6 başlığı tam olarak aşağıdaki biçimde yaz, başka hiçbir şey yazma.)
###BASLIK_1###
(1. başlık — Almanca / ingilizce karşılığı)
###BASLIK_2###
(2. başlık — Almanca / ingilizce karşılığı)
###BASLIK_3###
(3. başlık — Almanca / ingilizce karşılığı)
###BASLIK_4###
(4. başlık — Almanca / ingilizce karşılığı)
###BASLIK_5###
(5. başlık — Almanca / ingilizce karşılığı)
###BASLIK_6###
(6. başlık — Almanca / ingilizce karşılığı)
###BITIS###

---
Video senaryosu (başlık buna uygun olmalı):
{senaryo}`
  },

  baslikPaketi: {
    ad: "A/B/C yayın paketi",
    sira: "4b", hedef: "Gemini",
    nezaman: "Operatör 3 başlık seçtikten sonra Gemini'ye gider. Her başlık için açıklama + kapak yazısı üretir.",
    aciklama: "Seçilen 3 başlık için YouTube açıklaması + kapak fotoğrafı yazısı. {baslikA/B/C} = seçilen başlıklar, {senaryo} = metin, {geminiNotu} = editör notu.",
    yerTutucular: ["{baslikA}", "{baslikB}", "{baslikC}", "{senaryo}", "{geminiNotu}"],
    metin:
`A, B ve C olmak üzere 3 farklı başlık için YouTube yayın paketi hazırla. Her başlık için şunları üret:

1. ACIKLAMA: YouTube video açıklaması — Almanca. İlk 2 cümle merak uyandırsın (arama sonucunda görünen kısım). Sonra 4-5 cümle özet. Yoruma davet et. Emoji ve tire kullanma.
2. KAPAK: Kapak fotoğrafına eklenecek kısa Almanca metin — maksimum 6 kelime, çarpıcı, izleyiciyi tıklatacak kadar merak uyandıran.{geminiNotu}

Başlık A: {baslikA}
Başlık B: {baslikB}
Başlık C: {baslikC}

(Arayüz için: tam olarak aşağıdaki biçimi kullan, başka hiçbir şey yazma.)
###PAKET_A###
###ACIKLAMA###
(Almanca video açıklaması)
###KAPAK###
(kısa kapak yazısı, maks 6 kelime)
###PAKET_B###
###ACIKLAMA###
(Almanca video açıklaması)
###KAPAK###
(kısa kapak yazısı, maks 6 kelime)
###PAKET_C###
###ACIKLAMA###
(Almanca video açıklaması)
###KAPAK###
(kısa kapak yazısı, maks 6 kelime)
###BITIS###

---
Video senaryosu:
{senaryo}`
  },

  gorsel: {
    ad: "Görsel promptları",
    sira: "6", hedef: "Claude",
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır. Gemini'nin kalite raporu {geminiNotu} olarak buraya eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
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
- KADIN DAĞILIMI (KESİN): 1., 6., 11., 16., 21., 26., 31., 36., 41., 46. numaralı sahneler (yani her 5'in ilki) MUTLAKA referans fotoğraftaki gibi yaşlı/orta yaşlı bir kadın portresi içermeli (close-up ya da portrait). Diğer 4 sahne mekan, obje, sembol ya da erkek portresi olmalı. Bu sıralamayı kesinlikle boz.
- Aynı mekanı/kompozisyonu arka arkaya tekrarlama.

Sadece numaralı promptları ver (istersen bölüm başlıklarıyla), başka açıklama yazma.{geminiNotu}`
  },

  geminiKontrol: {
    ad: "Gemini kalite kontrolü",
    sira: "3", hedef: "Gemini",
    nezaman: "Senaryo yazıldıktan HEMEN sonra çalışır. Bu prompt Claude'a DEĞİL, gemini.google.com'a (iç StreamGenerate API) gider. Dönen kalite raporu, ilerideki 'Görsel promptları' adımına {geminiNotu} (editör notu) olarak eklenir.",
    aciklama: "Senaryoyu yayına hazır mı diye denetler; çıktı görsel adımına 'editör notu' olur. {senaryo} = kontrol edilecek metin.",
    yerTutucular: ["{senaryo}"],
    metin:
`Aşağıda Almanca bir YouTube uzun-form anlatı videosunun seslendirme metni var. Yayına hazır mı diye denetle. Her maddeyi şu formatla yaz: [OK] / [UYARI] / [KRİTİK] etiketi, sonra kısa açıklama. Sorun yoksa sadece [OK] yaz.

1. YAZIM VE DİLBİLGİSİ: Almanca yazım hatası, artikel hatası, bozuk cümle var mı? Varsa hatalı ifadeyi ve doğrusunu yaz.
2. DİL SAFLIĞI: Metin baştan sona Almanca mı? Araya karışmış Türkçe, İngilizce ya da başka dilde kelime veya ifade var mı? Varsa tam olarak hangisi?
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
export async function al(anahtar) {
  const a = await state.ayarlar();
  const ov = (a.promptlar || {})[anahtar];
  if (typeof ov === "string" && ov.trim()) return ov;
  return (VARSAYILAN[anahtar] || {}).metin || "";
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
