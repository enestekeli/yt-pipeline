// Kanal formatı (uzun-form anlatı videosu). Ayarlardan geçersiz kılınabilir.
//
// claude.js içinde yaşıyordu; Faz 1'de aynı adımları Gemini de yapabildiği için ortak
// yere taşındı. İki adapter'ın ayrı varsayılan tutması, format değişince birinin
// eskide kalması demekti.
//
// BURASI KANAL DİLİNİN TEK VARSAYILANI. Ekranlar bu nesneyi import eder, kendi
// kopyasını yazmaz: "Almanca" üç ayrı yerde sabitken kanal İngilizceye geçtiğinde
// ayar kutusu boş bırakılan her yol sessizce eski dile düşüyordu.

import * as state from "./state.js";

export const VARSAYILAN = {
  dil: "İngilizce",
  kelimeMin: 3400,
  kelimeMax: 4000,
  gorselAdet: 45 // ~24 dk metin için: her görsel ~30-35 sn ekranda
};

export async function formatOku() {
  const a = await state.ayarlar();
  return Object.assign({}, VARSAYILAN, (a.format || {}));
}
