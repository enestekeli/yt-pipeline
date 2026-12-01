// Senaryo yazımı adımı.
//
// Background yalnızca state machine'i ilerletir; senaryo üretimi, kısa cevap koruması,
// sohbet tazeliği ve senaryo artifact revizyonu bu modülde tutulur.

import * as log from "../lib/log.js";
import * as format from "../lib/format.js";
import * as parsers from "../lib/parsers.js";
import * as artifact from "../lib/artifact.js";
import * as jobContext from "../lib/job-context.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";

const adapterAl = providerRuntime.adapterAl;
const oturumAl = providerRuntime.oturumAl;
const oturumYaz = providerRuntime.oturumYaz;

// Senaryo uzunluk bekçisi. Yarım kalan bir Claude cevabı (akış kesintisi, token limiti) tam
// metinden ayırt edilemeden ilerlerse seslendirmeye kadar gidip KREDİ harcıyordu. Hem ilk yazım
// hem de kalite düzeltmesi sonrası aynı eşikten geçer.
export async function senaryoUzunlukKontrol(metin, ctx = null) {
  const kelime = String(metin || "").trim().split(/\s+/).filter(Boolean).length;
  // format.formatOku(ctx) SAĞLAYICIDAN BAĞIMSIZ: dil/kelimeMin işin kanal snapshot'ından okunuyor.
  const fmt = await format.formatOku(ctx);
  const altSinir = Math.max(1, Math.round((fmt.kelimeMin || 0) * 0.7));
  return { kelime, altSinir, yeterli: kelime >= altSinir };
}

// --- Sağlayıcı sohbetindeki metnin tazeliği ---
// Claude başlık/görsel promptlarında "yukarıdaki video metni" diyerek AYNI sohbete güvenebilir.
// Operatör senaryoyu dashboard'dan düzenlerse sohbetteki sürüm eski kalır: seslendirme
// düzenlenmiş metni okur ama görseller eski metne göre planlanır. Bu ayrışmayı yakalamak
// için sohbetin gördüğü metnin hash'i job'da tutulur.
function sohbetMetniSenkronla(job, saglayiciAdi) {
  if (saglayiciAdi === "claude") job.claude_senaryo_hash = artifact.hash(job.senaryo);
}

export function senaryoSohbetDurumlariniGuncelle(job, metniGorenSaglayici) {
  if (metniGorenSaglayici === "claude") sohbetMetniSenkronla(job, "claude");
  else job.claude_senaryo_hash = null;
}

// Claude sohbeti bayatsa güncel metni döndürür, senkronsa null.
export function claudeIcinGuncelSenaryo(job) {
  if (!job.senaryo) return null;
  if (!("claude_senaryo_hash" in job)) return null;
  if (!job.claude_senaryo_hash) return job.senaryo;
  return artifact.hash(job.senaryo) === job.claude_senaryo_hash ? null : job.senaryo;
}

export function saglayiciIcinGuncelSenaryo(job, saglayiciAdi) {
  if (!job.senaryo) return null;
  if (saglayiciAdi === "claude") return claudeIcinGuncelSenaryo(job);
  // Gemini gibi stateless yollar aynı sohbet hafızasına güvenmez; metni açıkça alır.
  return job.senaryo;
}

// SENARYO_YAZILIYOR. Job nesnesini yerinde değiştirir; state.kaydet() çağıran orkestratörde kalır.
export async function calistir(job, runtime) {
  const { adimiCalistir, sonrakiDurum } = stepRuntime.gerekli(runtime, ["adimiCalistir", "sonrakiDurum"]);

  const { sonuc: r, saglayici: senaryoSaglayici } = await adimiCalistir("senaryo", job, "senaryo",
    (s, ctx) => adapterAl(s).senaryoYaz(job.secilen_konu || job.konu, oturumAl(job, s), ctx, { research: job.research || null, narrative: job.narrative || null }),
    (x) => x && x.metin);

  // Oturumu YALNIZCA Claude yazdıysa güncelle. Gemini'de oturum null döner ve bunu
  // körlemesine yazmak konu bulma adımında kurulan Claude sohbetini siler.
  if (!job.external_ai) oturumYaz(job, senaryoSaglayici, r.oturum);

  // Kelime sayısı eskiden yalnızca loglanıyordu; yarım kalan bir cevap seslendirmeye kadar
  // ilerleyip kredi harcayabiliyordu. Claude yazdıysa aynı sohbette devam isteği gönderilir
  // (en fazla 1 kez); Gemini yazdıysa hata fırlatılır, retry mekanizması devralır.
  const ctx = await jobContext.olustur(job);
  let { kelime, altSinir, yeterli } = await senaryoUzunlukKontrol(r.metin, ctx);
  if (!yeterli) {
    if (senaryoSaglayici === "claude") {
      const fmt = await format.formatOku(ctx);
      const hedef = Math.max(1, Number(fmt.kelimeMin) || 0);
      await log.uyari("SENARYO_YAZILIYOR", `metin kısa: ${kelime} kelime (min ${altSinir}) — aynı sohbette devam isteniyor`, { jobId: job.id });
      const devam = await adapterAl(senaryoSaglayici).senaryoDevamEt(r.metin, kelime, hedef, r.oturum, ctx);
      r.metin = devam.metin;
      r.oturum = devam.oturum;
      oturumYaz(job, senaryoSaglayici, devam.oturum);
      const kontrol = await senaryoUzunlukKontrol(r.metin, ctx);
      kelime = kontrol.kelime; altSinir = kontrol.altSinir; yeterli = kontrol.yeterli;
    }
    if (!yeterli) {
      job.senaryo_ham = r.metin;
      throw new Error(`senaryo çok kısa: ${kelime} kelime (beklenen en az ${altSinir}) — ${senaryoSaglayici} cevabı yarım kalmış olabilir`);
    }
  }

  oturumYaz(job, senaryoSaglayici, r.oturum);
  job.senaryo = r.metin;
  delete job.senaryo_ham;
  artifact.senaryoRevGuncelle(job);

  // Sohbet metni GERÇEKTEN gördüyse senkron işaretle. Gemini yazdıysa Claude sohbetinde
  // metin yok; işaretlemezsek ileride Claude'a giden adımlar güncel metni kendiliğinden enjekte eder.
  senaryoSohbetDurumlariniGuncelle(job, senaryoSaglayici);
  await log.basari("SENARYO_YAZILIYOR", `metin yazıldı: ${kelime} kelime, ${(r.metin || "").length} karakter (${senaryoSaglayici})`, { jobId: job.id });

  // Bölüm başlığı avı: seslendirme metne yazılan her şeyi okuyor, yani metindeki bir
  // başlık anlatıcının cümle ortasında "Özet ve Kapanış" demesi demek.
  const olasiBasliklar = parsers.bolumBasliklariBul(job.senaryo);
  if (olasiBasliklar.length >= 3) {
    await log.uyari("SENARYO_YAZILIYOR",
      `metinde ${olasiBasliklar.length} yerde bölüm başlığı olabilir — seslendirme bunları da OKUR. Örnek: "${olasiBasliklar.slice(0, 3).join('\", \"')}"`,
      { jobId: job.id });
  }

  // Kaynak işaretleri operatöre bırakılan bir borçtur; sessiz kalırsa metin yayına gider.
  const kaynakIsaretleri = (String(job.senaryo || "").match(/\[KAYNAK\?\]/gi) || []).length;
  if (kaynakIsaretleri) {
    await log.uyari("SENARYO_YAZILIYOR",
      `metinde ${kaynakIsaretleri} adet [KAYNAK?] işareti var — onaydan ÖNCE ya kaynağı koy ya cümleyi kaynaksız hâle getir; işaret metinde kalırsa seslendirme onu da okur`,
      { jobId: job.id });
  }

  // Test modunda başlık adımı atlanıyor ama proje/dosya adı job.baslik'ten türüyor.
  if (job.test_modu && !job.baslik) job.baslik = "TEST — " + String(job.konu || "deneme").slice(0, 60);
  job.durum = sonrakiDurum(job, "GEMINI_KONTROL");
}

// SENARYO_DUZELTILIYOR. Operatör kalite raporunu onaylayıp "düzeltilsin" dediğinde
// aynı senaryo sağlayıcısıyla metin düzeltilir ve tekrar kalite kontrolüne gönderilir.
export async function duzelt(job, runtime) {
  // Gelen metin ilk yazımla AYNI uzunluk bekçisinden geçer; yarım kalan bir düzeltme
  // eskiden kontrolsüzce job.senaryo'ya yazılabiliyordu.
  //
  // Sohbette metin yoksa AÇIKÇA gönderilir. Senaryoyu Gemini yazdıysa Claude sohbetinde
  // o metin YOKTUR ve düzeltme, düzeltilecek metni görmeden yazılırdı.
  const { sonrakiDurum } = stepRuntime.gerekli(runtime, ["saglayiciCoz", "sonrakiDurum"]);
  const saglayiciRuntime = await runtime.saglayiciCoz("senaryo", job);
  const ctx = saglayiciRuntime.context;
  const duzeltSaglayici = saglayiciRuntime.saglayici;
  const r = await saglayiciRuntime.adapter.senaryoDuzelt(
    job.gemini_notu,
    saglayiciRuntime.oturum,
    saglayiciIcinGuncelSenaryo(job, duzeltSaglayici),
    ctx,
    { research: job.research || null, narrative: job.narrative || null }
  );
  const { kelime, altSinir, yeterli } = await senaryoUzunlukKontrol(r.metin, ctx);
  if (!yeterli) {
    job.senaryo_ham = r.metin; // senaryo DEĞİŞTİRİLMEZ; ham cevap incelenebilsin diye saklanır
    throw new Error(`düzeltilmiş senaryo çok kısa: ${kelime} kelime (beklenen en az ${altSinir}) — ${duzeltSaglayici} cevabı yarım kalmış olabilir`);
  }

  job.senaryo = r.metin;
  delete job.senaryo_ham;
  artifact.senaryoRevGuncelle(job);
  saglayiciRuntime.oturumYaz(r.oturum);
  senaryoSohbetDurumlariniGuncelle(job, duzeltSaglayici); // düzeltilmiş metni de sohbet yazdı → senkron
  job.gemini_notu = null;
  job.gemini_karar = null;
  job.onayIstendi = false;
  job.elleOnay = false; // eski onay yeni metne taşınmasın
  await log.basari("SENARYO_DUZELTILIYOR", `senaryo düzeltildi (${kelime} kelime, ${duzeltSaglayici}), tekrar kalite kontrolüne gönderiliyor`, { jobId: job.id });
  job.durum = sonrakiDurum(job, "GEMINI_KONTROL");
}
