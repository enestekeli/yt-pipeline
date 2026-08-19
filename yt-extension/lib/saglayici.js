// Adım → sağlayıcı yönlendirmesi (Faz 1).
//
// Amaç: aynı adımı Claude ya da Gemini'ye verebilmek. Model seçimi YOK — iki sağlayıcı da
// web oturumu üzerinden sürülüyor ve model listesi web uygulamasının verdiğiyle sınırlı;
// dropdown açmak esneklik değil kırılganlık olurdu.
//
// KİLİTLİ ADIMLAR: konu bulma ve başlık, claude.ai PROJESİNDEKİ geçmiş video arşivine
// dayanıyor ("bu projedeki tüm başlıklarımı analiz et"). Gemini'de karşılığı yok; seçenek
// sunmak talimatı sessizce boşa düşürür. Başlık v0.31.32'de tam bu yüzden Gemini'den
// Claude'a taşındı — müşteri "projedeki başlıkları analiz etmediğini gördüm" demişti.
// Kilit, seçenek sunup bozmaktan iyi: arayüzde sebebiyle birlikte gösterilir.

import * as state from "./state.js";

export const SAGLAYICILAR = ["claude", "gemini"];

// Değiştirilebilir adımlar. `varsayilan` mevcut davranışı birebir korur — ayar yoksa
// sistem bugünkü gibi çalışır.
export const ADIMLAR = {
  senaryo:      { ad: "Senaryo yazımı",      varsayilan: "claude" },
  kalite:       { ad: "Kalite kontrolü",     varsayilan: "gemini" },
  gorselPrompt: { ad: "Görsel promptları",   varsayilan: "claude" },
  scenePlan:    { ad: "Sahne planı",         varsayilan: "claude" },
  aciklama:     { ad: "Video açıklaması",    varsayilan: "gemini" },
};

// Neden kilitli olduğu arayüzde gösterilir — "seçenek yok" demek yetmez, sebebi gerekir.
export const KILITLI_ADIMLAR = {
  konu:   { ad: "Konu bulma", saglayici: "claude", sebep: "claude.ai projesindeki kanal arşivini analiz ediyor" },
  baslik: { ad: "Başlık üretimi", saglayici: "claude", sebep: "claude.ai projesindeki geçmiş başlıkları analiz ediyor" },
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
  return s === "claude" ? "Claude" : "Gemini";
}

export async function saglayiciAl(adim) {
  const tanim = ADIMLAR[adim];
  if (!tanim) {
    const kilit = KILITLI_ADIMLAR[adim];
    if (kilit) return kilit.saglayici;
    throw new Error("bilinmeyen adım: " + adim);
  }
  const secilen = ((await state.ayarlar()).saglayicilar || {})[adim];
  return SAGLAYICILAR.includes(secilen) ? secilen : tanim.varsayilan;
}

// Tüm adımların çözülmüş hâli — ekranlar ve telemetri için.
export async function tumSaglayicilar() {
  const ayar = (await state.ayarlar()).saglayicilar || {};
  const out = {};
  for (const [anahtar, tanim] of Object.entries(ADIMLAR)) {
    const s = ayar[anahtar];
    out[anahtar] = SAGLAYICILAR.includes(s) ? s : tanim.varsayilan;
  }
  return out;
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
