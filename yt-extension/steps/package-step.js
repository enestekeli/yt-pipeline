// Yayın paketi adımları.
//
// Başlık/kapak önerilerini üretir ve operatörün seçtiği A/B/C önerilerini kalıcı yayın
// paketine çevirir. State kaydı orkestratörde kalır.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as scriptStep from "./script-step.js";
import { BASLIK_SECIM_ADEDI } from "../lib/sozlesme.js";
import * as youtube from "../adapters/youtube.js";
import * as baslikKontrol from "../lib/baslik-kontrol.js";
import * as kanalIstemci from "../lib/kanal-istemci.js";

// Başlık otorite geçmişi. Kalıp kuralları kanal profilinden (format.baslikKurallari); profilde
// kalıp yoksa geçmiş hiç taranmaz. Tarama başarısızsa durum "bilinmiyor" döner: prompt bloğu boş
// kalır ve hiçbir kalıp kapatılmaz — geçmişi bilmeden yasak koymak da uydurma olurdu.
export async function otoriteDurumu(job, ctx, kurallar) {
  if (!kurallar.kaliplar.length) return baslikKontrol.sinirliDurum([], kurallar);
  let yayinlanan = [];
  try { yayinlanan = (await youtube.kanalBasliklari(false, ctx)).map((v) => v && v.title).filter(Boolean); }
  catch (e) { await log.uyari("BASLIK_VE_PAKET", "yayın geçmişi okunamadı, kalıp sınırı hesaplanamadı: " + String((e && e.message) || e), { jobId: job.id }); }
  // Uzantıdaki işler + diskteki arşiv (biten işler temizlense de kalıp sınırı geçmişi görsün).
  const joblar = await kanalIstemci.gecmisliJoblar(job);
  return baslikKontrol.sinirliDurum(baslikKontrol.sonVideolar(yayinlanan, joblar, kurallar), kurallar);
}

export function onerileriDenetle(oneriler, durum, format = {}, kurallar = baslikKontrol.kurallariHazirla(format.baslikKurallari)) {
  const secenekler = { kurallar, durum, kapakKelimeMin: format.kapakKelimeMin, kapakKelimeMax: format.kapakKelimeMax };
  return (oneriler || []).map((o) => ({ ...o, kontrol: baslikKontrol.oneriKontrol(o, secenekler) }));
}

export function paketleriKur(secilenBasliklar) {
  return (secilenBasliklar || []).map((s) => ({
    baslik: s.baslikDe || "",
    baslikEn: s.baslikEn || "",
    kapakYazisi: (s.kapaklar && s.kapaklar[0] && s.kapaklar[0].de) || "",
    kapakYazisiEn: (s.kapaklar && s.kapaklar[0] && s.kapaklar[0].en) || "",
    kapakYazisi2: (s.kapaklar && s.kapaklar[1] && s.kapaklar[1].de) || "",
    kapakYazisi2En: (s.kapaklar && s.kapaklar[1] && s.kapaklar[1].en) || "",
    kapakSahne: s.kapakSahne || ""
  }));
}

// ONAY_BEKLIYOR_BASLIK. Operatörün seçtiği üç başlığı A/B/C paketine çevirir.
export async function onayla(job, runtime) {
  const { sonrakiDurum } = stepRuntime.gerekli(runtime, ["sonrakiDurum"]);
  if (!job.secilen_basliklar || job.secilen_basliklar.length < BASLIK_SECIM_ADEDI) return false;
  // Kapak yazıları artık başlık adımında geliyor → ayrı bir paket LLM çağrısı gerekmiyor.
  // A/B/C paketi doğrudan seçimden kurulur; açıklama SRT hazır olunca ayrıca üretilir.
  job.baslik_paketleri = paketleriKur(job.secilen_basliklar);
  // Serbest A başlığı (baslik_sec a_basligi ya da seçimden sonra duzenle {baslik}): paketi ezmesin
  // diye burada A'nın yerine konur. Eskiden onaydan önce yazılan başlık burada geri alınıyordu.
  if (String(job.baslik_ozel || "").trim()) {
    job.baslik_paketleri[0].baslik = String(job.baslik_ozel).trim();
    delete job.baslik_ozel;
  }
  // Serbest A kapak yazıları (baslik_sec a_kapak1/a_kapak2): verilen yazı öneriden gelenin yerine geçer.
  if (Array.isArray(job.baslik_ozel_kapaklar)) {
    const [k1, k2] = job.baslik_ozel_kapaklar;
    if (k1) job.baslik_paketleri[0].kapakYazisi = k1;
    if (k2) job.baslik_paketleri[0].kapakYazisi2 = k2;
    delete job.baslik_ozel_kapaklar;
  }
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
  const fmt = (ctx && ctx.format) || {};
  const kurallar = baslikKontrol.kurallariHazirla(fmt.baslikKurallari);
  const otorite = await otoriteDurumu(job, ctx, kurallar);
  if (ctx) ctx.baslikOtorite = otorite;
  const kapali = Object.entries(otorite.kapaliKodlar);
  if (!otorite.bilinmiyor) await log.bilgi("BASLIK_VE_PAKET", "başlık kalıpları: " + (kapali.length ? kapali.map(([kod, neden]) => `${kod} KAPALI (${neden})`).join(" · ") : "sınırlı kalıpların hepsi açık"), { jobId: job.id });
  const r = await saglayiciRuntime.adapter.baslikUret(job.gemini_notu, saglayiciRuntime.oturum, bayatBaslik, ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error(`${baslikSaglayici}: başlık önerisi çıkarılamadı — cevap beklenen biçimde değil`);
  saglayiciRuntime.oturumYaz(r.oturum); // görsel promptları aynı sohbette devam eder
  if (bayatBaslik) scriptStep.senaryoSohbetDurumlariniGuncelle(job, baslikSaglayici); // sohbet artık güncel metni gördü
  const oneriler = onerileriDenetle(r.oneriler, otorite, fmt, kurallar);
  job.baslik_onerileri = oneriler;
  job.baslik_otorite = { bilinmiyor: otorite.bilinmiyor, kapaliKodlar: otorite.kapaliKodlar };
  job.secilen_basliklar = null; // eski seçim yeni önerilere taşınmasın
  const kanalKalibiSayisi = oneriler.filter((o) => o.kaynak === "proje").length;
  const yasakli = oneriler.filter((o) => o.kontrol.uyarilar.some((u) => u.seviye === "yasak")).length;
  const uyarili = oneriler.filter((o) => o.kontrol.uyarilar.length).length;
  await log.basari("BASLIK_VE_PAKET", `${oneriler.length} başlık önerisi hazır (${kanalKalibiSayisi} kanal kalıbı + ${oneriler.length - kanalKalibiSayisi} özgün) — ${yasakli} kural dışı, ${uyarili} uyarılı`, { jobId: job.id });
  job.durum = "ONAY_BEKLIYOR_BASLIK";
}
