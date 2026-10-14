// Adım → sağlayıcı yönlendirmesi.
//
// Tek sağlayıcı var: Claude. Gemini yolu 2026-10-14'te tamamen kaldırıldı (operatör kararı:
// her şeyi Claude üretsin; kalite kontrolünde "kapalı" seçeneği de yok). Yapı korunuyor çünkü
// telemetri (adım + sağlayıcı + model) ve Prompt Merkezi'nin "kime gidiyor" bilgisi buradan okunuyor.

import * as state from "./state.js";

export const SAGLAYICILAR = ["claude"];

export const ADIMLAR = {
  konu:      { ad: "Konu bulma",       varsayilan: "claude", saglayicilar: ["claude"] },
  research:  { ad: "Araştırma",        varsayilan: "claude", saglayicilar: ["claude"] },
  narrative: { ad: "Anlatı planı",      varsayilan: "claude", saglayicilar: ["claude"] },
  senaryo:   { ad: "Senaryo yazımı",   varsayilan: "claude", saglayicilar: ["claude"] },
  // Kalite kontrolü de yalnız Claude: "kapalı" seçeneği 2026-10-14'te kaldırıldı (operatör kararı).
  kalite:    { ad: "Kalite kontrolü",  varsayilan: "claude", saglayicilar: ["claude"] },
  baslik:    { ad: "Başlık üretimi",   varsayilan: "claude", saglayicilar: ["claude"] },
  scenePlan: { ad: "Sahne planı",      varsayilan: "claude", saglayicilar: ["claude"] },
  gorselPrompt: { ad: "Görsel promptları", varsayilan: "claude", saglayicilar: ["claude"] },
  aciklama:  { ad: "Video açıklaması", varsayilan: "claude", saglayicilar: ["claude"] },
  shorts:    { ad: "Shorts metinleri", varsayilan: "claude", saglayicilar: ["claude"] },
};

// Neden kilitli olduğu arayüzde gösterilir — "seçenek yok" demek yetmez, sebebi gerekir. Şu an boş.
export const KILITLI_ADIMLAR = {};

// Prompt anahtarı → yönlendirme adımı. Prompt Merkezi "bu prompt kime gidiyor" bilgisini
// statik metadata'dan değil buradan okur. (geminiKontrol: tarihsel prompt anahtarı; kalite adımı.)
export const PROMPT_ADIM = {
  konu: "konu",
  konuYenile: "konu",
  // Kanıt edinimi research adımının A fazı — ayrı bir workflow adımı değil.
  evidenceAcquisition: "research",
  research: "research",
  narrative: "narrative",
  senaryo: "senaryo",
  baslik: "baslik",
  gorsel: "gorselPrompt",
  geminiKontrol: "kalite",
  aciklama: "aciklama",
  shorts: "shorts",
  shortsDenetim: "shorts",
};

// Bir prompt şablonunun GERÇEKTE hangi sağlayıcıya gittiği.
export async function promptHedefi(promptAnahtari) {
  const adim = PROMPT_ADIM[promptAnahtari];
  if (!adim) return "";
  const s = await saglayiciAl(adim);
  return saglayiciEtiketi(s);
}

export function saglayiciEtiketi(saglayiciAdi) {
  if (saglayiciAdi === "claude") return "Claude";
  return String(saglayiciAdi || "");
}

// Tanınmayan seçim (ör. eski kanal profilinde kalmış "gemini") varsayılana, yani Claude'a düşer.
export async function saglayiciAl(adim) {
  const tanim = ADIMLAR[adim];
  if (!tanim) {
    const kilit = KILITLI_ADIMLAR[adim];
    if (kilit) return kilit.saglayici;
    throw new Error("bilinmeyen adım: " + adim);
  }
  const secilen = ((await state.ayarlar()).saglayicilar || {})[adim];
  const izinli = tanim.saglayicilar || SAGLAYICILAR;
  return izinli.includes(secilen) ? secilen : tanim.varsayilan;
}

// Tüm adımların çözülmüş hâli — ekranlar ve telemetri için.
export async function tumSaglayicilar() {
  const ayar = (await state.ayarlar()).saglayicilar || {};
  const out = {};
  for (const [anahtar, tanim] of Object.entries(ADIMLAR)) {
    const s = ayar[anahtar];
    const izinli = tanim.saglayicilar || SAGLAYICILAR;
    out[anahtar] = izinli.includes(s) ? s : tanim.varsayilan;
  }
  return out;
}

// Sağlayıcıya özgü sarmalayıcılar: Prompt Merkezi şablonunda GÖRÜNMEYEN ama isteğe giren
// metinler. Telemetri imzasına girer; yeni bir sarmalayıcı eklenirse BURAYA da satır gelmeli.
// Şu an yok (tek sarmalayıcı Gemini görsel promptundaydı, onunla birlikte gitti).
const SARMALAYICILAR = {};

export function sarmalayiciImzasi(saglayiciAdi, adim) {
  return SARMALAYICILAR[saglayiciAdi + ":" + adim] || "";
}

// Sağlayıcının GERÇEKTE kullandığı model. Deney birimi "provider + model + prompt".
export async function modelAl(saglayiciAdi) {
  const a = await state.ayarlar();
  if (saglayiciAdi === "claude") return (a.claude && a.claude.model) || "claude-sonnet-5";
  return "";
}
