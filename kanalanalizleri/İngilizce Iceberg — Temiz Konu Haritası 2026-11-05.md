# İngilizce Iceberg — Temiz Konu Haritası (5 Kas 2026)

Soru (kullanıcı): "İngilizcede yapılacak konu yok diyorsun o zaman" → İngilizce temiz iceberg konularından hangileri dolu, hangileri boş?

## Yöntem
- 73 temiz konu (okyanus, uzay, hayvanlar, coğrafya, antik tarih, doğa olayları, beden/zihin…). Suç, okült, komplo konuları listeye alınmadı.
- Her konu için iki arama yapıldı: "X iceberg" (3 sayfa) ve "X iceberg explained" (2 sayfa). Dil hl=en, ülke US.
- Başlığında hem "iceberg" hem konu kelimesi geçen, 5 dakikadan uzun videolar sayıldı.
- Dil, videonun özgün başlığından (oEmbed) belirlendi. İspanyolca/Portekizce dublajlar ayrıldı.
- Talep ölçüsü: "X mysteries" aramasında 8 dakikadan uzun en iyi video, format fark etmeksizin.
- 50 B üstü video çıkaran 96 kanalın açılış tarihi çekildi.
- Sonuç: 413 benzersiz İngilizce iceberg videosu; 171'i 100 B üstü.
- Ham veri `veri/` klasöründe: `iceberg-en-konu-haritasi-2026-11-05.csv`, `iceberg-en-videolar-2026-11-05.json`, `iceberg-en-kanallar-2026-11-05.json`; betikler `ice.py`, `an.py`.

## 1. Kısa cevap
1. **Konu var, ama "boş konu" yeni kanala kapı açmıyor.**
   - 24 konu **dolu**, 21 konuda **az video var ama talep kanıtlı**, 27 konu **boş**.
   - Az videolu konuların en iyi videolarının çoğu son 12 ayda çıkmış ve büyük kanallara ait (Psychopoly, The Pharaoh Nerd, Abyssal Detective). Yani bu konular boş değil; kanalı büyük olan oraya yeni girmiş.
   - Boş konuların çoğu, büyük şemsiye icebergler içinde bir katman olarak zaten işleniyor. Mariana Çukuru okyanus iceberginin, Atlantis ve kayıp şehirler antik gizemler iceberginin içinde. Bu konulara ayrı iceberg açılmaması, darlığın kalıba uymadığını da gösterebilir. Talepleri kanıtlı değil.
2. **Son 12 ayda vuruşu eski kanallar alıyor.**
   - Temiz konulu, 100 B üstü 56 İngilizce iceberg videosu var. Açılış tarihi bilinenlerin 49'u 3 yaşından büyük kanallardan.
   - Psychopoly tek başına 13 video, Abyssal Detective 8, quack doc 5. İlk üç kanal vuruşların %46'sını almış.
3. **Genç kanallar (≤1 yaş) 4 vuruş almış; dördü de konuyu ürkütücü çerçeveyle anlatıyor.**

   | Kanal | Yaş | Abone | Vuruş |
   |---|---|---|---|
   | [Corium](https://www.youtube.com/channel/UCIn7lcfEPFIyFokoIBqrCfg/videos) | 56 g | 3,1 B | "Iceberg of the Ocean Horrors" 234 B |
   | [Savsus](https://www.youtube.com/channel/UCoOUinHJiKfpg8DY16IVl1w/videos) | 324 g | 7,8 B | "The Most Disturbing Fast Food Incidents Iceberg" 237 B |
   | Ciphora | 83 g | 2,3 B | "Iceberg of Abandoned Places" 152 B |
   | rook | 248 g | 9,3 B | "The Most Terrifying Antarctica Iceberg (Disappearances…)" 126 B |
   | Dreadum | 263 g | 593 | "The ULTIMATE North Sentinel Island Iceberg: FORBIDDEN Tribe" 94 B |

   - Genç kanallarda tamamen temiz çerçeveli 100 B üstü video yok.
   - Konu temiz (okyanus, Antarktika, terk edilmiş yer), ama başlık ve anlatım "horrors / terrifying / disturbing" kalıbında.
4. **Kazanan videolar çok uzun.** Son 12 ayın 100 B üstü videolarında süre medyanı **54 dakika**. Çoğu 40–90 dakika, birkaçı 2–5 saat. Bizim hattın uzunluğu 20–36 dakika.

## 2. Dolu konular (24)
Ölçüt: en az 2 video 500 B'yi ya da en az 4 video 100 B'yi geçmiş.

| Konu | EN video (son 12 ay) | 100 B üstü | En iyi video |
|---|---|---|---|
| arkeoloji | 10 (2) | 9 | TREY the Explainer, 10,3 M (4 yıl) |
| evren | 7 (2) | 5 | Quabl, 6,8 M (5 yıl) |
| Titanic | 9 (2) | 4 | JoBlo (film klibi), 3,8 M |
| bitkiler | 12 (2) | 6 | ShaiiValley, 3 M (5 yıl) |
| North Sentinel / adalar | 5 (5) | 3 | The Pharaoh Nerd, 2,7 M (9 ay) |
| tuhaf yerler | 9 (3) | 7 | The Pharaoh Nerd, 2,6 M |
| 2. Dünya Savaşı | 16 (8) | 5 | tanman5123, 2,5 M; Connor's Curiosities 1 M (son 12 ay) |
| antik uygarlıklar | 17 (5) | 17 | Historical-ish, 2,5 M; NORTH 02 1,4 M (son 12 ay) |
| insan bedeni | 11 (7) | 8 | poi, 2,4 M; NORTH 02 2 M (son 12 ay) |
| okyanus | 16 (4) | 14 | Snook, 2,3 M; Zoanfly 806 B (son 12 ay) |
| tuhaf hayvanlar | 12 (9) | 5 | Psychopoly, 2,1 M (10 ay) |
| mağaralar | 8 (5) | 4 | Scary Interesting, 1,6 M |
| fobiler | 9 (2) | 2 | netcore, 1,5 M |
| uzay | 15 (3) | 10 | Snook, 1,5 M |
| antik Roma | 13 (1) | 5 | Idiot Talks History, 1,4 M |
| batıklar | 4 (0) | 2 | BRIGHT SIDE, 1,4 M |
| terk edilmiş yerler | 11 (6) | 5 | Abyssal Detective, 1,1 M (7 ay) |
| uyku ve rüyalar | 18 (4) | 4 | Snook, 931 B |
| hava olayları | 9 (3) | 5 | Psychopoly, 899 B (7 ay) |
| Japonya | 16 (8) | 6 | Noxly (suç), 561 B |
| dinozorlar | 9 (2) | 5 | Psychopoly, 560 B |
| Arktik | 10 (4) | 4 | Zoanfly, 414 B |
| yiyecek | 12 (4) | 4 | AmusingLuis, 409 B |

## 3. Talebi kanıtlı, videosu az konular (21)
En az bir video 100 B'yi geçmiş, ama dolu sayılacak kadar değil.

| Konu | EN video | 100 B üstü | En iyi video | Kimde |
|---|---|---|---|---|
| kuşlar | 11 | 3 | 1 M (5 yıl) | ShaiiValley; son 12 ayda Psychopoly 248 B |
| doğa olayları | 6 | 2 | 933 B (1 yıl) | Swegle Studios; Fortune 272 B |
| Dünya | 7 | 2 | 611 B | Abyssal Detective |
| antik Mısır | 5 | 2 | 592 B (4 yıl) | The Pharaoh Nerd |
| milli parklar | 5 | 1 | 536 B | Psychopoly (karanlık: kayıplar) |
| sesler | 11 | 3 | 461 B (5 yıl) | That Dane |
| köpekbalıkları | 5 | 2 | 385 B (3 ay) | Lobo Ortriak |
| tarih gizemleri | 4 | 2 | 370 B (1 ay, 289 dk) | Zoanfly |
| yok olan hayvanlar | 8 | 3 | 345 B (6 ay) | Psychopoly |
| Antarktika | 5 | 3 | 126 B (1 ay) | rook (karanlık çerçeve). Not: listedeki 319 B'lik Vault of Discovery videosu gerçek buz kütlesi haberi, format videosu değil. |
| beyin | 6 | 1 | 283 B | Abyssal Detective |
| derin deniz canlıları | 1 | 1 | 279 B (1 ay) | Psychopoly |
| ortaçağ | 3 | 2 | 233 B (1 ay) | Psychopoly |
| dağlar | 4 | 2 | 229 B (4 ay) | Abyssal Detective |
| Soğuk Savaş | 7 | 2 | 212 B | tanman5123 |
| Çernobil | 5 | 1 | 206 B | That Chernobyl Guy |
| Stonehenge / megalitler | 2 | 1 | 186 B | The Pharaoh Nerd |
| icatlar | 1 | 1 | 121 B (10 gün) | Fortune |
| ormanlar, Avustralya, diller | — | — | — | Arama gürültüsü: "The Forest" oyunu, gezi videoları ve iceberg modeli videoları karışıyor. Sayılmadı. |

Bu konulardaki en iyi videoların yarısından fazlası son 6 ayda çıkmış ve Psychopoly, Abyssal Detective, The Pharaoh Nerd ile Zoanfly'a ait. Büyük kanallar bu konulara şu anda giriyor.

## 4. Boş konular (27)
İngilizce iceberg videosu ya hiç yok ya da hepsi 100 B'nin altında. Konunun genel talebi var ("X mysteries" aramasında en iyi video ≥1 M).

- **Hiç iceberg videosu yok:** kayıp şehirler, Atlantis, Paskalya Adası, böcekler, Mariana Çukuru, antik teknoloji, Mars, hayalet kasabalar, Ay, kayıp hazineler, Pompeii.
- **Var ama küçük kalmış:** Afrika (99 B), nehir/göl (97 B), çöl (49 B), Everest (46 B, bruma, karanlık), volkanlar (5 B), Vikingler (5 B), Güneş Sistemi (3 B), coğrafya (2 B), derin deniz (2 B), Sibirya (1 B), Maya/Aztek/İnka (1 B), Bermuda Şeytan Üçgeni (1 B), kara delikler (1 B), hayalet gemiler (Dr Cold, 0), Amazon (0), mantarlar (0).
- **Okuma:**
  - Bu konuların çoğu şemsiye iceberglerin içinde katman olarak geçiyor: Mariana Çukuru okyanusta, Atlantis ve kayıp şehirler antik gizemlerde, Mars ve Ay uzay iceberginde.
  - Videosu olup küçük kalan konularda bunu yapan kanallar da yeni ve küçük (Iceberg Explained, Dr Cold, FAR SIGNAL, bruma). Bu yüzden "konu boş" ile "kalıp bu konuda tutmuyor" ayırt edilemiyor.
  - "X mysteries" talebi genel bir belgesel talebi. O talebin iceberg formatına geçeceği kanıtlı değil.

## 5. Sonuç
- **İngilizcede konu var; sorun konu değil, kanal.** Dolu ve kanıtlı konuları eski kanallar alıyor. Az videolu konulara da şu anda büyükler giriyor. Boş konuların talebi kanıtsız.
- **Genç kanallara açık tek kapı: temiz konu + ürkütücü çerçeve.** Corium, Ciphora ve rook 1–8 aylık kanallarla 126–234 B aldı. Konuları okyanus, terk edilmiş yer ve Antarktika; başlıkları "horrors / terrifying / disturbing".
  - Bizim kuralımızda suç, okült, korku ve komplo yok. Bu çerçeve o kurala ne kadar takılıyor? Karar kullanıcının.
  - Örneklem küçük: 4 kanal.
- **Süre şartı:** kazananlar 40–90 dakika. Bu hem senaryo emeği hem ses kredisi demek; video başı GenAIPro kredisi bugünkünün yaklaşık 2 katı olur.
- **İspanyolcayla kıyas:** İspanyolcada genç temiz kanalların yarısı tutuyor (4 kanalda 2). İngilizcede tamamen temiz çerçeveli genç kanalda 100 B üstü video yok.

## Sınırlar
- Arama sonuçlarına dayanıyor; aramada görünmeyen videolar sayılmadı.
- Başlıkta konu kelimesi aranıyor. Şemsiye icebergler birden çok konuda sayıldı; bazı başlıklar konuyu farklı kelimeyle anlatıyor ve kaçmış olabilir.
- Dil tespiti özgün başlıktan, kelime listesiyle yapıldı. Hata payı küçük ama var.
- Açılış tarihi yalnız 50 B üstü video çıkaran kanallar için çekildi. "Bilinmeyen" grubunda 100 B üstü video yok.
- Talep ölçüsü ("X mysteries" en iyi video) kaba bir ölçü.
