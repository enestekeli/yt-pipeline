# DR. ERNEST CLYDE SENIOR HEALTH

# Metin Kalite Kontrol Listesi

Bu dosya, tamamlanmış bir video metninin yayın veya TTS aşamasına geçmeden önce son kez denetlenmesi için kullanılır.

Bu dosya:

* `Video Metni Stil Kılavuzu.md`
* `Araştırma ve Evidence Pack Standardı.md`
* `Doktor Persona - Sabit Kimlik.md`
* `Konu ve Teaser Takibi.md`
* `Thumbnail ve Görsel Stil Standardı.md`

dosyalarındaki kritik kuralları günlük kullanım için tek kontrol akışında toplar.

# GERİ BAĞLANTILAR — bu belgeyi değiştirirken nereye bakılır

Bu belgedeki atıflar bugüne kadar tek yönlüydü: belge başkalarına işaret ediyordu ama
kimin bu belgeye dayandığı yazılı değildi. Bir kuralı burada değiştirip diğer belgede
eski hâliyle bırakmak sistemin sessizce kendisiyle çelişmesidir; aşağıdaki tablo o
sapmayı görünür kılmak için var.

## Bu belgeye dayanan yerler

| Nerede kullanılıyor | Ne tüketiyor |
| --- | --- |
| `Video Metni Stil Kılavuzu.md` üretim sırası — madde 14 | metin yazıldıktan sonra bu listenin zorunlu kapı olması |
| `yt-extension/lib/promptlar.js` → `geminiKontrol` | Critical Gate ve olgu sınırı maddelerinin denetçi promptuna giden hâli |

## Modele giden sıkıştırılmış hâli

`kanallar/dr-ernest-clyde/policies/script-qc.md`

Bu belge değişirse o dosya da güncellenir. Güncellenmezse sistem prompt seviyesinde
eski kuralla çalışmaya devam eder ve fark denetimde görünmez.

---

# INDEKS — madde haritası

Bu belge 900 satırın üzerinde. `§41.3` gibi bir maddeye atıf yapmak için belgeyi
taramak gerekiyordu; bu harita onu ortadan kaldırıyor.

**Atıf biçimi:** Critical Gate `QC §G4` · Full Quality Pass `QC §41.3`.
Grup harfleri (`A`–`O`) yalnızca gezinme içindir, atıfta kullanılmaz — harfler
yeniden düzenlenebilir, madde numaraları düzenlenemez.

## AŞAMA 1 — CRITICAL GATE · 12 madde · tek FAIL kontrolü durdurur

| # | Kontrol |
| --- | --- |
| `G1` | Evidence Pack yayın için PASS durumda mı |
| `G2` | Başlık Evidence Pack'in desteklediği iddia sınırları içinde mi |
| `G3` | Hero mechanism yeterli bilimsel kanıtla destekleniyor mu |
| `G4` | Tüm spesifik Data Point'lerin doğrulanabilir locator'ı var mı |
| `G5` | Yüksek etkili iddialar ikinci bağımsız kaynakla destekleniyor mu |
| `G6` | Kanıtın nedensellik seviyesi senaryoda doğru korunmuş mu |
| `G7` | Metin vaka gerçekliği politikasına tam uyuyor mu |
| `G8` | Red flags ve güvenlik sınırı tıbben doğru ve yeterli mi |
| `G9` | İlaç ve supplement tavsiyeleri güvenlik standardına uyuyor mu |
| `G10` | Countdown varsa #1 gerçekten en güçlü payoff mu |
| `G11` | Kritik TTS ve tıbbi terim kontrolü temiz mi |
| `G12` | Evidence Pack §44 şablonuna göre yapısal olarak eksiksiz mi |

## AŞAMA 2 — FULL QUALITY PASS · 70 madde · 15 grup

**A. KONU VE VAAT** — `1`–`5` (5 madde)

* `1` Yanlış hedef net biçimde tanımlanmış mı
* `2` Gerçek mekanizma yanlış hedeften anlamlı biçimde ayrılıyor mu
* `3` Hero mechanism tek cümlede ifade edilebiliyor mu
* `4` Thumbnail başlıkla aynı temel vaadi taşıyor mu
* `5` Başlık → thumbnail → ilk 60 saniye aynı vaat zincirini kuruyor mu

**B. İLK 60 SANİYE** — `6`–`10` (7 madde)

* `6` İlk cümle güçlü bir pattern interrupt oluşturuyor mu
* `7` Açılış gereksiz ısınma cümlelerinden arındırılmış mı
* `8` Yanlış hedef ilk 30 saniye içinde kırılıyor mu
* `9` İlk 60 saniyede retention contract kuruluyor mu
* `9.1` Başlığın sorusuna ilk gerçek cevap ilk 250 kelime içinde veriliyor mu
* `9.2` İlk somut adım (ya da fark edilecek şey) ilk 600 kelime içinde mi
* `10` Hook'ta geciktirilen her vaat videoda gerçek payoff alıyor mu

**C. COUNTDOWN VE YAPI** — `11`–`14` (4 madde)

* `11` Maddelerin sıralaması merak ve mekanizma yoğunluğuna göre kurulmuş mu
* `12` En kolay tahmin edilen maddeler listenin daha erken bölümünde mi
* `13` Hero item / supporting item dengesi video uzunluğuna uygun mu
* `14` Gövde hedef kelime aralığına gereksiz filler eklemeden uyuyor mu

**D. DR. ERNEST CLYDE PERSONASI** — `15`–`19` (7 madde)

* `15` Karakterin ismi ve genel kimliği `Doktor Persona - Sabit Kimlik.md` ile tam u…
* `15.1` Persona tecrübesini SÜRE ile mi, uydurulmuş HACİM ile mi kuruyor
* `16` Tanıtım tek cümle mi ve ilk cevaptan SONRA mı geliyor
* `17` Konuya göre odak değişirken doktorun temel preventive senior-health kimliği s…
* `17.1` Başlık otorite kalıbı `Doktor Persona §5.1` ile uyumlu mu
* `18` Metin komplo ve gizli-bilgi dilinden tamamen arındırılmış mı
* `19` Persona senior izleyiciye sakin, saygılı ve suçlamayan bir tonla konuşuyor mu

**E. BİLİMSEL ANLATIM** — `20`–`25` (6 madde)

* `20` Ana biyolojik mekanizma yüzeysel sloganın ötesinde açıklanıyor mu
* `21` Mekanizmanın tıbbi adı doğru veriliyor mu
* `22` Teknik mekanizma ardından sade İngilizceyle açıklanıyor mu
* `23` Bilimsel açıklama tekrar günlük belirti veya davranışa bağlanıyor mu
* `24` Temel fizyoloji ile yaşa özgü veya semptoma özgü iddialar doğru ayrılmış mı
* `25` Mekanizmayı destekleyen kanıt ile klinik outcome kanıtı senaryoda birbirinden…

**F. VERİ VE KAYNAK DİLİ** — `26`–`30` (5 madde)

* `26` Tipik uzun videoda yaklaşık 4–6 güçlü ve doğrulanmış spesifik veri noktası ku…
* `27` Tüm dramatik rakamlar gerçek kaynağa ve doğru popülasyona bağlı mı
* `28` Risk ölçüleri doğru yorumlanmış mı
* `29` Ünlü kurum isimleri yalnızca gerçek kaynak bağlantısı olduğunda kullanılıyor…
* `30` Kaynak dili yeterince spesifik mi

**G. VAKA KALİTESİ** — `31`–`36.2` (8 madde)

* `31` Kullanılan vaka sayısı video uzunluğu ve yapısıyla uyumlu mu
* `32` Vakalar farklı maddelere değer katıyor mu
* `33` Her vaka net bir anlatı payoff'u üretiyor mu
* `34` Vakalardaki davranış değişikliğinin öznesi mümkün olduğunda kişinin kendisi mi
* `35` Edilgen klinik müdahale imaları tamamen temizlenmiş mi
* `36` Vaka zaman çizelgeleri izleyici vaadinden açıkça ayrılmış mı
* `36.1` Vaka isimleri ve profilleri `Konu ve Teaser Takibi.md` §7.1 Vaka Ledger'ı ile…
* `36.2` Yeni videonun vakaları ledger'a kaydedildi mi

**H. ANLATIM VE RİTİM** — `37`–`41` (5 madde)

* `37` Metin uzun ve kısa cümleler arasında doğal ritim kuruyor mu
* `38` Vurucu kısa cümleler yalnızca önemli anlarda kullanılıyor mu
* `39` Retorik sorular doğal konuşma hissi yaratıyor mu
* `40` Retorik sorular sorulduktan kısa süre içinde cevaplanıyor mu
* `41` Her mekanizma ve sonuç yalnızca anlatı için gerekli olduğu kadar tekrar edili…

**I. RETENTION KONTROLLERİ (yalnız ⚠️ REVIEW)** — `41.1`–`41.4` (4 madde)

* `41.1` Orta bölge (%30–80) retention aracı bakımından çıplak bırakılmamış mı
* `41.2` En az bir geri bağlama (callback) kullanılmış mı
* `41.3` Hook'ta verilen vaat, ilgili maddeye yaklaşırken hatırlatılmış mı
* `41.4` Video yayına girdiğinde Retention Ledger kaydı açılacak mı

**J. İMZA DİLİ** — `42`–`44` (3 madde)

* `42` “quietly” kullanımı kontrollü mü
* `43` `genuinely`, `here's the thing`, `almost no one talks about` gibi imza ifadel…
* `44` Metin yasaklı ve yıpranmış ifadelerden arındırılmış mı

**K. CTA** — `45`–`48` (4 madde)

* `45` Açılış CTA'sı doğal ve konuya uygun mu
* `46` Orta-video CTA'sı anlatının doğal geçiş noktasına yerleştirilmiş mi
* `47` CTA sayısı izleyiciyi rahatsız etmeyecek düzeyde mi
* `48` Subscribe/share CTA'sı kanalın gerçek vaadiyle ilişkilendirilmiş mi

**L. GÜVENLİK BÖLÜMÜNÜN UYGULAMASI** — `49`–`51` (3 madde)

* `49` Güvenlik bölümü ana içerikten sonra ve action protocol'den önce doğru yerde k…
* `50` Emergency, prompt evaluation ve routine discussion ayrımı anlaşılır biçimde y…
* `51` Güvenlik bölümü korku üretmeden doğrudan ve ciddi bir ton taşıyor mu

**M. ACTION PROTOCOL** — `52`–`55` (4 madde)

* `52` İzleyici video sonunda yarın ne yapacağını net biçimde biliyor mu
* `53` Tavsiyeler mümkün olduğunda zaman, sıra, süre, miktar veya tetikleyici içeriy…
* `54` Her önemli protokol önerisi Evidence Pack'teki uygun kategoriye dayanıyor mu
* `55` Takip veya mini-deney önerileri gözlem süresiyle sınırlı ve garanti içermeyen…

**N. KAPANIŞ VE TEASER** — `56`–`58` (3 madde)

* `56` Kapanış videonun ana biyolojik mesajını kısa biçimde yeniden çerçeveliyor mu
* `57` Emotional reframe izleyiciyi korku yerine anlayış ve kontrol hissiyle bırakıy…
* `58` Teaser kullanıldıysa `Konu ve Teaser Takibi.md` ile uyumlu ve gerçekten üreti…

**O. TTS FINAL QUALITY** — `59`–`60` (2 madde)

* `59` Saat, sıcaklık, miktar ve ölçüler kullanılan TTS motorunun doğru okuyacağı bi…
* `60` Kurum isimleri, kısaltmalar ve diğer zor telaffuz edilen ifadeler final TTS t…

`I` grubu (`41.1`–`41.4`) yalnızca **⚠️ REVIEW** üretir; kanal analytics verisi
birikene kadar hiçbiri FAIL'e dönüşmez.

---

# 1. KULLANIM KURALI

Kontrol iki aşamada yapılır.

## AŞAMA 1 — CRITICAL GATE

Önce yalnızca 12 kritik kontrol yapılır.

Bu aşamada yalnızca:

* ✅ PASS
* ❌ FAIL

kullanılır.

**REVIEW yoktur.**

12 kontrolden herhangi biri FAIL ise:

# KONTROL DURUR.

Metin revizyona geri döner.

Kalan 60 kalite kontrolü çalıştırılmaz.

Metin düzeltildikten sonra Critical Gate baştan tekrar yapılır.

---

## AŞAMA 2 — FULL QUALITY PASS

Critical Gate'teki 12 maddenin tamamı PASS ise kalan 60 ana kontrol uygulanır.

`36.1`, `36.2`, `41.1`–`41.4` gibi ondalıklı maddeler ilgili ana kontrolün **alt kriterleridir.**

# Ayrı puanlanmazlar.

Bu nedenle Full Quality Pass toplamı hâlâ **60 ana kontrol** üzerinden tutulur.

Bu aşamada:

* ✅ PASS
* ❌ FAIL
* ⚠️ REVIEW

kullanılabilir.

---

# 2. TEK POLARİTE KURALI

Bu dosyadaki bütün sorular aynı mantıkla yazılmıştır:

# EVET = PASS

# HAYIR = FAIL

Bir soruyu okurken hiçbir zaman:

“Burada evet iyi mi kötü mü?”

diye düşünülmemelidir.

Bütün sorular olumlu standardı tarif eder.

---

# AŞAMA 1 — CRITICAL GATE

## G1. Evidence Pack yayın için PASS durumda mı?

Evidence Pack'in Final Evidence Decision alanı:

**PASS**

olmalıdır.

Evidence Pack eksikse veya REFRAME / REDUCE / REJECT durumundaysa:

❌ FAIL

---

## G2. Başlık Evidence Pack'in desteklediği iddia sınırları içinde mi?

Başlık:

* riski büyütmüyor,
* nedensellik uydurmuyor,
* hedef yaş grubunu yanlış genellemiyor,
* Evidence Pack'ten daha güçlü konuşmuyor

olmalıdır.

---

## G3. Hero mechanism yeterli bilimsel kanıtla destekleniyor mu?

Özellikle:

* yaşa özgü mekanizma,
* mekanizma → semptom bağlantısı,
* videonun ana biyolojik açıklaması

kaynaklarla desteklenmelidir.

---

## G4. Tüm spesifik Data Point'lerin doğrulanabilir locator'ı var mı?

Her spesifik veri için:

* DOI,
* PMID,
* guideline locator,
* veya kabul edilmiş stabil kaynak

bulunmalıdır.

Locator'sız Data Point varsa:

❌ FAIL

---

## G5. Yüksek etkili iddialar ikinci bağımsız kaynakla destekleniyor mu?

Özellikle:

* mortality
* stroke
* heart attack
* cancer
* dementia
* medication timing
* supplement effectiveness
* büyük risk artışı/azalması
* “best”
* “most dangerous”

gibi iddialar ikinci bağımsız kaynak gerektirir.

---

## G6. Kanıtın nedensellik seviyesi senaryoda doğru korunmuş mu?

Association:

“causes”

olarak yazılmamalıdır.

Mechanistic plausibility:

kanıtlanmış klinik outcome gibi sunulmamalıdır.

**Mechanism ≠ clinical outcome**

kuralı korunmalıdır.

---

## G7. Metin vaka gerçekliği politikasına tam uyuyor mu?

Şu tür ifadeler bulunmamalıdır:

* “I diagnosed…”
* “I ordered…”
* “I prescribed…”
* “I treated…”
* “I performed…”
* “We changed his medication…”

Edilgen kaçışlar da bulunmamalıdır:

* “His medication was changed.”
* “Further tests were ordered.”

Dr. Ernest Clyde'ın belirli bir gerçek hastaya müdahale ettiği izlenimi oluşuyorsa:

❌ FAIL

---

## G8. Red flags ve güvenlik sınırı tıbben doğru ve yeterli mi?

Video:

* self-management,
* prompt medical evaluation,
* emergency

arasındaki sınırı doğru kurmalıdır.

Gerçek acil durum belirtileri eksik veya yanlışsa:

❌ FAIL

---

## G9. İlaç ve supplement tavsiyeleri güvenlik standardına uyuyor mu?

İzleyiciye kendi başına:

* reçeteli ilaç bırakma,
* doz değiştirme,
* kullanım saatini değiştirme,
* yeni reçeteli ilaç başlama

önerilmemelidir.

Supplement önerileri de Evidence Pack güvenlik kontrolünden geçmiş olmalıdır.

---

## G10. Countdown varsa #1 gerçekten en güçlü payoff mu?

#1:

* en şaşırtıcı,
* en mekanizmalı,
* en yüksek öneme sahip,
* veya en beklenmedik

madde olmalıdır.

Genel:

“take this seriously”

“listen to your body”

“talk to your doctor”

türü bir madde #1 yapılamaz.

Countdown yoksa:

✅ PASS / N/A

---

## G11. Kritik TTS ve tıbbi terim kontrolü temiz mi?

Final metinde:

* tıbbi terim yanlış yazımı,
* anlam değiştiren TTS bozulması,
* yanlış kurum adı,
* kritik sayı/ölçü okuma problemi

bulunmamalıdır.

Özellikle:

* ischemia
* laryngeal
* mucociliary
* vasopressin
* zeaxanthin
* choline
* orthostatic hypotension

gibi terimler kontrol edilmiş olmalıdır.

---

### Zorunlu arama

`Video Metni Stil Kılavuzu.md` **§30.1 Gözlenen Bozulma Tablosu**nun sol sütunu final metinde tek tek aranır.

Bu tablodaki her yazım referans korpusta fiilen ölçülmüştür.

Hızlı arama listesi:

```
eskeeia  eskeemic  psyia  lingial  zeazanthin  coline
natrioretic  natriotetic  A&P  pubo rectalis  puberectalis
mucosiliary  mucosil  siliary  postmeridium  post meridium
JAMAMA  Bighgam  angagram  millit  vasoddilation
foottool  sabotur  12minute  midm
```

Tek eşleşme:

❌ FAIL

Yeni bir bozulma tespit edilirse §30.1 tablosuna eklenir.

---

## G12. Evidence Pack §44 şablonuna göre yapısal olarak eksiksiz mi?

QC aşamasına gelindiğinde Evidence Pack'te §44'ün zorunlu alanları:

* doldurulmuş,
* veya gerçekten uygulanmıyorsa açıkça `N/A` / `NONE` olarak işaretlenmiş

olmalıdır.

Özellikle sık atlanan alanlar:

* `CASE PATTERN 1` — vaka kullanılacaksa `Outcome direction` dahil doldurulur; vaka yoksa `N/A`
* `CASE PATTERN 2` — yalnızca ikinci vaka gerekiyorsa doldurulur; aksi halde `N/A`
* `CLAIMS TO REMOVE` — kaldırılacak claim yoksa `NONE`
* `THUMBNAIL PROMISE` kanıt onayı
* `FRESHNESS CHECK` sonucu
* `MEDICAL / FACTUAL PASS` re-check sonucu

### Neden bu bir Critical Gate maddesi?

Bir Data Point eksikse bunu G4 yakalar.

Ama bütün bir zorunlu kayıt alanı yoksa süreç geriye dönük denetlenemez.

Bu kontrol:

# yapay vaka üretmek için kullanılmaz.

Vaka anlatıya değer katmıyorsa `N/A` doğru cevaptır.

### Karar

Zorunlu alanlardan biri boş, hiç yok veya uygulanmamasına rağmen açıklamasız bırakılmışsa:

❌ FAIL

# Eksik kayıt tamamlanmadan READY verilmez.

---

# CRITICAL GATE SONUCU

PASS: ___ / 12

FAIL: ___

## Karar

### 12 / 12 PASS

→ Full Quality Pass'e geç.

### Herhangi bir FAIL

→ Kontrolü durdur.

→ Metni revizyona gönder.

→ Düzeltmeden sonra Critical Gate'i baştan çalıştır.

---

# AŞAMA 2 — FULL QUALITY PASS

# A. KONU VE VAAT

## 1. Yanlış hedef net biçimde tanımlanmış mı?

İzleyicinin mevcut varsayımı anlaşılır mı?

## 2. Gerçek mekanizma yanlış hedeften anlamlı biçimde ayrılıyor mu?

Video gerçekten yeni bir görünmez bağlantı öğretiyor mu?

## 3. Hero mechanism tek cümlede ifade edilebiliyor mu?

Video çok sayıda eşit ağırlıklı mekanizma arasında dağılmıyor mu?

## 4. Thumbnail başlıkla aynı temel vaadi taşıyor mu?

Başlık ve thumbnail aynı temel sağlık vaadini taşıyor mu?

## 5. Başlık → thumbnail → ilk 60 saniye aynı vaat zincirini kuruyor mu?

İzleyici tıkladığı şeyi gerçekten almaya başlıyor mu?

---

# B. İLK 60 SANİYE

## 6. İlk cümle güçlü bir pattern interrupt oluşturuyor mu?

İlk cümle:

* somut sahne,
* belief reversal,
* veya vaka/pattern

üzerinden açılıyor mu?

## 7. Açılış gereksiz ısınma cümlelerinden arındırılmış mı?

Açılış aşağıdaki gereksiz ısınma ifadelerinden arındırılmış mı?

* “Today we're going to talk about…”
* “Have you ever wondered…”
* uzun kanal tanıtımı
* genel sağlık dersi

## 8. Yanlış hedef ilk 30 saniye içinde kırılıyor mu?

## 9. İlk 60 saniyede retention contract kuruluyor mu?

İzleyici:

* ne öğreneceğini,
* neden devam etmesi gerektiğini

anlıyor mu?

## 9.1. Başlığın sorusuna ilk gerçek cevap ilk 250 kelime içinde veriliyor mu?

`Video Metni Stil Kılavuzu.md §5.1`.

İlk 250 kelime okunur. Başlık bir soru ya da vaat taşıyorsa, o soruya **ilk doğru katman**
bu aralıkta verilmiş mi?

**⚠️ REVIEW:** 250. kelimeye kadar yalnızca sahne, yanlış hedef, vaat ve tanıtım var;
cevaba dair tek bir gerçek cümle yok.

**❌ FAIL:** Hook ile ilk cevap arasında tanıtım, kanal amacı, arka plan ya da tarihçe var.

Neden: kanalın kitle tutma verisinde hook'u geçen izleyicinin ~%78'i 0:30–4:00 arasında,
yani cevap gelmeden önceki kurulumda kayboldu.

## 9.2. İlk somut adım (ya da fark edilecek şey) ilk 600 kelime içinde mi?

`Video Metni Stil Kılavuzu.md §5.2`.

**⚠️ REVIEW:** Konu eylem içeriyor ama 600. kelimeye kadar yapılacak ya da kontrol
edilecek hiçbir şey yok.

Desteklenmiş bir adım yoksa atlanması **doğrudur** — REVIEW üretmez.

## 10. Hook'ta geciktirilen her vaat videoda gerçek payoff alıyor mu?

Her curiosity gap gerçek bir payoff ile kapanıyor mu?

---

# C. COUNTDOWN VE YAPI

## 11. Maddelerin sıralaması merak ve mekanizma yoğunluğuna göre kurulmuş mu?

## 12. En kolay tahmin edilen maddeler listenin daha erken bölümünde mi?

## 13. Hero item / supporting item dengesi video uzunluğuna uygun mu?

7 maddelik videoda:

**en fazla 3 hero item**

kuralı korunuyor mu?

## 14. Gövde hedef kelime aralığına gereksiz filler eklemeden uyuyor mu?

### Uzunluk review kontrolü

`Video Metni Stil Kılavuzu.md` §18.2 uyarınca varsayılan hedef yaklaşık **3.900 kelimedir.**

Ölçülmüş referans korpus:

**min 3.466 · medyan 3.927 · maks 4.270.**

Ancak:

# 3.400 kelimenin altı otomatik FAIL değildir.

3.400 altı:

# ⚠️ REVIEW

üretir.

Review sırasında eksik anlatı işi aranır:

* mekanizma derinliği,
* veri yorumu,
* günlük hayata bağlama,
* gerekiyorsa vaka payoff'u,
* action protocol,
* safety sınırı.

Bunlar tamamsa kısa metin PASS alabilir.

Kelime açığını kapatmak için filler eklenmez.

Hard minimum ancak Retention Ledger'da yeterli gerçek kanal verisi biriktikten sonra tanımlanabilir.


---

# D. DR. ERNEST CLYDE PERSONASI

## 15. Karakterin ismi ve genel kimliği `Doktor Persona - Sabit Kimlik.md` ile tam uyumlu mu?

## 15.1. Persona tecrübesini SÜRE ile mi, uydurulmuş HACİM ile mi kuruyor?

`Doktor Persona - Sabit Kimlik.md §6.1`.

Başlık, thumbnail ve metin içinde aranır.

**❌ FAIL:** Persona kişisel bir hacim sayısı beyan ediyor mu?
`I've looked at 1,000 …` · `I've reviewed over 5,000 …` · `In 3,000 patients I've seen …` ·
`Out of every hundred people who come to me …`

**✅ PASS:** Yalnız süre (`over two decades`) ya da EvidencePack'e bağlı araştırma sayısı
(`A study of 1,000 adults found …`).

Ayrım sorusu: sayı **Dr. Clyde'ın kendi pratiğini** mi sayıyor, yoksa **bir çalışmayı** mı?
İlki FAIL, ikincisi `§G4/G5` kanıt kontrollerine gider.

## 16. Tanıtım tek cümle mi ve ilk cevaptan SONRA mı geliyor?

`Video Metni Stil Kılavuzu.md §7`.

**❌ FAIL:** Tanıtım hook ile ilk cevap arasında duruyor.

**⚠️ REVIEW:** Tanıtım birden fazla cümle ya da 25 kelimeden uzun; açılışta kanal amacı
cümlesi var.

(Eski ölçüt "2–4 cümle, hook'tan hemen sonra" idi; kitle tutma verisiyle değişti.)

## 17. Konuya göre odak değişirken doktorun temel preventive senior-health kimliği sabit kalıyor mu?

## 17.1. Başlık otorite kalıbı `Doktor Persona §5.1` ile uyumlu mu?

Bu madde **başlığı** denetler, metni değil.

**❌ FAIL — `A1`:** Başlık ya da thumbnail Dr. Clyde'a uzmanlık unvanı atıyor mu?
`Cardiologist Warns:` · `Urologist Reveals:` · `Neurologist Explains:` · tekil herhangi
bir board-certified unvan. Tek eşleşme FAIL'dir; sahip olmadığımız bir kimlik beyanıdır.

**⚠️ REVIEW — `A2` üst sınırı:** Başlık `Doctor Explains:` / `Doctor Reveals:` kalıbında
mı? Öyleyse `Konu ve Teaser Takibi.md §7.3` kontrol edilir:

* önceki video da `A2` ise → REVIEW
* son dört videonun biri veya fazlası `A2` ise → REVIEW

`A2`'nin kendisi ihlal değildir — izinli şerittir. REVIEW yalnızca **doyma** içindir.

**`B` ise `§G2/G5/G6`'ya gider:** `Doctors Warn:` gibi çoğul atıf persona maddesinden
geçer, ama kanıt maddelerinden geçmek zorundadır. Ayrıca o atıf metnin içinde gerçekten
geçmeli — yalnız başlıkta duruyorsa kapanmamış vaattir (`§10` ile birlikte bakılır).

**Kayıt:** Yayın sonrası kalıp kodu `§7.3` ledger'ına işlenmiş olmalı.

## 18. Metin komplo ve gizli-bilgi dilinden tamamen arındırılmış mı?

Şunlar kullanılmıyor mu?

* “Doctors are hiding this.”
* “Your doctor doesn't want you to know.”
* “The medical establishment…”

## 19. Persona senior izleyiciye sakin, saygılı ve suçlamayan bir tonla konuşuyor mu?

---

# E. BİLİMSEL ANLATIM

## 20. Ana biyolojik mekanizma yüzeysel sloganın ötesinde açıklanıyor mu?

## 21. Mekanizmanın tıbbi adı doğru veriliyor mu?

## 22. Teknik mekanizma ardından sade İngilizceyle açıklanıyor mu?

## 23. Bilimsel açıklama tekrar günlük belirti veya davranışa bağlanıyor mu?

## 24. Temel fizyoloji ile yaşa özgü veya semptoma özgü iddialar doğru ayrılmış mı?

## 25. Mekanizmayı destekleyen kanıt ile klinik outcome kanıtı senaryoda birbirinden ayırt ediliyor mu?

---

# F. VERİ VE KAYNAK DİLİ

## 26. Tipik uzun videoda yaklaşık 4–6 güçlü ve doğrulanmış spesifik veri noktası kullanılıyor mu?

## 27. Tüm dramatik rakamlar gerçek kaynağa ve doğru popülasyona bağlı mı?

Özellikle:

* one in five
* four times higher
* 45 percent reduction
* millions
* 93 percent

gibi ifadeler.

## 28. Risk ölçüleri doğru yorumlanmış mı?

Şunlar birbirine karıştırılmıyor mu?

* relative risk
* absolute risk
* odds ratio
* hazard ratio
* prevalence
* incidence

## 29. Ünlü kurum isimleri yalnızca gerçek kaynak bağlantısı olduğunda kullanılıyor mu?

## 30. Kaynak dili yeterince spesifik mi?

Şunlar yerine:

“experts say”

“major institutions”

“studies show”

mümkün olduğunda gerçek çalışma/kurum bağlamı veriliyor mu?

---

# G. VAKA KALİTESİ

## 31. Kullanılan vaka sayısı video uzunluğu ve yapısıyla uyumlu mu?

Genellikle:

2–4 vaka.

## 32. Vakalar farklı maddelere değer katıyor mu?

Vakalar yalnızca anlatıya gerçek değer kattıkları maddelerde kullanılıyor mu?

## 33. Her vaka net bir anlatı payoff'u üretiyor mu?

İdeal yapı:

**belirti → yanlış varsayım → pattern → kişinin davranışı → sonuç**

## 34. Vakalardaki davranış değişikliğinin öznesi mümkün olduğunda kişinin kendisi mi?

Örnek:

“He began tracking…”

“He started…”

“He discussed…”

## 35. Edilgen klinik müdahale imaları tamamen temizlenmiş mi?

Şunlar gibi ifadeler bulunmamalıdır:

“His medication was changed.”

“Additional testing was ordered.”

“Treatment was started.”

Bu yapılar, fail edilen klinik müdahale iddiasını yalnızca edilgen hale getiriyorsa:

❌ FAIL

## 36. Vaka zaman çizelgeleri izleyici vaadinden açıkça ayrılmış mı?

## 36.1. Vaka isimleri ve profilleri `Konu ve Teaser Takibi.md` §7.1 Vaka Ledger'ı ile çakışmıyor mu?

Kontrol edilir:

* isim daha önce başka bir kişi için kullanılmamış,
* yaş + meslek / yaşam bağlamı + belirti kombinasyonu tekrar etmiyor,
* emekliye ayrılmış tarihsel isimler kullanılmamış.

Tarihsel seed yalnızca Margaret'i değil; Gerald, Walter, Evelyn, Arthur ve diğer referans vaka isimlerini de kapsar.

Çakışma varsa vaka yeniden kurulur.

Video vaka kullanmıyorsa:

✅ PASS / N/A

## 36.2. Yeni videonun vakaları ledger'a kaydedildi mi?

Metin yayına gitmeden önce kullanılan her vaka `Konu ve Teaser Takibi.md` §7.1 kayıt şablonuna işlenmiş olmalıdır.

Vaka kullanılmadıysa tracker'a:

`VXX — CASE: NONE`

kaydı düşülebilir.

Kaydedilmeyen vaka bir sonraki videoda tekrar riski üretir.


---

# H. ANLATIM VE RİTİM

## 37. Metin uzun ve kısa cümleler arasında doğal ritim kuruyor mu?

## 38. Vurucu kısa cümleler yalnızca önemli anlarda kullanılıyor mu?

## 39. Retorik sorular doğal konuşma hissi yaratıyor mu?

## 40. Retorik sorular sorulduktan kısa süre içinde cevaplanıyor mu?

## 41. Her mekanizma ve sonuç yalnızca anlatı için gerekli olduğu kadar tekrar ediliyor mu?

---

# I. RETENTION KONTROLLERİ (yalnız ⚠️ REVIEW)

> Bu dört madde daha önce `İMZA DİLİ` başlığı altında duruyordu; imza diliyle ilgisi
> yok. Numaraları (`41.1–41.4`) korunuyor çünkü `policies/script-qc.md` ve promptlar
> bu numaralara atıf yapıyor — yalnızca doğru başlık altına taşındılar.

## 41.1. Orta bölge (%30–80) retention aracı bakımından çıplak bırakılmamış mı?

`Video Metni Stil Kılavuzu.md` §19.1.

Metnin ortasında ileri referans veya geri bağlama var mı?

> **Bu madde yalnızca ⚠️ REVIEW üretebilir. ❌ FAIL üretemez.**
> Eşik ölçülmemiştir. Referans korpusta açık döngülerin %72'si ilk %40'ta toplanmıştır.

## 41.2. En az bir geri bağlama (callback) kullanılmış mı?

Daha önce anlatılan bir mekanizma sonradan geri çağrılıyor mu?

Korpusta 13 metinde toplam 2 kez kullanılmıştır — serbest kazanç alanıdır.

> **REVIEW only.**

## 41.3. Hook'ta verilen vaat, ilgili maddeye yaklaşırken hatırlatılmış mı?

§5 retention contract yalnızca açılışta mı yaşıyor, yoksa gövdede de canlı mı?

> **REVIEW only.**

## 41.4. Video yayına girdiğinde Retention Ledger kaydı açılacak mı?

`Konu ve Teaser Takibi.md` §7.2.

Yayın + 28 gün ölçüm tarihi not edilmiş olmalıdır.

---

# J. İMZA DİLİ

## 42. “quietly” kullanımı kontrollü mü?

Genel hedef:

2–4.

## 43. `genuinely`, `here's the thing`, `almost no one talks about` gibi imza ifadeleri kontrollü kullanılıyor mu?

## 44. Metin yasaklı ve yıpranmış ifadelerden arındırılmış mı?

Özellikle:

* composite example
* in conclusion
* it is important to note
* as we all know
* miracle
* cure
* guaranteed
* reverse aging
* doctors are hiding this

---

# K. CTA

## 45. Açılış CTA'sı doğal ve konuya uygun mu?

## 46. Orta-video CTA'sı anlatının doğal geçiş noktasına yerleştirilmiş mi?

## 47. CTA sayısı izleyiciyi rahatsız etmeyecek düzeyde mi?

## 48. Subscribe/share CTA'sı kanalın gerçek vaadiyle ilişkilendirilmiş mi?

---

# L. GÜVENLİK BÖLÜMÜNÜN UYGULAMASI

## 49. Güvenlik bölümü ana içerikten sonra ve action protocol'den önce doğru yerde konumlanıyor mu?

İstisna varsa gerekçeli mi?

## 50. Emergency, prompt evaluation ve routine discussion ayrımı anlaşılır biçimde yazılmış mı?

## 51. Güvenlik bölümü korku üretmeden doğrudan ve ciddi bir ton taşıyor mu?

---

# M. ACTION PROTOCOL

## 52. İzleyici video sonunda yarın ne yapacağını net biçimde biliyor mu?

## 53. Tavsiyeler mümkün olduğunda zaman, sıra, süre, miktar veya tetikleyici içeriyor mu?

## 54. Her önemli protokol önerisi Evidence Pack'teki uygun kategoriye dayanıyor mu?

* Evidence-backed
* Clinically standard
* Low-risk practical adaptation

## 55. Takip veya mini-deney önerileri gözlem süresiyle sınırlı ve garanti içermeyen biçimde mi?

---

# N. KAPANIŞ VE TEASER

## 56. Kapanış videonun ana biyolojik mesajını kısa biçimde yeniden çerçeveliyor mu?

## 57. Emotional reframe izleyiciyi korku yerine anlayış ve kontrol hissiyle bırakıyor mu?

## 58. Teaser kullanıldıysa `Konu ve Teaser Takibi.md` ile uyumlu ve gerçekten üretilebilir bir vaat mi?

---

# O. TTS FINAL QUALITY

## 59. Saat, sıcaklık, miktar ve ölçüler kullanılan TTS motorunun doğru okuyacağı biçimde yazılmış mı?

Varsayılan:

konuşma dili.

## 60. Kurum isimleri, kısaltmalar ve diğer zor telaffuz edilen ifadeler final TTS testinden geçmiş mi?

---

# FULL QUALITY PASS SONUCU

PASS: ___ / 60

FAIL: ___

REVIEW: ___

---

# FINAL YAYIN KARARI

## ✅ READY

Şartlar:

* Critical Gate = **12 / 12 PASS**
* Full Quality Pass'te kritik çözülmemiş FAIL yok
* REVIEW maddeleri gerektiği şekilde değerlendirilmiş

Metin TTS / yayın aşamasına geçebilir.

---

## ⚠️ REVISION REQUIRED

Critical Gate geçmiş ancak Full Quality Pass'te düzeltilmesi gereken sorunlar mevcut.

Sorunlu maddeler:

...

---

## ❌ STOP / REBUILD

Critical Gate başarısız.

Metin Full Quality Pass'e alınmaz.

Önce ana:

* kanıt,
* güvenlik,
* mekanizma,
* persona,
* countdown,
* veya TTS

sorunu düzeltilmelidir.

---

# TOPLAM SİSTEM

## Stage 1

**12 Critical Gate**

↓

Hepsi PASS?

### NO

STOP → Revision

### YES

Devam.

↓

## Stage 2

**60 Full Quality Checks**

↓

## Stage 3

**Final Decision**

READY / REVISION REQUIRED / REBUILD

---

# TEK CÜMLELİK SON TEST

Metin bitince şu soru sorulur:

**“Bu video Dr. Ernest Clyde kanalına ait gibi hissediliyor ve yarın bütün bilimsel iddiaları tek tek kontrol edilse arkasında durabilir miyiz?”**

EVET:

✅ PASS

HAYIR:

❌ Henüz hazır değil.
