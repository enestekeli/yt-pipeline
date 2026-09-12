// WorkflowEngine V1: pinli kanal workflow'unu çöz ve legacy durum yürütmesini tek kapıdan geçir.
//
// Eski durum makinesi hâlâ orkestratörde yaşıyor, fakat üretim adımına ait bir durum
// çalıştırılmadan ya da sınır geçişi yapılmadan önce işin kendi channelSnapshot.workflow'u
// okunuyor. Canlı aktif kanal workflow'u kullanılmaz; yarım iş, başladığı kanal snapshot'ı
// ile devam eder. Workflow yoksa default üretim hattı kullanılır; explicit bozuk workflow
// fail-closed hata verir.
import * as workflow from "./workflow.js";
import * as registry from "../steps/registry.js";
import * as legacyState from "../steps/legacy-state.js";

const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);

export function workflowCoz(job) {
  const snapshot = duzNesne(job && job.channelSnapshot) ? job.channelSnapshot : null;
  const workflowVerildi = snapshot && Object.prototype.hasOwnProperty.call(snapshot, "workflow");
  if (!workflowVerildi) {
    // channelId set edilmiş aktif kanal işi için workflow property'si hiç yoksa → stale cache.
    // Sessizce VARSAYILAN_URETIM'e düşmek research/narrative'i görünmez atlattırır:
    // operatör "neden araştırma adımına girmedi" sorusunun cevabını bulamaz.
    // channelId null olan eski/unbound işler için geriye uyumluluk korunur.
    const channelId = job && String(job.channelId || "").trim();
    if (channelId && snapshot) {
      throw new Error(
        `channelSnapshot.workflow eksik (kanal: ${channelId}) — kanal profilini yeniden yükleyin. ` +
        `Sessizce varsayılan workflow'a düşmek research/narrative adımlarını atlatır.`
      );
    }
    return workflow.VARSAYILAN_URETIM;
  }
  // Açık null → "bu kanalın workflow.json'ı yok" sözleşmesi; varsayılana düş.
  if (snapshot.workflow == null) return workflow.VARSAYILAN_URETIM;
  const hatalar = workflow.dogrula(snapshot.workflow);
  if (hatalar.length) throw new Error("geçersiz workflow: " + hatalar.join(" · "));
  return snapshot.workflow;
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

export function sonrakiDurum(job, hedef) {
  const hedefEsleme = legacyState.durumEslemesi(hedef);
  if (!hedefEsleme) return hedef;

  const tanim = workflowCoz(job);
  let mevcutAdim = legacyState.durumSahibi(job && job.durum);
  if (!mevcutAdim && job && job.durum === "SIRADA" && hedefEsleme.adim === "script" && String(job.konu || "").trim()) {
    mevcutAdim = "topic";
  }
  const baslangic = mevcutAdim ? tanim.adimlar.indexOf(mevcutAdim) : -1;
  const hedefIndex = tanim.adimlar.indexOf(hedefEsleme.adim);

  // Doğal legacy hedef workflow içinde olsa bile, mevcut adımla hedef arasına kanal
  // workflow'u yeni generic adımlar koymuş olabilir. Örn. topic onayından sonra eski hedef
  // script'tir; kanal workflow'u topic → research → narrative → script ise önce research'e
  // girilmeli, script'e atlanmamalı.
  if (baslangic >= 0 && hedefIndex > baslangic + 1) {
    const aradaki = legacyState.ADIM_GIRIS_DURUMU[tanim.adimlar[baslangic + 1]];
    if (aradaki) return aradaki;
  }
  if (adimWorkflowtaMi(tanim, hedefEsleme.adim)) return hedef;

  const sonrakiIndex = Math.max(baslangic, hedefIndex, -1) + 1;
  for (let i = sonrakiIndex; i < tanim.adimlar.length; i++) {
    const giris = legacyState.ADIM_GIRIS_DURUMU[tanim.adimlar[i]];
    if (giris) return giris;
  }

  // Hedef workflow dışındaysa ve mevcut/ hedef adım workflow içinde bir sınıra denk geldiyse
  // akış gerçekten bitmiştir. Eski hedefe düşmek, örn. script-only workflow sonunda
  // GEMINI_KONTROL'e gidip engine tarafından reddedilen, sonra background default'unda HATA'ya
  // düşen takılmayı üretirdi.
  if (baslangic >= 0 || hedefIndex >= 0) return "TAMAM";
  return hedef;
}
