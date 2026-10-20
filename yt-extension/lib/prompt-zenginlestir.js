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
// İsa'nın yakın planı yaş tanımı olmadan gri sakallı yaşlı adama kayıyor.
const ISA_KURALI = "Jesus is a man of about thirty-three with dark brown hair and a short dark beard, no grey.";
const KUDUS = /\bJerusalem\b|\bthe temple\b|\btemple mount\b|\bMount Zion\b/i;
const KUDUS_ZATEN = /no domes|no minarets|flat-topped temple/i;
const ISA = /\bJesus\b/;
const ISA_YAS_ZATEN = /\bJesus[^.]{0,80}\b(about|around|aged|years old|thirty)\b|\b(about|around) thirty[- ]three\b/i;
const SERIT_YAZI_AZAMI = 6;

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
  // Yakın plan / portre karelerinde (B) ya da "close-up/portrait" geçen her karede İsa'nın yaşı.
  if (ISA.test(p) && !ISA_YAS_ZATEN.test(p) && (harf === "B" || /close[- ]up|portrait/i.test(p))) p = ekle(p, ISA_KURALI);
  if (harf === "E") {
    for (const yazi of seritYazilari(p)) {
      const n = yazi.split(/\s+/).filter(Boolean).length;
      if (n > SERIT_YAZI_AZAMI) uyarilar.push(`şerit yazısı ${n} kelime (en fazla ${SERIT_YAZI_AZAMI}): "${yazi}"`);
    }
  }
  return { prompt: p, degisti: p !== once, uyarilar };
}

export function promptlariZenginlestir(promptlar) {
  let degisen = 0;
  const uyarilar = [];
  const liste = (promptlar || []).map((x, i) => {
    const r = promptZenginlestir(x);
    if (r.degisti) degisen++;
    for (const u of r.uyarilar || []) uyarilar.push(`${i + 1}. kare: ${u}`);
    return r.prompt;
  });
  return { promptlar: liste, degisen, uyarilar };
}
