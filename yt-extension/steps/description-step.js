// YouTube açıklaması ve bölümleme adımı.
import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as parsers from "../lib/parsers.js";

export const aciklamaBayatMi = (job) => !!(job && job.artifacts && job.artifacts.aciklama && job.artifacts.aciklama.stale);

// secenekler.erken: ses erken hazırlandıysa açıklama da görsel üretimi sürerken yazılır
// (background.erkenSesYokla); durum değişmez, job.aciklama_hazir yazılır. Normal adım hazır ve
// bayat olmayan açıklamayı görüp atlar.
export async function calistir(job, runtime, secenekler = {}) {
  const { adimiCalistir, sonrakiDurum } = stepRuntime.gerekli(runtime, ["adimiCalistir", "sonrakiDurum"]);
  const erken = !!secenekler.erken;
  if (!erken && job.aciklama_hazir) {
    delete job.aciklama_hazir;
    if (job.aciklama && !aciklamaBayatMi(job)) {
      await log.bilgi("ACIKLAMA_YAZILIYOR", "açıklama görsel üretimiyle paralel yazılmıştı — adım atlanıyor", { jobId: job.id });
      job.onayIstendi = false;
      job.durum = sonrakiDurum(job, "ONAY_BEKLIYOR_VIDEO");
      return;
    }
    await log.bilgi("ACIKLAMA_YAZILIYOR", "erken yazılan açıklama bayat (senaryo/altyazı değişti) → yeniden yazılıyor", { jobId: job.id });
  }

  // Tek YouTube açıklaması + bölümlendirme. Bölüm zaman damgaları SRT'den çıkarılır, bu
  // yüzden adım seslendirmeden ÖNCE çalışamaz. Açıklama üretilemezse iş durmaz: video
  // hazır, açıklama elle yazılabilir — render'ı metin yüzünden bloklamak kaliteyi düşürmez.
  try {
    let dil = "";
    const { sonuc: r } = await adimiCalistir("aciklama", job, "aciklama",
      (s, ctx) => { dil = String((ctx && ctx.format && ctx.format.dil) || ""); return providerRuntime.adapterAl(s).aciklamaUret(job.senaryo, job.gemini_notu, job.baslik, job.altyazi_srt, ctx); },
      (x) => x && x.aciklama);
    job.aciklama = r.aciklama;
    job.kaynakca = r.kaynakca || "";
    job.bolumler = r.bolumler;
    // Açıklamadaki sayılar ve bölüm:ayet başvuruları senaryoyla çelişmesin (2026-10-15: senaryo
    // "2 words", açıklama "four words"). Uyarı iş kaydına ve is_detay'a düşer; iş durmaz.
    const tutarlilik = parsers.aciklamaTutarlilik(r.aciklama, job.senaryo, dil);
    if (tutarlilik.sayilar.length || tutarlilik.ayetler.length) {
      const parcalar = [];
      if (tutarlilik.sayilar.length) parcalar.push("senaryoda geçmeyen sayı: " + tutarlilik.sayilar.join(", "));
      if (tutarlilik.ayetler.length) parcalar.push("senaryoda geçmeyen ayet: " + tutarlilik.ayetler.join(", "));
      job.aciklama_uyarisi = parcalar.join(" · ");
      await log.uyari("ACIKLAMA_YAZILIYOR", "açıklama senaryoyla çelişebilir — " + job.aciklama_uyarisi + " (duzenle ile aciklama düzeltilebilir)", { jobId: job.id });
    } else {
      delete job.aciklama_uyarisi;
    }
    const bolumSayisi = r.bolumler ? r.bolumler.split("\n").filter(Boolean).length : 0;
    const kaynakSayisi = String(job.kaynakca || "").split("\n").filter(Boolean).length;
    // Kaynak yoksa bu bir sinyal: metindeki iddiaların dayanağı zayıf demektir.
    if (!kaynakSayisi) {
      await log.uyari("ACIKLAMA_YAZILIYOR", "kaynakça boş döndü — senaryoda adı geçen kaynak yok ya da model listelemedi (Sources mentioned satırı elle eklenebilir)", { jobId: job.id });
    }
    if (bolumSayisi < 3 && String(job.altyazi_srt || "").trim()) {
      await log.uyari("ACIKLAMA_YAZILIYOR", `bölümler eksik (${bolumSayisi}) — ikinci denemede de gelmedi; 05-altyazi.srt'den elle çıkarılmalı`, { jobId: job.id });
    }
    artifact.uretildi(job, "aciklama", { senaryoRev: job.artifacts?.senaryo?.rev || 0, altyaziRev: job.artifacts?.altyazi?.rev || 0 });
    await log.basari("ACIKLAMA_YAZILIYOR", `açıklama hazır (${r.aciklama.length} karakter, ${bolumSayisi} bölüm, ${kaynakSayisi} kaynak)`, { jobId: job.id });
  } catch (e) {
    await log.uyari("ACIKLAMA_YAZILIYOR", "açıklama üretilemedi → elle yazılabilir, akış devam ediyor: " + String(e && e.message || e), { jobId: job.id });
  }
  if (erken) { job.aciklama_hazir = true; return; }
  job.onayIstendi = false;
  job.durum = sonrakiDurum(job, "ONAY_BEKLIYOR_VIDEO");
}
