import * as state from "./state.js";
import { kanalUygula } from "./ayarlar.js";
import { VARSAYILAN as FORMAT_VARSAYILAN } from "./format.js";

const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);
const kopyala = (d) => d === undefined ? undefined : JSON.parse(JSON.stringify(d));

// JobContext: üretim sırasında kanal kaynaklı alanlar job'ın pinli snapshot'ından gelir.
// Makine/oturum alanları (helper portu, API key, Chrome state, provider sekmesi) canlı kalır.
export async function olustur(job) {
  const canlı = await state.hamAyarlar();
  const snapshot = duzNesne(job && job.channelSnapshot) ? kopyala(job.channelSnapshot) : null;
  const ayarlar = snapshot ? kanalUygula({ ...canlı, kanalOnbellek: snapshot }) : canlı;
  // Flow hız ayarları işletim düğmesi, içerik değil: açık işte de canlı profilden okunur
  // (2026-11-08: sekmeYenilemeAralik 0'a çekildi ama çalışan iş pinli 18'le yenilemeye devam etti).
  const canliFlow = duzNesne(canlı.kanalOnbellek) && duzNesne(canlı.kanalOnbellek.flow) ? canlı.kanalOnbellek.flow : null;
  if (snapshot && canliFlow) {
    for (const k of ["sekmeYenilemeAralik", "grupAralikMs"]) {
      if (canliFlow[k] !== undefined) ayarlar.flow = { ...(duzNesne(ayarlar.flow) ? ayarlar.flow : {}), [k]: canliFlow[k] };
    }
  }
  return {
    jobId: job && job.id,
    externalAI: !!job?.external_ai,
    externalRevision: job?.external_ai_revision || 0,
    externalScript: job?.external_ai ? String(job.senaryo || "") : undefined,
    externalQuality: job?.external_ai ? String(job.gemini_notu || "") : undefined,
    channelId: state.jobKanalId(job),
    channelRevision: (job && job.channelRevision) || null,
    channelConfigHash: (job && job.channelConfigHash) || null,
    channelSnapshot: snapshot,
    ayarlar,
    format: Object.assign({}, FORMAT_VARSAYILAN, (ayarlar.format || {})),
    promptlar: ayarlar.promptlar || {},
    videoQuality: ayarlar.videoQuality || {},
    youtube: ayarlar.youtube || {},
    policies: ayarlar.policies && typeof ayarlar.policies === "object" && !Array.isArray(ayarlar.policies) ? ayarlar.policies : {},
    evidenceSources: Array.isArray(ayarlar.evidenceSources) ? ayarlar.evidenceSources : [],
    evidencePolicy: ayarlar.evidencePolicy && typeof ayarlar.evidencePolicy === "object" ? ayarlar.evidencePolicy : {},
    // Sabit kişi kartları (kanallar/<kanal>/karakterler.json); yoksa null.
    karakterler: duzNesne(ayarlar.karakterler) ? ayarlar.karakterler : null,
    // Telaffuz sözlüğü (kanallar/<kanal>/telaffuz.json); yoksa null.
    telaffuz: duzNesne(ayarlar.telaffuz) ? ayarlar.telaffuz : null,
    // Operatörün seçtiği fikir. Kanal ayarı değil, işin yaratıcı girdisi: başlık promptu
    // konu seçiminde belirlenen günlük kararı buradan okur. Kopya: prompt katmanı job'u değiştiremez.
    secilenKonu: duzNesne(job && job.secilen_konu) ? kopyala(job.secilen_konu) : null
  };
}

export function ayarlar(ctx) {
  return ctx && ctx.ayarlar ? ctx.ayarlar : null;
}
