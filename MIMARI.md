# YT Pipeline — Sistem Mimarisi

**Sürüm:** 0.1 (taslak) · **Tarih:** 2026-07-19

Tarayıcı üzerinde çalışan, YouTube videosu üretim hattını uçtan uca otomatikleştiren **tek bir Chrome extension**. Uzun vadede satılabilir bir ürün olarak tasarlanıyor; bu yüzden çekirdek ile site entegrasyonları baştan ayrıştırılmıştır.

---

## 1. Amaç ve İlkeler

**Amaç:** Konu başlığı ver → senaryo yazılsın → kontrol edilsin → görsel promptlar çıksın → videolar üretilsin → montajlansın. Kritik noktalarda onay telefondan (Telegram) verilsin.

**Tasarım ilkeleri:**

1. **Önce iç API, mecbur kalırsan DOM.** Siteler RPA tarzı tıklama ile değil, tarayıcı oturumu (cookie) üzerinden sitelerin kendi iç API'lerine `fetch` atılarak sürülür. DOM'a yalnızca API ile çözülemeyen tekil adımlarda dokunulur.
2. **Worker her an ölebilir.** Manifest V3 service worker'ı ~30 sn boşta kalınca öldürülür. Bu yüzden hafızada durum tutulmaz; her şey `chrome.storage`'da yaşar, her uyanışta oradan okunur.
3. **Çekirdek siteleri tanımaz.** Orkestratör yalnızca adapter arayüzünü bilir. Yeni site desteği = yeni adapter dosyası; çekirdeğe dokunulmaz.
4. **İnsan onayı pipeline'ın parçasıdır.** Prompt ve video aşamalarında akış durur, Telegram'dan onay bekler. Tam otomasyonun saçmalaması ve kredi israfı böyle engellenir.

---

## 2. Genel Akış

```
Kullanıcı (popup veya Telegram) → konu girer
        │
        ▼
┌─────────────────────── background.js (orkestratör) ───────────────────────┐
│                                                                           │
│  SIRADA                                                                   │
│    │  adapters/claude.js ── claude.ai iç API                              │
│    ▼                                                                      │
│  SENARYO_YAZILIYOR ──► GEMINI_KONTROL ──► GORSEL_PROMPT                   │
│                          │                      │                         │
│              adapters/gemini.js        adapters/claude.js                 │
│                                                 │                         │
│                                                 ▼                         │
│                                    ONAY_BEKLIYOR_PROMPT ◄──📱 Telegram    │
│                                                 │  ✅ onay                │
│                                                 ▼                         │
│                                          FLOW_URETIM                      │
│                                                 │  adapters/flow.js       │
│                                                 ▼                         │
│                                    ONAY_BEKLIYOR_VIDEO ◄──📱 Telegram     │
│                                                 │  ✅ onay                │
│                                                 ▼                         │
│                                         CAPCUT_MONTAJ                     │
│                                                 │  adapters/capcut.js     │
│                                                 ▼                         │
│                                              TAMAM ──📱 bildirim          │
└───────────────────────────────────────────────────────────────────────────┘
```

Reddedilirse (❌): durum bir önceki üretim adımına geri sarılır, yeniden üretilir.
Düzenlenirse (✏️): Telegram'dan yazılan metin doğrudan girdi olarak kullanılır.

---

## 3. Dosya Yapısı

```
yt-extension/
├── manifest.json            # MV3 kimlik + izinler
├── background.js            # Orkestratör (service worker)
├── lib/
│   ├── state.js             # Job modeli, kuyruk, chrome.storage erişimi
│   ├── telegram.js          # Telegram Bot API köprüsü (gönder + dinle)
│   └── log.js               # Hata/olay günlüğü (storage'a yazar)
├── adapters/
│   ├── claude.js            # Bölüm 1 & 3 — senaryo + görsel prompt
│   ├── gemini.js            # Bölüm 2 — kalite kontrol
│   ├── flow.js              # Bölüm 4 — video üretimi
│   └── capcut.js            # Bölüm 5 — montaj
└── popup/
    ├── popup.html           # Kontrol paneli
    └── popup.js
```

---

## 4. Bileşenler

### 4.1 manifest.json

```json
{
  "manifest_version": 3,
  "name": "YT Pipeline",
  "version": "0.1.0",
  "background": { "service_worker": "background.js", "type": "module" },
  "permissions": ["storage", "alarms"],
  "host_permissions": [
    "https://claude.ai/*",
    "https://gemini.google.com/*",
    "https://labs.google/*",
    "https://*.capcut.com/*",
    "https://api.telegram.org/*"
  ],
  "action": { "default_popup": "popup/popup.html" }
}
```

- `host_permissions`: background worker'ın bu sitelere kullanıcının cookie'leriyle `fetch` atabilmesini sağlar. CORS engeline takılmaz.
- `alarms`: worker'ın periyodik uyanma mekanizması.
- `storage`: tüm kalıcı durum.

### 4.2 Veri Modeli — Job

Her video tek bir JSON nesnesidir, `chrome.storage.local`'da yaşar:

```json
{
  "id": "job_20260719_001",
  "konu": "Osmanlı'da ilginç bir vaka",
  "durum": "ONAY_BEKLIYOR_PROMPT",
  "deneme": 0,
  "senaryo": "…",
  "gemini_notu": "…",
  "gorsel_promptlar": ["sahne 1 …", "sahne 2 …"],
  "video_urller": [],
  "final_video": null,
  "hata": null,
  "olusturuldu": "2026-07-19T14:00:00Z",
  "guncellendi": "2026-07-19T14:30:00Z"
}
```

**Durum makinesi:**

| Durum | Kim işler | Sonraki |
|---|---|---|
| `SIRADA` | orkestratör | `SENARYO_YAZILIYOR` |
| `SENARYO_YAZILIYOR` | claude adapter | `GEMINI_KONTROL` |
| `GEMINI_KONTROL` | gemini adapter | `GORSEL_PROMPT` |
| `GORSEL_PROMPT` | claude adapter | `ONAY_BEKLIYOR_PROMPT` |
| `ONAY_BEKLIYOR_PROMPT` | telegram (insan) | ✅ `FLOW_URETIM` / ❌ `GORSEL_PROMPT` |
| `FLOW_URETIM` | flow adapter | `ONAY_BEKLIYOR_VIDEO` |
| `ONAY_BEKLIYOR_VIDEO` | telegram (insan) | ✅ `CAPCUT_MONTAJ` / ❌ `FLOW_URETIM` |
| `CAPCUT_MONTAJ` | capcut adapter | `TAMAM` |
| `TAMAM` | — | — |
| `HATA` | insan (popup/telegram) | yeniden dene veya iptal |

### 4.3 background.js — Orkestratör

Tek desen: **uyan → oku → bir adım ilerlet → yaz → uyu.**

```js
chrome.alarms.create("tik", { periodInMinutes: 1 });

chrome.alarms.onAlarm.addListener(async () => {
  await telegram.guncellemeleriIsle();   // onay/red geldiyse durumları değiştir
  const job = await state.aktifJob();
  if (!job) return;
  try {
    await adimIlerlet(job);              // durum'a göre tek adım
    job.deneme = 0;
  } catch (e) {
    job.deneme += 1;
    job.hata = String(e);
    if (job.deneme >= 3) { job.durum = "HATA"; await telegram.hataBildir(job); }
  }
  await state.kaydet(job);
});
```

- Chrome worker'ı öldürse bile veri kaybı olmaz; sonraki alarm kaldığı yerden devam eder.
- Hata olan adım durumu değiştirmez → aynı adım otomatik yeniden denenir; 3 denemede `HATA`'ya düşer ve Telegram'a bildirilir.
- Aynı anda tek job işlenir (v1). Kuyruktaki diğerleri `SIRADA` bekler.

### 4.4 Adapter Katmanı

Her adapter aynı sözleşmeye uyar: **girdi al → iç API'ye fetch at → temiz çıktı döndür.** Orkestratör içlerini bilmez.

```js
// adapters/gemini.js — şablon
export async function kontrolEt(senaryo) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    credentials: "include",   // tarayıcıdaki mevcut oturum
    headers: HEADERS,
    body: buildPayload(senaryo)
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  return parseCevap(await res.json());
}
```

Site'ye özgü olan yalnızca `ENDPOINT`, `buildPayload`, `parseCevap`. Bunlar her site için bir defa DevTools → Network sekmesi incelenerek çıkarılır.

**Seçim katmanı (model + proje/Gem).** Her adapter, sabit tek bir modelle çalışmaz; kullanıcının hangi model (ör. Gemini 2.5 Pro, Claude Opus) ve hangi proje bağlamı (Gemini Gem, Claude Project) ile üreteceği seçilebilir olmalıdır — çünkü çıktı kalitesi doğrudan buna bağlıdır. İki mekanizma birlikte desteklenir:
- **Miras (varsayılan):** Adapter, ilgili sitede kullanıcının UI'dan seçtiği modeli/projeyi olduğu gibi kullanır. Kırılmaz, sıfır config.
- **Config'ten seçim:** `ayarlar` içinde site bazında seçim tutulur. Gemini için: `gemini.modelHeader` (belirli model için bir kez yakalanan `x-goog-ext-*` header'ı) ve `gemini.gemUrl` (proje/Gem sayfa URL'si). Boşsa miras davranışı geçerli.

Model/proje kimlikleri isteğin içinde kodludur (Gemini'da `x-goog-ext-525001261-jspb` header'ındaki hash model kimliğidir). Bu değerler koda sabitlenmez; config'ten gelir veya sekmeden miras alınır.

| Adapter | Görev | Zorluk tahmini |
|---|---|---|
| `claude.js` | Senaryo + görsel prompt üretimi | Kolay-orta |
| `gemini.js` | Senaryo kalite kontrolü | Kolay |
| `flow.js` | Prompt → video üretimi, hazır olunca URL alma | Zor (async üretim, bekleme/yoklama gerekir) |
| `capcut.js` | Klipleri birleştirme, ses/altyazı, dışa aktarma | Zor (dosya yükleme/indirme, proje formatı) |

Flow ve CapcCut'ta iç API yetmezse o tekil adım için content script (DOM) devreye girer — istisna olarak, kural olarak değil.

### 4.5 lib/telegram.js — Onay Kapısı

- **Gönderme:** `sendMessage` — prompt metinleri, video linkleri, hata bildirimleri. Onay adımlarında inline keyboard: ✅ Onayla · ❌ Reddet · ✏️ Düzenle.
- **Dinleme:** her alarm tikinde `getUpdates` (long-polling, offset takibi ile). Buton cevapları job durumunu değiştirir.
- Sunucu, webhook, domain gerekmez; extension doğrudan `api.telegram.org` ile konuşur.
- Bot token'ı ve chat id `chrome.storage.local`'da tutulur, popup'taki ayarlar bölümünden girilir. **Koda gömülmez.**
- **Ürünleşme notu:** Extension içindeki token, cihaz sahibi tarafından okunabilir. Kişisel kullanımda sorun değil (token zaten kullanıcının kendi botuna ait). Satış modelinde her müşteri kurulum sihirbazıyla **kendi botunu** oluşturur — token müşterinin cihazında, müşterinin botu için kalır. Ortak/merkezi bot istenirse backend proxy şarttır (bkz. Faz 6).

### 4.6 popup/ — Kontrol Paneli

- İş kuyruğu listesi: her job'ın durumu, hatası, süresi.
- "Yeni konu ekle" girişi (tek tek veya toplu).
- Ayarlar: Telegram token/chat id, alarm sıklığı.
- Asıl günlük kontrol Telegram'dan yapılır; popup ayrıntı/müdahale içindir.

---

## 5. Kısıtlar ve Riskler

| Risk | Etki | Önlem |
|---|---|---|
| MV3 worker ömrü | Uzun işlemler yarıda kalır | Durum makinesi + alarms deseni (bkz. 4.3) |
| İç API'lerin değişmesi | Adapter kırılır | İç API'ler resmi değildir; header/token/CSRF/payload her an değişebilir. Önlem: adapter izolasyonu, endpoint/payload tek dosyada, her adapter için DOM'a düşen plan-B. İleride uzaktan güncellenen config katmanı. **Bu, projenin ana riskidir — çekirdek değil, adapter'lar kırılır.** |
| Telegram token'ın istemcide durması | Satış modelinde token ifşası | v1: kullanıcı kendi botunu kurar, token kendi cihazında kendi botu için kalır. Merkezi bot gerekirse backend proxy (Faz 6) |
| Sitelerin ToS'u (otomasyon yasağı) | Hesap kısıtlanabilir | Kişisel kullanım ölçeğinde düşük risk; ürünleşmede dağıtım stratejisi ayrıca planlanacak |
| Chrome Web Store incelemesi | Yayın reddi | v1 unpacked/kendi kullanım; store stratejisi ürünleşme fazında |
| Oturum düşmesi (cookie süresi) | Adapter 401 alır | 401 yakalanınca Telegram'a "şu siteye tekrar giriş yap" bildirimi |
| Flow üretim süresi/kredisi | Bekleme + maliyet | Onay kapıları krediyi korur; Flow adapter'ı yoklama (polling) ile hazır olmayı bekler |

---

## 6. Yol Haritası

**Faz 1 — İskelet (siteden bağımsız, kırılmaz kısım):**
manifest + state.js + background.js döngüsü + telegram.js + basit popup. Adapter'lar sahte (mock) cevap döner; pipeline uçtan uca "kuru çalışır".

**Faz 2 — İlk gerçek adapter (DOĞRULAMA KAPISI):** Gemini (en kolay). DevTools'tan istek çıkarılır, adapter yazılır, gerçek kontrol akışı doğrulanır. **Kural: Gemini veya Claude'dan en az biriyle gerçek iç API fetch'i uçtan uca çalışmadan Faz 4-5'e geçilmez.** "İç API yaklaşımı pratikte işliyor mu" sorusunun cevabı bu fazda alınır; alınamazsa DOM plan-B'sine burada dönülür.

**Faz 3 — Claude adapter:** Senaryo + görsel prompt üretimi gerçek olur. Bu noktada 1-2-3. bölümler tamamen canlıdır.

**Faz 4 — Flow adapter:** Video üretimi. Async yoklama, kredi yönetimi, video URL toplama.

**Faz 5 — CapCut adapter:** Montaj ve dışa aktarma. Gerekirse content script desteği.

**Faz 6 — Ürünleşme (minimal backend bu fazda girer):**
Satış için sunucusuz mimari yetmez; küçük bir backend kaçınılmaz olur. Kapsamı:
- **Lisans doğrulama** (kim, hangi sürümü, kaç cihazda kullanıyor)
- **Uzaktan adapter config'i** — endpoint/payload/seçici tanımları sunucudan güncellenir; site değişince store incelemesi beklemeden düzeltme dağıtılır. **Yalnızca veri indirilir** (endpoint, header şablonu, seçici, timeout, feature flag) — asla çalıştırılabilir kod. MV3'ün uzaktan kod yasağı ve store politikası bunu zaten zorunlu kılar; adapter mantığı extension paketinde kalır, config sadece parametre sağlar
- **Ayar senkronizasyonu / kullanıcı yönetimi**
- (Gerekirse) merkezi Telegram botu için token proxy'si

Kritik tasarım kararı: çekirdek, backend **olmadan da** çalışacak şekilde yazılır (kişisel mod). Backend sonradan eklenen bir katmandır, bağımlılık değildir. Onboarding, store/dağıtım stratejisi ve ToS konumlandırması da bu fazdadır.

---

## 7. Açık Sorular

- [ ] Flow'da video üretimi hangi hesap/abonelik ile? (kredi limiti planlamayı etkiler)
- [ ] CapCut montaj şablonu ne kadar sabit? (sabit şablon = çok daha kolay adapter)
- [ ] Video yayınlama (YouTube upload) kapsama girecek mi, manuel mi kalacak?
- [ ] Aynı anda kaç video üretilecek? (v1: tek; kuyruk zaten hazır)
