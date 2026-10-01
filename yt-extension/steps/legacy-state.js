// LegacyStateAdapter: eski runtime durum makinesi → generic adım kimliği.
//
// Migration borcunun TEK yaşadığı yer burası. StepRegistry generic kalsın diye durum
// adları (KONU_BULMA, FFMPEG_MONTAJ, GEMINI_KONTROL...) yalnızca bu tabloda geçer.
// Durum makinesi bir gün emekliye ayrıldığında silinecek dosya da bu.
//
//     Legacy State → LegacyStateAdapter → StepRegistry → StepRuntime → Step
import * as registry from "./registry.js";

// Eski durum → { adım kimliği, adım işlemi }.
export const DURUM_ADIMLARI = Object.freeze({
  KONU_BULMA:           { adim: "topic",       islem: "uret" },
  ARASTIRMA_YAPILIYOR:   { adim: "research",    islem: "uret" },
  ANLATI_HAZIRLANIYOR:    { adim: "narrative",   islem: "uret" },
  SENARYO_YAZILIYOR:    { adim: "script",      islem: "uret" },
  SENARYO_DUZELTILIYOR: { adim: "script",      islem: "duzelt" },
  GEMINI_KONTROL:       { adim: "quality",     islem: "uret" },
  BASLIK_VE_PAKET:      { adim: "package",     islem: "uret" },
  ONAY_BEKLIYOR_BASLIK: { adim: "package",     islem: "onayla" },
  GORSEL_PROMPT:        { adim: "visual",      islem: "uret" },
  MEDYA_PLAN:           { adim: "media",       islem: "planla" },
  FLOW_URETIM:          { adim: "media",       islem: "uret" },
  ONAY_BEKLIYOR_GORSEL: { adim: "media",       islem: "onayla" },
  SESLENDIRME:          { adim: "audio",       islem: "uret" },
  ACIKLAMA_YAZILIYOR:   { adim: "description", islem: "uret" },
  ONAY_BEKLIYOR_VIDEO:  { adim: "render",      islem: "onayla" },
  FFMPEG_MONTAJ:        { adim: "render",      islem: "uret" },
});

// Generic adımın eski durum makinesindeki giriş noktası. WorkflowEngine migration
// döneminde workflow dışı adımları atlarken buradan eski runtime state'e döner.
export const ADIM_GIRIS_DURUMU = Object.freeze({
  topic: "KONU_BULMA",
  research: "ARASTIRMA_YAPILIYOR",
  narrative: "ANLATI_HAZIRLANIYOR",
  script: "SENARYO_YAZILIYOR",
  quality: "GEMINI_KONTROL",
  package: "BASLIK_VE_PAKET",
  visual: "GORSEL_PROMPT",
  media: "MEDYA_PLAN",
  audio: "SESLENDIRME",
  description: "ACIKLAMA_YAZILIYOR",
  render: "ONAY_BEKLIYOR_VIDEO",
});

// Tabloya GİRMEYEN akış durumları. Burada olmak "unutuldu" değil, "orkestratörün kendi
// işi" demek: kuyruğa alma, operatör seçimi ve onay kapıları. Sözleşme testi bu listeyle
// tablonun birlikte TÜM akış durumlarını kapsadığını doğrular — biri eklenip diğerine
// yazılmazsa sessizce düşmesin.
// (Ana akış dışı YAN_DURUMLAR — GORSEL_DEGISTIRME, EK_GORSEL_YAZILIYOR — da orkestratörde
// kalır: operatörün tetiklediği kısa ömürlü işlemler, workflow adımı değiller.)
export const ORKESTRATOR_DURUMLARI = Object.freeze([
  "SIRADA",                 // kuyruk girişi: konu var mı yok mu, yönlendirme
  "ONAY_BEKLIYOR_KONU",     // operatör fikir seçer
  "GEMINI_ONAY_BEKLIYOR",   // operatör kalite raporunu kabul eder
  "ONAY_BEKLIYOR_PROMPT",   // operatör storyboard'ı onaylar (x2 çoğaltma burada sabitlenir)
]);

// Orkestratör durumları bir step handler'ı değildir, ama workflow geçişinde "nereden
// geliyoruz?" sorusunun cevabı gerekir. Bu sahiplik bilinmezse engine workflow başından
// aramaya başlayıp kalite onayından sonra topic'e geri sarabilir.
export const ORKESTRATOR_ADIM_SAHIBI = Object.freeze({
  ONAY_BEKLIYOR_KONU: "topic",
  GEMINI_ONAY_BEKLIYOR: "quality",
  ONAY_BEKLIYOR_PROMPT: "visual",
});

// Durumun adım karşılığı. Eşleşme yoksa null — çağıran kendi switch'ine devam eder.
export function durumEslemesi(durum) {
  return Object.prototype.hasOwnProperty.call(DURUM_ADIMLARI, durum) ? DURUM_ADIMLARI[durum] : null;
}

export function durumSahibi(durum) {
  const esleme = durumEslemesi(durum);
  if (esleme) return esleme.adim;
  return Object.prototype.hasOwnProperty.call(ORKESTRATOR_ADIM_SAHIBI, durum)
    ? ORKESTRATOR_ADIM_SAHIBI[durum]
    : null;
}

export function durumAdimi(durum) {
  const esleme = durumEslemesi(durum);
  return esleme ? registry.adimBul(esleme.adim) : null;
}

// Bir runtime durumunu adım kaydı üzerinden yürüt. Eşleşme yoksa false döner ve
// orkestratör kendi dallarına (ve tanınmayan durum için default'una) devam eder.
// Üretimde çağıran lib/workflow-engine.js (kanal workflow'una bakan sürüm); bu ham
// sürüm sözleşme testinin tuttuğu "bilinmeyen durum false döner" kuralını taşır.
export async function durumuIlerlet(job, runtime) {
  const esleme = durumEslemesi(job && job.durum);
  if (!esleme) return false;
  await registry.islemBul(esleme.adim, esleme.islem)(job, runtime);
  return true;
}
