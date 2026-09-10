// Yayın paketi adımları.
//
// Başlık/kapak önerilerini üretir ve operatörün seçtiği A/B/C önerilerini kalıcı yayın
// paketine çevirir. State kaydı orkestratörde kalır.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as providerRuntime from "../lib/provider-runtime.js";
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
export async function onayla(job) {
  if (!job.secilen_basliklar || job.secilen_basliklar.length < BASLIK_SECIM_ADEDI) return false;
  // Kapak yazıları artık başlık adımında geliyor → ayrı bir paket LLM çağrısı gerekmiyor.
  // A/B/C paketi doğrudan seçimden kurulur; açıklama SRT hazır olunca ayrıca üretilir.
  job.baslik_paketleri = paketleriKur(job.secilen_basliklar);
  job.baslik = job.baslik_paketleri[0].baslik;
  artifact.uretildi(job, "baslik", { senaryoRev: job.artifacts?.senaryo?.rev || 0, geminiRev: job.artifacts?.gemini?.rev || 0 });
  await log.basari("ONAY_BEKLIYOR_BASLIK", `3 başlık A/B/C onaylandı (kapak yazılarıyla birlikte)`, { jobId: job.id });
  job.durum = "GORSEL_PROMPT";
  return true;
}

// BASLIK_VE_PAKET. Seçili başlık sağlayıcısında 20 öneri üretir; seçim dashboard'da yapılır.
export async function calistir(job) {
  // Claude senkron sohbete yaslanabilir; Gemini gibi stateless sağlayıcılara güncel senaryo açıkça verilir.
  const runtime = await providerRuntime.forStep("baslik", job);
  const ctx = runtime.context;
  const baslikSaglayici = runtime.saglayici;
  const bayatBaslik = scriptStep.saglayiciIcinGuncelSenaryo(job, baslikSaglayici);
  if (bayatBaslik) await log.bilgi("BASLIK_VE_PAKET", `senaryo düzenlenmiş — güncel metin ${runtime.etiket}'ye yeniden veriliyor`, { jobId: job.id });
  const r = await runtime.adapter.baslikUret(job.gemini_notu, runtime.oturum, bayatBaslik, ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error(`${baslikSaglayici}: başlık önerisi çıkarılamadı — cevap beklenen biçimde değil`);
  runtime.oturumYaz(r.oturum); // görsel promptları aynı sohbette devam eder
  if (bayatBaslik) scriptStep.senaryoSohbetDurumlariniGuncelle(job, baslikSaglayici); // sohbet artık güncel metni gördü
  const oneriler = r.oneriler;
  job.baslik_onerileri = oneriler;
  job.secilen_basliklar = null; // eski seçim yeni önerilere taşınmasın
  const kanalKalibiSayisi = oneriler.filter((o) => o.kaynak === "proje").length;
  await log.basari("BASLIK_VE_PAKET", `${oneriler.length} başlık önerisi hazır (${kanalKalibiSayisi} kanal kalıbı + ${oneriler.length - kanalKalibiSayisi} özgün)`, { jobId: job.id });
  job.durum = "ONAY_BEKLIYOR_BASLIK";
}
