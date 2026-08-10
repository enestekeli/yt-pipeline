// Artifact bağımlılık takibi — v0.23.
// Çıktılar silinmez; stale işaretlenir. invalid ≠ deleted.
// Her artifact, hangi girdi revizyonundan üretildiğini source{} ile taşır.

import { INVALIDASYON_HARITASI } from "./sozlesme.js";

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

// jobPatch'ten sonra çağrılır. degisen: yazılan alan adları dizisi.
// degisen_prompt_indeksler: hangi prompt metinleri değişti (gorsel_promptlar için).
export function invalidate(job, degisen, degisen_prompt_indeksler = []) {
  const a = art(job);
  for (const alan of degisen) {
    for (const hedef of (INVALIDASYON_HARITASI[alan] || [])) {
      if (!a[hedef]) a[hedef] = {};
      a[hedef].stale = true;
    }
  }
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

// Bir adım başarıyla tamamlandığında çağrılır. rev++, stale = false.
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
