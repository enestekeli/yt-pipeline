// timingPlani algoritması: boundary seçim doğruluğu, kenar durumlar, invariantlar.
// Render matematiğinin doğal-kesim tarafını doğrular (xfade offset ve zoom ayrı).

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { test, grup, esit, dogru } from "./yardimci.js";

const buDosya = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(import.meta.url);
const { _test } = req(path.join(buDosya, "..", "ffmpeg-helper", "server.js"));
const { srtParse, noktalamaSkoru, kandidatKesimler, kelimeSay, timingPlani, scenePlanSureleri, scenePlanGecerli, srtSceneTiming, TIMING_REV,
        sesFiltresi, linearMumkunMu, SES_HEDEF_LUFS, SES_TEPE_DBTP, SES_LRA } = _test;

function zamanFmt(sn) {
  const s = Math.floor(sn), ms = Math.round((sn - s) * 1000);
  const dd = (n, w) => String(n).padStart(w, "0");
  return `${dd(Math.floor(s / 3600), 2)}:${dd(Math.floor((s % 3600) / 60), 2)}:${dd(s % 60, 2)},${dd(ms, 3)}`;
}

function srtUret(cueler) {
  return cueler.map((c, i) =>
    `${i + 1}\n${zamanFmt(c.start)} --> ${zamanFmt(c.end)}\n${c.metin}`
  ).join("\n\n");
}

export default async function calistir() {
  grup("timing — srtParse");

  await test("virgüllü ve noktalı ms ayracı her ikisini de parse eder", () => {
    const cueler = srtParse("1\n00:00:01,500 --> 00:00:03.200\ntest");
    esit(cueler.length, 1);
    esit(cueler[0].start, 1.5);
    esit(cueler[0].end, 3.2);
    esit(cueler[0].metin, "test");
  });

  await test("HTML etiketleri metinden temizlenir", () => {
    const cueler = srtParse("1\n00:00:00,000 --> 00:00:01,000\n<i>italic</i> metin");
    esit(cueler[0].metin, "italic metin");
  });

  await test("boş gövde ve bozuk blok atlanır", () => {
    const srt = "bozuk blok\n\n1\n00:00:00,500 --> 00:00:02,000\ngeçerli";
    const cueler = srtParse(srt);
    esit(cueler.length, 1);
  });

  grup("timing — noktalamaSkoru");

  await test(". ? ! … en yüksek; ; : orta; , düşük; diğer sıfır", () => {
    esit(noktalamaSkoru("Bitti."), 40);
    esit(noktalamaSkoru("Soru?"), 40);
    esit(noktalamaSkoru("Ünlem!"), 40);
    esit(noktalamaSkoru("Ellipsis…"), 40);
    esit(noktalamaSkoru("Orta:"), 20);
    esit(noktalamaSkoru("Virgül,"), 5);
    esit(noktalamaSkoru("Skor yok"), 0);
    esit(noktalamaSkoru(""), 0);
  });

  grup("timing — fallback koşulları");

  await test("SRT boş veya null → gecerli: false", () => {
    esit(timingPlani("", 3, 90, 0.7).gecerli, false);
    esit(timingPlani(null, 3, 90, 0.7).gecerli, false);
    esit(timingPlani("   \n  ", 3, 90, 0.7).gecerli, false);
  });

  await test("idealSure < 4.5s → gecerli: false", () => {
    const srt = srtUret([
      { start: 0, end: 2, metin: "Eins." },
      { start: 2.5, end: 4.5, metin: "Zwei." },
    ]);
    // 10s / 3 gorsel = 3.33s idealSure < 4.5 → fallback
    esit(timingPlani(srt, 3, 10, 0.7).gecerli, false);
  });

  await test("cue sayisi gorselSayisi'ndan az → gecerli: false", () => {
    const srt = srtUret([{ start: 0, end: 5, metin: "Tek cue." }]);
    esit(timingPlani(srt, 3, 90, 0.7).gecerli, false);
  });

  await test("SRT coverage yetersiz → gecerli: false", () => {
    // SRT 30s'de bitiyor ama ses 90s → eksik = 60s > max(5, 7.2) → fallback
    const srt = srtUret([
      { start: 0, end: 10, metin: "Eins." },
      { start: 10.5, end: 20, metin: "Zwei." },
      { start: 20.5, end: 30, metin: "Drei." },
    ]);
    esit(timingPlani(srt, 3, 90, 0.7).gecerli, false);
  });

  await test("SRT coverage hafif kısa (<%8 ve <5s) → gecerli: true", () => {
    // SRT 88s'de bitiyor, ses 90s → eksik = 2s < max(5, 7.2) → geçerli
    const srt = srtUret([
      { start: 0, end: 30, metin: "Eins." },
      { start: 30.5, end: 60, metin: "Zwei." },
      { start: 60.5, end: 88, metin: "Drei." },
    ]);
    dogru(timingPlani(srt, 3, 90, 0.7).gecerli, "hafif kisa coverage kabul edilmeli");
  });

  grup("timing — invariantlar");

  await test("output sürelerinin toplamı sesSn'ye eşit", () => {
    const srt = srtUret([
      { start: 0, end: 8, metin: "Eins." },
      { start: 8.5, end: 22, metin: "Zwei." },
      { start: 22.5, end: 38, metin: "Drei." },
      { start: 38.5, end: 58, metin: "Vier." },
    ]);
    const plan = timingPlani(srt, 3, 60, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    const toplam = plan.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 60) < 0.001, "toplam = 60s (delta: " + (toplam - 60).toFixed(6) + ")");
  });

  await test("her klip en az 4.5 saniye — minT kısıtı sağlar", () => {
    // Güçlü aday 13.5s'de (k=1 penceresi içi), diğer güçlü aday 16.5s'de.
    // Eski kod: ikisi de seçilir → klip[1] = 3s. Yeni: minT=18 > 16.5 → 16.5 geçersiz.
    const srt = srtUret([
      { start: 0, end: 5, metin: "Eins." },
      { start: 5, end: 13.5, metin: "Langer Satz." },   // end=13.5 güçlü (gap+sentence)
      { start: 14.5, end: 16.5, metin: "Kurz," },        // end=16.5, k=2 penceresi içi ama minT=18 > 16.5
      { start: 17, end: 29, metin: "Ende." },
    ]);
    const plan = timingPlani(srt, 3, 30, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    for (const s of plan.targetOutputSureler) {
      dogru(s >= 4.5, "min 4.5s garantisi: " + s.toFixed(3) + "s");
    }
    const toplam = plan.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 30) < 0.001, "toplam = 30s");
  });

  await test("pencerede aday yok → idealT clamped; klip yine de geçerli", () => {
    // SRT adayları idealT'den çok uzak → fallback to clamped idealT
    const srt = srtUret([
      { start: 0, end: 1, metin: "A." },
      { start: 1.5, end: 2, metin: "B." },
      { start: 2.5, end: 3, metin: "C." },
    ]);
    // idealSure = 40/2 = 20s; adaylar 1s, 2s, 3s'de → pencere [13, 27] → hiçbiri içinde
    const plan = timingPlani(srt, 2, 40, 0.7);
    // gorselSayisi=2, idealSure=20 ≥ 4.5, cueler.length=3 ≥ 2 → gecerli olabilir
    if (plan.gecerli) {
      dogru(plan.targetOutputSureler[0] >= 4.5, "klip[0] ≥ 4.5s");
      dogru(plan.targetOutputSureler[1] >= 4.5, "klip[1] ≥ 4.5s");
      const toplam = plan.targetOutputSureler.reduce((a, b) => a + b, 0);
      dogru(Math.abs(toplam - 40) < 0.001, "toplam = 40s");
    }
  });

  grup("timing — scoring");

  await test("güçlü gap yakın zayıf sınıra tercih edilir", () => {
    // ideal=20s; güçlü gap end=18s (net=124) vs virgüllü end=20.1s (net=4.2)
    const srt = srtUret([
      { start: 0, end: 8, metin: "Abschnitt eins." },
      { start: 9.2, end: 18, metin: "Stille danach." },  // gap=1.2s → +100
      { start: 19.2, end: 20.1, metin: "Weiter," },      // gap≈0, virgül → 5
      { start: 20.1, end: 38, metin: "Rest." },
    ]);
    const plan = timingPlani(srt, 2, 40, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    // 18s'deki güçlü gap seçilmeli (20.1s değil)
    dogru(plan.targetOutputSureler[0] < 19, "gap sınırı (18s) tercih edilmeli, seçilen: " + plan.targetOutputSureler[0].toFixed(2));
  });

  grup("timing — per-boundary gecisler");

  await test("gecisler[0] = 0, diğerleri gecisHedefSn ile sınırlı", () => {
    const srt = srtUret([
      { start: 0, end: 10, metin: "Eins." },
      { start: 10.5, end: 25, metin: "Zwei." },
      { start: 25.5, end: 49, metin: "Drei." },
    ]);
    const plan = timingPlani(srt, 3, 50, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    esit(plan.gecisler[0], 0, "gecisler[0] = 0 (ilk klip oncesi gecis yok)");
    dogru(plan.gecisler[1] > 0 && plan.gecisler[1] <= 0.7, "gecisler[1] ∈ (0, 0.7]");
    dogru(plan.gecisler[2] > 0 && plan.gecisler[2] <= 0.7, "gecisler[2] ∈ (0, 0.7]");
  });

  grup("timing — MAX_KLIP");

  await test("hiçbir klip idealSure * 1.7'yi geçmez", () => {
    // Çarpık kelime dağılımı: ilk cue 1 kelime (çok uzun sessizlik bölgesinde),
    // son cue 100 kelime. speech_aware_fallback idealT ilk boundary'yi çok erken atar; MAX_KLIP onu kısıtlar.
    const azKelime = "bir";
    const cokKelime = Array(100).fill("kelime").join(" ");
    const srt = srtUret([
      { start: 0, end: 2, metin: azKelime },     // 1 kelime, 2s
      { start: 70, end: 88, metin: cokKelime },  // 100 kelime, 18s
    ]);
    // 2 görsel, 90s → idealSure=45s, MAX_KLIP=76.5s
    const plan = timingPlani(srt, 2, 90, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    const maxKlip = (90 / 2) * 1.7;
    for (const s of plan.targetOutputSureler) {
      dogru(s <= maxKlip + 0.001, "max klip asimali: " + s.toFixed(2) + "s > " + maxKlip.toFixed(2) + "s");
    }
    const toplam = plan.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 90) < 0.001, "toplam = 90s");
  });

  await test("idealT feasible bölge dışındayken doğal SRT boundary seçilir", () => {
    // 3 görsel, 90s → idealSure=30s, MAX_KLIP=51s.
    // k=1 için kelime-oranlı idealT çok küçük (örn. 5s), MAX_KLIP sınırı minT'yi yükseltir.
    // merkezT = minT = 4.5s. Ardından 40-48s arasında cümle sonu adayları var.
    // PENCERE = 30 * 0.35 = 10.5s → merkezT=4.5'e göre 40s adayı 35.5s uzakta → PENCERE dışı.
    // → merkezT'ye clamp, ama önemli olan: merkezT feasible bölge içinde olacak → klip[0] ≥ MIN_KLIP.
    const azKelime = "bir";
    const srt = srtUret([
      { start: 0,  end: 1,  metin: azKelime },         // idealT'yi çok erken atar
      { start: 40, end: 48, metin: "Ende Satz." },      // güçlü aday (cümle sonu + gap)
      { start: 49, end: 88, metin: "Letzter Teil." },
    ]);
    const plan = timingPlani(srt, 3, 90, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    for (const s of plan.targetOutputSureler) {
      dogru(s >= 4.5, "min 4.5s: " + s.toFixed(2));
      dogru(s <= (90 / 3) * 1.7 + 0.001, "max klip: " + s.toFixed(2));
    }
    const toplam = plan.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 90) < 0.001, "toplam = 90s");
  });

  grup("timing — kelimeSay");

  await test("boş/null string 0 döner", () => {
    esit(kelimeSay(""), 0);
    esit(kelimeSay(null), 0);
    esit(kelimeSay(undefined), 0);
  });

  await test("kelime sayımı doğru", () => {
    esit(kelimeSay("bir iki üç"), 3);
    esit(kelimeSay("  baştaki  ve  ortadaki  boşluklar  "), 4);
  });

  grup("timing — kelime-oranli idealT");

  await test("yoğun başlangıç daha az görsel zaman alır", () => {
    // İlk 2 cue çok kelimeli (20+20=40 kelime), son 2 cue az kelimeli (3+3=6 kelime).
    // Toplam 46 kelime, 3 görsel.
    // k=1 için hedef ≈ 15.3 kelime → kumKelime[0]=20 ≥ 15.3 → idealT = cueler[0].end = 10s
    // k=2 için hedef ≈ 30.7 kelime → kumKelime[1]=40 ≥ 30.7 → idealT = cueler[1].end = 20s
    // eşit-zaman dağılımı 30s/klip verirdi; kelime-oranlı ~10s/20s → klip[0] çok kısa, klip[2] uzun.
    const cokKelime = Array(20).fill("kelime").join(" ");
    const azKelime = Array(3).fill("az").join(" ");
    const srt = srtUret([
      { start: 0,    end: 10,   metin: cokKelime + "." }, // 20 kelime, 10s
      { start: 10.5, end: 20,   metin: cokKelime + "." }, // 20 kelime, 9.5s
      { start: 20.5, end: 55,   metin: azKelime + "." },  // 3 kelime, 34.5s (uzun sessizlik)
      { start: 55.5, end: 88,   metin: azKelime + "." },  // 3 kelime, 32.5s
    ]);
    // 46 kelime, 3 görsel, 90s toplam → idealSure=30s ≥ 4.5; coverage: 90-88=2s < max(5,7.2) ✓
    const plan = timingPlani(srt, 3, 90, 0.7);
    dogru(plan.gecerli, "plan gecerli olmali");
    // k=1 için hedef = (1/3)*46 ≈ 15.3 kelime → kumKelime[0]=20 ≥ 15.3 → idealT = cueler[0].end = 10s
    // eşit-zaman dağılımı 30s verirdi; kelime-oranlı 10s → klip[0] ≤ 15s bölgesinde olmalı
    dogru(plan.targetOutputSureler[0] < 15, "yogun baslangic idealT~10s olmali, elde: " + plan.targetOutputSureler[0].toFixed(2));
    // klip[2] kalan süreyi alır → çok daha uzun
    dogru(plan.targetOutputSureler[2] > plan.targetOutputSureler[0] * 2, "seyrek son bolum en az 2x uzun olmali");
    const toplam = plan.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 90) < 0.001, "toplam = 90s");
  });

  grup("timing — TIMING_REV");

  await test("TIMING_REV tanımlı ve sayısal", () => {
    dogru(typeof TIMING_REV === "number", "sayisal olmali");
    dogru(TIMING_REV >= 1, "en az 1 olmali");
  });

  grup("timing — scenePlanGecerli");

  const ornek3CueSrt = srtUret([
    { start: 0, end: 10, metin: "Birinci." },
    { start: 10.5, end: 25, metin: "İkinci." },
    { start: 25.5, end: 45, metin: "Üçüncü." },
  ]);
  const ornek3Cue = srtParse(ornek3CueSrt);

  // NOT: cueEnd YARI AÇIK — bir sonraki görselin cueStart'ına eşittir, son görselde ise
  // cue SAYISINA (son indekse değil). Extension tarafıyla aynı sözleşme.
  await test("geçerli plan → true", () => {
    // boundary model: image0 = 0→10.5, image1 = 10.5→25.5, image2 = 25.5→45
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
        { imageIndex: 2, cueStart: 2, cueEnd: 3 },
      ]
    };
    dogru(scenePlanGecerli(plan, ornek3Cue, 3, 45), "gecerli olmali");
  });

  await test("bilinmeyen scenePlanVersion → false", () => {
    const plan = {
      scenePlanVersion: 3, // server v1 (cue) ve v2 (kesin saniye) biliyor
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
        { imageIndex: 2, cueStart: 2, cueEnd: 3 },
      ]
    };
    dogru(!scenePlanGecerli(plan, ornek3Cue, 3, 45), "bilinmeyen version → false olmali");
  });

  await test("imageIndex sırası bozuksa → false", () => {
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        { imageIndex: 2, cueStart: 1, cueEnd: 2 }, // 1 beklenirken 2
        { imageIndex: 1, cueStart: 2, cueEnd: 3 },
      ]
    };
    dogru(!scenePlanGecerli(plan, ornek3Cue, 3, 45), "bozuk index → false olmali");
  });

  await test("cue gap varsa → false", () => {
    // image1 cueStart=2 ama önceki cueEnd=1 → cue 1 hiçbir görsele atanmamış
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        { imageIndex: 1, cueStart: 2, cueEnd: 3 },
      ]
    };
    dogru(!scenePlanGecerli(plan, ornek3Cue, 2, 45), "cue gap → false olmali");
  });

  await test("son cue kapsamıyorsa → false", () => {
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        // cueEnd 2 ama 3 cue var → son cue kapsanmamış (yarı açık: cueEnd 3 olmalıydı)
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
      ]
    };
    dogru(!scenePlanGecerli(plan, ornek3Cue, 2, 45), "son cue kapsanmamissa false olmali");
  });

  await test("sahne süresi MIN_KLIP altındaysa → false (boundary model)", () => {
    // boundary model: image0 = 0→2.5 = 2.5s < 4.5 → geçersiz
    const kisaCueSrt = srtUret([
      { start: 0,   end: 2,  metin: "Kısa." },
      { start: 2.5, end: 30, metin: "Uzun." },
    ]);
    const kisaCue = srtParse(kisaCueSrt);
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
      ]
    };
    dogru(!scenePlanGecerli(plan, kisaCue, 2, 30), "kisa sahne → false olmali");
  });

  grup("timing — srtSceneTiming");

  await test("boundary model: cue arası sessizlikler kaybolmaz, toplam = sesSn", () => {
    // Cue 0: 0→10, Cue 1: 10.5→25, Cue 2: 25.5→45 (iki adet 0.5s boşluk)
    // boundary: [0, 10.5, 25.5, 45] → süreler: 10.5, 15.0, 19.5 → toplam 45
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 0 },
        { imageIndex: 1, cueStart: 1, cueEnd: 1 },
        { imageIndex: 2, cueStart: 2, cueEnd: 2 },
      ]
    };
    const sonuc = srtSceneTiming(plan, ornek3Cue, 45, 0.7);
    dogru(sonuc.gecerli, "gecerli olmali");
    const toplam = sonuc.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 45) < 0.001, "sum(sureler) === sesSn olmali, bulduk: " + toplam);
    dogru(Math.abs(sonuc.targetOutputSureler[0] - 10.5) < 0.01, "klip[0] = 10.5s (pause onceki gorselde)");
    dogru(Math.abs(sonuc.targetOutputSureler[1] - 15.0) < 0.01, "klip[1] = 15.0s");
    dogru(Math.abs(sonuc.targetOutputSureler[2] - 19.5) < 0.01, "klip[2] = 19.5s");
    esit(sonuc.gecisler[0], 0, "gecisler[0] = 0");
    dogru(sonuc.gecisler[1] > 0, "gecisler[1] > 0");
  });

  await test("iki görsel — toplam sesSn'ye eşit", () => {
    // image0: cue 0, image1: cue 1-2
    // boundary: [0, 10.5, 45] → 10.5 + 34.5 = 45
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 0 },
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
      ]
    };
    const sonuc = srtSceneTiming(plan, ornek3Cue, 45, 0.7);
    const toplam = sonuc.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 45) < 0.001, "toplam = 45s olmali");
    dogru(Math.abs(sonuc.targetOutputSureler[0] - 10.5) < 0.01, "klip[0] = 10.5s");
    dogru(Math.abs(sonuc.targetOutputSureler[1] - 34.5) < 0.01, "klip[1] = 34.5s");
  });

  await test("kaynak alanı semantic_scene_plan döner", () => {
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 0 },
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
      ]
    };
    const sonuc = srtSceneTiming(plan, ornek3Cue, 45, 0.7);
    esit(sonuc.kaynak, "semantic_scene_plan", "kaynak semantic_scene_plan olmali");
    esit(sonuc.timingRev, TIMING_REV, "timing rev ayrı taşınmalı");
  });

  await test("timingPlani scenePlan geçerliyse semantic_scene_plan kullanır", () => {
    const plan = {
      scenePlanVersion: 1,
      plan: [
        { imageIndex: 0, cueStart: 0, cueEnd: 1 },
        { imageIndex: 1, cueStart: 1, cueEnd: 2 },
        { imageIndex: 2, cueStart: 2, cueEnd: 3 },
      ]
    };
    const sonuc = timingPlani(ornek3CueSrt, 3, 45, 0.7, plan);
    dogru(sonuc.gecerli, "plan gecerli kabul edilmeli");
    esit(sonuc.kaynak, "semantic_scene_plan", "kaynak semantic_scene_plan olmali");
    esit(sonuc.timingRev, TIMING_REV, "timing rev ayrı taşınmalı");
    // boundary model: klip[0] = 0→10.5 = 10.5s
    dogru(Math.abs(sonuc.targetOutputSureler[0] - 10.5) < 0.01, "klip[0] = 10.5s");
    const toplam = sonuc.targetOutputSureler.reduce((a, b) => a + b, 0);
    dogru(Math.abs(toplam - 45) < 0.001, "toplam = sesSn");
  });

  await test("timingPlani geçersiz scenePlan'da speech_aware_fallback'a düşer", () => {
    const bozukPlan = { scenePlanVersion: 1, plan: [] }; // boş → geçersiz
    const sonuc = timingPlani(ornek3CueSrt, 3, 45, 0.7, bozukPlan);
    dogru(typeof sonuc.gecerli === "boolean", "crash olmamali");
    if (sonuc.gecerli) {
      esit(sonuc.kaynak, "speech_aware_fallback", "fallback kaynağı semantik olmalı");
      esit(sonuc.timingRev, TIMING_REV, "fallback revizyonu ayrı taşınmalı");
    }
  });

  grup("ses mastering — loudnorm filtresi");

  // Gerçek kanal sesinden alınan ölçüm (v0.31.43 doğrulaması).
  const GERCEK = { I: -19.58, TP: -1.18, LRA: 4.40, esik: -30.15, ofset: 1.22 };

  await test("ölçüm yoksa filtre kurulmaz (mastering atlanır, render sürer)", () => {
    esit(sesFiltresi(null), null);
    esit(linearMumkunMu(null), false);
  });

  await test("filtre ölçülen değerlerin HEPSİNİ ikinci geçişe taşır", () => {
    const f = sesFiltresi(GERCEK);
    for (const [ad, deger] of [["measured_I", GERCEK.I], ["measured_TP", GERCEK.TP],
                               ["measured_LRA", GERCEK.LRA], ["measured_thresh", GERCEK.esik],
                               ["offset", GERCEK.ofset]]) {
      dogru(f.includes(`${ad}=${deger}`), `${ad} filtreye girmeli: ${f}`);
    }
    // Biri eksik kalırsa ffmpeg iki geçişi reddedip tek geçişe düşer — sessiz kalite kaybı.
    dogru(f.includes(`I=${SES_HEDEF_LUFS}`), "hedef LUFS filtrede olmali");
    dogru(f.includes(`TP=${SES_TEPE_DBTP}`), "hedef TP filtrede olmali");
  });

  await test("gerçek kanal sesinde linear İMKÂNSIZ → dynamic beklenir", () => {
    // measured_TP -1.18; -14'e çıkmak +5.58 dB istiyor, tepe +4.4 dBTP olurdu.
    // FFmpeg bu durumda linear=true'yu yok sayıp dynamic'e döner. Canlı ölçümle
    // doğrulandı ("Normalization Type: Dynamic"); bu test o gerçeği sabitler.
    esit(linearMumkunMu(GERCEK), false);
  });

  await test("tepe payı varsa linear mümkün", () => {
    // Aynı yükseklik ama tepe çok aşağıda: kazanç tepeyi sınırın altında bırakır.
    esit(linearMumkunMu({ I: -19.58, TP: -12, LRA: 4.40, esik: -30, ofset: 0 }), true);
  });

  await test("kaynak LRA hedefi aşarsa linear mümkün değil", () => {
    // Tepe payı bol ama dinamik aralık geniş → FFmpeg yine dynamic'e düşer.
    esit(linearMumkunMu({ I: -30, TP: -25, LRA: SES_LRA + 3, esik: -40, ofset: 0 }), false);
  });

  await test("sınır durumu: tam eşitlikte linear kabul edilir", () => {
    // kazanç = hedef - I; tepe tam olarak hedef TP'ye oturuyor.
    const I = -20, kazanc = SES_HEDEF_LUFS - I;
    esit(linearMumkunMu({ I, TP: SES_TEPE_DBTP - kazanc, LRA: SES_LRA, esik: -30, ofset: 0 }), true);
  });
}
