// Ayrıştırıcı testleri. Bu projede AI ve harici servis cevapları sözleşmeye bağlı değil;
// ayrıştırıcının yanlış cevabı SESSİZCE kabul etmesi kredi harcatıyordu. Testler
// "fail-closed" davranışı sabitler: anlamsız cevap hata vermeli, kabul edilmemeli.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";

// --- Test edilen mantığın birebir kopyaları --------------------------------
// (claude.js ve flow.js eklenti API'lerine bağımlı olduğu için modül olarak yüklenemiyor;
// ayrıştırma mantığı burada aynen tutulur. Kaynak değişirse test de güncellenmeli.)

function gorselPromptAyristir(metin, gorselAdet) {
  const satirlar = metin
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => /^\d+[.)]/.test(s))
    .map((s) => s.replace(/^\d+[.)]\s*/, ""))
    .filter((s) => s.length >= 20);
  if (!satirlar.length) throw new Error("claude: görsel promptları ayrıştırılamadı (numaralı satır bulunamadı)");
  if (satirlar.length < Math.ceil(gorselAdet * 0.8)) {
    throw new Error(`claude: beklenen ${gorselAdet} görsel promptundan yalnızca ${satirlar.length} tanesi geldi`);
  }
  return satirlar;
}

function flowEslestir(liste, kalemler) {
  const hepsindePrompt = kalemler.every((k) => typeof k.prompt === "string" && k.prompt.trim());
  if (hepsindePrompt) {
    const havuz = new Map();
    for (const k of kalemler) {
      const anahtar = k.prompt.trim();
      if (!havuz.has(anahtar)) havuz.set(anahtar, []);
      havuz.get(anahtar).push(k.url);
    }
    const sirali = [];
    for (const p of liste) {
      const kuyruk = havuz.get(String(p).trim());
      if (!kuyruk || !kuyruk.length) { sirali.length = 0; break; }
      sirali.push(kuyruk.shift());
    }
    if (sirali.length === liste.length) return { urller: sirali, eslesme: "prompt" };
  }
  return { urller: kalemler.map((k) => k.url), eslesme: "sira" };
}

const uzun = (n) => "sahne aciklamasi metni ornegi " + n;

export default async function calistir() {
  grup("claude — görsel prompt ayrıştırma (fail-closed)");

  await test("numaralı satırlar ayrıştırılır", () => {
    const metin = Array.from({ length: 10 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    esit(gorselPromptAyristir(metin, 10).length, 10);
  });

  await test("numaralı satır yoksa hata verir (eskiden tüm cevap tek prompt sayılıyordu)", async () => {
    await patlar(() => gorselPromptAyristir("Tabii, işte görsel promptları:", 10), /ayrıştırılamadı/);
  });

  await test("yarım kalan cevap reddedilir", async () => {
    const metin = Array.from({ length: 3 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    await patlar(() => gorselPromptAyristir(metin, 10), /yalnızca 3/);
  });

  await test("beklenenin %80'i kabul edilir", () => {
    const metin = Array.from({ length: 8 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    esit(gorselPromptAyristir(metin, 10).length, 8);
  });

  await test("çok kısa numaralı satırlar prompt sayılmaz", async () => {
    const metin = Array.from({ length: 10 }, (_, i) => `${i + 1}. kısa`).join("\n");
    await patlar(() => gorselPromptAyristir(metin, 10), /ayrıştırılamadı/);
  });

  await test("giriş cümlesi araya karışsa da promptlar bulunur", () => {
    const metin = "İşte promptlar:\n\n" + Array.from({ length: 10 }, (_, i) => `${i + 1}) ${uzun(i)}`).join("\n");
    esit(gorselPromptAyristir(metin, 10).length, 10);
  });

  grup("flow — sonuç eşleştirme");

  await test("prompt echo'su varsa karışık sıra düzeltilir", () => {
    const liste = ["p1", "p2", "p3"];
    const kalemler = [
      { url: "u3", prompt: "p3" },
      { url: "u1", prompt: "p1" },
      { url: "u2", prompt: "p2" }
    ];
    const s = flowEslestir(liste, kalemler);
    esit(s.urller, ["u1", "u2", "u3"], "URL'ler prompt sırasına dizilmeli");
    esit(s.eslesme, "prompt");
  });

  await test("prompt echo'su yoksa sıraya güvenilir", () => {
    const s = flowEslestir(["p1", "p2"], [{ url: "u1", prompt: null }, { url: "u2", prompt: null }]);
    esit(s.urller, ["u1", "u2"]);
    esit(s.eslesme, "sira");
  });

  await test("x2 ile aynı prompt iki kez istenirse ikisi de eşleşir", () => {
    const s = flowEslestir(["p1", "p1"], [{ url: "a", prompt: "p1" }, { url: "b", prompt: "p1" }]);
    esit(s.urller.length, 2);
    esit(s.eslesme, "prompt");
    dogru(s.urller.includes("a") && s.urller.includes("b"));
  });

  await test("prompt eşleşmezse sıraya düşer, veri kaybolmaz", () => {
    const s = flowEslestir(["p1", "p2"], [{ url: "u1", prompt: "baska" }, { url: "u2", prompt: "yine baska" }]);
    esit(s.urller, ["u1", "u2"]);
    esit(s.eslesme, "sira");
  });

  grup("vtt → srt dönüşümü");

  // background.js'teki vttToSrt ile aynı mantık.
  const vttToSrt = (vtt) => {
    const s = String(vtt || "").replace(/\r/g, "");
    const bloklar = s.split(/\n\n+/).filter((b) => b.includes("-->"));
    const parcalar = [];
    bloklar.forEach((b) => {
      const satirlar = b.split("\n").filter((l) => l.trim() !== "");
      const zi = satirlar.findIndex((l) => l.includes("-->"));
      if (zi < 0) return;
      const zamanSatir = satirlar[zi].replace(/\./g, ",").replace(/\s+(align|position|line|size|vertical)[:=].*/i, "").trim();
      const metin = satirlar.slice(zi + 1).join("\n").trim();
      if (!metin) return;
      parcalar.push(zamanSatir + "\n" + metin);
    });
    return parcalar.length ? parcalar.map((p, i) => (i + 1) + "\n" + p).join("\n\n") + "\n" : "";
  };

  await test("nokta ayraçlı zaman virgüle çevrilir", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nMerhaba\n");
    dogru(srt.includes("00:00:01,000 --> 00:00:02,000"), "SRT virgül kullanmalı");
    dogru(srt.startsWith("1\n"), "cue numarası olmalı");
  });

  await test("hizalama ekleri temizlenir", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start position:10%\nMetin\n");
    dogru(!srt.includes("align"), "align kalmamalı");
  });

  await test("metinsiz cue atlanır, numaralar sıralı kalır", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n\n\n00:00:03.000 --> 00:00:04.000\nVar\n");
    esit((srt.match(/^\d+$/gm) || []).length, 1, "yalnızca dolu cue sayılmalı");
  });

  await test("boş VTT boş string döner (yanlışlıkla 'geçerli' sayılmasın)", () => {
    esit(vttToSrt("WEBVTT\n\n"), "");
    esit(vttToSrt(""), "");
  });
}
