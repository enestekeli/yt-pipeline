// Bölüm 1 & 3 — claude.ai iç API'si üzerinden senaryo ve görsel prompt üretimi.
// Saf fetch (Yol A, DOM'suz): sayfa bağlamında istek atılır, cookie'ler otomatik gider.
// Proje bağlamı create_conversation_params.project_uuid ile sağlanır.

import * as state from "../lib/state.js";
import * as promptlar from "../lib/promptlar.js";
import * as parsers from "../lib/parsers.js";

const HAZIRLIK_TIMEOUT = 12000;

// --- Kanal formatı (uzun-form Almanca anlatı videosu). Ayarlardan geçersiz kılınabilir. ---
const VARSAYILAN = {
  dil: "Almanca",
  kelimeMin: 3400,
  kelimeMax: 4000,
  gorselAdet: 45 // ~24 dk metin için: her görsel ~30-35 sn ekranda (22 görselde 65 sn çok uzun kalıyordu)
};

async function format() {
  const a = await state.ayarlar();
  return Object.assign({}, VARSAYILAN, (a.format || {}));
}

// Orkestratör de çıktı doğrulaması için aynı formatı okur (beklenen kelime/görsel sayısı).
export { format as formatOku };

// Konu bulma — MÜŞTERİNİN BİREBİR PROMPTU (mehmet). Kanalı analiz edip 15 video fikri önerir
// operatör popup'tan BİRİNİ seçer. Prompt, claude.ai PROJESİNE dayanır (projede geçmiş video
// başlıkları/metinleri ekli) → sistem MUTLAKA o projede koşmalı (ayarlarda Claude Proje URL).
// Sadece arayüzde seçim yapılabilsin diye SONA parse-edilebilir ###FIKIR### blokları eklendi;
// analitik talimat metni müşterinin yazdığıyla aynı. Dönen: { oneriler:[{baslik,aciklama,neden}], oturum }.
export async function konuOnerileri(mevcutBasliklar, oturum) {
  // Önce önceki öneriler (kesilmesin diye öne al), sonra kanal videoları. Limit yüksek tutulur.
  const liste = (mevcutBasliklar || []).slice(0, 400).map((b) => "- " + b).join("\n");
  const yasak = liste
    ? `\n\nÇOK ÖNEMLİ: Aşağıdaki videolar kanalda ZATEN VAR. Bunlarla aynı ya da bunlara çok benzer bir fikir ÖNERME; sadece henüz işlenmemiş, gerçekten YENİ açılar bul:\n${liste}`
    : `\n\nÇOK ÖNEMLİ: Projede zaten var olan videolarla aynı ya da çok benzer fikir ÖNERME; sadece henüz işlenmemiş, gerçekten YENİ açılar bul.`;
  const istek = promptlar.doldur(await promptlar.al("konu"), { yasak });
  const r = await gonder(istek, oturum);
  return { oneriler: fikirAyikla(r.metin), oturum: r.oturum, ham: r.metin };
}

// Kategori etiketini normalize et. Model "VIRAL", "Viral (FOMO)", "3 - VIRAL" gibi varyantlar
// yazabiliyor; arayüz gruplaması sabit üç anahtardan birine ihtiyaç duyar. Tanınmayan değer
// "benzer" sayılır — fikir kaybolmaktansa yanlış grupta görünsün.
function kategoriNormalize(ham) {
  const s = String(ham || "").toUpperCase();
  if (/VIRAL|VİRAL|FOMO/.test(s)) return "viral";
  if (/FARKL|DISINDA|DIŞINDA/.test(s)) return "farkli";
  return "benzer";
}

// ###FIKIR### bloklarından fikir listesi çıkar: [{baslik, aciklama, neden, kategori}]
function fikirAyikla(metin) {
  const oneriler = [];
  const re = /###\s*FIKIR\s*###([\s\S]*?)(?:###\s*BITIS\s*###|###\s*FIKIR\s*###|$)/gi;
  let m;
  while ((m = re.exec(metin)) && oneriler.length < 24) {
    const blok = m[1];
    const al = (et) => { const x = blok.match(new RegExp(et + "\\s*:?\\s*(.+)", "i")); return x ? x[1].trim().replace(/^["'“”*\-\s]+|["'“”*\s]+$/g, "") : ""; };
    const baslik = al("BASLIK");
    if (baslik) oneriler.push({ baslik, aciklama: al("ACIKLAMA"), neden: al("NEDEN"), kategori: kategoriNormalize(al("KATEGORI")) });
  }
  return oneriler;
}

// Farklı 15 fikir daha iste (operatör "↻ Farklı fikirler"e bastığında). Aynı sohbette devam
// eder → Claude öncekileri zaten biliyor; ayrıca tekrarı kesin önlemek için önceki başlıkları
// da açıkça yasaklarız. Dönen: { oneriler:[{baslik,aciklama,neden,kategori}], oturum }.
export async function konuYenile(oncekiBasliklar, oturum) {
  const liste = (oncekiBasliklar || []).slice(-300).map((b) => "- " + b).join("\n") || "(önceki liste alınamadı, yine de daha önce önerdiklerini tekrar etme)";
  const istek = promptlar.doldur(await promptlar.al("konuYenile"), { liste });
  const r = await gonder(istek, oturum);
  const oneriler = fikirAyikla(r.metin);
  return { oneriler, oturum: r.oturum, ham: r.metin };
}

// Senaryo — MÜŞTERİNİN BİREBİR PROMPTU (mehmet). secim: operatörün seçtiği fikir
// {baslik, aciklama} ya da düz konu metni. Talimat müşterinin yazdığıyla birebir; sadece
// otomasyon için çıktı işaretleri (###METIN###/###BITIS###) ve TTS güvenliği notu eklendi.
// oturum = { convId, parentId } | null. Aynı sohbette devam için background bunu job'da saklar.
export async function senaryoYaz(secim, oturum) {
  const f = await format();
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const istek = promptlar.doldur(await promptlar.al("senaryo"), { konuBasi, dil: f.dil, kelimeMin: f.kelimeMin });
  const r = await gonder(istek, oturum);
  const m = r.metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  return { metin: temizle(m ? m[1] : r.metin), oturum: r.oturum };
}

// Gemini'nin bulduğu hataları Claude'a düzelttir — aynı sohbette devam eder.
export async function senaryoDuzelt(geminiNotu, oturum) {
  const f = await format();
  const istek =
`Gemini editörümüz senaryoda bazı sorunlar tespit etti. Lütfen AŞAĞIDAKİ RAPORU dikkate alarak senaryoyu düzelt ve tam metni yeniden yaz. Düzeltmeler dışında metni değiştirme, kelime sayısını koru (minimum ${f.kelimeMin} kelime). Seslendirme karakterleri (tire, yıldız, köşeli parantez vb.) kullanma.

Gemini Raporu:
${geminiNotu}

(Düzeltilmiş metni AYNEN şu iki işaretin arasına yaz, dışına hiçbir şey yazma.)
###METIN###
(düzeltilmiş tam metin)
###BITIS###`;
  const r = await gonder(istek, oturum);
  const m = r.metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  return { metin: temizle(m ? m[1] : r.metin), oturum: r.oturum };
}

// (ESKİ mühendislik promptu — referans için korunuyor, artık kullanılmıyor. Müşteri birebir
// kendi promptunu istedi; kanal formülü bilgisi Claude PROJESİNDE mevcut.)
async function _senaryoYazEski(konu, oturum) {
  const f = await format();
  const istek =
`Sen "Zwischen den Leben" adlı ${f.dil} YouTube kanalı için uzun-form anlatı videosu metni yazan profesyonel bir senaristsin.

KANAL KİMLİĞİ (kanalın kendi tanımı):
"Zwischen den Leben ist ein Zufluchtsort für alle, die ahnen, dass unsere Geschichte nicht mit der Geburt beginnt und nicht mit dem Tod endet. Für jene, die in einem Déjà-vu mehr sehen als einen Zufall und die spüren, dass sie Teil einer viel größeren Reise sind."
Kanalda 119 video var, videolar 15 ile 29 dakika arası, ortalama 22 dakika.
Hedef kitle: 30 yaş üstü, kayıp yaşamış ya da maneviyata ilgi duyan, bilimin yetersiz kaldığını hisseden izleyiciler.

KANALIN EN ÇOK İZLENEN VİDEOLARI (ton ve başlık kalıbı için örnek, konularını TEKRARLAMA):
- Was Notaufnahme-Ärzte nach dem Tod sehen und warum sie es NIEMALS sagen dürfen (41 bin)
- Was du NIEMALS tun darfst, bevor deine Eltern sterben (18 bin)
- Was du NIEMALS in ein Sterbezimmer mitbringen solltest, Pflegepersonal schweigt (13 bin)
- Was Pathologen im Obduktionsraum erleben und warum viele danach den Beruf wechseln
- Was Leichenwäscher in der Dunkelheit hören und niemals erzählen
- Die Seele hört noch 40 Tage, was du in dieser Zeit NIEMALS sagen solltest
- Der schönste Tod, den eine Seele sterben kann, was die Nahtodforschung enthüllt
- Können Verstorbene unsere Gedanken hören, die Antwort, die alles verändert

Bu başlıklardan çıkan kalıplar: (1) bir meslek grubunun sakladığı bilgi, (2) NIEMALS gibi yasaklayıcı bir kelime, (3) somut bir sayı ya da zaman dilimi, (4) "die Antwort/Erkenntnis, die..." biçiminde vaat.
Sık kullanılan kelimeler: NIEMALS, wirklich, Wahrheit, Antwort, Erkenntnis, erschütternd, verstörend, schweigen, Seele.
Meslek grubu havuzu: Bestatter, Leichenwäscher, Pathologen, Notaufnahme-Ärzte, Pflegepersonal, Palliativpfleger, Hospizmitarbeiter, Friedhofswärter, Notfallsanitäter.

ANLATIM İSKELETİ (kanalın çalışan formülü, sırayla uygula):
1. Açılış: iki yoldan birini seç. Ya 2-3 çok kısa çarpıcı cümlelik bir aforizma, ya da izleyiciyi doğrudan sahnenin içine koyan evrensel bir an (örnek kalıp: Es gibt einen Moment, den jede Familie kennt).
2. Sinematik sahne: somut mekan, bir kişi, duyusal detay. İçinde tırnaksız, düz yazılmış bir iç konuşma ya da replik olsun.
3. Tehlike ya da vaat beyanı: sahnedeki kişinin bilmediği şeyi söyle. Kısa ve keskin.
4. Otorite ve suskunluk çerçevesi: Elisabeth Kübler-Ross'u konuya bağla, sonra meslek gruplarının bunu bildiğini ama açıkça konuşmadığını vurgula.
5. Soru bombardımanı: arka arkaya 3 retorik soru.
6. Şematik model: konuyu numaralı ve kesin zaman dilimli bir yapıya oturt. Örnek kalıp: birinci faz sıfır ile 7 dakika, ikinci faz 7 dakika ile 72 saat, üçüncü faz sonrası. Sayılar somut olsun.
7. Kültürler arası kanıt turu: birbiriyle teması olmayan en az 4 gelenekten örnek ver. Her biri için üçünü de yaz: geleneğin kendi terimi, kuralın ne olduğu ve gerekçesi. Sonra hepsinin aynı noktaya çıkmasını vurgula. Bu bölüm metnin inandırıcılık omurgasıdır, kısa tutma.
8. ANA GÖVDE, numaralı kategoriler: 4 kategori kur. Her kategoride şu sabit şablonu izle:
   a) kategori adı ve kuralı,
   b) somut örnek cümleler (tırnaksız, düz),
   c) "Warum ist das gefährlich?" gibi bir soru ve mekanizma açıklaması,
   d) "Das Resultat?" sorusu ve sonucu,
   e) bir vaka anlatısı. Vakayı şöyle aç: şehir ve mevsim ya da yıl, sonra takma isimle kişi. Örnek kalıp: München, Herbst 2019. Eine Frau, nennen wir sie Anna. Detaylar somut olsun: kaç yıllık evlilik, kaç hafta sonra, hangi belirti.
9. Sonuçların katmanları: etkiyi numaralı olarak ayır. Birincisi izleyicinin kendisine, ikincisi ölen kişiye, üçüncüsü aileye ne olduğu. Her katmanı zaman ölçeğine yay: ilk 48 saat, 3 ile 6 ay arası orta vade, ve yıllar süren uzun vade.
10. Çözüm ve doğru yol: aynı şablonla iyileştirici karşılıklar ve başarı vakaları.
11. İstisnalar: en az 2 özel durum. Hassas konularda şefkatli ve yargısız dil kullan.
12. Uyarı işaretleri: numaralı 4 ya da 5 işaret, her biri kısa.
13. Somut ritüel ve alternatifler: birinci adım, ikinci adım diye ilerleyen eylemler. Ucuz ve herkesin yapabileceği somut nesneler kullan (mum yakmak, mektup yazıp yakmak, beyaz bir çiçek koymak gibi).
14. Bilimsel meşruiyet: gerçek araştırmacı, kurum ve teknik isimleri kullan. Bulguyu abartma, sınırını belirt. Mümkünse bulgudan çıkan sayıyı 7. maddedeki kültürel sayıyla kesiştir ve bu örtüşmeyi tesadüf mü diye sor.
15. Kurumsal suskunluğun sebebi: bu bilgi neden yaygın değil? Sistemik ve ekonomik nedenleri göster (kurumların zaman baskısı, maliyet, verimlilik, itibar kaygısı). Komplo dili kurma, gözlem dilinde kal.
16. Suçluluk giderme: izleyici bunu zaten yapmış olabilir. Onu doğrudan rahatlat. Örnek yaklaşım: belki sen de yaptın, kendini suçlama, bilmiyordun, ama artık biliyorsun ve bir dahakine farklı davranabilirsin. Bu paragraf metnin duygusal olarak en önemli anıdır, atlama.
17. İzleyiciye dönüş: konuyu izleyicinin kendi hayatına bağla. Arka arkaya sorular sor. Örnek kalıp: Bunu bilseydin hâlâ erteler miydin? Hâlâ beklerdin miydin? Sorular kısa ve art arda olsun.
18. Final gerçek: konunun özünü 3 ya da 4 kısa cümlede topla. Mümkünse otoriteyi kendi hayatıyla mühürle: Elisabeth Kübler-Ross'un kendi ölümü, yaşı ve son sözleri, kendi öğrettiğinin kanıtı olarak. Bu kapanışa büyük güç veriyor.
19. Kapanış çağrısı: videoyu paylaşma daveti, yoruma yazılacak 2 ya da 3 somut soru, kanal adıyla abone çağrısı ve son bir vurucu paragraf.

ÜSLUP (kanalın imzası, birebir uygula):
- Hitap: izleyiciye "du" biçimiyle seslen. Kanalın başlıkları da bu biçimi kullanıyor. Metnin BAŞINDAN SONUNA kadar aynı hitap biçiminde kal, araya "Sie" karıştırma.
- ÇOK KISA cümleler kur, noktayı bol kullan. Örnek ritim: Die Seele hört alles. Sie fühlt die Emotionen der Lebenden. Sie ist präsent, aber unsichtbar.
- Soru ve cevap ritmi: kısa soru sor, hemen cevapla. Metin boyunca en az 2 kez TEK KELİMELİK soru satırı kullan; satırda sadece o kelime olsun, örneğin: Warum? Bu, ritmi keser ve dikkati toplar.
- Tırnak işareti KULLANMA. Replikleri ve alıntıları düz yaz.
- Numaralandırmayı bol kullan (birinci faz, ikinci kategori, üçüncü adım gibi) ama bunları başlık olarak değil, akan cümle içinde ver.
- Anonim tanıklık tekniğini kullan: anlatıcı olarak bir meslek mensubunun sana anlattığını aktar. Örnek kalıp: Ein Sanitäter sagte mir unter der Bedingung der Anonymität. Bu, metne birinci elden tanıklık hissi katıyor.
- İzleyici simülasyonu: "Stell dir vor" kalıbıyla izleyiciyi senaryonun içine sok. Metin boyunca en az 3 kez kullan.
- Soyut kavramları somut günlük benzetmelerle açıkla. Kanalın sevdiği benzetmeler okul ve mezuniyet, yolculuk ve varış gibi herkesin bildiği şeylerdir.
- Anafora kullan: aynı kalıbı üç kez üst üste tekrarla. Örnek ritim: 20.000 Interviews, 20.000 letzte Gespräche, 20.000 Fenster. Aynı şeyi soru dizilerinde de yap: Was, wenn...? Was, wenn...? Was, wenn...?
- Karşı argümanı karşıla: metnin ortasında bir yerde DURUP izleyicinin aklına gelecek en güçlü itirazı sen sor, sonra cevapla. İtiraz gerçekten güçlü olsun, kolay hedef seçme. Örnek düzey: madem bu böyle, o zaman özgür irademiz var mı? Bu bölüm metnin güvenilirliğini en çok artıran yerdir, atlama.
- Alanın gerçek teknik terimlerini kullan (örneğin Elektroenzephalogramm, Zirbeldrüse gibi) ki uzmanlık hissi doğsun.
- Spesifik sayı, yüzde ve süre ver; belgesel hissi bundan doğuyor.
- Elisabeth Kübler-Ross bu kanalın MERKEZÎ otoritesi. Metnin omurgasında yer alsın, bulgularına düzenli atıf yap.

KATI KURALLAR (metin doğrudan seslendirme yapay zekasına gidecek):
- Metnin tamamı ${f.dil} olacak.
- Yazım ve dilbilgisi hatası yapma, artikellere dikkat et.
- Tire, uzun çizgi, yıldız, madde imi, emoji, tırnak işareti ya da özel karakter kullanma.
- Sayıları rakamla yaz (72, 20, 80 gibi). Saatleri de rakamla ver ama iki nokta üst üste kullanma, seslendirmede net okunacak biçimde yaz: 2 Uhr 47 gibi. Yılları da rakamla yaz.
- Sahne etiketi, bölüm başlığı, köşeli parantez, yönerge yazma. Metin baştan sona akan düz metin olsun.
- Çocuk konusu ya da çocuk örneği geçmesin.
- YouTube politikalarına aykırı ifade kullanma.
- Hedef uzunluk ${f.kelimeMin} ile ${f.kelimeMax} kelime arası. ${f.kelimeMin} kelimenin ALTINA düşme, bu alt sınırdır. TEK PARÇA yaz, bölümlere ayırma.

ÇIKTI BİÇİMİ (tam olarak bu iki işareti kullan, dışına hiçbir şey yazma):
###METIN###
(seslendirilecek tam metin)
###BITIS###

Konu: ${konu}`;
  const r = await gonder(istek, oturum);
  const m = r.metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  return { metin: temizle(m ? m[1] : r.metin), oturum: r.oturum };
}


// Sohbetteki metin bayatladığında araya sokulan güncelleme bloğu.
//
// Neden gerekli: başlık ve görsel promptları "yukarıdaki video metni" diyerek sohbete
// güveniyor. Operatör senaryoyu dashboard'dan düzenlerse sohbetteki sürüm ESKİ kalır —
// seslendirme düzenlenmiş metni okurken görseller eski metne göre planlanıyordu.
function guncelMetinBloku(guncelSenaryo) {
  if (!guncelSenaryo || !String(guncelSenaryo).trim()) return "";
  return `ÖNEMLİ: Metni yayına hazırlarken elden geçirdim. Bu sohbetteki ÖNCEKİ metin sürümü ARTIK GEÇERSİZ. Bundan sonraki bütün adımlarda aşağıdaki GÜNCEL metni esas al.

###GUNCEL_METIN###
${String(guncelSenaryo).trim()}
###BITIS###

`;
}

// Başlık üretimi — senaryonun yazıldığı AYNI sohbette çalışır.
//
// Neden Claude ve neden aynı sohbet: prompt "projedeki tüm başlıkları analiz et" diyor.
// Bu analiz ancak claude.ai PROJESİNDE mümkün — geçmiş video başlıkları/metinleri oraya
// ekli. Gemini'de bu bağlam yoktu, dolayısıyla "10 proje analizinden" grubu aslında
// özgün başlıklardan ayrışmıyordu (müşteri bunu fark etti). Aynı sohbette olduğu için
// senaryo tekrar gönderilmez; Claude onu yukarıda kendisi yazdı.
//
// guncelSenaryo: sohbetteki metin bayatladıysa (operatör düzenlediyse) güncel metin,
// senkronsa null. Çağıran karşılaştırmayı yapar.
// Dönen: { oneriler: [{baslikDe, baslikEn, kapaklar:[{de,en}], kaynak}], oturum }
export async function baslikUret(geminiNotu, oturum, guncelSenaryo) {
  const istek = guncelMetinBloku(guncelSenaryo) + promptlar.doldur(await promptlar.al("baslik"), {
    geminiNotu: geminiNotu ? `\n\nEditör notu (dikkate al): ${geminiNotu}` : ""
  });
  const r = await gonder(istek, oturum);
  return { oneriler: parsers.baslikOnerileriAyristir(r.metin), oturum: r.oturum, ham: r.metin };
}

// guncelSenaryo: bkz. baslikUret — senkronsa null geçilir, prompt sohbetteki metne dayanır.
export async function gorselPromptYaz(guncelSenaryo, geminiNotu, oturum) {
  const f = await format();
  const istek = guncelMetinBloku(guncelSenaryo) + promptlar.doldur(await promptlar.al("gorsel"), {
    adet: f.gorselAdet,
    geminiNotu: geminiNotu ? `\n\nEditör notu (dikkate al): ${geminiNotu}` : ""
  });
  const r = await gonder(istek, oturum);
  return { promptlar: parsers.gorselPromptlariAyristir(r.metin, f.gorselAdet), oturum: r.oturum };
}

// Storyboard panelinden sonradan sahne eklemek icin mevcut seti bozmadan yeni promptlar uretir.
export async function ekGorselPromptYaz(senaryo, mevcutPromptlar, adet, oturum) {
  const sayi = Math.min(20, Math.max(1, Math.round(Number(adet) || 10)));
  // x2'lenmiş [p1,p1,p2,p2,...] yerine unique sahne listesini göster (her 2. eleman)
  const benzersiz = (mevcutPromptlar || []).filter((_, i) => i % 2 === 0);
  const mevcut = benzersiz.slice(-20).map((p, i) => `${i + 1}. ${p}`).join("\n");
  const istek =
    `Yukaridaki video senaryosu icin storyboard'un SONUNA eklenecek tam ${sayi} yeni gorsel promptu yaz. ` +
    "Mevcut kareleri tekrar etme; senaryodaki henuz zayif temsil edilen anlari tamamla. " +
    "Ayni gorsel dilini, karakter tutarliligini ve 16:9 sinematik kompozisyonu koru. " +
    "Yalnizca numarali liste don; her satir tek ve kendi basina kullanilabilir bir Ingilizce gorsel promptu olsun.\n\n" +
    `Mevcut son promptlar:\n${mevcut || "(yok)"}\n\nSenaryo ozeti/baglami:\n${String(senaryo || "").slice(0, 12000)}`;
  const r = await gonder(istek, oturum);
  const promptlar = r.metin.split("\n").map((s) => s.trim())
    .filter((s) => /^\d+[.)]/.test(s)).map((s) => s.replace(/^\d+[.)]\s*/, "").trim()).filter(Boolean);
  if (!promptlar.length) throw new Error("claude: ek gorsel prompt listesi bos dondu");
  return { promptlar: promptlar.slice(0, sayi), oturum: r.oturum };
}

// TTS'e gidecek metni temizle: işaretler, madde imleri, süs karakterleri.
function temizle(s) {
  return String(s || "")
    .replace(/^\s*[\*\-–—•#]+\s*/gm, "")
    .replace(/[*_#`]/g, "")
    .replace(/[–—]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Seslendirilecek TEMİZ anlatım metni. Claude metni iki işaret arasına yazar;
// biz sadece arayı alırız — önsöz/başlık ne olursa olsun dışarıda kalır, atılır.
export async function anlatimYaz(oturum) {
  const istek =
    "Yukarıdaki senaryonun seslendirilecek anlatım metnini üret. Sahne etiketleri, başlıklar, " +
    "köşeli parantezler ve yönergeler OLMASIN; akıcı, doğal, düz konuşma metni olsun. " +
    "Metni AYNEN aşağıdaki iki işaretin arasına yaz; işaretlerin dışına HİÇBİR şey (giriş, açıklama) yazma:\n" +
    "###ANLATIM_BASLA###\n(sadece seslendirilecek metin)\n###ANLATIM_BITIS###";
  const r = await gonder(istek, oturum);
  return { metin: anlatimAyikla(r.metin), oturum: r.oturum };
}

function anlatimAyikla(s) {
  const t = String(s || "");
  const m = t.match(/###\s*ANLATIM_BASLA\s*###([\s\S]*?)###\s*ANLATIM_BITIS\s*###/i);
  let icerik = m ? m[1] : t; // işaret yoksa tüm metne düş
  return icerik
    .trim()
    .replace(/^["'“”«\*#\s]+/, "")
    .replace(/["'“”»\*\s]+$/, "")
    .split("\n").filter((l) => !/^\s*[\[(].*[\])]\s*$/.test(l)).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Scene Planner V2.0 — görsel promptları + SRT cue'larını Claude'a verir,
// her görsel için hangi cue aralığında gösterileceğini planlatır.
// aktifPromptlar: gorsel_haric sonrası kalan aktif promptlar (one per image, no x2).
//
// HER ZAMAN { plan, onarildi, hata } döner — başarısızlıkta plan null olur ve `hata`
// sebebi taşır. Eskiden düz null dönüyordu: neden düştüğü yalnızca service worker
// konsolundan okunabiliyordu, dolayısıyla pratikte hiç görülmüyordu.
export async function scenePlanOlustur(srtMetni, aktifPromptlar) {
  try {
    const gorselSayisi = aktifPromptlar.length;
    const cueler = parsers.srtCuelerAyistir(srtMetni);
    if (!cueler.length) {
      return { plan: null, onarildi: false, hata: "altyazıdan hiç cue çıkarılamadı (SRT boş ya da bozuk)" };
    }
    if (cueler.length < gorselSayisi) {
      return { plan: null, onarildi: false, hata: `altyazıda ${cueler.length} cue var ama ${gorselSayisi} görsel — her görsele en az bir cue düşmüyor` };
    }
    const toplamSn = cueler[cueler.length - 1].end;
    const idealSure = toplamSn / gorselSayisi;
    if (idealSure < 4.5) {
      return { plan: null, onarildi: false, hata: `ortalama sahne ${idealSure.toFixed(1)}s (${Math.round(toplamSn)}s ses / ${gorselSayisi} görsel) — 4.5s alt sınırın altında, görsel sayısı fazla` };
    }

    const maxKlip = (idealSure * parsers.SCENE_MAX_KAT).toFixed(1);
    const gorselListesi = aktifPromptlar
      .map((p, i) => `${i}: ${String(p).slice(0, 80)}`)
      .join("\n");
    const cueListesi = cueler
      .map((c, i) => `${i}: ${c.start.toFixed(0)}s "${c.metin.slice(0, 30)}"`)
      .join("\n");

    // Eşit dağılım TASLAĞI. Claude'a boş sayfa vermek 85 kalemlik bir dağıtım aritmetiğini
    // sıfırdan kurdurmak demekti ve dağılıyordu: gerçek vakada 285 cue'nun tamamını ilk 16
    // görsele yığıp sınır dışına taştı ("image 16: [284,302] out of bounds").
    // Taslak verilince iş "sıfırdan kur" değil "sınırları içeriğe göre KAYDIR" oluyor —
    // model hiçbir şey değiştirmese bile çıktı geçerli kalır.
    const taslak = Array.from({ length: gorselSayisi }, (_, i) => [
      Math.round((i * cueler.length) / gorselSayisi),
      Math.round(((i + 1) * cueler.length) / gorselSayisi)
    ]);
    const ortCue = (cueler.length / gorselSayisi).toFixed(1);

    const anaIstek =
`Assign ${gorselSayisi} images to subtitle cue ranges for a video.

IMAGES (index: visual description):
${gorselListesi}

CUES (index: start→end seconds "narration"):
${cueListesi}

There are ${cueler.length} cues and ${gorselSayisi} images — about ${ortCue} cues per image.

START FROM THIS DRAFT (even split). Your job is to SHIFT the boundaries so each image
covers the narration it depicts. Keep every boundary within a few cues of the draft:
${JSON.stringify(taslak)}

Rules:
- Output a JSON array of [cueStart,cueEnd] pairs, one per image (EXCLUSIVE end: cueEnd = first cue of next image)
- Adjacent images share the boundary: image[i].cueEnd === image[i+1].cueStart
- Image 0 must use cueStart=0; image ${gorselSayisi - 1} must use cueEnd=${cueler.length}
- Cue indexes are 0..${cueler.length - 1}; no cueEnd may exceed ${cueler.length}
- Every image must get at least one cue — the array has exactly ${gorselSayisi} pairs
- Match each image's visual content to the narration that describes it
- Target: each image on screen at least 4.5s and at most ${maxKlip}s (average is ${idealSure.toFixed(1)}s)
- Prioritise content matching over hitting the duration target exactly

Output ONLY the JSON array, no explanation:
[[0,5],[5,12],...]`;

    let sonucArr = null;
    let onarildi = false;
    let oturum = null;
    let oncekiHam = null;
    let oncekiHata = null;

    for (let deneme = 0; deneme < 2 && !sonucArr; deneme++) {
      try {
        const prompt = (deneme === 0 || !oncekiHata)
          ? anaIstek
          : `Your output was invalid. Error: "${oncekiHata}"\nPrevious output: ${oncekiHam}\n\nOutput ONLY the corrected JSON array:`;

        const r = await gonder(prompt, oturum, { thinkingMode: "off", effort: "low" });
        oturum = r.oturum; // aynı sohbette devam → Claude önceki çıktısını görür

        const m = String(r.metin || "").match(/\[\s*\[[\s\S]*?\]\s*\]/);
        if (!m) {
          oncekiHam = String(r.metin || "").slice(0, 300);
          oncekiHata = "cevapta JSON dizisi bulunamadı";
          continue;
        }
        let arr;
        try { arr = JSON.parse(m[0]); } catch (pe) {
          oncekiHam = m[0].slice(0, 300);
          oncekiHata = "JSON ayrıştırılamadı";
          continue;
        }
        // Süre ihlalleri burada onarılır: içerik eşleştirmesi korunur, yalnızca sahne
        // sınırları en yakın uygun cue'ya kaydırılır. Yapısal bozuklukta düzeltme turu atılır.
        const sonuc = parsers.scenePlanDuzelt(arr, cueler, gorselSayisi);
        if (sonuc.plan) {
          sonucArr = sonuc.plan;
          onarildi = sonuc.onarildi;
        } else {
          oncekiHam = m[0].slice(0, 500);
          oncekiHata = sonuc.hata;
        }
      } catch (e) {
        oncekiHata = "istek hatası: " + (e?.message || String(e));
        console.warn("[scenePlan] deneme", deneme + 1, "hatası:", oncekiHata);
      }
    }

    if (!sonucArr) {
      const hata = `2 denemede geçerli plan alınamadı — son hata: ${oncekiHata || "bilinmiyor"}`;
      console.warn("[scenePlan]", hata, "| ham:", oncekiHam);
      return { plan: null, onarildi: false, hata };
    }

    if (onarildi) console.log("[scenePlan] süre ihlalleri onarıldı — sahne sınırları en yakın uygun cue'ya kaydırıldı");
    return {
      plan: {
        scenePlanVersion: 1,
        plan: sonucArr.map((p, i) => ({ imageIndex: i, cueStart: p[0], cueEnd: p[1] }))
      },
      onarildi,
      hata: null
    };
  } catch (e) {
    // Buraya düşmek beklenmedik bir çökme demek; sebebi yutulmasın, çağıran loglayabilsin.
    return { plan: null, onarildi: false, hata: "beklenmedik hata: " + (e?.message || String(e)) };
  }
}

// Config: ayarlardan claude seçimlerini oku.
// claude.projectUuid → belirli bir projede üret (opsiyonel)
// claude.model       → model kimliği (varsayılan claude-sonnet-5)
async function secim() {
  const a = await state.ayarlar();
  return (a.claude) || {};
}

async function gonder(mesaj, oturum, opts = {}) {
  const cfg = await secim();
  const tabId = await claudeTabHazirla();
  const [enjekte] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    args: [mesaj, cfg.projectUuid || null, cfg.model || "claude-sonnet-5",
           (oturum && oturum.convId) || null, (oturum && oturum.parentId) || null,
           opts.thinkingMode || "auto", opts.effort || "medium"],
    func: sayfadaClaudeGonder
  });
  const r = enjekte?.result;
  if (!r) throw new Error("claude: enjeksiyon sonucu boş");
  if (!r.ok) {
    const ipucu = r.ham ? ` | ham(ilk 300): ${r.ham.slice(0, 300)}` : "";
    throw new Error(`claude: ${r.hata}${ipucu}`);
  }
  return { metin: r.metin, oturum: { convId: r.convId, parentId: r.parentId } };
}

// Canary: KREDİ HARCAMAZ, mesaj göndermez. Yalnızca bağımlı olduğumuz sözleşmeyi doğrular:
// oturum canlı mı, `lastActiveOrg` çerezi hâlâ o adla duruyor mu, organizations ucu hâlâ
// beklediğimiz şekli döndürüyor mu. Bunlardan biri değişirse senaryo adımı ilk çağrıda
// patlıyor — üstelik akışın ortasında. Canary bunu ÖNCEDEN söyler.
export async function saglik() {
  try {
    const tabId = await claudeTabHazirla();
    const [enj] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaClaudeSaglik });
    return enj?.result || { ok: false, tani: "enjeksiyon sonucu boş" };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

export function sayfadaClaudeSaglik() {
  return (async () => {
    try {
      const cookieOku = (ad) => {
        const m = document.cookie.match(new RegExp("(^|;\\s*)" + ad + "=([^;]*)"));
        return m ? decodeURIComponent(m[2]) : null;
      };
      const org = cookieOku("lastActiveOrg");
      if (!org) return { ok: false, tani: "lastActiveOrg çerezi yok — giriş düşmüş ya da çerez adı değişmiş" };
      const r = await fetch("/api/organizations", { credentials: "include" });
      if (r.status === 401 || r.status === 403) return { ok: false, tani: "oturum: claude.ai girişi düşmüş (HTTP " + r.status + ")" };
      if (!r.ok) return { ok: false, tani: "organizations ucu HTTP " + r.status };
      const j = await r.json();
      if (!Array.isArray(j) || !j.length) return { ok: false, tani: "organizations beklenen dizi şeklinde değil" };
      // Eşleşmezse BAŞARISIZ. Üretim isteği org'u doğrudan URL'ye koyuyor
      // (/api/organizations/${org}/chat_conversations/...), yani bayat bir org canary'yi
      // yeşil gösterip senaryo adımında patlıyordu. Canary'nin bütün amacı bunu önceden
      // yakalamak; "listede yok" deyip yeşil kalmak kendi amacını çürütüyordu.
      if (!j.some((o) => o && o.uuid === org)) {
        return { ok: false, tani: `aktif org organizations listesinde yok — lastActiveOrg çerezi bayat (${j.length} organizasyon görüldü)` };
      }
      return { ok: true, tani: `${j.length} organizasyon · aktif org eşleşti` };
    } catch (e) {
      return { ok: false, tani: String((e && e.message) || e) };
    }
  })();
}

async function claudeTabHazirla() {
  const mevcut = await chrome.tabs.query({ url: "https://claude.ai/*" });
  if (mevcut.length) return mevcut[0].id;
  const yeni = await chrome.tabs.create({ url: "https://claude.ai/new", active: false });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(dinle);
      reject(new Error("claude sekmesi zamanında yüklenmedi (giriş yapılmamış olabilir)"));
    }, HAZIRLIK_TIMEOUT);
    function dinle(id, info) {
      if (id === yeni.id && info.status === "complete") {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(dinle);
        setTimeout(resolve, 600);
      }
    }
    chrome.tabs.onUpdated.addListener(dinle);
  });
  return yeni.id;
}

// --- Sayfa bağlamında çalışır (MAIN world). ---
// convIdIn/parentIdIn verilirse AYNI sohbette devam eder; yoksa yeni sohbet açar.
function sayfadaClaudeGonder(mesaj, projectUuid, model, convIdIn, parentIdIn, thinkingMode, effort) {
  return (async () => {
    try {
      const ck = document.cookie;
      const cookieOku = (ad) => {
        const m = ck.match(new RegExp("(?:^|; )" + ad + "=([^;]+)"));
        return m ? decodeURIComponent(m[1]) : "";
      };
      const org = cookieOku("lastActiveOrg");
      const dev = cookieOku("anthropic-device-id");
      if (!org) return { ok: false, hata: "oturum: Claude girişi bulunamadı (org yok)" };

      const uuid = () => crypto.randomUUID();
      const convId = convIdIn || uuid();
      const asstId = uuid();

      const body = {
        prompt: mesaj,
        timezone: "Europe/Istanbul",
        locale: "en-US",
        model: model,
        effort: effort || "medium",
        thinking_mode: thinkingMode || "auto",
        tools: [],
        turn_message_uuids: { human_message_uuid: uuid(), assistant_message_uuid: asstId },
        attachments: [],
        files: [],
        sync_sources: [],
        rendering_mode: "messages"
      };
      if (convIdIn) {
        // Var olan sohbete devam
        body.parent_message_uuid = parentIdIn;
      } else {
        // Yeni sohbet (proje bağlamıyla)
        const ccp = {
          name: "", model: model, include_conversation_preferences: true,
          paprika_mode: null, compass_mode: null, tool_search_mode: "auto", is_temporary: false
        };
        if (projectUuid) ccp.project_uuid = projectUuid;
        body.create_conversation_params = ccp;
      }

      const url = `https://claude.ai/api/organizations/${org}/chat_conversations/${convId}/completion`;
      const headers = {
        "content-type": "application/json",
        "accept": "text/event-stream",
        "anthropic-client-platform": "web_claude_ai"
      };
      if (dev) headers["anthropic-device-id"] = dev;

      const res = await fetch(url, { method: "POST", credentials: "include", headers, body: JSON.stringify(body) });
      const ham = await res.text();
      if (res.status === 401 || res.status === 403) return { ok: false, hata: "oturum: Claude yetki hatası (" + res.status + ")" };
      if (!res.ok) return { ok: false, hata: `HTTP ${res.status}`, ham };

      const akis = sseMetin(ham);
      // SSE hataları HTTP 200'den SONRA gelir; yukarıdaki res.ok kontrolü onları göremez.
      // Kırpılmış bir cevabı tam cevaptan ayırt etmeden kabul etmek, yarım senaryonun
      // seslendirmeye kadar ilerleyip kredi harcamasına yol açıyordu.
      if (akis.hataTipi) {
        if (akis.hataKodu === "wiggle_container_in_use" || /Another response is already running/i.test(akis.hataMesaji || "")) {
          return { ok: false, hata: "oturum: Claude aynı sohbette hâlâ yanıt üretiyor; mevcut yanıt bitince tekrar dene", ham };
        }
        const kod = akis.hataKodu ? `/${akis.hataKodu}` : "";
        return { ok: false, hata: `claude akış hatası (${akis.hataTipi}${kod}): ${akis.hataMesaji || "ayrıntı yok"}`, ham };
      }
      if (!akis.metin) return { ok: false, hata: "metin çıkarılamadı (SSE formatı beklenenden farklı)", ham };
      if (akis.kirpildi) {
        return { ok: false, hata: `claude cevabı kırpıldı (stop_reason: ${akis.kirpildi}) — ${akis.metin.length} karakter alındı, metin yarım`, ham };
      }
      return { ok: true, metin: akis.metin, convId, parentId: asstId };

      // SSE stream'inden metni topla. Olası şekilleri savunmacı biçimde dener.
      // Metnin yanında AKIŞIN SAĞLIĞINI da döndürür: hata event'i ve stop_reason.
      function sseMetin(raw) {
        let out = "";
        let hataTipi = null, hataMesaji = null, hataKodu = null, kirpildi = null;
        for (const line of raw.split("\n")) {
          const t = line.trim();
          if (!t.startsWith("data:")) continue;
          const js = t.slice(5).trim();
          if (!js || js === "[DONE]") continue;
          let o;
          try { o = JSON.parse(js); } catch { continue; }
          if (o.type === "error" || o.error) {
            const e = o.error || o;
            hataTipi = hataTipi || String(e.type || "error");
            hataMesaji = hataMesaji || String(e.message || "");
            hataKodu = hataKodu || String((e.details && e.details.error_code) || e.error_code || "");
            continue;
          }
          // message_delta.stop_reason: "end_turn" normal bitiş; "max_tokens" kırpılma.
          const sr = (o.delta && o.delta.stop_reason) || o.stop_reason;
          if (typeof sr === "string" && sr && sr !== "end_turn" && sr !== "stop_sequence") kirpildi = sr;
          if (typeof o.completion === "string") out += o.completion;
          else if (o.delta && typeof o.delta.text === "string") out += o.delta.text;
          else if (o.type === "content_block_delta" && o.delta && typeof o.delta.text === "string") out += o.delta.text;
          else if (Array.isArray(o.content)) {
            for (const c of o.content) if (c && typeof c.text === "string") out += c.text;
          }
        }
        return { metin: out.trim(), hataTipi, hataMesaji, hataKodu, kirpildi };
      }
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}
