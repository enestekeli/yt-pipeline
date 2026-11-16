// Claude Code'un iş klasörüne bıraktığı duzenle.json → jobPatch değişiklik kümesi.
//
// SAF: chrome/ağ yok, doğrudan test edilir. Kurallar (sahne sayısı, meşguliyet, bayat
// işaretleme) burada DEĞİL, background.js jobDuzenlemesiUygula'da: dashboard düzenlemesiyle
// aynı kapıdan geçsin diye. Burası yalnız biçimi çözer ve fail-closed doğrular — tanınmayan
// alan, aralık dışı numara ya da metinde bulunamayan "eski" parça bütün dosyayı reddeder;
// yarısı uygulanmış bir düzenleme, hiç uygulanmamış olandan daha tehlikeli.
//
// Biçim (kanallar/OKUBENI.md "Claude ile düzenleme"):
//   {
//     "not": "neden (isteğe bağlı, akış kaydına düşer)",
//     "gorsel_promptlar": { "12": "yeni prompt", "40": "…" },   // 1'den başlayan numara
//     "gorsel_capalar":   { "12": "senaryodan birebir alıntı" },
//     "degistir": [ { "alan": "senaryo", "eski": "tam bir kez geçen parça", "yeni": "…" } ],
//     "senaryo": "tam metin", "baslik": "…", "aciklama": "…", …   // alanın tamamı
//     "gorsel_ice_aktar": "1-60"  ya da  { "12": "kare12.jpg" }    // ice-aktar/ klasöründen kare
//   }
// Numaralar iş klasöründeki 04-gorsel-promptlar.txt ile aynıdır (x2 açıksa çiftler dahil).

import { JOB_PATCH_ALANLARI } from "./sozlesme.js";

const DIZI_ALANLARI = ["gorsel_promptlar", "gorsel_capalar"];
const METIN_ALANLARI = JOB_PATCH_ALANLARI.filter((a) => !DIZI_ALANLARI.includes(a) && a !== "baslik_paketleri");
const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);
// Listede gösterilen "52. " öneki (04-gorsel-promptlar.txt, is_detay) metne kopyalanırsa kayda
// "52. 52." olarak giriyordu. Yalnız KENDİ sıra numarası silinir; başka sayı içerik sayılır.
const numaraOnekiniSil = (metin, no) => metin.replace(new RegExp(`^\\s*${no}\\s*[.)]\\s*`), "").trim();

export function duzenlemeyiCoz(icerik, job) {
  if (!duzNesne(icerik)) return { ok: false, hata: "duzenle.json bir nesne olmalı" };
  const degisiklikler = {};
  const ozet = [];
  // bayat_isaretleme: false → prompt metni değişse de üretilmiş kare kabul edilir (bkz. background jobDuzenlemesiUygula).
  const bilinen = new Set(["not", "degistir", "bayat_isaretleme", "gorsel_ice_aktar", "promptlari_hazir", ...JOB_PATCH_ALANLARI]);
  const bilinmeyen = Object.keys(icerik).filter((k) => !bilinen.has(k));
  if (bilinmeyen.length) {
    return { ok: false, hata: `tanınmayan alan: ${bilinmeyen.join(", ")} — izinli: ${[...bilinen].join(", ")}` };
  }

  // 1) Görsel promptları / çapalar: numaralı kısmi düzenleme ya da tam dizi.
  for (const alan of DIZI_ALANLARI) {
    if (!(alan in icerik)) continue;
    const deger = icerik[alan];
    if (Array.isArray(deger)) {
      if (!deger.every((x) => typeof x === "string")) return { ok: false, hata: `${alan}: dizi yalnız metin içermeli` };
      degisiklikler[alan] = deger.map((x, i) => (alan === "gorsel_promptlar" ? numaraOnekiniSil(x.trim(), i + 1) : x.trim()));
      ozet.push(`${alan}: tüm liste (${deger.length})`);
      continue;
    }
    if (!duzNesne(deger)) return { ok: false, hata: `${alan}: {"numara": "metin"} nesnesi ya da tam dizi olmalı` };
    // Çapalar prompt listesine hizalı; çapa listesi yoksa boş satırlarla kurulur.
    const taban = alan === "gorsel_capalar"
      ? (Array.isArray(job.gorsel_capalar) && job.gorsel_capalar.length === (job.gorsel_promptlar || []).length
        ? job.gorsel_capalar.slice() : (job.gorsel_promptlar || []).map(() => ""))
      : (job.gorsel_promptlar || []).slice();
    const numaralar = [];
    for (const [anahtar, metin] of Object.entries(deger)) {
      const no = Number(anahtar);
      if (!Number.isInteger(no) || no < 1 || no > taban.length) {
        return { ok: false, hata: `${alan}: ${anahtar} geçersiz numara (1-${taban.length})` };
      }
      if (typeof metin !== "string" || !metin.trim()) return { ok: false, hata: `${alan}: ${no} için metin boş` };
      taban[no - 1] = alan === "gorsel_promptlar" ? numaraOnekiniSil(metin.trim(), no) : metin.trim();
      if (!taban[no - 1]) return { ok: false, hata: `${alan}: ${no} için metin boş` };
      numaralar.push(no);
    }
    if (!numaralar.length) continue;
    degisiklikler[alan] = taban;
    ozet.push(`${alan === "gorsel_promptlar" ? "görsel" : "çapa"} ${numaralar.sort((a, b) => a - b).join(", ")}`);
  }
  // Prompt değişip çapa verilmediyse mevcut çapalar korunur: jobPatch kuralı çapası
  // gelmeyen prompt düzenlemesinde çapa listesini SİLİYOR (dashboard tam liste gönderir).
  if (degisiklikler.gorsel_promptlar && !("gorsel_capalar" in degisiklikler)
    && Array.isArray(job.gorsel_capalar) && job.gorsel_capalar.length === degisiklikler.gorsel_promptlar.length) {
    degisiklikler.gorsel_capalar = job.gorsel_capalar.slice();
  }

  // 2) Tam alan değerleri.
  for (const alan of METIN_ALANLARI) {
    if (!(alan in icerik)) continue;
    if (typeof icerik[alan] !== "string") return { ok: false, hata: `${alan}: metin olmalı` };
    degisiklikler[alan] = icerik[alan];
    ozet.push(alan);
  }
  if ("baslik_paketleri" in icerik) {
    if (!Array.isArray(icerik.baslik_paketleri)) return { ok: false, hata: "baslik_paketleri: dizi olmalı" };
    degisiklikler.baslik_paketleri = icerik.baslik_paketleri;
    ozet.push("baslik_paketleri");
  }

  // 3) Parça değiştirme: uzun senaryoyu baştan yazdırmadan tek cümle düzeltmek için.
  if ("degistir" in icerik) {
    if (!Array.isArray(icerik.degistir)) return { ok: false, hata: "degistir: dizi olmalı" };
    for (const [i, d] of icerik.degistir.entries()) {
      if (!duzNesne(d) || typeof d.eski !== "string" || typeof d.yeni !== "string" || !d.eski) {
        return { ok: false, hata: `degistir[${i}]: {"alan", "eski", "yeni"} gerekli` };
      }
      const alan = String(d.alan || "senaryo");
      if (!METIN_ALANLARI.includes(alan)) return { ok: false, hata: `degistir[${i}]: ${alan} metin alanı değil` };
      const mevcut = alan in degisiklikler ? degisiklikler[alan] : String(job[alan] == null ? "" : job[alan]);
      const ilk = mevcut.indexOf(d.eski);
      if (ilk < 0) return { ok: false, hata: `degistir[${i}]: "${d.eski.slice(0, 60)}" ${alan} içinde bulunamadı (metin değişmiş olabilir)` };
      if (mevcut.indexOf(d.eski, ilk + 1) >= 0) return { ok: false, hata: `degistir[${i}]: "${d.eski.slice(0, 60)}" ${alan} içinde birden fazla geçiyor — daha uzun bir parça ver` };
      degisiklikler[alan] = mevcut.slice(0, ilk) + d.yeni + mevcut.slice(ilk + d.eski.length);
    }
    const alanlar = [...new Set(icerik.degistir.map((d) => String(d.alan || "senaryo")))];
    ozet.push(`${icerik.degistir.length} parça değişikliği (${alanlar.join(", ")})`);
  }

  // 4) Görsel içe aktarma: elle üretilmiş kareler iş klasörünün ice-aktar/ alt klasöründen
  // (dosyaları background.js iceAktarUygula okur). Numaralar 1'den başlar.
  let iceAktar = null;
  if ("gorsel_ice_aktar" in icerik) {
    const adet = (degisiklikler.gorsel_promptlar || job.gorsel_promptlar || []).length;
    if (!adet) return { ok: false, hata: "gorsel_ice_aktar: işte henüz görsel promptu yok" };
    const deger = icerik.gorsel_ice_aktar;
    const liste = [];
    const ekle = (no, ad) => {
      if (!Number.isInteger(no) || no < 1 || no > adet) throw new Error(`gorsel_ice_aktar: ${no} geçersiz numara (1-${adet})`);
      if (liste.some((x) => x.idx === no - 1)) throw new Error(`gorsel_ice_aktar: ${no} iki kez verilmiş`);
      liste.push(ad ? { idx: no - 1, ad } : { idx: no - 1 });
    };
    try {
      if (typeof deger === "string") {
        for (const parca of deger.split(",").map((x) => x.trim()).filter(Boolean)) {
          const m = parca.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
          if (!m) throw new Error(`gorsel_ice_aktar: "${parca}" anlaşılmadı ("1-60,72" biçimi)`);
          const a = Number(m[1]), b = Number(m[2] || m[1]);
          if (b < a) throw new Error(`gorsel_ice_aktar: "${parca}" ters aralık`);
          for (let n = a; n <= b; n++) ekle(n);
        }
      } else if (duzNesne(deger)) {
        for (const [anahtar, ad] of Object.entries(deger)) {
          if (typeof ad !== "string" || !/^[^\\/]+\.(jpe?g|png|webp)$/i.test(ad) || ad.includes("..")) throw new Error(`gorsel_ice_aktar: ${anahtar} için dosya adı geçersiz`);
          ekle(Number(anahtar), ad);
        }
      } else throw new Error('gorsel_ice_aktar: "1-60" metni ya da {"numara": "dosya.jpg"} nesnesi olmalı');
    } catch (e) { return { ok: false, hata: e.message }; }
    if (!liste.length) return { ok: false, hata: "gorsel_ice_aktar: kare yok" };
    iceAktar = liste.sort((a, b) => a.idx - b.idx);
    ozet.push(`${liste.length} kare içe aktarılacak`);
  }

  // 5) Hazır promptlar: GORSEL_PROMPT adımı sağlayıcıya gitmeden kapanır (background.js).
  let promptlariHazir = false;
  if ("promptlari_hazir" in icerik) {
    if (icerik.promptlari_hazir !== true) return { ok: false, hata: "promptlari_hazir yalnız true olabilir" };
    if (!Array.isArray(icerik.gorsel_promptlar) || !icerik.gorsel_promptlar.length) {
      return { ok: false, hata: "promptlari_hazir: gorsel_promptlar tam liste (dizi) olarak verilmeli" };
    }
    if (!Array.isArray(icerik.gorsel_capalar) || icerik.gorsel_capalar.length !== icerik.gorsel_promptlar.length) {
      return { ok: false, hata: "promptlari_hazir: gorsel_capalar prompt sayısıyla aynı uzunlukta dizi olmalı (zamanlama çapası)" };
    }
    promptlariHazir = true;
    ozet.push("hazır promptlar: prompt yazma adımı atlanır");
  }

  if (!Object.keys(degisiklikler).length && !iceAktar) return { ok: false, hata: "düzenlenecek bir şey yok" };
  const not = typeof icerik.not === "string" ? icerik.not.trim().slice(0, 300) : "";
  const bayatIsaretleme = icerik.bayat_isaretleme === false ? false : true;
  return { ok: true, degisiklikler, ozet, not, bayatIsaretleme, iceAktar, promptlariHazir };
}
