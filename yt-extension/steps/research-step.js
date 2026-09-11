// ResearchStep: konu seçildikten sonra kanal-bağımsız araştırma artifact'ı üretir.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as content from "../lib/content-intelligence.js";

export async function calistir(job, runtime) {
  const rt = stepRuntime.gerekli(runtime, ["saglayiciCoz", "saglayiciCalistir", "sonrakiDurum"]);
  const saglayiciRuntime = await rt.saglayiciCoz("research", job);
  const konu = job.secilen_konu || job.konu;
  const evidencePack = content.evidencePackOlustur(saglayiciRuntime.context);
  job.evidencePack = evidencePack;
  artifact.uretildi(job, "evidence", {
    sourceHash: artifact.hash(evidencePack.sources),
    evidenceHash: artifact.hash(evidencePack.evidence),
    channelConfigHash: job.channelConfigHash || null,
  });
  const { sonuc } = await rt.saglayiciCalistir(saglayiciRuntime, job, {
    promptAnahtari: "research",
    calistir: (_s, _ctx, sr) => sr.adapter.researchYap(konu, sr.context, evidencePack),
    ciktiCikar: (x) => x ? JSON.stringify(x) : "",
    promptImzasi: "research-artifact-v2",
  });
  job.research = content.researchDogrula(sonuc, (typeof konu === "object" ? konu.baslik : konu), evidencePack, saglayiciRuntime.context.evidencePolicy);
  artifact.uretildi(job, "research", {
    topicHash: artifact.hash(konu),
    channelConfigHash: job.channelConfigHash || null,
  });
  await log.basari("ARASTIRMA_YAPILIYOR", `research artifact üretildi (${(job.research.keyFindings || []).length} bulgu, ${(job.research.claims || []).length} iddia, ${(evidencePack.sources || []).length} kaynak)`, { jobId: job.id });
  job.durum = rt.sonrakiDurum(job, "ANLATI_HAZIRLANIYOR");
}
