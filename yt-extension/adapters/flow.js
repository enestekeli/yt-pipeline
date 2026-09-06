// Bölüm 4 — Google Flow üzerinden görsel üretimi (Nano Banana 2 / NARWHAL).
// Saf API (DOM'suz): bearer ARKA PLANDA oturum ucundan alınır, Flow sekmesine world:MAIN
// enjekte olup sayfanın grecaptcha'sıyla token üretilir, XHR ile batchGenerateImages'e POST
// atılır. Canlı doğrulandı (status 200). Ayrıntı: memory/flow-image-api.md.
//
// İŞ BÖLÜMÜ — bu dosyanın en önemli kararı:
//   · JETON  → arka plan (service worker). Host izniyle doğrudan oturum ucuna gider.
//   · SAYFA  → yalnızca sayfada YAPILABİLECEK işler: grecaptcha jetonu ve XHR.
// Eskiden jeton da sayfada aranıyordu ve sistem tamamen durdu: Flow iki alan adına ayrıldı
// (`labs.google/fx/tools/flow/project/<id>` ve `flow.google.com/project/<id>`), bunlar AYNI
// uygulama değil. Yeni ön yüz BOQ/Angular; NextAuth'un `api/auth/session` ucu orada HİÇ YOK,
// her yola 200 + HTML kabuğu dönüyor. Sekme oraya düşünce jeton bulunamıyor, canary de üretim
// de ilk adımda ölüyordu — üstelik hata "oturum düşmüş" diye yanlış yeri gösteriyordu.
// Jeton sekmeden ayrılınca sekmenin hangi alan adında olduğu jetonu artık ETKİLEMİYOR.
// Adrese dair ne varsa aşağıdaki sabitlerde toplandı (kod içinde ikinci bir yerde alan adı
// YAZMASIN); manifest ile ekranların bunlarla tutarlı kaldığını test/ayarlar.test.js denetler.

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as parsers from "../lib/parsers.js";
// Gömülü referansın kimliği için: dosya değişince cache düşsün (bkz. referanslariHazirla).
import * as artifact from "../lib/artifact.js";
// Proje adresi/kimligi cozumu ve sekme desenleri - TEK KAYNAK. Iki ayar ekrani, adapter ve
// testler ayni kurali kullanir; Flow iki alan adina ayrildiginda ayni kurali uc ayri yerde
// guncellemek zorunda kalmak kirilmanin kendisiydi.
import { flowProjeCoz, flowUrlCoz, FLOW_SEKME_DESENLERI, LABS_SEKME_DESENI, LABS_HOST, labsProjeUrl } from "../lib/flow-url.js";

// Flow sekmesi aranırken kullanılan desenler — iki alan adı da kapsanır.
// Adres kurallari tek yerde: lib/flow-url.js (asagida import ediliyor).

// JETON SEKMEDEN DEĞİL, ARKA PLANDAN ALINIR — ve bu kasıtlı bir mimari karar.
//
// Eskiden bearer, enjekte edilen kod sayfanın KENDİ kaynağına göreli `fetch` atarak
// alınıyordu. Sekme hangi alan adına düşerse jeton oradan aranıyordu ve iki alan adı aynı
// uygulamayı sunmadığı için bu tamamen kırıldı: yeni Flow ön yüzü (flow.google.com) bir
// BOQ/Angular uygulaması, NextAuth'un `api/auth/session` ucu orada HİÇ YOK — her yola
// 200 + HTML kabuğu dönüyor, kod da bunu "oturum ucu bulunamadı" diye raporluyordu.
//
// Oysa jetonu üreten ESKİ uç hâlâ canlı. Service worker, manifest'teki host izniyle ona
// DOĞRUDAN (çerezlerle, CORS'a takılmadan) istek atabilir — sayfada durmaya mecbur değiliz.
// Böylece sekmenin hangi alan adında olduğu jetonu etkilemiyor; sayfaya yalnızca sayfada
// yapılabilecek işler kalıyor (grecaptcha ve XHR).
//
// Uçlar SIRAYLA denenir; hangisi access_token döndürürse o kullanılır. Her ucun host izni
// bulunduğunu test/ayarlar.test.js denetler (izin yoksa arka plan fetch'i sessizce düşer).
export const OTURUM_UCLARI = [
  "https://labs.google/fx/api/auth/session",
  "https://labs.google/api/auth/session"
];

// Bearer jetonu arka planda çöz. Dönüş: { bearer, uc } ya da { hata }.
// 401/403 tek cümlede iki bambaşka duruma karışıyordu: "giriş yapılmamış" ile "jeton
// başka hesabın". İkincisi bu mimarinin açtığı kapı — jeton labs.google oturumundan,
// proje flow.google.com'da. Mesaj hangi adımda ve HANGİ HESAPLA düşüldüğünü söylemezse
// operatör var olmayan bir giriş sorununu kovalıyor.
export function yetkiHatasi(adim, status, hesap) {
  return "yetki hatası (" + status + ") · adım: " + adim
    + " · jeton hesabı: " + (hesap || "bilinmiyor")
    + " — jeton alındı ama bu projeye yetkisiz. Flow projesinin sahibi BU hesap mı, kontrol et"
    + " (tarayıcıda birden fazla Google hesabı açıksa jeton yanlış hesaptan gelmiş olabilir).";
}

// Sayfadan gelen "YETKI:<status>:<adım>" kodunu okunur cümleye çevirir; kod değilse aynen bırakır.
function yetkiCevir(mesaj, hesap) {
  const m = String(mesaj || "").match(/^YETKI:(\d+):(.+)$/);
  return m ? yetkiHatasi(m[2], m[1], hesap) : mesaj;
}

async function oturumBearerAl() {
  const izler = [];
  for (const uc of OTURUM_UCLARI) {
    try {
      const r = await fetch(uc, { credentials: "include" });
      if (!r.ok) { izler.push(uc + " HTTP " + r.status); continue; }
      // HTTP 200 "uç çalışıyor" demek DEĞİL: hem yeni ön yüzün kabuğu hem eski sitenin
      // yumuşak 404'ü 200 + text/html döndürüyor. JSON içerik tipi ŞART.
      if (!/json/i.test(String(r.headers.get("content-type") || ""))) { izler.push(uc + " HTML (uygulama değil)"); continue; }
      const j = await r.json().catch(() => null);
      // Jetonun HANGİ HESABA ait olduğu 401'i teşhis eden tek bilgi: jeton labs.google
      // oturumundan geliyor, proje ise başka bir alan adında açık. Tarayıcıda iki farklı
      // Google hesabı varsa (çoklu oturum, /u/0 · /u/1) jeton geçerli olur ama o projeye
      // YETKİSİZDİR — sunucu 401 der ve bu "giriş düşmüş" gibi görünür, oysa giriş sapasağlam.
      const hesap = (j && ((j.user && (j.user.email || j.user.name)) || j.email)) || "";
      if (j && j.access_token) return { bearer: j.access_token, uc, expires: j.expires, hesap };
      // Doğru uç bulundu ama token yok: bu "giriş düşmüş" cevabıdır. Başka uç denemenin
      // anlamı yok — aksi hâlde gerçek sebep "uç bulunamadı" diye yanlış raporlanır.
      if (j) return { hata: "oturum: Flow girişi düşmüş (access_token yok · " + uc + ") — tarayıcıda Flow'a giriş yap" };
    } catch (e) { izler.push(uc + " " + String((e && e.message) || e)); }
  }
  return { hata: "oturum ucu bulunamadı (" + izler.join(" · ") + ") — jeton ucu da taşınmış olabilir" };
}

const RECAPTCHA_SITE_KEY = "6LdsFiUsAAAAAIjVDZcuLhaHiDn5nnHVXVRQGeMV";
const HAZIRLIK_TIMEOUT = 15000;
let referansLoglandi = false; // referans uygulaması worker başına bir kez log'lanır (gürültü olmasın)
// LABS BAĞLAMI ÖĞRENİLİR, HER TURDA YENİDEN DENENMEZ. Hesap yeni arayüze taşındıysa Labs
// adresi her seferinde yeni arayüze yönleniyor; bunu 61 batch boyunca tekrar tekrar denemek
// 61 sekme açıp 61 uyarı yazmak demekti. Bir kez ölçülür, sonuç worker ömrü boyunca tutulur.
// (Worker ölünce sıfırlanır: hesap geri taşınırsa ya da Labs geri gelirse yeniden ölçülsün.)
let labsBaglamiYok = false;
const URETIM_TIMEOUT = 180000; // 6'lı batch için 3 dk; aşılırsa sonuç belirsiz kabul edilir

async function secim() {
  const a = await state.ayarlar();
  const cfg = a.flow || {};
  // Kayitli projectId eskimis olabilir (adres bicimi degisti, operator yeni URL yapistirdi):
  // URL varsa kimlik ondan turetilir, yoksa kayitli kimlik kullanilir.
  return { ...cfg, ...flowProjeCoz(cfg.projectUrl, cfg.projectId) };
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

  // JETON ÖNCE. Arka planda çözülür ve sekmeden bağımsızdır; oturum yoksa sekmeyi
  // hazırlamaya (navigasyon, yüklenme beklemesi) hiç girmeden anlaşılır.
  const oturum = await oturumBearerAl();
  if (oturum.hata) throw new Error("flow: " + oturum.hata);
  const bearer = oturum.bearer;
  const hesap = oturum.hesap;

  for (let deneme = 0; deneme < 2; deneme++) {
    let tabId, referanslar;
    try {
      tabId = await flowApiTabHazirla(cfg.projectUrl, cfg.projectId);
      // Referans görsel ID'leri (Flow media name'leri) — her prompta STİL referansı olarak eklenir.
      // DİNAMİK: manuel ID girilmediyse gömülü stil referansı seçili projeye yüklenir ve ID
      // proje başına cache'lenir. Böylece hangi projede olursa olsun otomatik çalışır.
      // Bu aşama üretim isteği ATMAZ: kredi harcanmadığı için güvenle tekrarlanabilir.
      referanslar = await referanslariHazirla(tabId, cfg, bearer, hesap);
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
    // TEK İSTİSNA 401/403. Yetki hatası, isteğin sunucu tarafından REDDEDİLDİĞİ anlamına
    // gelir: üretim başlamamış, kredi harcanmamıştır. Jetonun ömrü kısa (oturum ucu bitiş
    // saati veriyor) ve uzun bir batch turu sırasında bayatlayabiliyor — sahada 401 tam
    // olarak jeton bitişinden saatler sonra geldi. Bu yüzden yetki hatasında jeton BİR KEZ
    // tazelenip istek tekrarlanıyor. Belirsiz olan (zaman aşımı, kopan bağlantı) hâlâ
    // tekrarlanmıyor: orada üretim başlamış olabilir.
    const uretimiGonder = async (jeton) => {
      const [enjekte] = await chrome.scripting.executeScript({
        target: { tabId },
        world: "MAIN",
        args: [promptlar, cfg.projectId, RECAPTCHA_SITE_KEY, referanslar, URETIM_TIMEOUT, jeton],
        func: sayfadaGorselUret
      });
      return enjekte?.result;
    };
    try {
      let r = await uretimiGonder(bearer);
      if (r && !r.ok && /^YETKI:/.test(String(r.hata))) {
        const taze = await oturumBearerAl();
        if (taze.bearer) {
          await log.uyari("FLOW_URETIM", "yetki hatası alındı (istek reddedildi, kredi harcanmadı) — jeton tazelenip bir kez daha denenecek");
          r = await uretimiGonder(taze.bearer);
        }
      }
      if (!r) throw new Error("enjeksiyon sonucu boş");
      if (!r.ok) throw new Error(yetkiCevir(r.hata, hesap));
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
async function referanslariHazirla(tabId, cfg, bearer, hesap) {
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
    args: [projectId, b64, "image/png", REFERANS_DOSYA_ADI, bearer],
    func: sayfadaReferansYukle
  });
  const sonuc = r && r.result;
  if (!sonuc || !sonuc.ok || !sonuc.name) throw new Error("referans yüklenemedi: " + yetkiCevir((sonuc && sonuc.hata) || "sonuç yok", hesap));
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
function sayfadaReferansYukle(projectId, base64, mimeType, fileName, bearer) {
  return (async () => {
    try {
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
        // 401 burada "giriş yok" DEĞİL "bu jeton bu projeye yetkili değil" demek: jeton arka
        // planda zaten alınabildi. Enjekte edilen kod modül kapsamını göremediği için yalnızca
        // KOD döndürülür; cümleyi (hesap bilgisiyle birlikte) adaptör kurar.
        if (cevap.status === 401 || cevap.status === 403) return { ok: false, hata: "YETKI:" + cevap.status + ":referans yükleme" };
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

// Canary: KREDİ HARCAMAZ, hiçbir görsel üretmez. Üretimin bağlı olduğu İKİ ayrı şeyi ayrı
// ayrı doğrular ve hangisinin düştüğünü adıyla söyler:
//   1) JETON — arka planda oturum ucundan alınabiliyor mu (sekmeden bağımsız)
//   2) SAYFA — grecaptcha'yı çalıştırabileceğimiz bir Flow sekmesi var mı
// İkisini tek cümlede toplayan eski canary, "oturum ucu bulunamadı" derken aslında sekmenin
// yanlış alan adında olduğunu anlatıyordu; operatör de günlerce yanlış yere baktı.
export async function saglik() {
  try {
    const cfg = await secim();
    if (!cfg.projectId) return { ok: false, tani: "Flow projesi seçilmemiş (ayarlardan proje adresini gir)" };

    const oturum = await oturumBearerAl();
    if (oturum.hata) return { ok: false, tani: "jeton: " + oturum.hata };
    // Hesap canary'de GÖRÜNSÜN: 401 teşhisi buna dayanıyor ve bunu öğrenmek için kredi
    // harcayan bir üretim denemesi yapmak gerekmemeli. Operatör Flow projesinin sahibiyle
    // buradaki hesabı bir bakışta karşılaştırabilir.
    // Bitiş saati GEÇMİŞSE söyle. Jeton bayatken de "✓" yazan bir canary, sahada tam olarak
    // yaşadığımız 401'i öngöremezdi: uç jetonu veriyor, sunucu kabul etmiyor.
    const gecmis = (() => { const t = Date.parse(oturum.expires || ""); return Number.isFinite(t) && t < Date.now(); })();
    const jeton = "jeton " + (gecmis ? "⚠ SÜRESİ GEÇMİŞ" : "✓") + " (" + oturum.uc
      + (oturum.hesap ? " · hesap " + oturum.hesap : " · hesap bilinmiyor")
      + (oturum.expires ? " · bitiş " + String(oturum.expires).slice(0, 19) : "") + ")";

    // Sayfa tarafı ayrı raporlanır: jeton sağlamken yalnızca sekme sorunluysa bu, üretimi
    // durduran ama giriş yapmakla ilgisi OLMAYAN bir arıza — karıştırılmamalı.
    try {
      // ÜRETİMLE AYNI SEKME: canary Labs bağlamını hazırlayamıyorsa üretim de yapamaz.
      // Ekranın açık olduğu sekmeye bakan bir canary yeşil yanıp üretimde 401 verirdi.
      const tabId = await flowApiTabHazirla(cfg.projectUrl, cfg.projectId);
      const [enj] = await chrome.scripting.executeScript({
        target: { tabId }, world: "MAIN", args: [RECAPTCHA_SITE_KEY], func: sayfadaSayfaSondasi
      });
      const r = (enj && enj.result) || { ok: false, tani: "enjeksiyon sonucu boş" };
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      const host = (() => { try { return new URL(tab.url).host; } catch (e) { return "?"; } })();
      if (!r.ok) return { ok: false, tani: jeton + " ama sayfa ✗ " + host + " — " + r.tani };
      return { ok: true, tani: "proje " + String(cfg.projectId).slice(0, 12) + "… · " + jeton + " · sayfa ✓ " + host + " (" + r.tani + ")" };
    } catch (e) {
      return { ok: false, tani: jeton + " ama sayfa ✗ — " + String((e && e.message) || e) };
    }
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

// --- GÖZLEMCİ: yeni Flow arayüzünün KENDİ isteğini ölçer (teşhis aracı, üretim yolu değil).
//
// Neden gerekli: jeton alınıyor ama aisandbox 401 diyor ve Labs bağlamı artık açılmıyor.
// Bu noktadan sonra tahmin üretmek pahalı — arayüzün kendi çağrısını GÖRMEK gerekiyor:
// hangi uca gidiyor, hangi başlıkları taşıyor, gövdesi hangi alanlardan oluşuyor.
//
// GİZLİLİK KURALI — bu araç DEĞER TAŞIMAZ, yalnızca ŞEKİL taşır:
//   · URL'in yalnızca origin + yol kısmı (sorgu dizesi atılır: kimlik/jeton taşıyabilir)
//   · başlıkların yalnızca ADLARI (authorization'ın DEĞERİ asla)
//   · gövdenin yalnızca ANAHTAR adları (iki seviye), değerleri asla
// Böylece kayıt paylaşılabilir olur; jeton ya da çerez hiçbir yere düşmez.
//
// Kullanım (service worker konsolu — chrome://extensions → "service worker"):
//   await flowGozlem.basla()   → sayfaya gözlemci kurulur
//   (Flow arayüzünden ELLE bir görsel üret)
//   await flowGozlem.oku()     → toplanan istek şekilleri döner
export async function gozlemBaslat() {
  const cfg = await secim();
  if (!cfg.projectId) return { ok: false, tani: "Flow projesi seçilmemiş" };
  const tabId = await flowTabHazirla(cfg.projectUrl, cfg.projectId);
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaGozlemKur });
  return (r && r.result) || { ok: false, tani: "enjeksiyon sonucu boş" };
}

export async function gozlemOku() {
  const cfg = await secim();
  const tabId = await flowTabHazirla(cfg.projectUrl, cfg.projectId);
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaGozlemOku });
  return (r && r.result) || { ok: false, tani: "enjeksiyon sonucu boş" };
}

// Sayfanın kendi fetch/XHR çağrılarını sarar. Sayfa yenilenince gözlemci gider (kalıcı
// değil): teşhis aracı üretim yolunda durmamalı, unutulup canlıda kalmamalı.
function sayfadaGozlemKur() {
  try {
    if (window.__flowGozlem) return { ok: true, tani: "gözlemci zaten kurulu (" + window.__flowGozlem.length + " kayıt)" };
    const kayit = [];
    window.__flowGozlem = kayit;
    const SINIR = 40;

    // Yalnızca üretimle ilgili olabilecek uçlar: statik dosya ve telemetri gürültüsü girmesin.
    const ilgili = (u) => /googleapis\.com|aisandbox|flowMedia|generate|uploadImage|batch/i.test(String(u || ""));
    const temizUrl = (u) => { try { const x = new URL(String(u), location.href); return x.origin + x.pathname; } catch (e) { return String(u).split("?")[0]; } };
    const basliklarAdlari = (h) => {
      try {
        if (!h) return [];
        if (typeof Headers !== "undefined" && h instanceof Headers) return [...h.keys()];
        if (Array.isArray(h)) return h.map((x) => String(x[0]).toLowerCase());
        return Object.keys(h).map((k) => k.toLowerCase());
      } catch (e) { return []; }
    };
    // Yalnızca ANAHTAR adları, iki seviye. Değer hiçbir koşulda kopyalanmaz.
    const anahtarlar = (o, d) => {
      if (o === null || typeof o !== "object" || d > 1) return undefined;
      if (Array.isArray(o)) return o.length ? ["[]", anahtarlar(o[0], d + 1)].filter(Boolean) : ["[]"];
      const cikti = {};
      for (const k of Object.keys(o).slice(0, 40)) {
        const alt = anahtarlar(o[k], d + 1);
        cikti[k] = alt === undefined ? typeof o[k] : alt;
      }
      return cikti;
    };
    const govdeSekli = (b) => {
      try {
        if (b === undefined || b === null) return null;
        if (typeof b !== "string") return "(metin değil: " + Object.prototype.toString.call(b) + ")";
        return anahtarlar(JSON.parse(b), 0);
      } catch (e) { return "(JSON değil)"; }
    };
    const ekle = (k) => { if (kayit.length < SINIR) kayit.push(k); };

    const asilFetch = window.fetch;
    window.fetch = function (girdi, secenek) {
      let k = null;
      try {
        const u = typeof girdi === "string" ? girdi : (girdi && girdi.url);
        if (ilgili(u)) {
          k = { kaynak: "fetch", yontem: (secenek && secenek.method) || (girdi && girdi.method) || "GET",
                url: temizUrl(u), basliklar: basliklarAdlari(secenek && secenek.headers),
                govde: govdeSekli(secenek && secenek.body) };
          ekle(k);
        }
      } catch (e) {}
      const p = asilFetch.apply(this, arguments);
      if (k) { try { p.then((c) => { k.durum = c.status; }, () => { k.durum = 0; }); } catch (e) {} }
      return p;
    };

    const asilOpen = XMLHttpRequest.prototype.open;
    const asilSend = XMLHttpRequest.prototype.send;
    const asilBaslik = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.open = function (yontem, u) {
      try { this.__g = { kaynak: "xhr", yontem: String(yontem || ""), url: temizUrl(u), basliklar: [] }; } catch (e) {}
      return asilOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.setRequestHeader = function (ad) {
      try { if (this.__g) this.__g.basliklar.push(String(ad).toLowerCase()); } catch (e) {}
      return asilBaslik.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (govde) {
      try {
        if (this.__g && ilgili(this.__g.url)) {
          const k = this.__g;
          k.govde = govdeSekli(govde);
          ekle(k);
          this.addEventListener("loadend", () => { try { k.durum = this.status; } catch (e) {} });
        }
      } catch (e) {}
      return asilSend.apply(this, arguments);
    };

    return { ok: true, tani: "gözlemci kuruldu — Flow arayüzünden ELLE bir görsel üret, sonra oku()" };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

function sayfadaGozlemOku() {
  const k = window.__flowGozlem;
  if (!k) return { ok: false, tani: "gözlemci kurulu değil (sayfa yenilenmiş olabilir) — basla() ile yeniden kur" };
  return { ok: true, sayi: k.length, kayitlar: k, sayfa: location.origin + location.pathname };
}

export function sayfadaSayfaSondasi(siteKey) {
  return (async () => {
    try {
      // Sayfadan tek beklentimiz kaldı: grecaptcha enterprise. Jeton artık arka planda
      // alındığı için sayfanın hangi alan adında olduğu ya da hangi ön yüzü (Next.js /
      // BOQ-Angular) çalıştırdığı önemli DEĞİL — grecaptcha varsa üretim yapılabilir.
      const rc = !!(window.grecaptcha && window.grecaptcha.enterprise);
      // Uygulama türü tanıda kalsın: grecaptcha yoksa "hangi sayfadayız" sorusunun cevabı,
      // bir dahaki kırılmada aramayı doğrudan doğru yere götürür.
      let tur = "bilinmiyor";
      try {
        if (window.__NEXT_DATA__ || document.getElementById("__NEXT_DATA__")) tur = "Next.js";
        else if (window.WIZ_global_data) tur = "BOQ/Angular";
      } catch (e) {}
      if (!rc) return { ok: false, tani: "grecaptcha yok · sayfa: " + location.href + " · uygulama: " + tur };

      // SİTE ANAHTARI KONTROLÜ — ücretsiz, çünkü alternatifi kredi harcayarak öğrenmek.
      // grecaptcha.enterprise.execute, sayfanın YÜKLEDİĞİ anahtarla çağrılmak zorunda;
      // yabancı bir anahtarla çağrı "Invalid site key" ile düşer. Ön yüz değiştiğinde
      // anahtarın da değişmesi beklenir, ama bunu üretim isteği atarken öğrenmek pahalı.
      // Anahtar genelde recaptcha script'inin ?render= parametresinde ya da sayfa
      // gövdesinde geçer. Bulunamaması kesin kanıt DEĞİL (paket içinde gömülü olabilir),
      // bu yüzden hata değil UYARI: canary yeşil kalır, tanıya not düşülür.
      let anahtar = "?";
      try {
        const izler = [...document.querySelectorAll("script[src]")].map((x) => x.src).join(" ")
          + " " + document.documentElement.innerHTML;
        anahtar = izler.indexOf(siteKey) >= 0 ? "eşleşiyor" : "sayfada görünmüyor (değişmiş olabilir)";
      } catch (e) {}
      return { ok: true, tani: "grecaptcha hazır · " + tur + " · site anahtarı: " + anahtar };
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

// Sekmeyi secili projeye getirir ve GERCEKTEN acildigini dogrular.
// Dogrulama sart: Flow giris ya da tanitim sayfasina yonlendirdiginde sekme "yuklendi"
// gorunur, enjeksiyon da calisir - ama yanlis sayfada. Eskiden bu ancak uretim sirasinda
// anlasiliyordu; artik uretimden ONCE, kredi harcanmadan patliyor.
export async function flowTabHazirla(projectUrl, projectId) {
  const proje = flowProjeCoz(projectUrl, projectId);
  if (!proje.projectId) throw new Error("Flow projesi seçilmemiş.");
  const mevcut = await chrome.tabs.query({ url: FLOW_SEKME_DESENLERI });
  let tab = mevcut.find((t) => flowUrlCoz(t.pendingUrl || t.url)?.projectId === proje.projectId);
  if (!tab) tab = await chrome.tabs.create({ url: proje.projectUrl, active: false });
  await tamYuklenmeyiBekle(tab.id);
  const son = await chrome.tabs.get(tab.id);
  if (flowUrlCoz(son.url)?.projectId !== proje.projectId) {
    throw new Error("Flow seçili projeyi açmadı; Flow oturumunu ve proje bağlantısını kontrol et.");
  }
  return tab.id;
}

// API ISTEKLERI, JETONU VEREN KAYNAKTAN GITMELI - bu GERI ALINMIS bir karardir.
// Birlestirmede "jeton arka planda aliniyor, artik Labs baglamina gerek yok" diye
// kaldirilmisti. Yanlisti: jeton labs.google oturumundan geliyor, ama XHR SAYFADAN gidiyor
// ve istegin Origin'i sayfanin alan adi oluyor. Bearer labs.google icin basilmisken istek
// flow.google.com'dan gidince aisandbox 401 diyor - hesap dogru, giris saglam, proje acik.
// Sahadaki belirti tam buydu: "yetki hatasi (401) - adim: gorsel uretimi", hesap eslesiyor.
// Bu yuzden operatorun ekrani hangi alan adinda olursa olsun, API cagrilari Labs sekmesine
// enjekte edilir. Sekme yoksa arka planda acilir; acilamazsa hata bunu ADIYLA soyler.
export async function flowApiTabHazirla(projectUrl, projectId) {
  const tabId = await flowTabHazirla(projectUrl, projectId);
  // Daha önce ölçtük ve Labs bağlamı yoktu: sekme açma, uyarı yazma, doğrudan devam et.
  if (labsBaglamiYok) return tabId;

  const tab = await chrome.tabs.get(tabId);
  if (new URL(tab.url).hostname === LABS_HOST) return tabId;

  const proje = flowProjeCoz(projectUrl, projectId);
  const mevcut = await chrome.tabs.query({ url: LABS_SEKME_DESENI });
  let apiTab = mevcut.find((t) => flowUrlCoz(t.pendingUrl || t.url)?.projectId === proje.projectId);
  // BİZ mi açtık, operatörün sekmesi mi — kapatma kararı buna bağlı. Operatörün sekmesine
  // dokunmak, teşhis aracının kullanıcının penceresini toplaması demek olurdu.
  const bizActik = !apiTab;
  if (bizActik) apiTab = await chrome.tabs.create({ url: labsProjeUrl(proje.projectId), active: false });

  try { await tamYuklenmeyiBekle(apiTab.id); } catch (e) { /* aşağıda adresten karar veriliyor */ }
  // SPA yönlendirmesi "complete"ten SONRA oturabiliyor: sekme projeyi ekranda açmış olsa bile
  // ilk okumada adres ara bir hâlde olabilir. Tek okumaya güvenmek, açılmış bir sekmeyi
  // "açılmadı" diye raporlamak demek — bir kez daha bakılıyor.
  const okunanUrl = async () => { try { return (await chrome.tabs.get(apiTab.id)).url || ""; } catch (e) { return ""; } };
  const uygun = (u) => { try { return new URL(u).hostname === LABS_HOST && flowUrlCoz(u)?.projectId === proje.projectId; } catch (e) { return false; } };
  let sonUrl = await okunanUrl();
  if (!uygun(sonUrl)) {
    await new Promise((r) => setTimeout(r, 1500));
    sonUrl = await okunanUrl();
  }
  if (uygun(sonUrl)) return apiTab.id;

  // Labs bağlamı yok. Bunu BİR KEZ öğren ve bir daha deneme.
  labsBaglamiYok = true;
  // Kendi açtığımız sekmeyi kendimiz toplarız: teşhis denemesi operatöre sekme yığını
  // bırakmamalı. (Üretim 61 batch sürüyor; her turda bir sekme = kullanılamaz bir tarayıcı.)
  if (bizActik) { try { await chrome.tabs.remove(apiTab.id); } catch (e) {} }
  const nerede = (() => { try { const x = new URL(sonUrl); return x.origin + x.pathname; } catch (e) { return sonUrl || "(adres okunamadı)"; } })();
  await log.uyari("FLOW_URETIM", "Labs bağlamı yok — açılan sekme " + nerede + " adresine yönlendi (hesap yeni Flow arayüzünde). API istekleri eldeki sekmeden gidiyor; bu uyarı bir daha yazılmayacak.");
  return tabId;
}

// Sekmeyi verilen adrese getirir; zaten aynı kaynakta ve aynı projedeyse dokunmaz.

export function tamYuklenmeyiBekle(tabId, ekMs = 2500) {
  return new Promise((resolve, reject) => {
    let bitti = false;
    function bitir(hata) {
      if (bitti) return;
      bitti = true;
      clearTimeout(t);
      chrome.tabs.onUpdated.removeListener(dinle);
      if (hata) reject(hata);
      else setTimeout(resolve, ekMs);
    }
    const t = setTimeout(() => {
      bitir(new Error("flow sekmesi zamanında yüklenmedi (giriş yapılmamış olabilir)"));
    }, HAZIRLIK_TIMEOUT);
    function dinle(id, info) {
      if (id === tabId && info.status === "complete") {
        bitir(); // grecaptcha + SPA yerleşsin
      }
    }
    chrome.tabs.onUpdated.addListener(dinle);
    // create() dönmeden tamamlanan yüklemeyi de yakala; önce dinleyiciyi kur.
    chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete" && !tab.pendingUrl) bitir();
    }, bitir);
  });
}

// --- Flow sayfa bağlamında çalışır (MAIN world). ---
function sayfadaGorselUret(promptlar, projectId, siteKey, referanslar, timeoutMs, bearer) {
  const liste = Array.isArray(promptlar) ? promptlar : [promptlar];
  const refler = Array.isArray(referanslar) ? referanslar : [];
  return (async () => {
    try {
      // Bearer ARKA PLANDA çözüldü (bkz. oturumBearerAl) ve argüman olarak geldi. Sayfada
      // yalnızca sayfada yapılabilecek işler kaldı: grecaptcha jetonu ve XHR.
      if (!bearer) return { ok: false, hata: "oturum jetonu boş geldi" };

      // reCAPTCHA token (sayfanın grecaptcha'sı)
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
          return { ok: false, hata: "YETKI:" + cevap.status + ":görsel üretimi" };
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
