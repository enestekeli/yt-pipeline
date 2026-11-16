# Askeri Havacılık / Askeri Teknoloji — Rakip Taraması (2026-11-07)

Çıkış noktası: radarda INGENIUM (31 g, medyan ~100 B, ivme ×11; görsel: kodla hareketli grafik + 3D model render — `Belgesel Tarzı Adaylar — Görsel Ölçüm 2026-11-07.md`).

Kaynak: `nis-tara.ts`, iki tur. (1) 54 arama (EN 45, ES 3, DE 3, PT/FR/IT 1'er) × (alaka, bu yıl/izlenme), 180 kanal açıldı. (2) **Genç kanal turu:** aynı aramalar × (bu ay/izlenme, bu hafta/izlenme), ilk turda açılanlar atlandı, 120 kanal daha. Birleşik: 2.994 video, 300 kanal, **148 niş kanalı**. Veri: `veri/askeri-havacilik-birlesik-2026-11-07.json`; analiz `python -I veri/nis-analiz.py veri/askeri-havacilik-config.json veri/askeri-havacilik-birlesik-2026-11-07.json ozet`.

## 1. Kısa sonuç

- **Talep çok yüksek, alan devlerin elinde.** 118 eski kanalın 52'si ≥ 20 B, 44'ü ≥ 50 B.
- **Yeni gelen neredeyse hiç tutmuyor.** 30 genç kanalın (≤ 180 gün) yalnız 2'si ≥ 20 B ve bunlardan biri tek videoluk hesap (James Patterson, tek uçak kazası videosu 663 B). Gerçekten tutan **tek genç kanal INGENIUM**. 21 genç kanal < 5 B.
- **Kopya sürüsü burada da var:** "Every Type of [X] Explained", "How [X] Works (3D)", "[X] vs [Y]" kalıplarında 20+ genç kanal 0–10 B'de (Ballistory, SketchTory, Lona Explain In Paint, Weapons Explained, SkyDiscover, Exploded Works, Wonder No More, MechMind HQ, Glass Engine Lab, MISSION ENGINEERING…).
- **Pazar yalnız İngilizce** (148 niş kanalının 143'ü EN; ES/FR genç kanallar 0).

## 2. Oturmuş rakipler (medyana göre ilk 15)

| Kanal | Abone | Medyan | Son 30 gün | Süre | Not |
|---|---|---|---|---|---|
| Mustard | 2,4 M | 4,5 M | 1 | 13 dk | "What Happened To…" — kalite tavanı |
| Learn from the base | 574 B | 3,6 M | 0 | 10 dk | 3D "How does X work" |
| Sam Eckholm | 1,9 M | 2,1 M | 0 | 24 dk | Kendi uçuş çekimi |
| Sergio Hidalgo | 1,8 M | 1,7 M | 0 | 21 dk | Simülasyon/yeniden canlandırma |
| supersnailboy | 457 B | 1,0 M | 0 | 17 dk | Uçak kazası simülasyonu |
| Not What You Think | 3,5 M | 552 B | 3 | 16 dk | "Why…" |
| Armor Cast | 140 B | 504 B | 0 | 19 dk | Tank, "Why…" |
| Justin Taylor | 328 B | 476 B | 4 | 19 dk | Haber %42 |
| SYG DESIGNWORKS | 94 B | 418 B | 0 | 19 dk | 3D animasyon |
| Found And Explained | 889 B | 412 B | 3 | 17 dk | |
| Spookston | 686 B | 398 B | 15 | 19 dk | Tank (oyun kökenli) |
| USA Military Channel | 2,1 M | 370 B | 6 | 9 dk | Resmî görüntü derlemesi |
| Binkov's Battlegrounds | 939 B | 369 B | 5 | 16 dk | "X vs Y" senaryo, haber %41 |
| Megaprojects | 1,6 M | 346 B | 14 | 27 dk | |
| Sandboxx / Task & Purpose / Dark Skies | 0,5–2 M | 124–280 B | 5–7 | 17–28 dk | |

Haber ağırlıklı kanallar (başlıkların ≥ %50'si güncel savaş: Beyond Military, Daily Mail, The Sun, Wes O'Donnell, Max Afterburner) güçlü (10'dan 6'sı ≥ 20 B), ama evergreen değil ve genç örnekleri yok.

## 3. INGENIUM neden farklı (n = 1, dikkat)

- Görsel: kodla çizilmiş zaman çizelgesi/şema + uçağın 3D model render'ı, koyu zemin; ucuz Paint/AI kopyalarından belirgin kaliteli.
- Konu: güncel ama analitik ("China's New 6th Gen Fighter Doesn't Make Any Sense… Here's Why", "Why Russia Keeps Losing the Su-34") — haber payı %18; açıklama metni kaynaklı ve sayısal.
- Süre 15–19 dk, ayda 11 video.

## 4. Bizim hatla uyum

- **Lehte:** kodla grafik + 3D render bizim kuralımıza tam uyar (AI video yok, stok bile gerekmez); EN RPM'i yüksek tahmin edilir (savunma/teknoloji, ABD erkek kitlesi; ölçülmedi).
- **Aleyhte:** INGENIUM kalitesinde grafik ve **uçak/gemi 3D modelleri** gerekir — hattımızda yok (Remotion pilotu var, Blender CLI denenmedi; 3D modellerin lisansı ayrı iş). Sayısal doğruluk beklentisi çok yüksek (meraklı, uzman kitle yorumda hatayı yakalar). Konu güncel savaşa kayarsa siyaset riski.

## 5. Değerlendirme

Şirket tarihindeki tablonun daha sertidir: talep büyük ama **yeni gelenlerin ~%3'ü tutuyor** (30'da 1 gerçek kanal). Ucuz format (Paint, "every type", AI 3D) burada kesin batıyor; tutan tek genç kanal, oturmuş kanallara yakın kalitede kodla grafik üretiyor.

**Öneri: şimdilik girme.** Girilecekse koşul: INGENIUM düzeyinde kodla grafik + 3D araç zinciri önce kurulmalı (ayrı iş, birkaç gün) ve tek deneme videosuyla ölçülmeli. INGENIUM'u 30 gün izle: tutunursa "kaliteyle girilebilir" kanıtı güçlenir.
