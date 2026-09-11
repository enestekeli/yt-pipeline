// NarrativeStep: ResearchArtifact + konu üzerinden senaryoya girecek anlatı planını üretir.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";

export async function calistir(job, runtime) {
  const rt = stepRuntime.gerekli(runtime, ["saglayiciCoz", "saglayiciCalistir", "sonrakiDurum"]);
  if (!job.research || typeof job.research !== "object") throw new Error("narrative: ResearchArtifact yok");
  const saglayiciRuntime = await rt.saglayiciCoz("narrative", job);
  const konu = job.secilen_konu || job.konu;
  const { sonuc } = await rt.saglayiciCalistir(saglayiciRuntime, job, {
    promptAnahtari: "narrative",
    calistir: (_s, _ctx, sr) => sr.adapter.narrativeHazirla(konu, job.research, sr.context),
    ciktiCikar: (x) => x ? JSON.stringify(x) : "",
    promptImzasi: "narrative-artifact-v1",
  });
  job.narrative = sonuc;
  artifact.uretildi(job, "narrative", {
    topicHash: artifact.hash(konu),
    researchRev: job.artifacts?.research?.rev || 0,
    channelConfigHash: job.channelConfigHash || null,
  });
  await log.basari("ANLATI_HAZIRLANIYOR", `narrative artifact üretildi (${(sonuc.beats || []).length} beat)`, { jobId: job.id });
  job.durum = rt.sonrakiDurum(job, "SENARYO_YAZILIYOR");
}
