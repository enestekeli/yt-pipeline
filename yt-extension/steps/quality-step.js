// Kalite kontrol adımı.
//
// Senaryo yazıldıktan sonra seçili kalite sağlayıcısından rapor alır, kararını ayrıştırır
// ve işi operatör onay kapısına taşır. State kaydı orkestratörde kalır.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as gemini from "../adapters/gemini.js";
import * as content from "../lib/content-intelligence.js";

const adapterAl = providerRuntime.adapterAl;

export function kararAyristir(rapor) {
  const metin = String(rapor || "");
  if (/###KARAR:\s*DÜZELT###/i.test(metin)) return "DÜZELT";
  if (/###KARAR:\s*DEVAM###/i.test(metin)) return "DEVAM";
  if (/\[KRİTİK\]/i.test(metin)) return "DÜZELT";
  return "DEVAM";
}

export function isaretSayilari(rapor) {
  const metin = String(rapor || "");
  return {
    kritik: (metin.match(/\[KRİTİK\]/gi) || []).length,
    uyari: (metin.match(/\[UYARI\]/gi) || []).length,
  };
}

// GEMINI_KONTROL. Tarihsel ad böyle kalsa da sağlayıcı artık seçilebilir: Gemini kendi
// adapter yolunu, Claude ve diğerleri ortak kaliteKontrol sözleşmesini kullanır.
export async function calistir(job, runtime) {
  const { adimiCalistir } = stepRuntime.gerekli(runtime, ["adimiCalistir"]);

  // DENETÇİ NEYE KARŞI DENETLEYECEĞİNİ GÖRMELİ.
  // Eskiden kontrolcüye yalnızca job.senaryo gidiyordu: "Evidence Standard'a göre denetle"
  // deniyor ama hangi claim supported, hangisi uncertain, hangi kaynak neyi destekliyor
  // önüne konmuyordu. Uydurulmuş vaka ve desteklenmemiş mekanizma taşıyan bir metin bu
  // yüzden DEVAM aldı. ResearchArtifact + EvidencePack + NarrativeArtifact artık
  // denetimin olgu otoritesi olarak gidiyor.
  const kanitBloku = content.qcGirdiBloku(job);
  if (!kanitBloku) {
    await log.uyari("GEMINI_KONTROL", "kanıt katmanı yok — cümle düzeyinde olgu sınırı denetimi YAPILAMAZ (research/evidencePack üretilmemiş)", { jobId: job.id });
  }
  const { sonuc: kaliteRaporu } = await adimiCalistir("kalite", job, "geminiKontrol",
    (s, ctx) => s === "gemini"
      ? gemini.kontrolEt(job.senaryo, ctx, kanitBloku)
      : adapterAl(s).kaliteKontrol(job.senaryo, ctx, kanitBloku));

  job.gemini_notu = kaliteRaporu;
  const karar = kararAyristir(job.gemini_notu);
  job.gemini_karar = karar;
  const sayilar = isaretSayilari(job.gemini_notu);
  await log.basari("GEMINI_KONTROL", `kalite raporu alındı — karar: ${karar}, kritik: ${sayilar.kritik}, uyarı: ${sayilar.uyari}`, { jobId: job.id });
  artifact.uretildi(job, "gemini", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
  // Her zaman onay kapısına git — temiz raporda da operatör görsün.
  job.durum = "GEMINI_ONAY_BEKLIYOR";
  job.onayIstendi = false;
}
