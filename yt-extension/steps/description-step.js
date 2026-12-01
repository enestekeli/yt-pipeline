import { bekliyorMu } from "../lib/external-ai.js";
// YouTube açıklaması ve bölümleme adımı.
import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as parsers from "../lib/parsers.js";

// Claude sekmesi zamanında yüklenmeyince açıklama sessizce boş kalıyordu (2026-10-26 EN): iki kez
// daha denenir. Claude kredisiz; üçü de olmazsa iş eskisi gibi açıklamasız sürer (adima_don
// ACIKLAMA_YAZILIYOR yalnız açıklamayı yeniden üretir).
const ACIKLAMA_DENEME = 3;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

export async function calistir(job, runtime) {
  const { adimiCalistir, sonrakiDurum, zamanlama } = stepRuntime.gerekli(runtime, ["adimiCalistir", "sonrakiDurum", "zamanlama"]);
  const araMs = zamanlama.aciklamaAraMs;

  // Tek YouTube açıklaması + bölümlendirme. Bölüm zaman damgaları SRT'den çıkarılır, bu
  // yüzden adım seslendirmeden ÖNCE çalışamaz. Açıklama üretilemezse iş durmaz: video
  // hazır, açıklama elle yazılabilir — render'ı metin yüzünden bloklamak kaliteyi düşürmez.
  try {
    let dil = "";
    let r = null;
    for (let deneme = 1; !r; deneme++) {
      try {
        ({ sonuc: r } = await adimiCalistir("aciklama", job, "aciklama",
          (s, ctx) => { dil = String((ctx && ctx.format && ctx.format.dil) || ""); return providerRuntime.adapterAl(s).aciklamaUret(job.senaryo, job.gemini_notu, job.baslik, job.altyazi_srt, ctx); },
          (x) => x && x.aciklama));
      } catch (e) {
        if (bekliyorMu(e) || deneme >= ACIKLAMA_DENEME) throw e;
        await log.uyari("ACIKLAMA_YAZILIYOR", `açıklama denemesi ${deneme}/${ACIKLAMA_DENEME} olmadı, ${Math.round(araMs / 1000)} sn sonra yeniden: ` + String((e && e.message) || e), { jobId: job.id });
        await bekle(araMs);
      }
    }
    job.aciklama = r.aciklama;
    job.kaynakca = r.kaynakca || "";
    job.bolumler = r.bolumler;
    // Bölüm damgaları konuşmanın başına: model cue başını veriyor, bölüm birkaç saniye erken
    // düşüyordu (bkz. parsers.bolumleriOtur). Kelime zamanları yoksa cue'larla, o da yoksa olduğu gibi.
    try {
      const cueler = parsers.srtCuelerAyistir(String(job.altyazi_srt || ""));
      const kz = Array.isArray(job.kelime_zamanlari) && job.kelime_zamanlari.length ? job.kelime_zamanlari : null;
      const o = parsers.bolumleriOtur(r.bolumler, job.anlatim || job.senaryo, cueler, kz);
      if (o.duzeltme) {
        job.bolumler = o.bolumler;
        await log.bilgi("ACIKLAMA_YAZILIYOR", `${o.duzeltme} bölüm zamanı konuşmanın başına çekildi: `
          + o.kaydirmalar.map((k) => `${k.eski}→${k.yeni} ${k.bolum}`).join(" · "), { jobId: job.id });
      }
    } catch (e) {
      await log.uyari("ACIKLAMA_YAZILIYOR", "bölüm zamanları oturtulamadı (modelin verdiği zamanlar kaldı): " + String((e && e.message) || e), { jobId: job.id });
    }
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
    if (bekliyorMu(e)) throw e;
    await log.uyari("ACIKLAMA_YAZILIYOR", "açıklama üretilemedi → elle yazılabilir, akış devam ediyor: " + String(e && e.message || e), { jobId: job.id });
  }
  job.onayIstendi = false;
  job.durum = sonrakiDurum(job, "ONAY_BEKLIYOR_VIDEO");
}
