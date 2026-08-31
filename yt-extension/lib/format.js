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
  gorselAdet: 45, // YEDEK: yalnızca kelimeBasinaKare kapalıysa ya da metin yoksa kullanılır
  // Görsel sayısı metnin UZUNLUĞUNDAN türer, sabit sayıdan değil. Ölçülen sorun: kelimeMin
  // 3400'den 4200'e çıkınca video 28 dakikadan 37 dakikaya uzadı ama gorselAdet 60'ta kaldı;
  // kare başına süre 28 saniyeden 37'ye çıktı, en uzun kare 73 saniye oldu. Sabit sayı, süresi
  // değişen bir videoda her seferinde elle ayar gerektiriyordu. 0 yazılırsa devre dışı kalır.
  kelimeBasinaKare: 45,
  // Flow çarpanı: her prompt kaç kez üretilsin. 2 = iki varyant üret, operatör birini eler.
  // Kare seçimini iyileştiriyor ama Flow kredisini ve eleme emeğini İKİYE KATLIYOR — 93 karelik
  // uzun-formda 186 üretim ve 93 elle eleme demek. Bu yüzden ayardan kapatılabilir olmalı.
  // Test işlerinde bu ayara BAKILMAZ, çarpan her zaman 1'dir (bkz. promptCarpani).
  flowCarpan: 2,
  // Sorumluluk reddi — her açıklamanın sonuna eklenir. LLM'e yazdırılmıyor: her videoda
  // AYNI ve kararlı olması gerekiyor, model her seferinde biraz farklı yazardı.
  // Referans kanalların ikisi de açıklamalarında bunu taşıyor.
  // Kanal dili değişirse bu metin de ayarlardan değiştirilmeli; boş bırakılırsa eklenmez.
  sorumlulukReddi: "Disclaimer: This video is for educational and informational purposes only and is not a substitute for professional medical advice, diagnosis, or treatment. Always consult a qualified healthcare provider before making any health-related decisions.",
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

// Metnin kelime sayısından kare sayısı. Saf fonksiyon — testler bunu doğrudan çağırır.
//
// Alt sınır 12: daha azında sahne tipi çeşitliliği ve min-klip kuralı anlamını yitiriyor.
// Üst sınır 120: promptun TEK cevapta üretebileceği satır sayısı asıl kısıt; ayrıştırıcı
// %80 eşiğinin altında durur (sessiz kalmaz) ama tur boşa gider.
export const KARE_ALT = 12;
export const KARE_UST = 120;

export function kareSayisiHesapla(kelimeSayisi, f) {
  const oran = Number(f && f.kelimeBasinaKare);
  const yedek = Math.max(1, Number((f && f.gorselAdet) || VARSAYILAN.gorselAdet));
  const kelime = Number(kelimeSayisi);
  // Oran kapalıysa (0/boş) ya da metin yoksa sabit ayara düş.
  if (!Number.isFinite(oran) || oran <= 0 || !Number.isFinite(kelime) || kelime < 1) return yedek;
  return Math.min(KARE_UST, Math.max(KARE_ALT, Math.round(kelime / oran)));
}

export function kelimeSay(metin) {
  return String(metin || "").trim().split(/\s+/).filter(Boolean).length;
}
