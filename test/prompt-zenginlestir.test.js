// Görsel promptlarına deterministik ekler (lib/prompt-zenginlestir.js).
import { test, grup, esit, dogru } from "./yardimci.js";
import { promptZenginlestir, promptlariZenginlestir, sahneHarfi, kareDonemi } from "../yt-extension/lib/prompt-zenginlestir.js";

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

  grup("prompt zenginleştirme — 2026-10-23 MCP incelemesi (madde 29 + 31)");

  await test("yer adı kişi sayılmaz: 'Kadesh, an old woman…' kart üretmez; eylem tarifi kesilir", () => {
    const r = promptlariZenginlestir([
      "170. The cup (A) At Kadesh, an old woman passing a full cup to her neighbor.",
      "171. Spring (A) Kadesh, an old woman of about seventy with grey hair, fills a jar at the spring.",
      "172. Miriam (A) Miriam, an old woman with long grey hair walking beside the tents.",
    ]);
    dogru(!("Kadesh" in r.kartlar), JSON.stringify(r.kartlar));
    esit(r.kartlar.Miriam, "an old woman with long grey hair", "'walking …' kesilmeli");
  });

  const KARAKTERLER = {
    kisiler: {
      Moses: {
        kart: "an old man of about eighty with long white hair and a long white beard, never dark-haired",
        ipuclari: ["Horeb", "Exodus", "Pharaoh"],
        sahneler: [{ ipuclari: ["Kadesh", "Meribah", "Nebo", "Pisgah", "Deuteronomy"],
          kart: "a very old man of about one hundred twenty with snow-white hair and a snow-white beard" }],
      },
      Aaron: { kart: "an old man of about eighty-three with a white beard" },
      Jesus: { kart: "a man of about thirty-three with dark brown hair and a short dark beard, no grey" },
    },
    yerler: ["Zin"],
  };

  await test("sabit kart (karakterler.json) sahneye göre seçilir; ipucu önceki karelerden taşınır, karşı ipucu keser", () => {
    const r = promptlariZenginlestir([
      "1. At Horeb (A) Moses strikes the rock as the elders watch.",
      "2. Water (A) Moses lifts his staff as water pours out.",
      "3. Years later at Kadesh (H) the dry camp at Kadesh.",
      "4. The second rock (A) Moses raises the rod over the crag.",
      "5. Aaron beside him (A) Aaron and Moses before the people.",
      "6. Back at Horeb (A) Moses kneels on the mountain.",
      "7. Mount Nebo (A) Moses looks out over the land.",
    ], { karakterler: KARAKTERLER });
    const genc = /Moses is an old man of about eighty with long white hair/;
    const yasli = /Moses is a very old man of about one hundred twenty with snow-white hair/;
    dogru(genc.test(r.promptlar[0]) && genc.test(r.promptlar[1]), "Horeb ve ardından: seksen yaş kartı");
    dogru(!/Moses is/.test(r.promptlar[2]), "mekân karesi kart almaz");
    dogru(yasli.test(r.promptlar[3]) && yasli.test(r.promptlar[4]), "Kadeş'ten sonraki kareler: yüz yirmi yaş kartı");
    dogru(/Aaron is an old man of about eighty-three with a white beard/.test(r.promptlar[4]), r.promptlar[4]);
    dogru(genc.test(r.promptlar[5]), "Horeb ipucu Kadeş'i keser");
    dogru(yasli.test(r.promptlar[6]), "Nebo: yüz yirmi");
    esit(JSON.stringify(promptlariZenginlestir(r.promptlar, { karakterler: KARAKTERLER }).promptlar), JSON.stringify(r.promptlar), "ikinci geçişte değişmemeli");
    esit(r.kartlar.Jesus, KARAKTERLER.kisiler.Jesus.kart, "dosyadaki İsa kartı varsayılanın yerine geçer");
    // Genç hâl anlatılan karede yaşlı kart eklenmez; ipucu yoksa kişinin kendi kartı.
    const g = promptlariZenginlestir(["8. In the basket (A) baby Moses in a reed basket among the rushes.",
      "9. The boy in the temple (A) the boy Jesus, a child of twelve, sits among the teachers."], { karakterler: KARAKTERLER });
    dogru(!/Moses is/.test(g.promptlar[0]) && !/Jesus is/.test(g.promptlar[1]), JSON.stringify(g.promptlar));
    // Dosyadaki ek yer adı kişi sayılmaz.
    dogru(!("Zin" in promptlariZenginlestir(["10. Desert (A) Zin, an old man with a grey beard, stares."], { karakterler: KARAKTERLER }).kartlar));
  });

  await test("kişi karede yoksa kart eklenmez (MUD: 'Jesus nowhere among them', 'not knowing what Jesus looks like')", () => {
    const r = promptlariZenginlestir([
      "20. The crowd (A) villagers at the pool, Jesus nowhere among them.",
      "21. Washing (A) the man washes his eyes at Siloam, still not knowing what Jesus looks like.",
      "22. Meeting (A) Jesus finds the man in the street at dusk.",
    ], { karakterler: KARAKTERLER });
    dogru(!/Jesus is/.test(r.promptlar[0]) && !/Jesus is/.test(r.promptlar[1]), JSON.stringify(r.promptlar.slice(0, 2)));
    dogru(/Jesus is a man of about thirty-three/.test(r.promptlar[2]), r.promptlar[2]);
    dogru(!("Siloam" in r.kartlar));
    // "about the clay" yaş değildir: varsayılan İsa kartı düşmemeli (MUD 50).
    const panel = promptlariZenginlestir(["50. Five times (F) four vignettes: Jesus mixing clay; the man telling neighbors about the clay."]);
    dogru(/Jesus is a man of about thirty-three/.test(panel.promptlar[0]), panel.promptlar[0]);
  });

  await test("gemi kuralı 'vessel' (çömlek) ile tetiklenmez; ship/boat/sail ile tetiklenir", () => {
    dogru(!/square sail/.test(promptZenginlestir("30. The potter (A) a potter shapes a clay vessel on his wheel.").prompt), "çömlek gemi değil");
    dogru(!/square sail/.test(promptZenginlestir("31. Manna jar (I) a small earthen vessel holding manna.").prompt));
    dogru(/one mast and one square sail/.test(promptZenginlestir("32. Departure (H) a boat leaves the harbour at dawn.").prompt));
    dogru(/one mast and one square sail/.test(promptZenginlestir("33. Storm (A) the sail tears as waves break over the deck.").prompt));
    dogru(!/square sail/.test(promptZenginlestir("34. Bethsaida (H) a small fishing village on the shore of a lake, boats drawn up on the beach.").prompt), "göl kıyısı balıkçı tekneleri");
  });

  await test("Kudüs kuralı döneme göre: Yeni Ahit → Herodes, Davut → tapınak yok, tapınak (ÖA) → Süleyman, Anatot → köy", () => {
    const yeni = promptZenginlestir("40. Teaching (A) Jesus teaches in the temple courts of Jerusalem.").prompt;
    dogru(/Herod's flat-topped temple/.test(yeni), yeni);
    const davut = promptZenginlestir("41. The city (H) David looks over Jerusalem from his roof.").prompt;
    dogru(/no temple building yet/.test(davut) && !/Herod/.test(davut), davut);
    const suleyman = promptZenginlestir("42. Dedication (A) Solomon kneels before the temple in Jerusalem.").prompt;
    dogru(/Solomon's temple is a long rectangular stone sanctuary/.test(suleyman) && !/Herod/.test(suleyman), suleyman);
    const anatot = promptZenginlestir("43. Home (A) Jeremiah walks the lanes of Anathoth, far from the temple.").prompt;
    dogru(/small Iron Age village[^.]*no temple/.test(anatot), anatot);
    // Adsız Kudüs karesi işin dönemine göre: Eski Ahit işinde Herodes yok.
    const is = promptlariZenginlestir(["44. Siege (A) Babylonians surround the walls.", "45. Jeremiah weeps (B) Jeremiah's face.",
      "46. The city (H) wide view of Jerusalem at dusk."]);
    dogru(/Iron Age Jerusalem/.test(is.promptlar[2]) && !/Herod/.test(is.promptlar[2]), is.promptlar[2]);
    // Eski Ahit işinde haçlı tipoloji paneli Yeni Ahit sayılır (Rock 196); "cross the sea" sayılmaz.
    const tip = promptlariZenginlestir([...is.promptlar.slice(0, 2), "47. Two exoduses (F) left, Israel crossing the sea; right, a walled city with a small cross silhouette on a hill outside Jerusalem."]);
    dogru(/Herod's flat-topped temple/.test(tip.promptlar[2]), tip.promptlar[2]);
    esit(kareDonemi("48. Crossing (A) Moses leads them to cross the sea."), "eski");
    for (const p of [yeni, davut, suleyman, anatot]) esit(promptZenginlestir(p).degisti, false, "ikinci geçişte değişmemeli");
  });

  grup("prompt zenginleştirme — 2026-10-26 MCP notları (Five Stones, Arcoíris)");

  await test("gemi kuralı 'sail' fiiliyle ve olumsuz anılışla tetiklenmez", () => {
    dogru(!/square sail/.test(promptZenginlestir("120. A stone gone wide (A) a slinger watches his stone sail past a wooden target post.").prompt), "taş 'sail past'");
    dogru(!/square sail/.test(promptZenginlestir("121. Miss (A) the stone sails through the air. No sea, no water, no ship anywhere in the scene.").prompt), "olumsuz anılış");
    dogru(/one square sail/.test(promptZenginlestir("122. Harbour (H) a boat with a sail rocks at the quay.").prompt), "isim olarak sail");
    dogru(/one square sail/.test(promptZenginlestir("123. Away (H) the ship sails away from Joppa.").prompt), "fiil ama gemi adı geçiyor");
  });

  await test("kişi kartı: yalnız iyelik, uzak figür ve çelişen kendi yaşı kart almaz; rol adı başlıkta aranmaz", () => {
    const k = { kisiler: {
      Noah: { kart: "an old man of about seventy with a long grey-white beard" },
      Ezekiel: { kart: "a priest of about thirty with short dark hair" },
      "the young shepherd": { eslesme: ["the shepherd", "a young shepherd"], kart: "a beardless youth of about seventeen with tousled reddish-brown hair" },
      David: { kart: "a man of about thirty with a short dark beard" },
    } };
    const r = promptlariZenginlestir([
      "58. Family under the bow (A) Noah's three sons and their wives stand together on a hillside.",
      "120. Fear of the storm (B) tight close-up. A woman of Noah's family looks up at the darkening sky.",
      "121. The altar (A) Noah's sons watch as Noah lifts his hands over the altar.",
      "75. The throne vision (A) wide shot, a throne of radiant light, Ezekiel tiny below.",
      "76. By the river (A) Ezekiel sits by the river among the captives.",
      "126. Following the shepherd (A) a column of slingers walks behind David, a bearded man of about forty in a worn cloak.",
      "127. The pasture (A) the shepherd sits on a rock with his sling.",
      "128. Elisha listens (B) tight close-up on the elderly prophet's weathered face.",
    ], { karakterler: { ...k, kisiler: { ...k.kisiler, Elisha: { kart: "an old man of about seventy with a bald head" } } } });
    const p = r.promptlar;
    dogru(!/Noah is/.test(p[0]) && !/Noah is/.test(p[1]), "yalnız iyelik: " + p[0] + " | " + p[1]);
    dogru(/Noah is an old man of about seventy/.test(p[2]), "kişi de geçiyor: " + p[2]);
    dogru(!/Ezekiel is/.test(p[3]), "uzak figür: " + p[3]);
    dogru(/Ezekiel is a priest of about thirty/.test(p[4]), p[4]);
    dogru(!/shepherd is/i.test(p[5]) && !/David is/.test(p[5]), "başlıktaki rol + çelişen yaş: " + p[5]);
    dogru(/The shepherd is a beardless youth/.test(p[6]), "rol gövdede: " + p[6]);
    dogru(/Elisha is an old man/.test(p[7]), "özel ad başlıkta da geçerli: " + p[7]);
  });

  await test("Eski Ahit dönem satırı: riskli kelimede, çağ adı kişiden; Yeni Ahit ve risksiz kareye girmez", () => {
    const d = promptZenginlestir("60. The king's hall (A) Saul sits on a throne in a torchlit hall, a crown on his head.").prompt;
    dogru(/Iron Age Israel: no medieval plate armour[^.]*no wall torches or sconces[^.]*no European crowns, no covered wagons\./.test(d), d);
    dogru(!/Israelite figures wear/.test(d), "asker yokken kıyafet kuralı girmez (satırın kendi 'armour' kelimesi sayılmaz)");
    const m = promptZenginlestir("61. In the tent (A) Moses reads by lamplight in the tent of meeting.").prompt;
    dogru(/Bronze Age Near East: no medieval plate armour/.test(m), m);
    const g = promptZenginlestir("62. The champion (A) Goliath in bronze armour faces the Israelites, soldiers on both slopes.").prompt;
    dogru(/Israelite soldiers wear no crested helmets/.test(g) && !/Israelite figures wear/.test(g), "Goliath karesi: kıyafet kuralı yok, miğfer cümlesi var: " + g);
    dogru(!/no medieval plate armour/.test(promptZenginlestir("63. Arrest (A) Roman soldiers lead Jesus away with torches.").prompt), "Yeni Ahit");
    dogru(!/no medieval plate armour/.test(promptZenginlestir("64. Pasture (A) David watches the sheep on the hillside.").prompt), "riskli kelime yok");
    const is = promptlariZenginlestir(["70. Camp (A) Saul's soldiers rest by their tents.", "71. Feeling unworthy (J) a present-day woman at a kitchen table, a small lamp glowing.",
      "72. Commentators (A) three medieval Jewish commentators at wooden desks by lamplight.", "73. Inside the ark (A) Noah sits by a small oil lamp in the hold."]).promptlar;
    dogru(!/no medieval plate armour/.test(is[1]) && !/no medieval plate armour/.test(is[2]), "bugün sahnesi ve ortaçağ karesi: " + is[1] + " | " + is[2]);
    dogru(/Ancient Near East: no medieval plate armour/.test(is[3]), "çağ adı yoksa Yakın Doğu: " + is[3]);
    const j = promptZenginlestir("65. Ranks (A) David's men with spears and shields stand in battle line.").prompt;
    dogru(/Iron Age clothing/.test(j), "Davut'un askerleri Demir Çağı: " + j);
    for (const x of [d, m, g, j]) esit(promptZenginlestir(x).degisti, false, "ikinci geçişte değişmemeli");
  });
}
