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

module.exports = { isIdUret, projeAdi, izeGirenAyar, hazirlikIzi };
