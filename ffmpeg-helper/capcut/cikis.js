// Bitiş ekranı çıkışı (2026-10-15) — SAF hesaplar; dosya/ffmpeg işi server.js'te.
//
// YouTube bitiş ekranı videonun son 5-20 saniyesine biner. Çıkış bölümü: senaryonun son
// paragrafı (kapanış CTA'sı + "the next study is right here") söylenirken görüntü bulanık ve
// %40 karartılmış son kareye (ya da kanalın referans/cikis.* görseline) geçer, yazı yok;
// anlatım 20 saniyeden kısa kalırsa kalan süre müzik/ses kuyruğuyla dolar, sessizlik olmaz.
//
//   bas   = çıkışın başladığı saniye: son paragrafın ilk kelimesi, ama en geç sesSn − sure
//           (paragraf 20 sn'den uzunsa çıkış yine son 20 sn'yi kaplar).
//   son   = max(sesSn, bas + sure): anlatım bittikten sonra kuyruk varsa video uzar.
//   kuyruk= son − sesSn: müzik/ses kuyruğuyla doldurulacak süre.
// Son paragraf zamanı bilinmiyorsa (çapa eşleşmedi) çıkış son `sure` saniyeyi kaplar, kuyruk 0.
"use strict";

function cikisPlani({ sesSn, sure = 20, sonParagrafBas = null, minBas = 5 } = {}) {
  const S = Number(sesSn), U = Number(sure);
  if (!(S > 0) || !(U > 0)) return null;
  const spb = Number(sonParagrafBas);
  const bilinen = sonParagrafBas != null && Number.isFinite(spb) && spb >= 0 && spb < S;
  const bas = Math.max(0, bilinen ? Math.max(spb, S - U) : S - U);
  if (bas < minBas) return null; // çok kısa video: çıkış anlamsız
  const son = Math.max(S, bas + U);
  return { bas: yuvarla(bas), son: yuvarla(son), sure: yuvarla(son - bas), kuyruk: yuvarla(son - S), kaynak: bilinen ? "son_paragraf" : "son_saniyeler" };
}

const yuvarla = (x) => Math.round(x * 1000) / 1000;

// Ardışık sahneleri `bas` saniyesinde keser: kesim noktasındaki sahne kısalır (zoom bitişi
// oranla çekilir), sonrakiler düşer. Dönen kaynakIndeks: çıkış görselinin türetileceği kare.
function sahneleriKes(sahneler, bas) {
  const liste = Array.isArray(sahneler) ? sahneler : [];
  const sonuc = [];
  let imlec = 0;
  let kaynakIndeks = Math.max(0, liste.length - 1);
  for (let i = 0; i < liste.length; i++) {
    const s = liste[i];
    const sure = Number(s.sure) || 0;
    if (imlec >= bas - 1e-6) { kaynakIndeks = Math.max(0, i - 1); break; }
    if (imlec + sure <= bas + 1e-6) { sonuc.push({ ...s }); imlec += sure; kaynakIndeks = i; continue; }
    const kalan = yuvarla(bas - imlec);
    const kesik = { ...s, sure: kalan };
    if (s.zoom && Number.isFinite(Number(s.zoom.son)) && sure > 0) {
      const oran = kalan / sure;
      kesik.zoom = { bas: Number(s.zoom.bas), son: yuvarla(Number(s.zoom.bas) + (Number(s.zoom.son) - Number(s.zoom.bas)) * oran) };
    }
    sonuc.push(kesik);
    kaynakIndeks = i;
    imlec += kalan;
    break;
  }
  // Çıkışa geçiş: son gerçek sahnenin geçişi çıkış klibine akar (1 sn bulanıklaşma).
  return { sahneler: sonuc, kaynakIndeks };
}

// Altyazı cue'ları: çıkış başladıktan sonra yazı yok (bitiş ekranı öğeleriyle çakışır).
function altyazilariKes(altyazilar, bas) {
  const sonuc = [];
  for (const c of altyazilar || []) {
    if (!c || Number(c.bas) >= bas) continue;
    sonuc.push(Number(c.son) > bas ? { ...c, son: yuvarla(bas) } : c);
  }
  return sonuc;
}

module.exports = { cikisPlani, sahneleriKes, altyazilariKes };
