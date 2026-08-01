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
