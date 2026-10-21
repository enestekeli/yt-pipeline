// Uzantı kimliği (2026-10-22, format hazırlığı).
//
// Chrome paketlenmemiş uzantının kimliğini manifest'te "key" yoksa KLASÖR YOLUNDAN üretiyor:
// SHA-256(UTF-16LE mutlak yol) → ilk 32 hex hane → a-p (ölçüldü: C:\Users\Windows\Desktop\din\
// yt-extension → cehheikkleonpdfhgdcanpdldfnfhelp). Klasör taşınınca ya da adı değişince kimlik
// değişiyor, chrome.storage boş başlıyor, native-host allowed_origins ve helper kilidi tutmuyordu.
// "key" varken kimlik açık anahtardan türer: SHA-256(DER) → aynı eşleme; her makinede ve yolda aynı.
//
// Geçiş İKİ AŞAMALI, çünkü kimlik değişince uzantı deposu (açık işler, IndexedDB'deki kareler/
// sesler, anahtarlar) yeni kimlikte görünmez:
//   1) Bugün: manifest'te key YOK; açık anahtar yt-extension/sabit-kimlik.pub'da bekliyor. Uzantı
//      yol kimliğiyle çalışır; helper ve native-host HEM yol kimliğini HEM sabit kimliği tanır;
//      ilk açılışta anahtarlar diske taşınır (lib/anahtarlar.js).
//   2) Format sırasında ya da açık iş kalmayınca: `node ffmpeg-helper/kimlik-sabitle.js` key'i
//      manifest'e yazar; o andan sonra kimlik sabit.
// Gizli anahtar gerekmez (yalnız .crx paketlemede lazım); repoda tutulmaz.
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const eslestir = (hex) => [...hex.slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");

function kimlikHesapla(anahtarB64) {
  const der = Buffer.from(String(anahtarB64 || "").replace(/\s+/g, ""), "base64");
  if (der.length < 64) return null;
  return eslestir(crypto.createHash("sha256").update(der).digest("hex"));
}

// Yol kimliği: Chrome'un key'siz paketlenmemiş uzantıya verdiği kimlik. Yol, Chrome'a yüklendiği
// biçimde (Windows: "C:\...\yt-extension") verilmeli.
function yolKimligi(uzantiDizini) {
  return eslestir(crypto.createHash("sha256").update(Buffer.from(String(uzantiDizini), "utf16le")).digest("hex"));
}

const uzantiDizini = (repoKok) => path.resolve(repoKok, "yt-extension");
const manifestOku = (repoKok) => {
  try { return JSON.parse(fs.readFileSync(path.join(uzantiDizini(repoKok), "manifest.json"), "utf8")); } catch (e) { return null; }
};
const bekleyenAnahtar = (repoKok) => {
  try { return fs.readFileSync(path.join(uzantiDizini(repoKok), "sabit-kimlik.pub"), "utf8").trim() || null; } catch (e) { return null; }
};

// Manifest'te key varsa ondan türeyen kimlik, yoksa null.
function manifestKimligi(repoKok = path.join(__dirname, "..")) {
  const m = manifestOku(repoKok);
  return m && m.key ? kimlikHesapla(m.key) : null;
}

// Sabit kimlik: manifest'teki key, yoksa bekleyen sabit-kimlik.pub.
function sabitKimlik(repoKok = path.join(__dirname, "..")) {
  return manifestKimligi(repoKok) || kimlikHesapla(bekleyenAnahtar(repoKok));
}

// Uzantının ŞU AN Chrome'da taşıdığı kimlik: key varsa sabit, yoksa klasör yolundan.
function etkinKimlik(repoKok = path.join(__dirname, "..")) {
  return manifestKimligi(repoKok) || yolKimligi(uzantiDizini(repoKok));
}

// Helper ve native-host'un kabul ettiği kimlikler: etkin + sabit (geçişte ikisi de).
function gecerliKimlikler(repoKok = path.join(__dirname, "..")) {
  return [...new Set([etkinKimlik(repoKok), sabitKimlik(repoKok)].filter(Boolean))];
}

module.exports = { kimlikHesapla, yolKimligi, manifestKimligi, sabitKimlik, etkinKimlik, gecerliKimlikler, bekleyenAnahtar, uzantiDizini };
