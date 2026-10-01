// Flow görsellerini IndexedDB'de Blob olarak saklar.
// 100-120 görsel/video için base64 (chrome.storage) şişmesini önler; binary + silinebilir.
//
// Generation sistemi (v0.24.4):
//   job.image_generation = null → ilk üretim, eski key formatı (legacy uyum)
//   job.image_generation = 1, 2... → gorselPromptlar regen'den sonra artan sayaç
// Key formatı: gen null → "gorsel:jobId:idx" (eski), gen 0+ → "gorsel:jobId:gen:idx" (yeni).
// Regen sadece sayacı artırır; eski blob'lar silinmez (kredi harcanmış asset = korunur).
// montajla() sadece aktif generation'ı okur → kısmi regen karışması önlenir.

const DB = "yt_gorseller";
const STORE = "gorseller";
// gen null → eski format (legacy); gen 0+ → yeni format.
const gorselId = (jobId, gen, idx) =>
  gen != null ? `gorsel:${jobId}:${gen}:${idx}` : `gorsel:${jobId}:${idx}`;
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

// Bir görseli yaz. gen: job.image_generation (null=legacy, 0+=yeni generation).
// Kararlı ID + put sayesinde aynı job/gen/index yeniden denenirse kopya eklenmez.
export async function ekle(jobId, gen, idx, blob) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const kayit = { id: gorselId(jobId, gen, idx), jobId, idx, tur: "gorsel", blob, mime: blob.type || "image/jpeg", boyut: blob.size };
      if (gen != null) kayit.gen = gen; // filtreleme için; null kayıtları eski formattır
      tx.objectStore(STORE).put(kayit);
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

// Kapak görselleri. Montaj karelerinden AYRI tutulur: jobGorselleri onları döndürmez, generation
// temizliği silmez. sira artan; aynı sıra tekrar yazılırsa (indirme yeniden denendi) kopya oluşmaz.
const kapakId = (jobId, sira) => `kapak:${jobId}:${sira}`;
export async function kapakEkle(jobId, sira, blob, meta = {}) {
  const db = await ac();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put({ id: kapakId(jobId, sira), jobId, idx: -2, sira, tur: "kapak", paket: meta.paket ?? null, uretim: meta.uretim ?? null, blob, mime: blob.type || "image/jpeg", boyut: blob.size });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// Ses kaydı var mı? Tek anahtar okur. Montaj adımı bunu öğrenmek için işin BÜTÜN
// görsel kayıtlarını (jobGorselleri) çekiyordu; 140 karelik işte her montaj turunda
// gereksiz bir tam tarama demekti.
export async function sesMevcutMu(jobId) {
  const db = await ac();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getKey(sesId(jobId));
      req.onsuccess = () => resolve(req.result != null);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}

export async function kapaklar(jobId) {
  const db = await ac();
  try {
    const liste = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).index("jobId").getAll(IDBKeyRange.only(jobId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    return liste.filter((k) => k.tur === "kapak").sort((a, b) => a.sira - b.sira);
  } finally { db.close(); }
}

// Bir job'ın görselleri — sadece aktif generation'a ait + ses her zaman dahil.
// gen null → legacy kayıtlar (gen alanı olmayan); gen 0+ → sadece r.gen === gen kayıtlar.
export async function jobGorselleri(jobId, gen) {
  const db = await ac();
  try {
    const liste = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).index("jobId").getAll(IDBKeyRange.only(jobId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const istenenGen = gen != null ? gen : null;
    const tekil = new Map();
    for (const kayit of liste) {
      if (kayit.tur === "ses") { tekil.set("ses", kayit); continue; }
      if (kayit.tur === "kapak") continue; // kapaklar montaj karesi değil (bkz. kapakEkle)
      // Gen filtresi: kayit.gen null ise eski format; gen alanı sayısal ise yeni format.
      const kayitGen = kayit.gen != null ? kayit.gen : null;
      if (kayitGen !== istenenGen) continue;
      const anahtar = `gorsel:${kayit.idx}`;
      tekil.set(anahtar, kayit);
    }
    return [...tekil.values()].sort((a, b) => a.idx - b.idx);
  } finally { db.close(); }
}

// Montajdan once medya setini sikilastir: aktif (haric olmayan) gorseller 0..N-1 araliginda
// eksiksiz olmali. Haric indekslerin blobu yoksa hata vermez — kullanim disi olduklari icin gerek yok.
export function montajMedyaSeti(kayitlar, beklenenAdet, kaynak = "montaj", haricIndeksler = []) {
  const gorseller = (kayitlar || []).filter((x) => x && x.tur !== "ses").sort((a, b) => a.idx - b.idx);
  const sesler = (kayitlar || []).filter((x) => x && x.tur === "ses");
  const beklenen = Number.isInteger(beklenenAdet) && beklenenAdet > 0
    ? beklenenAdet
    : (gorseller.length ? Math.max(...gorseller.map((x) => Number(x.idx))) + 1 : 0);

  if (!gorseller.length) throw new Error(kaynak + ": dizecek gorsel yok (IndexedDB bos)");
  if (!Number.isInteger(beklenen) || beklenen < 1) throw new Error(kaynak + ": beklenen gorsel sayisi gecersiz");

  // Haric listesi erken hesaplaniyor: eksik blob kontrolu haric indeksleri atlayacak.
  const haric = new Set((haricIndeksler || []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < beklenen));
  const indeksler = new Set(gorseller.map((x) => Number(x.idx)));
  const eksikler = [];
  for (let i = 0; i < beklenen; i++) {
    if (haric.has(i)) continue; // kullanim disi → blob olmasa da engel degil
    if (!indeksler.has(i)) eksikler.push(i + 1);
  }
  const fazlalar = gorseller.map((x) => Number(x.idx)).filter((i) => !Number.isInteger(i) || i < 0 || i >= beklenen);

  const kullanilacak = gorseller.filter((x) => !haric.has(Number(x.idx)));
  if (!kullanilacak.length) throw new Error(kaynak + ": tum gorseller kullanim disi birakilmis");
  if (eksikler.length || fazlalar.length) {
    const parcalar = ["aktif beklenen " + (beklenen - haric.size), "aktif bulunan " + kullanilacak.length];
    if (eksikler.length) parcalar.push("eksik: " + eksikler.slice(0, 8).join(", ") + (eksikler.length > 8 ? " +" + (eksikler.length - 8) : ""));
    if (fazlalar.length) parcalar.push("fazla/bozuk idx: " + fazlalar.slice(0, 8).join(", ") + (fazlalar.length > 8 ? " +" + (fazlalar.length - 8) : ""));
    throw new Error(kaynak + ": gorsel sirasi gecersiz (" + parcalar.join("; ") + ")");
  }

  return { gorseller: kullanilacak, sesler, haricAdet: haric.size };
}

// Tamamlanan regen'den sonra eski generation blob'larını temizle.
// media-step, yeni neslin SON karesi de depoya yazılınca çağırır: o andan sonra eski
// nesle dönen hiçbir yol yok (montaj yalnız aktif nesli okur, her geri sarma nesli
// artırır). Eskiden hiç çağrılmıyordu ve her "görselleri yeniden üret" ~140 MB'lik bir
// nesli sonsuza dek IndexedDB'de bırakıyordu.
// Ses ve kapak kayıtlarına dokunmaz. Dönen: { adet, bayt } — silinenlerin sayısı/boyutu.
// jobSil(jobId) zaten tüm generasyonları siler ("Biteni temizle").
export async function eskiGenerasyonlariSil(jobId, currentGen) {
  if (currentGen == null || currentGen <= 0) return { adet: 0, bayt: 0 };
  const db = await ac();
  let adet = 0, bayt = 0;
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const req = tx.objectStore(STORE).index("jobId").openCursor(IDBKeyRange.only(jobId));
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          const r = c.value;
          const rgen = r.gen == null ? 0 : Number(r.gen); // null = legacy ilk üretim = gen 0
          if (r && r.tur !== "ses" && r.tur !== "kapak" && rgen < currentGen) {
            c.delete();
            adet++;
            bayt += Number(r.boyut) || 0;
          }
          c.continue();
        }
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
  return { adet, bayt };
}

// Bir job'ın tüm kayıtlarını sil — tüm generasyonlar + ses ("Biteni temizle").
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

// Özet: aktif generation adet + toplam byte.
export async function sayac(jobId, gen) {
  const g = await jobGorselleri(jobId, gen);
  const gorseller = g.filter((x) => x.tur !== "ses");
  return { adet: gorseller.length, toplamByte: g.reduce((s, x) => s + (x.boyut || 0), 0) };
}

// Tek bir indeks için belirtilen generationdaki blob'un varlığını ve boyutunu kontrol eder.
// Blob içeriği yüklenmez; yalnızca metadata okunur (düşük maliyet).
// Döner: { mevcutmu: bool, boyut: number } — boyut 0 ise blob bozuk kabul edilir.
export async function gorselMevcutMu(jobId, gen, idx) {
  const id = gorselId(jobId, gen, idx);
  const db = await ac();
  try {
    const kayit = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (!kayit) return { mevcutmu: false, boyut: 0 };
    return { mevcutmu: true, boyut: kayit.boyut || 0 };
  } finally { db.close(); }
}
