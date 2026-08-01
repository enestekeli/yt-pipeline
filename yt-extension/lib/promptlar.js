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
`{konuBasi} senden 3 4 bin kelime arası yazmanı istesem nasıl kurgulayacaksın? kübler rossu çok nadir katarak. metnin sadece bir iki yerinde. NASIL KURGULAYACAKSIN ?YAZMA METNİ HEMEN. senden istediklerim şu. ilk 30 saniye özellikle çok önemli. insanlara sonuna kadar izletmemiz lazım. bütün psikolojik teknikleri gözden geçir ve kullanmak istediğini kullan. bir yandan da metin boş ve kendini tekrar eden bir metin olmayacak. sadece kapağı değil içeriği de güzel dolu olan bir içerik olması şart!

tamamdır metin 3 4 bin kelime arası olsun. yazım hatası yapma. yazım kurallarına dikkat et. yazım hatası yapma. ve bu metin direkt seslendirme yapay zekasına verilecek. bu yüzden çizgiler ya da saçma sapan karakterler kullanma metinde. yazım hatası sakın ama sakın yapma. Artikellere dikkat et. Metinde çocuk, çocuk örneği vs. geçmesin. Sayıları yazı olarak değil sayı olarak yaz. Youtube politikalarına uymayan kelimeleri ve ifadeleri kesinlikle kullanma!

(Metni AYNEN şu iki işaretin arasına yaz, dışına hiçbir şey yazma; sadece seslendirilecek düz metin olsun.)
###METIN###
(seslendirilecek tam metin)
###BITIS###`
  },

  baslik: {
    ad: "Başlık üretimi",
    sira: "4", hedef: "Claude",
    nezaman: "Gemini kontrolünden sonra, aynı Claude sohbetinde çalışır. Metne uygun başlık üretir.",
    aciklama: "Metin yazıldıktan sonra aynı sohbette başlık önerileri. Yer tutucu yok.",
    yerTutucular: [],
    metin:
`Şimdi projedeki tüm başlıkları baştan sona çok detaylı analiz et. ne anlatılmış neye yer vermiş anla. Nasıl bir cümle yapısı var, nasıl kelimeler kullanılmış ne sıklıkla kullanılmış bunların hepsini analiz et. o başlıklardan yola çıkarak bana bu video için başlık önerileri ver ingilizce karşılıklarıyla. Maksimum 95 karakter olacak. Vereceğin başlık önerileri metinle alakasız olmasın. Yoksa insanlar videodan çıkar.

(Arayüz için: en iyi bulduğun başlığı ###BASLIK### altına, diğer adayları ###ALTERNATIFLER### altına her biri ayrı satırda yaz. Başka hiçbir şey yazma.)
###BASLIK###
(en iyi tek başlık)
###ALTERNATIFLER###
(diğer adaylar, her biri ayrı satırda)
###BITIS###`
  },

  gorsel: {
    ad: "Görsel promptları",
    sira: "6", hedef: "Claude",
    nezaman: "Yayın paketinden sonra, aynı Claude sohbetinde çalışır. Gemini'nin kalite raporu {geminiNotu} olarak buraya eklenir. Çıktı promptlar Flow'a gidip görselleri üretir.",
    aciklama: "Sahne görselleri için promptlar. Projedeki referans görselleri STİL kaynağı olarak kullanır. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa eklenir).",
    yerTutucular: ["{adet}", "{geminiNotu}"],
    metin:
`Projeye eklediğim referans görselleri analiz et. Bunlar STİL referansıdır: eskitilmiş arşiv fotoğrafı estetiği, grainy film texture, soft natural light, soluk ve sepiye çalan renk paleti, yaklaşık 1960 ile 1980 arası dönem. Renk paletini, dokuyu ve o eskiliği iyice incele; üreteceğin promptlara bu stili birebir yansıt.

Yukarıdaki video metni için sahne sahne görsel üretim promptu yaz, tam olarak {adet} tane. Promptlar İNGİLİZCE olacak (görsel motorları İngilizceyi doğru anlıyor; Almanca yazma). Her promptu "1. ", "2. " diye numaralandır, her biri tek satır olsun; başka hiçbir açıklama yazma.

KURALLAR:
- Promptlar videonun metnini BAŞTAN SONA sırayla takip etsin: açılış sahnesinden kapanışa doğru ilerle, aynı mekanı ya da kompozisyonu arka arkaya tekrarlama.
- İlk 5 prompt videonun açılışını ve hook'unu görselleştirsin; en çarpıcı, en atmosferik olanlar bunlar olsun.
- Gerçekçi fotoğraf olsun: çizim, illüstrasyon, 3D render ya da fantastik öğe yok. Fotoğraf gibi dursun ama kenarlarda beyaz boşluk olmasın, doku kenara kadar sürsün (full bleed).
- Görselde yazı, altyazı, pano yazısı olmasın. Çocuk ya da çocuk örneği olmasın.
- Her 5 promptun 4'ü kadınsız olsun (mekan, obje ya da konu odaklı), yalnızca 1'inde kadın olsun.
- Her promptun sonunda mutlaka şu ifadeler geçsin: grainy film texture, soft natural light, aged archival photograph, full bleed image, no white border, photorealistic.{geminiNotu}`
  },

  yayinPaketi: {
    ad: "Yayın paketi (kapak+açıklama+post)",
    sira: "5", hedef: "Claude",
    nezaman: "Başlıktan sonra, aynı Claude sohbetinde çalışır. Kapak görseli promptu, video açıklaması ve topluluk gönderisini üretir.",
    aciklama: "Kapak görseli promptu, video açıklaması ve topluluk gönderisi. Yer tutucu yok.",
    yerTutucular: [],
    metin:
`Yukarıdaki metin ve başlık için yayın paketini hazırla.

1) KAPAK GÖRSELİ PROMPTU: videonun konusunu güçlü biçimde betimleyen, akıllıca düşünülmüş bir kapak görseli için görsel üretim promptu. İngilizce yaz. Stil: vintage old archival photograph, grainy film texture, soft natural light, aged photo texture, full bleed image, no white border, photorealistic. Görselde yazı olmasın, çocuk olmasın. Tek bakışta konuyu anlatsın ve merak uyandırsın.

2) VİDEO AÇIKLAMASI: YouTube açıklama metni. Almanca. İlk 2 cümle merak uyandırsın (arama sonucunda görünen kısım). Sonra videonun ne anlattığını 4 ya da 5 cümleyle özetle. Sonunda yoruma davet. Emoji kullanma, tire kullanma.

3) TOPLULUK GÖNDERİSİ: kanalın topluluk sekmesinde paylaşılacak kısa yazı. Almanca. Merakı en üst düzeye çıkarsın, videoyu izlemeye çeksin. En fazla 4 cümle.

ÇIKTI BİÇİMİ (tam olarak, dışına hiçbir şey yazma):
###KAPAK###
(İngilizce kapak görseli promptu, tek paragraf)
###ACIKLAMA###
(Almanca video açıklaması)
###POST###
(Almanca topluluk gönderisi)
###BITIS###`
  },

  geminiKontrol: {
    ad: "Gemini kalite kontrolü",
    sira: "3", hedef: "Gemini",
    nezaman: "Senaryo yazıldıktan HEMEN sonra çalışır. Bu prompt Claude'a DEĞİL, gemini.google.com'a (iç StreamGenerate API) gider. Dönen kalite raporu, ilerideki 'Görsel promptları' adımına {geminiNotu} (editör notu) olarak eklenir.",
    aciklama: "Senaryoyu yayına hazır mı diye denetler; çıktı görsel adımına 'editör notu' olur. {senaryo} = kontrol edilecek metin.",
    yerTutucular: ["{senaryo}"],
    metin:
`Aşağıda Almanca bir YouTube uzun-form anlatı videosunun seslendirme metni var. Yayına hazır mı diye denetle. Sırayla şu kontrolleri yap ve KISA maddelerle raporla:

1. YAZIM VE DİLBİLGİSİ: Almanca yazım hatası, artikel hatası, bozuk cümle var mı? Varsa hatalı ifadeyi ve doğrusunu yaz.
2. DİL SAFLIĞI: Metin baştan sona Almanca mı? Araya karışmış Türkçe, İngilizce ya da başka dilde kelime veya ifade var mı? Varsa tam olarak hangisi?
3. SESLENDİRME UYGUNLUĞU: Tire, uzun çizgi, yıldız, madde imi, tırnak işareti, emoji, sahne etiketi ya da köşeli parantez kalmış mı?
4. YOUTUBE POLİTİKASI: Politika ihlali riski taşıyan kelime, ifade ya da iddia var mı? Çocuktan söz ediliyor mu?
5. HİTAP TUTARLILIĞI: Metin baştan sona aynı hitap biçiminde mi (du ya da Sie karışmış mı)?
6. TEKRAR: Aynı cümle, fikir ya da anlatım gereksizce tekrar ediyor mu? Hangi bölümler?
7. MANTIK: Kendi içinde çelişen, tutarsız ya da saçma bir yer var mı?
8. AÇILIŞ GÜCÜ: İlk paragraf izleyiciyi tutacak kadar somut ve merak uyandırıcı mı?
9. GÖRSEL POTANSİYELİ: Görselleştirilmesi en güçlü 3 sahne hangileri?

Sorun bulamadığın maddeyi tek kelimeyle geç. Metni yeniden yazma, sadece rapor ver.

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
