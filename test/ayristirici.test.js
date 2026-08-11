// Ayrıştırıcı testleri — ÜRETİM KODUNU import eder (lib/parsers.js).
// Önceden mantık buraya kopyalanmıştı; üretim kodu değişince testler yeşil kalabiliyordu.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import {
  gorselPromptlariAyristir,
  flowSonuclariniEslestir,
  vttToSrt,
  srtCueSayisi,
  srtCuelerAyistir,
  scenePlanDogrula
} from "../yt-extension/lib/parsers.js";

const uzun = (n) => "sahne aciklamasi metni ornegi " + n;

export default async function calistir() {
  grup("claude — görsel prompt ayrıştırma (fail-closed)");

  await test("numaralı satırlar ayrıştırılır", () => {
    const metin = Array.from({ length: 10 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    esit(gorselPromptlariAyristir(metin, 10).length, 10);
  });

  await test("numaralı satır yoksa hata verir (eskiden tüm cevap tek prompt sayılıyordu)", async () => {
    await patlar(() => gorselPromptlariAyristir("Tabii, işte görsel promptları:", 10), /ayrıştırılamadı/);
  });

  await test("yarım kalan cevap reddedilir", async () => {
    const metin = Array.from({ length: 3 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    await patlar(() => gorselPromptlariAyristir(metin, 10), /yalnızca 3/);
  });

  await test("beklenenin %80'i kabul edilir", () => {
    const metin = Array.from({ length: 8 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    esit(gorselPromptlariAyristir(metin, 10).length, 8);
  });

  await test("çok kısa numaralı satırlar prompt sayılmaz", async () => {
    const metin = Array.from({ length: 10 }, (_, i) => `${i + 1}. kısa`).join("\n");
    await patlar(() => gorselPromptlariAyristir(metin, 10), /ayrıştırılamadı/);
  });

  await test("giriş cümlesi araya karışsa da promptlar bulunur", () => {
    const metin = "İşte promptlar:\n\n" + Array.from({ length: 10 }, (_, i) => `${i + 1}) ${uzun(i)}`).join("\n");
    esit(gorselPromptlariAyristir(metin, 10).length, 10);
  });

  grup("flow — sonuç eşleştirme (fail-closed)");

  await test("prompt echo'su varsa karışık sıra düzeltilir", () => {
    const s = flowSonuclariniEslestir(["p1", "p2", "p3"], [
      { url: "u3", prompt: "p3" },
      { url: "u1", prompt: "p1" },
      { url: "u2", prompt: "p2" }
    ]);
    esit(s.urller, ["u1", "u2", "u3"], "URL'ler prompt sırasına dizilmeli");
    esit(s.eslesme, "prompt");
  });

  await test("prompt echo'su yoksa sıraya güvenilir", () => {
    const s = flowSonuclariniEslestir(["p1", "p2"], [{ url: "u1", prompt: null }, { url: "u2", prompt: null }]);
    esit(s.urller, ["u1", "u2"]);
    esit(s.eslesme, "sira");
  });

  await test("x2 ile aynı prompt iki kez istenirse ikisi de eşleşir", () => {
    const s = flowSonuclariniEslestir(["p1", "p1"], [{ url: "a", prompt: "p1" }, { url: "b", prompt: "p1" }]);
    esit(s.urller.length, 2);
    esit(s.eslesme, "prompt");
    dogru(s.urller.includes("a") && s.urller.includes("b"));
  });

  await test("echo VAR ama eşleşmiyorsa hata verir — sıraya düşmez", async () => {
    // Kritik: elimizde daha iyi bilgi varken sessizce sıraya güvenmek, yanlış görseli
    // yanlış sahneye bağlama riskini kabul etmek olurdu.
    await patlar(
      () => flowSonuclariniEslestir(["p1", "p2"], [{ url: "u1", prompt: "baska" }, { url: "u2", prompt: "yine baska" }]),
      /eşleşmedi/
    );
  });

  await test("echo kısmen varsa sıraya düşer (hepsi dolu değilse eşleştirme denenmez)", () => {
    const s = flowSonuclariniEslestir(["p1", "p2"], [{ url: "u1", prompt: "p1" }, { url: "u2", prompt: null }]);
    esit(s.eslesme, "sira");
  });

  grup("vtt → srt dönüşümü");

  await test("nokta ayraçlı zaman virgüle çevrilir", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nMerhaba\n");
    dogru(srt.includes("00:00:01,000 --> 00:00:02,000"), "SRT virgül kullanmalı");
    dogru(srt.startsWith("1\n"), "cue numarası olmalı");
  });

  await test("hizalama ekleri temizlenir", () => {
    dogru(!vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start position:10%\nMetin\n").includes("align"));
  });

  await test("metinsiz cue atlanır, numaralar sıralı kalır", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n\n\n00:00:03.000 --> 00:00:04.000\nVar\n");
    esit(srtCueSayisi(srt), 1, "yalnızca dolu cue sayılmalı");
  });

  await test("boş VTT boş string döner (yanlışlıkla 'geçerli' sayılmasın)", () => {
    esit(vttToSrt("WEBVTT\n\n"), "");
    esit(vttToSrt(""), "");
    esit(srtCueSayisi(""), 0);
  });

  grup("scene planner — srtCuelerAyistir");

  const ornek3Srt =
    "1\n00:00:00,000 --> 00:00:10,000\nBirinci cümle.\n\n" +
    "2\n00:00:10,500 --> 00:00:25,000\nİkinci cümle.\n\n" +
    "3\n00:00:25,500 --> 00:00:45,000\nÜçüncü cümle.\n";

  await test("zaman ve metin doğru ayrıştırılır", () => {
    const cueler = srtCuelerAyistir(ornek3Srt);
    esit(cueler.length, 3, "3 cue olmalı");
    dogru(Math.abs(cueler[0].start - 0) < 0.01, "cue0.start = 0");
    dogru(Math.abs(cueler[0].end - 10) < 0.01, "cue0.end = 10");
    esit(cueler[0].metin, "Birinci cümle.", "metin doğru olmalı");
    dogru(Math.abs(cueler[2].end - 45) < 0.01, "cue2.end = 45");
  });

  await test("boş SRT boş dizi döner", () => {
    esit(srtCuelerAyistir("").length, 0);
    esit(srtCuelerAyistir(null).length, 0);
  });

  await test("HTML etiketleri metinden temizlenir", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\n<i>İtalik</i> metin\n";
    esit(srtCuelerAyistir(srt)[0].metin, "İtalik metin");
  });

  grup("scene planner — scenePlanDogrula");

  // 3 cue: 0→10, 10.5→25, 25.5→45. boundary süreler: 10.5, 15, 19.5. idealSure=15, MAX=25.5
  const cue3 = [
    { start: 0, end: 10, metin: "" },
    { start: 10.5, end: 25, metin: "" },
    { start: 25.5, end: 45, metin: "" }
  ];
  const G = 3;

  await test("geçerli plan → gecerli:true", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[1,1],[2,2]], cue3, G);
    dogru(gecerli, "gecerli olmali");
  });

  await test("yanlış array uzunluğu → false", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[1,2]], cue3, G);
    dogru(!gecerli, "uzunluk hatasi");
  });

  await test("null giriş → false", () => {
    const { gecerli } = scenePlanDogrula(null, cue3, G);
    dogru(!gecerli);
  });

  await test("null element içeren array → false, throw değil", () => {
    const sonuc = scenePlanDogrula([[0,0], null, [2,2]], cue3, G);
    dogru(!sonuc.gecerli, "null pair reddedilmeli");
    dogru(typeof sonuc.hata === "string", "hata mesaji olmali, exception degil");
  });

  await test("boş cueler → false (guard)", () => {
    const { gecerli } = scenePlanDogrula([[0,0]], [], 1);
    dogru(!gecerli, "bos cueler reddedilmeli");
  });

  await test("cue gap → false + hata mesajında 'gap'", () => {
    // [[0,0],[2,2]] → cue 1 atlanmış
    const sonuc = scenePlanDogrula([[0,0],[2,2]], cue3, 2);
    dogru(!sonuc.gecerli, "gap tespit edilmeli");
    dogru(sonuc.hata.includes("gap"), "hata mesajinda 'gap' olmali: " + sonuc.hata);
  });

  await test("cue overlap → false", () => {
    // [[0,1],[1,2]] → image1 starts at 1 ama image0 ends at 1 → contiguity ihlali
    const sonuc = scenePlanDogrula([[0,1],[1,2]], cue3, 2);
    dogru(!sonuc.gecerli, "overlap tespit edilmeli");
  });

  await test("ilk cue 0 değil → false", () => {
    const { gecerli, hata } = scenePlanDogrula([[1,1],[2,2]], cue3, 2);
    dogru(!gecerli, "ilk cue 0 olmali");
    dogru(hata.includes("cue 0"), "hata mesaji cue 0'dan bahsetmeli");
  });

  await test("son cue cueSayisi-1 değil → false", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[1,1]], cue3, 2);
    dogru(!gecerli, "son cue son olmali");
  });

  await test("float index → false (integer zorunlu)", () => {
    const { gecerli } = scenePlanDogrula([[0,0.5],[0.5,2]], cue3, 2);
    dogru(!gecerli, "float cue indexi reddedilmeli");
  });

  await test("3-element pair → false (length !== 2)", () => {
    const { gecerli } = scenePlanDogrula([[0,0,999],[1,1,999],[2,2,999]], cue3, G);
    dogru(!gecerli, "3-element pair reddedilmeli");
  });

  await test("duration MIN_KLIP altında → false + hata mesajında MIN", () => {
    // cue0: 0→2, cue1: 2.5→30 → image0 boundary: 0→2.5 = 2.5s < 4.5
    const kisaCue = [{ start: 0, end: 2, metin: "" }, { start: 2.5, end: 30, metin: "" }];
    const { gecerli, hata } = scenePlanDogrula([[0,0],[1,1]], kisaCue, 2);
    dogru(!gecerli, "kisa sahne yakalanmali");
    dogru(hata.includes("MIN"), "hata mesajinda MIN olmali: " + hata);
  });

  await test("duration MAX_KLIP üstünde → false + hata mesajında MAX", () => {
    // 2 cue, 2 görsel: cue0=0→100, cue1=100.5→105. idealSure=105/2=52.5s, MAX=89.25s
    // image0 boundary: 0→100.5=100.5s > MAX → fail
    const uzunCue = [{ start: 0, end: 100, metin: "" }, { start: 100.5, end: 105, metin: "" }];
    const { gecerli, hata } = scenePlanDogrula([[0,0],[1,1]], uzunCue, 2);
    dogru(!gecerli, "cok uzun sahne yakalanmali");
    dogru(hata.includes("MAX"), "hata mesajinda MAX olmali: " + hata);
  });

  await test("gorsel_haric: aktif 3 görsel için 6 cue'luk plan geçerli", () => {
    // 6 cue × 10s = 60s, 3 görsel: idealSure=20s, MAX=34s
    const altiCue = Array.from({ length: 6 }, (_, i) => ({ start: i * 10, end: (i + 1) * 10 - 0.5, metin: "" }));
    // boundaries: [0,cue2.start=20,cue4.start=40,cue5.end=59.5] → 20,20,19.5 ✓
    const { gecerli } = scenePlanDogrula([[0,1],[2,3],[4,5]], altiCue, 3);
    dogru(gecerli, "aktif gorsel sayisiyla plan gecerli olmali");
  });
}
