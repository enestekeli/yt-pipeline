// Olay günlüğü — sistemin baştan sona ne yaptığını izlemek için.
// Her kayıt: zaman, seviye, aşama, mesaj, süre. Son 400 kayıt storage'da tutulur.

const KEY = "loglar";
const LIMIT = 400;

// Aynı anda birden fazla yazma çakışmasın (storage read-modify-write yarışı)
let kuyruk = Promise.resolve();

function ekle(kayit) {
  kuyruk = kuyruk.then(async () => {
    const loglar = (await chrome.storage.local.get(KEY))[KEY] || [];
    loglar.push(kayit);
    await chrome.storage.local.set({ [KEY]: loglar.slice(-LIMIT) });
  }).catch(() => {});
  return kuyruk;
}

// Geriye dönük: log.yaz(tur, jobId, mesaj)
export async function yaz(tur, jobId, mesaj) {
  return ekle({ zaman: Date.now(), seviye: "bilgi", asama: tur, jobId, mesaj: String(mesaj) });
}

// Yapılandırılmış olay: seviye = bilgi | basari | uyari | hata
export async function olay(seviye, asama, mesaj, ek = {}) {
  return ekle({ zaman: Date.now(), seviye, asama, mesaj: String(mesaj), ...ek });
}

export const bilgi = (asama, mesaj, ek) => olay("bilgi", asama, mesaj, ek);
export const basari = (asama, mesaj, ek) => olay("basari", asama, mesaj, ek);
export const uyari = (asama, mesaj, ek) => olay("uyari", asama, mesaj, ek);
export const hata = (asama, mesaj, ek) => olay("hata", asama, mesaj, ek);

// Süre ölçen adım sarmalayıcı: başlangıcı ve bitişi (süresiyle) otomatik loglar.
export async function adim(asama, mesaj, fn) {
  const t0 = Date.now();
  await bilgi(asama, mesaj);
  try {
    const sonuc = await fn();
    await basari(asama, mesaj + " tamam", { sure: Date.now() - t0 });
    return sonuc;
  } catch (e) {
    await hata(asama, mesaj + " hata: " + String((e && e.message) || e), { sure: Date.now() - t0 });
    throw e;
  }
}

export async function oku() {
  return (await chrome.storage.local.get(KEY))[KEY] || [];
}

export async function temizle() {
  await chrome.storage.local.set({ [KEY]: [] });
}
