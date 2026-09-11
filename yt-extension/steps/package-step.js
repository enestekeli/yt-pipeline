// Yayın paketi adımları.
//
// Başlık/kapak önerilerini üretir ve operatörün seçtiği A/B/C önerilerini kalıcı yayın
// paketine çevirir. State kaydı orkestratörde kalır.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as scriptStep from "./script-step.js";
import { BASLIK_SECIM_ADEDI } from "../lib/sozlesme.js";

export function paketleriKur(secilenBasliklar) {
  return (secilenBasliklar || []).map((s) => ({
    baslik: s.baslikDe || "",
    baslikEn: s.baslikEn || "",
    kapakYazisi: (s.kapaklar && s.kapaklar[0] && s.kapaklar[0].de) || "",
    kapakYazisiEn: (s.kapaklar && s.kapaklar[0] && s.kapaklar[0].en) || "",
    kapakYazisi2: (s.kapaklar && s.kapaklar[1] && s.kapaklar[1].de) || "",
    kapakYazisi2En: (s.kapaklar && s.kapaklar[1] && s.kapaklar[1].en) || ""
  }));
}

// ONAY_BEKLIYOR_BASLIK. Operatörün seçtiği üç başlığı A/B/C paketine çevirir.
export async function onayla(job, runtime) {
  const { sonrakiDurum } = stepRuntime.gerekli(runtime, ["sonrakiDurum"]);
  if (!job.secilen_basliklar || job.secilen_basliklar.length < BASLIK_SECIM_ADEDI) return false;
  // Kapak yazıları artık başlık adımında geliyor → ayrı bir paket LLM çağrısı gerekmiyor.
  // A/B/C paketi doğrudan seçimden kurulur; açıklama SRT hazır olunca ayrıca üretilir.
  job.baslik_paketleri = paketleriKur(job.secilen_basliklar);
  job.baslik = job.baslik_paketleri[0].baslik;
  artifact.uretildi(job, "baslik", { senaryoRev: job.artifacts?.senaryo?.rev || 0, geminiRev: job.artifacts?.gemini?.rev || 0 });
  await log.basari("ONAY_BEKLIYOR_BASLIK", `3 başlık A/B/C onaylandı (kapak yazılarıyla birlikte)`, { jobId: job.id });
  job.durum = sonrakiDurum(job, "GORSEL_PROMPT");
  return true;
}

// BASLIK_VE_PAKET. Seçili başlık sağlayıcısında 20 öneri üretir; seçim dashboard'da yapılır.
export async function calistir(job, runtime) {
  stepRuntime.gerekli(runtime, ["saglayiciCoz"]);
  // Claude senkron sohbete yaslanabilir; Gemini gibi stateless sağlayıcılara güncel senaryo açıkça verilir.
  const saglayiciRuntime = await runtime.saglayiciCoz("baslik", job);
  const ctx = saglayiciRuntime.context;
  const baslikSaglayici = saglayiciRuntime.saglayici;
  const bayatBaslik = scriptStep.saglayiciIcinGuncelSenaryo(job, baslikSaglayici);
  if (bayatBaslik) await log.bilgi("BASLIK_VE_PAKET", `senaryo düzenlenmiş — güncel metin ${saglayiciRuntime.etiket}'ye yeniden veriliyor`, { jobId: job.id });
  const r = await saglayiciRuntime.adapter.baslikUret(job.gemini_notu, saglayiciRuntime.oturum, bayatBaslik, ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error(`${baslikSaglayici}: başlık önerisi çıkarılamadı — cevap beklenen biçimde değil`);
  saglayiciRuntime.oturumYaz(r.oturum); // görsel promptları aynı sohbette devam eder
  if (bayatBaslik) scriptStep.senaryoSohbetDurumlariniGuncelle(job, baslikSaglayici); // sohbet artık güncel metni gördü
  const oneriler = r.oneriler;
  job.baslik_onerileri = oneriler;
  job.secilen_basliklar = null; // eski seçim yeni önerilere taşınmasın
  const kanalKalibiSayisi = oneriler.filter((o) => o.kaynak === "proje").length;
  await log.basari("BASLIK_VE_PAKET", `${oneriler.length} başlık önerisi hazır (${kanalKalibiSayisi} kanal kalıbı + ${oneriler.length - kanalKalibiSayisi} özgün)`, { jobId: job.id });
  job.durum = "ONAY_BEKLIYOR_BASLIK";
}
