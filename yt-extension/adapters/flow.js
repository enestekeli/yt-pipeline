// Bölüm 4 — Google Flow üzerinden görsel üretimi (Nano Banana 2 / NARWHAL).
// İki transport yaşar:
//   · flow.google.com: sayfanın kendi arayüz kontrolleri üretimi başlatır.
//   · labs.google: eski REST yolu; bearer arka planda oturum ucundan alınır.
// Ortak amaç değişmez: kredi harcayan üretim isteği gönderildikten sonra belirsiz sonucu
// otomatik tekrar etme; operatöre doğru sınıfta hata göster.
//
// İŞ BÖLÜMÜ — yeni Flow'da arayüz kendi güvenlik jetonunu ve isteğini yönetir.
// Eski Labs yolunda bearer arka plandan alınır, grecaptcha ve XHR sayfada çalışır.
// Eskiden jeton da sayfada aranıyordu ve sistem tamamen durdu: Flow iki alan adına ayrıldı
// (`labs.google/fx/tools/flow/project/<id>` ve `flow.google.com/project/<id>`), bunlar AYNI
// uygulama değil. Yeni ön yüz BOQ/Angular; NextAuth'un `api/auth/session` ucu orada HİÇ YOK,
// her yola 200 + HTML kabuğu dönüyor. Sekme oraya düşünce jeton bulunamıyor, canary de üretim
// de ilk adımda ölüyordu — üstelik hata "oturum düşmüş" diye yanlış yeri gösteriyordu.
// Bu ayrım yalnızca eski Labs transport'u için geçerlidir.
// Adrese dair ne varsa aşağıdaki sabitlerde toplandı (kod içinde ikinci bir yerde alan adı
// YAZMASIN); manifest ile ekranların bunlarla tutarlı kaldığını test/ayarlar.test.js denetler.

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as parsers from "../lib/parsers.js";
import * as kanalIstemci from "../lib/kanal-istemci.js";
// Referansın kimliği için: dosya değişince cache düşsün (bkz. referanslariHazirla).
import * as artifact from "../lib/artifact.js";
import { sayfadaFlowRpc } from "./flow-rpc.js";
import { sayfadaFlowRpa, sayfadaFlowGorselAl, sayfadaFlowMedyaAdresi } from "./flow-rpa.js";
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
// Oysa eski Labs REST yolunda jetonu üreten uç hâlâ canlı. Service worker, manifest'teki host
// izniyle ona DOĞRUDAN (çerezlerle, CORS'a takılmadan) istek atabilir. Yeni Flow arayüzünde
// ise bu bearer yolu kullanılmaz; üretim sayfanın kendi kontrolleriyle başlatılır.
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
  // LABS BAĞLAMI YOKKEN 401 TEKRARLANABİLİR BİR HATA DEĞİLDİR.
  //
  // Ölçüldü: hesap yeni Flow arayüzüne (flow.google.com, Angular + batchexecute) taşınınca
  // labs.google projeyi açmıyor ve o oturumdan basılan jeton eski REST ucunun istediği
  // yetkiyi taşımıyor. Uç 404 değil 401 dönüyor — yani yaşıyor ama bizi tanımıyor.
  // Bu durumda her batch aynı sonucu verir; b8f4a5a'nın "durma, eldeki sekmeyle dene"
  // kararı o gün doğruydu (Labs bazen açılıyordu) ama bugün 61 batch boyunca kesin
  // başarısız isteği tekrarlamak demek. Kanıt değişti, karar da değişmeli.
  //
  // "oturum:" öneki BİLEREK: orkestra bu sınıfta sayacı ilerletmeden durup operatörü
  // çağırıyor (bkz. orkestra.SINIF.OTURUM) — istediğimiz tam olarak bu.
  if (labsBaglamiYok) {
    return "oturum: Flow hesabı YENİ arayüze taşınmış — Labs bağlamı yok ve eski üretim ucu"
      + " jetonu kabul etmiyor (" + status + " · adım: " + adim + " · hesap: " + (hesap || "bilinmiyor") + ")."
      + " Eski Labs REST isteği HER denemede aynı sonucu verecek; otomatik tekrar bunu çözmez."
      + " Yeni Flow arayüzü kendi üretim düğmesiyle kullanılmalı.";
  }
  return "oturum: Flow yetki hatası (" + status + ") · adım: " + adim
    + " · jeton hesabı: " + (hesap || "bilinmiyor")
    + " — jeton alındı ama bu projeye yetkisiz. Flow projesinin sahibi BU hesap mı, kontrol et"
    + " (tarayıcıda birden fazla Google hesabı açıksa jeton yanlış hesaptan gelmiş olabilir)."
    + " Otomatik tekrar bunu çözmez; doğru Google hesabıyla Flow projesini açıp yeniden dene.";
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
// Test kancası: bayrak worker ömrü boyunca yaşıyor ve dışarıdan gözlenemiyor; sınıflandırma
// davranışını sınamanın başka yolu yok.
export function _labsBaglamiYokAyarla(deger) { labsBaglamiYok = !!deger; }
const URETIM_TIMEOUT = 180000; // 6'lı batch için 3 dk; aşılırsa sonuç belirsiz kabul edilir
// Arkada kalan Flow penceresinin öne gelmesi için tanınan süre (bkz. flowRpaCoklu/pencereyiBekle).
let pencereBekleme = { sureMs: 10000, aralikMs: 1000 };
export function _pencereBeklemeAyarla(sureMs, aralikMs) { pencereBekleme = { sureMs, aralikMs }; }
let rpaSekmeYenileme = { aralik: 18, molaMs: 15000, yuklemeEkMs: 5000 };
// Son yenilemeden bu yana o sekmede üretilen görsel sayısı. Depoda: worker ölümünden ve
// grup çağrılarından bağımsız. Sekme değişirse (kapandı, yenisi açıldı) sayaç sıfırdan başlar.
const SEKME_SAYAC_KEY = "flowRpaSekmeSayaci";
async function sekmeSayaciOku(tabId) {
  const k = (await chrome.storage.local.get(SEKME_SAYAC_KEY))[SEKME_SAYAC_KEY];
  return k && k.tabId === tabId ? Number(k.sayac) || 0 : 0;
}
async function sekmeSayaciYaz(tabId, sayac) {
  await chrome.storage.local.set({ [SEKME_SAYAC_KEY]: { tabId, sayac } });
}
// Kanal ayarı (flow.sekmeYenilemeAralik) varsa o kazanır; yoksa genel değer.
// Kanal ayarı açıkça 0 ise sekme hiç yenilenmez (2026-11-08: "olağan dışı etkinlik" retleri
// yenilemenin hemen ardından geliyordu); ret sonrası yeniden deneme de yenilemesiz bekler.
function sekmeAraligi(ctx) {
  const ham = ctx?.ayarlar?.flow?.sekmeYenilemeAralik;
  if (ham === 0 || ham === "0") return 0;
  const kanalAralik = Number(ham);
  return kanalAralik > 0 ? kanalAralik : rpaSekmeYenileme.aralik;
}
export function _rpaSekmeYenilemeAyarla(aralik, molaMs = 15000, yuklemeEkMs = 5000) {
  rpaSekmeYenileme = { aralik: Number(aralik) || 0, molaMs: Number(molaMs) || 0, yuklemeEkMs: Number(yuklemeEkMs) || 0 };
}
// Flow'a aynı anda gönderilen prompt sayısı. Grup sonuçları kutucuk başına yakalanır.
let rpaEszamanli = 3;
// Tıklamadan sonra Flow'un yeni kutucuğu açması için tanınan süre. Aşılırsa istek kaybolmuş
// sayılmaz: o gönderim eski tek-sonuç beklemesine bırakılır.
let rpaGonderimTimeout = 20000;
export function _rpaEszamanliAyarla(adet, gonderimTimeoutMs = 20000) {
  rpaEszamanli = Math.max(1, Number(adet) || 1);
  rpaGonderimTimeout = Number(gonderimTimeoutMs) || 20000;
}

function redHatasi(prompt, neden) {
  return "flow: FLOW_ENGEL: " + neden
    + " — reddedilen prompt: «" + prompt.slice(0, 90) + (prompt.length > 90 ? "…" : "")
    + "»; promptu değiştirip yeniden dene";
}
// Hata nesnesi gruptaki kare indeksini taşır; media-step bunu işin kare numarasına çevirir.
function redHata(prompt, neden, i) {
  const e = new Error(redHatasi(prompt, neden));
  e.kareIndeks = i;
  e.redSebebi = neden;
  return e;
}

const baslikNormal = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
// Kutucuk açıklaması promptu gösteriyor mu? Açıklama kısaltılmış (160 karakter) ya da önüne ek
// almış olabilir; ilk 40 karakterin birbirinde geçmesi yeter. Kısa ve genel açıklamalar sayılmaz.
function baslikUyar(caption, prompt) {
  const c = baslikNormal(caption), p = baslikNormal(prompt);
  if (c.length < 12 || !p) return false;
  return p.includes(c.slice(0, 40)) || c.includes(p.slice(0, 40));
}

// Aynı anda gönderilen promptların sonuç kutucuklarını promptlara bağlar. Kutucuklar ızgara
// sırasında gelir (en yeni en üstte), yani ters gönderim sırasında. Açıklaması BAŞKA bir promptu
// gösteren kutucuk sıranın bozulduğu demektir: yanlış görsel yanlış sahneye bağlanmasın diye
// hiçbiri bağlanmaz. Dönüş: prompt sırasında kutucuklar.
export function flowKareleriEslestir(promptlar, kareler) {
  const n = promptlar.length;
  if (!Array.isArray(kareler) || kareler.length !== n) {
    throw new Error(`FLOW_BELIRSIZ: ${n} gönderim için ${Array.isArray(kareler) ? kareler.length : 0} sonuç kutucuğu okundu`);
  }
  const sirali = promptlar.map((_, j) => kareler[n - 1 - j]);
  sirali.forEach((kare, j) => {
    const tanidik = promptlar.filter((p) => baslikUyar(kare?.caption, p));
    if (tanidik.length && !tanidik.includes(promptlar[j])) {
      throw new Error("FLOW_BELIRSIZ: Flow sonuç kutucuğunun açıklaması beklenen promptla uyuşmuyor («"
        + String(kare.caption).slice(0, 60) + "»); görseller sahnelere bağlanmadı, projeyi kontrol et");
    }
  });
  return sirali;
}

async function secim() {
  const a = await state.ayarlar();
  const cfg = a.flow || {};
  // Kayitli projectId eskimis olabilir (adres bicimi degisti, operator yeni URL yapistirdi):
  // URL varsa kimlik ondan turetilir, yoksa kayitli kimlik kullanilir.
  return { ...cfg, ...flowProjeCoz(cfg.projectUrl, cfg.projectId) };
}

// KRİTİK: prompt satırının başındaki OPERATÖR NOTLARI Flow'a gitmez. Sahne açıklaması saf
// İngilizce kalmalı; not olarak eklenen her şeyi üretici görselin İÇİNE yazmaya kalkışıyor.
// Temizlenenler:
//   "12." kare numarası (parse artığı) · "[türkçe etiket]" · sondaki "no text" notu
//   "(C)" sahne tipi harfi — kanal profili sahne tiplerini kullandığında etiketten hemen sonra
//   duruyor, operatör ve gorsel-kontrol için. Ölçüldü (2026-09-21): karelerin içine tip harfi
//   yazıldı. Yalnız satır başındaki TEK harfli parantez silinir; sahne içindeki "(NIV)" ya da
//   "(two panels)" gibi ifadelere dokunulmaz.
// Etiket ve harf İŞTE BU YÜZDEN promptta kalır: iş arşivinde ve kontrol motorunda lazım.
export function promptuFlowIcinTemizle(p) {
  return String(p || "")
    .replace(/^\s*\d+[.)]\s*/, "")
    .replace(/^\s*\[[^\]]{1,60}\]\s*/, "")
    .replace(/^(.{0,80}?)\s*\(\s*[A-Z]\s*\)\s*/, "$1 ")
    .replace(/[,\s]+no text\.?\s*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

// Sahne tipi harfi: "Kadın pencerede (A) geniş plan…" → "A". Temizlikten ÖNCE okunur; harf Flow'a gitmez.
export function sahneHarfi(p) {
  const m = String(p || "")
    .replace(/^\s*\d+[.)]\s*/, "")
    .replace(/^\s*\[[^\]]{1,60}\]\s*/, "")
    .match(/^.{0,80}?\(\s*([A-Z])\s*\)/);
  return m ? m[1] : null;
}

// Kanal profili harf başına ayrı stil referansı verebilir: format.sahneReferanslari = { A: "stil-A.png", … }.
// Tek referans bütün sahne tiplerine uygulanınca tipler birbirine giriyordu (portre referansı diyagram
// karelerini portreye çekiyordu). Eşleme yoksa ya da harf listede değilse null → varsayılan stil referansı.
//
// Harf başına LİSTE de verilebilir: { A: ["stil-A1.jpg", "stil-A2.jpg", "stil-A3.jpg"] }. Tek referans
// her B karesini aynı "pencereden bakan adam" kompozisyonuna çekiyordu. Seçim promptun özetinden
// türetilir, rastgele değil: aynı kare yeniden üretildiğinde aynı referansı alır, stil kaymaz.
export function sahneReferansi(p, format) {
  const harita = format && format.sahneReferanslari;
  const harf = sahneHarfi(p);
  if (!harf || !harita || typeof harita !== "object") return null;
  const deger = harita[harf];
  if (Array.isArray(deger)) {
    const liste = deger.map((x) => String(x || "").trim()).filter(Boolean);
    if (!liste.length) return null;
    let h = 0;
    for (const ch of String(p || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return liste[h % liste.length];
  }
  return String(deger || "").trim() || null;
}

// ÇOKLU görsel: yeni Flow arayüzü her promptu ayrı gönderir ve tamamlanan URL'leri
// işlem kimliğiyle saklar; Labs yolu eski toplu isteği kullanır.
// secenekler.referansDosya: bu çağrıya özel referans. Anahtar VERİLMEZSE video karelerinin kanal stil
// referansı kullanılır (eski davranış). Verilirse — kapak gibi FARKLI stildeki üretimler — yalnız o
// dosya kullanılır; boş/null ise referanssız üretilir. Kapak, video karelerinin tebeşir/çizim stil
// referansıyla üretilirse kapak stili (kanalın ayrı kapak kararı) ezilir.
// Flow "olağan dışı etkinlik" retleri kanal bazında gün gün sayılır (son 14 gün). Akış kaydına
// "bu kanalda bugün N., son 7 günde M" düşer: hesabın ne kadar zorlandığı görünsün, bekleme
// ayarı (gorsel_degistir ara_ver) buna göre ayarlansın.
const RET_ANAHTAR = "flowOlagandisiRet";
export async function olagandisiSay(ctx, simdi = new Date()) {
  const kanal = String((ctx && ctx.channelId) || "kanalsiz");
  try {
    const kayit = (await chrome.storage.local.get(RET_ANAHTAR))[RET_ANAHTAR] || {};
    const k = kayit[kanal] && typeof kayit[kanal] === "object" ? kayit[kanal] : {};
    const gun = simdi.toISOString().slice(0, 10);
    k[gun] = (Number(k[gun]) || 0) + 1;
    const sinir = new Date(simdi.getTime() - 14 * 86400000).toISOString().slice(0, 10);
    for (const g of Object.keys(k)) if (g < sinir) delete k[g];
    kayit[kanal] = k;
    await chrome.storage.local.set({ [RET_ANAHTAR]: kayit });
    const yedi = new Date(simdi.getTime() - 6 * 86400000).toISOString().slice(0, 10);
    return { kanal, bugun: k[gun], son7: Object.entries(k).filter(([g]) => g >= yedi).reduce((t, [, n]) => t + n, 0) };
  } catch (e) {
    return { kanal, bugun: null, son7: null };
  }
}
const retNotu = (r) => (r && r.bugun != null ? ` (bu kanalda bugün ${r.bugun}. ret, son 7 günde ${r.son7})` : "");

export async function uretCoklu(promptlar, ctx = null, secenekler = {}) {
  promptlar = (promptlar || []).map(promptuFlowIcinTemizle).filter(Boolean);

  const cfg = await secim();
  if (!cfg.projectId) throw new Error("flow: proje seçilmedi (dashboard Ayarlar'dan Flow proje URL'si gir)");
  if (!promptlar.length) throw new Error("flow: üretim promptları boş");
  // En-boy işin kanal biçiminden (Shorts alt işi "dikey" taşır); çağrı açıkça verirse o kazanır.
  const enBoy = (secenekler && secenekler.enBoy) || (ctx && ctx.format && ctx.format.enBoy) || "yatay";

  // Yüklenen sayfaya göre transport seçilir; yeni Flow için Labs jetonu istenmez.
  const projeTabId = await flowTabHazirla(cfg.projectUrl, cfg.projectId);
  const projeTab = await chrome.tabs.get(projeTabId);
  if (new URL(projeTab.url).hostname !== LABS_HOST) {
    return flowRpaCoklu(projeTabId, cfg, promptlar, ctx, secenekler, enBoy);
  }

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
      // DİNAMİK: manuel ID girilmediyse aktif kanal klasöründeki stil referansı seçili
      // projeye yüklenir ve ID proje başına cache'lenir.
      // Bu aşama üretim isteği ATMAZ: kredi harcanmadığı için güvenle tekrarlanabilir.
      referanslar = await referanslariHazirla(tabId, cfg, bearer, hesap, ctx, false, secenekler);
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
        args: [promptlar, cfg.projectId, RECAPTCHA_SITE_KEY, referanslar, URETIM_TIMEOUT, jeton, enBoy],
        func: sayfadaGorselUret
      });
      return enjekte?.result;
    };
    try {
      let r = await uretimiGonder(bearer);
      if (r && !r.ok && /^YETKI:/.test(String(r.hata)) && !labsBaglamiYok) {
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

// Hata ayıklayıcı oturumu boyunca sayfa kendini odakta görür (document.hasFocus() true, gerçek
// odak olayları). Ölçüldü: odaksız sayfada Input.insertText kutuya hiç düşmüyor; odak taklidi
// açıkken gizli sekmede de düşüyor. Oturum kapanınca (detach) taklit kendiliğinden biter.
async function odakTaklidi(hedef) {
  try { await chrome.debugger.sendCommand(hedef, "Emulation.setFocusEmulationEnabled", { enabled: true }); }
  catch (e) { await log.uyari("FLOW_URETIM", "odak taklidi açılamadı: " + String(e?.message || e)); }
}

async function flowRpaCoklu(tabId, cfg, promptlar, ctx, secenekler, enBoy) {
  secenekler = secenekler || {};
  const cokluReferans = Array.isArray(secenekler.referansDosyalari) ? secenekler.referansDosyalari : null;
  const ozel = Object.prototype.hasOwnProperty.call(secenekler, "referansDosya");
  const manuel = String(cfg.referansMediaId || "").trim();
  if (!ozel && manuel && !/^(-|yok|none|kapali|kapalı)$/i.test(manuel)) {
    throw new Error("flow: FLOW_ENGEL: Flow RPA manuel media ID seçemiyor; referans dosyasını projede kullan veya ayardan ID'yi kaldır");
  }
  const varsayilanDosya = ozel ? String(secenekler.referansDosya || "").trim()
    : manuel ? "" : REFERANS_DOSYA_ADI;
  const istekDosyalari = promptlar.map((_, i) => cokluReferans
    ? String(cokluReferans[i] || varsayilanDosya).trim()
    : varsayilanDosya);
  // Referanslar üretimden önce yüklenir/okunur; her promptun gönderiminde kendi adı seçilir.
  const dosyaAdlari = await Promise.all([...new Set(istekDosyalari.filter(Boolean))].map(async (dosya) => {
    try {
      const ref = await kanalIstemci.referansOku(dosya, ctx && ctx.channelId);
      return [dosya, ref ? String(ref.dosya || dosya).split(/[\\/]/).pop() : ""];
    } catch (e) {
      throw new Error("flow: FLOW_ENGEL: kanal stil referansı okunamadı (" + String(e?.message || e)
        + "); yerel yardımcı sunucu açık mı? Referanssız üretim başlatılmadı");
    }
  }));
  const dosyaAdiByDosya = Object.fromEntries(dosyaAdlari);
  const referansDosyalari = istekDosyalari.map((dosya) => dosya ? (dosyaAdiByDosya[dosya] || "") : "");
  const islemId = String(secenekler.rpaIslemId || "");
  if (promptlar.length > 1 && !islemId) {
    throw new Error("flow: FLOW_ENGEL: çoklu Flow RPA için işlem kimliği eksik");
  }
  const anahtar = islemId ? flowRpaAnahtar(islemId) : null;
  const iz = artifact.hash({ projectId: cfg.projectId, promptlar, enBoy, referansDosyalari });
  let kayit = anahtar ? (await chrome.storage.local.get(anahtar))[anahtar] : null;
  if (kayit && kayit.islemId !== islemId) {
    throw new Error("flow: FLOW_ENGEL: Flow RPA işlem kimliği kayıtla uyuşmuyor");
  }
  if (kayit?.durum === "bekliyor") {
    throw new Error("flow: FLOW_BELIRSIZ: Flow arayüzü sonucu bilinmiyor; projeyi kontrol etmeden yeniden deneme"
      + (kayit.iz !== iz ? " (bu sırada prompt, biçim veya referans değişmiş)" : ""));
  }
  // Her tamamlanan görselin KENDİ promptunun izi tutulur. Grup izi değişince eskiden iş kalıcı
  // olarak FLOW_ENGEL'de kilitleniyordu (kaydı temizleyen hiçbir yol yoktu). Şimdi hâlâ aynı
  // prompta (aynı proje, biçim, referans) ait baştaki görseller korunur; gerisi yeniden üretilir.
  // İzi bilinmeyen eski kayıt doğrulanamaz: bağlanmaz, yeniden üretilir.
  const promptIzleri = promptlar.map((prompt, i) =>
    artifact.hash({ projectId: cfg.projectId, prompt, enBoy, referansDosya: referansDosyalari[i] }));
  if (kayit && kayit.iz !== iz) {
    const eskiUrller = Array.isArray(kayit.urller) ? kayit.urller : [];
    const eskiIzler = Array.isArray(kayit.izler) ? kayit.izler : [];
    let tutan = 0;
    while (tutan < eskiUrller.length && tutan < promptIzleri.length
      && eskiIzler[tutan] && eskiIzler[tutan] === promptIzleri[tutan]) tutan++;
    if (tutan < eskiUrller.length) {
      await log.uyari("FLOW_URETIM", `Flow grubu değişmiş (prompt, biçim veya referans): kayıtlı `
        + `${eskiUrller.length} görselden ${tutan} tanesi hâlâ aynı prompta ait; `
        + `${eskiUrller.length - tutan} görsel bağlanmadı, yeniden üretilecek`);
    }
    kayit = { ...kayit, urller: eskiUrller.slice(0, tutan), izler: promptIzleri.slice(0, tutan) };
  }
  const urller = Array.isArray(kayit?.urller) ? [...kayit.urller] : [];
  if (urller.length > promptlar.length) throw new Error("flow: FLOW_ENGEL: Flow RPA kayıt sayısı geçersiz");
  // adet > 1: idx'ten başlayan o kadar prompt AYNI ANDA Flow'a gönderilmiş ve sonucu bekleniyor.
  // Kurtarma bu kayda bakarak en üstteki `adet` kutucuğu sırayla bağlar (bkz. flowRpaKurtarmaAdayi).
  const kaydet = async (durum, idx, onceki = null, adet = 1) => {
    if (!anahtar) return;
    kayit = { islemId, iz, izler: promptIzleri.slice(0, urller.length), bekleyenIz: promptIzleri[idx] || null,
      projectId: cfg.projectId, durum, idx, urller: [...urller], onceki, tarih: Date.now() };
    if (durum === "bekliyor" && adet > 1) {
      Object.assign(kayit, { adet, bekleyenIzler: promptIzleri.slice(idx, idx + adet),
        bekleyenPromptlar: promptlar.slice(idx, idx + adet) });
    }
    await chrome.storage.local.set({ [anahtar]: kayit });
  };
  const sayfa = async (islem, veri) => {
    const [enj] = await chrome.scripting.executeScript({
      target: { tabId }, world: "ISOLATED", func: sayfadaFlowRpa,
      args: [islem, { projectId: cfg.projectId, ...veri }],
    });
    return enj?.result;
  };
  const sekmeyiOneAl = async () => {
    const sekme = await chrome.tabs.get(tabId);
    if (new URL(sekme.url).hostname !== "flow.google.com"
      || flowUrlCoz(sekme.url)?.projectId !== cfg.projectId) {
      throw new Error("seçili Flow projesi artık bu sekmede değil");
    }
    let etkinlestirmeHatasi = null;
    for (let deneme = 0; deneme < 20; deneme++) {
      try {
        await chrome.tabs.update(tabId, { active: true });
        etkinlestirmeHatasi = null;
        break;
      } catch (e) {
        etkinlestirmeHatasi = e;
        if (!/Tabs cannot be edited right now|user may be dragging a tab/i.test(String(e?.message || e))
          || deneme === 19) throw e;
        if (deneme === 0) await log.uyari("FLOW_URETIM", "Flow sekmesi tarayıcı tarafından geçici kilitlendi; sekme etkinleştirme yeniden denenecek");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    if (etkinlestirmeHatasi) throw etkinlestirmeHatasi;
    if (Number.isInteger(sekme.windowId)) await chrome.windows.update(sekme.windowId, { focused: true });
    if (!(await chrome.tabs.get(tabId))?.active) throw new Error("Flow sekmesi etkinleşmedi");
  };
  const taslagiTemizle = async (prompt) => {
    try { return (await sayfa("temizle", { prompt }))?.ok === true; } catch { return false; }
  };
  // Pencereyi öne almayı dener; gelmezse DURMAZ. Windows başka bir uygulama öndeyken Chrome'a
  // odak vermiyor ve eskiden iş her seferinde "görünür ve odakta değil" diye HATA'ya düşüyordu.
  // Ölçüldü (2026-09-24, canlı sayfa): yazma ve tıklama gizli sekmede de çalışıyor, yeter ki
  // sayfa kendini odakta görsün — o da hata ayıklayıcının odak taklidiyle sağlanıyor (odakTaklidi).
  const pencereyiBekle = async () => {
    const son = Date.now() + pencereBekleme.sureMs;
    let tani = "";
    for (;;) {
      await sekmeyiOneAl();
      const durum = await sayfa("pencere", {});
      if (durum?.ok && durum.hazir !== false) return;
      tani = durum?.tani || durum?.hata || "sayfa yanıt vermedi";
      if (Date.now() >= son) break;
      await new Promise((resolve) => setTimeout(resolve, pencereBekleme.aralikMs));
    }
    await log.uyari("FLOW_URETIM", "Flow penceresi öne gelmedi (" + tani + ") — odak taklidiyle devam ediliyor;"
      + " sonuç gecikirse Chrome'daki Flow penceresini öne getir");
  };
  const sekmeyiYenileVeBekle = async () => {
    await log.bilgi("FLOW_URETIM", `${sekmeAraligi(ctx)} başarılı Flow görselinden sonra sekme yenileniyor; sıradaki üretim temiz arayüzle başlayacak`);
    try {
      if (!chrome.tabs.reload) throw new Error("chrome.tabs.reload yok");
      await chrome.tabs.reload(tabId);
      await tamYuklenmeyiBekle(tabId, rpaSekmeYenileme.yuklemeEkMs);
      await sekmeyiOneAl();
      const hazir = await sayfa("saglik", {});
      if (!hazir?.ok) throw new Error(hazir?.hata || "Flow arayüzü yenileme sonrası hazır değil");
      await sekmeSayaciYaz(tabId, 0);
      if (rpaSekmeYenileme.molaMs > 0) await new Promise((resolve) => setTimeout(resolve, rpaSekmeYenileme.molaMs));
    } catch (e) {
      throw new Error("flow: FLOW_ENGEL: Flow sekmesi yenileme sonrası hazır olmadı; üretim başlamadı ("
        + String(e?.message || e) + ")");
    }
  };
  // Bir promptu Flow'a gönderir: hazırla → yaz → doğrula → tıkla. Kredi harcayan tek adım en
  // sondaki fare basışı; ondan hemen önce kayıt bekletKaydet ile "bekliyor"a geçer. Basıştan önce
  // düşen her hata FLOW_ENGEL'dir (kayıt geriAlKaydet ile geri alınır), basış denendiyse
  // FLOW_BELIRSIZ — o hatanın `tiklama` alanı tıklamadan önceki galeri kaydını taşır.
  const gonder = async (i, bekletKaydet, geriAlKaydet) => {
    const veri = { prompt: promptlar[i], referansDosya: referansDosyalari[i], enBoy, timeoutMs: URETIM_TIMEOUT };
    let hazirlik;
    try {
      await sekmeyiOneAl();
      hazirlik = await sayfa("hazirla", veri);
    } catch (e) {
      throw new Error("flow: FLOW_ENGEL: Flow proje arayüzü kontrol edilemedi; üretim başlamadı ("
        + String(e?.message || e) + ")");
    }
    if (!hazirlik?.ok) {
      throw new Error("flow: FLOW_ENGEL: " + (hazirlik?.hata || "Flow proje arayüzü hazır değil; üretim başlamadı"));
    }
    let girdiHatasi = null;
    let debuggerEklendi = false;
    const hedef = { tabId };
    try {
      await sekmeyiOneAl();
      if (!chrome.debugger?.attach || !chrome.debugger?.sendCommand) {
        throw new Error("uzantı debugger izniyle yeniden yüklenmemiş");
      }
      // Flow'un ProseMirror'u DOM'a yazılan sahte input'u kabul etmiyor.
      await chrome.debugger.attach(hedef, "1.2");
      debuggerEklendi = true;
      await odakTaklidi(hedef);
      const odak = await sayfa("odakla", {});
      if (!odak?.ok) throw new Error(odak?.hata || "Flow istem editörü odaklanmadı");
      await chrome.debugger.sendCommand(hedef, "Input.insertText", { text: promptlar[i] });
    } catch (e) {
      girdiHatasi = e;
    } finally {
      if (debuggerEklendi) {
        try { await chrome.debugger.detach(hedef); }
        catch (e) { girdiHatasi ||= new Error("Flow sekmesinden hata ayıklayıcı ayrılamadı: " + String(e?.message || e)); }
      }
    }
    if (girdiHatasi) {
      const temizlendi = await taslagiTemizle(promptlar[i]);
      throw new Error("flow: FLOW_ENGEL: Flow istemine tarayıcı girdisi yazılamadı; üretim başlamadı ("
        + String(girdiHatasi?.message || girdiHatasi) + ")"
        + (temizlendi ? "" : " · Flow taslağı kalmış olabilir"));
    }
    let dogrulama;
    try { dogrulama = await sayfa("dogrula", veri); }
    catch (e) { dogrulama = { ok: false, hata: String(e?.message || e) }; }
    if (!dogrulama?.ok) {
      const temizlendi = await taslagiTemizle(promptlar[i]);
      throw new Error("flow: FLOW_ENGEL: " + (dogrulama?.hata || "Flow istem doğrulaması yanıt vermedi")
        + (temizlendi ? "" : " · Flow taslağı kalmış olabilir"));
    }
    let tiklama = null;
    let tiklamaHatasi = null;
    let debuggerBaglandi = false;
    let kayitDenendi = false;
    let basmaDenendi = false;
    try {
      // Odak taklidi pencere denetiminden ÖNCE açılır. Tersi sırada Chrome arkadayken
      // hasFocus() hep false dönüyor ve her görselde tam bekleme süresi (10 sn) boşa gidiyordu —
      // sonra zaten taklitle devam ediliyordu.
      await chrome.debugger.attach(hedef, "1.2");
      debuggerBaglandi = true;
      await odakTaklidi(hedef);
      await pencereyiBekle();
      tiklama = await sayfa("tiklaHazirla", veri);
      if (!tiklama?.ok) throw new Error(tiklama?.hata || "Flow üretim düğmesi hazır değil");
      if (!Number.isFinite(tiklama.x) || !Number.isFinite(tiklama.y)
        || !Array.isArray(tiklama.oncekiIds) || !Array.isArray(tiklama.oncekiKareler)) {
        throw new Error("Flow üretim konumu veya galeri kaydı geçersiz");
      }
      if (!(await chrome.tabs.get(tabId))?.active) throw new Error("Flow sekmesi tıklamadan önce etkin değil");
      kayitDenendi = true;
      await bekletKaydet(tiklama);
      if (!(await chrome.tabs.get(tabId))?.active) throw new Error("Flow sekmesi üretim anında etkin değil");
      // Flow'un kabul ettiği gerçek işaretçi dizisini, doğrulanan aynı noktaya gönder.
      const konum = { x: tiklama.x, y: tiklama.y };
      await chrome.debugger.sendCommand(hedef, "Input.dispatchMouseEvent", { ...konum, type: "mouseMoved" });
      basmaDenendi = true;
      const fare = { ...konum, button: "left", clickCount: 1 };
      await chrome.debugger.sendCommand(hedef, "Input.dispatchMouseEvent", { ...fare, type: "mousePressed" });
      await chrome.debugger.sendCommand(hedef, "Input.dispatchMouseEvent", { ...fare, type: "mouseReleased" });
    } catch (e) {
      tiklamaHatasi = e;
    } finally {
      if (debuggerBaglandi) {
        try { await chrome.debugger.detach(hedef); }
        catch (e) { tiklamaHatasi ||= new Error("Flow sekmesinden hata ayıklayıcı ayrılamadı: " + String(e?.message || e)); }
      }
    }
    if (tiklamaHatasi) {
      if (basmaDenendi) {
        const hata = new Error("flow: FLOW_BELIRSIZ: Flow üretim tıklaması doğrulanamadı; projeyi kontrol et ("
          + String(tiklamaHatasi?.message || tiklamaHatasi) + ")");
        hata.tiklama = tiklama;
        throw hata;
      }
      const temizlendi = await taslagiTemizle(promptlar[i]);
      let kayitTemizlendi = true;
      if (kayitDenendi) {
        try { await geriAlKaydet(); } catch { kayitTemizlendi = false; }
      }
      throw new Error("flow: FLOW_ENGEL: Flow üretim tıklaması hazırlanamadı; üretim başlamadı ("
        + String(tiklamaHatasi?.message || tiklamaHatasi) + ")"
        + (temizlendi ? "" : " · Flow taslağı kalmış olabilir")
        + (kayitTemizlendi ? "" : " · Flow işlem kaydı belirsiz"));
    }
    return tiklama;
  };
  // Tek gönderimin sonucunu bekler: tıklamadan önceki galeriye göre TEK yeni kutucuk.
  const tekSonuc = async (i, tiklama, kaydiYaz = true) => {
    const veri = { prompt: promptlar[i], referansDosya: referansDosyalari[i], enBoy, timeoutMs: URETIM_TIMEOUT };
    let r;
    try {
      const sonucSonu = Date.now() + URETIM_TIMEOUT;
      do {
        const kalanMs = sonucSonu - Date.now();
        if (kalanMs <= 0) break;
        r = await sayfa("sonuc", { ...veri, timeoutMs: Math.min(15000, kalanMs), araYoklama: true,
          oncekiIds: tiklama.oncekiIds, oncekiKareler: tiklama.oncekiKareler });
      } while (r?.bekliyor && Date.now() < sonucSonu);
    } catch (e) {
      throw new Error("flow: FLOW_BELIRSIZ: Flow RPA sırasında sekme bağlantısı kesildi; projeyi kontrol et (" + String(e?.message || e) + ")");
    }
    if (!r) throw new Error("flow: FLOW_BELIRSIZ: Flow RPA sonucu boş; projeyi kontrol et");
    if (r.bekliyor) throw new Error("flow: FLOW_BELIRSIZ: Flow görseli zamanında doğrulanamadı; "
      + (r.tani || "sayfa yanıtı yok") + "; projeyi kontrol etmeden yeniden deneme");
    if (!r.ok && /^FLOW_ENGEL:/.test(r.hata || "")) {
      try { await kaydet("hazir", i); } catch {}
      throw new Error("flow: " + String(r.hata));
    }
    if (!r.ok && /^FLOW_RED:/.test(r.hata || "")) {
      // Flow promptu reddetti: görsel YOK, sonuç kesin. Bekleyen kayıt kapatılır ki operatör
      // promptu değiştirince kurtarma ekranına uğramadan yeniden denensin. Aynı prompt aynı
      // cevabı alır; o yüzden otomatik tekrar yok, hangi promptun reddedildiği söylenir.
      try { await kaydet("hazir", i); } catch {}
      throw redHata(promptlar[i], String(r.hata).replace(/^FLOW_RED:\s*/, ""), i);
    }
    if (!r.ok) {
      throw new Error("flow: FLOW_BELIRSIZ: "
        + String(r.hata || "Flow arayüzü sonucu doğrulanamadı").replace(/^FLOW_BELIRSIZ:\s*/, ""));
    }
    if (!/^https:\/\//.test(r.kalem?.url || "")) {
      throw new Error("flow: FLOW_BELIRSIZ: Flow RPA görsel URL'si geçersiz; projeyi kontrol et");
    }
    // Kimlik adresle saklanır: adres bir gün çalışmazsa görsel projeden yeniden bulunur.
    const url = flowMedyaUrl(r.kalem.url, r.mediaId);
    if (kaydiYaz) {
      urller.push(url);
      try {
        await kaydet("hazir", i + 1);
      } catch (e) {
        throw new Error("flow: FLOW_BELIRSIZ: Flow görseli üretildi ancak işlem kaydı yazılamadı; projeyi kontrol etmeden yeniden deneme (" + String(e?.message || e) + ")");
      }
    }
    return url;
  };
  const tekTekUret = async (i, kaydiYaz = true) => {
    let olağandisiSayisi = 0;
    for (;;) {
      try {
        const tiklama = await gonder(i,
          (t) => kaydet("bekliyor", i, galeri(t)),
          () => kaydet("hazir", i));
        return await tekSonuc(i, tiklama, kaydiYaz);
      } catch (e) {
        const hata = String(e?.message || e);
        if (!/UNUSUAL_ACTIVITY|ola[ğg]an d[ıi]ş[ıi]\s+etkinlik|unusual activit/i.test(hata)) throw e;
        olağandisiSayisi++;
        const ret = await olagandisiSay(ctx);
        if (olağandisiSayisi === 1) {
          await log.uyari("FLOW_URETIM", `Flow olağandışı etkinlik reddi verdi${retNotu(ret)}; ${i + 1}. görsel için 30 saniye beklenip yeniden denenecek`);
          await new Promise((resolve) => setTimeout(resolve, 30_000));
        } else if (olağandisiSayisi === 2) {
          if (sekmeAraligi(ctx) > 0) {
            await log.uyari("FLOW_URETIM", `Flow ${i + 1}. görseli yeniden reddetti; sayfa yenilenip bir kez daha denenecek`);
            await sekmeyiYenileVeBekle();
          } else {
            await log.uyari("FLOW_URETIM", `Flow ${i + 1}. görseli yeniden reddetti; sekme yenileme kapalı, 90 saniye beklenip bir kez daha denenecek`);
            await new Promise((resolve) => setTimeout(resolve, 90_000));
          }
        } else {
          throw e;
        }
      }
    }
  };
  const galeri = (t) => ({ ids: t.oncekiIds, kareler: t.oncekiKareler });
  // EŞZAMANLI GÖNDERİM. Üç prompt gönderilir; Flow'da hazır olan her sonuç ayrı yakalanır.
  // Eşleştirme sıra kaymasına dayanır: her tıklamadan sonra Flow'un TEK yeni kutucuk açtığı
  // doğrulanır (gonderimBekle), yani en üstteki `adet` kutucuk ters gönderim sırasındadır.
  // Kutucuk açıklaması bir promptu gösteriyorsa sıra onunla da denetlenir (flowKareleriEslestir).
  // Beklenmeyen her durumda eski güvenli yola dönülür: kutucuğu doğrulanamayan gönderim
  // tekSonuc ile tek başına beklenir, basışı belirsiz olan FLOW_BELIRSIZ olur.
  const paralelUret = async (bas, son) => {
    const gonderilen = [];
    let belirsiz = null;
    let durdurma = null;
    for (let i = bas; i < son; i++) {
      const ilk = gonderilen[0]?.tiklama;
      const adet = gonderilen.length + 1;
      let tiklama;
      try {
        tiklama = await gonder(i,
          (t) => kaydet("bekliyor", bas, galeri(ilk || t), adet),
          () => gonderilen.length ? kaydet("bekliyor", bas, galeri(ilk), gonderilen.length) : kaydet("hazir", bas));
      } catch (e) {
        // İlk gönderimdeki her hata eskisi gibi doğrudan iletilir: havada başka istek yok.
        if (!gonderilen.length) throw e;
        const msg = String(e?.message || e);
        if (/FLOW_BELIRSIZ/.test(msg)) belirsiz = { i, tiklama: e.tiklama, hata: e };
        else durdurma = msg;
        break;
      }
      let gorundu;
      try {
        gorundu = await sayfa("gonderimBekle", { oncekiKareler: tiklama.oncekiKareler, timeoutMs: rpaGonderimTimeout });
      } catch (e) {
        gorundu = { ok: false, hata: "Flow sekmesine erişilemedi: " + String(e?.message || e) };
      }
      if (!gorundu?.ok) {
        // Tıklama gitti ama kutucuk görülmedi: bu istek eşleştirmeye katılmaz. Kesin hata yoksa
        // eski tek-sonuç beklemesine bırakılır (o, yerinde değişen kutucuğu da tanıyor).
        belirsiz = { i, tiklama, hata: gorundu?.bekliyor ? null : new Error("flow: FLOW_BELIRSIZ: "
          + String(gorundu?.hata || "Flow gönderim doğrulaması yanıt vermedi").replace(/^FLOW_BELIRSIZ:\s*/, "")) };
        break;
      }
      gonderilen.push({ i, tiklama });
      // Sonraki prompt boş kutuya yazılmalı; bu da kredi harcamaz, başarısızsa gönderim durur.
      if (!(await taslagiTemizle(promptlar[i]))) {
        durdurma = "Flow istem kutusu gönderimden sonra temizlenemedi";
        break;
      }
    }
    if (!gonderilen.length) {
      if (belirsiz.hata) throw belirsiz.hata;
      return tekSonuc(belirsiz.i, belirsiz.tiklama);
    }

    const ilk = gonderilen[0].tiklama;
    const adet = gonderilen.length;
    const alinan = new Map();
    const tamamlanan = new Set();
    const reddedilenler = [];
    const sonucSonu = Date.now() + URETIM_TIMEOUT;
    while (tamamlanan.size < adet && Date.now() < sonucSonu) {
      let r;
      try {
        r = await sayfa("sonucCoklu", { adet, ekBelirsiz: !!belirsiz, kismi: true,
          oncekiIds: ilk.oncekiIds, oncekiKareler: ilk.oncekiKareler,
          timeoutMs: Math.min(15000, sonucSonu - Date.now()), araYoklama: true });
      } catch (e) {
        throw new Error("flow: FLOW_BELIRSIZ: Flow RPA sırasında sekme bağlantısı kesildi; projeyi kontrol et (" + String(e?.message || e) + ")");
      }
      if (!r) throw new Error("flow: FLOW_BELIRSIZ: Flow RPA sonucu boş; projeyi kontrol et");
      if (r.bekliyor) continue;
      const oncekiTamam = tamamlanan.size;
      if (!r.ok) throw new Error("flow: FLOW_BELIRSIZ: "
        + String(r.hata || "Flow arayüzü sonucu doğrulanamadı").replace(/^FLOW_(BELIRSIZ|ENGEL):\s*/, ""));
      let sirali;
      try { sirali = flowKareleriEslestir(gonderilen.map((g) => promptlar[g.i]), r.kareler); }
      catch (e) { throw new Error("flow: " + String(e?.message || e)); }
      for (let j = 0; j < sirali.length; j++) {
        const kare = sirali[j], g = gonderilen[j];
        if (tamamlanan.has(g.i)) continue;
        if (kare.failed) {
          reddedilenler.push({ i: g.i, why: kare.why || "" });
          tamamlanan.add(g.i);
        } else if (kare.url && kare.key) {
          alinan.set(g.i, flowMedyaUrl(kare.url, kare.key));
          tamamlanan.add(g.i);
          await log.bilgi("FLOW_URETIM", `${g.i + 1}. görsel Flow'dan alındı; gruptaki diğer görseller beklenmiyor`);
        }
      }
      // Kısmi sonuç ilk görsel gelir gelmez döner; yeni tamamlanan yoksa beklemeden tekrar sormak
      // sayfayı executeScript fırtınasına boğuyordu (kalan görseller bitene kadar ms'de bir).
      if (tamamlanan.size === oncekiTamam && tamamlanan.size < adet) await new Promise((r) => setTimeout(r, 800));
    }
    if (tamamlanan.size < adet) {
      throw new Error(`flow: FLOW_BELIRSIZ: aynı anda gönderilen ${adet} Flow görselinden ${tamamlanan.size} sonucu doğrulanabildi; projeyi kontrol etmeden yeniden deneme`);
    }
    // Kayıt tutarlılığı: tekTekUret → gonder "bekliyor" kaydını idx=red.i ile yazar; urller grubun
    // başarılarını içermiyorsa idx ≠ urller.length olur ve kurtarma yolları (bekleyen kayıt, boş
    // sonuç onayı) FLOW_ENGEL ile reddeder, iş HATA'da kilitlenir, grubun görselleri de kaybolur.
    // Bu yüzden ret yeniden denenmeden ÖNCE ondan önceki başarılı önek kayda geçer.
    const olagandisi = (w) => /UNUSUAL_ACTIVITY|ola[ğg]an d[ıi]ş[ıi]\s+etkinlik|unusual activit/i.test(w || "");
    const kaydaGecen = new Set();
    const onekiKaydet = async (sinir) => {
      for (const g of gonderilen) if (g.i < sinir && alinan.has(g.i) && !kaydaGecen.has(g.i)) { urller.push(alinan.get(g.i)); kaydaGecen.add(g.i); }
      await kaydet("hazir", urller.length);
    };
    for (const red of reddedilenler) {
      if (!olagandisi(red.why)) continue;
      const ret = await olagandisiSay(ctx);
      await log.uyari("FLOW_URETIM", `Flow ${red.i + 1}. görseli grupta olağandışı etkinlik diye reddetti${retNotu(ret)}; tek başına yeniden denenecek`);
      await onekiKaydet(red.i);
      if (red.i !== urller.length) {
        throw new Error("flow: FLOW_BELIRSIZ: gruptaki ret (" + (red.i + 1) + ". görsel) kayıt sırasına oturmadı; projeyi kontrol et");
      }
      alinan.set(red.i, await tekTekUret(red.i, false));
    }
    const red = reddedilenler.find((x) => !olagandisi(x.why));
    if (red) {
      await onekiKaydet(red.i);
      throw redHata(promptlar[red.i], "Flow bu görseli üretmedi" + (red.why ? " (" + red.why + ")" : ""), red.i);
    }
    for (const g of gonderilen) {
      if (kaydaGecen.has(g.i)) continue;
      if (alinan.has(g.i)) urller.push(alinan.get(g.i));
      else if (!(belirsiz && g.i === belirsiz.i)) {
        throw new Error("flow: FLOW_BELIRSIZ: Flow sonucu URL olarak doğrulanamadı; projeyi kontrol et");
      }
    }
    try {
      // Belirsiz gönderim kendi tıklama öncesi galerisiyle TEK bekleyen olarak kalır; kurtarma onu
      // tek kaymayla tanır. Reddedilen prompt varsa sıra orada kesilir, bekleyen açılmaz.
      if (belirsiz) await kaydet("bekliyor", urller.length, belirsiz.tiklama ? galeri(belirsiz.tiklama) : null);
      else await kaydet("hazir", urller.length);
    } catch (e) {
      throw new Error("flow: FLOW_BELIRSIZ: Flow görselleri üretildi ancak işlem kaydı yazılamadı; projeyi kontrol etmeden yeniden deneme (" + String(e?.message || e) + ")");
    }
    if (belirsiz) {
      if (belirsiz.hata || !belirsiz.tiklama) throw belirsiz.hata;
      return tekSonuc(belirsiz.i, belirsiz.tiklama);
    }
    if (durdurma) {
      await log.uyari("FLOW_URETIM", `eşzamanlı Flow gönderimi ${adet}. görselden sonra durdu (${durdurma}); kalan promptlar sırayla denenecek`);
    }
  };
  while (urller.length < promptlar.length) {
    // Yenileme ÜRETİMDEN ÖNCE, sayaç çağrılar arasında kalıcı: media-step her çağrıda en
    // fazla 3 prompt veriyor, çağrı içi sayaç 9'a hiç ulaşmıyordu ve yenileme hiç olmuyordu.
    const aralik = sekmeAraligi(ctx);
    if (aralik > 0 && (await sekmeSayaciOku(tabId)) >= aralik) await sekmeyiYenileVeBekle();
    const bas = urller.length;
    const son = Math.min(promptlar.length, bas + Math.max(1, rpaEszamanli));
    if (son - bas > 1) {
      await paralelUret(bas, son);
    } else {
      await tekTekUret(bas);
    }
    const uretilen = urller.length - bas;
    if (uretilen > 0) await sekmeSayaciYaz(tabId, (await sekmeSayaciOku(tabId)) + uretilen);
  }
  await log.bilgi("FLOW_URETIM", `Flow arayüzü: ${urller.length} görsel · Nano Banana 2 · ${enBoy === "dikey" ? "9:16" : "16:9"}`);
  return urller;
}

const flowRpaAnahtar = (islemId) => "flowRpa:" + artifact.hash(islemId);

// İşlem kaydına geçmiş (kredisi harcanmış, URL'si doğrulanmış) görseller. Grup bir kareden
// reddedilince ondan önceki kareler kayıtta kalır; yeniden üretim onları çöpe atmadan uygular.
export async function flowRpaKayitliUrller(islemId) {
  const anahtar = flowRpaAnahtar(islemId);
  const kayit = (await chrome.storage.local.get(anahtar))[anahtar];
  if (!kayit || kayit.islemId !== islemId || !Array.isArray(kayit.urller)) return [];
  return kayit.urller.filter((u) => /^https:\/\//.test(String(u || "")));
}

async function flowRpaBekleyenKayit(islemId) {
  const anahtar = flowRpaAnahtar(islemId);
  const kayit = (await chrome.storage.local.get(anahtar))[anahtar];
  if (!kayit || kayit.durum !== "bekliyor" || kayit.islemId !== islemId
    || !Array.isArray(kayit.urller) || kayit.idx !== kayit.urller.length) {
    throw new Error("flow: FLOW_ENGEL: kurtarılacak bekleyen Flow işlemi bulunamadı");
  }
  return { anahtar, kayit };
}

// Yalnızca Flow'un en üstteki bitmiş görsel(ler)ini okur; üretim düğmesine dokunmaz. Kayıt
// aynı anda gönderilmiş `adet` prompt bekliyorsa en üstteki `adet` kutucuk birlikte okunur.
export async function flowRpaKurtarmaAdayi(islemId) {
  const anahtar = flowRpaAnahtar(islemId);
  const mevcut = (await chrome.storage.local.get(anahtar))[anahtar];
  const cfg = await secim();
  if (!cfg.projectId || !cfg.projectUrl || new URL(cfg.projectUrl).hostname !== "flow.google.com") {
    throw new Error("flow: FLOW_ENGEL: kurtarma için kayıtlı Flow projesi geçersiz");
  }
  if (mevcut?.projectId && mevcut.projectId !== cfg.projectId) {
    throw new Error("flow: FLOW_ENGEL: Flow projesi bekleyen işlemden sonra değişti; görsel bağlanmadı");
  }
  if (mevcut?.islemId === islemId && mevcut.durum === "hazir" && mevcut.kurtarilanMediaId
    && mevcut.idx === mevcut.urller?.length) {
    return { mediaId: mevcut.kurtarilanMediaId, url: mevcut.urller.at(-1),
      caption: mevcut.kurtarilanCaption || "", projectId: cfg.projectId, adet: mevcut.kurtarilanAdet || 1 };
  }
  const { kayit } = await flowRpaBekleyenKayit(islemId);
  const adet = Math.max(1, Number(kayit.adet) || 1);
  const tabId = await flowTabHazirla(cfg.projectUrl, cfg.projectId);
  const [enj] = await chrome.scripting.executeScript({
    target: { tabId }, world: "ISOLATED", func: sayfadaFlowRpa,
    args: ["kurtarAday", { projectId: cfg.projectId, adet }],
  });
  const sonuc = enj?.result;
  if (!sonuc?.ok || !sonuc.kalem?.key || !sonuc.kalem?.url) {
    throw new Error("flow: FLOW_ENGEL: " + (sonuc?.hata || "Flow projesinde kurtarılabilir görsel bulunamadı"));
  }
  const ust = adet > 1 ? (Array.isArray(sonuc.ustKareler) ? sonuc.ustKareler : []) : [sonuc.kalem];
  if (ust.length !== adet || ust.some((kare) => !kare?.key || !kare.url || kare.failed)
    || new Set(ust.map((kare) => kare.key)).size !== adet) {
    throw new Error(`flow: FLOW_ENGEL: Flow projesinin en üstünde bu işe ait ${adet} bitmiş görsel yok; hiçbiri bağlanmadı`);
  }
  if (ust.some((kare) => kayit.onceki?.ids?.includes(kare.key))) {
    throw new Error("flow: FLOW_ENGEL: en üstteki görsel üretimden önce de vardı; bu işe bağlanmadı");
  }
  if (Array.isArray(kayit.onceki?.kareler)) {
    const onceki = kayit.onceki.kareler;
    const simdiki = sonuc.kareAnahtarlari;
    // Flow ızgarası sanal: DOM'da yalnız ilk kutucuklar var, yeni kutucuk girince sondaki
    // düşer ve sayı AYNI kalır. `adet` yeni görsel = önceki anahtarların tam `adet` sıra kayması.
    const liste = Array.isArray(simdiki) ? simdiki : [];
    // Uzunluk sınırı yok: pencere büyürse sanal ızgara daha çok kutucuk çizer. Fazladan yeni
    // kutucuk zaten sıra hizasını bozar; en üsttekiler eski mi sorusu yukarıda soruldu.
    const kaydi = Array.isArray(simdiki)
      && onceki.every((kare, index) => !kare.key || index + adet >= liste.length || kare.key === liste[index + adet]);
    const ortusen = onceki.some((kare, index) => kare.key && index + adet < liste.length);
    const anahtarsizBaslangic = !onceki.some((kare) => kare.key) && liste.length === onceki.length + adet;
    if (!kaydi || !(ortusen || anahtarsizBaslangic)) {
      throw new Error(adet > 1
        ? `flow: FLOW_ENGEL: Flow ızgarası beklenen ${adet} yeni görselle eşleşmiyor`
        : "flow: FLOW_ENGEL: Flow ızgarası beklenen tek yeni görselle eşleşmiyor");
    }
  }
  let sirali = ust;
  if (adet > 1) {
    const promptlar = Array.isArray(kayit.bekleyenPromptlar) && kayit.bekleyenPromptlar.length === adet
      ? kayit.bekleyenPromptlar : Array(adet).fill("");
    try { sirali = flowKareleriEslestir(promptlar, ust); }
    catch (e) { throw new Error("flow: FLOW_ENGEL: " + String(e?.message || e).replace(/^FLOW_BELIRSIZ:\s*/, "")); }
  }
  return { mediaId: sonuc.kalem.key, url: sonuc.kalem.url, projectId: cfg.projectId, adet,
    caption: adet > 1 ? sirali.map((kare) => kare.caption).filter(Boolean).join(" | ") : sonuc.kalem.caption,
    kalemler: sirali.map((kare) => ({ key: kare.key, url: kare.url })) };
}

export async function flowRpaUretileniBagla(islemId, mediaId) {
  const anahtar = flowRpaAnahtar(islemId);
  const mevcut = (await chrome.storage.local.get(anahtar))[anahtar];
  if (mevcut?.islemId === islemId && mevcut.durum === "hazir" && mevcut.kurtarilanMediaId === mediaId
    && mevcut.idx === mevcut.urller?.length) return { mediaId, url: mevcut.urller.at(-1) };
  const { kayit } = await flowRpaBekleyenKayit(islemId);
  const aday = await flowRpaKurtarmaAdayi(islemId);
  if (!mediaId || aday.mediaId !== mediaId) {
    throw new Error("flow: FLOW_ENGEL: Flow'un en üstteki görseli değişti; hiçbir görsel bağlanmadı");
  }
  const taze = (await chrome.storage.local.get(anahtar))[anahtar];
  if (taze?.durum !== "bekliyor" || taze?.tarih !== kayit.tarih) {
    throw new Error("flow: FLOW_ENGEL: Flow işlem kaydı değişti; hiçbir görsel bağlanmadı");
  }
  const adet = Math.max(1, Number(taze.adet) || 1);
  const kalemler = Array.isArray(aday.kalemler) ? aday.kalemler : [{ key: mediaId, url: aday.url }];
  if (kalemler.length !== adet) throw new Error("flow: FLOW_ENGEL: Flow işlem kaydı değişti; hiçbir görsel bağlanmadı");
  const bekleyenIzler = adet > 1 ? taze.bekleyenIzler : taze.bekleyenIz ? [taze.bekleyenIz] : null;
  const izler = Array.isArray(taze.izler) && taze.izler.length === taze.urller.length
    && Array.isArray(bekleyenIzler) && bekleyenIzler.length === adet ? [...taze.izler, ...bekleyenIzler] : undefined;
  const { adet: _a, bekleyenIzler: _b, bekleyenPromptlar: _c, ...kalan } = taze;
  await chrome.storage.local.set({ [anahtar]: { ...kalan, durum: "hazir", idx: taze.idx + adet, izler,
    urller: [...taze.urller, ...kalemler.map((kalem) => flowMedyaUrl(kalem.url, kalem.key))], onceki: null,
    kurtarilanMediaId: mediaId, kurtarilanCaption: aday.caption, kurtarilanAdet: adet, tarih: Date.now() } });
  return aday;
}

// Operatör Flow'da bu denemeye ait görsel OLMADIĞINI doğrularsa yalnız bekleyen
// prompt(lar)ı yeniden aç; aynı grupta tamamlanmış URL'leri koru.
export async function flowRpaBosSonucuOnayla(islemId) {
  const anahtar = flowRpaAnahtar(islemId);
  const kayit = (await chrome.storage.local.get(anahtar))[anahtar];
  if (!kayit || kayit.durum !== "bekliyor") return false;
  if (kayit.islemId !== islemId || !Array.isArray(kayit.urller)
    || kayit.idx !== kayit.urller.length) {
    throw new Error("flow: FLOW_ENGEL: bekleyen Flow kaydı tutarsız; otomatik kurtarma yapılamadı");
  }
  const { adet: _a, bekleyenIzler: _b, bekleyenPromptlar: _c, ...kalan } = kayit;
  await chrome.storage.local.set({ [anahtar]: { ...kalan, durum: "hazir", onceki: null, tarih: Date.now() } });
  return true;
}

// Izgaranın kendi isteği `=s1600-rw` (hızlı çizilsin diye webp); `=s0-l100` saklanan görselin
// tamamı, en yüksek kalitede JPEG. Ölçüldü (2026-09-24, canlı sayfa): 236 KB webp'e karşı
// 622 KB jpeg, aynı görsel. İmzalı flow-content.google adreslerine dokunulmaz.
export function flowTamBoyutUrl(url) {
  const metin = String(url || "").split("#")[0];
  return /^https:\/\/flow\.google\.com\/asb\//.test(metin) ? metin.replace(/=[^=/]*$/, "=s0-l100") : metin;
}

// Görselin Flow'daki kimliği adresin parçasında (#flowMedia=) taşınır: adres bir gün
// çalışmazsa (imzalı adresin süresi doldu → 403) görsel kimliğiyle projeden yeniden bulunur.
// Parça sunucuya gitmez; kaydedilen her yerde (flow_bekleyen, video_urller) adresle yaşar.
const FLOW_MEDYA_PARCASI = "flowMedia=";
export function flowMedyaUrl(url, mediaId) {
  const adres = String(url || "").split("#")[0];
  return mediaId ? adres + "#" + FLOW_MEDYA_PARCASI + encodeURIComponent(mediaId) : adres;
}
export function flowMedyaKimligi(url) {
  const [adres, parca = ""] = String(url || "").split("#");
  if (parca.startsWith(FLOW_MEDYA_PARCASI)) {
    try { return decodeURIComponent(parca.slice(FLOW_MEDYA_PARCASI.length)); } catch { return ""; }
  }
  // Eski kayıtlar: imzalı adres ".../image/<kimlik>?Expires=..." biçiminde.
  try {
    const u = new URL(adres);
    if (u.hostname === "flow-content.google") return u.pathname.split("/").filter(Boolean).at(-1) || "";
  } catch {}
  return "";
}

async function flowIndirmeSekmesi() {
  const acik = (await chrome.tabs.query({ url: FLOW_SEKME_DESENLERI }))
    .filter((t) => { try { return new URL(t.url).hostname === "flow.google.com"; } catch { return false; } });
  const tabId = (acik.find((t) => t.status === "complete") || acik[0])?.id;
  if (Number.isInteger(tabId)) return tabId;
  const cfg = await secim();
  return flowTabHazirla(cfg.projectUrl, cfg.projectId);
}

// Tek adresten görsel: önce Flow sayfasının İÇİNDEN (asb adresi yalnız aynı kaynağa servis
// ediliyor — ölçüldü: başka siteden istenince reddediyor), sonra arka plandan. Görsel
// olmayan cevap asla görsel sayılmaz.
async function flowAdrestenIndir(url, tabIdAl) {
  const tamBoyut = flowTamBoyutUrl(url);
  const izgaraAdresi = String(url || "").split("#")[0];
  const al = async (adres) => {
    try {
      const tabId = await tabIdAl();
      const [enj] = await chrome.scripting.executeScript({
        target: { tabId }, world: "ISOLATED", func: sayfadaFlowGorselAl, args: [adres],
      });
      return enj?.result || { ok: false, hata: "Flow sekmesi yanıt vermedi" };
    } catch (e) {
      return { ok: false, hata: "Flow sekmesine erişilemedi: " + String(e?.message || e) };
    }
  };
  let r = await al(tamBoyut);
  // Izgaranın önizleme adresine yalnız tam boyut KESİN reddedilince inilir; geçici hata
  // (ağ, 429, 5xx) önizlemeyi kalıcı kare yapmasın — blobIndir tam boyutu yeniden dener.
  if (!r.ok && tamBoyut !== izgaraAdresi && /^(HTTP (400|403|404|410)\b|görsel değil)/.test(r.hata || "")) {
    await log.uyari("FLOW_URETIM", "tam boyut görsel alınamadı (" + r.hata + ") — ızgaranın önizlemesi kullanılıyor");
    r = await al(izgaraAdresi);
  }
  if (!r.ok) {
    try {
      const cevap = await fetch(tamBoyut);
      const blob = cevap.ok ? await cevap.blob() : null;
      if (blob && blob.size && String(blob.type || "").startsWith("image/")) return blob;
      r = { ok: false, hata: r.hata + " · arka plan: " + (blob ? "görsel değil: " + (blob.type || "türsüz") : "HTTP " + cevap.status) };
    } catch (e) {
      r = { ok: false, hata: r.hata + " · arka plan: " + String(e?.message || e) };
    }
  }
  if (!r.ok || !r.veri) throw new Error(r.hata || "boş cevap");
  const ikili = atob(r.veri);
  const baytlar = new Uint8Array(ikili.length);
  for (let i = 0; i < ikili.length; i++) baytlar[i] = ikili.charCodeAt(i);
  return new Blob([baytlar], { type: r.tip });
}

// Flow görselini indirir. Kayıtlı adres çalışmazsa görsel kimliğiyle Flow projesinden güncel
// adresi bulunup oradan indirilir — süresi dolmuş adres işi kalıcı olarak kilitlemesin.
export async function flowGorselIndir(url) {
  let tabId = null;
  const tabIdAl = async () => (tabId ??= await flowIndirmeSekmesi());
  const hatalar = [];
  const adres = String(url || "").split("#")[0];
  let imzali = false;
  try { imzali = new URL(adres).hostname === "flow-content.google"; } catch {}
  if (imzali) {
    // İmzalı adres Flow sayfasına göre başka kaynak: eskisi gibi doğrudan istenir. Süresi
    // dolduysa (403) aşağıda görsel kimliğiyle projeden yeniden bulunur.
    try {
      const cevap = await fetch(adres);
      const blob = cevap.ok ? await cevap.blob() : null;
      if (blob && blob.size && String(blob.type || "").startsWith("image/")) return blob;
      hatalar.push(blob ? "görsel değil: " + (blob.type || "türsüz") : "HTTP " + cevap.status);
    } catch (e) {
      hatalar.push(String(e?.message || e));
    }
  } else {
    try { return await flowAdrestenIndir(url, tabIdAl); }
    catch (e) { hatalar.push(String(e?.message || e)); }
  }
  const mediaId = flowMedyaKimligi(url);
  if (mediaId) {
    try {
      // Tarama ancak sekme öndeyken yürür. Ölçüldü (2026-09-24): arka planda kalan sekmede
      // zamanlayıcılar kısılıyor, sanal ızgara kaydırılınca yeni kutucuk çizmiyor.
      const tabId = await tabIdAl();
      try {
        const sekme = await chrome.tabs.update(tabId, { active: true });
        if (Number.isInteger(sekme?.windowId)) await chrome.windows.update(sekme.windowId, { focused: true });
      } catch {}
      const [enj] = await chrome.scripting.executeScript({
        target: { tabId }, world: "ISOLATED", func: sayfadaFlowMedyaAdresi, args: [mediaId],
      });
      const bulunan = enj?.result;
      if (!bulunan?.ok || !bulunan.src) throw new Error(bulunan?.hata || "Flow sekmesi yanıt vermedi");
      const blob = await flowAdrestenIndir(bulunan.src, tabIdAl);
      await log.bilgi("FLOW_URETIM", "kayıtlı adres çalışmadı; görsel Flow projesinden kimliğiyle yeniden alındı");
      return blob;
    } catch (e) {
      hatalar.push("kimlikle yeniden bulma: " + String(e?.message || e));
    }
  }
  throw new Error("flow görseli indirilemedi: " + hatalar.join(" · "));
}

// Referans media ID'lerini çöz. Öncelik: (1) manuel girilen ID(ler), (2) aktif kanalın
// stil referansını seçili projeye yükle + cache'le. Otomatik kapatmak için ayarlarda
// flow.referansMediaId'ye "-" ya da "yok" yaz.
//
// SIRA ÖNEMLİ — ÖNCE DOSYA, SONRA CACHE. Eskiden cache dosyaya bakılmadan dönüyordu ve
// bu, kanal değiştirirken sessiz bir tuzaktı: referans silinse ya da yenisiyle
// değiştirilse bile, o projeye bir kez yükleme yapılmışsa Flow ESKİ referansı kullanmaya
// devam ediyordu. Promptlar yeni kanalı anlatırken görseller eski kanalın estetiğinde
// çıkıyor ve hiçbir yerde hata görünmüyordu.
//
// Cache artık dosyanın kimliğiyle (iz) etiketli: dosya değişince iz değişir, cache düşer
// ve yenisi yüklenir. Yükleme üretim isteği ATMAZ — kredi harcamadığı için fazladan bir
// yükleme, yanlış referansla üretim yapmaktan her zaman ucuzdur.
async function referanslariHazirla(tabId, cfg, bearer, hesap, ctx = null, rpcMi = false, secenekler = {}) {
  const ozelReferans = !!secenekler && Object.prototype.hasOwnProperty.call(secenekler, "referansDosya");
  // Elle girilen media ID video karelerinin ayarı; özel referanslı çağrıyı (kapak) etkilemez.
  if (!ozelReferans) {
    const manuel = String(cfg.referansMediaId || "").trim();
    if (/^(-|yok|none|kapali|kapalı)$/i.test(manuel)) return []; // otomatik referans kapalı
    if (manuel) return manuel.split(/[\s,]+/).filter(Boolean); // elle verilen ID(ler) aynen kullanılır
  }
  const dosya = ozelReferans ? String(secenekler.referansDosya || "").trim() : REFERANS_DOSYA_ADI;
  if (!dosya) return [];

  const ref = await kanalReferansOku(ctx, dosya);
  // Kanal görseli YOKSA referanssız üretilir — ve cache'e de BAKILMAZ. Dosyayı silmek,
  // "artık bu referansı kullanma" demenin en doğrudan yolu; cache onu geri getirmemeli.
  if (!ref) return [];
  const b64 = ref.base64;
  const iz = artifact.hash(b64);

  const projectId = cfg.projectId;
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  // Önbellek anahtarı dosyaya göre: tek anahtar olsaydı kapak ve kare referansı birbirini ezip
  // her çağrıda yeniden yüklenirdi. Varsayılan dosya eski anahtarı (projectId) korur.
  const cacheAnahtari = dosya === REFERANS_DOSYA_ADI ? projectId : `${projectId}:${dosya}`;
  const kayit = ((ayarlar.flow && ayarlar.flow.referansCache) || {})[cacheAnahtari];
  // Eski kayıtlar düz string (izsiz): kimliği bilinmediği için güvenilmez, yeniden yüklenir.
  if (kayit && typeof kayit === "object" && kayit.iz === iz && kayit.name) return [kayit.name];

  const [r] = await chrome.scripting.executeScript({
    target: { tabId }, world: "MAIN",
    args: rpcMi
      ? ["referans", { projectId, base64: b64, mimeType: ref.mime || "image/png", fileName: ref.dosya || dosya }]
      : [projectId, b64, ref.mime || "image/png", ref.dosya || dosya, bearer],
    func: rpcMi ? sayfadaFlowRpc : sayfadaReferansYukle
  });
  const sonuc = r && r.result;
  if (!sonuc || !sonuc.ok || !sonuc.name) throw new Error("referans yüklenemedi: " + yetkiCevir((sonuc && sonuc.hata) || "sonuç yok", hesap));
  await log.basari("FLOW_URETIM", `stil referansı projeye yüklendi (media id: ${String(sonuc.name).slice(0, 12)}…) — dosya değişmedikçe bir daha yüklenmeyecek`);

  // cache'e yaz (proje başına). state.ayarPatch tek kuyruktan geçer: burada tüm ayarlar
  // nesnesini geri yazmak, aynı anda kaydedilen ekran ayarlarını siliyordu.
  await state.ayarPatch({ flow: { referansCache: { [cacheAnahtari]: { name: sonuc.name, iz } } } });
  return [sonuc.name];
}

// Aktif kanal klasöründeki varsayılan stil referansı. Ad KANALDAN BAĞIMSIZ ve TEK YERDE:
// kanallar/<aktif>/referans/stil-referansi.png. Dosya yoksa üretim referanssız sürer.
const REFERANS_DOSYA_ADI = "stil-referansi.png";

async function kanalReferansOku(ctx = null, dosya = REFERANS_DOSYA_ADI) {
  try {
    return await kanalIstemci.referansOku(dosya, ctx && ctx.channelId);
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
//   2) SAYFA — yeni Flow'da kullanılabilir proje arayüzü var mı
// İkisini tek cümlede toplayan eski canary, "oturum ucu bulunamadı" derken aslında sekmenin
// yanlış alan adında olduğunu anlatıyordu; operatör de günlerce yanlış yere baktı.
export async function saglik() {
  try {
    const cfg = await secim();
    if (!cfg.projectId) return { ok: false, tani: "Flow projesi seçilmemiş (ayarlardan proje adresini gir)" };

    const tabId = await flowTabHazirla(cfg.projectUrl, cfg.projectId);
    const tab = await chrome.tabs.get(tabId);
    if (new URL(tab.url).hostname !== LABS_HOST) {
      const [enj] = await chrome.scripting.executeScript({
        target: { tabId }, world: "ISOLATED", func: sayfadaFlowRpa,
        args: ["saglik", { projectId: cfg.projectId }],
      });
      const r = enj?.result;
      return r?.ok ? { ok: true, tani: r.tani }
        : { ok: false, tani: r?.hata || "Flow arayüzü sağlık yanıtı boş" };
    }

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
function sayfadaGorselUret(promptlar, projectId, siteKey, referanslar, timeoutMs, bearer, enBoy) {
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
          imageAspectRatio: enBoy === "dikey" ? "IMAGE_ASPECT_RATIO_PORTRAIT" : "IMAGE_ASPECT_RATIO_LANDSCAPE",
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
