// Job modeli ve chrome.storage erişimi. Hafızada durum tutulmaz (bkz. MIMARI.md 4.3).
// Tüm job yazımları tek kuyruktan geçer. Okunan job'a görünmez bir taban kopyası eklenir;
// kaydet() yalnızca çağıranın gerçekten değiştirdiği alanları en güncel kayda uygular. Böylece
// uzun süren background adımı ile popup/Telegram güncellemesi birbirinin alanlarını ezmez.

const JOBS_KEY = "jobs";
const BITMIS = ["TAMAM", "IPTAL", "HATA"];

// --- Şema sürümü ---
// Job modeli zamanla alan kazandı (flow_bekleyen, flow_x2, ses_task_id, gemini_karar,
// montaj_revizyon, op...). Sürüm izi olmadan eski kayıtlar yeni kodda beklenmedik davranıyordu.
// gocler[] sıralı çalışır: bir job'un sürümü neyse ondan sonraki tüm göçler uygulanır.
export const SEMA_SURUMU = 2;

const gocler = [
  // 0 → 1: ilk sürümleme. Sonradan eklenen alanların varlığını garanti et.
  (job) => {
    if (!Array.isArray(job.gorsel_promptlar)) job.gorsel_promptlar = [];
    if (!Array.isArray(job.video_urller)) job.video_urller = [];
    if (typeof job.deneme !== "number") job.deneme = 0;
    return job;
  },
  // 1 → 2: yarıda kalan işlem izi (op) kavramı eklendi. Eski kayıtlarda iz olamaz;
  // eski bir "belirsiz" bayrağı varsa temizle ki iş boşuna durdurulmuş görünmesin.
  (job) => {
    delete job.op;
    if (job.op_belirsiz === undefined) job.op_belirsiz = false;
    return job;
  }
];

// Kayıttaki sürümden SEMA_SURUMU'ne kadar eksik göçleri uygular. Değişiklik olduysa true döner.
function gocUygula(job) {
  const mevcut = Number(job.schemaVersion) || 0;
  if (mevcut >= SEMA_SURUMU) return false;
  for (let s = mevcut; s < SEMA_SURUMU; s++) {
    try { gocler[s](job); } catch (e) { /* tek göç patlarsa iş kaybolmasın */ }
  }
  job.schemaVersion = SEMA_SURUMU;
  return true;
}
const TABAN = Symbol("stateTaban");
let yazmaKuyrugu = Promise.resolve();

const kopyala = (deger) => {
  if (deger === undefined) return undefined;
  if (typeof structuredClone === "function") return structuredClone(deger);
  return JSON.parse(JSON.stringify(deger));
};

const esit = (a, b) => {
  if (Object.is(a, b)) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
};

function isaretle(job, taban = job) {
  if (!job) return job;
  Object.defineProperty(job, TABAN, {
    value: kopyala(taban), writable: true, configurable: true, enumerable: false
  });
  return job;
}

async function hamJoblar() {
  return (await chrome.storage.local.get(JOBS_KEY))[JOBS_KEY] || [];
}

// Okuma yolunda göç: her job en güncel şemaya çekilir. Değişen olduysa geri yazılır ki
// göç bir kez yapılsın. Yazma kuyruğunun İÇİNDEN çağrılmaz (kilit yeniden girişli değil).
async function gocluJoblar() {
  const jobs = await hamJoblar();
  let degisti = false;
  for (const j of jobs) if (gocUygula(j)) degisti = true;
  if (degisti) {
    try { await chrome.storage.local.set({ [JOBS_KEY]: jobs }); } catch (e) {}
  }
  return jobs;
}

function kilitli(fn) {
  const sonuc = yazmaKuyrugu.then(fn, fn);
  yazmaKuyrugu = sonuc.catch(() => {});
  return sonuc;
}

export async function tumJoblar() {
  return (await gocluJoblar()).map((j) => isaretle(j));
}

export async function jobEkle(konu) {
  const simdi = new Date().toISOString();
  const job = {
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    konu,
    schemaVersion: SEMA_SURUMU,
    durum: "SIRADA",
    deneme: 0,
    senaryo: null,
    gemini_notu: null,
    gorsel_promptlar: [],
    video_urller: [],
    final_video: null,
    hata: null,
    onayIstendi: false,
    olusturuldu: simdi,
    guncellendi: simdi
  };
  await kilitli(async () => {
    const jobs = await hamJoblar();
    jobs.push(kopyala(job));
    await chrome.storage.local.set({ [JOBS_KEY]: jobs });
  });
  return isaretle(job);
}

// Operatör girdisi bekleyen ve o girdiyi HENÜZ ALMAMIŞ iş "atıl" sayılır: tik ne yaparsa yapsın
// ilerlemez. Girdi geldiyse (seçim/onay) iş yeniden işlenebilir hale gelir ve atlanmamalıdır.
function atilBekliyor(job) {
  switch (job.durum) {
    case "ONAY_BEKLIYOR_KONU": return !job.secilen_konu;
    case "ONAY_BEKLIYOR_BASLIK": return !job.secilen_baslik;
    case "GEMINI_ONAY_BEKLIYOR":
    case "ONAY_BEKLIYOR_PROMPT":
    case "ONAY_BEKLIYOR_GORSEL":
    case "ONAY_BEKLIYOR_VIDEO": return !job.elleOnay;
    default: return false;
  }
}

// Sırada işlenecek job. Önce gerçekten ilerleyebilecek ilk iş seçilir; böylece onay bekleyen
// bir iş arkasındaki tüm kuyruğu kilitlemez. Hiçbiri ilerleyemiyorsa (hepsi operatör bekliyor)
// bitmemiş ilk iş döner — dashboard'ın "aktif iş" görünümü boşalmasın.
export async function aktifJob() {
  const acik = (await tumJoblar()).filter((j) => !BITMIS.includes(j.durum));
  if (!acik.length) return null;
  return acik.find((j) => !atilBekliyor(j)) || acik[0];
}

export async function bul(id) {
  return (await tumJoblar()).find((j) => j.id === id) || null;
}

export async function kaydet(job) {
  if (!job || !job.id) throw new Error("state: kaydedilecek job/id yok");
  return kilitli(async () => {
    const jobs = await hamJoblar();
    const i = jobs.findIndex((j) => j.id === job.id);
    const gelen = kopyala(job);
    const taban = job[TABAN];
    let sonuc;

    if (i === -1) {
      // İş tik çalışırken silinmiş olabilir. kaydet() silinmiş işi yeniden diriltmez;
      // yeni kayıt oluşturmanın tek yolu jobEkle()'dir.
      return null;
    } else if (!taban) {
      // Eski/haricî çağıranlar için geriye uyumluluk: taban yoksa gönderilen kayıt tam kayıttır.
      sonuc = gelen;
      jobs[i] = sonuc;
    } else {
      // En güncel kayıt üstüne yalnızca tabandan farklı alanları uygula; tabanda olup gelen job'dan
      // silinen alanları da kaldır. Aynı alan iki tarafta değişirse son kilitli yazan kazanır.
      sonuc = kopyala(jobs[i]);
      const anahtarlar = new Set([...Object.keys(taban), ...Object.keys(gelen)]);
      for (const anahtar of anahtarlar) {
        const once = taban[anahtar];
        const simdi = gelen[anahtar];
        if (esit(once, simdi)) continue;
        if (Object.prototype.hasOwnProperty.call(gelen, anahtar)) sonuc[anahtar] = kopyala(simdi);
        else delete sonuc[anahtar];
      }
      jobs[i] = sonuc;
    }

    await chrome.storage.local.set({ [JOBS_KEY]: jobs });
    // Aynı nesne sonraki kaydetmede yeni tabanı kullansın ve eşzamanlı gelen alanları da görsün.
    for (const k of Object.keys(job)) delete job[k];
    Object.assign(job, kopyala(sonuc));
    isaretle(job, sonuc);
    return job;
  });
}

export async function sil(id) {
  return kilitli(async () => {
    const jobs = await hamJoblar();
    const silinen = jobs.find((j) => j.id === id) || null;
    if (silinen) await chrome.storage.local.set({ [JOBS_KEY]: jobs.filter((j) => j.id !== id) });
    return silinen ? isaretle(silinen) : null;
  });
}

export async function bitmisleriSil(durumlar = BITMIS) {
  return kilitli(async () => {
    const jobs = await hamJoblar();
    const silinen = jobs.filter((j) => durumlar.includes(j.durum));
    if (silinen.length) {
      await chrome.storage.local.set({ [JOBS_KEY]: jobs.filter((j) => !durumlar.includes(j.durum)) });
    }
    return silinen.map((j) => isaretle(j));
  });
}

export async function ayarlar() {
  return (await chrome.storage.local.get("ayarlar")).ayarlar || {};
}

// Şimdiye dek Claude'un ÖNERDİĞİ tüm video fikirleri (seçilmemişler dahil). Her yeni öneride bunlar
// yasaklanır → aynı fikirler tekrar gelmez. Joblar arası kalıcı; son 400 tutulur.
const ONERI_KEY = "onerilmisKonular";
export async function onerilmisKonular() {
  return (await chrome.storage.local.get(ONERI_KEY))[ONERI_KEY] || [];
}
export async function onerileriEkle(basliklar) {
  const mevcut = await onerilmisKonular();
  const yeni = mevcut.slice();
  for (const b of (basliklar || [])) {
    const t = String(b || "").trim();
    if (t && !yeni.some((x) => x.toLowerCase() === t.toLowerCase())) yeni.push(t);
  }
  const kirpik = yeni.slice(-400);
  await chrome.storage.local.set({ [ONERI_KEY]: kirpik });
  return kirpik;
}
