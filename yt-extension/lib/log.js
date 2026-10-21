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

// Gizli değerler (API anahtarları) hiçbir kayda yazılmaz: lib/anahtarlar.js değerleri buraya
// bildirir, her kayıt eklenmeden önce maskelenir. Hata metinleri dışarıdan gelir (sağlayıcı
// cevabı anahtarı geri yansıtabilir), bu yüzden kaynakta değil burada süzülür.
let gizliler = [];
export function gizliKaydet(degerler) {
  gizliler = [...new Set((degerler || []).filter((v) => typeof v === "string" && v.length >= 8))];
}
export function maskele(metin) {
  let m = String(metin);
  for (const g of gizliler) if (m.includes(g)) m = m.split(g).join("***");
  return m;
}

function ekle(kayit) {
  if (gizliler.length) {
    for (const [k, v] of Object.entries(kayit)) if (typeof v === "string") kayit[k] = maskele(v);
  }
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
