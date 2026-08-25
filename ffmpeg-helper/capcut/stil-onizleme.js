// Altyazı stili ÖNİZLEME projeleri — GELİŞTİRME ARACI, üretimde çalışmaz.
//
// Yedi preset'i gerçek videoda denemek yedi tam render demek (her biri ~20 dk export).
// Bunun yerine her preset için 10 saniyelik minik bir CapCut projesi üretiliyor: operatör
// açıp BAKAR, export etmesine gerek yok. Amaç görünümü doğrulamak, çıktı almak değil.
//
// Medya olarak mevcut bir işin diskteki görselleri/sesi kullanılıyor — yeni üretim yok,
// kredi harcanmıyor.
//
// Kullanım:  node ffmpeg-helper/capcut/stil-onizleme.js [isId]
"use strict";

const fs = require("fs");
const path = require("path");

const taslak = require("./taslak.js");
const YUKLEME_DIR = process.env.YUKLEME_DIR || (process.platform === "win32" ? "C:\\ytp" : "/tmp/yt-pipeline");
const ONEK = "stil_";

// FFmpeg preset tanımlarıyla AYNI kaynaktan okunuyor: önizlemenin üretimden farklı
// değerler göstermesi, denemeyi anlamsız kılardı.
const sunucu = require("../server.js");

function enYeniIs(isId) {
  if (isId) return isId;
  const adaylar = fs.readdirSync(YUKLEME_DIR)
    .map((ad) => ({ ad, yol: path.join(YUKLEME_DIR, ad) }))
    .filter((x) => { try { return fs.statSync(x.yol).isDirectory() && fs.existsSync(path.join(x.yol, "ses.mp3")); } catch (e) { return false; } })
    .sort((a, b) => fs.statSync(b.yol).mtimeMs - fs.statSync(a.yol).mtimeMs);
  if (!adaylar.length) throw new Error("CapCut medyası olan iş bulunamadı (" + YUKLEME_DIR + ")");
  return adaylar[0].ad;
}

function planKur(isId, preset, mod) {
  const klasor = path.join(YUKLEME_DIR, isId);
  const gorseller = fs.readdirSync(klasor).filter((a) => /^img_\d+\.jpg$/.test(a)).sort().slice(0, 3);
  if (gorseller.length < 3) throw new Error("en az 3 görsel gerekli, bulunan: " + gorseller.length);

  const st = sunucu.altyaziStilDegerleri(preset);
  const sure = 3;
  return {
    canvas: { genislik: 1920, yukseklik: 1080, fps: 30 },
    sahneler: gorseller.map((g, i) => ({
      gorsel: path.join(klasor, g),
      sure,
      zoom: i % 2 === 0 ? { bas: 1, son: 1.12 } : { bas: 1.12, son: 1 },
      gecis: i < gorseller.length - 1,
    })),
    ses: { yol: path.join(klasor, "ses.mp3"), sure: sure * gorseller.length },
    // Metin bilerek uzun: kırpma, satır sarma ve kutu genişliği ancak gerçek uzunlukta görülür.
    // active_word'de vurgu HER cue'da: ilk önizlemede yalnızca son altyazıda vardı ve
    // 6. saniyede çıktığı için "sarı kelime yok" görünüyordu. Üretimde zaten her cue
    // kelimelere bölünüyor; önizleme de aynı izlenimi vermeli.
    altyazilar: [
      { bas: 0.2, son: 3.0, metin: "Bu bir " + preset + " denemesidir", ...(mod === "active_word" ? { vurgu: [0, 2] } : {}) },
      { bas: 3.2, son: 6.0, metin: "Kontur, kutu ve boyut burada görünür", ...(mod === "active_word" ? { vurgu: [8, 12] } : {}) },
      { bas: 6.2, son: 8.8, metin: "Uzun bir cümle satır sarmayı gösterir", ...(mod === "active_word" ? { vurgu: [0, 4] } : {}) },
    ],
    altyaziStili: {
      preset, mode: mod, animation: preset === "classic" ? "none" : "fade",
      presetFontSize: st.fontSize,
      bold: !!st.bold,
      primaryColour: st.primaryColour,
      outline: st.outline,
      outlineColour: st.outlineColour,
      arkaPlan: st.borderStyle === 3,
      arkaPlanRengi: st.backColour,
      arkaPlanSaydamlik: require("./stil.js").assSaydamlik(st.backColour),
      golge: Number(st.shadow) > 0,
      parlama: preset === "neon",
    },
  };
}

function main() {
  const isId = enYeniIs(process.argv[2]);
  console.log("medya kaynağı: " + isId);
  const presetler = ["classic", "youtube_bold", "documentary", "impact", "box", "minimal", "neon"];
  for (const preset of presetler) {
    const plan = planKur(isId, preset, "phrase");
    const r = taslak.projeUret({ ad: ONEK + preset, plan });
    console.log("  " + (ONEK + preset).padEnd(20) + " " + (r.stilUygulananlar || []).join(", "));
  }
  // Aktif kelime ayrı: vurgunun preset rengiyle ezilmediği ancak burada görülür.
  const awPlan = planKur(isId, "classic", "active_word");
  taslak.projeUret({ ad: ONEK + "aktif_kelime", plan: awPlan });
  console.log("  " + (ONEK + "aktif_kelime"));
  console.log("\nCapCut'ı aç, " + ONEK + "* projelerine bak. Export GEREKMEZ.");
  console.log("Bakman bitince silebilirsin; bunlar yalnızca önizleme.");
}

if (require.main === module) {
  try { main(); }
  catch (e) { console.error("HATA: " + (e && e.message || e)); process.exit(1); }
}
