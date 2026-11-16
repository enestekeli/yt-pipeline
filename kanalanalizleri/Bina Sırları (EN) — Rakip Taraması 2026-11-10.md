# Bina Sırları — "Evlerde X neden kayboldu?" (EN) — Rakip Taraması (2026-11-10)

Çıkış noktası: radarda **建物の深層** ("Binaların Derinliği", JP, [kanal](https://www.youtube.com/channel/UCx0PzH2K_ocRT2By7aNNT_g)). Kullanıcı: "bunun aynısını İngilizce yapsak".

## 1. Model kanal

- Kuruluş 19 Eki 2026 (22 gün), 36 B abone, 14 günde 11 video, toplam ~5 M izlenme.
- En iyiler: "Why Did the Eaves Disappear from Old Houses?" 1,9 M · "Why do houses that are no longer inhabited fall into disrepair…" 915 B · "Why Did Rooftop Water Tanks Disappear?" 774 B · "Why Are Windows in Modern Homes Smaller…" 714 B · "Why Are Movie Theaters Located on the Top Floor of Shopping Malls?" 338 B.
- Süre 15–29 dk (medyan 20) — bizim hattın aralığı.
- **Görsel:** kodla/3D çizilmiş sade mimari diyagram (krem-turuncu ev modelleri, kat planı, üstüne sayı/etiket). AI video yok. "Yapay içerik" etiketi var (büyük ihtimalle AI ses).
- **Ses:** "İngilizce (US) | Japonca orijinal" — YouTube otomatik dublajı açık. Ama EN aramalarında (27 arama, 1.601 video) **hiç çıkmadı** → İngilizce izlenmesi aramadan gelmiyor, kitlesi Japon.
- Açıklama veriye dayalı ("tek eğimli çatıların %81'inde güneş paneli yok") → araştırma yoğun.

## 2. İngilizce rakipler (27 arama × 4 filtre, iki tur: 190 kanal açıldı, 66 niş kanalı)

- Oturmuş alanın çoğu **gerçek çekim ev dönüşümü / ev turu** (RUDAN BROTHERS, Architectural Digest, Living Big In A Tiny House, Kirsten Dirksen) — bizim format değil.
- **Mimari "neden" anlatımı** yapanlar yüzlü mimarlar: **Stewart Hicks** (708 B abone, medyan 360 B, ayda ~1 video; "Why These Rooms Disappeared From Our Homes" 822 B, "Why A-Frame Houses Don't Work" 1,5 M, "The Problem With Colorful Houses" 749 B), Daniel Titchener (medyan 342 B), Nick Lewis, Reynard Lowell ("10 Dream Home Features That FAIL" 1,8 M).
- **Yüzsüz, diyagramlı genç EN kanalı yok denecek kadar az:** American Secrets (99 g, medyan 6 B; "25 Forgotten Home Additions Americans Can't Legally…" 343 B), Why Is It Built Like That (63 g, ~0). İkisi de JP modelin görsel/araştırma kalitesinde değil.

## 3. Değerlendirme

**Lehte:** EN'de talep kanıtlı (Stewart Hicks'in "neden kayboldu" videoları 0,8–1,5 M), JP model yüzsüz diyagramla 22 günde 5 M yaptı, EN'de yüzsüz kaliteli rakip yok. Evergreen, havuz çok geniş (evin her parçası × "neden"): Amerikan/İngiliz evlerine özgü konular (bodrum, iki musluk, veranda, çatı katı, garaj, halı, sineklik, posta kutusu…) JP dublajıyla verilemez. Görsel kuralımıza tam uyar.

**Aleyhte / şart:** (1) **3D/diyagram araç zinciri** gerekir (sade ev modeli, kesit, kat planı, sayı etiketi) — Flow bunu tutarlı çizemez; Blender CLI veya Three.js/Remotion ile kod. (2) Mimar/inşaatçı kitle hatayı yakalar — yapı yönetmeliği ve tarih doğrulaması titiz olmalı. (3) Genç EN örneklemi küçük (3 kanal) — boşluk fırsat da olabilir, yüzsüz formata ilgisizlik de; JP modelin ve Stewart Hicks'in sayıları ilki lehine.

**Öneri:** bugüne kadar taranan nişlerin **en umutlusu**. Sıradaki iki adım: (a) Amerikan/İngiliz evi odaklı 30 konu + Stewart Hicks/Titchener ile çakışma kontrolü, (b) 3D diyagram aracının tek kare/tek sahnelik denemesi (Blender CLI ya da Three.js) — görsel bizim hatla üretilebiliyor mu.

## 4. Konu çakışma kontrolü (aynı gün) — §2'yi DÜZELTİYOR

30 Amerikan/İngiliz evi konusu, konu başına 1 arama × (alaka, bu yıl/izlenme) = 60 arama, 731 video (`veri/bina-konular.json`, `veri/bina-konular-2026-11-10.json`, analiz `veri/bina-konular-analiz.py`).

**Düzeltme:** genel arama turu kaçırmıştı — konu adıyla aranınca son bir yılda bu konuları işleyen **15+ yeni yüzsüz kanal** çıktı: Hidden America ("What REALLY Killed the American Brick House" 1,5 M), US Observer (908 B), Britain Blueprint (148 B), Vanished Britain (90 B), The US Files, The American Shift, America's Quiet Shift, The Hidden House, Broken Grid… Çoğu 0–5 B'de (kopya sürüsü). Yani EN alanı "boş" değil; tutanlar az ve kalite farkıyla.

| Durum | Konular |
|---|---|
| Boş + talep kanıtlı (son 1 yılda 0–2 açıklama videosu, eski en iyi ≥ 200 B) | 27 İngiliz evinde tuvalet ayrı oda (TED-Ed 6,3 M) · 19 duvar kâğıdı · 20 patlamış mısır tavan (230 B) · 4 banyoda halı (282 B) · 14 çekme ipli banyo düğmesi · 13 yeni evlerde şömine (372 B) |
| Boş, talep belirsiz (hiç açıklama yok) | 8 resmî salon · 21 conversation pit · 18 split-level · 16 tül perde |
| Dolu (son 1 yılda 4–25 açıklama videosu) | 1 bodrum (25) · 7 ahşap/tuğla (19) · 23 teraslı ev (12) · 26 kiler (12) · 28 tuvalet kabini (14) · 17 garaj · 22 tavan yüksekliği · 24 kaldırım · 25 hizmetçi merdiveni · 5 süt kapısı · 12 kettle · 2 iki musluk · 6 klima · 3 veranda · 10 çamaşır borusu · 11 çöp öğütücü |

**Revize öneri:** niş ilginç ama sürü var; ayrışma yolu JP modelin kalitesi (kodla 3D diyagram + veri). Belirleyici adım 3D araç denemesi; konu "boş + talep kanıtlı" satırından.

Veri: `veri/bina-sirlari-birlesik-2026-11-10.json`; analiz `python -I veri/nis-analiz.py veri/bina-sirlari-config.json veri/bina-sirlari-birlesik-2026-11-10.json ozet`.
