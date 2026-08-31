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

## Kanal kurulumu

Bu dosya Git tarafından izlenmez. Yeni bir PC'ye repo clone edildiğinde klasör boş gelir;
operatör aktif kanalın stil referansını yerelde `stil-referansi.png` adıyla koyar.

Referans görselinin içeriği kanalın kendi ayarlarındaki `gorselStil` ve `sahneTipleri`
metinleriyle uyumlu olmalı. Prompt bir estetik isterken bu dosya başka kanalın estetiğini
taşırsa çıktı karışır ve bu çelişki teknik hata olarak görünmez.

Kök dizindeki `referans foto/`, `referans flow/`, `Video metinleri/`, `Banner.png`,
`Logo.png` ve `Logovideo.png` de yerel kanal varlığıdır; repoya girmez.
