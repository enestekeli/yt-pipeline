// Bölüm 4.5 — GenAIPro (genaipro.io) ile seslendirme (TTS). Resmi API + Bearer key.
// İstek SAYFA BAĞLAMINDAN atılır (arka plan fetch'i Cloudflare'a 403 takılıyor).
// Ayrıntı: memory/genaipro-tts-api.md

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";

const HAZIRLIK_TIMEOUT = 12000;
const GENAI_PRO_URL_PATTERNS = ["https://genaipro.io/*", "https://*.genaipro.io/*"];
const GENAI_PRO_URL_RE = /^https:\/\/([^/]+\.)?genaipro\.io(?:\/|$)/i;

async function cfg() {
  return (await state.ayarlar()).genaipro || {};
}

// Uzun-form video için kabaca gereken karakter (~24 dk ≈ 20-25 bin). Altındaki bakiye
// ARIZA değil, uyarı: servis sağlam, iş bu boyutta ise yetmeyebilir.
const SES_KREDI_UYARI_ESIGI = 25000;

// Kalan kredi (karakter başına 1 kredi). Üretimden önce kontrol için.
// Canary: KREDİ HARCAMAZ — yalnızca bakiyeyi okur. İki şeyi birden doğrular: API anahtarı
// hâlâ geçerli mi ve seslendirme için yeterli kredi var mı. İkincisi önemli: kredi yetersizse
// akış SESLENDIRME adımında duruyor, yani senaryo ve görseller çoktan üretilmiş oluyor.
export async function saglik() {
  try {
    const kalan = await kredi();
    if (!Number.isFinite(kalan)) return { ok: false, tani: "kredi okunamadı (API anahtarı geçersiz olabilir)" };
    // SAĞLIK ile KAPASİTE ayrı şeyler. Bakiyenin düşük olması servisin bozuk olduğu
    // anlamına gelmez: oturum ve API sağlam, sadece bu iş için yetmeyebilir. Eskiden
    // düşük bakiye ok:false yapıyordu ve tüm kontrol "sağlayıcılarda sorun var" diyordu.
    // Eşik de sabit: kısa bir video için 25k fazlasıyla yeter, o yüzden uyarı seviyesinde kalır.
    const az = kalan < SES_KREDI_UYARI_ESIGI;
    return {
      ok: true,
      uyari: az,
      tani: `kalan kredi: ${kalan.toLocaleString("tr-TR")}` +
        (az ? ` — uzun video (~${Math.round(SES_KREDI_UYARI_ESIGI / 1000)}k karakter) için yetmeyebilir` : "")
    };
  } catch (e) {
    const msg = String((e && e.message) || e);
    // Uyuyan/yüklenen sekme arıza değil: uyarı seviyesinde "uyuyor" denir, OTURUM alarmı verilmez.
    if (/^bekliyor:/.test(msg)) return { ok: true, uyari: true, uyuyor: true, tani: "GenAIPro sekmesi uyuyor ya da yükleniyor — kredi şimdilik okunamadı, bir sonraki kontrolde yeniden denenir" };
    return { ok: false, tani: msg };
  }
}

export async function kredi() {
  const c = await cfg();
  if (!c.apiKey) throw new Error("oturum: GenAIPro API key girilmedi (ayarlardan gir)");
  const r = await genaiproCalistir(sayfadaKredi, [c.apiKey], c.apiKey);
  if (!r || !r.ok) throw new Error(r ? r.hata : "genaipro: kredi okunamadı");
  return r.kalan;
}

// AŞAMA 1 — üretim işini BAŞLAT, task_id döndür. Kredi burada harcanır.
// Orkestratör task_id'yi HEMEN kaydeder; böylece bir hata olursa aynı iş beklenir,
// ikinci kez kredi harcanmaz.
// secenekler.hiz: kanal profilinden gelen konuşma hızı (format.sesHizi); yoksa genel ayar, o da yoksa 1.0.
export async function baslat(metin, secenekler = {}) {
  const c = await cfg();
  if (!c.apiKey) throw new Error("oturum: GenAIPro API key girilmedi (ayarlardan gir)");
  if (!c.voiceId) throw new Error("GenAIPro sesi seçilmedi (voice_id)");
  const model = c.modelId || "eleven_multilingual_v2";
  const ayar = {
    speed: clamp(secenekler.hiz != null && secenekler.hiz !== "" ? secenekler.hiz : c.speed, 0.7, 1.2, 1.0),
    stability: clamp(c.stability, 0, 1, 0.5),
    similarity: clamp(c.similarity, 0, 1, 0.75),
    style: clamp(c.style, 0, 1, 0),
    use_speaker_boost: c.speakerBoost !== false
  };
  // Sekme yolu zorunlu (SEKME_ZORUNLU): worker'dan giden POST 403 alıyor.
  const r = await genaiproCalistir(sayfadaSesBaslat, [metin, c.apiKey, c.voiceId, model, ayar], c.apiKey);
  if (!r) throw new Error("genaipro: enjeksiyon sonucu boş");
  if (!r.ok) throw new Error(r.hata);
  return r.taskId;
}

export async function ayar() { return cfg(); }

// PARÇALI ÜRETİM (eleven_v4 hazırlığı). v4'te istek başına 10.000 karakter sınırı var; bizim
// metinler ~24.000. Ayar açıkken (genaipro.parcala) sınırı aşan metin paragraf sınırından
// parçalanır (parsers.metniParcala), her parça ayrı task olur; sesler yardımcıda birleştirilir
// (bkz. audio-step). Varsayılan KAPALI: v4'ün Labs'ta kendi bölüp bölmediği ölçülene kadar.
export function parcaSiniri(c) { return Math.max(1000, Math.min(10000, Number(c && c.parcaKarakter) || 9000)); }
export function parcalaGerekli(c, metin) { return !!(c && c.parcala === true) && String(metin || "").length > parcaSiniri(c); }

// AŞAMA 2 — var olan işi bekle (kredi harcanmaz, tekrar tekrar çağrılabilir).
// altyaziIstendi: altyazı üretimi daha önce tetiklendiyse true geçilir; aksi halde her
// sorguda yeni bir subtitle POST'u atılır. Çağıran bu bayrağı job'da saklar.
// tekrarIste: altyazı export'u yeniden POST edilsin mi. Karar çağıranda ve duvar saatine
// göre verilir (bkz. background.js) — eskiden burada poll sayacına bakılıyordu ve yoklama
// aralığı değişince tetikleme sıklığı da farkında olmadan değişiyordu.
export async function bekle(taskId, altyaziIstendi = false, tekrarIste = false, altyaziMod = "phrase") {
  const c = await cfg();
  if (!c.apiKey) throw new Error("oturum: GenAIPro API key girilmedi (ayarlardan gir)");
  const mod = altyaziMod === "active_word" ? "active_word" : "phrase";
  const r = await genaiproCalistir(sayfadaSesBekle, [taskId, c.apiKey, !!altyaziIstendi, !!tekrarIste, mod], c.apiKey);
  if (!r) throw new Error("genaipro: enjeksiyon sonucu boş");
  if (!r.ok) throw new Error(r.hata);
  return { url: r.url, altyaziUrl: r.altyaziUrl || null, vttMetin: r.vttMetin || null, hazir: r.hazir, altyaziIstendi: !!r.altyaziIstendi, tani: r.tani || null, kelimeZamanlari: r.kelimeZamanlari || null, alignmentTani: r.alignmentTani || null };
}

// Sadece altyazı URL'sini çek (ses yeniden indirilmez). Montaj sırasında altyazi_srt boşsa çağrılır.
// taskId bilinen bir GenAIPro görevini sorgular; subtitle yoksa üretimini tetikler ve bekler.
// Döner: { altyaziUrl, vttMetin } — vttMetin sayfa bağlamında çekildi (CDN erişim sorunu yok).
export async function altyaziGetir(taskId) {
  const c = await cfg();
  if (!c.apiKey) throw new Error("oturum: GenAIPro API key girilmedi");
  const r = await genaiproCalistir(sayfadaSadecAltyazi, [taskId, c.apiKey], c.apiKey);
  if (!r) throw new Error("genaipro: enjeksiyon sonucu boş");
  if (!r.ok) throw new Error(r.hata);
  return { altyaziUrl: r.altyaziUrl, vttMetin: r.vttMetin, tani: r.tani || null }; // null = üretilmedi / zaman aşımı
}

// Debug/probe: yeni, kısa bir TTS task oluşturur ve o task için ilk subtitle export cevabının
// ham yapısını özetler. Normal pipeline bunu çağırmaz; kredi harcar, yalnız DevTools içindir.
export async function kelimeSubtitleTestYeniTask() {
  const c = await cfg();
  if (!c.apiKey) throw new Error("api key girilmemiş");
  if (!c.voiceId) throw new Error("GenAIPro sesi seçilmedi (voice_id)");
  const model = c.modelId || "eleven_multilingual_v2";
  const ayar = {
    speed: clamp(c.speed, 0.7, 1.2, 1.0),
    stability: clamp(c.stability, 0, 1, 0.5),
    similarity: clamp(c.similarity, 0, 1, 0.75),
    style: clamp(c.style, 0, 1, 0),
    use_speaker_boost: c.speakerBoost !== false
  };
  const tabId = await genaiproTabHazirla();
  const [enj] = await chrome.scripting.executeScript({
    target: { tabId }, world: "MAIN",
    args: [c.apiKey, c.voiceId, model, ayar],
    func: sayfadaKelimeSubtitleTestYeniTask
  });
  const r = enj?.result || { ok: false, hata: "enjeksiyon boş döndü" };
  return apiKeyTemizle(r, c.apiKey);
}

function clamp(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function apiKeyTemizle(deger, apiKey) {
  if (!apiKey) return deger;
  const temizle = (v) => {
    if (typeof v === "string") return v.split(apiKey).join("[REDACTED_API_KEY]");
    if (Array.isArray(v)) return v.map(temizle);
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, val] of Object.entries(v)) o[k] = temizle(val);
      return o;
    }
    return v;
  };
  return temizle(deger);
}

// DOĞRUDAN API (2026-10-18). Resmi API Bearer anahtarıyla çalışıyor ve genaipro.io Cloudflare
// kapısı koymuyor (anahtarsız istek 401 JSON döndü, HTML değil). Uzantının host_permissions'ı
// genaipro.io'yu kapsadığı için istekler service worker'dan DOĞRUDAN atılır; sekme gerekmez,
// "sekme uyuyor" hatası biter. Doğrudan mod ilk KREDİ okumasında (GET, kredi harcamaz, idempotent)
// doğrulanır; ağ/CORS hatası verirse worker ömrü boyunca eski sekme yoluna düşülür — kredi
// harcayan POST hiçbir zaman doğrulanmamış bir yoldan gitmez (ağ hatası "belirsiz" sayılırdı).
const API_TABAN = "https://genaipro.io";
let dogrudanMod = null; // null = ölçülmedi, true = çalışıyor, false = sekmeye düş
const agHatasiMi = (m) => /Failed to fetch|NetworkError|CORS|net::|TypeError|Load failed|WAF/i.test(String(m || ""));

async function sekmedeCalistir(func, args) {
  const tabId = await genaiproTabHazirla();
  const [enj] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args, func });
  return enj?.result;
}

async function dogrudanModuOlc(apiKey) {
  if (dogrudanMod !== null) return dogrudanMod;
  try {
    const r = await sayfadaKredi(apiKey, API_TABAN);
    if (r && r.ok) { dogrudanMod = true; return true; }
    if (r && !agHatasiMi(r.hata)) { dogrudanMod = true; return true; } // API cevap verdi (ör. anahtar hatası): yol açık
    dogrudanMod = false;
    await log.uyari("GENAIPRO", "doğrudan API çağrısı ağ/CORS hatası verdi, genaipro.io sekmesi yoluna düşülüyor: " + String(r && r.hata));
  } catch (e) {
    dogrudanMod = false;
    await log.uyari("GENAIPRO", "doğrudan API çağrısı başarısız, sekme yoluna düşülüyor: " + String((e && e.message) || e));
  }
  return dogrudanMod;
}

// Görev oluşturan / görevle konuşan çağrılar HER ZAMAN genaipro.io sekmesinden (MAIN world) gider.
// Ölçüm (2026-10-20 20:58'den beri): service worker'dan giden POST /api/v1/labs/task boş gövdeli 403
// alıyor; aynı anahtar, aynı gövde sekmeden ve sitede çalışıyor, GET /credits worker'dan çalışıyor.
// Yani engel bağlama (sayfa değil arka plan) bakıyor; altyazı export'u da POST olduğu için görev
// sorgusu da sekmede. Doğrudan modda yalnız kredi okuması kalır (sağlık kontrolü sekmesiz çalışsın).
// Fonksiyon bildirimleri hoist edildiği için küme burada kurulabilir.
const SEKME_ZORUNLU = new Set([sayfadaSesBaslat, sayfadaSesBekle, sayfadaSadecAltyazi, sayfadaKelimeSubtitleTestYeniTask]);

// Tek giriş noktası: doğrudan mod açıksa ve çağrı sekme zorunlu değilse worker'dan, değilse sekmeden.
// Sekme yolunda "bekliyor:" (uyuyan sekme) hatası iki kez daha denenir; sekme hazırlığı uyuyan
// sekmeyi yeniden yüklüyor.
async function genaiproCalistir(func, args, apiKey) {
  if (!SEKME_ZORUNLU.has(func) && await dogrudanModuOlc(apiKey)) return func(...args, API_TABAN);
  let sonHata = null;
  for (let deneme = 0; deneme < 3; deneme++) {
    try { return await sekmedeCalistir(func, args); }
    catch (e) {
      sonHata = e;
      const m = String((e && e.message) || e);
      if (!/^bekliyor:/.test(m)) {
        // Kredi harcayan POST sekmede çalışırken sekme kapanır/yenilenirse executeScript
        // "Frame was removed" ile düşer ama istek GİTMİŞ olabilir. GENEL sayılırsa op izi
        // silinir ve sonraki tik ikinci görev açar (flow.js aynı durumu FLOW_BELIRSIZ yapıyor).
        if (func === sayfadaSesBaslat) {
          throw new Error("SES_BELIRSIZ: seslendirme isteği sekmede çalışırken sekme kayboldu (" + m + ") — GenAIPro'da görev oluşmuş ve kredi harcanmış olabilir, kontrol etmeden yeniden deneme");
        }
        throw e;
      }
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw sonHata;
}

// Sekme "complete" olana kadar bekler. Zaman aşımında sekme HÂLÂ yükleniyorsa bu bir oturum
// hatası değil: Chrome sekmeyi uyutmuş ya da sayfa yavaş. Eskiden "oturum: genaipro sekmesi
// yüklenmedi (giriş yok?)" diyordu ve sağlık kontrolü ES kanalında kredi okunabilirken
// OTURUM alarmı veriyordu (2026-10-15). Mesaj "bekliyor:" ile sınıflanır; çağıran yeniden dener.
async function sekmeTamamlanmasiniBekle(tabId) {
  const simdiki = await chrome.tabs.get(tabId).catch(() => null);
  if (simdiki && simdiki.status === "complete" && !simdiki.discarded) return;
  if (simdiki && simdiki.discarded && chrome.tabs.reload) await chrome.tabs.reload(tabId).catch(() => {});
  await new Promise((resolve, reject) => {
    const t = setTimeout(async () => {
      chrome.tabs.onUpdated.removeListener(d);
      const son = await chrome.tabs.get(tabId).catch(() => null);
      if (son && son.status === "complete" && !son.discarded) return resolve();
      reject(new Error("bekliyor: genaipro sekmesi henüz yüklenmedi (uyuyor ya da yavaş) — biraz sonra yeniden dene"));
    }, HAZIRLIK_TIMEOUT);
    function d(id, info) {
      if (id === tabId && info.status === "complete") {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(d);
        setTimeout(resolve, 500);
      }
    }
    chrome.tabs.onUpdated.addListener(d);
  });
}

async function genaiproTabHazirla() {
  const mevcut = await chrome.tabs.query({ url: GENAI_PRO_URL_PATTERNS });
  const uygun = mevcut.find((t) => t && t.id && GENAI_PRO_URL_RE.test(String(t.url || "")));
  if (uygun) {
    // Uyutulmuş (discarded) ya da hâlâ yüklenen sekmede script çalışmaz; önce uyandır.
    if (uygun.discarded === true || (uygun.status && uygun.status !== "complete")) await sekmeTamamlanmasiniBekle(uygun.id);
    return uygun.id;
  }
  const yeni = await chrome.tabs.create({ url: "https://genaipro.io/labs", active: false });
  await sekmeTamamlanmasiniBekle(yeni.id);
  const guncel = await chrome.tabs.get(yeni.id).catch(() => yeni);
  if (!GENAI_PRO_URL_RE.test(String(guncel && guncel.url || ""))) {
    throw new Error("oturum: GenAIPro sekmesi izinli hostta değil: " + String(guncel && guncel.url || "(url yok)").slice(0, 180));
  }
  return yeni.id;
}

// --- Sayfa bağlamında (MAIN world). Tarayıcı isteği olduğu için WAF geçer. ---

// Kalan krediyi oku.
function sayfadaKredi(apiKey, taban = "") {
  return (async () => {
    try {
      const r = await fetch(taban + "/api/v1/labs/credits", { headers: { "Authorization": "Bearer " + apiKey } });
      // Cloudflare/WAF 403'ü HTML döner, API'nin 403'ü JSON: ilki anahtar hatası değil, yol kapalı
      // demek (doğrudan mod ölçümü sekme yoluna düşsün), ikincisi gerçekten oturum hatası.
      if (r.status === 403 && !/json/i.test(String(r.headers.get("content-type") || ""))) return { ok: false, hata: "WAF 403 (HTML cevap) — bu yoldan API'ye ulaşılamıyor" };
      if (r.status === 401 || r.status === 403) return { ok: false, hata: "oturum: GenAIPro API key geçersiz (" + r.status + ")" };
      if (!r.ok) return { ok: false, hata: "genaipro kredi " + r.status };
      const j = await r.json();
      // Gerçek şekil: [{amount, expire_at}] — süresi dolmamış kredi paketlerinin toplamı.
      let kalan = NaN;
      if (Array.isArray(j)) {
        const simdi = Date.now();
        kalan = j.reduce((t, p) => {
          const gecerli = !p.expire_at || new Date(p.expire_at).getTime() > simdi;
          return t + (gecerli ? (Number(p.amount) || 0) : 0);
        }, 0);
      } else {
        kalan = Number(j.credits ?? j.credit ?? j.remaining ?? j.balance ?? j.amount);
      }
      return { ok: Number.isFinite(kalan), kalan, hata: Number.isFinite(kalan) ? null : "kredi alanı bulunamadı: " + JSON.stringify(j).slice(0, 120) };
    } catch (e) { return { ok: false, hata: String((e && e.message) || e) }; }
  })();
}

// Üretimi başlat → task_id. (KREDİ BURADA HARCANIR — bir kez çağrılmalı.)
export function sayfadaSesBaslat(metin, apiKey, voiceId, model, ayar, taban = "") {
  return (async () => {
    try {
      const h = { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" };
      const govde = Object.assign({ input: metin, voice_id: voiceId, model_id: model }, ayar);
      // KREDİ HARCAYAN, IDEMPOTENT OLMAYAN POST. Cevap alınamazsa sunucunun task'ı oluşturup
      // oluşturmadığı BİLİNEMEZ; bu yüzden ağ hatası sıradan hata gibi ele alınamaz. Flow'daki
      // FLOW_BELIRSIZ ile aynı desen: otomatik tekrar kesilir, operatör çağrılır.
      let cr;
      try {
        cr = await fetch(taban + "/api/v1/labs/task", { method: "POST", headers: h, body: JSON.stringify(govde) });
      } catch (agHatasi) {
        return { ok: false, hata: "SES_BELIRSIZ: seslendirme isteği gönderildi ama cevap alınamadı (" + String((agHatasi && agHatasi.message) || agHatasi) + ") — GenAIPro'da görev oluşmuş ve kredi harcanmış olabilir, kontrol etmeden yeniden deneme" };
      }
      // 401/403'te görev OLUŞMAZ (kredi gitmez), yani tekrar güvenli. Ama sebep üç şey olabilir
      // ve hepsini "anahtar geçersiz" demek yanlış teşhise götürüyordu (2026-10-21: kredi GET aynı
      // anahtarla geçerken seslendirme POST 403 aldı): WAF/Cloudflare (HTML gövde → bu yol
      // kapalı, sekme yoluna dön), API 403 JSON (model/ses izni → gövde kayda), 401 (anahtar).
      if (cr.status === 401 || cr.status === 403) {
        let govdeMetni = "";
        try { govdeMetni = (await cr.text()).slice(0, 300); } catch (e) { /* gövde isteğe bağlı */ }
        const tip = String((cr.headers && typeof cr.headers.get === "function" && cr.headers.get("content-type")) || "");
        const html = /html/i.test(tip) || /^\s*<(!doctype|html)/i.test(govdeMetni) || /cloudflare|attention required|just a moment/i.test(govdeMetni);
        // Boş ya da HTML gövdeli 403 = istek kapıda kesildi, görev OLUŞMADI: SES_BELIRSIZ değil,
        // tekrar güvenli. Sekmeden de geliyorsa operatör görmeli (giriş, Cloudflare doğrulaması).
        if (cr.status === 403 && (html || !govdeMetni.trim())) {
          return { ok: false, waf: true, hata: "genaipro create 403 (" + (html ? "HTML/WAF" : "boş gövde") + "): istek kapıda reddedildi, görev oluşmadı — genaipro.io sekmesinde giriş ve Cloudflare doğrulamasını kontrol et" };
        }
        if (cr.status === 401) return { ok: false, hata: "oturum: GenAIPro API key reddedildi (401): " + govdeMetni.replace(/\s+/g, " ") };
        return { ok: false, hata: "genaipro create 403 (anahtar değil: model/ses izni ya da hesap kısıtı olabilir): " + (govdeMetni.replace(/\s+/g, " ") || "gövde boş") };
      }
      // 5xx: istek sunucuya ULAŞTI. Görev oluşmuş olabilir → yine belirsiz.
      if (cr.status >= 500) return { ok: false, hata: "SES_BELIRSIZ: GenAIPro " + cr.status + " döndü — görev oluşmuş olabilir, kontrol etmeden yeniden deneme" };
      if (!cr.ok) return { ok: false, hata: "genaipro create " + cr.status + ": " + (await cr.text()).slice(0, 160) };
      let task_id;
      try {
        task_id = (await cr.json()).task_id;
      } catch (e) {
        return { ok: false, hata: "SES_BELIRSIZ: cevap gövdesi okunamadı — görev oluşmuş olabilir" };
      }
      if (!task_id) return { ok: false, hata: "SES_BELIRSIZ: task_id dönmedi — görev oluşmuş olabilir" };
      return { ok: true, taskId: task_id };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// Sadece altyazı URL'sini getir ve VTT içeriğini de sayfa bağlamında çek.
// TEK SORGU — bloke etmez. Altyazı yoksa üretimi tetikler ve hemen döner;
// çağıran sonraki alarm tikinde tekrar dener (bkz. background.js FFMPEG_MONTAJ altyazi_kurtarma_sonu).
// VTT'yi sayfa bağlamında fetch etmek CORS/host_permissions sorununu önler.
export function sayfadaSadecAltyazi(taskId, apiKey, taban = "") {
  return (async () => {
    try {
      const h = { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" };
      const res = await fetch(taban + "/api/v1/labs/task/" + taskId, { headers: h });
      if (!res.ok) return { ok: true, altyaziUrl: null, vttMetin: null, tani: "task sorgusu HTTP " + res.status };
      const t = await res.json();
      const bulunan = altyaziBul(t);
      if (bulunan && bulunan.vtt) return { ok: true, altyaziUrl: null, vttMetin: bulunan.vtt, tani: null };
      const altyaziUrl = (bulunan && bulunan.url) || null;
      if (altyaziUrl) {
        try {
          const vr = await fetch(altyaziUrl);
          const vttMetin = vr.ok ? await vr.text() : null;
          return { ok: true, altyaziUrl, vttMetin, tani: vr.ok ? null : "VTT indirilemedi: HTTP " + vr.status };
        } catch (e) {
          return { ok: true, altyaziUrl, vttMetin: null, tani: "VTT fetch hatası: " + String((e && e.message) || e) };
        }
      }
      // Altyazı yok → üretimini tetikle (idempotent, birden fazla kez güvenli).
      // Cevabın yapısı da yazılır: aday alan listesi sabit, sağlayıcı adı değiştirirse
      // sessizce boşa düşeriz. Hangi anahtarda ne var görünsün (bkz. sayfadaSesBekle).
      const ozet = (o) => {
        if (!o || typeof o !== "object") return JSON.stringify(o);
        return Object.keys(o).map((k) => {
          const v = o[k];
          const tur = v === null ? "null" : Array.isArray(v) ? ("dizi[" + v.length + "]")
            : typeof v === "object" ? "nesne{" + Object.keys(v).slice(0, 6).join(",") + "}"
            : typeof v === "string" ? (v ? "metin(" + v.length + ")" : "BOS")
            : String(v);
          return k + ":" + tur;
        }).join(" ");
      };
      let ham = "";
      try { ham = JSON.stringify(t.subtitle); } catch (e) { ham = String(t.subtitle); }
      let tani = "kullanılabilir altyazı yok — subtitle=" + String(ham).slice(0, 120)
        + " | task: " + ozet(t).slice(0, 400)
        + " | result: " + ozet(t.result).slice(0, 400);
      try {
        const pr = await fetch(taban + "/api/v1/labs/task/subtitle/" + taskId, { method: "POST", headers: h, body: JSON.stringify(altyaziGovdesi()) });
        const govde = await pr.text().catch(() => "");
        if (!pr.ok) {
          tani = "subtitle POST reddedildi: HTTP " + pr.status + " " + govde.slice(0, 200);
        } else {
          // Export sonucu cevabın kendisinde gelmiş olabilir.
          const c = cevaptanAltyazi(govde);
          if (c && c.vtt) return { ok: true, altyaziUrl: null, vttMetin: c.vtt, tani: null };
          if (c && c.url) {
            try {
              const vr = await fetch(c.url);
              if (vr.ok) return { ok: true, altyaziUrl: c.url, vttMetin: await vr.text(), tani: null };
              tani = "VTT indirilemedi: HTTP " + vr.status;
            } catch (e) { tani = "VTT fetch hatası: " + String((e && e.message) || e); }
            return { ok: true, altyaziUrl: c.url, vttMetin: null, tani };
          }
          tani = "altyazı export tetiklendi (HTTP " + pr.status + ") — cevap: " + govde.slice(0, 200);
        }
      } catch (e) { tani = "subtitle POST hatası: " + String((e && e.message) || e); }
      return { ok: true, altyaziUrl: null, vttMetin: null, tani };
    } catch (e) { return { ok: false, hata: String((e && e.message) || e) }; }

    // Spec varsayılanları (42/2/7). Projenin ilk sürümünde bunlar kullanılıyordu ve altyazı
    // sorunsuz geliyordu; 40/2/5'e çekmenin bir gerekçesi yoktu, varsayılana dönüldü.
    function altyaziGovdesi() {
      return { max_characters_per_line: 42, max_lines_per_cue: 2, max_seconds_per_cue: 7 };
    }

    // Export POST'unun cevabından altyazı çıkar: gövde ya ham VTT, ya URL içeren JSON olabilir.
    function cevaptanAltyazi(govde) {
      const s = String(govde || "").trim();
      if (!s) return null;
      if (/^WEBVTT/i.test(s)) return { vtt: s };
      try { return derinAra(JSON.parse(s), 0); } catch (e) { return null; }
    }

    // Altyazı alanı sabit bir şekle sahip değil: bazen düz URL string'i, bazen nesne,
    // bazen dizi geliyor. Sabit anahtar listesi yerine derin arama yapılır.
    // Döner: { url } | { vtt } | null  — vtt, içeriğin doğrudan gömülü geldiği durum.
    function altyaziBul(t) {
      if (!t || typeof t !== "object") return null;
      const adaylar = [
        t.subtitle, t.subtitle_url, t.subtitleUrl, t.subtitles, t.srt, t.vtt,
        t.result && t.result.subtitle, t.result && t.result.subtitle_url, t.result && t.result.subtitleUrl
      ];
      for (const a of adaylar) {
        const b = derinAra(a, 0);
        if (b) return b;
      }
      return null;
    }

    function derinAra(v, derinlik) {
      if (v == null || derinlik > 4) return null;
      if (typeof v === "string") {
        const s = v.trim();
        if (!s) return null;
        // VTT/SRT içeriği doğrudan gömülü gelmiş olabilir — indirmeye gerek yok.
        if (/^WEBVTT/i.test(s) || /^\d+\s*\r?\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(s)) return { vtt: s };
        if (/^https?:\/\//i.test(s)) return { url: s };
        if (/^\/[^\s]*\.(vtt|srt)(\?|$)/i.test(s)) return { url: (taban || "") + s }; // site-köklü yol: worker'da API tabanıyla, sayfada göreli
        return null;
      }
      if (Array.isArray(v)) {
        for (const x of v) { const b = derinAra(x, derinlik + 1); if (b) return b; }
        return null;
      }
      if (typeof v === "object") {
        for (const k of Object.keys(v)) { const b = derinAra(v[k], derinlik + 1); if (b) return b; }
        return null;
      }
      return null;
    }
  })();
}

// Var olan işi kontrol et / bekle. Kredi harcamaz; tekrar tekrar çağrılabilir.
// TEK SORGU — bloke etmez. Eskiden bu fonksiyon tek executeScript çağrısı içinde sesi 120 sn,
// altyazıyı 60 sn bekliyordu; toplam üç dakikaya yaklaşan bir çağrı MV3 service worker
// yaşam döngüsüne ters (worker ortada kapanabilir). Artık durum bir kez okunur, hazır
// değilse çağıran bir sonraki tikte tekrar bakar. Kredi harcamaz, sınırsız tekrarlanabilir.
// export yalnızca test içindir: bu fonksiyon sayfa bağlamına KAYNAK OLARAK gönderiliyor,
// dolayısıyla modül kapsamından hiçbir şeye erişemez — dışarı açmak davranışını değiştirmez.
export function sayfadaSesBekle(taskId, apiKey, altyaziIstendi, tekrarIste, altyaziMod, taban = "") {
  return (async () => {
    try {
      const h = { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" };
      const gr = await fetch(taban + "/api/v1/labs/task/" + taskId, { headers: h });
      if (!gr.ok) {
        // SES_TASK_GECERSIZ: bu task artık kullanılamaz. Aynı id'yi sorgulamayı sürdürmek
        // sonsuza dek aynı hatayı verir; orkestratör bu işareti görüp izi temizler (bkz. tik()).
        if (gr.status === 404) return { ok: false, hata: "SES_TASK_GECERSIZ: ses görevi bulunamadı (task " + taskId.slice(0, 12) + "… — süresi dolmuş olabilir), yeni seslendirme gerekiyor" };
        // 401/403: anahtar iptal — OTURUM sınıfı bekletir, kredi harcamaz. Diğerleri (429/5xx)
        // "hazır değil" ama sebebi görünsün: eskiden 30 dk sessizce beklenip zaman aşımına düşülüyordu.
        if (gr.status === 401 || gr.status === 403) return { ok: false, hata: "oturum: GenAIPro API key reddedildi (" + gr.status + ") — task sorgusu" };
        return { ok: true, hazir: false, url: null, altyaziUrl: null, altyaziIstendi, tani: "task sorgusu HTTP " + gr.status };
      }
      const t = await gr.json();
      if (t.status === "failed") return { ok: false, hata: "SES_TASK_GECERSIZ: seslendirme başarısız (task " + taskId.slice(0, 12) + "…), yeni seslendirme gerekiyor" };
      const sesUrl = sesUrlBul(t);
      if (t.status !== "completed" || !sesUrl) return { ok: true, hazir: false, url: null, altyaziUrl: null, altyaziIstendi };

      // Ses hazır. Altyazı: varsa URL'yi al ve VTT'yi SAYFA BAĞLAMINDA çek (CDN CORS sorunu yok).
      // Yoksa üretimini BİR KEZ tetikle — sonraki sorguda veya FFMPEG_MONTAJ adımında kurtarılır.
      const bulunan = altyaziBul(t);
      let altyaziUrl = (bulunan && bulunan.url) || null;
      let vttMetin = (bulunan && bulunan.vtt) || null;
      let istendi = !!altyaziIstendi;
      let tani = null; // altyazı bulunamadığında neden bulunamadığını görünür yapar
      if (vttMetin) {
        // İçerik doğrudan cevapta gelmiş — indirmeye gerek yok.
      } else if (altyaziUrl) {
        try {
          const vr = await fetch(altyaziUrl);
          if (vr.ok) vttMetin = await vr.text();
          else tani = "VTT indirilemedi: HTTP " + vr.status;
        } catch (e) { tani = "VTT fetch hatası: " + String((e && e.message) || e); }
      } else if (!istendi || tekrarIste) {
        // Export ÜCRETSİZ bir biçimlendirme işlemi (kredi TTS üretiminde harcandı), tekrarı güvenli.
        // Tek seferlik bayrağa güvenmek ölümcüldü: POST sessizce başarısız olduğunda bayrak kalıcı
        // true kalıyor ve altyazı bir daha HİÇ tetiklenmiyordu. Bu yüzden periyodik tetiklenir.
        //
        // Karar artık ÇAĞIRANDA ve duvar saatine göre veriliyor. Eskiden burada "poll sayacı % 4"
        // vardı; yoklama aralığı değişince tetikleme sıklığı da sessizce değişiyordu.
        try {
          const pr = await fetch(taban + "/api/v1/labs/task/subtitle/" + taskId, { method: "POST", headers: h, body: JSON.stringify(altyaziGovdesi()) });
          const govde = await pr.text().catch(() => "");
          if (pr.ok) {
            istendi = true;
            // Export SONUCU cevabın kendisinde gelmiş olabilir (URL ya da doğrudan VTT).
            // Bunu okumamak, hazır altyazıyı görmezden gelip tur saymaya devam etmek demekti.
            const c = cevaptanAltyazi(govde);
            if (c && c.vtt) { vttMetin = c.vtt; tani = null; }
            else if (c && c.url) { altyaziUrl = c.url; tani = null; }
            else tani = "altyazı export tetiklendi (HTTP " + pr.status + ") — cevap: " + govde.slice(0, 200);
          } else {
            // Tetikleme başarısız → istendi işaretlenmez, sonraki tik tekrar dener.
            tani = "subtitle POST reddedildi: HTTP " + pr.status + " " + govde.slice(0, 200);
          }
        } catch (e) { tani = "subtitle POST hatası: " + String((e && e.message) || e); }
      } else {
        // Yalnızca t.subtitle'ı yazmak yetmiyordu: alan boş görünüyor ama altyazı SİTEDE
        // varsa, içerik başka bir alanda ya da başka bir uçta demektir. Aday listesi sabit
        // (bkz. altyaziBul) ve sağlayıcı alan adını değiştirirse sessizce boşa düşüyoruz.
        // Bu yüzden cevabın YAPISI da yazılır — hangi anahtarlarda ne tür değer var.
        const ozet = (o, on) => {
          if (!o || typeof o !== "object") return on + "=" + JSON.stringify(o);
          return Object.keys(o).map((k) => {
            const v = o[k];
            const tur = v === null ? "null" : Array.isArray(v) ? ("dizi[" + v.length + "]")
              : typeof v === "object" ? "nesne{" + Object.keys(v).slice(0, 6).join(",") + "}"
              : typeof v === "string" ? (v ? "metin(" + v.length + ")" : "BOS")
              : String(v);
            return k + ":" + tur;
          }).join(" ");
        };
        let ham = "";
        try { ham = JSON.stringify(t.subtitle); } catch (e) { ham = String(t.subtitle); }
        tani = "altyazı istendi ama kullanılabilir URL/içerik yok — subtitle=" + String(ham).slice(0, 120)
          + " | task: " + ozet(t, "t").slice(0, 400)
          + " | result: " + ozet(t.result, "result").slice(0, 400);
      }
      // POST cevabından URL geldiyse içeriği burada çekilir (yukarıdaki dal atlanmıştı).
      if (altyaziUrl && !vttMetin) {
        try {
          const vr = await fetch(altyaziUrl);
          if (vr.ok) vttMetin = await vr.text();
          else tani = "VTT indirilemedi: HTTP " + vr.status;
        } catch (e) { tani = "VTT fetch hatası: " + String((e && e.message) || e); }
      }
      const kelimeZamanlari = alignmentBul(t);
      const alignmentTani = alignmentBul._tani || null;
      return { ok: true, hazir: true, url: sesUrl, altyaziUrl, vttMetin, altyaziIstendi: istendi, tani, kelimeZamanlari, alignmentTani };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }

    // Spec varsayılanları (42/2/7). Projenin ilk sürümünde bunlar kullanılıyordu ve altyazı
    // sorunsuz geliyordu; 40/2/5'e çekmenin bir gerekçesi yoktu, varsayılana dönüldü.
    function altyaziGovdesi() {
      if (altyaziMod === "active_word") {
        return { max_characters_per_line: 10, max_lines_per_cue: 1, max_seconds_per_cue: 1 };
      }
      return { max_characters_per_line: 42, max_lines_per_cue: 2, max_seconds_per_cue: 7 };
    }

    // Export POST'unun cevabından altyazı çıkar: gövde ya ham VTT, ya URL içeren JSON olabilir.
    function cevaptanAltyazi(govde) {
      const s = String(govde || "").trim();
      if (!s) return null;
      if (/^WEBVTT/i.test(s)) return { vtt: s };
      try { return derinAra(JSON.parse(s), 0); } catch (e) { return null; }
    }

    // Altyazı alanı sabit bir şekle sahip değil: bazen düz URL string'i, bazen nesne,
    // bazen dizi geliyor. Sabit anahtar listesi yerine derin arama yapılır.
    // Döner: { url } | { vtt } | null  — vtt, içeriğin doğrudan gömülü geldiği durum.
    function altyaziBul(t) {
      if (!t || typeof t !== "object") return null;
      const adaylar = [
        t.subtitle, t.subtitle_url, t.subtitleUrl, t.subtitles, t.srt, t.vtt,
        t.result && t.result.subtitle, t.result && t.result.subtitle_url, t.result && t.result.subtitleUrl
      ];
      for (const a of adaylar) {
        const b = derinAra(a, 0);
        if (b) return b;
      }
      return null;
    }

    function derinAra(v, derinlik) {
      if (v == null || derinlik > 4) return null;
      if (typeof v === "string") {
        const s = v.trim();
        if (!s) return null;
        // VTT/SRT içeriği doğrudan gömülü gelmiş olabilir — indirmeye gerek yok.
        if (/^WEBVTT/i.test(s) || /^\d+\s*\r?\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(s)) return { vtt: s };
        if (/^https?:\/\//i.test(s)) return { url: s };
        if (/^\/[^\s]*\.(vtt|srt)(\?|$)/i.test(s)) return { url: (taban || "") + s }; // site-köklü yol: worker'da API tabanıyla, sayfada göreli
        return null;
      }
      if (Array.isArray(v)) {
        for (const x of v) { const b = derinAra(x, derinlik + 1); if (b) return b; }
        return null;
      }
      if (typeof v === "object") {
        for (const k of Object.keys(v)) { const b = derinAra(v[k], derinlik + 1); if (b) return b; }
        return null;
      }
      return null;
    }

    // ElevenLabs character-level alignment → { text, start, end }[] sözleşmesi.
    // Cascade: words[] → normalized_alignment → alignment. Biri başarısız olursa
    // bir sonraki aday denenir (kısa devre yok). Validator reddederse de devam eder.
    function alignmentBul(t) {
      if (!t) return null;

      const tani = {
        adaylar: { words: false, normalized_alignment: false, alignment: false },
        secilen: null,
        taskKeys: Object.keys(t).slice(0, 12),
        resultType: t.result == null ? "null" : Array.isArray(t.result) ? "array" : typeof t.result,
      };

      // words[] kolu — validator reddederse character kolu denenir.
      const words = (t.result && typeof t.result === "object" && t.result.words) || t.words;
      if (Array.isArray(words) && words.length) {
        tani.adaylar.words = true;
        const liste = words.map((w) => {
          const startHam = w.start   ?? w.start_time   ?? w.start_seconds;
          const endHam   = w.end     ?? w.end_time     ?? w.end_seconds;
          return { text: String(w.word ?? w.text ?? ""), start: Number(startHam), end: Number(endHam) };
        }).filter((w) => w.text.trim());
        if (kelimeDogrula(liste)) {
          tani.secilen = "words";
          alignmentBul._tani = tani;
          return liste;
        }
      }

      // Character-level candidates — cascade: biri starts/ends eksikse veya validator
      // reddederse bir sonraki aday denenir. ends zorunlu — starts fallback yok.
      const charKandidatlar = [
        { alan: "normalized_alignment", deger: (t.result && typeof t.result === "object" && t.result.normalized_alignment) || t.normalized_alignment },
        { alan: "alignment",            deger: (t.result && typeof t.result === "object" && t.result.alignment) || t.alignment },
      ];
      for (const k of charKandidatlar) {
        if (!k.deger || !Array.isArray(k.deger.characters)) continue;
        tani.adaylar[k.alan] = true;

        const chars  = k.deger.characters;
        const starts = k.deger.character_start_times_seconds;
        const ends   = k.deger.character_end_times_seconds;
        // ends zorunlu ve uzunluklar eşleşmeli — sahte timing üretmemek için.
        if (
          !Array.isArray(starts) || starts.length !== chars.length ||
          !Array.isArray(ends)   || ends.length   !== chars.length
        ) continue;

        const liste = karakterdenKelime(chars, starts, ends);
        if (kelimeDogrula(liste)) {
          tani.secilen = k.alan;
          alignmentBul._tani = tani;
          return liste;
        }
      }

      alignmentBul._tani = tani;
      return null;
    }

    // t.result string URL veya { url, audio_url, audioUrl } objesi olabilir.
    // Yalnızca string URL dönünce ses hazır sayılır; obje ama URL yoksa beklenmeye devam.
    function sesUrlBul(t) {
      if (typeof t.result === "string" && t.result) return t.result;
      if (t.result && typeof t.result === "object") {
        return t.result.url ?? t.result.audio_url ?? t.result.audioUrl ?? null;
      }
      return null;
    }

    // Karakter dizisini whitespace sınırlarında gruplayan ve [{ text, start, end }] üreten yardımcı.
    function karakterdenKelime(chars, starts, ends) {
      const sonuc = [];
      let metin = "", bas = null, son = null;
      for (let i = 0; i < chars.length; i++) {
        const c = chars[i];
        if (/\s/.test(c)) {
          if (metin.trim()) sonuc.push({ text: metin.trim(), start: bas, end: son });
          metin = ""; bas = null; son = null;
        } else {
          if (bas === null) bas = Number(starts[i]);
          son = Number(ends[i]);
          metin += c;
        }
      }
      if (metin.trim()) sonuc.push({ text: metin.trim(), start: bas, end: son });
      return sonuc;
    }

    // Sözleşme ihlali varsa false döner → özellik kapanır, normal SRT render devam eder.
    function kelimeDogrula(liste) {
      if (!Array.isArray(liste) || liste.length === 0) return false;
      let onceki = -1;
      for (const kz of liste) {
        if (typeof kz.text !== "string" || !kz.text.trim()) return false;
        if (!Number.isFinite(kz.start) || !Number.isFinite(kz.end)) return false;
        if (kz.start < 0 || kz.end <= kz.start) return false;
        if (kz.start < onceki - 0.001) return false; // monotonluk (küçük float toleransı)
        onceki = kz.start;
      }
      return true;
    }
  })();
}

export function subtitleProbeOzeti(hamGovde, subtitleHttpStatus) {
  const rawPreview = kisalt(hamGovde, 1500);
  const sonuc = {
    ok: true,
    subtitleHttpStatus,
    rawType: "text",
    rawPreview,
    topLevelKeys: null,
    deepTimingCandidates: bosTimingCandidates(),
    structureSummary: []
  };
  let json = null;
  try {
    json = JSON.parse(String(hamGovde || ""));
    sonuc.rawType = "json";
  } catch (e) {
    return sonuc;
  }
  sonuc.topLevelKeys = json && typeof json === "object" && !Array.isArray(json) ? Object.keys(json) : [];
  sonuc.deepTimingCandidates = timingAdaylariniBul(json);
  sonuc.structureSummary = yapiOzeti(json);
  if (
    Number(json && json.code) === 400 &&
    /Task already has subtitle/i.test(String(json && json.error || json && json.message || ""))
  ) {
    sonuc.ok = false;
    sonuc.hata = "probe başarısız: Task already has subtitle — yeni task'ta ilk subtitle POST bekleniyordu";
  }
  return sonuc;
}

const TIMING_ALANLARI = [
  "words",
  "word_timestamps",
  "alignment",
  "normalized_alignment",
  "characters",
  "character_start_times_seconds",
  "character_end_times_seconds",
  "start",
  "end",
  "start_time",
  "end_time"
];

function bosTimingCandidates() {
  return {
    words: [],
    word_timestamps: [],
    alignment: [],
    normalized_alignment: [],
    characters: [],
    character_start_times_seconds: [],
    character_end_times_seconds: [],
    start: [],
    end: [],
    start_time: [],
    end_time: []
  };
}

function timingAdaylariniBul(kok) {
  const sonuc = bosTimingCandidates();
  const gez = (v, yol, derinlik) => {
    if (v == null || derinlik > 6) return;
    if (Array.isArray(v)) {
      for (let i = 0; i < Math.min(v.length, 20); i++) gez(v[i], `${yol}[${i}]`, derinlik + 1);
      return;
    }
    if (typeof v !== "object") return;
    for (const [k, deger] of Object.entries(v)) {
      const p = yol ? `${yol}.${k}` : k;
      if (TIMING_ALANLARI.includes(k)) sonuc[k].push(degerOzeti(p, deger));
      gez(deger, p, derinlik + 1);
    }
  };
  gez(kok, "", 0);
  return sonuc;
}

function yapiOzeti(kok) {
  const sonuc = [];
  const gez = (v, yol, derinlik) => {
    if (v == null || derinlik > 4 || sonuc.length >= 80) return;
    if (Array.isArray(v)) {
      sonuc.push(degerOzeti(yol || "$", v));
      for (let i = 0; i < Math.min(v.length, 5); i++) gez(v[i], `${yol || "$"}[${i}]`, derinlik + 1);
      return;
    }
    if (typeof v === "object") {
      sonuc.push(degerOzeti(yol || "$", v));
      for (const [k, deger] of Object.entries(v).slice(0, 12)) gez(deger, yol ? `${yol}.${k}` : k, derinlik + 1);
    }
  };
  gez(kok, "", 0);
  return sonuc;
}

function degerOzeti(path, deger) {
  const type = deger === null ? "null" : Array.isArray(deger) ? "array" : typeof deger;
  const o = { path, type };
  if (Array.isArray(deger)) {
    o.length = deger.length;
    o.preview = kisalt(JSON.stringify(deger.slice(0, 3)), 220);
  } else if (deger && typeof deger === "object") {
    o.keys = Object.keys(deger).slice(0, 12);
  } else if (typeof deger === "string") {
    o.length = deger.length;
    o.preview = kisalt(deger, 220);
  } else if (deger !== undefined) {
    o.preview = String(deger);
  }
  return o;
}

function kisalt(deger, n) {
  const s = String(deger || "");
  return s.length > n ? s.slice(0, n) + "...[truncated]" : s;
}

function vttCueOzeti(vttMetin) {
  const ilk30 = [];
  let cur = null;
  for (const satir of String(vttMetin || "").split(/\r?\n/)) {
    const m = satir.match(/^(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})/);
    if (m) {
      if (cur) ilk30.push(cueSon(cur));
      cur = { start: zamanSn(m[1]), end: zamanSn(m[2]), text: "" };
    } else if (cur && satir.trim() && !/^\d+$/.test(satir.trim()) && !/^WEBVTT/i.test(satir.trim())) {
      cur.text += (cur.text ? " " : "") + satir.trim();
    }
    if (ilk30.length >= 30) break;
  }
  if (cur && ilk30.length < 30) ilk30.push(cueSon(cur));
  return { cueCount: (String(vttMetin || "").match(/-->/g) || []).length, first30: ilk30 };
}

function cueSon(c) {
  return { start: c.start, end: c.end, text: c.text, wordCount: c.text.trim() ? c.text.trim().split(/\s+/).length : 0 };
}

function zamanSn(ts) {
  const [hh, mm, ss] = String(ts).replace(",", ".").split(":");
  return Number((Number(hh) * 3600 + Number(mm) * 60 + Number(ss)).toFixed(3));
}

// export — sayfa bağlamına kaynak olarak gönderilir, modül kapsamına erişemez.
export function sayfadaKelimeSubtitleTestYeniTask(apiKey, voiceId, model, ayar, taban = "") {
  return (async () => {
    const h = { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" };
    const createBody = Object.assign({
      input: "Merhaba dünya.",
      voice_id: voiceId,
      model_id: model || "eleven_multilingual_v2"
    }, ayar || {});

    try {
      let cr;
      try {
        cr = await fetch(taban + "/api/v1/labs/task", { method: "POST", headers: h, body: JSON.stringify(createBody) });
      } catch (e) {
        return { ok: false, hata: "SES_BELIRSIZ: probe create cevabı alınamadı; GenAIPro'da task oluşmuş olabilir, otomatik tekrar yapma" };
      }
      const createText = await cr.text().catch(() => "");
      if (cr.status === 401 || cr.status === 403) return { ok: false, hata: "oturum: GenAIPro API key geçersiz (" + cr.status + ")" };
      if (cr.status >= 500) return { ok: false, hata: "SES_BELIRSIZ: probe create GenAIPro " + cr.status + " döndü; task oluşmuş olabilir, otomatik tekrar yapma" };
      if (!cr.ok) return { ok: false, hata: "probe create HTTP " + cr.status + ": " + createText.slice(0, 180) };
      let taskId = null;
      try {
        const cj = JSON.parse(createText);
        taskId = cj.task_id || cj.taskId || cj.id || null;
      } catch (e) {
        return { ok: false, hata: "SES_BELIRSIZ: probe create JSON okunamadı; task oluşmuş olabilir" };
      }
      if (!taskId) return { ok: false, hata: "SES_BELIRSIZ: probe create task_id dönmedi; task oluşmuş olabilir" };

      let task = null;
      for (let i = 0; i < 20; i++) {
        const gr = await fetch(taban + "/api/v1/labs/task/" + taskId, { headers: h });
        if (gr.ok) {
          task = await gr.json().catch(() => null);
          const sesUrl = task && (
            (typeof task.result === "string" && task.result) ||
            (task.result && typeof task.result === "object" && (task.result.url || task.result.audio_url || task.result.audioUrl))
          );
          if (task && task.status === "completed" && sesUrl) break;
          if (task && task.status === "failed") return { ok: false, taskId, hata: "probe task failed" };
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      const sesUrl = task && (
        (typeof task.result === "string" && task.result) ||
        (task.result && typeof task.result === "object" && (task.result.url || task.result.audio_url || task.result.audioUrl))
      );
      if (!task || task.status !== "completed" || !sesUrl) return { ok: false, taskId, hata: "probe task kısa poll süresinde tamamlanmadı" };

      const pr = await fetch(taban + "/api/v1/labs/task/subtitle/" + taskId, {
        method: "POST", headers: h,
        body: JSON.stringify({ max_characters_per_line: 42, max_lines_per_cue: 2, max_seconds_per_cue: 7 })
      });
      const raw = await pr.text().catch(() => "");
      const ozet = subtitleProbeOzeti(raw, pr.status);

      let cueProbe = null;
      if (ozet.rawType === "text" && /^WEBVTT/i.test(String(raw || "").trim())) {
        cueProbe = Object.assign(vttCueOzeti(raw), { rawPreview: String(raw).slice(0, 500) });
      }
      let afterSubtitleTask = null;
      let afterSubtitlePolls = 0;
      let afterJson = null;
      for (let i = 0; i < 20; i++) {
        afterSubtitlePolls = i + 1;
        const ar = await fetch(taban + "/api/v1/labs/task/" + taskId, { headers: h });
        const afterRaw = await ar.text().catch(() => "");
        afterSubtitleTask = subtitleProbeOzeti(afterRaw, ar.status);
        afterJson = null;
        try { afterJson = JSON.parse(afterRaw); } catch (e) {}
        const status = String(afterJson && afterJson.status || "");
        const subtitle = afterJson && (afterJson.subtitle || afterJson.subtitle_url || afterJson.subtitleUrl || afterJson.subtitles);
        if (status === "completed" && subtitle) break;
        if (status === "failed") break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      const subtitleFileProbe = await subtitleDosyasiProbe(afterJson);
      const aggressiveCueProbe = await yeniTaskSubtitleCueProbe(
        "10/1/1",
        { max_characters_per_line: 10, max_lines_per_cue: 1, max_seconds_per_cue: 1 }
      );
      return { probeVersion: 4, taskId, ...ozet, cueProbe, afterSubtitlePolls, afterSubtitleTask, subtitleFileProbe, aggressiveCueProbe };
    } catch (e) { return { ok: false, hata: String(e && e.message || e) }; }

    async function yeniTaskSubtitleCueProbe(ad, subtitleBody) {
      const cr = await fetch(taban + "/api/v1/labs/task", { method: "POST", headers: h, body: JSON.stringify(createBody) });
      const createText = await cr.text().catch(() => "");
      if (!cr.ok) return { ok: false, ad, hata: "create HTTP " + cr.status + ": " + createText.slice(0, 180) };
      let tid = null;
      try {
        const cj = JSON.parse(createText);
        tid = cj.task_id || cj.taskId || cj.id || null;
      } catch (e) {
        return { ok: false, ad, hata: "create JSON okunamadı" };
      }
      if (!tid) return { ok: false, ad, hata: "create task_id dönmedi" };

      let t = null;
      for (let i = 0; i < 20; i++) {
        const gr = await fetch(taban + "/api/v1/labs/task/" + tid, { headers: h });
        if (gr.ok) {
          t = await gr.json().catch(() => null);
          const sesUrl = t && (
            (typeof t.result === "string" && t.result) ||
            (t.result && typeof t.result === "object" && (t.result.url || t.result.audio_url || t.result.audioUrl))
          );
          if (t && t.status === "completed" && sesUrl) break;
          if (t && t.status === "failed") return { ok: false, ad, taskId: tid, hata: "task failed" };
        }
        await new Promise((r) => setTimeout(r, 1500));
      }

      const pr = await fetch(taban + "/api/v1/labs/task/subtitle/" + tid, { method: "POST", headers: h, body: JSON.stringify(subtitleBody) });
      const postRaw = await pr.text().catch(() => "");
      const postProbe = subtitleProbeOzeti(postRaw, pr.status);
      let after = null, polls = 0;
      for (let i = 0; i < 20; i++) {
        polls = i + 1;
        const ar = await fetch(taban + "/api/v1/labs/task/" + tid, { headers: h });
        const raw = await ar.text().catch(() => "");
        try { after = JSON.parse(raw); } catch (e) { after = null; }
        const status = String(after && after.status || "");
        const subtitle = after && (after.subtitle || after.subtitle_url || after.subtitleUrl || after.subtitles);
        if (status === "completed" && subtitle) {
          return {
            ok: true,
            ad,
            taskId: tid,
            subtitleBody,
            subtitleHttpStatus: pr.status,
            postRawPreview: String(postRaw || "").slice(0, 500),
            postProbe,
            afterSubtitlePolls: polls,
            afterSubtitleTask: subtitleProbeOzeti(raw, ar.status),
            subtitleFileProbe: await subtitleDosyasiProbe(after)
          };
        }
        if (status === "failed") break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      return { ok: false, ad, taskId: tid, subtitleBody, subtitleHttpStatus: pr.status, postRawPreview: String(postRaw || "").slice(0, 500), postProbe, afterSubtitlePolls: polls, hata: "subtitle poll tamamlanmadı" };
    }

    async function subtitleDosyasiProbe(taskJson) {
      const url = subtitleUrlBul(taskJson);
      if (!url) return null;
      try {
        const sr = await fetch(url);
        const text = sr.ok ? await sr.text() : "";
        return Object.assign({ ok: sr.ok, url, httpStatus: sr.status, rawPreview: text.slice(0, 800) }, sr.ok ? vttCueOzeti(text) : {});
      } catch (e) {
        return { ok: false, url, hata: String(e && e.message || e) };
      }
    }

    function subtitleUrlBul(taskJson) {
      if (!taskJson || typeof taskJson !== "object") return null;
      const aday = taskJson.subtitle || taskJson.subtitle_url || taskJson.subtitleUrl ||
        (taskJson.subtitles && (taskJson.subtitles.url || taskJson.subtitles.srt || taskJson.subtitles.vtt));
      return typeof aday === "string" && /^https?:\/\//i.test(aday) ? aday : null;
    }

    function subtitleProbeOzeti(hamGovde, subtitleHttpStatus) {
      const rawPreview = kisalt(hamGovde, 1500);
      const sonuc = {
        ok: true,
        subtitleHttpStatus,
        rawType: "text",
        rawPreview,
        topLevelKeys: null,
        deepTimingCandidates: bosTimingCandidates(),
        structureSummary: []
      };
      let json = null;
      try {
        json = JSON.parse(String(hamGovde || ""));
        sonuc.rawType = "json";
      } catch (e) {
        return sonuc;
      }
      sonuc.topLevelKeys = json && typeof json === "object" && !Array.isArray(json) ? Object.keys(json) : [];
      sonuc.deepTimingCandidates = timingAdaylariniBul(json);
      sonuc.structureSummary = yapiOzeti(json);
      if (
        Number(json && json.code) === 400 &&
        /Task already has subtitle/i.test(String(json && json.error || json && json.message || ""))
      ) {
        sonuc.ok = false;
        sonuc.hata = "probe başarısız: Task already has subtitle — yeni task'ta ilk subtitle POST bekleniyordu";
      }
      return sonuc;
    }

    function bosTimingCandidates() {
      return {
        words: [],
        word_timestamps: [],
        alignment: [],
        normalized_alignment: [],
        characters: [],
        character_start_times_seconds: [],
        character_end_times_seconds: [],
        start: [],
        end: [],
        start_time: [],
        end_time: []
      };
    }

    function timingAdaylariniBul(kok) {
      const alanlar = ["words", "word_timestamps", "alignment", "normalized_alignment", "characters", "character_start_times_seconds", "character_end_times_seconds", "start", "end", "start_time", "end_time"];
      const sonuc = bosTimingCandidates();
      const gez = (v, yol, derinlik) => {
        if (v == null || derinlik > 6) return;
        if (Array.isArray(v)) {
          for (let i = 0; i < Math.min(v.length, 20); i++) gez(v[i], `${yol}[${i}]`, derinlik + 1);
          return;
        }
        if (typeof v !== "object") return;
        for (const [k, deger] of Object.entries(v)) {
          const p = yol ? `${yol}.${k}` : k;
          if (alanlar.includes(k)) sonuc[k].push(degerOzeti(p, deger));
          gez(deger, p, derinlik + 1);
        }
      };
      gez(kok, "", 0);
      return sonuc;
    }

    function yapiOzeti(kok) {
      const sonuc = [];
      const gez = (v, yol, derinlik) => {
        if (v == null || derinlik > 4 || sonuc.length >= 80) return;
        if (Array.isArray(v)) {
          sonuc.push(degerOzeti(yol || "$", v));
          for (let i = 0; i < Math.min(v.length, 5); i++) gez(v[i], `${yol || "$"}[${i}]`, derinlik + 1);
          return;
        }
        if (typeof v === "object") {
          sonuc.push(degerOzeti(yol || "$", v));
          for (const [k, deger] of Object.entries(v).slice(0, 12)) gez(deger, yol ? `${yol}.${k}` : k, derinlik + 1);
        }
      };
      gez(kok, "", 0);
      return sonuc;
    }

    function degerOzeti(path, deger) {
      const type = deger === null ? "null" : Array.isArray(deger) ? "array" : typeof deger;
      const o = { path, type };
      if (Array.isArray(deger)) {
        o.length = deger.length;
        o.preview = kisalt(JSON.stringify(deger.slice(0, 3)), 220);
      } else if (deger && typeof deger === "object") {
        o.keys = Object.keys(deger).slice(0, 12);
      } else if (typeof deger === "string") {
        o.length = deger.length;
        o.preview = kisalt(deger, 220);
      } else if (deger !== undefined) {
        o.preview = String(deger);
      }
      return o;
    }

    function kisalt(deger, n) {
      const s = String(deger || "");
      return s.length > n ? s.slice(0, n) + "...[truncated]" : s;
    }

    function vttCueOzeti(vttMetin) {
      const ilk30 = [];
      let cur = null;
      for (const satir of String(vttMetin || "").split(/\r?\n/)) {
        const m = satir.match(/^(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})/);
        if (m) {
          if (cur) ilk30.push(cueSon(cur));
          cur = { start: zamanSn(m[1]), end: zamanSn(m[2]), text: "" };
        } else if (cur && satir.trim() && !/^\d+$/.test(satir.trim()) && !/^WEBVTT/i.test(satir.trim())) {
          cur.text += (cur.text ? " " : "") + satir.trim();
        }
        if (ilk30.length >= 30) break;
      }
      if (cur && ilk30.length < 30) ilk30.push(cueSon(cur));
      return { cueCount: (String(vttMetin || "").match(/-->/g) || []).length, first30: ilk30 };
    }

    function cueSon(c) {
      return { start: c.start, end: c.end, text: c.text, wordCount: c.text.trim() ? c.text.trim().split(/\s+/).length : 0 };
    }

    function zamanSn(ts) {
      const [hh, mm, ss] = String(ts).replace(",", ".").split(":");
      return Number((Number(hh) * 3600 + Number(mm) * 60 + Number(ss)).toFixed(3));
    }
  })();
}
