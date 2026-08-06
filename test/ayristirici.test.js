// Ayrıştırıcı testleri — ÜRETİM KODUNU import eder (lib/parsers.js).
// Önceden mantık buraya kopyalanmıştı; üretim kodu değişince testler yeşil kalabiliyordu.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import {
  gorselPromptlariAyristir,
  flowSonuclariniEslestir,
  vttToSrt,
  srtCueSayisi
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
}
