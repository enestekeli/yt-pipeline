// Adım → sağlayıcı yönlendirmesi (Faz 1) ve telemetri.
// Kritik olan üç şey: varsayılanlar mevcut davranışı BOZMAMALI, kilitli adımlar
// zorlanamamalı, telemetri hiçbir koşulda üretimi düşürmemeli.

import { test, grup, esit, dogru } from "./yardimci.js";

// chrome.storage stub — adapter'lar yüklenmeden saf modülleri test edebilmek için.
//
// DİKKAT: stub MODÜL SEVİYESİNDE kurulmamalı. Diğer test dosyaları da globalThis.chrome
// yazıyor ve koşu sırasında son yazan kazanıyor; modül seviyesinde kurunca benim
// yazdıklarım başka bir testin deposuna gidiyor ve testler sessizce yanlış sonuç veriyordu
// (iki test bu yüzden kırmızıydı, oysa kod doğruydu). Her test kendi deposunu kurar.
let depo = {};
function stubKur() {
  depo = {};
  globalThis.chrome = {
    storage: {
      local: {
        get: async (k) => (typeof k === "string" ? { [k]: depo[k] } : { ...depo }),
        set: async (o) => { Object.assign(depo, o); },
      },
    },
  };
}

const saglayici = await import("../yt-extension/lib/saglayici.js");
const telemetri = await import("../yt-extension/lib/telemetri.js");

export default async function calistir() {
  stubKur();
  grup("saglayici — varsayılanlar ve çözümleme");

  await test("ayar yokken varsayılanlar MEVCUT davranışı korur", async () => {
    stubKur();
    esit(await saglayici.saglayiciAl("senaryo"), "claude");
    esit(await saglayici.saglayiciAl("kalite"), "gemini");
    esit(await saglayici.saglayiciAl("gorselPrompt"), "claude");
    esit(await saglayici.saglayiciAl("scenePlan"), "claude");
    esit(await saglayici.saglayiciAl("aciklama"), "gemini");
  });

  await test("geçerli seçim uygulanır", async () => {
    stubKur(); depo.ayarlar = { saglayicilar: { senaryo: "gemini", kalite: "claude" } };
    esit(await saglayici.saglayiciAl("senaryo"), "gemini");
    esit(await saglayici.saglayiciAl("kalite"), "claude");
    esit(await saglayici.saglayiciAl("aciklama"), "gemini", "dokunulmayan adım varsayılanda kalır");
  });

  await test("tanınmayan sağlayıcı varsayılana düşer (bozuk ayar akışı kilitlemesin)", async () => {
    stubKur(); depo.ayarlar = { saglayicilar: { senaryo: "openai", kalite: "" } };
    esit(await saglayici.saglayiciAl("senaryo"), "claude");
    esit(await saglayici.saglayiciAl("kalite"), "gemini");
  });

  await test("kilitli adımlar ayarla DEĞİŞTİRİLEMEZ", async () => {
    // konu ve başlık claude.ai proje arşivine bağlı; ayar dosyasına elle yazılsa bile
    // Claude'da kalmalı, yoksa prompt sessizce boşa düşer.
    stubKur(); depo.ayarlar = { saglayicilar: { konu: "gemini", baslik: "gemini" } };
    esit(await saglayici.saglayiciAl("konu"), "claude");
    esit(await saglayici.saglayiciAl("baslik"), "claude");
  });

  await test("kilitli adımlar SEBEBİYLE birlikte tanımlı", () => {
    for (const [ad, k] of Object.entries(saglayici.KILITLI_ADIMLAR)) {
      dogru(k.sebep && k.sebep.length > 10, ad + " için sebep yazılmalı (arayüzde gösteriliyor)");
      dogru(saglayici.SAGLAYICILAR.includes(k.saglayici), ad + " geçerli sağlayıcıya kilitli olmalı");
    }
  });

  await test("bilinmeyen adım hata verir", async () => {
    let hata = null;
    try { await saglayici.saglayiciAl("olmayanAdim"); } catch (e) { hata = e; }
    dogru(hata, "bilinmeyen adım sessizce varsayılana düşmemeli");
  });

  grup("saglayici — kalite kontrolü uyarısı");

  await test("aynı sağlayıcı hem yazar hem denetlerse uyarır", () => {
    const u = saglayici.kaliteUyarisi({ senaryo: "claude", kalite: "claude" });
    dogru(u && /kalite/i.test(u), "uyarı metni gelmeli");
  });

  await test("farklı sağlayıcıda uyarı yok", () => {
    esit(saglayici.kaliteUyarisi({ senaryo: "claude", kalite: "gemini" }), null);
    esit(saglayici.kaliteUyarisi({ senaryo: "gemini", kalite: "claude" }), null);
  });

  grup("telemetri — sessiz kayıt");

  await test("üretim kaydedilir ama ÇIKTININ KENDİSİ saklanmaz", async () => {
    stubKur();
    const uzunMetin = "x".repeat(5000);
    await telemetri.yaz({ adim: "senaryo", saglayici: "claude", promptSurum: "abc12345" }, uzunMetin);
    const kayitlar = await telemetri.oku();
    esit(kayitlar.length, 1);
    const k = kayitlar[0];
    esit(k.uzunluk, 5000, "uzunluk ölçülmeli");
    dogru(k.ciktiHash, "hash tutulmalı");
    dogru(k.onizleme.length <= 120, "yalnızca kısa önizleme");
    dogru(!JSON.stringify(k).includes("x".repeat(200)), "tam metin SAKLANMAMALI (storage şişer)");
  });

  await test("hata da kaydedilir — hangi konfigürasyon patlıyor sorusu için", async () => {
    stubKur();
    let firlatti = false;
    try {
      await telemetri.olc({ adim: "kalite", saglayici: "gemini" }, async () => { throw new Error("patladi"); });
    } catch (e) { firlatti = true; }
    dogru(firlatti, "olc hatayı YUTMAMALI, çağırana iletmeli");
    const k = (await telemetri.oku())[0];
    dogru(k && /patladi/.test(k.hata), "hata kaydedilmeli");
  });

  await test("telemetri yazılamazsa üretim ETKİLENMEZ", async () => {
    const eskiSet = chrome.storage.local.set;
    chrome.storage.local.set = async () => { throw new Error("storage dolu"); };
    let sonuc = null, hata = null;
    try {
      sonuc = await telemetri.olc({ adim: "senaryo" }, async () => "üretim başarılı");
    } catch (e) { hata = e; }
    chrome.storage.local.set = eskiSet;
    esit(hata, null, "telemetri hatası üretimi düşürmemeli");
    esit(sonuc, "üretim başarılı");
  });

  await test("prompt sürümü metinden türer — prompt değişince sürüm de değişir", () => {
    const a = telemetri.promptSurumu("prompt v1");
    const b = telemetri.promptSurumu("prompt v2");
    esit(telemetri.promptSurumu("prompt v1"), a, "aynı metin aynı sürüm");
    dogru(a !== b, "farklı metin farklı sürüm");
  });

  await test("kayıt sayısı sınırlı — storage sınırsız büyümez", async () => {
    stubKur();
    for (let i = 0; i < 520; i++) await telemetri.yaz({ adim: "t" + i }, "x");
    const kayitlar = await telemetri.oku();
    dogru(kayitlar.length <= 500, "üst sınır uygulanmalı, bulundu: " + kayitlar.length);
    esit(kayitlar[kayitlar.length - 1].adim, "t519", "en yeni kayıt korunmalı");
  });
}
