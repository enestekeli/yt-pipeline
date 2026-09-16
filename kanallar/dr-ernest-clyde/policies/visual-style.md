# Visual Style — Dr. Ernest Clyde

Kaynak: `kanalmd/Thumbnail ve Görsel Stil Standardı.md`. Bu dosya o belgenin MODELE GİDEN
talimat özeti.

> **KAPSAM: YALNIZ VIDEO İÇİ KARELER.** Buradaki her kural kara tahta üzerindeki video karesi
> içindir. Thumbnail (kapak) kuralları ayrı bir dosyadadır ve video karelerine uygulanmaz.

## Ana görsel kimlik

**MEDICAL CHALKBOARD EXPLAINER.**

Koyu siyah/kömür kara tahta · gerçek tebeşir dokusu · beyaz el çizimi · açık mavi vurgu ·
sınırlı yardımcı renk · basitleştirilmiş anatomik çizimler · oklar · işaretler · kısa
açıklamalar · fiziksel olarak çizilmiş hissi.

Hedef duygu: **bir doktorun karmaşık biyolojiyi tahtada sadeleştirerek anlatması.**

İki uçtan da uzak durulur: *temiz dijital infografik* gibi görünmez, *amatör karalama*
gibi de görünmez.

## Palet

Tahta zemin yaklaşık `#1C2021 – #282C2D`. **Tam düz siyah tercih edilmez** — tahta
dokusu görünmelidir. Çizim ve yazı beyaz; **açık mavi kanalın imza vurgu rengidir** (turkuaz ya da
yeşil değil). Sıcak turuncu-kırmızı nadir: yalnız hasar/ısı/iltihap anlatılırken birkaç ince çizgi,
asla dolgu. Organlar beyaz tebeşir çizgi + taramayla çizilir, anlatılan bölge açık mavi; organlar
pembe/ten/turuncu boyanmaz.

Ölçüm (2026-09-14, referans 13 kare vs yayınlanmış kareler, aynı boy ve JPEG sıkıştırmasıyla
kontrollü): açık mavi referansta ~%2, V5/V7 karelerinde ~%0,01–0,06; turuncu-kırmızı referansta
~%0,3–0,5, V5/V7'de ~%3,3–4,2. Parlaklık ve kontrast referansla aynıydı — fark renk vurgusunda.

Kırmızı alarm estetiği **varsayılan değildir.** Her kare uyarı tonunda çizilmez; kırmızı
gerçekten risk anlatılan yerde kullanılır, yoksa etkisini kaybeder.

## Işık ve atmosfer STİL ÇAPASINA aittir

Sahne içeriği NE çizildiğini anlatır (figür, nesne, jest, tebeşirle çizilmiş bir ışık
huzmesi). Gerçek dünya parlaklığı, parlama ya da ruh hâli kelimeleri (bright, harsh,
soft, dim, glowing) sahne içeriğine YAZILMAZ — onlar stil çapasının işidir.

Ölçülmüş hata: bir sahne içeriği "brightly lit gymnasium, harsh overhead fluorescent
lights" yazdı, stil çapası "worn dark chalkboard" diyordu; ikisi çeliştiği için model
tahta stilini komple bıraktı ve fotoğraf gibi bir görsel üretti. Çelişki o detayı değil,
karenin tüm stilini bozar.

## Stil çapası

Her satırda AYNI cümle kullanılır. Kare kare değişirse kareler farklı videolardan
gelmiş gibi görünür. Tam stil açıklaması her satıra kopyalanmaz; özet cümle yeter.

## İnsan figürü YOK (2026-09-16)

Karede kişi, yüz, siluet, doktor/hemşire/hasta, el, parmak, kol, ayak, bacak **çizilmez** (tebeşir
el bile). Görsel üretici tebeşir figür istendiğinde bile gerçekçi el/doktor çiziyordu. Günlük an
nesne ve mekânla, vücut konusu iç şemayla (kas lifi, sinir yolu, damar, eklem kesiti) anlatılır.
Kontrol: `format.gorselKurallari.yasakDesenler → insan_figuru`.

## Anatomi

Basitleştirilmiş ama **doğru.** Stil uğruna anatomi bozulmaz. Hero organ öne çıkar,
mekanizma okları akışı gösterir. Wrong target görseli ile gerçek mekanizma görseli
birbirinden ayırt edilebilir olmalı — videonun temel iddiası görselde de okunur.

## Ekran metni

Her karede o anda anlatılan cümle, görselin İÇİNDE, tebeşirle yazılmış gibi durur:
**8–12 kelime**, seslendirilen cümleden **birebir** (cümle uzunsa anahtar kısmı), sağda dikey
sütun, alt şerit boş. Etiketler en fazla 3–4 kelime. Tıbbi terim metindeki gibi yazılır.

Neden kısa uç: referans board'lar 13–20+ kelime taşıyor ama görsel üreticisi uzun metinde ve
tıbbi terimde harf hatası yapıyor. Boru hattında metni editörde bindiren bir adım yok; metni
görsel üretici yazıyor. Kısa tutmak + Flow'daki ×2 varyanttan yazımı doğru olanı seçmek bu
riskin pratik karşılığı.

## Sahne tipleri

Harfler `Thumbnail ve Görsel Stil Standardı.md §34–40` ile aynıdır: A hero mekanizma ·
B yanlış hedef · C mekanizma zinciri · D anatomi · E araştırma (sembol, kanıt değil) ·
F reveal · G CTA. Eklenenler: H günlük an (yalnız mekân + nesne, kişi yok) · I sayı/grafik · J adımlar ·
K geniş tahta (el yok). Aynı harf art arda gelmez; açıklamayı A, C ve D taşır.

## Görsel sıklığı — ÖLÇÜLDÜ (2026-09-13)

Rakip kanallarda görsel başına **≤ ~10,6 sn** (Ares ve Elias, 24 video, YouTube önizleme
kareleri üzerinden zoom'a dayanıklı karşılaştırma). Bizde **~17 sn** (7 video; ölçüm kendi
bilinen değerimizle — 45 kelime/kare, ~160 kelime/dk — tutarlı çıktı). Rakip değeri üst
sınırdır: önizleme 10 sn'de bir kare verdiği için daha sık değişim ayırt edilemiyor.

Kanal ayarı: **28 kelime/kare ≈ 10,5 sn.** 3.900 kelimelik metin ≈ 139 kare.

## Stil referansı

Flow'a giden referans görseli `kanallar/dr-ernest-clyde/referans/stil-referansi.png`.
Dosya yoksa (ve ayarlarda elle bir Flow referans ID'si girilmemişse) üretim **referanssız**
sürer; prompt "doku/ışık referanstan gelir" dediği için stili hiçbir şey taşımaz.
2026-09-13'te dosya bu yolda **yoktu** ve kanal profilinde görsel stil, sahne tipleri ve
ekran metni ayarları boştu. Geçmiş videoların hangisinin referanssız üretildiği doğrulanmadı.
