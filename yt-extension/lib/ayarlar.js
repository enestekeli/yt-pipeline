// Ayar yazımı HER ZAMAN birleştirmedir.
//
// Ayarlar tek bir `ayarlar` anahtarında yaşıyor ama onu birden çok ekran yazıyor: Ayarlar sekmesi,
// Prompt Merkezi (ayarlar.promptlar), Gemini keşfi (ayarlar.gemini.gemListesi), prompt formatı
// (ayarlar.format). Bir ekran nesneyi sıfırdan kurup yazarsa, o ekranın tanımadığı üst seviye
// anahtarlar sessizce silinir — Ayarlar'da "Kaydet" demek, özenle düzenlenmiş tüm prompt
// şablonlarını silmek anlamına geliyordu.
//
// Kural: ekran YALNIZCA kendi bildiği alanları gönderir; geri kalan her şey korunur.

const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);

// --- Kanal profili: asıl kaynak DİSK, chrome.storage önbellek ---
//
// Bu fonksiyon SAF ve BAĞIMSIZ tutuluyor (bu dosyanın hiç import'u yok). Sebebi bir
// döngü: helper-istemci.js sunucu portunu okumak için state.ayarlar() çağırıyor; ayarlar
// da helper'dan gelseydi port'u okumak için port'a ihtiyaç olurdu. Ayrım şu:
//   - MAKİNE ayarı (ffmpeg.port, aktifKanal, gemini anahtarları) → chrome.storage'da kalır
//   - KANAL ayarı (format, promptlar) → diskte yaşar, buraya önbellekten uygulanır
// Böylece ağ katmanı ayarların üstünde değil, YANINDA duruyor.
//
// Profil yoksa (helper hiç çalışmamış, kanal seçilmemiş) yerel ayarlar aynen döner:
// kurulum helper'sız da açılabilmeli, yoksa ilk çalıştırmada hiçbir ekran yüklenmez.
// evidencePolicy ve evidenceSources burada: kanalUygula() bu listeden merge yapar.
// Listede olmayan bir alan profil içinde olsa bile ayarlar'a geçmez — ctx.evidencePolicy
// boş kalır ve research step autoAcquire/requireLiveWebResearch'i göremez.
// claude/flow/genaipro/ffmpeg (2026-10-22): "Bağlantılar ve format" bölümü de kanalın; formatta ve
// yeni profilde kaybolmasın, "Yükle" hepsini diskten doldursun. API anahtarları HARİÇ
// (secrets/anahtarlar.json, bkz. lib/anahtarlar.js) — profil önbelleğinde hiç bulunmazlar,
// birleştirme yerel değeri silmediği için uzantıdaki anahtar korunur. ffmpeg.port: her kanalın
// yardımcısı kendi portunda (bible-study 8766, bajo-el-versiculo 8768), port da kanalın.
export const KANAL_ALANLARI = ["format", "promptlar", "videoQuality", "youtube", "policies", "evidencePolicy", "evidenceSources",
  "claude", "flow", "genaipro", "ffmpeg", "karakterler", "telaffuz", "yerelTts"];

// Diske yazılan kanal bölümleri ("Diske kaydet" ve Bağlantılar "Kaydet"). Okuma önbellekleri
// (policies, evidence*, karakterler, telaffuz) diskte ayrı dosyalardan gelir, buradan yazılmaz.
export const KANAL_YAZILAN = ["format", "promptlar", "videoQuality", "youtube", "claude", "flow", "genaipro", "ffmpeg"];
const GIZLI = { genaipro: ["apiKey"], youtubeAnalytics: ["clientId", "clientSecret", "refreshToken", "accessToken"] };
// Diske gitmeyen çalışma önbellekleri: flow.referansCache = bu makinede Flow'a yüklenen stil
// referansının izi (adapters/flow.js ham depodan okur); kanal ayarı değil.
const ONBELLEK = { flow: ["referansCache"] };

// ayarlar → diske yazılacak kanal bölümleri (anahtarlar ayıklanmış).
export function kanalBolumleri(ayarlar, alanlar = KANAL_YAZILAN) {
  const out = {};
  for (const alan of alanlar) {
    const v = ayarlar && ayarlar[alan];
    if (v === undefined || v === null) continue;
    out[alan] = duzNesne(v) ? JSON.parse(JSON.stringify(v)) : v;
    for (const g of [...(GIZLI[alan] || []), ...(ONBELLEK[alan] || [])]) if (duzNesne(out[alan])) delete out[alan][g];
    if (duzNesne(out[alan]) && !Object.keys(out[alan]).length) delete out[alan];
  }
  return out;
}

export function kanalUygula(yerel) {
  const y = duzNesne(yerel) ? yerel : {};
  const profil = duzNesne(y.kanalOnbellek) ? y.kanalOnbellek : null;
  if (!profil) return y;
  const sonuc = { ...y };
  for (const alan of KANAL_ALANLARI) {
    if (profil[alan] === undefined) continue;
    // Disk kazanır ama yerel alanı SİLMEZ: diskte tanımsız bırakılan bir alt alan
    // (örn. ffmpeg preset'i) yerelde duruyorsa korunur.
    sonuc[alan] = birlestir(y[alan], profil[alan]);
  }
  return sonuc;
}

// `yeni`yi `eski`nin üstüne uygular. İç içe düz nesneler alan alan birleşir; dizi ve ilkel
// değerler olduğu gibi değiştirilir (yarı-güncellenmiş dizi ayarları anlamsız olurdu).
export function birlestir(eski, yeni) {
  const sonuc = duzNesne(eski) ? { ...eski } : {};
  if (!duzNesne(yeni)) return sonuc;
  for (const anahtar of Object.keys(yeni)) {
    const gelen = yeni[anahtar];
    if (gelen === undefined) continue; // "dokunma" demenin yolu
    sonuc[anahtar] = duzNesne(gelen) ? birlestir(sonuc[anahtar], gelen) : gelen;
  }
  return sonuc;
}
