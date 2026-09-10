// Medya planlama ve Flow görsel üretim adımları.
import * as log from "../lib/log.js";
import * as flow from "../adapters/flow.js";
import * as gorseldb from "../lib/gorseldb.js";
import * as artifact from "../lib/artifact.js";
import * as paralel from "../lib/paralel.js";
import * as orkestra from "../lib/orkestra.js";
import * as jobContext from "../lib/job-context.js";
import * as visualStep from "./visual-step.js";

// Flow batch üretimi: tek istek içinde en fazla 3 sahne promptu gönderilir. x2 ile 6 request eder;
// Flow'u fazla zorlamadan paralellik sağlar. Dönen URL'ler Flow cevabındaki sıraya göre aynı indekslere yazılır.
export const FLOW_GRUP = 3;
// Gruplar arası minimum bekleme: Flow'un "Resource exhausted" oran limitine takılmamak için.
export const FLOW_GRUP_ARALIK_MS = 10_000;
// Grup içi indirme eşzamanlılığı. Grup 6 kare taşıyor; 3 ile süre yarıya iner ve karşı tarafa aynı anda 6 istek gitmez.
export const FLOW_INDIRME_ESZAMANLI = 3;

export async function planla(job) {
  const mod = job.medya_stratejisi?.mod || "full_flow";
  if (mod === "flow_foto") throw new Error("medya araştırma adapteri henüz hazır değil (flow_foto)");
  job.medya_plan = (job.gorsel_promptlar || []).map((p, i) => ({
    idx: i,
    sahneAmaci: null,
    kaynakTipi: "flow",
    secimNedeni: "Operatör Full Flow medya stratejisini seçti.",
    aramaSorgusu: null,
    flowPrompt: p,
    asset: null,
  }));
  await log.basari("MEDYA_PLAN", `${job.medya_plan.length} sahne planlandı (full_flow)`, { jobId: job.id });
  job.durum = "FLOW_URETIM";
}

export async function flowUret(job, { state, opBasla, opBitir, blobIndir } = {}) {
  if (!state || typeof state.kaydet !== "function") throw new Error("media-step: state.kaydet eksik");
  if (typeof opBasla !== "function") throw new Error("media-step: opBasla eksik");
  if (typeof opBitir !== "function") throw new Error("media-step: opBitir eksik");
  if (typeof blobIndir !== "function") throw new Error("media-step: blobIndir eksik");

  if (visualStep.flowX2Uygula(job)) {
    await log.bilgi("FLOW_URETIM", `x${visualStep.FLOW_PROMPT_CARPAN} aktif: görsel kuyruğu ${job.gorsel_promptlar.length} kareye çıkarıldı`, { jobId: job.id });
  }

  // Her tik'te bir Flow grubu üret. Üretilen imzalı URL'ler indirmeden ÖNCE kaydedilir.
  // İndirme yarıda kalırsa aynı URL'ler yeniden denenir; yeni Flow isteği/kredi harcaması yapılmaz.
  job.video_urller = job.video_urller || [];
  const idx = job.flow_index || 0;
  if (idx >= job.gorsel_promptlar.length) {
    job.onayIstendi = false;
    job.durum = "ONAY_BEKLIYOR_GORSEL";
    return;
  }

  const grup = job.gorsel_promptlar.slice(idx, idx + FLOW_GRUP);
  let bekleyen = job.flow_bekleyen;
  if (!bekleyen || bekleyen.idx !== idx || !Array.isArray(bekleyen.urller) || !bekleyen.urller.length) {
    // Oran limiti üretim istekleri arasında ölçülür. Bekleme burada uyuyarak değil, tik zincirine bırakılarak yapılır.
    const kalanBekleme = orkestra.beklemeKalani(job.flow_son_istek, FLOW_GRUP_ARALIK_MS);
    if (kalanBekleme > 0) {
      job.sonrakiKontrol = Date.now() + kalanBekleme;
      await state.kaydet(job);
      return;
    }

    await log.bilgi("FLOW_URETIM", `görsel ${idx + 1}-${idx + grup.length} / ${job.gorsel_promptlar.length} üretiliyor`, { jobId: job.id });
    job.flow_son_istek = Date.now();
    await opBasla(job, "FLOW_URETIM");
    const urller = await flow.uretCoklu(grup, await jobContext.olustur(job));
    if (!urller.length) throw new Error("flow: üretim URL'si dönmedi");
    bekleyen = { idx, urller };
    job.flow_bekleyen = bekleyen;
    await opBitir(job);
    await state.kaydet(job);
  }

  const urller = bekleyen.urller;
  await log.bilgi("FLOW_URETIM", `${urller.length} görsel indiriliyor`, { jobId: job.id });
  const bloblar = await paralel.havuz(urller, FLOW_INDIRME_ESZAMANLI,
    (url, i) => blobIndir(url, `görsel ${idx + i + 1}`));

  // IndexedDB yazımları mantıksal anahtarla idempotenttir; worker ölürse aynı kayıtlar güncellenir.
  for (let i = 0; i < bloblar.length; i++) await gorseldb.ekle(job.id, job.image_generation ?? null, idx + i, bloblar[i]);
  for (let i = 0; i < urller.length; i++) job.video_urller[idx + i] = urller[i];
  for (let i = 0; i < bloblar.length; i++) {
    artifact.gorselUretildi(job, idx + i, artifact.hash((job.gorsel_promptlar || [])[idx + i]));
  }

  job.flow_index = idx + urller.length;
  delete job.flow_bekleyen;
  await log.basari("FLOW_URETIM", `${urller.length} görsel indirildi (toplam ${job.flow_index}/${job.gorsel_promptlar.length})`, { jobId: job.id });
}

export async function gorselleriOnayla(job, { onayKapisi } = {}) {
  if (typeof onayKapisi !== "function") throw new Error("media-step: onayKapisi eksik");
  // Bu kapı özellikle storyboard revizyonu için otomatik geçmez. Operatör dashboard'da kareleri değiştirebilir.
  if (await onayKapisi(job)) {
    job.onayIstendi = false;
    job.durum = "SESLENDIRME";
  }
}
