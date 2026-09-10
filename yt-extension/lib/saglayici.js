// Adım → sağlayıcı yönlendirmesi (Faz 1).
//
// Amaç: aynı adımı güvenilir sağlayıcılar arasında yönlendirmek.
//
// KİLİTLİ ADIMLAR: konu bulma ve başlık, claude.ai PROJESİNDEKİ geçmiş video arşivine
// dayanıyor ("bu projedeki tüm başlıklarımı analiz et"). Gemini yolunda bunun güvenilir
// karşılığı yok; seçenek sunmak talimatı sessizce boşa düşürür.
// Kilit, seçenek sunup bozmaktan iyi: arayüzde sebebiyle birlikte gösterilir.

import * as state from "./state.js";

export const SAGLAYICILAR = ["claude", "gemini"];

// Değiştirilebilir adımlar. `varsayilan` mevcut davranışı birebir korur — ayar yoksa
// sistem bugünkü gibi çalışır.
export const ADIMLAR = {
  konu:      { ad: "Konu bulma",       varsayilan: "claude", saglayicilar: ["claude"] },
  senaryo:   { ad: "Senaryo yazımı",   varsayilan: "claude", saglayicilar: ["claude", "gemini"] },
  kalite:    { ad: "Kalite kontrolü",  varsayilan: "gemini", saglayicilar: ["gemini", "claude"] },
  baslik:    { ad: "Başlık üretimi",   varsayilan: "claude", saglayicilar: ["claude"] },
  scenePlan: { ad: "Sahne planı",      varsayilan: "claude", saglayicilar: ["claude"] },
  aciklama:  { ad: "Video açıklaması", varsayilan: "gemini", saglayicilar: ["gemini", "claude"] },
};

// Neden kilitli olduğu arayüzde gösterilir — "seçenek yok" demek yetmez, sebebi gerekir.
export const KILITLI_ADIMLAR = {
  // v0.32.2'de kilitlendi. Prompt "projeye eklediğim referans görselleri analiz et" diyor
  // ve stil (grain, sepia, ışık, dönem) oradan geliyor. Claude istekleri projectUuid ile
  // proje bağlamında açılıyor; Gemini'ye o görseller HİÇ gitmiyor. Çökme üretmez —
  // SESSİZ KALİTE KAYBI üretir, yani konu/başlığı kilitleme sebebimizle aynı sınıf.
  // Açılabilmesi için önce referans stilinin sağlayıcıdan bağımsız bir "stil profili"ne
  // (dönem, palet, grain, ışık, kompozisyon) çıkarılması gerekir; o zaman iki sağlayıcı
  // da aynı bilgiyi metin olarak alır.
  gorselPrompt: { ad: "Görsel promptları", saglayici: "claude", sebep: "prompt, claude.ai projesindeki referans görsellerin stilini kullanıyor" },
};

// Prompt anahtarı → yönlendirme adımı. Prompt Merkezi "bu prompt kime gidiyor" derken
// STATİK metadata yazıyordu ("Gemini kalite kontrolü"); yönlendirme geldikten sonra o
// metin yalan söylemeye başladı — kaliteyi Claude'a alsan bile "Gemini" yazıyordu.
// Artık ekran hedefi buradan, gerçek yönlendirmeden okuyor.
export const PROMPT_ADIM = {
  konu: "konu",
  konuYenile: "konu",
  senaryo: "senaryo",
  baslik: "baslik",
  gorsel: "gorselPrompt",
  geminiKontrol: "kalite",
  aciklama: "aciklama",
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
// (Şu an tek sarmalayıcı Gemini görsel promptundaydı; gorselPrompt Claude'a kilitlendiği
// için devre dışı, ama kilit kalkarsa imza hazır olsun diye kayıt duruyor.)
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
