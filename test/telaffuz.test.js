// Telaffuz sözlüğü (lib/telaffuz.js): seslendirme metnine uygulanır, altyazıda geri alınır.
import { test, grup, esit, dogru } from "./yardimci.js";
import { sozlukHazirla, telaffuzUygula, metniGeriAl, kelimeleriGeriAl } from "../yt-extension/lib/telaffuz.js";

export default async function telaffuzTestleri() {
  grup("telaffuz sözlüğü — seslendirme metni ve altyazı geri dönüşü");

  const sozluk = sozlukHazirla({ kelimeler: {
    "pa'amayim": "pah-ah-MAH-yim", "tsur": "tsoor", "sela": "SEH-lah", "Meribah": "MEH-ree-bah",
    "_not": "yok sayılır", "nakah": "nah KAH",
  } });

  await test("yalnız tam kelime değişir; baş harf korunur; okunuş tek kelimeye çevrilir", () => {
    const r = telaffuzUygula("Tsur and sela. The word pa'amayim means twice. Selah is not sela. At Meribah, tsuris stays.", sozluk);
    esit(r.metin, "Tsoor and SEH-lah. The word pah-ah-MAH-yim means twice. Selah is not SEH-lah. At MEH-ree-bah, tsuris stays.");
    esit(r.uygulanan.map((u) => `${u.asil}:${u.adet}`).sort(), ["Meribah:1", "pa'amayim:1", "sela:2", "tsur:1"]);
    dogru(sozluk.some((g) => g.asil === "nakah" && g.tts === "nah-KAH"), "boşluklu okunuş tireye çevrilir");
    dogru(!sozluk.some((g) => g.asil === "_not"), "alt çizgiyle başlayan anahtar not sayılır");
    esit(telaffuzUygula("No dictionary words here.", sozluk).uygulanan, []);
  });

  await test("altyazı ve kelime zamanları asıl kelimeye döner (noktalama ve büyük harf korunur)", () => {
    const { uygulanan } = telaffuzUygula("tsur sela pa'amayim", sozluk);
    const srt = "1\n00:00:01,000 --> 00:00:02,000\nTsoor and SEH-lah,\n\n2\n00:00:02,000 --> 00:00:03,000\npah-ah-MAH-yim.";
    esit(metniGeriAl(srt, uygulanan), "1\n00:00:01,000 --> 00:00:02,000\nTsur and sela,\n\n2\n00:00:02,000 --> 00:00:03,000\npa'amayim.");
    const kz = [{ text: "Tsoor", start: 1, end: 1.3 }, { text: "SEH-lah,", start: 1.4, end: 1.8 }, { text: "twice", start: 2, end: 2.2 }];
    esit(kelimeleriGeriAl(kz, uygulanan), [{ text: "Tsur", start: 1, end: 1.3 }, { text: "sela,", start: 1.4, end: 1.8 }, { text: "twice", start: 2, end: 2.2 }]);
    esit(metniGeriAl(srt, []), srt, "eşleme yoksa dokunulmaz");
  });

  await test("düz nesne biçimi de okunur; bozuk girdi boş sözlük", () => {
    esit(sozlukHazirla({ "tsur": "tsoor" }).length, 1);
    esit(sozlukHazirla(null).length, 0);
    esit(sozlukHazirla({ kelimeler: { "iki kelime": "x", "same": "SAME" } }).length, 0, "boşluklu asıl kelime ve aynı yazım atlanır");
  });
}
