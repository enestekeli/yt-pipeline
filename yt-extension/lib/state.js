// Job modeli ve chrome.storage erişimi. Hafızada durum tutulmaz (bkz. MIMARI.md 4.3).
// Tüm job yazımları tek kuyruktan geçer. Okunan job'a görünmez bir taban kopyası eklenir;
// kaydet() yalnızca çağıranın gerçekten değiştirdiği alanları en güncel kayda uygular. Böylece
// uzun süren background adımı ile dashboard/background güncellemesi birbirinin alanlarını ezmez.

import { BITMIS_DURUMLARI, atilBekliyor } from "./sozlesme.js";
import { birlestir, kanalUygula } from "./ayarlar.js";

// Depo İKİ anahtarda (2026-10-23): "jobs" açık işler, "jobs_bitmis" TAMAM/IPTAL işler. Eskiden
// hepsi tek dizideydi; 21 bitmiş işle dizi 15 MB'a çıktı ve her kaydet/okuma bu 15 MB'ı taşıyordu
// (Flow grupları arasında 15-30 sn boşluk; LevelDB dakikada bir 6-7 MB tablo yazıyordu). Akışın
// sıcak yolu (tik, kaydet, bul) artık yalnız açık işlere dokunur; bitmiş işler geçmiş isteyen
// yerlerde (tumJoblar) okunur. HATA açık sayılır: yeniden denenir.
const JOBS_KEY = "jobs";
const ARSIV_KEY = "jobs_bitmis";
const ARSIV_DURUMLARI = ["TAMAM", "IPTAL"];
const arsivlik = (j) => !!j && ARSIV_DURUMLARI.includes(j.durum);
// Tek dizideki sıra (ekleme = oluşturma sırası) birleşik listede korunur.
const sirala = (liste) => liste.slice().sort((a, b) => String(a.olusturuldu || "").localeCompare(String(b.olusturuldu || "")));
const BITMIS = BITMIS_DURUMLARI;

// --- Şema sürümü ---
// Job modeli zamanla alan kazandı (flow_bekleyen, flow_x2, ses_task_id, gemini_karar,
// montaj_revizyon, op...). Sürüm izi olmadan eski kayıtlar yeni kodda beklenmedik davranıyordu.
// gocler[] sıralı çalışır: bir job'un sürümü neyse ondan sonraki tüm göçler uygulanır.
export const SEMA_SURUMU = 7;

const gocler = [
  // 0 → 1: ilk sürümleme. Sonradan eklenen alanların varlığını garanti et.
  (job) => {
    if (!Array.isArray(job.gorsel_promptlar)) job.gorsel_promptlar = [];
    if (!Array.isArray(job.video_urller)) job.video_urller = [];
    if (typeof job.deneme !== "number") job.deneme = 0;
    return job;
  },
  // 1 → 2: yarıda kalan işlem izi (op) alanı sürümlemeden ÖNCE (v0.21.2) eklenmişti.
  // Bu yüzden sürümsüz bir kayıtta geçerli bir `op` BULUNABİLİR — v0.21.2 ücretli bir istek
  // başlatıp worker ölmüşse iz oradadır. Silmek, `op` sisteminin önlemek için var olduğu
  // çift kredi harcamasına kapı açar. Geçerli iz KORUNUR; yalnızca bozuk yapı atılır.
  (job) => {
    if (job.op && (typeof job.op !== "object" || !job.op.adim)) delete job.op;
    if (job.op_belirsiz === undefined) job.op_belirsiz = false;
    return job;
  },
  // 2 → 3: CapCut montaj yolu emekliye ayrıldı (adaptör private frontend nesnelerine bağlıydı,
  // her CapCut güncellemesi bozuyordu). Yolda kalmış işler artık var olmayan bir duruma
  // bakıyor olurdu: durum makinesi onları hiç ilerletmez, tik boşuna dönerdi. Görsel ve ses
  // IndexedDB'de durduğu için FFmpeg montajına aktarmak KREDİ HARCAMAZ.
  (job) => {
    if (job.durum === "CAPCUT_MONTAJ" || job.durum === "CAPCUT_EXPORT") job.durum = "FFMPEG_MONTAJ";
    if (job.hata_durum === "CAPCUT_MONTAJ" || job.hata_durum === "CAPCUT_EXPORT") job.hata_durum = "FFMPEG_MONTAJ";
    delete job.export_bas; // yalnızca CapCut export penceresi içindi
    return job;
  },
  // 3 → 4: senaryo düzeltmesi mesaj handler'ından durum makinesine taşındı
  // (SENARYO_DUZELTILIYOR). `duzeltiliyor` bayrağı artık okunmuyor; worker ölümünde takılı
  // kalan izler temizlenir ki eski kayıtlarda anlamsız alan kalmasın.
  (job) => {
    if (job.duzeltiliyor === true) job.durum = "SENARYO_DUZELTILIYOR";
    delete job.duzeltiliyor;
    delete job.duzeltiliyor_ts;
    return job;
  },
  // 4 → 5: artifact bağımlılık takibi (v0.23). Yeni kayıtlarda artifacts:{} başlangıçta
  // sağlanıyor; eskiler için boş obje eklenir — artifact.js bunu lazy olarak doldurur.
  (job) => {
    if (!job.artifacts || typeof job.artifacts !== "object" || Array.isArray(job.artifacts))
      job.artifacts = {};
    return job;
  },
  // 5 → 6: medya stratejisi (v0.36). Varsayılan full_flow — mevcut tüm işler fallback olmadan
  // gerçek bir schema değerine taşınır. Adapter hazır olduğunda default flow_foto yapılabilir.
  (job) => {
    if (!job.medya_stratejisi || typeof job.medya_stratejisi !== "object")
      job.medya_stratejisi = { mod: "full_flow" };
    if (!Array.isArray(job.medya_plan))
      job.medya_plan = [];
    return job;
  },
  // 6 → 7: job → kanal bağı. Eski işler hangi kanalda başladığını bilmiyor; bunu sonradan
  // güvenilir biçimde tahmin etmek mümkün değil. Bu yüzden null bırakılır. Yeni işler jobEkle()
  // içinde aktif kanal ve kanal snapshot'ı ile pinlenir.
  (job) => {
    if (!("channelId" in job)) job.channelId = null;
    if (!("channelRevision" in job)) job.channelRevision = null;
    if (!("channelConfigHash" in job)) job.channelConfigHash = null;
    if (!("channelSnapshot" in job)) job.channelSnapshot = null;
    return job;
  }
];

// Kayıttaki sürümden SEMA_SURUMU'ne kadar eksik göçleri uygular. Değişiklik olduysa true döner.
// Bir adım patlarsa HATA YUKARI FIRLAR ve job o sürümde kalır: yarım göç edilmiş bir kaydı
// "en güncel" diye işaretlemek, o göçün bir daha hiç çalışmaması demekti.
function gocUygula(job) {
  const mevcut = Number(job.schemaVersion) || 0;
  if (mevcut >= SEMA_SURUMU) return false;
  for (let s = mevcut; s < SEMA_SURUMU; s++) {
    gocler[s](job);
    job.schemaVersion = s + 1;
  }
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

const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);

function sirali(deger) {
  if (Array.isArray(deger)) return deger.map(sirali);
  if (!duzNesne(deger)) return deger;
  const out = {};
  for (const k of Object.keys(deger).sort()) out[k] = sirali(deger[k]);
  return out;
}

function kisaHash(deger) {
  const metin = JSON.stringify(sirali(deger == null ? null : deger));
  let h = 2166136261;
  for (let i = 0; i < metin.length; i++) {
    h ^= metin.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function jobKanalId(job) {
  const id = String((job && job.channelId) || "").trim();
  return id || null;
}

export function ayniKanal(a, b) {
  const hedef = jobKanalId(b);
  if (!hedef) return true; // eski/unbound işler geriye uyumluluk için eski global davranışı sürdürür
  return jobKanalId(a) === hedef;
}

// TAMAMLANMIŞ İŞ ÜZERİNDEKİ SONRADAN İŞLEMLER (Shorts, kapak) için kanal snapshot'ı.
// Üretim adımları işin pinli snapshot'ını kullanır (yarım iş başladığı ayarla biter). Ama Shorts
// ve kapak işi BİTTİKTEN sonra çalışır: pinli snapshot o özellikler eklenmeden önce alınmış
// olabilir ve kanal ayarları (Shorts kapanışı, kapak şablonu) hiç görünmez. İş aynı kanaldaysa
// güncel profil kullanılır; başka kanaldaysa pinli snapshot korunur (yanlış kanal kuralı sızmasın).
export async function sonradanIslemSnapshotu(job) {
  const canli = await jobKanalSnapshot();
  const ayniKanal = !!canli.channelId && canli.channelId === (job && job.channelId);
  return ayniKanal && canli.channelSnapshot ? canli.channelSnapshot : (job && job.channelSnapshot) || null;
}

// İşin sabitlenmiş kanal profilini canlı profile çeker (MCP profil_yenile). Yalnız aynı kanal ve
// Shorts olmayan iş; Shorts'un snapshot'ı ana profilden türetilmiş, ezilirse dikey ayarlar gider.
// Döner: { degisti, sebep? }. Kaydetmez; çağıran kaydeder.
export async function jobProfiliniTazele(job) {
  if (!job) return { degisti: false, sebep: "iş yok" };
  if (job.tur === "shorts") return { degisti: false, sebep: "Shorts işinin profili ana işten türetilir, güncellenmez" };
  const canli = await jobKanalSnapshot();
  if (!canli.channelId || canli.channelId !== job.channelId) return { degisti: false, sebep: "iş başka kanalda (aktif: " + (canli.channelId || "yok") + ")" };
  if (!canli.channelSnapshot) return { degisti: false, sebep: "canlı profil boş" };
  if (canli.channelConfigHash && canli.channelConfigHash === job.channelConfigHash) return { degisti: false, sebep: "profil zaten güncel" };
  job.channelSnapshot = canli.channelSnapshot;
  job.channelRevision = canli.channelRevision;
  job.channelConfigHash = canli.channelConfigHash;
  return { degisti: true };
}

async function jobKanalSnapshot() {
  const a = await ayarlar();
  const channelId = String(a.aktifKanal || "").trim() || null;
  const snapshot = duzNesne(a.kanalOnbellek) ? kopyala(a.kanalOnbellek) : {};
  if (duzNesne(a.youtube) && String(a.youtube.kanalUrl || "").trim()) snapshot.youtube = { kanalUrl: String(a.youtube.kanalUrl || "").trim() };
  const snapshotVar = Object.keys(snapshot).length > 0;
  const hash = snapshotVar ? kisaHash(snapshot) : null;
  return { channelId, channelRevision: hash, channelConfigHash: hash, channelSnapshot: snapshotVar ? snapshot : null };
}


function isaretle(job, taban = job) {
  if (!job) return job;
  Object.defineProperty(job, TABAN, {
    value: kopyala(taban), writable: true, configurable: true, enumerable: false
  });
  return job;
}

async function acikHam() {
  return (await chrome.storage.local.get(JOBS_KEY))[JOBS_KEY] || [];
}

async function arsivHam() {
  return (await chrome.storage.local.get(ARSIV_KEY))[ARSIV_KEY] || [];
}

const gocGerek = (liste) => liste.some((j) => (Number(j.schemaVersion) || 0) < SEMA_SURUMU);

// Okuma yolunda bakım: (1) şema göçü — her job en güncel şemaya çekilir, (2) açık dizide bitmiş
// iş kalmışsa arşive taşınır (iki anahtara geçiş ve dışarıdan yazılan diziler). Değişiklik varsa
// bir kez geri yazılır. arsivDahil=false: sıcak yol, arşiv okunmaz (gerekmedikçe).
//
// Yazma, diğer tüm yazmalarla AYNI kuyruktan (kilitli) geçer ve diziler kilit içinde YENİDEN
// okunur. Aksi halde göç, kendi okuduğu bayat diziyi komple geri yazıp arada kaydedilmiş
// alanları (flow_index, ses_task_id...) siliyordu — yani çözdüğümüz tam-dizi yarışının aynısı,
// bu sefer uzantı güncellemesi anında.
//
// NOT: kilit yeniden girişli değil; bu fonksiyon `kilitli()` içinden ÇAĞRILMAMALIDIR.
// (kaydet/sil/bitmisleriSil acikHam/arsivHam kullanır — güvenli.)
async function bakimliOku(arsivDahil) {
  const acik = await acikHam();
  const arsiv = arsivDahil ? await arsivHam() : null;
  if (!acik.some(arsivlik) && !gocGerek(acik) && !(arsiv && gocGerek(arsiv))) return { acik, arsiv };

  return kilitli(async () => {
    let a = await acikHam(); // kilit içinde tazele
    let r = await arsivHam();
    const yaz = {};
    const goc = (liste, anahtar) => {
      for (const j of liste) {
        try {
          if (gocUygula(j)) yaz[anahtar] = liste;
        } catch (e) {
          // Bu job göç edemedi: sürümü ilerlemedi, sonraki açılışta yeniden denenecek.
          console.error("[YT Pipeline] şema göçü başarısız, iş eski sürümde bırakıldı:", j && j.id, e);
        }
      }
    };
    goc(a, JOBS_KEY);
    goc(r, ARSIV_KEY);
    if (a.some(arsivlik)) {
      r = r.concat(a.filter(arsivlik));
      a = a.filter((j) => !arsivlik(j));
      yaz[JOBS_KEY] = a;
      yaz[ARSIV_KEY] = r;
    }
    if (Object.keys(yaz).length) await chrome.storage.local.set(yaz);
    return { acik: a, arsiv: arsivDahil ? r : null };
  });
}

function kilitli(fn) {
  const sonuc = yazmaKuyrugu.then(fn, fn);
  yazmaKuyrugu = sonuc.catch(() => {});
  return sonuc;
}

// Bütün işler (geçmiş isteyen yerler: konu/başlık tekrarı, analiz, panel). Arşivi de okur.
export async function tumJoblar() {
  const { acik, arsiv } = await bakimliOku(true);
  return sirala([...arsiv, ...acik]).map((j) => isaretle(j));
}

// Akışın sıcak yolu (tik, export yoklaması): yalnız açık işler — arşiv okunmaz.
export async function acikJoblar() {
  return (await bakimliOku(false)).acik.map((j) => isaretle(j));
}

export async function jobEkle(konu, secenekler = {}) {
  const simdi = new Date().toISOString();
  const kanal = await jobKanalSnapshot();
  const job = {
    ...kanal,
    // Test modu İŞ ÜZERİNDE sabitlenir, ayardan okunmaz: deneme işi çalışırken ayar
    // değişirse akış ortasında yayın adımlarına dönmemeli (motor sabitlemesiyle aynı gerekçe).
    test_modu: !!secenekler.testModu,
    external_ai: !!secenekler.externalAI,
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
    medya_stratejisi: { mod: "full_flow" },
    medya_plan: [],
    hata: null,
    onayIstendi: false,
    artifacts: {},
    olusturuldu: simdi,
    guncellendi: simdi
  };
  await kilitli(async () => {
    const jobs = await acikHam();
    jobs.push(kopyala(job));
    await chrome.storage.local.set({ [JOBS_KEY]: jobs });
  });
  return isaretle(job);
}

// SHORTS ALT İŞİ. Uzun videonun kanal kimliği ve snapshot'ı kopyalanır; üstüne yalnızca Shorts'a
// özel iki şey yazılır: (1) kısa akış (görsel → medya → ses → render; konu, araştırma, kalite,
// başlık, açıklama yok — metin uzun videodan geldi), (2) dikey biçim. Kanal kuralları (persona,
// görsel stil, kanıt politikası) aynen gelir. Snapshot değiştiği için hash yeniden hesaplanır.
export const SHORTS_WORKFLOW = Object.freeze({ id: "shorts", adimlar: Object.freeze(["visual", "media", "audio", "render"]) });

export async function shortsIsiEkle(ana, taslak, sira) {
  if (!ana || !ana.id) throw new Error("state: ana iş yok");
  const metin = String((taslak && taslak.metin) || "").trim();
  if (!metin) throw new Error("state: Shorts metni boş");
  const kaynak = await sonradanIslemSnapshotu(ana);
  const snapshot = duzNesne(kaynak) ? kopyala(kaynak) : {};
  const anaFormat = duzNesne(snapshot.format) ? snapshot.format : {};
  snapshot.format = {
    ...anaFormat,
    enBoy: "dikey",
    kelimeBasinaKare: Number(anaFormat.shortsKelimeBasinaKare) || 10,
    // x2 çoğaltma Shorts'ta kredinin iki katı; kısa videoda tek set yeter.
    flowCarpan: 1,
  };
  snapshot.workflow = kopyala(SHORTS_WORKFLOW);
  const hash = kisaHash(snapshot);
  const simdi = new Date().toISOString();
  const job = {
    channelId: ana.channelId || null,
    channelRevision: hash,
    channelConfigHash: hash,
    channelSnapshot: snapshot,
    test_modu: false,
    external_ai: !!ana.external_ai,
    id: `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    tur: "shorts",
    ana_is_id: ana.id,
    shorts_sira: sira,
    konu: String(taslak.baslik || "").trim() || `Shorts ${sira + 1}`,
    baslik: String(taslak.baslik || "").trim(),
    schemaVersion: SEMA_SURUMU,
    durum: "GORSEL_PROMPT",
    deneme: 0,
    senaryo: metin,
    // Claude'da bu işin sohbeti yok: null, görsel promptuna metnin AÇIKÇA gönderilmesini sağlar.
    claude_senaryo_hash: null,
    gemini_notu: null,
    gorsel_promptlar: [],
    video_urller: [],
    final_video: null,
    medya_stratejisi: { mod: "full_flow" },
    medya_plan: [],
    hata: null,
    onayIstendi: false,
    artifacts: {},
    olusturuldu: simdi,
    guncellendi: simdi
  };
  await kilitli(async () => {
    const jobs = await acikHam();
    jobs.push(kopyala(job));
    await chrome.storage.local.set({ [JOBS_KEY]: jobs });
  });
  return isaretle(job);
}

// Sırada işlenecek job. Önce gerçekten ilerleyebilecek ilk iş seçilir; böylece onay bekleyen
// bir iş arkasındaki tüm kuyruğu kilitlemez. Hiçbiri ilerleyemiyorsa (hepsi operatör bekliyor)
// bitmemiş ilk iş döner — dashboard'ın "aktif iş" görünümü boşalmasın.
export function aktifJobSec(liste) {
  const acik = (liste || []).filter((j) => !BITMIS.includes(j.durum));
  if (!acik.length) return null;
  return acik.find((j) => !atilBekliyor(j)) || acik[0];
}

// Saf seçim aktifJobSec'te: tik() listeyi zaten okumuş oluyor ve aynı diziyi ikinci kez
// depodan okuyup her işi yeniden klonlamak her tikte boşa işti.
export async function aktifJob() {
  return aktifJobSec(await acikJoblar());
}

// Önce açık işler (sıcak yol); bulunamazsa arşiv. Yalnız bulunan iş işaretlenir (kopyalanır).
export async function bul(id) {
  let j = (await bakimliOku(false)).acik.find((x) => x.id === id);
  if (!j) j = (await bakimliOku(true)).arsiv.find((x) => x.id === id);
  return j ? isaretle(j) : null;
}

// --- Değişim gözlemcileri ---
//
// İş arşivi (kanallar/<ad>/isler/) hangi alanın değiştiğini bilmek zorunda. Bu bilgi
// zaten BURADA hesaplanıyor; aynı hesabı 122 KB'lık durum makinesinin onlarca noktasına
// dağıtmak yerine tek kanca açıldı.
//
// Kayıt background.js'ten yapılır, buradan import EDİLMEZ: kanal-istemci → helper-istemci
// → state döngüsü oluşurdu. Bağımlılık tersine çevrildi.
const gozlemciler = [];
export function degisimGozle(fn) { if (typeof fn === "function") gozlemciler.push(fn); }
export function _gozlemcileriSil() { gozlemciler.length = 0; }

// KİLİDİN DIŞINDA çağrılır. Kilit yeniden girişli değil (bkz. bakimliOku notu); gözlemci
// ayarPatch ya da kaydet çağırırsa kilit içinden çağrılmak KİLİTLENMEYE yol açardı.
// Beklenmez de: arşiv yazımının gecikmesi üretimi yavaşlatmamalı.
function bildir(kayit, degisenler) {
  for (const fn of gozlemciler) {
    try { Promise.resolve(fn(kayit, degisenler)).catch(() => {}); } catch (e) {}
  }
}

// İç içe birleştirilen alanlar ve derinlikleri. `artifacts` = { ses: {...}, images: { "3": {...} } }:
// bütün olarak yazılırsa, adım sürerken başka yerden işaretlenen alt alanlar (ör. senaryo
// düzenlemesi ses/gemini/mp4'ü stale yapar) adımın kaydıyla eziliyordu. Derinlik 2: artifacts.ses
// ve artifacts.images.3 ayrı ayrı birleşir; daha derini bütün yazılır.
const DERIN_ALANLAR = { artifacts: 2 };

// taban → gelen farkını hedefe uygular; düz nesnelerde derinlik kadar iner.
function farkUygula(hedef, taban, gelen, derinlik) {
  for (const anahtar of new Set([...Object.keys(taban), ...Object.keys(gelen)])) {
    const once = taban[anahtar];
    const simdi = gelen[anahtar];
    if (esit(once, simdi)) continue;
    if (!Object.prototype.hasOwnProperty.call(gelen, anahtar)) { delete hedef[anahtar]; continue; }
    if (derinlik > 0 && duzNesne(once) && duzNesne(simdi) && duzNesne(hedef[anahtar])) {
      farkUygula(hedef[anahtar], once, simdi, derinlik - 1);
      continue;
    }
    hedef[anahtar] = kopyala(simdi);
  }
}

export async function kaydet(job) {
  if (!job || !job.id) throw new Error("state: kaydedilecek job/id yok");
  let bildirim = null;
  const dondu = await kilitli(async () => {
    // Önce açık dizi (sıcak yol); iş orada yoksa arşiv. Yalnız değişen dizi yazılır.
    let acik = await acikHam();
    let arsiv = null;
    let jobs = acik;
    let i = acik.findIndex((j) => j.id === job.id);
    if (i === -1) {
      arsiv = await arsivHam();
      jobs = arsiv;
      i = arsiv.findIndex((j) => j.id === job.id);
    }
    const gelen = kopyala(job);
    const taban = job[TABAN];
    const onceki = i === -1 ? null : kopyala(jobs[i]);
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
        if (!Object.prototype.hasOwnProperty.call(gelen, anahtar)) { delete sonuc[anahtar]; continue; }
        const derinlik = DERIN_ALANLAR[anahtar] || 0;
        if (derinlik && duzNesne(once) && duzNesne(simdi) && duzNesne(sonuc[anahtar])) {
          farkUygula(sonuc[anahtar], once, simdi, derinlik - 1);
          continue;
        }
        sonuc[anahtar] = kopyala(simdi);
      }
      jobs[i] = sonuc;
    }

    // Yerleşim durumuna göre: biten iş arşive, arşivden geri çağrılan (ör. montaj ↺) açığa.
    const yaz = {};
    if (jobs === acik) {
      if (arsivlik(sonuc)) {
        acik = acik.filter((_, k) => k !== i);
        yaz[ARSIV_KEY] = (await arsivHam()).concat([sonuc]);
      }
      yaz[JOBS_KEY] = acik;
    } else {
      if (!arsivlik(sonuc)) {
        arsiv = arsiv.filter((_, k) => k !== i);
        yaz[JOBS_KEY] = sirala(acik.concat([sonuc]));
      }
      yaz[ARSIV_KEY] = arsiv;
    }
    await chrome.storage.local.set(yaz);
    // Gerçekten DEĞİŞEN alanlar: gözlemci "senaryo yazıldı" ile "iş yeniden kaydedildi"
    // ayrımını yapabilmeli, yoksa her tikte aynı dosya diske tekrar yazılır.
    const degisenler = [];
    for (const anahtar of new Set([...Object.keys(onceki || {}), ...Object.keys(sonuc)])) {
      if (!esit((onceki || {})[anahtar], sonuc[anahtar])) degisenler.push(anahtar);
    }
    if (degisenler.length) bildirim = { kayit: kopyala(sonuc), degisenler };
    // Aynı nesne sonraki kaydetmede yeni tabanı kullansın ve eşzamanlı gelen alanları da görsün.
    for (const k of Object.keys(job)) delete job[k];
    Object.assign(job, kopyala(sonuc));
    isaretle(job, sonuc);
    return job;
  });
  if (bildirim) bildir(bildirim.kayit, bildirim.degisenler);
  return dondu;
}

export async function sil(id) {
  return kilitli(async () => {
    for (const [anahtar, oku] of [[JOBS_KEY, acikHam], [ARSIV_KEY, arsivHam]]) {
      const jobs = await oku();
      const silinen = jobs.find((j) => j.id === id);
      if (!silinen) continue;
      await chrome.storage.local.set({ [anahtar]: jobs.filter((j) => j.id !== id) });
      return isaretle(silinen);
    }
    return null;
  });
}

export async function bitmisleriSil(durumlar = BITMIS) {
  return kilitli(async () => {
    const silinen = [];
    const yaz = {};
    for (const [anahtar, oku] of [[ARSIV_KEY, arsivHam], [JOBS_KEY, acikHam]]) {
      const jobs = await oku();
      const giden = jobs.filter((j) => durumlar.includes(j.durum));
      if (!giden.length) continue;
      silinen.push(...giden);
      yaz[anahtar] = jobs.filter((j) => !durumlar.includes(j.durum));
    }
    if (silinen.length) await chrome.storage.local.set(yaz);
    return sirala(silinen).map((j) => isaretle(j));
  });
}

// Okuma HER ZAMAN önbellekten, ağdan değil. ayarlar() boru hattının en sıcak çağrısı —
// her çağrıda helper'a gitmek her adımı yerel bir HTTP isteğine bağlardı ve helper
// kapalıyken pipeline komple dururdu. Disk asıl kaynak ama okuma noktası burası değil:
// tazeleme bilinen anlarda olur (açılış, dashboard, "Yükle"), bkz. lib/kanal-istemci.js.
export async function hamAyarlar() {
  return (await chrome.storage.local.get("ayarlar")).ayarlar || {};
}

export async function ayarlar() {
  return kanalUygula(await hamAyarlar());
}

// Ayarlar tek bir anahtarda yaşıyor ama onu beş ayrı yer yazıyor: Ayarlar ekranı, Prompt
// Merkezi, prompt formatı, Gemini keşfi, Flow referans önbelleği ve YouTube başlık önbelleği.
// Hepsi kilitsiz oku-değiştir-yaz yapıyordu: eşzamanlı iki yazmada son yazan diğerinin
// alanlarını sessizce siliyordu. Tek kuyruk + alan bazlı birleştirme ikisini de çözer.
export async function ayarPatch(yama) {
  return kilitli(async () => {
    const mevcut = (await chrome.storage.local.get("ayarlar")).ayarlar || {};
    const sonuc = birlestir(mevcut, yama);
    await chrome.storage.local.set({ ayarlar: sonuc });
    return sonuc;
  });
}

// Oku → değiştir → yaz, TEK kilitli adımda. ayarPatch BİRLEŞTİRİR; bir alanı olduğu gibi
// DEĞİŞTİRMEK (kanal önbelleği: diskte silinen alt alan önbellekte yaşamasın) için eskiden
// önce `alan: undefined` sonra `alan: yeni` diye iki ayrı yama atılıyordu. İki yazım
// arasında okuyan taraf (tik, dashboard) alanı boş görüyordu.
// fn mevcut ayarların KOPYASINI alır ve yazılacak nesneyi döndürür.
export async function ayarDegistir(fn) {
  if (typeof fn !== "function") throw new Error("state: ayarDegistir bir işlev bekler");
  return kilitli(async () => {
    const mevcut = (await chrome.storage.local.get("ayarlar")).ayarlar || {};
    const sonuc = fn(kopyala(mevcut));
    if (!duzNesne(sonuc)) throw new Error("state: ayarDegistir düz nesne döndürmeli");
    await chrome.storage.local.set({ ayarlar: sonuc });
    return sonuc;
  });
}

// Şimdiye dek Claude'un ÖNERDİĞİ tüm video fikirleri (seçilmemişler dahil). Her yeni öneride bunlar
// yasaklanır → aynı fikirler tekrar gelmez. Joblar arası kalıcı; son 400 tutulur.
const ONERI_KEY = "onerilmisKonular";
const ONERI_KANAL_KEY = "onerilmisKonularKanallar";
export async function onerilmisKonular(channelId = null) {
  const kanal = String(channelId || "").trim();
  if (!kanal) return (await chrome.storage.local.get(ONERI_KEY))[ONERI_KEY] || [];
  const harita = (await chrome.storage.local.get(ONERI_KANAL_KEY))[ONERI_KANAL_KEY] || {};
  return Array.isArray(harita[kanal]) ? harita[kanal] : [];
}
// Kalıcı öneri listesine ekler. YAZMA KUYRUĞUNDAN geçer: bu fonksiyon oku→değiştir→yaz
// yapıyor ve kuyruk dışında kalan tek yazma yoluydu. İki iş aynı anda konu üretirse
// (KONU_BULMA + başka bir işin "↻ farklı fikirler"i) biri diğerinin eklediklerini eziyordu.
// Liste "daha önce önerilenleri tekrar etme" için kullanıldığından kayıp güncelleme,
// silinmiş başlıkların yeniden önerilmesi demek.
export async function onerileriEkle(basliklar, channelId = null) {
  return kilitli(async () => {
    // Kilit içinde TAZELE: kuyrukta beklerken başkası eklemiş olabilir.
    const kanal = String(channelId || "").trim();
    const mevcut = await onerilmisKonular(kanal || null);
    const yeni = mevcut.slice();
    for (const b of (basliklar || [])) {
      const t = String(b || "").trim();
      if (t && !yeni.some((x) => x.toLowerCase() === t.toLowerCase())) yeni.push(t);
    }
    const kirpik = yeni.slice(-400);
    if (!kanal) {
      await chrome.storage.local.set({ [ONERI_KEY]: kirpik });
    } else {
      const harita = (await chrome.storage.local.get(ONERI_KANAL_KEY))[ONERI_KANAL_KEY] || {};
      await chrome.storage.local.set({ [ONERI_KANAL_KEY]: { ...harita, [kanal]: kirpik } });
    }
    return kirpik;
  });
}

// KANAL DEĞİŞİMİ. Bu liste "daha önce önerdiklerini tekrarlama" diye Claude'a gidiyor;
// yeni bir kanala geçildiğinde ESKİ kanalın 400 fikri hâlâ yasaklı kalıyor ve yeni kanal
// hiç yapmadığı konuları öneremiyor. Sessiz bir kalite kaybı: kimse "neden bu konu hiç
// gelmiyor" diye aramaz.
//
// Kuyruktan geçiyor: eşzamanlı bir onerileriEkle ile yarışırsa temizlik geri alınabilirdi.
export async function onerileriTemizle(channelId = null) {
  return kilitli(async () => {
    const kanal = String(channelId || "").trim();
    const mevcut = await onerilmisKonular(kanal || null);
    if (!kanal) {
      await chrome.storage.local.set({ [ONERI_KEY]: [] });
    } else {
      const harita = (await chrome.storage.local.get(ONERI_KANAL_KEY))[ONERI_KANAL_KEY] || {};
      await chrome.storage.local.set({ [ONERI_KANAL_KEY]: { ...harita, [kanal]: [] } });
    }
    return mevcut.length;
  });
}
