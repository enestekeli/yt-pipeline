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

  await test("Kudüs/tapınak karesine birinci yüzyıl kuralı, sikkeye okunmaz yazı; uzun şerit uyarı verir", () => {
    const h = promptZenginlestir("8. The city (H) wide view of Jerusalem at dusk, the temple on its platform.");
    dogru(/no domes, no minarets, no spires/.test(h.prompt), h.prompt);
    esit(promptZenginlestir(h.prompt).degisti, false);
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

  await test("2026-10-21 kare incelemesi: sandalet, Tunç Çağı kıyafeti, tek direkli gemi, balina olmayan balık, vinyet altı yazı", () => {
    const s = promptZenginlestir("3. Bare feet (B) Moses looks down at his shoes in the dust.");
    dogru(/plain ancient leather sandal[^.]*no buckles/.test(s.prompt), s.prompt);
    const j = promptZenginlestir("14. Before Jericho (A) Joshua and his soldiers stand before the walls, spears raised.");
    dogru(/Bronze Age clothing[^.]*no Roman or Greek armor/.test(j.prompt), j.prompt);
    const r = promptZenginlestir("30. The arrest (A) Roman soldiers lead Jesus away, torches and spears.");
    dogru(!/Bronze Age/.test(r.prompt), "Roma askerine Tunç Çağı kuralı girmez");
    const g = promptZenginlestir("40. Bound for Tarshish (H) a ship leaves Joppa harbour at dawn.");
    dogru(/one mast and one square sail/.test(g.prompt), g.prompt);
    const k = promptZenginlestir("41. Storm on the lake (A) the disciples' fishing boat on the Sea of Galilee.");
    dogru(!/one square sail/.test(k.prompt), "Celile balıkçı teknesine gemi kuralı girmez");
    const f = promptZenginlestir("55. Swallowed (A) a great fish rises beneath Jonah in the dark water.");
    dogru(/not a whale, not a dolphin/.test(f.prompt), f.prompt);
    const v = promptZenginlestir("110. Three days (G) two small vignettes: the great fish with a figure inside, a rock-cut tomb.");
    dogru(/No captions or written descriptions/.test(v.prompt), v.prompt);
    for (const x of [s, j, g, f, v]) esit(promptZenginlestir(x.prompt).degisti, false, "ikinci geçişte değişmemeli");
  });

  await test("karakter kartı: işin kendi tarifinden yaş+saç, kişi sahnelerine eklenir; nesne/mekân/şema kareleri ve şerit yazısı hariç", () => {
    const liste = [
      "1. Burning bush (A) Moses, an old man of about eighty with long white hair and a full white beard, kneels before the bush.",
      "2. The staff (A) Moses, an old man of about eighty with a crooked staff, walks up the slope.",
      "3. Listening (B) tight close-up on Moses, eyes wide.",
      "4. The call (E) a ribbon from the bush. lettering reads \"MOSES, MOSES\".",
      "5. Moses' sandals (I) a pair of sandals on a rock.",
      "6. Horeb (H) the mountain where Moses kept the flock.",
      "7. On the road (A) Jesus walks with two disciples, wide shot.",
    ];
    const r = promptlariZenginlestir(liste);
    esit(r.kartlar.Moses, "an old man of about eighty with long white hair and a full white beard", "saç/sakal içeren tarif kart olur; 'with a crooked staff' kesilir");
    dogru(!/Moses is/.test(r.promptlar[0]), "kartın tamamı zaten yazılıysa eklenmez");
    dogru(/Moses is an old man of about eighty with long white hair/.test(r.promptlar[1]), r.promptlar[1]);
    dogru(/Moses is an old man of about eighty/.test(r.promptlar[2]), "portreye kart girer");
    dogru(!/Moses is/.test(r.promptlar[3]), "yalnız şerit yazısında geçen ad kart almaz");
    dogru(!/Moses is/.test(r.promptlar[4]) && !/Moses is/.test(r.promptlar[5]), "nesne (I) ve mekân (H) karesi kart almaz");
    dogru(/Jesus is a man of about thirty-three[^.]*no grey/.test(r.promptlar[6]), "İsa'nın kartı yoksa varsayılan tarif");
    esit(JSON.stringify(promptlariZenginlestir(r.promptlar).promptlar), JSON.stringify(r.promptlar), "ikinci geçişte değişmemeli");
    // Sahne ekle yolu: kart mevcut promptlardan (baglam) gelir.
    const ek = promptlariZenginlestir(["8. Descending (A) Moses comes down the mountain at dusk."], { baglam: liste });
    dogru(/Moses is an old man of about eighty with long white hair/.test(ek.promptlar[0]), ek.promptlar[0]);
    // İsa'ya karede yaş zaten yazılmışsa varsayılan eklenmez.
    const yasli = promptlariZenginlestir(["9. His face (B) tight close-up on Jesus, a man of about thirty, eyes closed."]);
    dogru(!/thirty-three/.test(yasli.promptlar[0]), yasli.promptlar[0]);
  });
}
