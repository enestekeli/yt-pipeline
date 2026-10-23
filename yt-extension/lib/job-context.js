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
  return {
    jobId: job && job.id,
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
