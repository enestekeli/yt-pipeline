// Montaj — yerel FFmpeg yardımcısı.
// Medyaları tek büyük base64 JSON'a çevirmek yerine Blob olarak birer birer yollar. Helper kısa
// ömürlü Bearer token'ı yalnızca chrome-extension origin'ine verir; job hazırlama/tamamlama idempotenttir.

import * as gorseldb from "../lib/gorseldb.js";
import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as paralel from "../lib/paralel.js";

// Yardımcıya eşzamanlı yükleme sayısı. Hedef localhost; sınır ağ nezaketi için değil,
// bellekte aynı anda tutulan Blob sayısını (her biri ~1 MB) makul tutmak için.
const YUKLEME_ESZAMANLI = 4;

let yetkiToken = null;

// Canlı montaj ilerlemesi — popup bunu okuyup iş kartında gösterir (montaj yapılıyor mu belli olsun).
async function ilerleme(jobId, obj) {
  try { await chrome.storage.local.set({ montajDurum: Object.assign({ jobId, ts: Date.now() }, obj) }); } catch (e) {}
}
export async function ilerlemeTemizle() {
  try { await chrome.storage.local.remove("montajDurum"); } catch (e) {}
}

// Süren render'ı yarıda kes. Operatör altyazı stilini değiştirmek isteyince kullanılır;
// helper ffmpeg süreçlerini öldürür ve yarım .part dosyasını siler (mevcut MP4 korunur).
// Render zaten bittiyse/başlamadıysa sessizce başarılı döner — çağıran tarafta özel durum yok.
export async function iptal() {
  const { montajDurum = null } = await chrome.storage.local.get("montajDurum");
  const isId = montajDurum && montajDurum.isId;
  if (!/^[a-f0-9]{32}$/.test(String(isId || ""))) return { ok: true, aktifDegildi: true };
  const c = await cfg();
  return await api(c, "/montaj/" + isId + "/iptal", { method: "POST" }, 10000);
}

async function cfg() {
  const a = await state.ayarlar();
  return (a.ffmpeg) || {};
}

function taban(c) {
  return "http://127.0.0.1:" + ((c && c.port) || 8765);
}

async function zamanliFetch(url, secenekler, timeoutMs) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...(secenekler || {}), signal: controller.signal }); }
  finally { clearTimeout(t); }
}

async function tokenAl(c) {
  let r;
  try { r = await zamanliFetch(taban(c) + "/session", { method: "GET", cache: "no-store" }, 8000); }
  catch (e) { throw new Error("oturum: ffmpeg yardımcısına bağlanılamadı (server.js açık mı?)"); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error("ffmpeg yardımcı yetkilendirmesi başarısız: " + (j.hata || ("HTTP " + r.status)));
  yetkiToken = j.token;
  return yetkiToken;
}

async function api(c, yol, secenekler = {}, timeoutMs = 60000) {
  for (let deneme = 0; deneme < 2; deneme++) {
    const token = yetkiToken || await tokenAl(c);
    const headers = new Headers(secenekler.headers || {});
    headers.set("Authorization", "Bearer " + token);
    let r;
    try { r = await zamanliFetch(taban(c) + yol, { ...secenekler, headers }, timeoutMs); }
    catch (e) {
      if (e && e.name === "AbortError") throw new Error("ffmpeg: yardımcı isteği zaman aşımı (iş idempotent olarak tekrar kontrol edilecek)");
      throw new Error("oturum: ffmpeg yardımcısına bağlantı koptu — " + String((e && e.message) || e));
    }
    if (r.status === 401 && deneme === 0) { yetkiToken = null; continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error("ffmpeg: " + (j.hata || ("HTTP " + r.status)));
    return j;
  }
  throw new Error("ffmpeg: yardımcı yetkilendirmesi yenilenemedi");
}

export async function saglik() {
  const c = await cfg();
  try {
    const r = await zamanliFetch(taban(c) + "/health", { method: "GET", cache: "no-store" }, 5000);
    if (!r.ok) return { ok: false, hata: "HTTP " + r.status };
    return await r.json();
  } catch (e) {
    return { ok: false, hata: "yardımcı kapalı (server.js açık mı?)" };
  }
}

async function blobYukle(c, isId, yol, blob) {
  return api(c, "/montaj/" + isId + "/" + yol, {
    method: "POST",
    headers: { "Content-Type": blob.type || "application/octet-stream" },
    body: blob
  }, 120000);
}

// jobId'nin görsellerini + sesini + altyazısını yardımcıya aktar → doğrulanmış MP4 dosya yolu.
// gen: job.image_generation (null=legacy, 0+=generation-based). Sadece aktif gen okunur.
export async function montajla(jobId, gen, altyaziSrt, ekAyar, beklenenGorselSayisi, haricIndeksler, renderAnahtari, scenePlan) {
  const c = await cfg();
  const kayitlar = await gorseldb.jobGorselleri(jobId, gen);
  const { gorseller, sesler } = gorseldb.montajMedyaSeti(kayitlar, beklenenGorselSayisi, "ffmpeg", haricIndeksler);
  if (!gorseller.length) throw new Error("ffmpeg: dizecek görsel yok (IndexedDB boş)");
  if (!sesler.length) throw new Error("ffmpeg: ses dosyası yok");

  await ilerleme(jobId, { asama: "hazirlaniyor", toplam: gorseller.length, gonderilen: 0 });
  const s = await saglik();
  if (!s || !s.ok) throw new Error("oturum: ffmpeg yardımcısı çalışmıyor — ffmpeg-helper/start.bat dosyasını çalıştır");
  if (s.ffmpeg === false) throw new Error("ffmpeg yardımcıda ffmpeg bulunamadı — winget install Gyan.FFmpeg");

  const ayar = Object.assign(
    { genislik: 1920, yukseklik: 1080, fps: 30, zoom: true, zoomHedef: 1.4, gecis: true, gecisSuresi: 0.7 },
    (c.ayar || {}), (ekAyar || {})
    // altyaziStili: background.js'den ekAyar içinde gelir (job.altyazi_stili || classic/none)
  );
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
  await ilerleme(jobId, { asama: "yukleniyor", toplam: gorseller.length, gonderilen });
  await log.bilgi("FFMPEG_MONTAJ", `${gorseller.length} görsel + ses yardımcıya gönderiliyor`, { jobId });
  // Yükleme localhost'a gidiyor: oran limiti yok, darboğaz istek gidiş-dönüşü ve disk yazımı.
  // Tek tek göndermek 82 dosyada bu beklemeleri topluyordu. Helper eşzamanlı yüklemeye hazır —
  // aktifYuklemeler kilidi HEDEF DOSYA başına, farklı indeksler birbirini engellemez.
  const eksikler = gorseller.map((g, i) => i).filter((i) => !yuklu[i]);
  await paralel.havuz(eksikler, YUKLEME_ESZAMANLI, async (i) => {
    await blobYukle(c, isId, "gorsel/" + i, gorseller[i].blob);
    gonderilen++;
    if (gonderilen % 5 === 0 || gonderilen === gorseller.length) await ilerleme(jobId, { asama: "yukleniyor", toplam: gorseller.length, gonderilen });
  });
  if (!hazirlik.ses) await blobYukle(c, isId, "ses", sesler[0].blob);

  // Render uzun sürebilir. Bağlantı/worker kopsa bile helper job kilidini ve atomik çıktıyı korur;
  // sonraki tik /hazirla üzerinden tamamlanmış dosyayı bulur veya aynı render'a katılır.
  // isId ilerleme kaydına yazılır: "render'ı durdur" komutu ayrı bir mesaj handler'ından
  // gelir ve buradaki yerel değişkeni göremez — helper'a hangi işi iptal edeceğini söylemeli.
  await ilerleme(jobId, { asama: "render", yuzde: 0, isId, toplam: gorseller.length, gonderilen: gorseller.length });
  await log.bilgi("FFMPEG_MONTAJ", "tüm parçalar gönderildi → ffmpeg render başladı (zoom + 0,7 sn Karıştır geçişi + altyazı + ses, ~1-3 dk)", { jobId });

  // Render ilerlemesini her 3 saniyede bir helper'dan sorgula; montajDurum'a yaz.
  const pollerInterval = setInterval(async () => {
    try {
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
    yenidenKullanildi: sonuc.yenidenKullanildi === true
  };
}
