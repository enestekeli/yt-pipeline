// Kanal formatı (uzun-form anlatı videosu). Ayarlardan geçersiz kılınabilir.
//
// claude.js içinde yaşıyordu; Faz 1'de aynı adımları Gemini de yapabildiği için ortak
// yere taşındı. İki adapter'ın ayrı varsayılan tutması, format değişince birinin
// eskide kalması demekti.
//
// BURASI KANAL DİLİNİN TEK VARSAYILANI. Ekranlar bu nesneyi import eder, kendi
// kopyasını yazmaz: "Almanca" üç ayrı yerde sabitken kanal İngilizceye geçtiğinde
// ayar kutusu boş bırakılan her yol sessizce eski dile düşüyordu.

import * as state from "./state.js";

export const VARSAYILAN = {
  dil: "İngilizce",
  kelimeMin: 3400,
  kelimeMax: 4000,
  gorselAdet: 45, // YEDEK: kelimeBasinaKare kapalıysa ya da metin yoksa kullanılır
  // Görsel sayısı metnin UZUNLUĞUNDAN türer, sabit sayıdan değil. 0 yazılırsa devre dışı
  // kalır ve gorselAdet kullanılır. Kanal kimliğinden bağımsız üretim mekaniğidir.
  kelimeBasinaKare: 45,
  // Flow çarpanı: her prompt kaç kez üretilsin. 2 = iki varyant üret, operatör birini eler.
  // Test işlerinde bu ayara bakılmaz; çarpan her zaman 1'dir.
  flowCarpan: 2,
  // Kanal-spesifik açıklama sonu metni. Tıbbi kanalda disclaimer olabilir; Bible kanalında
  // varsayılan boş kalır ki kimlikler birbirine karışmasın.
  sorumlulukReddi: "",
  // Anlatıcı kimliği — SABİT ve tek kaynak. Senaryo promptu Claude'a "kendini tanıt" demiyor
  // ama proje bağlamında (referans kanalların stil analizi) örnek persona adları duruyor;
  // isim verilmezse model oradan bir isim ödünç alıyor. v0.52'de tam bu yüzden bir video
  // "doctor Aries Smith" diye tanıttı kendini — bu, referans aldığımız GERÇEK bir kanalın
  // (Dr. Ares Senior / "Ares Smith Sr.") kendi kimliği, taklit riski taşıyordu.
  persona: "Dr. Ernest Clyde",
  // personaAktif: false → senaryo promptuna persona talimatı enjekte edilmez (anonim anlatıcı).
  // Bazı nişlerde (ör. Bible/hidden meaning kanalları) persona güven değil mesafe yaratır.
  personaAktif: false,
  // kanalStil: kanalın niş/format/görsel stilini açıklayan serbest metin. Boşsa promptlara
  // hiçbir şey eklenmez. Dolu ise konu/senaryo/gorsel promptlarının en üstüne blok olarak
  // enjekte edilir — nişi değiştirmek için sadece bu alanı güncellemek yeterli.
  // Aşağıdaki metin iki referans kanalın (@discernmentmadeclear, @deepmadesimple)
  // başlıkları, video kareleri ve izlenme dağılımı incelenerek yazıldı. Discernment
  // 45 bin aboneyle 265 bine çıkıyor (paketleme kazanıyor), Deep Made Simple 262 bin
  // aboneyle çoğu videoda 10 binde kalıyor (derinlik kitleyi tutuyor ama taşımıyor) —
  // bu yüzden formül birincinin kancasını, ikincinin gövdesini alıyor.
  kanalStil:
`Kanal: İngilizce Bible çalışma kanalı. Formül iki kanalın birleşimi:
@discernmentmadeclear'ın merak boşluğu + @deepmadesimple'ın kelime derinliği.

İZLEYİCİ: İncil'i yıllardır okuyan ama "bunu hiç böyle düşünmemiştim"
duygusunu arayan yetişkin. Yeni başlayan değil. Vaaz dinlemeye değil,
BİR ŞEY ÖĞRENMEYE geliyor.

VİDEO FORMÜLÜ:
1. Herkesin bildiği bir ayet, sahne ya da nesne alınır.
2. İçindeki tuhaflık sorulur: neden horoz? neden Havva'ya? neden iki kez vurdu?
   Bu soru ilk 30 saniyede sorulur ve cevabı geciktirilir.
3. Orijinal İbranice/Yunanca kelimeye inilir. Kelimenin kök anlamı,
   Kutsal Kitap'ın başka yerlerinde nasıl kullanıldığı, çeviride ne kaybolduğu
   somut olarak gösterilir. Bu bölüm videonun kalbidir, geçiştirilmez.
4. Tarihsel/kültürel bağlam eklenir (birinci yüzyıl adeti, Yahudi geleneği).
5. Bulunan anlam izleyicinin bugünkü hayatına bağlanır.

TON: saygılı, sakin, meraklı. Akademik ama sade. Vaaz verme, bağırma,
korkutma YOK. Mezhep tartışmasına, siyasete ve kıyamet tarihi vermeye ASLA girme.
İddialar kaynağa dayansın; "bilim adamları diyor ki" gibi belirsiz otorite kullanma.
Emin olunmayan yerde "metin bunu söylemiyor" demek serbesttir ve güven verir.

GÖRSEL DÜNYA: krem/parşömen kağıt üzerine suluboya. Sıcak toprak paleti
(okra, yanık siena, hardal, zeytin, kum), ikincil soluk mavi, vurgu kehribar.
Yarı gerçekçi figürler, dönem kıyafeti, yüzlerde okunaklı duygu.
Kenarlar kağıda solarak biter. Fotoğraf, 3D, çizgi roman ve modern illüstrasyon YOK.

YASAK: Metinde çocuktan söz etme, görselde çocuk/bebek gösterme — hiçbir istisnası yok.
Tanrı'yı insan olarak resmetme. Kan/işkence gösterme. Tarih verme (kıyamet, ikinci geliş).
Bağış/para isteme.`,

  // --- KANALA ÖZGÜ İÇERİK, ŞABLONDAN AYRILDI ---
  // Aşağıdaki üç alan promptların İÇİNDE sabit yazılıydı. Kanal değiştirmek, ölçülmüş
  // mekanikleri (çapa, sıralama, dağıtım, parse biçimi) da riske atarak koca promptu
  // elden geçirmek demekti. Artık ayrım net: prompt şablonu MEKANİĞİ tutuyor, bu alanlar
  // KANALIN KİMLİĞİNİ. Kullanıcı buraları serbestçe değiştirir, mekanikler korunur.
  // Boş bırakılan alan prompta hiçbir şey eklemez.

  // Görselin dünyası: ortam, palet, teknik, ışık. "Ne çizilecek" değil, "nasıl görünecek".
  gorselStil:
`Kare İKİ KATMANDIR: altta suluboya resim, üstünde ayrı bir tipografi katmanı. İkisi
birbirine karışmaz — yazı resmin içine boyanmaz, resmin ÜSTÜNE biner.

RESİM KATMANI
Zemin: SAF BEYAZ. Resim çerçeveye çarpmaz; kenarları yırtık suluboya kağıdı gibi düzensiz,
tırtıklı biter ve beyaza karışır. Kutu, çerçeve, dış gölge yok.
Palet: sıcak toprak — okra, kum, açık kahve, yanık siena, soluk zeytin. Gölgelerde ve
kumaşlarda soluk gri-mavi. Altın/kehribar yalnızca gerçekten parlayan şeyde (ışık, yağ,
alev, kandil). Doygun kırmızı, neon ve saf siyah yok.
Teknik: ıslak suluboya yıkamaları, üstünde ince kahverengi mürekkep çizgi çalışması.
Arka plandaki figürler ve mimari bilerek soluk ve atmosferik; ön plan net. Dijital vektör,
3D render, kalın eşit kontur yok.
İnsanlar: yarı-gerçekçi YETİŞKİNLER, yüzlerde okunaklı duygu. Dönem kıyafeti: keten tunik,
yün pelerin, başörtü. Yaşlı figür serbest, ÇOCUK VE BEBEK YASAK. Kimliksiz genel kişiler;
gerçek bir kişiye ya da tanınmış bir tabloya benzetme.
Işık: tek yönlü sıcak ışık, altın saat; kandil/lamba varsa sıcak nokta ışık.

TİPOGRAFİ KATMANI — İKİ AYRI SES VAR, KARIŞTIRMA:
1) ETİKET SESİ — KOYU LACİVERT, kalın, sıkışık SANS-SERIF BÜYÜK HARF.
   Nerede: panel adları, kıyas etiketleri, köşe konum notu, vurucu tek satır.
   Ör. "MY GREAT ONE", "LOOKED THROUGH" / "LOOKED AT", "NOT A TEACHER".
   Uzaktan okunur, tereddütsüz, süssüz.
2) AYET SESİ — SICAK KEHRİBAR/KAHVE, zarif İTALİK EL YAZISI (script), satırlara bölünmüş.
   Nerede: YALNIZCA birebir alıntılanan ayet metni. Altında küçük harf aralıklı referans
   (ör. "MATTHEW 23:8-10"). İçindeki tek anahtar ifade daha koyu/altın olabilir.
   Bu ses sakin ve saygılıdır; lacivert etiket sesiyle aynı karede nadiren bulunur.
Diğer öğeler:
- Orijinal dildeki kelime (İbranice/Yunanca): büyük, LACİVERT, fırça/el yazısı hissinde —
  matbaa harfi gibi değil.
- Kelime basamağı: alt alta dizilmiş sepya serif caps kelimeler + aralarında yukarı bakan
  ALTIN ok (ör. TEACHER → FATHER → RABBI). Kavram hiyerarşisi bununla anlatılır.
- El çizimi lacivert öğeler: fırça oku, altı çizen kavis, elle çizilmiş oval çerçeve, panel
  arası ince dikey ayraç. Aksan olarak küçük ALTIN çift eğik çizgi.
- Parşömen şerit/bayrak üzerine yazılmış etiket de kullanılır (ör. "AD 30").`,

  // Kare çeşitleri ve hangi kareyi ne zaman kullanacağı. Harf etiketleri (A, B, C…)
  // yalnızca BURADA tanımlı; şablon onlara isimle atıfta bulunmaz, o yüzden tipleri
  // tamamen değiştirmek serbesttir — seçim kuralları da bu metnin içinde durur.
  sahneTipleri:
`A. ANLATI SAHNESİ: olayın geniş sahnesi — birden fazla figür, mekan, eylem. Dramatik anı
yakala, öncesini ya da sonrasını değil.
B. YAKIN PLAN PORTRE: tek bir yüz, kadrajın büyük kısmını kaplayan, duygusu net. Metin bir
kişinin iç halinden söz ediyorsa.
C. KELİME AÇIMI — İMZA KARESİ. Kelime ASLA boş kartta tek başına durmaz, hep görsel bir
ilişkiyle gelir. Üç kalıptan birini seç:
  C1 sahne+ok: kelimenin anlamını canlandıran küçük suluboya sahne; üstünde büyük lacivert
     fırça yazısıyla orijinal kelime, sahneye inen lacivert el çizimi ok, altında lacivert
     kalın caps karşılığı ya da düzeltmesi (ör. "NOT A TEACHER").
  C2 basamak: alt alta dizilmiş lacivert serif caps kelimeler ve aralarında yukarı bakan
     ALTIN ok (ör. TEACHER → FATHER → RABBI); yanda konuyla ilgili tek figür, üstte yumuşak
     altın ışık yıkaması. Hiyerarşi ya da yükseliş anlatılıyorsa.
  C3 radyal harita: ortada daire içinde orijinal harfler (ör. בָּרַךְ), ondan dışa çıkan ince
     lacivert çizgilerle 3 daire daha; her dairede kelimenin bir kullanımını gösteren küçük
     çizim (diz, yiyecek sepeti, deve). Zemin amber-lacivert suluboya yıkaması. Bir kelimenin
     anlam YELPAZESİ anlatılıyorsa.
D. AYET KARTI: ayet ortada, satırlara bölünmüş; içindeki TEK anahtar ifade kehribar-altın,
gerisi lacivert. Altında küçük referans. Arkada çok soluk mimari öğe ya da botanik dal.
E. KONUŞMA KURDELESİ: sahne + konuşanın ağzından çıkıp kıvrılan soluk mavi kurdeleler,
üstlerinde söylenen sözler. Diyalog ya da vaat anlatılıyorsa. En fazla 4 kurdele.
F. ÇOK PANEL / KIYAS: 2-3 suluboya vinyet yan yana, aralarında ince dikey ayraç; her
panelin ÜSTÜNDE ya da altında lacivert kalın caps tek-iki kelimelik etiket. İsteğe bağlı:
hepsini saran elle çizilmiş oval, köşelerde altın çift eğik çizgi, ve en altta tek satır
KEHRİBAR SERIF caps sonuç cümlesi (ör. "STAY OUT OF ALL THREE"). Aynı kelimenin farklı
bağlamları ya da iki okumanın farkı için.
G. KAVRAM DİYAGRAMI: neredeyse boş kağıt; birkaç ince el çizimi ok, iki soluk bant, yanında
el yazısıyla tek cümle ve altında kehribar vurgu. Soyut ilişkiyi anlatır. Figür yok.
H. MEKAN VE YOLCULUK: kuşbakışı ya da geniş manzara — çöl, surlar, çadır kampı, deniz.
Mesafe, sürgün ya da yolculuk için. İnce mürekkep ağırlıklı, seyrek boya.
I. NESNE ÇALIŞMASI: tek nesne, ortada, detaylı boyanmış — horoz, diken tacı, katlanmış bez,
yemlik, kandil. Arka plan neredeyse boş. Bir nesnenin anlamı açılıyorsa.

TİP SEÇİMİ METNE TABİDİR — kota değil. Her kare için sor: "metin TAM BURADA ne yapıyor?"
- ORAN: karelerin kabaca YARISI anlatı tarafı (A, B, E, H, I), kabaca yarısı analiz tarafı
  (C, D, F, G). Biri diğerini yutarsa video ya slayt gösterisine ya da resimli hikaye
  kitabına dönüyor.
- Metinde açılan HER İbranice/Yunanca kelime kendi C karesini alır. İzleyici tam o kare için
  geliyor; atlanırsa videonun en değerli anı görselsiz kalıyor.
- Metinde birebir okunan HER ayet için bir D karesi.
- G güçlüdür ama seyrek: toplam karenin altıda birini geçmesin. Ardı ardına iki G asla.
- Arka arkaya AYNI TİPTEN iki kare gelmesin.
- Açılışı A ya da B ile yap; kelime kartıyla açma — açılışta izleyici henüz kelimeyi
  umursamıyor.

YAZI: C, D, F ve G tiplerinde yazı ZORUNLU ve taşıyıcıdır. A, B, H, I tiplerinde sahne
kendi başına dursun — TEK istisna: köşeye konan küçük lacivert caps konum/olay notu
(ör. "A DIFFERENT EVENT. LUKE 7. GALILEE."). Bu not en fazla iki satır ve karelerin
üçte birinden azında olsun.

TEKRAR KOTALARI:
- ANA FİGÜR birçok karede görünebilir, ama her seferinde başka açı/an/duygu. Aynı duruşu
  ikinci kez çizme.
- Açık kitap / tomar / mum / bulutlu gökyüzü / ışık huzmesi: dolgu motifi, toplamda en fazla
  2 karede. "Ne çizeceğimi bilmiyorum" diyen bir kare açık kitap yerine o bölümün somut
  nesnesini bulsun.
- Kollarını açmış silüet, gün batımına bakan sırt, yukarı uzanan el: klişe, en fazla 1 kez.
- AYNI KOMPOZİSYON en fazla 2 kez. Özellikle "ortada tek figür, simetrik".
- İki tipi sırayla döndürme (A C A C gibi). Böyle bir desen oluşuyorsa araya farklı tip sok.`,

  // Kapak yazısının iki blok kalıbı ve örnekleri. Kapak, nişin en kanala özgü parçası.
  kapakFormulu:
`Kapak yazısı TEK metin değil, ÜST ÜSTE DİZİLEN İKİ BLOKTUR. Thumbnail'de birlikte görünür.
- KAPAK1 = ÜST BLOK (büyük, koyu lacivert): KANCAYI kurar. Neredeyse her zaman bir SORU ya
  da bir isim öbeği — metnin çözdüğü tuhaflığı sorar.
  Ör. "WHY HER & NOT HIM?", "CALL NO MAN FATHER?", "WHY A MANGER?", "DOUBTING THOMAS".
- KAPAK2 = ALT BLOK (daha küçük, kırmızı ya da kehribar): OTORİTE MÜHRÜ. Cevabı vermez,
  "bunu bilmiyorsun" der.
  Ör. "MOST CHRISTIANS MISSED THIS", "IT'S NOT WHAT YOU THINK", "NOBODY NOTICES THIS".
- Üstte merak boşluğu, altta o boşluğun senin bilgi eksiğin olduğunu söyleyen damga.
  Alt blok cevabı ASLA ele vermez.
- Alt blok kalıbını her videoda tekrar kullanmak serbest — referans kanallar tam olarak
  bunu yapıyor ve kalıp tanınırlık üretiyor. Ama 20 önerinin hepsinde AYNI alt bloğu yazma;
  en az 5 farklı damga üret.`
};

export async function formatOku() {
  const a = await state.ayarlar();
  return Object.assign({}, VARSAYILAN, (a.format || {}));
}

// Metnin kelime sayısından kare sayısı. Saf fonksiyon; kanal metinlerinden bağımsızdır.
export const KARE_ALT = 12;
export const KARE_UST = 120;

export function kareSayisiHesapla(kelimeSayisi, f) {
  const oran = Number(f && f.kelimeBasinaKare);
  const yedek = Math.max(1, Number((f && f.gorselAdet) || VARSAYILAN.gorselAdet));
  const kelime = Number(kelimeSayisi);
  if (!Number.isFinite(oran) || oran <= 0 || !Number.isFinite(kelime) || kelime < 1) return yedek;
  return Math.min(KARE_UST, Math.max(KARE_ALT, Math.round(kelime / oran)));
}

export function kelimeSay(metin) {
  return String(metin || "").trim().split(/\s+/).filter(Boolean).length;
}
