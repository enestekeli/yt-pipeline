// CapCut draft farkı — GELİŞTİRME ARACI, üretimde çalışmaz.
//
// NEDEN VAR: CapCut draft şeması belgelenmemiş. "Font boyutu hangi alan?" sorusunu
// tahminle cevaplamak, sessizce yanlış draft üretmenin en kısa yolu. Bunun yerine
// KONTROLLÜ DİFERANSİYEL ölçüm yapıyoruz:
//
//   1. CapCut'ta bir altyazı hazırla → projeyi kaydet → `once` anlık görüntüsü al
//   2. SADECE TEK BİR ŞEYİ değiştir (ör. font boyutu) → kaydet → `sonra` al
//   3. Bu araç iki draft'ı karşılaştırıp yalnızca DEĞİŞEN alanları söyler
//
// Böylece "CapCut 9.3'te font boyutu şu alanlarda tutuluyor" bilgisi tahmin değil ÖLÇÜM
// olur. Aynı yöntem renk, kontur, arka plan, gölge, pozisyon ve animasyon için de geçerli.
//
// Kullanım:
//   node ffmpeg-helper/capcut/draft-diff.js kaydet <proje> <etiket>
//   node ffmpeg-helper/capcut/draft-diff.js fark <etiket1> <etiket2>
//   node ffmpeg-helper/capcut/draft-diff.js fark <a.json> <b.json>
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const CAPCUT_KOK = process.env.CAPCUT_KOK
  || path.join(os.homedir(), "AppData", "Local", "CapCut", "User Data", "Projects", "com.lveditor.draft");
const ANLIK_DIZIN = path.join(__dirname, ".anlik");   // .gitignore'da; ölçüm çalışması repoya girmez

// CapCut her kayıtta bunları yeniden üretiyor. Filtrelenmezlerse gerçek fark birkaç yüz
// satır gürültünün içinde kaybolur. Yine de SAYILIYOR: "gizlenen 412 alan" bilgisi,
// aracın bir şeyi sessizce yuttuğunu görmeni sağlar.
const GURULTU = [
  /(^|\.)id$/i,
  /_id$/i,
  /(^|\.)(create_time|update_time|last_modified|modified|duration_micros)$/i,
  /(^|\.)(draft_fold_path|draft_root_path|path|md5|extra_info)$/i,
  /(^|\.)(materials|segments)\.\d+\.(id|.*_id)$/i,
];

const gurultuMu = (yol) => GURULTU.some((re) => re.test(yol));

// Dizi elemanları KİMLİĞE göre eşleştiriliyor, indekse göre değil: CapCut kayıtta sırayı
// değiştirebiliyor ve indeks eşlemesi o durumda her elemanı "değişmiş" gösterirdi.
function anahtarla(liste) {
  const harita = new Map();
  liste.forEach((eleman, i) => {
    const anahtar = eleman && typeof eleman === "object" && eleman.id ? String(eleman.id) : "#" + i;
    harita.set(anahtar, eleman);
  });
  return harita;
}

function farkTopla(a, b, yol, sonuc) {
  if (a === b) return;

  if (Array.isArray(a) && Array.isArray(b)) {
    const ha = anahtarla(a), hb = anahtarla(b);
    for (const [anahtar, deger] of ha) {
      if (!hb.has(anahtar)) sonuc.silinen.push(yol + "[" + anahtar + "]");
      else farkTopla(deger, hb.get(anahtar), yol + "[" + anahtar + "]", sonuc);
    }
    for (const anahtar of hb.keys()) if (!ha.has(anahtar)) sonuc.eklenen.push(yol + "[" + anahtar + "]");
    return;
  }

  const nesneA = a && typeof a === "object", nesneB = b && typeof b === "object";
  if (nesneA && nesneB) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      farkTopla(a[k], b[k], yol ? yol + "." + k : k, sonuc);
    }
    return;
  }

  if (JSON.stringify(a) === JSON.stringify(b)) return;
  if (gurultuMu(yol)) { sonuc.gizlenen++; return; }
  sonuc.degisen.push({ yol, once: a, sonra: b });
}

// CapCut metin içeriğini JSON STRING olarak saklıyor (materials.texts[].content). Düz
// karşılaştırma bunu tek satırlık dev bir fark olarak gösterirdi; oysa aradığımız şey tam
// da o stringin İÇİNDEKİ alan. Ayrıştırılıp iç yapı olarak karşılaştırılıyor.
function icIcerikCoz(nesne) {
  if (!nesne || typeof nesne !== "object") return nesne;
  if (Array.isArray(nesne)) return nesne.map(icIcerikCoz);
  const kopya = {};
  for (const [k, v] of Object.entries(nesne)) {
    if (k === "content" && typeof v === "string" && /^\s*\{/.test(v)) {
      try { kopya[k] = icIcerikCoz(JSON.parse(v)); continue; } catch (e) { /* düz string kalsın */ }
    }
    kopya[k] = icIcerikCoz(v);
  }
  return kopya;
}

function fark(once, sonra) {
  const sonuc = { degisen: [], eklenen: [], silinen: [], gizlenen: 0 };
  farkTopla(icIcerikCoz(once), icIcerikCoz(sonra), "", sonuc);
  return sonuc;
}

// ---------------------------------------------------------------- CLI

function draftOku(kaynak) {
  const adaylar = [
    kaynak,
    path.join(ANLIK_DIZIN, kaynak + ".json"),
    path.join(CAPCUT_KOK, kaynak, "draft_content.json"),
  ];
  for (const aday of adaylar) {
    try { if (fs.statSync(aday).isFile()) return JSON.parse(fs.readFileSync(aday, "utf8")); } catch (e) {}
  }
  throw new Error("draft bulunamadı: " + kaynak + " (proje adı, etiket ya da dosya yolu ver)");
}

function ozet(deger) {
  const s = JSON.stringify(deger);
  return s == null ? "undefined" : s.length > 90 ? s.slice(0, 87) + "..." : s;
}

function main(argv) {
  const komut = argv[0];
  if (komut === "kaydet") {
    const [proje, etiket] = [argv[1], argv[2]];
    if (!proje || !etiket) throw new Error("kullanım: kaydet <proje> <etiket>");
    fs.mkdirSync(ANLIK_DIZIN, { recursive: true });
    const hedef = path.join(ANLIK_DIZIN, etiket + ".json");
    fs.writeFileSync(hedef, JSON.stringify(draftOku(proje)));
    console.log("anlık görüntü alındı → " + path.relative(process.cwd(), hedef));
    return;
  }
  if (komut === "fark") {
    const r = fark(draftOku(argv[1]), draftOku(argv[2]));
    console.log(`değişen ${r.degisen.length} · eklenen ${r.eklenen.length} · silinen ${r.silinen.length} · gizlenen ${r.gizlenen} (gürültü)`);
    for (const d of r.degisen) console.log("  " + d.yol + "\n      " + ozet(d.once) + "  →  " + ozet(d.sonra));
    for (const y of r.eklenen) console.log("  + " + y);
    for (const y of r.silinen) console.log("  - " + y);
    if (!r.degisen.length && !r.eklenen.length && !r.silinen.length) {
      console.log("  (fark yok — CapCut'ta değişikliği kaydettin mi?)");
    }
    return;
  }
  console.log(fs.readFileSync(__filename, "utf8").split("\n").slice(0, 18).join("\n"));
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (e) { console.error("HATA: " + (e && e.message || e)); process.exit(1); }
}

module.exports = { fark, icIcerikCoz, gurultuMu, ANLIK_DIZIN };
