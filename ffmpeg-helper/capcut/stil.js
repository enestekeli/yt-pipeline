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
// BU DOSYA YALNIZCA ZEMİNİ SAĞLAM ALANLARI YAZAR: boyut, renk, kalınlık, kontur, arka plan.
// GÖLGE bilerek dışarıda: kaynaklar çelişiyor (pyCapCut gölgeyi content.styles[].shadows[]
// içine diffuse/100/6 ölçeğiyle yazıyor, bizim 9.3 şablonumuzda ise üst alanlar var —
// shadow_smoothing 0.45 o ölçekte diffuse=270 demek, aralık ise 0-100). Ölçülmeden yazmak
// tam da kaçındığımız şey.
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

const birim = (x) => Math.max(0, Math.min(1, Number(x)));

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

function assRengiHex(ass) {
  const c = assRengiCoz(ass);
  return c ? "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) : null;
}

// ASS'te AA SAYDAMLIK'tır, opaklık değil: 00 = tam opak, FF = tam saydam. Bunu opaklık
// sanmak kutuyu görünmez yapar (backColour &H80... → 0.5 yerine 0.5 çıkar ama &H00... →
// 0 yerine 1 olmalı). Tersine çevirmek şart.
function assSaydamlik(ass) {
  const m = /^&H([0-9a-f]{2})([0-9a-f]{6})$/i.exec(String(ass || "").trim());
  if (!m) return null;
  return 1 - parseInt(m[1], 16) / 255;
}

function assRengiNormal(ass) {
  const c = assRengiCoz(ass);
  return c ? [c.r / 255, c.g / 255, c.b / 255] : null;
}

// BOYUT ORANLA ÇEVRİLİR, birebir kopyalanmaz. FFmpeg pt ile CapCut'ın kendi birimi aynı
// şey değil (şablonda 12, FFmpeg presetlerinde 26-68). "56 pt = 56" yazmak altyazıyı ekrana
// sığmayacak kadar büyütürdü.
//
// REFERANS NOKTASI: şablondaki altyazının Classic'e denk geldiği KABUL EDİLİYOR. Bu bir
// ölçüm değil KALİBRASYON SABİTİ — tek bir videoya bakıp düzeltilebilir, şemayla ilgisi yok.
// Sabit olmadan tüm presetler CapCut'ta AYNI boyutta çıkıyordu: preset seçmek boyut
// açısından hiçbir şey değiştirmiyordu.
const REFERANS_FFMPEG_PT = 66;   // classic

function boyutOrani(hedefPt, referansPt) {
  const hedef = Number(hedefPt), referans = Number(referansPt || REFERANS_FFMPEG_PT);
  if (!(hedef > 0) || !(referans > 0)) return 1;
  // Alt sınır minimal'ı (26/66 = 0,39) kırpmayacak kadar düşük.
  return Math.max(0.3, Math.min(2.5, hedef / referans));
}

// KONTUR ÖLÇÜLDÜ (draft-diff, CapCut 9.3): arayüzdeki kalınlık kaydırıcısı 50 → 0.1,
// 66 → 0.13184. Yani depolanan değer UI/500 ve iki alan BİRLİKTE hareket ediyor:
//   materials.texts[].border_width
//   materials.texts[].content.styles[].strokes[].width
// Bu bir ölçüm; aşağıdaki ASS eşlemesi ise KALİBRASYON: classic'in "outline 2"si şablonun
// varsayılanına (0.1 = UI 50) denk kabul edildi. Kalibrasyon videoya bakıp düzeltilebilir,
// ölçüm düzeltilmez.
const KONTUR_BIRIM = 0.05;        // ASS outline 1 birimi; outline 2 → 0.10 (şablon), 4 → 0.20 (UI 100)
const KONTUR_TAVAN = 0.2;         // CapCut kaydırıcısının üst ucu

// check_flag BİT MASKESİ. Kaynak: pyCapCut (Apache-2.0) text_segment.py — taban 7, üstüne
// kontur |8, arka plan |16, gölge |32 (ayrıca karışım +4, parlama +64). Bizim 9.3 ölçümümüz
// bunu birebir doğruluyor: şablonda 7|8|32 = 47, arka plan açılınca |16 = 63.
//
// capcut-cli bu alana sabit 7 yazıp bitleri hiç açıklamıyor; yalnızca ona baksaydık
// şablon-klonlanmış materyallerde yanlış değer yazardık. İki bağımsız kaynak + kendi
// ölçümümüz aynı şeyi söylediği için artık tahmin değil.
const BAYRAK_TABAN   = 7;
const BAYRAK_KONTUR  = 8;
const BAYRAK_ARKAPLAN = 16;
const BAYRAK_GOLGE   = 32;
const BAYRAK_PARLAMA = 64;

// CapCut gölgeyi açtığında ürettiği değer: diffuse 0.025 = 15/100/6.
const GOLGE_VARSAYILAN_DIFFUSE = 15;

// "#rrggbb" → ASS biçimine çevirmeden doğrudan normalize etmek için küçük köprü.
const sHex = (hex) => {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return null;
  const r = m[1].slice(0, 2), g = m[1].slice(2, 4), b = m[1].slice(4, 6);
  return "&H00" + b + g + r;   // ASS BGR sırası
};

function konturGenisligi(assOutline) {
  const o = Number(assOutline);
  if (!Number.isFinite(o) || o <= 0) return 0;
  return Math.min(KONTUR_TAVAN, Number((o * KONTUR_BIRIM).toFixed(6)));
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
  // Hedef: kullanıcının slider'ı varsa o, yoksa PRESET'İN varsayılanı. İkincisi olmadan
  // presetler CapCut'ta birbirinden ayırt edilemiyordu.
  const hedefPt = s.fontSize != null ? Number(s.fontSize) : Number(s.presetFontSize);
  if (hedefPt > 0) {
    const oran = boyutOrani(hedefPt, REFERANS_FFMPEG_PT);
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
  // YALNIZCA content.styles[].bold yazılıyor: belgelenmiş ve BOOLEAN, yorum payı yok.
  // Üst alandaki bold_width SAYISAL bir ölçek ve karşılığı ÖLÇÜLMEDİ; ilk sürümde oraya
  // "makul" diye 0,6 yazmıştım — kendi kuralımızı çiğnemek oluyordu. Ölçülene kadar
  // o alana dokunulmuyor.
  if (s.bold != null) {
    for (const st of stiller) st.bold = !!s.bold;
    uygulanan.push(s.bold ? "kalın" : "ince");
  }

  // --- kontur --------------------------------------------------------------
  // outline 0 (box preset) konturu KAPATIR — 0 yazmak da bir karar, alanı atlamak değil.
  if (s.outline != null) {
    const genislik = konturGenisligi(s.outline);
    metinMateryali.border_width = genislik;
    // KONTUR BİTİ ÖLÇÜLDÜ (CapCut 9.3): vuruş kapatılınca check_flag 63 → 55, yani 8'lik bit
    // temizleniyor. pyCapCut'ın semantiği bizde de geçerli. Bayrağı yönetmezsek box preset'i
    // "kontur yok" (width 0) derken bayrakta "kontur açık" kalır — çelişkili durum.
    const bayrak = Number(metinMateryali.check_flag);
    if (Number.isFinite(bayrak)) {
      metinMateryali.check_flag = genislik > 0 ? (bayrak | BAYRAK_KONTUR) : (bayrak & ~BAYRAK_KONTUR);
    }
    for (const st of stiller) {
      // Dizi YOKSA oluşturuluyor. CapCut bazı düzenlemelerde (ölçüldü: arka plan açılınca)
      // strokes dizisini tamamen düşürüyor; "varsa güncelle" mantığı o şablonda konturu
      // sessizce uygulamıyordu — kullanıcı kontur seçiyor, videoda kontur yok.
      // Kontur KAPALIYKEN CapCut diziyi tamamen siliyor (ölçüldü); boş dizi bırakmak yerine
      // aynısını yapıyoruz ki draft CapCut'ın kendi yazdığından ayırt edilemesin.
      if (genislik <= 0) {
        delete st.strokes;
      } else if (!Array.isArray(st.strokes) || !st.strokes.length) {
        st.strokes = [{ content: { render_type: "solid", solid: { color: [0, 0, 0] } }, width: genislik, mode: 0 }];
      } else {
        for (const kontur of st.strokes) kontur.width = genislik;
      }
    }
    uygulanan.push("kontur " + genislik);
  }
  const konturHex = assRengiHex(s.outlineColour);
  const konturRgb = assRengiNormal(s.outlineColour);
  if (konturHex && konturRgb) {
    metinMateryali.border_color = konturHex;
    for (const st of stiller) {
      if (Array.isArray(st.strokes)) {
        for (const kontur of st.strokes) {
          if (kontur.content && kontur.content.solid) kontur.content.solid.color = konturRgb.slice();
        }
      }
    }
    uygulanan.push("kontur rengi " + konturHex);
  }

  // --- arka plan kutusu ----------------------------------------------------
  // ÖLÇÜLDÜ (draft-diff, CapCut 9.3):
  //   background_style : 0 → 1        (aç/kapa)
  //   background_alpha : 1 → 0.4955   (arayüzde %50 → UI/100)
  //   check_flag       : 47 → 63      (16'lık bit)
  //
  // check_flag'i yazmak ŞART: aynı dosyadaki üç altyazıdan arka planı açık olan 63,
  // kapalı olan ikisi 47 tutuyor. Yalnızca background_style yazıp bu biti atlarsak CapCut
  // kutuyu yok sayabilir — kullanıcı "box" seçer, videoda kutu çıkmaz.
  if (s.arkaPlan != null) {
    const acik = !!s.arkaPlan;
    metinMateryali.background_style = acik ? 1 : 0;
    const bayrak = Number(metinMateryali.check_flag);
    if (Number.isFinite(bayrak)) {
      metinMateryali.check_flag = acik ? (bayrak | BAYRAK_ARKAPLAN) : (bayrak & ~BAYRAK_ARKAPLAN);
    }
    if (acik) {
      const saydamlik = Number(s.arkaPlanSaydamlik);
      if (Number.isFinite(saydamlik)) metinMateryali.background_alpha = birim(saydamlik);
      const bgHex = assRengiHex(s.arkaPlanRengi);
      if (bgHex) metinMateryali.background_color = bgHex;
      // Kutu geometrisi: ölçekleri iki bağımsız kaynak da [0,1] diye tanımlıyor
      // (pyCapCut TextBackground, capcut-cli --bg-* seçenekleri) ve alanların hepsi bizim
      // 9.3 şablonumuzda mevcut. Verilmeyen alan ŞABLONDAN gelir — sıfırlamak, operatörün
      // kutu ayarını sessizce ezmek olurdu.
      if (Number.isFinite(Number(s.arkaPlanYuvarlaklik))) metinMateryali.background_round_radius = birim(s.arkaPlanYuvarlaklik);
      if (Number.isFinite(Number(s.arkaPlanGenislik)))    metinMateryali.background_width  = birim(s.arkaPlanGenislik);
      if (Number.isFinite(Number(s.arkaPlanYukseklik)))   metinMateryali.background_height = birim(s.arkaPlanYukseklik);
    }
    uygulanan.push(acik ? "arka plan açık" : "arka plan kapalı");
  }

  // --- gölge ---------------------------------------------------------------
  // ÖLÇÜLDÜ (CapCut 9.3): gölge açılınca has_shadow false→true VE content.styles[].shadows[]
  // dizisi oluşuyor (kapalıyken hiç yok). Diffuse değeri 0.025 çıktı — pyCapCut'ın
  // diffuse/100/6 ölçeğiyle birebir (15/100/6 = 0.025), yani onların modeli burada doğru.
  //
  // BAYRAK YÖNETİLİYOR, ama bu sonuca iki adımda gelindi ve arada bir kez yanıldım:
  //
  //   1. Gölge açıldı → check_flag 55 → 55. "Bu bit gölgeyi izlemiyor" sanmıştım. Bit ZATEN
  //      set'ti (şablonda başından beri öyleydi, has_shadow false olmasına rağmen).
  //   2. Sonraki turda operatör gölgeyi ve arka planı KAPATIP parıltıyı açtı → 55 → 71.
  //      Yani 32 ve 16 düştü, 64 geldi: bitler gerçekten özellikleri izliyor.
  //
  // Kritik ayrıntı: background_style alanı 1 KALDIĞI HALDE 16 biti düştü. Asıl belirleyici
  // BAYRAK; alanlar kapatıldıktan sonra da eski değerleriyle duruyor. Bu yüzden bir özelliği
  // kapatırken hem alanı hem biti yazmak gerekiyor — yalnız alanı yazmak, CapCut'ın hâlâ
  // "açık" saydığı bir stil bırakır.
  //
  // Şablonda bitin has_shadow false iken set görünmesi çözülmemiş bir tutarsızlık; bizim
  // yazmamız onu zaten senkrona çekiyor.
  //
  // Gölgenin PARAMETRELERİ (renk, mesafe, açı, yayılma) şablondan alınıyor: preset yalnızca
  // aç/kapa söylüyor. ASS'teki "shadow: 1" ile CapCut'ın distance 5'i arasında ölçülmüş bir
  // eşleme yok; uydurmak yerine operatörün şablondaki ayarı geçerli.
  if (s.golge != null) {
    const acik = !!s.golge;
    metinMateryali.has_shadow = acik;
    const gBayrak = Number(metinMateryali.check_flag);
    if (Number.isFinite(gBayrak)) {
      metinMateryali.check_flag = acik ? (gBayrak | BAYRAK_GOLGE) : (gBayrak & ~BAYRAK_GOLGE);
    }
    for (const st of stiller) {
      if (!acik) { delete st.shadows; continue; }
      if (Array.isArray(st.shadows) && st.shadows.length) continue;   // şablonunki korunur
      st.shadows = [{
        content: { render_type: "solid", solid: { color: assRengiNormal(sHex(metinMateryali.shadow_color)) || [0, 0, 0] } },
        alpha: Number(metinMateryali.shadow_alpha ?? 0.9),
        distance: Number(metinMateryali.shadow_distance ?? 5),
        angle: Number(metinMateryali.shadow_angle ?? -45),
        diffuse: GOLGE_VARSAYILAN_DIFFUSE / 100 / 6,
        thickness_projection_enable: false,
        thickness_projection_angle: Number(metinMateryali.shadow_angle ?? -45),
        thickness_projection_distance: 0,
      }];
    }
    uygulanan.push(acik ? "gölge açık" : "gölge kapalı");
  }

  // --- parıltı (bloom) -----------------------------------------------------
  // ÖLÇÜLDÜ: parıltı açılınca check_flag |= 64 ve metin segmentine "bloom" tipinde ayrı bir
  // effect materyali bağlanıyor. Materyalin kendisini taslak.js taşıyor (şablondan klonlanır
  // ya da düşürülür); burada yalnızca bayrak yazılıyor — alan ve bayrak birlikte gitmezse
  // CapCut kapalıyken bile "açık" sayabiliyor (bkz. background_style örneği).
  if (s.parlama != null) {
    const pBayrak = Number(metinMateryali.check_flag);
    if (Number.isFinite(pBayrak)) {
      metinMateryali.check_flag = s.parlama ? (pBayrak | BAYRAK_PARLAMA) : (pBayrak & ~BAYRAK_PARLAMA);
    }
    uygulanan.push(s.parlama ? "parıltı açık" : "parıltı kapalı");
  }

  if (icerik) metinMateryali.content = JSON.stringify(icerik);
  return uygulanan;
}

module.exports = { stilUygula, assSaydamlik, REFERANS_FFMPEG_PT, konturGenisligi,
  BAYRAK_TABAN, BAYRAK_KONTUR, BAYRAK_ARKAPLAN, BAYRAK_GOLGE, assRengiCoz, assRengiHex, assRengiNormal, boyutOrani };
