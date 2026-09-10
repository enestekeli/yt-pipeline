import * as saglayici from "./saglayici.js";
import * as jobContext from "./job-context.js";
import * as claude from "../adapters/claude.js";
import * as gemini from "../adapters/gemini.js";

// ProviderRuntime: adımın sağlayıcısını, adapterini, oturumunu ve job kanal context'ini
// tek yerde çözer. Step modülleri provider boilerplate'i taşımadan iş mantığına odaklanır.
export function adapterAl(saglayiciAdi) {
  if (saglayiciAdi === "claude") return claude;
  if (saglayiciAdi === "gemini") return gemini;
  throw new Error("bilinmeyen sağlayıcı: " + saglayiciAdi);
}

export function oturumAl(job, saglayiciAdi) {
  if (saglayiciAdi === "claude") return job && job.claudeOturum;
  return null;
}

export function oturumYaz(job, saglayiciAdi, oturum) {
  if (job && saglayiciAdi === "claude") job.claudeOturum = oturum;
}

export async function forStep(adim, job) {
  const secilen = await saglayici.saglayiciAl(adim);
  const context = await jobContext.olustur(job);
  const model = await saglayici.modelAl(secilen);
  const runtime = {
    adim,
    saglayici: secilen,
    provider: secilen,
    etiket: saglayici.saglayiciEtiketi(secilen),
    adapter: adapterAl(secilen),
    session: oturumAl(job, secilen),
    oturum: oturumAl(job, secilen),
    context,
    ctx: context,
    model
  };
  runtime.oturumYaz = (oturum) => oturumYaz(job, secilen, oturum);
  return runtime;
}
