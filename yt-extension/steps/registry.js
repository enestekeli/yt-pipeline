// StepRegistry: üretim adımlarının GENERIC kataloğu.
//
// Bu dosya eski durum makinesini BİLMEZ. `KONU_BULMA`, `FFMPEG_MONTAJ` gibi runtime
// durum adları buraya girmez; çeviri işi compatibility katmanının (legacy-state.js).
// Sebep: WorkflowEngine geldiğinde generic registry'nin migration borcunu taşımasını
// istemiyoruz — workflow `["topic", "script", ...]` konuşmalı, `["KONU_BULMA", ...]` değil.
//
// KRİTİK AYRIM: WORKFLOW ADIMI != RUNTIME DURUMU.
// Bir adımın birden çok işlemi olabilir (script → üretim + düzeltme, media → planlama +
// üretim + onay, render → onay + montaj). İşlem adları generic: `uret`, `duzelt`,
// `planla`, `onayla`. Eski durumlar bu işlemlere legacy-state.js'te eşlenir.
//
// Descriptor bilerek minimal: her alan BUGÜN kodda doğrulanabilir olduğu için var.
// inputArtifacts/outputArtifacts, approvalAfter, retryPolicy, qcPolicy gibi alanlar
// gerçek ihtiyaç görülerek eklenecek — önceden tahmin edilmeyecek.
import * as topicStep from "./topic-step.js";
import * as researchStep from "./research-step.js";
import * as narrativeStep from "./narrative-step.js";
import * as scriptStep from "./script-step.js";
import * as qualityStep from "./quality-step.js";
import * as packageStep from "./package-step.js";
import * as visualStep from "./visual-step.js";
import * as mediaStep from "./media-step.js";
import * as audioStep from "./audio-step.js";
import * as descriptionStep from "./description-step.js";
import * as renderStep from "./render-step.js";

// ucretliIslemBaslatabilir: adımın BAZI işlemleri dış dünyada ücret harcayabilir
// (opBasla/opBitir izi tutulan yerler). "Her çalıştığında ücret harcar" DEMEK DEĞİL:
// media.planla ve media.onayla bedava, yalnızca media.uret Flow kredisi yakar; audio
// test işinde yerel TTS'e düşer. Motor bunu "ücret ihtimali var, idempotency ve
// op-lease kuralları geçerli" diye okumalı.
//
// providerCapability: saglayici.js'teki adım anahtarı — adımın hangi LLM yeteneğini
// istediği. Yine adım düzeyinde: render.onayla sağlayıcıya hiç gitmez, render.uret
// sahne planı için gider. null = adımın hiçbir işlemi sağlayıcıya gitmiyor.
export const ADIMLAR = Object.freeze({
  topic: {
    id: "topic",
    ucretliIslemBaslatabilir: false,
    providerCapability: "konu",
    islemler: { uret: topicStep.calistir },
  },
  research: {
    id: "research",
    ucretliIslemBaslatabilir: false,
    providerCapability: "research",
    inputArtifacts: ["topic"],
    outputArtifacts: ["research"],
    islemler: { uret: researchStep.calistir },
  },
  narrative: {
    id: "narrative",
    ucretliIslemBaslatabilir: false,
    providerCapability: "narrative",
    inputArtifacts: ["topic", "research"],
    outputArtifacts: ["narrative"],
    islemler: { uret: narrativeStep.calistir },
  },
  script: {
    id: "script",
    inputArtifacts: ["research?", "narrative?"],
    outputArtifacts: ["senaryo"],
    ucretliIslemBaslatabilir: false,
    providerCapability: "senaryo",
    islemler: { uret: scriptStep.calistir, duzelt: scriptStep.duzelt },
  },
  quality: {
    id: "quality",
    ucretliIslemBaslatabilir: false,
    providerCapability: "kalite",
    islemler: { uret: qualityStep.calistir },
  },
  package: {
    id: "package",
    ucretliIslemBaslatabilir: false,
    providerCapability: "baslik",
    islemler: { uret: packageStep.calistir, onayla: packageStep.onayla },
  },
  visual: {
    id: "visual",
    ucretliIslemBaslatabilir: false,
    providerCapability: "gorselPrompt",
    islemler: { uret: visualStep.promptlariHazirla },
  },
  media: {
    id: "media",
    ucretliIslemBaslatabilir: true, // yalnızca `uret`: Flow kredisi
    providerCapability: null,
    islemler: {
      planla: mediaStep.planla,
      uret: mediaStep.flowUret,
      onayla: mediaStep.gorselleriOnayla,
    },
  },
  audio: {
    id: "audio",
    ucretliIslemBaslatabilir: true, // GenAIPro TTS (test işinde yerel TTS'e düşer)
    providerCapability: null,
    islemler: { uret: audioStep.seslendir },
  },
  description: {
    id: "description",
    ucretliIslemBaslatabilir: false,
    providerCapability: "aciklama",
    islemler: { uret: descriptionStep.calistir },
  },
  render: {
    id: "render",
    ucretliIslemBaslatabilir: false,
    providerCapability: "scenePlan", // yalnızca `uret` (sahne planı); `onayla` gitmez
    islemler: { onayla: renderStep.videoOnayi, uret: renderStep.montajla },
  },
});

export const ADIM_IDLERI = Object.freeze(Object.keys(ADIMLAR));

export function adimBul(id) {
  return Object.prototype.hasOwnProperty.call(ADIMLAR, id) ? ADIMLAR[id] : null;
}

// Adımın bir işlemini çöz. Bilinmeyen adım/işlem SESSİZ KALMAZ: workflow ya da
// compatibility tablosu yanlış yazılmışsa hata akışın başında görünsün.
export function islemBul(adimId, islemAdi) {
  const adim = adimBul(adimId);
  if (!adim) throw new Error(`bilinmeyen adım: ${adimId}`);
  const isleyici = adim.islemler[islemAdi];
  if (typeof isleyici !== "function") throw new Error(`bilinmeyen adım işlemi: ${adimId}.${islemAdi}`);
  return isleyici;
}
