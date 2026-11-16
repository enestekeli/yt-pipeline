// Kanal profili DİSKTE yaşar; tarayıcı depolaması yalnızca önbellektir.
//
// Neden: ayarlar chrome.storage'da tutulduğu sürece "hangi kanaldan ne girdi ne çıktı"
// sorusunun cevabı görünmüyordu. Aynı repo birkaç kanala hizmet ediyor ve kanal
// değiştirmek görünmez bir depolama anahtarını değiştirmek demekti.
//
// HTTP katmanından AYRI duruyor (bkz. capcut/kimlik.js): server.js require edildiğinde
// çıktı klasörlerini oluşturuyor, dolayısıyla testten çağrılamıyor. Bu dosya yalnızca
// yol hesaplıyor ve dosya okuyup yazıyor — her fonksiyon kökü parametre olarak alıyor,
// böylece test geçici bir dizinle çalışabiliyor.
"use strict";

const fs = require("fs");
const path = require("path");

// Prompt anahtarları dosya ADI oluyor. Uzantıdan geliyorlar ama doğrulama BURADA:
// helper'a HTTP ile ulaşan her şey düşman girdisi sayılır, çağıranın kim olduğuna bakılmaz.
const ANAHTAR = /^[a-zA-Z][a-zA-Z0-9]{0,40}$/;

// Kanal ve iş adları da yol parçası oluyor. "..", ayraç, sürücü harfi, boş ad, nokta ile
// başlayan ad — hepsi reddedilir. Beyaz liste kullanılıyor çünkü kara liste (".." ara)
// URL kodlaması ve unicode normalizasyonuyla atlatılabiliyor.
const AD = /^[a-z0-9][a-z0-9._-]{0,64}$/;

function adDogrula(ad, ne) {
  const s = String(ad || "");
  if (!AD.test(s) || s.includes("..")) throw new Error(ne + " adı geçersiz: " + s.slice(0, 40));
  return s;
}

// Serbest metinden klasör adı. Türkçe harfler ASCII'ye iniyor: klasör adı iki farklı
// dosya sisteminde (NTFS / ext4) aynı görünmeli, yoksa aynı kanal iki klasöre bölünür.
function slug(metin) {
  return String(metin || "")
    .replace(/[İIı]/g, "i")
    .toLowerCase()
    .replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "kanal";
}

const kok = (repoKok) => path.join(repoKok, "kanallar");
const kanalDizin = (repoKok, ad) => path.join(kok(repoKok), adDogrula(ad, "kanal"));
const promptDizin = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "promptlar");
const referansDizin = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "referans");
const evidenceDizin = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "evidence");
const policiesDizin = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "policies");
const islerDizin = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "isler");
const ayarYolu = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "ayarlar.json");

// Klasör listesi. Dosyalar ve nokta ile başlayanlar (.gitkeep) atlanır.
function liste(repoKok) {
  const d = kok(repoKok);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    // Kanal = ayarlar.json'u olan klasör. kanallar/yedek gibi yardımcı klasörler kanal listesine
    // (dashboard seçici, MCP `kanallar`) kanal diye düşüyordu.
    .filter((n) => AD.test(n) && fs.existsSync(ayarYolu(repoKok, n)))
    .sort();
}

// Promptlar ayarlar.json'a GÖMÜLMÜYOR, ayrı .txt dosyalarında duruyor. Sebep okunabilirlik:
// JSON içine kaçış dizileriyle sıkıştırılmış 60 satırlık bir prompt, dosyayı elle
// düzenlemeyi imkânsız kılıyor — bu özelliğin var olma sebebi ise tam olarak elle
// düzenlenebilmesi. Okurken tekrar ayarlar.promptlar altında birleştiriliyor, böylece
// uzantı tarafındaki mevcut sözleşme (ayarlar.promptlar[anahtar]) hiç değişmiyor.
function promptlariOku(repoKok, ad) {
  const d = promptDizin(repoKok, ad);
  if (!fs.existsSync(d)) return {};
  const out = {};
  for (const dosya of fs.readdirSync(d)) {
    const m = /^([a-zA-Z][a-zA-Z0-9]{0,40})\.txt$/.exec(dosya);
    if (!m) continue;
    const metin = fs.readFileSync(path.join(d, dosya), "utf8");
    if (metin.trim()) out[m[1]] = metin;
  }
  return out;
}

function policyId(dosya) {
  return String(dosya || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_.:-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "policy";
}

function policiesOku(repoKok, ad) {
  const d = policiesDizin(repoKok, ad);
  if (!fs.existsSync(d)) return {};
  const out = {};
  for (const dosya of fs.readdirSync(d).sort()) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}\.(txt|md|json)$/i.test(dosya) || dosya.includes("..")) continue;
    const tam = path.join(d, dosya);
    const st = fs.statSync(tam);
    if (!st.isFile()) continue;
    if (st.size > 512 * 1024) throw new Error("policy dosyası çok büyük: " + dosya);
    const ham = fs.readFileSync(tam, "utf8");
    const id = policyId(dosya);
    const ext = path.extname(dosya).toLowerCase();
    const metadata = { path: path.relative(repoKok, tam).split(path.sep).join("/"), size: st.size };
    if (ext === ".json") {
      const parsed = ham.trim() ? JSON.parse(ham) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      out[id] = Object.assign({}, parsed, {
        id: parsed.id || id,
        title: parsed.title || dosya.replace(/\.[^.]+$/, ""),
        content: parsed.content || parsed.text || "",
        metadata: Object.assign({}, parsed.metadata || {}, metadata)
      });
    } else {
      out[id] = {
        id,
        title: dosya.replace(/\.[^.]+$/, ""),
        format: ext.replace(".", ""),
        content: ham,
        metadata
      };
    }
  }
  return out;
}

function evidenceId(dosya) {
  return String(dosya || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_.:-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "source";
}

function evidenceOku(repoKok, ad) {
  const d = evidenceDizin(repoKok, ad);
  if (!fs.existsSync(d)) return [];
  const out = [];
  for (const dosya of fs.readdirSync(d).sort()) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}\.(txt|md|json)$/i.test(dosya) || dosya.includes("..")) continue;
    const tam = path.join(d, dosya);
    const st = fs.statSync(tam);
    if (!st.isFile()) continue;
    if (st.size > 512 * 1024) throw new Error("evidence dosyası çok büyük: " + dosya);
    const ham = fs.readFileSync(tam, "utf8");
    const ext = path.extname(dosya).toLowerCase();
    if (ext === ".json") {
      const parsed = ham.trim() ? JSON.parse(ham) : {};
      const kaynaklar = Array.isArray(parsed.sources) ? parsed.sources : [parsed];
      for (const [i, k] of kaynaklar.entries()) {
        if (!k || typeof k !== "object") continue;
        out.push(Object.assign({}, k, {
          id: k.id || evidenceId(dosya) + (kaynaklar.length > 1 ? "_" + (i + 1) : ""),
          provenance: k.provenance || "channel_reference",
          sourceType: k.sourceType || "reference_file",
          evidenceRole: k.evidenceRole || k.role || "policy",
          evidenceLevel: k.evidenceLevel || k.level || "unrated",
          locator: k.locator || k.doi || k.pmid || k.guidelineLocator || "",
          population: k.population || "",
          studyType: k.studyType || "",
          independentGroup: k.independentGroup || k.publisher || k.id || evidenceId(dosya),
          fetched: true,
          verified: k.verified !== false,
          retrievedAt: k.retrievedAt || new Date(st.mtimeMs).toISOString(),
          content: k.content || k.excerpt || k.text || "",
          metadata: Object.assign({}, k.metadata || {}, { path: path.relative(repoKok, tam).split(path.sep).join("/"), size: st.size })
        }));
      }
    } else {
      out.push({
        id: evidenceId(dosya),
        title: dosya.replace(/\.[^.]+$/, ""),
        sourceType: "reference_file",
        evidenceRole: "policy",
        evidenceLevel: "unrated",
        locator: "",
        population: "",
        studyType: "",
        independentGroup: evidenceId(dosya),
        provenance: "channel_reference",
        fetched: true,
        verified: true,
        retrievedAt: new Date(st.mtimeMs).toISOString(),
        content: ham,
        metadata: { path: path.relative(repoKok, tam).split(path.sep).join("/"), size: st.size }
      });
    }
  }
  return out;
}

function oku(repoKok, ad) {
  const yol = ayarYolu(repoKok, ad);
  let ayarlar = {};
  if (fs.existsSync(yol)) {
    const ham = fs.readFileSync(yol, "utf8").trim();
    // Bozuk JSON'da SESSİZCE boş dönmek, operatörün elle düzenlerken yaptığı bir virgül
    // hatasını "ayarlarım silinmiş" gibi gösterirdi. Hata yukarı çıkar, uzantı önbelleğe düşer.
    if (ham) ayarlar = JSON.parse(ham);
  }
  const promptlar = promptlariOku(repoKok, ad);
  if (Object.keys(promptlar).length) ayarlar.promptlar = Object.assign({}, ayarlar.promptlar, promptlar);

  const evidenceSources = evidenceOku(repoKok, ad);
  if (evidenceSources.length) ayarlar.evidenceSources = evidenceSources;

  const policies = policiesOku(repoKok, ad);
  if (Object.keys(policies).length) ayarlar.policies = policies;

  const wYol = path.join(kanalDizin(repoKok, ad), "workflow.json");
  if (fs.existsSync(wYol)) {
    const ham = fs.readFileSync(wYol, "utf8").trim();
    if (ham) ayarlar.workflow = JSON.parse(ham);
  }

  // Sabit kişi kartları (görsel promptlarına eklenen yaş/saç tarifi; bkz. yt-extension/lib/prompt-zenginlestir.js).
  // Yalnız okunur: İçerik Claude dosyayı elle düzenler, uzantı yazmaz.
  const kYol = path.join(kanalDizin(repoKok, ad), "karakterler.json");
  if (fs.existsSync(kYol)) {
    const ham = fs.readFileSync(kYol, "utf8").trim();
    if (ham) ayarlar.karakterler = JSON.parse(ham);
  }

  // Telaffuz sözlüğü (seslendirme metnine uygulanır; bkz. yt-extension/lib/telaffuz.js). Yalnız okunur.
  const tYol = path.join(kanalDizin(repoKok, ad), "telaffuz.json");
  if (fs.existsSync(tYol)) {
    const ham = fs.readFileSync(tYol, "utf8").trim();
    if (ham) ayarlar.telaffuz = JSON.parse(ham);
  }

  return ayarlar;
}

// Atomik yazım: geçici dosyaya yaz, sonra taşı. Yarıda kesilen bir yazım ayarlar.json'u
// bozuk bırakırsa kanal profili tamamen okunamaz hale gelir.
function dosyaYaz(yol, icerik) {
  fs.mkdirSync(path.dirname(yol), { recursive: true });
  const gecici = yol + "." + process.pid + "." + Date.now() + ".tmp";
  fs.writeFileSync(gecici, icerik, "utf8");
  fs.renameSync(gecici, yol);
}

// --- API anahtarları: kanallar/<kanal>/secrets/anahtarlar.json (2026-10-22) ---
// ayarlar.json'a GİRMEZ (o dosya elle düzenleniyor, kopyalanıyor, Claude okuyor). secrets/ klasörü
// .gitignore'da (**/secrets/). Yalnız bilinen alanlar kabul edilir; accessToken kısa ömürlü,
// refreshToken'dan yeniden alınır, diske yazılmaz. Bu fonksiyonlar yalnız sabit uzantı kimliği +
// oturum jetonuyla korunan uçtan çağrılır; MCP'de bunları okuyan araç yok.
const ANAHTAR_SEMASI = { genaipro: ["apiKey"], youtubeAnalytics: ["clientId", "clientSecret", "refreshToken"] };
const anahtarYolu = (repoKok, ad) => path.join(kanalDizin(repoKok, ad), "secrets", "anahtarlar.json");

function anahtarSuz(veri) {
  const out = {};
  for (const [grup, alanlar] of Object.entries(ANAHTAR_SEMASI)) {
    const g = veri && typeof veri[grup] === "object" && veri[grup] ? veri[grup] : null;
    if (!g) continue;
    for (const alan of alanlar) {
      const v = typeof g[alan] === "string" ? g[alan].trim() : "";
      if (v && v.length <= 4096) { out[grup] = out[grup] || {}; out[grup][alan] = v; }
    }
  }
  return out;
}

function anahtarlarOku(repoKok, ad) {
  const yol = anahtarYolu(repoKok, ad);
  if (!fs.existsSync(yol)) return { var: false, anahtarlar: {} };
  const ham = fs.readFileSync(yol, "utf8").trim();
  return { var: true, anahtarlar: ham ? anahtarSuz(JSON.parse(ham)) : {} };
}

// Gelen alanlar mevcutun ÜSTÜNE yazılır; boş dize alanı siler (operatör anahtarı temizledi).
function anahtarlarYaz(repoKok, ad, gelen) {
  const mevcut = anahtarlarOku(repoKok, ad).anahtarlar;
  const sonuc = JSON.parse(JSON.stringify(mevcut));
  for (const [grup, alanlar] of Object.entries(ANAHTAR_SEMASI)) {
    const g = gelen && typeof gelen[grup] === "object" && gelen[grup] ? gelen[grup] : null;
    if (!g) continue;
    for (const alan of alanlar) {
      if (!Object.prototype.hasOwnProperty.call(g, alan)) continue;
      const v = typeof g[alan] === "string" ? g[alan].trim() : "";
      if (v && v.length <= 4096) { sonuc[grup] = sonuc[grup] || {}; sonuc[grup][alan] = v; }
      else if (sonuc[grup]) { delete sonuc[grup][alan]; if (!Object.keys(sonuc[grup]).length) delete sonuc[grup]; }
    }
  }
  dosyaYaz(anahtarYolu(repoKok, ad), JSON.stringify(sonuc, null, 2) + "\n");
  return sonuc;
}

// Bütün kanalların anahtar DEĞERLERİ (maskeleme için; MCP köprüsü çıktılarında aranır).
function gizliDegerler(repoKok) {
  const out = new Set();
  for (const ad of liste(repoKok)) {
    try {
      const { anahtarlar } = anahtarlarOku(repoKok, ad);
      for (const g of Object.values(anahtarlar)) for (const v of Object.values(g)) if (String(v).length >= 8) out.add(String(v));
    } catch (e) { /* bozuk dosya: maskelenecek değer yok */ }
  }
  return [...out];
}

// ayarlar.json'a anahtar alanı yazılmasın (dashboard ya da başka bir yol yanlışlıkla gönderse bile).
function anahtarAlanlariniAyikla(veri) {
  for (const [grup, alanlar] of Object.entries({ ...ANAHTAR_SEMASI, youtubeAnalytics: [...ANAHTAR_SEMASI.youtubeAnalytics, "accessToken"] })) {
    if (!veri[grup] || typeof veri[grup] !== "object") continue;
    veri[grup] = Object.assign({}, veri[grup]);
    for (const alan of alanlar) delete veri[grup][alan];
    if (!Object.keys(veri[grup]).length) delete veri[grup];
  }
  return veri;
}

// Düz nesneler alan alan birleşir; dizi ve ilkel değerler değiştirilir; undefined "dokunma".
// (Uzantıdaki lib/ayarlar.js birlestir ile aynı kural.)
const duz = (d) => d != null && typeof d === "object" && !Array.isArray(d);
function birlestir(eski, yeni) {
  const sonuc = duz(eski) ? { ...eski } : {};
  if (!duz(yeni)) return sonuc;
  for (const [k, v] of Object.entries(yeni)) {
    if (v === undefined) continue;
    sonuc[k] = duz(v) ? birlestir(sonuc[k], v) : v;
  }
  return sonuc;
}

// ayarlar.json YERİNE YAZILMAZ, gelen alanlar mevcudun üstüne BİRLEŞİR (2026-10-22). Eskiden
// dashboard'ın "Diske kaydet"i yalnız birkaç bölüm gönderiyordu ve dosya bütünüyle değişiyordu:
// ad, saglayicilar, evidencePolicy siliniyor; uzantıdaki eski format kopyası diskte (ör. Claude'un
// betikle yaptığı) düzenlemeleri geri alıyordu. Gönderilmeyen alan artık korunur.
function yaz(repoKok, ad, ayarlar) {
  let mevcut = {};
  try {
    const ham = fs.existsSync(ayarYolu(repoKok, ad)) ? fs.readFileSync(ayarYolu(repoKok, ad), "utf8").trim() : "";
    if (ham) mevcut = JSON.parse(ham);
  } catch (e) {
    // Bozuk dosyanın üstüne birleştirme yapılmaz: operatörün elle düzeltmesi gerekir, sessizce ezilmesin.
    throw new Error("ayarlar.json okunamadı, birleştirilemiyor: " + e.message);
  }
  const gelen = Object.assign({}, ayarlar || {});
  const veri = anahtarAlanlariniAyikla(gelen);
  const promptlar = veri.promptlar && typeof veri.promptlar === "object" ? veri.promptlar : {};
  const workflowVerildi = Object.prototype.hasOwnProperty.call(veri, "workflow");
  const workflow = workflowVerildi && veri.workflow && typeof veri.workflow === "object" ? veri.workflow : null;
  delete veri.promptlar; // .txt dosyalarına gidiyor, JSON'da tekrarlanmıyor
  delete veri.workflow; // workflow.json dosyasına gidiyor
  delete veri.evidenceSources; // evidence/ klasöründen türeyen okuma cache'i ayarlar.json'a gömülmez
  delete veri.policies; // policies/ klasöründen türeyen okuma cache'i ayarlar.json'a gömülmez
  delete veri.karakterler; // karakterler.json'dan okunur, ayarlar.json'a gömülmez
  delete veri.telaffuz; // telaffuz.json'dan okunur

  const birlesik = anahtarAlanlariniAyikla(birlestir(mevcut, veri));
  // Çalışma önbelleği kanal ayarı değil (uzantının flow.referansCache'i); diske yazılmaz.
  if (duz(birlesik.flow)) { delete birlesik.flow.referansCache; if (!Object.keys(birlesik.flow).length) delete birlesik.flow; }
  for (const k of ["promptlar", "workflow", "evidenceSources", "policies", "karakterler", "telaffuz"]) delete birlesik[k];
  dosyaYaz(ayarYolu(repoKok, ad), JSON.stringify(birlesik, null, 2) + "\n");


  const wYol = path.join(kanalDizin(repoKok, ad), "workflow.json");
  if (workflowVerildi) {
    if (workflow) dosyaYaz(wYol, JSON.stringify(workflow, null, 2) + "\n");
    else if (fs.existsSync(wYol)) fs.unlinkSync(wYol);
  }

  const pd = promptDizin(repoKok, ad);
  fs.mkdirSync(pd, { recursive: true });
  for (const anahtar of Object.keys(promptlar)) {
    if (!ANAHTAR.test(anahtar)) continue;
    const metin = String(promptlar[anahtar] == null ? "" : promptlar[anahtar]);
    const yol = path.join(pd, anahtar + ".txt");
    // Boş override = "varsayılana dön". Dosyayı boş bırakmak yerine SİLİYORUZ, yoksa
    // klasörde 8 boş dosya duruyor ve hangisinin gerçekten özelleştirildiği görünmüyor.
    if (metin.trim()) dosyaYaz(yol, metin);
    else if (fs.existsSync(yol)) fs.unlinkSync(yol);
  }
  return true;
}

// İş arşivi: "ne girdi ne çıktı" sorusunun cevabı. Her aşama kendi dosyasına yazılır;
// uzantı adlandırmayı belirler (01-konu.json, 02-senaryo.txt ...) çünkü aşama sırasını
// bilen taraf orası.
function isYaz(repoKok, kanal, is, dosya, icerik) {
  const isAd = adDogrula(is, "iş");
  const dosyaAd = String(dosya || "");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(dosyaAd) || dosyaAd.includes("..")) {
    throw new Error("dosya adı geçersiz: " + dosyaAd.slice(0, 40));
  }
  const yol = path.join(islerDizin(repoKok, kanal), isAd, dosyaAd);
  dosyaYaz(yol, String(icerik == null ? "" : icerik));
  return path.relative(repoKok, yol).split(path.sep).join("/");
}

// Görsel onayında Claude Code'un kareleri GÖREBİLMESİ için uzantı onları buraya yazar
// (isler/<iş>/gorseller/kare-012.jpg). Ses kredisi harcanmadan önce yanlış yazı/sembol
// yakalansın diye. Dönen yol MUTLAK: Claude dosyayı doğrudan okuyacak.
const GORSEL_AD = /^(?:kare-\d{3,4}|kapak-[A-Z]-\d{1,3})\.(jpg|png|webp)$/;
function isGorselYolu(repoKok, kanal, is, ad) {
  const isAd = adDogrula(is, "iş");
  if (!GORSEL_AD.test(String(ad || ""))) throw new Error("görsel adı geçersiz: " + String(ad).slice(0, 40));
  return path.join(islerDizin(repoKok, adDogrula(kanal, "kanal")), isAd, "gorseller", ad);
}

// Görsel içe aktarma (2026-11-06): operatörün elle ürettiği kareler iş klasörünün ice-aktar/
// alt klasörüne konur, duzenle.json "gorsel_ice_aktar" ile o karelerin görseli yapılır.
// Kare numarasıyla aranır: dosya adının BAŞINDAKİ sayı kare numarasıdır ("001.jpg", "7.png",
// "12 - karanlik.webp"). Ad doğrudan da verilebilir. Yalnız ice-aktar/ içinden, yalnız görsel.
const ICE_AKTAR = "ice-aktar";
const ICE_AKTAR_UZANTI = /\.(jpe?g|png|webp)$/i;
const ICE_AKTAR_MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const ICE_AKTAR_AZAMI = 25 * 1024 * 1024;
function iceAktarOku(repoKok, kanal, is, { no, ad } = {}) {
  const klasor = path.join(islerDizin(repoKok, adDogrula(kanal, "kanal")), adDogrula(is, "iş"), ICE_AKTAR);
  if (!fs.existsSync(klasor)) throw new Error(`${ICE_AKTAR}/ klasörü yok (${is})`);
  let dosya;
  if (ad != null) {
    const s = String(ad);
    if (!ICE_AKTAR_UZANTI.test(s) || /[\\/]/.test(s) || s.includes("..")) throw new Error("dosya adı geçersiz: " + s.slice(0, 60));
    dosya = s;
  } else {
    const n = Number(no);
    if (!Number.isInteger(n) || n < 1) throw new Error("kare numarası geçersiz: " + no);
    const adaylar = fs.readdirSync(klasor).filter((f) => ICE_AKTAR_UZANTI.test(f) && Number((f.match(/^\s*(\d+)/) || [])[1]) === n);
    if (!adaylar.length) throw new Error(`kare ${n} için ${ICE_AKTAR}/ içinde dosya yok`);
    if (adaylar.length > 1) throw new Error(`kare ${n} için birden fazla dosya var: ${adaylar.join(", ")}`);
    dosya = adaylar[0];
  }
  const yol = path.join(klasor, dosya);
  const st = fs.statSync(yol);
  if (!st.isFile()) throw new Error("dosya değil: " + dosya);
  if (st.size > ICE_AKTAR_AZAMI) throw new Error(`${dosya} çok büyük (en çok 25 MB)`);
  const uz = dosya.split(".").pop().toLowerCase();
  return { ad: dosya, mime: ICE_AKTAR_MIME[uz], base64: fs.readFileSync(yol).toString("base64") };
}

// Dışarıdan alınan seslendirme (2026-11-09): iş klasöründe "harici-ses.<uzantı>" varsa
// seslendirme adımı GenAIPro yerine onu kullanır (kredi harcanmaz). Döner: tam yol ya da null.
const HARICI_SES = /^harici-ses\.(mp3|mpeg|wav|m4a)$/i;
function hariciSesYolu(repoKok, kanal, is) {
  const klasor = path.join(islerDizin(repoKok, adDogrula(kanal, "kanal")), adDogrula(is, "iş"));
  if (!fs.existsSync(klasor)) return null;
  const ad = fs.readdirSync(klasor).find((d) => HARICI_SES.test(d));
  return ad ? path.join(klasor, ad) : null;
}

// İş GEÇMİŞİ diskten (2026-10-24). Uzantının deposu yalnız çalışan işleri tutmalı: biten işler
// "Biten işleri temizle" ile silinince konu tekrar kontrolü (mekanizma geçmişi), başlık kalıbı
// sınırı ve analizin cümle eşleşmesi boş kalıyordu. Arşivde hepsi var. Döner: iş biçiminde küçük
// özetler (konu/başlık adımlarının okuduğu alanlar); kelime zamanları ayrı uçtan, istenince.
const jsonOkuSessiz = (yol) => { try { return JSON.parse(fs.readFileSync(yol, "utf8").replace(/^﻿/, "")); } catch (e) { return null; } };
function gecmisOku(repoKok, kanal) {
  const d = islerDizin(repoKok, adDogrula(kanal, "kanal"));
  if (!fs.existsSync(d)) return [];
  const out = [];
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (!e.isDirectory() || !AD.test(e.name)) continue;
    const k = path.join(d, e.name);
    const meta = jsonOkuSessiz(path.join(k, "meta.json")) || {};
    const secilen = jsonOkuSessiz(path.join(k, "01b-secilen-konu.json"));
    const paketler = jsonOkuSessiz(path.join(k, "03-secilen-basliklar.json"));
    const baslikPaketleri = (Array.isArray(paketler) ? paketler : [])
      .map((p) => String((p && p.baslik) || "").trim()).filter(Boolean).map((baslik) => ({ baslik }));
    if (!meta.id && !secilen && !baslikPaketleri.length) continue;
    const s = secilen && typeof secilen === "object" ? secilen : null;
    out.push({
      id: meta.id || null,
      arsiv_klasor: e.name,
      durum: meta.durum || null,
      olusturuldu: meta.olusturuldu || null,
      baslik: meta.baslik || (s && s.baslik) || null,
      konu: meta.konu || null,
      secilen_konu: s ? { baslik: s.baslik || null, heroMechanism: s.heroMechanism || null, payoff: s.payoff || null,
        viewerPayoff: s.viewerPayoff || null, wrongTarget: s.wrongTarget || null } : null,
      baslik_paketleri: baslikPaketleri,
      kelime_zamanlari_var: fs.existsSync(path.join(k, "05-kelime-zamanlari.json")),
    });
  }
  return out;
}

function isKelimeZamanlariOku(repoKok, kanal, is) {
  const v = jsonOkuSessiz(path.join(islerDizin(repoKok, adDogrula(kanal, "kanal")), adDogrula(is, "iş"), "05-kelime-zamanlari.json"));
  return Array.isArray(v) ? v : null;
}

// Konu seçilmeden önce yazılan dosyalar (01a-konu-onerileri) "<tarih>_is" klasörüne düşüyor;
// konu belli olup klasör adı sabitlenince uzantı buradan taşıma ister. Ölçüldü 2026-10-15:
// 31 işin 7'si yetim "_is" klasörüydü. Hedef yoksa klasör olduğu gibi yeniden adlandırılır;
// varsa hedefte OLMAYAN dosyalar taşınır (hedeftekiler daha yeni), kaynak boşalınca silinir.
function isKlasoruTasi(repoKok, kanal, eski, yeni) {
  const d = islerDizin(repoKok, adDogrula(kanal, "kanal"));
  const eskiYol = path.join(d, adDogrula(eski, "iş")), yeniYol = path.join(d, adDogrula(yeni, "iş"));
  if (eski === yeni || !fs.existsSync(eskiYol)) return { tasindi: false, dosya: 0 };
  if (!fs.existsSync(yeniYol)) { fs.renameSync(eskiYol, yeniYol); return { tasindi: true, dosya: -1 }; }
  let n = 0;
  for (const ad of fs.readdirSync(eskiYol)) {
    const hedef = path.join(yeniYol, ad);
    if (fs.existsSync(hedef)) continue;
    fs.renameSync(path.join(eskiYol, ad), hedef);
    n++;
  }
  // Hedefte zaten olan dosyalar kaynakta kalıyordu; kaynak (geçici _is klasörü) hiç silinmiyor,
  // iş iki klasöre bölünmüş görünüyordu. Kalanlar hedeftekilerin eski kopyası: kaynak silinir.
  try { fs.rmSync(eskiYol, { recursive: true, force: true }); } catch (e) { /* kilitliyse dursun */ }
  return { tasindi: true, dosya: n };
}

// --- Diskten düzenleme (Claude Code → uzantı) ---
//
// İşin asıl verisi uzantının deposunda; arşiv klasörü yalnız kopyasıydı ve yazım tek
// yönlüydü: Claude Code dosyayı düzeltse bile uzantı görmüyordu. Şimdi iş klasörüne
// `duzenle.json` bırakılır, uzantı bunu buradan okuyup dashboard düzenlemesinin AYNI
// kurallarıyla uygular ve sonucu bildirir. Biçim: kanallar/OKUBENI.md "Claude ile düzenleme".
const DUZENLE = "duzenle.json";
const DUZENLE_AZAMI = 2 * 1024 * 1024;

function duzenlemeleriListele(repoKok, kanal) {
  const d = islerDizin(repoKok, kanal);
  if (!fs.existsSync(d)) return [];
  const out = [];
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (!e.isDirectory() || !AD.test(e.name)) continue;
    const yol = path.join(d, e.name, DUZENLE);
    let st;
    try { st = fs.statSync(yol); } catch (x) { continue; }
    if (!st.isFile()) continue;
    // mtime sonuç bildiriminde geri gelir: arada dosya yeniden yazıldıysa yeni hâli
    // uygulanmadan arşivlenmesin.
    const kayit = { is: e.name, mtimeMs: st.mtimeMs };
    if (st.size > DUZENLE_AZAMI) kayit.hata = "duzenle.json çok büyük (en çok 2 MB)";
    else {
      try { kayit.icerik = JSON.parse(fs.readFileSync(yol, "utf8").replace(/^﻿/, "")); }
      catch (x) { kayit.hata = "duzenle.json geçerli JSON değil: " + x.message; }
    }
    out.push(kayit);
  }
  return out;
}

// Uygulanan ya da reddedilen dosya zaman damgalı adla saklanır; yanında sonuç notu durur.
// Dönen: yeni ad | null (dosya arada değişmiş ya da yok — bir sonraki yoklamada işlenir).
function duzenlemeSonucuYaz(repoKok, kanal, is, durum, mesaj, mtimeMs) {
  const isAd = adDogrula(is, "iş");
  if (!["uygulandi", "reddedildi"].includes(durum)) throw new Error("düzenleme durumu geçersiz: " + durum);
  const klasor = path.join(islerDizin(repoKok, kanal), isAd);
  const yol = path.join(klasor, DUZENLE);
  let st;
  try { st = fs.statSync(yol); } catch (x) { return null; }
  if (mtimeMs != null && Math.abs(st.mtimeMs - Number(mtimeMs)) > 1) return null;
  const t = new Date();
  const damga = [t.getFullYear(), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0")].join("")
    + "-" + [t.getHours(), t.getMinutes(), t.getSeconds()].map((n) => String(n).padStart(2, "0")).join("");
  const ad = `duzenle.${durum}-${damga}`;
  fs.renameSync(yol, path.join(klasor, ad + ".json"));
  dosyaYaz(path.join(klasor, ad + ".sonuc.txt"), String(mesaj == null ? "" : mesaj) + "\n");
  return ad + ".json";
}

function referansOku(repoKok, ad, dosya = "stil-referansi.png") {
  const dosyaAd = String(dosya || "");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(dosyaAd) || dosyaAd.includes("..")) {
    throw new Error("referans dosya adı geçersiz: " + dosyaAd.slice(0, 40));
  }
  const yol = path.join(referansDizin(repoKok, ad), dosyaAd);
  if (!fs.existsSync(yol)) return null;
  const st = fs.statSync(yol);
  if (!st.isFile()) return null;
  if (st.size > 20 * 1024 * 1024) throw new Error("referans dosyası çok büyük: " + dosyaAd);
  const ext = path.extname(dosyaAd).toLowerCase();
  const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg"
    : ext === ".webp" ? "image/webp"
    : ext === ".png" ? "image/png"
    : null;
  if (!mime) throw new Error("referans dosya türü desteklenmiyor: " + dosyaAd);
  return {
    dosya: dosyaAd,
    mime,
    base64: fs.readFileSync(yol).toString("base64"),
    mtimeMs: st.mtimeMs,
    size: st.size,
    yol: path.relative(repoKok, yol).split(path.sep).join("/")
  };
}

module.exports = { anahtarlarOku, anahtarlarYaz, gizliDegerler, ANAHTAR_SEMASI, slug, liste, oku, yaz, isYaz, isGorselYolu, iceAktarOku, hariciSesYolu, isKlasoruTasi, gecmisOku, isKelimeZamanlariOku, referansOku, duzenlemeleriListele, duzenlemeSonucuYaz, kok, kanalDizin, referansDizin, evidenceDizin, policiesDizin, adDogrula };
