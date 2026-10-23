// Konu bulma adımı.
//
// Bu modül mevcut statik state machine'i değiştirmez; yalnızca KONU_BULMA ve
// "farklı fikirler" işinin üretim mantığını background.js dışına taşır. Core/channel
// ayrımında ilk güvenli adım budur: background orkestrasyonu sürdürür, konu adımı kendi
// provider seçimini, yasak listesini ve job mutasyonunu kapsüller.

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as youtube from "../adapters/youtube.js";
import * as kanalIstemci from "../lib/kanal-istemci.js";

async function yasakListesiTopla(job, ctx) {
  let mevcut = [];
  try { mevcut = await youtube.kanalBasliklari(false, ctx); }
  catch (e) {
    const m = String((e && e.message) || e);
    // URL boşken yayınlanmış videolar hard-avoid listesine giremiyor: aynı konu yeniden önerilebilir.
    if (/ayarlanmamış/.test(m)) await log.uyari("KONU_BULMA", "YouTube kanal URL'si ayarlanmamış — yayınlanmış videolar konu önerisine girmiyor, aynı konu tekrar önerilebilir (Ayarlar → YouTube kanal URL)", { jobId: job.id });
    else await log.yaz("youtube", job.id, m);
  }

  const published = mevcut.map((v) => v.title).filter(Boolean);
  // Geçmiş: uzantıdaki işler + diskteki iş arşivi (biten işler temizlense de mekanizma tekrarı görünsün).
  const kanalJoblari = await kanalIstemci.gecmisliJoblar(job);
  const uretilenler = kanalJoblari
    .filter((j) => j.baslik || j.konu)
    .map((j) => j.baslik || j.konu);
  const oncekiOneriler = await state.onerilmisKonular(state.jobKanalId(job));

  return {
    mevcut,
    published,
    uretilenler: uretilenler.filter(Boolean),
    oncekiOneriler: oncekiOneriler.filter(Boolean),
    usedMechanisms: mekanizmaGecmisi(kanalJoblari),
  };
}

// Mekanizma geçmişi. Konu promptu "farklı başlık + aynı hero mechanism + aynı payoff =
// yeni DEĞİL" kuralını zaten söylüyor, ama bugüne kadar yalnız BAŞLIK listesi alıyordu:
// mekanizmayı başlıktan tahmin etmek zorunda kalıyordu. Seçilen fikir job üzerinde
// `secilen_konu` içinde heroMechanism + payoff ile duruyor; kural için gereken veri
// depoda hazır, sadece hiç okunmuyordu.
function mekanizmaGecmisi(joblar) {
  const kayitlar = [];
  for (const j of joblar) {
    const k = j && j.secilen_konu;
    if (!k || typeof k !== "object") continue;
    const mekanizma = String(k.heroMechanism || "").trim();
    const payoff = String(k.payoff || k.viewerPayoff || "").trim();
    if (!mekanizma && !payoff) continue;
    kayitlar.push({
      baslik: String(j.baslik || k.baslik || j.konu || "").trim(),
      mekanizma,
      payoff,
      wrongTarget: String(k.wrongTarget || "").trim(),
    });
  }
  return kayitlar;
}

// Açık teaser'lar kanal profilinden (format.acikTeaserlar: [{ id, vaat, kaynak, durum }]).
// Kaynak doküman kanalmd/Konu ve Teaser Takibi.md §8; kapatılan teaser profilde durum "CLOSED" olur.
export function acikTeaserlar(ctx) {
  const liste = ctx && ctx.format && Array.isArray(ctx.format.acikTeaserlar) ? ctx.format.acikTeaserlar : [];
  return liste.filter((t) => t && String(t.durum || "OPEN").toUpperCase() === "OPEN" && String(t.vaat || "").trim());
}

// KONU_BULMA. Job nesnesini yerinde değiştirir; state.kaydet() çağıran orkestratörde kalır.
export async function calistir(job, runtime) {
  stepRuntime.gerekli(runtime, ["saglayiciCoz"]);
  // Sağlayıcı bir kez çözülür; adım boyunca aynı runtime kullanılır.
  const saglayiciRuntime = await runtime.saglayiciCoz("konu", job);
  const ctx = saglayiciRuntime.context;
  const konuSaglayici = saglayiciRuntime.saglayici;
  const konuAdapter = saglayiciRuntime.adapter;

  // TEST İŞİ: tek fikir, yasak listesi yok. Yayın yolundaki hazırlık (kanal başlıklarını
  // çekmek, tüm işleri taramak, 400 başlıklık tekrar yasağı) deneme turunda hem gereksiz
  // hem de isteğin girdisini şişiriyor. Fikir ONAY_BEKLIYOR_KONU'da kendiliğinden seçilir.
  if (job.test_modu) {
    const rt = await konuAdapter.konuOnerisiTest(saglayiciRuntime.oturum, ctx);
    if (!rt.oneriler || !rt.oneriler.length) throw new Error(`${konuSaglayici}: test fikri boş döndü`);
    job.konu_onerileri = rt.oneriler.slice(0, 1);
    saglayiciRuntime.oturumYaz(rt.oturum);
    await log.basari("KONU_BULMA", "TEST — tek fikir: " + String(job.konu_onerileri[0].baslik).slice(0, 80), { jobId: job.id });
    job.onayIstendi = false;
    job.durum = "ONAY_BEKLIYOR_KONU";
    return;
  }

  // Merkezi konu promptu seçili sağlayıcıda 15 video fikri önerir (3 kategori).
  // Published + seçilmiş/üretilmiş başlıklar hard avoid; yalnızca önerilip seçilmeyenler soft avoid.
  const { published, uretilenler, oncekiOneriler, usedMechanisms } = await yasakListesiTopla(job, ctx);
  const selectedGenerated = [...new Set(uretilenler.concat(oncekiOneriler).filter(Boolean))];
  const topicContext = {
    published,
    selectedGenerated,
    previouslyProposed: [],
    usedMechanisms,
    openTeasers: acikTeaserlar(ctx),
  };
  await log.bilgi("KONU_BULMA", `${saglayiciRuntime.etiket}'den 15 fikir isteniyor (${published.length} yayınlanmış + ${selectedGenerated.length} seçilmiş/üretilmiş hard avoid; 0 önceki öneri soft avoid; ${usedMechanisms.length} mekanizma kaydı)`, { jobId: job.id });

  const r = await konuAdapter.konuOnerileri(topicContext, saglayiciRuntime.oturum, ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error(`${konuSaglayici}: fikir önerisi boş döndü (kanal/proje bağlamı ve sağlayıcı ayarı doğru mu?)`);
  job.konu_onerileri = r.oneriler;
  job.gosterilen_konular = [];
  saglayiciRuntime.oturumYaz(r.oturum);
  await log.basari("KONU_BULMA", `${r.oneriler.length} fikir önerildi → seçim bekleniyor`, { jobId: job.id });
  job.onayIstendi = false;
  job.durum = "ONAY_BEKLIYOR_KONU";
}

// "↻ Farklı fikirler": published/seçilmiş başlıkları hard avoid, yalnız bu ekranda gösterilip
// seçilmeyen fikirleri soft avoid olarak taşıyarak yeni liste üretir.
// Burada state.kaydet() bilerek modül içinde: bu adım doğrudan mesaj handler'ından çağrılır.
export async function yenile(jobId, runtime) {
  stepRuntime.gerekli(runtime, ["saglayiciCoz"]);
  const j = await state.bul(jobId);
  if (!j || !j.konu_onerileri) throw new Error("iş bulunamadı");

  const saglayiciRuntime = await runtime.saglayiciCoz("konu", j);
  const ctx = saglayiciRuntime.context;
  const { published, uretilenler, oncekiOneriler, usedMechanisms } = await yasakListesiTopla(j, ctx);
  const selectedGenerated = [...new Set(uretilenler.concat(oncekiOneriler).filter(Boolean))];
  const gosterilen = [...new Set((j.gosterilen_konular || []).concat(j.konu_onerileri.map((o) => o.baslik)).filter(Boolean))];
  const topicContext = {
    published,
    selectedGenerated,
    previouslyProposed: gosterilen,
    usedMechanisms,
    openTeasers: acikTeaserlar(ctx),
  };
  const konuSaglayici = saglayiciRuntime.saglayici;
  const konuAdapter = saglayiciRuntime.adapter;
  const r = await konuAdapter.konuYenile(topicContext, saglayiciRuntime.oturum, ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error("yeni fikir boş döndü");

  j.gosterilen_konular = gosterilen;
  j.konu_onerileri = r.oneriler;
  j.secilen_konu = null;
  saglayiciRuntime.oturumYaz(r.oturum);
  await state.kaydet(j);
  await log.basari("ONAY_BEKLIYOR_KONU", `${r.oneriler.length} farklı fikir üretildi`, { jobId: j.id });
  return r.oneriler;
}
