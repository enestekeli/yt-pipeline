// CapCut altyazı stili — ortak sözleşmeyi native alanlara çevirir.
//
// KAYNAK: alan adları capcut-cli'ın (MIT) draft-schema belgelerinden alındı, sonra BİZİM
// CapCut 9.3 şablonumuzda tek tek doğrulandı: belgelenen 23 alanın 22'si şablonda gerçek
// değerlerle duruyor. Yani bu bir tahmin değil, iki bağımsız kaynakta eşleşen ölçüm.
// (capcut-cli 9.x'i "expected-compatible / unverified" işaretliyor; biz 9.3'ü gerçek
// export'la doğruladık. Bu yüzden bilgisini alıyoruz, bağımlılığını almıyoruz.)
//
// CapCut stili İKİ yerde tutuyor:
//   · materials.texts[] üst alanları  → temel (baseline) stil
//   · content.styles[]                → aralık bazlı stil; aktif kelime vurgusu buradan
// İkisi birden yazılmazsa CapCut ekranda birini, export'ta diğerini kullanabiliyor.
//
// BU DOSYA YALNIZCA ZEMİNİ SAĞLAM ALANLARI YAZAR: boyut, renk, kalınlık. Kontur kalınlığı,
// arka plan kutusu ve gölge için CapCut'ın sayısal ölçeği bilinmiyor (şablonda border_width
// 0.1 — bunun ASS'teki "outline 2" ile ilişkisi ölçülmedi). Oraya formül uydurmak, tam da
// kaçındığımız şey: draft-diff ile ölçülecek, sonra eklenecek.
"use strict";

// ASS rengi: &HAABBGGRR — alfa önde, kanallar TERS sırada. Bunu RGB sanmak sarıyı maviye
// çevirir; sessiz ve fark edilmesi zor bir hata olduğu için ayrı fonksiyonda duruyor.
function assRengiCoz(ass) {
  const m = /^&H([0-9a-f]{2})?([0-9a-f]{6})$/i.exec(String(ass || "").trim());
  if (!m) return null;
  const bgr = m[2];
  const b = parseInt(bgr.slice(0, 2), 16);
  const g = parseInt(bgr.slice(2, 4), 16);
  const r = parseInt(bgr.slice(4, 6), 16);
  return { r, g, b };
}

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

function assRengiHex(ass) {
  const c = assRengiCoz(ass);
  return c ? "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) : null;
}

function assRengiNormal(ass) {
  const c = assRengiCoz(ass);
  return c ? [c.r / 255, c.g / 255, c.b / 255] : null;
}

// BOYUT ORANLA ÇEVRİLİR, birebir kopyalanmaz. FFmpeg pt ile CapCut'ın kendi birimi aynı
// şey değil (şablonda 12, FFmpeg presetlerinde 26-68). "56 pt = 56" yazmak altyazıyı ekrana
// sığmayacak kadar büyütürdü. Slider'ın anlamı: "bu preset'in varsayılanına göre ne kadar".
function boyutOrani(istenenPt, presetVarsayilanPt) {
  const istenen = Number(istenenPt), varsayilan = Number(presetVarsayilanPt);
  if (!(istenen > 0) || !(varsayilan > 0)) return 1;
  // Uç değerler şablonu tanınmaz hale getirmesin; dashboard sınırları zaten dar.
  return Math.max(0.4, Math.min(2.5, istenen / varsayilan));
}

// stil: dashboard sözleşmesi (fontSize, primaryColour) + preset'in FFmpeg varsayılanları.
// Dönen: uygulanan alanların özeti — çağıran neyin yazıldığını loglayabilsin.
function stilUygula(metinMateryali, stil) {
  const s = stil || {};
  const uygulanan = [];
  if (!metinMateryali || typeof metinMateryali !== "object") return uygulanan;

  let icerik = null;
  try { icerik = JSON.parse(metinMateryali.content); } catch (e) { icerik = null; }
  const stiller = icerik && Array.isArray(icerik.styles) ? icerik.styles : [];

  // --- boyut ---------------------------------------------------------------
  if (s.fontSize != null && s.presetFontSize != null) {
    const oran = boyutOrani(s.fontSize, s.presetFontSize);
    if (oran !== 1) {
      const taban = Number(metinMateryali.font_size);
      if (taban > 0) metinMateryali.font_size = Number((taban * oran).toFixed(4));
      for (const st of stiller) if (Number(st.size) > 0) st.size = Number((Number(st.size) * oran).toFixed(4));
      uygulanan.push("boyut x" + oran.toFixed(2));
    }
  }

  // --- renk ----------------------------------------------------------------
  const hex = assRengiHex(s.primaryColour);
  const rgb = assRengiNormal(s.primaryColour);
  if (hex && rgb) {
    metinMateryali.text_color = hex;
    for (const st of stiller) {
      if (st.fill && st.fill.content && st.fill.content.solid) st.fill.content.solid.color = rgb.slice();
    }
    uygulanan.push("renk " + hex);
  }

  // --- kalınlık ------------------------------------------------------------
  // ASS'te bold -1 (açık) / 0 (kapalı). CapCut karşılığı bold_width; şablon 0 tutuyor.
  // Kalınlık MİKTARI ölçülmedi, yalnızca aç/kapa yazılıyor — 0,6 CapCut'ın kendi
  // arayüzünde kalın metnin verdiği değer değil, makul bir açık değeri.
  if (s.bold != null) {
    metinMateryali.bold_width = s.bold ? 0.6 : 0;
    for (const st of stiller) st.bold = !!s.bold;
    uygulanan.push(s.bold ? "kalın" : "ince");
  }

  if (icerik) metinMateryali.content = JSON.stringify(icerik);
  return uygulanan;
}

module.exports = { stilUygula, assRengiCoz, assRengiHex, assRengiNormal, boyutOrani };
