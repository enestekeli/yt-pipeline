# Asya Radar → İngilizce Taşıma — 2026-11-14

**Amaç:** Asya pazarında (JA/ZH/KO) tutan formatları bulup İngilizce kanala taşımak.
**Kaynak:** nich radar, ZH → JA → KO taraması 13–14 Kasım. 182 kanalın başlıkları tek tek okundu ve `exports/siniflama.json`'a yazıldı. Not etiketi: `[2026-11-14 asya→EN]`; geri almak için bu etiketli girdiler silinir. Yedek: `kanalanalizleri/veri/siniflama-yedek.json`.

**Asya kanallarında `formul_benzerligi` = EN'e taşıma puanı (0–5).** `alt_nis` = format sistemi; başındaki T1/T2/T3 taşıma sınıfı. Export'ta "aynı alt nişte kanal" sütunu sistemin kaç kanalla görüldüğünü gösteriyor.

## Taşıma sınıfları

| Sınıf | Anlamı | Kanal |
|---|---|---|
| **T1 — taşı** | Format İngilizcede az işlenmiş, Asya kanıtı güçlü, hattımızla yapılır | 17 |
| **T2 — İngilizcede zaten var** | Format çoğu zaten İngilizceden Asya'ya gelmiş; Asya kanıtı yalnız talebi doğrular, yenilik yok | 73 |
| **T3 — yerel** | Konu Japonya/Kore/Tayvan'a özgü (Sengoku haritası, Kore gündemi); İngilizce karşılığı zayıf | 11 |
| **Elendi** | Bizim kurallara aykırı (anime/drama kurgu, siyaset, magazin, müzik, spor, fal, gerçek suç, tepki, AI video) | 81 |

**Önemli ders:** Asya'daki bilgi kanallarının çoğu İngilizce formatların çevirisi. Örnekler: "Why we can't explore the Amazon", Mentour tipi uçak kazası, Primer tipi simülasyon, "Why Japan is so clean", What If. Bunları geri taşımak yeni bir şey getirmez. Taşınacak değer, Asya'nın **kendi ürettiği** formatlarda.

---

## T1 — İngilizceye taşınacak 6 sistem

### 1. Yükseklik verisiyle bölge bilmecesi (5 kanal)
- **Kalıp:** "Bu bölgede neden dağ yok, neden kar yağıyor, neden deniz seviyesinin altında?" Soruya yükseklik verisi, 3D arazi ve "suyu geri koy / denizi boşalt" animasyonuyla cevap veriliyor.
- **Asya kanıtı:**
  - 地形探偵: 19 günlük, medyan 130 B
  - 地図探究隊: 25 günlük, 38 B
  - 深読み地図, ジオレンズ, 싸이언스연구소: genç, şimdilik düşük
- **İngilizce versiyonu:** ABD ve Avrupa bölgeleri, bölge bölge seri. Örnek: "Why is Denver a mile high?", "Why does Florida have no hills?", "Drain the Great Lakes".
- **Hat:** Kodla render (bina 3D / kod üretici). Gerçek DEM verisi açık ve ücretsiz.

### 2. 3D davranış / evrim simülasyonu (1 kanal)
- **Kalıp:** "İyi insanlar neden yok olmuyor?", "Neden benzerler bir araya toplanıyor?" Soru, 1000 ajanlı 3D simülasyonla cevaplanıyor.
- **Asya kanıtı:** 箱庭ラボ: 21 günlük, medyan 83 B
- **İngilizce versiyonu:** Primer tipi. Talep büyük, ama üretmesi zor olduğu için rakip az.
- **Hat:** Tamamen kodla. Bizim kod-render hattının en doğal ürünü.

### 3. Devlet verisiyle yaşam istatistiği hikâyesi (3 kanal)
- **Kalıp:** "Hiç evlenmeyen kadınlar sonunda ne oldu?", "En şanslı doğum yılı hangisi?", "Maaşın 28 yılda nereye gitti?" Resmî istatistikle anlatılan hayat sonuçları.
- **Asya kanıtı:**
  - それでも人は: 35 günlük, 69 B
  - 史実録: 23 günlük, 27 B
  - ふつうの正体: 27 günlük, 25 B
- **İngilizce versiyonu:** ABD Census, BLS ve Fed verisiyle. İngilizcede bu açıyla adanmış kanal az.
- **Hat:** Grafik/veri render + sabit görsel. Senaryo için veri araştırması gerekiyor.

### 4. Emekli hayat mangası (4 kanal)
- **Kalıp:** "60'ta bırakan adam ile 65'e kadar çalışan adam: 5 yıl sonra fark", "Herkesin sevdiği 60'lıkların 7 alışkanlığı". Manga karesi + anlatım.
- **Asya kanıtı:**
  - 人生の知らせ: medyan **269 B**, Asya listesinin en yüksek ikinci medyanı; 78 günlük
  - 源さん: 44 günlük, 69 B, videolar 39 dk
  - 人生の公民館, 縁側の知恵
- **İngilizce versiyonu:** ABD'deki 60+ YouTube kitlesi büyük, RPM yüksek. İngilizcede "retirement wisdom" kanalları var, ama doygunluğu bilinmiyor; **ölçülmeli**.
- **Risk:** Bilgi değil hayat tavsiyesi. Bizim "gündelik hayat nişi" verisinde tutunma %19 çıkmıştı.

### 5. Karar sonucu hikâyesi, "X yaptı, 5 yıl sonra" (2 kanal)
- **Kalıp:** "62 yaşında emekli ikramiyesiyle 6,5 milyon yenlik karavan aldı, 5 yıl sonra…", "Kayak merkezinde 10 bin yene daire aldı, sonra ne oldu". Bir alım ya da hayat kararının sonucu, rakamlarla.
- **Asya kanıtı:**
  - 日本男児のリアルな人生録: 36 günlük, 67 B
  - お金の小話: 41 B
- **İngilizce versiyonu:** "Bought an RV at 62 — 5 years later", "Bought a $1 house in Italy — what happened". Kısmen var, ama hikâye + hesap birleşimi az.

### 6. Şirket ölünce markalar (1 kanal)
- **Kalıp:** "Yamazaki Nabisco kapanınca Ritz ve Oreo nereye gitti?" Şirketin değil, **markaların** sonraki hayatı.
- **Asya kanıtı:** 消えたあとに: 19 günlük, 20 B, yeni
- **İngilizce versiyonu:** "Why X failed" doymuş, ama "markalar sonra nereye gitti" açısı az işlenmiş.

**Ek T1 adayı, puanı biraz düşük:** 栄枯盛衰ジャパン, "[bölge]'nin çöken 15 turistik yeri". 40 günlük, 27 B. İngilizce versiyonu "Dying tourist towns of [state]", veriyle.

---

## T2 — İngilizcede zaten var (Asya kanıtı talebi doğruluyor)

Asya'da en çok görülen formatlar, kanal sayısıyla:
- **Nesne/teknik tasarım "neden" (6 kanal):** Aaron Prok, メカニック図鑑, 工具門道…
- **Telefon uyarısı (5, riskli):** Korkutma kalıbı.
- **Derin deniz/uzay görüntüsü (5)**
- **Bilim neden (5)**
- **Nüfus/yerleşim haritası (4):** その土地には理由がある (231 B), 座標零 (233 B), 맵캐스트. Asya'da çok güçlü, ama İngilizcede RealLifeLore tipi doymuş. Açı farkı olmadan girilmez.
- **Kaza/yapı analizi (4)**
- **Sıralama/liste (4)**
- **AI ile tarih gizemi (4, komplo riski)**
- **Silah/savaş efsanesi arşivle (3):** 兵器再審 (195 B)
- **Din/mezhep/mitoloji (3):** 방구석 종교덕후, "Presbiteryen, Metodist, Baptist farkları". Beneath The Verse kitlesine yakın.
- **Şirket neden yok oldu (2):** 看板を下ろした日 (190 B). İngilizcede doymuş.

## T3 — yerel (11)
Sengoku/Japon tarihi haritası, Kore–Japonya karşılaştırması, Doğu Asya savaş tarihi, güncel Kore/Japon gündemi.

---

## İngilizce rekabet ölçümü — 2026-11-15

Ölçüm yöntemi: `nis-tara.ts` ile sistem başına 7–10 İngilizce arama yapıldı (relevance + bu yıl en çok izlenen). Bulunan kanallardan en çok niş videosu olan 40'ı açıldı. Ham veri ve analiz `kanalanalizleri/veri/asya-en-*-2026-11-15.json` ve `asya-en-analiz.cjs` dosyalarında; çıktı `asya-en-analiz-cikti.txt`.

**Tanımlar:** "Adanmış" = yüklemelerinin ≥ %40'ı bu nişte olan kanal. "Medyan" = son 10 uzun videonun medyanı.

| Sistem | İngilizce talep | İngilizce rakip | Karar |
|---|---|---|---|
| **Yükseklik verisi / "denizi boşalt" coğrafya** | Yüksek: 130 niş video, 38'i ≥ 100 B, 17'si ≥ 1 M. "Akdeniz'i boşaltsak" (RealLifeLore) 6,9 M; What If 3,5 M | Adanmış kanal yok, yalnız iki yeni giren var. **Drained Atlas** 21 günlük, "Beş Büyük Göl'ü boşalttık" 82 B. **Contour Atlas** 50 günlük, "Chesapeake'i boşalttık" 200 B. | **1. sıra — git.** Talep büyük kanallarda tek tek videolar olarak var, ama adanmış seri kanal yok. Yarış bu ay başladı; hız önemli. |
| **Emekli hayat mangası** | Yüksek: 148 niş video, 64'ü ≥ 100 B. Alanın çoğu kameraya konuşan finans danışmanları. | **Manga formatı İngilizcede KANITLI:** News65 (老後) 174 B abone, medyan **93 B**, "[Manga] Is working until 65 truly happiness?" başlıklı. Japon kanalın İngilizce kolu gibi; manga tarzı tek oyuncu o. Yüzsüz "yaşlı bilgeliği" listeleri zayıf (medyan 1–2 B). | **2. sıra.** Format İngilizcede tutuyor, rakip 1. Tutunma riski hâlâ geçerli. |
| **Karar sonucu ("X yıl sonra")** | Orta–yüksek, ama kanıt büyük medyada: CNBC Make It "İtalya'da 13 bin dolara ev aldım" 4,0 M | Adanmış yüzsüz kanal yok. Rhea The Filipina (110 günlük): "65 yaş üstü bir adam en ucuz evi alınca" 60 B | **3. sıra — boş, talepli.** Formatın İngilizce karşılığı yok; deneme gerekir. |
| **Yaşam istatistiği** | Orta: 69 niş video, 12'si ≥ 100 B, en iyisi 981 B (Humphrey Yang, "yaşa göre servet") | Adanmış yüzsüz kanal yok. Talep finans kişilerine bağlı. | **4. sıra — boş ama talep dar.** Emekli/karar kanalının içinde konu türü olarak kullanılabilir. |
| **Şirket ölünce markalar** | Orta: en iyi ~870 B (WSJ, "Forever 21") | **Kopya dalgası:** son 1–2 ayda 4 kanal açılmış. Boardroom Afterlives 23 günlük, "What Happened to Sanyo After Panasonic Bought It?" (Japon kanalın birebir kopyası). Ayrıca Forgotten Vanity, American Shoe Archive, Forgotten Royal Brands; medyanlar ~1 B. Storie di Brand 184 B medyanla oturmuş. | **Düşür.** Seri üretim kanal çiftliği alanı; bizim YPP "tekrar eden içerik" reddi düşünülünce riskli. |
| **3D simülasyon** | Çok yüksek (Primer 25 M, Dr. Plants 101 M) | Devler var. Son bir yılda açılan kanallar tutmamış (Evolution Simulated medyan 1 B). | **Düşür.** Çıta çok yüksek, yeni girene yer açmıyor. |
| **Çöken turistik yerler** | Yüksek | Dolu, çoğu kendi çekimi (Bright Sun Films, Exploring With Josh, Chris Attrell, RangerRickTV) | **Düşür.** |

**Ders:** Japon formatlarını İngilizceye taşıyan başkaları da var: Drained Atlas, Boardroom Afterlives, News65. Asya radarının İngilizceden 1–2 ay önde olduğu doğrulanıyor. Ama aynı fikri başkaları da görüyor, yani hız belirleyici.

## Sıradaki adım (eski)
T1'deki 6 sistemin İngilizce rekabeti **tahmin**, ölçülmedi. Her sistem için `nis-tara.ts` ile İngilizce arama yapılmalı: rakip kanal sayısı, yaşları, medyanları. Sonra İngilizce kanal adayı seçilir. Öncelik sırası (benim önerim):
1. **Yükseklik verisi coğrafya:** kodla render, kalıcı konu, Asya kanıtı 130 B
2. **3D simülasyon:** rakip az, hattımıza en uygun format
3. **Yaşam istatistiği**
4. **Emekli mangası:** en yüksek medyan, ama tutunma riski var

Not: Bu turdan sonra radar 23 yeni Asya kanalı daha buldu; onlar henüz sınıflanmadı.
