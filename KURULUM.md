# Kurulum ve format sonrası kontrol listesi

Bu belge YT Pipeline'ı (Chrome uzantısı + yerel yardımcı + MCP) sıfırdan ya da format sonrası kurmak, ve proje klasörünü taşımak/yeniden adlandırmak için. Sırayla git; her kutu bir adım.

Kısaca neyin nerede yaşadığı:

| Ne | Nerede | Repoda mı |
|---|---|---|
| Kod (uzantı, yardımcı, MCP, testler) | proje klasörü | evet |
| Kanal profilleri, promptlar, iş arşivi | `kanallar/<kanal>/` | **hayır** (gitignore) — yedekle |
| API anahtarları | `kanallar/<kanal>/secrets/anahtarlar.json` | **hayır** — yedekle |
| Açık işler, akış kaydı, kareler/sesler | Chrome uzantı deposu (chrome.storage + IndexedDB) | hayır — formatta kaybolur |
| Yardımcının medya klasörleri | `C:\ytp-bible`, `C:\ytp-biblia` | hayır |
| CapCut projeleri ve şablon projeleri | `%LOCALAPPDATA%\CapCut\User Data\Projects\com.lveditor.draft` | hayır |
| Claude Code hafızası | `%USERPROFILE%\.claude\projects\<klasör-adı>\memory` | hayır |

---

## 0. Formattan ÖNCE

- [ ] Açık iş kalmasın: bütün işler TAMAM, export'lar alınmış. Açık iş uzantı deposunda yaşar, formatta kaybolur.
- [ ] Anahtarlar diskte mi: `kanallar\bible-study\secrets\anahtarlar.json` ve `kanallar\bajo-el-versiculo\secrets\anahtarlar.json` var mı bak. Yoksa yardımcıları başlatıp uzantıyı bir kez yeniden yükle; akış kaydında "uzantıdaki anahtarlar diske taşındı" görünür.
- [ ] "Bağlantılar ve format" diske geçti mi: her Chrome profilinde dashboard → Ayarlar → **Diske kaydet** (bir kez). Claude/Flow proje adresleri, GenAIPro ses kimliği ve modeli, yardımcı portu `kanallar\<kanal>\ayarlar.json`'a yazılır (anahtarlar hariç; onlar `secrets\`'ta).
- [ ] Kodu gönder: `git status` temiz, `git push` yapılmış.
- [ ] Yedekle (harici disk / bulut):
  - [ ] `kanallar\` klasörünün tamamı (profiller, promptlar, `isler\`, `referans\`, `secrets\`).
  - [ ] `%USERPROFILE%\.claude\projects\C--Users-Windows-Desktop-din\` (Claude Code hafızası).
  - [ ] CapCut şablon projeleri: `com.lveditor.draft\sablon` ve `com.lveditor.draft\stil_*` (8 klasör: aktif_kelime, box, classic, documentary, impact, minimal, neon, youtube_bold).
  - [ ] İsteğe bağlı: export bekleyen CapCut projeleri varsa onların klasörleri + `C:\ytp-bible`, `C:\ytp-biblia` (draft'lar medyaya bu yollardan bakar).
  - [ ] Masaüstündeki export'lar (yüklenmediyse).

## 1. Araçlar

- [ ] Git.
- [ ] Node.js 18 veya üstü (bugün 24.13). `node -v`.
- [ ] FFmpeg + ffprobe PATH'te (bugün gyan.dev full build 2025-05-19). `ffmpeg -version`, `ffprobe -version`.
- [ ] Python 3 (bugün 3.14) — yalnız test işlerindeki yerel TTS için: `pip install edge-tts`.
- [ ] Google Chrome.
- [ ] CapCut (masaüstü). Bir kez açıp kapat (klasörleri oluşsun).
- [ ] Claude Code.
- [ ] `npm install` GEREKMEZ: kök ve `ffmpeg-helper` paketlerinin bağımlılığı yok (yalnız Node stdlib).

## 2. Projeyi getir

- [ ] `git clone <repo> C:\Users\Windows\Desktop\youtube-pipeline` (klasör adı serbest).
- [ ] Yedekteki `kanallar\` içeriğini yeni klasördeki `kanallar\` içine kopyala (repoda yalnız `OKUBENI.md` var; kanal klasörleri yedekten gelir).
- [ ] Uzantı kimliği sabit mi: `yt-extension\manifest.json` içinde `"key"` var mı bak. Yoksa:
  ```
  node ffmpeg-helper/kimlik-sabitle.js
  ```
  ve bu değişikliği commit et. Sabit kimlik: `mfndlhjnaofmgfodfdfleogpjklhhjce`. (Neden iki aşama: bkz. "Geçiş notu" aşağıda.)

## 3. Native host ("Yardımcıyı başlat" düğmesi)

- [ ] `ffmpeg-helper\native-host\kur-native-host.bat` çalıştır. JSON'u klasörün o anki yolundan yeniden yazar ve `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.ytpipeline.helper` kaydını ona yönlendirir. Yönetici yetkisi gerekmez.

## 4. Chrome profilleri (EN ve ES)

Her kanal kendi Chrome profilinde çalışır (Flow ve GenAIPro hesapları ayrı).

- [ ] İki profil: EN (Bible Study) ve ES (Bajo el Versículo).
- [ ] Her profilde: `chrome://extensions` → Geliştirici modu → "Paketlenmemiş öğe yükle" → `yt-extension` klasörü.
- [ ] Kimlik `mfndlhjnaofmgfodfdfleogpjklhhjce` görünmeli (key sabitlendiyse).
- [ ] Dashboard → Ayarlar:
  - [ ] İlk bağlantı için yardımcı portunu elle gir ve Kaydet: EN **8766**, ES **8768** (yardımcılar açık olmalı, bölüm 5).
  - [ ] Kanal klasörü: EN `bible-study`, ES `bajo-el-versiculo` → "Yükle". "Bağlantılar ve format" bölümünün tamamı diskten dolar: Claude/Flow adresleri, GenAIPro ses ve model, port, format alanları ve (`secrets\`'tan) API anahtarları.
  - Bundan sonra Ayarlar'daki "Kaydet" değişikliği aktif kanalın diskine de yazar; disk asıl kaynak.
- [ ] Oturumlar (her profilde kendi hesabıyla): claude.ai, labs.google (Flow), genaipro.io (sekme açık ve girişli kalmalı: seslendirme isteği bu sekmeden gider), YouTube Studio.

## 5. Yardımcılar

- [ ] `kanallar\bible-study\baslat-helper.bat` (8766) ve `kanallar\bajo-el-versiculo\baslat-helper.bat` (8768). Ya da dashboard → Araçlar → "Yardımcıyı başlat".
- [ ] Başlatıcılar göreli (`%~dp0`); uzantı kimliğini yardımcı kendisi hesaplar, yazmak gerekmez.
- [ ] Medya klasörleri (`C:\ytp-bible`, `C:\ytp-biblia`) ilk çalıştırmada kendiliğinden açılır.

## 6. API anahtarları

Tek kaynak disk: `kanallar\<kanal>\secrets\anahtarlar.json`. Uzantı açılışta ve kanal yüklenince buradan okur; dashboard'da girilen anahtar buraya da yazılır. Dosya yoksa uzantıdaki anahtarlar bir kez buraya taşınır.

```json
{
  "genaipro": { "apiKey": "..." },
  "youtubeAnalytics": { "clientId": "...", "clientSecret": "...", "refreshToken": "..." }
}
```

- [ ] Yedekten geri geldiyse bir şey yapma; uzantı yardımcıya bağlanınca okur (akış kaydı: "anahtarlar diskten yüklendi").
- [ ] Yoksa dashboard → Ayarlar'da gir, Kaydet → dosya oluşur.
- Güvenlik: `secrets\` gitignore'da (`**/secrets/`). Uç yalnız bu kurulumun uzantı kimliği + oturum jetonuna cevap verir, CORS başlığı göndermez; MCP'de bu dosyayı okuyan araç yok; değerler akış kaydında ve MCP çıktılarında `***` olarak maskelenir. `accessToken` diske yazılmaz (refreshToken'dan yeniden alınır). Boş alan diskteki anahtarı silmez; silmek için dosyayı elle düzenle.
- Akış kaydında "anahtarlar diskten alınamadı: yalnız bu kurulumun uzantı kimliği…" görünürse: uzantı kimliği yardımcının hesapladığından farklı. Başlatıcıya `set EXTENSION_ID=<chrome://extensions'taki kimlik>` ekle.

## 6b. YouTube Analytics (yalnız okuma — MCP `analiz` aracı)

Kanalda hiçbir şeyi değiştirmez: yalnız istatistik okunur (`yt-analytics.readonly`, `youtube.readonly`). Yükleme ve düzenleme elle kalır. Bilgiler kanalın `secrets\anahtarlar.json` dosyasına yazılır; ekrana ve sohbete düşmez.

**Google Cloud (bir kez):**

- [ ] [console.cloud.google.com](https://console.cloud.google.com) → yeni proje (ör. `yt-pipeline-analiz`).
- [ ] "APIs & Services → Library": **YouTube Analytics API**, **YouTube Data API v3**, **YouTube Reporting API** → Enable (üçü de).
- [ ] "OAuth consent screen": User type **External**; uygulama adı ve e-posta; kapsam eklemek gerekmez (araç ister). "Test users"a iki kanalın Google hesabını ekle.
- [ ] **Publishing status → "Publish app" / "In production"**. Test modunda yenileme jetonu **7 günde** ölür ve bağlantı her hafta kopar. Yayında modunda Google incelemesi istenmez (kendi kullanımın); ilk girişte "Google bu uygulamayı doğrulamadı" uyarısı çıkar → "Gelişmiş → devam".
- [ ] "Credentials → Create credentials → OAuth client ID" → tür **Desktop app** → JSON'u indir.
- [ ] İndirilen JSON'u `secrets\youtube-analytics-oauth.json` olarak koy (repo kökünde; `secrets\` gitignore'da).

**Yetki (her kanal için ayrı; EN ve ES farklı marka hesapları):**

- [ ] `node tools/youtube-analytics-oauth.js --kanal bible-study` → tarayıcı açılır → kanalın hesabını/marka hesabını seç → izin ver. "Yazıldı: …\secrets\anahtarlar.json" görünür; değerler basılmaz.
- [ ] `node tools/youtube-analytics-oauth.js --kanal bajo-el-versiculo` → bu sefer ES kanalının marka hesabını seç.
- [ ] Her iki Chrome profilinde dashboard → kanal "Yükle" (ya da uzantıyı yeniden yükle): anahtarlar diskten gelir.
- [ ] Sağlık kontrolünde "YouTube Analytics" ✓. "OAuth yenilenmeli (invalid_grant)" derse: uygulama Test modunda kalmış ya da erişim kaldırılmış → Yayında'ya al, yetki adımını tekrarla.

**Ne gelir, ne gelmez:**

- MCP `analiz` aracı: `videolar`, `video`, `tutma` (100 noktalık eğri, 0:30/1:00/%25/%50/%75, en dik 5 düşüş cümleyle), `trafik` (kaynaklar, öneren videolar, aramalar), `gunluk`, `kitle`. Aynı sorgu 10 dakika önbellekte.
- Gösterim ve CTR Reporting API'nin günlük raporundan gelir: rapor işi ilk kullanımda kendiliğinden kurulur (iş Google'da durur; format sonrası yeniden kurulmaz, bulunur), ilk veri ~48 saat sonra, sonra hep 1-2 gün geriden.
- API'de olmayanlar (Studio'da kalır): A/B testi sonuçları, "normalden %X" karşılaştırmaları, yayının ilk saatlerinin canlı verisi.

## 7. CapCut

- [ ] Yedekteki `sablon` ve `stil_*` klasörlerini `%LOCALAPPDATA%\CapCut\User Data\Projects\com.lveditor.draft\` içine kopyala (şablon yeniden çıkarma ve stil önizlemeleri bunları kullanır; üretim repodaki `ffmpeg-helper\capcut\sablon\` ile çalışır).
- [ ] Sürüm uyumu: `node ffmpeg-helper/capcut/kurulum.js`. "uyumlu" demeli. Demiyorsa: eski şemayla kurulmuş herhangi bir projeyi CapCut'ta açıp kapat; yardımcı bir sonraki hazırlıkta şablonu kendiliğinden yamalar (`sema-yama.js`). Olmazsa raporun önerdiği elle yol.
- [ ] Masaüstü kısayolu `Apps\CapCut.exe` başlatıcısını göstermeli (sürüm klasörünü değil).
- [ ] `Cache\effect` klasörüne dokunma (şablonun geçiş efekti oraya bağlı).

## 8. MCP (Claude Code)

- [ ] `.mcp.json` göreli (`node ffmpeg-helper/mcp/sunucu.js`); proje klasöründe Claude Code'u açıp `yt-pipeline` sunucusunu onayla.
- [ ] `saglik_kontrol` (her kanal için) hepsi ✓ olmalı (YouTube Analytics OAuth hariç, kurulmadıysa).

## 9. Claude Code hafızası

Klasör adı proje yolundan türer: `:` ve `\` (ve harf/rakam olmayan her karakter) `-` olur.

- `C:\Users\Windows\Desktop\din` → `C--Users-Windows-Desktop-din`
- `C:\Users\Windows\Desktop\youtube-pipeline` → `C--Users-Windows-Desktop-youtube-pipeline`

- [ ] Yedekteki `C--Users-Windows-Desktop-din\memory` klasörünü yeni ada kopyala: `%USERPROFILE%\.claude\projects\C--Users-Windows-Desktop-youtube-pipeline\memory`.

## 10. Doğrulama

- [ ] Yardımcı sağlığı: dashboard → Araçlar, ya da MCP `saglik_kontrol`.
- [ ] Dashboard'da kanal profili yüklü, promptlar görünüyor.
- [ ] Akış kaydında "anahtarlar diskten yüklendi" (ya da "diske taşındı").
- [ ] GenAIPro kredisi okunuyor (`kredi`).
- [ ] İsteğe bağlı: `node test/calistir.js` (tam test, uzun sürer).

---

## Proje klasörünü taşımak / yeniden adlandırmak (ör. din → youtube-pipeline)

Önkoşul: uzantı kimliği SABİT (manifest'te `"key"` var). Yoksa yeni yol yeni kimlik demektir.

- [ ] Açık iş olmasın (Chrome kaydı yeni yola geçerken uzantı deposunun korunacağı garanti değil; profil, anahtar ve arşiv diskte olduğu için kayıp olmaz).
- [ ] Chrome'u ve yardımcıları kapat, klasörü taşı/yeniden adlandır.
- [ ] `ffmpeg-helper\native-host\kur-native-host.bat` (tek gerçek adım: JSON ve kayıt yeni yola).
- [ ] Her Chrome profilinde: eski yoldaki uzantı hata gösterir → "Paketlenmemiş öğe yükle" ile yeni yoldaki `yt-extension`. Kimlik aynı kalır.
- [ ] Claude Code hafıza klasörünü yeni ada kopyala (bölüm 9).
- Başka yol yazılı yer yok: başlatıcılar `%~dp0` ile göreli, `.mcp.json` göreli, yardımcı ve MCP repo kökünü kendi konumlarından bulur.

## Geçiş notu (2026-10-22)

Manifest'e `"key"` yazılınca Chrome uzantıya YENİ kimlik verir ve uzantı deposu (açık işler, akış kaydı, kareler/sesler, uzantıdaki anahtarlar) yeni kimlikte boş başlar. Bu yüzden iki aşama:

1. **Bugün:** key manifest'te değil, `yt-extension\sabit-kimlik.pub`'da bekliyor. Uzantı eski (klasör yolundan) kimliğiyle çalışır; yardımcı ve native host iki kimliği de tanır. Uzantıyı yeniden yükleyince anahtarlar kendiliğinden diske taşınır.
2. **Format sırasında ya da açık iş kalmayınca:** `node ffmpeg-helper/kimlik-sabitle.js`, sonra `kur-native-host.bat`, sonra uzantıyı yeniden yükle. Geri almak: `node ffmpeg-helper/kimlik-sabitle.js geri`.
