// Bölüm 4 — Google Flow üzerinden görsel üretimi (Nano Banana 2 / NARWHAL).
// Saf API (DOM'suz): Flow sekmesine world:MAIN enjekte olur, sayfanın grecaptcha'sıyla
// token üretir, session'dan bearer alır, XHR ile batchGenerateImages'e POST atar.
// Canlı doğrulandı (status 200). Ayrıntı: memory/flow-image-api.md.
//
// ADRES İKİ ALAN ADINDA BİRDEN YAŞIYOR — ve hangisinin uygulamayı sunduğu TAHMİN EDİLMEZ.
// `flow.google.com/project/<id>` ile `labs.google/fx/tools/flow/project/<id>` şu an ikisi de
// canlı. Yanlış alan adına sabitlemek sessiz bir kalite kaybı değil TAM kırılmadır: sekme
// oturum vermeyen adrese navige edilir, oradan access_token alınamaz, hem sağlık canary'si
// hem üretim ilk adımda ölür. (Tanıtım kabuğu 404 bile dönmez; 200 + HTML döner, bu yüzden
// "HTTP durumu iyi" diye bakan kontrol bunu göremez — JSON içerik tipi ŞART koşuluyor.)
// Bu yüzden adres bir aday listesidir ve çalışan adres ölçülerek seçilir (flowOturumluTabHazirla).
// Adrese dair ne varsa aşağıdaki sabitlerde toplandı (kod içinde ikinci bir yerde alan adı
// YAZMASIN); manifest ile ekranların bunlarla tutarlı kaldığını test/ayarlar.test.js denetler.

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as parsers from "../lib/parsers.js";
// Gömülü referansın kimliği için: dosya değişince cache düşsün (bkz. referanslariHazirla).
import * as artifact from "../lib/artifact.js";

// Flow sekmesi aranırken kullanılan desenler — iki alan adı da kapsanır.
export const FLOW_SEKME_DESENLERI = ["https://flow.google.com/*", "https://labs.google/*"];

// İKİ ADRES BİRDEN CANLI ve hangisinin uygulamayı sunduğu VARSAYILMAZ, ÖLÇÜLÜR.
// Ölçüldü (2026-09-05, oturumsuz):
//   · labs.google/fx/tools/flow          → uygulama ayakta; /fx/api/auth/session JSON döndürüyor
//   · flow.google.com/project/<id>       → gerçek rota (giriş bağlantısı continue= ile bunu koruyor)
//     ama oturumsuzken her yola 200 + HTML kabuğu döndürüyor; /api/auth/session JSON DEĞİL
// Adresi tek bir alan adına sabitlemek, yanlış tahminde sistemi tamamen durduruyor: sekme
// oturum vermeyen adrese navige ediliyor, canary de üretim de ilk adımda ölüyor. Bu yüzden
// aday listesi var ve çalışan adres ÇALIŞMA ANINDA seçilip ayarlara yazılıyor.
// SIRA ÖLÇÜME GÖRE: önce oturum ucu ÖLÇÜLEREK doğrulanan labs.google, sonra flow.google.com.
// (Sıra yalnızca hızı etkiler — ilk başarılı adres ayarlara yazıldığı için sonraki çağrılar
// zaten tek denemede biter. Yanlış sıra bir navigasyon kaybettirir, yanlış SABİT ise sistemi
// durdurur; bu yüzden liste var.)
export const FLOW_PROJE_URLLERI = (projectId) => [
  `https://labs.google/fx/tools/flow/project/${projectId}`,
  `https://flow.google.com/project/${projectId}`
];
// Sekme yokken açılacak varsayılan adres (aday listesinin ilki).
export const flowProjeUrl = (projectId) => FLOW_PROJE_URLLERI(projectId)[0];

// Oturum ucu da sayfaya göre değişiyor: uygulama /fx altındayken `/fx/api/auth/session`,
// kökteyken `/api/auth/session`. Adaylar SIRAYLA denenir; hangisi access_token döndürürse o
// kullanılır. Yol adayları sayfanın KENDİ kaynağına görelidir — başka alan adına fetch
// atmak CORS'a takılır, bu yüzden "adres deneme" işi sekme düzeyinde yapılır.
const OTURUM_YOLLARI = ["/api/auth/session", "/fx/api/auth/session"];

const RECAPTCHA_SITE_KEY = "6LdsFiUsAAAAAIjVDZcuLhaHiDn5nnHVXVRQGeMV";
const HAZIRLIK_TIMEOUT = 15000;
let referansLoglandi = false; // referans uygulaması worker başına bir kez log'lanır (gürültü olmasın)
const URETIM_TIMEOUT = 180000; // 6'lı batch için 3 dk; aşılırsa sonuç belirsiz kabul edilir

async function secim() {
  const a = await state.ayarlar();
  return (a.flow) || {};
}

// TEK görsel üretir (geriye dönük uyumluluk için; orkestratör artık uretCoklu kullanıyor).
export async function uretTek(prompt) {
  const urller = await uretCoklu([prompt]);
  return urller[0];
}

// ÇOKLU görsel: Flow'un batchGenerateImages endpoint'i zaten requests[] dizisi alıyor.
// Tek istekte birden fazla prompt göndermek üretimi kat kat hızlandırır (22 istek yerine ~6).
export async function uretCoklu(promptlar) {
  // KRİTİK: promptun başındaki Türkçe etiketi ("[flackernde Lampe]") ve sondaki teknik notu ("no text.")
  // TEMİZLE — Flow'a saf İngilizce sahne açıklaması gitsin, yoksa etiket harflerini görsele yazmaya
  // kalkışabilir. Etiket promptlar.js şablonunda operatörün İçeriği aç sayfasında sahneyi anlaması için.
  const promptTemizle = (p) => String(p || "")
    .replace(/^\s*\d+[.)]\s*/, "")           // baştaki numara "1." (parse artığı)
    .replace(/^\s*\[[^\]]{1,60}\]\s*/, "")   // baştaki [türkçe etiket]
    .replace(/[,\s]+no text\.?\s*$/i, "")    // sondaki "no text" ifadesi
    .trim();
  promptlar = (promptlar || []).map(promptTemizle).filter(Boolean);

  const cfg = await secim();
  if (!cfg.projectId) throw new Error("flow: proje seçilmedi (popup'tan Flow proje URL'si gir)");

  // Sekme dengesizliğine (SPA yönlendirmesi, sekmenin kapanması) karşı yeniden deneme YALNIZCA
  // hazırlık aşamasını sarar. Üretim isteği gönderildikten sonra "Frame removed" almak, isteğin
  // Flow'a ULAŞMADIĞI anlamına GELMEZ: enjekte edilen fonksiyon XHR'ı gönderdikten sonra sekme
  // ölürse executeScript yine reddedilir, ama sunucu üretime başlamış ve kredi harcanmış olabilir.
  // Eskiden bu yol körlemesine tekrar edilip ikinci kez ücretlendiriyordu; artık FLOW_BELIRSIZ
  // olarak fırlatılıyor — orkestratör otomatik tekrarı durdurup operatörü çağırır.
  const sekmeHatasi = (msg) => /Frame|removed|No tab|No frame/i.test(msg);

  for (let deneme = 0; deneme < 2; deneme++) {
    let tabId, referanslar;
    try {
      ({ tabId } = await flowOturumluTabHazirla(cfg));
      // Referans görsel ID'leri (Flow media name'leri) — her prompta STİL referansı olarak eklenir.
      // DİNAMİK: manuel ID girilmediyse gömülü stil referansı seçili projeye yüklenir ve ID
      // proje başına cache'lenir. Böylece hangi projede olursa olsun otomatik çalışır.
      // Bu aşama üretim isteği ATMAZ: kredi harcanmadığı için güvenle tekrarlanabilir.
      referanslar = await referanslariHazirla(tabId, cfg);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (deneme === 0 && sekmeHatasi(msg)) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new Error(`flow: ${msg}`);
    }

    if (!referansLoglandi) {
      referansLoglandi = true;
      if (referanslar.length) await log.basari("FLOW_URETIM", `referans görsel aktif: ${referanslar.length} adet, her prompta ekleniyor (id: ${referanslar[0].slice(0, 12)}…)`);
      else await log.uyari("FLOW_URETIM", "referans görsel YOK — üretim referanssız yapılıyor");
    }

    // --- Buradan sonrası KREDİ HARCAR: hiçbir koşulda otomatik tekrar yok. ---
    try {
      const [enjekte] = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        args: [promptlar, cfg.projectId, RECAPTCHA_SITE_KEY, referanslar, URETIM_TIMEOUT, OTURUM_YOLLARI],
        func: sayfadaGorselUret
      });
      const r = enjekte?.result;
      if (!r) throw new Error("enjeksiyon sonucu boş");
      if (!r.ok) throw new Error(r.hata);
      // Eşleşme başarısızsa parsers HATA fırlatır (fail-closed) — yanlış görsel yanlış sahneye
      // bağlanmasın. Hangi yolun kullanıldığı loglanır ki sıraya güvenildiği görünür olsun.
      const eslesen = parsers.flowSonuclariniEslestir(promptlar, r.kalemler);
      // Üretilen görselleri service worker indiriyor ve bu indirme yalnızca medya host'u
      // manifest'te yazılıysa çalışır. Host'u kayda düş: Flow medyayı başka bir alan adına
      // taşırsa, "indirme başarısız" hatasının SEBEBİ akış kaydında görünür olsun.
      let cdn = "";
      try { cdn = " · cdn: " + new URL(eslesen.urller[0]).host; } catch (e) {}
      if (eslesen.eslesme === "sira") {
        await log.uyari("FLOW_URETIM", `Flow cevabında prompt bilgisi yok → sonuçlar CEVAP SIRASINA göre sahnelere bağlandı (${eslesen.urller.length} görsel${cdn})`);
      } else {
        await log.bilgi("FLOW_URETIM", `Flow sonuçları prompt eşleşmesiyle sıralandı (${eslesen.urller.length} görsel${cdn})`);
      }
      return eslesen.urller;
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (sekmeHatasi(msg)) {
        throw new Error(`flow: FLOW_BELIRSIZ: üretim isteği sırasında sekme kayboldu — istek Flow'a ulaşmış ve kredi harcanmış olabilir. Flow projesini kontrol et, görseller üretildiyse ↻ ile devam et. (${msg})`);
      }
      throw new Error(`flow: ${msg}`);
    }
  }
  throw new Error("flow: sekme kararsız (hazırlık iki kez başarısız)");
}

// Geriye dönük: tüm promptları sırayla üret (artık orkestratör uretTek kullanıyor).
export async function uret(gorselPromptlar) {
  const urller = [];
  for (const p of gorselPromptlar) urller.push(await uretTek(p));
  return urller;
}

// Referans media ID'lerini çöz. Öncelik: (1) manuel girilen ID(ler), (2) gömülü stil
// referansını seçili projeye yükle + cache'le. Otomatik kapatmak için ayarlarda
// flow.referansMediaId'ye "-" ya da "yok" yaz.
//
// SIRA ÖNEMLİ — ÖNCE DOSYA, SONRA CACHE. Eskiden cache dosyaya bakılmadan dönüyordu ve
// bu, kanal değiştirirken sessiz bir tuzaktı: gömülü referans silinse ya da yenisiyle
// değiştirilse bile, o projeye bir kez yükleme yapılmışsa Flow ESKİ referansı kullanmaya
// devam ediyordu. Promptlar yeni kanalı anlatırken görseller eski kanalın estetiğinde
// çıkıyor ve hiçbir yerde hata görünmüyordu.
//
// Cache artık dosyanın kimliğiyle (iz) etiketli: dosya değişince iz değişir, cache düşer
// ve yenisi yüklenir. Yükleme üretim isteği ATMAZ — kredi harcamadığı için fazladan bir
// yükleme, yanlış referansla üretim yapmaktan her zaman ucuzdur.
async function referanslariHazirla(tabId, cfg) {
  const manuel = String(cfg.referansMediaId || "").trim();
  if (/^(-|yok|none|kapali|kapalı)$/i.test(manuel)) return []; // otomatik referans kapalı
  if (manuel) return manuel.split(/[\s,]+/).filter(Boolean); // elle verilen ID(ler) aynen kullanılır

  const b64 = await gomuluReferansB64();
  // Gömülü görsel YOKSA referanssız üretilir — ve cache'e de BAKILMAZ. Dosyayı silmek,
  // "artık bu referansı kullanma" demenin en doğrudan yolu; cache onu geri getirmemeli.
  if (!b64) return [];
  const iz = artifact.hash(b64);

  const projectId = cfg.projectId;
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  const kayit = ((ayarlar.flow && ayarlar.flow.referansCache) || {})[projectId];
  // Eski kayıtlar düz string (izsiz): kimliği bilinmediği için güvenilmez, yeniden yüklenir.
  if (kayit && typeof kayit === "object" && kayit.iz === iz && kayit.name) return [kayit.name];

  const [r] = await chrome.scripting.executeScript({
    target: { tabId }, world: "MAIN",
    args: [projectId, b64, "image/png", REFERANS_DOSYA_ADI, OTURUM_YOLLARI],
    func: sayfadaReferansYukle
  });
  const sonuc = r && r.result;
  if (!sonuc || !sonuc.ok || !sonuc.name) throw new Error("referans yüklenemedi: " + ((sonuc && sonuc.hata) || "sonuç yok"));
  await log.basari("FLOW_URETIM", `stil referansı projeye yüklendi (media id: ${String(sonuc.name).slice(0, 12)}…) — dosya değişmedikçe bir daha yüklenmeyecek`);

  // cache'e yaz (proje başına). state.ayarPatch tek kuyruktan geçer: burada tüm ayarlar
  // nesnesini geri yazmak, aynı anda kaydedilen ekran ayarlarını siliyordu.
  await state.ayarPatch({ flow: { referansCache: { [projectId]: { name: sonuc.name, iz } } } });
  return [sonuc.name];
}

// Uzantıya gömülü stil referansı. Ad KANALDAN BAĞIMSIZ ve TEK YERDE: eskiden eski kanalın
// kendi dosya adı hem burada hem iki ekranın yardım metninde ayrı ayrı yazılıydı, kanal
// değişince üçü birden yalan söyledi. Dosya yoksa üretim referanssız sürer.
// (test/ayarlar.test.js üç yerin tutarlılığını denetler.)
const REFERANS_DOSYA_ADI = "stil-referansi.png";

async function gomuluReferansB64() {
  try {
    const url = chrome.runtime.getURL("referans/" + REFERANS_DOSYA_ADI);
    const buf = await (await fetch(url)).arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  } catch (e) { return null; }
}

// Flow sayfa bağlamında referans görseli yükle → media.name döndür (canlı doğrulandı).
function sayfadaReferansYukle(projectId, base64, mimeType, fileName, oturumYollari) {
  return (async () => {
    try {
      // Not: enjekte edilen fonksiyon dış kapsamı GÖREMEZ (serialize edilip sayfada tek başına
      // koşar), bu yüzden oturum arayan yardımcı üç enjekte fonksiyonda da ayrı ayrı durur.
      // Ortak modüle çıkarmak mümkün değil; `new Function` ile kurmak sayfanın CSP'sine takılır.
      const oturumAl = async (yollar) => {
        const izler = [];
        for (const yol of yollar || []) {
          try {
            const r = await fetch(yol, { credentials: "include" });
            if (!r.ok) { izler.push(yol + " HTTP " + r.status); continue; }
            // HTTP 200 + HTML = BU YOLDA API YOK. Hem flow.google.com'un tanıtım/giriş kabuğu
            // hem labs.google'ın yumuşak 404'ü 200 + text/html döndürüyor; ikisini de JSON
            // sanıp ayrıştırmaya kalkmak gerçek sebebi ("burası uygulama değil") gizliyordu.
            if (!/json/i.test(String(r.headers.get("content-type") || ""))) { izler.push(yol + " HTML (uygulama değil)"); continue; }
            const j = await r.json().catch(() => null);
            if (j && j.access_token) return { bearer: j.access_token, yol, expires: j.expires };
            // Doğru uç bulundu ama token yok: bu "giriş düşmüş" cevabıdır, başka yol denemenin
            // anlamı yok — aksi hâlde gerçek sebep "uç bulunamadı" diye yanlış raporlanır.
            if (j) return { hata: "oturum: Flow girişi düşmüş (access_token yok · " + yol + ")" };
          } catch (e) { izler.push(yol + " " + String((e && e.message) || e)); }
        }
        return { hata: "oturum ucu bulunamadı (" + izler.join(" · ") + ") — bu alan adı Flow uygulamasını sunmuyor olabilir" };
      };
      const oturum = await oturumAl(oturumYollari);
      if (oturum.hata) return { ok: false, hata: oturum.hata };
      const bearer = oturum.bearer;
      const body = JSON.stringify({
        clientContext: { projectId, tool: "PINHOLE" },
        imageBytes: base64,
        isUserUploaded: true,
        isHidden: false,
        mimeType,
        fileName
      });
      const cevap = await new Promise((resolve) => {
        const x = new XMLHttpRequest();
        x.open("POST", "https://aisandbox-pa.googleapis.com/v1/flow/uploadImage");
        x.timeout = 60000;
        x.setRequestHeader("content-type", "application/json");
        x.setRequestHeader("authorization", "Bearer " + bearer);
        x.onload = () => resolve({ status: x.status, text: x.responseText });
        x.onerror = () => resolve({ status: 0, text: "" });
        x.ontimeout = () => resolve({ status: 0, text: "", zamanAsimi: true });
        x.onabort = () => resolve({ status: 0, text: "", iptal: true });
        x.send(body);
      });
      if (cevap.zamanAsimi) return { ok: false, hata: "referans yükleme zaman aşımı (60 sn) — istek iptal edildi" };
      if (cevap.status !== 200) {
        if (cevap.status === 401 || cevap.status === 403) return { ok: false, hata: "oturum: Flow yetki hatası (" + cevap.status + ")" };
        // 404 burada "dosya yok" değil "UÇ yok" demektir: sayfa adresi taşındıysa API ucu da
        // taşınmış olabilir. Çıplak "HTTP 404" operatörü yanlış yere baktırıyordu.
        if (cevap.status === 404) return { ok: false, hata: "referans yükleme ucu bulunamadı (HTTP 404) — Flow API adresi değişmiş olabilir" };
        return { ok: false, hata: "HTTP " + cevap.status };
      }
      const j = JSON.parse(cevap.text);
      const name = j && j.media && j.media.name;
      if (!name) return { ok: false, hata: "cevapta media.name yok" };
      return { ok: true, name };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// Canary: KREDİ HARCAMAZ, hiçbir görsel üretmez. Oturumu ve bağımlı olduğumuz sözleşmeyi
// doğrular: aday adreslerden biri hâlâ access_token döndürüyor mu, proje seçili mi.
// Flow üretimi akışın en pahalı adımı; oturum düşmüşse bunu ÜRETİMDEN ÖNCE bilmek gerekir.
// Üretimle AYNI yolu kullanır (aynı adres seçimi, aynı sonda) — yeşil yanıp üretimde
// patlayan bir canary, canary olmaktan çıkar.
export async function saglik() {
  try {
    const cfg = await secim();
    if (!cfg.projectId) return { ok: false, tani: "Flow projesi seçilmemiş (ayarlardan proje adresini gir)" };
    const s = await flowOturumluTabHazirla(cfg);
    return { ok: true, tani: "proje " + String(cfg.projectId).slice(0, 12) + "… · " + s.host + " · " + s.tani };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

export function sayfadaFlowSaglik(oturumYollari) {
  return (async () => {
    try {
      // (Yardımcının neden burada kopya durduğu için bkz. sayfadaReferansYukle.)
      const oturumAl = async (yollar) => {
        const izler = [];
        for (const yol of yollar || []) {
          try {
            const r = await fetch(yol, { credentials: "include" });
            if (!r.ok) { izler.push(yol + " HTTP " + r.status); continue; }
            // HTTP 200 + HTML = BU YOLDA API YOK. Hem flow.google.com'un tanıtım/giriş kabuğu
            // hem labs.google'ın yumuşak 404'ü 200 + text/html döndürüyor; ikisini de JSON
            // sanıp ayrıştırmaya kalkmak gerçek sebebi ("burası uygulama değil") gizliyordu.
            if (!/json/i.test(String(r.headers.get("content-type") || ""))) { izler.push(yol + " HTML (uygulama değil)"); continue; }
            const j = await r.json().catch(() => null);
            if (j && j.access_token) return { bearer: j.access_token, yol, expires: j.expires };
            // Doğru uç bulundu ama token yok: bu "giriş düşmüş" cevabıdır, başka yol denemenin
            // anlamı yok — aksi hâlde gerçek sebep "uç bulunamadı" diye yanlış raporlanır.
            if (j) return { hata: "oturum: Flow girişi düşmüş (access_token yok · " + yol + ")" };
          } catch (e) { izler.push(yol + " " + String((e && e.message) || e)); }
        }
        return { hata: "oturum ucu bulunamadı (" + izler.join(" · ") + ") — bu alan adı Flow uygulamasını sunmuyor olabilir" };
      };
      const oturum = await oturumAl(oturumYollari);
      if (oturum.hata) {
        // BAŞARISIZLIK BAĞLAMI. "Oturum ucu bulunamadı" tek başına iki bambaşka durumu
        // aynı cümleye sıkıştırıyor: (a) yanlış sayfadayız, (b) doğru sayfadayız ama uç
        // başka yerde. Ayırt eden üç olgu:
        //   · location.href — istediğimiz adrese gittik mi, yoksa sayfa bizi başka alan
        //     adına mı attı (giriş sayfası, tanıtım sayfası, öteki aday)
        //   · grecaptcha    — VARSA burası gerçekten Flow uygulaması; o hâlde sorun
        //     adreste değil oturum ucunun YOLUNDA
        //   · access_token  — sayfa gövdesinde token geçiyorsa uygulama onu fetch ile
        //     değil kendi HTML'ine gömülü olarak alıyor demektir; aramamız gereken yer değişir
        let ek = " · sayfa: " + location.href;
        try { ek += " · grecaptcha: " + (window.grecaptcha && window.grecaptcha.enterprise ? "VAR" : "yok"); } catch (e) {}
        try { ek += " · gövdede access_token: " + (/access_token/.test(document.documentElement.innerHTML) ? "VAR" : "yok"); } catch (e) {}
        return { ok: false, tani: oturum.hata + ek };
      }
      // Tutan ucu YAZ: adres bir daha taşındığında canary "hangi uçtan konuşuyoruz"u
      // söylemezse, kırılmayı yine akışın ortasında öğreniriz.
      return {
        ok: true,
        tani: "oturum canlı · uç " + oturum.yol + (oturum.expires ? " · bitiş " + String(oturum.expires).slice(0, 19) : "")
      };
    } catch (e) {
      return { ok: false, tani: String((e && e.message) || e) };
    }
  })();
}

// Denenecek proje adresleri, SIRAYLA. Kaynak başına tek aday (aynı alan adını iki kez
// denemenin faydası yok, her deneme bir sekme navigasyonu demek).
//   1) en son çalıştığı ölçülen adres  — steady state'te tek denemede biter
//   2) operatörün yapıştırdığı adres    — bilerek bir alan adı seçtiyse ona saygı
//   3) bilinen adaylar                  — ikisi de yaşarken hangisi oturum veriyorsa o
function adayAdresler(cfg) {
  const liste = [];
  const ekle = (u) => {
    if (!u) return;
    let o;
    try { o = new URL(u).origin; } catch (e) { return; }
    if (!liste.some((v) => new URL(v).origin === o)) liste.push(u);
  };
  const projeli = (u) => (String(u || "").includes(cfg.projectId) ? String(u) : null);
  ekle(projeli(cfg.calisanUrl));
  ekle(projeli(cfg.projectUrl));
  for (const u of FLOW_PROJE_URLLERI(cfg.projectId)) ekle(u);
  return liste;
}

// Flow sekmesini KREDİ HARCAMADAN oturum verecek adrese getirir.
// Her aday adres için: sekmeyi oraya navige et → oturum sondası at (canary'nin ta kendisi).
// İlk oturum veren adres kazanır ve ayarlara yazılır. Hiçbiri vermezse hata mesajı HER
// adayın nasıl düştüğünü tek satırda söyler — "flow çalışmıyor" demek yerine.
//
// Sonda üretimden ÖNCE çalıştığı için, oturum düşmüşken 6'lı batch'e girip kredi yakma
// ihtimali de kapanıyor.
async function flowOturumluTabHazirla(cfg) {
  const adaylar = adayAdresler(cfg);
  const mevcut = await chrome.tabs.query({ url: FLOW_SEKME_DESENLERI });
  let tab = mevcut.find((t) => (t.url || "").includes(cfg.projectId)) || mevcut[0] || null;
  const taniler = [];
  // Hangi KAYNAKLARI gerçekten ölçtüğümüz. Aday adresine gittiğimizi sanmak yetmez: Flow
  // adayları birbirine yönlendiriyor olabilir, o zaman iki ayrı adres AYNI yerde ölçülür ve
  // "iki adres de aynı hatayı verdi" gibi yanıltıcı bir tablo çıkar — sanki iki bağımsız
  // kanıt varmış gibi. Yönlendirme görünür olsun diye sekmenin GERÇEK adresine bakılıyor.
  const olculen = new Set();

  for (const url of adaylar) {
    let host = new URL(url).host;
    let tabId;
    try {
      tabId = await tabaGetir(tab, url, cfg.projectId);
      tab = { id: tabId, url };
    } catch (e) {
      taniler.push(host + ": " + String((e && e.message) || e));
      continue;
    }
    // Sekmenin gerçekte nereye düştüğü (yönlendirme sonrası).
    let gercek = url;
    try { const t = await chrome.tabs.get(tabId); if (t && t.url) gercek = t.url; } catch (e) {}
    tab = { id: tabId, url: gercek }; // sonraki aday "zaten oradayım" kararını GERÇEK adrese göre versin
    let gercekOrigin;
    try { gercekOrigin = new URL(gercek).origin; } catch (e) { gercekOrigin = url; }
    if (gercekOrigin !== new URL(url).origin) host += " → " + new URL(gercekOrigin).host;
    if (olculen.has(gercekOrigin)) {
      taniler.push(host + ": yönlendirdi, o kaynak zaten ölçüldü");
      continue;
    }
    olculen.add(gercekOrigin);
    let r;
    try {
      const [enj] = await chrome.scripting.executeScript({
        target: { tabId }, world: "MAIN", args: [OTURUM_YOLLARI], func: sayfadaFlowSaglik
      });
      r = (enj && enj.result) || { ok: false, tani: "enjeksiyon sonucu boş" };
    } catch (e) {
      // Host izni yoksa executeScript burada reddedilir; manifest bağını test denetliyor.
      r = { ok: false, tani: String((e && e.message) || e) };
    }
    if (r.ok) {
      // Yönlendirme varsa ÇALIŞAN adres gidilen değil DÜŞÜLEN adrestir; bir sonraki sefer
      // doğrudan oraya gidilsin (yönlendirme bir tur daha yüklenme demek).
      const kazanan = String(gercek).includes(cfg.projectId) ? String(gercek) : url;
      if (String(cfg.calisanUrl || "") !== kazanan) await state.ayarPatch({ flow: { calisanUrl: kazanan } });
      return { tabId, url: kazanan, host, tani: r.tani };
    }
    taniler.push(host + ": " + r.tani);
  }
  throw new Error("hiçbir Flow adresinde oturum açılamadı — " + taniler.join(" | "));
}

// Sekmeyi verilen adrese getirir; zaten aynı kaynakta ve aynı projedeyse dokunmaz.
async function tabaGetir(tab, url, projectId) {
  const hedefOrigin = new URL(url).origin;
  const yerinde = tab && (tab.url || "").startsWith(hedefOrigin) && (tab.url || "").includes(projectId);
  if (!tab) {
    const yeni = await chrome.tabs.create({ url, active: false });
    await tamYuklenmeyiBekle(yeni.id);
    return yeni.id;
  }
  if (yerinde) { await new Promise((r) => setTimeout(r, 500)); return tab.id; }
  await chrome.tabs.update(tab.id, { url });
  await tamYuklenmeyiBekle(tab.id);
  return tab.id;
}

function tamYuklenmeyiBekle(tabId, ekMs = 2500) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(dinle);
      reject(new Error("flow sekmesi zamanında yüklenmedi (giriş yapılmamış olabilir)"));
    }, HAZIRLIK_TIMEOUT);
    function dinle(id, info) {
      if (id === tabId && info.status === "complete") {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(dinle);
        setTimeout(resolve, ekMs); // grecaptcha + SPA yerleşsin
      }
    }
    chrome.tabs.onUpdated.addListener(dinle);
  });
}

// --- Flow sayfa bağlamında çalışır (MAIN world). ---
function sayfadaGorselUret(promptlar, projectId, siteKey, referanslar, timeoutMs, oturumYollari) {
  const liste = Array.isArray(promptlar) ? promptlar : [promptlar];
  const refler = Array.isArray(referanslar) ? referanslar : [];
  return (async () => {
    try {
      // 1) Bearer token — (yardımcının neden kopya durduğu için bkz. sayfadaReferansYukle.)
      const oturumAl = async (yollar) => {
        const izler = [];
        for (const yol of yollar || []) {
          try {
            const r = await fetch(yol, { credentials: "include" });
            if (!r.ok) { izler.push(yol + " HTTP " + r.status); continue; }
            // HTTP 200 + HTML = BU YOLDA API YOK. Hem flow.google.com'un tanıtım/giriş kabuğu
            // hem labs.google'ın yumuşak 404'ü 200 + text/html döndürüyor; ikisini de JSON
            // sanıp ayrıştırmaya kalkmak gerçek sebebi ("burası uygulama değil") gizliyordu.
            if (!/json/i.test(String(r.headers.get("content-type") || ""))) { izler.push(yol + " HTML (uygulama değil)"); continue; }
            const j = await r.json().catch(() => null);
            if (j && j.access_token) return { bearer: j.access_token, yol, expires: j.expires };
            // Doğru uç bulundu ama token yok: bu "giriş düşmüş" cevabıdır, başka yol denemenin
            // anlamı yok — aksi hâlde gerçek sebep "uç bulunamadı" diye yanlış raporlanır.
            if (j) return { hata: "oturum: Flow girişi düşmüş (access_token yok · " + yol + ")" };
          } catch (e) { izler.push(yol + " " + String((e && e.message) || e)); }
        }
        return { hata: "oturum ucu bulunamadı (" + izler.join(" · ") + ") — bu alan adı Flow uygulamasını sunmuyor olabilir" };
      };
      const oturum = await oturumAl(oturumYollari);
      // Oturum çözülemediyse ÜRETİM İSTEĞİ HİÇ GİTMEZ: kredi harcanmadığı için bu hata
      // belirsiz değil, kesindir — orkestratör normal tekrar politikasını uygulayabilir.
      if (oturum.hata) return { ok: false, hata: oturum.hata };
      const bearer = oturum.bearer;

      // 2) reCAPTCHA token (sayfanın grecaptcha'sı)
      if (!(window.grecaptcha && window.grecaptcha.enterprise)) return { ok: false, hata: "grecaptcha yüklü değil" };
      const rc = await window.grecaptcha.enterprise.execute(siteKey, { action: "IMAGE_GENERATION" });
      if (!rc) return { ok: false, hata: "recaptcha token üretilemedi" };

      // 3) Payload
      const uuid = () => crypto.randomUUID();
      const cc = {
        recaptchaContext: { token: rc, applicationType: "RECAPTCHA_APPLICATION_TYPE_WEB" },
        projectId,
        tool: "PINHOLE",
        sessionId: ";" + Date.now()
      };
      // Her prompt için ayrı bir request nesnesi — tek çağrıda toplu üretim.
      const body = JSON.stringify({
        clientContext: cc,
        mediaGenerationContext: { batchId: uuid() },
        useNewMedia: true,
        requests: liste.map((p) => ({
          clientContext: cc,
          imageModelName: "NARWHAL",
          imageAspectRatio: "IMAGE_ASPECT_RATIO_LANDSCAPE",
          structuredPrompt: { parts: [{ text: p }] },
          seed: Math.floor(Math.random() * 900000) + 1,
          // Referans görseller (canlı doğrulandı): stil referansı olarak her isteğe eklenir.
          imageInputs: refler.map((id) => ({ imageInputType: "IMAGE_INPUT_TYPE_REFERENCE", name: id }))
        }))
      });

      // 4) XHR POST (fetch CORS'a takılıyor, XHR geçiyor)
      const url = `https://aisandbox-pa.googleapis.com/v1/projects/${projectId}/flowMedia:batchGenerateImages`;
      const cevap = await new Promise((resolve) => {
        const x = new XMLHttpRequest();
        let tamamlandi = false;
        let zamanDoldu = false;
        let zamanlayici = null;
        const bitir = (sonuc) => {
          if (tamamlandi) return;
          tamamlandi = true;
          if (zamanlayici) clearTimeout(zamanlayici);
          resolve(sonuc);
        };
        x.open("POST", url);
        x.setRequestHeader("content-type", "application/json");
        x.setRequestHeader("authorization", "Bearer " + bearer);
        x.onload = () => bitir({ status: x.status, text: x.responseText });
        x.onerror = () => bitir({ status: 0, text: "" });
        x.onabort = () => bitir({ status: 0, text: "", iptal: true, zamanAsimi: zamanDoldu });
        zamanlayici = setTimeout(() => {
          zamanDoldu = true;
          try { x.abort(); } catch (e) {}
          bitir({ status: 0, text: "", iptal: true, zamanAsimi: true });
        }, Number(timeoutMs) || 180000);
        x.send(body);
      });
      if (cevap.zamanAsimi) {
        // İstemci isteği abort etti; fakat sunucunun üretimi durdurduğu garanti edilemez. Bu özel
        // hata orkestratörde otomatik retry'ı keser ve operatörün Flow projesini kontrol etmesini ister.
        return {
          ok: false,
          hata: "FLOW_BELIRSIZ: üretim isteği 180 saniyede yanıt vermedi ve bağlantı iptal edildi — Flow projesini kontrol etmeden yeniden deneme"
        };
      }
      if (cevap.status === 0) {
        return {
          ok: false,
          hata: "FLOW_BELIRSIZ: üretim isteğinde ağ bağlantısı koptu; sunucu sonucu bilinmiyor — Flow projesini kontrol etmeden yeniden deneme"
        };
      }
      if (cevap.status !== 200) {
        if (cevap.status === 401 || cevap.status === 403)
          return { ok: false, hata: "oturum: Flow yetki hatası (" + cevap.status + ")" };
        // Sayfa adresi taşındıysa API ucunun da taşınmış olması beklenir; 404'ü açıkça
        // söyle ki operatör krediyi/promptu değil ADRESİ kontrol etsin.
        if (cevap.status === 404) {
          const ek = (cevap.text.match(/"message"\s*:\s*"([^"]{0,140})"/) || [])[1];
          return { ok: false, hata: "Flow üretim ucu bulunamadı (HTTP 404) — API adresi değişmiş olabilir" + (ek ? " · " + ek : "") };
        }
        const msg = (cevap.text.match(/"message"\s*:\s*"([^"]{0,140})"/) || [])[1] || `HTTP ${cevap.status}`;
        return { ok: false, hata: msg };
      }
      const j = JSON.parse(cevap.text);
      const kalemler = (j.media || [])
        .map((m) => ({
          url: m && m.image && m.image.generatedImage && m.image.generatedImage.fifeUrl,
          // Flow cevabı istediğimiz promptu geri veriyorsa onu yakala — sıra varsayımına
          // güvenmek yerine gerçek eşleşme yapabilmek için.
          prompt: (m && m.image && m.image.generatedImage && m.image.generatedImage.prompt)
            || (m && m.prompt)
            || (m && m.structuredPrompt && m.structuredPrompt.parts && m.structuredPrompt.parts[0] && m.structuredPrompt.parts[0].text)
            || null
        }))
        .filter((k) => k.url);
      if (!kalemler.length) return { ok: false, hata: "cevapta fifeUrl yok" };
      if (kalemler.length !== liste.length) {
        return { ok: false, hata: `Flow yanıt sayısı uyuşmuyor (istenen ${liste.length}, dönen ${kalemler.length})` };
      }
      // Eşleştirme burada YAPILMAZ: sayfa bağlamı modül import edemiyor. Ham kalemler
      // döndürülür, adaptör lib/parsers.js ile eşleştirir (aynı kod testlerde de koşsun diye).
      return { ok: true, kalemler };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}
