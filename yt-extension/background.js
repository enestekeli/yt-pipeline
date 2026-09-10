// Orkestratör. Tek desen: uyan → oku → BİR adım ilerlet → yaz → uyu.
// Worker her an ölebilir; tüm durum chrome.storage'da (bkz. MIMARI.md 4.3).

import * as state from "./lib/state.js";
import * as log from "./lib/log.js";
import * as claude from "./adapters/claude.js";
import * as gemini from "./adapters/gemini.js";
import * as flow from "./adapters/flow.js";
import * as ses from "./adapters/ses.js";
import * as ffmpeg from "./adapters/ffmpeg.js";
import * as capcut from "./adapters/capcut.js";
import * as gorseldb from "./lib/gorseldb.js";
import * as parsers from "./lib/parsers.js";
import * as paralel from "./lib/paralel.js";
import * as saglik from "./lib/saglik.js";
import * as saglayici from "./lib/saglayici.js";
import { PROMPT_IMZASI } from "./lib/sahneplan.js";
import * as telemetri from "./lib/telemetri.js";
import * as promptlar from "./lib/promptlar.js";
import * as format from "./lib/format.js";
import * as orkestra from "./lib/orkestra.js";
import * as bildirim from "./lib/bildirim.js";
import * as kanalIstemci from "./lib/kanal-istemci.js";
import * as yasam from "./lib/yasam.js";
import { MONTAJ_MOTORLARI, VARSAYILAN_MONTAJ_MOTORU } from "./lib/sozlesme.js";
import * as renderPlan from "./lib/render-plan.js";
import { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR, ONAY_DURUMLARI, BITMIS_DURUMLARI, SONLANDIRILMIS_DURUMLARI, MONTAJ_DURUMLARI, ILERLETEN_MESAJLAR, BASLIK_SECIM_ADEDI, JOB_PATCH_ALANLARI, ARTIFACT_YENILE_DURUM, ALTYAZI_PRESETLERI, ALTYAZI_ANIMASYONLARI, ALTYAZI_MODLARI, MEDYA_MODLARI } from "./lib/sozlesme.js";
import * as artifact from "./lib/artifact.js";
import { adimaDon, gorselRuntimeTemizle, montajTuruYenile } from "./lib/rewind.js";
import * as topicStep from "./steps/topic-step.js";
import * as jobContext from "./lib/job-context.js";

const MAX_DENEME = 3;   // aynı adımda hızlı deneme sayısı
const MAX_BUYUK = 6;    // soğuma süreli tur sayısı (her tur MAX_DENEME hızlı deneme + ~1 dk bekleme)
// Flow batch üretimi: tek istek içinde en fazla 3 sahne promptu gönderilir. x2 ile 6 request eder;
// Flow'u fazla zorlamadan paralellik sağlar. Dönen URL'ler
// Flow cevabındaki sıraya göre aynı indekslere yazılır.
const FLOW_GRUP = 3;
// x2 aktif: her sahne promptu Flow'a iki ayrı request olarak gider, iki farklı seed ile iki kare üretir.
const FLOW_PROMPT_CARPAN = 2;
// Gruplar arası minimum bekleme: Flow'un "Resource exhausted" oran limitine takılmamak için.
// Sıradaki grup bu bekleme dolmadan ateşlenemez; 15 grup × 10 sn ≈ 2.5 dk ek süre.
const FLOW_GRUP_ARALIK_MS = 10_000;
// Grup içi indirme eşzamanlılığı. Grup 6 kare taşıyor; 3 ile süre yarıya iner ve karşı
// tarafa aynı anda 6 istek gitmez. Sorun görülürse 1 yapmak sıralı davranışa döndürür.
const FLOW_INDIRME_ESZAMANLI = 3;
// Render semantiği sürümü. Aynı SRT/ayar/medya girdileriyle farklı MP4 üretecek
// FFmpeg filtre veya ASS compiler davranışı değişirse artır (girdi değişmese bile).
// Örnekler: highlight rengi, gap davranışı, xfade parametresi, font size vb.
const FFMPEG_FILTRE_REV = 18; // 18: mikro-SRT + active_word/phrase render ayrımı, font/margin değişiklikleri
// Harici servis yoklama aralığı. Bu değer artık GERÇEKTEN geçerli: tik, bekleme süresi kadar
// kendini zincirliyor. Eskiden yalnızca "zincirleme yapma" anlamına geliyordu ve sonraki tik
// 1 dakikalık alarmdan geldiği için efektif aralık 60 sn'ydi.
const SES_POLL_ARALIK_MS = 15000;
// Bütçeler tik SAYISI değil duvar saati. Tik sayısına dayandıklarında gerçek karşılıkları
// alarm periyoduna bağlı kalıyor ve yoklama hızlanınca sessizce kısalıyorlardı.
// Değerler önceki EFEKTİF sürelerle aynı tutuldu — hızlandırma bütçeleri daraltmamalı.
const SES_AZAMI_BEKLEME_MS = 30 * 60 * 1000;       // ses üretimi (eskiden 30 poll × 60 sn)
const ALTYAZI_AZAMI_BEKLEME_MS = 12 * 60 * 1000;   // SESLENDIRME'de altyazı (eskiden 12 tik × ~60 sn)
const ALTYAZI_KURTARMA_SURESI_MS = 6 * 60 * 1000;  // FFMPEG_MONTAJ yedek penceresi (eskiden 6 tik)
// Altyazı export'u periyodik yeniden POST edilir: tek seferlik bayrak, POST sessizce
// başarısız olduğunda altyazının bir daha hiç tetiklenmemesine yol açıyordu.
const ALTYAZI_TEKRAR_ARALIK_MS = 4 * 60 * 1000;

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
  if (!job || !job.test_modu) return hedef;
  let i = AKIS_DURUMLARI.indexOf(hedef);
  if (i < 0) return hedef;
  while (i < AKIS_DURUMLARI.length && TEST_ATLANAN_DURUMLAR.includes(AKIS_DURUMLARI[i])) i++;
  return i < AKIS_DURUMLARI.length ? AKIS_DURUMLARI[i] : hedef;
}

// Çarpan İŞ ÜZERİNDE sabitlenir (motor ve test bayrağıyla aynı gerekçe): akış ortasında ayar
// değişirse yarısı x2 yarısı x1 üretilmiş bir kuyruk kalırdı ve indeks hizası bozulurdu.
// job.flow_prompt_carpan GORSEL_PROMPT adımında yazılıyor; burada yalnızca okunuyor.
function promptCarpani(job) {
  if (job && job.test_modu) return 1;
  const pinli = Number(job && job.flow_prompt_carpan);
  return Number.isFinite(pinli) && pinli >= 1 ? pinli : FLOW_PROMPT_CARPAN;
}

function flowPromptlariniCogalt(promptlar, carpan = FLOW_PROMPT_CARPAN) {
  const liste = (promptlar || []).filter(Boolean);
  if (carpan <= 1) return liste;
  return liste.flatMap((p) => Array.from({ length: carpan }, () => p));
}

function flowX2Uygula(job) {
  if (!job || job.flow_x2 || Number(job.flow_index || 0) > 0 || !Array.isArray(job.gorsel_promptlar)) return false;
  const carpan = promptCarpani(job);
  job.gorsel_promptlar = flowPromptlariniCogalt(job.gorsel_promptlar, carpan);
  if (Array.isArray(job.gorsel_capalar) && job.gorsel_capalar.length) {
    job.gorsel_capalar = flowPromptlariniCogalt(job.gorsel_capalar, carpan);
  }
  // Çarpan 1 olsa da işaretleniyor: aksi halde her tikte yeniden denenirdi.
  job.flow_x2 = true;
  job.flow_prompt_carpan = carpan;
  job.flow_bekleyen = null;
  return true;
}

function alarmKur() {
  chrome.alarms.create("tik", { periodInMinutes: 1 });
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
    await log.ekle("kanal profili diskten okunamadı, önbellek kullanılıyor: " + (e && e.message ? e.message : e));
  }
}

chrome.runtime.onInstalled.addListener(() => { alarmKur(); yasam.duraklat(); kanalProfiliniTazele(); panelAc().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { alarmKur(); yasam.duraklat(); kanalProfiliniTazele(); panelAc().catch(() => {}); });
chrome.action.onClicked.addListener(() => panelAc().catch(() => {}));

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "tik") return;
  if (await yasam.duraklatildiMi()) return;
  tik();
});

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

// Popup'tan gelen komutlar
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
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
      const job = await state.jobEkle(msg.konu, { testModu: !!msg.testModu });
      cevapla({ ok: true, id: job.id });
      ilerlet();
    } else if (msg.tip === "tik") {
      await ilerlet();
      cevapla({ ok: true });
    } else if (msg.tip === "saglikKontrol") {
      // Sağlayıcı canary'leri: KREDİ HARCAMAZ, içerik üretmez. Hepsi paralel koşar.
      try {
        const r = await saglik.hepsiniKontrolEt();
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
    } else if (msg.tip === "geminiKesfet") {
      try {
        cevapla({ ok: true, ...(await gemini.kesfet()) });
      } catch (e) {
        cevapla({ ok: false, hata: String(e && e.message || e) });
      }
    } else if (msg.tip === "gecmisiTemizle") {
      const silinenler = await state.bitmisleriSil(SONLANDIRILMIS_DURUMLARI); // HATA'ya dokunmaz
      for (const j of silinenler) {
        try { await gorseldb.jobSil(j.id); } catch (e) {}
      }
      cevapla({ ok: true, silinen: silinenler.length });
    } else if (msg.tip === "yenidenDene") {
      // Hataya düşen işi kaldığı adımdan devam ettir. Üretilmiş içerik (senaryo, görseller,
      // ses task'ı) korunur — baştan başlamaz, kredi/emek boşa gitmez.
      const j = await state.bul(msg.id);
      if (j) {
        const hedef = j.hata_durum || "SIRADA";
        j.durum = hedef;
        j.deneme = 0;
        j.buyukDeneme = 0;
        j.hata = null;
        j.oturumBildirildi = false;
        j.flow_belirsiz = false;
        j.ses_belirsiz = false;
        j.op_belirsiz = false;
        delete j.op;
        // Ses zaman aşımı veya 404 nedeniyle HATA'ya düşmüşse task_id geçersiz — temizle.
        if (j.ses_zaman_asimi) {
          delete j.ses_task_id;
          delete j.ses_bekleme_sonu;
          delete j.ses_zaman_asimi;
          delete j.altyazi_istendi; delete j.altyazi_son_istek;
          delete j.altyazi_bekleme_sonu;
          delete j.kelime_zamanlari;
          await log.bilgi("SESLENDIRME", "ses_task_id temizlendi — yeni seslendirme başlatılacak", { jobId: j.id });
        }
        await state.kaydet(j);
        await log.bilgi(hedef, "elle yeniden denendi", { jobId: j.id });
        cevapla({ ok: true, durum: hedef });
        ilerlet();
      } else cevapla({ ok: false, hata: "iş bulunamadı" });
    } else if (msg.tip === "konuSec") {
      // Operatör 15 fikirden birini seçti → işe yaz, senaryo adımına doğru ilerlet.
      const j = await state.bul(msg.id);
      if (j && j.konu_onerileri && j.konu_onerileri[msg.indeks]) {
        j.secilen_konu = j.konu_onerileri[msg.indeks];
        if (j.durum === "ONAY_BEKLIYOR_KONU") j.durum = "ONAY_BEKLIYOR_KONU"; // aynı; tik ilerletir
        await state.kaydet(j);
        await log.basari("ONAY_BEKLIYOR_KONU", "operatör seçti: " + String(j.secilen_konu.baslik || "").slice(0, 90), { jobId: j.id });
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
        j.secilen_basliklar = indeksler.sort((a, b) => a - b).map((i) => oneriler[i]);
        await state.kaydet(j);
        await log.basari("ONAY_BEKLIYOR_BASLIK", `A/B/C seçildi: ${String(j.secilen_basliklar[0].baslikDe || "").slice(0, 60)}…`, { jobId: j.id });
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
        await state.kaydet(j);
        await log.bilgi("FFMPEG_MONTAJ", "montaj elle yeniden kuruluyor (görsel/ses korunur, kredi harcanmaz)", { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      } else cevapla({ ok: false, hata: "iş bulunamadı" });
    } else if (msg.tip === "onayVer") {
      // Popup/dashboard'dan onay: prompt onayı ya da video onayı adımını geçir (Telegram gerekmez).
      const j = await state.bul(msg.id);
      if (j && (j.durum === "ONAY_BEKLIYOR_PROMPT" || j.durum === "ONAY_BEKLIYOR_GORSEL" || j.durum === "ONAY_BEKLIYOR_VIDEO")) {
        // Prompt onayında medya stratejisi atomik gönderilir.
        if (j.durum === "ONAY_BEKLIYOR_PROMPT" && msg.medyaStratejisi) {
          const mod = String(msg.medyaStratejisi.mod || "");
          j.medya_stratejisi = { mod: MEDYA_MODLARI.includes(mod) ? mod : "full_flow" };
        }
        // Video onayında dashboard altyazı taslağını atomik gönderir — preset+animation yarış yok.
        if (j.durum === "ONAY_BEKLIYOR_VIDEO" && msg.altyaziStili) {
          j.altyazi_stili = altyaziStiliDogrula(msg.altyaziStili);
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
        await log.basari(j.durum, "operatör onayladı (popup)", { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      } else cevapla({ ok: false, hata: "onay bekleyen adım değil" });
    } else if (msg.tip === "geminiOnayla") {
      // Operatör Gemini raporunu inceledi, "devam et" dedi.
      const j = await state.bul(msg.id);
      if (!j || j.durum !== "GEMINI_ONAY_BEKLIYOR") { cevapla({ ok: false, hata: "bekleyen Gemini onayı yok" }); return; }
      j.elleOnay = true;
      await state.kaydet(j);
      await log.basari("GEMINI_ONAY_BEKLIYOR", "operatör onayladı — Gemini notu kaydedildi, devam", { jobId: j.id });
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
        const oneriler = await topicStep.yenile(msg.id);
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
    } else if (msg.tip === "gorselDegistir") {
      // v0.24: bu işlem artık mesaj handler'ında koşmuyor; GORSEL_DEGISTIRME durum makine
      // adımına taşındı. Handler yalnızca isteği doğrular, state'e yazar ve tik'i tetikler.
      // Böylece worker ölümüne karşı dayanıklı (op-lease korunur) ve global kilit gerekmez.
      const j = await state.bul(msg.id);
      const idx = Number(msg.indeks);
      const kilitliDurum = !!j && MONTAJ_DURUMLARI.includes(j.durum);
      if (!j || !Number.isInteger(idx) || !j.gorsel_promptlar || !j.gorsel_promptlar[idx]) {
        cevapla({ ok: false, hata: "gorsel promptu bulunamadi" });
      } else if (calisiyor.has(j.id) || kilitliDurum || j.durum === "GORSEL_DEGISTIRME" || idx >= Number(j.flow_index || 0)) {
        cevapla({ ok: false, hata: "bu kare henuz hazir degil veya akis su anda mesgul" });
      } else if (j.op) {
        cevapla({ ok: false, hata: "yarida kalmis bir islem var; once ↻ ile durumu netlestir" });
      } else {
        j.gorsel_degistir_idx = idx;
        // donDurum: TAMAM'daki iş → onay kapısına geri çekilir (final_video geçersiz).
        j.gorsel_degistir_sonra = j.durum === "TAMAM" ? "ONAY_BEKLIYOR_VIDEO" : j.durum;
        j.durum = "GORSEL_DEGISTIRME";
        j.hata = null;
        await state.kaydet(j);
        await log.bilgi("GORSEL_DEGISTIRME", `gorsel ${idx + 1} yeniden üretim kuyruğa alındı`, { jobId: j.id });
        cevapla({ ok: true });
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
      } else {
        const adet = Math.min(20, Math.max(1, Math.round(Number(msg.adet) || 10)));
        j.ek_gorsel_adet = adet;
        j.durum = "EK_GORSEL_YAZILIYOR";
        j.hata = null;
        await state.kaydet(j);
        await log.bilgi("EK_GORSEL_YAZILIYOR", `${adet * FLOW_PROMPT_CARPAN} kare (${adet} prompt x${FLOW_PROMPT_CARPAN}) kuyruğa alındı`, { jobId: j.id });
        cevapla({ ok: true });
        ilerlet();
      }
    } else if (msg.tip === "kredi") {
      try { cevapla({ ok: true, kalan: await ses.kredi() }); }
      catch (e) { cevapla({ ok: false, hata: String(e && e.message || e) }); }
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
      cevapla({ ok: true });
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
        cevapla({ ok: true, alanlar: Object.keys(profil.format || {}).length, promptlar: Object.keys(profil.promptlar || {}).length });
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
      // ekranın elindeki bayat kopyayla ezilmesin.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const degisiklikler = msg.degisiklikler || {};

      // gorsel_promptlar özel: görsel blob'ları IndexedDB'de jobId+INDEKS ile saklanıyor ve
      // flow_index kaçıncı promptun üretildiğini sayıyor. Üretim başladıktan sonra listeden
      // eleman silmek/eklemek tüm indeksleri kaydırır: üretilmiş görseller yanlış sahnelere
      // bağlanır, kredi harcanmış kareler çöpe gider. Diğer storyboard mesajları bu korumayı
      // yapıyordu, jobPatch atlıyordu.
      if (Object.prototype.hasOwnProperty.call(degisiklikler, "gorsel_promptlar")) {
        const yeni = degisiklikler.gorsel_promptlar;
        if (!Array.isArray(yeni)) { cevapla({ ok: false, hata: "gorsel_promptlar dizi olmalı" }); return; }
        if (calisiyor.has(j.id) || MONTAJ_DURUMLARI.includes(j.durum)) {
          cevapla({ ok: false, hata: "akış şu anda meşgul; aktif adım bitince tekrar dene" }); return;
        }
        const uretilen = Number(j.flow_index || 0);
        const mevcut = (j.gorsel_promptlar || []).length;
        if (uretilen > 0 && yeni.length !== mevcut) {
          cevapla({ ok: false, hata: `üretim başladıktan sonra sahne sayısı değiştirilemez (${mevcut} sahne, ${uretilen} üretildi). Metin düzeltmesi serbest; sahne eklemek için storyboard'daki "20 görsel ekle" düğmesini kullan.` });
          return;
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
      if (!yazilan.length) { cevapla({ ok: false, hata: "güncellenebilir alan yok" }); return; }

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

      await state.kaydet(j);
      await log.bilgi(j.durum, "iş ekranından düzenlendi: " + yazilan.join(", "), { jobId: j.id });
      cevapla({ ok: true, yazilan });
    } else if (msg.tip === "artifactYenile") {
      // Kullanıcı "Buradan yeniden üret" dedi: iş ilgili duruma geri atılır,
      // stale flag'ler temizlenir. Kredi harcayan adımlar yine onay kapısından geçer.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const dan = String(msg.dan || "");
      const hedefDurum = ARTIFACT_YENILE_DURUM[dan];
      if (!hedefDurum) { cevapla({ ok: false, hata: "bilinmeyen artifact: " + dan }); return; }
      if (calisiyor.has(j.id)) { cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" }); return; }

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
      j.durum = hedefDurum;
      j.hata = null;
      j.onayIstendi = false;
      await state.kaydet(j);
      await log.bilgi(dan, `yeniden üretim başlatıldı: ${dan} → ${hedefDurum}`, { jobId: j.id });
      cevapla({ ok: true });
      ilerlet();
    } else if (msg.tip === "renderIptal") {
      // Süren montajı yarıda kes. Krediyle alakası yok: görsel/ses IndexedDB'de duruyor,
      // yalnızca ffmpeg süreçleri öldürülür. Bayrak kill'den ÖNCE yazılır — /tamamla isteği
      // hemen patlayacağı için tik'in catch'i bayrağı hazır bulmalı, yoksa hata sayıp tekrar dener.
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      if (!MONTAJ_DURUMLARI.includes(j.durum)) { cevapla({ ok: false, hata: "render sürmüyor" }); return; }
      j.render_iptal = true;
      await state.kaydet(j);
      // RAM işareti: kalıcı bayrak sadece saniyede bir okunuyor, bu ise hazırlama/yükleme
      // zincirindeki bir sonraki iptal noktasında ANINDA yakalanır. Helper'daki ffmpeg
      // süreçlerini öldürmek zincirin yalnızca SON halkası: render henüz başlamadıysa
      // (görseller yükleniyorsa) öldürülecek süreç yoktur ama işi durdurmak yine gerekir.
      ffmpeg.iptalIsaretle(j.id);
      // CapCut yolunda öldürülecek ffmpeg süreci YOK: iş operatörün Export'una bakıyor.
      // Helper'a iptal sormak gereksiz ve cevabı hataysa aşağıdaki geri alma bayrağı
      // siliyordu — operatör "durdur"a basıyor, hiçbir şey olmuyordu.
      if (j.render_motoru === "capcut") {
        await log.uyari("FFMPEG_MONTAJ", "CapCut export beklemesi durduruldu → altyazı seçimine dönülüyor", { jobId: j.id });
        cevapla({ ok: true });
        return;
      }
      try {
        await ffmpeg.iptal(j.id);
        await log.uyari("FFMPEG_MONTAJ", "render durdurma isteği gönderildi (hazırlama/yükleme/render zincirinin tamamı)", { jobId: j.id });
        cevapla({ ok: true });
      } catch (e) {
        // Helper'a ulaşılamadı: bayrağı geri al, yoksa render normal bitse bile iş
        // "iptal edildi" sanılıp ONAY_BEKLIYOR_VIDEO'ya düşerdi.
        delete j.render_iptal;
        await state.kaydet(j);
        ffmpeg.iptalIsaretiniSil(j.id);
        cevapla({ ok: false, hata: String((e && e.message) || e) });
      }
    } else if (msg.tip === "adimaDon") {
      const j = await state.bul(msg.id);
      if (!j) { cevapla({ ok: false, hata: "iş bulunamadı" }); return; }
      const hedef = String(msg.hedef || "");
      if (!hedef) { cevapla({ ok: false, hata: "adimaDon: hedef gerekli" }); return; }
      if (montajMesgul(j)) {
        cevapla({ ok: false, hata: "akış şu an meşgul; bitince tekrar dene" });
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
  return true;
});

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
  ffmpeg.iptalIsaretiniSil(tazeBakis.id);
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
  await ffmpeg.ilerlemeTemizle();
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
    // aksiyonları bu kapıdan etkilenmez.
    if (await yasam.duraklatildiMi()) return;
    // NOT: tamamlanan işlerin medyası artık OTOMATİK silinmiyor — re-montaj (↺) mümkün olsun diye
    // görseller/ses korunuyor. Temizlik yalnızca "Biteni temizle" ile (elle) yapılır.

    const tumu = await state.tumJoblar();
    await bildirim.rozetGuncelle(tumu);
    await bildirim.izleriBudama(tumu.map((j) => j.id));
    const job = await state.aktifJob();
    if (!job) return;
    aktifJobId = job.id;
    calisiyor.add(job.id); // mesaj handler'larına "bu job şu an işleniyor" sinyali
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

      if (sinif === orkestra.SINIF.BELIRSIZ) {
        // İstek gönderildi ama sonucu bilinmiyor (zaman aşımı / bağlantı koptu). Otomatik tekrar
        // krediyi ikinci kez harcayabileceği için işi hemen durdur ve insan kontrolü iste.
        const sesMi = orkestra.sesMi(mesaj);
        job.deneme = 0;
        job.hata = orkestra.hataMetni(mesaj);
        job.hata_durum = oncekiDurum;
        if (sesMi) job.ses_belirsiz = true; else job.flow_belirsiz = true;
        job.durum = "HATA";
        await log.hata(oncekiDurum, `${sesMi ? "Seslendirme" : "Flow"} sonucu belirsiz — otomatik tekrar durduruldu: ` + job.hata, { jobId: job.id, sure: Date.now() - t0 });
      } else if (sinif === orkestra.SINIF.SES_DURDUR) {
        // Task ya sunucuda yok/başarısız, ya da makul sürede bitmedi. Aynı task'ı sorgulamak
        // sonsuza dek aynı sonucu verir; yeni ses üretimi ise KREDİ harcar → karar operatörün.
        if (orkestra.sesTaskiOlduMu(mesaj)) {
          // Task'ın kullanılamaz olduğu KANITLI: izi şimdi temizle ki ↻ takılmasın.
          delete job.ses_task_id;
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
    if (aktifJobId) calisiyor.delete(aktifJobId);
    tikKilidi = false;
    // setTimeout MV3 worker'ını hayatta tutmayı GARANTİ ETMEZ; worker ölürse 1 dk'lık alarm
    // devralır. Yani bu en kötü ihtimalle eski davranışa döner, hiçbir durumda kötüleştirmez.
    // AYNI ANDA EN FAZLA BİR zincir: handle saklanır, sonraki tik başında iptal edilir.
    if (zincirle) zincirZamanlayici = setTimeout(() => { zincirZamanlayici = null; tik(); }, zincirMs);
  }
}

function timingReviewKarari(job, timingKaynak, scenePlanRedSebebi) {
  const kaynak = String(timingKaynak || "").trim();
  const policy = job && job.channelSnapshot && job.channelSnapshot.videoQuality
    && job.channelSnapshot.videoQuality.timing && typeof job.channelSnapshot.videoQuality.timing === "object"
    ? job.channelSnapshot.videoQuality.timing
    : null;

  // Geriye uyumluluk: kanal policy yoksa eski davranış korunur. Yalnız helper'ın açıkça
  // reddettiği scene plan review'a düşer; scene plan üretilmemiş fallback eski akış gibi biter.
  if (!policy) {
    return scenePlanRedSebebi
      ? { review: true, sebep: scenePlanRedSebebi, policy: null }
      : { review: false, sebep: null, policy: null };
  }

  const required = String(policy.required || "").trim();
  const accepted = Array.isArray(policy.accepted)
    ? policy.accepted.map((x) => String(x || "").trim()).filter(Boolean)
    : [];
  const kabul = accepted.length ? accepted : (required ? [required] : ["semantic_scene_plan"]);
  const fallbackPolicy = String(policy.fallbackPolicy || "review").trim();
  const kaynakKabul = kaynak && kabul.includes(kaynak);

  if (kaynakKabul) return { review: false, sebep: null, policy };
  if (fallbackPolicy === "accept" && !required && !accepted.length && !scenePlanRedSebebi)
    return { review: false, sebep: null, policy };
  if (fallbackPolicy === "accept" && kaynak && accepted.includes(kaynak))
    return { review: false, sebep: null, policy };

  const hedef = accepted.length ? accepted.join(", ") : (required || "semantic_scene_plan");
  const sebep = scenePlanRedSebebi
    ? scenePlanRedSebebi
    : `kanal timing policy ${hedef} istedi; helper ${kaynak || "bilinmeyen"} üretti`;
  return { review: true, sebep, policy };
}

// CapCut motoru adımı. FFmpeg'den TEMELDEN farklı bitiyor: proje kuruluyor, sonra iş
// operatörün Export'una bakıyor. Tik her uyandığında buradan geçip export'u yokluyor.
//
// Hiçbir dalda "TAMAM" denmiyor — yalnızca doğrulanmış MP4 yakalandığında. Bu ayrım
// kaybolursa operatör hiç export etmeden video hazır görünür.
async function capcutAdimi(job, scenePlan) {
  // Plan YALNIZCA proje kurulurken gerekiyor. Export beklenirken kurmak boşa iş; dahası
  // plan eksikse (ör. bir görsel sonradan stale oldu) sırf yoklama yapmak isterken hata
  // fırlatıp operatörün beklediği işi düşürüyordu.
  const planiKur = async () => {
    const ayarlar = await state.ayarlar();
    const plan = renderPlan.planKur({ ...job, scene_plan: scenePlan ? { plan: scenePlan } : job.scene_plan }, ayarlar);
    if (plan.hatalar.length) throw new Error("capcut: plan eksik — " + plan.hatalar.join(" · "));
    return plan;
  };

  // Proje kurulu değilse kur. projeKur idempotent: hazır projeye DOKUNMUYOR (operatörün
  // düzenlemeleri ve mevcut export korunur).
  if (job.render_asama !== "export_bekliyor" || !job.capcut_is_id) {
    await asamaYaz(job, "medya_yukleniyor");
    const r = await capcut.projeKur(job, await planiKur());
    if (r.uyumsuz) {
      // CapCut güncellenmiş ve şablon eski şemadan çıkarılmış. Üretilecek draft açılmayabilir;
      // hattı durdurmak yerine FFmpeg'e düşülüyor — video geç biter ama BİTER. Motor bu iş
      // üzerinde sabitleniyor, sonraki tik doğrudan FFmpeg yolundan devam ediyor.
      job.render_motoru = "ffmpeg";
      delete job.render_asama;
      delete job.capcut_is_id;
      delete job.capcut_proje;
      await log.uyari("FFMPEG_MONTAJ", "CapCut devre dışı → FFmpeg ile devam: " + r.uyumsuz.mesaj, { jobId: job.id });
      await state.kaydet(job);
      return;
    }
    job.capcut_is_id = r.isId;
    job.capcut_proje = r.proje;
    job.timing_kaynak = r.timingKaynak || null;
    job.timing_rev = r.timingRev || null;
    job.scene_plan_red_sebebi = r.scenePlanRedSebebi || null;
    job.scene_plan_timing_girdi = r.timingGirdi || null;
    const timingKarari = timingReviewKarari(job, r.timingKaynak, r.scenePlanRedSebebi);
    if (r.scenePlanRedSebebi) {
      delete job.scene_plan;
      job.scene_plan_hatasi = r.scenePlanRedSebebi;
    }
    if (timingKarari.review) {
      job.video_health = { timing: "degraded", reason: timingKarari.sebep, source: r.timingKaynak || null, revision: r.timingRev || null };
    } else {
      delete job.video_health;
      if (!r.scenePlanRedSebebi) delete job.scene_plan_hatasi;
    }
    job.render_asama = "export_bekliyor";
    await state.kaydet(job);
    if (r.yenidenKuruldu) {
      await log.basari("FFMPEG_MONTAJ", `CapCut projesi hazır: ${r.proje} — CapCut'ta açıp Export'a bas (1080p/30fps)`, { jobId: job.id });
      await bildirim.kapiBildir(job);
    }
  }

  // Export'u yokla. Uzun sürebilir (operatöre bağlı) — tik zincirini meşgul etmemek için
  // yoklama aralığı ses yoklamasıyla aynı bütçeden.
  const durum = await capcut.durum(job);
  job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;

  if (durum.durum === "proje_yok") {
    // Girdiler değişmiş ya da proje silinmiş: bir sonraki tikte yeniden kurulacak.
    delete job.capcut_is_id;
    job.render_asama = "hazirlik";
    await log.uyari("FFMPEG_MONTAJ", "CapCut projesi geçersizleşti — yeniden kurulacak", { jobId: job.id });
    await state.kaydet(job);
    return;
  }
  if (durum.durum === "gecersiz") {
    // En sık sebep: operatör 720p export etti ya da kuyrukta YANLIŞ projeyi export etti.
    // İş TAMAM'a çekilmiyor; operatör doğru ayarla yeniden export edince yakalanacak.
    await log.uyari("FFMPEG_MONTAJ", "export doğrulamayı geçmedi: " + (durum.hatalar || []).join(" · ")
      + " — CapCut'ta 1080p/30fps ile yeniden export et", { jobId: job.id });
    await state.kaydet(job);
    return;
  }
  if (durum.durum !== "hazir") {
    if (durum.durum === "cikti_yaziliyor" || durum.durum === "yaziliyor") job.render_asama = "cikti_yaziliyor";
    await state.kaydet(job);
    return;
  }

  const finalTimingKarari = timingReviewKarari(job, job.timing_kaynak, job.scene_plan_red_sebebi);
  job.final_video = "capcut. Çıktı: " + durum.dosya;
  job.montaj_ozet = "capcut montaj (" + job.capcut_proje + ")" + (finalTimingKarari.review ? " · ⚠️ SENKRON REVIEW" : "");
  // KAYNAK DAMGASI: CapCut yolunda "aynı girdi → aynı çıktı" garantisi YOK, operatör
  // timeline'a dokunmuş olabilir. İleride "neden yeniden render aldı/almadı" karmaşası
  // çıkmasın diye artifact'a yazılıyor.
  artifact.uretildi(job, "mp4", { motor: "capcut", proje: job.capcut_proje, operatorDuzenleyebilir: true, timingKaynak: job.timing_kaynak || null, timingRev: job.timing_rev || null });
  delete job.render_izni;
  job.render_asama = "tamam";
  job.durum = finalTimingKarari.review ? "ONAY_BEKLIYOR_VIDEO" : "TAMAM";
  const toplamSure = job.olusturuldu ? Date.now() - new Date(job.olusturuldu).getTime() : 0;
  if (finalTimingKarari.review) {
    await log.uyari("FFMPEG_MONTAJ", "CapCut çıktısı doğrulandı ama kanal timing policy nedeniyle video review kapısında tutuluyor: " + durum.dosya, { jobId: job.id, sure: toplamSure });
  } else {
    await log.basari("FFMPEG_MONTAJ", "CapCut çıktısı doğrulandı: " + durum.dosya, { jobId: job.id, sure: toplamSure });
  }
  await state.kaydet(job);
}

// Senaryo uzunluk bekçisi. Yarım kalan bir Claude cevabı (akış kesintisi, token limiti) tam
// metinden ayırt edilemeden ilerlerse seslendirmeye kadar gidip KREDİ harcıyordu. Hem ilk yazım
// hem de Gemini düzeltmesi sonrası aynı eşikten geçer — düzeltme yolu eskiden kontrolsüzdü.
async function senaryoUzunlukKontrol(metin, ctx = null) {
  const kelime = String(metin || "").trim().split(/\s+/).filter(Boolean).length;
  // format.formatOku(ctx) SAĞLAYICIDAN BAĞIMSIZ: dil/kelimeMin işin kanal snapshot'ından okunuyor, adapter'ın
  // bununla ilgisi yok. Adapter üzerinden çağırmak iki hata üretiyordu: burada
  // `senaryoSaglayici` kapsam dışıydı (bu fonksiyonun parametresi değil), ve Gemini
  // `formatOku` export etmediği için senaryo Gemini'ye yönlendirildiğinde çöküyordu.
  const fmt = await format.formatOku(ctx);
  const altSinir = Math.max(1, Math.round((fmt.kelimeMin || 0) * 0.7));
  return { kelime, altSinir, yeterli: kelime >= altSinir };
}

// --- Sağlayıcı sohbetindeki metnin tazeliği ---
// Claude başlık/görsel promptlarında "yukarıdaki video metni" diyerek AYNI sohbete güvenebilir.
// Operatör senaryoyu dashboard'dan düzenlerse sohbetteki sürüm eski kalır: seslendirme
// düzenlenmiş metni okur ama görseller eski metne göre planlanır. Bu ayrışmayı yakalamak
// için sohbetin gördüğü metnin hash'i job'da tutulur.
//
// senkronla(): metin Claude tarafından yazıldığı an çağrılır — sohbet o an tanım gereği senkron.
function sohbetMetniSenkronla(job, saglayiciAdi) {
  if (saglayiciAdi === "claude") job.claude_senaryo_hash = artifact.hash(job.senaryo);
}

function senaryoSohbetDurumlariniGuncelle(job, metniGorenSaglayici) {
  if (metniGorenSaglayici === "claude") sohbetMetniSenkronla(job, "claude");
  else job.claude_senaryo_hash = null;
}

// Claude sohbeti bayatsa güncel metni döndürür (adapter onu araya bir güncelleme bloğu olarak sokar),
// senkronsa null. Hash hiç yoksa (eski işler) bayat SAYILMAZ: o işlerde sohbet zaten metni
// yazmış, gereksiz yere 4000 kelime tekrar göndermenin faydası yok.
// Üç durum, üçü de farklı davranış gerektiriyor:
//   alan HİÇ YOK  → eski iş; sohbet metni zaten yazmış, 4000 kelimeyi tekrar gönderme
//   alan null     → metni BAŞKA sağlayıcı yazdı; sohbette yok, MUTLAKA gönder (Faz 1)
//   alan hash     → karşılaştır; operatör düzenlediyse gönder
function claudeIcinGuncelSenaryo(job) {
  if (!job.senaryo) return null;
  if (!("claude_senaryo_hash" in job)) return null;
  if (!job.claude_senaryo_hash) return job.senaryo;
  return artifact.hash(job.senaryo) === job.claude_senaryo_hash ? null : job.senaryo;
}

function saglayiciIcinGuncelSenaryo(job, saglayiciAdi) {
  if (!job.senaryo) return null;
  if (saglayiciAdi === "claude") return claudeIcinGuncelSenaryo(job);
  // Gemini gibi stateless yollar aynı sohbet hafızasına güvenmez; metni açıkça alır.
  return job.senaryo;
}

// Adım → adapter modülü. Bilinmeyen sağlayıcıda SESSİZ KALMAZ: yönlendirme ayarı
// desteklenmeyen bir değere kayarsa hata akışın başında görünsün.
function adapterAl(saglayiciAdi) {
  if (saglayiciAdi === "claude") return claude;
  if (saglayiciAdi === "gemini") return gemini;
  throw new Error("bilinmeyen sağlayıcı: " + saglayiciAdi);
}

// Sohbet oturumu YALNIZCA Claude'da anlamlı: istekler convId/parentId ile aynı
// konuşmaya zincirleniyor. Gemini her çağrıda bağlamı açıkça aldığı için oturum
// tutmaz — null dönmek "oturum yok" demenin doğru yolu, çağıranlar bunu bekliyor.
function oturumAl(job, saglayiciAdi) {
  if (saglayiciAdi === "claude") return job.claudeOturum;
  return null;
}

function oturumYaz(job, saglayiciAdi, oturum) {
  if (saglayiciAdi === "claude") job.claudeOturum = oturum;
}

// --- Faz 1: adım → sağlayıcı dağıtımı ---------------------------------------
// Her çağrı telemetriye yazılır (sessiz; arayüzü yok, otomatik karar vermez).
// promptSurum = prompt METNİNİN hash'i: promptlar arayüzden düzenlenebildiği için elle
// sürüm tutmak kaçınılmaz olarak kayardı; hash kendiliğinden değişir.
// Dönen: { sonuc, saglayici } — sağlayıcı SONUÇLA BİRLİKTE döner.
//
// Adım içinde ikinci kez saglayiciAl() çağrılmamalı: üretim sürerken operatör ayarı
// değiştirirse ikinci okuma FARKLI değer verir ve sonuç yanlış sağlayıcıya atfedilir.
// Somut zarar: senaryoyu Gemini yazmışken ikinci okuma "claude" derse
// `job.claudeOturum = r.oturum` çalışır, r.oturum null'dur ve konu adımında kurulan
// Claude sohbeti SİLİNİR — tam da önlemeye çalıştığımız hata, yarış yoluyla geri gelir.
async function adimiCalistir(adim, jobId, promptAnahtari, calistir, ciktiCikar, promptImzasi) {
  const secilenSaglayici = await saglayici.saglayiciAl(adim);
  const job = await state.bul(jobId);
  const ctx = await jobContext.olustur(job);
  // KONFİGÜRASYON PARMAK İZİ. Deney birimi "sağlayıcı + model + prompt", imza hepsini içerir:
  //   · Prompt Merkezi şablonu (operatör düzenleyebiliyor)
  //   · koda gömülü statik kurallar (scene plan gibi, şablonda görünmez)
  //   · sağlayıcıya özgü sarmalayıcı (şablonda YOK ama isteğe giriyor)
  //   · gerçek model
  // Çalışma anı verisi (senaryo metni, cue listesi) BİLEREK dışarıda: içeri girseydi
  // her video ayrı "sürüm" sayılır ve karşılaştırma imkânsızlaşırdı.
  const model = await saglayici.modelAl(secilenSaglayici);
  const imzaParcalari = [
    promptAnahtari ? await promptlar.al(promptAnahtari, ctx) : "",
    promptImzasi || "",
    saglayici.sarmalayiciImzasi(secilenSaglayici, adim),
    secilenSaglayici,
    model,
  ].filter(Boolean);
  const sonuc = await telemetri.olc({
    adim,
    jobId,
    saglayici: secilenSaglayici,
    model,
    promptSurum: imzaParcalari.length ? telemetri.promptSurumu(imzaParcalari.join("")) : "",
    ciktiCikar,
  }, () => calistir(secilenSaglayici, ctx));
  return { sonuc, saglayici: secilenSaglayici };
}

// Claude sohbeti metni gördü mü? Senaryoyu Gemini yazdıysa sohbette metin YOKTUR;
// bu durumda sohbetMetniSenkronla çağrılmaz ve ileride Claude'a giden adımlar
// (başlık, görsel promptları) güncel metni kendiliğinden enjekte eder — mekanizma
// zaten var (bkz. claudeIcinGuncelSenaryo).

// Onay kapısı: dashboard'dan elle onay bekler. true dönerse akış devam eder.
// Montaj motorunu işe SABİTLE. Ayar sonradan değişse bile süren iş motor değiştirmemeli:
// medya yardımcıya motorun kendi kimliğiyle yüklendi, proje/çıktı ona göre üretiliyor.
// Motor ancak montaj yeniden kurulduğunda (↺ / montaj_revizyon artınca) yeniden seçilir.
async function montajMotoru(job) {
  if (MONTAJ_MOTORLARI.includes(job.render_motoru)) return job.render_motoru;
  const a = await state.ayarlar();
  const secilen = MONTAJ_MOTORLARI.includes(a.montajMotoru) ? a.montajMotoru : VARSAYILAN_MONTAJ_MOTORU;
  job.render_motoru = secilen;
  return secilen;
}

// render_asama UI etiketi değil: worker ölüp iş yeniden ele alındığında "neredeydik"
// sorusunu bu alan cevaplıyor.
async function asamaYaz(job, asama) {
  if (job.render_asama === asama) return;
  job.render_asama = asama;
  await state.kaydet(job);
}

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
  for (let deneme = 1; deneme <= 3; deneme++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (!blob || !blob.size) throw new Error("boş dosya döndü");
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
  switch (job.durum) {
    case "SIRADA":
      // Konu girilmediyse seçili sağlayıcı kanal bağlamını analiz edip kendisi bulsun.
      job.durum = (job.konu && job.konu.trim()) ? "SENARYO_YAZILIYOR" : "KONU_BULMA";
      break;

    case "KONU_BULMA": {
      await topicStep.calistir(job);
      break;
    }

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
      job.durum = "SENARYO_YAZILIYOR";
      break;
    }

    case "SENARYO_YAZILIYOR": {
      const { sonuc: r, saglayici: senaryoSaglayici } = await adimiCalistir("senaryo", job.id, "senaryo",
        (s, ctx) => adapterAl(s).senaryoYaz(job.secilen_konu || job.konu, oturumAl(job, s), ctx),
        (x) => x && x.metin);
      // Oturumu YALNIZCA Claude yazdıysa güncelle. Gemini'de oturum null döner ve bunu
      // körlemesine yazmak konu bulma adımında kurulan Claude sohbetini siler.
      oturumYaz(job, senaryoSaglayici, r.oturum);
      // Kelime sayısı eskiden yalnızca loglanıyordu; yarım kalan bir cevap seslendirmeye kadar
      // ilerleyip kredi harcayabiliyordu. Claude yazdıysa aynı sohbette devam isteği gönderilir
      // (en fazla 1 kez); Gemini yazdıysa hata fırlatılır, retry mekanizması devralır.
      const ctx = await jobContext.olustur(job);
      let { kelime, altSinir, yeterli } = await senaryoUzunlukKontrol(r.metin, ctx);
      if (!yeterli) {
        if (senaryoSaglayici === "claude") {
          const fmt = await format.formatOku(ctx);
          const hedef = Math.max(1, Number(fmt.kelimeMin) || 0);
          await log.uyari("SENARYO_YAZILIYOR", `metin kısa: ${kelime} kelime (min ${altSinir}) — aynı sohbette devam isteniyor`, { jobId: job.id });
          const devam = await adapterAl(senaryoSaglayici).senaryoDevamEt(r.metin, kelime, hedef, r.oturum);
          r.metin = devam.metin;
          r.oturum = devam.oturum;
          oturumYaz(job, senaryoSaglayici, devam.oturum);
          const kontrol = await senaryoUzunlukKontrol(r.metin, ctx);
          kelime = kontrol.kelime; altSinir = kontrol.altSinir; yeterli = kontrol.yeterli;
        }
        if (!yeterli) {
          job.senaryo_ham = r.metin;
          throw new Error(`senaryo çok kısa: ${kelime} kelime (beklenen en az ${altSinir}) — ${senaryoSaglayici} cevabı yarım kalmış olabilir`);
        }
      }
      job.senaryo = r.metin;
      delete job.senaryo_ham;
      artifact.senaryoRevGuncelle(job);
      // Sohbet metni GERÇEKTEN gördüyse senkron işaretle. Gemini yazdıysa Claude sohbetinde
      // metin yok; işaretlemezsek ileride Claude'a giden adımlar güncel metni kendiliğinden
      // enjekte eder (bkz. claudeIcinGuncelSenaryo).
      senaryoSohbetDurumlariniGuncelle(job, senaryoSaglayici);
      await log.basari("SENARYO_YAZILIYOR", `metin yazıldı: ${kelime} kelime, ${(r.metin || "").length} karakter (${senaryoSaglayici})`, { jobId: job.id });
      // Bölüm başlığı avı: seslendirme metne yazılan her şeyi okuyor, yani metindeki bir
      // başlık anlatıcının cümle ortasında "Özet ve Kapanış" demesi demek. Prompt bunu artık
      // yasaklıyor ama uyumu DOĞRULAMAK gerekiyor — sessiz kalırsa yayına kadar fark edilmez.
      // Eşik 3: dedektör birkaç özel adı yanlış yakalayabiliyor (bkz. parsers.bolumBasliklariBul).
      const olasiBasliklar = parsers.bolumBasliklariBul(job.senaryo);
      if (olasiBasliklar.length >= 3) {
        await log.uyari("SENARYO_YAZILIYOR",
          `metinde ${olasiBasliklar.length} yerde bölüm başlığı olabilir — seslendirme bunları da OKUR. Örnek: "${olasiBasliklar.slice(0, 3).join('", "')}"`,
          { jobId: job.id });
      }
      // Kaynak işaretleri: prompt, kaynak gerektiren cümleleri [KAYNAK?] diye işaretliyor —
      // çünkü model kurum/çalışma adını ve istatistiği DOĞRULAYAMIYOR, uydurulmuş bir atıf da
      // dinleyicinin doktoruna tekrarladığı kısım oluyor. İşaret operatöre bırakılan bir borç:
      // ya gerçek kaynak konur ya cümle yuvarlanır. Sessiz kalırsa iki türlü de yayına gider —
      // ya işaret ekranda okunur, ya da borç ödenmeden metin geçer. O yüzden sayısı loglanıyor.
      const kaynakIsaretleri = (String(job.senaryo || "").match(/\[KAYNAK\?\]/gi) || []).length;
      if (kaynakIsaretleri) {
        await log.uyari("SENARYO_YAZILIYOR",
          `metinde ${kaynakIsaretleri} adet [KAYNAK?] işareti var — onaydan ÖNCE ya kaynağı koy ya cümleyi kaynaksız hâle getir; işaret metinde kalırsa seslendirme onu da okur`,
          { jobId: job.id });
      }
      // Test modunda başlık adımı atlanıyor ama proje/dosya adı job.baslik'ten türüyor.
      if (job.test_modu && !job.baslik) job.baslik = "TEST — " + String(job.konu || "deneme").slice(0, 60);
      job.durum = sonrakiDurum(job, "GEMINI_KONTROL");
      break;
    }

    case "GEMINI_KONTROL": {
      const { sonuc: kaliteRaporu, saglayici: kaliteSaglayici } = await adimiCalistir("kalite", job.id, "geminiKontrol",
        (s, ctx) => s === "gemini" ? gemini.kontrolEt(job.senaryo, ctx) : adapterAl(s).kaliteKontrol(job.senaryo, ctx));
      job.gemini_notu = kaliteRaporu;
      const karar = /###KARAR:\s*DÜZELT###/i.test(job.gemini_notu) ? "DÜZELT"
                  : /###KARAR:\s*DEVAM###/i.test(job.gemini_notu) ? "DEVAM"
                  : /\[KRİTİK\]/i.test(job.gemini_notu) ? "DÜZELT" : "DEVAM";
      job.gemini_karar = karar;
      const kritikSayisi = (job.gemini_notu.match(/\[KRİTİK\]/gi) || []).length;
      const uyariSayisi = (job.gemini_notu.match(/\[UYARI\]/gi) || []).length;
      await log.basari("GEMINI_KONTROL", `kalite raporu alındı — karar: ${karar}, kritik: ${kritikSayisi}, uyarı: ${uyariSayisi}`, { jobId: job.id });
      artifact.uretildi(job, "gemini", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
      // Her zaman onay kapısına git — temiz raporda da operatör görsün
      job.durum = "GEMINI_ONAY_BEKLIYOR";
      job.onayIstendi = false;
      break;
    }

    case "GEMINI_ONAY_BEKLIYOR": {
      if (job.elleOnay) {
        job.elleOnay = false;
        job.durum = "BASLIK_VE_PAKET";
        break;
      }
      break;
    }

    case "ONAY_BEKLIYOR_BASLIK": {
      if (!job.secilen_basliklar || job.secilen_basliklar.length < BASLIK_SECIM_ADEDI) break;
      // Kapak yazıları artık başlık adımında geliyor → ayrı bir "paket" Gemini çağrısı gerekmiyor.
      // A/B/C paketi doğrudan seçimden kurulur; açıklama SRT hazır olunca ayrıca üretilir.
      job.baslik_paketleri = job.secilen_basliklar.map((s) => ({
        baslik: s.baslikDe || "",
        baslikEn: s.baslikEn || "",
        kapakYazisi: (s.kapaklar && s.kapaklar[0] && s.kapaklar[0].de) || "",
        kapakYazisiEn: (s.kapaklar && s.kapaklar[0] && s.kapaklar[0].en) || "",
        kapakYazisi2: (s.kapaklar && s.kapaklar[1] && s.kapaklar[1].de) || "",
        kapakYazisi2En: (s.kapaklar && s.kapaklar[1] && s.kapaklar[1].en) || ""
      }));
      job.baslik = job.baslik_paketleri[0].baslik;
      artifact.uretildi(job, "baslik", { senaryoRev: job.artifacts?.senaryo?.rev || 0, geminiRev: job.artifacts?.gemini?.rev || 0 });
      await log.basari("ONAY_BEKLIYOR_BASLIK", `3 başlık A/B/C onaylandı (kapak yazılarıyla birlikte)`, { jobId: job.id });
      job.durum = "GORSEL_PROMPT";
      break;
    }

    case "SENARYO_DUZELTILIYOR": {
      // Operatör raporu görüp "düzeltilsin" dedi. Gelen metin ilk yazımla AYNI uzunluk
      // bekçisinden geçer (yarım kalan bir düzeltme eskiden kontrolsüzce job.senaryo'ya
      // yazılıyordu), sonra tekrar kaliteye gider.
      //
      // Sohbette metin yoksa AÇIKÇA gönderilir. Senaryoyu Gemini yazdıysa Claude sohbetinde
      // o metin YOKTUR ve düzeltme, düzeltilecek metni görmeden yazılırdı.
      // claudeIcinGuncelSenaryo üç durumu da kapsıyor: hash yok (eski iş) → null,
      // hash null (metni başka sağlayıcı yazdı) → metin, hash var → karşılaştır.
      const ctx = await jobContext.olustur(job);
      const duzeltSaglayici = await saglayici.saglayiciAl("senaryo");
      const duzeltAdapter = adapterAl(duzeltSaglayici);
      const r = await duzeltAdapter.senaryoDuzelt(job.gemini_notu, oturumAl(job, duzeltSaglayici), saglayiciIcinGuncelSenaryo(job, duzeltSaglayici), ctx);
      const { kelime, altSinir, yeterli } = await senaryoUzunlukKontrol(r.metin, ctx);
      if (!yeterli) {
        job.senaryo_ham = r.metin; // senaryo DEĞİŞTİRİLMEZ; ham cevap incelenebilsin diye saklanır
        throw new Error(`düzeltilmiş senaryo çok kısa: ${kelime} kelime (beklenen en az ${altSinir}) — ${duzeltSaglayici} cevabı yarım kalmış olabilir`);
      }
      job.senaryo = r.metin;
      delete job.senaryo_ham;
      artifact.senaryoRevGuncelle(job);
      oturumYaz(job, duzeltSaglayici, r.oturum);
      senaryoSohbetDurumlariniGuncelle(job, duzeltSaglayici); // düzeltilmiş metni de sohbet yazdı → senkron
      job.gemini_notu = null;
      job.gemini_karar = null;
      job.onayIstendi = false;
      job.elleOnay = false; // eski onay yeni metne taşınmasın
      await log.basari("SENARYO_DUZELTILIYOR", `senaryo düzeltildi (${kelime} kelime, ${duzeltSaglayici}), tekrar kalite kontrolüne gönderiliyor`, { jobId: job.id });
      job.durum = "GEMINI_KONTROL";
      break;
    }

    case "BASLIK_VE_PAKET": {
      // Başlık seçili sağlayıcıda üretilir. Claude senkron sohbete yaslanabilir; Gemini gibi
      // stateless sağlayıcılara güncel senaryo açıkça verilir.
      // 20 öneri (10 kanal kalıbı + 10 özgün), her biri İngilizce karşılığı ve 2 kapak yazısıyla
      // → operatör 3 seçer (A/B/C).
      // Operatör senaryoyu düzenlediyse sohbetteki sürüm eski; güncel metin araya sokulur.
      const ctx = await jobContext.olustur(job);
      const baslikSaglayici = await saglayici.saglayiciAl("baslik");
      const baslikAdapter = adapterAl(baslikSaglayici);
      const bayatBaslik = saglayiciIcinGuncelSenaryo(job, baslikSaglayici);
      if (bayatBaslik) await log.bilgi("BASLIK_VE_PAKET", `senaryo düzenlenmiş — güncel metin ${saglayici.saglayiciEtiketi(baslikSaglayici)}'ye yeniden veriliyor`, { jobId: job.id });
      const r = await baslikAdapter.baslikUret(job.gemini_notu, oturumAl(job, baslikSaglayici), bayatBaslik, ctx);
      if (!r.oneriler || !r.oneriler.length) throw new Error(`${baslikSaglayici}: başlık önerisi çıkarılamadı — cevap beklenen biçimde değil`);
      oturumYaz(job, baslikSaglayici, r.oturum); // görsel promptları aynı sohbette devam eder
      if (bayatBaslik) sohbetMetniSenkronla(job, baslikSaglayici); // sohbet artık güncel metni gördü
      const oneriler = r.oneriler;
      job.baslik_onerileri = oneriler;
      job.secilen_basliklar = null; // eski seçim yeni önerilere taşınmasın
      const kanalKalibiSayisi = oneriler.filter((o) => o.kaynak === "proje").length;
      await log.basari("BASLIK_VE_PAKET", `${oneriler.length} başlık önerisi hazır (${kanalKalibiSayisi} kanal kalıbı + ${oneriler.length - kanalKalibiSayisi} özgün)`, { jobId: job.id });
      job.durum = "ONAY_BEKLIYOR_BASLIK";
      break;
    }

    case "GORSEL_PROMPT": {
      // Sohbetteki metin bayatsa güncelini geç: sahneler seslendirilen metne göre yazılmalı.
      const gorselPromptSaglayici = await saglayici.saglayiciAl("gorselPrompt");
      const gorselPromptAdapter = adapterAl(gorselPromptSaglayici);
      const bayatGorsel = saglayiciIcinGuncelSenaryo(job, gorselPromptSaglayici);
      if (bayatGorsel) await log.bilgi("GORSEL_PROMPT", `senaryo düzenlenmiş — sahneler ${saglayici.saglayiciEtiketi(gorselPromptSaglayici)} tarafında güncel metne göre yazılacak`, { jobId: job.id });
      // KARE SAYISI METİNDEN TÜRER. Sabit sayı, süresi değişen videoda her seferinde elle
      // ayar gerektiriyordu: kelimeMin 3400→4200 olunca video 28 dk'dan 37 dk'ya çıktı ama
      // 60 kare sabit kaldı ve kare başına süre 28 sn'den 37 sn'ye fırladı (en uzunu 73 sn).
      const ctx = await jobContext.olustur(job);
      const fmtGorsel = await format.formatOku(ctx);
      const kelimeSayisi = format.kelimeSay(job.senaryo);
      const kareAdedi = format.kareSayisiHesapla(kelimeSayisi, fmtGorsel);
      job.gorsel_adet = kareAdedi;
      await log.bilgi("GORSEL_PROMPT", `${kelimeSayisi} kelime / ${fmtGorsel.kelimeBasinaKare || "-"} = ${kareAdedi} kare istenecek`, { jobId: job.id });
      const gorselFormatHata = !!job._gorsel_format_hata;
      let _gorselSonuc, _gorselSaglayici;
      try {
        ({ sonuc: _gorselSonuc, saglayici: _gorselSaglayici } = await adimiCalistir("gorselPrompt", job.id, "gorsel",
          (s) => s === "gemini"
            ? gemini.gorselPromptYaz(job.senaryo, job.gemini_notu, kareAdedi, ctx)
            : claude.gorselPromptYaz(bayatGorsel, job.gemini_notu, job.claudeOturum, kareAdedi, gorselFormatHata, ctx),
          (x) => (x && x.promptlar || []).join(" | ")));
      } catch (e) {
        job._gorsel_format_hata = true;
        throw e;
      }
      const r = _gorselSonuc;
      const gorselSaglayici = _gorselSaglayici;
      // Çarpanı burada AYARDAN okuyup işe sabitliyoruz; sonraki adımlar pinli değeri okur.
      const carpan = job.test_modu ? 1 : Math.max(1, Number(fmtGorsel.flowCarpan) || FLOW_PROMPT_CARPAN);
      job.flow_prompt_carpan = carpan;
      job.gorsel_promptlar = flowPromptlariniCogalt(r.promptlar, carpan);
      // Çapalar promptlarla AYNI çoğaltmadan geçmeli: x2 uygulanınca indeksler kayar ve
      // çapa listesi hizasını kaybederse her görsel yanlış cümleye bağlanır.
      job.gorsel_capalar = flowPromptlariniCogalt(r.capalar || [], carpan);
      gorselRuntimeTemizle(job);
      job.flow_x2 = true;
      // Oturum ve "sohbet metni gördü" işareti YALNIZCA Claude yolunda geçerli.
      // Gemini'de oturum null döner; körlemesine yazmak Claude sohbetini siler.
      delete job._gorsel_format_hata;
      oturumYaz(job, gorselSaglayici, r.oturum);
      if (bayatGorsel) sohbetMetniSenkronla(job, gorselSaglayici);
      await log.basari("GORSEL_PROMPT", `${job.gorsel_promptlar.length} görsel kuyruğu hazır (${r.promptlar.length} prompt x${carpan}, ${gorselSaglayici})`, { jobId: job.id });
      artifact.uretildi(job, "gorselPromptlar", { senaryoRev: job.artifacts?.senaryo?.rev || 0, geminiRev: job.artifacts?.gemini?.rev || 0 });
      job.onayIstendi = false;
      job.durum = "ONAY_BEKLIYOR_PROMPT";
      break;
    }

    case "ONAY_BEKLIYOR_PROMPT":
      if (flowX2Uygula(job)) {
        await log.bilgi("ONAY_BEKLIYOR_PROMPT", `x${job.flow_prompt_carpan} aktif: görsel kuyruğu ${job.gorsel_promptlar.length} kareye ayarlandı`, { jobId: job.id });
      }
      if (await onayKapisi(job)) job.durum = "MEDYA_PLAN";
      break;

    case "MEDYA_PLAN": {
      const mod = job.medya_stratejisi?.mod || "full_flow";
      if (mod === "flow_foto") throw new Error("medya araştırma adapteri henüz hazır değil (flow_foto)");
      job.medya_plan = (job.gorsel_promptlar || []).map((p, i) => ({
        idx: i,
        sahneAmaci: null,
        kaynakTipi: "flow",
        secimNedeni: "Operatör Full Flow medya stratejisini seçti.",
        aramaSorgusu: null,
        flowPrompt: p,
        asset: null,
      }));
      await log.basari("MEDYA_PLAN", `${job.medya_plan.length} sahne planlandı (full_flow)`, { jobId: job.id });
      job.durum = "FLOW_URETIM";
      break;
    }

    case "FLOW_URETIM": {
      if (flowX2Uygula(job)) {
        await log.bilgi("FLOW_URETIM", `x${FLOW_PROMPT_CARPAN} aktif: görsel kuyruğu ${job.gorsel_promptlar.length} kareye çıkarıldı`, { jobId: job.id });
      }
      // Her tik'te bir Flow grubu üret. Üretilen imzalı URL'ler indirmeden ÖNCE kaydedilir. İndirme yarıda kalırsa aynı URL'ler
      // yeniden denenir; yeni Flow isteği/kredi harcaması yapılmaz ve flow_index ilerlemez.
      job.video_urller = job.video_urller || [];
      const idx = job.flow_index || 0;
      if (idx >= job.gorsel_promptlar.length) {
        job.onayIstendi = false;
        job.durum = "ONAY_BEKLIYOR_GORSEL";
        break;
      }
      const grup = job.gorsel_promptlar.slice(idx, idx + FLOW_GRUP);
      let bekleyen = job.flow_bekleyen;
      if (!bekleyen || bekleyen.idx !== idx || !Array.isArray(bekleyen.urller) || !bekleyen.urller.length) {
        // Oran limiti ÜRETİM İSTEKLERİ arasında ölçülür (bkz. orkestra.beklemeKalani).
        // Bekleme burada uyuyarak değil, tik zincirine bırakılarak yapılır: worker bloke olmaz,
        // worker ölürse sonraki tik aynı kuralı kaldığı yerden uygular.
        const kalanBekleme = orkestra.beklemeKalani(job.flow_son_istek, FLOW_GRUP_ARALIK_MS);
        if (kalanBekleme > 0) {
          job.sonrakiKontrol = Date.now() + kalanBekleme;
          await state.kaydet(job);
          break;
        }
        await log.bilgi("FLOW_URETIM", `görsel ${idx + 1}-${idx + grup.length} / ${job.gorsel_promptlar.length} üretiliyor`, { jobId: job.id });
        job.flow_son_istek = Date.now(); // opBasla ile birlikte kalıcı olur
        await opBasla(job, "FLOW_URETIM"); // KREDİ harcanmak üzere — worker ölürse iz kalsın
        const urller = await flow.uretCoklu(grup, await jobContext.olustur(job));
        if (!urller.length) throw new Error("flow: üretim URL'si dönmedi");
        bekleyen = { idx, urller };
        job.flow_bekleyen = bekleyen;
        await opBitir(job);
        await state.kaydet(job); // KRİTİK: indirme hatasında aynı üretilmiş grubu yeniden kullan
      }

      const urller = bekleyen.urller;
      await log.bilgi("FLOW_URETIM", `${urller.length} görsel indiriliyor`, { jobId: job.id });
      // Görselleri indir; eksikse hiçbir ilerleme kaydetme.
      // Bunlar Flow'a ÜRETİM isteği değil, imzalı içerik URL'lerinden indirme — üretim
      // istekleri zaten FLOW_GRUP_ARALIK_MS ile aralıklı. Yine de temkinli bir sınır:
      // amaç süreyi kısaltmak, karşı tarafı zorlamak değil.
      const bloblar = await paralel.havuz(urller, FLOW_INDIRME_ESZAMANLI,
        (url, i) => blobIndir(url, `görsel ${idx + i + 1}`));

      // IndexedDB yazımları mantıksal anahtarla idempotenttir; worker ölürse aynı kayıtlar güncellenir.
      for (let i = 0; i < bloblar.length; i++) await gorseldb.ekle(job.id, job.image_generation ?? null, idx + i, bloblar[i]);
      for (let i = 0; i < urller.length; i++) job.video_urller[idx + i] = urller[i];
      // Her görsel için artifact kaydı: hangi prompt hash'iyle üretildiği saklanır.
      for (let i = 0; i < bloblar.length; i++) {
        artifact.gorselUretildi(job, idx + i, artifact.hash((job.gorsel_promptlar || [])[idx + i]));
      }
      // Tek URL başarıyla saklandıktan sonra sıradaki prompta ilerle.
      job.flow_index = idx + urller.length;
      delete job.flow_bekleyen;
      await log.basari("FLOW_URETIM", `${urller.length} görsel indirildi (toplam ${job.flow_index}/${job.gorsel_promptlar.length})`, { jobId: job.id });
      // Sıradaki grubun beklemesi ADIM BAŞINDA hesaplanır: indirmede geçen süre de
      // oran limiti penceresinden sayılır, worker burada bloke edilmez.
      break;
    }

    case "ONAY_BEKLIYOR_GORSEL": {
      // Bu kapı özellikle storyboard revizyonu için otomatik geçmez. Operatör dashboard'da kareleri
      // değiştirip/kullanım dışı bırakabilsin; elle onay verince ses üretimine geçilir.
      if (job.elleOnay || job.test_modu) {
        job.elleOnay = false;
        job.onayIstendi = false;
        job.durum = "SESLENDIRME";
      }
      break;
    }

    case "SESLENDIRME": {
      // Senaryo zaten TTS'e hazır üretiliyor (işaretsiz, temiz metin) → ayrı anlatım adımı yok.
      if (!job.anlatim) job.anlatim = job.senaryo;

      // TEST İŞİ: seslendirme yerel yardımcıdan (edge-tts). GenAIPro uzun-formda video başına
      // ~25 bin karakter yiyor ve deneme turunda bu maliyet üretime hiç dönüşmüyor. Yerel yol
      // ses + KELİME DÜZEYİ SRT döndürüyor; şekil GenAIPro'nunkiyle aynı olduğu için aşağıdaki
      // ayrıştırma hattı (kelimeZamanlariSrtden / mikroSrtToNormalSrt) değişmeden çalışıyor.
      if (job.test_modu) {
        const f = await claude.formatOku(await jobContext.olustur(job));
        const sesAdi = (await state.ayarlar()).yerel_tts_ses
          || (String(f.dil).toLowerCase().startsWith("türk") ? "tr-TR-AhmetNeural" : "en-US-AndrewNeural");
        const y = await ffmpeg.yerelSes(job.anlatim, sesAdi);
        // MP3 DOĞRUDAN DEPOYA. Montaj sesi job.ses_url'den değil IndexedDB'den okuyor
        // (gorseldb.montajMedyaSeti); yalnızca URL yazmak "capcut: ses dosyası yok" demek.
        // Blob gövdede geldi, ayrıca indirilmiyor — .mp3 isteğini indirme yöneticileri kapıyor.
        await gorseldb.sesEkle(job.id, y.blob);
        job.ses_url = y.url;
        const mikro = parsers.vttToSrt(y.srt);
        const kelimeZ = parsers.kelimeZamanlariSrtden(mikro);
        if (kelimeZ && kelimeZ.length) job.kelime_zamanlari = kelimeZ; else delete job.kelime_zamanlari;
        job.altyazi_srt = parsers.mikroSrtToNormalSrt(mikro);
        job.altyazi_kaynak_mod = "active_word";
        if (!parsers.srtCueSayisi(job.altyazi_srt)) throw new Error("SES_ALTYAZI_YOK: yerel TTS geçerli SRT üretemedi");
        await log.basari("SESLENDIRME", `TEST — yerel TTS (${sesAdi}): ${Math.round(y.sure)}s, ${y.kelime} kelime, GenAIPro kredisi harcanmadı`, { jobId: job.id });
        artifact.uretildi(job, "ses", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
        job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
        break;
      }

      // 1) İş henüz başlatılmadıysa: önce KREDİ KONTROLÜ, sonra başlat ve task_id'yi HEMEN kaydet.
      //    Böylece sonraki bir hata tekrar denemeye yol açsa bile aynı iş beklenir, kredi 2. kez gitmez.
      if (!job.ses_task_id) {
        const gereken = (job.anlatim || "").length;
        try {
          const kalan = await ses.kredi();
          await log.bilgi("SESLENDIRME", `kredi: ${kalan} · bu video: ~${gereken}`, { jobId: job.id });
          if (kalan < gereken) {
            throw new Error(`oturum: GenAIPro kredisi yetersiz (kalan ${kalan}, gereken ~${gereken}) — kredi yükleyince kaldığı yerden devam eder`);
          }
        } catch (e) {
          if (/yetersiz/i.test(String(e))) throw e; // kredi yoksa dur, boşa deneme yapma
          await log.uyari("SESLENDIRME", "kredi okunamadı, yine de denenecek: " + String(e && e.message || e), { jobId: job.id });
        }
        await opBasla(job, "SESLENDIRME"); // KREDİ harcanmak üzere — worker ölürse iz kalsın
        job.ses_task_id = await ses.baslat(job.anlatim);
        await opBitir(job);
        await state.kaydet(job); // KRİTİK: task_id'yi kaybetme
        await log.basari("SESLENDIRME", `üretim başladı (task ${String(job.ses_task_id).slice(0, 12)}), ${gereken} karakter`, { jobId: job.id });
        break; // sonraki tik sonucu bekleyecek
      }

      // 2) Var olan işi bekle — bu adım kredi HARCAMAZ, güvenle tekrarlanabilir.
      // Altyazı export'unun yeniden POST edilip edilmeyeceğine BURADA, duvar saatine göre
      // karar verilir; adapter'daki "poll sayacı % 4" yoklama aralığına bağlıydı.
      const altyaziTekrar = !!job.altyazi_istendi &&
        (Date.now() - Number(job.altyazi_son_istek || 0)) >= ALTYAZI_TEKRAR_ARALIK_MS;
      if (altyaziTekrar || !job.altyazi_istendi) job.altyazi_son_istek = Date.now();
      // Her zaman active_word (mikro-SRT) iste: aynı task destekliyor, kelime zamanlamaları
      // çıkarılıyor, mikroSrtToNormalSrt ile doğal gruplara (max 42 karakter / 7 sn / cümle sonu)
      // bölünüyor. Bu, GenAIPro'nun kendi phrase gruplama mantığından bağımsız ve daha tutarlı.
      const s = await ses.bekle(job.ses_task_id, job.altyazi_istendi, altyaziTekrar, "active_word");
      if (s.altyaziIstendi) job.altyazi_istendi = true;
      if (!s.hazir) {
        // ses.bekle() BLOKLAMIYOR (tek sorgu). Bu yüzden burada açıkça beklemek şart, yoksa
        // durum SESLENDIRME'de kaldığı için tik 250 ms'de bir zincirlenir ve GenAIPro saniyede
        // ~4 kez sorgulanır. sonrakiKontrol zincirlemeyi SES_POLL_ARALIK_MS kadar erteler.
        //
        // Bütçe tik SAYISI değil duvar saati: tik sayısına dayandığında sınırın gerçek
        // karşılığı alarm periyoduna bağlı kalıyordu ve buradaki yorum 7.5 dk derken
        // gerçek değer 30 dk'ydı (yoklama 15 sn değil 60 sn'de bir oluyordu).
        if (!job.ses_bekleme_sonu) job.ses_bekleme_sonu = Date.now() + SES_AZAMI_BEKLEME_MS;
        if (Date.now() > job.ses_bekleme_sonu) {
          delete job.ses_bekleme_sonu;
          job.ses_zaman_asimi = true; // yenidenDene'de ses_task_id temizlenir (yeni task başlatılır)
          throw new Error(`SES_ZAMAN_ASIMI: ses üretimi ${Math.round(SES_AZAMI_BEKLEME_MS / 60000)} dakikada tamamlanmadı — task takılmış olabilir. GenAIPro'da kontrol et; ↻ yeni seslendirme başlatır (kredi harcar).`);
        }
        job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;
        const kalanDk = Math.max(0, Math.round((job.ses_bekleme_sonu - Date.now()) / 60000));
        await log.bilgi("SESLENDIRME", `ses hazırlanıyor, bekleniyor... (${kalanDk} dk kaldı)`, { jobId: job.id });
        break; // durum SESLENDIRME'de kalır, sonraki tik tekrar bakar
      }
      delete job.ses_bekleme_sonu;
      // Ses hazır olduğu ilk sorguda altyazı genelde HENÜZ üretilmemiştir (üretimi ses.bekle
      // tetikler). Bu yüzden altyazıya süre tanınır. Süre dolarsa iş durur:
      // altyazısız video onayına geçmek sessiz kalite kaybı üretir.
      // İçerik elde edildiyse URL olmasa da yeterli: export sonucu doğrudan cevapta gelebiliyor.
      if (!s.altyaziUrl && !s.vttMetin) {
        if (!job.altyazi_bekleme_sonu) job.altyazi_bekleme_sonu = Date.now() + ALTYAZI_AZAMI_BEKLEME_MS;
        if (Date.now() <= job.altyazi_bekleme_sonu) {
          // Yoklamalar arasında gerçekten beklenmeli; yoksa 250 ms zincirlemesiyle bütçe
          // saniyeler içinde tükenir ve altyazıya hiç şans tanınmamış olur.
          job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;
          const kalanDk = Math.max(0, Math.round((job.altyazi_bekleme_sonu - Date.now()) / 60000));
          await log.bilgi("SESLENDIRME", `ses hazır, altyazı bekleniyor (${kalanDk} dk kaldı)` + (s.tani ? ` — ${s.tani}` : ""), { jobId: job.id });
          break; // SESLENDIRME'de kal, sonraki tik tekrar baksın
        }
        delete job.altyazi_bekleme_sonu;
        throw new Error(`SES_ALTYAZI_YOK: ses hazır ama GenAIPro altyazı URL'si ${Math.round(ALTYAZI_AZAMI_BEKLEME_MS / 60000)} dakikada dönmedi — task korunuyor; ↻ aynı task'tan altyazıyı tekrar dener`);
      }
      delete job.altyazi_bekleme_sonu;
      await log.basari("SESLENDIRME", "ses hazır" + (s.altyaziUrl ? " + altyazı" : " (altyazı yok)"), { jobId: job.id });
      // MP3 zorunludur. İndirme/saklama başarısızsa SESLENDIRME durumunda kal ve aynı task'ı
      // yeniden kontrol et; ikinci kez kredi harcanmaz, sessiz montaja kesinlikle geçilmez.
      const sesBlob = await blobIndir(s.url, "ses");
      await gorseldb.sesEkle(job.id, sesBlob);
      job.ses_url = s.url;
      job.altyazi_url = s.altyaziUrl || null;
      if (s.kelimeZamanlari) {
        job.kelime_zamanlari = s.kelimeZamanlari;
        await log.bilgi("SESLENDIRME", `alignment bulundu: ${s.kelimeZamanlari.length} kelime (${s.alignmentTani && s.alignmentTani.secilen || "?"})`, { jobId: job.id });
      } else {
        delete job.kelime_zamanlari;
        if (s.alignmentTani) await log.bilgi("SESLENDIRME", `alignment yok — probe: ${JSON.stringify(s.alignmentTani)}`, { jobId: job.id });
      }
      // altyazı: VTT sayfa bağlamında çekildi (s.vttMetin) → SRT'ye çevir.
      // CDN URL'lerini background fetch edemeyebilir; sayfa bağlamı her URL'e erişir.
      if (s.vttMetin) {
        let srt = parsers.vttToSrt(s.vttMetin);
        // Mikro-SRT → kelime zamanları + doğal gruplu SRT (her iki mod da buradan beslenior).
        const mikroKelime = parsers.kelimeZamanlariSrtden(srt);
        if (mikroKelime && mikroKelime.length) {
          job.kelime_zamanlari = mikroKelime;
          srt = parsers.mikroSrtToNormalSrt(srt);
          await log.bilgi("SESLENDIRME", `mikro-SRT kelime zamanına çevrildi: ${mikroKelime.length} kelime`, { jobId: job.id });
        } else {
          delete job.kelime_zamanlari;
        }
        // Her zaman active_word kaynak: kelime_zamanlari mevcut → mod geçişleri re-fetch gerektirmez.
        job.altyazi_kaynak_mod = "active_word";
        const cueSayisi = parsers.srtCueSayisi(srt);
        if (cueSayisi > 0) {
          job.altyazi_srt = srt;
          await log.basari("SESLENDIRME", `altyazı SRT hazır: ${cueSayisi} cue, ${srt.length} karakter`, { jobId: job.id });
        } else {
          throw new Error("SES_ALTYAZI_YOK: GenAIPro VTT döndü ama geçerli SRT cue üretilemedi — render durduruldu");
        }
      } else if (s.altyaziUrl) {
        await log.uyari("SESLENDIRME", "VTT URL var ama içerik çekilemedi → FFMPEG_MONTAJ tekrar dener", { jobId: job.id });
      } else {
        await log.uyari("SESLENDIRME", "GenAIPro altyazı URL'si dönmedi → FFMPEG_MONTAJ tetikleyecek", { jobId: job.id });
      }
      artifact.uretildi(job, "ses", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
      if (job.altyazi_srt) artifact.uretildi(job, "altyazi", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
      job.onayIstendi = false;
      job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
      break;
    }

    case "ACIKLAMA_YAZILIYOR": {
      // Tek YouTube açıklaması + bölümlendirme. Bölüm zaman damgaları SRT'den çıkarılır, bu
      // yüzden adım seslendirmeden ÖNCE çalışamaz. Açıklama üretilemezse iş durmaz: video
      // hazır, açıklama elle yazılabilir — render'ı metin yüzünden bloklamak kaliteyi düşürmez.
      try {
        const { sonuc: r } = await adimiCalistir("aciklama", job.id, "aciklama",
          (s, ctx) => adapterAl(s).aciklamaUret(job.senaryo, job.gemini_notu, job.baslik, job.altyazi_srt, ctx),
          (x) => x && x.aciklama);
        job.aciklama = r.aciklama;
        job.kaynakca = r.kaynakca || "";
        job.bolumler = r.bolumler;
        const bolumSayisi = r.bolumler ? r.bolumler.split("\n").filter(Boolean).length : 0;
        const kaynakSayisi = String(job.kaynakca || "").split("\n").filter(Boolean).length;
        // Kaynak yoksa bu bir SINYAL: metindeki iddialarin dayanagi zayif demektir.
        if (!kaynakSayisi) {
          await log.uyari("ACIKLAMA_YAZILIYOR", "kaynakca bos dondu — metindeki iddialar dogrulanabilir bir calismaya dayanmiyor olabilir", { jobId: job.id });
        }
        artifact.uretildi(job, "aciklama", { senaryoRev: job.artifacts?.senaryo?.rev || 0, altyaziRev: job.artifacts?.altyazi?.rev || 0 });
        await log.basari("ACIKLAMA_YAZILIYOR", `açıklama hazır (${r.aciklama.length} karakter, ${bolumSayisi} bölüm, ${kaynakSayisi} kaynak)`, { jobId: job.id });
      } catch (e) {
        await log.uyari("ACIKLAMA_YAZILIYOR", "açıklama üretilemedi → elle yazılabilir, akış devam ediyor: " + String(e && e.message || e), { jobId: job.id });
      }
      job.onayIstendi = false;
      job.durum = "ONAY_BEKLIYOR_VIDEO";
      break;
    }

    case "ONAY_BEKLIYOR_VIDEO":
      if (await onayKapisi(job)) {
        if (job.final_video && job.video_health && job.video_health.timing === "degraded") {
          job.video_health = { ...job.video_health, reviewed: true, reviewedAt: new Date().toISOString() };
          delete job.render_izni;
          job.render_asama = "tamam";
          job.durum = "TAMAM";
          await log.basari("ONAY_BEKLIYOR_VIDEO", "operatör senkron uyarılı MP4'ü bilinçli kabul etti", { jobId: job.id });
        } else {
          job.render_izni = true;
          job.durum = "FFMPEG_MONTAJ";
        }
      }
      break;

    case "FFMPEG_MONTAJ": {
      // Yerel ffmpeg yardımcısı: görseller + zoom + altyazı + ses → MP4 (tek adım, arka planda, sağlam).
      if (!job.render_izni) {
        job.durum = "ONAY_BEKLIYOR_VIDEO";
        job.elleOnay = false;
        job.final_video = null;
        await log.uyari("FFMPEG_MONTAJ", "render izni yok — altyazı stili/onay ekranına dönüldü", { jobId: job.id });
        await state.kaydet(job);
        break;
      }
      // SES DEPODA MI? Montaj sesi job.ses_url'den değil IndexedDB'den okuyor. URL yazılmış
      // ama blob saklanmamışsa montaj "ses dosyası yok" diye patlıyor ve tek çare üretilmiş
      // görselleri çöpe atıp baştan başlamak oluyordu. URL duruyorsa burada indirip onarıyoruz;
      // indirme de olmazsa hata zaten aynı yerden çıkar, sessiz bir bozulma eklenmiş olmaz.
      try {
        const kayitlar = await gorseldb.jobGorselleri(job.id, job.image_generation ?? null);
        const sesVar = (kayitlar || []).some((x) => x && x.tur === "ses");
        if (!sesVar && job.test_modu && job.anlatim) {
          // Test işinde yeniden üretmek bedava ve indirmeden güvenli: ses gövdede geliyor.
          const f2 = await claude.formatOku(await jobContext.olustur(job));
          const sesAdi2 = (await state.ayarlar()).yerel_tts_ses
            || (String(f2.dil).toLowerCase().startsWith("türk") ? "tr-TR-AhmetNeural" : "en-US-AndrewNeural");
          const y2 = await ffmpeg.yerelSes(job.anlatim, sesAdi2);
          await gorseldb.sesEkle(job.id, y2.blob);
          job.ses_url = y2.url;
          await log.uyari("FFMPEG_MONTAJ", "ses deposu boştu — yerel TTS ile yeniden üretildi (kredi harcanmadı)", { jobId: job.id });
        } else if (!sesVar && job.ses_url) {
          const b = await blobIndir(job.ses_url, "ses");
          await gorseldb.sesEkle(job.id, b);
          await log.uyari("FFMPEG_MONTAJ", "ses deposu boştu — kayıtlı URL'den yeniden indirildi", { jobId: job.id });
        }
      } catch (e) {
        await log.uyari("FFMPEG_MONTAJ", "ses onarımı denendi, olmadı: " + String(e && e.message || e), { jobId: job.id });
      }

      // CapCut projesi kurulu ve top OPERATÖRDE: burada yapılacak tek iş export'u yoklamak.
      // Bu dal olmadan her tik (15 sn) altyazı tazeliği + scene plan + render planı yeniden
      // kuruluyordu; operatör saatlerce beklerken bu hem boşa iş hem log çöplüğü demek.
      if (job.render_asama === "export_bekliyor" && job.capcut_is_id && (await montajMotoru(job)) === "capcut") {
        await capcutAdimi(job, null);
        break;
      }
      // altyazi_srt boşsa GenAIPro'dan tekrar dene (ses yeniden indirilmez, sadece subtitle endpoint).
      // altyaziGetir tek sorgu yapar (bloke etmez); hazır değilse süre bütçeli retry (altyazi_kurtarma_sonu).
      if ((!job.altyazi_srt || !job.altyazi_srt.trim()) && job.ses_task_id) {
        try {
          const r = await ses.altyaziGetir(job.ses_task_id);
          if (r.vttMetin) {
            let srt = parsers.vttToSrt(r.vttMetin);
            const kw = parsers.kelimeZamanlariSrtden(srt);
            if (kw && kw.length) { job.kelime_zamanlari = kw; srt = parsers.mikroSrtToNormalSrt(srt); job.altyazi_kaynak_mod = "active_word"; }
            const cueSayisi = parsers.srtCueSayisi(srt);
            if (cueSayisi > 0) {
              job.altyazi_srt = srt;
              job.altyazi_url = r.altyaziUrl;
              await log.basari("FFMPEG_MONTAJ", `altyazı kurtarıldı: ${cueSayisi} cue`, { jobId: job.id });
            } else {
              await log.uyari("FFMPEG_MONTAJ", "altyazı VTT alındı ama boş → altyazısız devam", { jobId: job.id });
            }
          } else if (r.tani) {
            await log.uyari("FFMPEG_MONTAJ", "altyazı alınamadı — " + r.tani, { jobId: job.id });
          }
        } catch (e) {
          await log.uyari("FFMPEG_MONTAJ", "altyazı sorgu hatası: " + String(e && e.message || e), { jobId: job.id });
        }
        if (!job.altyazi_srt?.trim()) {
          // Bütçe duvar saatinde: deneme sayısı alarm periyoduna bağlıydı.
          if (!job.altyazi_kurtarma_sonu) job.altyazi_kurtarma_sonu = Date.now() + ALTYAZI_KURTARMA_SURESI_MS;
          if (Date.now() <= job.altyazi_kurtarma_sonu) {
            // sonrakiKontrol olmadan 250 ms zincirlemesiyle bütçe saniyeler içinde tükenir.
            job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;
            const kalanDk = Math.max(0, Math.round((job.altyazi_kurtarma_sonu - Date.now()) / 60000));
            await log.bilgi("FFMPEG_MONTAJ", `altyazı henüz hazır değil (${kalanDk} dk kaldı), sonraki tike ertelendi`, { jobId: job.id });
            await state.kaydet(job);
            break;
          }
          delete job.altyazi_kurtarma_sonu;
          throw new Error(`SES_ALTYAZI_YOK: altyazı ${Math.round(ALTYAZI_KURTARMA_SURESI_MS / 60000)} dakikalık kurtarma penceresinde alınamadı — render durduruldu`);
        }
        delete job.altyazi_kurtarma_sonu;
      } else if (!job.altyazi_srt || !job.altyazi_srt.trim()) {
        throw new Error("SES_ALTYAZI_YOK: altyazi_srt boş ve ses_task_id yok — render durduruldu");
      }
      // Freshness guard: kısmi regen veya prompt-hash uyuşmazlığı sessiz yanlış MP4 üretir.
      const rg = artifact.renderGirdileriGuncelMi(job);
      if (!rg.guncel) throw new Error(`render engellendi: ${rg.neden}. Dashboard'dan stale görselleri yenile.`);
      // Scene Plan V2.0: görsel promptları + SRT cue'larını Claude'a vererek
      // hangi görselin ne zaman gösterileceğini planlatır.
      // gorsel_haric'teki indeksler montajdan çıkarıldığından plan aynı aktif sayıyla üretilmeli.
      const haricSet = new Set((job.gorsel_haric || []).map(Number).filter(Number.isInteger));
      const aktifPromptlar = (job.gorsel_promptlar || []).filter((_, i) => !haricSet.has(i));
      // Çapalar promptlarla aynı süzgeçten geçer; aksi halde haric edilen bir kare
      // çapa listesinde kalır ve kalan her görsel bir kayar.
      const tumCapalar = job.gorsel_capalar || [];
      const aktifCapalar = tumCapalar.length === (job.gorsel_promptlar || []).length
        ? tumCapalar.filter((_, i) => !haricSet.has(i))
        : null;
      let scenePlan = null;
      if (job.altyazi_srt?.trim() && aktifPromptlar.length > 0) {
        // Önbellek izi: planı belirleyen TEK şey altyazı cue'ları + eşleştirilecek prompt
        // metinleri. İkisi de aynıysa Claude aynı planı üretir — yeniden sormak 90 saniye
        // ve bir tur bekleme demek. ↺ ile montaj yeniden kurulduğunda bu bedel her seferinde
        // ödeniyordu. Girdi değişirse iz tutmaz ve plan kendiliğinden yenilenir.
        const scenePlanIzi = artifact.hash({ srt: job.altyazi_srt, promptlar: aktifPromptlar, capalar: aktifCapalar });
        const onbellek = job.scene_plan;
        // Önbellekteki plan HELPER SÖZLEŞMESİNE de uymalı, yalnızca izi tutmalı değil.
        // Yaşanan vaka: bir sürüm planı düz [[bas,son]] dizisi olarak yazdı; helper bunu
        // reddedip fallback zamanlamaya düştü ve kod düzeldikten sonra bile bozuk plan önbellekte
        // kaldığı için her render aynı şekilde düşmeye devam etti. Girdi değişmediği için
        // iz de değişmiyordu — yani önbellek kendi kendini iyileştiremiyordu.
        const onbellekBicimTamam = !!(onbellek && onbellek.plan
          && Array.isArray(onbellek.plan.plan) && onbellek.plan.scenePlanVersion === 1);
        if (onbellek && onbellek.izi === scenePlanIzi && onbellek.plan && !onbellekBicimTamam) {
          delete job.scene_plan;
          await log.uyari("FFMPEG_MONTAJ", "önbellekteki sahne planı güncel biçimde değil — atıldı, plan yeniden kurulacak", { jobId: job.id });
        }
        if (onbellek && onbellek.izi === scenePlanIzi && onbellekBicimTamam) {
          scenePlan = onbellek.plan;
          job.scene_plan_hatasi = null;
          job.scene_plan_onarildi = !!onbellek.onarildi;
          await log.bilgi("FFMPEG_MONTAJ", `scene plan önbellekten alındı: ${scenePlan.plan.length} sahne (LLM'e sorulmadı)`, { jobId: job.id });
        } else {
          try {
            const sonuc = await Promise.race([
              adimiCalistir("scenePlan", job.id, null,
                (s) => adapterAl(s).scenePlanOlustur(job.altyazi_srt, aktifPromptlar, aktifCapalar),
                (x) => x && x.plan ? JSON.stringify(x.plan.plan) : null,
                PROMPT_IMZASI).then((x) => x.sonuc),
              new Promise((res) => setTimeout(() => res({ plan: null, hata: "90 saniyede tamamlanmadı (zaman aşımı)" }), 90000))
            ]);
            scenePlan = (sonuc && sonuc.plan) || null;
            // Sebep job'a yazılır: iş sayfasında görünsün. Eskiden yalnızca service worker
            // konsoluna düşüyordu ve pratikte hiç okunmuyordu.
            job.scene_plan_hatasi = (sonuc && sonuc.hata) || null;
            job.scene_plan_onarildi = !!(sonuc && sonuc.onarildi);
            job.scene_plan_kaynak = (sonuc && sonuc.kaynak) || "llm";
            // Çapa sırası bozuksa plan yine kurulur ama KÖK SEBEP görsel prompt sırasıdır:
            // kareler senaryodaki sıraya göre yazılmamış. Sessiz geçerse her turda geri gelir.
            const sirasiz = (sonuc && sonuc.capaSirasizIndeksler) || [];
            if (sirasiz.length) {
              await log.uyari("FFMPEG_MONTAJ",
                `görsel promptları senaryo sırasında değil — ${sirasiz.length} kare geriye atıfta bulunuyor (indeks: ${sirasiz.join(", ")}). Sıra düzeltilmeden bu kareler yanlış anda görünür.`,
                { jobId: job.id });
            }
            if (scenePlan) {
              // Yalnızca BAŞARI önbelleklenir: başarısızlık çoğu zaman geçici (zaman aşımı,
              // oturum) ve sonraki ↺'da yeniden denenmeli.
              job.scene_plan = { izi: scenePlanIzi, plan: scenePlan, onarildi: job.scene_plan_onarildi, uretildi: Date.now() };
              // Render dakikalarca sürüyor ve MV3 worker'ı bu sırada ölebilir; plan tik
              // sonundaki kaydı beklerse o emek çöpe gider. Hemen kalıcı yap.
              await state.kaydet(job);
              const ek = job.scene_plan_onarildi ? " · süre ihlalleri onarıldı" : "";
              const kaynakEk = job.scene_plan_kaynak === "capa"
                ? ` · ÇAPA ile yerleştirildi (${(sonuc && sonuc.capaCozulen) || 0}/${aktifPromptlar.length} alıntı metinde bulundu, LLM'e sorulmadı)`
                : " · LLM eşleştirmesi (çapa yok ya da çözülemedi)";
              await log.basari("FFMPEG_MONTAJ", `scene plan hazır: ${scenePlan.plan.length} sahne${ek}${kaynakEk}`, { jobId: job.id });
            } else {
              delete job.scene_plan;
              await log.uyari("FFMPEG_MONTAJ", "scene plan yok → speech_aware_fallback timing: " + job.scene_plan_hatasi, { jobId: job.id });
            }
          } catch (e) {
            job.scene_plan_hatasi = String(e?.message || e);
            await log.uyari("FFMPEG_MONTAJ", "scene plan hatası → speech_aware_fallback timing: " + job.scene_plan_hatasi, { jobId: job.id });
          }
        }
      }
      // --- MOTOR AYRIMI --------------------------------------------------
      // Durum adı FFMPEG_MONTAJ kalıyor (şema göçü riski almıyoruz); ayrım job alanlarında.
      const motor = await montajMotoru(job);
      if (motor === "capcut") {
        await capcutAdimi(job, scenePlan);
        break;
      }

      await log.bilgi("FFMPEG_MONTAJ", "yerel ffmpeg ile montaj başladı (görseller yardımcıya gönderiliyor)", { jobId: job.id });
      await asamaYaz(job, "render");
      const renderAnahtari = renderPlan.renderAnahtari(job, "ffmpeg", FFMPEG_FILTRE_REV);
      const ekAyar = {
        altyaziStili:    job.altyazi_stili || { preset: "classic", animation: "none", mode: "phrase" },
        kelimeZamanlari: job.kelime_zamanlari || null,
      };
      const r = await ffmpeg.montajla(job.id, job.image_generation ?? null, job.altyazi_srt, ekAyar, (job.gorsel_promptlar || []).length, job.gorsel_haric || [], renderAnahtari, scenePlan);
      if (!r || typeof r.dosya !== "string" || !/\.mp4$/i.test(r.dosya)) throw new Error("ffmpeg: geçerli MP4 dönmedi");
      // SESSİZ FALLBACK DÜŞÜŞÜ ARTIK YOK.
      // Helper sahne planını KENDİ doğrulayıcısıyla reddedebiliyor ve eskiden bunu yalnızca
      // kendi konsoluna yazıyordu: uzantı işi TAMAM'a çekiyor, senkronsuz video yayına hazır
      // sayılıyordu ve sebep hiçbir yere kaydedilmiyordu. Çıktı biçimsel olarak doğru
      // olduğu için hiçbir kontrol bunu yakalayamazdı — yalnızca videoyu izleyen fark eder.
      job.timing_kaynak = r.timingKaynak || null;
      job.timing_rev = r.timingRev || null;
      job.scene_plan_red_sebebi = r.scenePlanRedSebebi || null;
      job.scene_plan_timing_girdi = r.timingGirdi || null;
      const timingKarari = timingReviewKarari(job, r.timingKaynak, r.scenePlanRedSebebi);
      if (r.scenePlanRedSebebi) {
        await log.hata("FFMPEG_MONTAJ",
          `SAHNE PLANI REDDEDİLDİ → görseller altyazıyla SENKRON DEĞİL. Sebep: ${r.scenePlanRedSebebi}`
          + (r.timingGirdi ? ` | girdi: ${r.timingGirdi}` : ""),
          { jobId: job.id });
        // ÖNBELLEK KENDİ KENDİNİ İYİLEŞTİRSİN.
        // İz yalnızca srt+prompt+çapa'dan hesaplanıyor; helper'ın reddi bu girdilerin
        // hiçbirini değiştirmediği için plan sonsuza kadar önbellekte kalıyor ve HER
        // render aynı sebeple düşüyordu. Reddedilen plan saklanmaya değmez: atılır, bir
        // sonraki tur taze kurar. (Aynı tuzak biçim bozukluğu için kapatılmıştı ama
        // helper reddi için açık kalmıştı.)
        delete job.scene_plan;
        job.scene_plan_hatasi = r.scenePlanRedSebebi;
      }
      if (timingKarari.review) {
        job.video_health = { timing: "degraded", reason: timingKarari.sebep, source: r.timingKaynak || null, revision: r.timingRev || null };
      } else {
        delete job.video_health;
        if (!r.scenePlanRedSebebi) delete job.scene_plan_hatasi;
        if (r.timingKaynak === "semantic_scene_plan") {
          await log.bilgi("FFMPEG_MONTAJ", "zamanlama: sahne planı kullanıldı (görseller altyazıyla senkron)", { jobId: job.id });
        }
      }
      job.final_video = "ffmpeg. Çıktı: " + r.dosya;
      job.montaj_ozet = "ffmpeg montaj" + (timingKarari.review ? " · ⚠️ SENKRON REVIEW" : "");
      const toplamSureF = job.olusturuldu ? Date.now() - new Date(job.olusturuldu).getTime() : 0;
      if (timingKarari.review) {
        await log.uyari("FFMPEG_MONTAJ", "MP4 üretildi ama kanal timing policy nedeniyle video review kapısında tutuluyor: " + r.dosya, { jobId: job.id, sure: toplamSureF });
      } else {
        await log.basari("FFMPEG_MONTAJ", "video hazır: " + r.dosya + " (" + Math.round((r.sure_ms || 0) / 1000) + " sn render)", { jobId: job.id, sure: toplamSureF });
      }
      artifact.uretildi(job, "mp4", { motor: "ffmpeg", audioRev: job.artifacts?.ses?.rev || 0, renderRev: FFMPEG_FILTRE_REV, timingKaynak: r.timingKaynak || null, timingRev: r.timingRev || null });
      delete job.render_izni;
      job.render_asama = "tamam";
      job.durum = timingKarari.review ? "ONAY_BEKLIYOR_VIDEO" : "TAMAM";
      await state.kaydet(job);
      await ffmpeg.ilerlemeTemizle();
      // Medya SİLİNMİYOR (re-montaj/↺ için korunuyor; elle "Biteni temizle" ile silinir).
      break;
    }

    case "GORSEL_DEGISTIRME": {
      // İki fazlı — FLOW_URETIM'deki bekleyen-result kalıbıyla aynı mantık:
      // Faz 1: Flow kredisi harcanır, URL gorsel_degistir_bekleyen'e yazılır, persist edilir.
      // Faz 2: Blob indirilir (kredi harcanmaz). İndirme patlarsa Faz 2'den devam edilir,
      //        yeni Flow isteği gönderilmez. op kanıtı: bekleyen.url var mı?
      const idx = Number(job.gorsel_degistir_idx ?? -1);
      if (!Number.isInteger(idx) || idx < 0 || !job.gorsel_promptlar || !job.gorsel_promptlar[idx]) {
        throw new Error("GORSEL_DEGISTIRME: geçerli indeks veya prompt bulunamadı");
      }
      let bekleyen = job.gorsel_degistir_bekleyen;
      // Farklı indekse ait terk edilmiş pending (ör. indirme sürekli hata → HATA → montajaDon
      // temizledi ama state'e yazılmadı). Fail-closed: yeniden üret.
      if (bekleyen && Number(bekleyen.idx) !== idx) {
        await log.uyari("GORSEL_DEGISTIRME", `bekleyen idx uyuşmuyor (bekleyen:${bekleyen.idx} ≠ istenen:${idx}) — eski pending temizleniyor`, { jobId: job.id });
        bekleyen = null;
        delete job.gorsel_degistir_bekleyen;
      }
      if (!bekleyen) {
        await log.bilgi("GORSEL_DEGISTIRME", `gorsel ${idx + 1} yeniden üretiliyor (Flow kredisi)`, { jobId: job.id });
        await opBasla(job, "GORSEL_DEGISTIRME");
        const urller = await flow.uretCoklu([job.gorsel_promptlar[idx]], await jobContext.olustur(job));
        if (!urller.length) throw new Error("flow: yeni gorsel URL'si donmedi");
        bekleyen = { idx, url: urller[0] };
        job.gorsel_degistir_bekleyen = bekleyen;
        await opBitir(job);
        await state.kaydet(job); // URL kalıcı: indirme hatasında yeni Flow isteği yapılmaz
      }
      // Faz 2: indirme (tekrar maliyetsiz)
      const blob = await blobIndir(bekleyen.url, `gorsel ${idx + 1} revizyon`);
      await gorseldb.ekle(job.id, job.image_generation ?? null, idx, blob);
      artifact.gorselUretildi(job, idx, artifact.hash(job.gorsel_promptlar[idx]));
      job.video_urller = job.video_urller || [];
      job.video_urller[idx] = bekleyen.url; // provenance: hangi URL'den üretildi
      job.gorsel_revizyonlar = Object.assign({}, job.gorsel_revizyonlar, { [idx]: Number((job.gorsel_revizyonlar || {})[idx] || 0) + 1 });
      job.medya_degisti = true;
      montajTuruYenile(job);
      const donDurum = job.gorsel_degistir_sonra || "ONAY_BEKLIYOR_GORSEL";
      if (donDurum === "ONAY_BEKLIYOR_VIDEO") job.final_video = null;
      delete job.gorsel_degistir_idx;
      delete job.gorsel_degistir_sonra;
      delete job.gorsel_degistir_bekleyen;
      job.durum = donDurum;
      await log.basari("GORSEL_DEGISTIRME", `gorsel ${idx + 1} değiştirildi → ${donDurum}`, { jobId: job.id });
      break;
    }

    case "EK_GORSEL_YAZILIYOR": {
      // v0.24: "20 görsel ekle" isteği artık buraya gelir.
      // Claude çağrısı (dakikalar) mesaj handler'ından alındı — worker ölümüne dayanıklı.
      const adet = Math.min(20, Math.max(1, Math.round(Number(job.ek_gorsel_adet) || 10)));
      const oncekiAdet = (job.gorsel_promptlar || []).length;
      await log.bilgi("EK_GORSEL_YAZILIYOR", `Claude'dan ${adet} ek sahne isteniyor`, { jobId: job.id });
      const r = await claude.ekGorselPromptYaz(job.senaryo, job.gorsel_promptlar, adet, job.claudeOturum);
      const eklenecekPromptlar = flowPromptlariniCogalt(r.promptlar);
      job.gorsel_promptlar = (job.gorsel_promptlar || []).concat(eklenecekPromptlar);
      job.flow_x2 = true;
      job.flow_prompt_carpan = FLOW_PROMPT_CARPAN;
      job.claudeOturum = r.oturum;
      job.flow_index = Math.min(Number(job.flow_index || 0), oncekiAdet);
      job.flow_bekleyen = null;
      job.medya_degisti = true;
      montajTuruYenile(job);
      job.final_video = null;
      delete job.ek_gorsel_adet;
      job.durum = "FLOW_URETIM";
      await log.basari("EK_GORSEL_YAZILIYOR", `${eklenecekPromptlar.length} yeni görsel kuyruğa eklendi (${r.promptlar.length} prompt x${FLOW_PROMPT_CARPAN})`, { jobId: job.id });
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
