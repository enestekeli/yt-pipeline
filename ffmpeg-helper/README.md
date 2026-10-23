# YT Pipeline — Yerel Yardımcı

Uzantının tarayıcıda yapamadığı işleri yapan ayrı Node.js süreci. Montaj **CapCut Desktop** ile
yapılır; FFmpeg render yolu 2026-10-15'te kaldırıldı.

Yaptıkları:

- **CapCut draft'ı** kurar (şablon klonlama), export edilen MP4'ü yakalar ve doğrular, CapCut
  güncellenince şablonu şema yamasıyla taşır (`capcut/`).
- **Ses:** parçalı TTS sesini ffmpeg ile birleştirir; bitiş ekranı medyasını üretir; test işleri
  için yerel seslendirme yapar (`tts_yerel.py`, edge-tts — kredi harcamaz).
- **Kanal profili** diskte (`kanallar/<kanal>/ayarlar.json`, API anahtarları
  `secrets/anahtarlar.json`): uzantı açılışta buradan yükler (`kanal.js`).
- **Kaynak doğrulama** (`evidence.js`) ve **Claude Code köprüsü** (`mcp-kopru.js`, `mcp/sunucu.js`).

Mimari ayrıntı: kök dizindeki `MIMARI.md` §9. Kurulum: `KURULUM.md`.

## Kurulum

1. **Node.js** (LTS) ve **FFmpeg** PATH'te olsun (`winget install Gyan.FFmpeg`; doğrula: `ffmpeg -version`).
2. `kur.bat` gerekli kontrolleri yapar. Paneldeki "Yardımcıyı başlat" düğmesi için bir kez
   `native-host/kur-native-host.bat` çalıştırılır.

## Çalıştırma

Her kanalın kendi yardımcısı ve portu var; kanal klasöründeki `baslat-helper.bat` ile başlatılır
(ör. `kanallar/bible-study/baslat-helper.bat` → 8766, `kanallar/bajo-el-versiculo/baslat-helper.bat` → 8768).
Genel başlatma: `start.bat` ya da bu klasörde `node server.js` (varsayılan port 8765).

`server.js` değişirse yardımcı elle yeniden başlatılmalıdır; uzantıyı yeniden yüklemek onu yeniden başlatmaz.

## Ayarlar (ortam değişkenleri, opsiyonel)

- `PORT` — dinlenen port (varsayılan 8765).
- `YUKLEME_DIR` — medya yükleme klasörü (varsayılan `C:\ytp`; kanallar ayrı klasör kullanır).
- `FFMPEG`, `FFPROBE` — ffmpeg/ffprobe yolu elle.
- `CAPCUT_KOK` — CapCut proje kökü elle.
- `EXTENSION_ID` — oturum anahtarının verileceği uzantı kimliği. Gerekmez: kimlik
  `uzanti-kimligi.js` ile hesaplanır (manifest'te `key` yoksa klasör yolundan, varsa sabit anahtardan).
- `STRICT_ORIGIN=1` — oturum anahtarını yalnız `chrome-extension://` origin'ine verir.

## Güvenlik

- Oturum anahtarı yalnız uzantıya verilir; uçlar `Authorization: Bearer ...` olmadan çalışmaz,
  normal web sayfaları yardımcıyı kullanamaz.
- API anahtarı ucu yalnız POST + token + uzantı Origin'i kabul eder; anahtar değerleri loglara ve
  MCP köprüsüne maskelenerek geçer.
- Claude köprüsü (`/mcp/claude/*`) ayrı anahtarla çalışır (`.mcp/helper-<port>.json`) ve tarayıcıdan
  gelen (Origin başlıklı) istekleri reddeder.

## Uçlar

- `GET /health`, `GET /session`
- `POST /capcut/hazirla`, `POST /capcut/:id/gorsel/:n`, `POST /capcut/:id/ses`, `POST /capcut/:id/olustur`,
  `GET /capcut/:id/durum`, `GET /capcut/katalog`
- `POST /ses/parca`, `POST /ses/birlestir`
- `POST /tts`, `GET /tts/:id.mp3`
- `POST /evidence/dogrula`
- `GET /kanal`, `/kanal/:k`, `/kanal/:k/is`, `/kanal/:k/is-gorsel`, `/kanal/:k/is-tasi`,
  `/kanal/:k/duzenlemeler`, `/kanal/:k/duzenleme-sonuc`, `/kanal/:k/referans/:dosya`, `POST /kanal/:k/anahtarlar`
- `/mcp/uzanti/*`, `/mcp/claude/*` (Claude Code köprüsü)
