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
import * as saglayici from "../lib/saglayici.js";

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
  // Kalite kontrolü ayarlardan KAPALI ise hiçbir sağlayıcıya gidilmez AMA onay kapısı yine açılır:
  // metin yazıldıktan sonra operatörün metni düzeltip kaydedebileceği tek durak bu kapı. Kapıyı da
  // atlamak işi doğrudan başlık üretimine sokuyordu (ölçüldü 2026-10-01: "metin geldi, direk
  // başlığa geçti").
  if (await saglayici.saglayiciAl("kalite") === saglayici.KAPALI) {
    job.gemini_notu = "[OK] Kalite kontrolü ayarlarda kapalı. Metni gözden geçir, gerekirse düzenleyip kaydet, sonra onayla.";
    job.gemini_karar = "DEVAM";
    await log.bilgi("GEMINI_KONTROL", "kalite kontrolü ayarlarda kapalı — sağlayıcıya gidilmedi, metin onayı bekleniyor", { jobId: job.id });
    job.durum = "GEMINI_ONAY_BEKLIYOR";
    job.onayIstendi = false;
    return;
  }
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
