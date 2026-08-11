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

  const cue3 = [{ start: 0, end: 10, metin: "" }, { start: 10.5, end: 25, metin: "" }, { start: 25.5, end: 45, metin: "" }];
  const C = 3; // cueSayisi
  const G = 3; // gorselSayisi

  await test("geçerli plan → gecerli:true", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[1,1],[2,2]], C, G);
    dogru(gecerli, "gecerli olmali");
  });

  await test("yanlış array uzunluğu → false", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[1,2]], C, G);
    dogru(!gecerli, "uzunluk hatasi");
  });

  await test("null giriş → false", () => {
    const { gecerli } = scenePlanDogrula(null, C, G);
    dogru(!gecerli);
  });

  await test("cue gap (6 kayıp) → false + hata mesajında gap", () => {
    const sonuc = scenePlanDogrula([[0,0],[2,2]], 3, 2);
    dogru(!sonuc.gecerli, "gap tespit edilmeli");
    dogru(sonuc.hata.includes("gap"), "hata mesajinda 'gap' olmali: " + sonuc.hata);
  });

  await test("cue overlap (2 kez kullanım) → false", () => {
    // [[0,1],[1,2]] → image1 starts at 1 ama image0 ends at 1 → gap değil overlap
    const sonuc = scenePlanDogrula([[0,1],[1,2]], 3, 2);
    dogru(!sonuc.gecerli, "overlap gap olarak yakalanmali");
  });

  await test("ilk cue 0 değil → false", () => {
    const { gecerli, hata } = scenePlanDogrula([[1,1],[2,2]], 3, 2);
    dogru(!gecerli, "ilk cue 0 olmali");
    dogru(hata.includes("cue 0"), "hata mesaji cue 0'dan bahsetmeli");
  });

  await test("son cue cueSayisi-1 değil → false", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[1,1]], 3, 2);
    dogru(!gecerli, "son cue cueSayisi-1 olmali");
  });

  await test("float index → false (integer zorunlu)", () => {
    const { gecerli } = scenePlanDogrula([[0,0.5],[1,2]], 3, 2);
    dogru(!gecerli, "float cue indexi reddedilmeli");
  });

  await test("gorsel_haric senaryosu: 5 görselden 2 hariç → 3 görsel plan", () => {
    // 5 prompt, haric=[1,3], aktif=[0,2,4] → gorselSayisi=3, cueSayisi≥3
    const plan = [[0,1],[2,3],[4,5]];
    const { gecerli } = scenePlanDogrula(plan, 6, 3);
    dogru(gecerli, "aktif gorsel sayisiyla plan gecerli olmali");
  });
}
