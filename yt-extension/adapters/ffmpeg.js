// Montaj — yerel FFmpeg yardımcısı.
// Medyaları tek büyük base64 JSON'a çevirmek yerine Blob olarak birer birer yollar. Helper kısa
// ömürlü Bearer token'ı yalnızca chrome-extension origin'ine verir; job hazırlama/tamamlama idempotenttir.

import * as gorseldb from "../lib/gorseldb.js";
import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as paralel from "../lib/paralel.js";
// Sunucuya bağlanma (port, token, 401 yenileme, zaman aşımı) iki motorda ortak.
import { cfg, api as istemciApi, blobYukle as istemciBlobYukle, saglik as istemciSaglik } from "./helper-istemci.js";

// Hatalar "ffmpeg:" etiketiyle gelsin: akış kaydında hangi motorun patladığı görünmeli.
const api = (c, yol, secenekler, timeoutMs) => istemciApi(c, yol, secenekler, timeoutMs, "ffmpeg");

// Yardımcıya eşzamanlı yükleme sayısı. Hedef localhost; sınır ağ nezaketi için değil,
// bellekte aynı anda tutulan Blob sayısını (her biri ~1 MB) makul tutmak için.
const YUKLEME_ESZAMANLI = 4;

// Canlı montaj ilerlemesi — dashboard bunu okuyup iş kartında gösterir (montaj yapılıyor mu belli olsun).
async function ilerleme(jobId, obj) {
  try { await chrome.storage.local.set({ montajDurum: Object.assign({ jobId, ts: Date.now() }, obj) }); } catch (e) {}
}
export async function ilerlemeTemizle() {
  try { await chrome.storage.local.remove("montajDurum"); } catch (e) {}
}

// --- İptal kaydı ------------------------------------------------------------
// Eskiden iptal SADECE helper'daki ffmpeg süreçlerini öldürmeye çalışıyordu ve helper'a
// gönderilecek `isId` ancak /montaj/hazirla döndükten sonra oluşuyordu. Operatör hazırlama ya da
// yükleme aşamasında "render'ı durdur" derse iptal() öldürecek bir şey bulamıyor,
// `aktifDegildi: true` ile BAŞARILI dönüyordu: arayüz durdu sanıyor, montajla() ise 80 küsur
// görseli yüklemeye devam edip render'ı başlatıyordu.
//
// Çözüm iki katmanlı:
//   1. İşaret (aşağıdaki küme + kalıcı job.render_iptal bayrağı): zincirin adımları arasında
//      sınanır, yani hazırlama → yükleme → render'ın TAMAMI iptal edilebilir.
//   2. isId oluşur oluşmaz ilerleme kaydına yazılır → helper'a da haber gidebilir.
// RAM kümesi worker ölümünde kaybolur; kalıcı bayrak onun yedeğidir.
const iptalIstenenler = new Set();
let sonDepoKontrolu = 0;

export const IPTAL_IZI = "RENDER_IPTAL";

export function iptalIsaretle(jobId) { if (jobId != null) iptalIstenenler.add(String(jobId)); }
export function iptalIsaretiniSil(jobId) { if (jobId != null) iptalIstenenler.delete(String(jobId)); }
export function iptalIsaretliMi(jobId) { return iptalIstenenler.has(String(jobId)); }

// Zincirin iptal noktası. Atılan hata background.js'in tik catch'inde iptal olarak tanınır
// (taze job kaydındaki render_iptal bayrağı üzerinden) — sıradan hata sayılıp tekrar denenmez.
async function iptalKontrol(jobId, tazele = false) {
  if (iptalIstenenler.has(String(jobId))) throw new Error(IPTAL_IZI + ": render operatörce durduruldu");
  // Kalıcı bayrağı her adımda okumak 80 yüklemede 80 storage taraması demek; saniyede bir yeter.
  // Kritik noktalarda (render'ı başlatmadan hemen önce) tazele=true ile zorlanır.
  if (!tazele && Date.now() - sonDepoKontrolu < 1000) return;
  sonDepoKontrolu = Date.now();
  const j = await state.bul(jobId).catch(() => null);
  if (j && j.render_iptal) {
    iptalIstenenler.add(String(jobId));
    throw new Error(IPTAL_IZI + ": render operatörce durduruldu");
  }
}

// Süren montajı yarıda kes. Operatör altyazı stilini değiştirmek isteyince kullanılır;
// helper ffmpeg süreçlerini öldürür ve yarım .part dosyasını siler (mevcut MP4 korunur).
// Helper'a gidecek iş henüz oluşmadıysa (hazırlama/yükleme) yalnızca işaret bırakılır —
// zincir bir sonraki iptal noktasında kendini durdurur.
export async function iptal(jobId) {
  const { montajDurum = null } = await chrome.storage.local.get("montajDurum");
  const hedef = jobId != null ? String(jobId) : (montajDurum && montajDurum.jobId ? String(montajDurum.jobId) : null);
  if (hedef) iptalIsaretle(hedef);
  const ayniIs = !hedef || !montajDurum || !montajDurum.jobId || String(montajDurum.jobId) === hedef;
  const isId = ayniIs && montajDurum ? montajDurum.isId : null;
  if (!/^[a-f0-9]{32}$/.test(String(isId || ""))) return { ok: true, aktifDegildi: true, isaretlendi: !!hedef };
  const c = await cfg();
  return await api(c, "/montaj/" + isId + "/iptal", { method: "POST" }, 10000);
}

export const saglik = istemciSaglik;

const blobYukle = (c, isId, yol, blob) => istemciBlobYukle(c, "/montaj/" + isId + "/" + yol, blob, 120000, "ffmpeg");

// jobId'nin görsellerini + sesini + altyazısını yardımcıya aktar → doğrulanmış MP4 dosya yolu.
// gen: job.image_generation (null=legacy, 0+=generation-based). Sadece aktif gen okunur.
export async function montajla(jobId, gen, altyaziSrt, ekAyar, beklenenGorselSayisi, haricIndeksler, renderAnahtari, scenePlan) {
  const c = await cfg();
  const kayitlar = await gorseldb.jobGorselleri(jobId, gen);
  const { gorseller, sesler } = gorseldb.montajMedyaSeti(kayitlar, beklenenGorselSayisi, "ffmpeg", haricIndeksler);
  if (!gorseller.length) throw new Error("ffmpeg: dizecek görsel yok (IndexedDB boş)");
  if (!sesler.length) throw new Error("ffmpeg: ses dosyası yok");

  await iptalKontrol(jobId, true);
  await ilerleme(jobId, { asama: "hazirlaniyor", toplam: gorseller.length, gonderilen: 0 });
  const s = await saglik();
  if (!s || !s.ok) throw new Error("oturum: ffmpeg yardımcısı çalışmıyor — ffmpeg-helper/start.bat dosyasını çalıştır");
  if (s.ffmpeg === false) throw new Error("ffmpeg yardımcıda ffmpeg bulunamadı — winget install Gyan.FFmpeg");

  const ayar = Object.assign(
    { genislik: 1920, yukseklik: 1080, fps: 30, zoom: true, zoomHedef: 1.4, gecis: true, gecisSuresi: 0.7 },
    (c.ayar || {}), (ekAyar || {})
    // altyaziStili: background.js'den ekAyar içinde gelir (job.altyazi_stili || classic/none)
  );
  // SAYIM AYRIMI ÖNCEDEN YAKALANIR.
  // Sahne planı `gorsel_promptlar` üzerinden kuruluyor; helper'a giden sayı ise
  // IndexedDB'deki GERÇEK medya setinden geliyor. Bir kare üretilememiş ya da DB'ye
  // yazılamamışsa ikisi ayrışır, helper planı `plan.length !== gorselSayisi` ile reddeder
  // ve iş sessizce fallback zamanlamaya düşerdi. Render'ı dakikalarca sürdürüp sonunda öğrenmek yerine
  // burada, hiçbir şey yüklenmeden söylenir.
  const planUzunlugu = (scenePlan && Array.isArray(scenePlan.plan)) ? scenePlan.plan.length : null;
  if (planUzunlugu !== null && planUzunlugu !== gorseller.length) {
    await log.hata("FFMPEG_MONTAJ",
      `sahne planı ${planUzunlugu} sahne ama montaja girecek görsel ${gorseller.length} — plan reddedilecek ve görseller senkron olmayacak. `
      + `Eksik/başarısız kare var: görselleri yenile ya da eksik kareyi yeniden üret.`,
      { jobId });
  }
  const hazirlik = await api(c, "/montaj/hazirla", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jobId: renderAnahtari || jobId,
      gorselSayisi: gorseller.length,
      srt: altyaziSrt || "",
      ayar,
      ...(scenePlan ? { scenePlan } : {})
    })
  }, 30000);

  // Önceki deneme MP4'ü üretmiş fakat worker cevabı alamamış olabilir.
  if (hazirlik.tamam) {
    if (!hazirlik.dosya || !/\.mp4$/i.test(hazirlik.dosya)) throw new Error("ffmpeg: hazır çıktı yolu geçersiz");
    return { dosya: hazirlik.dosya, sure_ms: hazirlik.sure_ms || 0, yenidenKullanildi: true };
  }
  const isId = hazirlik.isId;
  if (!/^[a-f0-9]{32}$/.test(String(isId || ""))) throw new Error("ffmpeg: geçersiz montaj iş kimliği");

  // Yalnızca eksik parçaları yükle. Her fetch gövdesi tek Blob'dur; toplu base64/JSON kopyası oluşmaz.
  const yuklu = Array.isArray(hazirlik.gorseller) ? hazirlik.gorseller : [];
  let gonderilen = yuklu.filter(Boolean).length;
  // isId YÜKLEMEDEN ÖNCE yayınlanır: "render'ı durdur" ayrı bir mesaj handler'ından gelir ve
  // buradaki yerel değişkeni göremez. Eskiden bu kayıt ancak yükleme bittikten sonra yazıldığı
  // için yükleme aşamasında verilen iptal kararı helper'a hiç ulaşamıyordu.
  await ilerleme(jobId, { asama: "yukleniyor", isId, toplam: gorseller.length, gonderilen });
  await log.bilgi("FFMPEG_MONTAJ", `${gorseller.length} görsel + ses yardımcıya gönderiliyor`, { jobId });
  // Yükleme localhost'a gidiyor: oran limiti yok, darboğaz istek gidiş-dönüşü ve disk yazımı.
  // Tek tek göndermek 82 dosyada bu beklemeleri topluyordu. Helper eşzamanlı yüklemeye hazır —
  // aktifYuklemeler kilidi HEDEF DOSYA başına, farklı indeksler birbirini engellemez.
  const eksikler = gorseller.map((g, i) => i).filter((i) => !yuklu[i]);
  try {
    await paralel.havuz(eksikler, YUKLEME_ESZAMANLI, async (i) => {
      // Her dosyadan ÖNCE sınanır: 80 karelik yükleme dakikalar sürüyor ve operatör tam bu
      // pencerede "durdur" diyor. İşaret varsa havuz burada patlar, kalan yüklemeler başlamaz.
      await iptalKontrol(jobId);
      await blobYukle(c, isId, "gorsel/" + i, gorseller[i].blob);
      gonderilen++;
      if (gonderilen % 5 === 0 || gonderilen === gorseller.length) await ilerleme(jobId, { asama: "yukleniyor", isId, toplam: gorseller.length, gonderilen });
    });
    await iptalKontrol(jobId);
    if (!hazirlik.ses) await blobYukle(c, isId, "ses", sesler[0].blob);
    // Render'ı başlatmadan önceki SON kapı — kalıcı bayrak zorla tazelenir. Bu kapı olmadan
    // yükleme sırasında verilen iptal kararı ancak render bittikten sonra fark edilirdi.
    await iptalKontrol(jobId, true);
  } catch (e) {
    // Yarım kalan helper işini de temizle (yarım .part + kilit): iptal zincirin tamamını
    // kapsamalı, yalnızca ffmpeg süreçlerini değil.
    if (String((e && e.message) || e).startsWith(IPTAL_IZI)) {
      try { await api(c, "/montaj/" + isId + "/iptal", { method: "POST" }, 10000); } catch (e2) {}
      await ilerlemeTemizle();
    }
    throw e;
  }

  // Render uzun sürebilir. Bağlantı/worker kopsa bile helper job kilidini ve atomik çıktıyı korur;
  // sonraki tik /hazirla üzerinden tamamlanmış dosyayı bulur veya aynı render'a katılır.
  // isId ilerleme kaydına yazılır: "render'ı durdur" komutu ayrı bir mesaj handler'ından
  // gelir ve buradaki yerel değişkeni göremez — helper'a hangi işi iptal edeceğini söylemeli.
  await ilerleme(jobId, { asama: "render", yuzde: 0, isId, toplam: gorseller.length, gonderilen: gorseller.length });
  await log.bilgi("FFMPEG_MONTAJ", "tüm parçalar gönderildi → ffmpeg render başladı (zoom + 0,7 sn Karıştır geçişi + altyazı + ses, ~1-3 dk)", { jobId });

  // Render ilerlemesini her 3 saniyede bir helper'dan sorgula; montajDurum'a yaz.
  const pollerInterval = setInterval(async () => {
    try {
      // Render sürerken gelen iptal işareti helper'a buradan da iletilir: iptal mesajı ile
      // /tamamla arasındaki yarışta öldürme isteği kaybolmasın.
      if (iptalIstenenler.has(String(jobId))) {
        try { await api(c, "/montaj/" + isId + "/iptal", { method: "POST" }, 10000); } catch (e2) {}
        return;
      }
      const prog = await api(c, "/montaj/" + isId + "/ilerleme", {}, 5000);
      if (prog && prog.yuzde != null) {
        await ilerleme(jobId, { asama: "render", yuzde: prog.yuzde, isId, toplam: gorseller.length, gonderilen: gorseller.length });
      }
    } catch (e) {}
  }, 3000);

  let sonuc;
  try {
    sonuc = await api(c, "/montaj/" + isId + "/tamamla", { method: "POST" }, 2 * 60 * 60 * 1000);
  } finally {
    clearInterval(pollerInterval);
  }
  if (!sonuc.dosya || !/\.mp4$/i.test(sonuc.dosya)) throw new Error("ffmpeg: geçerli mp4 yolu dönmedi");
  return {
    dosya: sonuc.dosya,
    sure_ms: sonuc.sure_ms || 0,
    yenidenKullanildi: sonuc.yenidenKullanildi === true,
    // Zamanlamanın GERÇEKTE neye düştüğü. Helper sahne planını kendi doğrulayıcısıyla
    // reddedebiliyor ve eskiden bunu yalnızca kendi konsoluna yazıyordu; uzantı senkronsuz
    // videoyu başarılı sanıyordu.
    timingKaynak: sonuc.timingKaynak || null,
    timingRev: sonuc.timingRev || null,
    scenePlanRedSebebi: sonuc.scenePlanRedSebebi || null,
    timingGirdi: sonuc.timingGirdi || null
  };
}

// --- Yerel test seslendirmesi ---------------------------------------------
// YALNIZCA test işlerinde kullanılır. GenAIPro uzun-formda video başına ~25 bin karakter
// yakıyor ve senkron denemelerinde bu maliyet üretime hiç dönüşmüyor. Yardımcı edge-tts ile
// ses + KELİME DÜZEYİ SRT üretiyor; şekil GenAIPro'nun mikro-SRT'siyle aynı olduğu için
// pipeline'ın ayrıştırıcıları değişmeden çalışıyor.
//
// Zaman aşımı geniş: 4000 kelimelik uzun-form metin birkaç dakika sürebiliyor.
// Parçalı seslendirme (eleven_v4 hazırlığı): parçalar yardımcıya yüklenir, tek mp3 + ölçülen süreler döner.
export async function sesParcaYukle(id, sira, blob) {
  const c = await cfg();
  return istemciBlobYukle(c, `/ses/parca?id=${encodeURIComponent(id)}&sira=${Number(sira)}`, blob, 120000, "ses");
}
export async function sesBirlestir(id, adet) {
  const c = await cfg();
  const r = await istemciApi(c, "/ses/birlestir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, adet }) }, 5 * 60 * 1000, "ses");
  if (!r || !r.ok || !r.sesB64 || !Array.isArray(r.sureler)) throw new Error("ffmpeg: ses birleştirme eksik döndü");
  const ham = atob(r.sesB64);
  const bayt = new Uint8Array(ham.length);
  for (let i = 0; i < ham.length; i++) bayt[i] = ham.charCodeAt(i);
  return { blob: new Blob([bayt], { type: "audio/mpeg" }), sureler: r.sureler.map(Number), toplam: r.toplam };
}

export async function yerelSes(metin, sesAdi) {
  const c = await cfg();
  const r = await api(c, "/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ metin, ses: sesAdi }),
  }, 10 * 60 * 1000);
  if (!r || !r.ok) throw new Error("ffmpeg: yerel TTS başarısız — " + ((r && r.hata) || "bilinmeyen"));
  if (!r.sesB64 || !r.srt) throw new Error("ffmpeg: yerel TTS eksik döndü (ses/srt yok)");
  // base64 → Blob. Ayrı bir .mp3 isteği YAPILMIYOR: indirme yöneticileri (IDM vb.) o isteği
  // kapıyor ve ses eklentiye hiç ulaşmıyordu.
  const ham = atob(r.sesB64);
  const bayt = new Uint8Array(ham.length);
  for (let i = 0; i < ham.length; i++) bayt[i] = ham.charCodeAt(i);
  const blob = new Blob([bayt], { type: "audio/mpeg" });
  if (!blob.size) throw new Error("ffmpeg: yerel TTS boş ses döndü");
  return { blob, url: r.url, srt: r.srt, sure: r.sure, kelime: r.kelime };
}
