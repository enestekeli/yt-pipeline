// Flow görsellerini IndexedDB'de Blob olarak saklar.
// 100-120 görsel/video için base64 (chrome.storage) şişmesini önler; binary + silinebilir.

const DB = "yt_gorseller";
const STORE = "gorseller";
const gorselId = (jobId, idx) => `gorsel:${jobId}:${idx}`;
const sesId = (jobId) => `ses:${jobId}`;

function ac() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        s.createIndex("jobId", "jobId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Bir görseli yaz (Blob doğrudan saklanır — base64 yok). Kararlı ID + put sayesinde aynı
// job/index yeniden denenirse kopya eklenmez, mevcut kayıt güvenle güncellenir.
export async function ekle(jobId, idx, blob) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id: gorselId(jobId, idx), jobId, idx, tur: "gorsel", blob, mime: blob.type || "image/jpeg", boyut: blob.size });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Seslendirme (mp3) blob'unu sakla (idx:-1, tur:"ses"). Aynı job için tek ses kaydı tutulur.
export async function sesEkle(jobId, blob) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id: sesId(jobId), jobId, idx: -1, tur: "ses", blob, mime: blob.type || "audio/mpeg", boyut: blob.size });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Bir job'ın tüm görselleri, idx sırasıyla.
export async function jobGorselleri(jobId) {
  const db = await ac();
  try {
    const liste = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).index("jobId").getAll(IDBKeyRange.only(jobId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    // v1'den kalmış autoIncrement kayıtları bulunabilir. Mantıksal medya anahtarına göre son
    // kaydı seçerek eski kopyaların montaja birden fazla girmesini de engelle.
    const tekil = new Map();
    for (const kayit of liste) {
      const anahtar = kayit.tur === "ses" ? "ses" : `gorsel:${kayit.idx}`;
      tekil.set(anahtar, kayit);
    }
    return [...tekil.values()].sort((a, b) => a.idx - b.idx);
  } finally { db.close(); }
}

// Montajdan once medya setini sikilastir: gorseller 0..N-1 araliginda, eksiksiz ve sirali olmali.
// IndexedDB'de eski/bozuk kalinti varsa render yanlis siraya kaymasin; hata verip operatoru durdursun.
export function montajMedyaSeti(kayitlar, beklenenAdet, kaynak = "montaj", haricIndeksler = []) {
  const gorseller = (kayitlar || []).filter((x) => x && x.tur !== "ses").sort((a, b) => a.idx - b.idx);
  const sesler = (kayitlar || []).filter((x) => x && x.tur === "ses");
  const beklenen = Number.isInteger(beklenenAdet) && beklenenAdet > 0
    ? beklenenAdet
    : (gorseller.length ? Math.max(...gorseller.map((x) => Number(x.idx))) + 1 : 0);

  if (!gorseller.length) throw new Error(kaynak + ": dizecek gorsel yok (IndexedDB bos)");
  if (!Number.isInteger(beklenen) || beklenen < 1) throw new Error(kaynak + ": beklenen gorsel sayisi gecersiz");

  const indeksler = new Set(gorseller.map((x) => Number(x.idx)));
  const eksikler = [];
  for (let i = 0; i < beklenen; i++) if (!indeksler.has(i)) eksikler.push(i + 1);
  const fazlalar = gorseller.map((x) => Number(x.idx)).filter((i) => !Number.isInteger(i) || i < 0 || i >= beklenen);

  if (gorseller.length !== beklenen || eksikler.length || fazlalar.length) {
    const parcalar = ["beklenen " + beklenen, "bulunan " + gorseller.length];
    if (eksikler.length) parcalar.push("eksik: " + eksikler.slice(0, 8).join(", ") + (eksikler.length > 8 ? " +" + (eksikler.length - 8) : ""));
    if (fazlalar.length) parcalar.push("fazla/bozuk idx: " + fazlalar.slice(0, 8).join(", ") + (fazlalar.length > 8 ? " +" + (fazlalar.length - 8) : ""));
    throw new Error(kaynak + ": gorsel sirasi gecersiz (" + parcalar.join("; ") + ")");
  }

  const haric = new Set((haricIndeksler || []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < beklenen));
  const kullanilacak = gorseller.filter((x) => !haric.has(Number(x.idx)));
  if (!kullanilacak.length) throw new Error(kaynak + ": tum gorseller kullanim disi birakilmis");

  return { gorseller: kullanilacak, sesler, haricAdet: haric.size };
}

// Bir job'ın YALNIZCA görsel blob'larını sil (ses blob'u korunur).
// gorselPromptlar yeniden üretiminde eski IndexedDB kareleri temizlenir; yeni
// üretim bittikten sonra montajMedyaSeti "fazla idx" hatası vermez.
export async function gorsellerSil(jobId) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const req = tx.objectStore(STORE).index("jobId").openCursor(IDBKeyRange.only(jobId));
      req.onsuccess = () => {
        const c = req.result;
        if (c) { if (c.value && c.value.tur !== "ses") c.delete(); c.continue(); }
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Bir job'ın görsellerini sil (montaj bitince temizlik → şişmeyi önler).
export async function jobSil(jobId) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const req = tx.objectStore(STORE).index("jobId").openCursor(IDBKeyRange.only(jobId));
      req.onsuccess = () => { const c = req.result; if (c) { c.delete(); c.continue(); } };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Özet: adet + toplam byte.
export async function sayac(jobId) {
  const g = await jobGorselleri(jobId);
  return { adet: g.length, toplamByte: g.reduce((s, x) => s + (x.boyut || 0), 0) };
}
