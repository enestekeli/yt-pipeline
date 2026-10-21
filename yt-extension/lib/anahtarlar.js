// API anahtarları: tek kaynak DİSK (kanallar/<kanal>/secrets/anahtarlar.json), chrome.storage önbellek.
//
// Neden (2026-10-22): format ya da klasör taşıma sonrası chrome.storage boş başlıyor ve anahtarlar
// kayboluyordu. Artık:
//   · Açılışta (ve kanal yüklenince) anahtarlar yardımcıdan okunur, uzantının önbelleğine yazılır;
//     disk kazanır.
//   · Diskte dosya yoksa uzantıdaki mevcut anahtarlar BİR KEZ diske taşınır.
//   · Dashboard'da girilen anahtar diske de yazılır. Yalnız DOLU alanlar gider: yardımcı kapalıyken
//     açılan ekranda boş görünen alan kaydedilince diskteki anahtarı silmesin.
// Yardımcının ucu yalnız sabit uzantı kimliği + oturum jetonuna cevap verir; MCP bu dosyaya erişemez.
// Anahtar değerleri hiçbir kayda yazılmaz (log.gizliKaydet maskeler).

import * as state from "./state.js";
import * as log from "./log.js";
import * as kanalIstemci from "./kanal-istemci.js";

export const GIZLI_ALANLAR = Object.freeze({ genaipro: ["apiKey"], youtubeAnalytics: ["clientId", "clientSecret", "refreshToken"] });
// Maskelemede bunlar da aranır (diske yazılmaz ama kayıtta görünmemeli).
const MASKE_EK = { youtubeAnalytics: ["accessToken"] };

const dolu = (v) => typeof v === "string" && v.trim() !== "";

// Ayarlardaki dolu anahtar alanları, disk biçiminde.
export function ayardanCikar(ayarlar) {
  const out = {};
  for (const [grup, alanlar] of Object.entries(GIZLI_ALANLAR)) {
    const g = ayarlar && ayarlar[grup];
    if (!g || typeof g !== "object") continue;
    for (const alan of alanlar) if (dolu(g[alan])) { out[grup] = out[grup] || {}; out[grup][alan] = g[alan].trim(); }
  }
  return out;
}

// Diskteki değerler ayarlardan farklıysa uygulanacak yama; fark yoksa null.
export function diskiUygula(ayarlar, disk) {
  const yama = {};
  for (const [grup, alanlar] of Object.entries(GIZLI_ALANLAR)) {
    const d = disk && disk[grup];
    if (!d || typeof d !== "object") continue;
    for (const alan of alanlar) {
      if (!dolu(d[alan])) continue;
      const yerel = ayarlar && ayarlar[grup] && ayarlar[grup][alan];
      if (yerel !== d[alan]) { yama[grup] = yama[grup] || {}; yama[grup][alan] = d[alan]; }
    }
  }
  return Object.keys(yama).length ? yama : null;
}

export function yamadaGizliVar(yama) {
  return Object.entries(GIZLI_ALANLAR).some(([grup, alanlar]) =>
    yama && yama[grup] && typeof yama[grup] === "object" && alanlar.some((a) => Object.prototype.hasOwnProperty.call(yama[grup], a)));
}

export function gizliDegerler(ayarlar) {
  const out = [];
  for (const [grup, alanlar] of Object.entries(GIZLI_ALANLAR)) {
    for (const alan of [...alanlar, ...(MASKE_EK[grup] || [])]) {
      const v = ayarlar && ayarlar[grup] && ayarlar[grup][alan];
      if (dolu(v) && v.trim().length >= 8) out.push(v.trim());
    }
  }
  return out;
}

async function maskeyiTazele() {
  try { log.gizliKaydet(gizliDegerler(await state.ayarlar())); } catch (e) { /* maskeleme isteğe bağlı değil ama depo okunamazsa yapılacak bir şey yok */ }
}

// Açılışta / kanal yüklenince. Hata yutulur (uyarı düşer): anahtarlar önbellekte durmaya devam eder.
export async function senkronEt(kanal = null) {
  const k = String(kanal || (await kanalIstemci.aktifKanal()) || "").trim();
  await maskeyiTazele();
  if (!k) return { durum: "kanal yok" };
  let r;
  try { r = await kanalIstemci.anahtarlariAl(k); }
  catch (e) {
    await log.uyari("ANAHTAR", "anahtarlar diskten alınamadı, uzantıdaki kopya kullanılıyor: " + String((e && e.message) || e));
    return { durum: "hata" };
  }
  const ayarlar = await state.ayarlar();
  if (r.var) {
    const yama = diskiUygula(ayarlar, r.anahtarlar);
    if (yama) {
      await state.ayarPatch(yama);
      await log.bilgi("ANAHTAR", "anahtarlar diskten yüklendi: " + Object.keys(yama).join(", "));
    }
    await maskeyiTazele();
    return { durum: yama ? "diskten" : "ayni" };
  }
  const yerel = ayardanCikar(ayarlar);
  if (!Object.keys(yerel).length) return { durum: "bos" };
  await kanalIstemci.anahtarlariYaz(k, yerel);
  await log.bilgi("ANAHTAR", "uzantıdaki anahtarlar diske taşındı (secrets/anahtarlar.json): " + Object.keys(yerel).join(", "));
  return { durum: "tasindi" };
}

// Dashboard kaydından sonra: yamadaki DOLU anahtar alanları diske.
export async function diskeYaz(yama) {
  await maskeyiTazele();
  const veri = ayardanCikar(yama || {});
  if (!Object.keys(veri).length) return { durum: "bos" };
  const k = String((await kanalIstemci.aktifKanal()) || "").trim();
  if (!k) return { durum: "kanal yok" };
  await kanalIstemci.anahtarlariYaz(k, veri);
  return { durum: "yazildi", gruplar: Object.keys(veri) };
}
