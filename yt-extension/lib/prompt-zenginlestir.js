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
const KUDUS_KURALI = "First-century Jerusalem only: flat-roofed stone houses and Herod's flat-topped temple, no domes, no minarets, no spires.";
// İsa'nın kartı işin promptlarında yoksa bu kullanılır (yaş tanımsız kare gri sakallı yaşlıya kayıyor).
const ISA_VARSAYILAN = "a man of about thirty-three with dark brown hair and a short dark beard, no grey";
const KUDUS = /\bJerusalem\b|\bthe temple\b|\btemple mount\b|\bMount Zion\b/i;
const KUDUS_ZATEN = /no domes|no minarets|flat-topped temple/i;
const SERIT_YAZI_AZAMI = 6;
// 2026-10-21 kare incelemesi (EN shoes 14, ES alma 16 kare yeniden üretildi):
const SANDAL_KURALI = "Any sandal is a plain ancient leather sandal: flat sole, simple thongs, no buckles, no velcro, no modern tread.";
const SANDAL = /\b(sandals?|shoes?|footwear)\b/i;
const SANDAL_ZATEN = /no buckles|plain ancient leather sandal/i;
const KIYAFET_KURALI = "Israelite figures wear Bronze Age clothing: a plain knee-length tunic and a leather belt, no Roman or Greek armor, no crested helmet, no cape.";
const ISRAIL_SAVASCI = /\b(Joshua|Gideon|Israelites?|Hebrews?|David's men|mighty men|Saul|Jonathan|Caleb)\b/;
const SAVAS = /\b(soldiers?|warriors?|army|armies|fighting men|spears?|swords?|battle|commander|armou?r|helmets?|troops)\b/i;
const YABANCI_ORDU = /\b(Roman|Romans|centurion|legion|Pilate|Herod|Philistines?|Goliath|Egyptians?|Assyrians?|Babylonians?|Greek soldiers?)\b/;
const KIYAFET_ZATEN = /no Roman or Greek armou?r|Bronze Age clothing/i;
const GEMI_KURALI = "The ship is an ancient merchant ship with one mast and one square sail: no second mast, no bowsprit, no jib.";
const GEMI = /\bships?\b|\bvessels?\b|\bgalley\b/i;
const GEMI_HARIC = /\bfishing boat\b|\bGalilee\b/i;
const GEMI_ZATEN = /one square sail|no second mast/i;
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

export function promptZenginlestir(prompt) {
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
  if (KUDUS.test(p) && !KUDUS_ZATEN.test(p)) p = ekle(p, KUDUS_KURALI);
  if (SANDAL.test(p) && !SANDAL_ZATEN.test(p)) p = ekle(p, SANDAL_KURALI);
  if (ISRAIL_SAVASCI.test(p) && SAVAS.test(p) && !YABANCI_ORDU.test(p) && !KIYAFET_ZATEN.test(p)) p = ekle(p, KIYAFET_KURALI);
  if (GEMI.test(p) && !GEMI_HARIC.test(p) && !GEMI_ZATEN.test(p)) p = ekle(p, GEMI_KURALI);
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

export function karakterKartlari(promptlar) {
  const adaylar = new Map(); // ad → Map(tarif → sayı)
  for (const p of promptlar || []) {
    for (const m of tirnaksiz(p).matchAll(TARIF)) {
      // Kart yalnız yaş ve saç taşır: "with a staff", "in leather armour", "holding …" kesilir;
      // "with long white hair…" ve "in his late thirties" kalır.
      let tarif = m[2].trim().replace(/\s+/g, " ");
      tarif = tarif.replace(/\s+(?:in|wearing|holding|carrying|clutching|leaning)\s+(?!his\b|her\b|their\b).*$/i, "");
      tarif = tarif.replace(/\s+with\s+(?!.*\b(?:hair|beard|bald)\b).*$/i, "");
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

function kartUygula(prompt, kartlar) {
  const harf = sahneHarfi(prompt);
  if (harf && !KARTLI_SAHNE.has(harf)) return prompt;
  let p = prompt;
  const duz = tirnaksiz(p);
  for (const [ad, kart] of kartlar) {
    if (!new RegExp("\\b" + ad + "\\b").test(duz)) continue;
    if (p.includes(kart)) continue;
    // Jesus için kart varsayılansa ve karede zaten bir yaş yazılmışsa dokunma.
    if (ad === "Jesus" && kart === ISA_VARSAYILAN && /\bJesus\b[^.]{0,80}\b(about|around|aged|years old)\b/i.test(duz)) continue;
    p = ekle(p, `${ad} is ${kart}.`);
  }
  return p;
}

// baglam: işin mevcut promptları (sahne ekle yolunda kart oradan da çıkarılır).
export function promptlariZenginlestir(promptlar, secenekler = {}) {
  let degisen = 0;
  const uyarilar = [];
  const kartlar = karakterKartlari([...(secenekler.baglam || []), ...(promptlar || [])]);
  const liste = (promptlar || []).map((x, i) => {
    // Önce kart, sonra kurallar: kart cümlesi ("Joshua is a grey-bearded commander") kural tetikleyebilir.
    const r = promptZenginlestir(kartUygula(String(x || ""), kartlar));
    const sonuc = r.prompt;
    if (sonuc !== String(x || "")) degisen++;
    for (const u of r.uyarilar || []) uyarilar.push(`${i + 1}. kare: ${u}`);
    return sonuc;
  });
  return { promptlar: liste, degisen, uyarilar, kartlar: Object.fromEntries(kartlar) };
}
