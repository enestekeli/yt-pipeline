// Job modeli ve chrome.storage erişimi. Hafızada durum tutulmaz (bkz. MIMARI.md 4.3).

const JOBS_KEY = "jobs";
const BITMIS = ["TAMAM", "IPTAL", "HATA"];

export async function tumJoblar() {
  return (await chrome.storage.local.get(JOBS_KEY))[JOBS_KEY] || [];
}

export async function jobEkle(konu) {
  const simdi = new Date().toISOString();
  const job = {
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    konu,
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
  const jobs = await tumJoblar();
  jobs.push(job);
  await chrome.storage.local.set({ [JOBS_KEY]: jobs });
  return job;
}

// Aynı anda tek job işlenir (v1): bitmemiş ilk job aktiftir.
export async function aktifJob() {
  return (await tumJoblar()).find((j) => !BITMIS.includes(j.durum)) || null;
}

export async function bul(id) {
  return (await tumJoblar()).find((j) => j.id === id) || null;
}

export async function kaydet(job) {
  const jobs = await tumJoblar();
  const i = jobs.findIndex((j) => j.id === job.id);
  if (i === -1) jobs.push(job);
  else jobs[i] = job;
  await chrome.storage.local.set({ [JOBS_KEY]: jobs });
}

export async function ayarlar() {
  return (await chrome.storage.local.get("ayarlar")).ayarlar || {};
}
