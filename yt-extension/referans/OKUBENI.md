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
tahta dokusunu, tebeşir tanesini, üç renk kuralını ve ışığı **bu dosya taşıyor**. Referans
yoksa 45 kare 45 farklı yorumda çıkar.

Referans görseli üretmek için Sonnet'in onayladığı tam promptu kullan (retina örneği):
kara tahta + beyaz/açık mavi/turuncu-kırmızı tebeşir + kalın blok büyük harf yazı + ahşap
çerçeve ve tebeşirlik. Çıkan kareyi `stil-referansi.png` olarak buraya koy.

## Şu an

Boş. Eski kanalın referansı (`A1A.png`) **Dr. Ernest Clyde** geçişinde silindi; yeni
kanalın stil referansı henüz konmadı, üretim referanssız çalışıyor.
