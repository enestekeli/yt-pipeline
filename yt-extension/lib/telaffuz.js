// Telaffuz sözlüğü (2026-10-24): kanallar/<kanal>/telaffuz.json → { "kelimeler": { "pa'amayim": "pah-ah-MAH-yim" } }.
//
// Seslendirmeye giden metinde kelime okunuş yazımıyla değiştirilir; dönen altyazı ve kelime
// zamanlarında asıl kelime geri konur (izleyici altyazıda "pa'amayim" görür). GenAIPro'nun TTS
// isteği telaffuz sözlüğü almıyor (API: input, voice_id, model_id, stability, similarity, style,
// speed, use_speaker_boost, call_back_url), o yüzden düzeltme metin düzeyinde.
//
// Okunuş yazımı TEK kelime olmalı (boşluk yerine tire): kelime zamanları kelime kelime döner;
// "pah ah MAH yim" dört kelimeye bölünür ve geri dönüşte tek kelimeye birleştirilemezdi.
// SAF: chrome/ağ yok.

const KELIME_KENARI_ONCE = "(?<![\\p{L}\\p{N}'’-])";
// Kelime sonu: harf/rakam/kesme/tire gelmez — YA DA iyelik eki ('s / ’s) gelir ve ondan sonra
// kelime biter. Ek eşleşmeye girmez, olduğu gibi kalır: "Naaman's skin" → "NAY-uh-mun's skin"
// (2026-10-24: İngilizce senaryolarda "Aaron's rod" gibi iyelikler değişmiyordu).
const KELIME_KENARI_SONRA = "(?=['’]s(?![\\p{L}\\p{N}'’-])|(?![\\p{L}\\p{N}'’-]))";
const kacir = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Ham dosya içeriği → [{ asil, tts, re, geriRe }], uzun kelimeler önce (iç içe eşleşme olmasın).
export function sozlukHazirla(ham) {
  const kaynak = ham && typeof ham === "object"
    ? (ham.kelimeler && typeof ham.kelimeler === "object" ? ham.kelimeler : ham)
    : {};
  const out = [];
  for (const [asilHam, ttsHam] of Object.entries(kaynak)) {
    if (asilHam.startsWith("_") || typeof ttsHam !== "string") continue;
    const asil = asilHam.trim();
    const tts = ttsHam.trim().replace(/\s+/g, "-");
    if (!asil || !tts || /\s/.test(asil) || asil.toLowerCase() === tts.toLowerCase()) continue;
    out.push({
      asil, tts,
      re: new RegExp(KELIME_KENARI_ONCE + kacir(asil) + KELIME_KENARI_SONRA, "giu"),
      geriRe: new RegExp(KELIME_KENARI_ONCE + kacir(tts) + KELIME_KENARI_SONRA, "giu"),
    });
  }
  return out.sort((a, b) => b.asil.length - a.asil.length);
}

// Bulunan kelimenin baş harfi büyükse karşılığın da baş harfi büyütülür (cümle başı).
const basHarfUyar = (kalip, hedef) => (/^\p{Lu}/u.test(kalip) ? hedef.charAt(0).toUpperCase() + hedef.slice(1) : hedef);

// Metin → { metin, uygulanan: [{ asil, tts, adet }] }. uygulanan işe yazılır: geri dönüş, sözlük
// sonradan değişse bile seslendirmede KULLANILAN eşlemeyle yapılır.
export function telaffuzUygula(metin, sozluk) {
  let m = String(metin || "");
  const uygulanan = [];
  for (const g of sozluk || []) {
    let adet = 0;
    m = m.replace(g.re, (bulunan) => { adet++; return basHarfUyar(bulunan, g.tts); });
    if (adet) uygulanan.push({ asil: g.asil, tts: g.tts, adet });
  }
  return { metin: m, uygulanan };
}

function geriDesenleri(uygulanan) {
  return (uygulanan || []).filter((u) => u && u.asil && u.tts)
    .map((u) => ({ asil: u.asil, tts: u.tts, re: new RegExp(KELIME_KENARI_ONCE + kacir(u.tts) + KELIME_KENARI_SONRA, "giu") }));
}

// Geri dönüşte baş harf yalnız seslendirmede EKLENMİŞSE büyütülür: okunuş yazımı zaten büyük
// harfle başlıyorsa ("SEH-lah") büyük harf cümle başını değil yazımın kendisini gösterir.
function geriCevir(bulunan, g) {
  const eklendi = /^\p{Lu}/u.test(bulunan) && !/^\p{Lu}/u.test(g.tts);
  return eklendi ? g.asil.charAt(0).toUpperCase() + g.asil.slice(1) : g.asil;
}

// Altyazı (SRT/VTT) metninde okunuş yazımını asıl kelimeye çevirir.
export function metniGeriAl(metin, uygulanan) {
  let m = String(metin || "");
  for (const g of geriDesenleri(uygulanan)) m = m.replace(g.re, (bulunan) => geriCevir(bulunan, g));
  return m;
}

// Kelime zamanları ([{ text|word, start, end }]) — yalnız metin alanı değişir, zamanlar aynı.
export function kelimeleriGeriAl(kelimeler, uygulanan) {
  if (!Array.isArray(kelimeler)) return kelimeler;
  const desenler = geriDesenleri(uygulanan);
  if (!desenler.length) return kelimeler;
  return kelimeler.map((k) => {
    if (!k || typeof k !== "object") return k;
    const alan = typeof k.text === "string" ? "text" : typeof k.word === "string" ? "word" : null;
    if (!alan) return k;
    let t = k[alan];
    for (const g of desenler) t = t.replace(g.re, (bulunan) => geriCevir(bulunan, g));
    return t === k[alan] ? k : { ...k, [alan]: t };
  });
}
