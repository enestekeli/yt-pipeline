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
