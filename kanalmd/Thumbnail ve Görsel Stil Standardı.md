
# DR. ERNEST CLYDE SENIOR HEALTH

# Thumbnail ve Görsel Stil Standardı

Bu dosya, Dr. Ernest Clyde Senior Health kanalında kullanılan:

* YouTube thumbnail'larının,
* video içi açıklayıcı görsellerin,
* anatomik mekanizma çizimlerinin,
* chalkboard sahnelerinin,
* başlık kartlarının,
* reveal görsellerinin

ortak görsel dilini tanımlar.

Bu dosya bilimsel iddianın doğruluğunu belirlemez.

Bilimsel sınır için:

`Araştırma ve Evidence Pack Standardı.md`

kullanılır.

Başlık, hook ve anlatı bağlantısı için:

`Video Metni Stil Kılavuzu.md`

kullanılır.

# GERİ BAĞLANTILAR — bu belgeyi değiştirirken nereye bakılır

Bu belgedeki atıflar bugüne kadar tek yönlüydü: belge başkalarına işaret ediyordu ama
kimin bu belgeye dayandığı yazılı değildi. Bir kuralı burada değiştirip diğer belgede
eski hâliyle bırakmak sistemin sessizce kendisiyle çelişmesidir; aşağıdaki tablo o
sapmayı görünür kılmak için var.

## Bu belgeye dayanan yerler

| Nerede kullanılıyor | Ne tüketiyor |
| --- | --- |
| `Video Metni Stil Kılavuzu.md` üretim sırası — madde 15–16 | thumbnail üretimi (§60 sırası, §64 final check) ve video içi board planı (§65 final check) |
| `Metin Kalite Kontrol Listesi.md` görsel maddeleri | başlık/thumbnail metninin metinle ve iddia sınırıyla uyumu |
| `Konu ve Teaser Takibi.md` §7.2 Retention Ledger | §0.2'deki VARSAYIM sayılarının ölçülmüş kurala dönmesi bu ledger'a bağlı |

## Modele giden sıkıştırılmış hâli

`kanallar/dr-ernest-clyde/policies/visual-style.md` — **yalnız video içi kareler** (görsel promptuna gider)

`kanallar/dr-ernest-clyde/policies/thumbnail-style.md` — **yalnız thumbnail** (başlık promptuna gider)

İkisi 2026-09-14'e kadar tek dosyaydı ve thumbnail kararı video karelerini üreten prompta da
giriyordu. Bu belgede thumbnail bölümü değişirse `thumbnail-style.md`, video içi bölüm değişirse
`visual-style.md` güncellenir.

Bu belge değişirse o dosya da güncellenir. Güncellenmezse sistem prompt seviyesinde
eski kuralla çalışmaya devam eder ve fark denetimde görünmez.

---

# 0. BU BELGENİN ÖLÇÜM DURUMU

Bu belge iki farklı türde kural taşıyor ve ikisi karıştırılmamalı.

## 0.1. ÖLÇÜLMÜŞ — referans malzemeden çıkarıldı

`referans foto/` klasöründeki **13 görsel** sayıldı ve şu tespit edildi:

# Bu görsellerin TAMAMI VİDEO İÇİ BOARD'dır.

Aralarında **tek bir referans thumbnail yok.**

Ölçülen: tahta dokusu, palet (beyaz + açık mavi + sınırlı sıcak vurgu), el çizimi
karakteri, anatomik basitleştirme, ok kullanımı, gerçek el varyantı (`§23`) ve video içi
board'ların uzun metin taşıyabildiği (ölçülen örneklerde 13–20+ kelime).

Bu bölümlerin dayanağı vardır.

## 0.2. VARSAYIM — ölçülmemiş, referansı yok

Aşağıdaki sayısal kuralların **hiçbiri referans malzemeden çıkarılmadı**, çünkü ölçülecek
referans thumbnail mevcut değil:

| Kural | Nerede | Durum |
| --- | --- | --- |
| ~~Thumbnail metni `2–5 kelime`~~ | `§10` | **GÖZLEMLE DEĞİŞTİ** (2026-09-14, `§10.1`) |
| ~~Maksimum `~6 kısa kelime`~~ | `§10` | **GÖZLEMLE DEĞİŞTİ** (2026-09-14, `§10.1`) |
| `3–5 saniyelik nefes alanı` | CTA görseli bölümü | **VARSAYIM** |
| `1–2 saniye içinde anlaşılmalı` | küçültme/QA bölümü | **VARSAYIM** |

Bunlar makul tasarım sezgileridir ve kullanılabilir. Ama:

# Ölçülmüş kural gibi okunmamalıdır.

Sebep, `Video Metni Stil Kılavuzu §18`'de yaşanan hatanın aynısıdır: orada da ölçülmemiş
alt bantlar ölçülmüş gibi görünmüş ve 2.500 kelimelik bir metnin "uyumlu" sayılmasına
sebep olmuştu. Bir sayının nereden geldiğini altı ay sonra kimse hatırlamıyor; o yüzden
kaynağı sayının yanında duruyor.

## 0.3. NE ZAMAN SAYISALLAŞIR

Kanal kendi thumbnail'larını yayınlayıp CTR verisi biriktiğinde
(`Konu ve Teaser Takibi.md §7.2 Retention Ledger`) bu dört kural gerçek veriyle
değiştirilir. O zamana kadar VARSAYIM etiketi kalır.

## 0.4. NORMATİF KURAL ≠ VARYANT KATALOĞU

`§1–§19` ve QA bölümleri **karar kuralı** taşır: neyin yapılacağını/yapılmayacağını söyler.

`§20` (Contrast Board), `§21` (Mystery/Reveal Board), `§23` (Real Hand Variant) ve
benzeri bölümler **varyant kataloğudur**: yapılabilecek sahne türlerini örnekler.

Katalog faydalıdır ama üretim kararı üretmez. Prompta yalnızca normatif kısım girer
(bkz. `policies/visual-style.md` video içi, `policies/thumbnail-style.md` thumbnail); katalog operatör referansı
olarak burada kalır.

---

# 1. ANA GÖRSEL KİMLİK

Kanalın temel görsel dili:

# MEDICAL CHALKBOARD EXPLAINER

Ana görüntü:

* koyu siyah / kömür rengi kara tahta,
* gerçek tebeşir dokusu,
* beyaz el çizimi,
* açık mavi vurgu,
* sınırlı miktarda yardımcı renk,
* basitleştirilmiş anatomik çizimler,
* oklar,
* işaretler,
* kısa açıklamalar,
* fiziksel olarak çizilmiş hissi

üzerine kuruludur.

Görsel:

**temiz dijital infografik**

gibi görünmemelidir.

Ama:

**amatör karalama**

gibi de görünmemelidir.

Hedef:

# bir doktorun karmaşık biyolojiyi tahtada sadeleştirerek anlatması hissidir.

---

# 2. REFERANSLARDAN ÇIKAN TEMEL DNA

Yüklenen referanslarda tekrar eden ortak yapı:

## Koyu tahta

Görsel alanın büyük kısmı koyu, mat ve hafif lekeli kara tahtadır.

## Beyaz çizgi

Anatominin ve ana nesnelerin temel çizgileri beyaz tebeşir görünümündedir.

## Açık mavi vurgu

Ana:

* mekanizma,
* hedef organ,
* önemli kelime,
* ok,
* aktif bölge

açık mavi / cyan ile vurgulanır.

## Elle çizilmişlik

Çizgiler matematiksel olarak kusursuz değildir.

Hafif:

* kalınlık farkı,
* tebeşir kırılması,
* toz,
* silgi izi,
* sürtünme

görülebilir.

## Eğitimsel kompozisyon

Her görsel bir şey:

* gösterir,
* karşılaştırır,
* açıklar,
* veya reveal eder.

Sadece dekoratif değildir.

---

# 3. RENK PALETİ

Ana renkler:

## 1. Blackboard Charcoal

Yaklaşık:

`#1C2021 – #282C2D`

Tam düz siyah tercih edilmez.

Tahta dokusu görünmelidir.

## 2. Chalk White

Yaklaşık:

`#ECECE6 – #F5F3EA`

Ana:

* çizgi,
* başlık,
* label

rengidir.

## 3. Clyde Cyan

Yaklaşık:

`#62B8D3 – #79C7DC`

Ana vurgu rengidir.

Kullanım:

* hero mechanism,
* hedef doku,
* önemli kelime,
* ana ok,
* doğru cevap,
* visual payoff.

## 4. Muted Yellow

Nadiren kullanılabilir.

Özellikle:

* ikinci vurgu,
* besin,
* lens,
* dikkat noktası

için.

Ancak temel kanal rengi değildir.

---

# 4. RENK KURALI

Bir karede ideal olarak:

# Blackboard + White + Cyan

yeterlidir.

Dördüncü ve beşinci güçlü renk eklenmez.

Kaçınılacak:

* neon kırmızı,
* neon yeşil,
* mor gradient,
* turuncu patlamalar,
* rainbow anatomy,
* glossy renk geçişleri.

Kanal:

# yüksek kontrastlı ama sakin

görünmelidir.

---

# 5. KIRMIZI ALARM ESTETİĞİ DEFAULT DEĞİLDİR

Senior-health thumbnail'larında yaygın olan:

* dev kırmızı ok,
* kırmızı çember,
* kan sıçraması,
* parlayan kırmızı organ,
* patlayan damar

estetiği kanalın ana dili değildir.

Gerçek bir warning gerekiyorsa kırmızı sınırlı kullanılabilir.

Ancak:

# korku üretmek için değil, yönlendirme için.

Referans stilin ana vurgu rengi:

**cyan'dır.**

---

# 6. TAHTA DOKUSU

Tahta tamamen temiz dijital arka plan olmamalıdır.

Görülebilir:

* eski silgi izleri,
* hafif chalk dust,
* eski çizimlerin hayalet izleri,
* yatay veya dairesel silme lekeleri.

Ama arka plan:

ana görseli boğmamalıdır.

İdeal:

# lived-in classroom board

hissi.

---

# 7. FİZİKSEL TAHTA VARYANTI

Bazı görsellerde:

* tahta kenarı,
* chalk tray,
* silgi,
* gerçek tebeşir,
* sınıf duvarı

görülebilir.

Bu:

görseli fiziksel ve gerçek hissettirmek için kullanılan ikinci varyanttır.

Her karede zorunlu değildir.

Default:

**full-frame chalkboard.**

---

# 8. TYPOGRAPHY

İki temel yazı dili vardır.

## A. Handwritten Chalk

Kullanım:

* açıklamalar,
* kısa sorular,
* label,
* mekanizma notları.

Harfler:

* hafif düzensiz,
* gerçek tebeşir,
* okunabilir,
* elle yazılmış

görünmelidir.

## B. Bold Chalk Block

Kullanım:

* büyük başlık,
* thumbnail text,
* kritik reveal.

Daha:

* kalın,
* sıkı,
* büyük,
* güçlü

olabilir.

Referanslarda iki stil birlikte kullanılabilir.

---

# 9. FONT GÖRÜNÜMÜ

Görüntü:

bilgisayar fontunun üstüne sadece chalk texture atılmış gibi görünmemelidir.

Tercih:

* hafif karakter farkları,
* doğal spacing,
* imperfect baseline,
* değişken chalk yoğunluğu.

Ancak okunabilirlik:

stil uğruna bozulmaz.

---

# 10. THUMBNAIL TEXT UZUNLUĞU

> **DURUM: VARSAYIM GÖZLEMLE DEĞİŞTİ** (2026-09-14) — ayrıntı `§10.1`.
>
> Aşağıdaki "2–5 kelime" kuralı referans thumbnail olmadan yazılmış bir sezgiydi. İki rakip
> kanalın ve kanalın kendi thumbnail'larına bakıldığında türde 5–11 kelime kullanılıyor.
> Geçerli kural `§10.1`'dedir; aşağıdaki bölüm tarihçe olarak durur.

Thumbnail ile video içi board aynı şey değildir.

## Thumbnail metninde otorite etiketi

Thumbnail metni de bir otorite beyanı taşıyabilir ve persona yasağı **thumbnail'ı
kapsar**. Kural burada tanımlanmaz, `Doktor Persona - Sabit Kimlik.md §5.1`'e gider:

* `CARDIOLOGIST WARNS` gibi tekil **uzmanlık unvanı** → yasak (`§5.1 A`)
* `DOCTOR EXPLAINS` gibi tekil **`Doctor`** → izinli, üst sınırlı (`§5.1 C`)

Uygulamada bu zaten nadir olmalı: `2–5 kelime` bütçesinde iki kelimeyi otorite
etiketine harcamak, tek ipucu kuralıyla çelişir. Etiket başlığın işi, thumbnail'ın değil.

## Thumbnail

İdeal:

# 2–5 kelime

Maksimum:

yaklaşık 6 kısa kelime.

Örnek:

`NOT YOUR BLADDER`

`INSIDE YOUR EYE`

`DON'T STAND YET`

`THE REAL TRIGGER`

`WHY 3 A.M.?`

`YOUR MORNING SURGE`

## Video içi chalkboard

Daha uzun açıklama kullanılabilir.

Ancak paragraf yazılmaz.

---

# 10.1. THUMBNAIL — GÖZLEM (2026-09-14)

> **DURUM: GÖZLEM — n KÜÇÜK, EŞİK DEĞİL.**
>
> Kaynak: `i.ytimg.com` üzerinden indirilen herkese açık thumbnail'lar. Dr. Ares ve Dr. Elias'ın
> en çok izlenen 8 ve en az izlenen 4 videosu (en az 7 günlük) + kanalın 7 videosu. Tam boyda
> ve mobil önerilen-video önizlemesine yakın boyutta (168×94) karşılaştırıldı.

## Kelime sayısı

| Grup | Sayılar | Medyan |
| --- | --- | --- |
| Rakip hitleri (8) | 6, 6, 7, 9, 10, 10, 11, 11 | ~9,5 |
| Rakip floplar (4) | 5, 5, 7, 10 | ~6 |
| Bu kanal (7) | 4, 4, 5, 6, 6, 7, 7 | 6 |

Hitler daha uzun yazı taşıyor ama 4 floptan sonuç çıkmaz.

## Tasarım rakiplerde hit ile flopu AYIRMIYOR

1,1 milyon izlenen ile 1.200 izlenen thumbnail **aynı şablonda:** siyah zemin, solda karenin
%55–60'ını kaplayan büyük sarı-beyaz blok yazı, anahtar kısım kırmızı kutuda, sağda düz çizim
bir yaşlı karakter ve kararın nesnesi (yatak, duş, su). Bu şablon türün **giriş bileti**;
aradaki farkı konu ve zamanlama yapıyor (`Konu ve Teaser Takibi.md §13.1`).

## Bu kanalın giriş biletinde geride kaldığı yerler

| | Rakipler | Bu kanal |
| --- | --- | --- |
| Stil | Kanal başına tek düz çizim stili | 7 videoda 3–4 farklı stil (fotoğraf gerçekçi, çizgi film, dekupe) |
| Yazının dili | Açık: "STOP SLEEPING IN THIS POSITION" | Bilmece: "YOUR GRIP IS TALKING", "SAME HEART ATTACK DIFFERENT ENDING" |
| Küçük boyda | Okunuyor | V6 ve V4'te yazı küçük, fotoğraf koyu — okunmuyor |
| Görsel | Kararın nesnesi görünüyor | Çoğunlukla yalnız yüz ve el |

## Kural

* **Yazı açık bir cümle**, bilmece değil. Kişileştirme ("X IS TALKING") kullanılmaz.
* **İki kapak bloğu birlikte 6–8 kelime** (başlık promptunun sabit iki blok × en fazla 4 kelime
  yapısı içinde). Üst blok kanca (sarı), alt blok vuruş (kırmızı kutu).
* **Günlük karar varsa kapak onu söyler.**
* **Kararın nesnesi çizilir**, yalnız yüz değil.
* **Tek stil:** kanalın bütün thumbnail'ları aynı çizim stilinde. Kanalın mevcut videolarında
  türe en yakın olanlar V3 (market arabası) ve V1 (tokalaşma). Stil kararı operatörün —
  thumbnail görseli boru hattında üretilmiyor, elle hazırlanıyor.

## Kopyalanmayacaklar

Rakiplerde "IF YOU DO THIS EVERY MORNING YOU WILL DIE SOON!" (ölüm tehdidi) ve "THE FRUIT REPAIRS
EYES OVERNIGHT" (desteklenmeyen tedavi vaadi) gibi kapaklar var. Bunlar YouTube politikası,
`§28` (thumbnail vaadi Evidence Pack'i aşamaz) ve `§29` (görsel clickbait sınırı) ile çelişir.

## Sistemde nerede

`kanallar/dr-ernest-clyde/ayarlar.json → format.kapakFormulu` — başlık promptu kapak yazılarını
(KAPAK1/KAPAK2) bu kurallarla üretir.

---

# 11. REFERANS GÖRSELLERDEKİ UZUN METİNLER

Referanslarda:

* birkaç satır açıklama,
* anatomik label,
* kısa cümle blokları

bulunuyor.

Bu yapı video içi explanatory frame için uygundur.

Ancak aynı yoğunluk:

# thumbnail'a taşınmaz.

Thumbnail:

ders anlatmaz.

Thumbnail:

**merak yaratır.**

Video içi board:

**mekanizmayı öğretir.**

---

# 12. GÖRSEL HİYERARŞİ

Her karede üç seviye bulunabilir.

## LEVEL 1 — Hero Visual

En büyük öğe.

Örnek:

* göz,
* mesane,
* kalp,
* bacak,
* bağırsak,
* yumurta,
* saat.

## LEVEL 2 — Main Message

Ana:

* kelime,
* kısa cümle,
* mekanizma.

## LEVEL 3 — Supporting Annotation

* küçük label,
* ok,
* X,
* kısa açıklama.

Level 3 hiçbir zaman Level 1 ile yarışmamalıdır.

---

# 13. KOMPOZİSYON

Referansların çalışan modeli:

# Visual Zone + Explanation Zone

Örneğin:

**Sol %55–65:**
ana organ / obje / mekanizma

**Sağ %35–45:**
kısa açıklama

veya tam tersi.

Her kare mutlaka ikiye bölünmek zorunda değildir.

Ancak:

ana görsel ve metin birbirine karışmaz.

---

# 14. HERO ORGAN KULLANIMI

Bir organ anlatılıyorsa:

organ büyük gösterilir.

Örneğin eye-health:

küçük göz ikonları yerine:

# frame'in ana bölümünü dolduran tek büyük göz.

Nocturia:

küçük mesane + böbrek + kalp + beyin + bacak kalabalığı yerine:

önce bir ana organ veya bir ana zincir.

Görsel ağırlık:

# hero mechanism'a gitmelidir.

---

# 15. ANATOMİ ÇİZİM STANDARDI

Anatomik çizimler:

* gerçek yapıyı tanınabilir tutmalı,
* ancak atlas seviyesinde karmaşık olmamalıdır.

Amaç:

# medical illustration değil, medical explanation.

Örnek:

Göz cross-section kullanılabilir.

Şunlar label edilebilir:

* retina
* macula
* lens
* optic nerve.

Ancak thumbnail'da 12 anatomik label kullanılmaz.

---

# 16. ANATOMİ DOĞRULUĞU

Chalkboard olması:

yanlış anatomiye izin vermez.

Özellikle hero mechanism taşıyan:

* organ konumu,
* damar yönü,
* hormon akışı,
* doku,
* mekanizma

yanlış temsil edilmemelidir.

Bir görsel belirli tıbbi iddia taşıyorsa:

Evidence Pack ile çelişemez.

---

# 17. MEKANİZMA OKLARI

Oklar kanal dilinin önemli parçasıdır.

Kullanılabilir:

`A → B`

`B → C`

veya görsel zincir:

**legs → circulation → kidneys → bladder**

Oklar:

* basit,
* açık,
* kalınlığı kontrollü

olmalıdır.

Ana mekanizma oku:

cyan olabilir.

Supporting oklar:

white olabilir.

---

# 18. ÇARK / SİSTEM METAFORU

Referanslardaki göz içinde çarklar gibi:

biyolojik sistemin:

* timing,
* regulation,
* feedback loop,
* internal mechanism

olduğunu anlatmak için mekanik metafor kullanılabilir.

Örnek:

* gears,
* clock,
* conveyor belt,
* valve,
* pump,
* filter.

Ancak metafor:

gerçek fizyolojinin yerine geçmez.

---

# 19. WRONG TARGET GÖRSELİ

Kanalın yazı formülü:

**wrong target → real mechanism**

görsel dile de çevrilebilir.

Referanstaki:

`GUT ✕`

`JOINTS ✕`

`INSIDE YOUR EYE →`

mantığı güçlü bir modeldir.

Standart:

## Wrong Target

white drawing + chalk X.

## Real Target

cyan highlight.

Örnek:

`BLADDER ✕`

↓

`KIDNEYS / NIGHTTIME URINE ✓`

Bu format:

kanalın ana görsel motiflerinden biri olabilir.

---

# 20. CONTRAST BOARD

Bir inancı kırmak için:

## NOT X

## NOT Y

## ACTUALLY Z

kullanılabilir.

Örnek:

`NOT AGE`

`NOT YOUR BLADDER`

`IT'S THE TIMING`

Ancak üçüncü mesaj Evidence Pack tarafından taşınmalıdır.

---

# 21. MYSTERY / REVEAL BOARD

Referanslarda kullanılan başka güçlü format:

# concealed object → partial reveal → final reveal

Örneğin:

meyvenin tamamını baştan göstermek yerine:

* chalk silhouette,
* yarısı çizilmiş obje,
* elin çizdiği görünüm,
* sonrasında full reveal.

Bu format:

* #1 food,
* hidden habit,
* mystery nutrient,
* unexpected body part

videolarında kullanılabilir.

---

# 22. REVEAL'IN KURALI

Thumbnail:

cevabı tamamen açıklamıyorsa mystery kullanılabilir.

Ancak video içindeki final reveal:

gerçekten cevap vermelidir.

Sahte:

“Stay until the end”

ile gizlenip önemsiz payoff verilmez.

---

# 23. REAL HAND VARIANT

Referans görsellerde gerçek bir insan elinin:

* chalk tutması,
* bir şeyi işaret etmesi

kullanıldığı sahneler vardır.

Bu güçlü bir varyanttır.

Kullanım:

* çizim oluşurken,
* reveal,
* CTA,
* mekanizmanın kritik noktasını gösterme.

Default değildir.

Bir karede:

# maksimum bir belirgin el

tercih edilir.

---

# 24. DR. ERNEST CLYDE'IN GÖRSELDEKİ ROLÜ

> **THUMBNAIL İÇİN DEĞİŞTİ (2026-09-14):** Thumbnail kuralı artık `§26.1 KARAR C`. Bu bölüm ve
> `§25–26` referans thumbnail olmadan yazılmıştı; video içi görseller için geçerliliğini korur.
> Doktor figürü thumbnail'da da **kullanılmaz** — bu kısım `§26.1`'de aynen korundu.

Yüklenen referansların ana dili doktor yüzü değildir.

Bu nedenle:

# Dr. Ernest Clyde thumbnail'da zorunlu değildir.

Default marka öğesi:

**chalkboard visual language'dir.**

Eğer ileride onaylanmış sabit Dr. Ernest Clyde portresi oluşturulursa:

doktor bazı thumbnail'larda secondary branding element olarak kullanılabilir.

Ancak:

* dev face,
* exaggerated shock expression,
* pointing doctor stock-photo style

kanalın ana görsel standardı değildir.

---

# 25. STOCK DOCTOR ESTETİĞİ

Kaçınılacak:

* beyaz önlüklü stock doctor,
* parlak klinik koridoru,
* “doctor pointing at glowing organ” klişesi,
* şaşkın yüz + kırmızı ok,
* generic AI hospital.

Bu görsel dil:

referans kimliğiyle uyuşmaz.

---

# 26. THUMBNAIL'IN ANA FORMÜLÜ

Standart thumbnail:

# 1 HERO VISUAL + 1 SHORT CLAIM + 1 CURIOSITY GAP

Örnek:

Title:

**The REAL Reason You Wake Up to Pee at Night After 60**

Thumbnail:

büyük chalk bladder.

Üzerinde X.

Arkada veya yanında kidney/night clock diagram.

Text:

# NOT YOUR BLADDER

Bu sistem:

başlığı tekrar etmez.

Başlığa ikinci katman ekler.

---

# 26.1. KARAR C — KARMA THUMBNAIL (2026-09-14)

> **DURUM: OPERATÖR KARARI, gözleme dayalı gerekçeli tercih — kanıtlanmış değil.**
>
> Kaynak araştırma: YouTube aramasında 8 sorgu, 103 kanaldan 118 uzun video; 400 günden yeni
> olanlar günlük izlenmeye göre sıralandı; thumbnail'lar piksel ölçümü ve görsel incelemeyle
> karşılaştırıldı (ayrıntı `§10.1`).
>
> **Bulgu 1 — tasarım giriş bileti:** çok izlenen ve az izlenen üçte birlik gruplar arasında renk,
> parlaklık, kontrast farkı YOK (oranlar ~1). Aynı malzemeyle (sarı yazı, su bardağı, yaşlı
> figür) 287 bin ve ~0 izlenme var. Farkı konu ve zamanlama yapıyor.
>
> **Bulgu 2 — bu kanal giriş biletinde geride:**
>
> | | Nişin çok izlenen üçte biri | Bu kanal (7) |
> | --- | --- | --- |
> | Koyu piksel | %21 | **%49** |
> | Parlaklık | 0,52 | 0,37 |
> | Beyaz alan | %7 | %3 |
> | Yazı dili | açık eylem | bilmece |
>
> **Bulgu 3 — nişin en çok izlenen 24 thumbnail'ının hiçbiri kara tahta değil;** çoğu fotoğraf
> gerçekçi, işaret eden doktor figürü. `§24–26` bu veriyle çelişiyor ve referanssız yazılmıştı.
> Kanalın yayınladığı 7 thumbnail da `§24–26`'ya uymuyordu.
>
> **Neden A (niş formülü, gerçekçi doktor) değil:** gerçek olmayan bir hekimi gerçek hekim gibi
> gösterir — `Doktor Persona §5.1 A` uzmanlık unvanı yasağıyla aynı dürüstlük sorunu; yüzlerce
> benzerinden de ayırt edilemez.
>
> **Neden B (tam kara tahta) değil:** nişin çok izlenenlerinde örneği yok ve kanalın en büyük
> sapmasını (karanlık) büyütür.

## Yerleşim — 1280×720

| Alan | Genişlik | İçerik |
| --- | --- | --- |
| **Sol** | %55–60 | Kapak yazısı: iki blok, toplam 6–8 kelime (`format.kapakFormulu`) |
| **Sağ** | %40–45 | TEK odak: kararın nesnesi / sahnesi + kalın kırmızı ok |

## Yazı

* Font: **Anton** (Google Fonts, açık lisans) — kalın, dar, büyük harf. Her videoda AYNI font.
* Üst blok **sarı `#FFD400`**, alt blok **beyaz `#FFFFFF`** ve **kırmızı kutu `#E11D2A`** içinde.
* Harflerin çevresinde ince siyah kontur ya da gölge — küçük boyda okunurluk için.
* **Yazı boyutu en uzun satıra göre** ayarlanır; hiçbir satır sol %58 alanını aşmaz. Taslakta
  sabit 118 px'te "STOP DRINKING" sağdaki çizim alanına taştı; sığan boyut 108 px oldu. Satır
  sayısı 3'ü geçerse cümle kısaltılır, yazı küçültülmez.
* Açık cümle; bilmece ve kişileştirme yok ("X IS TALKING" yasak).
* Sağ alt köşeye önemli kelime konmaz: YouTube süre etiketi orayı kapatır.

## Görsel

* **Parlak, renkli, düz çizim:** izleyiciyi temsil eden yaşlı karakter (60+) ve kararın nesnesi
  (yatak, su bardağı, duş, merdiven, tabak). Net ama abartısız duygu.
* **Doktor figürü yok.** Beyaz önlük, steteskop, işaret eden hekim kullanılmaz (`§24`, persona §5.1).
* **Kalın kırmızı ok** `#E11D2A` nesneye ya da kritik detaya.
* **Zemin:** koyu kara tahta dokusu `#1C2021–#282C2D`, ama görselin **en az %35–40'ı** parlak ve
  renkli öğelerden oluşur (karakter, nesne, yazı blokları).
* **Marka detayı:** nesnenin yanında küçük bir **beyaz tebeşir** etiket ya da ok — video içindeki
  kara tahta diliyle bağ.

## Stil kilidi

Kanalın bütün thumbnail'ları: aynı çizim stili, aynı font, aynı renk kodları, aynı yerleşim.
Değişen yalnız yazı, karakterin pozu ve nesne.

## Yasaklar (değişmedi)

Ölüm ya da kesin zarar tehdidi · desteklenmeyen tedavi vaadi ve kanıtlanmamış before/after ·
sahte tıbbi görüntü (MRI, röntgen, EKG) · uzmanlık unvanı · videoda olmayan şeyi vaat eden
görsel (YouTube thumbnail politikası: "misleads viewers to think they're about to view
something that's not in the video"). `§28–30` aynen geçerli.

## Ne zaman yeniden bakılır

Analytics artık reach (gösterim/CTR) verisini Reporting API'den çekiyor. C şablonuyla **5 video**
yayınlandığında CTR, bu kararın öncesindeki 6 videonun **%2,09** CTR'ı ile kıyaslanır. Konu ve
zamanlama da değiştiği için bu bir A/B testi değildir; yön kontrolüdür.

---

# 27. TITLE → THUMBNAIL → HOOK

Üçlü aynı vaadi taşımalıdır.

Örnek:

## TITLE

**The REAL Reason You Wake Up to Pee at Night After 60**

## THUMBNAIL

`NOT YOUR BLADDER`

## HOOK

“You've been blaming your bladder. But your bladder may simply be responding to what your kidneys are sending it.”

Bu:

tek vaat zinciridir.

Yanlış örnek:

Title:

morning dizziness.

Thumbnail:

stroke.

Hook:

dehydration.

Üç farklı vaat:

❌ FAIL

---

# 28. THUMBNAIL PROMISE EVIDENCE PACK'İ AŞAMAZ

Thumbnail'da yazılan kelime de:

görselin kendisi de

bir iddia oluşturabilir.

Örneğin Evidence Pack yalnızca:

**association with fall risk**

destekliyorsa:

thumbnail'a:

`STROKE WARNING`

yazılmaz.

Aynı şekilde:

beyinde patlayan damar çizmek de aynı yanlış iddiayı görsel olarak yapabilir.

# Görsel claim de claim'dir.

---

# 29. GÖRSEL CLICKBAIT SINIRI

Serbest:

* büyük curiosity gap,
* X işareti,
* reveal,
* unusual connection,
* arrow,
* comparison,
* mystery silhouette,
* bold question.

Yasak:

* desteklenmeyen felaket,
* sahte organ hasarı,
* hayali tıbbi test,
* ölüm tehdidi,
* “doctors hide this” görseli,
* kanıtlanmamış before/after.

---

# 30. SAHTE TIBBİ GÖRÜNTÜ KULLANILMAZ

Kanalın chalkboard dili zaten bunu gereksiz hale getirir.

Kullanılmaz:

* sahte MRI,
* sahte CT,
* sahte X-ray,
* sahte ultrasound,
* uydurma ECG,
* “actual patient scan” izlenimi veren AI görüntü.

Gerekirse:

# illustrative chalk medical diagram

kullanılır.

---

# 31. SENIOR-HEALTH TONU

Görsel:

* çocuk çizgi filmi,
* genç fitness kanalı,
* korku thumbnail'ı

gibi görünmemelidir.

Hedef hissiyat:

# calm authority + curiosity + education

Senior izleyiciye:

“seni korkutuyorum”

değil,

“sana görünmeyen şeyi gösteriyorum”

hissi verilmelidir.

---

# 32. THUMBNAIL'DA YAŞ KULLANIMI

Yaş mesajı başlıkta zaten varsa thumbnail'da tekrar zorunlu değildir.

Kullanılabilir:

`AFTER 60`

`OVER 70`

ama aynı anda:

`OVER 60`

`SENIORS`

`AGING`

gibi üç tekrar kullanılmaz.

---

# 33. SAYI KULLANIMI

Liste videosunda:

`#1`

`7 MISTAKES`

`3 A.M.`

gibi sayılar kullanılabilir.

Ancak title ile tutarlı olmalıdır.

Title:

`7 mistakes`

ise thumbnail:

`5 mistakes`

olamaz.

---

# 34. VIDEO İÇİ BOARD — TYPE A

# HERO MECHANISM BOARD

Yapı:

* büyük organ,
* cyan ile aktif bölge,
* bir ana ok,
* kısa mekanizma label'ı.

Örnek:

Eye:

büyük göz kesiti.

Macula cyan.

Text:

`MOST VULNERABLE PART`

`MACULA`

---

# 35. VIDEO İÇİ BOARD — TYPE B

# WRONG TARGET BOARD

Yapı:

sol veya üst:

yanlış hedef.

Üzerinde X.

Sağ veya merkez:

gerçek hedef.

Cyan highlight.

Örnek:

`GUT ✕`

`JOINTS ✕`

↓

`INSIDE YOUR EYE`

---

# 36. VIDEO İÇİ BOARD — TYPE C

# MECHANISM CHAIN

Yapı:

`A → B → C → D`

Örnek:

`LEG FLUID`

↓

`BLOODSTREAM`

↓

`HEART SIGNAL`

↓

`KIDNEY OUTPUT`

↓

`BLADDER`

Mümkün olduğunda:

1 kare = 3–5 adım.

8–10 aşamalı zincir tek kareye sıkıştırılmaz.

---

# 37. VIDEO İÇİ BOARD — TYPE D

# ANATOMY BOARD

Büyük organ cross-section.

3–7 label.

Cyan:

videonun anlattığı bölge.

White:

anatomik context.

Bu format özellikle:

* eye,
* heart,
* bladder,
* kidney,
* bowel,
* airway

için uygundur.

---

# 38. VIDEO İÇİ BOARD — TYPE E

# RESEARCH BOARD

Referanslardaki kitap yığını gibi:

araştırmanın varlığı sembolik olarak gösterilebilir.

Örnek:

* books,
* journal pages,
* study icon,
* simple chart.

Ancak “research” görseli:

kanıtın kendisi değildir.

Script'teki gerçek çalışma Evidence Pack'ten gelmelidir.

---

# 39. VIDEO İÇİ BOARD — TYPE F

# REVEAL BOARD

Kullanım:

“Which food?”

“Which position?”

“Which mechanism?”

gibi sorular.

İlk board:

silhouette.

İkinci:

partial.

Üçüncü:

reveal.

Bu yöntem retention için kullanılabilir.

---

# 40. VIDEO İÇİ BOARD — TYPE G

# COMMUNITY / CTA BOARD

Referanslarda:

* map pins,
* subscribe board,
* hand pointing

gibi daha sosyal görseller de vardır.

Kullanılabilir.

Ancak sağlık içeriğinin ana görsel dili bunlar değildir.

CTA frame:

kısa tutulmalıdır.

---

# 40.1. EK BOARD TİPLERİ — H, I, J, K

`§34–40` referans board'lardan çıkarılan tiplerdir. Aşağıdakiler kanalın ilk görsel
promptunda (2026-08-30) içerik → görsel eşleştirmesi olarak vardı ve 2026-09-01'de prompt
kanaldan bağımsız hâle getirilince kayboldu. Tip olarak geri eklendi.

* **H — GÜNLÜK AN:** tanıdık bir günlük durumda (gece yatak kenarı, mutfak masası, banyo,
  market reyonu, merdiven) basit tebeşir figür(ler). Tamamen tebeşir çizgi.
* **I — SAYI BOARD:** seslendirilen sayı ya da zamanlama büyük tebeşirle + basit tebeşir
  grafiği (eğri, çubuk, saat kadranı).
* **J — ADIMLAR BOARD:** numaralı tebeşir liste, görünen en fazla 3 madde, anahtar terimler
  açık mavi. Liste maddeleri ve pratik adımlar için.
* **K — GENİŞ TAHTA:** ahşap çerçeve ve tebeşir rafı (tebeşirler + gri keçe silgi) görünen
  geniş kadraj ya da tebeşirle yazan gerçek el (`§23`). Bölüm geçişi, açılış, kapanış.

## Rotasyon

* Aynı harf art arda gelmez.
* Açıklamayı **A, C, D** taşır; karelerin çoğu bunlardır.
* Hook kareleri **H** ve **B**'yi tercih eder.
* Numaralı her liste maddesi bir **J** ya da **A** karesi alır; seslendirilen her sayı bir **I**.
* **E, F, G, K** seyrek.

Kanal profilinde (`kanallar/dr-ernest-clyde/ayarlar.json → format.sahneTipleri`) harfler bu
belgeyle **birebir aynıdır.** Biri değişirse diğeri de değişir.

---

# 41. CTA BOARD

Video içi CTA görseli gerekiyorsa:

`SUBSCRIBE`

gibi tek güçlü mesaj yeterlidir.

Şunlar aynı kareye doldurulmaz:

* subscribe,
* like,
* comment,
* share,
* location,
* next video.

CTA görseli:

# 3–5 saniyelik nefes alanı

gibi çalışmalıdır.

> **VARSAYIM — ölçülmemiş** (bkz. `§0.2`). Bu süre referans malzemeden çıkarılmadı;
> retention verisi biriktiğinde CTA çevresindeki gerçek drop ile karşılaştırılıp
> düzeltilecek.

---

# 42. TEXT DENSITY — THUMBNAIL

Thumbnail:

# LOW DENSITY

Bir ana visual.

Bir kısa text.

Bir destek işareti.

---

# 43. TEXT DENSITY — VIDEO FRAME

Explanatory board:

# MEDIUM DENSITY

Kullanılabilir:

* 1 headline,
* 2–4 kısa label,
* 1 kısa explanatory block.

Ancak izleyici videoyu durdurmak zorunda kalmamalıdır.

---

# 43.1. VİDEO İÇİ GÖRSEL SIKLIĞI

> **DURUM: ÖLÇÜLDÜ** (2026-09-13)
>
> Yöntem: YouTube önizleme kareleri (10 sn'de bir), ardışık kare çiftleri zoom ve kaydırmaya
> dayanıklı biçimde karşılaştırıldı. Dağılım iki tepeli çıktı (aynı görsel ~0,30, yeni
> görsel ~0,95); eşik aradaki boşlukta 0,6.
>
> | Kanal | Video | Görsel başına | Video başına görsel |
> | --- | --- | --- | --- |
> | Biz | 7 | ~17 sn | ~75 |
> | Ares | 12 | ≤ ~10,7 sn | ≥ ~140 |
> | Elias | 12 | ≤ ~10,6 sn | ≥ ~144 |
>
> **Doğrulama:** bizim ölçülen ~17 sn, kodda bilinen değerle (45 kelime/kare, ~160 kelime/dk
> ≈ 16,9 sn) tutuyor — yöntem kendi bilinen değerimizde doğru ölçüyor.
>
> **Sınır:** rakip değeri **üst sınırdır.** Önizleme 10 sn'de bir kare verdiği için 10 sn'nin
> altındaki değişim ayırt edilemez; gerçek sıklık daha yüksek olabilir.

Kural:

# Görsel başına ~10,5 saniye — 28 kelime/kare.

3.900 kelimelik metin ≈ 139 kare, 2.700 kelimelik ≈ 96 kare.

Bu bir **üretim maliyeti** değişikliğidir: Flow ×2 varyantla kare başına iki üretim demek,
video başına üretim ~154'ten ~278'e çıkar. Flow kotası sorun olursa ilk düşürülecek şey
varyant çarpanıdır (`flowCarpan`), kare sıklığı değil.

Uzun listelerde sohbet cevabı kesilebildiği için görsel adımı eksik numaralardan **devam
eder** (`parsers.gorselDevamDurumu`); yarım kalan son satır Flow'a gitmez.

---

# 44. LABEL KURALI

Label:

anatomik yapıyı açıklıyorsa doğrudan çizgiyle bağlanır.

Örnek:

`MACULA`

→ ince line.

Okun ucunun hangi bölgeyi gösterdiği belirsiz olmamalıdır.

---

# 45. CYAN'IN SEMANTİK ANLAMI

Cyan rastgele dekor değildir.

Default olarak:

# “Bakman gereken şey bu.”

anlamına gelir.

Cyan kullanılabilir:

* hero mechanism,
* active tissue,
* important term,
* correct target,
* flow direction.

Bu kullanım tutarlı kalmalıdır.

---

# 46. WHITE'IN SEMANTİK ANLAMI

White:

* context,
* baseline anatomy,
* secondary labels,
* supporting text.

Hero element hariç çoğu çizim white olabilir.

---

# 47. ÇİZGİ KALINLIĞI

Hero organ:

kalın ve okunabilir outline.

Secondary detail:

daha ince.

Oklar:

ana anatomiden kaybolmayacak kadar belirgin.

Küçük mobil görüntüde kaybolacak:

çok ince chalk çizgileri kullanılmaz.

---

# 48. NEGATIVE SPACE

Tahtanın tamamı doldurulmaz.

Özellikle thumbnail'da:

# boş alan bilinçli tasarım öğesidir.

Ana:

* obje,
* yazı,
* ok

etrafında nefes alanı bırakılır.

---

# 49. GÖRSEL HAREKET

Video içi board statik olmak zorunda değildir.

Basit animasyonlar:

* chalk çizgisinin oluşması,
* okun çizilmesi,
* cyan bölgenin dolması,
* X'in sonradan çizilmesi,
* label'ın ortaya çıkması,
* object reveal

kullanılabilir.

Animasyon:

# explanation follows narration

mantığında olmalıdır.

---

# 50. ANİMASYON SIRASI

Mümkünse:

1. boş board,
2. organ,
3. supporting anatomy,
4. hero mechanism,
5. cyan highlight,
6. payoff text.

Her şey ilk frame'de gösterilmez.

İzleyici mekanizmayı anlatıcıyla birlikte keşfeder.

---

# 51. AI GÖRSEL ÜRETİM KURALI

AI kullanılırken:

ana amaç “beautiful art” değildir.

Amaç:

# believable physical chalkboard illustration

üretmektir.

Prompt'ta mutlaka:

* matte black classroom chalkboard,
* authentic chalk dust,
* hand-drawn white chalk,
* cyan chalk accent,
* imperfect human linework,
* educational medical illustration,
* wide 16:9 composition

gibi unsurlar bulunur.

---

# 52. AI'YA UZUN TEXT YAZDIRILMAZ

AI modelleri:

* spelling,
* medical terminology,
* layout

hatası yapabilir.

Bu nedenle mümkün olduğunda:

# IMAGE FIRST → TEXT IN EDIT

kullanılır.

AI:

* tahta,
* çizim,
* organ,
* ok alanı,
* composition

üretir.

Final text:

Photoshop / editör içinde eklenir.

> **DURUM: BORU HATTINDA UYGULANAMIYOR** (2026-09-13)
>
> Otomatik boru hattında görselin üstüne metin bindiren bir editör adımı yok; görseller
> doğrudan montaja gidiyor. Ekran metni özelliği (her karede seslendirilen cümle) metni
> görsel üreticiye yazdırıyor.
>
> Bu kuralın **amacı** (harf ve tıbbi terim hatası) şu üç şeyle karşılanıyor:
>
> 1. Ekran metni **kısa uçta:** 8–12 kelime, seslendirilen cümleden birebir.
> 2. Tıbbi terim metindeki yazımıyla aynen yazılır.
> 3. Flow ×2 varyant: operatör yazımı doğru olanı seçer, hatalıyı eler.
>
> Editörde metin bindirme adımı eklenirse bu kural yeniden birincil yol olur.

---

# 53. MASTER IMAGE PROMPT

Temel şablon:

> Wide 16:9 educational medical chalkboard illustration, authentic matte black classroom blackboard with subtle erased chalk smudges and chalk dust, hand-drawn white chalk line art showing [MAIN SUBJECT], with only the key biological target highlighted in muted cyan-blue chalk. Clear visual hierarchy, large central educational diagram, simple hand-drawn arrows and labels, realistic imperfect chalk texture, calm medical teaching atmosphere, visually understandable for an older audience, high contrast, uncluttered composition, no glossy digital infographic look, no neon colors, no stock doctor, no photorealistic hospital scene, no fake diagnostic scan, leave clean negative space for text to be added later.

---

# 54. HERO MECHANISM PROMPT

> Authentic medical classroom chalkboard, wide 16:9. Large hand-drawn white chalk illustration of [ORGAN / SYSTEM]. Highlight only [HERO MECHANISM / TARGET AREA] with muted cyan chalk. Show a simple directional biological mechanism using two or three chalk arrows. Dark charcoal board with natural eraser streaks and chalk dust. Educational, medically coherent, simple enough to understand at a glance, no embedded text, no photorealistic anatomy, no 3D render, no neon.

---

# 55. WRONG TARGET PROMPT

> Wide 16:9 black chalkboard medical explainer. On one side show simple white chalk icons representing [WRONG TARGET 1] and [WRONG TARGET 2], each clearly crossed out with hand-drawn chalk X marks. On the opposite side show a much larger white chalk illustration of [REAL TARGET], highlighted selectively in muted cyan chalk. Strong visual contrast between the mistaken assumption and the real biological target. Authentic hand-drawn classroom board texture, no embedded words, leave space for short text.

---

# 56. ANATOMY BOARD PROMPT

> Wide 16:9 authentic classroom blackboard. Large simplified but anatomically coherent cross-section of [ORGAN] drawn in white chalk. The important structure [TARGET] is highlighted in cyan chalk while the surrounding anatomy remains white. Clear spaces around the diagram for manually added labels and pointer lines. Subtle chalk dust, erased marks, realistic hand-drawn imperfections, educational medical illustration, not a photorealistic scan.

---

# 57. MYSTERY REVEAL PROMPT

> Wide 16:9 chalkboard reveal composition. Dark classroom blackboard with subtle chalk smudges. On the left, a simple white chalk silhouette of [MYSTERY OBJECT] with the interior intentionally left blank. In the center, show a realistic human hand holding a piece of cyan chalk beginning to reveal part of the object. On the right, show the completed hand-drawn chalk version of [REVEALED OBJECT], primarily white with selective cyan accent. Educational, intriguing, clean, no embedded text.

---

# 58. THUMBNAIL PROMPT

> **DEĞİŞTİ (2026-09-14):** Geçerli şablon aşağıdaki **KARAR C** şablonudur. Eski tam kara tahta
> şablonu tarihçe olarak altta duruyor.

## KARAR C — görsel üretim şablonu (yazısız)

Metin görsel üreticiye YAZDIRILMAZ: yazım hatası riski (`§52`) ve font kilidi için yazı editörde
(Canva, Photopea) **Anton** fontuyla eklenir. Görsel, sol %55–60'ı yazıya boş bırakacak şekilde
üretilir.

> YouTube thumbnail background art, 16:9, 1280x720. Right 42% of the frame: a bright, colorful,
> clean flat illustration of [SCENE — e.g. "a worried man in his late 60s sitting on the edge of
> his bed at night, holding a glass of water"], clearly showing [DECISION OBJECT — e.g. "the glass
> of water"]. A thick bold red (#E11D2A) arrow points at [DECISION OBJECT]. Next to the object, a
> small hand-drawn white chalk label arrow. Left 58% of the frame: empty dark charcoal chalkboard
> texture (#1C2021 to #282C2D) with faint chalk dust, no objects, kept clear for large text to be
> added later. High contrast, vivid saturated colors on the character and object, clean edges,
> readable at very small size. No text, no letters, no doctor, no white coat, no stethoscope, no
> hospital, no medical scans, no blood, no gore, no photorealism.

Kontrol: sağdaki çizim ve nesne toplam görselin en az %35–40'ını dolduruyor mu?

## Eski şablon (tarihçe — tam kara tahta, 2–5 kelime)

Thumbnail için daha az detay:

> YouTube thumbnail in the Dr. Ernest Clyde Senior Health chalkboard visual style, wide 16:9. Dark matte blackboard background with realistic chalk smudges. One very large hand-drawn white chalk illustration of [HERO OBJECT / ORGAN], with one key area highlighted in cyan chalk. One simple visual contradiction or curiosity device such as a chalk X, arrow, hidden silhouette, or highlighted target. Extremely clear at small size, minimal elements, strong negative space for 2–5 words of manually added thumbnail text. No embedded text, no photorealistic doctor, no hospital stock imagery, no neon, no clutter.

---

# 59. NARRATIVE MAP BAĞLANTISI

Her Narrative Map'te thumbnail için şu alanlar bulunmalıdır:

## THUMBNAIL PROMISE

İzleyici görseli görünce ne anlamalı?

## THUMBNAIL TEXT

2–5 kelimelik ana text.

## VISUAL SENTENCE

Görüntüyü tek cümlede tarif et.

Örnek:

> Large chalk bladder crossed out on the left; kidneys and a nighttime clock highlighted in cyan on the right.

## VISUAL TYPE

* Hero Mechanism
* Wrong Target
* Contrast
* Reveal
* Anatomy
* Risk
* Other

## EVIDENCE CHECK

Thumbnail'ın yazılı veya görsel vaadi Evidence Pack tarafından destekleniyor mu?

**YES / NO**

NO ise:

thumbnail değiştirilir.

Evidence Pack değiştirilmez.

---

# 60. THUMBNAIL TASARIM SIRASI

Thumbnail doğrudan çizilmez.

Sıra:

1. Final Evidence Pack
2. Narrative Map
3. Publish Title
4. Thumbnail Promise
5. Thumbnail Text
6. Visual Sentence
7. Chalkboard Composition
8. Small-size Test
9. Evidence Check
10. Final Export

---

# 61. SMALL-SIZE TEST

Thumbnail tamamlandığında:

görsel küçültülür.

İzleyici:

1–2 saniye içinde şunları anlayabiliyor mu?

> **VARSAYIM — ölçülmemiş** (bkz. `§0.2`). Süre sezgiseldir; kontrolün KENDİSİ
> (küçültüp okunabilirliğe bakmak) ölçülmüş bir ihtiyaçtan doğuyor ve geçerlidir.

* ana obje ne?
* problem ne?
* hangi bölge önemli?
* text ne söylüyor?

Hayırsa:

fazla karmaşıktır.

---

# 62. REFERANSLARI TAKLİT ETME KURALI

Referans görseller:

stil standardıdır.

Tek tek çizimleri kopyalamak zorunlu değildir.

Korunacak DNA:

* blackboard,
* white chalk,
* cyan accent,
* hand-drawn biology,
* clear diagram,
* visual mechanism,
* educational curiosity.

Değişebilecek:

* organ,
* kompozisyon,
* label sayısı,
* object placement,
* reveal biçimi.

---

# 63. KAÇINILACAK GÖRSEL DİLLER

Bu kanal için default olarak kullanılmaz:

* glossy 3D medical render,
* neon anatomy,
* futuristic HUD,
* blue hospital stock photography,
* shocked doctor portrait,
* red emergency arrows everywhere,
* hyper-real gore,
* cartoon mascot,
* flat corporate vector infographic,
* generic Canva health template,
* cinematic dark-hospital poster.

---

# 64. THUMBNAIL FINAL CHECK

> **DEĞİŞTİ (2026-09-14) — KARAR C listesi:** geçerli kontrol listesi budur. Eski 15 madde
> (tam kara tahta, 2–5 kelime) tarihçe olarak altta.

## KARAR C — son kontrol

1. **Yerleşim:** yazı solda %55–60, tek odak sağda %40–45 mi?
2. **Yazı açık bir cümle mi?** Bilmece ya da kişileştirme yok mu?
3. **İki blok toplam 6–8 kelime mi?** Üst sarı, alt beyaz kırmızı kutuda mı? Font Anton mu?
4. **Kararın nesnesi** görünüyor ve **kırmızı ok** ona gidiyor mu?
5. **Parlaklık:** görselin en az %35–40'ı parlak ve renkli mi? Thumbnail bütünüyle koyu değil mi?
6. **Doktor figürü yok mu?** Önlük, steteskop, işaret eden hekim yok mu?
7. **Küçük boy testi:** 168×94 boyutunda yazı okunuyor, nesne seçiliyor mu (`§61`)?
8. **Stil kilidi:** önceki thumbnail'larla aynı çizim stili, font, renkler mi?
9. **Marka detayı:** nesnenin yanında küçük beyaz tebeşir etiketi / oku var mı?
10. **Vaat videoda karşılanıyor mu?** İlk cevap ilk 250 kelimede geliyor mu (`Video Metni Stil Kılavuzu §5.1`)?
11. **Evidence Pack'i aşmıyor mu?** Tedavi vaadi, kesinlik, ölüm tehdidi yok mu (`§28–29`)?
12. **Uzmanlık unvanı ve sahte tıbbi görüntü yok mu?**
13. **Yazım:** her kelime ve varsa tıbbi terim doğru yazılmış mı?

## Eski liste (tarihçe)

Her thumbnail için:

## 1.

Chalkboard kimliği ilk bakışta belli mi?

## 2.

Tek bir hero visual var mı?

## 3.

Text 2–5 kelime civarında mı?

## 4.

Cyan yalnızca önemli şeyi mi vurguluyor?

## 5.

Mobil boyutta okunuyor mu?

## 6.

Başlığı tekrar etmek yerine tamamlıyor mu?

## 7.

Hook aynı vaadi karşılıyor mu?

## 8.

Görsel claim Evidence Pack'i aşmıyor mu?

## 9.

Gereksiz kırmızı alarm estetiği yok mu?

## 10.

Anatomi temel olarak doğru mu?

## 11.

Sahte tarama / tanı görüntüsü yok mu?

## 12.

Görsel fazla dijital / glossy görünmüyor mu?

## 13.

Gerçek chalk texture hissi var mı?

## 14.

Senior izleyici için yeterince açık mı?

## 15.

Cevabı tamamen vermeden merak yaratıyor mu?

---

# 65. VIDEO İÇİ GÖRSEL FINAL CHECK

## 1.

Görsel anlatılan cümleyi gerçekten açıklıyor mu?

## 2.

Bir karede tek ana fikir var mı?

## 3.

Hero mechanism görsel hiyerarşide öne çıkıyor mu?

## 4.

White / cyan sistemi tutarlı mı?

## 5.

Label sayısı makul mü?

## 6.

Oklar doğru akışı gösteriyor mu?

## 7.

Görseldeki tıbbi iddia Evidence Pack ile uyumlu mu?

## 8.

Anlatıcı ilerledikçe görsel de mantıklı sırayla gelişiyor mu?

## 9.

Görsel dekor değil, açıklama görevi görüyor mu?

## 10.

Aynı çizim şablonu videoda gereksiz tekrar edilmiyor mu?

---

---

# 66. KALICI VISUAL PLAN DOSYASI

Her video için görsel üretim planı geçici chat çıktısı olarak bırakılmaz.

Kalıcı olarak:

`VIS - VXX - Topic.md`

formatında kaydedilir.

Örnek:

`VIS - V14 - Morning Dizziness.md`

Bu dosyanın amacı:

# Narrative Map'teki görsel vaadi gerçek üretim planına dönüştürmektir.

VIS dosyası:

- thumbnail kararını,
- thumbnail promptunu,
- video içi board planını,
- her board'un script içindeki yerini,
- görsel tipini,
- üretim promptunu,
- final görsel kontrol sonuçlarını

tek yerde toplar.

VIS dosyası yeni bilimsel iddia üretmez.

Görsel plan:

`Evidence Pack`

ve

`Narrative Map`

tarafından belirlenen sınırlar içinde kalır.

Bir görsel fikri Evidence Pack veya Narrative Map ile çelişiyorsa:

# VIS değiştirilir.

Evidence Pack görsele uydurulmaz.

---

## 66.1. VIS DOSYASININ BAĞLANTILARI

Her VIS dosyasında en az şu bağlantılar bulunur:

## VIDEO ID

`VXX`

## EVIDENCE PACK

`EP - VXX - Topic.md`

## NARRATIVE MAP

`NM - VXX - Topic.md`

## FINAL SCRIPT

Varsa:

`SCRIPT - VXX - Topic.md`

Bu sayede:

# araştırma → anlatı planı → script → görsel üretim

zinciri geriye dönük izlenebilir.

---

## 66.2. THUMBNAIL KAYDI

VIS dosyasının ilk bölümü thumbnail planıdır.

Aşağıdaki alanlar zorunludur:

### THUMBNAIL PROMISE

İzleyici görseli görünce ne anlamalı?

...

### THUMBNAIL TEXT

2–5 kelimelik ana text.

...

### VISUAL SENTENCE

Thumbnail'ı tek cümlede tarif et.

Örnek:

> Large chalk bladder crossed out on the left; kidneys and a nighttime clock highlighted in cyan on the right.

### VISUAL TYPE

Şunlardan biri:

- Hero Mechanism
- Wrong Target
- Contrast
- Reveal
- Anatomy
- Risk
- Other

### EVIDENCE CHECK

Thumbnail'ın yazılı veya görsel vaadi Evidence Pack tarafından destekleniyor mu?

YES / NO

NO ise:

thumbnail yeniden tasarlanır.

### THUMBNAIL PROMPT

Final image-generation prompt:

...

### THUMBNAIL TEXT PLACEMENT

Text'in yerleşimi:

- left
- right
- top
- bottom
- center
- custom

### THUMBNAIL FINAL CHECK

§64 sonucu:

PASS / REVISION REQUIRED

Not:

...

---

## 66.3. VIDEO İÇİ BOARD PLANI

Script içindeki her önemli açıklayıcı görsel ayrı kayıt olarak tutulur.

Her board için:

### BOARD ID

`B01`

`B02`

`B03`

şeklinde sıralanır.

### SCRIPT CUE

Görselin hangi cümle veya bölüm sırasında ekrana geleceği.

Mümkünse script'ten kısa cue:

> “When you lie down, that fluid begins returning to your bloodstream.”

### PURPOSE

Bu board neden var?

Örnek:

- hero mechanism'i açıklamak
- wrong target'i kırmak
- anatomy göstermek
- mechanism chain göstermek
- reveal yapmak
- research context vermek
- action protocol göstermek

### VISUAL TYPE

Şunlardan biri:

- Hero Mechanism Board
- Wrong Target Board
- Mechanism Chain
- Anatomy Board
- Research Board
- Reveal Board
- Community / CTA Board
- Other

### VISUAL SENTENCE

Görseli tek cümlede tarif et.

Örnek:

> White chalk legs with fluid pooling around the ankles, followed by a cyan pathway returning through circulation toward the kidneys.

### KEY ELEMENTS

1. ...
2. ...
3. ...

### CYAN TARGET

Cyan ile özellikle hangi yapı veya akış vurgulanacak?

...

### TEXT / LABELS

Gerekliyse board üzerinde sonradan editörde eklenecek kısa label'lar:

1. ...
2. ...
3. ...

AI üretiminde yazı gerekiyorsa ayrıca belirtilir.

Default:

# text editor'de eklenir.

### IMAGE PROMPT

Final image-generation prompt:

...

### MEDICAL / VISUAL CHECK

Görsel:

- anatomik olarak makul mü?
- script ile uyumlu mu?
- Evidence Pack'i aşan bir claim oluşturuyor mu?

PASS / REVISION REQUIRED

### STATUS

PLANNED / GENERATED / APPROVED / REPLACE

---

## 66.4. BOARD SAYISI KURALI

Her script cümlesi için ayrı board oluşturulmaz.

Board yalnızca:

- görünmeyen mekanizmayı görünür hale getiriyorsa,
- önemli bir belief reversal'i destekliyorsa,
- anatomiyi anlamak için gerekiyorsa,
- güçlü bir reveal veya action step'i netleştiriyorsa

oluşturulur.

Amaç:

# görsel spam değil, görsel açıklamadır.

Tipik uzun-form videoda board sayısı konuya göre değişebilir.

Sabit sayı zorunluluğu yoktur.

Ancak aynı organın neredeyse aynı çizimi arka arkaya tekrar edilmez.

---

## 66.5. SCRIPT CUE ZORUNLULUĞU

Her board'un script içinde net bir tetik noktası olmalıdır.

Zayıf:

`B04 — kidney visual`

Doğru:

`B04 — Cue: “Your kidneys can only filter what is in your bloodstream.”`

Bu sayede editör:

- görselin ne zaman gireceğini,
- ne kadar kalacağını,
- hangi anlatım parçasını desteklediğini

anlayabilir.

---

## 66.6. BOARD PROMPT KURALI

Her board için üretim promptu sıfırdan stil tarif etmek zorunda değildir.

Ancak prompt en az şu beş şeyi belirtmelidir:

1. **subject**
2. **mechanism / action**
3. **composition**
4. **cyan target**
5. **style restrictions**

Örnek iskelet:

> Wide 16:9 authentic medical chalkboard illustration. Show [SUBJECT]. Visualize [MECHANISM] using [COMPOSITION]. Highlight only [CYAN TARGET] in muted cyan chalk while the rest remains white chalk. Dark charcoal board with realistic chalk dust and erased marks, simple educational hierarchy, no embedded text, no photorealistic anatomy, no glossy 3D render, no neon, no fake diagnostic scan.

---

## 66.7. GÖRSEL CLAIM KONTROLÜ

VIS dosyasındaki her:

- thumbnail,
- organ çizimi,
- arrow chain,
- before/after,
- highlight,
- X işareti,
- label

potansiyel bir claim olarak değerlendirilir.

Örneğin script yalnızca:

“may be associated with”

diyorsa, görsel kesin sebep-sonuç zinciri gibi tasarlanmamalıdır.

Aynı şekilde Evidence Pack stroke outcome taşımıyorsa:

görselde patlayan beyin damarı kullanılamaz.

# Görsel claim de claim'dir.

---

## 66.8. VIS DOSYASI FINAL CHECK

Görsel üretim tamamlandıktan sonra iki ayrı kontrol yapılır.

### A. Thumbnail

`Thumbnail ve Görsel Stil Standardı.md §64`

uygulanır.

Sonuç:

PASS / REVISION REQUIRED

### B. Video içi boards

`Thumbnail ve Görsel Stil Standardı.md §65`

uygulanır.

Sonuç:

PASS / REVISION REQUIRED

İki kontrol de PASS olmadan VIS dosyası tamamlanmış sayılmaz.

---

## 66.9. VIS FINAL ŞABLONU

Her yeni video için aşağıdaki format kullanılır:

---

# VISUAL PLAN

## VIDEO ID

VXX

## VIDEO TOPIC

...

## EVIDENCE PACK

`EP - VXX - Topic.md`

## NARRATIVE MAP

`NM - VXX - Topic.md`

## FINAL SCRIPT

`SCRIPT - VXX - Topic.md`

---

# THUMBNAIL

## THUMBNAIL PROMISE

...

## THUMBNAIL TEXT

...

## VISUAL SENTENCE

...

## VISUAL TYPE

...

## EVIDENCE CHECK

YES / NO

## THUMBNAIL PROMPT

...

## THUMBNAIL TEXT PLACEMENT

...

## THUMBNAIL FINAL CHECK

PASS / REVISION REQUIRED

## NOTES

...

---

# BOARD B01

## SCRIPT CUE

...

## PURPOSE

...

## VISUAL TYPE

...

## VISUAL SENTENCE

...

## KEY ELEMENTS

1. ...
2. ...
3. ...

## CYAN TARGET

...

## TEXT / LABELS

...

## IMAGE PROMPT

...

## MEDICAL / VISUAL CHECK

PASS / REVISION REQUIRED

## STATUS

PLANNED / GENERATED / APPROVED / REPLACE

---

# BOARD B02

Aynı format.

---

# BOARD B03

Aynı format.

---

Gerektikçe devam edilir.

---

# VIS FINAL STATUS

## THUMBNAIL §64

PASS / REVISION REQUIRED

## VIDEO BOARDS §65

PASS / REVISION REQUIRED

## FINAL DECISION

APPROVED / REVISION REQUIRED

## NOTES

...

---

# 67. MASTER GÖRSEL STANDARDI

Bir Dr. Ernest Clyde görseli görüldüğünde izleyicinin hissi:

# “Bir doktor bana bunu tahtada çizerek ilk kez gerçekten anlaşılır hale getiriyor.”

olmalıdır.

Görselin görevi:

**daha dramatik göstermek değil, görünmeyen mekanizmayı görünür hale getirmektir.**

---

# 68. TEK CÜMLELİK KURAL

# Koyu kara tahta, beyaz tebeşir, cyan mekanizma vurgusu, tek güçlü fikir ve bilimsel olarak savunulabilir bir görsel vaat.
