// Kalite kontrol adımı.
//
// Senaryo yazıldıktan sonra seçili kalite sağlayıcısından rapor alır, kararını ayrıştırır
// ve işi operatör onay kapısına taşır. State kaydı orkestratörde kalır.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as content from "../lib/content-intelligence.js";
import { essesliTara, essesliOzeti } from "../lib/essesli.js";
import * as jobContext from "../lib/job-context.js";
import { ifadeUyarisiYaz } from "../lib/ifade-tarama.js";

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

// GEMINI_KONTROL: durum adı tarihsel (şema göçü riski alınmadı); denetimi Claude yapar
// (adapter.kaliteKontrol). "Kapalı" seçeneği 2026-10-14'te kaldırıldı — her metin denetlenir.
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
    // Kanalın workflow'unda araştırma adımı yoksa (bible-study: topic → script → quality) bu bir
    // arıza değil, tasarım: her işte uyarı basmak gerçek arızayı gizliyordu.
    const adimlar = job.channelSnapshot && job.channelSnapshot.workflow && job.channelSnapshot.workflow.adimlar;
    const researchBekleniyor = !Array.isArray(adimlar) || adimlar.includes("research");
    if (researchBekleniyor) await log.uyari("GEMINI_KONTROL", "kanıt katmanı yok — cümle düzeyinde olgu sınırı denetimi YAPILAMAZ (research/evidencePack üretilmemiş)", { jobId: job.id });
    else await log.bilgi("GEMINI_KONTROL", "kanal workflow'unda araştırma adımı yok — denetim senaryo metniyle sınırlı (kanıt paketi beklenmiyor)", { jobId: job.id });
  }
  const { sonuc: kaliteRaporu } = await adimiCalistir("kalite", job, "geminiKontrol",
    (s, ctx) => adapterAl(s).kaliteKontrol(job.senaryo, ctx, kanitBloku));

  job.gemini_notu = kaliteRaporu;
  // Eşsesli kelimeler (bow/tear/wind…): TTS yanlış okuyabilir; cümleler işaretlenir, iş durmaz
  // (2026-10-20: izleyici "bow"un üç okunuşunu bildirdi). Dil kanal biçiminden.
  let ctx = null;
  try { ctx = await jobContext.olustur(job); } catch (e) { ctx = null; }
  try {
    const dil = String((ctx && ctx.format && ctx.format.dil) || (job.channelSnapshot && job.channelSnapshot.format && job.channelSnapshot.format.dil) || "");
    const essesli = essesliOzeti(essesliTara(job.senaryo, dil));
    if (essesli.length) {
      job.essesli_uyarisi = essesli;
      await log.uyari("GEMINI_KONTROL", `eşsesli kelime ${essesli.length} cümlede — TTS yanlış okuyabilir, bağlam kelimesi ekle (duzenle ile senaryo): ` + essesli.slice(0, 3).join(" | "), { jobId: job.id });
    } else {
      delete job.essesli_uyarisi;
    }
  } catch (e) { /* uyarı isteğe bağlı */ }
  // Kanal ifade kuralları (yasak köprü cümlesi ilk 3 dk, imza en çok 1, "3. dk sonra" imzalar).
  await ifadeUyarisiYaz(job, ctx, "GEMINI_KONTROL", log);
  const karar = kararAyristir(job.gemini_notu);
  job.gemini_karar = karar;
  const sayilar = isaretSayilari(job.gemini_notu);
  await log.basari("GEMINI_KONTROL", `kalite raporu alındı — karar: ${karar}, kritik: ${sayilar.kritik}, uyarı: ${sayilar.uyari}`, { jobId: job.id });
  artifact.uretildi(job, "gemini", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
  // Her zaman onay kapısına git — temiz raporda da operatör görsün.
  job.durum = "GEMINI_ONAY_BEKLIYOR";
  job.onayIstendi = false;
}
