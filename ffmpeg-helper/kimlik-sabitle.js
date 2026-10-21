// Uzantı kimliğini sabitle: yt-extension/sabit-kimlik.pub'daki açık anahtarı manifest.json'a
// "key" olarak yazar (aşama 2, bkz. uzanti-kimligi.js).
//
//   node ffmpeg-helper/kimlik-sabitle.js        → key'i manifest'e yaz
//   node ffmpeg-helper/kimlik-sabitle.js geri   → key'i manifest'ten kaldır (yol kimliğine dön)
//
// DİKKAT: Uzantı yeniden yüklenince kimlik değişir ve uzantı deposu yeni kimlikte BOŞ başlar:
// açık işler, akış kaydı ve IndexedDB'deki kareler/sesler görünmez. Bu yüzden yalnız format
// sırasında ya da bütün işler bitip export'ları alınmışken çalıştır. Kanal profilleri, iş arşivi,
// export'lar ve API anahtarları (secrets/anahtarlar.json) diskte olduğu için etkilenmez.
"use strict";

const fs = require("fs");
const path = require("path");
const k = require("./uzanti-kimligi.js");

const REPO = path.join(__dirname, "..");
const yol = path.join(k.uzantiDizini(REPO), "manifest.json");
const m = JSON.parse(fs.readFileSync(yol, "utf8"));

if (process.argv[2] === "geri") {
  if (!m.key) { console.log("Manifest'te key yok; uzantı zaten yol kimliğiyle çalışıyor: " + k.yolKimligi(k.uzantiDizini(REPO))); process.exit(0); }
  delete m.key;
  fs.writeFileSync(yol, JSON.stringify(m, null, 2) + "\n");
  console.log("key kaldırıldı. Kimlik yeniden klasör yolundan: " + k.yolKimligi(k.uzantiDizini(REPO)));
  process.exit(0);
}

const anahtar = k.bekleyenAnahtar(REPO);
if (!anahtar) { console.error("yt-extension/sabit-kimlik.pub yok ya da boş."); process.exit(1); }
if (m.key === anahtar) { console.log("Zaten sabit: " + k.kimlikHesapla(anahtar)); process.exit(0); }
// key manifest'in başına yakın dursun (okunurken görülsün).
const yeni = { manifest_version: m.manifest_version, name: m.name, key: anahtar };
for (const [a, v] of Object.entries(m)) if (!(a in yeni)) yeni[a] = v;
fs.writeFileSync(yol, JSON.stringify(yeni, null, 2) + "\n");
console.log("Uzantı kimliği sabitlendi: " + k.kimlikHesapla(anahtar));
console.log("Şimdi: 1) ffmpeg-helper\\native-host\\kur-native-host.bat  2) iki Chrome profilinde uzantıyı yeniden yükle");
console.log("       3) yardımcıları başlat; anahtarlar diskten gelir. Açık işler yeni kimlikte görünmez.");
