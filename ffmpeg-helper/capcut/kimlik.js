// CapCut işinin kimliği ve hazırlık parmak izi — SAF fonksiyonlar, yan etkisi yok.
//
// HTTP katmanından ayrı duruyorlar ki doğrudan test edilebilsinler: server.js require
// edildiğinde çıktı/yükleme klasörlerini oluşturuyor, dolayısıyla testten çağrılamıyor.
// Bu dosya yalnızca hesap yapıyor.
"use strict";

const crypto = require("crypto");

const sha = (metin) => crypto.createHash("sha256").update(metin).digest("hex");

// KENDİ AD ALANI. FFmpeg tarafı sha256(jobId) kullanıyor; aynı jobId için iki motor aynı iş
// klasörünü ve meta.json'u paylaşırsa motor değiştirilen işte metadata birbirini ezer.
// FFmpeg'in kimlik üretimine dokunulmuyor (mevcut render önbelleği bozulmasın).
const isIdUret = (jobId) => sha("capcut:" + String(jobId)).slice(0, 32);

// Proje adı hem klasör adı hem de CapCut'ın export edeceği dosyanın adı oluyor. Bu yüzden
// OKUNUR olmalı: operatör CapCut proje listesinde ve Masaüstündeki mp4 yığınında hangisinin
// hangi video olduğunu ayırt edebilmeli. "ytp_<32 hane hash>" bunu imkânsız kılıyordu.
//
// Sonda kısa kimlik KALIYOR: aynı başlıkla iki iş açılırsa (ya da başlık sonradan
// değişirse) klasörler çakışmamalı. Kimlik olmadan ad alanı koruması kaybolur.
const KISALT = 8;

// CapCut EXPORT DOSYA ADINI 45 KARAKTERDE KESİYOR (ölçüldü: 57 karakterlik proje adı
// diskte "...horen_.mp4" olarak çıktı). Kesilen kısımda kimlik kalırsa ad alanı koruması
// yok olur: benzer başlıklı iki iş aynı dosya adını üretir ve izleyici birinin export'unu
// diğerinin çıktısı sanabilir. Bu yüzden slug, kimlik SIĞACAK şekilde kırpılıyor.
const AD_TAVAN = 40;              // 45'in altında pay bırakıyor
function adSlug(baslik) {
  return String(baslik || "")
    .replace(/[İI]/g, "i").replace(/[ıI]/g, "i")
    .toLocaleLowerCase("tr")
    .replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, AD_TAVAN - KISALT - 1)
    .replace(/_+$/, "");
}
const projeAdi = (isId, baslik) => {
  const slug = adSlug(baslik);
  return slug ? slug + "_" + String(isId).slice(0, KISALT) : "ytp_" + isId;
};

// İze YALNIZCA draft'ı gerçekten etkileyen ayarlar girer. Tüm `ayar` nesnesini hashlemek
// cazipti ama içinde CapCut draft'ına hiç girmeyen alanlar var (exportKlasorleri, FFmpeg'e
// özgü preset/crf/zoomRenk...). Onlar değişince proje gereksiz yere geçersizleşir ve
// operatör CapCut'ta hazır duran projeyi yeniden üretilmiş bulur.
const izeGirenAyar = (ayar) => {
  const a = ayar || {};
  // Altyazı stili draft'ı GERÇEKTEN değiştiriyor (preset hangi metin kalıbının klonlanacağını,
  // mode cue'ların kelimelere bölünüp bölünmeyeceğini belirliyor). İze girmezse operatör
  // dashboard'dan preset'i değiştirir, proje "aynı girdi" sayılır ve ESKİ stille kalırdı.
  //
  // Yalnızca draft'a giren alanlar: FFmpeg'e özgü olanlar (preset/crf/zoomRenk...) burada yok,
  // yoksa proje sebepsiz geçersizleşir ve operatörün düzenlemeleri silinirdi.
  const st = a.altyaziStili || {};
  return [
    Number(a.genislik) || 0, Number(a.yukseklik) || 0, Number(a.fps) || 0,
    String(st.preset || ""), String(st.mode || ""), String(st.animation || ""),
    st.fontSize == null ? "" : String(st.fontSize),
    String(st.primaryColour || ""),
    st.kapali ? "kapali" : "",
    // Çıkış bölümü draft'ı değiştiriyor (son sahne kesilir, çıkış klibi + ses izi eklenir).
    a.cikis ? [Number(a.cikis.sure) || 0, a.cikis.sonParagrafBas == null ? "" : Number(a.cikis.sonParagrafBas), String(a.cikis.kanal || "")] : "",
    // Shorts alanları yalnız VARSA eklenir: eklenmesi yatay işlerin mevcut izini değiştirmesin
    // (değişirse hazır duran projeler sebepsiz yeniden üretilir).
    ...(a.dikey ? ["dikey"] : []),
    ...(Number(a.minKlip) > 0 && Number(a.minKlip) !== 4.5 ? ["minKlip", Number(a.minKlip)] : []),
    ...(a.kapanisKarti ? ["kapanis", String(a.kapanisKarti.metin || ""), Number(a.kapanisKarti.sure) || 0] : []),
    // Draft'ı değiştiren diğer ayarlar (ölçüldü 2026-10-20: zoom hedefi 1.4→1.0 yapılınca proje
    // "devam" sayılıyor, /durum önceki turun export'unu eski zoom'la kabul ediyordu). Hepsi
    // yalnız varsayılandan SAPINCA eklenir ki hazır duran projelerin izi değişmesin.
    ...(a.zoom === false ? ["zoom-kapali"] : []),
    ...(Number(a.zoomHedef) > 0 && Number(a.zoomHedef) !== 1.4 ? ["zoomHedef", Number(a.zoomHedef)] : []),
    ...(Number(a.zoomSon) > 1 ? ["zoomSon", Number(a.zoomSon)] : []),
    ...(a.gecis === false ? ["gecis-kapali"] : []),
    ...(Number(a.gecisSuresi) > 0 && Number(a.gecisSuresi) !== 0.7 ? ["gecisSuresi", Number(a.gecisSuresi)] : []),
    ...(a.kelimeOnceleme ? ["kelimeOnceleme"] : []),
    ...(st.animasyonGiris ? ["animGiris", String(st.animasyonGiris)] : []),
    ...(st.animasyonCikis ? ["animCikis", String(st.animasyonCikis)] : []),
    ...(a.altyaziStilDegerleri ? ["stilDeger", String(a.altyaziStilDegerleri.fontSize ?? ""), String(a.altyaziStilDegerleri.outline ?? ""),
        String(a.altyaziStilDegerleri.outlineColour ?? ""), String(a.altyaziStilDegerleri.borderStyle ?? "")] : []),
  ];
};

// Hazırlık isteğinin parmak izi. Girdiler aynıysa devam edilir (yüklü medya ve üretilmiş
// proje bilgisi korunur), değiştiyse üretilmiş proje geçersizleşir.
//
// Anahtar sırasına bağlı olmasın diye nesne değil DİZİ serileştiriliyor: sıra kurgu gereği
// sabit, ayrı bir "kararlı JSON" yardımcısına gerek kalmıyor.
function hazirlikIzi(veri) {
  const v = veri || {};
  // Sahne süreleri ve altyazı segmentleri artık helper'da türetiliyor (ortak zamanlama
  // kaynağı), dolayısıyla ize GİRDİLER giriyor: kaç görsel, hangi SRT, hangi scene plan,
  // hangi çıktı ayarı. Türetilmiş değerleri hashlemek aynı bilgiyi ikinci kez saymak olurdu.
  const govde = [
    Number(v.gorselSayisi) || 0,
    String(v.srt || ""),
    scenePlanOzeti(v.scenePlan),
    izeGirenAyar(v.ayar),
  ];
  return sha(JSON.stringify(govde)).slice(0, 16);
}

// Scene plan'dan yalnızca zamanlamayı belirleyen alanlar; reason/visualSubject gibi tanısal
// alanlar değişince proje gereksiz yere geçersizleşmesin (parmakIzi ile aynı yaklaşım).
function scenePlanOzeti(sp) {
  if (!sp || !Array.isArray(sp.plan)) return null;
  return [sp.scenePlanVersion || 1, sp.plan.map((x) => (typeof x.startSec === "number" ? [x.imageIndex, x.startSec] : [x.imageIndex, x.cueStart, x.cueEnd]))];
}

// Hazırlık isteği geldiğinde: devam mı, sıfırdan mı?
//
// Draft'ın geçerliliği İKİ şeye birden bağlı: kurgu (süreler, zoom, geçiş, altyazı, ayar) ve
// MEDYA. Yalnızca kurguya bakmak gerçek bir hataydı: operatör dört görseli değiştirdiğinde
// kurgu izi aynı kalıyor, "devam" deniyor ve üretilmiş proje bilgisi (projeUretildi/beklenen)
// korunuyordu. Sonuç: bayat medya diskten siliniyor ama proje "hazır" görünüyor ve önceki turun
// export'u tazelik filtresinden geçip yeni işin çıktısı sanılabiliyordu.
//
// Medya değişince draft'ın kendisi de yeniden üretilmeli: dosya yolları aynı kalsa bile
// CapCut'ın küçük resim/medya analizi önbelleğinin eski dosyayı tutmadığını garanti edemeyiz.
// BİLİNMEYEN MEDYA KİMLİĞİ "aynı" SAYILMAZ. Çağıran medyaIzi göndermezse iki taraf da null
// olur ve `null === null` sessizce "medya değişmedi" derdi — korumanın tamamı, tam da onu
// gerektiren durumda (adapter alanı göndermeyi unutmuş) devre dışı kalırdı.
//
// Belirsizlikte iki eylemin maliyeti farklı, o yüzden farklı davranıyorlar:
//   · draft'ı yeniden üretmek UCUZ (saniyeler) → kanıt yoksa yeniden üret
//   · yüklü medyayı silmek PAHALI (80 görselin yeniden yüklenmesi) → yalnızca iki BİLİNEN
//     değer farklıysa sil
function hazirlikKarari(eski, yeni) {
  const ayniKurgu = !!eski && eski.motor === "capcut" && eski.iz === yeni.iz;
  const eskiIz = eski ? eski.medyaIzi : null;
  const yeniIz = yeni ? yeni.medyaIzi : null;
  const medyaBilinmiyor = eskiIz == null || yeniIz == null;
  const ayniMedya = !!eski && !medyaBilinmiyor && eskiIz === yeniIz;
  return {
    devam: ayniKurgu && ayniMedya,
    ayniKurgu,
    ayniMedya,
    medyaBilinmiyor,
    medyaBayat: !medyaBilinmiyor && eskiIz !== yeniIz,   // diskteki görseller/ses silinmeli
  };
}

module.exports = { isIdUret, projeAdi, adSlug, izeGirenAyar, hazirlikIzi, hazirlikKarari };
