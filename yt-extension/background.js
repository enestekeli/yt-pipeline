import { qcGirdiBloku } from "./lib/content-intelligence.js";
import * as externalAI from "./lib/external-ai.js";
﻿// Orkestratör. Tek desen: uyan → oku → BİR adım ilerlet → yaz → uyu.
// Worker her an ölebilir; tüm durum chrome.storage'da (bkz. MIMARI.md 4.3).

import * as state from "./lib/state.js";
import * as log from "./lib/log.js";
import * as claude from "./adapters/claude.js";
import * as flow from "./adapters/flow.js";
import * as ses from "./adapters/ses.js";
import * as capcut from "./adapters/capcut.js";
import * as youtubeAnalytics from "./adapters/youtube-analytics.js";
import { analyticsTaramaZamaniGeldiMi } from "./lib/growth-analytics.js";
import * as gorseldb from "./lib/gorseldb.js";
import * as saglik from "./lib/saglik.js";
import * as saglayici from "./lib/saglayici.js";
import * as format from "./lib/format.js";
import * as orkestra from "./lib/orkestra.js";
import * as bildirim from "./lib/bildirim.js";
import * as kanalIstemci from "./lib/kanal-istemci.js";
import * as yasam from "./lib/yasam.js";
import { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR, ONAY_DURUMLARI, BITMIS_DURUMLARI, SONLANDIRILMIS_DURUMLARI, MONTAJ_DURUMLARI, ILERLETEN_MESAJLAR, BASLIK_SECIM_ADEDI, JOB_PATCH_ALANLARI, ARTIFACT_YENILE_DURUM, ALTYAZI_PRESETLERI, ALTYAZI_ANIMASYONLARI, ALTYAZI_MODLARI, MEDYA_MODLARI } from "./lib/sozlesme.js";
import * as artifact from "./lib/artifact.js";
import * as gorselKontrol from "./lib/gorsel-kontrol.js";
import * as promptlar from "./lib/promptlar.js";
import * as parsers from "./lib/parsers.js";
import { adimaDon, montajTuruYenile, ekSahneEklenebilir, altyaziyaDonulebilir } from "./lib/rewind.js";
import * as workflowEngine from "./lib/workflow-engine.js";
import * as legacyState from "./steps/legacy-state.js";
import * as anahtarlar from "./lib/anahtarlar.js";
import * as analizMotoru from "./lib/analiz.js";
import { kanalBolumleri, birlestir } from "./lib/ayarlar.js";
// Doğrudan kalan iki import: bunlar adım YÜRÜTMESİ değil, mesaj kanalından çağrılan
// yardımcılar (↻ farklı fikirler, storyboard x2 çoğaltma, ek görsel promptları).
import * as topicStep from "./steps/topic-step.js";
import * as renderStep from "./steps/render-step.js";
import * as promptZenginlestir from "./lib/prompt-zenginlestir.js";
import * as visualStep from "./steps/visual-step.js";
import * as stepRuntime from "./lib/step-runtime.js";
// Kare yenileme (GORSEL_DEGISTIRME) ana üretimin grup boyunu, aralığını ve indirme havuzunu kullanır.
import { FLOW_GRUP, FLOW_GRUP_ARALIK_MS, FLOW_INDIRME_ESZAMANLI } from "./steps/media-step.js";
import * as paralel from "./lib/paralel.js";
import * as jobContext from "./lib/job-context.js";
import * as diskDuzenleme from "./lib/disk-duzenleme.js";
import * as mcpKopru from "./lib/mcp-kopru.js";
import { cfg as helperCfg, api as helperApi } from "./adapters/helper-istemci.js";

const MAX_DENEME = 3;   // aynı adımda hızlı deneme sayısı
const MAX_BUYUK = 6;    // soğuma süreli tur sayısı (her tur MAX_DENEME hızlı deneme + ~1 dk bekleme)
// Zamanlama bütçeleri TEK KAYNAKTAN: lib/step-runtime.js → ZAMANLAMA. Adımlar bunları
// runtime.zamanlama üzerinden okur; tik zinciri de aynı yoklama aralığını kullanır.
// Tik, bekleme süresi kadar kendini zincirliyor: aralık GERÇEKTEN geçerli, eskiden
// sonraki tik 1 dakikalık alarmdan geldiği için efektif aralık 60 sn'ydi.
const SES_POLL_ARALIK_MS = stepRuntime.ZAMANLAMA.sesPollAralikMs;

function altyaziStiliDogrula(raw) {
  const p  = String(raw?.preset    || "");
  const an = String(raw?.animation || "");
  const mo = String(raw?.mode      || "");
  const preset = ALTYAZI_PRESETLERI.includes(p) ? p : "classic";
  const stili = {
    preset,
    animation: ALTYAZI_ANIMASYONLARI.includes(an) ? an : (preset === "classic" ? "none" : "fade"),
    mode:      ALTYAZI_MODLARI.includes(mo)       ? mo : "phrase",
  };
  if (raw?.kapali === true) stili.kapali = true;
  const fs = Number(raw?.fontSize);
  if (Number.isFinite(fs) && fs >= 8 && fs <= 120) stili.fontSize = Math.round(fs);
  const pc = String(raw?.primaryColour || "");
  if (/^&H[0-9A-Fa-f]{8}$/.test(pc)) stili.primaryColour = pc;
  // Katalog animasyon ADLARI (kimlik değil): kimlikler makineye ve CapCut sürümüne göre
  // değişebilir, ad operatörün arayüzde gördüğü şey. Helper adı katalogda arayıp çözüyor;
  // bulamazsa şablondakini kullanıyor. Burada yalnızca boyut sınırı uygulanıyor.
  for (const alan of ["animasyonGiris", "animasyonCikis"]) {
    const ad = String(raw?.[alan] || "").replace(/[-]/g, "").trim();
    if (ad && ad.length <= 64) stili[alan] = ad;
  }
  return stili;
}

// Onay durumları, montaj kilidi ve mesaj sözleşmesi lib/sozlesme.js'ten gelir — üç yerde
// elle tekrarlandıkları sürece birbirinden kopuyor ve sessiz hatalara dönüşüyorlardı.

// Sürüm izi: SW konsolunda hangi kodun çalıştığını görmek için (bayat-kod şüphesinde ilk bakılacak yer).
console.log("[YT Pipeline] sürüm:", chrome.runtime.getManifest().version, "- TAMAM işe ↺ (re-montaj) + otomatik medya silme kapalı (görseller korunur)");

// Test modunda hedef durum atlanacaklar listesindeyse AKIS_DURUMLARI sırasında ilerleyip
// atlanmayan ilk duruma geçilir. Atlama listesi sözleşmede bildirimsel duruyor; burada
// "eğer test ise şuraya git" diye elle dallanmak, listeye yeni durum eklenince unutulurdu.
function sonrakiDurum(job, hedef) {
  if (!job) return hedef;
  if (!job.test_modu) return workflowEngine.sonrakiDurum(job, hedef);
  let i = AKIS_DURUMLARI.indexOf(hedef);
  if (i < 0) return workflowEngine.sonrakiDurum(job, hedef);
  while (i < AKIS_DURUMLARI.length && TEST_ATLANAN_DURUMLAR.includes(AKIS_DURUMLARI[i])) i++;
  const testHedef = i < AKIS_DURUMLARI.length ? AKIS_DURUMLARI[i] : hedef;
  return workflowEngine.sonrakiDurum(job, testHedef);
}

function alarmKur() {
  chrome.alarms.create("tik", { periodInMinutes: 1 });
}

function gorselPromptTemeli(promptlar, carpan) {
  const liste = Array.isArray(promptlar) ? promptlar : [];
  const c = Math.max(1, Math.round(Number(carpan) || 1));
  if (c <= 1 || liste.length % c !== 0) return { promptlar: liste, genislet: (capalar) => capalar };
  const temel = [];
  for (let i = 0; i < liste.length; i += c) {
    const ilk = String(liste[i] || "");
    for (let k = 1; k < c; k++) {
      if (String(liste[i + k] || "") !== ilk) return { promptlar: liste, genislet: (capalar) => capalar };
    }
    temel.push(ilk);
  }
  return { promptlar: temel, genislet: (capalar) => visualStep.flowCapalariniCogalt(capalar, c) };
}

async function panelAc() {
  const url = chrome.runtime.getURL("dashboard/index.html");
  const sekmeler = await chrome.tabs.query({ url });
  if (sekmeler.length) {
    await chrome.tabs.update(sekmeler[0].id, { active: true });
    if (sekmeler[0].windowId) await chrome.windows.update(sekmeler[0].windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url });
}

// Kurulum/yeniden yükleme ve tarayıcı açılışı freni ÇEKER: reload anında yarım kalmış bir adım
// kendiliğinden devam etmesin. Freni bırakmak operatörün işi — ama artık "Devam ettir" düğmesi
// değil, pipeline'ı ilerleten HERHANGİ bir aksiyon bırakıyor (bkz. ilerlet()).
// İş arşivi gözlemcisi. Bağlantı BURADA kuruluyor, state.js içinde değil: state →
// kanal-istemci → helper-istemci → state döngüsü oluşurdu. Bağımlılık tersine çevrildi.
state.degisimGozle(kanalIstemci.arsivle);

// Kanal profili DİSKTEN tazelenir. Hata YUTULUR ve akış kaydına düşer: helper kapalıyken
// uzantı önbellekle çalışmaya devam etmeli — profil okunamadı diye açılış patlamamalı.
async function kanalProfiliniTazele() {
  try {
    if (!(await kanalIstemci.aktifKanal())) return; // kanal seçilmemiş kurulum
    await kanalIstemci.profilYenile();
  } catch (e) {
    await log.uyari("KANAL", "kanal profili diskten okunamadı, önbellek kullanılıyor: " + (e && e.message ? e.message : e));
  }
  // API anahtarları diskten (tek kaynak); dosya yoksa uzantıdakiler bir kez diske taşınır.
  try { await anahtarlar.senkronEt(); } catch (e) { /* senkronEt kendi uyarısını yazar */ }
}

// Worker her uyandığında (yalnız açılışta değil) kayıt maskesi kurulur: anahtar değerleri
// hiçbir log satırına düşmesin.
state.ayarlar().then((a) => log.gizliKaydet(anahtarlar.gizliDegerler(a))).catch(() => {});

chrome.runtime.onInstalled.addListener(() => { alarmKur(); yasam.duraklat(); kanalProfiliniTazele(); panelAc().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { alarmKur(); yasam.duraklat(); kanalProfiliniTazele(); panelAc().catch(() => {}); });
chrome.action.onClicked.addListener(() => panelAc().catch(() => {}));

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "tik") return;
  mcpKoprusu.yokla();
  // Duraklatılmış akışta da EXPORT YOKLAMASI sürer: kredi harcamaz, yalnız dosyaya bakar. Uzantı her
  // Chrome açılışında ve yeniden yüklemede akışı duraklatıyor; MCP adımları "ilerlet" ile yürüttüğü
  // için bu görünmüyordu, ama export bekleyen işi kimse ilerletmiyordu (2026-10-20: iki export
  // masaüstünde ~24 saat yakalanmadı, iş elle bitirildi).
  if (await yasam.duraklatildiMi() && !(await frendeSurenIsVarMi())) { exportTik(); return; }
  tik();
});

// Fren çekiliyken yalnız KREDİSİZ adımlar sürer (2026-10-26: ses gece hazır oldu, Chrome yeniden
// açılınca akış duraklatılmış kaldı, iş 9 saat bekledi). SESLENDIRME'de ses_task_id bütün parçalar
// başladıktan SONRA yazılır: o andan itibaren adım yalnız yoklar, yeni TTS başlatmaz. Açıklama
// Claude'la yazılır. İş video onayına gelince zaten durur; sıradaki iş Flow'a ya da yeni TTS'e
// geçemez, çünkü fren hâlâ çekili. Yarıda kalan ücretli işlem izi (op) varsa sürmez.
function frendeSurebilirMi(j) {
  if (!j || j.op) return false;
  if (j.durum === "ACIKLAMA_YAZILIYOR") return true;
  return j.durum === "SESLENDIRME" && !!j.ses_task_id;
}

const frendeBildirilen = new Set(); // iş+durum başına bir log satırı (tik başına değil)

async function frendeSurenIsVarMi() {
  try { return frendeSurebilirMi(state.aktifJobSec(await state.acikJoblar())); }
  catch (e) { return false; }
}

// Yalnız export yoklaması (akış duraklatılmışken). tik ile aynı kilidi kullanır: ikisi aynı anda
// aynı işi yoklamasın.
async function exportTik() {
  if (tikKilidi) return;
  tikKilidi = true;
  try {
    const tumu = await state.acikJoblar();
    await exportKuyruguYokla(tumu);
  } catch (e) {
    await log.uyari("FFMPEG_MONTAJ", "export yoklaması (duraklatılmış akış): " + String((e && e.message) || e));
  } finally {
    tikKilidi = false;
  }
}

function analyticsJobUygunMu(job) {
  return !!(job && job.durum === "TAMAM" && job.final_video);
}

function baslikNormalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9çğıöşü]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jobBaslikAdaylari(job) {
  const adaylar = [job && job.baslik];
  const paketler = Array.isArray(job && job.baslik_paketleri) ? job.baslik_paketleri : [];
  for (const p of paketler) {
    if (!p || typeof p !== "object") continue;
    adaylar.push(p.baslik, p.baslikDe, p.baslikEn, p.title);
  }
  return [...new Set(adaylar.map(baslikNormalize).filter(Boolean))];
}

// KOTA. search.list YouTube Data API'de gunde 100 cagriyla sinirli. Eslesmeyen tek bir is, dakikalik
// taramada bu kotayi ~1 saat 40 dakikada bitiriyordu. Kanal video listesi 6 saat onbellekte tutulur.
const KANAL_VIDEO_ONBELLEK_KEY = "ytKanalVideoOnbellek";
const KANAL_VIDEO_ONBELLEK_MS = 6 * 60 * 60 * 1000;

async function kanalVideolariOnbellekli(dataClient, simdi = Date.now()) {
  const kayit = (await chrome.storage.local.get(KANAL_VIDEO_ONBELLEK_KEY))[KANAL_VIDEO_ONBELLEK_KEY];
  if (kayit && Array.isArray(kayit.videos) && simdi - Number(kayit.zaman || 0) < KANAL_VIDEO_ONBELLEK_MS) {
    return kayit.videos;
  }
  const liste = await youtubeAnalytics.kanalVideolariCek(dataClient, { maxResults: 50 });
  await chrome.storage.local.set({ [KANAL_VIDEO_ONBELLEK_KEY]: { zaman: simdi, videos: liste.videos } });
  return liste.videos;
}

// Reach (thumbnail gosterimi/CTR) Reporting API isi. Bir kez olusturulur, kimligi saklanir.
// Olusturma basarisizsa (ornegin OAuth yetkisi) 24 saat sonra yeniden denenir.
const REACH_JOB_KEY = "ytReachJob";
const REACH_JOB_TEKRAR_MS = 24 * 60 * 60 * 1000;

async function reachJobIdAl(simdi = Date.now()) {
  const kayit = (await chrome.storage.local.get(REACH_JOB_KEY))[REACH_JOB_KEY] || {};
  if (kayit.jobId) return kayit.jobId;
  if (kayit.hataZamani && simdi - Number(kayit.hataZamani) < REACH_JOB_TEKRAR_MS) return null;
  try {
    const j = await youtubeAnalytics.reachJobHazirla(youtubeAnalytics.youtubeReportingClient());
    await chrome.storage.local.set({ [REACH_JOB_KEY]: { jobId: j.jobId, olusturuldu: j.olusturuldu } });
    if (j.yeniOlusturuldu) {
      await log.bilgi("ANALYTICS", "Thumbnail gösterim/CTR raporu işi oluşturuldu (Reporting API). İlk raporlar 48 saat içinde gelir; geriye dönük 30 gün de üretilir.");
    }
    return j.jobId;
  } catch (e) {
    await chrome.storage.local.set({ [REACH_JOB_KEY]: { hataZamani: simdi, hata: String((e && e.message) || e).slice(0, 300) } });
    await log.uyari("ANALYTICS", "Thumbnail gösterim/CTR raporu işi hazırlanamadı (24 saat sonra yeniden denenecek): " + String((e && e.message) || e));
    return null;
  }
}

async function yayinMetadataOtomatikTamamla(job) {
  if (!job) return false;
  const dataClient = youtubeAnalytics.youtubeDataClient();
  if (job.youtube_video_id && !job.published_at) {
    const meta = await youtubeAnalytics.videoBilgisiCek(dataClient, job.youtube_video_id);
    if (meta && meta.publishedAt) {
      job.published_at = meta.publishedAt;
      job.youtube_eslesme = { kaynak: "youtube_data_api", tur: "video_id", baslik: meta.title || null, guncellendi: new Date().toISOString() };
      await state.kaydet(job);
      return true;
    }
  }
  if (job.youtube_video_id && job.published_at) return false;

  const adayBasliklar = jobBaslikAdaylari(job);
  if (!adayBasliklar.length) return false;
  const videos = await kanalVideolariOnbellekli(dataClient);
  const eslesenler = videos.filter((v) => adayBasliklar.includes(baslikNormalize(v.title)));
  if (eslesenler.length !== 1) return false;
  const meta = eslesenler[0];
  job.youtube_video_id = meta.videoId;
  job.published_at = meta.publishedAt || job.published_at || "";
  job.youtube_eslesme = { kaynak: "youtube_data_api", tur: "baslik", baslik: meta.title || null, guncellendi: new Date().toISOString() };
  await state.kaydet(job);
  return true;
}

async function analyticsSonucunuJobaYaz(job, sonuc) {
  if (!job || !sonuc || !sonuc.record) return false;
  const record = sonuc.record;
  job.growth_analytics = record.analytics || {};
  job.growth_retention_curve = record.retention && record.retention.curve ? record.retention.curve : null;
  job.growth_retention_moments = record.retention && Array.isArray(record.retention.mappedMoments)
    ? record.retention.mappedMoments
    : [];
  job.growth_analytics_guncellendi = new Date().toISOString();
  await state.kaydet(job);
  return true;
}

async function analyticsGuncelle(job, secenekler = {}) {
  if (!analyticsJobUygunMu(job)) return { ok: false, hata: "Analytics için tamamlanmış iş ve final video gerekli." };
  try {
    await yayinMetadataOtomatikTamamla(job);
  } catch (e) {
    if (!job.youtube_video_id || !job.published_at) {
      return { ok: false, hata: "YouTube video bilgisi otomatik çekilemedi: " + String(e && e.message || e) + ". OAuth'u youtube.readonly scope'u ile yenilemek gerekebilir." };
    }
  }
  if (!job.youtube_video_id || !job.published_at) {
    return { ok: false, hata: "YouTube videosu otomatik eşleşmedi. Video başlığı job başlığıyla aynı değilse ID/yayın zamanı elle girilebilir." };
  }
  const client = youtubeAnalytics.googleAnalyticsClient();
  const reachJobId = await reachJobIdAl();
  const sonuc = await kanalIstemci.growthAnalyticsArsivle(job, client, {
    ...secenekler,
    reachClient: reachJobId ? youtubeAnalytics.youtubeReportingClient() : null,
    reachJobId,
  });
  if (!sonuc) return { ok: false, hata: "YouTube Analytics güncellenemedi; sağlayıcı ayarlarını ve logları kontrol et." };
  const hatalar = Array.isArray(sonuc.hatalar) ? sonuc.hatalar : [];
  if (hatalar.length) {
    await log.uyari("ANALYTICS", "Kısmi analytics hatası: " + hatalar.map((h) => h.adim + " → " + h.hata).join(" | "), { jobId: job.id });
  }
  if (sonuc.changed || secenekler.force || secenekler.forceWrite) {
    await analyticsSonucunuJobaYaz(job, sonuc);
  }
  const pencereler = sonuc.fetchedAnalytics || [];
  if (sonuc.changed) {
    await log.basari("ANALYTICS", `Growth analytics güncellendi: ${pencereler.join(", ") || "retention"}${sonuc.fetchedRetention ? " + retention" : ""}`, { jobId: job.id });
  } else if (!secenekler.sessiz) {
    await log.bilgi("ANALYTICS", "Growth analytics güncel: " + (sonuc.skippedReason || "çekilecek yeni pencere yok"), { jobId: job.id });
  }
  if (!sonuc.changed && hatalar.length) {
    return { ok: false, hata: hatalar[0].adim + " → " + hatalar[0].hata, hatalar };
  }
  return { ok: true, changed: !!sonuc.changed, fetchedAnalytics: pencereler, fetchedRetention: !!sonuc.fetchedRetention, skippedReason: sonuc.skippedReason || null, hatalar };
}

// Otomatik tarama beklemesi growth-analytics.js'te (saf, test edilebilir). Elle "Analytics cek"
// bu beklemeye takilmaz.
async function analyticsTara(jobs) {
  const adaylar = (Array.isArray(jobs) ? jobs : [])
    .filter(analyticsJobUygunMu)
    .filter((j) => analyticsTaramaZamaniGeldiMi(j))
    .slice(0, 3);
  for (const j of adaylar) {
    let basarili = false;
    try {
      const r = await analyticsGuncelle(j, { sessiz: true });
      basarili = !!r.ok;
      if (!r.ok) await log.uyari("ANALYTICS", r.hata, { jobId: j.id });
    } catch (e) {
      await log.uyari("ANALYTICS", "otomatik analytics kontrolü atlandı: " + String(e && e.message || e), { jobId: j.id });
    }
    j.growth_analytics_denendi = new Date().toISOString();
    j.growth_analytics_hata_sayisi = basarili ? 0 : Math.min(8, (Number(j.growth_analytics_hata_sayisi) || 0) + 1);
    await state.kaydet(j);
  }
}

// Operatör aksiyonu → akışı ilerlet. TEK GİRİŞ NOKTASI.
//
// Duraklatma bayrağını burada kaldırmak şart: reload sonrası fren çekili gelir ve eskiden onu
// yalnızca "Devam ettir" düğmesi bırakıyordu. Operatör konu seçip, onay verip, başlık seçip
// hiçbir şeyin olmadığını görüyordu — iş doğru duruma geçmiş ama alarm tik'i her seferinde
// duraksatildi kontrolünden geri dönüyordu. Hangi mesajların "ilerletici" sayıldığı
// sozlesme.js ILERLETEN_MESAJLAR listesinde; test/yasam.test.js sapmayı yakalar.
//
// Fren SADECE aksiyon gerçekten kabul edildiğinde bırakılır: reddedilen bir istek (yanlış durum,
// meşgul akış) tik çağırmaz, dolayısıyla buradan da geçmez.
async function ilerlet() {
  await yasam.devamEt();
  return tik();
}

// Popup/dashboard'dan ve Claude köprüsünden (lib/mcp-kopru.js) gelen komutlar. Tek işleyici:
// Claude'un yapabildiği her şey operatörün düğmeleriyle aynı kurallardan geçer.
// Akış kaydında kimin karar verdiği: köprüden gelen mesaja kaynak "claude" eklenir
// (lib/mcp-kopru.js); dashboard/popup hiç eklemez.
const kararVeren = (msg) => (msg && msg.kaynak === "claude" ? "Claude" : "operatör");

function mesajIsle(msg, sendResponse) {
  // `return true` ile kanal açık tutuluyor; buradaki async gövde bir yerde patlarsa sendResponse
  // hiç çağrılmaz ve çağıran taraf (dashboard/iş ekranı) sonsuza kadar bekler. Üst seviye catch
  // her koşulda bir cevap döndürmeyi garanti eder.
  let cevaplandi = false;
  // Fren MERKEZÎ olarak burada bırakılır: aksiyon gerçekten KABUL edildiyse (ok) ve tipi
  // pipeline'ı ilerletiyorsa. Dalların tek tek ilerlet() çağırmayı unutması ya da yeni bir
  // aksiyon eklenirken atlanması sistemi bir daha sessizce kilitlemesin — reddedilen istek
  // (yanlış durum, meşgul akış) ok:false döndüğü için freni bırakmaz.
  const cevapla = (c) => {
    if (cevaplandi) return;
    cevaplandi = true;
    if (c && c.ok && ILERLETEN_MESAJLAR.includes(msg.tip)) yasam.devamEt().catch(() => {});
    sendResponse(c);
  };
  (async () => {
    if (msg.tip === "konuEkle") {
      // Kanal profili (ayarlar.json + promptlar) yeni iş AÇILIRKEN diskten tazelenir: eskiden yalnız
      // kurulum/başlangıçta ve dashboard "Yenile" ile okunuyordu, prompt değişince yeni işler eski
      // profili kullanıyordu (2026-10-18). Okunamazsa önbellek sürer, uyarı düşer.
      await kanalProfiliniTazele();
      const job = await state.jobEkle(msg.konu, { testModu: !!msg.testModu, externalAI: !!msg.externalAI });
      cevapla({ ok: true, id: job.id });
      ilerlet();
    } else if (msg.tip === "externalAiList") {
      const records = await externalAI.liste(msg.id || null);
      const data = externalAI.paket(records);
      if (msg.master) {
        data.futureTasks = [];
        for (const r of records.filter(x => !x.answer && x.task === "script")) {
          const j = await state.bul(r.jobId);
          if (!j?.external_ai || (j.external_ai_revision || 0) !== (r.revision || 0)) continue;
          const ctx = await jobContext.olustur(j);
          const f = ctx.format || {};
          data.futureTasks.push({
            scriptKey:r.key, jobId:r.jobId,
            instructions:"First write the FINAL script from the script request. Review and correct it before saving. Return its raw answer in answers. Return raw answers for quality, titles and visual as futureAnswers:[{scriptKey,task,answer}]. Replace runtime placeholders with the FINAL script and its actual QC report. Do not invent channel history or sources. Quality must include ###KARAR: DEVAM### only after a real check. If you cannot resolve critical issues, return only the script answer and no futureAnswers.",
            visualCountRule:"Count words in final spoken script. If kelimeBasinaKare is positive, use max(12,min(kareUst,round(words/kelimeBasinaKare))); otherwise use gorselAdet. Do not multiply by Flow x2; pipeline does that.",
            format:{kelimeBasinaKare:f.kelimeBasinaKare,kareUst:format.kareUstSiniri(f),gorselAdet:f.gorselAdet},
            templates:{quality:promptlar.doldur(await promptlar.al("geminiKontrol",ctx),{kanitBloku:qcGirdiBloku(j)}),titles:await promptlar.al("baslik",ctx),visual:await promptlar.al("gorsel",ctx)}
          });
        }
        data.instructions += " If futureTasks are included, follow their instructions and add futureAnswers to the same JSON output. Chapters need the actual generated audio/SRT later.";
      }
      cevapla({ ok: true, ...data, history: msg.history ? records.map(r=>({key:r.key,jobId:r.jobId,task:r.task,answered:!!r.answer})) : undefined });
    } else if (msg.tip === "externalAiAnswer" || msg.tip === "externalAiBatch") {
      const adet = msg.tip === "externalAiBatch" ? await externalAI.paketKaydet(msg.paket) : (await externalAI.cevapKaydet(msg.key, msg.answer), 1);
      cevapla({ ok: true, adet });
      ilerlet();
    } else if (msg.tip === "externalAiMode") {
      const j = await state.bul(msg.id);
      if (!j || calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ok:false,hata:"İş yok veya meşgul"}); return; }
      j.external_ai = !!msg.enabled; delete j.external_ai_wait; j.claudeOturum = null; j.claude_senaryo_hash = null;
      j.external_ai_revision = (j.external_ai_revision || 0) + 1;
      if (j.durum === "HATA" && j.hata_durum && /claude|oturum|quota|external_ai/i.test(j.hata || "")) { j.durum = j.hata_durum; j.hata = null; j.deneme = 0; j.buyukDeneme = 0; }
      await state.kaydet(j); cevapla({ok:true}); ilerlet();
    } else if (msg.tip === "tik") {
      await ilerlet();
      cevapla({ ok: true });
    } else if (msg.tip === "saglikKontrol") {
      // Sağlayıcı canary'leri: KREDİ HARCAMAZ, içerik üretmez. Hepsi paralel koşar.
      try {
        const r = await saglik.hepsiniKontrolEt({ externalAI: !!msg.externalAI });
        const kirik = r.sonuclar.filter((s) => !s.ok);
        if (kirik.length) {
          await log.uyari("saglik", `${kirik.length} sağlayıcı sorunlu: ` + kirik.map((s) => `${s.ad} (${s.tani})`).join(" · "));
        } else {
          await log.basari("saglik", `tüm sağlayıcılar hazır (${Math.round(r.sure / 1000)} sn)`);
        }
        cevapla({ ok: true, ...r });
      } catch (e) {
        cevapla({ ok: false, hata: String((e && e.message) || e) });
      }
    } else if (msg.tip === "gecmisiTemizle") {
      const silinenler = await state.bitmisleriSil(SONLANDIRILMIS_DURUMLARI); // HATA'ya dokunmaz
      for (const j of silinenler) {
        try { await gorseldb.jobSil(j.id); } catch (e) {}
      }
      cevapla({ ok: true, silinen: silinenler.length });
    } else if (msg.tip === "flowKurtarmaAdayi") {
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "HATA" || !j.flow_belirsiz || !["FLOW_URETIM", "GORSEL_DEGISTIRME"].includes(j.hata_durum)) {
        cevapla({ ok: false, hata: "bu işte kurtarılacak belirsiz Flow üretimi yok" });
        return;
      }
      try {
        const aday = await flow.flowRpaKurtarmaAdayi(flowBelirsizIslemId(j));
        cevapla({ ok: true, mediaId: aday.mediaId, caption: aday.caption, projectId: aday.projectId, adet: aday.adet || 1 });
      } catch (e) {
        cevapla({ ok: false, hata: String(e?.message || e) });
      }
    } else if (msg.tip === "yenidenDene") {
      // Hataya düşen işi kaldığı adımdan devam ettir. Üretilmiş içerik (senaryo, görseller,
      // ses task'ı) korunur — baştan başlamaz, kredi/emek boşa gitmez.
      const j = await state.bul(msg.id);
      if (j) {
        const hedef = j.hata_durum || "SIRADA";
        if (j.flow_belirsiz && (hedef === "FLOW_URETIM" || hedef === "GORSEL_DEGISTIRME")) {
          const islemId = flowBelirsizIslemId(j);
          if (msg.flowUretilenMediaId && msg.flowUretilenOnayi === true) {
            try {
              await flow.flowRpaUretileniBagla(islemId, msg.flowUretilenMediaId);
            } catch (e) {
              cevapla({ ok: false, hata: String(e?.message || e) });
              return;
            }
          } else if (msg.flowUretimiYokOnayi !== true) {
            cevapla({ ok: false, hata: "Üretilmiş görseli bağlayın veya Flow'da bu denemeye ait görsel OLMADIĞINI doğrulayın." });
            return;
          } else {
            try {
              await flow.flowRpaBosSonucuOnayla(islemId);
            } catch (e) {
              cevapla({ ok: false, hata: String(e?.message || e) });
              return;
            }
          }
        }
        j.durum = hedef;
        j.deneme = 0;
        j.buyukDeneme = 0;
        j.hata = null;
        j.oturumBildirildi = false;
        j.flow_belirsiz = false;
        j.ses_belirsiz = false;
        j.op_belirsiz = false;
        delete j.op;
        // Zaman aşımı task'ı GEÇERSİZ KILMAZ: GenAIPro yoğunken ses 30 dk'dan sonra da bitiyor
        // ve kredi çoktan harcanmış oluyor. Eskiden ↻ task'ı silip yeni seslendirme başlatıyordu —
        // biten sesi çöpe atıp krediyi ikinci kez yakıyordu. Artık ↻ aynı task'ı beklemeye döner.
        // Task'ın gerçekten öldüğü (404 / failed) tik() içinde KANITLA temizleniyor.
        if (j.ses_zaman_asimi) {
          delete j.ses_bekleme_sonu;
          delete j.ses_zaman_asimi;
          await log.bilgi("SESLENDIRME", "aynı ses görevi yeniden bekleniyor — yeni seslendirme başlatılmadı, kredi harcanmaz", { jobId: j.id });
        }
        await state.kaydet(j);
        await log.bilgi(hedef, `${kararVeren(msg)} yeniden denedi`, { jobId: j.id });
        cevapla({ ok: true, durum: hedef });
        ilerlet();
      } else cevapla({ ok: false, hata: "iş bulunamadı" });
    } else if (msg.tip === "konuSec") {
      // Operatör 15 fikirden birini seçti → işe yaz, senaryo adımına doğru ilerlet.
      const j = await state.bul(msg.id);
      if (j && j.konu_onerileri && j.konu_onerileri[msg.indeks]) {
        j.secilen_konu = j.konu_onerileri[msg.indeks];
        await state.onerileriEkle([j.secilen_konu.baslik || j.secilen_konu], state.jobKanalId(j));
        await state.kaydet(j);
        await log.basari("ONAY_BEKLIYOR_KONU", `${kararVeren(msg)} seçti: ` + String(j.secilen_konu.baslik || "").slice(0, 90), { jobId: j.id });
        cevapla({ ok: true, secilen: j.secilen_konu });
        ilerlet();
      } else cevapla({ ok: false, hata: "fikir bulunamadı" });
    } else if (msg.tip === "baslikSec") {
      // Ekran artık başlık METNİ değil İNDEKS gönderir: öneriler {baslikDe, baslikEn, kapaklar[]}
      // nesneleri olduğundan metinden geri eşleme kapak yazılarını kaybediyordu.
      const j = await state.bul(msg.id);
      const oneriler = Array.isArray(j && j.baslik_onerileri) ? j.baslik_onerileri : [];
      const indeksler = Array.isArray(msg.indeksler)
        ? [...new Set(msg.indeksler.map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < oneriler.length)
        : null;
      if (j && j.durum === "ONAY_BEKLIYOR_BASLIK" && indeksler && indeksler.length === BASLIK_SECIM_ADEDI) {
        // VERİLEN SIRA korunur: ilk indeks A, ikinci B, üçüncü C. Numara sırasına dizmek A'yı
        // hep en küçük numaraya veriyordu; karşı çerçeveli başlığı A yapmak imkânsızdı.
        j.secilen_basliklar = indeksler.map((i) => oneriler[i]);
        // İsteğe bağlı serbest A başlığı: paket kurulurken (package-step.onayla) A'nın yerine geçer.
        const aBasligi = String(msg.aBasligi || "").trim().slice(0, 160);
        if (aBasligi) j.baslik_ozel = aBasligi; else delete j.baslik_ozel;
        // Serbest A kapak yazıları: serbest başlıkla kapak yazıları eski öneriden kalıyordu.
        const aKapaklar = [msg.aKapak1, msg.aKapak2].map((x) => String(x || "").trim().slice(0, 80));
        if (aKapaklar.some(Boolean)) j.baslik_ozel_kapaklar = aKapaklar; else delete j.baslik_ozel_kapaklar;
        await state.kaydet(j);
        await log.basari("ONAY_BEKLIYOR_BASLIK", `${kararVeren(msg)} A/B/C seçti: ${String(j.secilen_basliklar[0].baslikDe || "").slice(0, 60)}…`, { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      } else cevapla({ ok: false, hata: `tam ${BASLIK_SECIM_ADEDI} başlık seçilmeli (A/B/C)` });
    } else if (msg.tip === "montajaDon") {
      // Montajı sıfırdan kur — görseller ve ses IndexedDB'de saklı olduğundan KREDİ HARCAMAZ,
      // yalnızca render yeniden alınır (ör. storyboard değiştikten sonra).
      const j = await state.bul(msg.id);
      if (j && montajMesgul(j)) {
        // Süren tik bu işi elinde tutuyor; şimdi değiştirirsek tik kendi kopyasını kaydedip
        // yeni turu ezer (CapCut'ta eski proje kimliği geri gelir ve önceki turun export'u
        // yeni turun sonucu sayılabilir).
        cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" });
      } else if (j) {
        // Dashboard'dan altyazı stili gönderilebilir; gönderilmezse mevcut stil korunur.
        if (msg.altyaziStili) j.altyazi_stili = altyaziStiliDogrula(msg.altyaziStili);
        j.durum = "FFMPEG_MONTAJ";
        j.render_izni = true;
        j.final_video = null;
        montajTuruYenile(j);
        j.deneme = 0; j.buyukDeneme = 0; j.hata = null; j.hata_durum = null; j.oturumBildirildi = false;
        // Terk edilmiş replacement state'ini temizle — farklı indekse ait eski pending kalmamalı.
        delete j.gorsel_degistir_bekleyen; delete j.gorsel_degistir_idx; delete j.gorsel_degistir_sonra;
        delete j.gorsel_degistir_kuyruk; delete j.gorsel_degistir_istek;
        await state.kaydet(j);
        await log.bilgi("FFMPEG_MONTAJ", "montaj elle yeniden kuruluyor (görsel/ses korunur, kredi harcanmaz)", { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      } else cevapla({ ok: false, hata: "iş bulunamadı" });
    } else if (msg.tip === "onayVer") {
      // Popup/dashboard'dan onay: prompt onayı ya da video onayı adımını geçir (Telegram gerekmez).
      const j = await state.bul(msg.id);
      if (j && (j.durum === "ONAY_BEKLIYOR_PROMPT" || j.durum === "ONAY_BEKLIYOR_GORSEL" || j.durum === "ONAY_BEKLIYOR_VIDEO")) {
        // Onaydan sonra Flow kredisi harcanır: kontrol, operatörün arada elle düzenlediği
        // promptlar dahil GÜNCEL kuyruk üzerinde yeniden yapılır. "yasak" varsa operatör açıkça
        // kontrolRagmen göndermeden geçilmez.
        if (j.durum === "ONAY_BEKLIYOR_PROMPT") {
          const fmt = (await jobContext.olustur(j)).format || {};
          j.gorsel_kontrol = gorselKontrol.topluKontrol(j.gorsel_promptlar, fmt, j.flow_prompt_carpan || 1);
          if (j.gorsel_kontrol.engel && !msg.kontrolRagmen) {
            await state.kaydet(j);
            cevapla({ ok: false, kontrolEngel: true, hata: "Görsel prompt kontrolü: " + gorselKontrol.ozetMetni(j.gorsel_kontrol) });
            return;
          }
          if (j.gorsel_kontrol.engel) await log.uyari("ONAY_BEKLIYOR_PROMPT", "kontrol uyarısına rağmen onaylandı: " + gorselKontrol.ozetMetni(j.gorsel_kontrol), { jobId: j.id });
        }
        // Prompt onayında medya stratejisi atomik gönderilir.
        if (j.durum === "ONAY_BEKLIYOR_PROMPT" && msg.medyaStratejisi) {
          const mod = String(msg.medyaStratejisi.mod || "");
          j.medya_stratejisi = { mod: MEDYA_MODLARI.includes(mod) ? mod : "full_flow" };
        }
        // Video onayında dashboard altyazı taslağını atomik gönderir — preset+animation yarış yok.
        // Stil gönderilmezse ve işte henüz stil yoksa KANALIN varsayılanı (format.altyaziVarsayilan,
        // ör. {"kapali": true}) uygulanır: eskiden "classic" ile kuruluyordu ve altyazısız yayınlayan
        // kanalda draft yüzlerce altyazıyla geliyordu (Lot, 2026-10-04).
        const istenenStil = j.durum === "ONAY_BEKLIYOR_VIDEO"
          ? (msg.altyaziStili || (!j.altyazi_stili && ((await jobContext.olustur(j)).format || {}).altyaziVarsayilan) || null)
          : null;
        if (istenenStil) {
          const yeniStil = altyaziStiliDogrula(istenenStil);
          // Önceki montaj turu (CapCut projesi) BAŞKA stille kurulduysa yeni tur aç: montaj
          // onayına dönüp stili değiştirmek eskiden aynı projeyi yeniden kullanıyordu.
          if ((j.capcut_proje || j.render_motoru) && JSON.stringify(yeniStil) !== JSON.stringify(j.altyazi_stili || null)) {
            montajTuruYenile(j);
            await log.bilgi("ONAY_BEKLIYOR_VIDEO", "altyazı stili değişti — montaj yeni turda yeniden kurulacak", { jobId: j.id });
          }
          j.altyazi_stili = yeniStil;
          if (j.altyazi_stili.mode === "active_word" && j.altyazi_kaynak_mod !== "active_word") {
            // ses_task_id ve ses_url KORUNUYOR: aynı task'tan active_word formatında altyazı yeniden
            // çekilir. SESLENDIRME task'ı hazır görür, ses blob'unu sadece yeniler (kredi harcanmaz).
            delete j.altyazi_srt; delete j.altyazi_url;
            delete j.altyazi_bekleme_sonu; delete j.altyazi_kurtarma_sonu;
            delete j.altyazi_istendi; delete j.altyazi_son_istek;
            delete j.kelime_zamanlari; delete j.altyazi_kaynak_mod;
            j.final_video = null;
            montajTuruYenile(j);
            j.durum = "SESLENDIRME";
            j.elleOnay = false;
            await state.kaydet(j);
            await log.bilgi("SESLENDIRME", "Aktif kelime seçildi — mikro-SRT aynı TTS task'tan yeniden çekilecek (kredi harcanmaz)", { jobId: j.id });
            cevapla({ ok: true, yenidenSes: true });
            ilerlet();
            return;
          }
        }
        j.elleOnay = true;
        await state.kaydet(j);
        await log.basari(j.durum, `${kararVeren(msg)} onayladı`, { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      } else cevapla({ ok: false, hata: "onay bekleyen adım değil" });
    } else if (msg.tip === "geminiOnayla") {
      // Operatör Gemini raporunu inceledi, "devam et" dedi.
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "GEMINI_ONAY_BEKLIYOR") { cevapla({ ok: false, hata: "bekleyen Gemini onayı yok" }); return; }
      j.elleOnay = true;
      await state.kaydet(j);
      await log.basari("GEMINI_ONAY_BEKLIYOR", `${kararVeren(msg)} onayladı — kalite notu kaydedildi, devam`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "geminiDuzelt") {
      // Operatör "düzelt" dedi — Claude'a aynı sohbette Gemini notu gönderilip senaryo yeniden
      // yazdırılır. Düzeltmenin KENDİSİ burada çalışmaz: yalnızca durum değiştirilir, tik tetiklenir.
      //
      // claude.senaryoDuzelt dakikalarca sürüyor. Mesaj handler'ında koşturulduğunda mimarinin
      // "worker her an ölebilir" ilkesi çiğneniyordu: worker ölürse `duzeltiliyor` bayrağı
      // storage'da sonsuza dek takılı kalıyor ve "düzelt" düğmesi o iş için hep reddediyordu;
      // ayrıca uzun pencerede operatör "devam et" derse sonuç senaryoyu ezip akışı geri sarıyordu.
      // Durum makinesine taşınınca üçü de kendiliğinden çözülür: retry/soğuma mekanizması
      // devreye girer, worker ölümünde sonraki tik kaldığı yerden devam eder (Claude tekrarı
      // kredi değil zaman maliyeti) ve durum SENARYO_DUZELTILIYOR olduğu için başka hiçbir
      // adım araya giremez.
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "GEMINI_ONAY_BEKLIYOR") { cevapla({ ok: false, hata: "bekleyen Gemini onayı yok" }); return; }
      j.durum = "SENARYO_DUZELTILIYOR";
      j.deneme = 0;
      j.buyukDeneme = 0;
      j.hata = null;
      await state.kaydet(j);
      const duzeltSaglayici = await saglayici.saglayiciAl("senaryo");
      await log.bilgi("SENARYO_DUZELTILIYOR", `düzeltme kuyruğa alındı — ${saglayici.saglayiciEtiketi(duzeltSaglayici)}'ye gönderiliyor`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "konuYenile") {
      // "↻ Farklı fikirler": öncekilerden farklı 15 yeni fikir iste. Şimdiye dek gösterilen tüm
      // başlıkları biriktirip (job.gosterilen_konular) Claude'a yasaklat → tekrar gelmesin.
      try {
        const oneriler = await topicStep.yenile(msg.id, adimRuntime);
        cevapla({ ok: true, oneriler });
      } catch (e) {
        await log.hata("ONAY_BEKLIYOR_KONU", "yenileme hatası: " + String(e && e.message || e), { jobId: msg.id });
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "gorselKullanimi") {
      const j = await state.bul(msg.id);
      const idx = Number(msg.indeks);
      const kilitliDurum = !!j && MONTAJ_DURUMLARI.includes(j.durum);
      if (!j || !Number.isInteger(idx) || idx < 0 || idx >= (j.gorsel_promptlar || []).length) {
        cevapla({ ok: false, hata: "gorsel bulunamadi" });
      } else if (calisiyor.has(j.id) || kilitliDurum) {
        cevapla({ ok: false, hata: "aktif adim biterken storyboard degistirilemez; biraz sonra tekrar dene" });
      } else {
        const haric = new Set((j.gorsel_haric || []).map(Number));
        if (msg.kullan === false) haric.add(idx); else haric.delete(idx);
        if (haric.size >= j.gorsel_promptlar.length) {
          cevapla({ ok: false, hata: "en az bir gorsel render icin secili kalmali" });
        } else {
          j.gorsel_haric = [...haric].sort((a, b) => a - b);
          j.medya_degisti = true;
          montajTuruYenile(j);
          if (j.durum === "TAMAM") { j.durum = "ONAY_BEKLIYOR_VIDEO"; j.final_video = null; }
          await state.kaydet(j);
          await log.bilgi("STORYBOARD", `gorsel ${idx + 1} ${msg.kullan === false ? "kullanim disi" : "yeniden aktif"}`, { jobId: j.id });
          cevapla({ ok: true, haric: j.gorsel_haric });
        }
      }
    } else if (msg.tip === "gorselDegistir" || msg.tip === "gorselDegistirToplu") {
      // v0.24: bu işlem artık mesaj handler'ında koşmuyor; GORSEL_DEGISTIRME durum makine
      // adımına taşındı. Handler yalnızca isteği doğrular, state'e yazar ve tik'i tetikler.
      // Böylece worker ölümüne karşı dayanıklı (op-lease korunur) ve global kilit gerekmez.
      // Toplu istek (indeksler) aynı kuyruğa girer; adım kareleri ana üretim gibi 3'erli gruplarla
      // gönderir. Eskiden MCP kareleri tek tek gönderip her birini bekliyordu (kare başı ~1-1,5 dk).
      const j = await state.bul(msg.id);
      const ham = msg.tip === "gorselDegistirToplu" ? (Array.isArray(msg.indeksler) ? msg.indeksler : []) : [msg.indeks];
      const indeksler = [...new Set(ham.map(Number))];
      const kilitliDurum = !!j && MONTAJ_DURUMLARI.includes(j.durum);
      const bulunmayan = j && j.gorsel_promptlar ? indeksler.filter((i) => !Number.isInteger(i) || !j.gorsel_promptlar[i]) : indeksler;
      const hazirOlmayan = j ? indeksler.filter((i) => i >= Number(j.flow_index || 0)) : [];
      if (!j || !indeksler.length || bulunmayan.length) {
        cevapla({ ok: false, hata: "gorsel promptu bulunamadi" + (indeksler.length > 1 && bulunmayan.length ? ": kare " + bulunmayan.map((i) => i + 1).join(", ") : "") });
      } else if (calisiyor.has(j.id) || kilitliDurum || j.durum === "GORSEL_DEGISTIRME" || hazirOlmayan.length) {
        // Fren çekiliyken (uzantı yeniden yüklendi) yarıda kalan yenileme kendiliğinden bitmez:
        // bekleyen taraf "meşgul" diye beklemesin, ilerletmesi gerektiğini bilsin.
        const fren = j.durum === "GORSEL_DEGISTIRME" && await yasam.duraklatildiMi()
          ? " — akış DURAKLATILMIŞ (uzantı yeniden yüklendi), önceki yenileme ilerlet ile sürer" : "";
        cevapla({ ok: false, hata: "bu kare henuz hazir degil veya akis su anda mesgul" + (indeksler.length > 1 && hazirOlmayan.length ? " (henüz üretilmemiş: kare " + hazirOlmayan.map((i) => i + 1).join(", ") + ")" : "") + fren });
      } else if (j.op) {
        cevapla({ ok: false, hata: "yarida kalmis bir islem var; once ↻ ile durumu netlestir" });
      } else {
        j.gorsel_degistir_kuyruk = indeksler;
        j.gorsel_degistir_idx = indeksler[0];
        // İstek kimliği Flow işlem kaydının anahtarına girer (bkz. degistirIslemId).
        j.gorsel_degistir_istek = Date.now();
        j.gorsel_degistir_sonuc = { istek: j.gorsel_degistir_istek, istenen: indeksler.map((i) => i + 1), yenilenen: [] };
        delete j.gorsel_degistir_bekleyen;
        // donDurum: TAMAM'daki iş → onay kapısına geri çekilir (final_video geçersiz).
        j.gorsel_degistir_sonra = j.durum === "TAMAM" ? "ONAY_BEKLIYOR_VIDEO" : j.durum;
        j.durum = "GORSEL_DEGISTIRME";
        j.hata = null;
        await state.kaydet(j);
        await log.bilgi("GORSEL_DEGISTIRME", indeksler.length === 1
          ? `gorsel ${indeksler[0] + 1} yeniden üretim kuyruğa alındı`
          : `${indeksler.length} kare yeniden üretim kuyruğa alındı (${FLOW_GRUP}'erli gruplar): ${kareListesi(indeksler)}`, { jobId: j.id });
        cevapla({ ok: true, istek: j.gorsel_degistir_istek, adet: indeksler.length });
        ilerlet();
      }
    } else if (msg.tip === "gorselPromptEkle") {
      // v0.24: Claude çağrısı (dakikalar) mesaj handler'ından EK_GORSEL_YAZILIYOR adımına taşındı.
      // Handler yalnızca isteği doğrular, adet'i yazar ve tik'i tetikler.
      const j = await state.bul(msg.id);
      const kilitliDurum = !!j && MONTAJ_DURUMLARI.includes(j.durum);
      if (!j || !j.senaryo) {
        cevapla({ ok: false, hata: "senaryo hazir olmadan yeni sahne eklenemez" });
      } else if (calisiyor.has(j.id) || kilitliDurum || j.durum === "EK_GORSEL_YAZILIYOR") {
        cevapla({ ok: false, hata: "akis su anda mesgul; aktif adim bitince tekrar dene" });
      } else if (!ekSahneEklenebilir(j)) {
        // Başlık/prompt onayı beklenirken eklemek o kapıları atlayıp onaysız Flow kredisi harcardı.
        cevapla({ ok: false, hata: "yeni sahne ancak görseller üretildikten sonra eklenebilir" });
      } else {
        const adet = Math.min(20, Math.max(1, Math.round(Number(msg.adet) || 10)));
        const carpan = visualStep.promptCarpani(j);
        j.ek_gorsel_adet = adet;
        j.durum = "EK_GORSEL_YAZILIYOR";
        j.hata = null;
        await state.kaydet(j);
        await log.bilgi("EK_GORSEL_YAZILIYOR", `${adet * carpan} kare (${adet} prompt x${carpan}) kuyruğa alındı`, { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      }
    } else if (msg.tip === "gorselCapaYenile") {
      const j = await state.bul(msg.id);
      const kilitliDurum = !!j && MONTAJ_DURUMLARI.includes(j.durum);
      if (!j || !j.senaryo) {
        cevapla({ ok: false, hata: "senaryo hazir olmadan çapa yazılamaz" });
      } else if (!Array.isArray(j.gorsel_promptlar) || !j.gorsel_promptlar.length) {
        cevapla({ ok: false, hata: "görsel promptları yok" });
      } else if (calisiyor.has(j.id) || kilitliDurum) {
        cevapla({ ok: false, hata: "aktif adim biterken çapa yenilenemez; biraz sonra tekrar dene" });
      } else {
        try {
          const sag = await saglayici.saglayiciAl("gorselPrompt");
          const ctx = await jobContext.olustur(j);
          const temel = gorselPromptTemeli(j.gorsel_promptlar, visualStep.promptCarpani(j));
          await log.bilgi("GORSEL_CAPA", `${temel.promptlar.length} temel prompt için çapa yeniden yazılıyor (${saglayici.saglayiciEtiketi(sag)})`, { jobId: j.id });
          const r = await claude.gorselCapalariYenile(j.senaryo, temel.promptlar, ctx);
          const yeniCapalar = temel.genislet(r.capalar || []);
          if (yeniCapalar.length !== j.gorsel_promptlar.length) {
            cevapla({ ok: false, hata: `çapa sayısı prompt sayısıyla eşleşmedi (${yeniCapalar.length}/${j.gorsel_promptlar.length})` });
            return;
          }
          j.gorsel_capalar = yeniCapalar;
          delete j.scene_plan;
          delete j.scene_plan_hatasi;
          delete j.scene_plan_onarildi;
          delete j.scene_plan_kaynak;
          montajTuruYenile(j);
          j.final_video = null;
          await state.kaydet(j);
          await log.basari("GORSEL_CAPA", `${j.gorsel_capalar.length} çapa yenilendi; görsel promptları korunuyor`, { jobId: j.id });
          cevapla({ ok: true, capa: j.gorsel_capalar.length, temel: temel.promptlar.length, saglayici: sag });
        } catch (e) {
          await log.hata("GORSEL_CAPA", "çapa yenileme hatası: " + String(e && e.message || e), { jobId: j.id });
          cevapla({ ok: false, hata: String(e && e.message || e) });
        }
      }
    } else if (msg.tip === "kredi") {
      try { cevapla({ ok: true, kalan: await ses.kredi() }); }
      catch (e) { cevapla({ ok: false, hata: String(e && e.message || e) }); }
    } else if (msg.tip === "analyticsCek") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      cevapla(await analyticsGuncelle(j, { force: !!msg.force, forceWrite: !!msg.force }));
    } else if (msg.tip === "jobBitir") {
      // İş bitmese bile TAMAM say: CapCut'ta elle export edildi, sonuç başka yoldan alındı ya da
      // operatör kalan adımları istemiyor. Medya ve metinler korunur, akış bir daha dokunmaz.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      if (j.durum === "TAMAM" || j.durum === "IPTAL") { cevapla({ ok: false, hata: "iş zaten bitmiş" }); return; }
      if (MONTAJ_DURUMLARI.includes(j.durum) && j.render_asama && !["export_bekliyor", "tamam"].includes(j.render_asama)) {
        cevapla({ ok: false, hata: "CapCut projesi kuruluyor (medya yükleniyor) — önce \"Render'ı durdur\" de, sonra bitir" }); return;
      }
      if (calisiyor.has(j.id)) {
        // Bir adım şu an bu işi elinde tutuyor (Flow grubu, ses yoklaması): doğrudan yazarsak
        // adımın sonundaki kayıt durumumuzu ezer. Bayrak bırakılır; tik, adım biter bitmez bitirir.
        j.bitir_istendi = true;
        await state.kaydet(j);
        cevapla({ ok: true, beklemede: true });
        return;
      }
      await isiBitir(j, kararVeren(msg));
      cevapla({ ok: true });
    } else if (msg.tip === "jobIptal") {
      await state.sil(msg.id);
      try { await gorseldb.jobSil(msg.id); } catch (e) {}
      cevapla({ ok: true });
    } else if (msg.tip === "ayarPatch") {
      // Ekranlar yalnızca DEĞİŞEN ayarları gönderir; state.ayarPatch tek kuyruktan geçirip
      // alan bazlı birleştirir. Ekranların nesneyi kendileri kurup yazması, birbirlerinin
      // (ve Prompt Merkezi'nin) alanlarını siliyordu.
      const yama = msg.yama;
      if (!yama || typeof yama !== "object" || Array.isArray(yama)) {
        cevapla({ ok: false, hata: "ayarPatch: yama nesnesi gerekli" });
        return;
      }
      await state.ayarPatch(yama);
      // Bağlantılar "Kaydet" (kanalaYaz): kanal bölümleri aktif kanalın diskine de yazılır. Yazılmasa
      // diskten gelen profil (önbellek) yerel değeri ezer ve kayıt etkisiz görünürdü. Disk kopyası
      // önbellek + yamadan kurulur: yalnız değiştirilen alanlar değişir, diskteki diğerleri korunur.
      let kanalUyari;
      if (msg.kanalaYaz) {
        try {
          const aktif = await kanalIstemci.aktifKanal();
          const bolumler = kanalBolumleri(yama);
          if (aktif && Object.keys(bolumler).length) {
            const ham = await state.hamAyarlar();
            const onbellek = ham && ham.kanalOnbellek && typeof ham.kanalOnbellek === "object" ? ham.kanalOnbellek : {};
            const disk = {};
            for (const [alan, deger] of Object.entries(bolumler)) disk[alan] = birlestir(onbellek[alan], deger);
            await kanalIstemci.profilKaydet(aktif, disk);
          }
        } catch (e) {
          kanalUyari = "kanal diskine yazılamadı: " + String((e && e.message) || e);
          await log.uyari("KANAL", kanalUyari);
        }
      }
      // Dashboard'da girilen anahtar diske de yazılır (tek kaynak disk). Hata kaydı engellemez:
      // anahtar önbellekte durur, operatör uyarıyı görür.
      let anahtarUyari;
      if (anahtarlar.yamadaGizliVar(yama)) {
        try { await anahtarlar.diskeYaz(yama); }
        catch (e) {
          anahtarUyari = "anahtar diske yazılamadı: " + String((e && e.message) || e);
          await log.uyari("ANAHTAR", anahtarUyari);
        }
      }
      cevapla({ ok: true, anahtarUyari, kanalUyari });
    } else if (msg.tip === "onerileriTemizle") {
      // Kanal değişiminde çağrılıyor. İşlerin kendi gosterilen_konular listesine
      // DOKUNULMUYOR: onlar o işin geçmişi, kanalla ilgisi yok.
      const adet = await state.onerileriTemizle();
      await log.bilgi("SIRADA", `önerilmiş konu listesi temizlendi (${adet} başlık) — yeni kanal için temiz sayfa`, {});
      cevapla({ ok: true, adet });
    } else if (msg.tip === "kanalListe") {
      // Helper kapalıysa liste boş döner — hata değil, bilgi eksikliği (capcutKatalog ile aynı desen).
      try {
        cevapla({ ok: true, kanallar: await kanalIstemci.listele(), aktif: await kanalIstemci.aktifKanal() });
      } catch (e) {
        cevapla({ ok: true, kanallar: [], aktif: await kanalIstemci.aktifKanal(), hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "kanalYukle") {
      // Diskten oku. Hata BURADA yutulmaz: operatör "yükle"ye bastıysa sonucu görmeli,
      // yoksa klasörde yaptığı düzenlemenin neden etki etmediği görünmez kalır.
      try {
        if (msg.kanal) await kanalIstemci.aktifKanalSec(msg.kanal);
        const profil = await kanalIstemci.profilYenile(msg.kanal);
        try { await anahtarlar.senkronEt(msg.kanal); } catch (e) { /* uyarısını kendi yazar */ }
        cevapla({ ok: true, alanlar: Object.keys(profil.format || {}).length, promptlar: Object.keys(profil.promptlar || {}).length });
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "mcpAnaliz") {
      // MCP "analiz" aracı: YouTube Analytics/Data/Reporting API, yalnız okuma. Rakam döner, jeton dönmez.
      // Tutma düşüşleri, videoya bağlı işin kelime zamanlarıyla cümleye eşlenir.
      try {
        const kelimeZamanlari = async (videoId, baslik) => {
          const is = (await state.tumJoblar()).find((x) => x.youtube_video_id === videoId);
          if (is && Array.isArray(is.kelime_zamanlari) && is.kelime_zamanlari.length) return is.kelime_zamanlari;
          // İş uzantıdan temizlendiyse (ya da video kimliği hiç eşlenmediyse) diskteki arşivde
          // başlıkla eşlenir; A/B/C varyantları da sayılır (yayındaki başlık kazanan varyant olabilir).
          if (!baslik) return null;
          try {
            const kanal = await kanalIstemci.aktifKanal();
            const n = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
            const hedef = n(baslik);
            const ad = (await kanalIstemci.gecmisAl(kanal)).find((d) => d.kelime_zamanlari_var
              && [d.baslik, d.konu, ...(d.baslik_paketleri || []).map((p) => p.baslik)].some((t) => t && n(t) === hedef));
            return ad ? await kanalIstemci.isKelimeZamanlariAl(kanal, ad.arsiv_klasor) : null;
          } catch (e) { return null; }
        };
        const sonuc = await analizMotoru.analiz({ tur: msg.tur, videoId: msg.videoId, pencere: msg.pencere, taze: !!msg.taze }, {
          analytics: youtubeAnalytics.googleAnalyticsClient(), data: youtubeAnalytics.youtubeDataClient(),
          reporting: youtubeAnalytics.youtubeReportingClient(), reachJobId: () => reachJobIdAl(), kelimeZamanlari,
          onbellekAnahtari: await kanalIstemci.aktifKanal(),
        });
        cevapla({ ok: true, sonuc });
      } catch (e) {
        cevapla({ ok: false, hata: String((e && e.message) || e) });
      }
    } else if (msg.tip === "mcpProfilYenile") {
      // MCP profil_yenile: diskteki kanal profilini yükle (dashboard "yükle" ile aynı); is_id
      // verilirse işin sabitlenmiş profilini de canlıya çek. İş adım çalıştırırken değiştirilmez:
      // adım eski snapshot'la kaydedip yenisini ezerdi.
      try {
        const profil = await kanalIstemci.profilYenile();
        const cevap = { ok: true, kanal: await kanalIstemci.aktifKanal(), alanlar: Object.keys(profil.format || {}).length, promptlar: Object.keys(profil.promptlar || {}).length };
        if (msg.id) {
          const j = await state.bul(msg.id);
          if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
          if (calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ ok: false, hata: "iş şu an bir adım çalıştırıyor; bitince tekrar dene" }); return; }
          const r = await state.jobProfiliniTazele(j);
          if (r.degisti) {
            await state.kaydet(j);
            await log.bilgi(j.durum, "kanal profili diskten tazelendi; sonraki adımlar yeni kuralları kullanır", { jobId: j.id });
          }
          cevap.is_profili = r.degisti ? "güncellendi" : "değişmedi: " + r.sebep;
        }
        cevapla(cevap);
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "kanalKaydet") {
      try {
        const dizin = await kanalIstemci.profilKaydet(msg.kanal, msg.ayarlar || {});
        await log.bilgi("SIRADA", "kanal profili diske yazıldı: " + dizin, {});
        cevapla({ ok: true, dizin });
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "capcutKatalog") {
      // Ekran token taşımıyor; istek buradan geçiyor. Helper kapalıysa liste boş döner ve
      // dashboard "Varsayılan" dışında seçenek göstermez — hata değil, bilgi eksikliği.
      try {
        const k = await capcut.katalog();
        cevapla({ ok: true, metinAnimasyonu: (k && k.metinAnimasyonu) || [] });
      } catch (e) {
        cevapla({ ok: true, metinAnimasyonu: [], hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "jobPatch") {
      // İş düzenleme ekranı yalnızca DEĞİŞEN alanları gönderir. Burada state.kaydet() üzerinden
      // yazıyoruz ki arka planın bu arada güncellediği alanlar (durum, flow_index, ses_task_id...)
      // ekranın elindeki bayat kopyayla ezilmesin. Kurallar jobDuzenlemesiUygula() içinde:
      // diskten gelen (Claude Code) düzenlemeler de AYNI kurallardan geçer.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const r = jobDuzenlemesiUygula(j, msg.degisiklikler || {});
      if (!r.ok) { cevapla({ ok: false, hata: r.hata }); return; }
      await state.kaydet(j);
      await log.bilgi(j.durum, "iş ekranından düzenlendi: " + r.yazilan.join(", "), { jobId: j.id });
      cevapla({ ok: true, yazilan: r.yazilan });
    } else if (msg.tip === "mcpGorselKaydet") {
      // Görsel onayında Claude kareleri GÖRSÜN: ses kredisi harcanmadan önce yanlış yazı,
      // yanlış sembol yakalansın. Kareler küçültülüp iş klasörüne yazılır, yolları döner.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const kanalAd = state.jobKanalId(j) || await kanalIstemci.aktifKanal();
      if (!kanalAd) { cevapla({ ok: false, hata: "kanal seçilmemiş; kareler iş klasörüne yazılamaz" }); return; }
      const klasor = kanalIstemci.isKlasorAdi(j);
      const kayitlar = (await gorseldb.jobGorselleri(j.id, j.image_generation ?? null))
        .filter((r) => r.tur !== "ses" && r.blob).sort((a, b) => Number(a.idx) - Number(b.idx));
      const istenen = Array.isArray(msg.indeksler) && msg.indeksler.length ? new Set(msg.indeksler.map(Number)) : null;
      const genislik = Math.min(2048, Math.max(256, Number(msg.genislik) || 1024));
      const dosyalar = [];
      const hatalar = [];
      for (const r of kayitlar) {
        const idx = Number(r.idx);
        if (istenen && !istenen.has(idx)) continue;
        try {
          const blob = await mcpKopru.kareyiKucult(r.blob, genislik);
          dosyalar.push({ sira: idx + 1, yol: await kanalIstemci.isGorseliYaz(kanalAd, klasor, mcpKopru.kareDosyaAdi(idx, blob), blob) });
        } catch (e) { hatalar.push(`kare ${idx + 1}: ${(e && e.message) || e}`); }
      }
      const varOlan = new Set(kayitlar.map((r) => Number(r.idx)));
      const eksik = (istenen ? [...istenen] : (j.gorsel_promptlar || []).map((_, i) => i)).filter((i) => !varOlan.has(i)).map((i) => i + 1);
      cevapla({ ok: dosyalar.length > 0 || !hatalar.length, dosyalar, eksik, hatalar: hatalar.slice(0, 20),
        hata: !dosyalar.length && hatalar.length ? hatalar[0] : undefined });
    } else if (msg.tip === "mcpKapakKaydet") {
      // Claude üretilen kapakları GÖRSÜN: depodaki kapak kayıtları iş klasörüne kapak-<paket>-<üretim>.jpg
      // olarak yazılır (A/B/C = başlık paketi sırası). Kredi harcamaz, yalnız okur.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const kanalAd = state.jobKanalId(j) || await kanalIstemci.aktifKanal();
      if (!kanalAd) { cevapla({ ok: false, hata: "kanal seçilmemiş; kapaklar iş klasörüne yazılamaz" }); return; }
      const klasor = kanalIstemci.isKlasorAdi(j);
      const kayitlar = (await gorseldb.kapaklar(j.id)).filter((k) => k.blob);
      const sonUretim = kayitlar.reduce((m, k) => Math.max(m, Number((k.meta && k.meta.uretim) || Math.floor(Number(k.sira) / 100) || 0)), 0);
      const dosyalar = [];
      const hatalar = [];
      for (const k of kayitlar) {
        const uretim = Number((k.meta && k.meta.uretim) || Math.floor(Number(k.sira) / 100) || 0);
        if (!msg.tumu && uretim !== sonUretim) continue;
        const paket = Number((k.meta && k.meta.paket) ?? (Number(k.sira) % 100));
        try {
          const blob = await mcpKopru.kareyiKucult(k.blob, Math.min(2048, Math.max(256, Number(msg.genislik) || 1280)));
          const ad = `kapak-${"ABC"[paket] || "X"}-${uretim}.jpg`;
          dosyalar.push({ paket: "ABC"[paket] || String(paket + 1), uretim, yol: await kanalIstemci.isGorseliYaz(kanalAd, klasor, ad, blob) });
        } catch (e) { hatalar.push(`kapak ${"ABC"[paket] || paket + 1}: ${(e && e.message) || e}`); }
      }
      cevapla({ ok: dosyalar.length > 0 || !hatalar.length, dosyalar, hatalar: hatalar.slice(0, 10),
        durum: (j.kapak_uretim && j.kapak_uretim.durum) || null, hata: !dosyalar.length ? (hatalar[0] || "henüz üretilmiş kapak yok") : undefined });
    } else if (msg.tip === "mcpKisiKarti") {
      // Videoya özel geçici kişi kartı (2026-10-24, MCP kisi_karti): kanalın karakterler.json'unda
      // olmayan, bu videoya özgü kişi (kör adam, Müsrif Oğul, Naaman). MUD'da kör adam her karede
      // başka biri çıktı. İşe yazılır ve promptlara uygulanır: üretilmemiş karelere her zaman,
      // üretilmişlere yalnız istenirse (o kareler bayat işaretlenir; gorsel_degistir ile yenilenir).
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const kisiler = { ...((j.gecici_karakterler && j.gecici_karakterler.kisiler) || {}) };
      for (const ad of Array.isArray(msg.sil) ? msg.sil : []) delete kisiler[String(ad)];
      const hatalar = [];
      for (const [ad, t] of Object.entries(msg.kisiler && typeof msg.kisiler === "object" ? msg.kisiler : {})) {
        const kart = String((t && t.kart) || "").replace(/\s+/g, " ").trim();
        if (!/^[A-Za-z][A-Za-z' -]{1,40}$/.test(ad)) { hatalar.push(ad + ": ad promptta geçtiği gibi İngilizce olmalı (harf, boşluk, kesme)"); continue; }
        if (kart.length < 10 || kart.length > 240) { hatalar.push(ad + ": kart 10-240 karakter olmalı"); continue; }
        const eslesme = (Array.isArray(t.eslesme) ? t.eslesme : []).map((x) => String(x || "").trim()).filter((x) => /^[A-Za-z][A-Za-z' -]{1,40}$/.test(x)).slice(0, 8);
        kisiler[ad] = eslesme.length ? { kart, eslesme } : { kart };
      }
      if (hatalar.length) { cevapla({ ok: false, hata: hatalar.join(" · ") }); return; }
      j.gecici_karakterler = { kisiler };
      const uygulanan = [], uretilmis = [];
      if (Array.isArray(j.gorsel_promptlar) && j.gorsel_promptlar.length) {
        const ctxK = await jobContext.olustur(j);
        const z = promptZenginlestir.promptlariZenginlestir(j.gorsel_promptlar,
          { karakterler: promptZenginlestir.karakterleriBirlestir(ctxK.karakterler, j.gecici_karakterler) });
        const uretilen = Number(j.flow_index || 0);
        const yeni = j.gorsel_promptlar.map((p, i) => {
          if (z.promptlar[i] === p) return p;
          if (i < uretilen && !msg.uretilmislereDe) { uretilmis.push(i + 1); return p; }
          uygulanan.push(i + 1);
          return z.promptlar[i];
        });
        if (uygulanan.length) {
          const r = jobDuzenlemesiUygula(j, { gorsel_promptlar: yeni, gorsel_capalar: Array.isArray(j.gorsel_capalar) ? j.gorsel_capalar : [] });
          if (!r.ok) { cevapla({ ok: false, mesgul: !!r.mesgul, hata: r.hata }); return; }
        }
      }
      await state.kaydet(j);
      await log.bilgi(j.durum, `geçici kişi kartı: ${Object.keys(kisiler).join(", ") || "yok"} · ${uygulanan.length} karede uygulandı`
        + (uretilmis.length ? ` · ${uretilmis.length} üretilmiş karede bekliyor` : ""), { jobId: j.id });
      cevapla({ ok: true, kisiler: Object.keys(kisiler), uygulanan_kare: uygulanan, uretilmis_kareler: uretilmis });
    } else if (msg.tip === "mcpDuzenle") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const cozum = diskDuzenleme.duzenlemeyiCoz(msg.icerik, j);
      if (!cozum.ok) { cevapla({ ok: false, hata: cozum.hata }); return; }
      if (cozum.iceAktar) { cevapla({ ok: false, hata: "gorsel_ice_aktar yalnız iş klasörüne bırakılan duzenle.json ile yapılır (dosyalar ice-aktar/ klasöründen okunur)" }); return; }
      const r = jobDuzenlemesiUygula(j, cozum.degisiklikler, { bayatIsaretleme: cozum.bayatIsaretleme });
      if (!r.ok) { cevapla({ ok: false, mesgul: !!r.mesgul, hata: r.hata || "akış bu iş üzerinde çalışıyor; birazdan tekrar dene" }); return; }
      await state.kaydet(j);
      const ozet = cozum.ozet.join(" · ") + (cozum.not ? ` — not: ${cozum.not}` : "");
      const bayat = cozum.bayatIsaretleme === false ? 0 : (r.degisenPromptlar || []).length;
      await log.basari(j.durum, "Claude düzenledi: " + ozet + (bayat ? ` · ${bayat} görsel bayat işaretlendi` : cozum.bayatIsaretleme === false && (r.degisenPromptlar || []).length ? ` · ${r.degisenPromptlar.length} prompt değişti, mevcut kareler kabul edildi` : ""), { jobId: j.id });
      cevapla({ ok: true, ozet, bayat_gorsel: bayat, kabul_edilen_kare: cozum.bayatIsaretleme === false ? (r.degisenPromptlar || []).length : 0 });
    } else if (msg.tip === "artifactYenile") {
      // Kullanıcı "Buradan yeniden üret" dedi: iş ilgili duruma geri atılır,
      // stale flag'ler temizlenir. Kredi harcayan adımlar yine onay kapısından geçer.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const dan = String(msg.dan || "");
      const hedefDurum = ARTIFACT_YENILE_DURUM[dan];
      if (!hedefDurum) { cevapla({ ok: false, hata: "bilinmeyen artifact: " + dan }); return; }
      if (calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" }); return; }
      // Hedef bu işin akışında yoksa (araştırmasız kanalda "research", Shorts alt işinde senaryo)
      // durum atanır, sonraki tik "tanınmayan durum" ile HATA'ya çeker; yenidenDene aynı duruma
      // dönüp yine HATA verir. adimaDon ile aynı kapı.
      if (!hedefAkistaMi(j, hedefDurum)) {
        cevapla({ ok: false, hata: "bu iş akışında o adım yok: " + dan + " (" + hedefDurum + ")" });
        return;
      }
      // Açıklama bölümleri SRT'den çıkarır; sesten önceki bir işi ACIKLAMA'ya atmak seslendirmeyi
      // atlatırdı (MCP aciklama_yenile, 2026-10-26).
      if (dan === "aciklama" && !altyaziyaDonulebilir(j)) {
        cevapla({ ok: false, hata: "ses ve altyazı hazır olmadan açıklama yeniden üretilemez" });
        return;
      }

      // Artifact-özel sıfırlama.
      if (dan === "ses") {
        delete j.ses_task_id; delete j.ses_url; delete j.altyazi_srt; delete j.altyazi_url;
        delete j.ses_bekleme_sonu; delete j.altyazi_bekleme_sonu; delete j.altyazi_kurtarma_sonu; delete j.ses_zaman_asimi; delete j.altyazi_istendi; delete j.altyazi_son_istek;
        delete j.kelime_zamanlari;
        delete j.altyazi_kaynak_mod;
        delete j.anlatim;
        // Ses değişecek → render önbelleği geçersiz.
        montajTuruYenile(j);
        j.final_video = null;
      } else if (dan === "mp4") {
        j.final_video = null;
        // "Videoyu yeniden üret" = sahne planını da tazele. ↺ (montajaDon) ise önbelleği
        // korur — o yol hızlı yeniden kurma içindir. Eşleştirmeyi beğenmediyse kullanıcının
        // yeni bir plan isteyebileceği yol burasıdır.
        delete j.scene_plan;
      } else if (dan === "gorselPromptlar") {
        j.gorsel_promptlar = []; j.gorsel_capalar = []; j.flow_index = 0;
        delete j.flow_bekleyen; delete j.flow_x2;
        // Eski indeks haritası geçersiz — yeni prompta göre sıfırdan yazılacak.
        j.video_urller = [];
        if (j.artifacts && j.artifacts.images) j.artifacts.images = {};
        // Generation artır: eski blob'lar silinmez (kredi harcanmış asset = korunur).
        // montajla() sadece aktif generation'ı okur → kısmi regen karışması önlenir.
        j.image_generation = (Number(j.image_generation) || 0) + 1;
        // Storyboard indeks semantiği sıfırlanıyor: eski haric ve revizyon listesi geçersiz.
        j.gorsel_haric = [];
        j.gorsel_revizyonlar = {};
        // Yeni görseller üretilecek → render önbelleği geçersiz.
        montajTuruYenile(j);
        j.final_video = null;
      } else if (dan === "gemini") {
        j.gemini_notu = null; j.gemini_karar = null;
      } else if (dan === "baslik") {
        j.baslik_onerileri = null; j.baslik_paketleri = null;
        delete j.secilen_basliklar;
      } else if (dan === "aciklama") {
        // Açıklama SRT'den bölüm çıkarır; ses/altyazı korunur, yalnızca metin yeniden yazılır.
        delete j.aciklama; delete j.bolumler;
      }

      // STALE FLAG'LERİ BURADA TEMİZLEME — yalnızca başarılı uretildi() temizler.
      // Erken temizlemek: "ses stale=false" ama GenAIPro hata → eski blob, yanlış metadata.
      if (j.external_ai) { delete j.external_ai_wait; j.external_ai_revision = (j.external_ai_revision || 0) + 1; j.claude_senaryo_hash = null; }
      j.durum = hedefDurum;
      j.hata = null;
      j.onayIstendi = false;
      await state.kaydet(j);
      await log.bilgi(dan, `yeniden üretim başlatıldı: ${dan} → ${hedefDurum}`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "artifactKurtar") {
      // Metadata drift kurtarma - Flow kredisi HARCANMAZ, gorsel yeniden uretilmez.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "is bulunamadi" }); return; }
      if (calisiyor.has(j.id) || MONTAJ_DURUMLARI.includes(j.durum)) {
        cevapla({ ok: false, hata: "akis su anda mesgul; aktif adim bitince tekrar dene" }); return;
      }
      if (!j.gorsel_promptlar || !j.gorsel_promptlar.length) {
        cevapla({ ok: false, hata: "gorsel prompt listesi bos; kurtaracak bir sey yok" }); return;
      }
      await log.bilgi("ARTIFACT_KURTAR", `metadata reconcile baslatildi (${j.gorsel_promptlar.length} prompt, gen=${j.image_generation ?? "legacy"})`, { jobId: j.id });
      const { onarilanlar, eksikler } = await artifact.reconcileGorseller(j);
      if (eksikler.length) {
        await log.uyari("ARTIFACT_KURTAR", `${eksikler.length} indekste blob eksik: [${eksikler.join(", ")}]`, { jobId: j.id });
        await state.kaydet(j);
        cevapla({ ok: false, hata: `${eksikler.length} gorsel IndexedDB'de bulunamadi (indeks: ${eksikler.join(", ")}). Bu gorseller gercekten yeniden uretilmeli.`, onarilanlar, eksikler });
        return;
      }
      const { guncel, neden } = artifact.renderGirdileriGuncelMi(j);
      if (!guncel) {
        await log.hata("ARTIFACT_KURTAR", `reconcile sonrasi hala guncel degil: ${neden}`, { jobId: j.id });
        await state.kaydet(j);
        cevapla({ ok: false, hata: `Onarim tamamlandi ama freshness guard hala gecilemiyor: ${neden}`, onarilanlar, eksikler });
        return;
      }
      await state.kaydet(j);
      await log.basari("ARTIFACT_KURTAR", `${onarilanlar.length} indeks onarildi, freshness guard gecti`, { jobId: j.id });
      cevapla({ ok: true, onarilanlar, eksikler });
    } else if (msg.tip === "renderIptal") {
      // Süren montajı yarıda kes. Krediyle alakası yok: görsel/ses IndexedDB'de duruyor,
      // yalnızca ffmpeg süreçleri öldürülür. Bayrak kill'den ÖNCE yazılır — /tamamla isteği
      // hemen patlayacağı için tik'in catch'i bayrağı hazır bulmalı, yoksa hata sayıp tekrar dener.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      if (!MONTAJ_DURUMLARI.includes(j.durum)) { cevapla({ ok: false, hata: "render sürmüyor" }); return; }
      j.render_iptal = true;
      await state.kaydet(j);
      // Tek motor CapCut: öldürülecek ffmpeg süreci yok, iş operatörün Export'una bakıyordu.
      // Bayrak sonraki tikte tüketilir, iş altyazı seçimine döner (medya korunur).
      await log.uyari("FFMPEG_MONTAJ", "CapCut export beklemesi durduruldu → altyazı seçimine dönülüyor", { jobId: j.id });
      cevapla({ ok: true });
    } else if (msg.tip === "shortsYaz") {
      // SHORTS — 1. aşama: yalnız METİN. Kredi harcamaz (LLM). Taslaklar uzun videonun işine
      // yazılır; alt işler (dikey görsel, ses, render) sonraki aşamada bu taslaklardan açılır.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      if (j.durum !== "TAMAM") { cevapla({ ok: false, hata: "Shorts uzun video tamamlandıktan sonra üretilir" }); return; }
      if (!String(j.senaryo || "").trim()) { cevapla({ ok: false, hata: "işte metin yok" }); return; }
      if (j.shorts_yaziliyor && Date.now() - Number(j.shorts_yaziliyor) < 10 * 60 * 1000) {
        cevapla({ ok: false, hata: "Shorts metinleri zaten yazılıyor" }); return;
      }
      const adet = Math.min(5, Math.max(1, Number(msg.adet) || 3));
      j.shorts_yaziliyor = Date.now();
      await state.kaydet(j);
      cevapla({ ok: true, basladi: true });
      try {
        const ctx = await jobContext.olustur({ ...j, channelSnapshot: await state.sonradanIslemSnapshotu(j) });
        const secilen = await saglayici.saglayiciAl("shorts");
        const adapter = claude;
        await log.bilgi("SHORTS", `${adet} Shorts metni ${saglayici.saglayiciEtiketi(secilen)}'den isteniyor`, { jobId: j.id });
        const f = ctx.format || {};
        const min = Number(f.shortsKelimeMin) || 110, max = Number(f.shortsKelimeMax) || 140;
        // Kapanışı MODEL YAZMAZ, kod ekler: iki üretimde de model kanal cümlesini değiştirdi.
        const kapanis = promptlar.shortsKapanisCumlesi(f);
        const taslak = (await adapter.shortsYaz(j.senaryo, j.baslik || (j.baslik_paketleri && j.baslik_paketleri[0] && j.baslik_paketleri[0].baslik) || j.konu || "", adet, ctx)).slice(0, adet)
          .map((x) => ({ ...x, metin: parsers.shortsKapanisiAyikla(x.metin, kapanis) }));
        // DENETİM TURU: ayrı çağrı, uzun metinle cümle cümle. Başarısızsa taslak kalır ama işaretlenir.
        let denetlenmis = null, denetimHatasi = null;
        try {
          await log.bilgi("SHORTS", `${taslak.length} taslak uzun metinle karşılaştırılıyor (denetim turu)`, { jobId: j.id });
          denetlenmis = await adapter.shortsDenetle(j.senaryo, taslak, ctx);
          if (denetlenmis.length !== taslak.length) throw new Error(`denetim ${denetlenmis.length} taslak döndürdü, beklenen ${taslak.length}`);
        } catch (e) { if (externalAI.bekliyorMu(e)) throw e; denetimHatasi = String((e && e.message) || e); denetlenmis = null; }
        const liste = taslak.map((t, i) => {
          const d = denetlenmis ? denetlenmis[i] : null;
          const govde = parsers.shortsKapanisiAyikla(d ? d.metin : t.metin, kapanis);
          const metin = (govde.replace(/\s+$/, "") + " " + kapanis).trim();
          const kelime = metin.split(/\s+/).filter(Boolean).length;
          return {
            baslik: (d && d.baslik) || t.baslik,
            kaynak: t.kaynak,
            metin,
            kelime,
            denetim: d ? (d.karar || "temiz") : "yapilamadi",
            denetimNotu: d ? (d.sorunlar || "") : (denetimHatasi || ""),
          };
        });
        const g = await state.bul(j.id);
        if (g) {
          g.shorts_taslaklari = {
            olusturuldu: new Date().toISOString(),
            saglayici: secilen,
            aralik: [min, max],
            kapanis,
            liste: liste.map((x) => ({ ...x, araliktaMi: x.kelime >= min && x.kelime <= max })),
          };
          delete g.shorts_yaziliyor;
          delete g.shorts_hata;
          await state.kaydet(g);
        }
        const disarida = liste.filter((x) => x.kelime < min || x.kelime > max).length;
        const duzeltilen = liste.filter((x) => x.denetim === "duzeltildi").length;
        await log.basari("SHORTS", `${liste.length} Shorts metni hazır — denetim: ${denetimHatasi ? "YAPILAMADI (" + denetimHatasi + ")" : duzeltilen + " düzeltildi, " + (liste.length - duzeltilen) + " temiz"}` + (disarida ? ` — ${disarida} tanesi ${min}-${max} kelime aralığı dışında` : ""), { jobId: j.id });
      } catch (e) {
        const g = await state.bul(j.id);
        if (g) { delete g.shorts_yaziliyor; g.shorts_hata = String((e && e.message) || e); await state.kaydet(g); }
        await log.hata("SHORTS", "Shorts metinleri yazılamadı: " + String((e && e.message) || e), { jobId: j.id });
      }
    } else if (msg.tip === "shortsIsAc") {
      // Taslaktan Shorts alt işi açar. Açılan iş görsel prompt adımından başlar; Flow kredisi
      // yine prompt onayından SONRA harcanır (mevcut onay kapısı).
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const liste = (j.shorts_taslaklari && j.shorts_taslaklari.liste) || [];
      const sira = Number(msg.sira);
      if (!Number.isInteger(sira) || !liste[sira]) { cevapla({ ok: false, hata: "Shorts taslağı bulunamadı" }); return; }
      const acik = (await state.tumJoblar()).find((x) => x.ana_is_id === j.id && x.shorts_sira === sira && !["IPTAL"].includes(x.durum));
      if (acik) { cevapla({ ok: false, hata: "bu taslak için zaten bir Shorts işi var" }); return; }
      const cocuk = await state.shortsIsiEkle(j, liste[sira], sira);
      await log.basari("SHORTS", `Shorts ${sira + 1} işi açıldı: ${cocuk.konu}`, { jobId: j.id });
      await log.bilgi("GORSEL_PROMPT", `Shorts alt işi (ana: ${j.id}) — dikey 9:16, kısa akış`, { jobId: cocuk.id });
      cevapla({ ok: true, id: cocuk.id });
      ilerlet();
    } else if (msg.tip === "kapakUret") {
      // KAPAK GÖRSELLERİ — Flow kredisi harcar, yalnız operatör düğmesiyle çalışır, otomatik
      // tekrar yok. Prompt kanal profilindeki şablondan kurulur (format.kapakGorselSablonu:
      // {UST} {ALT} {SAHNE}); kod hiçbir kanalın kapak stilini bilmez.
      // Aşamalar job.kapak_uretim.durum'a yazılır: "uretiliyor" (istek gitti, sonuç yok) →
      // "indirme_bekliyor" (URL'ler kayıtlı; tekrar basmak yalnız indirir) → "tamam" / "hata".
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const ctx = await jobContext.olustur({ ...j, channelSnapshot: await state.sonradanIslemSnapshotu(j) });
      const fmt = ctx.format || {};
      const sablon = String(fmt.kapakGorselSablonu || "").trim();
      if (!sablon) { cevapla({ ok: false, hata: "kanal profilinde kapak görsel şablonu yok (format.kapakGorselSablonu)" }); return; }
      const tumu = await state.acikJoblar();
      if (tumu.some((x) => ["FLOW_URETIM", "GORSEL_DEGISTIRME"].includes(x.durum))) {
        cevapla({ ok: false, hata: "Flow şu an video kareleri üretiyor; o bitince kapak üret" }); return;
      }
      const onceki = j.kapak_uretim || {};
      if (onceki.durum === "uretiliyor" && !msg.zorla) {
        cevapla({ ok: false, belirsiz: true, hata: "önceki kapak üretiminin sonucu bilinmiyor — istek Flow'a ulaşmış ve kredi harcanmış olabilir. Flow projesine bak; yine de yeniden üretilsin mi?" }); return;
      }
      let urller = onceki.durum === "indirme_bekliyor" && Array.isArray(onceki.urller) && onceki.urller.length ? onceki.urller : null;
      const uretimNo = urller ? onceki.uretimNo : (Number(onceki.uretimNo) || 0) + 1;
      let paketSirasi = urller ? (onceki.paketSirasi || []) : [];
      if (!urller) {
        const paketler = (Array.isArray(j.baslik_paketleri) ? j.baslik_paketleri : []).filter((p) => p && p.baslik);
        if (!paketler.length) { cevapla({ ok: false, hata: "yayın paketi yok — önce A/B/C başlıklarını seç" }); return; }
        const eksik = paketler.map((p, i) => (String(p.kapakSahne || "").trim() ? null : ["A", "B", "C"][i] || i + 1)).filter(Boolean);
        if (eksik.length) { cevapla({ ok: false, hata: `kapak sahnesi eksik (${eksik.join(", ")}) — bu paketler kapak sahnesi alanından önce üretildi; başlık adımını yeniden çalıştır ya da paketlere kapakSahne yaz` }); return; }
        const kapakPromptlari = paketler.map((p) => promptlar.doldur(sablon, { UST: p.kapakYazisi || "", ALT: p.kapakYazisi2 || "", SAHNE: p.kapakSahne }));
        paketSirasi = paketler.map((_, i) => i);
        j.kapak_uretim = { durum: "uretiliyor", uretimNo, baslangic: Date.now(), promptlar: kapakPromptlari, paketSirasi };
        await state.kaydet(j);
        cevapla({ ok: true, basladi: true });
        await log.bilgi("KAPAK", `${kapakPromptlari.length} kapak Flow'a gönderiliyor (üretim ${uretimNo})`, { jobId: j.id });
        try {
          urller = await flow.uretCoklu(kapakPromptlari, ctx, {
            referansDosya: fmt.kapakReferansDosya || null,
            rpaIslemId: `kapak:${j.id}:${uretimNo}`,
          });
        } catch (e) {
          const mesaj = String((e && e.message) || e);
          const g = await state.bul(j.id);
          if (g) {
            // Belirsiz sonuçta "uretiliyor" kalır: bir sonraki basışta operatöre sorulur.
            g.kapak_uretim = { ...(g.kapak_uretim || {}), durum: /FLOW_BELIRSIZ/.test(mesaj) ? "uretiliyor" : "hata", hata: mesaj };
            await state.kaydet(g);
          }
          await log.hata("KAPAK", "kapak üretimi başarısız: " + mesaj, { jobId: j.id });
          return;
        }
        const g = await state.bul(j.id);
        if (g) { g.kapak_uretim = { ...(g.kapak_uretim || {}), durum: "indirme_bekliyor", urller }; await state.kaydet(g); }
      } else {
        cevapla({ ok: true, basladi: true });
      }
      try {
        for (let i = 0; i < urller.length; i++) {
          const blob = await blobIndir(urller[i], `kapak ${i + 1}`);
          await gorseldb.kapakEkle(j.id, uretimNo * 100 + i, blob, { paket: paketSirasi[i] ?? i, uretim: uretimNo });
        }
        const g = await state.bul(j.id);
        if (g) { g.kapak_uretim = { ...(g.kapak_uretim || {}), durum: "tamam", adet: urller.length, bitis: Date.now() }; delete g.kapak_uretim.urller; await state.kaydet(g); }
        await log.basari("KAPAK", `${urller.length} kapak görseli hazır (üretim ${uretimNo})`, { jobId: j.id });
      } catch (e) {
        await log.hata("KAPAK", "kapak indirilemedi (URL'ler kayıtlı, tekrar basınca yalnız indirilir): " + String((e && e.message) || e), { jobId: j.id });
      }
    } else if (msg.tip === "sesTaskAta") {
      // Kurtarma: iş eski davranışla task'ı silmişse ya da ses GenAIPro'da elle üretildiyse,
      // var olan task id'si işe bağlanır. Kredi harcamaz; ses ve altyazı aynı task'tan çekilir.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const taskId = String(msg.taskId || "").trim();
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(taskId)) { cevapla({ ok: false, hata: "geçersiz task id" }); return; }
      if (calisiyor.has(j.id) || montajMesgul(j)) { cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" }); return; }
      j.ses_task_id = taskId;
      delete j.ses_url; delete j.ses_bekleme_sonu; delete j.ses_zaman_asimi;
      delete j.altyazi_istendi; delete j.altyazi_son_istek; delete j.altyazi_bekleme_sonu;
      delete j.kelime_zamanlari; delete j.altyazi_srt; delete j.altyazi_url;
      j.durum = "SESLENDIRME";
      j.hata = null; j.hata_durum = null;
      j.deneme = 0; j.buyukDeneme = 0;
      j.ses_belirsiz = false; j.op_belirsiz = false; delete j.op;
      await state.kaydet(j);
      await log.bilgi("SESLENDIRME", `var olan ses görevi işe bağlandı (task ${taskId}) — kredi harcanmaz`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "adimaDon") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const hedef = String(msg.hedef || "");
      if (!hedef) { cevapla({ ok: false, hata: "adimaDon: hedef gerekli" }); return; }
      if (montajMesgul(j)) {
        cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" });
        return;
      }
      if (hedef === "ONAY_BEKLIYOR_VIDEO" && !altyaziyaDonulebilir(j)) {
        cevapla({ ok: false, hata: "ses ve altyazı hazır olmadan montaj onayına dönülemez" });
        return;
      }
      // Hedef bu işin akışında yoksa (Shorts alt işi için SENARYO, araştırmasız kanalda ARASTIRMA)
      // durum atanır, sonraki tik "tanınmayan durum" ile HATA'ya çeker ve yenidenDene aynı
      // duruma dönüp yine HATA verirdi.
      if (!hedefAkistaMi(j, hedef)) {
        cevapla({ ok: false, hata: "bu iş akışında o adım yok: " + hedef });
        return;
      }
      try {
        const maliyet = adimaDon(j, hedef, artifact);
        await state.kaydet(j);
        await log.bilgi("adimaDon", `${hedef} adımına döndü (maliyet: ${maliyet})`, { jobId: j.id });
        cevapla({ ok: true, maliyet });
        ilerlet();
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "_kelimeSubtitleTestYeniTask") {
      // DEBUG/PROBE — kısa yeni task oluşturur; kredi harcar. UI'dan çağrılmaz.
      await log.bilgi("TEST", "GenAIPro subtitle timing probe yeni task ile başlatıldı");
      const sonuc = await ses.kelimeSubtitleTestYeniTask();
      cevapla(sonuc);
    } else {
      cevapla({ ok: false, hata: "bilinmeyen mesaj tipi" });
    }
  })().catch((e) => {
    // Buraya düşmek bir hata değil, hatanın YUTULMAMASI demek: çağıran taraf beklemede kalmasın.
    console.error("[YT Pipeline] mesaj işlenemedi:", msg && msg.tip, e);
    cevapla({ ok: false, hata: String((e && e.message) || e) });
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  mesajIsle(msg, sendResponse);
  return true;
});

// --- Claude Code köprüsü -------------------------------------------------------------------
// Komutlar yerel yardımcının kuyruğundan alınır, mesajIsle'den geçer, sonuç geri yazılır.
const mcpKoprusu = mcpKopru.kopruKur({
  al: async (bekleMs = 0) => {
    const c = await helperCfg();
    const kanal = await kanalIstemci.aktifKanal().catch(() => "");
    // Uzun yoklamada istek bekleme süresi kadar açık kalır; zaman aşımı ondan uzun olmalı.
    return helperApi(c, "/mcp/uzanti/komutlar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kanal, bekleMs }),
    }, bekleMs + 10000, "köprü");
  },
  bildir: async (id, cevap) => {
    const c = await helperCfg();
    await helperApi(c, "/mcp/uzanti/sonuc", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, cevap }),
    }, 10000, "köprü");
  },
  calistir: (mesaj) => mcpKopru.komutCalistir(mesaj, {
    isle: (m) => new Promise((coz) => mesajIsle(m, coz)),
    tumJoblar: () => state.tumJoblar(),
    bul: (id) => state.bul(id),
    takilma: (j) => takilmaDurumu(j),
    loglar: () => log.oku(),
    duraklatildi: () => yasam.duraklatildiMi(),
    ekBilgi: async (j) => ({ kanal: state.jobKanalId(j) || (await kanalIstemci.aktifKanal()) || null, is_klasoru: kanalIstemci.isKlasorAdi(j),
      render_disi_indeksler: (j.gorsel_haric || []).map(Number) }),
  }),
});
mcpKoprusu.yokla();

// Akış bu iş üzerinde ŞU AN çalışıyor mu? Geri sarma/yeniden kurma aksiyonları bunu
// sormalı: süren bir tik varken job'u değiştirmek, tik'in elindeki eski nesnenin sonunda
// kaydedilip değişikliği EZMESİNE yol açıyor (state.kaydet yalnızca çağıranın tabanına göre
// diff yazdığı için, tik'in o tur içinde SET ettiği alanlar geri yazılıyor).
//
// MONTAJ_DURUMLARI tek başına yetmiyor: CapCut yolunda iş export_bekliyor'da SAATLERCE
// durabilir — orada akış meşgul değil, top operatörde. Aksi halde operatör kendi beklediği
// işi hiç geri saramazdı.
function montajMesgul(job) {
  if (!job) return false;
  if (calisiyor.has(job.id)) return true;
  return MONTAJ_DURUMLARI.includes(job.durum) && job.render_asama !== "export_bekliyor";
}

// İŞ DÜZENLEME KURALLARI — dashboard (jobPatch mesajı) ve diskten düzenleme (Claude Code'un
// iş klasörüne bıraktığı duzenle.json) AYNI fonksiyondan geçer. İşi yerinde değiştirir,
// KAYDETMEZ. Dönen: { ok:true, yazilan, degisenPromptlar } | { ok:false, hata, mesgul? }.
// mesgul: kural ihlali değil, akış o an meşgul — diskten gelen düzenleme sonra yeniden denenir.
function jobDuzenlemesiUygula(j, degisiklikler, secenekler = {}) {
  // gorsel_promptlar özel: görsel blob'ları IndexedDB'de jobId+INDEKS ile saklanıyor ve
  // flow_index kaçıncı promptun üretildiğini sayıyor. Üretim başladıktan sonra listeden
  // eleman silmek/eklemek tüm indeksleri kaydırır: üretilmiş görseller yanlış sahnelere
  // bağlanır, kredi harcanmış kareler çöpe gider.
  if (Object.prototype.hasOwnProperty.call(degisiklikler, "gorsel_promptlar")) {
    const yeni = degisiklikler.gorsel_promptlar;
    if (!Array.isArray(yeni)) return { ok: false, hata: "gorsel_promptlar dizi olmalı" };
    if (calisiyor.has(j.id) || MONTAJ_DURUMLARI.includes(j.durum)) {
      return { ok: false, mesgul: true, hata: "akış şu anda meşgul; aktif adım bitince tekrar dene" };
    }
    const uretilen = Number(j.flow_index || 0);
    const mevcut = (j.gorsel_promptlar || []).length;
    if (uretilen > 0 && yeni.length !== mevcut) {
      return { ok: false, hata: `üretim başladıktan sonra sahne sayısı değiştirilemez (${mevcut} sahne, ${uretilen} üretildi). Metin düzeltmesi serbest; sahne eklemek için storyboard'daki sahne ekle düğmesini kullan.` };
    }
    if (!Object.prototype.hasOwnProperty.call(degisiklikler, "gorsel_capalar")) {
      degisiklikler.gorsel_capalar = [];
    }
  }
  if (Object.prototype.hasOwnProperty.call(degisiklikler, "gorsel_capalar")) {
    const yeniCapalar = degisiklikler.gorsel_capalar;
    if (!Array.isArray(yeniCapalar)) return { ok: false, hata: "gorsel_capalar dizi olmalı" };
    const hedefAdet = Object.prototype.hasOwnProperty.call(degisiklikler, "gorsel_promptlar")
      ? degisiklikler.gorsel_promptlar.length
      : (j.gorsel_promptlar || []).length;
    if (yeniCapalar.length && yeniCapalar.length !== hedefAdet) {
      return { ok: false, hata: `gorsel_capalar sayısı prompt sayısıyla aynı olmalı (${hedefAdet})` };
    }
  }

  // Görsel promptlar için: hangi index'lerin metni değişti (index-level invalidation).
  const eskiPromptlar = Array.isArray(j.gorsel_promptlar) ? j.gorsel_promptlar.slice() : [];
  // Karşılaştırma için eski değerleri sakla (false-invalidation önleme).
  const eskiDegerler = {};

  const yazilan = [];
  for (const alan of JOB_PATCH_ALANLARI) {
    if (Object.prototype.hasOwnProperty.call(degisiklikler, alan)) {
      eskiDegerler[alan] = j[alan];
      j[alan] = degisiklikler[alan];
      yazilan.push(alan);
    }
  }
  if (!yazilan.length) return { ok: false, hata: "güncellenebilir alan yok" };

  // Senaryo rev'ini güncelle (hash değişmişse rev artar).
  if (yazilan.includes("senaryo")) artifact.senaryoRevGuncelle(j);

  // gemini_notu elle düzenlendi — artifact rev/hash izle.
  if (yazilan.includes("gemini_notu")) artifact.duzenlendi(j, "gemini", j.gemini_notu);

  // Hangi prompt index'leri değişti?
  const degisen_prompt_indeksler = [];
  if (yazilan.includes("gorsel_promptlar")) {
    const yeni = j.gorsel_promptlar || [];
    for (let pi = 0; pi < yeni.length; pi++) {
      if (pi >= eskiPromptlar.length || eskiPromptlar[pi] !== yeni[pi]) degisen_prompt_indeksler.push(pi);
    }
    if (!Array.isArray(j.gorsel_capalar) || j.gorsel_capalar.length !== yeni.length) {
      j.gorsel_capalar = [];
    }
  }

  // Sadece gerçekten değişen alanları invalidate et — "Kaydet" spam'ini önler.
  // gorsel_promptlar index-level yoldan işlenir; BFS'e sokulmaz.
  const gercektenDegisen = yazilan.filter((alan) => {
    if (alan === "gorsel_promptlar") return false; // index path handles it
    const eski = eskiDegerler[alan];
    const yeni = j[alan];
    if (typeof eski !== typeof yeni) return true;
    if (typeof eski === "string") return eski !== yeni;
    return JSON.stringify(eski) !== JSON.stringify(yeni);
  });

  // Downstream artifact'ları stale işaretle — BFS ile transitif (silme!).
  artifact.invalidate(j, gercektenDegisen, degisen_prompt_indeksler);
  // bayatIsaretleme === false: prompt metni düzeltildi ama üretilmiş kare kabul ediliyor (metin
  // yalnız arşiv/çapa için düzeltildi). Kare stale kalsaydı render "images[i] stale" ile kilitleniyor,
  // açmak için artifactKurtar gerekiyordu.
  if (secenekler.bayatIsaretleme === false) {
    for (const pi of degisen_prompt_indeksler) artifact.gorselKabulEt(j, pi, artifact.hash(j.gorsel_promptlar[pi]));
  }
  // Ana başlık ile A paketi aynı şeyi söylemeli: biri düzenlenince öteki geride kalıyordu.
  if (yazilan.includes("baslik")) {
    if (Array.isArray(j.baslik_paketleri) && j.baslik_paketleri[0]) j.baslik_paketleri[0].baslik = j.baslik;
    else if (j.durum === "ONAY_BEKLIYOR_BASLIK" || j.durum === "BASLIK_VE_PAKET") j.baslik_ozel = j.baslik; // paket kurulurken korunsun
  }

  const capalarDegisti = yazilan.includes("gorsel_capalar")
    && JSON.stringify(eskiDegerler.gorsel_capalar || []) !== JSON.stringify(j.gorsel_capalar || []);
  const gorselZamanlamaDegisti = degisen_prompt_indeksler.length > 0 || capalarDegisti;
  if (gorselZamanlamaDegisti) {
    delete j.scene_plan;
    delete j.scene_plan_hatasi;
    delete j.scene_plan_onarildi;
    delete j.scene_plan_kaynak;
    montajTuruYenile(j);
    j.final_video = null;
  }
  return { ok: true, yazilan, degisenPromptlar: degisen_prompt_indeksler };
}

// --- Diskten düzenleme (Claude Code) ---------------------------------------
// Claude Code iş klasörüne (kanallar/<kanal>/isler/<iş>/) duzenle.json bırakır; burada
// okunup çözülür (lib/disk-duzenleme.js) ve dashboard düzenlemesiyle AYNI kurallardan
// geçirilir. Sonuç dosyanın yanına yazılır, akış kaydına düşer. Biçim: kanallar/OKUBENI.md.
// Yardımcıya her tikte gitmemek için yoklama aralıklı; helper kapalıysa sessizce geçer.
// --- Görsel içe aktarma (2026-11-06) ----------------------------------------------------
// Operatörün elle ürettiği kareler iş klasörünün ice-aktar/ alt klasöründen alınır ve o
// karelerin görseli olur (duzenle.json "gorsel_ice_aktar"). Kare "üretildi" sayılır, Flow
// atlar (media-step.iceAktarilmis). Kredi harcanmaz. Önce HEPSİ okunur ve doğrulanır, sonra
// yazılır: yarım içe aktarma, hiç yapılmamış olandan daha tehlikeli.
const ICE_AKTAR_DURUMLARI = ["ONAY_BEKLIYOR_PROMPT", "FLOW_URETIM", "ONAY_BEKLIYOR_GORSEL"];

function iceAktarKontrol(j, liste, durumOlacak = j.durum, hazirPrompt = false) {
  if (!ICE_AKTAR_DURUMLARI.includes(durumOlacak)) {
    return { ok: false, hata: `görsel içe aktarma yalnız prompt onayı, Flow üretimi ya da görsel onayında yapılır (iş: ${j.durum})` };
  }
  if (calisiyor.has(j.id)) return { ok: false, mesgul: true, hata: "akış şu anda bu işte çalışıyor" };
  // Hazır promptlarda çarpanı hazirPromptlariKapat kanal ayarından sabitler (x1 değilse reddeder).
  if (!hazirPrompt && visualStep.promptCarpani(j) > 1 && !j.flow_x2) {
    return { ok: false, hata: "Flow x2 açıkken numaralar çiftlenir; içe aktarmadan önce x2'yi kapat" };
  }
  const b = j.flow_bekleyen;
  if (b && Array.isArray(b.urller) && liste.some((x) => x.idx >= b.idx && x.idx < b.idx + b.urller.length)) {
    return { ok: false, mesgul: true, hata: "içe aktarılacak bir kare Flow'da indirilmeyi bekleyen grupta" };
  }
  return { ok: true };
}

async function iceAktarUygula(j, kanal, isKlasor, liste) {
  const fmt = (await jobContext.olustur(j)).format || {};
  const okunan = [];
  for (const x of liste) {
    let r;
    try { r = await kanalIstemci.iceAktarOku(kanal, isKlasor, x.ad ? { ad: x.ad } : { no: x.idx + 1 }); }
    catch (e) { return { ok: false, hata: `kare ${x.idx + 1}: ${String((e && e.message) || e).replace(/^kanal: /, "")}` }; }
    if (typeof createImageBitmap === "function") {
      let bmp;
      try { bmp = await createImageBitmap(r.blob); }
      catch (e) { return { ok: false, hata: `kare ${x.idx + 1}: ${r.ad} görsel olarak açılamadı` }; }
      const { width, height } = bmp;
      if (bmp.close) bmp.close();
      const dikey = fmt.enBoy === "dikey";
      if (dikey ? !(height > width) : !(width > height)) {
        return { ok: false, hata: `kare ${x.idx + 1}: ${r.ad} ${width}x${height}; bu kanal ${dikey ? "dikey (9:16)" : "yatay (16:9)"} kare bekliyor` };
      }
    }
    okunan.push({ idx: x.idx, ad: r.ad, blob: r.blob });
  }
  j.video_urller = j.video_urller || [];
  const revizyonlar = Object.assign({}, j.gorsel_revizyonlar);
  for (const o of okunan) {
    await gorseldb.ekle(j.id, j.image_generation ?? null, o.idx, o.blob);
    artifact.gorselUretildi(j, o.idx, artifact.hash(j.gorsel_promptlar[o.idx]));
    j.video_urller[o.idx] = "ice-aktar:" + o.ad;
    revizyonlar[o.idx] = Number(revizyonlar[o.idx] || 0) + 1;
  }
  j.gorsel_revizyonlar = revizyonlar;
  if (j.durum === "ONAY_BEKLIYOR_GORSEL") {
    j.medya_degisti = true;
    montajTuruYenile(j);
  } else {
    // Üretim sırası içe aktarılmış karelerin üstünden geçer (Flow kaldığı yerden devam eder).
    const set = new Set(okunan.map((o) => o.idx));
    let fi = Number(j.flow_index || 0);
    while (fi < j.gorsel_promptlar.length && set.has(fi)) fi++;
    j.flow_index = fi;
  }
  return { ok: true, adet: okunan.length, kareler: kareListesi(okunan.map((o) => o.idx)) };
}

const DISK_DUZENLEME_ARALIK_MS = 10000;
let sonDiskDuzenlemeKontrol = 0;

async function diskDuzenlemeleriniUygula(tumu) {
  if (Date.now() - sonDiskDuzenlemeKontrol < DISK_DUZENLEME_ARALIK_MS) return;
  sonDiskDuzenlemeKontrol = Date.now();
  const aktif = await kanalIstemci.aktifKanal().catch(() => "");
  const kanallar = [...new Set([...(tumu || []).map((j) => state.jobKanalId(j)), aktif].filter(Boolean))];
  let tamListe = null;
  for (const kanal of kanallar) {
    let bekleyenler;
    try { bekleyenler = await kanalIstemci.duzenlemeleriAl(kanal); }
    catch (e) {
      // Helper kapalıysa düzenleme dosyası diskte bekler (sessiz). Helper açıkken bozuk cevap
      // gelirse operatör duzenle.json'un neden uygulanmadığını görmeli; diğer kanallar atlanmasın.
      if (!/fetch|ECONN|NetworkError|Load failed|bağlanılamadı/i.test(String((e && e.message) || e))) {
        await log.uyari("DUZENLEME", kanal + ": düzenlemeler okunamadı — " + String((e && e.message) || e));
      }
      continue;
    }
    for (const d of bekleyenler) {
      const eslesir = (x) => state.jobKanalId(x) === kanal && kanalIstemci.isKlasorAdi(x) === d.is;
      let j = (tumu || []).find(eslesir);
      if (!j) j = (tamListe || (tamListe = await state.tumJoblar())).find(eslesir);
      const bildir = (durum, mesaj) => kanalIstemci.duzenlemeSonucu(kanal, d.is, durum, mesaj, d.mtimeMs).catch(() => {});
      if (!j) { await bildir("reddedildi", "bu klasöre ait iş uzantıda bulunamadı (iş silinmiş olabilir)"); continue; }
      if (d.hata) {
        await bildir("reddedildi", d.hata);
        await log.uyari(j.durum, "Claude düzenlemesi reddedildi: " + d.hata, { jobId: j.id });
        continue;
      }
      const cozum = diskDuzenleme.duzenlemeyiCoz(d.icerik, j);
      if (!cozum.ok) {
        await bildir("reddedildi", cozum.hata);
        await log.uyari(j.durum, "Claude düzenlemesi reddedildi: " + cozum.hata, { jobId: j.id });
        continue;
      }
      if (cozum.promptlariHazir) {
        const uygun = j.durum === "GORSEL_PROMPT" || (j.durum === "HATA" && j.hata_durum === "GORSEL_PROMPT");
        if (!uygun) {
          const msj = `promptlari_hazir yalnız görsel prompt adımında (GORSEL_PROMPT ya da onun HATA'sı) verilir (iş: ${j.durum}); sonrasında promptları "gorsel_promptlar" ile düzenle`;
          await bildir("reddedildi", msj);
          await log.uyari(j.durum, "Claude düzenlemesi reddedildi: " + msj, { jobId: j.id });
          continue;
        }
        if (calisiyor.has(j.id)) continue; // sağlayıcı şu an yazıyor; adım bitince/hata verince uygulanır
      }
      if (cozum.iceAktar) {
        const k = iceAktarKontrol(j, cozum.iceAktar, cozum.promptlariHazir ? "ONAY_BEKLIYOR_PROMPT" : j.durum, !!cozum.promptlariHazir);
        if (!k.ok && k.mesgul) continue;
        if (!k.ok) {
          await bildir("reddedildi", k.hata);
          await log.uyari(j.durum, "Claude düzenlemesi reddedildi: " + k.hata, { jobId: j.id });
          continue;
        }
      }
      let r = { ok: true };
      if (Object.keys(cozum.degisiklikler).length) {
        r = jobDuzenlemesiUygula(j, cozum.degisiklikler, { bayatIsaretleme: cozum.bayatIsaretleme });
        if (!r.ok && r.mesgul) continue; // dosya diskte kalır, akış boşalınca uygulanır
        if (!r.ok) {
          await bildir("reddedildi", r.hata);
          await log.uyari(j.durum, "Claude düzenlemesi reddedildi: " + r.hata, { jobId: j.id });
          continue;
        }
      }
      if (cozum.promptlariHazir) {
        try { visualStep.hazirPromptlariKapat(j, (await jobContext.olustur(j)).format || {}); }
        catch (e) {
          await state.kaydet(j);
          const msj = "promptlar yazıldı ama adım kapatılamadı: " + String((e && e.message) || e);
          await bildir("reddedildi", msj);
          await log.uyari(j.durum, "Claude düzenlemesi: " + msj, { jobId: j.id });
          continue;
        }
      }
      let iceNot = "";
      if (cozum.iceAktar) {
        const ia = await iceAktarUygula(j, kanal, d.is, cozum.iceAktar);
        if (!ia.ok) {
          // Metin düzenlemesi bu turda uygulandıysa iş kaydedilir; içe aktarma hiç yazılmadı.
          if (Object.keys(cozum.degisiklikler).length) await state.kaydet(j);
          const msj = "görsel içe aktarma yapılmadı: " + ia.hata + (Object.keys(cozum.degisiklikler).length ? " (metin düzenlemesi uygulandı)" : "");
          await bildir("reddedildi", msj);
          await log.uyari(j.durum, "Claude düzenlemesi: " + msj, { jobId: j.id });
          continue;
        }
        iceNot = ` · ${ia.adet} kare içe aktarıldı (${ia.kareler})` + (j.durum !== "ONAY_BEKLIYOR_GORSEL" ? `, Flow ${Number(j.flow_index || 0) + 1}. kareden devam eder` : "");
      }
      await state.kaydet(j);
      const ozet = cozum.ozet.join(" · ") + iceNot + (cozum.not ? ` — not: ${cozum.not}` : "");
      const bayat = r.degisenPromptlar && r.degisenPromptlar.length
        ? ` · ${r.degisenPromptlar.length} görsel bayat işaretlendi (yenileme senin onayınla, storyboard'dan)` : "";
      await bildir("uygulandi", ozet + bayat);
      await log.basari(j.durum, "Claude düzenledi (disk): " + ozet + bayat, { jobId: j.id });
    }
  }
}

// tikKilidi: tik() kendi kendini yeniden çağırmasın. RAM-only; worker ölünce sıfırlanır.
let tikKilidi = false;
// Bekleyen zincir handle'ı. Aynı anda EN FAZLA BİR tane olmalı: tik hem alarmdan hem
// zincirden çağrılıyor ve her ikisi de yeni zincir kurabilir. Handle tutulmazsa zincirler
// üst üste binip yoklama sıklığını katlıyor (bkz. tik() içindeki açıklama).
let zincirZamanlayici = null;
// calisiyor: işlem süresi boyunca hangi job'lar meşgul — mesaj handler'ları çakışmasın.
// Set<jobId>; worker ölünce boşalır (opBasla/opBitir kalıcı iz bırakır, bu değil).
const calisiyor = new Set();

// --- Kalıcı işlem kaydı (operation lease) ---
// `calisiyor` yalnızca RAM'de; MV3 worker'ı ölüp dirildiğinde kaybolur. Kredi harcayan bir
// isteği gönderdikten SONRA ama sonucu (task_id / URL) yazmadan ÖNCE worker ölürse, sonraki
// alarm aynı isteği tekrar gönderir ve kredi ikinci kez gider. Bunu önlemek için istekten önce
// job'a kalıcı bir iz bırakılır; iz duruyorsa işlem yarıda kalmış demektir.
//
// Yalnızca KREDİ HARCAYAN adımlar için kullanılır (Flow, GenAIPro). Claude/Gemini web
// oturumu üzerinden çalıştığı için tekrar çağrılması para değil yalnızca zaman maliyeti.
async function opBasla(job, adim) {
  job.op = { adim, ts: Date.now() };
  await state.kaydet(job);
}

async function opBitir(job) {
  if (job.op) delete job.op;
}

// Tik başında çağrılır. Bu noktada `calisiyor` false olduğundan, duran bir iz ancak önceki
// worker'ın işlemi tamamlayamadan ölmesiyle oluşabilir. Sonucun yine de kaydedilmiş olduğuna
// dair kanıt varsa iz sessizce temizlenir; yoksa otomatik tekrar DURDURULUR ve operatör çağrılır.
async function opDogrula(job) {
  const op = job.op;
  if (!op) return false;
  const tamamlandiKaniti = orkestra.opTamamlandiMi(job);
  delete job.op;
  // İş zaten durdurulmuşsa (ör. FLOW_BELIRSIZ) daha açıklayıcı olan mevcut hatayı ezme.
  if (job.durum === "HATA") {
    await state.kaydet(job);
    return false;
  }
  if (tamamlandiKaniti) {
    await state.kaydet(job);
    return false;
  }
  job.deneme = 0;
  job.hata = `${op.adim} isteği gönderildikten sonra sonuç kaydedilemeden kesildi — sağlayıcıda başlamış ve kredi harcanmış olabilir. Kontrol edip yeniden dene.`;
  job.hata_durum = op.adim;
  job.op_belirsiz = true;
  job.durum = "HATA";
  await state.kaydet(job);
  await log.hata(op.adim, "yarıda kalan işlem — otomatik tekrar durduruldu (kredi korunuyor)", { jobId: job.id });
  return true;
}

// NOT: Otomatik medya temizliği KASITLI olarak yok. Tamamlanan işlerin görsel/ses blob'ları
// IndexedDB'de bırakılır ki "montajı yeniden kur" (↺) kredi harcamadan çalışabilsin.
// Temizlik yalnızca dashboard'daki "Biteni temizle" ile elle yapılır (gecmisiTemizle mesajı).

// Operatör iptali TEK yerde tüketilir. Eskiden yalnızca tik'in catch'inde duruyordu:
// FFmpeg yolunda /tamamla isteği iptalde patladığı için oraya düşülüyordu. CapCut yolunda
// ise beklerken hiçbir şey patlamıyor — bayrak depoda takılı kalıyor, operatör "durdur"a
// bastığında HİÇBİR ŞEY OLMUYORDU. Artık tik'in başında da yoklanıyor.
// Export bekleyen her CapCut işinin çıktısını yoklar (kendi yoklama aralığıyla). Aktif iş seçiminden
// ÖNCE çalışır: export'u alınmış iş TAMAM olunca listeden düşer, sıradaki iş o tikte başlar.
//
// Durum FFMPEG_MONTAJ YA DA ONAY_BEKLIYOR_VIDEO olabilir: kuyruğu açmak için (yeni iş sıraya
// düşmesin diye) export bekleyen iş adimaDon ile ONAY_BEKLIYOR_VIDEO'ya park ediliyor; proje ve
// capcut_is_id park edilirken korunuyor. Yalnız FFMPEG_MONTAJ yoklanınca park edilmiş işin
// export'u HİÇ yakalanmıyordu (2026-10-18: iki export 2,5 saat masaüstünde durdu, helper
// doğrudan sorulunca "hazir" diyordu). Park edilmiş işin yoklanması için yeniden onay gerekmiyor;
// onay, projeyi yeniden kurma riski taşıyordu.
const EXPORT_YOKLANAN_DURUMLAR = new Set(["FFMPEG_MONTAJ", "ONAY_BEKLIYOR_VIDEO"]);
async function exportKuyruguYokla(tumu) {
  for (const j of tumu || []) {
    if (!EXPORT_YOKLANAN_DURUMLAR.has(j.durum) || j.render_asama !== "export_bekliyor" || !j.capcut_is_id) continue;
    if (calisiyor.has(j.id) || (j.sonrakiKontrol && Date.now() < Number(j.sonrakiKontrol))) continue;
    if ((await renderStep.montajMotoru(j, state)) !== "capcut") continue;
    calisiyor.add(j.id);
    const oncekiDurum = j.durum;
    try {
      // "Render'ı durdur" bayrağı: export bekleyen iş atıl olduğu için aktif iş yolundaki
      // iptalTuket'e hiç uğramıyordu; başka iş sürerken bayrak takılı kalıyor, export edilirse iş
      // TAMAM olup bayrak ↺ sonrasında yeni turu geri sarıyordu.
      if (await iptalTuket(j, Date.now())) continue;
      await renderStep.capcutExportYokla(j, adimRuntime);
      j.guncellendi = new Date().toISOString();
      await state.kaydet(j);
      // Park edilmiş iş zaten onay durumunda: yalnız durum DEĞİŞİNCE bildir, her yoklamada değil.
      if (j.durum !== oncekiDurum) {
        await log.basari(oncekiDurum, `→ ${j.durum}`, { jobId: j.id });
        await bildirim.kapiBildir(j);
      }
    } catch (e) {
      await log.uyari("FFMPEG_MONTAJ", "export yoklaması: " + String((e && e.message) || e), { jobId: j.id });
      // Yardımcı kapalıyken sonrakiKontrol hiç yazılmıyordu: her tikte aynı istek + aynı uyarı.
      j.sonrakiKontrol = Date.now() + adimRuntime.zamanlama.sesPollAralikMs;
      try { await state.kaydet(j); } catch (e2) { /* depo hatası ayrıca görünür */ }
    } finally {
      calisiyor.delete(j.id);
    }
  }
}

// "İşi bitir": kalan adımlar atlanır, iş TAMAM olur. final_video YOKSA analytics/growth kaydı
// zaten düşmez (ikisi de final_video şartı arıyor); dashboard "elle bitirildi" diye gösterir.
async function isiBitir(job, kim) {
  const onceki = job.durum;
  delete job.bitir_istendi; delete job.op; delete job.render_izni; delete job.render_iptal;
  delete job.flow_bekleyen; delete job.gorsel_degistir_bekleyen; delete job.gorsel_degistir_idx;
  delete job.gorsel_degistir_sonra; delete job.gorsel_degistir_kuyruk; delete job.gorsel_degistir_istek;
  delete job.ek_gorsel_adet;
  if (job.render_asama) job.render_asama = "tamam"; // export kuyruğunda görünmesin
  job.elle_bitirildi = { zaman: new Date().toISOString(), durum: onceki };
  job.hata = null; job.hata_durum = null; job.deneme = 0; job.buyukDeneme = 0;
  job.elleOnay = false; job.onayIstendi = false;
  job.durum = "TAMAM";
  job.guncellendi = new Date().toISOString();
  await state.kaydet(job);
  await log.basari(onceki, `${kim} işi bitirdi (${onceki} aşamasında) — kalan adımlar atlandı, medya korunuyor`, { jobId: job.id });
}

// Belirsiz Flow sonucunun RPA kayıt anahtarı: toplu üretimde flow_index'ten, tek kare
// yenilemesinde yenilenen kareden. Tek kare yolu eskiden kayıt tutmuyordu; zaman aşımında
// yenidenDene kapısız körlemesine Flow'a gidiyordu.
// Geri sarma hedefi (adimaDon / artifactYenile) işin iş akışında mı? Adıma eşlenmeyen durumlar
// (onay kapıları, HATA) ve akışı çözülemeyen iş (bayat profil önbelleği) engellenmez: kapı yanlış
// alarmla operatörün elini bağlamasın, asıl hata adım çalışınca görünür.
function hedefAkistaMi(j, hedefDurum) {
  const esleme = legacyState.durumEslemesi(hedefDurum);
  if (!esleme) return true;
  try { return workflowEngine.adimWorkflowtaMi(workflowEngine.workflowCoz(j), esleme.adim); }
  catch (e) { return true; }
}

// --- Takılma tespiti (2026-10-24) -------------------------------------------------------
// Uzantı yeniden yüklenince ya da Chrome açılınca akış freni çekili geliyor; worker ölünce
// yarıda kalan adım ancak sonraki tikte HATA'ya çekiliyor. Bu arada iş "FLOW_URETIM, karar
// null" görünüyor ve MCP bekle boşuna bekliyordu. isler/is_detay "takildi" ile sebebi söyler.
// Ölçü iş kaydı değil (guncellendi her kayıtta yazılmıyor), akışın işi en son ne zaman işlediği.
const WORKER_BASLANGICI = Date.now();
const adimBaslangici = new Map(); // jobId → ms: tik bu işin adımını şu an çalıştırıyor
const sonIslenme = new Map();     // jobId → ms: tik bu işin adımını en son bitirdi
const TAKILMA_MS = 5 * 60 * 1000;
const ADIM_UZUN_MS = 15 * 60 * 1000;

async function takilmaDurumu(j) {
  if (!j || BITMIS_DURUMLARI.includes(j.durum) || ONAY_DURUMLARI.has(j.durum)) return null;
  if (j.render_asama === "export_bekliyor") return null; // top operatörde (CapCut Export)
  const simdi = Date.now();
  const dk = (ms) => Math.round(ms / 60000);
  const bas = adimBaslangici.get(j.id);
  if (bas) return simdi - bas > ADIM_UZUN_MS ? { sebep: `adım ${dk(simdi - bas)} dk'dır sürüyor (${j.durum})`, dk: dk(simdi - bas) } : null;
  if (await yasam.duraklatildiMi() && !frendeSurebilirMi(j)) return { sebep: "akış duraklatılmış (uzantı yeniden yüklendi ya da Chrome açıldı) — ilerlet çağır" };
  // Sırada başka iş öndeyse bu iş beklemede, takılmış değil.
  const onde = state.aktifJobSec(await state.acikJoblar());
  if (!onde || onde.id !== j.id) return null;
  if (j.sonrakiKontrol && Number(j.sonrakiKontrol) > simdi) return null; // planlı bekleme (ses yoklaması, oran limiti)
  const gecen = simdi - (sonIslenme.get(j.id) || WORKER_BASLANGICI);
  if (gecen <= TAKILMA_MS) return null;
  return { sebep: `${dk(gecen)} dk'dır akış bu işe dokunmadı` + (j.op ? " (yarıda kalan işlem izi var; ilerlet ile HATA'ya çekilir, flow_kurtar)" : " — ilerlet çağır"), dk: dk(gecen) };
}

function flowBelirsizIslemId(j) {
  if (j.hata_durum === "GORSEL_DEGISTIRME" && Number.isInteger(Number(j.gorsel_degistir_idx))) {
    return degistirIslemId(j, Number(j.gorsel_degistir_idx));
  }
  return `media:${j.id}:${j.image_generation ?? "ilk"}:${j.flow_index || 0}`;
}

// Yenileme grubunun RPA kayıt anahtarı İSTEĞE özgü. Ana üretimin `media:<iş>:<nesil>:<idx>`
// kaydı hiç silinmiyor ve aynı prompt aynı izi verdiğinden, yenileme aynı anahtarı kullanınca
// kayıttaki ESKİ görsel Flow'a gidilmeden geri dönüyordu (grup başı kareler, aynı karenin ikinci
// yenilemesi). İstek kimliği olmayan eski kayıt (sürüm öncesi HATA'daki iş) eski anahtarla bulunur.
function degistirIslemId(j, idx) {
  const nesil = j.image_generation ?? "ilk";
  return j.gorsel_degistir_istek ? `media:${j.id}:${nesil}:degistir:${j.gorsel_degistir_istek}:${idx}` : `media:${j.id}:${nesil}:${idx}`;
}

// Yenilenecek kareler: toplu istekte kuyruk, eski tek kare kaydında gorsel_degistir_idx.
function degistirKuyrugu(j) {
  if (Array.isArray(j.gorsel_degistir_kuyruk) && j.gorsel_degistir_kuyruk.length) return j.gorsel_degistir_kuyruk.map(Number);
  const idx = Number(j.gorsel_degistir_idx);
  return Number.isInteger(idx) && idx >= 0 ? [idx] : [];
}

// 0 tabanlı indeksleri "17-19, 40" biçiminde yazar (log ve rapor için).
function kareListesi(indeksler) {
  const s = [...indeksler].map((i) => Number(i) + 1).sort((a, b) => a - b);
  const parca = [];
  for (let k = 0; k < s.length; k++) {
    let son = k;
    while (son + 1 < s.length && s[son + 1] === s[son] + 1) son++;
    parca.push(son > k ? `${s[k]}-${s[son]}` : String(s[k]));
    k = son;
  }
  return parca.join(", ");
}

// Yenilenen grubu indirip işe yazar (kredisiz; tekrarı güvenli). idxler[k] ↔ urller[k].
async function degistirUygula(job, idxler, urller) {
  const bloblar = await paralel.havuz(urller, FLOW_INDIRME_ESZAMANLI,
    (url, k) => blobIndir(url, `gorsel ${idxler[k] + 1} revizyon`));
  job.video_urller = job.video_urller || [];
  const revizyonlar = Object.assign({}, job.gorsel_revizyonlar);
  for (let k = 0; k < bloblar.length; k++) {
    const idx = idxler[k];
    await gorseldb.ekle(job.id, job.image_generation ?? null, idx, bloblar[k]);
    artifact.gorselUretildi(job, idx, artifact.hash(job.gorsel_promptlar[idx]));
    job.video_urller[idx] = urller[k]; // provenance: hangi URL'den üretildi
    revizyonlar[idx] = Number(revizyonlar[idx] || 0) + 1;
  }
  job.gorsel_revizyonlar = revizyonlar;
  job.medya_degisti = true;
  montajTuruYenile(job);
  const sonuc = job.gorsel_degistir_sonuc || (job.gorsel_degistir_sonuc = { istenen: [], yenilenen: [] });
  sonuc.yenilenen = [...(sonuc.yenilenen || []), ...idxler.map((i) => i + 1)];
}

// Yenilemeyi kapatır: iş geldiği kapıya döner. hata verilirse kalan kareler raporlanır
// (is_detay → son_yeniden_uretim / son_kare_yenileme_hatasi); kareler eski hâliyle kalır.
async function degistirBitir(job, { hata = null, hataKare = null, kalan = [], sure } = {}) {
  const don = job.gorsel_degistir_sonra || "ONAY_BEKLIYOR_GORSEL";
  const sonuc = job.gorsel_degistir_sonuc || (job.gorsel_degistir_sonuc = { istenen: [], yenilenen: [] });
  if (don === "ONAY_BEKLIYOR_VIDEO" && (sonuc.yenilenen || []).length) job.final_video = null;
  sonuc.bitti = Date.now();
  if (hata) {
    sonuc.hata = hata;
    sonuc.kalan = kalan.map((i) => i + 1);
    job.gorsel_degistir_hatasi = { kare: Number.isInteger(hataKare) ? hataKare + 1 : null, mesaj: hata, zaman: Date.now() };
  } else {
    delete job.gorsel_degistir_hatasi;
  }
  delete job.gorsel_degistir_idx; delete job.gorsel_degistir_sonra; delete job.gorsel_degistir_bekleyen;
  delete job.gorsel_degistir_kuyruk; delete job.gorsel_degistir_istek;
  job.deneme = 0; job.buyukDeneme = 0; job.hata = null; job.hata_durum = null;
  job.durum = don;
  const yenilenen = sonuc.yenilenen || [];
  if (hata) {
    await log.hata("GORSEL_DEGISTIRME", `kare ${Number.isInteger(hataKare) ? hataKare + 1 : "?"} yenilenemedi — ${hata}`
      + (yenilenen.length ? `; yenilenen: ${kareListesi(yenilenen.map((x) => x - 1))}` : "")
      + `; kalan ${kalan.length} kare eski hâliyle (${kareListesi(kalan)}), iş ${don} durumuna döndü`, { jobId: job.id, ...(sure != null ? { sure } : {}) });
  } else {
    await log.basari("GORSEL_DEGISTIRME", yenilenen.length === 1 ? `gorsel ${yenilenen[0]} değiştirildi → ${don}`
      : `${yenilenen.length} kare değiştirildi (${kareListesi(yenilenen.map((x) => x - 1))}) → ${don}`, { jobId: job.id });
  }
}

async function iptalTuket(job, t0) {
  // ÖNEMLI: flag tik() BAŞLADIKTAN SONRA yazılmış olabilir — in-memory job bunu bilmiyor.
  const tazeBakis = await state.bul(job.id).catch(() => null);
  if (!tazeBakis || !tazeBakis.render_iptal) return false;

  // DİKKAT: kayıt TAZE NESNE üzerinden yapılır, elimizdeki `job` üzerinden değil.
  // state.kaydet() yalnızca çağıranın kendi okuduğu tabana göre DEĞİŞEN alanları yazar;
  // render_iptal bu tikten sonra BAŞKA bir nesneyle (mesaj handler'ı) yazıldığı için
  // `job`un tabanında hiç yok. Ondan silmek "değişiklik yok" sayılıyor ve bayrak depoda
  // TAKILI KALIYORDU: iş ONAY_BEKLIYOR_VIDEO'ya dönüyor ama operatör yeniden onayladığında
  // montaj zinciri ilk iptal noktasında kendini durduruyor, render bir daha hiç başlamıyordu.
  // tazeBakis bayrağı tabanında taşıdığı için silme gerçekten yazılır.
  delete tazeBakis.render_iptal;
  delete tazeBakis.op;
  delete tazeBakis.render_izni;
  tazeBakis.deneme = 0; tazeBakis.buyukDeneme = 0; tazeBakis.hata = null; tazeBakis.hata_durum = null;
  // Yeni tur: iptal edilmiş montajın CapCut projesi/aşaması taşınmamalı. Taşınırsa operatör
  // yeniden onayladığında akış "export_bekliyor" görüp ESKİ projeyi yoklar ve o proje export
  // edilirse iptal edilen turun videosu yeni turun sonucu sayılır. Kredi harcanmaz: görsel
  // ve ses artifact'lerine dokunulmuyor.
  montajTuruYenile(tazeBakis);
  tazeBakis.durum = "ONAY_BEKLIYOR_VIDEO";
  tazeBakis.elleOnay = false;
  tazeBakis.onayIstendi = false;
  tazeBakis.guncellendi = new Date().toISOString();
  await state.kaydet(tazeBakis);
  // Elimizdeki nesneyi de kaydedilen hâle çek: tik'in geri kalanı bu nesneye bakıyor.
  Object.assign(job, tazeBakis);
  await log.bilgi("FFMPEG_MONTAJ", "render operatörce durduruldu → altyazı seçimine dönüldü (medya korunuyor)", { jobId: job.id, sure: Date.now() - t0 });
  return true;
  }

async function tik() {
  if (tikKilidi) return;
  tikKilidi = true;
  // Bekleyen zincir varsa iptal: ŞU AN çalışan tik onun yerine geçiyor.
  //
  // Bu satır olmadan zincirler ÜST ÜSTE BİNİYOR. Zincirleme eskiden yalnızca kısa ömürlü
  // aktif adımlarda vardı ve durum hızla değiştiği için kendiliğinden sönüyordu. Yoklama
  // beklemesi de zincirlenince (v0.31.35) durum dakikalarca SESLENDIRME'de kalıyor ve
  // 1 dakikalık alarmın her ateşlemesi PARALEL bir zincir daha doğuruyordu:
  // 4 dakika sonra dakikada 4 değil ~16 yoklama. Sağlayıcıyı boşuna dövüyordu.
  if (zincirZamanlayici) { clearTimeout(zincirZamanlayici); zincirZamanlayici = null; }
  let zincirle = false;
  let zincirMs = 250; // adımlar arası hızlı geçiş; poll beklemesinde bekleme süresine çekilir
  let aktifJobId = null;
  try {
    // Fren çekiliyse ZİNCİR de durur. Eskiden bu bayrağa yalnızca alarm bakıyordu; tik kendini
    // zincirlediği için duraklatma emri SÜREN bir akışı durdurmuyordu — "durdurdum" denen sistem
    // adım adım ilerlemeye devam ediyordu. ilerlet() freni önce bıraktığı için operatör
    // aksiyonları bu kapıdan etkilenmez. Kredisiz yoklama adımları frende de sürer (frendeSurebilirMi).
    const frende = await yasam.duraklatildiMi();
    if (frende && !(await frendeSurenIsVarMi())) return;
    // NOT: tamamlanan işlerin medyası artık OTOMATİK silinmiyor — re-montaj (↺) mümkün olsun diye
    // görseller/ses korunuyor. Temizlik yalnızca "Biteni temizle" ile (elle) yapılır.

    // Yalnız açık işler: bitmiş işler ayrı anahtarda (state.js) ve her tikte okunmaz.
    const tumu = await state.acikJoblar();
    await bildirim.rozetGuncelle(tumu);
    await bildirim.izleriBudama(tumu.map((j) => j.id));
    // Claude Code'un iş klasörlerine bıraktığı düzenlemeler. Adım çalışmadan ÖNCE: bu noktada
    // hiçbir adım işi elinde tutmuyor, düzenleme süren bir adımın kaydıyla ezilemez.
    try { await diskDuzenlemeleriniUygula(tumu); }
    catch (e) { await log.uyari("DUZENLEME", "diskten düzenleme okunamadı: " + String((e && e.message) || e)); }
    // CapCut export bekleyen işler kuyruğu tutmaz (atilBekliyor) ama export'ları yine izlenmeli.
    // Kendi try'ında: yoklama patlarsa (2026-10-18: FFmpeg temizliğinde silinen montajMotoru'na
    // çıplak başvuru ReferenceError veriyordu) tik'in geri kalanı — aktif iş, onaylar — ölmesin.
    try { await exportKuyruguYokla(tumu); }
    catch (e) { await log.uyari("FFMPEG_MONTAJ", "export kuyruğu yoklaması: " + String((e && e.message) || e)); }
    // "İşi bitir" bir adım sürerken istendiyse bayrak bırakılmıştı; hiçbir adım işi tutmuyorken
    // (tik başı) uygulanır. Liste yerinde güncellenir ki aktif iş seçimi bitmişi atlasın.
    for (const j of tumu) if (j.bitir_istendi && j.durum !== "TAMAM") await isiBitir(j, "operatör");
    // Aynı liste: aktifJob() depoyu ikinci kez okuyup her işi yeniden klonluyordu.
    for (const j of tumu) if (j.external_ai_wait && await externalAI.cevapHazir(j.external_ai_wait)) { delete j.external_ai_wait; await state.kaydet(j); }
    const job = state.aktifJobSec(tumu);
    if (job?.external_ai_wait) return;
    // Kapıdan sonra aktif iş değişmiş olabilir (düzenleme, isiBitir): frende yeniden bak.
    if (frende && !frendeSurebilirMi(job)) return;
    if (frende && !frendeBildirilen.has(job.id + job.durum)) {
      frendeBildirilen.add(job.id + job.durum);
      await log.bilgi(job.durum, "akış duraklatılmış; kredisiz adım sürüyor (yeni Flow/TTS yok)", { jobId: job.id });
    }
    if (!job) {
      // Boştayken: analitik taraması yayınlanmış (bitmiş) işlere bakar.
      await analyticsTara(await state.tumJoblar());
      return;
    }
    aktifJobId = job.id;
    calisiyor.add(job.id); // mesaj handler'larına "bu job şu an işleniyor" sinyali
    adimBaslangici.set(job.id, Date.now());
    // `tumu` listesi tik başında okundu; export yoklaması ve disk düzenlemeleri (helper HTTP)
    // sürerken `calisiyor` boştu ve adimaDon / gorselDegistir / artifactYenile kapıdan geçip işi
    // değiştirmiş olabilir. Bayat kopyayla adım çalıştırmak Flow kredisi harcatıyordu: taze
    // kaydı oku, durum/tur değiştiyse bu tiki atla (sonraki tik yeni durumu işler).
    {
      const taze = await state.bul(job.id).catch(() => null);
      if (!taze) return;
      if (taze.durum !== job.durum || Number(taze.montaj_revizyon || 0) !== Number(job.montaj_revizyon || 0)
          || Number(taze.image_generation || 0) !== Number(job.image_generation || 0)) {
        await log.bilgi(job.durum, "iş tik sırasında değişti (" + taze.durum + "); adım sonraki tikte", { jobId: job.id });
        return;
      }
      Object.assign(job, taze);
    }
    // Önceki worker kredi harcayan bir isteğin ortasında ölmüş olabilir; öyleyse adımı
    // körlemesine tekrarlamak yerine dur ve operatöre sor.
    if (await opDogrula(job)) return;

    let oturumHatasi = false;
    let bekleCooldown = false; // MAX_DENEME hızlı deneme bittiyse alarmı bekle (soğuma)
    const oncekiDurum = job.durum;
    const t0 = Date.now();
    try {
      // Operatör iptali tik'ler ARASINDA yazılmış olabilir; adımı ilerletmeden önce bak.
      // CapCut yolunda bu tek yakalama noktası: export beklenirken hiçbir şey patlamadığı
      // için catch'e hiç düşülmüyor.
      if (await iptalTuket(job, t0)) return;
      // Arşiv klasörü konu belli olur olmaz BİR KEZ sabitlenir; başlık seçilince ad
      // değişip işin dosyaları iki klasöre bölünmesin (bkz. kanal-istemci.isKlasorAdi).
      if (!job.arsiv_klasor && String(job.konu || "").trim()) job.arsiv_klasor = kanalIstemci.isKlasorAdi(job);
      await adimIlerlet(job);
      job.deneme = 0;
      job.buyukDeneme = 0; // adım ilerledi → soğuma sayacı sıfırlanır
      job.hata = null;
      job.oturumBildirildi = false;
      // Adım sonucu: durum değiştiyse geçişi yaz. Onay bekleyen durumlar tik başına
      // "devam ediyor" spam yapmasın — operatör tıklayana kadar sessiz kalır.
      const sure = Date.now() - t0;
      if (job.durum !== oncekiDurum) await log.basari(oncekiDurum, `→ ${job.durum}`, { jobId: job.id, sure });
      // export_bekliyor da fiilen bir ONAY durumu: iş montajda görünüyor ama akış operatörün
      // CapCut'ta Export'a basmasını bekliyor. Durum adı FFMPEG_MONTAJ olduğu için
      // ONAY_DURUMLARI'na takılmıyordu ve tik başına satır yazıyordu.
      else if (!ONAY_DURUMLARI.has(oncekiDurum) && job.render_asama !== "export_bekliyor")
        await log.bilgi(oncekiDurum, "devam ediyor", { jobId: job.id, sure });
    } catch (e) {
      const mesaj = String(e);
      // Buraya düşmek genelde isteğin istemci tarafında BAŞARISIZ olduğunu bilmek demek; o
      // durumda iz temizlenir, yoksa sıradan bir ağ hatası işi gereksiz yere durdururdu.
      // AMA sonucu bilinmeyen hatalarda (FLOW_BELIRSIZ / SES_BELIRSIZ) iz KORUNUR: sağlayıcı
      // isteği almış ve kredi harcamış olabilir, körlemesine tekrar edilmemeli.
      // Sınıflandırma ve tekrar politikası lib/orkestra.js'te — iç içe if/else olarak burada
      // yaşarken test edilemiyordu, oysa projenin en pahalı hatası tam bu daldan çıkar.
      // Render'ı operatör kendisi durdurduysa bu bir HATA değil: tekrar deneme sayacı işletilmez,
      // iş altyazı seçimine döner.
      // ÖNEMLI: flag tik() BAŞLADIKTAN SONRA yazıldı — in-memory job bunu bilmiyor. Taze kaydı oku.
      if (await iptalTuket(job, t0)) return;
      const sinif = orkestra.hataSinifla(mesaj);
      // İz yalnızca sonucu BİLİNEN hatalarda temizlenir. Belirsizlikte korunur: sağlayıcı isteği
      // almış ve kredi harcamış olabilir, sonraki tik körlemesine tekrar etmemeli.
      if (sinif !== orkestra.SINIF.BELIRSIZ) delete job.op;
      if (externalAI.bekliyorMu(e)) {
        job.external_ai_wait = externalAI.bekleyenAnahtar(e);
        job.hata = null; job.deneme = 0; job.buyukDeneme = 0;
        if (await state.bul(job.id)) await state.kaydet(job);
        await log.bilgi(oncekiDurum, "Dış AI cevabı bekleniyor: " + job.external_ai_wait, { jobId: job.id });
        zincirle = true;
        return;
      }

      // TEK KARE yenilemesi (GORSEL_DEGISTIRME) sonucu bilinen bir hatayla düşerse iş HATA'ya
      // çekilmez: kare eski hâliyle durur, iş geldiği onay kapısına döner. Eskiden Flow reddi
      // ("olağan dışı etkinlik") bütün işi HATA'da kilitliyordu; idx silinmiş HATA'dan yeniden
      // deneme de "geçerli indeks bulunamadı" ile tekrar düşüyordu. Belirsiz sonuç (kredi harcanmış
      // olabilir) yine aşağıdaki yoldan HATA'ya gider.
      // URL alınmışsa (Faz 1 bitti, kredi harcandı) kapıya dönme: Faz 2 (indirme) genel tekrar
      // politikasıyla yeniden denenir; eskiden bekleyen URL silinip ikinci Flow isteği yapılıyordu.
      const degBekleyen = job.gorsel_degistir_bekleyen;
      if (oncekiDurum === "GORSEL_DEGISTIRME" && sinif !== orkestra.SINIF.BELIRSIZ && sinif !== orkestra.SINIF.OTURUM
          && !(degBekleyen && (degBekleyen.url || (Array.isArray(degBekleyen.urller) && degBekleyen.urller.length)))) {
        const kalan = degistirKuyrugu(job);
        await degistirBitir(job, { hata: orkestra.hataMetni(mesaj), hataKare: kalan[0], kalan, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.BELIRSIZ) {
        // İstek gönderildi ama sonucu bilinmiyor (zaman aşımı / bağlantı koptu). Otomatik tekrar
        // krediyi ikinci kez harcayabileceği için işi hemen durdur ve insan kontrolü iste.
        const sesMi = orkestra.sesMi(mesaj);
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        if (sesMi) job.ses_belirsiz = true; else job.flow_belirsiz = true;
        job.durum = "HATA";
        await log.hata(oncekiDurum, `${sesMi ? "Seslendirme" : "Flow"} sonucu belirsiz — otomatik tekrar durduruldu: ` + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.ENGEL) {
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        job.durum = "HATA";
        await log.hata(oncekiDurum, (/CAPCUT_ENGEL/i.test(mesaj) ? "CapCut engeli — otomatik tekrar durduruldu, operatör gerekli: " : "Flow hazırlık/güvenlik engeli — otomatik tekrar durduruldu: ") + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.SES_DURDUR) {
        // Task ya sunucuda yok/başarısız, ya da makul sürede bitmedi. Aynı task'ı sorgulamak
        // sonsuza dek aynı sonucu verir; yeni ses üretimi ise KREDİ harcar → karar operatörün.
        if (orkestra.sesTaskiOlduMu(mesaj)) {
          // Task'ın kullanılamaz olduğu KANITLI: izi şimdi temizle ki ↻ takılmasın.
          delete job.ses_task_id;
          delete job.ses_parcalar;
          delete job.ses_bekleme_sonu;
          delete job.altyazi_istendi; delete job.altyazi_son_istek;
          delete job.altyazi_bekleme_sonu;
          delete job.kelime_zamanlari;
        }
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        job.durum = "HATA";
        await log.hata(oncekiDurum, "seslendirme durduruldu, operatör gerekli: " + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.OTURUM) {
        // Oturum düştü: ölümcül sayma, sayaç ilerletme. Beklet; operatör giriş yapınca devam eder.
        oturumHatasi = true;
        job.hata = mesaj;
        job.oturumBildirildi = true;
        await log.uyari(oncekiDurum, "oturum bekliyor: " + mesaj, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.KOTA) {
        // Kota doldu: hızlı tekrar faydasız, doğrudan soğuma turu say.
        const karar = orkestra.kotaKarari({ buyukDeneme: job.buyukDeneme, maxBuyuk: MAX_BUYUK });
        job.deneme = karar.deneme;
        job.buyukDeneme = karar.buyukDeneme;
        job.hata = mesaj;
        job.hata_durum = oncekiDurum;
        bekleCooldown = karar.bekle;
        await log.uyari(oncekiDurum, `kota doldu → ~1 dk sonra tekrar (tur ${karar.buyukDeneme}/${MAX_BUYUK}): ${mesaj}`, { jobId: job.id, sure: Date.now() - t0 });
        if (karar.durdur) {
          job.durum = "HATA";
          await log.hata(oncekiDurum, `kota aşımı: ${MAX_BUYUK} tur beklendi, iş durduruldu — ↻ ile elle denenebilir`, { jobId: job.id });
        }
      } else {
        // İki kademeli otomatik tekrar: hızlı denemeler, sonra soğumalı turlar. Adım hata verince
        // durum değişmediği için iş ZATEN aynı adımdan devam eder (Flow flow_index'ten, ses
        // task_id'den) — "kaldığı yerden" korunur.
        const karar = orkestra.tekrarKarari({ deneme: job.deneme, buyukDeneme: job.buyukDeneme, maxDeneme: MAX_DENEME, maxBuyuk: MAX_BUYUK });
        const gosterilen = karar.deneme || MAX_DENEME; // sayaç sıfırlandıysa son deneme numarasını göster
        job.deneme = karar.deneme;
        job.buyukDeneme = karar.buyukDeneme;
        job.hata = mesaj;
        job.hata_durum = oncekiDurum;
        bekleCooldown = karar.bekle;
        await log.hata(oncekiDurum, `${mesaj} (deneme ${gosterilen}/${MAX_DENEME})`, { jobId: job.id, sure: Date.now() - t0 });
        if (karar.durdur) {
          job.durum = "HATA";
          await log.hata(oncekiDurum, `iş durduruldu (${MAX_BUYUK} tur denendi) — ↻ ile elle denenebilir`, { jobId: job.id });
        } else if (karar.bekle) {
          await log.uyari(oncekiDurum, `${MAX_DENEME} hızlı deneme başarısız → ~1 dk sonra otomatik tekrar (tur ${karar.buyukDeneme}/${MAX_BUYUK})`, { jobId: job.id });
        }
      }
    }
    job.guncellendi = new Date().toISOString();
    // İptal koruması: tik sırasında iş silindiyse geri yazma (kendini diriltmesin)
    const halen = await state.bul(job.id);
    if (halen) {
      await state.kaydet(job);
      // Operatör çağrısı: iş bir onay kapısına ya da HATA'ya YENİ geldiyse haber ver.
      // Kapı açıldığını görmenin tek yolu dashboard'a bakmaktı; sekme arkadayken iş
      // saatlerce sessizce bekliyordu.
      await bildirim.kapiBildir(job);
      // Aktif adımlar arasında alarmı beklemeden zincirle; onay kapısında ve bitişte dur.
      // DİKKAT: burada startsWith("ONAY_BEKLIYOR") kullanılıyordu — "GEMINI_ONAY_BEKLIYOR"
      // bu ifadeyle BAŞLAMADIĞI için Gemini onayında sistem 250 ms'de bir boşuna dönüyordu.
      const bekliyor = ONAY_DURUMLARI.has(job.durum);
      const bitti = BITMIS_DURUMLARI.includes(job.durum);
      // Adım "sonuç bekliyorum" dediyse (harici servis polling'i) kısa bir bekleme kurulur.
      //
      // Eskiden bu durumda HİÇ zincirleme yapılmıyordu ve sonraki tik 1 dakikalık alarmdan
      // geliyordu: SES_POLL_ARALIK_MS 15 sn yazmasına rağmen gerçek yoklama aralığı 60 sn'ydi.
      // Ses ya da altyazı hazır olduktan sonra ortalama 30 sn boşuna bekleniyordu, üstelik
      // bu iki kez oluyordu (ses, sonra altyazı).
      const kalanPoll = Number(job.sonrakiKontrol || 0) - Date.now();
      // Oturum hatası ya da soğuma turunda hızlı zincirleme yok — alarmı bekle (~1 dk).
      if (!bekliyor && !bitti && !oturumHatasi && !bekleCooldown) {
        zincirle = true;
        // Bekleme varsa tam süresi kadar uyu; yoksa adımlar arası hızlı geçiş.
        zincirMs = kalanPoll > 0 ? Math.min(kalanPoll, SES_POLL_ARALIK_MS) : 250;
      }
    }
  } finally {
    if (aktifJobId) { calisiyor.delete(aktifJobId); adimBaslangici.delete(aktifJobId); sonIslenme.set(aktifJobId, Date.now()); }
    tikKilidi = false;
    // setTimeout MV3 worker'ını hayatta tutmayı GARANTİ ETMEZ; worker ölürse 1 dk'lık alarm
    // devralır. Yani bu en kötü ihtimalle eski davranışa döner, hiçbir durumda kötüleştirmez.
    // AYNI ANDA EN FAZLA BİR zincir: handle saklanır, sonraki tik başında iptal edilir.
    if (zincirle) zincirZamanlayici = setTimeout(() => { zincirZamanlayici = null; tik(); }, zincirMs);
  }
}

// --- Faz 1: adım → sağlayıcı dağıtımı ---------------------------------------
// Adım yürütme nesnesi: adımların orkestratörden istediği her şey TEK yerde kurulur ve
// aynı DEĞİŞMEZ referans her adıma geçirilir. Sağlayıcı çözümlemesi, telemetri sarmalı
// ve zamanlama bütçeleri buradan gelir (bkz. lib/step-runtime.js).
const adimRuntime = stepRuntime.kur({
  state,
  opBasla,
  opBitir,
  blobIndir,
  onayKapisi,
  sonrakiDurum,
});

// Claude sohbeti metni gördü mü? Senaryoyu Gemini yazdıysa sohbette metin YOKTUR;
// bu durumda sohbetMetniSenkronla çağrılmaz ve ileride Claude'a giden adımlar
// (başlık, görsel promptları) güncel metni kendiliğinden enjekte eder — mekanizma
// zaten var (bkz. claudeIcinGuncelSenaryo).

// Onay kapısı: dashboard'dan elle onay bekler. true dönerse akış devam eder.

// Test işinde onay kapıları kendiliğinden açılır: deneme turunda en yavaş halka insan
// beklemek. Yayın işlerinde kapılar aynen duruyor — bayrak işin üzerinde sabit olduğu için
// bir ayar yanlışlıkla üretimi otomatiğe alamaz.
async function onayKapisi(job) {
  if (job.elleOnay) { job.elleOnay = false; return true; }
  if (job.test_modu) return true;
  return false;
}


// İmzalı medya URL'lerini kısa ağ hatalarına karşı birkaç kez dene. Boş/bozuk blob hiçbir zaman
// başarılı kabul edilmez; çağıran adım hata verip aynı kalıcı durumdan devam eder.
async function blobIndir(url, tur) {
  if (!url) throw new Error(`${tur}: indirme URL'si yok`);
  let sonHata = null;
  let flowSayfasi = false;
  try { flowSayfasi = ["flow.google.com", "flow-content.google"].includes(new URL(url).hostname); } catch {}
  for (let deneme = 1; deneme <= 3; deneme++) {
    try {
      let blob;
      if (flowSayfasi) {
        blob = await flow.flowGorselIndir(url);
      } else {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        blob = await res.blob();
      }
      if (!blob || !blob.size) throw new Error("boş dosya döndü");
      // Oturum düşmüş bir kaynak HTTP 200 ile giriş sayfası döndürür; o HTML medya diye kaydedilmez.
      if (/^text\//i.test(blob.type || "")) throw new Error(`medya yerine sayfa döndü (${blob.type})`);
      return blob;
    } catch (e) {
      sonHata = e;
      if (deneme < 3) await new Promise((resolve) => setTimeout(resolve, deneme * 1000));
    }
  }
  throw new Error(`${tur}: indirme başarısız (3 deneme): ${String((sonHata && sonHata.message) || sonHata)}`);
}

async function adimIlerlet(job) {
  // Bekleme penceresi her adım denemesinde sıfırlanır; hâlâ beklemesi gereken adım
  // (ör. SESLENDIRME polling'i) bunu kendisi yeniden kurar.
  delete job.sonrakiKontrol;

  // WORKFLOW ENGINE ÖNCE. Üretim durumları artık işin pinli kanal workflow'u üzerinden
  // generic adıma çözülüyor; eski durum adı legacy adapter'da kalıyor, işleyici registry'den
  // geliyor. Aşağıda kalan dallar orkestratörün kendi işi: kuyruğa alma, operatör seçimi,
  // onay kapıları ve ana akış dışı yan durumlar.
  if (await workflowEngine.durumuIlerlet(job, adimRuntime)) return;

  switch (job.durum) {
    case "SIRADA":
      // Konu girilmediyse seçili sağlayıcı kanal bağlamını analiz edip kendisi bulsun.
      job.durum = sonrakiDurum(job, (job.konu && job.konu.trim()) ? "SENARYO_YAZILIYOR" : "KONU_BULMA");
      break;

    case "ONAY_BEKLIYOR_KONU": {
      // Operatör dashboard'dan bir fikir seçer (job.secilen_konu).
      if (!job.secilen_konu && job.test_modu && job.konu_onerileri?.length) {
        job.secilen_konu = job.konu_onerileri[0];
        await log.bilgi("ONAY_BEKLIYOR_KONU", "test işi — ilk öneri kendiliğinden seçildi", { jobId: job.id });
      }
      if (!job.secilen_konu) {
        break; // seçim bekle
      }
      job.konu = job.secilen_konu.baslik || job.konu;
      await log.basari("ONAY_BEKLIYOR_KONU", "seçilen: " + String(job.konu).slice(0, 90), { jobId: job.id });
      job.durum = sonrakiDurum(job, "SENARYO_YAZILIYOR");
      break;
    }

    case "GEMINI_ONAY_BEKLIYOR": {
      if (job.elleOnay) {
        job.elleOnay = false;
        job.durum = sonrakiDurum(job, "BASLIK_VE_PAKET");
        break;
      }
      break;
    }

    case "ONAY_BEKLIYOR_PROMPT":
      if (visualStep.flowX2Uygula(job)) {
        await log.bilgi("ONAY_BEKLIYOR_PROMPT", `x${job.flow_prompt_carpan} aktif: görsel kuyruğu ${job.gorsel_promptlar.length} kareye ayarlandı`, { jobId: job.id });
      }
      if (await onayKapisi(job)) job.durum = sonrakiDurum(job, "MEDYA_PLAN");
      break;

    case "GORSEL_DEGISTIRME": {
      // Kuyruktaki kareler ana üretim (FLOW_URETIM) gibi FLOW_GRUP'luk gruplarla yenilenir; her
      // tik bir grup. Gruplar arası yalnız ana üretimin oran limiti aralığı beklenir.
      // İki fazlı — FLOW_URETIM'deki bekleyen-result kalıbıyla aynı mantık:
      // Faz 1: Flow kredisi harcanır, URL'ler gorsel_degistir_bekleyen'e yazılır, persist edilir.
      // Faz 2: Bloblar indirilir (kredi harcanmaz). İndirme patlarsa Faz 2'den devam edilir,
      //        yeni Flow isteği gönderilmez. op kanıtı: bekleyen.urller var mı?
      const kuyruk = degistirKuyrugu(job);
      if (!kuyruk.length || kuyruk.some((i) => !Number.isInteger(i) || i < 0 || !job.gorsel_promptlar || !job.gorsel_promptlar[i])) {
        throw new Error("GORSEL_DEGISTIRME: geçerli indeks veya prompt bulunamadı");
      }
      job.gorsel_degistir_idx = kuyruk[0];
      let bekleyen = job.gorsel_degistir_bekleyen;
      // Sürüm öncesi tek kare kaydı {idx, url} grup biçimine çevrilir.
      if (bekleyen && !Array.isArray(bekleyen.idxler) && bekleyen.url) bekleyen = { idxler: [Number(bekleyen.idx)], urller: [bekleyen.url] };
      // Başka gruba ait terk edilmiş pending (ör. indirme sürekli hata → HATA → montajaDon
      // temizledi ama state'e yazılmadı). Fail-closed: yeniden üret.
      if (bekleyen && (!Array.isArray(bekleyen.idxler) || !Array.isArray(bekleyen.urller) || !bekleyen.urller.length
          || bekleyen.urller.length !== bekleyen.idxler.length || bekleyen.idxler.some((i, k) => Number(i) !== kuyruk[k]))) {
        await log.uyari("GORSEL_DEGISTIRME", `bekleyen kayıt kuyrukla uyuşmuyor (bekleyen: ${(bekleyen.idxler || [bekleyen.idx]).join(",")} · sıradaki: ${kuyruk[0]}) — eski pending temizleniyor`, { jobId: job.id });
        bekleyen = null;
        delete job.gorsel_degistir_bekleyen;
      }
      if (!bekleyen) {
        // Oran limiti ana üretimle aynı: uyumadan, tik zincirine bırakılarak beklenir.
        // Kanal aralığı (flow.grupAralikMs) media-step ile aynı.
        const ctxKare = await jobContext.olustur(job);
        const grupAralik = Number(ctxKare.ayarlar?.flow?.grupAralikMs) || FLOW_GRUP_ARALIK_MS;
        const kalanBekleme = orkestra.beklemeKalani(job.flow_son_istek, grupAralik);
        if (kalanBekleme > 0) { job.sonrakiKontrol = Date.now() + kalanBekleme; break; }
        const grup = kuyruk.slice(0, FLOW_GRUP);
        const promptlar = grup.map((i) => job.gorsel_promptlar[i]);
        // Her kare kendi sahne tipinin referansıyla üretilir (media-step ile aynı kural).
        const referansDosyalari = promptlar.map((p) => flow.sahneReferansi(p, ctxKare.format));
        const islemId = degistirIslemId(job, grup[0]);
        await log.bilgi("GORSEL_DEGISTIRME", (grup.length === 1 ? `gorsel ${grup[0] + 1}` : `kare ${kareListesi(grup)}`)
          + ` yeniden üretiliyor (Flow kredisi)` + (kuyruk.length > grup.length ? ` · sırada ${kuyruk.length - grup.length} kare` : ""), { jobId: job.id });
        job.flow_son_istek = Date.now();
        await opBasla(job, "GORSEL_DEGISTIRME");
        let urller;
        try {
          urller = await flow.uretCoklu(promptlar, ctxKare, { referansDosyalari, rpaIslemId: islemId });
        } catch (e) {
          const mesaj = String((e && e.message) || e);
          const sinif = orkestra.hataSinifla(mesaj);
          // Sonucu belirsiz (kredi harcanmış olabilir) ya da oturum: genel yol (HATA / tekrar).
          if (sinif === orkestra.SINIF.BELIRSIZ || sinif === orkestra.SINIF.OTURUM) throw e;
          // Kesin ret/hata: gruptan ondan ÖNCE üretilen kareler (kredisi harcandı) işlem kaydından
          // alınıp uygulanır; reddedilen ve sonraki kareler raporlanır, iş geldiği kapıya döner.
          await opBitir(job);
          const onek = (await flow.flowRpaKayitliUrller(islemId).catch(() => [])).slice(0, grup.length);
          let uygulanan = 0;
          if (onek.length) {
            try { await degistirUygula(job, grup.slice(0, onek.length), onek); uygulanan = onek.length; }
            catch (e2) { await log.uyari("GORSEL_DEGISTIRME", `reddedilen kareden önce üretilen ${onek.length} kare indirilemedi (${String((e2 && e2.message) || e2)}) — kalanlara eklendi`, { jobId: job.id }); }
          }
          const hataKare = Number.isInteger(e && e.kareIndeks) ? grup[e.kareIndeks] : grup[uygulanan];
          await degistirBitir(job, { hata: orkestra.hataMetni(mesaj), hataKare, kalan: kuyruk.slice(uygulanan) });
          break;
        }
        if (!urller.length) throw new Error("flow: yeni gorsel URL'si donmedi");
        bekleyen = { idxler: grup.slice(0, urller.length), urller };
        job.gorsel_degistir_bekleyen = bekleyen;
        await opBitir(job);
        await state.kaydet(job); // URL'ler kalıcı: indirme hatasında yeni Flow isteği yapılmaz
      }
      // Faz 2: indirme (tekrar maliyetsiz)
      await degistirUygula(job, bekleyen.idxler.map(Number), bekleyen.urller);
      delete job.gorsel_degistir_bekleyen;
      const kalan = kuyruk.slice(bekleyen.idxler.length);
      if (kalan.length) {
        job.gorsel_degistir_kuyruk = kalan;
        job.gorsel_degistir_idx = kalan[0];
        await log.basari("GORSEL_DEGISTIRME", `kare ${kareListesi(bekleyen.idxler)} değiştirildi · sırada ${kalan.length} kare`, { jobId: job.id });
        break;
      }
      await degistirBitir(job);
      break;
    }

    case "EK_GORSEL_YAZILIYOR": {
      // v0.24: "20 görsel ekle" isteği artık buraya gelir.
      // Claude çağrısı (dakikalar) mesaj handler'ından alındı — worker ölümüne dayanıklı.
      const adet = Math.min(20, Math.max(1, Math.round(Number(job.ek_gorsel_adet) || 10)));
      const oncekiAdet = (job.gorsel_promptlar || []).length;
      // Çarpan İŞİN pinli değeri. Sabit x2 kullanmak, x2 kapalı işte eklenen sahneleri
      // ikişer kez kuyruğa sokuyor ve flow_prompt_carpan'ı 2'ye çekip çapa yenilemenin
      // "ikişerli kuyruk" varsayımını bütün iş için bozuyordu.
      const carpan = visualStep.promptCarpani(job);
      await log.bilgi("EK_GORSEL_YAZILIYOR", `Claude'dan ${adet} ek sahne isteniyor`, { jobId: job.id });
      const r = await claude.ekGorselPromptYaz(job.senaryo, job.gorsel_promptlar, adet, job.claudeOturum, carpan, await jobContext.olustur(job));
      const ctxEk = await jobContext.olustur(job);
      const eklenecekPromptlar = visualStep.flowPromptlariniCogalt(promptZenginlestir.promptlariZenginlestir(r.promptlar,
        { baglam: job.gorsel_promptlar || [], karakterler: promptZenginlestir.karakterleriBirlestir(ctxEk.karakterler, job.gecici_karakterler) }).promptlar, carpan);
      const eklenecekCapalar = visualStep.flowCapalariniCogalt(r.capalar || [], carpan);
      job.gorsel_promptlar = (job.gorsel_promptlar || []).concat(eklenecekPromptlar);
      if (eklenecekCapalar.length === eklenecekPromptlar.length) {
        const mevcutCapalar = Array.isArray(job.gorsel_capalar) && job.gorsel_capalar.length === oncekiAdet
          ? job.gorsel_capalar
          : Array.from({ length: oncekiAdet }, () => "");
        job.gorsel_capalar = mevcutCapalar.concat(eklenecekCapalar);
      } else {
        job.gorsel_capalar = [];
      }
      job.flow_x2 = true;
      job.flow_prompt_carpan = carpan;
      job.claudeOturum = r.oturum;
      job.flow_index = Math.min(Number(job.flow_index || 0), oncekiAdet);
      job.flow_bekleyen = null;
      delete job.scene_plan;
      delete job.scene_plan_hatasi;
      delete job.scene_plan_onarildi;
      delete job.scene_plan_kaynak;
      job.medya_degisti = true;
      montajTuruYenile(job);
      job.final_video = null;
      delete job.ek_gorsel_adet;
      job.durum = "FLOW_URETIM";
      await log.basari("EK_GORSEL_YAZILIYOR", `${eklenecekPromptlar.length} yeni görsel kuyruğa eklendi (${r.promptlar.length} prompt x${carpan})`, { jobId: job.id });
      break;
    }

    default:
      // Tanınmayan durum. Switch'in default'u YOKTU: böyle bir işte adım hiç ilerlemediği için
      // tik "değişiklik yok" görüp 250 ms'de bir kendini zincirliyordu — sessiz bir sıcak döngü.
      // Artık iş durur ve operatöre görünür. (Emekliye ayrılan CAPCUT_* durumları şema göçüyle
      // FFMPEG_MONTAJ'a taşınır; buraya ancak bozuk/elle düzenlenmiş bir kayıt düşebilir.)
      job.hata = `tanınmayan durum: ${job.durum} — iş durduruldu`;
      job.hata_durum = job.durum;
      job.durum = "HATA";
      await log.hata("DURUM", `tanınmayan durum: ${job.hata_durum}`, { jobId: job.id });
      break;
  }
}
