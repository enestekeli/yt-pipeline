# Almanca Şehir Tarihi — Derin Araştırma (30 Eki 2026)

Soru: "Die ganze Geschichte [Stadt] in N Minuten" biçiminde bir Almanca kanal açarsak hangi şehirlerle başlamalıyız, rakip kim, model kanal nasıl çalışıyor, izleyici ne istiyor ve neden şikâyet ediyor? Bizim hatta ne eksik, riskler neler?

## Yöntem ve sınırlar
- **Şehir taraması:** 78 Almanca konuşulan şehir (DE büyük ve orta şehirler, AT, CH) için iki arama: "Geschichte [Stadt]" ve "[Stadt] Geschichte Doku". 5.656 sonuç. Başlığında şehir adı ve tarih kelimesi geçen 8 dk üstü videolar sayıldı.
- **Arama önerileri:** YouTube'un otomatik tamamlama önerileri, "[Stadt] geschichte" ve "geschichte [Stadt]" için.
- **Model kanal:** Geschichte. Lebt.'in 53 videosu, kapakları, açıklamaları ve etiketleri.
- **Yorumlar:** Model kanalın 16 videosundan 959 yorum okundu.
- **Görsel kaynağı:** Wikimedia Commons'ta 3 şehir için kamu malı görsel sayımı. API sonra kısıtladı.
- **Hukuk ve politika:** Nazi dönemi görselleri için YouTube kuralları ve § 86a StGB.
- **Sınırlar:**
  - İzlenmeler aramada görünen en iyi videolardır; tam pazar sayımı değildir.
  - RPM tahmindir.
  - Wikimedia sayıları anahtar kelime isabetidir; tam dosya sayımı değildir.

## Özet
1. **Talep çok güçlü ve kanıtlı.**
   - Kamu yayıncılarının şehir belgeselleri milyonlar alıyor:
     - NDR: Hamburg 1,9 M, Braunschweig 1,57 M, Bremen 1,14 M, Stralsund 863 B, Kiel 808 B.
     - SWR: Mannheim 2,6 M.
     - Terra X: Nürnberg 2,5 M.
     - MDR: Leipzig 886 B, Halle 617 B.
   - Arama önerilerinde Berlin, Hamburg ve Wien 14'er öneriyle en çok aranan şehirler. München, Köln, Leipzig, Dresden ve Frankfurt onları izliyor.
2. **Rekabet farklı bir biçimde.**
   - Kamu yayıncıları 45–90 dk'lık, gerçek çekimli, tek döneme odaklı TV belgeselleri yapıyor.
   - "Bir şehrin bütün tarihi 17–25 dakikada" biçimini düzenli yapan bağımsız kanal tek: Geschichte. Lebt. (son 30 medyanı 97 B).
   - Kopyacısı Geschichte Ewig zayıf (6 B).
   - 6 dilde aynı kalıbı yürüten çok dilli ağ Almancaya henüz girmedi.
3. **Model kanalın zayıf noktası belli: görseller.**
   - 959 yorumun %21'i yapay zekâ ya da görsel üzerine.
   - En sert eleştiri: "Stadtansichten sind reine Fantasieprodukte… nichts mit Stuttgart zu tun" (39 beğeni).
   - Ses eleştirisi yalnız %3, korkulandan az. Kanal açıklamada yapay zekâ sesini açıkça belirtiyor.
4. **Bizim ayrışma yolumuz gerçek eski görseller.**
   - Merian gravürü (1640'lar), eski harita ve 19. yüzyıl fotoğrafı.
   - Wikimedia'da Dresden için ~520 Merian isabeti, ~10 B eski harita ve ~3,6 B 19. yüzyıl fotoğrafı; Braunschweig için ~814 Merian isabeti var.
   - Yapay zekâ yalnız kaynağı olmayan olay sahnelerinde kullanılır. Tanınır yapı ve manzara asla yapay zekâyla çizilmez.
5. **İlk deneme: Braunschweig ve Dresden.**
   - Braunschweig: yorumlarda en çok istenen şehir (7 kez), NDR'de 1,57 M, ve Geschichte. Lebt. ile Geschichte Ewig yapmamış.
   - Dresden: aranma yüksek, ama mevcut en iyi tarih videosu 144 B. Model kanalın 9 dk'lık eski versiyonu 30 B'de kaldı.

---

## 1. Şehir talebi ve boşluk tablosu
"En iyi" = aramada görünen en çok izlenen şehir tarihi videosu. "Öneri" = YouTube otomatik tamamlama sayısı (iki sorgu toplamı).

### A sınıfı: yüksek talep, bağımsız rakip yok (öncelik)
| Şehir | En iyi video (kanal) | 50 B üstü video | Öneri | Not |
|---|---|---|---|---|
| **Braunschweig** | 1,57 M (NDR, bu yıl) | 4 | 10 | Yorumlarda 1 numaralı istek (7 kez) |
| **Mannheim** | 2,63 M (SWR, 6 yıl) | 7 | 8 | Son 2 yılda da 737 B (SWR) |
| **Magdeburg** | 982 B (12 yıl) | 5 | 8 | Son 2 yılda 320 B |
| **Kiel** | 808 B (NDR) | 4 | 9 | |
| **Stralsund** | 863 B (NDR) | 4 | 8 | Hanse ve Dünya Mirası |
| **Rostock** | 557 B (NDR) | **15** | 10 | En çok 50 B üstü video olan şehir |
| **Halle** | 617 B (MDR) | 6 | 6 | |
| **Erfurt** | 812 B (Extra History, EN) | 6 | 9 | Almanca son 2 yılda yalnız 51 B |
| **Wolfsburg** | 1,09 M (SWR) / 833 B (NDR) | 3 | 11 | VW şehri; 1938 kuruluş, hassas |
| **Kassel** | 600 B | 4 | 8 | |
| **Wuppertal** | 516 B | 3 | 10 | Schwebebahn |
| **Schwerin** | 527 B (NDR) | 5 | 6 | |
| **Flensburg** | 667 B (NDR) | 5 | 8 | |
| **Lübeck** | 351 B (NDR) | 5 | 4 | Hanse'nin kraliçesi, Merian gravürü zengin |
| **Freiburg** | 443 B | 3 | 9 | |
| **Dresden** | 144 B (son 2 yıl) | 4 | 13 | Çok aranıyor, iyi video yok |
| **Weimar** | 4,1 M (History Matters, 10 yıl) | 9 | 12 | Klasik dönem ve Bauhaus |
| **Würzburg** | 92 B (BR) | 1 | 10 | Yorumlarda istek |
| **Trier** | 163 B (Zeitspringer) | 2 | 7 | "Deutschlands älteste Stadt" |
| **Regensburg** | 138 B | 3 | 5 | Yorumlarda istek |
| **Bonn** | 175 B | 3 | 8 | Eski başkent |
| **Mainz, Heidelberg, Potsdam, Göttingen, Bamberg, Görlitz, Konstanz, Passau** | 60–220 B | 1–2 | 6–7 | Orta talep; seri dolgusu |

### Yapılmış (atla ya da sonra daha iyisini yap)
- **Geschichte. Lebt.:** Hamburg, Stuttgart, Hannover, Köln, Frankfurt, Berlin, Aachen, Bayern, Ruhrgebiet, Wien, Nürnberg, Preußen, Leipzig, München, Münster, Bern, Österreich, Schweiz, Hanse. Dresden'in de 9 dk'lık eski bir versiyonu var.
- **Geschichte Ewig:** Bremen, Düsseldorf, Duisburg, Essen, Dortmund, Gelsenkirchen, Sachsen, Köln, Aachen, Hannover.
- **İkinci versiyon fırsatları:** Model kanalın München videosu yalnız 17 B aldı; WELT'in München belgeseli 1,59 M. Bu, iyi bir ikinci versiyon için yer olduğunu gösteriyor. Bremen'in Geschichte Ewig versiyonu da zayıf (103 B), NDR'ınki 1,14 M.

### Düşük talep (şimdilik dışarıda)
Ingolstadt, Jena, Hamm, Oldenburg, Osnabrück, Saarbrücken, Linz, Graz, Koblenz, Passau: en iyi video 10–25 B.

**Öneri dokusu:** Birçok şehirde "früher / historisch / damals" önerileri var. Eski fotoğraf nostaljisi talebi demek; gerçek eski fotoğraf yolumuzu destekliyor. Futbol kulübü tarihi önerileri de var ("fc köln geschichte", "eintracht braunschweig geschichte"); bu ayrı bir yan kalıp, sonraya.

## 2. Model kanalın anatomisi (Geschichte. Lebt.)
| Öğe | Ne yapıyor |
|---|---|
| **Başlık** | "Die ganze Geschichte [Stadt-Genitiv] in N Minuten". Varyant: "Die Stadt der Könige – Die ganze Geschichte Aachens in 15 Minuten" (214 B) |
| **Süre** | Patlayanlar 17–24 dk. İlk dönemdeki 9–13 dk'lık videolar tutmadı (Dresden 9 dk 30 B) |
| **Kapak** | Yapay zekâyla çizilmiş kuşbakışı surlu eski şehir, sıcak ışık. Üstte büyük sarı kalın şehir adı, altta "kuruluş yılı → 2026" oku. Her videoda aynı şablon |
| **Açıklama** | 1) Tarihli bir sahneyle açılış ("Hannover, 10. Oktober 1821. Am Steintor…"). 2) "Das ist die ganze Geschichte X — von … bis …". 3) "In 24 Minuten die komplette Geschichte — A, B, C, D." 4) Kapanış sorusu. 5) "▶ Mehr Stadtgeschichte" bağlantıları. 6) Uzun **şeffaflık notu**: görseller yapay zekâyla rekonstrüksiyon, "auch die Sprecherstimme wurde KI-generiert", araştırma kaynaklara dayalı |
| **Etiketler** | "geschichte X", "X geschichte", "X doku", "stadtgeschichte", "X früher", "history of X" + şehrin ünlüleri |
| **Altyazı** | Elle yüklenmiş Almanca altyazı (otomatik değil) |
| **Takvim** | Çarşamba 14:15 (DE saati), yaklaşık 1–2 haftada bir |
| **Topluluk** | Her videoya sabitlenmiş "📌 Ein paar Dinge, die es nicht ins Video geschafft haben…" yorumu: düzeltme, ek bilgi, tartışmalı rakamlar. 25–51 beğeni alıyor ve tartışma başlatıyor |
| **Ses** | Yapay zekâ sesi; açıkça belirtiliyor. Yorumlarda ses eleştirisi %3 |

## 3. İzleyici ne istiyor, neden şikâyet ediyor (959 yorum)
| Tema | Oran | Örnek |
|---|---|---|
| Övgü | %25 | "Ich liebe meine Stadt und bin jetzt noch stolzer"; "Erst war ich skeptisch. Aber die Doku ist wirklich gut gemacht!" |
| Yapay zekâ ve görsel (olumlu + olumsuz) | %21 | Olumsuz: "Fantasieprodukte", "Geographie passt nicht", "Cannstatter Kastell … KI-Phantasie". Olumlu: "Bin kein Fan von KI, aber hier wurde gezeigt wie gut man KI einsetzen kann" (105 beğeni) |
| Düzeltme ve ek bilgi | %11 | "Klingen kamen aus Solingen, nicht aus dem Sauerland"; komşu şehir az anıldı diye sitem |
| Ses | %3 | "Einschlaf-KI-Stimme" |

- **Şehir istekleri:** Braunschweig 7; Köln ve Leipzig 4 (yapılmış); Aachen ve München 3; Bremen, Salzburg, Bern, Wien ve Berlin 2; Würzburg, Göttingen, Mannheim, Regensburg, Bamberg, Passau, Lübeck, Freiburg, Koblenz ve Ludwigshafen 1'er.
- **Sonuç:** Kitle yerel gururla geliyor ve yerel bilgiyle denetliyor. Görsel doğruluk ve yerel ayrıntı (ilçeler, komşu şehirler, yerel kahramanlar) kazandırır ya da kaybettirir.

## 4. Bizim ayrışma planı
1. **Gerçek eski görsel (kamu malı) asıl omurga olsun.**
   - Merian *Topographia Germaniae* (1642–1688) gravürü neredeyse her şehir için var; kuruluş ve ortaçağ bölümüne.
   - Eski haritalar, 19. yüzyıl ve 1900 öncesi fotoğraflar.
   - 1945 yıkım fotoğrafları: ABD arşivi kamu malı; Bundesarchiv CC-BY-SA, atıfla.
   - Bugünün şehri için Wikimedia CC-BY-SA fotoğrafları, atıfla.
2. **Yapay zekâ yalnız kaynağı olmayan olay sahnelerinde.** Pazar günü, yangın, kuşatma, lonca. Tanınır yapılar (katedral, kale, saray) ve şehir silueti yapay zekâyla çizilmez.
3. **Doğru harita.** Kodla çizilen basit haritalar: nehir, sur halkası, şehrin yüzyıllar içindeki büyümesi. Flow harita çizemez ("Belgign" yorumu).
4. **Kapak.** Model şablon tutuyor: büyük şehir adı ve "yıl → 2026". Arka plan olarak renklendirilmiş Merian gravürü denenebilir; hem ayrışır hem doğru olur.
5. **Açıklama.** Kaynak listesi ve atıflar; açık bir yapay zekâ/kaynak notu; sabitlenmiş "📌 Ergänzungen und Korrekturen" yorumu.
6. **Ses.** 2–3 Almanca ses aynı paragrafla denenip seçilir. Yapay zekâ sesi açıklamada belirtilir (model kanal böyle yapıyor ve tepki düşük).

## 5. Senaryo kalıbı
- **Uzunluk:** 2.600–3.400 kelime; Almancada ~145 kelime/dk ile 18–23 dk. Bizim İncil senaryolarımızdan biraz kısa.
- **Yapı:**
  1. **Tarihli soğuk açılış:** tek sahne, tek nesne ("Braunschweig, 1166: Heinrich der Löwe lässt einen bronzenen Löwen aufstellen…"). Bu, bizim "somut nesne" formülümüzün şehir versiyonu.
  2. **Neden burada?** Nehir, geçit, yol kavşağı.
  3. **Ortaçağ:** şehir hakları, kilise, ticaret, Hanse.
  4. **Erken modern dönem:** Reformasyon, Otuz Yıl Savaşları, veba, yangınlar.
  5. **18.–19. yüzyıl:** saray ya da sanayi, demiryolu.
  6. **20. yüzyıl:** savaşlar; 1933–45 nesnel anlatılır; bombardıman, yeniden yapım, DDR/BRD, 1989.
  7. **Bugün ve kapanış sorusu.**
- **Şehir başına "olmazsa olmaz" listesi.** Yorumlarda eksik diye en çok şikâyet edilenler: yerel simgeler, ilçeler, yerel ünlüler, futbol kulübü. Her senaryo bu listeye karşı kontrol edilir.
- **Başlık.** Model kalıp ("Die ganze Geschichte Braunschweigs in 22 Minuten") ve bizim nesne kalıbımız ("Warum steht in Braunschweig ein LÖWE?") A/B olarak denenebilir.

## 6. Riskler
1. **1933–45 görselleri.**
   - § 86a StGB gamalı haçı yasaklar. Tarih eğitimi istisnası (Sozialadäquanzklausel) vakaya göre değerlendirilir.
   - YouTube Nazi liderlerinin konuşmalarını ancak bağlam videonun içinde verilirse kabul ediyor; bu tür içerik reklam kısıtına girebilir.
   - **Kural:** gamalı haç, Nazi bayrağı ya da Nazi liderinin konuşması gösterilmez; dönem nesnel bir dille anlatılır. Yapay zekâ karelerinde kendiliğinden çizilen gamalı haç bayrağı görsel incelemede ayrıca aranır.
2. **Yerel doğruluk.** Kitle yerel ve bilgili. Senaryoda kaynak denetimi ve sabitlenmiş düzeltme yorumu şart.
3. **Lisans.** CC-BY-SA görseller atıf ister. Kamu yayıncılarının görüntüsü kullanılmaz.
4. **Yapay zekâ sesi.** Risk düşük görünüyor (%3), ama ses denemesi yine yapılmalı.
5. **Rekabet.** Çok dilli ağın Almancaya girmesi muhtemel. Ama onların görselleri sabit yapay zekâ; bizim gerçek görsel yaklaşımımız ayrışır.

## 7. Tempo ve gelir (kaba)
**Tempo.** Model kanal haftada ~1 video yüklüyor. Bizim hedefimiz bundan yüksek:
- İlk ay 2 günde 1 (~15/ay); araçlar oturunca her gün (~30/ay).
- **Üst sınır günde 1.** Deutsche Chroniken (DE) 4 ayda 626 video yükledi (günde ~5) ve son 30 medyanı ~0'a düştü. Seri üretim görüntüsü cezalandırılıyor.
- **Yüksek tempo için konu havuzu genişlemeli.** Yalnız büyük şehirler (~50 + ikinci versiyonlar) günde 1 tempoyla ~3 ay yeter. Genişleme yolları:
  - İlçeler: Berlin-Kreuzberg, Hamburg-St. Pauli, Köln-Ehrenfeld… São Paulo Revelada semtlerle tutuyor.
  - Bundesland ve bölgeler.
  - Avusturya ve İsviçre şehirleri.
  - Tarihî küçük şehirler: Quedlinburg, Rothenburg, Goslar.
  - Hanse şehirleri, nehirler, ünlü kale ve katedraller.
  - Bunlarla havuz birkaç yüz konuya çıkar.
- Her video ayrı bir yerel kitleye hitap ettiği için tempo aynı izleyiciyi yormaz.

**Gelir:**
- DE tarih/eğitim RPM'i ~4–7 $. 150 B'lik bir şehir videosu ~600–1.000 $ eder.
- **Ayda 15 video, medyan 100 B:** ~1,5 M izlenme → ayda ~6–10 B $.
- **Ayda 30 video:** ~12–20 B $.
- İkisi de iyimser. Küçük şehirlere ve ilçelere inildikçe medyan muhtemelen düşer; model kanalın bugünkü seviyesi 97 B.

## 8. Deneme planı
**Hazırlık (kanal açmadan):**
1. Almanca ses denemesi: 2–3 ses, aynı paragraf; kullanıcı seçer.
2. T1 kamu malı görsel bulucu: Wikimedia (Merian, eski harita, eski fotoğraf), lisans ve atıf kaydıyla.
3. T2 basit harita PNG çizici: nehir, sur, büyüme.
4. Görsel incelemeye yeni maddeler: tanınır yapı yapay zekâyla çizilmiş mi; gamalı haç ya da Nazi simgesi var mı.

**Deneme videoları:**
1. **Braunschweig** (~22 dk): en çok istenen, hiç yapılmamış. Kanca: Heinrich der Löwe ve bronz aslan.
2. **Dresden** (~22 dk): çok aranan, iyi video yok. Kanca: Frauenkirche'nin taşları.
3. Yedek: Lübeck.

**Ölçü (7 gün):** 10 B üstü izlenme, %35 üstü izleme oranı, görsel şikâyeti yorumların %10'undan az, ve şehir istekleri gelmeye başlıyor mu.

## 9. İlk 20 konu (sıralı)
1. Braunschweig
2. Dresden
3. Lübeck
4. Mannheim
5. Magdeburg
6. Rostock
7. Kiel
8. Erfurt
9. Stralsund
10. Halle
11. Kassel
12. Würzburg
13. Freiburg
14. Wuppertal
15. Weimar
16. Schwerin
17. Trier
18. Regensburg
19. Bonn
20. Flensburg

Sonraki havuz: Mainz, Heidelberg, Potsdam, Göttingen, Bamberg, Görlitz, Konstanz, Wolfsburg (dikkatli), Salzburg, Innsbruck, Zürich, Basel; Bundesland ve bölgeler (Schwaben, Franken, Thüringen, Pfalz, Ostfriesland); ikinci versiyonlar (München, Bremen).

## Kaynaklar (web)
- YouTube, eğitim/belgesel bağlamı (EDSA): https://blog.youtube/inside-youtube/look-how-we-treat-educational-documentary-scientific-and-artistic-content-youtube/
- YouTube reklam dostu içerik kuralları: https://support.google.com/youtube/answer/6162278
- 2019 Nazi tarihi videolarının silinmesi: https://www.technologyreview.com/2019/06/07/883/youtube-is-deleting-videos-on-nazi-history-as-part-of-its-hate-speech-crackdown/amp/
- BzKJ, filmlerde gamalı haç (Sozialadäquanzklausel): https://www.bzkj.de/resource/blob/130174/3487010270e47902e1ccf9d1406b2591/201802-hakenkreuze-in-filmen-data.pdf
- § 86a ve NS simgeleri üzerine LTO: https://www.lto.de/recht/hintergruende/h/lg-halle-bjoern-hoecke-afd-alles-fuer-deutschland-strafrecht-ns-parolen
