# "Every Type" ve "Iceberg": Derin Araştırma 2 (1 Kas 2026, akşam)

Soru (kullanıcı): "Iceberg ile every x konusu hakkında senden derin bir araştırma istiyorum."

Sabah yaptığımız tarama ([Every Type ve Iceberg — Derin Tarama 2026-11-01.md](Every%20Type%20ve%20Iceberg%20%E2%80%94%20Derin%20Tarama%202026-11-01.md)) yalnız 50 B üstü videosu olan kanallara bakıyordu. Bu tur, o yanlılığı kaldırmak için batan kanalları da havuza alıyor.

## Yöntem
1. **Konu haritası.** "every type of X explained" aramasıyla 188 konuda arz ve talep ölçüldü (148 genel + 40 teknik/araç), her konu için 2 sayfa sonuç. Ölçülenler:
   - konuda kaç format videosu olduğu, bunların kaçının son 1 yılda yüklendiği ve kaçının 100 B'yi geçtiği;
   - en iyi format videosu;
   - konuyla ilgili en iyi video (format dışı videolar dahil).
2. **Yeni girenler.** 23 sorgu "bu ay" filtresiyle çalıştırıldı, her biri 6 sayfa. Son 30 günde yüklenmiş 894 video bulundu: 389 every-type, 205 iceberg.
   - Filtre YouTube'un iç API'sinde çalışmıyor; ancak sayfa üzerinden çalışıyor. Sabahki "bu yıl" filtresi büyük ihtimalle hiç uygulanmadı. Sabahki havuzun eski kanallara kaymasının sebebi bu.
3. **Kanal havuzu.** 1.078 kanalın açılış tarihi, abone sayısı ve son 60 videosu çekildi.
   - **Format kanalı:** son 30 başlığının en az %40'ı bu formatta olan kanal.
   - **Etkin yaş:** kanalın açılış tarihi; tüm videoları elimizdeyse ilk videonun yaşı.
4. **Taban oranı.** Son 30 günde aramada görünen bir format videosu yüklemiş her kanal sayıldı, küçük ve batan kanallar dahil. Raporun ana ölçüsü bu.
5. **Video düzeyi.** Format kanallarındaki 3.807 every-type videosu incelendi:
   - konu sınıfı;
   - süre;
   - başlık özellikleri;
   - kanalın kendi medyanına göre performansı.
6. **Ham veri** `kanalanalizleri/veri/` klasörüne kaydedildi:
   - `every-konu-arz-talep-2026-11-01.csv`
   - `every-konu-arz-talep-teknik-2026-11-01.csv`
   - `every-iceberg-kanallar-2026-11-01.csv`

## 1. Kısa cevap
1. **Sabahki "every type" iyimserliği yanlış çıktı.** Batan kanallar da sayılınca tablo şöyle:

   | Son 30 günde aktif format kanalları | Every type | Iceberg |
   |---|---|---|
   | Kanal sayısı | 117 | 47 |
   | Medyanı ≥50 B | %5 | %36 |
   | Medyanı ≥20 B | %15 | %57 |
   | Medyanı <2 B | %55 | %26 |
   | Medyanların medyanı | 1,2 B | 32 B |
   | Genç kanallar (≤365 gün) | 94 kanal: %3 ≥50 B, %13 ≥20 B, %61 <2 B | 21 kanal: %33 ≥50 B, %62 ≥20 B, %29 <2 B |
   | Yeni kanallar (≤120 gün) | 56 kanal, medyan 576; %13'ü ≥20 B | 12 kanal, medyan 5,2 B; %42'si ≥20 B |
   | Son 30 günde yüklenen videolar | 389 video, medyan 692; %6'sı ≥100 B | 205 video, medyan 1,8 B; %17'si ≥100 B |

   - Sabah genç every-type kanalları için %23 demiştik. Gerçeğe yakın oran %3 (50 B) ile %13 (20 B) arası.
   - Every type bir niş değil, her konuya uygulanan bir başlık kalıbı. Yiyecek, K-pop ve alet videolarında aynı kalıp var. Kalıp ucuz, giren çok, çoğu batıyor.
2. **Every type'ın içinde tutan kol teknoloji ve makine; sabah önerdiğim beden, zihin ve doğa kolu zayıf.**
   - Video düzeyinde 100 B'yi geçenlerin payı: teknoloji/bilgisayar %22, araç/silah %19, fandom %17. Beden %11, doğa %9, zihin %7, uzay %7.
   - Genç kanallarda 20 B tutma oranı:
     - teknoloji: 12 kanalın %50'si;
     - doğa: 10 kanalın %10'u;
     - uzay: 17 kanalın %12'si;
     - canlılar: 14 kanalın %7'si;
     - zihin: 7 kanalın 0'ı;
     - beden: 3 kanalın 0'ı.
   - Sabahki örnek kanallarımız (EverythingProfessor, The Evaluator, The Analyst, The Paint Explainer) 2–3 yaşında dev kanallar.
   - Onların izinden giden genç kanallar tek vuruştan sonra çöküyor. Son 10 videonun medyanları:
     - Explain The Things: 861 B'lik vuruştan sonra 912.
     - Human Decode: 1,5 B.
     - Better Brain Days: 308.
     - Mr. Animal Explainer: 625.
3. **Formatın liderleri kalıptan çıkıyor.** EverythingProfessor ve The Evaluator'ın son 30 başlığının yalnız %20'si artık "every type". Kalan başlıklar "…Quietly Killing You", "Weird Signs…" türü listeler.
4. **Every type'ta vuruş erken geliyor, sonra sönüyor.** 97 genç kanalın tüm geçmişine bakıldı:
   - %54'ü en az bir 100 B'lik video almış. İlk vuruş medyanda 3. videoda geliyor.
   - Ama son 10 videonun medyanı (1,5 B), ilk 10 videonunkinden (2,5 B) düşük.
   - Kanalların yalnız 9'u büyümüş.
   - Okuma: YouTube yeni kanalı birkaç videoda deniyor, sonra bırakıyor. Kalıcı olan kanal az.
5. **Iceberg rakamlarda çok daha güçlü, ama gücü karanlık ve gizem konularından geliyor.**
   - Yeni giren az: son 120 günde 12 iceberg kanalı açılmış, every type'ta 56.
   - Videolar 30–60 dakika. Bu, izlenme saati için büyük artı (YPP 8.000 saat kuralı).
   - Kazananların çoğu gizem, okültizm, korku, suç ya da oyun:
     - Lerius (61 gün): oyun korkusu, medyan 466 B.
     - Más Allá de la Realidad (61 gün): gizem, 367 B.
     - Velumbra (152 gün): büyücülük ve kutsal kitap sırları, 160 B.
     - Ment3curiosa (304 gün): din ve iblis gizemleri, 161 B.
     - Noxly: seri katiller, 95 B.
   - Gerçekten temiz (doğa, bilim, tarih) iceberg açan yeni kanallar batıyor:
     - Iceberg Explained: zaman, yemek, mağara, volkan; medyan 5 izlenme.
     - Dr Cold: tarih felaketleri; medyan 370.
   - Yarı temiz merak konuları tutuyor. Dorcky (Şili, 1 yaş, medyan 377 B):
     - garip fobiler 687 B;
     - gizemli nesneler 377 B;
     - terk edilmiş yerler 314 B;
     - yaşamak için en kötü dönemler 184 B.
6. **Iceberg'te kopya dalgası şimdiden başladı.** Más Allá de la Realidad'ın "…que te Dejará Sin Palabras 💀" kalıbını 4 kanal kopyalamış: Nivel Oculto, Umbral de Enigmas, Expedición Origen, EXPEDIENTE X. Hepsi 1–4 haftalık; en iyi videoları 345 ile 3,2 B arasında. Genel ders burada da geçerli: kalıbı kopyalayan değil, emeği koyan tutuyor.

## 2. Every type: konu haritası (188 konu)
Tam tablo: `veri/every-konu-arz-talep-*.csv`.

**Dolu konular** (son 1 yılda 15'ten fazla format videosu var, alan büyük kanalların elinde):
- **Doğa ve canlılar:** kasırga (34 video, 26'sı 100 B üstü), köpekbalığı (30), galaksi (32; Bluntly Explained bütün uzay konularını tutuyor), yıldız (29), zekâ (28), rüya (26), dinozor (23), yılan (22), şimşek (20), bulutsu (20, hepsi küçük).
- **Araç ve silah:** tank (29), savaş gemisi (28), denizaltı (27), kamyon (27), kılıç (22).
- **Teknoloji:** programlama dili (24 video, 10'u 100 B üstü), işlemci (20, 9'u 100 B üstü), yapay zekâ modeli (20). İşletim sistemi, işlemci ve ekran kartında Byte Sized Explainer'ın 2 M'lik videoları var.
- **Yiyecek:** ekmek, çay, peynir, pirinç (25–32 video). Hepsi küçük kanallar, izlenmeleri düşük.

**Talebi kanıtlanmış ama kalabalık olmayan konular** (en az bir format videosu 200 B'yi geçmiş, toplam video az):
- **Beden ve zihin:** kan grubu (4 video, 2,2 M), kas (4, 676 B), deri hastalığı (2, 236 B), hafıza (9, 1,7 M), kişilik bozukluğu (4, 600 B), kişilik tipi (5, 353 B), mantık hatası (12, 750 B).
- **Doğa:** mineral (7, 801 B), değerli taş (4, 2,7 M), mantar/fungus (3, 210 B).
- **Teknik:**
  - elektrik motoru (7 video; 3 haftalık videosu 387 B);
  - sensör (10; 575 B ve 8 M);
  - ağ protokolü (3, 341 B);
  - dosya formatı (6, 269 B);
  - matkap ucu (11, 394 B);
  - kaynak (7, 1,4 M);
  - araba motoru (9, 765 B);
  - şanzıman (12, 331 B);
  - mermi (14, 899 B).
- **Pratik:** düğüm (1 video, 169 B), halat (2, 169 B).

**Boş konular** (genel talep yüksek, format videosu yok ya da hep küçük kalmış):
- **Beden:** tıp/ilaç (0), ameliyat (0 güncel), yaralanma (0), yaşlanma (1), hücre (1), refleks (0), alerji (2), öksürük (2), bakteri (4, en iyisi 17 B), hormon (7, en iyisi 23 B).
- **Doğa ve coğrafya:** okyanus akıntısı (0), nehir (1), toprak (1), çöl, mağara, buzul, dağ, yağmur, kar (hepsi 1–4 video, hepsi küçük).
- **Teknik:** enerji santrali (en iyisi 1 B), nükleer reaktör (34 B), uydu (35 B), roket motoru (10 B), 3D yazıcı (1 B), şifreleme (5 B).

**Okuma:** "Boş" konuların çoğunda format videosu var ama izlenmesi küçük. Bu konuların bir kısmı boşluk değil, bu kalıbın o konuda tutmadığının işareti. Gerçek fırsat "kanıtlanmış ama kalabalık değil" listesi.

## 3. Every type: video düzeyinde dersler (3.807 video)
- **Konu sınıfına göre mutlak izlenme farkı büyük; kanal içindeki göreli performans farkı küçük.** Göreli performans sınıflar arasında kanal medyanının 1,0–1,2 katı. Yani farkı konu değil kanal yaratıyor; teknoloji kanalları zaten büyük.

  | Sınıf | Video | Medyan izlenme | 100 B üstü |
  |---|---|---|---|
  | Fandom | 218 | 16 B | %17 |
  | Teknoloji | 257 | 12 B | %22 |
  | Araç/silah | 193 | 7,5 B | %19 |
  | Canlılar | 481 | 2,4 B | %9 |
  | Uzay | 211 | 1,8 B | %7 |
  | Doğa | 238 | 1,6 B | %9 |
  | Beden | 177 | 1,3 B | %11 |
  | Yiyecek | 357 | 1,0 B | %6 |
  | Zihin | 190 | 976 | %7 |

- **Süre:** 5 dakikanın altı en zayıf (medyan 835). 17–25 dakika en iyi (medyan 5,5 B). Kanal içinde süre farkı yok.
- **Başlık:**
  - "in N Minutes" medyanı 3,2 B'ye taşıyor (yoksa 2,0 B); kanal içi etkisi yok.
  - Tamamen büyük harfli bir kelime hafif artı (göreli 1,18).
  - Emoji (medyan 262, 100 B üstü hiç yok) ve soru işareti (göreli 0,7) açıkça eksi.

## 4. Iceberg: ayrıntı
**Genç iceberg kanalları** (etkin yaşı ≤400 gün, medyana göre sıralı):

| Kanal | Yaş (gün) | Medyan | Süre | Konu | Sınıf |
|---|---|---|---|---|---|
| Lerius | 61 | 466 B | 44 dk | Oyunlardaki virüs ve yasak oyunlar | Karanlık/oyun |
| Dorcky (Şili) | 365 | 377 B | 37 dk | Fobiler, gizemli nesneler, terk edilmiş yerler | Yarı temiz merak |
| dRAlex | 365 | 376 B | 28 dk | Antarktika gizemleri, Japon efsaneleri, komplolar | Gizem |
| Más Allá de la Realidad (Arjantin) | 61 | 367 B | 32 dk | Komplolar, okyanus gizemleri, Meksika vakaları | Gizem/karanlık |
| Ment3curiosa (Meksika) | 304 | 161 B | 52 dk | Kutsal kitabın gizlediği melekler, iblisler, cehennem | Din gizemi |
| Velumbra (Brezilya) | 152 | 160 B | 61 dk | Büyücülük, kutsal kitaptaki gizemli kişiler | Okült/din |
| Noxly | 365 | 95 B | 34 dk | Kore/Japonya seri katiller, kayıplar | Suç |
| Icebergs Simplified | 365 | 70 B | 48 dk | Oyunlar (DOTA 2 385 B) | Oyun |
| bruma | 28 | 48 B | 82 dk | Milli parklarda ölümler | Karanlık |
| Mundo Iceberg (Meksika) | 213 | 44 B | 40 dk | 2. Dünya Savaşı, garip hayvanlar, mitoloji | Temiz |
| Obscuria | 365 | 32 B | 39 dk | İnternet korkuları | Karanlık |
| santdarko (Brezilya) | 61 | 32 B | 32 dk | Kayıplar, suçlar | Suç |
| Savsus | 274 | 27 B | 15 dk | Fast food olayları, oyunlar | Pop |
| Ciphora | 30 | 5,2 B | 36 dk | Sibirya korkuları, terk edilmiş yerler | Karanlık |
| Dr Cold | 30 | 370 | 22 dk | Tarih felaketleri, hayalet gemiler | Temiz |
| Iceberg Explained | 30 | 5 | 20 dk | Zaman, yemek, mağara, volkan | Temiz |

- **Din icebergleri tutuyor:**
  - Velumbra, "kutsal kitaptaki gizemli kişiler": 141 B.
  - Ment3curiosa, "kutsal kitabın gizlediği melekler": 152 B; "zihnin gücü": 269 B.
- **Uzunluk:** iceberg kanallarının medyan süresi 36–37 dakika. Every type'ta en sık süre 8–12 dakika.
- **Reklam uygunluğu riski:** karanlık iceberglerin bir kısmı yaş sınırlı sürüm yayınlıyor (MonoMania "Age Restricted Version"). Karanlık kol, hem kendi temiz kuralımıza hem reklam gelirine ters.

## 5. Ne değişti, ne öneriyorum
1. **Every type, beden/zihin/doğa (sabahki öneri): zayıfa çekildi.** Taban oranı %3–13, genç kanallar tek vuruştan sonra sönüyor, liderler kalıptan çıkıyor. Önermiyorum.
2. **Every type, teknoloji/makine kolu: izlemeye değer ama riskli.**
   - Genç kanal tutma oranı yüksek görünüyor (%50), ama örneklem küçük (12).
   - Talebi kanıtlanmış az kalabalık konular var: elektrik motoru, sensör, ağ protokolü, dosya formatı, araba motoru, şanzıman.
   - Teknik doğruluk ve şema isteyen bir alan. Flow'un sahne görseli burada zorlanır; kodla çizilmiş şema aracı (T2 benzeri) gerekir.
3. **Iceberg, "gizem ama karanlık değil" kolu: rakamlara göre en güçlü aday.**
   - Taban oranı every type'ın 4–10 katı; yeni giren az; uzun video izlenme saatine yarıyor; mevcut uzun senaryo hattımıza uyuyor (36 dk, katmanlı yapı).
   - Konu sınırı şart: tarih gizemleri, okyanus, kayıp uygarlıklar, garip doğa olayları, terk edilmiş yerler, fobiler ve merak konuları. Suç, okültizm, korku ve komplo yok.
   - İspanyolca pazar güçlü (Más Allá, Ment3curiosa, Dorcky, Mundo Iceberg).
   - Risk 1: tamamen temiz iceberg açan yeni kanallar batıyor. Başarının bir kısmı "rahatsız edici" çekimden geliyor; temiz-merak dengesini denemeden bilemeyiz.
   - Risk 2: kopya dalgası başladı (Más Allá'nın 4 kopyası).
4. **Aday sıralaması (31 Ekim–1 Kasım raporlarıyla birlikte):**
   1. Iceberg, gizem/merak kolu (EN ya da ES). En iyi taban oranı, araç ön koşulu yok.
   2. ES bilim/doğa (Astrovía modeli). Genç kanalların %12–20'si tutuyor, T1/T2 araçları gerekiyor.
   3. Every type teknoloji kolu. Küçük örneklem, şema aracı gerekiyor.
   4. Every type beden/zihin/doğa: düştü.
5. **Açmadan önce:**
   - Iceberg için 2 deneme videosu, ikisi de temiz merak konusu. Örnekler: "okyanusun en derin gizemleri" ve "kayıp şehirler".
   - Dorcky ve Mundo Iceberg'ün konu listesiyle çakışma kontrolü.
   - Iceberg grafiğinin (katmanlar) görsel çözümü. Flow'da tek bir sabit iceberg arka planı yeterli olabilir.
6. **Karar kullanıcıda.** Deneme ve kanal işine onay olmadan girilmez.

## Sınırlar
- **Seçilim yanlılığı (azaldı ama bitmedi):** havuz hâlâ aramada görünen videolardan geliyor. Aramada hiç görünmeyen kanallar sayılmadı; gerçek oranlar daha da düşük.
- **Iceberg örneklemi küçük:** genç kanal 21, yeni kanal 12. Every type'ın bazı alt kollarında da örneklem küçük (teknoloji 12).
- **Tarihler kaba:** YouTube "1y ago" gibi yuvarlak tarih veriyor; etkin yaş bu yüzden kaba.
- **Sınıflama:** konu ve karanlık/temiz sınıfları başlık anahtar kelimelerine dayanıyor. Bazı başlıklar YouTube tarafından İngilizceye otomatik çevrilmiş görünüyor (ES kanallar).
- **Zaman yanlılığı:** ilk 10 / son 10 karşılaştırmasında eski videoların izlenme biriktirecek daha çok zamanı oldu. 14 günden genç videolar çıkarıldı ama yanlılık tamamen gitmedi.
- **Yorum talebi** (izleyicinin istediği konular) bu turda ölçülmedi.

## Ek (3 Kas 2026): İngilizce iceberg pazarı ve dil kıyası
**Yöntem:** EN 12, ES 6, PT 3 iceberg sorgusu × 3 sıralama (alaka, bu ay, bu yıl; `/results?sp=` HTML). 63 arama, 2.148 sonuç, 461 kanal. Son 30 başlığının ≥%40'ı iceberg olan **132 format kanalı**; 101'i son 45 günde video yüklemiş. Kanalın dili en iyi videosunun özgün başlığından (oEmbed). Tür: iceberg başlıklarının ≥%40'ı karanlık kelime içeriyorsa "karanlık", oyun/pop kelimesi içeriyorsa "oyun/pop", değilse "temiz/merak".

| Son 45 günde aktif iceberg kanalları | İngilizce | İspanyolca | Portekizce |
|---|---|---|---|
| Kanal | 42 | 37 | 9 |
| Hepsi: medyanı ≥50 B | %36 | %46 | %44 |
| Eski (>365 gün): ≥50 B | %48 (29 kanal) | %44 (27 kanal) | %43 (7 kanal) |
| **Genç (≤365 gün): ≥50 B** | **%8** (13 kanal) | **%50** (10 kanal) | %50 (2 kanal) |
| Genç: ≥20 B | %23 | %50 | %100 |
| Yeni (≤120 gün): medyan | 3 B | 16 B | 22 B |
| **Genç + temiz/merak** | **3 kanal, hiçbiri tutmuyor** | **4 kanal, %50'si ≥50 B** | 1 kanal (152 B) |

**İngilizce pazarın yapısı:**
- **Dev ve eski kanalların elinde.** Aktif EN iceberg kanallarının 29'u 1 yaşından büyük; medyanları 40 B. Liderler:
  - karanlık: SIRIUS (4 yıl, medyan 1,85 M), Abyssal Detective (18 yıl, 152 B);
  - oyun: NEScRETRO (571 B), friy (305 B);
  - temiz/merak: Psychopoly (5 yıl, 322 B; "Weird Animals Iceberg" 2,1 M), The Pharaoh Nerd (12 yıl, 255 B; "North Sentinel Island Iceberg" 2,6 M), Connor's Curiosities ("Ultimate WW2 Iceberg" 1 M).
- **Temiz/merak iceberg İngilizcede de tutuyor, ama yalnız eski kanallarda.** Genç temiz EN kanalları (Savsus 17 B, Iceberg Explained 0) tutmuyor.
- **Yeni girenler İngilizcede batıyor:** genç EN kanallarının %8'i 50 B tutuyor; İspanyolcada %50.
- Genç EN kanallarından tutanların hepsi karanlık: Corium (54 g, 217 B, Kuzey Kore interneti), bruma (38 g, 40 B, Yellowstone ölümleri), LOSTNODE (49 g, 32 B).

**Portekizce:** son bir yılın 100 B üstü Portekizce iceberg videolarından 53'ü İspanyolca özgün kanallardan (dublaj). İspanyolca kanal Portekizce pazara da giriyor.

**Sonuç:** İngilizce pazar büyük ve RPM'i yüksek, ama yeni kanal için kapalıya yakın: temiz kolda genç başarılı örnek yok, alan 4–18 yıllık kanalların elinde. İceberg açılacaksa **dil İspanyolca olmalı**; İngilizce ancak ikinci adım ya da dublaj yoluyla.

## Ek 2 (3 Kas 2026): Almanca, Fransızca, İtalyanca ve abone dönüşümü
**Yöntem:** DE 9, FR 4, IT 3 iceberg sorgusu × 3 sıralama (48 arama, 1.378 sonuç); havuz 149 iceberg format kanalına çıktı. Dil yine özgün başlıktan.

**Pazar: son 1 yılın 100 B üstü iceberg videoları (≥5 dk, başlıkta iceberg/Eisberg), kanalın özgün diline göre**

> **Düzeltme (3 Kas):** Bu tablonun ilk hâli yalnız iceberg formatında profili çıkarılmış kanalların videolarını sayıyordu. Almanca ve Fransızca yaratıcıların çoğu karışık içerik yaptığı için o listede yoktu. Bu yüzden Almanca için "59 video, 0 yerel" çıkmıştı. Aşağıdaki tablo arama sonucundaki **tüm** videoları, her birinin özgün başlığıyla (oEmbed) yeniden sayıyor.

| Arama dili | Video | Yerel özgün | İzlenmenin yerel payı | Yabancı kaynak |
|---|---|---|---|---|
| İngilizce | 277 | 225 | %82 | — |
| İspanyolca | 203 | 138 | %71 | — |
| Portekizce | 162 | 43 | %16 | ES 75 |
| **Almanca** | **155** | **35** | **%14** | **EN 114** |
| Fransızca | 158 | 75 | %52 | — |
| İtalyanca | 77 | 1 | %0 | — |

**Almanca (düzeltilmiş):**
- Almanca izleyici iceberg izliyor: son bir yılda Almanca aramada 155 video 100 B'yi geçmiş. Bunların 35'i Almanca özgün (izlenmenin %14'ü), 114'ü İngilizce kanalların dublajı.
- **Aktif Almanca iceberg yaratıcıları var** ("kanal yok" yazmıştım; yanlıştı):

| Kanal | Açılış | Abone | Son 30 medyanı | Konular |
|---|---|---|---|---|
| [Eisberg](https://www.youtube.com/channel/UCkViqNpNmRvclGEKEsxbUng/videos) | May 2022 | 164 B | 181 B | sanrılar, zombi, vampir, Lovecraft, komplo, Avatar |
| [kyo can't sleep](https://www.youtube.com/channel/UCQbggNcKcoz_W6aeErQnaxw/videos) | Haz 2023 | 203 B | 272 B | Japonya'nın lanetli yerleri, korku filmleri, darknet, Domian |
| [Raafey](https://www.youtube.com/channel/UCUkS6puSkMpiUtO7qk6Ms7g/videos) | 2015 | 796 B | ~293 B | anime (Naruto 840 B, Dragon Ball 1,06 M) |
| [CreepyPastaPunch](https://www.youtube.com/channel/UC8-Zn9fSzfnGcJc83OKAgeA/videos) | 2013 | 1,37 M | 105 B | korku, komplo, internet gizemleri, "Ozean Mysterien" 255 B |
| [Enimm](https://www.youtube.com/channel/UC3mP3_BESsgDCyo36YOrw4A/videos) | Eyl 2024 | 28,8 B | 27 B | karanlık gizemler |
| [Palmo](https://www.youtube.com/channel/UCmBvz9CV_G2CAr5ka8j3zPg/videos) | Şub 2026 | 5,7 B | 24 B | Nintendo |
| [Mirna](https://www.youtube.com/channel/UC4P9WW1jy8LxtUgvNQsGgXg/videos) / [Mirna der Zweite](https://www.youtube.com/channel/UC8geKrbD0ZPEzfRgcxNmMcQ/videos) | Haz / Eki 2025 | 7,2 B / 5,2 B | 15 B / 19 B | çizgi dizi, oyun |

  Ayrıca YouTuber drama iceberg'leri (Navex 787 B), tepki kanalları (Kyzer Live) ve oyun icebergleri (LordPappnase "Gothic" 490 B) var.
- **Temiz merak kolu dublajla dolu, yerel örneği yok.** Okyanus, uzay, tuhaf hayvanlar ve kayıp yerler Almanca aramada İngilizce kanalların dublajıyla dönüyor: Quabl "Der Eisberg des Universums" 6,8 M, Snook okyanus 2,29 M, Psychopoly "Eisberg der seltsamen Tiere" 2,1 M (ve 21 günde 1,5 M), blameitonjorge "geheimnisvolle und verlorene Orte" 1,37 M. Almanca yaratıcıların bu konularda videosu yok denecek kadar az. Tek Almanca özgün temiz örnek CreepyPastaPunch "Ozean Mysterien" (255 B).
- **Genç Almanca iceberg kanalları 15–27 B medyanda** (Palmo, Mirna, Mirna der Zweite, Enimm). Büyükler (Eisberg, kyo) 2022–2023'te açılmış.
- **Okuma:** Almancada iceberg'in yerel izleyicisi var ve yerel iceberg kanallarının abone dönüşümü yüksek (aşağıda). Ama temiz kolda kanıtlanmış yerel örnek yok ve son 1,5 yılda açılan yerel kanallar "20 B" çizgisinde kalmış. Almanca izleyici yapay zekâ sesine hassas (DE şehir tarihi ve İncil belgeseli yorumları).

**Fransızca:** yerel pay %52; eski kanallar güçlü (Cnawak 266 B, Bibounim 266 B, Creepy Machine 166 B), genç yerel 1 kanal (17 B).
**İtalyanca:** yerel iceberg kanalı yok; 77 videonun 76'sı yabancı kaynaklı.

**Abone dönüşümü (1.000 izlenme başına abone, medyan; toplam ≥200 B ve ≤4 yaş kanallar):**

| Dil | Iceberg kanalları | Bilim/doğa kanalları |
|---|---|---|
| İngilizce | 6,7 (22 kanal) | 4,4 (236) |
| İspanyolca | 5,9 (13) | 4,3 (82) |
| Portekizce | 10,3 (7) | 4,0 (37) |
| Fransızca | 10,0 (3) | 5,8 (30) |
| Almanca | 6,9 (5) | 4,4 (20) |
| Türkçe | — | 2,7 (8) |

- İspanyolca izleyicinin abone olma oranı İngilizceye çok yakın. Dil kaynaklı belirgin bir "abone olmama" farkı yok.
- Almanca iceberg satırı sonradan eklendi: ≤4 yaşındaki 5 yerel kanal (kyo 7,1 · Enimm 9,2 · Mirna 6,9 · Palmo 3,6 · Mirna der Zweite 2,6). 2022'de açılan Eisberg 11,4.
- Bajo el Versículo 4,2 (İspanyolca bilim kanallarının ortalaması 4,3); Beneath the Verse 9,7.

**Sonuç:**
- **Almanca:** iceberg'in yerel kitlesi var (155 videonun 35'i Almanca özgün) ve yerel kanalların abone dönüşümü yüksek; gelir yüksek. Ama temiz merak kolunu İngilizce dublajlar dolduruyor, yerel temiz örnek yok ve genç yerel kanallar 15–27 B'de. Kanal değil, önce 2–3 deneme videosu (bkz. "Almanca Iceberg Deneme Planı 2026-11-03.md").
- **İspanyolca:** kanıtlı (genç kanalların %50'si tutuyor), abone dönüşümü İngilizceyle aynı. Gelir düşük, ama dublajla Portekizce pazara da giriyor.

