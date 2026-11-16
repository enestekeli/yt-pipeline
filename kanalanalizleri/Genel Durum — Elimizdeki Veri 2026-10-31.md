# Genel Durum: Elimizdeki Veri (31 Eki 2026)

Soru (kullanıcı): "Ne var elimizde? Genel elimizdeki datayı tara bakalım."

## Kısa cevap
1. **Elimizde büyük bir veri var:** 12.469 kanalın açılış tarihi, 3.323 kanalın son 30 videosu (73.280 video), 306 genç kanalın Social Blade günlük geçmişi, ~2.100 yorum ve 13 rapor.
2. **Genel tablo sert:** 2–12 aylık 2.060 genç kanalın yalnız **%18**'i son 30 videoda 50 B medyanı tutuyor. **%39**'u 5 B'nin altında. Bu oran, bu kanallar zaten aramada öne çıkmış olanlar olduğu hâlde böyle.
3. **Kendi kanallarımız bu tablonun alt yarısında.** Beneath the Verse 73 günde 6,87 B abone ama son 30 video medyanı **6 B**. Bajo el Versículo 33 günde 207 abone, medyan birkaç yüz. "20 B'lik iş istemiyorum" çizgisinin ikisi de altında.
4. **Format sıralaması:** temiz formatlar içinde 50 B tutma oranı en yüksek olanlar "What If" (%32), tarih öncesi (%24) ve ünlü biyografisi (%21). Bizim araştırdığımız gündelik hayat (%5), "Real Reason" (%9) ve savaş/askerî (%8) en dipte.
5. **Verinin gösterdiği en net boşluk: doğa/bilim senaryoları + gerçek harita/simülasyon.** What If talebi en hızlı PK'yı veriyor (1.000 abone medyan 10. gün). Harita/simülasyon görseli senin ölçütüne uyuyor, yapay zekâ videosu gerektirmiyor. Bu kalıpta tüm havuzda yalnız 8 kanal var. Oturmuş modeli de var: **Astrovía (ES), 9 ayda 80,7 B abone, son 30 video medyanı 176 B**, görseli gerçek NOAA/NASA veri haritaları.
6. **Takvim:** 1 Şubat 2027'de yeni başvuru şartı 8.000 saate çıkıyor. Bajo el Versículo ve açılacak yeni kanal için kabulün bu tarihten önce alınması gerekiyor.

## 1. Elimizde ne var
| Veri | Miktar | Nerede |
|---|---|---|
| Rapor | 13 + bu rapor | `kanalanalizleri/` |
| CSV (kanal ve video listeleri) | 6 dosya, 3.179 satır | `kanalanalizleri/` |
| Kanal hakkında sayfası (açılış tarihi, abone, toplam izlenme) | 12.469 kanal | oturum çalışma klasörü (`about_all.json`) |
| Son 30 video listesi | 3.323 kanal, 73.280 video | `last30_all.json` |
| Social Blade günlük geçmişi (son 14 gün) | 306 genç kanal | `sb1–sb4.txt` |
| Katıl düğmesi, ortak yayın, "Made with AI" beyanı | 306 genç kanal | `ext_cache.json` |
| Yorum | ~2.100 (şehir tarihi 959, gündelik hayat 587, önceki taramalar 548) | `cm2–cm4.json` |
| Görsel ölçümü (0,5 sn kare farkı) | ~40 kanal | raporların içinde |
| Arama | ~2.500 YouTube araması, 18 dil | — |

**Uyarı:** Çalışma klasöründeki ham veri bu oturuma bağlı geçici bir klasörde. Kalıcı olması isteniyorsa `kanalanalizleri/veri/` altına kopyalanmalı (ayrı iş).

## 2. Kendi kanallarımız bu tabloda nerede
| Kanal | Yaş | Abone | Toplam izlenme | Son 30 video medyanı | Son 2–10 günün medyanı | En iyi video |
|---|---|---|---|---|---|---|
| Beneath the Verse (EN) | 73 gün | 6,87 B | 693 B | **6 B** | 8 B | 88 B ("God Never Said RAINBOW") |
| Bajo el Versículo (ES) | 33 gün | 207 | 47 B | **<1 B** | <1 B | 16 B ("¿Por Qué Dios le Dijo a Moisés…") |

- 2–12 aylık 2.060 genç kanalın medyanı 8 B. Beneath the Verse bu ortalamanın biraz altında.
- "Din" formatında genç kanalların yalnız %12'si 50 B'yi tutuyor; %38'i 5 B'nin altında.
- İspanyolca genç kanallar genel olarak zayıf: %13'ü 50 B, medyan 5 B.
- Beneath the Verse 1.000 abone ve 4.000 saat şartını çoktan geçmiş görünüyor (693 B izlenme, 25–40 dk videolar). YPP durumu Studio'dan doğrulanmalı.
- Bajo el Versículo'nun 1 Şubat 2027'den önce kabul alması için ~800 abone daha gerekiyor.

## 3. 3.005 genç kanal: hangi format oturuyor?
- **Kapsam:** ≤365 günlük, en az 3 videosu olan 3.005 kanal. Bizim 7 dilimizde (EN, ES, PT, DE, FR, IT, TR) 2.795 kanal. Format, son 30 videonun başlıklarından sınıflandı.
- **"Oturdu" ölçüsü:** 2–12 aylık kanalın son 30 video medyanı. Yeni açılanları haksız yere düşük göstermemek için ilk 60 gün dışarıda.
- **1.000 abone günü:** yalnız ≤30 günlük kanallarda, Social Blade'den.

| Format | Genç kanal | Son 90 günde açılan | 2–12 aylık | Medyanı ≥50 B | Medyanı ≥20 B | Medyanı <5 B | 2–12 aylık medyan | ≤30 günlük / 1.000 abone geçen | 1.000 abone günü (medyan) |
|---|---|---|---|---|---|---|---|---|---|
| nostalji/eskiden | 11 | 3 | 9 | %44 | %56 | %44 | 27 B | 0 / 0 | – |
| oyun/film/fandom/müzik | 175 | 39 | 150 | %39 | %51 | %27 | 22 B | 9 / 5 | 13 |
| What If / hayal | 63 | 45 | 19 | %32 | %53 | %32 | 22 B | 37 / 24 | 10 |
| gizem/suç/korku | 106 | 28 | 89 | %25 | %44 | %33 | 15 B | 7 / 5 | 16 |
| tarih öncesi/evrim | 52 | 7 | 49 | %24 | %37 | %41 | 13 B | 0 / 0 | – |
| haber/politika | 19 | 12 | 9 | %22 | %33 | %22 | 15 B | 5 / 4 | 10 |
| ünlü/biyografi | 31 | 15 | 24 | %21 | %38 | %29 | 12 B | 3 / 3 | 15 |
| hayatın/olsaydın (POV) | 25 | 19 | 10 | %20 | %40 | %40 | 12 B | 9 / 7 | 13 |
| otomobil | 51 | 22 | 37 | %19 | %27 | %49 | 5 B | 8 / 6 | 13 |
| hikâye/drama (AI kurgu) | 114 | 35 | 91 | %16 | %35 | %37 | 10 B | 8 / 6 | 16 |
| tarih anlatı/belgesel | 368 | 132 | 286 | %16 | %30 | %41 | 7 B | 21 / 11 | 16 |
| doğa/hayvan | 76 | 25 | 57 | %16 | %33 | %37 | 12 B | 7 / 6 | 14 |
| mühendislik/teknoloji | 129 | 45 | 106 | %15 | %28 | %50 | 4 B | 12 / 9 | 16 |
| para/iş/marka | 105 | 41 | 77 | %14 | %29 | %48 | 6 B | 13 / 8 | 13 |
| coğrafya/harita/ülke | 149 | 42 | 121 | %14 | %27 | %35 | 8 B | 15 / 9 | 15 |
| felaket/dünya sonu | 42 | 18 | 29 | %14 | %45 | %28 | 12 B | 6 / 6 | 8 |
| uyku | 54 | 20 | 39 | %13 | %18 | %59 | 1 B | 5 / 1 | 20 |
| din | 58 | 24 | 42 | %12 | %21 | %38 | 6 B | 5 / 3 | 15 |
| sağlık/yaşlı | 12 | 7 | 9 | %11 | %33 | %11 | 7 B | 1 / 1 | 26 |
| neden/açıklama (Every X) | 159 | 51 | 122 | %11 | %27 | %35 | 8 B | 10 / 5 | 12 |
| real reason/ekonomik tarih | 68 | 41 | 43 | %9 | %14 | %79 | 0 B | 12 / 2 | 15 |
| uzay/bilim | 88 | 27 | 69 | %9 | %33 | %28 | 9 B | 8 / 7 | 18 |
| savaş/askerî | 136 | 82 | 71 | %8 | %21 | %51 | 4 B | 36 / 14 | 12 |
| psikoloji/kişisel | 75 | 41 | 42 | %5 | %12 | %64 | 1 B | 19 / 8 | 21 |
| gündelik hayat tarihi | 34 | 19 | 22 | %5 | %18 | %59 | 4 B | 6 / 0 | – |

**Okuma:**
- **Oyun/film/fandom, gizem/suç/korku, haber:** yüksek görünüyor ama bizim için kapalı (temiz değil ya da telif riski).
- **What If:** 2–12 aylık 19 kanalın %32'si 50 B medyan tutuyor; ≤30 günlük 37 kanalın 24'ü 1.000 aboneyi geçmiş (medyan 10. gün). Ama 63 kanalın 45'i son 90 günde açılmış. Dalga şu an yükseliyor.
- **Tarih öncesi:** %24 tutuyor ama %41 batıyor. Kazananların çoğu yapay zekâ videosu (önceki ölçümler).
- **Felaket:** 50 B oranı düşük (%14) ama 20 B üstü %45 ve 1.000 aboneye en hızlı ulaşan format (medyan 8. gün).
- **Tarih anlatı/belgesel:** en kalabalık format (368 kanal, 132'si son 90 günde). %16 tutuyor.
- **Dipte:** gündelik hayat tarihi %5, psikoloji %5, savaş/askerî %8, Real Reason %9. Üçü de son 90 günde patlayan kopya dalgaları (savaşta 82, Real Reason'da 41 yeni kanal).

**Dile göre (2–12 aylık):**
| Dil | Kanal | Medyanı ≥50 B | Medyanı ≥20 B | Medyan |
|---|---|---|---|---|
| EN | 1.667 | %19 | %34 | 9 B |
| TR | 67 | %21 | %34 | 11 B |
| FR | 28 | %18 | %32 | 7 B |
| PT | 93 | %13 | %34 | 8 B |
| ES | 134 | %13 | %27 | 5 B |
| DE | 59 | **%5** | %8 | 2 B |
| IT | 12 | %17 | %17 | 4 B |

- **Almanca genç kanalların çoğu tutmuyor** (medyan 2 B). DE şehir tarihi önerisi için ciddi bir uyarı.
- TR oranı iyi ama RPM düşük ve TR'de tutan kalıp ("Eğer … olsaydın") yapay zekâ videosu.

## 4. Araştırılan nişlerin son durumu
| Niş | Rapor | Karar | Anahtar sayı | Neden |
|---|---|---|---|---|
| İslami (EN/ES/DE) | İslami Kanal Pazar Araştırması | Şimdilik dursun (kullanıcı) | EN'de Towards Eternity medyan 2 M | Tek dev baskın, RPM 1–3 $ |
| Almanca İncil (Hinter dem Vers) | Almanca Pazar Araştırması | İptal (kullanıcı) | — | — |
| "X evreninde bir gün" | Evrende Bir Gün | Kanıtsız; "her rütbede hayatın" (POV) kalıbı tutuyor | POV %20 tutuyor | TR'de yapay zekâ çizgi film; bizim görsel kimlik uymuyor |
| Felaket tarihi | Felaket Tarihi Pazar Araştırması | Açık | EN medyan 252 B; genç kanallarda %14 / %45 | Rakip yapay zekâ video klipleri kullanıyor; harita/simülasyonla çözülebilir |
| Tarih öncesi | Yeni Kanal Taraması | Düştü (EN) | %24 tutuyor, %41 batıyor | Kazananlar yapay zekâ videosu |
| DE şehir tarihi | Almanca Şehir Tarihi | Seri, kanal değil | 31 boş şehir | Havuz 2 ayda biter; DE genç kanallar %5 tutuyor |
| EN ekonomik coğrafya / harita | Derin İnceleme | Açık | Coğrafya formatı %14 | Harita aracı (T2) gerekir |
| Antik metin / antik gündelik hayat | Rakip Taraması (24 Eki) | Antik metin mevcut kanallara kaldı | — | Gerçek eser fotoğrafı ister |
| Gündelik hayat tarihi | Gündelik Hayat Tarihi | Dursun (kullanıcı) | %5 tutuyor (tam havuz), 124 kanalın %19'u 20 B | Kalabalık; tek vuruşla sönüyor |
| "Real Reason X Never Y" | Aday Kanallar Takibi | Kapandı (kullanıcı) | %9 tutuyor, %79 batıyor | Tek kaynak + 7 dilde dublaj; 41 kopya |
| Hızlı PK | Hızlı PK Taraması | Bilgi | En hızlı kabul 12. gün | 1.000 abone medyan 14–15. gün |
| Kodla animasyon | Kodla Animasyon Araştırması | Araç yolu | 0 kredi, günde 1–2 video | 2D/çöp adam için T3 |

## 5. Verinin işaret ettiği boşluk: "What If + harita/simülasyon"
Üç ayrı araştırma aynı noktada kesişiyor: What If'in hızı, felaket nişinin talebi ve harita/uydu aracının (T2) temiz görseli.

| Kanal | Yaş | Video | En iyi video | Medyan |
|---|---|---|---|---|
| [Astrovía](https://www.youtube.com/channel/UCQVKHQydcoIVN6Xfx3-72MQ/videos) (ES) | 269 g | 54 | El Niño 1,7 M; plastik yiyen canlılar 1,6 M; Apophis haritası 79 B | **176 B** — 80,7 B abone |
| [El Mapa Animado](https://www.youtube.com/channel/UCZ2L-yJ3s1BJYBgCMWqJ-Ug/videos) (ES) | 29 g | 27 | "¿Qué países le tienen miedo a México?" 134 B (harita animasyonu) | **54 B** |
| [ATLASETA](https://www.youtube.com/channel/UCL6TPqLYVvkunl1ogbqPEwA/videos) (EN) | 66 g | 72 | Alaska 402 B; "What If All 8 Billion People Moved to Texas?" 31 B | 23 B |
| [Tracer Project](https://www.youtube.com/channel/UC0Lr__HsSMj0_h0jNqKvKBA/videos) (EN) | 26 g | 30 | **5,2 M** "What If Asteroid Apophis Hit Earth? Scientists Mapped Where It Lands" | **0,7 B** — tek vuruş; Katıl düğmesi var |
| [Hindcast](https://www.youtube.com/watch?v=y99SjQLmxmI) (EN) | 10 g | 2 | **1,3 M** "What If Russia Used a Nuke… We Mapped Every Strike" | 2 video; 1.000 abone 4. günde |

- **Asıl model Astrovía:** İspanyolca, 9 aylık, son 30 video medyanı 176 B. Konular iklim, doğa olayları ve bilim senaryoları ("El Niño'dan sonra gelen", "iklimi düzenleyen akıntı yavaşlıyor"). Görsel ölçüldü: gerçek NOAA/NASA veri haritaları ve yavaş yakınlaşma (kare farkı 4–10). Yapay zekâ videosu yok, kamu malı bilimsel görüntü.
- **Tracer Project uyarısı:** 5,2 M'lik tek vuruştan sonra son videoları 0–7 B. Tek vuruşla PK açılır ama kanal oturmaz.
- **Neden boşluk:** What If kanallarının neredeyse hepsi karakter animasyonu yapıyor; harita/simülasyonla yapan 8 kanal var.
- **Neden bizim ölçütümüze uyuyor:**
  - Görsel (b) sınıfı: harita, uydu, simülasyon render'ı. Yapay zekâ videosu yok. Hindcast'te kare farkı 0–4 ölçüldü.
  - Evergreen ve geniş havuz: senaryo × yer çarpımı (asteroit, süpervolkan, tsunami, şebeke çökmesi, deniz seviyesi, salgın, "8 milyar insan X'e taşınsa") × ülke/şehir. Yüzlerce konu.
  - Hızlı PK: What If formatında 1.000 abone medyan 10. gün; felaket formatında 8. gün.
- **Riskler:**
  - Savaş/nükleer senaryolar reklam uygunluğunu düşürür ve hassas. Doğa ve bilim senaryoları tercih edilmeli.
  - Rakipler birbirini hızla kopyalıyor (Apophis konusunu iki kanal yapmış).
  - Harita/simülasyon aracı (T2) henüz yok; mevcut hat sabit görselle çalışıyor.
  - Bu boşluk mevcut veride anahtar kelimeyle bulundu; kalıba özel bir tarama yapılmadı.

## 6. Öneri ve sıradaki adım
1. **Mevcut kanallar önce:** Beneath the Verse'ün YPP durumu Studio'dan doğrulanmalı. Bajo el Versículo için 1 Şubat 2027 takvimi konuşulmalı.
2. **Yeni kanal için en güçlü aday:** doğa/bilim senaryoları + gerçek harita/simülasyon (Astrovía modeli). Felaket, What If ve harita/uydu araştırmalarını birleştiriyor; görsel ölçütüne uyuyor. Dil seçimi açık: model İspanyolca ve oturmuş; EN'de Tracer Project ve Hindcast talebi gösteriyor ama oturmuş bir EN örneği yok.
3. **Açmadan önce:**
   - Bu kalıba özel tarama: EN, ES, PT'de kaç kanal, hangi senaryolar tutmuş, çakışma.
   - T2 harita/simülasyon aracının bir deneme sahnesi.
4. **Bırakılacaklar:** gündelik hayat, Real Reason, savaş/askerî, psikoloji (kopya dalgaları, %5–9 tutma), DE genel (genç kanallar %5).

## Sınırlar
- **Seçilim yanlılığı:** Havuz, aramada öne çıkan kanallardan oluşuyor. Gerçek tutma oranları bu tablodakinden daha düşük.
- **Sınıflandırma başlıklardan:** Kanallar karışık format kullanabilir. 595 kanal tek bir formata oturmadı ("diğer/karışık", tabloda yok).
- **Görsel ölçümü örneklem:** Format başına 1–4 kanal ölçüldü; formatın tamamı için genelleme değil.
- **Dil başlıktan tahmin edildi:** Çok dilli başlık kullanan kanallar İngilizce görünüyor. Astrovía İspanyolca olduğu hâlde EN sayıldı. Dil tablosundaki EN payı şişkin, ES/PT payı eksik.
