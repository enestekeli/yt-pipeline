// CapCut export çıktısını yakala ve DOĞRULA.
//
// CapCut'ın Windows'ta headless render API'si yok; operatör Export'a basıyor. Ama çıktıyı
// PROJE ADIYLA kaydediyor — proje adını biz belirlediğimiz için dosyayı otomatik bulabiliyoruz.
// Böylece tek manuel adım gerçekten tek tuş kalıyor, UI otomasyonuna girmiyoruz.
//
// İki kırılgan nokta var, ikisi de burada karşılanıyor:
//   1. KLASÖR: export klasörünü operatör seçiyor (CapCut son seçimi hatırlıyor). Tek klasöre
//      zorlamak yerine aday klasörler taranıyor.
//   2. YAZIM SÜRESİ: dosya görünür olması bitmiş olması demek değil. Boyut iki ardışık
//      yoklamada aynı kalmadan doğrulamaya geçilmiyor.
//
// Doğrulama şart, çünkü export ayarlarını operatör seçiyor: CapCut varsayılanı 720p'ye
// düşürebiliyor ve kuyrukta birden çok iş varken YANLIŞ projeyi export etmek çok olası.
// Ad eşleşmesi tek başına yetmez — çözünürlük/fps/süre de tutmalı.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const SURE_TOLERANS_SN = 0.5;   // export edilen video planla bu kadar oynayabilir
const FPS_TOLERANS = 0.5;

// CapCut'ın varsayılan olarak kaydettiği yerler + operatörün ayarla ekleyebildikleri.
function adayKlasorler(ekKlasorler = []) {
  const ev = os.homedir();
  return [
    ...(Array.isArray(ekKlasorler) ? ekKlasorler : []),
    path.join(ev, "Desktop"),
    path.join(ev, "Masaüstü"),
    path.join(ev, "Videos"),
    path.join(ev, "Videolar"),
    path.join(ev, "Downloads"),
    path.join(ev, "İndirilenler"),
  ].filter((d) => { try { return fs.statSync(d).isDirectory(); } catch (e) { return false; } });
}

// Aynı adda dosya varsa CapCut " (1)" ekliyor → en YENİ eşleşme alınır.
function ciktiBul(projeAdi, ekKlasorler = []) {
  const desen = new RegExp("^" + projeAdi.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?: \\(\\d+\\))?\\.mp4$", "i");
  let enYeni = null;
  for (const dizin of adayKlasorler(ekKlasorler)) {
    let adlar = [];
    try { adlar = fs.readdirSync(dizin); } catch (e) { continue; }
    for (const ad of adlar) {
      if (!desen.test(ad)) continue;
      const tam = path.join(dizin, ad);
      let st;
      try { st = fs.statSync(tam); } catch (e) { continue; }
      if (!st.isFile() || st.size === 0) continue;
      if (!enYeni || st.mtimeMs > enYeni.mtimeMs) enYeni = { dosya: tam, boyut: st.size, mtimeMs: st.mtimeMs };
    }
  }
  return enYeni;
}

// ffprobe çıktısını beklenen değerlerle karşılaştır. Dönen liste BOŞSA çıktı kabul edilir.
function ciktiyiDenetle(bilgi, beklenen) {
  const h = [];
  const akislar = (bilgi && bilgi.streams) || [];
  const video = akislar.find((s) => s.codec_type === "video");
  const ses = akislar.find((s) => s.codec_type === "audio");
  if (!video) h.push("video akışı yok");
  if (!ses) h.push("ses akışı yok");
  if (video && beklenen.genislik && Number(video.width) !== Number(beklenen.genislik)) {
    h.push(`çözünürlük ${video.width}x${video.height}, beklenen ${beklenen.genislik}x${beklenen.yukseklik}`);
  } else if (video && beklenen.yukseklik && Number(video.height) !== Number(beklenen.yukseklik)) {
    h.push(`çözünürlük ${video.width}x${video.height}, beklenen ${beklenen.genislik}x${beklenen.yukseklik}`);
  }
  if (video && beklenen.fps) {
    const [pay, payda] = String(video.r_frame_rate || "0/1").split("/");
    const fps = Number(payda) ? Number(pay) / Number(payda) : 0;
    if (Math.abs(fps - Number(beklenen.fps)) > FPS_TOLERANS) h.push(`${fps.toFixed(2)} fps, beklenen ${beklenen.fps}`);
  }
  const sure = Number((bilgi && bilgi.format && bilgi.format.duration) || 0);
  if (beklenen.sure && Math.abs(sure - Number(beklenen.sure)) > SURE_TOLERANS_SN) {
    // Kuyrukta birden çok iş varken yanlış projeyi export etmenin tek belirtisi bu olabilir:
    // ad, çözünürlük ve fps tutar ama süre tutmaz.
    h.push(`süre ${sure.toFixed(1)} sn, beklenen ${Number(beklenen.sure).toFixed(1)} sn (±${SURE_TOLERANS_SN})`);
  }
  return h;
}

// Tek yoklama. `onceki` bir önceki yoklamanın {dosya, boyut} kaydı (çağıran saklar).
// Dönen durum: bekleniyor | yaziliyor | gecersiz | hazir
async function durumSorgula({ projeAdi, beklenen, ekKlasorler, ffprobeJson, onceki }) {
  const bulunan = ciktiBul(projeAdi, ekKlasorler);
  if (!bulunan) return { durum: "bekleniyor", iz: null };

  // Dosya hâlâ yazılıyor olabilir: boyut sabitlenene kadar doğrulama yapma.
  const iz = { dosya: bulunan.dosya, boyut: bulunan.boyut };
  if (!onceki || onceki.dosya !== bulunan.dosya || onceki.boyut !== bulunan.boyut) {
    return { durum: "yaziliyor", iz, dosya: bulunan.dosya, boyut: bulunan.boyut };
  }

  let bilgi = null;
  try { bilgi = await ffprobeJson(bulunan.dosya); } catch (e) { bilgi = null; }
  if (!bilgi) return { durum: "yaziliyor", iz, dosya: bulunan.dosya, boyut: bulunan.boyut };

  const hatalar = ciktiyiDenetle(bilgi, beklenen || {});
  if (hatalar.length) return { durum: "gecersiz", iz, dosya: bulunan.dosya, hatalar };
  return { durum: "hazir", iz, dosya: bulunan.dosya, boyut: bulunan.boyut };
}

module.exports = { adayKlasorler, ciktiBul, ciktiyiDenetle, durumSorgula, SURE_TOLERANS_SN, FPS_TOLERANS };
