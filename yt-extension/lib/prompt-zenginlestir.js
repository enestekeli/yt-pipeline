// Görsel promptlarına DETERMİNİSTİK ekler (2026-10-18). Ölçüm: MCP turunda her işte 20–30 kare elle
// yamalanıyordu; sebepler tekrar ediyor ve modele kural anlatmak yetmiyor. Burada kural değil
// metin eklenir, her prompt için aynı biçimde:
//   (E) konuşma şeridi → tek şerit, düz yay, kelimeler soldan sağa tek satırda, her kelime bir kez
//       (iki şerit kelime sırasını karıştırıyor ve kelimeleri tekrar ediyordu).
//   (G) az öğeli şema  → yalnız tarif edilen öğeler; fazladan figür/vinyet/boş etiket yok
//       (stil referansından fazladan figür ve boş etiket sızıyordu).
//   Yazı riskli nesne (mektup, parşömen, İncil, mezar taşı, kutu, albüm…) → "faint unreadable lines"
//       (yoksa okunur İngilizce yazı çıkıyor).
//   "photograph/photo" → "small framed portrait" (kanal stil denetimini düşürüyor, görseli fotoğrafa çekiyor).
// SAF: prompt listesi girer, liste + değişiklik sayısı çıkar. Sahne harfi "başlık (E) …" biçiminden okunur.

const SERIT_KURALI = "The ribbon is one smooth gentle arc with no loops or twists, so the words read left to right in a single line in their correct order, each word written exactly once.";
const SEMA_KURALI = "Only the elements described appear on the page: no extra figures, no extra vignettes, no blank tags.";
const YAZI_KURALI = "Any writing on objects inside the painting is shown only as faint unreadable lines.";
// Kudüs/tapınak geçen karelerde kubbe-minare anakronizmi (2026-10-20: her işte 6–8 kare yeniden üretim).
// Tarif DÖNEME göre (2026-10-23): Herodes'in tapınağı yalnız Yeni Ahit sahnelerinde doğru; Davut'un
// Kudüs'ünde tapınak yok, Süleyman'ın tapınağı başka bir yapı, Anatot bir köy.
const KUDUS_KURALI = "First-century Jerusalem only: flat-roofed stone houses and Herod's flat-topped temple, no domes, no minarets, no spires.";
const KUDUS_SULEYMAN = "Iron Age Jerusalem: flat-roofed stone houses; Solomon's temple is a long rectangular stone sanctuary with a porch and two free-standing bronze pillars in front; no domes, no minarets, no spires.";
const KUDUS_DAVUT = "Iron Age Jerusalem under David: a small walled hilltop town of flat-roofed stone houses with no temple building yet; no domes, no minarets, no spires.";
const KUDUS_DEMIR = "Iron Age Jerusalem: a walled hilltop city of flat-roofed stone houses; no domes, no minarets, no spires.";
const KUDUS_KOY = "A small Iron Age village of flat-roofed stone houses with no temple; no domes, no minarets, no spires.";
const KUDUS_NOTR = "Ancient Jerusalem: flat-roofed stone houses; no domes, no minarets, no spires.";
// Dönem ipuçları. Yeni Ahit adı geçen kare Yeni Ahit sayılır (Başkalaşım'da Musa İsa'nın yanında);
// Eski Ahit karesinde Yeni Ahit adı yalnız tipoloji vinyetinde geçer, o da ayrı karedir.
const YENI_AHIT = /\b(Jesus|Christ|disciples?|apostles?|Peter|Paul|John the Baptist|Pharisees?|Sadducees?|Pilate|centurion|Romans?|Zacchaeus|Lazarus|Nicodemus|Judas|Mary Magdalene|Magi|wise men|Gethsemane|Golgotha|Calvary|Capernaum|Nazareth|Bethany|Emmaus|Pentecost|crucif\w*|three crosses)\b|\b(?:a|the|small|wooden|empty) cross\b(?!\s+(?:the|over|into|from)\b)/;
const ESKI_AHIT = /\b(Moses|Aaron|Joshua|Gideon|Samuel|Saul|David|Solomon|Elijah|Elisha|Isaiah|Jeremiah|Ezekiel|Daniel|Hezekiah|Josiah|Zedekiah|Nehemiah|Ezra|Nebuchadnezzar|Babylonians?|Assyrians?|Abraham|Isaac|Jacob|Israelites|ark of the covenant|tabernacle|Anathoth)\b/;
// İsa'nın kartı işin promptlarında yoksa bu kullanılır (yaş tanımsız kare gri sakallı yaşlıya kayıyor).
const ISA_VARSAYILAN = "a man of about thirty-three with dark brown hair and a short dark beard, no grey";
const KUDUS = /\bJerusalem\b|\bthe temple\b|\btemple mount\b|\bMount Zion\b/i;
const KUDUS_ZATEN = /no domes|no minarets|flat-topped temple/i;
const SERIT_YAZI_AZAMI = 6;
// 2026-10-21 kare incelemesi (EN shoes 14, ES alma 16 kare yeniden üretildi):
const SANDAL_KURALI = "Any sandal is a plain ancient leather sandal: flat sole, simple thongs, no buckles, no velcro, no modern tread.";
const SANDAL = /\b(sandals?|shoes?|footwear)\b/i;
const SANDAL_ZATEN = /no buckles|plain ancient leather sandal/i;
// Çağ adı karedeki kişilerden (2026-10-26): Davut dönemi (MÖ ~1000) Demir Çağı, Musa/atalar Tunç Çağı.
// İkisi birden ya da hiçbiri yoksa çağ adı yazılmaz.
const TUNC_CAGI = /\b(Abraham|Isaac|Jacob|Moses|Aaron|Miriam|Joshua|Caleb|Pharaoh)\b/;
const DEMIR_CAGI = /\b(Saul|David|Solomon|Goliath|Jonathan|Samuel|Elijah|Elisha|Naaman|Isaiah|Jeremiah|Ezekiel|Daniel|Hezekiah|Josiah|Zedekiah|Nehemiah|Ezra|Jonah|Ahab|Jezebel|Nebuchadnezzar|Philistines?)\b/;
function cagAdi(duz) {
  const t = TUNC_CAGI.test(duz), d = DEMIR_CAGI.test(duz);
  return t && !d ? "Bronze Age" : d && !t ? "Iron Age" : null;
}
const kiyafetKurali = (cag) => `Israelite figures wear ${cag || "ancient"} clothing: a plain knee-length tunic and a leather belt, no Roman or Greek armor, no crested helmet, no cape.`;
const ISRAIL_SAVASCI = /\b(Joshua|Gideon|Israelites?|Hebrews?|David's men|mighty men|Saul|Jonathan|Caleb)\b/;
const SAVAS = /\b(soldiers?|warriors?|army|armies|fighting men|spears?|swords?|battle|commander|armou?r|helmets?|troops)\b/i;
const YABANCI_ORDU = /\b(Roman|Romans|centurion|legion|Pilate|Herod|Philistines?|Goliath|Egyptians?|Assyrians?|Babylonians?|Greek soldiers?)\b/;
const KIYAFET_ZATEN = /no Roman or Greek armou?r|(?:Bronze Age|Iron Age|ancient) clothing/i;
// Eski Ahit karesinde ortaçağ/Avrupa sızıntısı (2026-10-26 Five Stones: yeniden üretilen 20 karenin
// çoğu plaka zırh, çadır yerine taş salon, duvar meşalesi, gaz feneri, metal matara, Avrupa tacı,
// üstü örtülü araba). Her kareye değil, riskli kelime geçen kareye eklenir. Goliath/Filistin
// karesinde kıyafet kuralı atlanıyor (yabancı ordu); miğfer cümlesi İsrailli askere sızmayı keser.
const ESKI_DONEM_RISK = /\b(armou?r|crowns?|crowned|lanterns?|lamps?|lamplight|torch(?:es|lit)?|sconces?|flasks?|canteens?|wagons?|carts?|halls?|palace|castle|throne room|helmets?)\b/i;
const ESKI_DONEM_ZATEN = /no medieval plate armou?r/i;
// Sonraki çağı kendisi anlatan kare (ortaçağ yorumcuları, çevirmenler, bugün sahnesi) ve ayet kartı /
// şema / bugün sahnesi (D, G, J) satır almaz: işin genel dönemi "eski" olsa da bu kareler değil.
const SONRAKI_CAG = /\b(medieval|present-day|modern|today|nowadays|renaissance|century AD|printing|commentators?|translators?|rabbis?|monks?)\b/i;
const DONEMSIZ_SAHNE = new Set(["D", "G", "J"]);
// Satırın kendisi asker/zırh kelimesi taşıyor; kıyafet ve dönem denetimi onu görmesin.
const ESKI_DONEM_SATIRI = /\s*(?:Iron Age Israel|Bronze Age Near East|Ancient Near East): no medieval plate armou?r[^.]*\./g;
const donemSatirsiz = (p) => p.replace(ESKI_DONEM_SATIRI, " ");
function eskiDonemKurali(duz) {
  const cag = cagAdi(duz);
  const bas = cag === "Iron Age" ? "Iron Age Israel" : cag === "Bronze Age" ? "Bronze Age Near East" : "Ancient Near East";
  const asker = ISRAIL_SAVASCI.test(duz) && SAVAS.test(duz) ? "; Israelite soldiers wear no crested helmets" : "";
  return `${bas}: no medieval plate armour, no castle halls, no wall torches or sconces, no lanterns, no metal flasks, no European crowns, no covered wagons${asker}.`;
}
const GEMI_KURALI = "The ship is an ancient merchant ship with one mast and one square sail: no second mast, no bowsprit, no jib.";
// "vessel" tek başına gemi DEĞİL: çömlek/kap demek (2026-10-23: çömlekçi karelerinin 9'una yelken eklendi).
const GEMI = /\bships?\b|\bboats?\b|\bsails?\b|\bgalley\b/i;
// Göl/balıkçı sahnesi ticaret gemisi değil (2026-10-23: Bethsaida'da kıyıya çekilmiş teknelere eklendi).
const GEMI_HARIC = /\bfishing (?:boats?|village)\b|\bGalilee\b|\blake\b|\bBethsaida\b|\bCapernaum\b|\bGennesaret\b|\bTiberias\b/i;
const GEMI_ZATEN = /one square sail|no second mast/i;
// "sail" fiil olarak ("his stone sail past a target post") ve olumsuz anılış ("no ship anywhere")
// gemi değil (2026-10-26: iç bölgedeki sapan karesine deniz ve gemi çizildi).
const GEMI_FIIL = /\bsails?\s+(?:past|through|across|away|over|into|off|beyond|toward|towards|along|around|wide|clear)\b/gi;
const GEMI_OLUMSUZ = /\bno\s+(?:[\w-]+\s+){0,2}?(?:ships?|boats?|sails?|galleys?)\b/gi;
const gemiMetni = (p) => p.replace(GEMI_OLUMSUZ, " ").replace(GEMI_FIIL, " ");
const BALIK_KURALI = "The great fish is a huge scaled fish with a vertical fish tail, not a whale, not a dolphin.";
const BALIK = /\b(great|big|huge|enormous|giant) fish\b|\bsea monster\b/i;
const BALIK_ZATEN = /not a whale/i;
const VINYET_YAZI_KURALI = "No captions or written descriptions under or beside the vignettes.";

const YAZI_RISKLI = /\b(letters?|scrolls?|parchments?|bibles?|books?|tombstones?|gravestones?|grave markers?|headstones?|boxes|box|chests?|albums?|tablets?|documents?|manuscripts?|pages?|signs?|inscriptions?|notes?|ledgers?|coins?|denarii|shekels?|seals?|banners?)\b/i;
const YAZI_ZATEN = /unreadable|illegible|no readable|not readable|no legible/i;

export function sahneHarfi(prompt) {
  const m = String(prompt || "").match(/^\s*(?:\d+\s*[.)]\s*)?[^()\n]{0,160}?\(([A-J])\)/);
  return m ? m[1] : null;
}

function ekle(prompt, cumle) {
  const p = String(prompt).replace(/\s+$/, "");
  return /[.!?…»"')\]]$/.test(p) ? p + " " + cumle : p + ". " + cumle;
}

// (E) karede şerit yazısı: lettering reads "…" / the words "…". 6 kelimeyi aşan şeritte Flow
// kelime sırasını bozuyor; otomatik düzeltilemez (metin senaryodan), uyarı olarak döner.
export function seritYazilari(prompt) {
  const out = [];
  for (const m of String(prompt || "").matchAll(/\b(?:reads?|reading|lettering|words?)\s*[:]?\s*["“]([^"”]{1,200})["”]/gi)) out.push(m[1].trim());
  return out;
}

// Karenin dönemi: önce karenin kendi adları, yoksa işin geneli (secenekler.donem).
export function kareDonemi(prompt, varsayilan = null) {
  const duz = tirnaksiz(prompt);
  if (YENI_AHIT.test(duz)) return "yeni";
  if (ESKI_AHIT.test(duz)) return "eski";
  return varsayilan;
}

function kudusKurali(prompt, donem) {
  const duz = tirnaksiz(prompt);
  if (/\bAnathoth\b/.test(duz) && !/\bJerusalem\b/i.test(duz)) return KUDUS_KOY;
  if (donem === "yeni") return KUDUS_KURALI;
  if (donem === "eski") {
    if (/\bDavid\b/.test(duz) && !/\bSolomon\b/.test(duz)) return KUDUS_DAVUT;
    if (/\bSolomon\b|\bthe temple\b|\btemple mount\b/i.test(duz)) return KUDUS_SULEYMAN;
    return KUDUS_DEMIR;
  }
  return KUDUS_NOTR;
}

export function promptZenginlestir(prompt, secenekler = {}) {
  let p = String(prompt || "");
  if (!p.trim()) return { prompt: p, degisti: false, uyarilar: [] };
  const once = p;
  const harf = sahneHarfi(p);
  const uyarilar = [];
  // Fotoğraf kelimesi: stil denetimi yasak deseni ("photograph|photo…") ve Flow fotoğrafa kayıyor.
  p = p.replace(/\bphoto albums?\b/gi, (m) => (/s$/i.test(m) ? "sets of small framed portraits" : "a set of small framed portraits"))
       .replace(/\bphotographs\b|\bphotos\b/gi, "small framed portraits")
       .replace(/\bphotograph\b|\bphoto\b/gi, "small framed portrait");
  if (harf === "E" && !/single line|one smooth gentle arc/i.test(p)) p = ekle(p, SERIT_KURALI);
  if (harf === "G" && !/no extra figures|only the elements described/i.test(p)) p = ekle(p, SEMA_KURALI);
  if (YAZI_RISKLI.test(p) && !YAZI_ZATEN.test(p)) p = ekle(p, YAZI_KURALI);
  if (KUDUS.test(p) && !KUDUS_ZATEN.test(p)) p = ekle(p, kudusKurali(p, kareDonemi(p, secenekler.donem || null)));
  if (SANDAL.test(p) && !SANDAL_ZATEN.test(p)) p = ekle(p, SANDAL_KURALI);
  // Dönem satırı ve çağ adı karenin KENDİ metninden: eklenen kurallar ("no Roman or Greek armor")
  // riskli kelime sayılmasın.
  const kendi = donemSatirsiz(tirnaksiz(once));
  const savasMetni = donemSatirsiz(p);
  if (ISRAIL_SAVASCI.test(savasMetni) && SAVAS.test(savasMetni) && !YABANCI_ORDU.test(savasMetni) && !KIYAFET_ZATEN.test(p)) p = ekle(p, kiyafetKurali(cagAdi(kendi)));
  if (kareDonemi(once, secenekler.donem || null) === "eski" && !ESKI_DONEM_ZATEN.test(p)
      && !DONEMSIZ_SAHNE.has(harf) && !SONRAKI_CAG.test(kendi)
      && (ESKI_DONEM_RISK.test(kendi) || (ISRAIL_SAVASCI.test(kendi) && SAVAS.test(kendi) && YABANCI_ORDU.test(kendi)))) {
    p = ekle(p, eskiDonemKurali(kendi));
  }
  if (GEMI.test(gemiMetni(p)) && !GEMI_HARIC.test(p) && !GEMI_ZATEN.test(p)) p = ekle(p, GEMI_KURALI);
  if (BALIK.test(p) && !BALIK_ZATEN.test(p)) p = ekle(p, BALIK_KURALI);
  // (G) vinyetlerinin altına promptun İngilizce açıklaması yazı olarak sızıyordu (ES 110).
  if (harf === "G" && !/no captions/i.test(p)) p = ekle(p, VINYET_YAZI_KURALI);
  if (harf === "E") {
    for (const yazi of seritYazilari(p)) {
      const n = yazi.split(/\s+/).filter(Boolean).length;
      if (n > SERIT_YAZI_AZAMI) uyarilar.push(`şerit yazısı ${n} kelime (en fazla ${SERIT_YAZI_AZAMI}): "${yazi}"`);
    }
  }
  return { prompt: p, degisti: p !== once, uyarilar };
}

// --- Karakter kartı -----------------------------------------------------------
// Yaşlı/genç ana karakterin tarifi yalnız bazı karelerde yazılıyor; tarifsiz karede Flow kendi
// varsayılanına kayıyor (2026-10-21: 4 karede Musa genç ve siyah saçlı, 4 karede Yunus kır saçlı).
// Kart işin KENDİ promptlarından çıkarılır: "Moses, an old man of about eighty with long white hair…"
// biçimindeki tarifler toplanır; saç/sakal içerenler arasında en sık geçen kart olur. Kart, adın
// geçtiği ve kartın tamamını içermeyen her kareye "Moses is …" cümlesi olarak eklenir. (G)
// vinyetleri ve tırnak içindeki şerit yazısı hariç. İsa'nın kartı yoksa varsayılan tarif kullanılır.
const TARIF = /\b([A-Z][a-z]{2,}),\s+(an?\s+(?:[a-z-]+\s+){0,4}(?:man|woman|boy|girl|youth|shepherd|prophet|king|queen|widow|commander|soldier|elder|fisherman|figure|sailor)\b[^,.;]{0,110})/g;
const TARIF_YAS_SAC = /\b(about|around|aged|years old|young|old|elderly|middle-aged|grey|gray|white|dark|black|brown|bald)\b/i;
const SAC = /\b(hair|beard|bald)\b/i;
const tirnaksiz = (p) => String(p || "").replace(/["“][^"”]*["”]/g, " ");
const kacir = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const adDeseni = (ad) => new RegExp("\\b" + kacir(ad) + "\\b");

// Yer adı kişi sanılmasın (2026-10-22: "Kadesh, an old woman passing a full cup…" cümlesinden
// "Kadesh is an old woman" kartı çıktı, Kadeş sahnesine kadın çizildi). Liste + edat kontrolü
// ("at Kadesh, …"); kanalın karakterler.json'u "yerler" ile liste genişletir.
const YER_ADLARI = new Set(["Kadesh", "Horeb", "Sinai", "Jericho", "Siloam", "Anathoth", "Bethsaida", "Rephidim",
  "Meribah", "Massah", "Egypt", "Jerusalem", "Bethlehem", "Nazareth", "Galilee", "Capernaum", "Bethany", "Jordan",
  "Canaan", "Moab", "Nebo", "Pisgah", "Zion", "Babylon", "Nineveh", "Tarshish", "Joppa", "Bethel", "Hebron",
  "Samaria", "Edom", "Midian", "Gilgal", "Shiloh", "Gethsemane", "Golgotha", "Calvary", "Emmaus", "Jezreel",
  "Carmel", "Gaza", "Damascus", "Rome", "Tyre", "Sidon", "Gilead", "Paran", "Goshen", "Haran", "Mamre", "Peniel",
  "Shechem", "Dothan", "Zin", "Marah", "Elim", "Kidron", "Bethesda", "Cana", "Nain", "Jabbok", "Ararat", "Shinar"]);
const YER_EDATI = /\b(?:at|in|from|to|near|toward|towards|outside|inside|beyond|across|into|by|of|leave|leaves|left|reach|reaches|reached)\s+$/i;
// "-ing" ile başlayan eylem tarifi keser ("an old woman passing a full cup" → "an old woman").
const ING_HARIC = /^(?:king|ring|wing|string|sibling|offspring|darling|morning|evening|clothing|nothing|something|everything|building|thing)$/i;

function tarifKes(tarif) {
  let t = tarif.trim().replace(/\s+/g, " ");
  // Kart yalnız yaş ve saç taşır: "with a staff", "in leather armour", "holding …" kesilir;
  // "with long white hair…" ve "in his late thirties" kalır.
  t = t.replace(/\s+(?:in|wearing|holding|carrying|clutching|leaning)\s+(?!his\b|her\b|their\b).*$/i, "");
  t = t.replace(/\s+with\s+(?!.*\b(?:hair|beard|bald)\b).*$/i, "");
  const kelimeler = t.split(" ");
  const kes = kelimeler.findIndex((k, i) => i > 1 && /^[a-z]+ing$/i.test(k) && !ING_HARIC.test(k));
  return kes > 0 ? kelimeler.slice(0, kes).join(" ") : t;
}

export function karakterKartlari(promptlar, yerler = []) {
  const yerSet = new Set([...YER_ADLARI, ...yerler]);
  const adaylar = new Map(); // ad → Map(tarif → sayı)
  for (const p of promptlar || []) {
    const metin = tirnaksiz(p);
    for (const m of metin.matchAll(TARIF)) {
      if (yerSet.has(m[1]) || YER_EDATI.test(metin.slice(Math.max(0, m.index - 12), m.index))) continue;
      const tarif = tarifKes(m[2]);
      if (!TARIF_YAS_SAC.test(tarif)) continue;
      if (!adaylar.has(m[1])) adaylar.set(m[1], new Map());
      const t = adaylar.get(m[1]);
      t.set(tarif, (t.get(tarif) || 0) + 1);
    }
  }
  const kartlar = new Map();
  for (const [ad, tarifler] of adaylar) {
    const sirali = [...tarifler.entries()].sort((a, b) => (SAC.test(b[0]) - SAC.test(a[0])) || b[1] - a[1] || b[0].length - a[0].length);
    kartlar.set(ad, sirali[0][0]);
  }
  if (!kartlar.has("Jesus")) kartlar.set("Jesus", ISA_VARSAYILAN);
  return kartlar;
}

// Kart yalnız kişi sahnelerine: A anlatı, B portre, C, E konuşma şeridi, F karşılaştırma panelleri.
// D ayet kartı, G şema, H mekân, I nesne, J bugün sahnesi: adın geçmesi kişinin karede olduğu
// anlamına gelmiyor; kart cümlesi Flow'u o kişiyi kareye koymaya iter.
const KARTLI_SAHNE = new Set(["A", "B", "C", "E", "F"]);

// Kişi karede YOKSA kart eklenmez (2026-10-23: "Jesus nowhere among them", "still not knowing what
// Jesus looks like" karelerine İsa kartı eklenmişti; kart Flow'u İsa'yı çizmeye iter).
function kisiYokMu(duz, ad) {
  const a = kacir(ad);
  const once = new RegExp("\\b(?:without|no sign of|absence of|not knowing what|no one (?:sees|has seen)|never (?:having )?(?:seen|met|saw)|(?:has|have|had) not (?:yet )?seen|cannot see|can't see)\\s+(?:[\\w'-]+\\s+){0,3}" + a + "\\b", "i");
  const sonra = new RegExp("\\b" + a + "\\b(?:\\s+(?:is|was|remains))?\\s+(?:nowhere|absent|missing|unseen|not (?:shown|visible|present|there|in (?:the )?(?:frame|scene|picture))|out of (?:sight|frame)|off-?(?:frame|screen)|never appears|does not appear)", "i");
  return once.test(duz) || sonra.test(duz);
}

const SAYI_KELIMESI = "(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a hundred|one hundred)";
const YAS_YAZILI = new RegExp("\\bJesus\\b[^.;]{0,80}(?:\\b(?:about|around|aged)\\s+" + SAYI_KELIMESI + "\\b|\\byears old\\b)", "i");

// Karede kişinin genç hâli anlatılıyorsa (bebek Musa, oniki yaşında İsa) yaşlı kart eklenmez.
function gencMi(duz, ad) {
  const a = kacir(ad);
  return new RegExp("\\b(?:young|baby|infant|child|boy|youthful|teenage)\\s+" + a + "\\b", "i").test(duz)
    || new RegExp("\\b" + a + "\\b,?\\s+(?:as\\s+)?an?\\s+(?:[a-z-]+\\s+){0,2}(?:young|baby|infant|child|boy|youth|teenager)\\b", "i").test(duz)
    || new RegExp("\\b" + a + "\\b[^.]{0,60}\\b(?:in (?:his|her) (?:twenties|thirties|forties)|of (?:about |around )?(?:twelve|twenty|thirty|forty)\\b)", "i").test(duz);
}

// Kanalın sabit kişi kartları (kanallar/<kanal>/karakterler.json, 2026-10-23, madde 29+31):
//   { "kisiler": { "Moses": { "kart": "…", "ipuclari": ["Horeb", …],
//                             "sahneler": [{ "ipuclari": ["Kadesh", "Nebo", …], "kart": "…" }] } },
//     "yerler": ["…"] }
// kart: "X is …" cümlesinin devamı ("an old man of about eighty with a long white beard, never
// dark-haired"). Sahne, karenin kendisinde ya da önceki SAHNE_PENCERESI karede geçen ilk ipucundan
// seçilir (anlatı sıralı: Kadeş bölümündeki her kare "Kadesh" demiyor); ipucu yoksa kişinin kartı.
const SAHNE_PENCERESI = 5;
const KART_AZAMI = 240;

export function sabitKartlar(karakterler) {
  const out = new Map();
  const kisiler = karakterler && typeof karakterler === "object" ? karakterler.kisiler : null;
  if (!kisiler || typeof kisiler !== "object") return out;
  const ipucuDeseni = (liste) => {
    const temiz = (Array.isArray(liste) ? liste : []).map((x) => String(x || "").trim()).filter(Boolean);
    return temiz.length ? new RegExp("\\b(?:" + temiz.map(kacir).join("|") + ")\\b", "i") : null;
  };
  const kartTemiz = (k) => String(k || "").replace(/\s+/g, " ").trim().replace(/[.]+$/, "").slice(0, KART_AZAMI);
  for (const [ad, tanim] of Object.entries(kisiler)) {
    if (!KISI_ADI.test(ad) || !tanim || typeof tanim !== "object") continue;
    const kart = kartTemiz(tanim.kart);
    if (!kart) continue;
    const adaylar = [];
    for (const s of Array.isArray(tanim.sahneler) ? tanim.sahneler : []) {
      const re = ipucuDeseni(s && s.ipuclari), k = kartTemiz(s && s.kart);
      if (re && k) adaylar.push({ re, kart: k });
    }
    const varsayilanRe = ipucuDeseni(tanim.ipuclari);
    if (varsayilanRe) adaylar.push({ re: varsayilanRe, kart });
    const adlar = [ad, ...(Array.isArray(tanim.eslesme) ? tanim.eslesme : [])];
    out.set(ad, { kart, adaylar, desen: kisiDeseni(adlar), ozelDesen: kisiDeseni(adlar.filter((x) => /^[A-Z]/.test(String(x).trim()))) });
  }
  return out;
}

// Kişi adı: özel ad ("Moses") ya da adsız rol ("the blind man", "the prodigal son"). Rol adları
// küçük harfle başlar; büyük/küçük harf duyarsız eşleşir. eslesme: aynı kişinin öteki anılışları
// ("the man born blind", "the beggar"). Kart cümlesi karede GEÇEN anılışla kurulur.
const KISI_ADI = /^[A-Za-z][A-Za-z' -]{1,40}$/;
function kisiDeseni(adlar) {
  const temiz = [...new Set(adlar.map((x) => String(x || "").trim()).filter((x) => KISI_ADI.test(x)))]
    .sort((a, b) => b.length - a.length);
  if (!temiz.length) return null;
  const buyukHarfli = temiz.every((x) => /^[A-Z]/.test(x) && !/\s/.test(x));
  return new RegExp("\\b(?:" + temiz.map(kacir).join("|") + ")\\b", buyukHarfli ? "" : "i");
}

// Videoya özel geçici kişiler (iş başına, MCP kisi_karti) kanalın kalıcı kartlarıyla birleşir; aynı
// ad iki yerde varsa işinki kazanır.
export function karakterleriBirlestir(kanal, is) {
  const k = kanal && typeof kanal === "object" ? kanal : {};
  const i = is && typeof is === "object" ? is : {};
  return {
    kisiler: { ...(k.kisiler || {}), ...(i.kisiler || {}) },
    yerler: [...(Array.isArray(k.yerler) ? k.yerler : []), ...(Array.isArray(i.yerler) ? i.yerler : [])],
  };
}

// Sahne başlığı ("126. Following the shepherd (A)") ve gövde. Rol adı ("the shepherd", "the king")
// başlıkta çoğu zaman mecaz: kişi yalnız GÖVDEDE aranır (2026-10-26: "Following the shepherd"
// başlıklı, gövdesinde yetişkin Davut olan kareye genç çoban kartı eklendi). Özel ad başlıkta da
// geçerli: "Elisha listens (B)" karesinin gövdesi adı değil "the elderly prophet"i yazıyor.
const SAHNE_BASLIGI = /^\s*(?:\d+\s*[.)]\s*)?[^()\n]{0,160}?\([A-J]\)/;
function basligiAyir(metin) {
  const m = String(metin || "").match(SAHNE_BASLIGI);
  return m ? { baslik: m[0], govde: metin.slice(m[0].length) } : { baslik: "", govde: String(metin || "") };
}

const bayrak = (ad) => (/^[A-Z]/.test(ad) ? "" : "i");

// Ad yalnız akrabalık iyeliğiyle geçiyorsa kişi karede değil (2026-10-26 ES: "Noah's sons",
// "a woman of Noah's family" karelerine Nuh kartı eklendi). "Noah's hands" kişiyi gösterir, sayılmaz.
const AKRABA = "(?:sons?|daughters?|family|wife|wives|house|household|children|descendants|servants?|brothers?|sisters?|grandsons?|granddaughters?|kin|kinsmen|relatives|tribe|clan|mother|father|parents|sons-in-law|daughters-in-law)";
function yalnizIyelikMi(duz, ad) {
  const a = kacir(ad), f = "g" + bayrak(ad);
  const hepsi = (duz.match(new RegExp("\\b" + a + "\\b", f)) || []).length;
  const iyelik = (duz.match(new RegExp("\\b" + a + "(?:['’]s|['’])\\s+(?:(?:two|three|four|eldest|youngest|elder|younger|own|whole|entire|grown)\\s+)?" + AKRABA + "\\b", f)) || []).length;
  return hepsi > 0 && iyelik === hepsi;
}

// Kişi uzak/küçük figürse yüz tarifi gereksiz ve Flow'u yakın plana itebilir ("Ezekiel tiny below").
function uzakFigurMu(duz, ad) {
  const a = kacir(ad), f = bayrak(ad);
  return new RegExp("\\b" + a + "\\b,?\\s+(?:(?:stands?|sits?|kneels?|walks?|appears?|shown|seen|as|is|only)\\s+)?(?:an?\\s+)?(?:tiny|silhouetted|silhouette|speck|far below|far off|in the far distance)\\b", f).test(duz)
    || new RegExp("\\b(?:tiny|silhouetted|distant)\\s+(?:(?:figure|silhouette)\\s+of\\s+)?" + a + "\\b", f).test(duz);
}

// Kare kişiyi kendi yaşıyla tarif ediyor ve bu yaş kartınkiyle ÇELİŞİYORSA karenin tarifi kazanır
// (2026-10-26: "David, a bearded man of about thirty" karesine on yedi yaş kartı eklendi). Yaş aynıysa
// kart yine eklenir: saç tarifini kart taşıyor, tarifsiz karede Flow saçı karartıyordu.
function yasAnahtari(metin) {
  const m = String(metin || "").match(/\b(?:about|around|aged)\s+((?:a|one)\s+hundred(?:\s+and)?(?:\s+[a-z]+(?:-[a-z]+)?)?|[\w-]+)/i);
  return m ? m[1].toLowerCase().replace(/\s+(?:with|in|and|who)$/, "") : null;
}
function kendiYasiCelisirMi(duz, ad, kart) {
  const m = duz.match(new RegExp("\\b" + kacir(ad) + "\\b,?\\s+(?:now\\s+|still\\s+)?(an?\\s+[^,.;]{2,120})", bayrak(ad)));
  const kendi = m && yasAnahtari(m[1]), kartin = yasAnahtari(kart);
  return !!(kendi && kartin && kendi !== kartin);
}

function sahneKarti(tanim, metinler, i) {
  for (let j = i; j >= Math.max(0, i - SAHNE_PENCERESI); j--) {
    for (const a of tanim.adaylar) if (a.re.test(metinler[j])) return a.kart;
  }
  return tanim.kart;
}

function kartUygula(prompt, kartlar) {
  const harf = sahneHarfi(prompt);
  if (harf && !KARTLI_SAHNE.has(harf)) return prompt;
  let p = prompt;
  const duz = tirnaksiz(p);
  for (const [ad, kart] of kartlar) {
    if (!adDeseni(ad).test(duz)) continue;
    if (p.includes(kart)) continue;
    if (kisiYokMu(duz, ad) || yalnizIyelikMi(duz, ad) || uzakFigurMu(duz, ad) || kendiYasiCelisirMi(duz, ad, kart)) continue;
    // Jesus için kart varsayılansa ve karede zaten bir yaş yazılmışsa dokunma. Yaş = sayıyla:
    // "about the clay" yaş değil (2026-10-23: MUD 50. karede İsa kartı bu yüzden düşüyordu).
    if (ad === "Jesus" && kart === ISA_VARSAYILAN && YAS_YAZILI.test(duz)) continue;
    p = ekle(p, `${ad.charAt(0).toUpperCase() + ad.slice(1)} is ${kart}.`);
  }
  return p;
}

// İşin genel dönemi: Kudüs karesi kendi adını taşımıyorsa bu kullanılır. Açık çoğunluk yoksa null.
function isDonemi(promptlar) {
  let yeni = 0, eski = 0;
  for (const p of promptlar) {
    const d = kareDonemi(p);
    if (d === "yeni") yeni++; else if (d === "eski") eski++;
  }
  if (yeni >= 2 * eski && yeni > 0) return "yeni";
  if (eski >= 2 * yeni && eski > 0) return "eski";
  return null;
}

// baglam: işin mevcut promptları (sahne ekle yolunda kart ve sahne ipucu oradan da okunur).
// karakterler: kanalın karakterler.json'u (yoksa kartlar yalnız işin kendi promptlarından çıkar).
export function promptlariZenginlestir(promptlar, secenekler = {}) {
  let degisen = 0;
  const uyarilar = [];
  const baglam = secenekler.baglam || [];
  const karakterler = secenekler.karakterler || null;
  const yerler = Array.isArray(karakterler && karakterler.yerler) ? karakterler.yerler.map(String) : [];
  const sabit = sabitKartlar(karakterler);
  const turetilen = karakterKartlari([...baglam, ...(promptlar || [])], yerler);
  // Sabit kart kazanır; İsa sabit dosyada varsa varsayılan tarif devreye girmez.
  for (const ad of sabit.keys()) turetilen.delete(ad);
  const metinler = [...baglam, ...(promptlar || [])].map((x) => tirnaksiz(x));
  const donem = isDonemi(metinler);
  const liste = (promptlar || []).map((x, i) => {
    const sira = baglam.length + i;
    const duz = metinler[sira];
    // Sabit kartlar sahneye göre seçilir; genç hâl anlatılan karede eklenmez.
    const kartlar = new Map(turetilen);
    const { baslik, govde } = basligiAyir(duz);
    for (const tanim of sabit.values()) {
      const m = (tanim.desen && tanim.desen.exec(govde)) || (tanim.ozelDesen && tanim.ozelDesen.exec(baslik));
      if (m && !gencMi(duz, m[0])) kartlar.set(m[0], sahneKarti(tanim, metinler, sira));
    }
    // Önce kart, sonra kurallar: kart cümlesi ("Joshua is a grey-bearded commander") kural tetikleyebilir.
    const r = promptZenginlestir(kartUygula(String(x || ""), kartlar), { donem });
    const sonuc = r.prompt;
    if (sonuc !== String(x || "")) degisen++;
    for (const u of r.uyarilar || []) uyarilar.push(`${i + 1}. kare: ${u}`);
    return sonuc;
  });
  const kartlar = Object.fromEntries([...turetilen, ...[...sabit].map(([ad, t]) => [ad, t.kart])]);
  return { promptlar: liste, degisen, uyarilar, kartlar };
}
