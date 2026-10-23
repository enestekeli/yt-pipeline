# YT Pipeline — Sistem Mimarisi

**Sürüm:** 0.52.2 · **Güncellendi:** 2026-08-30

Tarayıcı üzerinde çalışan, YouTube videosu üretim hattını uçtan uca yürüten bir **Chrome MV3 uzantısı** ve ona eşlik eden **yerel bir Node.js montaj servisi**. Tek kullanıcılı, operatör kontrollüdür: kritik noktalarda akış durur ve dashboard'dan onay bekler.

---

## 1. Amaç ve İlkeler

**Amaç:** Konu ver → senaryo yazılsın → kalite kontrolünden geçsin → başlık ve görsel promptları çıksın → Flow görselleri üretsin → GenAIPro seslendirsin → CapCut montajlasın (tek motor; FFmpeg render yolu 2026-10-15'te kaldırıldı).

**Tasarım ilkeleri:**

1. **Önce iç API, mecbur kalırsan DOM.** Siteler tıklama taklidiyle değil, tarayıcı oturumu üzerinden kendi iç API'lerine istek atılarak sürülür. DOM'a yalnızca API ile çözülemeyen adımlarda dokunulur.
2. **Worker her an ölebilir.** MV3 service worker'ı boşta kalınca öldürülür. Hafızada durum tutulmaz; her şey `chrome.storage`'da yaşar, her uyanışta oradan okunur.
3. **Çekirdek siteleri tanımaz.** Orkestratör yalnızca adaptör arayüzünü bilir. Yeni site desteği = yeni adaptör dosyası.
4. **Sözleşme tektir.** Durum adları, onay girdisi alanları ve mesaj şekilleri `lib/sozlesme.js`'te yaşar. Aynı bilgiyi iki yerde tutmak, bu projede defalarca sessiz hataya dönüştü (bkz. §15).
5. **İnsan onayı pipeline'ın parçasıdır.** Konu, kalite raporu, başlık, prompt, görsel ve video aşamalarında akış durur. Tam otomasyonun saçmalaması ve kredi israfı böyle engellenir.
6. **Kredi harcayan her adım idempotent olmalı.** Aynı iş iki kez ücretlendirilmemeli; belirsizlik varsa otomatik tekrar yerine operatör çağrılır.
7. **Kanal kimliği koddan çıkar.** Dil, kelime hedefi, görsel adedi ve kanal adresi ayarlardan gelir; promptlar yer tutucu kullanır (bkz. §12).

> **Not:** Telegram entegrasyonu kaldırıldı (v0.21.0). Onaylar yalnızca dashboard üzerinden verilir.

---

## 2. Genel Akış

```
Dashboard (dashboard/index.html) → konu girilir
        │
        ▼
┌──────────────── background.js (orkestratör, 1 dk'lık alarm) ────────────────┐
│                                                                             │
│  SIRADA → KONU_BULMA → ONAY_BEKLIYOR_KONU ◄── operatör 15 fikirden seçer    │
│                              │                                              │
│                              ▼                                              │
│  SENARYO_YAZILIYOR → GEMINI_KONTROL → GEMINI_ONAY_BEKLIYOR ◄── operatör     │
│                              │              └─► SENARYO_DUZELTILIYOR ─┐     │
│                              │                        ▲───────────────┘     │
│                              ▼                                              │
│  BASLIK_VE_PAKET → ONAY_BEKLIYOR_BASLIK ◄── operatör 20 öneriden 3 seçer    │
│                              │                                              │
│                              ▼                                              │
│  GORSEL_PROMPT → ONAY_BEKLIYOR_PROMPT ◄── operatör                          │
│                              │                                              │
│                              ▼                                              │
│  MEDYA_PLAN → FLOW_URETIM → ONAY_BEKLIYOR_GORSEL ◄── operatör storyboard    │
│                              │                                              │
│                              ▼                                              │
│  SESLENDIRME → ACIKLAMA_YAZILIYOR → ONAY_BEKLIYOR_VIDEO ◄── operatör        │
│                              │                                              │
│                              ▼                                              │
│  FFMPEG_MONTAJ  (motor: capcut — bkz. §9)                                   │
│                              │                                              │
│                              ▼                                              │
│                            TAMAM                                            │
└─────────────────────────────────────────────────────────────────────────────┘
```

Hata durumları: `HATA` (operatör "yeniden dene" der) ve `IPTAL`.
Ana akış dışı yan durumlar: `GORSEL_DEGISTIRME` (tek kare yeniden üretimi) ve `EK_GORSEL_YAZILIYOR` (storyboard'a sahne ekleme). İlerleme çubuğu sırası yoktur ama `TUM_DURUMLAR`'a dahildirler.

---

## 3. Dosya Düzeni

```
yt-extension/
├── manifest.json           # MV3, action tıklaması dashboard'u açar
├── background.js           # Orkestratör: mesaj kanalı + durum makinesi + retry (~2200 satır)
├── sabit-kimlik.pub        # Sabit uzantı kimliğinin açık anahtarı (format günü manifest'e yazılır)
├── lib/
│   ├── sozlesme.js         # TEK KAYNAK: durumlar, onay girdileri, mesaj tipleri, DAG
│   ├── orkestra.js         # Karar çekirdeği: hata sınıfı, tekrar politikası, op-lease kanıtı
│   ├── state.js            # Job modeli, chrome.storage, birleştirme, şema göçü
│   ├── ayarlar.js          # Ayar birleştirme (alan bazlı, yıkıcı olmayan)
│   ├── yasam.js            # Duraklat / devam et — fren pedalının TEK KAYNAĞI
│   ├── saglayici.js        # Adım → sağlayıcı yönlendirmesi (tek sağlayıcı: Claude; telemetri + Prompt Merkezi etiketi)
│   ├── workflow.js         # WorkflowDefinition: kanalın adım sırası (yalnız veri)
│   ├── workflow-engine.js  # Pinli kanal workflow'unu çözer; eski durum yürütmesini tek kapıdan geçirir
│   ├── job-context.js      # JobContext: kanal alanları işin pinli snapshot'ından, makine alanları canlı
│   ├── kanal-istemci.js    # Kanal profilini diskten tazeleme + iş arşivi yazımı (yardımcı üzerinden)
│   ├── anahtarlar.js       # API anahtarları: tek kaynak disk (kanallar/<kanal>/secrets), storage önbellek
│   ├── disk-duzenleme.js   # İş klasöründeki duzenle.json → jobPatch (saf)
│   ├── mcp-kopru.js        # Claude Code köprüsü, uzantı tarafı (uzun yoklama, izinli komutlar, iş özeti)
│   ├── analiz.js           # MCP "analiz" aracının motoru — YouTube Analytics/Data/Reporting, yalnız okuma
│   ├── growth-record.js    # Growth Record V1 — render sonrası öğrenme kaydı (saf)
│   ├── growth-analytics.js # Growth Record'un analytics güncelleyicisi
│   ├── konu-kapsami.js     # Konu adımının sağlayıcıdan bağımsız parçaları (avoid kapsülü, ###FIKIR### ayrıştırıcı)
│   ├── baslik-kontrol.js   # Başlık/kapak önerilerinin kanal kurallarıyla kontrolü (saf)
│   ├── gorsel-kontrol.js   # Görsel promptlarının Flow'a gitmeden önceki kural kontrolü (saf)
│   ├── prompt-zenginlestir.js # Görsel promptlarına deterministik ekler (karakter kartı, dönem ayrıntıları)
│   ├── essesli.js          # Eşsesli kelime taraması — seslendirme öncesi uyarı
│   ├── telaffuz.js         # Telaffuz sözlüğü: TTS metnine okunuş yazımı, altyazıda geri dönüş (saf)
│   ├── ifade-tarama.js     # Senaryodaki kanal ifade kurallarının taraması (kurallar kanalın senaryo promptundan)
│   ├── content-intelligence.js # Evidence Pack / Research / Narrative sözleşmeleri
│   ├── evidence-acquisition.js # Canlı kanıt edinimi: model aday bulur, uygulama doğrular
│   ├── flow-url.js         # Flow proje adresi çözümleme kuralları (ayar ekranları + adaptör)
│   ├── sayfa-istek.js      # Uzun sayfa isteklerini kısa çağrılarla yürütür (worker 5 dk sınırı)
│   ├── kayit-listesi.js    # Sınırlı, yalnız-ekle kayıt listesi (akış kaydı, telemetri)
│   ├── format.js           # Kanal formatı: dil, kelime aralığı, görsel adedi
│   ├── promptlar.js        # Düzenlenebilir prompt şablonları + kanal yer tutucuları
│   ├── artifact.js         # Çıktı bağımlılık takibi: stale işaretleme, freshness guard
│   ├── rewind.js           # Adıma dönüş politikası ve maliyet tablosu
│   ├── sahneplan.js        # SRT cue'larını görsellere dağıtan sahne planı (sağlayıcısız)
│   ├── render-plan.js      # VideoRenderPlan — motordan bağımsız render sözleşmesi
│   ├── provider-runtime.js # Adımın sağlayıcısı/adapteri/oturumu/context'i — TEK çözümleme
│   ├── step-runtime.js     # StepRuntime: adımların orkestratörden aldığı DEĞİŞMEZ nesne
│   │                       #   (state, ücretli işlem izi, indirme, onay, geçiş, zamanlama)
│   ├── parsers.js          # Başlık/fikir/SRT/VTT ayrıştırıcıları, scene plan onarımı
│   ├── gorseldb.js         # IndexedDB: görsel ve ses Blob'ları
│   ├── saglik.js           # Sağlayıcı canary'leri — kredi harcamadan canlı sözleşme testi
│   ├── telemetri.js        # Sessiz üretim kaydı (prompt sürümü, sağlayıcı, süre, hata)
│   ├── bildirim.js         # Onay kapısı bildirimi + uzantı rozeti
│   ├── paralel.js          # Sınırlı eşzamanlılık havuzu (indirme/yükleme)
│   └── log.js              # Akış kaydı
├── adapters/
│   ├── claude.js           # Konu, senaryo, kalite, başlık, görsel promptları, açıklama (claude.ai iç API)
│   ├── flow.js             # Görsel üretimi (Google Flow) — sekme, kayıt, kurtarma, indirme
│   ├── flow-rpa.js         # Flow arayüzü otomasyonu (sayfa içinde çalışır; üretim tıklaması, sonuç okuma)
│   ├── flow-rpc.js         # Flow BOQ batchexecute protokolü (MAIN world; kimlik bilgisi sayfada kalır)
│   ├── evidence-dogrulayici.js # Kaynak doğrulama istemcisi (ağ işi yardımcıda)
│   ├── youtube-analytics.js # YouTube Analytics/Data/Reporting istemcisi (OAuth, yalnız okuma)
│   ├── ses.js              # GenAIPro TTS + altyazı (VTT→SRT, kelime zamanları)
│   ├── youtube.js          # Kanal başlıkları (konu tekrarını önlemek için)
│   ├── helper-istemci.js   # Yerel yardımcı ortak istemcisi (port, token, 401, timeout)
│   ├── ffmpeg.js           # Yardımcı ses işleri (yerel test TTS, parçalı ses birleştirme)
│   └── capcut.js           # CapCut Desktop montaj motoru — extension tarafı
├── steps/                  # Üretim adımları: iş mantığı background'dan ÇIKARILMIŞ hâli
│   ├── registry.js         # StepRegistry: adım kataloğu + eski durum → adım eşlemesi
│   ├── legacy-state.js     # Eski durum makinesi → generic adım kimliği (göç borcunun tek yeri)
│   ├── topic-step.js       # KONU_BULMA + "farklı fikirler"
│   ├── research-step.js    # Araştırma artifact'ı (iki fazlı; şu an hiçbir kanalın workflow'unda yok)
│   ├── narrative-step.js   # Anlatı planı (şu an hiçbir kanalın workflow'unda yok)
│   ├── script-step.js      # SENARYO_YAZILIYOR + SENARYO_DUZELTILIYOR (uzunluk bekçisi)
│   ├── quality-step.js     # Kalite raporu, [KRİTİK]/[UYARI] sayımı, karar ayrıştırma
│   ├── package-step.js     # Başlık önerileri + A/B/C paketi
│   ├── visual-step.js      # Görsel promptları, kare sayısı, x2 çoğaltma + çapa hizası
│   ├── media-step.js       # MEDYA_PLAN, FLOW_URETIM, görsel onay kapısı
│   ├── audio-step.js       # Yerel/ücretli TTS, task kalıcılığı, altyazı yoklama
│   ├── description-step.js # YouTube açıklaması + bölümler
│   └── render-step.js      # Video onay kapısı, sahne planı, CapCut motoru
├── referans/               # Gömülü stil referansı: stil-referansi.png (bkz. §12.1)
└── dashboard/              # ANA ARAYÜZ: kontrol, ayarlar, promptlar, iş içeriği, sağlık

ffmpeg-helper/              # Ayrı Node.js süreci — uzantıyla birlikte yeniden başlamaz
├── server.js               # HTTP servisi: CapCut draft, ses, kanal profili, köprü (CommonJS, ~1700 satır)
├── package.json            # type: commonjs (kök 'module' olduğu için gerekli)
├── kur.bat                 # Windows kurulum (Node/ffmpeg kontrolü, admin ister)
├── start.bat               # Genel başlatma + EXTENSION_ID / STRICT_ORIGIN açıklamaları (kanallar kendi baslat-helper.bat'ını kullanır)
├── kanal.js                # Kanal profili diskte (ayarlar.json + secrets/anahtarlar.json); storage önbellek
├── mcp-kopru.js            # Claude Code köprüsü, yardımcı tarafı: komut kuyruğu + uzun yoklama
├── mcp/sunucu.js           # MCP sunucusu (Claude Code başlatır, .mcp.json) — yt-pipeline araçları
├── evidence.js             # Kaynak doğrulayıcı — modelin bulduğu adayları ağdan doğrular
├── uzanti-kimligi.js       # Uzantı kimliği hesabı (klasör yolu / sabit anahtar) + kabul edilen kimlikler
├── kimlik-sabitle.js       # Sabit kimliğin açık anahtarını manifest'e yazar (format günü, aşama 2)
├── tts_yerel.py            # Yerel test seslendirmesi (edge-tts, kelime düzeyi SRT) — kredi harcamaz
├── native-host/            # Paneldeki "Yardımcıyı başlat" düğmesi: Chrome yerel mesajlaşma sunucusu + kurulumu
└── capcut/                 # CapCut Desktop draft üretimi (bkz. §9.3)
    ├── taslak.js           # Draft üreticisi — ŞABLON KLONLAMA yöntemi
    ├── sema-yama.js        # CapCut şema yaması — şablonu yeni CapCut sürümüne arayüzsüz taşır
    ├── zamanlama.js        # Draft zamanlama denetimi ve düzeltmesi (kare/altyazı kayması)
    ├── cikis.js            # Bitiş ekranı çıkışı hesapları (saf)
    ├── stil.js             # Altyazı stilini CapCut native alanlarına çevirir
    ├── altyazi.js          # Altyazı segmentleri (phrase / active_word) — saf
    ├── kimlik.js           # İş kimliği ve hazırlık parmak izi — saf
    ├── surum.js            # CapCut sürüm uyum denetimi (MAJOR.MINOR.PATCH)
    ├── katalog.js          # Yerel efekt katalogu (rp.db) — SALT OKUNUR
    ├── export-izle.js      # Export çıktısını yakala ve DOĞRULA
    ├── kurulum.js          # Kurulum doktoru — yeni makinede ilk çalıştırılacak araç
    ├── sablon-cikar.js     # (geliştirme) Şablonu CapCut'tan çıkar, kişisel veriden arındır
    ├── draft-diff.js       # (geliştirme) İki draft'ı karşılaştır — şema ölçümü
    ├── stil-onizleme.js    # (geliştirme) 7 preset için 10 sn'lik önizleme projesi
    └── sablon/             # Referans CapCut projesi (draft_content.json vb.)

test/                       # Bağımlılıksız test koşucusu — `npm test`
```

---

## 4. Durum Makinesi

| Durum | Bekleyen | Sonraki |
| --- | --- | --- |
| `SIRADA` | — | `KONU_BULMA` |
| `KONU_BULMA` | Claude (KİLİTLİ) | `ONAY_BEKLIYOR_KONU` |
| `ONAY_BEKLIYOR_KONU` | operatör (15 fikirden 1 seçer: 5 benzer / 5 farklı / 5 viral) | `SENARYO_YAZILIYOR` |
| `SENARYO_YAZILIYOR` | `senaryo` sağlayıcısı (vars. Claude) | `GEMINI_KONTROL` |
| `GEMINI_KONTROL` | Claude — kalite kontrolü (durum adı tarihsel) | `GEMINI_ONAY_BEKLIYOR` (rapor temiz olsa da) |
| `GEMINI_ONAY_BEKLIYOR` | operatör | `BASLIK_VE_PAKET` veya `SENARYO_DUZELTILIYOR` |
| `SENARYO_DUZELTILIYOR` | senaryo sağlayıcısı | `GEMINI_KONTROL` (düzeltilmiş metin tekrar denetlenir) |
| `BASLIK_VE_PAKET` | Claude (KİLİTLİ), senaryoyla AYNI sohbette — 20 öneri: 10 proje analizi + 10 özgün, her biri EN karşılığı + 2 kapak yazısıyla | `ONAY_BEKLIYOR_BASLIK` |
| `ONAY_BEKLIYOR_BASLIK` | operatör (20 öneriden 3 seçer: A/B/C) | `GORSEL_PROMPT` |
| `GORSEL_PROMPT` | Claude (KİLİTLİ — referans görseller projede) | `ONAY_BEKLIYOR_PROMPT` |
| `ONAY_BEKLIYOR_PROMPT` | operatör | `MEDYA_PLAN` |
| `MEDYA_PLAN` | — (full_flow'da anında geçer) | `FLOW_URETIM` |
| `FLOW_URETIM` | Flow (gruplar hâlinde, oran limitli) | `ONAY_BEKLIYOR_GORSEL` |
| `ONAY_BEKLIYOR_GORSEL` | operatör | `SESLENDIRME` |
| `SESLENDIRME` | GenAIPro | `ACIKLAMA_YAZILIYOR` |
| `ACIKLAMA_YAZILIYOR` | Claude — tek açıklama + SRT'den bölümlendirme | `ONAY_BEKLIYOR_VIDEO` |
| `ONAY_BEKLIYOR_VIDEO` | operatör (altyazı stili burada seçilir) | `FFMPEG_MONTAJ` |
| `FFMPEG_MONTAJ` | CapCut: yardımcı draft'ı kurar, operatör Export'a basar, MP4 yakalanır (durum adı tarihsel) | `TAMAM` |
| `HATA` | operatör | yeniden dene veya sil |

### Adım yürütme modeli

```
Legacy State  →  StepRegistry  →  StepRuntime  →  Step
```

`background.js` bir üretim durumuna geldiğinde artık switch'e bakmıyor: `steps/registry.js`
durumu sahibi adıma çeviriyor ve işleyiciyi ortak yürütme nesnesiyle çağırıyor. Switch'te
yalnızca orkestratörün kendi işleri kaldı (kuyruğa alma, operatör seçimi, onay kapıları,
yan durumlar).

**WORKFLOW ADIMI != RUNTIME DURUMU.** Bir adım birden çok eski duruma karşılık gelebilir
(`script` → yazım + düzeltme, `media` → plan + üretim + onay, `render` → onay kapısı +
montaj). Eski durum adları migration borcu; yeni kod adım kimliğine (`topic`, `script`, …)
dayanmalı. Sözleşme testi her akış durumunun ya bir adıma ya da `ORKESTRATOR_DURUMLARI`'na
ait olduğunu — ve ikisine birden ait olmadığını — doğrular.

**StepRuntime kuralı:** yalnızca EVRENSEL yürütme yeteneği taşır — state, geçiş, onay,
ücretli işlem izi, sağlayıcı yürütme, telemetri, zamanlama, indirme. Kanal/iş kuralı
(persona, thumbnail kuralları, kanal politikaları) runtime'a GİRMEZ; ChannelContext ve
kanal paketinden gelir. Aksi hâlde `background.js` monolitinden `StepRuntime` monolitine
geçmiş oluruz. Bu kural testle korunuyor.

Sabitler: `MAX_DENEME = 3` hızlı deneme, `MAX_BUYUK = 6` soğuma turu (`background.js`); `FLOW_GRUP = 3` görsel/istek, `FLOW_GRUP_ARALIK_MS = 10 sn` istekten isteğe (`steps/media-step.js`). Zamanlama bütçeleri TEK KAYNAKTAN — `lib/step-runtime.js` → `ZAMANLAMA`: ses için `sesAzamiBeklemeMs = 30 dk`, altyazı için `altyaziAzamiBeklemeMs = 12 dk`, montajda `altyaziKurtarmaSuresiMs = 6 dk` kurtarma penceresi, yoklama `sesPollAralikMs = 15 sn`. Adımlar bunları `runtime.zamanlama` üzerinden okur; ikinci bir yerel varsayılan tanımlamak yasak (biri değişince diğeri sessizce ıskalanıyordu).

---

## 5. Durum Yönetimi (`lib/state.js`)

### 5.1 Birleştirme (merge)

Okunan her job'a görünmez bir **taban kopyası** eklenir. `kaydet()` job'ı körlemesine yazmaz; yalnızca çağıranın tabandan beri **gerçekten değiştirdiği** alanları en güncel kayda uygular. Uzun süren bir background adımı ile ekranda yapılan düzenleme birbirinin alanlarını ezmez.

Tüm yazmalar tek bir Promise kuyruğundan geçer (`kilitli()`), böylece `oku → değiştir → yaz` yarışları engellenir.

**İki anahtar (2026-10-23).** Açık işler `jobs`, TAMAM/IPTAL işler `jobs_bitmis` anahtarında. Tek dizide 21 bitmiş işle değer 15 MB'a çıkmıştı (en büyük alanlar `kelime_zamanlari`, `medya_plan`, `channelSnapshot`); her `kaydet`/okuma bu 15 MB'ı taşıyor, Flow grupları arasında 15-30 sn kaybediliyordu. Sıcak yol (`tik`, `kaydet`, `bul`, `acikJoblar`) yalnız açık işlere dokunur; `tumJoblar` (konu/başlık geçmişi, analiz, panel) ikisini birleştirir. Biten iş `kaydet` sırasında arşive, montaj ↺ ile geri çağrılan iş açığa taşınır. HATA açık sayılır (yeniden denenir). Panel arşivi önbellekte tutar, yalnız `jobs_bitmis` değişince yeniden okur.

**Geçmiş diskten (2026-10-24).** Konu tekrar kontrolü (mekanizma geçmişi) ve başlık kalıbı sınırı geçmişi `kanalIstemci.gecmisliJoblar()` ile okur: depodaki işler + diskteki iş arşivinde (`kanallar/<kanal>/isler`, helper `GET /kanal/:k/gecmis`) olup depoda olmayanlar. Analizin tutma düşüşü → cümle eşleşmesi, iş depoda yoksa videonun başlığını arşivdeki başlıklarla (A/B/C dahil) eşleyip kelime zamanlarını oradan alır (`GET /kanal/:k/is-kelime`). "Biten işleri temizle" böylece geçmiş kaybettirmez.

**Kural:** Hiçbir ekran `chrome.storage.local`'a doğrudan job yazmaz. İş düzenleme sayfası `jobPatch` mesajı gönderir, background `state.kaydet()` ile birleştirir. Yazılabilir alanlar `JOB_PATCH_ALANLARI` ile sınırlıdır; `altyazi_stili` (onayVer ile atomik), `montaj_revizyon` ve `final_video` (sistem invariant'ı) bilerek dışarıdadır.

### 5.2 Şema göçü

Güncel sürüm: **6**.

| Göç | Ne yapar |
| --- | --- |
| 0→1 | Sonradan eklenen alanların varlığını garanti eder |
| 1→2 | Bozuk `op` izini atar, geçerli izi KORUR (çift kredi koruması) |
| 2→3 | Emekliye ayrılan `CAPCUT_*` durumlarını `FFMPEG_MONTAJ`'a taşır |
| 3→4 | Takılı `duzeltiliyor` bayrağını `SENARYO_DUZELTILIYOR` durumuna dönüştürür |
| 4→5 | Artifact bağımlılık takibi için `artifacts:{}` ekler |
| 5→6 | Medya stratejisini (`medya_stratejisi.mod = full_flow`) gerçek şema değerine taşır |

Her job `schemaVersion` taşır. Okuma yolunda eksik göçler sırayla uygulanır ve bir kez diske yazılır. Bir adım patlarsa hata yukarı fırlar ve job o sürümde kalır — yarım göç edilmiş kaydı "güncel" işaretlemek, o göçün bir daha hiç çalışmaması demekti.

> **`CAPCUT_*` göçü (2→3) SİLİNMEZ.** Adı yanıltıcı: CapCut motoru geri geldi (bkz. §9), ama bu göç eski `CAPCUT_MONTAJ`/`CAPCUT_EXPORT` **durum adları** içindir ve o adlar bugünkü durum makinesinde yok. Kullanıcı `chrome.storage`'ında hâlâ o durumda iş olabilir; göç kaldırılırsa durum makinesi onları hiç ilerletmez. `test/state.test.js` bunu korur.

### 5.3 Kuyruk seçimi

`aktifJob()` önce **gerçekten ilerleyebilecek** işi seçer. Operatör girdisi bekleyen ve o girdiyi henüz almamış iş atlanır (`atilBekliyor`) — böylece onay bekleyen bir iş arkasındaki kuyruğu kilitlemez. Girdi geldiği anda iş yeniden sıraya girer.

### 5.4 Fren pedalı (`lib/yasam.js`)

`duraksatildi` bayrağı alarm tik'inin önünde durur. Uzantı yüklendiğinde/başlatıldığında fren **çekili** gelir (yarım kalmış adım kendiliğinden devam etmesin). Freni yalnızca "Devam ettir" bıraktığı sürece sistem sessizce ölüyordu: operatör konu seçiyor, iş doğru duruma geçiyor ama alarm duraklatılmış olduğu için hiçbir şey olmuyordu.

**Kural:** Pipeline'ı ilerleten her operatör mesajı `ilerlet()`ten geçer ve önce `devamEt()` çağırır. Hangi mesajların ilerlettiği `ILERLETEN_MESAJLAR` listesindedir; `renderIptal`/`jobIptal` bilerek dışarıdadır (onlar DURDURUR).

---

## 6. Sağlayıcı Yönlendirmesi (`lib/saglayici.js`)

Tek sağlayıcı var: **Claude** (claude.ai web oturumu). Gemini yolu 2026-10-14'te tamamen kaldırıldı — `adapters/gemini.js`, ayar alanları, sağlık canary'si ve manifest izni dahil. Eski kanal profillerinde kalan "gemini" seçimi Claude'a düşer. Durum ve alan adları (`GEMINI_KONTROL`, `gemini_notu`, `geminiKontrol` prompt anahtarı, artifact adı `gemini`) şema göçü riski yüzünden tarihsel adlarıyla duruyor; ekranda Claude yazar.

Yapı yine de korunuyor: telemetri (adım + sağlayıcı + model) ve Prompt Merkezi'nin "bu prompt kime gidiyor" bilgisi (`promptHedefi`) buradan okunur; yeni bir sağlayıcı eklenirse yönlendirme buradan yapılır.

Metni yazan sağlayıcının kaliteyi de denetlemesi "ikinci göz" değerini azaltır; bu bilinçli bir operatör kararı (2026-10-14: her adımı Claude üretsin, kalite kontrolünde "kapalı" seçeneği de yok).

---

## 7. Kredi Koruması

Bu hattın en pahalı hatası, aynı ücretli işin iki kez çalışmasıdır. Korumalar:

> **Kural:** Kredi harcayan HER kod yolu `calisiyor` kilidi + op-lease altında olmalıdır — yalnız `tik()` değil. Storyboard'daki tek kare yenileme (`gorselDegistir`) bu kuralın dışında kaldığı için çift harcama riski taşıyordu (v0.21.5'te kapatıldı).

1. **Flow belirsiz sonuç.** İstek zaman aşımına uğrarsa sunucunun üretip üretmediği bilinemez. `FLOW_BELIRSIZ` hatası otomatik tekrarı keser, operatör çağrılır.
2. **URL'ler indirmeden önce kaydedilir.** `flow_bekleyen` yazıldıktan sonra indirme yarıda kalırsa yeni üretim istenmez, mevcut URL'ler yeniden kullanılır.
3. **TTS task id hemen saklanır.** Sonraki denemeler yeni ses üretmez, aynı task'ı sorgular.
4. **Kalıcı işlem izi (op lease).** Kredi harcayan istekten (`FLOW_URETIM`, `SESLENDIRME`, `GORSEL_DEGISTIRME`) önce job'a kalıcı iz bırakılır. Worker istek ile sonucun kaydı arasında ölürse tik başında iz görülür: `opTamamlandiMi()` kanıt arar — kanıt varsa iz temizlenir, yoksa otomatik tekrar durdurulur. İstemci tarafı hata verirse iz temizlenir; sıradan ağ hatası işi gereksiz durdurmaz.
5. **Deterministik IndexedDB anahtarları.** Görseller `gorsel:jobId:gen:idx` ile yazılır; tekrar denemede kopya birikmez, `gen` (regen sayacı) eski kuşakları ayırır.
6. **Render parmak izi.** Aynı girdilerle ikinci kez montaj istenirse mevcut MP4 yeniden kullanılır.
7. **Freshness guard.** Montajdan önce `renderGirdileriGuncelMi()` her aktif karenin promptunun hash'iyle eşleştiğini doğrular. Kısmi yeniden üretim (90→80 prompt, ilk 40 yenilendi, kalan 50 eski blob) sessizce yanlış MP4 üretiyordu.

Claude bu kapsamda değildir: web oturumu üzerinden çalıştığı için tekrar çağrılmaları para değil yalnızca zaman maliyetidir.

Hata sınıflandırması (`lib/orkestra.js`) bu korumanın karar çekirdeğidir. Adaptörler hata türünü mesaj metnine gömülü işaretlerle bildirir — sayfa bağlamı → `executeScript` → worker zincirinde araya giren her katman Error nesnesini düzleştirir, mesaj metni ise korunur.

| Sınıf | İşaret | Davranış |
| --- | --- | --- |
| `BELIRSIZ` | `FLOW_BELIRSIZ`, `SES_BELIRSIZ` | Dur, operatörü çağır. Op izi KORUNUR. |
| `SES_DURDUR` | `SES_TASK_GECERSIZ`, `SES_ZAMAN_ASIMI`, `SES_ALTYAZI_YOK` | Otomatik ilerleme/render durur |
| `OTURUM` | `oturum` | Sayaç ilerletmeden bekle; giriş yapılınca devam |
| `KOTA` | `quota`, `exhausted`, `rate limit` | Hızlı deneme yok, doğrudan soğuma turu |
| `GENEL` | — | İki kademeli tekrar: 3 hızlı → 6 soğumalı tur |

Sıra önemlidir: bir mesaj birden çok desene uyabilir (oturum düşmesi metninde "quota" geçebilir); en pahalı sonucu olan sınıf önce gelir.

---

## 8. Artifact Bağımlılık Sistemi (`lib/artifact.js`)

Çıktılar **silinmez, stale işaretlenir** — `invalid ≠ deleted`. Her artifact hangi girdi revizyonundan üretildiğini `source{}` ile taşır.

Bağımlılık DAG'ı `sozlesme.js → INVALIDASYON_DAG`'da yalnızca **doğrudan kenarlarla** yazılır; `invalidate()` BFS ile tüm torunları stale yapar, geçişlilik elle yazılmaz.

```
senaryo ──► gemini ──► baslik          (gemini = kalite raporu artifact'ı; ad tarihsel)
   │          └─────► gorselPromptlar ──► images ──► mp4
   └──────► ses ──► altyazi ──► mp4
                        └────► aciklama
```

- **Kural:** görsel değişimi sesi etkilemez — ses senaryodan üretilir, bu kenar yoktur.
- **Index seviyesi:** tek bir prompt metni düzenlenirse yalnızca o karenin `images[i]` kaydı stale olur; `gorselPromptlar` bu yolda BFS'e sokulmaz, aksi halde tek prompt düzenlemesi bütün kareleri birden çöpe atardı.
- **`stale` yalnızca üretim BİTTİĞİNDE temizlenir** (`uretildi()`), yenileme başladığında değil.
- Aynı metinle tekrar "Kaydet" denirse hash değişmediği için `rev` artmaz — yalancı invalidasyon önlenir.
- Artifact takibi başlamadan üretilmiş eski işler (`artifacts.images` yok) freshness guard'dan pass-through geçer.

**"Buradan yeniden üret":** `ARTIFACT_YENILE_DURUM` her artifact adını başlatılacak duruma eşler; `images` ve `altyazi` özel akışla işlenir.

**Rewind (`lib/rewind.js`):** `adimaDon` mesajıyla pipeline'ın herhangi bir aşamasına güvenli dönüş. Her politika `maliyet` alanı taşır ki UI ücretli adımlar için onay dialog'u gösterebilsin; `job.op` varsa rewind reddedilir (yarım kalmış ücretli işlem ikinci krediye yol açmasın). Retry sayaçları ve onay bayrakları her rewind'da ortak sıfırlanır.

---

## 9. Montaj: CapCut (tek motor)

Montaj yalnız **CapCut Desktop** ile yapılır. FFmpeg render yolu (ve `capcutUyumsuzsaFfmpeg` ayarı) 2026-10-15'te kaldırıldı; `render_motoru` alanı eski işlerle uyum ve ekran için yine `capcut` yazılır. ffmpeg/ffprobe yardımcıda yalnız ses ölçümü, parçalı ses birleştirme ve bitiş ekranı medyası (`cikis.png` / `cikis-ses.mp3`) için kullanılır.

Durum adı `FFMPEG_MONTAJ` **bilerek** değişmiyor — şema göçü riski. İleride büyük durum temizliğinde `VIDEO_MONTAJ`'a geçilecek.

Neden CapCut: aynı iş (80 görsel / 5 dk / 1080p30) FFmpeg yolunda 238,7 sn, CapCut'ta 30 sn sürüyordu (~8×) ve operatör timeline'da kurgu yapabiliyor. Bedeli: tam otomatik değil — operatör Export'a basar, MP4 otomatik yakalanır (§9.3).

### 9.1 Render aşamaları

`render_asama` bir UI etiketi değil, **restart sonrası karar veren gerçek lifecycle durumu**: worker ölüp iş yeniden ele alındığında "neredeydik" sorusunu bu alan cevaplar. Yalnızca gerçekten kalıcılaşan aşamalar listede — tek tik içinde geçilen ara adımlar listede dursaydı, restart sonrası karşılaşılabilecek bir durum varmış izlenimi verirdi.

- `hazirlik` → `medya_yukleniyor` → `export_bekliyor` → `cikti_yaziliyor` → `tamam`

### 9.2 Ortak render planı (`lib/render-plan.js`)

`VideoRenderPlan` **ne istendiğini** taşır, nasıl render edileceğini değil: kaç aktif sahne, hangi SRT, hangi sahne planı, hangi çıktı ayarı. Süreler, kare sayıları ve altyazı segmentleri **planın içinde yoktur** — yardımcı onları tek zamanlama kaynağından (`timingPlani` + scene plan) türetir.

Extension zamanlama hesaplamaz: iki ayrı hesap aynı iş için farklı sahne süreleri üretirdi (FFmpeg yolu varken bu ayrım iki motoru aynı plana bağlıyordu).

`aktifIndeksler()` render'a giren kareleri verir — `gorsel_promptlar.length` değil, çünkü hariç bırakılanlar montaja hiç girmez. `capcutIsAnahtari()` (`adapters/capcut.js`) montaj revizyonunu içerir: ↺ ile yeniden kurulan montaj **ayrı bir iştir**, yoksa önceki turun çıktısı yeni turun sonucu sanılır.

### 9.3 CapCut yolu — şablon klonlama

CapCut draft şeması **belgelenmemiş** ve sürümle değişiyor (tek bir video material'ında 59 alan, segment 7-8 yardımcı materyale bağlı, geçişler effect önbelleği yolu taşıyor). Bu yüzden şema spec'ten yazılmıyor: CapCut'ın kendi ürettiği referans proje (`capcut/sablon/`) şablon alınıp nesneleri klonlanıyor. Bir segmentin bağlı olduğu her şey tek demet olarak serileştirilip içindeki her UUID yenileniyor; çapraz referanslar kendiliğinden tutarlı kalıyor.

CapCut güncellenince şablon **arayüzsüz** taşınır (`sema-yama.js`): CapCut'ın yeni sürümle yeniden yazdığı bir projeden yalnız eklenen/silinen anahtar kuralları türetilip şablona uygulanır. Yama reddedilirse elle yol şablonu yenilemektir (`sablon-cikar.js`). İki durumda da `taslak.js` değişmez.

**Sürüm guard'ı (`surum.js`).** Uyum denetimi hazırlığın en başında, **hiçbir medya yüklenmeden** yapılır. Uyumsuz sürümde üretilen draft ya hiç açılmaz ya da daha kötüsü yanlış açılır — ve bunu ancak tüm kredi harcandıktan, görseller ve ses üretildikten sonra, projeyi elle açtığında görürsün. Uyumsuzlukta iş **medya yüklenmeden** `CAPCUT_ENGEL` ile durur ve çözüm adımlarını söyler (otomatik tekrar yok). Sürüm **okunamazsa** akış durmaz (kurulum yolunu okuyamamak şemanın bozulduğu anlamına gelmez) ama akış kaydına uyarı yazılır.

**Draft'a dokunmama kuralı.** Proje zaten kuruluysa ve girdiler değişmemişse `/olustur` çağrılmaz. Koşulsuz çağırmanın iki gerçek zararı var: (1) operatörün elle yaptığı düzenlemeler silinir — bu motoru seçmenin yarısı odur, (2) `/olustur` proje damgasını tazeler, operatörün çoktan aldığı gerçek export bayat sayılır. MV3'te worker ölüp adım tekrarlanması olağan olduğu için bu yola sürekli giriliyordu.

**Sözleşme — taklit edilmemeli.** CapCut'ta akış `hazırla → yükle → PROJE hazır → operatör Export → MP4 yakalanır`. `projeKur()` dönünce iş **bitmiş değildir** ve hiçbir yerde MP4 döndürmez. Bu ayrım korunmazsa orkestratör işi TAMAM'a çeker ve operatör hiç export etmeden video "hazır" görünür.

**Export yakalama (`export-izle.js`).** CapCut'ın Windows'ta headless render API'si yok; operatör Export'a basar. Ama çıktıyı **proje adıyla** kaydeder ve proje adını biz belirliyoruz — dosya otomatik bulunur, UI otomasyonuna girilmez. İki kırılgan nokta karşılanır: export klasörü (operatör seçiyor, aday klasörler taranır) ve yazım süresi (boyut iki ardışık yoklamada aynı kalmadan doğrulamaya geçilmez). Doğrulama şart: export ayarlarını operatör seçiyor, CapCut varsayılanı 720p'ye düşürebiliyor ve kuyrukta birden çok iş varken yanlış projeyi export etmek çok olası.

**Efekt katalogu (`katalog.js`).** CapCut indirdiği her efekti kendi SQLite kataloğunda tutuyor (`%LOCALAPPDATA%/CapCut/User Data/Cache/ressdk_db/<hane>/rp.db`). Efekt arayüzdeki adıyla aranır, kimlik elle yazılmaz. **Kırmızı çizgi: bu veritabanına asla yazılmaz** — CapCut'ın kendi durumu, bozarsak kullanıcının kurulumunu bozarız; salt okunur açılır, kilitliyse kopyası okunur. Yalnızca **paketi diskte olan** efektler listelenir (katalogda 597 animasyon var, indirilmiş olan 8): listede görünüp seçilince çalışmayan bir efekt, hatayı operatörün üstüne yıkmak olurdu.

**Medya izi (`medyaIzi`).** Helper "bu medya değişti mi?" sorusunu bu değerle cevaplar; değişmişse diskteki bayat dosyaları siler ve üretilmiş projeyi geçersiz kılar. İçine yalnızca medyayı belirleyen şeyler girer — **render ayarları girmez**, çünkü ayar değişimi medyayı bayatlatmaz, yalnızca draft'ı etkiler ve onu helper kendi izinde zaten izler. Başlık da girmez: başlık değişince projenin geçersizleşmesi ve operatörün düzenlediği draft'ın çöpe gitmesi anlamsız olurdu.

**Altyazı stili (`stil.js`).** Alan adları capcut-cli'ın (MIT) draft-schema belgelerinden alındı, sonra bizim CapCut 9.3 şablonumuzda tek tek doğrulandı: belgelenen 23 alanın 22'si şablonda gerçek değerlerle duruyor — tahmin değil, iki bağımsız kaynakta eşleşen ölçüm. CapCut stili iki yerde tutar (`materials.texts[]` temel stil, `content.styles[]` aralık bazlı stil); ikisi birden yazılmazsa CapCut ekranda birini, export'ta diğerini kullanabiliyor.

Belgelenmemiş alanlar tahminle değil **kontrollü diferansiyel ölçümle** çözülüyor (`draft-diff.js`): CapCut'ta tek bir şeyi değiştir, iki draft'ı karşılaştır, yalnızca değişen alanları oku.

### 9.4 Yardımcı sunucu (`ffmpeg-helper/server.js`)

Uzantıdan **ayrı bir Node.js sürecidir**. Uzantıyı yeniden yüklemek helper'ı yeniden başlatmaz; `server.js` değişirse süreç elle yeniden başlatılmalıdır.

Uçlar:

```
GET  /health                     → ayakta mı, ffmpeg var mı, origin tanısı
GET  /session                    → kısa ömürlü Bearer token

POST /capcut/hazirla             → parmak izi + SÜRÜM UYUMU (medyadan ÖNCE)
POST /capcut/:id/gorsel/:n       → tek görsel
POST /capcut/:id/ses             → ses
POST /capcut/:id/olustur         → draft üret
GET  /capcut/:id/durum           → proje_yok | bekleniyor | yaziliyor | gecersiz | hazir
GET  /capcut/katalog             → diskte paketi olan efektler

POST /ses/parca, /ses/birlestir  → parçalı TTS sesini ffmpeg concat ile tek mp3 yapar
POST /tts, GET /tts/:id.mp3      → yerel test seslendirmesi (edge-tts, kredi harcamaz)
POST /evidence/dogrula           → kaynak doğrulama
GET  /kanal, /kanal/:k/...       → kanal profili, iş arşivi, disk düzenlemeleri, referans dosyaları
POST /kanal/:k/anahtarlar        → API anahtarları (yalnız POST, token + uzantı Origin'i)
/mcp/uzanti/*, /mcp/claude/*     → Claude Code köprüsü (mcp-kopru.js; uzun yoklama)
```

Uzantının yardımcıya giden bütün çağrıları tek istemciden geçer (`adapters/helper-istemci.js`): aynı port, aynı token, aynı 401-yenileme ve zaman aşımı. Hatalar adaptör etiketiyle (`capcut:`, `ffmpeg:`, `ses:`) döner ki akış kaydından hangi katmanın patladığı görünsün. CapCut iş kimliği `sha256("capcut:"+jobId)`.

**Güvenlik:**
- Yalnızca `chrome-extension://` origin'lerine oturum anahtarı verilir; ilk yetkili origin'e kilitlenir. `EXTENSION_ID` verilerek daha sunucu başlamadan sabitlenebilir (önerilir).
- Origin göndermeyen yerel istekler de anahtar alabilir (uyarı loglanır, sayaç `/health`'ten okunur). `STRICT_ORIGIN=1` ile kapatılır — uzantının render aldığı doğrulandıktan sonra açılmalıdır.
- Host başlığı doğrulanır; render ayarları (çözünürlük, fps, zoom, geçiş süresi, altyazı stili) sunucuda aralığa çekilir ve beyaz listeden geçirilir.

**Altyazı:** 7 preset (`classic, youtube_bold, documentary, impact, box, minimal, neon`), 2 animasyon (`none, fade`), 2 mod (`phrase, active_word`). `active_word` konuşulan kelimeyi vurgular ve kelime zamanları gerektirir; yoksa `phrase`'e düşer. Segmentler `capcut/altyazi.js`'te saf fonksiyonlarla üretilir, CapCut alanlarına `capcut/stil.js` çevirir. Preset/animasyon/mod listeleri `lib/sozlesme.js` ile sunucu sabitleri arasında `test/sunucu.test.js` tarafından karşılaştırılır.

**Render iptali** iki katmanlıdır: RAM'deki işaret kümesi + kalıcı `job.render_iptal` bayrağı. Zincirin **her adımı** arasında sınanır (hazırlık, medya yükleme, export bekleme): eskiden iptal yalnız son halkayı kesiyordu ve operatör "durdur" dediğinde yükleme arka planda sürüyordu.

---

## 10. Medya Depolama

`chrome.storage` yalnızca metin ve küçük alanları tutar. Görsel ve ses **Blob** olarak IndexedDB'dedir (`yt_gorseller`). Anahtar formatı `gorsel:jobId:gen:idx` (artifact takibinden önceki kayıtlarda `gorsel:jobId:idx`), ses için `ses:jobId`.

Tamamlanan işlerin medyası **kasıtlı olarak otomatik silinmez** — "montajı yeniden kur" kredi harcamadan çalışabilsin diye. Temizlik yalnızca dashboard'daki "Biteni temizle" ile elle yapılır ve **yalnızca `TAMAM`/`IPTAL`** işleri siler; `HATA` hariçtir, çünkü kredi harcanmış medya içerebilir — silmek için açık onay gerekir.

---

## 11. Gözlemlenebilirlik

### 11.1 Sağlık canary'leri (`lib/saglik.js`)

Bu sistemin kodu sağlam olsa bile çalışması üç harici servisin iç API'sine bağlı (claude.ai, Google Flow, GenAIPro). Onlar bir çerez adını, bir alan adını ya da bir ucu değiştirdiğinde biz ancak akışın ortasında — senaryo yazılmış, görseller üretilmiş, kredi harcanmış olarak — öğreniyoruz.

**Bu yaşandı: Flow'un adresi belirsizleşti ve görsel üretimi tamamen durdu.** Google, Flow için `flow.google.com` alan adını açtı; `labs.google/fx/tools/flow/project/<id>` de canlı kaldı. İlk düzeltme "adres taşındı" varsayıp sekmeyi `flow.google.com`'a sabitledi — ve kırılmayı derinleştirdi.

Ölçüm (2026-09-05, oturumsuz tarayıcı):

| Adres | `/api/auth/session` | `/fx/api/auth/session` |
|---|---|---|
| `labs.google/fx/tools/flow/project/<id>` | 200 + **HTML** (yumuşak 404) | 200 + **JSON** ✅ uygulama burada |
| `flow.google.com/project/<id>` | 200 + **HTML** | 200 + **HTML** |

Üç ders çıktı:

1. **JETON SAYFADAN AYRILDI — asıl düzeltme bu.** Kök sebep adres tahmini değil, jetonun sayfa bağlamında göreli `fetch` ile aranmasıydı: bu, bearer'ı "sekme hangi alan adına düşerse"ye bağlıyordu. Artık bearer service worker'da, manifest host izniyle doğrudan hâlâ canlı olan oturum ucundan alınıyor (`OTURUM_UCLARI`); sayfaya yalnızca sayfada YAPILABİLECEK işler kaldı (grecaptcha ve XHR). Sekmenin alan adı jetonu artık **etkilemiyor**. Yan fayda: enjekte edilen fonksiyon dış kapsamı göremediği için üç yerde kopyalanmak zorunda olan `oturumAl` yardımcısı tamamen silindi. `test/ayarlar.test.js` jetonun sayfaya geri sızmasını engelliyor.
2. **`flow.google.com` ile `labs.google/fx` AYNI uygulama değil.** Yeni ön yüz bir BOQ/Angular uygulaması (`boq-labs-ai-sandbox.AiSandboxAngularFrontend`, `WIZ_global_data`); eskisi Next.js + NextAuth. NextAuth'un `api/auth/session` ucu yeni ön yüzde **hiç yok** — sekme oraya düşünce jeton bulunamıyordu. Sekme adresi yine de bir aday listesi (`FLOW_PROJE_URLLERI`), ama artık yalnızca **grecaptcha'lı bir sayfa** aranıyor; canary hangi ön yüzde olduğumuzu adıyla yazıyor.
3. **HTTP 200 "uç çalışıyor" demek değil.** Her iki tuzak da (yeni ön yüzün kabuğu ve labs'ın yumuşak 404'ü) 200 + `text/html` döndürüyor. Yalnızca duruma bakan kontrol bunları ayrıştırmaya kalkıyor ve gerçek sebebi gizliyordu; `oturumBearerAl` artık **JSON içerik tipi şart koşuyor**. Canary de jeton ile sayfayı AYRI AYRI raporluyor: "jeton ✓ ama sayfa ✗" ile "giriş düşmüş" bir daha aynı cümleye sıkışmasın.

**Kural: hiçbir canary kredi harcamaz ve içerik üretmez.** Yalnızca kimlik/şekil doğrular: Flow'da görsel üretilmez, Claude'a mesaj gönderilmez, TTS başlatılmaz.

Canary'ler (kanal profili, Claude, Flow, GenAIPro, yerel yardımcı, YouTube Analytics) paralel koşar — her biri sekme açabildiği için sıralı yapmak dakikalar sürerdi — ve her biri 25 sn zaman sınırlıdır. Sonuç üç durumlu: yeşil / sarı (uyarı) / kırmızı. **Sağlık ile kapasite ayrıdır:** düşük TTS bakiyesi servisin bozuk olduğu anlamına gelmez, `tumu`yu düşürmez ama operatöre görünür.

Not: `Promise.race` zaman aşımında sonucu yok sayar ama alttaki canary'yi durdurmaz; geç gelen sonucun ekranı bozmaması dashboard'daki kuşak sayacıyla engellenir.

### 11.2 Telemetri (`lib/telemetri.js`)

Sessiz kayıt: arayüzü yok, otomatik karar vermez. Amaç ileride "hangi konfigürasyon daha iyi çalışıyor" sorusunu sorabilmek — o gün geldiğinde bugünkü üretimleri geri getiremeyiz. Analiz ekranını bugün yazmıyoruz, sadece veriyi kaybetmiyoruz.

Kaydedilen: adım, sağlayıcı, model, prompt sürümü, jobId, süre, hata, çıktı **uzunluğu + hash + 120 karakter önizleme**. Kaydedilmeyen: üretilen tam metin (senaryo 25 bin karakter; storage'ı şişirir ve zaten job'da duruyor). Son 500 kayıt tutulur.

`promptSurum` prompt metninin hash'idir — elle sürüm numarası tutmak, promptlar arayüzden düzenlenebildiği için kaçınılmaz olarak kayardı. Deney birimi "sağlayıcı + model + prompt" olduğu için model de kaydedilir. Sağlayıcıya özgü sarmalayıcılar (şablonda görünmeyen ama isteğe giren metinler) imzaya girer; girmeseydi biri sarmalayıcıyı değiştirdiğinde prompt sürümü aynı görünür ve karşılaştırma yalan söylerdi.

Telemetri **asla üretimi bozmaz**: yazılamazsa sessizce geçer.

---

## 12. Kanal Kimliği ve Taşınabilirlik

Sistem tek bir kanala gömülü değil; kanal düzeyi bilgiler ayarlardan gelir.

| Bilgi | Nerede | Ekran | Yer tutucu |
| --- | --- | --- | --- |
| Dil | `ayarlar.format.dil` | Prompt Merkezi | `{dil}` |
| Kelime hedefi | `ayarlar.format.kelimeMin` / `kelimeMax` | Ayarlar + Prompt Merkezi | `{kelimeMin}`, `{kelimeMax}` |
| Görsel adedi | `ayarlar.format.gorselAdet` | Ayarlar + Prompt Merkezi | `{gorselAdet}` |
| Anlatıcı kimliği (persona) | `ayarlar.format.persona` | Prompt Merkezi | `{persona}` |
| Kanal adresi | `ayarlar.youtube.kanalUrl` | Ayarlar | — |
| Prompt şablonları | `ayarlar.promptlar.<anahtar>` (override) | Prompt Merkezi | — |

Varsayılanların **tek kaynağı `lib/format.js → VARSAYILAN`**'dır; dashboard onu import eder, kendi kopyasını tutmaz. Üç ayrı yerde sabit `"Almanca"` dururken ayar kutusu boş bırakılan her yol sessizce eski dile düşüyordu.

**Persona neden merkezi.** Senaryo promptu (müşterinin birebir metni) anlatıcıya kendini tanıtmasını hiç istemiyor — ama Claude proje bağlamında referans kanalların stil analiz dokümanı duruyor ve o dokümanda örnek persona isimleri geçiyor. İsim verilmezse model oradan bir isim ödünç alıyor: v0.52'de tam bu yüzden bir video kendini "doctor Aries Smith" diye tanıttı — bu, referans alınan **gerçek ve aktif bir YouTube kanalının** (Dr. Ares Senior) kendi kimliğiydi, taklit/impersonation riski taşıyordu. `{persona}` artık senaryo promptuna açık bir korumayla giriyor ("kendini tanıtırken YALNIZCA bu ismi kullan, projedeki başka kanalların isimlerini kullanma") ve `senaryoDuzelt()` düzeltme turunda da aynı kısıt tekrarlanıyor — kalite raporu sonrası düzeltmeye giren bir metin de sızıntıyı miras almasın diye.

Yer tutucular `promptlar.al()` içinde **merkezden** doldurulur. Her çağrı yerinde tek tek geçirmek, başka kanala geçerken 13 ayrı yeri hatırlamak demekti; ayarlardaki dil değişince tüm promptlar kendiliğinden uyar. `promptlar.hepsi()` bilerek doldurmaz: editörde ham şablon görünmeli ki operatör `{dil}` yer tutucusunu görsün ve isterse kendi override'ında sabitlesin.

Varsayılanlar yalnızca `lib/format.js`'te durur, `promptlar.js` onları tekrarlamaz — o dosya tam olarak "iki yer ayrı varsayılan tutunca biri eskide kalıyor" sorunu için yazılmıştı.

Başlık ayrıştırıcısında `_KANAL` etiketi kullanılır (`BASLIK_KANAL`, `KAPAK1_KANAL`); eski `_DE` etiketi de **kabul edilmeye devam eder**, çünkü operatörün Prompt Merkezi'nde kayıtlı şablonları hâlâ onu yazıyor olabilir ve ayrıştıramamak başlık önerilerinin sessizce boş gelmesi demek. (`_DE` bir dil değil alan adıydı: "kanalın dilindeki başlık".)

Kanal URL'sinin **hiçbir yerde** kodda gömülü varsayılanı yoktur: ayar boşken sessizce eski kanalın videolarını taramak, yeni kanalın konu önerilerini yanlış geçmişe göre üretmek olurdu — `adapters/youtube.js` açık hata verir. Ekranlarda bu kolaylığın geri sızmasını `test/ayarlar.test.js` engeller (kaynak taraması: kodda `youtube.com/@…` sabiti aranır). Önbellek de kanal kimliğiyle etiketlidir (`basliklarKanalV3`); kanal değişince eski başlıklar yedek olarak bile kullanılmaz.

Dashboard'daki **"Konu geçmişini sıfırla"** yeni kanala geçerken eski kanalın önerilmiş konu listesini temizler; yoksa eski kanalın fikirleri yeni kanalda da yasaklı kalır.

**Yeni makineye taşıma:** yollar zaten homedir/env üzerinden çözülüyor, mutlak yol sorunu yok. Kırılan iki şey var ve ikisi de sessiz — CapCut sürüm uyumsuzluğu (iş medya yüklenmeden durur; şema yaması çoğu zaman kendiliğinden çözer) ve indirilmemiş efektler (seçim listesi boş görünür). `npm run capcut-kurulum` ikisini de adıyla söyler.

**Prompt varsayılanları dile bağımsız yazılır.** Somut örnekler: kalite kontrolündeki hitap tutarlılığı maddesi artık Almancaya özgü `du/Sie` demiyor, `{dil}` dilinde resmî/samimi ayrımı varsa onu soruyor; başlık promptu İngilizce karşılığı yalnızca kanal dili İngilizce değilken istiyor (aynı metni iki kez yazdırmamak için). Başlık ayrıştırıcısı boş `_EN` alanını zaten tolere ediyor, ekran da boşsa hiç göstermiyor.

### 12.1 Gömülü stil referansı

Flow üretiminde her prompta bir **stil referans görseli** eklenir; görsellerin tonu, dokusu, ışığı ve renk paleti büyük ölçüde bu tek dosyadan gelir. Dosya uzantıyla birlikte paketlenir: `yt-extension/referans/stil-referansi.png`.

Çözüm sırası: (1) ayarlarda elle verilen media ID(ler), (2) gömülü dosyanın seçili Flow projesine yüklenmiş hâli. `flow.referansMediaId = "-"` ile tamamen kapatılır.

**Sıra önemlidir: önce dosya, sonra cache.** Yüklenen media ID'si proje başına önbelleğe alınıyor; eskiden bu önbellek dosyaya bakılmadan dönüyordu ve kanal değiştirirken sessiz bir tuzaktı — gömülü referans silinse ya da yenisiyle değiştirilse bile, o projeye bir kez yükleme yapılmışsa Flow eski referansı kullanmaya devam ediyordu. Promptlar yeni kanalı anlatırken görseller eski kanalın estetiğinde çıkıyor, hiçbir yerde hata görünmüyordu.

Önbellek artık dosyanın kimliğiyle (`iz`) etiketli: dosya değişince iz değişir, kayıt düşer, yenisi yüklenir. Dosya **yoksa** önbelleğe hiç bakılmaz — dosyayı silmek "bu referansı artık kullanma" demenin en doğrudan yolu, önbellek onu geri getirmemeli. Fazladan bir yükleme kredi harcamaz; yanlış referansla üretim yapmaktan her zaman ucuzdur.

Dosya adı **tek yerde** tanımlıdır (`flow.js → REFERANS_DOSYA_ADI`) ve iki ekranın yardım metni onu anlatır; üçünün tutarlılığını `test/ayarlar.test.js` denetler. Eski kanalın dosya adı tam olarak bu üç yere yayılmıştı ve kanal değişince üçü birden yalan söyledi.

### 12.2 Kanal arşivi ≠ proje içeriği

Bu ikisi uzun süre aynı şeydi (claude.ai projesi kanalın kendi geçmişiyle doluydu) ve kod bunu varsayıyordu. Artık ayrılar:

- **Kanal arşivi** — `adapters/youtube.js`'in kanal sayfasından kazıdığı, GERÇEKTEN YAYINLANMIŞ videolar. Amacı tek: Claude aynı konuyu ikinci kez önermesin.
- **Proje içeriği** — claude.ai projesine elle eklenen malzeme. Model alınan kanalların transkriptleri, stil analizleri, referans görseller olabilir. Bunlar **örnek alınacak** malzemedir, yasaklanacak değil.

Ayrım kodda iki yerde karşılığını buluyor:

1. **Boş kanal ≠ başarısız tarama.** İkisi de boş liste döndürdüğü sürece, henüz hiç video yayınlamamış bir kanalda her turda *"tarama başarısız — Claude kanal geçmişini GÖRMEDEN fikir üretecek"* uyarısı düşüyordu. Uyarı yalan, üstelik gerçek bir tarama arızası da aynı metinle geldiği için ayırt edilemiyordu. Sayfa katmanı artık `{ok, videolar, hata}` döndürüyor: başarı ama sıfır video ayrı bir durum, `bilgi` seviyesinde loglanır. Boş sonuç **önbelleğe alınmaz** — ilk video yüklendiğinde 12 saat görünmemesi, bu listenin önlemek için var olduğu tekrara kapı açardı.

2. **Tekrar yasağı yalnızca kanal arşivine uygulanır.** `konu` isteğinin boş dalı *"projede zaten var olan videolarla benzer fikir ÖNERME"* diyordu — proje artık referans kanalları taşıdığı için bu cümle, tam da örnek alınması istenen malzemeyi yasaklıyordu; üstelik yalnızca kanal boşken, yani **ilk videoda**. Artık her iki dalda da projenin referans malzeme içerebileceği açıkça söyleniyor, yasak yalnızca yayınlanmış videolara uygulanıyor.

`test/state.test.js` üç durumu da koruyor: boş kanal bilgi düşürür, gerçek arıza uyarı düşürür, boş sonuç önbelleğe yazılmaz.

### 12.3 Görsel promptu neden kısa — stil nereden geliyor

Görsel promptları `parsers.gorselPromptlariAyristir()` ile ayrıştırılıyor ve ayrıştırıcı **satır başına tek prompt** kabul ediyor (`/^\d+[.)]/`). Devam satırları sessizce düşer. Yani her sahnenin promptu **tek satır** olmak zorunda.

Bu, stil tarifinin nereye yazılacağını belirliyor. Referans stil tarifi paragraflar dolusu (tahta dokusu, tebeşir tanesi, üç renk kuralı, harf biçimi, ışık, vinyet); bunu 45 sahnenin her birine tekrarlamak iki duvara birden çarpıyor: satır sınırı ve tek Claude cevabına ~11.000 kelime sığmaması.

Çözüm iş bölümü: **değişmez görünüş stil referans görselinden, değişen içerik prompt metninden.** Referans zaten her prompta ekleniyor (§12.1) — tam olarak bunun için var. Prompt yalnızca kadrajı, diyagramı, tahtaya yazılacak metni ve vurgulanacak kelimeyi taşıyor; sonunda kısa bir çapa cümlesi (üç renk, temiz çizgi, sınıf ışığı) kalıyor. Sahne başına ~80 kelime, 45 sahne ≈ 3.600 kelime — senaryo üretimiyle aynı mertebe.

**Takasın bedeli:** referans görsel yoksa tutarlılık dayanağını kaybeder. Bu yüzden `referans/stil-referansi.png` bu kanal için isteğe bağlı değil, gereklidir.

---

## 13. Test

```bash
npm test                 # 475 test, harici bağımlılık yok
npm run helper           # yardımcıyı başlat (ffmpeg-helper/server.js)
npm run capcut-kurulum   # CapCut kurulum doktoru — yeni makinede İLK bu
npm run capcut-e2e       # CapCut uçtan uca senaryosu (16 kontrol)
./paketle.sh             # testler + sözdizimi + manifest kontrolü, sonra dist/*.zip
```

Kapsam: sözleşme sapması (ekran ↔ orkestratör), orkestratörün karar çekirdeği (hata sınıfı, tekrar politikası, op-lease kanıtı), `state.js` birleştirme/göç/kuyruk seçimi, ayar birleştirme, artifact DAG'ı ve freshness guard, rewind politikaları, sahne planı zamanlaması, helper güvenlik katmanı (Host/origin/token) ve ayar sınırlama, Claude SSE bütünlüğü, GenAIPro task sınıflandırması, Flow ayrıştırıcıları, VTT→SRT dönüşümü, CapCut durum makinesi ve draft üretimi, render iptali zincirinin tamamı.

Kapsam dışı (canlı oturum gerektirir): Claude, Flow ve GenAIPro'nun gerçek uçları; CapCut Desktop'ın gerçek export'u.

---

## 13.1 Canlı kanıt edinimi — manuel smoke test

Birim testler ağ katmanını enjekte eder; **CI internete çıkmaz.** Gerçek uçtan uca akışı
doğrulamak operatörün işi ve tek seferlik:

1. Helper'ı başlat: `npm run helper` (uç: `POST /evidence/dogrula`).
2. Chrome'da Claude.ai oturumu açık olsun; kanal Dr. Ernest olsun.
3. Kanal ayarında `evidencePolicy.autoAcquire` açık (varsayılan: açık).
4. Yeni iş aç, konu olarak zararsız bir tanesini seç:
   `orthostatic hypotension immediately after standing in adults over 60`
5. Akış kaydında sırayla şunlar görünmeli:
   - `N aday kaynak bulundu → doğrulanıyor`
   - `kanıt edinimi: M kaynak doğrulandı, K reddedildi`
   - `research artifact üretildi (… , S kaynak)`
6. Doğrulama: `job.evidencePack.sources` içindeki canlı kaynaklarda
   `provenance: "fetched_url"`, `verified: true`, `locator` gerçek bir DOI/PMID/URL olmalı.

Doğrulayıcıyı tek başına denemek için (helper açıkken):

```bash
curl -s -X POST http://127.0.0.1:8765/evidence/dogrula -H "Content-Type: application/json" -H "Authorization: Bearer $(curl -s http://127.0.0.1:8765/session | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).token')" -d '{"adaylar":[{"tempId":"c1","doi":"10.1161/HYP.0000000000000236"},{"tempId":"c2","pmid":"38205630"},{"tempId":"c3","url":"http://127.0.0.1/x"}]}'
```

`c3` **PRIVATE_ADDRESS** ile reddedilmeli — reddedilmiyorsa SSRF koruması devrede değildir.

Üretilen araştırma çıktıları ve smoke test kaynakları `kanallar/<kanal>/evidence/`
altına **yazılmaz**; orası kalıcı kanal korpusu ve yalnız elle beslenir.

---

## 14. Bilinen Sınırlar

- **Job storage.** Açık işler dizisi (`jobs`) her güncellemede yeniden yazılır; bitmiş işler ayrı anahtarda olduğu için bu birkaç iş kadardır (§5.1). Arşiv (`jobs_bitmis`) yine tek dizi: geçmiş isteyen okumalar (konu/başlık, analiz) onu bütün okur. İş başına anahtar ya da IndexedDB daha ileri adım.
- **`flow_foto` medya stratejisi yarım.** `MEDYA_MODLARI` sözleşmede tanımlı, `MEDYA_PLAN` durumu ve şema göçü hazır, ama adım `flow_foto` seçilirse "medya araştırma adapteri henüz hazır değil" diye hata veriyor. Bugün yalnızca `full_flow` çalışır.
- **Görsel promptunun metin üreticisine bağımlılığı.** Yeni `gorsel` şablonu her karede tebeşirle yazılmış metin istiyor. Görsel üreticisi uzun metinde harf hatası yapabilir; prompt bu yüzden başlığı 10 kelimeyle, liste maddelerini 4 kelimeyle sınırlıyor. Hatalı yazılan kareler operatörün storyboard'dan tek tek yenilemesini gerektirir (Flow kredisi harcar).
- **Flow'un medya CDN'i ve API host'u doğrulanmadı.** Sayfa adresi artık çalışma anında ölçülüyor (§11.1), ama üretim ucu (`aisandbox-pa.googleapis.com/v1/projects/<id>/flowMedia:batchGenerateImages`) ile görsellerin indirildiği host (manifest'te `flow-content.google`) canlı oturumda **yeniden doğrulanmadı**. İkisi de taşınmış olabilir. Belirti ve nerede görüneceği: üretim ucu taşındıysa akış kaydında "Flow üretim ucu bulunamadı (HTTP 404)"; CDN taşındıysa üretim başarılı görünür ama indirme "3 deneme" ile düşer — o durumda kayda yazılan `cdn: <host>` değeri manifest'e eklenmelidir.
- **API anahtarları** diskte düz metin: `kanallar/<kanal>/secrets/anahtarlar.json` (gitignore'da; `chrome.storage` yalnız önbellek). Dosya izinleri kullanıcı hesabına bağlı.
- **CapCut efektleri makineye bağlı.** Katalogdan seçilen animasyon başka bilgisayarda indirilmemiş olabilir; helper şablondakine düşer ve akış kaydına uyarı yazar (operatör bunu görmezse "seçtim ama olmadı" der).
- **Kurulum betikleri Windows'a özgü.** `kur.bat` ve `start.bat` cmd betiği; macOS/Linux karşılığı yok.
- **`supports` cümlesi deterministik doğrulanmıyor — bu en büyük açık.** Doğrulayıcı kaynağın var olduğunu kanıtlıyor, ama modelin "bu kaynak şunu söylüyor" beyanının makalede gerçekten geçtiğini kanıtlamıyor. Yani aşırı spesifik bir mekanizma (ör. "şarküteri eti 5-7 günden sonra tyramine üzerinden tansiyonu yükseltir ve yaşlılarda belirginleşir") gerçek bir DOI'ye iliştirilip `supported` görünebilir. Kapatan şey kod değil, üç katmanlı savunma: senaryo promptundaki EVIDENCE BOUNDARY, QC'nin cümle düzeyinde olgu sınırı kapısı (madde 0) ve `evidence-standard` policy'sindeki post-script factual recheck. Kalıcı çözüm bu recheck'i gerçek EvidencePack'e karşı çalışan sert bir kapıya çevirmektir; yeni bir crawler mimarisi DEĞİL.
- **Canlı kanıt edinimi "erişilebilirlik" doğrular, doğruluk değil.** `verified: true`, kaynağın *var olduğu ve gerçekten alındığı* anlamına gelir — bilimsel sonucun doğrulandığı değil. Yayının konuyu gerçekten desteklediğine dair karar hâlâ modelin `supports` beyanına ve kanal kanıt politikasına dayanır; kod bunu kanıtlamaz.
- **Web araması modelin kararına bağlı.** Edinim promptu canlı arama talep eder ama tetiklenmeyi garanti edemez (belgelenmemiş tool payload'ı uydurulmuyor). Model hafızadan uydurursa adaylar doğrulamada elenir — yani sessiz kalite kaybı değil, görünür bir ret olur; ama o turda kanıt gelmez ve `requireLiveWebResearch` açıksa adım durur.
- **DOI/PMID doğrulaması yalnızca çözülebilirliğe bakar.** `doi.org` ve PubMed 200 dönüyorsa kabul edilir; makalenin geri çekilmiş (retracted) olup olmadığı kontrol edilmez.

---

## 15. Sapma (drift) Dersi

v0.22.0'a kadar yaşanan hataların büyük çoğunluğu tek bir sınıftandı: **aynı sözleşme birden çok yerde elle tekrarlanıyor, biri değişince diğeri sessizce kopuyordu.** Somut örnekler:

| Kopukluk | Sonuç |
| --- | --- |
| `secilen_baslik` ↔ `secilen_basliklar` | Başlığı seçilmiş iş kuyrukta hiç işlenmiyordu |
| dashboard `baslik` ↔ background `basliklar` | Başlık seçimi her seferinde reddediliyordu |
| `baslik_alternatifler` (yazan yok) | Seçim ekranı boş render ediliyordu |
| `BASLIK_PAKETI` ekran haritalarında yok | İlerleme çubuğu 1. adıma geri sıçrıyordu |
| Ayarları 5 ayrı yer kilitsiz yazıyor | "Kaydet" tüm özel promptları siliyordu |
| Freni yalnızca "Devam ettir" bırakıyor | Onay verilen iş hiç ilerlemiyordu; sistem ölmüş görünüyordu |
| `format.dil` ayarı hiç okunmuyor | Dashboard'da dil seçeneği vardı, hiçbir etkisi yoktu |
| Prompt Merkezi'nde statik "Gemini" etiketi | Kalite Claude'a alınsa bile ekran "Gemini" yazıyordu |
| Montaj yolu ayarı hiçbir yerde okunmuyor | Seçim yapmak hiçbir şey değiştirmiyordu |

Bunların hiçbiri çalışma zamanında hata vermiyor — sessizce yanlış davranıyorlar. Bu yüzden `test/sozlesme.test.js` kaynak kodu tarar: ekranın gönderdiği her mesaj tipi background'da karşılanıyor mu, orkestratörün yazdığı her durum ekranların haritalarında var mı, jobPatch alanları izinli mi.

**Yeni bir durum, mesaj ya da ayar eklerken önce `lib/sozlesme.js` güncellenir.**
