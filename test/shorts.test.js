// Shorts — 1. aşama: uzun videodan metin taslakları.

import fs from "node:fs";
import { test, grup, esit, dogru } from "./yardimci.js";
import { shortsAyristir } from "../yt-extension/lib/parsers.js";
import { VARSAYILAN } from "../yt-extension/lib/promptlar.js";
import * as saglayici from "../yt-extension/lib/saglayici.js";

export default async function calistir() {
  grup("shorts — metin taslakları");

  await test("###SHORTS_N### blokları ayrıştırılır, çok satırlı metin tek paragrafa iner", () => {
    const cevap = `Önsöz satırı (yok sayılır)
###SHORTS_1###
BASLIK: Why Your Second Reading Is Different
KAYNAK: "The first number is often not the most reliable one"
METIN:
The first blood pressure number is often not the most reliable one.
When the cuff squeezes, your body reacts.

The full explanation is on my channel.
###SHORTS_2###
BASLIK: Crossing Your Legs Changes the Number
KAYNAK: Crossing them at the knee
METIN:
Crossing your legs can raise the reading. The full explanation is on my channel.
###SHORTS_3###
BASLIK: boş
METIN:
###BITIS###`;
    const r = shortsAyristir(cevap);
    esit(r.length, 2, "metni boş blok atlanır");
    esit(r[0].baslik, "Why Your Second Reading Is Different");
    esit(r[0].kaynak, "The first number is often not the most reliable one");
    dogru(!r[0].metin.includes("\n"), "tek paragraf");
    dogru(r[0].metin.endsWith("The full explanation is on my channel."));
    esit(r[1].kelime, 14);
  });

  await test("prompt: tek başına anlaşılır, yeni iddia yok, kapanış ve aralık profilden", () => {
    const p = VARSAYILAN.shorts.metin;
    for (const parca of ["{shortsKelimeMin}", "{shortsKelimeMax}", "{shortsKapanis}", "{senaryo}", "{adet}", "YENİ İDDİA YOK", "###SHORTS_1###"]) {
      dogru(p.includes(parca), "eksik: " + parca);
    }
    dogru(!/blood pressure|Ernest|chalk/i.test(p), "prompt kanal-tarafsız");
  });

  await test("sağlayıcı yönlendirmesi ve mesaj sözleşmesi", async () => {
    dogru(saglayici.ADIMLAR.shorts && saglayici.PROMPT_ADIM.shorts === "shorts");
    const { MESAJ_TIPLERI } = await import("../yt-extension/lib/sozlesme.js");
    dogru(MESAJ_TIPLERI.includes("shortsYaz"));
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const blok = bg.slice(bg.indexOf('msg.tip === "shortsYaz"'), bg.indexOf('msg.tip === "kapakUret"'));
    dogru(blok.includes('j.durum !== "TAMAM"'), "yalnız tamamlanmış uzun video");
    dogru(!/flow\.|ses\.baslat|kredi/.test(blok.replace(/Kredi harcamaz/g, "")), "1. aşama kredi harcayan çağrı yapmaz");
  });

  await test("kanal profili Shorts aralığını ve kapanışını taşır", () => {
    const f = JSON.parse(fs.readFileSync("kanallar/dr-ernest-clyde/ayarlar.json", "utf8")).format;
    dogru(f.shortsKelimeMin < f.shortsKelimeMax && typeof f.shortsKapanis === "string" && f.shortsKapanis.length > 5);
  });
}
