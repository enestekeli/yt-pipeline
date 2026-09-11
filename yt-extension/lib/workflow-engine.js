// WorkflowEngine V1: pinli kanal workflow'unu çöz ve legacy durum yürütmesini tek kapıdan geçir.
//
// Bu sürüm bilinçli olarak küçük: eski durum makinesi hâlâ orkestratörde yaşıyor, fakat
// üretim adımına ait bir durum çalıştırılmadan önce işin kendi channelSnapshot.workflow'u
// okunuyor. Canlı aktif kanal workflow'u kullanılmaz; yarım iş, başladığı kanal snapshot'ı
// ile devam eder. Workflow yoksa ya da geçersizse bugünkü üretim hattı fallback olur.
import * as workflow from "./workflow.js";
import * as registry from "../steps/registry.js";
import * as legacyState from "../steps/legacy-state.js";

const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);

export function workflowCoz(job) {
  const aday = duzNesne(job && job.channelSnapshot) ? job.channelSnapshot.workflow : null;
  return workflow.gecerliMi(aday) ? aday : workflow.VARSAYILAN_URETIM;
}

export function adimWorkflowtaMi(tanim, adimId) {
  if (!tanim || !Array.isArray(tanim.adimlar)) return false;
  return tanim.adimlar.includes(adimId);
}

export function durumAdimi(job) {
  const esleme = legacyState.durumEslemesi(job && job.durum);
  if (!esleme) return null;
  const tanim = workflowCoz(job);
  if (!adimWorkflowtaMi(tanim, esleme.adim)) return null;
  return registry.adimBul(esleme.adim);
}

export async function durumuIlerlet(job, runtime) {
  const esleme = legacyState.durumEslemesi(job && job.durum);
  if (!esleme) return false;
  const tanim = workflowCoz(job);
  if (!adimWorkflowtaMi(tanim, esleme.adim)) return false;
  await registry.islemBul(esleme.adim, esleme.islem)(job, runtime);
  return true;
}
