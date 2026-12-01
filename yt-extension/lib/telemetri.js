import { bekliyorMu } from "./external-ai.js";
// Üretim telemetrisi — SESSİZ kayıt. Arayüzü yok, otomatik karar vermez.
//
// Neden şimdi: ileride "hangi konfigürasyon daha iyi çalışıyor" sorusunu sormak
// isteyeceğiz. O gün geldiğinde bugünkü üretimleri geri getiremeyiz. Analiz ekranını
// ve otomatik yönlendirmeyi bugün yazmıyoruz — sadece veriyi kaybetmiyoruz.
//
// KAYDEDİLMEYENLER: üretilen tam metin. Senaryo 25 bin karakter; her üretimi saklamak
// storage'ı şişirir ve zaten job'da duruyor. Onun yerine uzunluk + kısa önizleme + hash
// tutulur; hangi çıktının hangi konfigürasyondan geldiği bu üçüyle eşleştirilebilir.
//
// prompt_version: prompt METNİNİN hash'i. Elle sürüm numarası tutmak, promptlar
// arayüzden düzenlenebildiği için kaçınılmaz olarak kayardı. Hash otomatik: prompt
// değişince sürüm de değişir, hiç kimse bir şey yapmasa bile.

import { kayitListesi } from "./kayit-listesi.js";

const KEY = "telemetri";
const LIMIT = 500; // ~yüzlerce üretim; storage'ı şişirmeden anlamlı geçmiş

// Liste bellekte, yalnız yazılır (bkz. lib/kayit-listesi.js). Her üretim kaydı için
// 500 kaydı okuyup geri yazmak gereksizdi.
const liste = kayitListesi(KEY, LIMIT);

function hash(deger) {
  const s = deger == null ? "" : String(deger);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function promptSurumu(promptMetni) {
  return hash(promptMetni);
}

// kayit: { adim, saglayici, model, promptSurum, jobId, sure, hata }
// cikti: üretilen metin (saklanmaz — ölçülür)
export async function yaz(kayit, cikti) {
  try {
    const metin = cikti == null ? "" : String(cikti);
    const satir = {
      ts: Date.now(),
      adim: kayit.adim || "",
      saglayici: kayit.saglayici || "",
      model: kayit.model || "",
      promptSurum: kayit.promptSurum || "",
      jobId: kayit.jobId || "",
      sure: Number(kayit.sure) || 0,
      hata: kayit.hata ? String(kayit.hata).slice(0, 200) : null,
      // Çıktının kendisi değil ölçüsü: uzunluk, hash ve kısa önizleme.
      uzunluk: metin.length,
      ciktiHash: metin ? hash(metin) : null,
      onizleme: metin ? metin.slice(0, 120) : null,
    };
    await liste.ekle(satir);
  } catch (e) {
    // Telemetri ASLA üretimi bozmaz. Yazılamadıysa sessizce geç.
  }
}

export async function oku() {
  return liste.oku();
}

// Bir üretimi ölçüp kaydeden sarmalayıcı. Hata da kaydedilir: "hangi konfigürasyon
// daha çok patlıyor" sorusu da ileride sorulacak.
export async function olc(kayit, calistir) {
  const t0 = Date.now();
  try {
    const sonuc = await calistir();
    await yaz({ ...kayit, sure: Date.now() - t0 }, kayit.ciktiCikar ? kayit.ciktiCikar(sonuc) : sonuc);
    return sonuc;
  } catch (e) {
    if (!bekliyorMu(e)) await yaz({ ...kayit, sure: Date.now() - t0, hata: (e && e.message) || String(e) }, null);
    throw e;
  }
}
