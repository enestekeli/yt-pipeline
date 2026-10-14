// Artifact bağımlılık takibi — v0.23.
// Çıktılar silinmez; stale işaretlenir. invalid ≠ deleted.
// Her artifact, hangi girdi revizyonundan üretildiğini source{} ile taşır.

import { INVALIDASYON_DAG } from "./sozlesme.js";
import * as gorseldb from "./gorseldb.js";

// Basit senkron hash — değişim tespiti için (güvenlik değil).
export function hash(deger) {
  const s = deger == null ? "" : typeof deger === "string" ? deger : JSON.stringify(deger);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
}

function art(job) {
  if (!job.artifacts || typeof job.artifacts !== "object" || Array.isArray(job.artifacts))
    job.artifacts = {};
  return job.artifacts;
}

// BFS traversal: degisen (alan/artifact adları) → tüm torunlar stale.
// degisen_prompt_indeksler: yalnızca belirli prompt index'leri değiştiyse (images index-level).
export function invalidate(job, degisen, degisen_prompt_indeksler = []) {
  const a = art(job);

  // BFS: INVALIDASYON_DAG'daki doğrudan kenarları izleyerek tüm torunları bul.
  const toStale = new Set();
  const kuyruk = [...degisen];
  while (kuyruk.length) {
    const kaynak = kuyruk.shift();
    for (const hedef of (INVALIDASYON_DAG[kaynak] || [])) {
      if (!toStale.has(hedef)) {
        toStale.add(hedef);
        kuyruk.push(hedef); // torunların torunlarına devam
      }
    }
  }

  for (const hedef of toStale) {
    if (hedef === "images") {
      // gorselPromptlar stale oldu → üretilmiş TÜM kareler stale.
      // (Henüz üretilmemiş index'lerin kaydı yok — onlar zaten olmayan bir şey.)
      if (a.images) {
        for (const k of Object.keys(a.images)) {
          if (a.images[k]) a.images[k].stale = true;
        }
      }
    } else {
      if (!a[hedef]) a[hedef] = {};
      a[hedef].stale = true;
    }
  }

  // Index-level: yalnızca belirli prompt metinleri değiştiyse o kareler stale olur.
  // "gorselPromptlar" alanı BFS'e SOKULMAZ — aksi halde ayrı prompt düzenlemesi de
  // tüm kareleri stale yapardı. Bu yol sadece index bazlı hedefler.
  if (degisen_prompt_indeksler.length) {
    if (!a.images) a.images = {};
    for (const i of degisen_prompt_indeksler) {
      const k = String(i);
      if (!a.images[k]) a.images[k] = {};
      a.images[k].stale = true;
    }
    if (!a.mp4) a.mp4 = {};
    a.mp4.stale = true;
  }
}

export function staleEt(job, ad) {
  const a = art(job);
  if (ad === "images") {
    if (a.images) {
      for (const k of Object.keys(a.images)) {
        if (a.images[k]) a.images[k].stale = true;
      }
    }
    return;
  }
  if (!a[ad]) a[ad] = {};
  a[ad].stale = true;
}

// Senaryo yazıldığında çağrılır — rev+hash izlenir.
export function senaryoRevGuncelle(job) {
  const a = art(job);
  const h = hash(job.senaryo);
  if (!a.senaryo) a.senaryo = { rev: 0, hash: "" };
  if (a.senaryo.hash !== h) {
    a.senaryo.rev = (a.senaryo.rev || 0) + 1;
    a.senaryo.hash = h;
  }
}

// Manuel düzenleme izleme: değer hash'i değişmişse rev artar.
// "Kaydet" butonuna aynı metinle basılırsa rev artmaz → false invalidation önlenir.
// Geri dönüş değeri: gerçekten değişti mi (boolean).
export function duzenlendi(job, ad, deger) {
  const a = art(job);
  const h = hash(deger);
  if (!a[ad]) a[ad] = { rev: 0, hash: "" };
  if (a[ad].hash !== h) {
    a[ad].rev = (a[ad].rev || 0) + 1;
    a[ad].hash = h;
    return true;
  }
  return false;
}

// Bir adım başarıyla tamamlandığında çağrılır. rev++, stale = false.
// stale YALNIZCA buradan temizlenir — yenileme başladığında değil, bittiğinde.
export function uretildi(job, ad, source = {}) {
  const a = art(job);
  const onceki = a[ad] || {};
  a[ad] = { rev: (onceki.rev || 0) + 1, stale: false, source, uretildiAt: Date.now() };
}

// FLOW_URETIM'de her görsel tamamlandığında (index-level).
export function gorselUretildi(job, indeks, promptHash) {
  const a = art(job);
  if (!a.images) a.images = {};
  a.images[String(indeks)] = { stale: false, source: { promptHash }, uretildiAt: Date.now() };
}

// Prompt metni değişti ama operatör mevcut kareyi KABUL ETTİ: kare o promptun ürünü sayılır
// (stale kalkar, promptHash yenilenir). Kayıt yoksa (kare hiç üretilmemiş) dokunulmaz.
export function gorselKabulEt(job, indeks, promptHash) {
  const a = art(job);
  const kayit = a.images && a.images[String(indeks)];
  if (!kayit) return false;
  a.images[String(indeks)] = { ...kayit, stale: false, source: { ...(kayit.source || {}), promptHash }, kabulAt: Date.now() };
  return true;
}

// Stale artifact listesi. Dashboard banner için.
export function staleDurumu(job) {
  const a = job.artifacts;
  if (!a) return [];
  const sonuc = [];
  for (const [ad, val] of Object.entries(a)) {
    if (ad === "images") {
      const idx = Object.entries(val || {})
        .filter(([, v]) => v && v.stale).map(([k]) => Number(k)).sort((x, y) => x - y);
      if (idx.length) sonuc.push({ ad: "images", indeksler: idx });
    } else if (val && val.stale) {
      sonuc.push({ ad });
    }
  }
  return sonuc;
}

// FFmpeg montajından önce freshness guard: kısmi regen sessiz hata verir.
// Senaryo: 90→80 prompt, yeni 0-39 üretildi, 40-89 eski blob kaldı → yanlış MP4.
// Her aktif (haric olmayan) indeksin güncel artifact'ı olmak zorunda.
// Legacy job (artifacts.images yok): artifact takibi başlamadan üretilmiş → pass-through.
export function renderGirdileriGuncelMi(job) {
  const a = job.artifacts;
  const promptlar = job.gorsel_promptlar || [];
  const haric = new Set((job.gorsel_haric || []).map(Number));
  if (!promptlar.length) return { guncel: false, neden: "görsel prompt listesi boş" };
  if (!a || !a.images) return { guncel: true }; // legacy — kayıt yok, pass-through
  for (let i = 0; i < promptlar.length; i++) {
    if (haric.has(i)) continue;
    const kayit = a.images[String(i)];
    if (!kayit) return { guncel: false, neden: `images[${i}] üretilmemiş` };
    if (kayit.stale) return { guncel: false, neden: `images[${i}] stale — yeniden üretim gerekli` };
    // promptHash zorunlu: artifact sistemi başlamışsa hash kaydedilmiş olmalı.
    // Legacy job zaten !a.images ile yukarıda pass-through yapıyor.
    if (!kayit.source || !kayit.source.promptHash)
      return { guncel: false, neden: `images[${i}] prompt hash eksik` };
    if (kayit.source.promptHash !== hash(promptlar[i]))
      return { guncel: false, neden: `images[${i}] farklı bir promptla üretilmiş` };
  }
  return { guncel: true };
}

// Artifact metadata drift kurtarma — Flow kredisi HARCANMAZ, görsel yeniden üretilmez.
// Her aktif indeks için IndexedDB'deki mevcut-generation blob'u kontrol eder:
//   - Blob mevcutsa ve boyutu > 0: metadata stale:false + güncel promptHash ile onarılır.
//   - Blob eksikse veya boyutu 0: fresh işaretlenmez; eksikIndeksler listesine eklenir.
// gorsel_haric olanlar atlanır (render'a girmeyecekler için onarım gereksiz).
// Döner: { onarilanlar: number[], eksikler: number[] }
export async function reconcileGorseller(job) {
  const promptlar = job.gorsel_promptlar || [];
  const haric = new Set((job.gorsel_haric || []).map(Number));
  const gen = job.image_generation != null ? job.image_generation : null;
  const a = art(job);
  if (!a.images) a.images = {};

  const onarilanlar = [];
  const eksikler = [];

  for (let i = 0; i < promptlar.length; i++) {
    if (haric.has(i)) continue;
    const { mevcutmu, boyut } = await gorseldb.gorselMevcutMu(job.id, gen, i);
    if (mevcutmu && boyut > 0) {
      // Blob gerçekten mevcut ve dolu — sadece metadata'yı onar.
      const mevcutKayit = a.images[String(i)] || {};
      a.images[String(i)] = {
        stale: false,
        source: { promptHash: hash(promptlar[i]) },
        uretildiAt: mevcutKayit.uretildiAt || Date.now(),
        // Onarıldığını izlemek için iz bırak (hata ayıklamada işe yarar).
        reconciledAt: Date.now(),
      };
      onarilanlar.push(i);
    } else {
      // Blob yok veya bozuk — asla fresh ilan etme.
      eksikler.push(i);
    }
  }

  return { onarilanlar, eksikler };
}

export function herhangiBiriStale(job) {
  const a = job.artifacts;
  if (!a) return false;
  for (const [ad, val] of Object.entries(a)) {
    if (ad === "images") {
      if (Object.values(val || {}).some((v) => v && v.stale)) return true;
    } else if (val && val.stale) return true;
  }
  return false;
}
