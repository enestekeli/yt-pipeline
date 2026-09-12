# DR. ERNEST CLYDE SENIOR HEALTH

# Araştırma ve Evidence Pack Standardı

**Günlük kullanımda yalnızca §44'teki Evidence Pack Final Şablonu doldurulur. §1–43, şablondaki alanların nasıl doldurulacağını belirleyen referans kurallardır.**

Bu dosya, Dr. Ernest Clyde Senior Health kanalında kullanılacak tüm tıbbi, bilimsel ve istatistiksel iddiaların **senaryo yazılmadan önce nasıl araştırılacağını, doğrulanacağını ve paketleneceğini** belirler.

Ana kural:

# SENARYO YAZARKEN ARAŞTIRMA YAPILMAZ.

Araştırma önce tamamlanır.

Evidence Pack hazırlanır.

Ancak bundan sonra Narrative Map ve Full Script aşamasına geçilir.

Amaç, metnin ortasında:

“Buraya güçlü bir rakam lazım.”

“Buraya bir Harvard çalışması koyalım.”

“Bu mekanizma mantıklı geliyor.”

gibi geriye dönük bilimsel dekor üretimini tamamen engellemektir.

# GERİ BAĞLANTILAR — bu belgeyi değiştirirken nereye bakılır

Bu belgedeki atıflar bugüne kadar tek yönlüydü: belge başkalarına işaret ediyordu ama
kimin bu belgeye dayandığı yazılı değildi. Bir kuralı burada değiştirip diğer belgede
eski hâliyle bırakmak sistemin sessizce kendisiyle çelişmesidir; aşağıdaki tablo o
sapmayı görünür kılmak için var.

## Bu belgeye dayanan yerler

| Nerede kullanılıyor | Ne tüketiyor |
| --- | --- |
| `Metin Kalite Kontrol Listesi.md` — Critical Gate 1–6 | Evidence Pack PASS durumu, locator zorunluluğu, iki bağımsız kaynak kuralı ve nedensellik seviyesinin korunması |
| `Video Metni Stil Kılavuzu.md` — uydurma yasağı bölümü | hiçbir sayı/çalışma/kurum bağlantısının metni bilimsel göstermek için üretilemeyeceği kuralı |
| `Konu ve Teaser Takibi.md` §1 civarı | takip dosyasının bilimsel doğruluk kaynağı OLMADIĞI sınırı — doğruluk buraya devredilir |
| `Thumbnail ve Görsel Stil Standardı.md` girişi | görselin taşıyabileceği iddianın bilimsel sınırı |
| `yt-extension/lib/content-intelligence.js` · `ayarlar.json → evidencePolicy` | evidenceLevel A–D, provenance, verified/fetched alanları ve yeterlilik kapıları |

## Modele giden sıkıştırılmış hâli

`kanallar/dr-ernest-clyde/policies/evidence-standard.md`

Bu belge değişirse o dosya da güncellenir. Güncellenmezse sistem prompt seviyesinde
eski kuralla çalışmaya devam eder ve fark denetimde görünmez.

---

# 0. BU BELGENİN DAYANAĞI

Diğer beş belge referans malzemeden **çıkarılmıştır**: kelime sayıları, TTS bozulmaları,
isim tekrarları, palet, açık döngü konumları hep sayılmış şeylerdir.

Bu belge öyle değil ve bu bilinçlidir.

## 0.1. NEDEN REFERANSTAN ÇIKARILMADI

Referans korpusun kanıt davranışı **taklit edilecek bir model değil.** 13 referans
metinde locator taşıyan veri noktası yok; kurum adları anlatıya dekor olarak
yerleştirilmiş, nedensellik seviyesi korunmamış. Yani bu belgeyi referanstan türetmek,
düzeltmek için yazıldığı hatayı standart hâline getirmek olurdu.

Sonuç: bu belge **tasarlanmış** bir standarttır. Dayanağı referans korpus değil,
iddianın doğrulanabilir olması gerekliliğidir.

## 0.2. BUNUN PRATİK SONUCU

| Ne | Nasıl okunmalı |
| --- | --- |
| Locator zorunluluğu · iki bağımsız kaynak · nedensellik seviyesinin korunması | **Sert kural.** Ölçüme bağlı değil; doğrulanabilirliğin tanımı bunlar. Veri geldiğinde de gevşemez. |
| `4–6 ana veri noktası` ve `§`'teki dağılımı (hook sonrası 1 · hero 1–2 · maddeler 2–3) | **VARSAYIM — ölçülmemiş.** Anlatı yoğunluğu sezgisidir, doğruluk kuralı değildir. |
| `1–3 cümlelik sade özet` gibi biçim sınırları | Biçim tercihi. FAIL üretmez. |

Karışıklığın maliyeti şudur: `4–6` bir doğruluk kuralı sanılırsa, beşinci veri noktasını
bulmak için zayıf bir kaynak pakete sokulur. Kanıt kuralları paketi **daraltmak** için
vardır; doldurmak için değil.

## 0.3. NE ZAMAN DEĞİŞİR

Veri noktası sayısı ↔ retention ilişkisi `Konu ve Teaser Takibi.md §7.2` ledger'ında
10 video biriktiğinde ölçülebilir. O zaman `4–6` gerçek bir banda dönüşür ya da kalkar.

Locator ve bağımsız kaynak kuralları o ölçümden **etkilenmez.**

---

# 1. EVIDENCE PACK'İN AMACI

Evidence Pack bir kaynak listesi değildir.

Şu soruların cevaplandığı **editoryal araştırma paketi**dir:

* Videonun ana iddiası gerçekten destekleniyor mu?
* Hero mechanism bilimsel olarak ne kadar sağlam?
* Hangi 4–6 spesifik veri noktası kullanılabilir?
* Hangi iddiaların kanıtı zayıf?
* Hangi iddialar yalnızca olası mekanizma?
* Hangi sonuçlar nedensel, hangileri yalnızca ilişkisel?
* Tavsiye edilen davranışın gerçekten dayanağı var mı?
* Yaşlı yetişkinler için özel risk veya kontrendikasyon var mı?
* Hangi durumlarda izleyicinin doktora başvurması gerekir?
* Başlıktaki vaat kanıtlarla taşınabiliyor mu?
* Thumbnail'daki vaat kanıttan daha güçlü mü?

Evidence Pack yeterli değilse senaryo yazılmaz.

---

# 2. ARAŞTIRMA, BAŞLIKTAN ÖNCE Mİ SONRA MI?

İlk olarak yalnızca **çalışma başlığı** oluşturulabilir.

Örnek:

“Morning dizziness after 60”

“Nighttime urination after 60”

“Bathing frequency in older adults”

Bu aşamadaki başlık yayın başlığı değildir.

Araştırma bittikten sonra:

* gerçek risk,
* mekanizma,
* büyüklük,
* hedef kitle

netleşir.

Son yayın başlığı bundan sonra yazılır.

Yani:

**önce konu → sonra kanıt → sonra güçlü başlık.**

Kanıta göre başlık değişebilir.

Başlığa göre kanıt eğilip bükülmez.

---

# 3. ARAŞTIRMANIN İLK SORUSU

Araştırma şu soruyla başlar:

**“Videoda kanıtlamaya çalıştığımız ana cümle nedir?”**

Bu tek cümleye:

**Core Claim**

denir.

Örnek:

Zayıf:

“Morning dizziness is dangerous.”

Daha iyi:

“Standing-related morning dizziness in older adults may reflect orthostatic blood pressure changes that increase fall risk.”

Evidence Pack bu cümleyi test eder.

Onaylamak zorunda değildir.

Araştırmanın görevi senaryoya malzeme bulmak değil:

**Core Claim'i sınamaktır.**

---

# 4. İKİNCİ SORU: HERO MECHANISM NEDİR?

Core Claim'den sonra:

**Hero Mechanism**

tanımlanır.

Örnek:

Morning dizziness:

**baroreflex response + orthostatic blood pressure change**

Nocturia:

**age-related nocturnal urine regulation / ADH rhythm + fluid redistribution**

Chronic throat clearing:

**mucociliary clearance + laryngeal hypersensitivity loop**

Hero mechanism için en az şu üç şey bilinmelidir:

1. mekanizmanın tıbbi adı,
2. mekanizmanın fizyolojik açıklaması,
3. videodaki belirtiyle bağlantısının kanıt düzeyi.

Yalnızca biyolojik olarak “mantıklı” olması yeterli değildir.

---

# 5. KAYNAK HİYERARŞİSİ

Bütün kaynaklar aynı ağırlıkta değildir.

Genel öncelik sırası:

## Seviye A — En güçlü

* sistematik derleme
* meta-analiz
* klinik guideline
* büyük randomize kontrollü çalışma
* resmi sağlık kurumu rehberi
* büyük profesyonel tıp kuruluşu guideline veya scientific statement

Örnek kurum türleri:

* CDC
* NIH
* FDA
* NHS
* WHO
* American Heart Association
* American Academy of Sleep Medicine
* American Geriatrics Society
* American Urological Association
* European Society of Cardiology

Konuya göre kurum değişir.

## Seviye B — Güçlü

* büyük prospektif kohort
* iyi tasarlanmış gözlemsel çalışma
* güvenilir akademik merkezlerin klinik açıklamaları
* hakemli dergilerde mekanizma çalışmaları
* büyük popülasyon analizleri

## Seviye C — Destekleyici

* küçük klinik çalışmalar
* pilot çalışmalar
* vaka serileri
* narrative review
* akademik merkezlerin hasta bilgilendirme sayfaları

Bunlar kullanılabilir.

Ancak büyük iddiaların tek dayanağı olmamalıdır.

## Seviye D — Ana kanıt olarak kullanılmaz

* sağlık blogları
* haber siteleri
* ticari supplement sayfaları
* affiliate içerikler
* kişisel doktor blogları
* YouTube videoları
* sosyal medya gönderileri
* kaynaksız sağlık portalları
* SEO içerikleri

Bunlar konu keşfi için kullanılabilir.

**Evidence Pack'in bilimsel omurgası olamaz.**

---

# 6. BİRİNCİL KAYNAK TERCİHİ

Mümkün olduğunda iddia:

**orijinal çalışma veya guideline üzerinden doğrulanır.**

Örneğin bir hastane sitesi:

“Study X showed a 35 percent increase.”

diyorsa mümkünse Study X bulunur.

Hastane sayfası açıklama için kullanılabilir.

Spesifik rakam için esas kaynak orijinal araştırmadır.

---

# 7. LOCATOR ZORUNLULUĞU

Her spesifik veri noktası geri dönülebilir olmalıdır.

Bir kaynak:

“Journal X, 2022”

şeklinde bırakılmaz.

Her Data Point için **locator zorunludur.**

Tercih sırası:

1. **DOI**
2. **PMID**
3. resmi guideline belge adı + bölüm / sayfa
4. stabil resmi kurum URL'si
5. diğer kalıcı akademik locator

Ayrıca:

**Erişim tarihi** kaydedilir.

Format:

`Locator: DOI 10.xxxx/xxxxx`

veya:

`Locator: PMID 12345678`

veya:

`Locator: 2024 ESC Guideline, Section 5.2`

`Accessed: 2026-09-08`

URL tek başına yeterli olabilir ancak DOI veya PMID varsa onlar tercih edilir.

## Kesin kural

**Locator'ı olmayan spesifik Data Point PASS alamaz.**

Kaynağa üç ay sonra geri dönülemiyorsa veri noktası Evidence Pack standardını karşılamaz.

---

# 8. HANGİ FİZYOLOJİ İDDİALARI KAYNAK GEREKTİRİR?

Her temel anatomi cümlesine akademik referans aranmaz.

Örneğin:

“Baroreceptors detect changes in blood pressure.”

“ADH reduces urine production.”

gibi ders kitabı düzeyi temel fizyoloji için ayrı kaynak zorunlu değildir.

Ancak şu üç durumda fizyoloji iddiası **kaynak gerektirir:**

## 1. Yaşa özgüyse

Örnek:

“Baroreflex sensitivity declines substantially after 60.”

## 2. Mekanizmayı doğrudan izleyicinin semptomuna bağlıyorsa

Örnek:

“This age-related decline is a major reason older adults feel dizzy when they first stand in the morning.”

## 3. Videonun ana argümanını taşıyorsa

Örnek:

“Flattened nocturnal vasopressin rhythm is a major driver of nocturnal polyuria in older adults.”

Özet:

**Temel fizyoloji kaynak gerektirmeyebilir.
Yaşa özgü fizyoloji, semptoma bağlanan fizyoloji ve hero mechanism kaynak gerektirir.**

---

# 9. MUTLAKA KAYNAKLANMASI GEREKEN İDDİALAR

Şu tür iddialar mutlaka kaynaklanmalıdır:

* spesifik yüzdeler,
* risk artışları,
* prevalans,
* insidans,
* belirli yaş grubuna ait rakamlar,
* hastalık ile davranış arasındaki bağlantılar,
* “X daha fazla / daha az” karşılaştırmaları,
* belirli süre içinde ortaya çıkan etkiler,
* tedavi veya davranışın etkinliği,
* guideline önerileri,
* ilaç etkileri,
* supplement etkileri,
* “leading cause” türü sıralamalar,
* “most common” türü iddialar,
* yaşa özgü biyolojik değişimler,
* semptom ile mekanizma arasındaki ana bağlantı,
* hero mechanism'in klinik anlamı.

---

# 10. 4–6 ANA VERİ NOKTASI KURALI

Tipik 3.000–4.000 kelimelik bir videoda hedef:

# 4–6 güçlü spesifik veri noktasıdır.

Bu bir minimum bilimsel doku hedefidir.

Ancak video:

“her 300 kelimede bir yüzde”

gibi yazılmaz.

Veriler stratejik olarak dağıtılır.

İyi dağılım örneği:

* Hook sonrası 1 güçlü sayı
* Hero mechanism içinde 1–2 veri
* Ana maddelerde 2–3 veri
* Güvenlik bölümünde gerekirse 1 veri

Toplam:

yaklaşık 4–6 ana veri noktası.

> **DURUM: VARSAYIM — ÖLÇÜLMEMİŞ** (bkz. `§0.2`)
> Bu sayı ve yukarıdaki dağılım referans korpustan çıkarılmadı; anlatı yoğunluğu
> sezgisidir. Bir doğruluk kuralı değildir: paketi `4`'e tamamlamak için zayıf kaynak
> eklenmez, `6`'yı geçmemek için doğrulanmış bir veri atılmaz.

Daha fazla veri yalnızca gerçekten gerekiyorsa kullanılır.

---

# 11. VERİ NOKTASI ŞABLONU

Evidence Pack'teki her veri şu formatta tutulur:

## Data Point ID

DP-01

## İddia

...

## Spesifik veri

...

## Kaynak

Dergi / kurum / guideline.

## Yıl

YYYY

## Locator

DOI / PMID / guideline belge adı + bölüm / stabil URL

## Erişim tarihi

YYYY-AA-GG

## Çalışma tipi

Meta-analysis / cohort / guideline / RCT vb.

## Popülasyon

Yaş, örneklem büyüklüğü, sağlık durumu.

## Kaynağın gerçekten söylediği

1–3 cümlelik sade özet.

## Senaryoda kullanabileceğimiz form

TTS-dostu İngilizce cümle.

## Kanıt seviyesi

Strong / Moderate / Limited

## Sınırlama

Varsa.

---

# 12. VERİYİ POPÜLASYONDAN KOPARMA

Bir rakamın hangi popülasyondan geldiği mutlaka kontrol edilir.

Örneğin:

Bir çalışma:

“Hospitalized adults aged 80+”

üzerindeyse bunu:

“Adults over 60”

diye genellemek doğru değildir.

Aynı şekilde:

* erkekler → tüm yetişkinler,
* diyabet hastaları → tüm yaşlılar,
* hipertansiyon hastaları → sağlıklı yetişkinler,
* nursing home residents → bağımsız yaşayan seniors

olarak genişletilemez.

Evidence Pack'te her rakamın **population fit** kontrolü yapılır.

---

# 13. YAŞ UYUMLULUĞU

Kanal özellikle:

**50+, 60+, 70+**

izleyiciye konuştuğu için genel yetişkin araştırmasının yaşlı yetişkine otomatik genellenmesine izin verilmez.

Araştırmada tercihen:

* older adults,
* adults over 60,
* adults over 65,
* geriatric population,
* age-stratified results

aranır.

Yaşlılara özgü veri yoksa bu açıkça belirtilir.

---

# 14. NEDENSELLİK KONTROLÜ

Evidence Pack'teki her önemli bağlantı şu sınıflardan birine ayrılır:

## A. Causal / Strong intervention evidence

Davranış değiştirildiğinde sonucun değiştiğini güçlü şekilde gösteren kanıt.

## B. Associated

İki şey arasında ilişki bulunmuş.

Ama biri diğerine neden oluyor denemez.

## C. Mechanistically plausible

Fizyolojik olarak mantıklı ve destekleyici veriler var.

Ancak video sonucuna kadar doğrudan kanıt yok.

## D. Speculative

Kanıt çok zayıf.

Senaryonun ana iddiası yapılamaz.

---

# 15. İLİŞKİYİ NEDENSELLİK GİBİ YAZMA

Kaynak:

“X was associated with increased risk.”

diyorsa metin:

“X causes the disease.”

şeklinde yazılmaz.

Kullanılabilir:

“X has been associated with…”

“Researchers have found a link between…”

“X may contribute to…”

Mekanizma güçlü olsa bile gerçek kanıt düzeyi korunur.

---

# 16. “MAY / CAN” DENGESİ

Kanalın tonu güçlüdür.

Ancak bilimsel belirsizlik silinmez.

Her cümleyi:

“may”

“might”

“could”

ile boğmak gerekmez.

Ama kanıt ilişkisel veya mekanistikse kesin nedensellik kurulmaz.

Güçlü kesinlik yalnızca kaynak bunu taşıyorsa kullanılır.

Amaç:

**otoriteyi korumak + kesinlik uydurmamak.**

---

# 17. MEKANİZMA ≠ KLİNİK SONUÇ

Çok önemli kural:

Bir davranışın belirli bir biyolojik mekanizmayı etkilemesi, otomatik olarak büyük klinik sonuç yarattığı anlamına gelmez.

Örneğin:

“X increases cortisol.”

kanıtlandıysa bundan otomatik olarak:

“X increases heart attack risk.”

sonucu çıkarılamaz.

Arada klinik bağlantı gerekir.

Evidence Pack'te şu iki alan ayrı tutulur:

**Mechanism evidence**

ve

**Outcome evidence**

İkisi birbirine karıştırılmaz.

---

# 18. ARAŞTIRMA DİLİNDE KIRMIZI BAYRAKLAR

Aşağıdaki ifadeler görüldüğünde kaynak ayrıca incelenmelidir:

* “may revolutionize”
* “breakthrough”
* “miracle”
* “dramatically”
* “experts stunned”
* “proven to cure”
* “detox”
* “boosts immunity”
* “reverse aging”
* “one simple trick”

Bu dil özellikle ticari içerikteyse kaynak ana kanıt olarak alınmaz.

---

# 19. İSTATİSTİĞİN ORİJİNAL ANLAMI KORUNUR

Örnek:

Kaynak:

“Hazard ratio 1.40”

diyorsa bunu otomatik:

“40 percent of people will have the event.”

diye çevirmek yanlıştır.

Aşağıdaki kavramlar karıştırılmaz:

* relative risk
* absolute risk
* odds ratio
* hazard ratio
* prevalence
* incidence
* percentage-point difference

Evidence Pack'te gerekli olduğunda anlamı sadeleştirilir ama değiştirilmez.

---

# 20. ÇARPICI RAKAM TESTİ

Bir rakam özellikle şaşırtıcı görünüyorsa iki kez kontrol edilir.

Örnek:

* “93 percent”
* “four times higher”
* “45 percent reduction”
* “one in five”
* “up to 80 percent”

Sorulacaklar:

1. Gerçekten bu sonucu mu ölçtü?
2. Popülasyon doğru mu?
3. Relative mı absolute mı?
4. Alt grup mu?
5. “Up to” ifadesi var mı?
6. Tek çalışma mı?
7. Sonraki çalışmalar bunu destekledi mi?

Rakam ne kadar dramatikse doğrulama yükü o kadar yüksektir.

---

# 21. YÜKSEK ETKİLİ İDDİALARDA İKİNCİ KAYNAK ZORUNLULUĞU

Aşağıdaki iddialarda **ikinci bağımsız kaynak zorunludur:**

* mortalite,
* inme,
* kalp krizi,
* kanser,
* demans,
* büyük kardiyovasküler risk değişimi,
* supplement etkinliği,
* ilaç zamanlaması,
* ilaçla ilişkili önemli klinik sonuç,
* spesifik “ideal” saat,
* “en iyi” gıda,
* “en tehlikeli” pozisyon,
* büyük tedavi faydası,
* büyük risk azalması veya artışı.

İkinci kaynak:

aynı rakamı vermek zorunda değildir.

Ama ana klinik sonucu bağımsız olarak desteklemelidir.

## İkinci kaynak bulunamazsa

İddia otomatik olarak yüksek kesinlikle kullanılamaz.

Şu yollardan biri seçilir:

**REFRAME**

**REDUCE**

veya

**REJECT**

“Tek çalışma var ama çok çarpıcı” yeterli değildir.

---

# 22. ÇELİŞEN ÇALIŞMALAR

Araştırmalar birbirine ters sonuç veriyorsa yalnızca kanalın istediği sonucu seçmek yasaktır.

Evidence Pack'e:

## Conflict Note

eklenir.

Şunlar yazılır:

* hangi çalışmalar ayrışıyor,
* hangisi daha güçlü,
* neden farklı sonuç çıkmış olabilir,
* güncel konsensüs nedir.

Senaryoda gerektiğinde:

“The evidence is mixed.”

“Earlier research suggested X, but later trials have been less definitive.”

gibi dürüst çerçeve kullanılır.

Bu otoriteyi azaltmaz.

Aksine artırır.

---

# 23. ESKİ ÇALIŞMA KULLANIMI

Eski çalışma otomatik kötü değildir.

Özellikle:

* fizyoloji,
* anatomi,
* temel mekanizmalar

için klasik çalışmalar kullanılabilir.

Ancak:

* tedavi,
* guideline,
* ilaç kullanımı,
* supplement,
* risk tahmini,
* güncel klinik öneri

gibi alanlarda mümkün olduğunca güncel kaynak aranır.

---

# 24. PACK TARİHİ VE TAZELEME KURALI

Her Evidence Pack şu alanı taşır:

**Pack Date: YYYY-AA-GG**

Evidence Pack'ler tekrar kullanılabilir.

Ancak bütün veri noktaları aynı hızda eskimez.

## Temel fizyoloji ve anatomi

12 ay geçti diye otomatik olarak geçersiz olmaz.

Yeni kanıt eski mekanizmayı değiştirmediyse kullanılabilir.

## Guideline / ilaç / supplement / tedavi / risk tahmini

Bu alanlarda:

**Pack 12 aydan eskiyse yeniden kullanımdan önce güncellik kontrolü zorunludur.**

Kontrol edilir:

* yeni guideline çıktı mı?
* öneri değişti mi?
* yeni büyük RCT veya meta-analysis yayımlandı mı?
* güvenlik uyarısı değişti mi?
* ilaç veya supplement önerisi güncellendi mi?

Gerekirse Pack:

**REFRESHED: YYYY-AA-GG**

olarak güncellenir.

---

# 25. “LANDMARK STUDY” KULLANIMI

Her çalışma landmark değildir.

Bu kelime yalnızca gerçekten alanın önemli çalışmalarından biri olduğu doğrulanabiliyorsa kullanılır.

Aksi halde:

“a study”

“a large cohort”

“a clinical trial”

gibi daha doğru ifade seçilir.

---

# 26. KURUM İSMİ DEKOR DEĞİLDİR

“Harvard researchers…”

“Johns Hopkins…”

“Mayo Clinic…”

ifadeleri yalnızca gerçekten ilgili kaynak bu kurumdan geliyorsa kullanılır.

Ünlü kurum ismi videoya otorite katmak için eklenmez.

Kaynak:

Brigham and Women's Hospital + Harvard Medical School bağlantılıysa bu doğru şekilde belirtilebilir.

Ama kurum ilişkisi varsayılmaz.

---

# 27. BELİRSİZ KAYNAK DİLİ

Kaçınılacak:

“Researchers at major institutions…”

“Leading doctors say…”

“Research from top universities…”

“Peer-reviewed science proves…”

Bunun yerine mümkün olduğunda:

“Researchers writing in the journal X…”

“A guideline from the American Heart Association…”

“An analysis involving X participants…”

gibi spesifik dil kullanılır.

---

# 28. PROTOKOL KANITI

Senaryoda verilen her önemli davranış önerisi şu kategorilerden birine girmelidir:

## Evidence-backed

Guideline veya çalışma doğrudan destekliyor.

## Clinically standard

Yaygın, güvenli, yerleşik uygulama.

## Low-risk practical adaptation

Doğrudan RCT olmayabilir ancak risk düşük ve mantıklı.

## Not supported

Kullanılmaz.

Özellikle şu tür tavsiyeler için daha yüksek kanıt gerekir:

* ilaç zamanlama değişikliği,
* supplement,
* doz,
* sıvı kısıtlama,
* diyet kısıtlama,
* uyku pozisyonu,
* tansiyon yönetimi,
* kronik hastalık yönetimi.

---

# 29. İLAÇ KURALI

Hiçbir Evidence Pack:

* reçeteli ilacı bırakma,
* dozu değiştirme,
* saatini değiştirme,
* yeni reçeteli ilaç başlama

önerisini doğrudan izleyiciye vermez.

Kullanılabilecek form:

“Ask your clinician whether…”

“Do not change the timing on your own.”

“Medication choice depends on…”

Evidence Pack'te ilaç geçen her video için ayrıca:

**Medication Safety Note**

bulunmalıdır.

---

# 30. SUPPLEMENT KURALI

Supplement önerileri yüksek dikkat gerektirir.

Şunlar mutlaka araştırılır:

* gerçekten gerekli mi?
* hangi popülasyonda çalışılmış?
* doz?
* yan etki?
* böbrek hastalığı?
* karaciğer hastalığı?
* ilaç etkileşimi?
* yaşlılarda veri var mı?

“Natural” olması güvenli olduğu anlamına gelmez.

Bir supplement kanıt olarak zayıfsa videonun merkezine konmaz.

Yüksek etkili supplement iddialarında §21 gereği ikinci bağımsız kaynak zorunludur.

---

# 31. GIDA VE BESLENME İDDİALARI

Beslenme videolarında özellikle dikkat:

Bir gıdanın içinde belirli nutrient bulunması:

**o gıdanın hastalığı önlediğini kanıtlamaz.**

Ayrı ayrı kontrol edilir:

1. nutrient content,
2. bioavailability,
3. biomarker effect,
4. clinical outcome.

Örnek:

“Contains lutein”

ile:

“Prevents macular degeneration”

aynı iddia değildir.

---

# 32. RED FLAG ARAŞTIRMASI

Her Evidence Pack'te ayrıca:

# RED FLAGS

bölümü bulunur.

Bu bölüm için güvenilir klinik kaynaklar tercih edilir.

Amaç:

* acil durum,
* prompt medical evaluation,
* routine appointment

arasındaki farkı doğru kurmaktır.

Her semptom acil gibi yazılmaz.

Ancak gerçek acil belirtiler de yumuşatılmaz.

---

# 33. GÜVENLİK SINIRI

Evidence Pack şu soruyu cevaplamalıdır:

**“Bu videodaki evde uygulanabilir tavsiye hangi noktada sona eriyor?”**

Örnek:

Morning dizziness:

* hafif birkaç saniyelik standing-related dizziness → takip edilebilir
* bayılma → değerlendirme gerekir
* yeni tek taraflı güçsüzlük + konuşma bozukluğu → acil

Bu ayrım senaryoda net olmalıdır.

---

# 34. VAKA EVIDENCE DEĞİLDİR

Hasta hikâyesi:

* mekanizmayı anlatabilir,
* sorunu insanlaştırabilir,
* davranış değişikliğini gösterebilir.

Ama vaka:

* prevalans kanıtlamaz,
* etkinlik kanıtlamaz,
* nedensellik kanıtlamaz,
* tedavi standardı oluşturmaz.

Evidence Pack'te vaka bilimsel veri yerine kullanılamaz.

---

# 35. VAKA PATTERN'İ NASIL HAZIRLANIR?

Evidence Pack'te gerçek hasta hikâyesi uydurulmaz.

Bunun yerine:

## Case Pattern

oluşturulur.

Vaka sayısı kanıt veya kalite göstergesi değildir.

Yeni video vaka gerektirmiyorsa:

# CASE PATTERN: N/A

olarak açıkça işaretlenebilir.

İkinci vaka yalnızca anlatıya gerçek değer katıyorsa hazırlanır.

Amaç şablonu doldurmak için yapay vaka üretmek değildir.

Örnek:

**Age:** 72

**Lifestyle:** retired, sedentary

**Symptom:** dizziness immediately after standing

**Mistaken assumption:** “just aging”

**Mechanism link:** orthostatic BP change

**Low-risk behavior:** slower transition from bed to standing

**Outcome direction:** episodes become less frequent

Full Script bu pattern'i stil kılavuzundaki vaka gerçekliği politikasına uygun biçimde dramatize eder.

---

# 36. BAŞLIK İDDİASI TESTİ

Evidence Pack bittikten sonra yayın başlığı tekrar test edilir.

Sorular:

* Başlıktaki risk gerçekten destekleniyor mu?
* “Doctor Warns” tonu uygun mu?
* “#1 Best” denecek kadar karşılaştırmalı veri var mı?
* “Millions” deniyorsa sayı gerçekten milyonları destekliyor mu?
* “After 60” deniyorsa yaş spesifik mi?
* “Increases stroke risk” deniyorsa gerçekten stroke outcome ölçülmüş mü?

Başlık kanıttan daha güçlü olamaz.

---

# 37. THUMBNAIL İDDİASI TESTİ

Thumbnail'daki yazı veya görsel:

senaryonun destekleyemediği ek bir sağlık iddiası oluşturamaz.

Örnek:

Video yalnızca:

“morning dizziness is associated with fall risk”

diyorsa thumbnail:

“STROKE TONIGHT”

şeklinde yazılamaz.

Thumbnail merakı büyütebilir.

**Kanıtı büyütemez.**

---

# 38. EVIDENCE LAYER CHECK

Hero mechanism yalnızca tek tip kanıta dayanmamalıdır.

Mümkün olduğunda şu katmanlardan destek aranır:

## Layer 1 — Mechanism

Fizyoloji nasıl çalışıyor?

## Layer 2 — Population / Prevalence

Bu durum hedef yaş grubunda ne kadar görülüyor?

## Layer 3 — Clinical Outcome

Bu mekanizma veya semptom hangi gerçek klinik sonuçla ilişkili?

## Layer 4 — Intervention / Guideline

Ne yapılması öneriliyor ve bunun dayanağı ne?

Her videoda dört katmanın tamamı zorunlu değildir.

Ancak hero mechanism mümkün olduğunca **en az iki farklı kanıt katmanından** desteklenmelidir.

Örnek:

Baroreflex decline + orthostatic hypotension:

* Mechanism study
* Older-adult prevalence / fall-risk data
* Clinical measurement guideline

Bu, bütün videoyu tek bir çalışma üzerine kurmayı engeller.

---

# 39. EVIDENCE PACK'TEN SENARYOYA AKTARIM

Evidence Pack'teki her bilgi senaryoya girmez.

Senaryoya yalnızca:

* anlatıya hizmet eden,
* anlaşılır,
* güçlü,
* tekrar etmeyen

veriler seçilir.

Evidence Pack 15 kullanılabilir kaynak içerebilir.

Video bunların yalnızca 5 veya 6'sını seslendirebilir.

Evidence Pack:

**araştırma deposu**

senaryo:

**seçilmiş anlatıdır.**

---

# 40. SENARYODA KAYNAK NASIL SÖYLENİR?

TTS içinde uzun akademik bibliyografya okunmaz.

Zayıf:

“A 2021 systematic review by Smith, Johnson and Patel published in volume 42 issue 3…”

Daha iyi:

“A large review published in the journal Hypertension found…”

veya:

“The American Heart Association defines…”

Gerekli olduğu yerde kurum, dergi veya çalışma adı kullanılır.

Ancak izleyiciyi bibliyografya dinlemeye zorlamaz.

---

# 41. BAĞIMSIZ MEDICAL / FACTUAL PASS

Evidence Pack hazırlandıktan ve senaryo yazıldıktan sonra araştırma işi tamamen bitmiş sayılmaz.

Full Script aşamasından sonra:

**Medical/Factual Pass**

yapılır.

Bu pass'in en önemli görevi:

videodaki en dramatik veya en yüksek riskli **en az 2 Data Point'i locator üzerinden yeniden açıp doğrulamaktır.**

Bu kontrol Evidence Pack'i hazırlayan süreçten bağımsız düşünülmelidir.

Her yeniden doğrulamada şu dört soru sorulur:

1. Rakam doğru mu?
2. Popülasyon doğru mu?
3. Bağlam doğru mu?
4. Senaryodaki cümle kaynağın söylediğinden daha güçlü mü?

Ek olarak:

* DOI / PMID gerçekten var mı?
* belirtilen makaleye mi ait?
* guideline bölümü gerçekten iddiayı destekliyor mu?

kontrol edilir.

## Kritik kural

Gerçekçi görünen ancak doğrulanamayan:

* DOI,
* PMID,
* çalışma adı,
* kurum bağlantısı

kanıt değildir.

Locator açılmıyorsa veya başka bir kaynağa çıkıyorsa Data Point kaldırılır.

---

# 42. EVIDENCE PACK PASS / FAIL

Senaryo aşamasına geçmek için aşağıdaki minimum şartlar sağlanmalıdır.

## PASS

* Pack Date mevcut
* Core Claim tanımlı
* Hero Mechanism tanımlı
* Hero Mechanism kaynakla destekleniyor
* Hero Mechanism en az iki uygun kanıt katmanına dayanıyor veya neden dayanmadığı açıklanıyor
* Başlık vaadi taşınabilir
* En az 4 güçlü veri noktası
* Her spesifik Data Point'in locator'ı mevcut
* Her spesifik Data Point'in erişim tarihi mevcut
* Yaş/popülasyon uyumu kontrol edildi
* Mechanism ve outcome ayrıldı
* Nedensellik seviyesi belirlendi
* Çelişen kanıt kontrol edildi
* Yüksek etkili iddialarda ikinci bağımsız kaynak mevcut
* Protokolün dayanağı var
* Red flags hazır
* İlaç/supplement güvenliği kontrol edildi
* Kullanılmayacak zayıf iddialar listelendi

## FAIL

Şunlardan biri varsa senaryoya geçilmez:

* ana mekanizma yalnızca spekülasyon
* başlığın ana risk iddiası doğrulanamıyor
* Data Point locator'sız
* locator doğrulanamıyor
* bütün kanıt tek zayıf çalışmadan geliyor
* yüksek etkili iddia yalnızca tek kaynağa dayanıyor
* yaş grubu tamamen uyumsuz
* tedavi önerisi desteklenmiyor
* dramatik sayı doğrulanamıyor
* çelişen güçlü çalışmalar görmezden geliniyor
* güvenlik sınırı belli değil

---

# 43. FAIL OLURSA

Evidence Pack başarısızsa üç seçenek:

## REFRAME

Başlığı daha doğru iddiaya çevir.

Örnek:

“Increases Stroke Risk”

yerine:

“May Be a Warning Sign You Shouldn't Ignore”

## REDUCE

Kesin sağlık sonucu yerine mekanizma anlat.

## REJECT

Konuyu üretme.

Bir videoyu iptal etmek:

**zayıf kanıtı güçlüymüş gibi sunmaktan daha iyidir.**

---

# 44. EVIDENCE PACK FINAL ŞABLONU

Her yeni video için aşağıdaki format doldurulur.

---

## PACK DATE

YYYY-AA-GG

## LAST REFRESHED

YYYY-AA-GG / Not applicable

---

## VIDEO TOPIC

...

## WORKING TITLE

...

## TARGET AUDIENCE

...

## CORE CLAIM

...

## WRONG TARGET

İzleyici ne sanıyor?

...

## REAL MECHANISM

...

## HERO MECHANISM

...

## SUPPORTING MECHANISMS

1. ...
2. ...
3. ...

## EVIDENCE STRENGTH

Strong / Moderate / Limited

## WHY

...

---

# EVIDENCE LAYER CHECK

## Layer 1 — Mechanism

Kaynak / kısa sonuç:

...

## Layer 2 — Population / Prevalence

Kaynak / kısa sonuç:

...

## Layer 3 — Clinical Outcome

Kaynak / kısa sonuç:

...

## Layer 4 — Intervention / Guideline

Kaynak / kısa sonuç:

...

## Hero mechanism kaç farklı kanıt katmanından destekleniyor?

...

---

# DATA POINT 1

**Data Point ID:**

**Claim:**

**Number/result:**

**Source:**

**Year:**

**Locator:**

**Accessed:**

**Study type:**

**Population:**

**What it actually shows:**

**Evidence level:**

**Causality level:**

**Limitation:**

**Possible script wording:**

---

# DATA POINT 2

Aynı format.

---

# DATA POINT 3

Aynı format.

---

# DATA POINT 4

Aynı format.

---

# DATA POINT 5

Aynı format.

---

# DATA POINT 6

Aynı format.

---

# HIGH-IMPACT CLAIM CHECK

Aşağıdakilerden biri var mı?

* mortality
* stroke
* heart attack
* cancer
* dementia
* medication timing
* supplement effectiveness
* major risk increase/reduction
* “best”
* “most dangerous”
* exact ideal timing

YES / NO

Varsa ikinci bağımsız kaynak:

**Source:**

**Locator:**

**Accessed:**

**What it independently supports:**

...

---

# MECHANISM EVIDENCE

...

# OUTCOME EVIDENCE

...

# CAUSALITY LEVEL

Causal / Associated / Mechanistically Plausible / Speculative

---

# CONFLICTING EVIDENCE

Var / Yok

Varsa:

...

---

# PROTOCOL EVIDENCE

## Step 1

Evidence category:

Evidence-backed / Clinically standard / Low-risk practical adaptation

Source:

Locator:

...

## Step 2

...

## Step 3

...

---

# MEDICATION SAFETY NOTE

...

# SUPPLEMENT SAFETY NOTE

...

---

# RED FLAGS

## Emergency

...

## Prompt medical evaluation

...

## Routine discussion

...

---

# CASE PATTERN 1

Kullanılacaksa doldur. Vaka kullanılmayacaksa:

`N/A — bu video vaka gerektirmiyor.`

**Age:**

**Lifestyle:**

**Symptom:**

**Mistaken assumption:**

**Mechanism:**

**Behavior:**

**Outcome direction:**

---

# CASE PATTERN 2

Yalnızca ikinci vaka anlatıya gerçek değer katıyorsa doldur.

Aksi halde:

`N/A — ikinci vaka gerekli değil.`

---

# CLAIMS TO REMOVE

Kanıtı bulunamadığı için kullanılmayacak iddialar:

1. ...
2. ...
3. ...

Kaldırılacak iddia yoksa:

`NONE — research aşamasında ek zayıf claim taşınmadı.`

---

# TITLE CHECK

Başlık Evidence Pack tarafından destekleniyor mu?

YES / NO

Neden?

...

---

# THUMBNAIL PROMISE

...

Kanıt bunu destekliyor mu?

YES / NO

---

# #1 PAYOFF CANDIDATE

...

## Neden #1?

...

---

# FRESHNESS CHECK

Bu Pack'te:

* guideline
* medication
* supplement
* treatment recommendation
* current risk estimate

var mı?

YES / NO

Pack 12 aydan eski mi?

YES / NO

Yeniden kontrol gerekli mi?

YES / NO

Sonuç:

...

---

# FINAL EVIDENCE DECISION

## PASS

Senaryoya geç.

veya:

## REFRAME

...

veya:

## REDUCE

...

veya:

## REJECT

...

---

# MEDICAL / FACTUAL PASS İÇİN İŞARETLENECEK 2 VERİ

## Re-check 1

Data Point ID:

Neden kritik:

...

## Re-check 2

Data Point ID:

Neden kritik:

...

---

## Re-check SONUCU

Bu blok §41 pass'i **yapıldıktan sonra** doldurulur.

Boş bırakılamaz.

**Kontrol edilen locator sayısı:**

___ / ___

**Kontrol eden:**

...

**Kontrol tarihi:**

YYYY-AA-GG

**Her locator için:**

| Data Point | Locator | Açıldı mı? | Başlık/dergi/yıl tutuyor mu? | DOI–PMID eşleşiyor mu? | Sayı metinde var mı? |
| --- | --- | --- | --- | --- | --- |
| 1 | | ☐ | ☐ | ☐ | ☐ |
| 2 | | ☐ | ☐ | ☐ | ☐ |

**Sonuç:**

PASS / FAIL

**Not:**

...

---

### Neden bu blok zorunlu?

§41 bir **prosedür** tanımlıyordu ama dosyada **iz bırakmıyordu.**

`Re-check 1` / `Re-check 2` alanları yalnızca *hangi* veriyi kontrol edeceğini ve *neden kritik* olduğunu yazıyordu — kontrolün **sonucunu** değil.

Sonuç:

`FINAL EVIDENCE DECISION: PASS` yazan bir Pack'te, locator'ların gerçekten açılıp açılmadığı geriye dönük **bilinemiyordu.**

Sistemin geri kalanı mekanizmayı, teaser'ı, vakayı kalıcı kaydediyor.

Doğrulamanın kendisi kaydedilmiyordu.

# Doğrulama kaydedilmemişse yapılmamış sayılır.


---

# 45. SON KURAL

Evidence Pack'in görevi metni daha akademik göstermek değildir.

Görevi:

**Dr. Ernest Clyde'ın güçlü konuşabilmesini sağlayacak kadar sağlam bir zemin kurmaktır.**

İdeal sonuç:

İzleyici:

“Bu doktor neden bahsettiğini biliyor.”

hissini alır.

Ama bu his:

* uydurulmuş yüzdelerden,
* ünlü kurum isimlerinden,
* sahte kesinlikten,
* dramatik bilim dilinden

değil;

**gerçek mekanizma + doğru veri + geri bulunabilir kaynak + açık anlatım + dürüst sınırlar**

kombinasyonundan gelir.

Kanalın bilimsel standardı tek cümlede:

# ÖNCE KANIT. SONRA ANLATI.

Kanıt anlatıya uymuyorsa kanıt değiştirilmez.

**Anlatı değiştirilir.**
