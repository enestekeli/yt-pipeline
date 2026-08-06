# YT Pipeline — Sistem Mimarisi

**Sürüm:** 0.21.3 · **Güncellendi:** 2026-08-06

Tarayıcı üzerinde çalışan, YouTube videosu üretim hattını uçtan uca yürüten bir **Chrome MV3 uzantısı** ve ona eşlik eden **yerel bir FFmpeg montaj servisi**. Tek kullanıcılı, operatör kontrollüdür: kritik noktalarda akış durur ve dashboard'dan onay bekler.

---

## 1. Amaç ve İlkeler

**Amaç:** Konu ver → Claude senaryo yazsın → Gemini kalite kontrolü yapsın → başlık ve görsel promptları çıksın → Flow görselleri üretsin → GenAIPro seslendirsin → FFmpeg montajlasın.

**Tasarım ilkeleri:**

1. **Önce iç API, mecbur kalırsan DOM.** Siteler tıklama taklidiyle değil, tarayıcı oturumu üzerinden kendi iç API'lerine istek atılarak sürülür. DOM'a yalnızca API ile çözülemeyen adımlarda dokunulur.
2. **Worker her an ölebilir.** MV3 service worker'ı boşta kalınca öldürülür. Hafızada durum tutulmaz; her şey `chrome.storage`'da yaşar, her uyanışta oradan okunur.
3. **Çekirdek siteleri tanımaz.** Orkestratör yalnızca adaptör arayüzünü bilir. Yeni site desteği = yeni adaptör dosyası.
4. **İnsan onayı pipeline'ın parçasıdır.** Konu, başlık, prompt, görsel ve video aşamalarında akış durur. Tam otomasyonun saçmalaması ve kredi israfı böyle engellenir.
5. **Kredi harcayan her adım idempotent olmalı.** Aynı iş iki kez ücretlendirilmemeli; belirsizlik varsa otomatik tekrar yerine operatör çağrılır.

> **Not:** Telegram entegrasyonu kaldırıldı (v0.21.0). Onaylar yalnızca dashboard üzerinden verilir.

---

## 2. Genel Akış

```
Dashboard (dashboard/index.html) → konu girilir
        │
        ▼
┌──────────────── background.js (orkestratör, 1 dk'lık alarm) ────────────────┐
│                                                                             │
│  SIRADA → KONU_BULMA → ONAY_BEKLIYOR_KONU ◄── operatör 7 fikirden seçer     │
│                              │                                              │
│                              ▼                                              │
│  SENARYO_YAZILIYOR → GEMINI_KONTROL → GEMINI_ONAY_BEKLIYOR ◄── operatör     │
│                              │                                              │
│                              ▼                                              │
│  BASLIK_VE_PAKET → ONAY_BEKLIYOR_BASLIK ◄── operatör başlık seçer           │
│                              │                                              │
│                              ▼                                              │
│  GORSEL_PROMPT → ONAY_BEKLIYOR_PROMPT ◄── operatör                          │
│                              │                                              │
│                              ▼                                              │
│  FLOW_URETIM → ONAY_BEKLIYOR_GORSEL ◄── operatör storyboard'u düzenler      │
│                              │                                              │
│                              ▼                                              │
│  SESLENDIRME → ONAY_BEKLIYOR_VIDEO ◄── operatör                             │
│                              │                                              │
│                              ▼                                              │
│  FFMPEG_MONTAJ  (veya CAPCUT_MONTAJ → CAPCUT_EXPORT)                        │
│                              │                                              │
│                              ▼                                              │
│                            TAMAM                                            │
└─────────────────────────────────────────────────────────────────────────────┘
```

Hata durumları: `HATA` (operatör "yeniden dene" der) ve `IPTAL`.

---

## 3. Dosya Düzeni

```
yt-extension/
├── manifest.json           # MV3, action tıklaması dashboard'u açar (default_popup YOK)
├── background.js           # Orkestratör: mesaj kanalı + durum makinesi + retry
├── lib/
│   ├── state.js            # Job modeli, chrome.storage, birleştirme, şema göçü
│   ├── gorseldb.js         # IndexedDB: görsel ve ses Blob'ları
│   ├── log.js              # Akış kaydı
│   └── promptlar.js        # Düzenlenebilir prompt metinleri
├── adapters/
│   ├── claude.js           # Senaryo, başlık, yayın paketi, görsel promptları
│   ├── gemini.js           # Kalite kontrolü (editör raporu)
│   ├── flow.js             # Görsel üretimi
│   ├── ses.js              # GenAIPro TTS + altyazı
│   ├── youtube.js          # Kanal başlıkları (konu tekrarını önlemek için)
│   ├── ffmpeg.js           # Yerel helper istemcisi (VARSAYILAN montaj yolu)
│   └── capcut.js           # CapCut montajı (alternatif yol, kırılgan)
├── dashboard/              # ANA ARAYÜZ: kontrol, ayarlar, promptlar
└── popup/
    ├── isler.html/js       # İş içeriği düzenleme sayfası (dashboard'dan açılır)
    ├── promptlar.html/js   # Eski prompt ekranı
    └── popup.html/js       # Eski kontrol paneli (dashboard ile mükerrer)

ffmpeg-helper/              # Ayrı Node.js süreci — uzantıyla birlikte yeniden başlamaz
├── server.js               # HTTP montaj servisi (CommonJS)
├── package.json            # type: commonjs (kök 'module' olduğu için gerekli)
└── start.bat               # EXTENSION_ID / STRICT_ORIGIN / MAX_RENDER açıklamaları

test/                       # Bağımlılıksız test koşucusu — `npm test`
```

---

## 4. Durum Makinesi

| Durum | Bekleyen | Sonraki |
| --- | --- | --- |
| `SIRADA` | — | `KONU_BULMA` |
| `KONU_BULMA` | Claude | `ONAY_BEKLIYOR_KONU` |
| `ONAY_BEKLIYOR_KONU` | operatör (fikir seçimi) | `SENARYO_YAZILIYOR` |
| `SENARYO_YAZILIYOR` | Claude | `GEMINI_KONTROL` |
| `GEMINI_KONTROL` | Gemini | `GEMINI_ONAY_BEKLIYOR` (rapor temiz olsa da) |
| `GEMINI_ONAY_BEKLIYOR` | operatör | `BASLIK_VE_PAKET` veya Claude düzeltmesi |
| `BASLIK_VE_PAKET` | Claude | `ONAY_BEKLIYOR_BASLIK` |
| `ONAY_BEKLIYOR_BASLIK` | operatör (başlık seçimi) | `GORSEL_PROMPT` |
| `GORSEL_PROMPT` | Claude | `ONAY_BEKLIYOR_PROMPT` |
| `ONAY_BEKLIYOR_PROMPT` | operatör | `FLOW_URETIM` |
| `FLOW_URETIM` | Flow (gruplar hâlinde) | `ONAY_BEKLIYOR_GORSEL` |
| `ONAY_BEKLIYOR_GORSEL` | operatör | `SESLENDIRME` |
| `SESLENDIRME` | GenAIPro | `ONAY_BEKLIYOR_VIDEO` |
| `ONAY_BEKLIYOR_VIDEO` | operatör | `FFMPEG_MONTAJ` / `CAPCUT_MONTAJ` |
| `FFMPEG_MONTAJ` | yerel helper | `TAMAM` |
| `HATA` | operatör | yeniden dene veya sil |

---

## 5. Durum Yönetimi (`lib/state.js`)

### 5.1 Birleştirme (merge)

Okunan her job'a görünmez bir **taban kopyası** eklenir. `kaydet()` job'ı körlemesine yazmaz; yalnızca çağıranın tabandan beri **gerçekten değiştirdiği** alanları en güncel kayda uygular. Uzun süren bir background adımı ile ekranda yapılan düzenleme birbirinin alanlarını ezmez.

Tüm yazmalar tek bir Promise kuyruğundan geçer (`kilitli()`), böylece `oku → değiştir → yaz` yarışları engellenir.

**Kural:** Hiçbir ekran `chrome.storage.local`'a doğrudan job yazmaz. İş düzenleme sayfası `jobPatch` mesajı gönderir, background `state.kaydet()` ile birleştirir.

### 5.2 Şema göçü

Her job `schemaVersion` taşır. Okuma yolunda eksik göçler sırayla uygulanır ve bir kez diske yazılır. Yeni alan eklenirken `gocler[]` dizisine bir adım eklenir ve `SEMA_SURUMU` artırılır.

### 5.3 Kuyruk seçimi

`aktifJob()` önce **gerçekten ilerleyebilecek** işi seçer. Operatör girdisi bekleyen ve o girdiyi henüz almamış iş atlanır — böylece onay bekleyen bir iş arkasındaki kuyruğu kilitlemez. Girdi geldiği anda iş yeniden sıraya girer.

---

## 6. Kredi Koruması

Bu hattın en pahalı hatası, aynı ücretli işin iki kez çalışmasıdır. Korumalar:

1. **Flow belirsiz sonuç.** İstek zaman aşımına uğrarsa sunucunun üretip üretmediği bilinemez. `FLOW_BELIRSIZ` hatası otomatik tekrarı keser, operatör çağrılır.
2. **URL'ler indirmeden önce kaydedilir.** `flow_bekleyen` yazıldıktan sonra indirme yarıda kalırsa yeni üretim istenmez, mevcut URL'ler yeniden kullanılır.
3. **TTS task id hemen saklanır.** Sonraki denemeler yeni ses üretmez, aynı task'ı sorgular.
4. **Kalıcı işlem izi (op lease).** Kredi harcayan istekten (`FLOW_URETIM`, `SESLENDIRME`) önce job'a kalıcı iz bırakılır. Worker istek ile sonucun kaydı arasında ölürse tik başında iz görülür: sonuç yine de kaydedilmişse iz temizlenir, kanıt yoksa otomatik tekrar durdurulur. İstemci tarafı hata verirse (catch çalışırsa) iz temizlenir — sıradan ağ hatası işi gereksiz durdurmaz.
5. **Deterministik IndexedDB anahtarları.** Görsel kayıtları `jobId + index` ile yazılır; tekrar denemede kopya birikmez.
6. **Render parmak izi.** Aynı girdilerle ikinci kez montaj istenirse mevcut MP4 yeniden kullanılır.

Claude ve Gemini bu kapsamda değildir: web oturumu üzerinden çalıştıkları için tekrar çağrılmaları para değil yalnızca zaman maliyetidir.

---

## 7. Medya Depolama

`chrome.storage` yalnızca metin ve küçük alanları tutar. Görsel ve ses **Blob** olarak IndexedDB'dedir (`yt_gorseller`).

Tamamlanan işlerin medyası **kasıtlı olarak otomatik silinmez** — "montajı yeniden kur" kredi harcamadan çalışabilsin diye. Temizlik yalnızca dashboard'daki "Biteni temizle" ile elle yapılır.

---

## 8. FFmpeg Yardımcısı

Uzantıdan **ayrı bir Node.js sürecidir**. Uzantıyı yeniden yüklemek helper'ı yeniden başlatmaz; `server.js` değişirse süreç elle yeniden başlatılmalıdır.

**Akış:** `/montaj/hazirla` (parmak izi kontrolü) → görseller ve ses ayrı ayrı yüklenir → `/montaj/{id}/tamamla` (render) → `/montaj/{id}/ilerleme` (canlı yüzde).

**Güvenlik:**
- Yalnızca `chrome-extension://` origin'lerine oturum anahtarı verilir; ilk yetkili origin'e kilitlenir. `EXTENSION_ID` verilerek daha sunucu başlamadan sabitlenebilir (önerilir).
- Origin göndermeyen yerel istekler de anahtar alabilir (uyarı loglanır). `STRICT_ORIGIN=1` ile kapatılır — uzantının render aldığı doğrulandıktan sonra açılmalıdır.
- Render ayarları (çözünürlük, fps, crf, preset, altyazı stili) sunucuda aralığa çekilir ve beyaz listeden geçirilir.
- `MAX_RENDER` (varsayılan 1) ile eşzamanlı ffmpeg süreci sınırlıdır.

**Encoder:** NVENC iki katmanlı doğrulanır (encoder listesi + tek karelik gerçek encode denemesi). Render sırasında NVENC düşerse montaj kaybedilmez, `libx264` ile otomatik yeniden denenir.

---

## 9. Test

```bash
npm test
```

Harici bağımlılık yok. Kapsam: `state.js` birleştirme/göç/kuyruk seçimi, helper ayar sınırlama ve parmak izi, Claude/Flow ayrıştırıcıları, VTT→SRT dönüşümü.

Kapsam dışı (canlı oturum gerektirir): Claude, Gemini, Flow, GenAIPro ve CapCut'ın gerçek uçları.

---

## 10. Bilinen Sınırlar

- ~~Zoom titreşimi~~ **çözüldü (v0.21.4).** `zoompan` crop koordinatlarını tam piksele yuvarladığı için kamera 2-3 kare durup 1 px sıçrıyordu. Zoom `perspective` filtresine taşındı: kayan noktalı koordinat + cubic interpolasyon ile alt piksel hareket. Ölçüm (ardışık kare PSNR yayılımı): zoompan 6.5 dB düzensiz → perspective 0.5 dB düzgün. Ayrıca 4x süpersampling gerekmediği için ~3.7x hızlı. Bedeli: azami zoom'da referansa göre ~1.8 dB daha yumuşak görüntü (perspective'in resampler'ı lanczos'tan yumuşak); süpersampling ve unsharp ile telafi denendi, ikisi de işe yaramadı.
- **Job storage.** Tüm `jobs` dizisi her güncellemede yeniden yazılır. Arşiv büyüdükçe yazma gecikmesi artar; iş başına ayrı anahtar veya IndexedDB'ye taşınması gerekir.
- **CapCut adaptörü** private frontend nesnelerine ve DOM'a bağlıdır; CapCut'ın küçük bir değişikliği bozar. Bu yüzden varsayılan montaj yolu FFmpeg'dir.
- **Gemini adaptörü** web uygulamasının belgelenmemiş iç ucunu kullanır. Özel Gem bağlamının gerçekten uygulandığı doğrulanmadı.
- **GenAIPro API anahtarı** `chrome.storage.local`'da düz metin tutulur.
