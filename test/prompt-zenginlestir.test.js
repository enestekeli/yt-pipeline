// Görsel promptlarına deterministik ekler (lib/prompt-zenginlestir.js).
import { test, grup, esit, dogru } from "./yardimci.js";
import { promptZenginlestir, promptlariZenginlestir, sahneHarfi } from "../yt-extension/lib/prompt-zenginlestir.js";

export default async function promptZenginlestirTestleri() {
  grup("prompt zenginleştirme — şerit, şema, okunmaz yazı, fotoğraf");

  await test("sahne harfi başlıktan okunur", () => {
    esit(sahneHarfi("7. Judah pleads (E) pale blue ribbons curl from his mouth"), "E");
    esit(sahneHarfi("12. Timeline of the kings (G) an almost empty page"), "G");
    esit(sahneHarfi("A wide shot of the camp, no letter here"), null);
  });

  await test("(E) kareye tek şerit kuralı, (G) kareye yalnız tarif edilen öğeler kuralı eklenir; varsa tekrar eklenmez", () => {
    const e = promptZenginlestir("7. Judah pleads (E) a scene plus a pale blue ribbon with the words along it.");
    dogru(e.degisti && /one smooth gentle arc[^.]*each word written exactly once\./.test(e.prompt), e.prompt);
    esit(promptZenginlestir(e.prompt).degisti, false, "ikinci geçişte değişmemeli");
    const g = promptZenginlestir("12. Two cities (G) an almost empty page, two small vignettes joined by a dotted line, a parchment tag on each");
    dogru(/Only the elements described appear on the page/.test(g.prompt), g.prompt);
    const a = promptZenginlestir("3. Jacob at the well (A) a wide shot of shepherds and flocks at dusk.");
    esit(a.degisti, false, "A karesine şerit/şema kuralı girmez");
  });

  await test("yazı riskli nesneler okunmaz çizgi kuralı alır; fotoğraf kelimesi çerçeveli portre olur", () => {
    const r = promptZenginlestir("9. The letter (I) a folded letter and a scroll on a table, centred on nearly empty white");
    dogru(/faint unreadable lines/.test(r.prompt), r.prompt);
    const zaten = promptZenginlestir("9. The letter (I) a folded letter, its writing shown only as faint unreadable lines.");
    esit(zaten.degisti, false);
    const f = promptZenginlestir("4. Memory (J) a man holds an old photograph; a photo album lies open beside two photos.");
    dogru(!/photo/i.test(f.prompt), f.prompt);
    dogru(/small framed portrait/.test(f.prompt) && /set of small framed portraits/.test(f.prompt) && /small framed portraits\b/.test(f.prompt), f.prompt);
    const l = promptlariZenginlestir(["1. A (A) camp at dawn.", "2. B (E) a ribbon from her mouth."]);
    esit(l.degisen, 1);
    esit(l.promptlar.length, 2);
  });

  await test("Kudüs/tapınak karesine birinci yüzyıl kuralı, İsa'nın yakın planına yaş, sikkeye okunmaz yazı; uzun şerit uyarı verir", () => {
    const h = promptZenginlestir("8. The city (H) wide view of Jerusalem at dusk, the temple on its platform.");
    dogru(/no domes, no minarets, no spires/.test(h.prompt), h.prompt);
    esit(promptZenginlestir(h.prompt).degisti, false);
    const b = promptZenginlestir("9. His face (B) tight close-up on Jesus, eyes closed, firelight on one cheek.");
    dogru(/about thirty-three[^.]*no grey/.test(b.prompt), b.prompt);
    const bYas = promptZenginlestir("9. His face (B) tight close-up on Jesus, a man of about thirty, eyes closed.");
    esit(bYas.degisti, false, "yaş zaten yazılmışsa eklenmez");
    const a = promptZenginlestir("3. The road (A) Jesus and the disciples walk a dusty road, wide shot.");
    dogru(!/thirty-three/.test(a.prompt), "geniş plana yaş girmez");
    const c = promptZenginlestir("5. Thirty pieces (I) a leather pouch spilling silver coins on a table.");
    dogru(/faint unreadable lines/.test(c.prompt), c.prompt);
    const e = promptZenginlestir('6. Voice (E) a pale ribbon from the bush. lettering reads "PUT OFF THY SHOES FROM OFF THY FEET NOW".');
    esit(e.uyarilar.length, 1, JSON.stringify(e.uyarilar));
    dogru(/9 kelime/.test(e.uyarilar[0]), e.uyarilar[0]);
    const kisa = promptZenginlestir('7. Name (E) a ribbon. lettering reads "MOSES, MOSES".');
    esit(kisa.uyarilar.length, 0);
    const l = promptlariZenginlestir([e.prompt, "2. B (A) camp."]);
    dogru(l.uyarilar.length === 1 && /^1\. kare/.test(l.uyarilar[0]), JSON.stringify(l.uyarilar));
  });
}
