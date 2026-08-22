// Yaşam döngüsü: duraklat / devam et — TEK KAYNAK.
//
// `duraksatildi` bayrağı akışın fren pedalı: alarm tik'i bu bayrağa bakıp geri dönüyor.
// Bayrağı üç ayrı yer elle yazdığı sürece semantiği kayıyordu:
//   · uzantı yeniden yüklendiğinde/başladığında fren ÇEKİLİ geliyor (kasıtlı — reload
//     sırasında yarım kalmış bir adım kendiliğinden devam etmesin),
//   · fakat freni yalnızca dashboard'daki "Devam ettir" düğmesi bırakıyordu.
// Sonuç: operatör konu seçiyor, onay veriyor, başlık seçiyordu; iş ilerlemesi gereken duruma
// geçiyor ama alarm hâlâ duraklatılmış olduğu için hiçbir şey olmuyordu. Kullanıcı gözünden
// sistem sessizce ölmüş görünüyordu.
//
// Kural: pipeline'ı İLERLETEN her operatör aksiyonu devamEt()'ten geçer (bkz. background.js
// `ilerlet()` ve sozlesme.js `ILERLETEN_MESAJLAR`). Duraklatma yalnızca yaşam döngüsü
// olaylarından (onInstalled/onStartup) gelir.

const ANAHTAR = "duraksatildi";

export async function duraklat() {
  await chrome.storage.local.set({ [ANAHTAR]: true });
}

// Freni bırak. Ayrı bir fonksiyon olması şart: çağrı yerleri tek tek `set({duraksatildi:false})`
// yazdığında bir tanesini unutmak sessiz bir kilitlenmeye dönüşüyor.
export async function devamEt() {
  await chrome.storage.local.set({ [ANAHTAR]: false });
}

export async function duraklatildiMi() {
  const d = await chrome.storage.local.get(ANAHTAR);
  return !!d[ANAHTAR];
}
