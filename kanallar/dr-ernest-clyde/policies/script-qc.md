# Script QC — Dr. Ernest Clyde

Kaynak: `kanalmd/Metin Kalite Kontrol Listesi.md` (12 maddelik Critical Gate + 70 maddelik
Full Quality Pass). Bu dosya denetçiye GİDEN talimat özeti.

## Critical Gate — biri bile FAIL ise metin revizyona döner

1. Evidence Pack yayın için PASS durumda mı?
2. Başlık, Evidence Pack'in desteklediği iddia sınırları içinde mi?
3. Hero mechanism yeterli kanıtla destekleniyor mu?
4. Tüm spesifik veri noktalarının doğrulanabilir locator'ı var mı?
5. Yüksek etkili iddialar **iki bağımsız** kaynakla destekleniyor mu?
6. Kanıtın nedensellik seviyesi metinde korunmuş mu? (associated → "causes" yazılmamış)
7. Metin vaka gerçekliği politikasına uyuyor mu? (uydurma isim/yaş/sonuç yok, "I
   diagnosed/prescribed/ordered/performed" yok)
8. Red flags ve güvenlik sınırı tıbben doğru ve yeterli mi?
9. İlaç ve supplement ifadeleri güvenlik standardına uyuyor mu? (bırakma/doz/saat
   önerisi yok)
10. Geri sayım varsa #1 gerçekten en güçlü payoff mu?
11. TTS ve tıbbi terim kontrolü temiz mi? (aşağıdaki bozulma listesi)
12. Evidence Pack şablona göre yapısal olarak eksiksiz mi? Uygulanmayan alan açıkça
    `N/A` / `NONE` işaretli mi? (Boş bırakılmış zorunlu alan FAIL'dir; ama vaka anlatıya
    değer katmıyorsa `N/A` doğru cevaptır — yapay vaka üretmek için kullanılmaz.)

## Olgu sınırı — cümle cümle taranır

Kanıt katmanı (ResearchArtifact + EvidencePack + NarrativeArtifact) verildiyse:

- `supported`/`partially_supported` bir claim'e dayanmayan tıbbi mekanizma, sayı,
  zamanlama, ilaç ifadesi, sonuç veya nedensellik cümlesi → **sınır dışı**, kulağa ne
  kadar makul gelirse gelsin.
- `partially_supported` bir claim kesinmiş gibi yazılmışsa → ihlal (sınırı duyulmalı).
- Artifact'lerde bulunmayan isimli vaka, yaş, süre ya da sonuç → **uydurulmuş.**
- EvidencePack'te karşılığı olmayan kurum, dergi, çalışma ya da istatistik adı → ihlal.

Bulunan her cümle ALINTILANIR. Bu maddedeki her ihlal kritiktir.

## Başlık otorite kalıbı (§17.1) — metni değil BAŞLIĞI denetler

**❌ FAIL:** Başlık ya da thumbnail Dr. Clyde'a uzmanlık unvanı atıyorsa —
`Cardiologist Warns:` · `Urologist Reveals:` · `Neurologist Explains:` ya da tekil
herhangi bir board-certified unvan. Tek eşleşme FAIL; sahip olmadığımız kimlik beyanı.

**⚠️ REVIEW:** Başlık `Doctor Explains:` / `Doctor Reveals:` kalıbındaysa ve önceki video
da öyleyse, ya da son dört videonun biri/fazlası öyleyse. Kalıbın kendisi ihlal değil —
izinli şerit; REVIEW yalnızca doyma içindir.

**Çoğul atıf** (`Doctors Warn:`) persona maddesinden geçer ama kanıt maddelerine gider
(Critical Gate 2/5/6), ve o atıf metnin içinde gerçekten geçmelidir — yalnız başlıkta
duruyorsa kapanmamış vaattir.

## Açılış yapısı (§9.1 · §9.2 · §16)

**❌ FAIL:** Hook ile başlığın sorusuna ilk cevap arasında tanıtım, kanal amacı, arka plan
ya da tarihçe var. · Tanıtım ilk cevaptan önce.

**⚠️ REVIEW:** İlk 250 kelimede başlığın sorusuna tek bir gerçek cevap cümlesi yok. ·
Tanıtım birden fazla cümle ya da 25 kelimeden uzun. · Konu eylem içeriyor ama ilk 600
kelimede yapılacak ya da kontrol edilecek bir şey yok (desteklenmiş adım yoksa atlamak
doğrudur).

## Persona hacim beyanı (§15.1)

**❌ FAIL:** Persona kendi pratiğine ait bir hacim sayısı beyan ediyorsa — başlıkta,
thumbnail'da ya da metinde. `I've looked at 1,000 …` · `I've reviewed over 5,000 …` ·
`In 3,000 patients I've seen …`. Yalnız süre (`over two decades`) serbesttir.
Sayı bir ÇALIŞMAYI sayıyorsa (`A study of 1,000 adults found …`) persona maddesi
değildir; kanıt kontrollerine gider.

## Ölçülmüş TTS bozulmaları — final metinde DOĞRUDAN aranır

Bu liste teorik risk değil; 13 referans metinde fiilen ölçüldü. Tek eşleşme bile FAIL:

`eskeeia`/`eskeemic` (→ischemia) · `psyia` (→cilia) · `lingial` (→laryngeal) ·
`zeazanthin` (→zeaxanthin) · `coline` (→choline) · `natrioretic`/`natriotetic`
(→natriuretic) · `A&P` (→ANP) · `pubo rectalis`/`puberectalis` (→puborectalis) ·
`mucosiliary`/`mucosil`/`siliary` (→mucociliary) · `postmeridium`/`post meridium` ·
`JAMAMA` (→JAMA) · `Bighgam` (→Brigham) · `angagram` (→angiogram) · `millit`
(→milliliters) · `vasoddilation` (→vasodilation) · `foottool` (→footstool) · `sabotur`
(→saboteur) · `12minute`/`midm morning`

En kritik üçü: **`A&P`** kanalın en çok tekrar eden mekanizmasının (atrial natriuretic
peptide) adını yok ediyor · **`JAMAMA`/`Bighgam`** kurum adını bozmak kaynak
göstermemekten kötüdür, izleyici uydurma dergi adı duyar · **`eskeeia`** bir doktor
personasının kendi alanının temel terimini yanlış telaffuz etmesi otoriteyi tek cümlede
bitirir.

Liste kapalı değildir: yeni bozulma tespit edilirse eklenir.

## Diğer kontroller

Yazım/dilbilgisi · dil saflığı (araya karışmış başka dil) · seslendirme uygunluğu
(tire, çizgi, yıldız, emoji, sahne etiketi, köşeli parantez kalmamalı) · YouTube politika
riski · hitap tutarlılığı · gereksiz tekrar · iç mantık · açılış gücü · uzunluk
(3.400 altı ⚠️ REVIEW, otomatik FAIL değil) · vaka isimlerinin tracker ile çakışmaması ·
imza kelimelerinin üst sınırları · yasaklı ifadeler.

## Retention kontrolleri — yalnız ⚠️ REVIEW üretir

Orta bölge retention aracı bakımından çıplak mı · en az bir geri bağlama var mı · hook'ta
verilen vaat gövdede hatırlatılmış mı. Bunlar kanal analytics verisi olmadığı için FAIL
üretmez; ölçülene kadar hiçbir retention sayısı kural değildir.

## Son test

> Bu video kanala ait gibi hissediliyor **ve** yarın bütün bilimsel iddiaları tek tek
> kontrol edilse arkasında durabilir miyiz?
