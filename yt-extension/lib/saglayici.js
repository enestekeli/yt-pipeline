// Adım → sağlayıcı yönlendirmesi (Faz 1).
//
// Amaç: aynı adımı güvenilir sağlayıcılar arasında yönlendirmek.
//
// Bazı adımlar sağlayıcı listesiyle daraltılabilir. Daraltma kanal kimliği değil,
// mevcut otomasyon kabiliyeti yüzündendir; kanal özelindeki metinler ayarlardan ve kanal
// klasöründen gelir.

import * as state from "./state.js";

export const SAGLAYICILAR = ["claude", "gemini"];

// Sağlayıcı değil, "bu adım çalışmasın" seçimi. Yalnız atlanabilen adımların listesinde yer alır.
export const KAPALI = "kapali";

// Değiştirilebilir adımlar. `varsayilan` mevcut davranışı birebir korur — ayar yoksa
// sistem bugünkü gibi çalışır.
export const ADIMLAR = {
  konu:      { ad: "Konu bulma",       varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  research:  { ad: "Araştırma",        varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  narrative: { ad: "Anlatı planı",      varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  senaryo:   { ad: "Senaryo yazımı",   varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  // "kapali": adım sağlayıcıya gitmeden geçer (quality-step). Ayar canlı okunduğu için workflow'u
  // quality'yi pinlemiş eski işler de takılmadan geçer (operatör kararı 2026-09-29).
  kalite:    { ad: "Kalite kontrolü",  varsayilan: "gemini", saglayicilar: ["gemini", "claude", KAPALI] },
  baslik:    { ad: "Başlık üretimi",   varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  scenePlan: { ad: "Sahne planı",      varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  gorselPrompt: { ad: "Görsel promptları", varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  aciklama:  { ad: "Video açıklaması", varsayilan: "gemini", saglayicilar: ["gemini", "claude"] },
  shorts:    { ad: "Shorts metinleri", varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
};

// Neden kilitli olduğu arayüzde gösterilir — "seçenek yok" demek yetmez, sebebi gerekir.
// Şu an boş. Görsel prompt kilidi kaldırıldı çünkü stil referansı artık Claude projesinden
// değil aktif kanal klasöründen Flow tarafında okunuyor.
export const KILITLI_ADIMLAR = {};

// Prompt anahtarı → yönlendirme adımı. Prompt Merkezi "bu prompt kime gidiyor" derken
// STATİK metadata yazıyordu ("Gemini kalite kontrolü"); yönlendirme geldikten sonra o
// metin yalan söylemeye başladı — kaliteyi Claude'a alsan bile "Gemini" yazıyordu.
// Artık ekran hedefi buradan, gerçek yönlendirmeden okuyor.
export const PROMPT_ADIM = {
  konu: "konu",
  konuYenile: "konu",
  // Kanıt edinimi research adımının A fazı — ayrı bir workflow adımı değil, bu yüzden
  // aynı "research" yönlendirmesine bağlı. Prompt Merkezi hedefi buradan okuyor.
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
  if (saglayiciAdi === "gemini") return "Gemini";
  if (saglayiciAdi === KAPALI) return "Kapalı";
  return String(saglayiciAdi || "");
}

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

// Sağlayıcıya özgü sarmalayıcılar: Prompt Merkezi şablonunda GÖRÜNMEYEN ama isteğe
// giren metinler. Telemetri imzasına girmezlerse, biri sarmalayıcıyı değiştirdiğinde
// prompt sürümü aynı görünür ve çıktı farklı olur — karşılaştırma yalan söyler.
//
// Kural: yeni bir sağlayıcı sarmalayıcısı eklenirse BURAYA da bir satır eklenmeli.
// (Şu an tek sarmalayıcı Gemini görsel promptunda; imza telemetriye girer.)
const SARMALAYICILAR = {
  "gemini:gorselPrompt": "metin-blogu-onek-v1",
};

export function sarmalayiciImzasi(saglayiciAdi, adim) {
  return SARMALAYICILAR[saglayiciAdi + ":" + adim] || "";
}

// Sağlayıcının GERÇEKTE kullandığı model. Deney birimi "provider + model + prompt"
// olduğu için telemetri bunu tutmalı; yalnızca provider kaydetmek ileride
// "model A mı B mi daha iyi" sorusunu cevapsız bırakır.
export async function modelAl(saglayiciAdi) {
  const a = await state.ayarlar();
  if (saglayiciAdi === "claude") return (a.claude && a.claude.model) || "claude-sonnet-5";
  // Gemini'de model, yakalanmış bir header ile seçiliyor; yoksa hesabın varsayılanı.
  const h = a.gemini && a.gemini.modelHeader;
  return h ? "header:" + String(h).slice(0, 24) : "varsayilan";
}

// Metni yazan model kendi metnini denetlerse ikinci göz olmanın değeri kaybolur.
// Engellemiyoruz — operatörün kararı — ama uyarıyoruz.
export function kaliteUyarisi(secimler) {
  if (!secimler) return null;
  if (secimler.senaryo && secimler.kalite && secimler.senaryo === secimler.kalite) {
    return `Kalite kontrolünü metni yazan sağlayıcı yapıyor (${secimler.kalite}). ` +
      "Model kendi metnini denetlediğinde bulguları zayıflar; farklı sağlayıcı önerilir.";
  }
  return null;
}
