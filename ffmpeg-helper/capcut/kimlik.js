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

// Proje adı hem klasör adı hem de CapCut'ın export edeceği dosyanın adı oluyor.
const projeAdi = (isId) => "ytp_" + isId;

// İze YALNIZCA draft'ı gerçekten etkileyen ayarlar girer. Tüm `ayar` nesnesini hashlemek
// cazipti ama içinde CapCut draft'ına hiç girmeyen alanlar var (exportKlasorleri, FFmpeg'e
// özgü preset/crf/zoomRenk...). Onlar değişince proje gereksiz yere geçersizleşir ve
// operatör CapCut'ta hazır duran projeyi yeniden üretilmiş bulur.
const izeGirenAyar = (ayar) => {
  const a = ayar || {};
  return [Number(a.genislik) || 0, Number(a.yukseklik) || 0, Number(a.fps) || 0];
};

// Hazırlık isteğinin parmak izi. Girdiler aynıysa devam edilir (yüklü medya ve üretilmiş
// proje bilgisi korunur), değiştiyse üretilmiş proje geçersizleşir.
//
// Anahtar sırasına bağlı olmasın diye nesne değil DİZİ serileştiriliyor: sıra kurgu gereği
// sabit, ayrı bir "kararlı JSON" yardımcısına gerek kalmıyor.
function hazirlikIzi(veri) {
  const v = veri || {};
  const govde = [
    (v.sahneler || []).map((s) => [
      Number((s || {}).sure) || 0,
      (s || {}).zoom ? [Number(s.zoom.bas), Number(s.zoom.son)] : null,
      (s || {}).gecis ? Number(s.gecis.sure) || 0 : null,
    ]),
    (v.altyazilar || []).map((c) => [
      Number((c || {}).bas) || 0,
      Number((c || {}).son) || 0,
      String((c || {}).metin || ""),
      (c || {}).vurgu ? [Number(c.vurgu[0]), Number(c.vurgu[1])] : null,
    ]),
    Number(v.sesSure) || 0,
    izeGirenAyar(v.ayar),
  ];
  return sha(JSON.stringify(govde)).slice(0, 16);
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

module.exports = { isIdUret, projeAdi, izeGirenAyar, hazirlikIzi, hazirlikKarari };
