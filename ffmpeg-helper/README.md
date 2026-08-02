# YT Pipeline — FFmpeg Yerel Yardımcısı

Eklentinin montaj adımını CapCut yerine **native ffmpeg** ile yapar: hızlı, sağlam, arka planda, penceresiz.
Görselleri Ken Burns zoom + gömülü altyazı + ses ile birleştirip MP4 üretir.

## Güvenlik ve dayanıklılık

- Sunucu ilk bağlanan `chrome-extension://...` origin'ine kilitlenir ve yalnızca ona süreç ömürlü rastgele oturum token'ı verir.
- Montaj uçları `Authorization: Bearer ...` olmadan çalışmaz; normal web sayfaları localhost render'ı başlatamaz.
- Görsel ve sesler tek büyük base64 JSON yerine ham dosya akışlarıyla ayrı ayrı yüklenir.
- Job kimliği SHA-256 ile kararlı hale getirilir. Aynı iş eşzamanlı gelirse tek render paylaşılır.
- FFmpeg önce geçici `.part.mp4` üretir; video+ses `ffprobe` ile doğrulandıktan sonra atomik olarak asıl ada taşınır.
- Worker cevabı kaybetse bile sonraki deneme doğrulanmış mevcut MP4'ü döndürür, yeniden render etmez.

## Kurulum (tek seferlik)

1. **Node.js** kurulu olsun (https://nodejs.org — LTS yeter).
2. **FFmpeg** kurulu ve PATH'te olsun:
   - Windows: PowerShell'de `winget install Gyan.FFmpeg` (ya da https://ffmpeg.org/download.html → bin klasörünü PATH'e ekle)
   - Doğrula: yeni bir terminalde `ffmpeg -version` çalışıyor mu.

## Çalıştırma

Bu klasörde:

```bash
node server.js
```

- `http://127.0.0.1:8765` adresinde dinler.
- Çıktılar: **İndirilenler/yt-pipeline** klasörüne yazılır.
- Açık kaldığı sürece eklenti montajı buraya gönderir. Kapatınca eklenti CapCut'a düşer (opsiyon).

Kolay başlatma: **start.bat** (çift tıkla).

## Ayarlar (opsiyonel)

- Port değiştir: `set PORT=9000 && node server.js`
- FFmpeg yolu elle: `set FFMPEG=C:\ffmpeg\bin\ffmpeg.exe && node server.js`
- Extension ID'yi baştan sabitle: `set EXTENSION_ID=<32-karakter-extension-id> && node server.js`

## Uçlar

- `GET /session` → yalnızca extension origin'ine geçici Bearer token
- `GET /health` → `{ ok, ffmpeg, surum, ciktiDir }`
- `POST /montaj/hazirla` → job metadata + eksik yükleme listesi
- `POST /montaj/:isId/gorsel/:indeks` → tek ham görsel akışı
- `POST /montaj/:isId/ses` → ham ses akışı
- `POST /montaj/:isId/tamamla` → kilitli/idempotent render ve doğrulanmış MP4 yolu
