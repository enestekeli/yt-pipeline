// Bölüm 5 — CapCut montaj (v2). Extension-enjekte (in-page, stabil).
// Akış: her medyayı drop ile yükle → asset'i al → addUserPhoto/addUserAudio ile
// sese senkron diz → kullanıcı "Dışa Aktar" ile export eder (v2.1: _exportService).
// Çıkarılan API: memory/capcut-upload.md

import * as state from "../lib/state.js";
import * as gorseldb from "../lib/gorseldb.js";
import * as log from "../lib/log.js";

const HAZIRLIK_TIMEOUT = 25000;
const ZOOM_YUZDE = 140; // Ken Burns: klip başında %100 → sonunda bu değer
const GECIS_ADI = "Karıştır"; // klipler arası geçiş efekti (Geçişler > Klasik)
const ALTYAZI_PRESET = 3; // altyazı stili: Ön ayarlar > Stiller gridinde 4. kutu (0-tabanlı)
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const uzanti = (m) => (m && m.includes("png") ? "png" : m && m.includes("webp") ? "webp" : "jpg");
const EXPORT_INDIRME_ON_EKI = "capcut_export_indirme_";
let indirmeKayitKuyrugu = Promise.resolve();

const exportIndirmeAnahtari = (jobId) => EXPORT_INDIRME_ON_EKI + String(jobId || "");

async function exportIndirmeId(jobId) {
  const anahtar = exportIndirmeAnahtari(jobId);
  return (await chrome.storage.local.get(anahtar))[anahtar] || null;
}

function exportIndirmeIdKaydet(jobId, downloadId) {
  const islem = indirmeKayitKuyrugu.then(() => chrome.storage.local.set({
    [exportIndirmeAnahtari(jobId)]: downloadId
  }));
  indirmeKayitKuyrugu = islem.catch(() => {});
  return islem;
}

export async function exportKaydiniSil(jobId) {
  await chrome.storage.local.remove(exportIndirmeAnahtari(jobId));
}

function downloadBul(id) {
  return new Promise((resolve) => {
    if (!Number.isInteger(id)) { resolve(null); return; }
    chrome.downloads.search({ id }, (items) => {
      if (chrome.runtime.lastError) { resolve(null); return; }
      resolve((items || [])[0] || null);
    });
  });
}

async function jobMp4Bul(jobId, anlikId = null) {
  const id = Number.isInteger(anlikId) ? anlikId : await exportIndirmeId(jobId);
  const item = await downloadBul(id);
  if (!item || item.state !== "complete") return null;
  const ad = String(item.filename || item.finalUrl || "").toLowerCase();
  const mp4 = /\.mp4($|\?)/.test(ad) || String(item.mime || "").toLowerCase().includes("mp4");
  return mp4 ? item.filename : null;
}

// Completion butonuna basmadan hemen önce kurulur. Böylece klasörde zamana göre MP4 aramak yerine,
// bu job'un tıklamasının oluşturduğu chrome.downloads kimliği kalıcı olarak izlenir.
function exportIndirmeIzle(jobId) {
  let downloadId = null;
  const dinle = (item) => {
    if (downloadId !== null) return;
    const bilgi = String(item.filename || item.finalUrl || item.url || "").toLowerCase();
    const mp4 = /\.mp4($|\?)/.test(bilgi) || String(item.mime || "").toLowerCase().includes("mp4");
    if (!mp4) return;
    downloadId = item.id;
    chrome.downloads.onCreated.removeListener(dinle);
    exportIndirmeIdKaydet(jobId, downloadId).catch(() => {});
  };
  chrome.downloads.onCreated.addListener(dinle);
  return {
    id: () => downloadId,
    durdur: () => chrome.downloads.onCreated.removeListener(dinle)
  };
}

export async function montajla(jobId, altyaziSrt) {
  const tabId = await capcutTabHazirla();
  const kayitlar = await gorseldb.jobGorselleri(jobId);
  const gorseller = kayitlar.filter((x) => x.tur !== "ses");
  const sesler = kayitlar.filter((x) => x.tur === "ses");
  if (!gorseller.length) throw new Error("capcut: dizecek görsel yok (IndexedDB boş)");
  if (!sesler.length) throw new Error("capcut: ses dosyası yok — sessiz montaj engellendi");

  // 0) Draft'ı TEMİZLE — aynı sekme/draft yeniden kullanıldığında önceki job'un görsel/ses/altyazısı
  //    karışmasın. resetDraft() tüm track'leri boşaltır (canlı doğrulandı: [video,audio]→[]).
  await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: () => { try { window.__timelineManager._dataSdk.resetDraft(); } catch (e) {} } });
  await bekle(1200);
  // Job-benzersiz dosya adı öneki: medya kütüphanesi (everCloud) joblar arası ortak; aynı isimli eski
  // asset seçilmesin diye her job'un dosyaları benzersiz olmalı (asset retrieval filename ile eşleşiyor).
  const jt = String(jobId || "").replace(/[^a-z0-9]/gi, "").slice(-8) || Date.now().toString(36);

  // 1) Ses süresini ölç (Web Audio decodeAudioData — mp3'ü gerçekten çözer, güvenilir).
  //    NOT: sesi boş draft'a İLK eleman olarak eklemek çalışmıyor (addUserAudioToCurrentProgress boş
  //    draft'ta sessizce hiçbir şey yapmıyor) → önce görseller, ses onlardan SONRA (kanıtlı koşul).
  let sesSureUs = 0;
  let sesB64 = null;
  if (sesler.length) {
    sesB64 = await blobB64(sesler[0].blob);
    const [d] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [sesB64], func: sayfadaSesSuresi });
    sesSureUs = (d && d.result) || 0;
    if (!sesSureUs) throw new Error("capcut ses: süre ölçülemedi (mp3 çözülemedi)");
  }
  const perUs = sesSureUs ? Math.floor(sesSureUs / gorseller.length) : 4000000; // ses yoksa 4sn/görsel

  // 2) Görselleri diz. Toplam süre sese eşit olsun → SON görsel kalan süreyi (yuvarlama artığını) yutar.
  //    HIZ: tüm dosyalar TEK drop ile yüklenir (CapCut paralel işler), sonra sırayla timeline'a dizilir.
  //    Eskiden her görsel için ayrı drop + panel geçişi + bekleme vardı (22 × ~10sn).
  const dosyalar = [];
  let start = 0;
  for (let i = 0; i < gorseller.length; i++) {
    const g = gorseller[i];
    const sonMu = i === gorseller.length - 1;
    const dur = (sonMu && sesSureUs) ? Math.max(perUs, sesSureUs - start) : perUs;
    dosyalar.push({ b64: await blobB64(g.blob), ad: "g" + jt + "_" + String(i + 1).padStart(3, "0") + "." + uzanti(g.mime), mime: g.mime || "image/jpeg", start, duration: dur });
    start += dur;
  }
  await log.bilgi("CAPCUT_MONTAJ", `${dosyalar.length} görsel CapCut'a yükleniyor (tek seferde)`);
  const t1 = Date.now();
  const [tr] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [dosyalar], func: sayfadaTopluEkle });
  const tsonuc = tr?.result;
  if (!tsonuc || !tsonuc.ok) throw new Error("capcut görseller: " + (tsonuc ? tsonuc.hata : "sonuç yok"));
  await log.basari("CAPCUT_MONTAJ", `${tsonuc.eklenen} görsel timeline'a dizildi`, { sure: Date.now() - t1 });

  // 3) Zoom keyframe'leri — SESTEN ÖNCE: bu noktada draft'ta yalnızca video var, sağ panel karışmıyor.
  //    Her görsel: başta %100 → sonda %140 (klip boyunca yavaş yakınlaşma). Best-effort ama sonuç raporlanır.
  let zoomOk = 0, zoomHata = null;
  try {
    // Panel etkileşimi DOM ölçümlerine dayanır; arka plan sekmesinde layout 0 dönebilir → sekmeyi öne getir.
    try { await chrome.tabs.update(tabId, { active: true }); await bekle(700); } catch (e) {}
    const [ids] = await chrome.scripting.executeScript({
      target: { tabId }, world: "MAIN",
      func: () => { try { const v = (window.__timelineManager._dataSdk.getDraftJsonData().tracks || []).find((t) => t.type === "video"); return (v ? v.segments : []).map((s) => s.id); } catch (e) { return []; } }
    });
    for (const segId of (ids?.result || [])) {
      try {
        const [zr] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [segId, ZOOM_YUZDE], func: sayfadaZoomKeyframe });
        if (zr?.result?.ok) zoomOk++;
        else if (!zoomHata) zoomHata = zr?.result?.hata || "bilinmeyen";
      } catch (e) { if (!zoomHata) zoomHata = String((e && e.message) || e); }
      await bekle(150);
    }
  } catch (e) { zoomHata = String((e && e.message) || e); }
  const zoomSatiri = zoomOk ? ` + ${zoomOk} zoom` : (zoomHata ? ` (zoom atlandı: ${zoomHata})` : "");
  if (zoomOk) await log.basari("CAPCUT_MONTAJ", `${zoomOk} klibe zoom uygulandı`);
  else if (zoomHata) await log.uyari("CAPCUT_MONTAJ", "zoom atlandı: " + zoomHata);

  // 3.5) Klipler arası geçiş efekti ("Karıştır"). Zoom'dan sonra, ses eklenmeden önce:
  //      bu noktada draft'ta yalnızca video var, panel karışmıyor. Best-effort.
  let gecisSatiri = "";
  try {
    const [gr] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [GECIS_ADI], func: sayfadaGecisUygula });
    const g = gr?.result;
    if (g && g.ok) { gecisSatiri = ` + ${g.adet} geçiş`; await log.basari("CAPCUT_MONTAJ", `${g.adet} geçiş efekti eklendi`); }
    else if (g && g.hata) { gecisSatiri = ` (geçiş atlandı: ${g.hata})`; await log.uyari("CAPCUT_MONTAJ", "geçiş atlandı: " + g.hata); }
  } catch (e) { gecisSatiri = " (geçiş atlandı: " + String((e && e.message) || e) + ")"; }

  // 4) Ses (ZORUNLU) — görsellerden sonra: video track varken addUserAudioToCurrentProgress çalışıyor.
  if (sesler.length) {
    const sesVeri = { b64: sesB64, ad: "ses" + jt + ".mp3", mime: "audio/mpeg", tip: "ses", start: 0, duration: 0, trackIndex: 0 };
    const sr = await enjekteEkle(tabId, sesVeri);
    if (!sr || !sr.ok) throw new Error("capcut ses eklenemedi: " + (sr ? sr.hata : "enjeksiyon sonucu yok"));
    // Timeline'da audio segment gerçekten oluştu mu? (sessiz video asla çıkmasın)
    const [ak] = await chrome.scripting.executeScript({
      target: { tabId }, world: "MAIN",
      func: () => { try { const a = (window.__timelineManager._dataSdk.getDraftJsonData().tracks || []).find((t) => t.type === "audio"); return a ? (a.segments || []).length : 0; } catch (e) { return -1; } }
    });
    if (!ak || !ak.result || ak.result < 1) throw new Error("capcut ses: timeline'da audio segment oluşmadı");
    await log.basari("CAPCUT_MONTAJ", `ses eklendi (${Math.round(sesSureUs / 1e6)} sn)`);
  }

  // 5) Altyazı (SRT) — CapCut file input'a DataTransfer ile ver, kendi parse'ıyla dizsin
  let altyaziSatiri = "";
  if (altyaziSrt) {
    try {
      const ar = await altyaziEkle(tabId, altyaziSrt);
      altyaziSatiri = ar && ar.ok ? ` + ${ar.adet} altyazı` : "";
      // Altyazı stili: Ön ayarlar > Stiller gridindeki hazır preset. Temel panelindeki
      // "Tümüne uygula" varsayılan işaretli olduğu için tek uygulama hepsine gider.
      if (ar && ar.ok) {
        await log.basari("CAPCUT_MONTAJ", `${ar.adet} altyazı eklendi`);
        try {
          const [pr] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [ALTYAZI_PRESET], func: sayfadaAltyaziPreset });
          if (pr?.result?.ok) { altyaziSatiri += " (stil)"; await log.basari("CAPCUT_MONTAJ", "altyazı stili uygulandı"); }
          else if (pr?.result?.hata) await log.uyari("CAPCUT_MONTAJ", "altyazı stili atlandı: " + pr.result.hata);
        } catch (e) { /* stil süsleme */ }
      }
    } catch (e) { /* altyazı zorunlu değil */ }
  }

  await bekle(2000); // draft senkronize olsun
  return `capcut: ${gorseller.length} görsel + ${sesler.length} ses${zoomSatiri}${gecisSatiri}${altyaziSatiri} dizildi (${Math.round((sesSureUs || start) / 1e6)} sn)`;
}

// Export ayrı adım: montaj (dizme) bittikten SONRA orkestratör bunu çağırır. Böylece render/indirme
// sırasında service worker ölse bile dizme baştan tekrarlanmaz (job durumu CAPCUT_EXPORT'ta kalır).
export async function disaAktarJob(basZamani, jobId) {
  if (!jobId) throw new Error("capcut export: job kimliği yok");
  // Adım tekrarlanmış olabilir (SW ölümü): yalnızca bu job'un kaydedilmiş download ID'sine bak.
  const mevcut = await jobMp4Bul(jobId);
  if (mevcut) return mevcut;
  const tabId = await capcutTabHazirla();
  return await disaAktar(tabId, basZamani || Date.now(), jobId);
}

// --- Altyazı (SRT) import: file input'a DataTransfer ile ver (canlı doğrulandı: CapCut kendi parse eder) ---
export async function altyaziEkle(tabId, srtMetni) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [srtMetni], func: sayfadaAltyaziEkle });
  return r?.result;
}

// Sayfa bağlamı: 'Alt yazılar' panelini aç → .srt file input'una DataTransfer ile dosyayı ver → change.
function sayfadaAltyaziEkle(srt) {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const metin = (el) => (el.textContent || "").trim();
    const gorunur = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const srtInputBul = () => [...document.querySelectorAll("input[type=file]")].find((i) => /\.srt/i.test(i.accept || ""));
    const sayAltyazi = () => { try { const tr = window.__timelineManager._dataSdk.getDraftJsonData().tracks || []; return tr.filter((t) => /text|subtitle/i.test(t.type)).reduce((n, t) => n + (t.segments || []).length, 0); } catch (e) { return -1; } };
    try {
      let inp = srtInputBul();
      if (!inp) {
        // Sol kenar çubuğundaki "Alt yazılar" sekmesini aç (panel + gizli input render olur)
        const nav = [...document.querySelectorAll("div,button,li,a,span")].find((e) => gorunur(e) && e.getBoundingClientRect().x < 80 && /^Alt ?yaz/i.test(metin(e)) && metin(e).length < 20);
        if (nav) { nav.click(); await bekle(1200); inp = srtInputBul(); }
      }
      if (!inp) {
        // Son çare: "Alt yazı dosyasını yükle" kartına tıkla (input'u render eder; OS dialog'u umursamıyoruz)
        const kart = [...document.querySelectorAll("div,button")].find((e) => gorunur(e) && /dosyasını yükle/i.test(metin(e)) && metin(e).length < 60);
        if (kart) { kart.click(); await bekle(1000); inp = srtInputBul(); }
      }
      if (!inp) return { ok: false, hata: "srt file input bulunamadı (Alt yazılar paneli açılamadı)" };

      const once = sayAltyazi();
      const file = new File([srt], "altyazi.srt", { type: "text/plain" });
      const dt = new DataTransfer(); dt.items.add(file);
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));

      const bitis = Date.now() + 15000; let sonra = once;
      while (Date.now() < bitis) { await bekle(700); sonra = sayAltyazi(); if (sonra > once) break; }
      if (sonra > once) return { ok: true, adet: sonra - once };
      return { ok: false, hata: "altyazı segmenti oluşmadı" };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// --- Dışa aktarma: export akışını başlat, render'ı bekle, completion 'İndir'e bas, inen MP4'ü yakala ---
// Akış (canlı doğrulandı): (1) _exportService.onTriggerVideoExport() → popover, (2) 'İndir' → ayar paneli,
// (3) 'Dışa Aktar' (lv-btn-long) → render, (4) render bitince '✓ Dışa aktarıldı' ekranında 'İndir' (downloadBtn)
// → MP4 tarayıcının İndirilenler klasörüne iner. lv-btn'ler sentetik tık kabul eder; sadece toolbar butonu
// trusted ister — o yüzden 1. adım motor metoduyla açılır.
export async function disaAktar(tabId, _disBasZamani, jobId) {
  // Export RENDER'ı WebGL — arka plan sekmesinde throttle olur. Sekmeyi öne getir ki render ilerlesin.
  try { await chrome.tabs.update(tabId, { active: true }); await bekle(600); } catch (e) {}
  // A) Export akışını başlat (kısa enjeksiyon: popover → İndir → final Dışa Aktar)
  const [a] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaExportBaslat });
  const r = a?.result;
  if (!r || !r.ok) throw new Error("capcut export: " + (r ? r.hata : "başlatılamadı"));

  // B) Render bitince completion 'İndir' butonunun hazır olmasını bekle. Render dakikalar sürebilir → background'dan
  //    periyodik yokla (her yoklama SW'yi canlı tutar; tek uzun enjeksiyon SW'yi öldürebilirdi).
  const hazir = await completionIndirBekle(tabId, 600000);
  if (!hazir) {
    throw new Error("capcut export: 10 dakika içinde indirme butonu görünmedi — CapCut sekmesini kontrol et");
  }

  // C) Dinleyiciyi tıklamadan ÖNCE kur. Tetiklenen download ID'si job'a yazılır; klasördeki başka
  //    bir MP4 bu exportun sonucu sanılamaz.
  const izleyici = exportIndirmeIzle(jobId);
  try {
    const [tik] = await chrome.scripting.executeScript({
      target: { tabId }, world: "MAIN", args: [true], func: sayfadaCompletionIndir
    });
    if (!tik?.result?.tiklandi) {
      throw new Error("capcut export: completion indirme butonuna basılamadı");
    }
    // 20+ dakikalık video birkaç yüz MB olabiliyor; 10 dakika bekle.
    const dosya = await indirmeyiBekle(jobId, izleyici, 600000);
    if (!dosya) {
      throw new Error("capcut export: bu işe ait indirme 10 dakika içinde tamamlanmadı");
    }
    return dosya;
  } finally {
    izleyici.durdur();
  }
}

// Render bitişini (completion 'İndir' butonu) periyodik yokla; belirince tıkla.
async function completionIndirBekle(tabId, timeoutMs) {
  const bitis = Date.now() + timeoutMs;
  let retrySayisi = 0, bastanSayisi = 0;
  while (Date.now() < bitis) {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", args: [false], func: sayfadaCompletionIndir });
    const res = r?.result;
    if (res?.hazir) return true;
    if (res?.hata) throw new Error("capcut export: " + res.hata);

    // CapCut render'ı arada kendi hatasını veriyor (WebGL/WASM ağır iş). Otomatik toparlan:
    // önce sekmeyi öne getir (arka planda WebGL kısılıyor) + "tekrar dene"ye bas; olmazsa akışı baştan kur.
    if (res?.renderHatasi || res?.retryDenendi) {
      try { await chrome.tabs.update(tabId, { active: true }); } catch (e) {}
      retrySayisi++;
      if (retrySayisi > 3 && bastanSayisi < 2) {
        bastanSayisi++; retrySayisi = 0;
        await bekle(2000);
        await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaExportKapat }).catch(() => {});
        await bekle(1500);
        await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaExportBaslat }).catch(() => {});
      }
      await bekle(4000);
      continue;
    }
    await bekle(3000);
  }
  return false;
}

// Açık export modalını/panelini kapat (render baştan kurulacaksa temiz başlangıç için).
function sayfadaExportKapat() {
  try {
    const gorunur = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const kapat = [...document.querySelectorAll('[class*="close" i],[aria-label*="lose" i],[class*="lv-modal-close" i]')].find(gorunur);
    if (kapat) kapat.click();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return true;
  } catch (e) { return false; }
}

// Tetikten sonra oluşan MP4 indirmesini bekle; tamamlanınca dosya yolunu döndür.
// NOT: Event dinlemek yerine YOKLAMA — MV3 service worker event beklerken ölebiliyor (ölünce durum
// kaydedilmiyor → adım tekrarlanıp aynı video defalarca iniyordu). Yoklama SW'yi de canlı tutar.
async function indirmeyiBekle(jobId, izleyici, timeoutMs) {
  const bitis = Date.now() + timeoutMs;
  while (Date.now() < bitis) {
    const dosya = await jobMp4Bul(jobId, izleyici.id());
    if (dosya) return dosya;
    await bekle(2000);
  }
  return null;
}

// --- Export akışını başlat (sayfa bağlamı): toolbar React onClick → popover → İndir → ayar panelinde Dışa Aktar ---
// NOT: executeScript func'ı tek başına serileştirir → yardımcılar İÇERİDE tanımlı olmalı (modül scope'una erişemez).
function sayfadaExportBaslat() {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const gorunur = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
    const metin = (el) => (el.textContent || "").trim();
    // React onClick'i bularak tıkla (elemandan yukarı yürü). Toolbar export butonu + popover öğeleri
    // sentetik .click()'e/onTriggerVideoExport'a tepki vermiyor; React handler'ını doğrudan çağırmak şart.
    const cagirOnClick = (node, el) => {
      const fk = Object.keys(node).find((k) => k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$"));
      if (fk && node[fk] && typeof node[fk].onClick === "function") {
        try { node[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: node, target: el || node, type: "click" }); return true; } catch (e) {}
      }
      return false;
    };
    const reactOnClickTikla = (el) => {
      // kendisi + atalar (onClick sarmalayıcı butonda olabilir)
      let cur = el;
      for (let i = 0; i < 8 && cur; i++) { if (cagirOnClick(cur, el)) return true; cur = cur.parentElement; }
      // torunlar (İndir sarmalayıcı div → içteki gerçek button)
      for (const d of el.querySelectorAll("*")) { if (cagirOnClick(d, d)) return true; }
      try { el.scrollIntoView({ block: "center" }); } catch (e) {}
      el.click(); return true;
    };
    const bekleBul = async (sec, sure) => {
      const bitis = Date.now() + sure;
      while (Date.now() < bitis) { const el = sec(); if (el) return el; await bekle(400); }
      return null;
    };
    try {
      // 0) Zaten render sürüyor mu / bitmiş mi? (adım tekrarlanırsa ikinci render başlatma — idempotent)
      const govde = document.body.textContent || "";
      if (document.querySelector('button[class*="downloadBtn"]')) return { ok: true, asama: "render zaten bitmiş" };
      if (/Dışa aktarılıyor|aktarılıyor\.\.\./i.test(govde)) return { ok: true, asama: "render zaten sürüyor" };

      // 1) Export popover'ı AÇ — toolbar "Dışa Aktar" butonunun React onClick'ini çağır.
      //    (onTriggerVideoExport() UI açmıyor; sentetik .click() de bu butonda tutmuyor — canlı doğrulandı.)
      const tb = document.querySelector("button.export-video-btn")
        || [...document.querySelectorAll("button")].find((b) => /^dışa aktar$/i.test(metin(b)) && b.getBoundingClientRect().y < 80);
      if (!tb) return { ok: false, hata: "toolbar 'Dışa Aktar' butonu yok (editör hazır değil?)" };
      reactOnClickTikla(tb);

      // Onboarding balonu ("Video dışa aktarma için hazır") varsa "Tamam" ile kapat
      const tamam = await bekleBul(() => [...document.querySelectorAll("button")].find((b) => gorunur(b) && metin(b) === "Tamam"), 2500);
      if (tamam) reactOnClickTikla(tamam);

      // 2) "İndir" (bilgisayara indir) — gerçek tıklanabilir BUTTON'dur (onClick onda). Sarmalayıcı div'i
      //    değil button'ı hedefle; reactOnClickTikla onClick'i butonda bulur. (Canlı doğrulandı → ayar paneli açıldı.)
      const ind = await bekleBul(() => [...document.querySelectorAll('button,[role="button"]')].find((b) => gorunur(b) && /ndir/i.test(metin(b)) && metin(b).length < 8), 8000);
      if (!ind) return { ok: false, hata: "'İndir' seçeneği bulunamadı" };
      reactOnClickTikla(ind);

      // 3) Ayar panelindeki final "Dışa Aktar" (lv-btn-long) → render başlat
      const fin = await bekleBul(() => [...document.querySelectorAll("button.lv-btn-long")].find((b) => gorunur(b) && /^dışa aktar$/i.test(metin(b))), 8000);
      if (!fin) return { ok: false, hata: "indirme ayarları 'Dışa Aktar' butonu yok" };
      reactOnClickTikla(fin);

      return { ok: true, asama: "render başlatıldı" };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// --- Render bitişini yokla (sayfa bağlamı): '✓ Dışa aktarıldı' ekranındaki 'İndir' (downloadBtn) belirdiyse tıkla ---
function sayfadaCompletionIndir(tikla) {
  try {
    const metin = (el) => (el.textContent || "").trim();
    const gorunur = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
    const cagirOnClick = (node, el) => {
      const fk = Object.keys(node).find((k) => k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$"));
      if (fk && node[fk] && typeof node[fk].onClick === "function") {
        try { node[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: node, target: el || node, type: "click" }); return true; } catch (e) {}
      }
      return false;
    };
    const reactOnClickTikla = (el) => {
      let cur = el;
      for (let i = 0; i < 8 && cur; i++) { if (cagirOnClick(cur, el)) return; cur = cur.parentElement; }
      for (const d of el.querySelectorAll("*")) { if (cagirOnClick(d, d)) return; }
      try { el.scrollIntoView({ block: "center" }); } catch (e) {}
      el.click();
    };
    // Render hatası ("bir hata oluştu / lütfen tekrar deneyin") — CapCut render'ı ara ara patlıyor.
    // Önce tekrar-dene butonuna bas; buton yoksa da hata metnini raporla ki çağıran akışı baştan kursun.
    const retryBtn = [...document.querySelectorAll('button,div[role="button"],div')].find((b) => gorunur(b) && /tekrar dene|yeniden dene|retry|try again/i.test(metin(b)) && metin(b).length < 22);
    if (retryBtn) { reactOnClickTikla(retryBtn); return { tiklandi: false, retryDenendi: true }; }
    const govde = document.body.textContent || "";
    if (/bir hata oluştu|hata oluştu|başarısız oldu|dışa aktarma başarısız|export failed|something went wrong/i.test(govde)) {
      return { tiklandi: false, renderHatasi: true };
    }

    // Ayırt edici class: downloadBtn-xxxx (completion ekranındaki cihaza indir butonu)
    let btn = document.querySelector('button[class*="downloadBtn"]');
    if (!btn) {
      // yedek: ortadaki geniş 'İndir' (masaüstü-promo bannerındaki küçük olan değil)
      btn = [...document.querySelectorAll('div,button,[role="button"]')].find((b) => gorunur(b) && /ndir/i.test(metin(b)) && metin(b).length < 8 && b.getBoundingClientRect().width > 100 && b.getBoundingClientRect().y > 200);
    }
    if (btn && gorunur(btn)) {
      if (tikla) { reactOnClickTikla(btn); return { tiklandi: true }; }
      return { hazir: true, tiklandi: false };
    }
    return { hazir: false, tiklandi: false };
  } catch (e) {
    return { hata: String((e && e.message) || e) };
  }
}

async function enjekteEkle(tabId, veri) {
  const [enj] = await chrome.scripting.executeScript({
    target: { tabId }, world: "MAIN", args: [veri], func: sayfadaEkle
  });
  return enj?.result;
}

async function blobB64(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = ""; const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(bin);
}

async function capcutTabHazirla() {
  // Editör sekmesini bul; yoksa eklenti KENDİSİ açsın (arka planda) — kullanıcının elle açmasına gerek yok.
  // (Tam sekmesiz olmaz: CapCut motoru __timelineManager sadece editör sayfasında var.)
  const capcutSekmeler = await chrome.tabs.query({ url: ["https://*.capcut.com/*", "https://capcut.com/*"] });
  let editorTab = capcutSekmeler.find((t) => /\/editor(\/|\?|$)/i.test(t.url || ""));
  let taze = false;
  if (!editorTab) {
    // Editör sekmesi yok. Varsa bir capcut sekmesini editöre yönlendir, yoksa yeni arka plan sekmesi aç.
    if (capcutSekmeler.length) {
      editorTab = capcutSekmeler[0];
      await chrome.tabs.update(editorTab.id, { url: "https://www.capcut.com/editor?scenario=custom" });
    } else {
      editorTab = await chrome.tabs.create({ url: "https://www.capcut.com/editor?scenario=custom", active: false });
    }
    taze = true;
  }
  const tabId = editorTab.id;
  // Motorun (timeline manager) hazır olmasını bekle. Taze açılışta yük+engine init uzun sürebilir → daha uzun timeout.
  // Giriş yapılmamışsa sayfa login'e döner, motor hiç gelmez → oturum hatası.
  const bitis = Date.now() + (taze ? 45000 : HAZIRLIK_TIMEOUT);
  while (Date.now() < bitis) {
    try {
      const [r] = await chrome.scripting.executeScript({
        target: { tabId }, world: "MAIN",
        func: () => !!(window.__timelineManager && window.__timelineManager._addSegmentManager)
      });
      if (r && r.result) return tabId;
    } catch (e) { /* sekme henüz enjeksiyona hazır değil — bekle */ }
    await bekle(1000);
  }
  throw new Error("oturum: CapCut editör motoru hazır olmadı — CapCut'a giriş yaptığından emin ol (capcut.com), montaj kaldığı yerden devam edecek.");
}

// --- Ses süresini (µs) ölç (sayfa bağlamı). Önce Web Audio decodeAudioData (mp3'ü gerçekten çözer,
// metadata yönteminin 0/Infinity döndürdüğü dosyalarda da doğru) — olmazsa <audio> metadata yedeği. ---
function sayfadaSesSuresi(b64) {
  return (async () => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await ctx.decodeAudioData(bytes.buffer.slice(0));
      try { ctx.close(); } catch (e) {}
      const us = Math.round((buf.duration || 0) * 1e6);
      if (us > 0) return us;
    } catch (e) { /* decode olmadı — metadata yedeğine düş */ }
    return await new Promise((resolve) => {
      try {
        const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
        const a = new Audio();
        a.preload = "metadata";
        a.onloadedmetadata = () => { resolve(Math.round((a.duration || 0) * 1e6)); URL.revokeObjectURL(url); };
        a.onerror = () => resolve(0);
        a.src = url;
        setTimeout(() => resolve(0), 8000);
      } catch (e) { resolve(0); }
    });
  })();
}

// --- Bir medyayı yükle + timeline'a ekle (sayfa bağlamı, in-page motor) ---
function sayfadaEkle(veri) {
  return (async () => {
    try {
      const tm = window.__timelineManager;
      if (!tm || !tm._addSegmentManager) return { ok: false, hata: "__timelineManager yok (editör hazır değil)" };
      const asm = tm._addSegmentManager;

      // 1) File yap
      const bytes = Uint8Array.from(atob(veri.b64), (c) => c.charCodeAt(0));
      const file = new File([bytes], veri.ad, { type: veri.mime });

      // 2) Medya paneline geç (sol nav 'Medya') — drop bölgesi + asset listesi orada render olur.
      //    (Altyazı adımı sol paneli 'Alt yazılar'da bırakabiliyor; ayrıca liste virtualized → panel şart.)
      const medyaNav = [...document.querySelectorAll("div,button,li,a,span")].find((e) => {
        const r = e.getBoundingClientRect(); const t = (e.textContent || "").trim();
        return r.width > 0 && r.x < 80 && t === "Medya";
      });
      if (medyaNav) { medyaNav.click(); await new Promise((r) => setTimeout(r, 900)); }

      // IDEMPOTENT: resetDraft medyayı silmez; otomatik-tekrar aynı adlı sesi (ses<jt>.mp3) tekrar
      // yüklerse kopya birikir, isimle arama eski/bozuk kopyayı seçip "data error" verebilir.
      // Önce mevcut asset'i tara; ZATEN Success varsa yeniden yükleme (drop'u atla).
      try { const solScr0 = [...document.querySelectorAll("*")].find((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40 && r.x < 420 && r.width > 150; }); if (solScr0) solScr0.scrollTop = 0; } catch (e) {}
      await new Promise((r) => setTimeout(r, 300));
      const zatenVar = assetBulReactFiber(veri.ad);
      if (!zatenVar) {
        // Drop ile yükle (kanıtlı teknik) — CapCut asset'i kendi oluşturur
        const dt = new DataTransfer(); dt.items.add(file);
        const dz = document.querySelector('[class*="workspace-and-upload-list-section" i]') || document.querySelector('[class*="upload-list" i]') || document.querySelector('[class*="upload" i]') || document.body;
        for (const t of ["dragenter", "dragover", "drop"]) dz.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
        const bos = new DataTransfer();
        for (const t of ["dragleave", "dragend"]) dz.dispatchEvent(new DragEvent(t, { dataTransfer: bos, bubbles: true, cancelable: true }));
      }

      // 3) Asset'i bekle (React fiber'dan, status:"Success"). Ses (mp3) yükleme+transcoding uzun sürebilir → geniş timeout.
      //    Liste virtualized: öğe görünür alanda değilse DOM'da yok → her turda listeyi BAŞA kaydır (yeniler üstte).
      let asset = null;
      const bitis = Date.now() + (veri.tip === "ses" ? 150000 : 25000);
      while (Date.now() < bitis && !asset) {
        await new Promise((r) => setTimeout(r, 800));
        asset = assetBulReactFiber(veri.ad);
        if (!asset) {
          try {
            const solScr = [...document.querySelectorAll("*")].find((e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40 && r.x < 420 && r.width > 150; });
            if (solScr) solScr.scrollTop = 0;
          } catch (e) {}
        }
      }
      if (!asset) return { ok: false, hata: "asset bulunamadı (yükleme/transcoding tamamlanmadı)" };

      // 4) Timeline'a ekle.
      if (veri.tip === "ses") {
        // Ses: addUserAudio(opts) manuel start/duration'da motor içinde BigInt/Number karışımı hatası veriyor
        // (addSegment→addPlaceholderSegment). Çözüm: playhead'i 0'a al + addUserAudioToCurrentProgress(asset)
        // → sesi tam süresiyle 0'dan ekler, tip karışımı olmaz. (Canlı doğrulandı: audio seg 0→1, start:0 dur:tam.)
        try { tm._playerManager.seek(BigInt(0)); } catch (e) { try { tm._playerManager.seek(0); } catch (e2) {} }
        await new Promise((r) => setTimeout(r, 400));
        await asm.addUserAudioToCurrentProgress(asset);
        // Eklenen ses segmentinin GERÇEK süresini (µs) oku — görsel sürelerini buna böleceğiz.
        // (Önden new Audio() ile ölçmek bazı mp3'lerde 0/Infinity dönüyordu → erken biten görseller.)
        let sesSureUs = 0;
        try {
          const at = (tm._dataSdk.getDraftJsonData().tracks || []).find((t) => t.type === "audio");
          const seg = at && at.segments && at.segments[at.segments.length - 1];
          if (seg && seg.target_timerange) sesSureUs = Number(seg.target_timerange.duration);
        } catch (e) {}
        if (!sesSureUs && asset.duration) sesSureUs = Math.round(Number(asset.duration) * 1e6);
        return { ok: true, assetKey: asset.key || asset.assetId || null, sesSureUs };
      } else {
        // Görsel: boş draft'ta video track yoksa needInsertTargetTrack:true (oluştur), varsa false (aynı track'e sırala).
        let ilkTrack = true;
        try { const tr = (tm._dataSdk.getDraftJsonData().tracks) || []; ilkTrack = !tr.some((t) => t.type === "video"); } catch (e) {}
        await asm.addUserPhoto(asset, { start: veri.start, trackIndex: veri.trackIndex, needInsertTargetTrack: ilkTrack, type: "video", duration: veri.duration });
      }

      return { ok: true, assetKey: asset.key || asset.assetId || null };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }

    // Yüklenen asset'i React prop'larından bul. NOT: Yeni sunucuda medya paneli class isimleri
    // değişti → belirli class seçici yerine TÜM elemanları tara (class-bağımsız). status Success beklenir.
    function assetBulReactFiber(filename) {
      const els = document.querySelectorAll("*");
      for (const el of els) {
        const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
        if (!fk) continue;
        let fiber = el[fk];
        for (let i = 0; i < 12 && fiber; i++) {
          const p = fiber.memoizedProps;
          if (p) for (const pk in p) {
            const v = p[pk];
            if (v && typeof v === "object" && v.filename === filename && (v.key || v.assetId) && (v.mime || v.fileType) && (!v.status || v.status === "Success")) return v;
          }
          fiber = fiber.return;
        }
      }
      return null;
    }
  })();
}

// --- Altyazı stili: Ön ayarlar > Stiller gridinden hazır preset seç (sayfa bağlamı).
// Canlı doğrulandı: ilk altyazıyı seç → "Ön ayarlar" toolbar sekmesi → .preset-item[indeks]
// → React onClick → kutuya "active" class'ı geçer. Temel panelindeki "Tümüne uygula"
// checkbox'ı VARSAYILAN İŞARETLİ olduğu için stil tüm altyazılara uygulanır.
function sayfadaAltyaziPreset(indeks) {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const metin = (el) => (el.textContent || "").trim();
    const ates = (n) => {
      let cur = n;
      for (let i = 0; i < 6 && cur; i++) {
        const fk = Object.keys(cur).find((k) => k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$"));
        if (fk && cur[fk] && typeof cur[fk].onClick === "function") {
          try { cur[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: cur, target: n, type: "click" }); return true; } catch (e) {}
        }
        cur = cur.parentElement;
      }
      for (const d of n.querySelectorAll("*")) {
        const fk = Object.keys(d).find((k) => k.startsWith("__reactProps$"));
        if (fk && d[fk] && typeof d[fk].onClick === "function") {
          try { d[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: d, target: d, type: "click" }); return true; } catch (e) {}
        }
      }
      n.click(); return false;
    };
    try {
      const tm = window.__timelineManager;
      if (!tm) return { ok: false, hata: "motor yok" };
      // 1) İlk altyazı segmentini seç
      const tr = (tm._dataSdk.getDraftJsonData().tracks || []).find((x) => /text|subtitle/i.test(x.type));
      const seg = tr && tr.segments && tr.segments[0];
      if (!seg) return { ok: false, hata: "altyazı segmenti yok" };
      tm._segmentSelection.setSelectedData({ segmentIds: [seg.id], transitionIds: [], placeholderIds: [], selectedSegmentChildIndex: -1 });
      await bekle(1000);

      // 2) "Ön ayarlar" sekmesini aç
      if (!document.querySelector(".preset-item")) {
        const on = [...document.querySelectorAll("p.tool-bar-title")].find((e) => /^Ön ayar/i.test(metin(e)));
        if (!on) return { ok: false, hata: "Ön ayarlar sekmesi yok" };
        ates(on);
        const b = Date.now() + 6000;
        while (Date.now() < b && !document.querySelector(".preset-item")) await bekle(400);
      }
      const presetler = [...document.querySelectorAll(".preset-item")];
      if (presetler.length <= indeks) return { ok: false, hata: "preset bulunamadı (toplam " + presetler.length + ")" };

      // 3) Hedef preseti uygula
      ates(presetler[indeks]);
      await bekle(1500);
      const aktif = [...document.querySelectorAll(".preset-item")].findIndex((x) => /active/.test(x.className || ""));
      return { ok: aktif === indeks, aktif, hata: aktif === indeks ? null : "preset seçili görünmüyor (aktif: " + aktif + ")" };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// --- TÜM görselleri tek seferde yükle + sırayla timeline'a diz (sayfa bağlamı).
// Hız optimizasyonu: tek DataTransfer'a bütün dosyalar konur, CapCut hepsini paralel yükler.
// Sonra her asset fiber'dan bulunup addUserPhoto ile eklenir. Eskiden dosya başına ayrı
// panel geçişi + drop + bekleme vardı (22 dosya ≈ 3-5 dk); bu sürüm ~1 dk.
function sayfadaTopluEkle(dosyalar) {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const metin = (el) => (el.textContent || "").trim();
    try {
      const tm = window.__timelineManager;
      if (!tm || !tm._addSegmentManager) return { ok: false, hata: "__timelineManager yok (editör hazır değil)" };
      const asm = tm._addSegmentManager;

      // Medya paneline geç (drop bölgesi + asset listesi orada render olur)
      const medyaNav = [...document.querySelectorAll("div,button,li,a,span")].find((e) => {
        const r = e.getBoundingClientRect(); return r.width > 0 && r.x < 80 && metin(e) === "Medya";
      });
      if (medyaNav) { medyaNav.click(); await bekle(900); }

      // Asset toplama altyapısı — KRİTİK: medya paneli VIRTUALIZED. Dosyalar drop'ta paralel
      // yüklenir ama liste kaydırıldıkça DOM'dan düşer; "001" alta gidip görünmez olur.
      // Ayrıca çok sayıda paralel upload'ta ilk dosyanın Success olması uzun sürebilir.
      // Çözüm: TÜM listeyi sürekli kaydırarak tara, Success asset'i Map'e biriktir.
      const beklenen = new Map(); // ad -> {start, duration}
      for (const d of dosyalar) beklenen.set(d.ad, { start: d.start, duration: d.duration });
      const bulunan = new Map(); // ad -> asset (yalnız bu işin dosyaları, Success)

      // Tüm görünür fiber'ları tarayıp beklenen+Success asset'leri bulunan'a ekler.
      const tara = () => {
        for (const el of document.querySelectorAll("*")) {
          const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$"));
          if (!fk) continue;
          let fiber = el[fk];
          for (let i = 0; i < 12 && fiber; i++) {
            const p = fiber.memoizedProps;
            if (p) for (const pk in p) {
              const v = p[pk];
              if (v && typeof v === "object" && v.filename && beklenen.has(v.filename) && !bulunan.has(v.filename)
                  && (v.key || v.assetId) && (v.mime || v.fileType) && (!v.status || v.status === "Success")) {
                bulunan.set(v.filename, v);
              }
            }
            fiber = fiber.return;
          }
        }
      };
      // Kaydırılabilir medya listesi konteyneri (sol panelde, geniş, taşan)
      const scrollBul = () => [...document.querySelectorAll("*")].find((e) => {
        const st = getComputedStyle(e); const r = e.getBoundingClientRect();
        return /auto|scroll/.test(st.overflowY) && e.scrollHeight > e.clientHeight + 40 && r.x < 460 && r.width > 150;
      });
      const listeSupur = async (ms) => {
        const bitis = Date.now() + ms; let pos = 0;
        while (Date.now() < bitis) {
          tara();
          const scr = scrollBul();
          if (!scr) break;
          const max = scr.scrollHeight - scr.clientHeight;
          pos += Math.max(120, Math.round(scr.clientHeight * 0.7));
          if (pos > max) pos = 0;
          scr.scrollTop = pos;
          await bekle(300);
        }
        tara();
      };

      // 1) IDEMPOTENT YÜKLEME — KRİTİK: resetDraft yalnızca timeline'ı boşaltır, YÜKLENEN MEDYAYI
      //    SİLMEZ. Dosya adları job başına sabit (g<jt>_NNN) olduğundan, otomatik-tekrar her turda
      //    AYNI adlı dosyaları tekrar yüklerse projede aynı isimden birden çok asset birikir; isimle
      //    arama eski/bozuk kopyayı seçip CapCut "data error" verebilir. Çözüm: önce mevcut asset'leri
      //    tara, ZATEN Success olanları yeniden YÜKLEME → yalnızca eksik dosyaları drop et.
      await listeSupur(4000); // mevcut (önceki turdan kalma) asset'leri topla
      const eksikDosyalar = dosyalar.filter((d) => !bulunan.has(d.ad));
      if (eksikDosyalar.length) {
        const dt = new DataTransfer();
        for (const d of eksikDosyalar) {
          const bytes = Uint8Array.from(atob(d.b64), (c) => c.charCodeAt(0));
          dt.items.add(new File([bytes], d.ad, { type: d.mime }));
        }
        const dz = document.querySelector('[class*="workspace-and-upload-list-section" i]') || document.querySelector('[class*="upload-list" i]') || document.querySelector('[class*="upload" i]') || document.body;
        for (const t of ["dragenter", "dragover", "drop"]) dz.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
        const bos = new DataTransfer();
        for (const t of ["dragleave", "dragend"]) dz.dispatchEvent(new DragEvent(t, { dataTransfer: bos, bubbles: true, cancelable: true }));
      }

      // 3) SIRAYLA ekle — KRİTİK: görseller MUTLAKA sıra (001,002,003...) ile eklenmeli.
      //    addUserPhoto append/oynatma-kafası mantığıyla dizer; asset'ler hazır oldukça
      //    sıra ATLAYIP eklersek (ör. 003 hazır değilken 004-005) timeline bozulur →
      //    CapCut "data error". Bu yüzden scroll-tarama ile TÜM hazır asset'leri bulunan'a
      //    biriktiriyoruz AMA yalnızca `siradaki` indeksini, o hazır olunca ekliyoruz.
      let siradaki = 0; // eklenecek bir sonraki dosya indeksi (sıkı sıra)
      const ekleSirali = async () => {
        while (siradaki < dosyalar.length) {
          const d = dosyalar[siradaki];
          const asset = bulunan.get(d.ad);
          if (!asset) break; // sıradaki hazır değil → bekle (sıra atlamıyoruz)
          let ilkTrack = true;
          try { const tr = (tm._dataSdk.getDraftJsonData().tracks) || []; ilkTrack = !tr.some((t) => t.type === "video"); } catch (e) {}
          await asm.addUserPhoto(asset, { start: d.start, trackIndex: 0, needInsertTargetTrack: ilkTrack, type: "video", duration: d.duration });
          siradaki++;
        }
      };

      const toplamBitis = Date.now() + dosyalar.length * 5000 + 90000;
      let pos = 0;
      while (Date.now() < toplamBitis && siradaki < dosyalar.length) {
        tara();
        await ekleSirali();
        if (siradaki >= dosyalar.length) break;
        // Sanal listeyi süpür: yukarıdan aşağı kaydırarak tüm satırları render ettir
        const scr = scrollBul();
        if (scr) {
          const max = scr.scrollHeight - scr.clientHeight;
          pos += Math.max(120, Math.round(scr.clientHeight * 0.7));
          if (pos > max) pos = 0; // başa dön, döngüsel süpürme
          scr.scrollTop = pos;
        }
        await bekle(450);
      }
      if (siradaki < dosyalar.length) {
        const eksik = dosyalar.slice(siradaki).map((d) => d.ad);
        return { ok: false, hata: "asset bulunamadı: " + eksik.slice(0, 3).join(", ") + (eksik.length > 3 ? " (+" + (eksik.length - 3) + ")" : "") + " (" + siradaki + "/" + dosyalar.length + " eklendi)" };
      }
      return { ok: true, eklenen: siradaki };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// --- Klipler arası geçiş efekti (sayfa bağlamı). Canlı keşfedilen yol:
// sol kenar "Geçişler" sekmesi → "Klasik" kategorisinin "Tümünü görüntüle" bağlantısı (tam liste açılır)
// → efekt adının kartına React onClick. Geçiş, SEÇİLİ segment ile komşusu arasına eklenir; bu yüzden
// her segment sırayla seçilip uygulanır. Sonuç materials.transitions'ta doğrulanır.
function sayfadaGecisUygula(gecisAdi) {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const metin = (el) => (el.textContent || "").trim();
    const gorunur = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const ates = (n) => {
      let cur = n;
      for (let i = 0; i < 6 && cur; i++) {
        const fk = Object.keys(cur).find((k) => k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$"));
        if (fk && cur[fk] && typeof cur[fk].onClick === "function") {
          try { cur[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: cur, target: n, type: "click" }); return true; } catch (e) {}
        }
        cur = cur.parentElement;
      }
      for (const d of n.querySelectorAll("*")) {
        const fk = Object.keys(d).find((k) => k.startsWith("__reactProps$"));
        if (fk && d[fk] && typeof d[fk].onClick === "function") {
          try { d[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: d, target: d, type: "click" }); return true; } catch (e) {}
        }
      }
      n.click(); return false;
    };
    try {
      const tm = window.__timelineManager;
      if (!tm) return { ok: false, hata: "motor yok" };
      const ds = tm._dataSdk;
      const segler = () => { const v = (ds.getDraftJsonData().tracks || []).find((t) => t.type === "video"); return v ? v.segments : []; };
      const gecisSay = () => { try { return ((ds.getDraftJsonData().materials || {}).transitions || []).length; } catch (e) { return 0; } };
      const ids = segler().map((s) => s.id);
      if (ids.length < 2) return { ok: false, hata: "geçiş için en az 2 klip gerekli" };

      // 1) Geçişler sekmesini aç
      const kartBul = () => [...document.querySelectorAll("*")].find((e) => gorunur(e) && e.children.length === 0 && metin(e) === gecisAdi);
      if (!kartBul()) {
        const sek = [...document.querySelectorAll("*")].find((e) => gorunur(e) && e.getBoundingClientRect().x < 80 && metin(e) === "Geçişler" && e.children.length === 0);
        if (!sek) return { ok: false, hata: "Geçişler sekmesi yok" };
        ates(sek);
        await bekle(2200);
        // 2) "Klasik" kategorisinin "Tümünü görüntüle" bağlantısı (efekt tam listesi burada)
        if (!kartBul()) {
          const kat = [...document.querySelectorAll("*")].find((e) => gorunur(e) && e.children.length === 0 && metin(e) === "Klasik");
          if (kat) {
            const katY = kat.getBoundingClientRect().y;
            const tumu = [...document.querySelectorAll("*")].filter((e) => gorunur(e) && e.children.length === 0 && /Tümünü görüntüle/i.test(metin(e)))
              .sort((a, b) => Math.abs(a.getBoundingClientRect().y - katY) - Math.abs(b.getBoundingClientRect().y - katY))[0];
            if (tumu) { ates(tumu); await bekle(2200); }
          }
        }
      }
      // Liste tembel yüklenebiliyor → kaydırarak ara
      let lbl = kartBul();
      const b = Date.now() + 8000;
      while (Date.now() < b && !lbl) {
        const scr = [...document.querySelectorAll("*")].find((e) => { try { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40 && r.x < 400 && r.width > 150; } catch (err) { return false; } });
        if (scr) scr.scrollTop += 300;
        await bekle(500);
        lbl = kartBul();
      }
      if (!lbl) return { ok: false, hata: "geçiş kartı bulunamadı: " + gecisAdi };
      let kart = lbl.previousElementSibling;
      if (!(kart && /card|item/i.test(kart.className || ""))) kart = lbl.parentElement;

      // 3) Her segment için sırayla uygula (geçiş seçili klibin komşusuyla arasına eklenir)
      const hedef = ids.length - 1; // N klip → N-1 geçiş noktası
      for (const segId of ids) {
        if (gecisSay() >= hedef) break;
        tm._segmentSelection.setSelectedData({ segmentIds: [segId], transitionIds: [], placeholderIds: [], selectedSegmentChildIndex: -1 });
        await bekle(500);
        ates(kart);
        await bekle(1200);
      }
      const adet = gecisSay();
      return { ok: adet > 0, adet, hata: adet ? null : "geçiş oluşmadı" };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}

// --- Bir segmente Ken Burns zoom keyframe'i (sayfa bağlamı). Canlı doğrulandı, tamamı programatik:
// segmenti seç → playhead segment BAŞINA → 'Temel' paneli (p.tool-bar-title, React onClick, ata-yürüyüşlü)
// → panel sonuna kaydır (Ölçek satırı render olur) → Ölçek satırındaki keyframe elması
// (.keyframe-control-widget-center, React onClick) → KF@başlangıç (mevcut %100) → playhead segment SONUNA
// → Ölçek slider'ının fiber props.onChange(hedefYuzde) (+onAfterChange) → 2. KF otomatik oluşur.
// Sonuç: seg.common_keyframes KFTypeScaleX/Y = [{t:0,v:1.0},{t:son,v:1.4}] → klip boyunca yavaş zoom.
function sayfadaZoomKeyframe(segId, hedefYuzde) {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const metin = (el) => (el.textContent || "").trim();
    const gorunur = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    // React onClick'i kendisinde YA DA atalarında ara (ör. p.tool-bar-title'ın handler'ı ebeveyn DIV'de).
    const ates = (n) => {
      let cur = n;
      for (let i = 0; i < 6 && cur; i++) {
        const fk = Object.keys(cur).find((k) => k.startsWith("__reactProps$") || k.startsWith("__reactEventHandlers$"));
        if (fk && cur[fk] && typeof cur[fk].onClick === "function") {
          try { cur[fk].onClick({ preventDefault() {}, stopPropagation() {}, nativeEvent: new MouseEvent("click"), currentTarget: cur, target: n, type: "click" }); return true; } catch (e) {}
        }
        cur = cur.parentElement;
      }
      return false;
    };
    try {
      const tm = window.__timelineManager;
      if (!tm) return { ok: false, hata: "motor yok" };

      const segAl = () => {
        const v = (tm._dataSdk.getDraftJsonData().tracks || []).find((t) => t.type === "video");
        return v && v.segments.find((s) => s.id === segId);
      };
      const seg = segAl();
      if (!seg) return { ok: false, hata: "segment bulunamadı" };
      const segBas = Number(seg.target_timerange.start);
      const segSon = segBas + Number(seg.target_timerange.duration) - 100000; // son kareden 0.1sn önce

      // 1) Segmenti seç + playhead segment başına
      tm._segmentSelection.setSelectedData({ segmentIds: [segId], transitionIds: [], placeholderIds: [], selectedSegmentChildIndex: -1 });
      await bekle(300);
      try { tm._playerManager.seek(BigInt(segBas)); } catch (e) { tm._playerManager.seek(segBas); }
      await bekle(300);

      // 2) 'Temel' panelini aç (seçim değişince panel kapanır → her segmentte aç)
      const olcekBul = () => [...document.querySelectorAll("*")].find((e) => gorunur(e) && metin(e) === "Ölçek" && e.children.length === 0);
      if (!olcekBul()) {
        // setSelectedData sonrası sağ toolbar'ın React ile render olmasını bekle (hemen gelmeyebilir).
        let temelBtn = null;
        const b0 = Date.now() + 6000;
        while (Date.now() < b0 && !temelBtn) {
          temelBtn = [...document.querySelectorAll("p.tool-bar-title")].find((e) => metin(e) === "Temel");
          if (!temelBtn) await bekle(500);
        }
        if (!temelBtn) {
          const toolbarlar = [...document.querySelectorAll("p.tool-bar-title")].map((e) => metin(e)).join(",");
          return { ok: false, hata: "Temel butonu yok (toolbar: " + (toolbarlar || "boş") + ")" };
        }
        ates(temelBtn) || temelBtn.click();
        await bekle(1500);
        // paneli sonuna kaydır (Dönüştürme > Ölçek aşağıda)
        const scr = [...document.querySelectorAll("*")].find((e) => { try { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return /auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40 && r.x > 1100 && r.width > 200; } catch (err) { return false; } });
        if (scr) { scr.scrollTop = scr.scrollHeight; await bekle(800); }
      }
      const lbl = olcekBul();
      if (!lbl) {
        // Teşhis: panel açıldı mı, hangi başlıklar var, layout ölçülüyor mu (arka plan sekmesi şüphesi)?
        const domdaOlcek = [...document.querySelectorAll("*")].filter((e) => metin(e) === "Ölçek" && e.children.length === 0).length;
        const bodyW = Math.round(document.body.getBoundingClientRect().width);
        return { ok: false, hata: "Ölçek satırı bulunamadı (domdaOlcek:" + domdaOlcek + ", bodyGenislik:" + bodyW + ")" };
      }

      // 3) Ölçek satırının keyframe elması → KF@başlangıç (mevcut %100)
      let satir = lbl;
      for (let i = 0; i < 6 && satir.parentElement; i++) { satir = satir.parentElement; if (satir.querySelector('[class*="keyframe-control-widget-center"]')) break; }
      const elmas = satir.querySelector('[class*="keyframe-control-widget-center"]');
      if (!elmas) return { ok: false, hata: "Ölçek keyframe elması yok" };
      if (!ates(elmas)) elmas.click();
      await bekle(600);

      // 4) Playhead segment sonuna → slider'ı hedef yüzdeye çek → 2. KF otomatik
      try { tm._playerManager.seek(BigInt(segSon)); } catch (e) { tm._playerManager.seek(segSon); }
      await bekle(450);
      const sl = satir.querySelector('[class*="lv-slider"]');
      if (!sl) return { ok: false, hata: "Ölçek slider yok" };
      const sfk = Object.keys(sl).find((k) => k.startsWith("__reactFiber$"));
      let f = sl[sfk], props = null;
      for (let i = 0; i < 12 && f && !props; i++) { const p = f.memoizedProps; if (p && typeof p.onChange === "function" && ("max" in p || "value" in p)) props = p; f = f.return; }
      if (!props) return { ok: false, hata: "slider props bulunamadı" };
      props.onChange(hedefYuzde);
      if (typeof props.onAfterChange === "function") props.onAfterChange(hedefYuzde);
      await bekle(700);

      // 5) Doğrula: KFTypeScaleX'te 2 keyframe var mı
      try {
        const s2 = segAl();
        const kf = (s2.common_keyframes || []).find((c) => c.property_type === "KFTypeScaleX");
        const tamam = kf && kf.keyframe_list.length >= 2;
        return { ok: !!tamam, hata: tamam ? null : "keyframe'ler oluşmadı (KF sayısı: " + (kf ? kf.keyframe_list.length : 0) + ")" };
      } catch (e) { return { ok: true }; }
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e) };
    }
  })();
}
