// CapCut altyazı segmentleri — SAF fonksiyonlar, yan etkisi yok.
//
// phrase modunda cue'lar olduğu gibi geçer. active_word modunda cue metni SABİT kalır ve
// konuşulan kelimenin karakter aralığı segmentten segmente kayar (CapCut text material'ı
// aralık bazlı stil listesi kabul ediyor). ASS yolundaki activeWordDiyaloglar ile aynı
// mantık; ikisi de aynı kelime zamanlarından besleniyor.
"use strict";

const VARSAYILAN_ONCELEME_SN = 0.08;

const normalle = (x) => String(x).toLowerCase().replace(/[^a-z0-9ğüşıöçâêî]/g, "");
const msYuvarla = (v) => Number(v.toFixed(3));

// Vurgulanacak kelimenin metindeki karakter aralığı.
//
// `olusum` ŞART: aynı kelime cue içinde birden çok geçebilir ("bu sistem bu işi çözer").
// Baştan ilk eşleşmeyi döndürmek, ikinci "bu" konuşulurken BİRİNCİ "bu"yu boyar — videoda
// vurgu geri sıçramış gibi görünür. ASS yolu bu sayacı zaten tutuyor.
//
// Bulunamazsa null: yanlış kelimeyi boyamaktansa o segmenti vurgusuz göstermek doğru.
function kelimeAraligi(metin, kelime, olusum = 0) {
  const hedef = normalle(kelime);
  if (!hedef) return null;
  let sayac = 0;
  let ofset = 0;
  for (const parca of String(metin).split(/(\s+)/)) {
    if (!/^\s+$/.test(parca) && normalle(parca) === hedef) {
      if (sayac++ === olusum) return [ofset, ofset + parca.length];
    }
    ofset += parca.length;
  }
  return null;
}

// cueler: [{ start, end, metin }] (srtParse çıktısı)
// secenekler: { mod, kelimeZamanlari, kelimeOnceleme }
// Dönen: [{ bas, son, metin, vurgu? }]
function altyaziSegmentleri(cueler, secenekler = {}) {
  const liste = Array.isArray(cueler) ? cueler : [];
  if (!liste.length) return [];
  const kz = Array.isArray(secenekler.kelimeZamanlari) && secenekler.kelimeZamanlari.length
    ? secenekler.kelimeZamanlari : null;
  if (secenekler.mod !== "active_word" || !kz) {
    return liste.map((c) => ({ bas: c.start, son: c.end, metin: c.metin }));
  }

  // Vurgu ses zamanından bu kadar ÖNCE başlar: 30 fps'te olay ancak PTS'i başlangıcı geçen
  // karede görünür (ortalama ~17 ms gecikme) ve karaoke tipi vurguda algısal gecikme biner.
  const onceleme = Number.isFinite(Number(secenekler.kelimeOnceleme))
    ? Number(secenekler.kelimeOnceleme) : VARSAYILAN_ONCELEME_SN;

  const cikti = [];
  for (const c of liste) {
    const metin = c.metin;
    const cueKw = kz.filter((w) => w.end > c.start && w.start < c.end);
    if (!cueKw.length) { cikti.push({ bas: c.start, son: c.end, metin }); continue; }

    const olusumSayaci = new Map();
    let imlec = c.start;
    for (const kw of cueKw) {
      const kBas = Math.max(c.start, msYuvarla(kw.start - onceleme));
      const kSon = Math.min(c.end, Math.max(msYuvarla(kw.end - onceleme), msYuvarla(kw.start - onceleme) + 0.02));
      if (kBas >= kSon) continue;
      if (imlec < kBas - 0.001) cikti.push({ bas: imlec, son: kBas, metin });   // vurgusuz ara

      const hedef = normalle(kw.text);
      const olusum = olusumSayaci.get(hedef) ?? 0;
      olusumSayaci.set(hedef, olusum + 1);
      const aralik = kelimeAraligi(metin, kw.text, olusum);

      cikti.push(aralik ? { bas: kBas, son: kSon, metin, vurgu: aralik } : { bas: kBas, son: kSon, metin });
      imlec = kSon;
    }
    if (imlec < c.end - 0.001) cikti.push({ bas: imlec, son: c.end, metin });
  }
  return cikti;
}

module.exports = { altyaziSegmentleri, kelimeAraligi, VARSAYILAN_ONCELEME_SN };
