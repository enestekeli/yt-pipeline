// StepRegistry: üretim adımlarının TEK kataloğu.
//
// Amaç şimdilik küçük ve somut: "hangi runtime durumu hangi adıma ait" sorusunu
// background.js'teki dev switch yerine VERİDEN cevaplamak. Workflow motoru henüz yok;
// bu yüzden burada iş sırası da, kanal bilgisi de YOK — yalnızca kimlik + eşleme.
//
// KRİTİK AYRIM: WORKFLOW ADIMI != RUNTIME DURUMU.
// Bir kavramsal adım birden çok eski duruma karşılık gelebiliyor (script → yazım +
// düzeltme, media → plan + üretim + onay, render → onay kapısı + montaj). Eski durum
// adları migration borcu; adım kimlikleri (`topic`, `script`, ...) generic ve kalıcı.
// Yeni kod adım kimliğine dayanmalı, durum adına DEĞİL.
//
// Descriptor bilerek minimal: her alan BUGÜN kodda doğrulanabilir olduğu için var.
// inputArtifacts/outputArtifacts, approvalAfter, retryPolicy, qcPolicy gibi alanlar
// WorkflowDefinition gelince, gerçek ihtiyaç görülerek eklenecek — önceden değil.
import * as topicStep from "./topic-step.js";
import * as scriptStep from "./script-step.js";
import * as qualityStep from "./quality-step.js";
import * as packageStep from "./package-step.js";
import * as visualStep from "./visual-step.js";
import * as mediaStep from "./media-step.js";
import * as audioStep from "./audio-step.js";
import * as descriptionStep from "./description-step.js";
import * as renderStep from "./render-step.js";

// paid: adım ÜCRETLİ bir dış işlem başlatıyor mu (opBasla/opBitir izi tutulan yerler).
// providerCapability: saglayici.js'teki adım anahtarı; adımın hangi LLM yeteneğini
// istediğini söyler. null = bu adım sağlayıcıya hiç gitmiyor.
export const ADIMLAR = Object.freeze({
  topic: {
    id: "topic",
    paid: false,
    providerCapability: "konu",
    durumlar: { KONU_BULMA: topicStep.calistir },
  },
  script: {
    id: "script",
    paid: false,
    providerCapability: "senaryo",
    durumlar: {
      SENARYO_YAZILIYOR: scriptStep.calistir,
      SENARYO_DUZELTILIYOR: scriptStep.duzelt,
    },
  },
  quality: {
    id: "quality",
    paid: false,
    providerCapability: "kalite",
    durumlar: { GEMINI_KONTROL: qualityStep.calistir },
  },
  package: {
    id: "package",
    paid: false,
    providerCapability: "baslik",
    durumlar: {
      BASLIK_VE_PAKET: packageStep.calistir,
      ONAY_BEKLIYOR_BASLIK: packageStep.onayla,
    },
  },
  visual: {
    id: "visual",
    paid: false,
    providerCapability: "gorselPrompt",
    durumlar: { GORSEL_PROMPT: visualStep.promptlariHazirla },
  },
  media: {
    id: "media",
    paid: true, // Flow kredisi
    providerCapability: null,
    durumlar: {
      MEDYA_PLAN: mediaStep.planla,
      FLOW_URETIM: mediaStep.flowUret,
      ONAY_BEKLIYOR_GORSEL: mediaStep.gorselleriOnayla,
    },
  },
  audio: {
    id: "audio",
    paid: true, // GenAIPro TTS kredisi (test işinde yerel TTS'e düşer)
    providerCapability: null,
    durumlar: { SESLENDIRME: audioStep.seslendir },
  },
  description: {
    id: "description",
    paid: false,
    providerCapability: "aciklama",
    durumlar: { ACIKLAMA_YAZILIYOR: descriptionStep.calistir },
  },
  render: {
    id: "render",
    paid: false,
    providerCapability: "scenePlan",
    durumlar: {
      ONAY_BEKLIYOR_VIDEO: renderStep.videoOnayi,
      FFMPEG_MONTAJ: renderStep.montajla,
    },
  },
});

// Kayda GİRMEYEN akış durumları. Burada olmak "unutuldu" değil, "orkestratörün kendi
// işi" demek: kuyruğa alma, operatör seçimi ve onay kapıları. Sözleşme testi bu listeyle
// registry'nin birlikte TÜM akış durumlarını kapsadığını doğrular — biri eklenip
// diğerine yazılmazsa sessizce düşmesin.
// (Ana akış dışı YAN_DURUMLAR — GORSEL_DEGISTIRME, EK_GORSEL_YAZILIYOR — da orkestratörde
// kalır: operatörün tetiklediği kısa ömürlü işlemler, workflow adımı değiller.)
export const ORKESTRATOR_DURUMLARI = Object.freeze([
  "SIRADA",                 // kuyruk girişi: konu var mı yok mu, yönlendirme
  "ONAY_BEKLIYOR_KONU",     // operatör fikir seçer
  "GEMINI_ONAY_BEKLIYOR",   // operatör kalite raporunu kabul eder
  "ONAY_BEKLIYOR_PROMPT",   // operatör storyboard'ı onaylar (x2 çoğaltma burada sabitlenir)
]);

// Eski durum → adım kimliği. Compatibility layer'ın TEK yönü: yeni kod adım kimliği
// konuşur, eski state machine bu tablodan çevrilir.
export function durumAdimi(durum) {
  for (const adim of Object.values(ADIMLAR)) {
    if (Object.prototype.hasOwnProperty.call(adim.durumlar, durum)) return adim;
  }
  return null;
}

// Durumun işleyicisi. Yoksa null döner — çağıran kendi switch'ine devam eder.
export function durumIsleyicisi(durum) {
  const adim = durumAdimi(durum);
  return adim ? adim.durumlar[durum] : null;
}

// Bir runtime durumunu registry üzerinden yürüt. Eşleşme yoksa false döner.
export async function durumuIlerlet(job, runtime) {
  const isleyici = durumIsleyicisi(job && job.durum);
  if (!isleyici) return false;
  await isleyici(job, runtime);
  return true;
}

export const ADIM_IDLERI = Object.freeze(Object.keys(ADIMLAR));
