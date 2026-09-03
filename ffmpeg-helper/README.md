# YT Pipeline — FFmpeg Yerel Yardımcısı

Eklentinin montaj adımını **native ffmpeg** ile yapar: hızlı, sağlam, arka planda, penceresiz.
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
3. Helper bağımlılıklarını kur:
   ```bash
   npm install --omit=dev
   ```

## Çalıştırma

Bu klasörde:

```bash
node server.js
```

- `http://127.0.0.1:8765` adresinde dinler.
- Çıktılar: **İndirilenler/yt-pipeline** klasörüne yazılır.
- Montaj yolu budur; kapalıysa render adımı hata verir ve yardımcıyı açman istenir.

Kolay başlatma: **start.bat** (çift tıkla).

## Ayarlar (opsiyonel)

- Port değiştir: `set PORT=9000 && node server.js`
- FFmpeg yolu elle: `set FFMPEG=C:\ffmpeg\bin\ffmpeg.exe && node server.js`
- Extension ID'yi baştan sabitle: `set EXTENSION_ID=<32-karakter-extension-id> && node server.js`

### Render hızı / zoom renk uzayı

Zoom (`perspective`) warp'ı varsayılan olarak **yuv420p** üzerinde çalışır. Eski davranış
RGB (`gbrp`) idi ve her karede üç tam çözünürlüklü düzlem warp ediyordu.

Ölçüm — uçtan uca gerçek `/montaj` akışı, 1080p30, NVENC:

| iş | eski | yeni | kazanç |
|---|---|---|---|
| 80 görsel / 5 dk video (üretim ölçeği) | 593,6 sn | 238,7 sn | 2,49x |
| 24 görsel / 96 sn | 149,4 sn | 79,4 sn | 1,88x |

Kalite: detay enerjisi 1,9336 → 1,9326 · SSIM 0,981 (en kötü kare 0,929).

Keskinlik kaybı ölçülebilir düzeyde değil (%0,05); fark alt-piksel faz kayması. Eski görüntüye
dönmek isteyen montaj ayarına `zoomRenk: "rgb"` ekler — bu alan render parmak izine girdiği için
mevcut MP4'ler kendiliğinden yeniden üretilir.

Hız kazancının ikinci yarısı görsel başına **tek decode**: girdiler artık `-loop 1 -t X` ile
beslenmiyor, tek kare okunup `loop` filtresiyle çoğaltılıyor. Bu değişikliğin çıktısı bit
düzeyinde aynıdır (SSIM 1,000000).

## Uçlar

- `GET /session` → yalnızca extension origin'ine geçici Bearer token
- `GET /health` → `{ ok, ffmpeg, surum, ciktiDir }`
- `POST /montaj/hazirla` → job metadata + eksik yükleme listesi
- `POST /montaj/:isId/gorsel/:indeks` → tek ham görsel akışı
- `POST /montaj/:isId/ses` → ham ses akışı
- `POST /montaj/:isId/tamamla` → kilitli/idempotent render ve doğrulanmış MP4 yolu
- `GET /ogrenci-kayit/sablon` → boş öğrenci kayıt Excel şablonu
- `POST /ogrenci-kayit/yukle` → doldurulan Excel'i doğrular ve öğrenci kayıtlarını JSON döndürür
