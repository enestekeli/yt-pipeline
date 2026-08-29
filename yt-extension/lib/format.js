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
  gorselAdet: 45, // ~24 dk metin için: her görsel ~30-35 sn ekranda
  // Anlatıcı kimliği — SABİT ve tek kaynak. Senaryo promptu Claude'a "kendini tanıt" demiyor
  // ama proje bağlamında (referans kanalların stil analizi) örnek persona adları duruyor;
  // isim verilmezse model oradan bir isim ödünç alıyor. v0.52'de tam bu yüzden bir video
  // "doctor Aries Smith" diye tanıttı kendini — bu, referans aldığımız GERÇEK bir kanalın
  // (Dr. Ares Senior / "Ares Smith Sr.") kendi kimliği, taklit riski taşıyordu.
  persona: "Dr. Ernest Clyde"
};

export async function formatOku() {
  const a = await state.ayarlar();
  return Object.assign({}, VARSAYILAN, (a.format || {}));
}
