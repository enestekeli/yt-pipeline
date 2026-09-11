// ResearchStep: konu seçildikten sonra kanal-bağımsız araştırma artifact'ı üretir.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";

export async function calistir(job, runtime) {
  const rt = stepRuntime.gerekli(runtime, ["saglayiciCoz", "saglayiciCalistir", "sonrakiDurum"]);
  const saglayiciRuntime = await rt.saglayiciCoz("research", job);
  const konu = job.secilen_konu || job.konu;
  const { sonuc } = await rt.saglayiciCalistir(saglayiciRuntime, job, {
    promptAnahtari: "research",
    calistir: (_s, _ctx, sr) => sr.adapter.researchYap(konu, sr.context),
    ciktiCikar: (x) => x ? JSON.stringify(x) : "",
    promptImzasi: "research-artifact-v1",
  });
  job.research = sonuc;
  artifact.uretildi(job, "research", {
    topicHash: artifact.hash(konu),
    channelConfigHash: job.channelConfigHash || null,
  });
  await log.basari("ARASTIRMA_YAPILIYOR", `research artifact üretildi (${(sonuc.keyFindings || []).length} bulgu, ${(sonuc.claims || []).length} iddia)`, { jobId: job.id });
  job.durum = rt.sonrakiDurum(job, "ANLATI_HAZIRLANIYOR");
}
