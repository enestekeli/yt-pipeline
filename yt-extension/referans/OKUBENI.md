# Gömülü stil referansı

Bu klasöre **`stil-referansi.png`** adında tek bir görsel koy.

`adapters/flow.js` onu seçili Flow projesine bir kez yükler ve **her görsel promptuna**
stil referansı olarak ekler. Yani üretilen bütün karelerin tonu, dokusu, ışığı ve renk
paleti büyük ölçüde bu tek dosyadan gelir.

## Kurallar

- **Dosya adı sabit:** `stil-referansi.png`. Adı kodda ve iki ekranın yardım metninde
  geçiyor; değiştirirsen üçünü birden değiştirmen gerekir (`test/ayarlar.test.js` bunu
  denetliyor).
- **Dosya yoksa** üretim referanssız yapılır — akış durmaz, akış kaydına uyarı düşer.
- **Dosyayı değiştirirsen** yenisi kendiliğinden yüklenir: cache dosyanın kimliğiyle
  etiketli, iz değişince düşer. Ayar temizlemene gerek yok.
- **Kanal değişince bu dosya da değişmeli.** Promptlar yeni kanalı anlatırken bu dosya
  eskisi kalırsa görseller eski kanalın estetiğinde çıkar ve hiçbir yerde hata görünmez.

## Kapatmak

Ayarlarda `Flow referans ID` alanına `-` yaz. Elle media ID(leri) girersen bu dosya hiç
kullanılmaz, senin verdiklerin kullanılır.

## Bu kanal için ZORUNLU

`gorsel` promptu bilerek kısa yazıldı (satır başına tek prompt sınırı — bkz. MIMARI §12.3):
kağıt dokusunu, suluboyanın ıslak kenarını, sıcak toprak paletini ve kenarların kağıda
solmasını **bu dosya taşıyor**. Referans yoksa 45 kare 45 farklı yorumda çıkar.

Referans görselini üretmek için kullanılacak prompt:

> Loose watercolor illustration on a pure white background, two robed biblical figures in
> a sunlit stone street, ochre, sand, burnt sienna and pale olive washes with fine brown
> ink linework over them, muted grey-blue in the shadows, background architecture left
> faint and atmospheric, the painting ending in ragged torn-paper edges that dissolve into
> the white with no frame and no box, warm directional golden light, and above the painting
> a short line of bold condensed navy sans-serif capitals, 16:9.

Kare ORTA YOĞUNLUKTA olmalı: ne kalabalık kitle sahnesi ne bomboş kart. İçinde hem boyanmış
alan hem beyaz boşluk hem de bir satır lacivert yazı bulunsun — üçü de referansta yoksa
o öğe her karede farklı yorumlanıyor.

Çıkan kareyi `stil-referansi.png` olarak buraya koy.

## Şu an

⚠️ **UYUMSUZ.** Buradaki `stil-referansi.png` hâlâ ESKİ kanalın kara tahta karesi.
`gorsel` promptu ise suluboya/krem kağıt istiyor. Bu ikisi çelişiyor ve çelişki
**hiçbir yerde hata olarak görünmez** — Flow ikisini harmanlar, çıktı tutarsız olur.
Yukarıdaki promptla yeni referansı üretip bu dosyayı değiştirene kadar görsel adımı
güvenilir değil.

Kök dizindeki `referans foto/` ve `referans flow/` klasörleri de aynı durumda: içindeki
kareler eski kanalın (kara tahta, göz/makula) kareleri. Yeni kanalın referansları
@discernmentmadeclear ve @deepmadesimple videolarından alınmalı.
