// Olay günlüğü — sistemin baştan sona ne yaptığını izlemek için.
// Her kayıt: zaman, seviye, aşama, mesaj, süre. Son 400 kayıt storage'da tutulur.
//
// Liste worker belleğinde tutulur ve yalnız yazılır (bkz. lib/kayit-listesi.js): eskiden
// her satır 400 kaydı okuyup geri yazıyordu. Dashboard'ın "kaydı temizle"si sürüm
// anahtarıyla ayırt edilir, önbellek depoyu izler.

import { kayitListesi } from "./kayit-listesi.js";

const KEY = "loglar";
const LIMIT = 400;

const liste = kayitListesi(KEY, LIMIT);

function ekle(kayit) {
  return liste.ekle(kayit);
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
  return liste.oku();
}

export async function temizle() {
  await liste.temizle();
}

export const _sifirla = liste._sifirla;
