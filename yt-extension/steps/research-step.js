// ResearchStep: konu seçildikten sonra kanal-bağımsız araştırma artifact'ı üretir.
//
// Adım İÇERİDEN iki fazlı, DIŞARIDAN tek adım: workflow motoru hâlâ tek bir "research"
// görüyor, yeni bir durum eklenmedi.
//
//   Faz A — kanıt edinimi : canlı web keşfi → deterministik doğrulama → EvidencePack
//   Faz B — sentez        : doğrulanmış pack → ResearchArtifact → mevcut validator
//
// Faz A yalnızca kanal evidencePolicy.autoAcquire açıkken çalışır; kapalıyken akış
// bire bir eski hâlidir.

import * as log from "../lib/log.js";
import * as artifact from "../lib/artifact.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as content from "../lib/content-intelligence.js";
import * as acquisition from "../lib/evidence-acquisition.js";
import * as dogrulayici from "../adapters/evidence-dogrulayici.js";

export async function calistir(job, runtime) {
  const rt = stepRuntime.gerekli(runtime, ["saglayiciCoz", "saglayiciCalistir", "sonrakiDurum"]);
  const saglayiciRuntime = await rt.saglayiciCoz("research", job);
  const ctx = saglayiciRuntime.context;
  const konu = job.secilen_konu || job.konu;
  const konuBaslik = (typeof konu === "object" && konu) ? konu.baslik : konu;

  // Politika PİNLİ context'ten okunur: iş A kanalında açıldıysa, kullanıcı arayüzde
  // B kanalına geçse bile A'nın politikası geçerli kalmalı.
  const pol = acquisition.acquisitionPolitikasi(ctx.evidencePolicy);
  let evidencePack = content.evidencePackOlustur(ctx);

  if (pol.autoAcquire) {
    const iz = acquisition.edinimIzi(konu, ctx);
    if (acquisition.edinimTaze(job, iz) && job.evidencePack) {
      // RESTART KORUMASI: aynı iş/konu/pinli yapılandırma için canlı arama tekrarlanmaz.
      // Service worker ölüp adım baştan çalıştığında bu koruma olmadan her restart yeni
      // bir web araması demekti.
      evidencePack = content.evidencePackDogrula(job.evidencePack);
      const m = evidencePack.metadata?.acquisition || {};
      await log.bilgi("ARASTIRMA_YAPILIYOR", `kanıt edinimi önbellekten alındı (${m.verifiedCount || 0} doğrulanmış kaynak, canlı arama yapılmadı)`, { jobId: job.id });
    } else {
      const { sonuc: kesif } = await rt.saglayiciCalistir(saglayiciRuntime, job, {
        promptAnahtari: "evidenceAcquisition",
        calistir: (_s, _c, sr) => {
          if (typeof sr.adapter.evidenceAcquire !== "function") {
            throw new Error(`${sr.saglayici}: canlı kanıt edinimi desteklemiyor — kanal evidencePolicy.autoAcquire açık`);
          }
          return sr.adapter.evidenceAcquire(konu, sr.context, pol.maxDiscoveredSources);
        },
        ciktiCikar: (x) => x ? JSON.stringify(x.adaylar || []) : "",
        promptImzasi: "evidence-acquisition-v1",
      });
      await log.bilgi("ARASTIRMA_YAPILIYOR", `${kesif.adaylar.length} aday kaynak bulundu → doğrulanıyor`, { jobId: job.id });
      // Adayları UYGULAMA doğrular. Modelin "bu kaynak iyi" demesi kaynağı kanıt yapmaz.
      const dogrulamalar = await dogrulayici.dogrula(kesif.adaylar);
      const b = acquisition.packBirlestir(evidencePack, kesif.adaylar, dogrulamalar, {
        provider: saglayiciRuntime.saglayici,
        searchNotes: kesif.searchNotes,
        uncertainties: kesif.uncertainties,
      });
      evidencePack = b.pack;
      const redOzet = b.reddedilen.length
        ? " · reddedilen: " + b.reddedilen.slice(0, 5).map((r) => `${r.tempId}=${r.reason}`).join(", ")
        : "";
      await log.basari("ARASTIRMA_YAPILIYOR", `kanıt edinimi: ${b.eklenen} kaynak doğrulandı, ${b.reddedilen.length} reddedildi${redOzet}`, { jobId: job.id });
    }

    // FAIL-CLOSED: politika canlı kanıt istiyorsa, kanıtsız devam etmek modelin hafızadan
    // cevaplaması demek. Çıktı doğru GÖRÜNÜR ve hiçbir kontrol yakalamaz.
    const yeterli = acquisition.kanitYeterliMi(evidencePack, ctx.evidencePolicy);
    if (!yeterli.ok) throw new Error(yeterli.hata);

    job.evidencePack = evidencePack;
    artifact.uretildi(job, "evidence", {
      sourceHash: artifact.hash(evidencePack.sources),
      evidenceHash: artifact.hash(evidencePack.evidence),
      channelConfigHash: job.channelConfigHash || null,
      acquisitionMode: "live_web",
      topic: iz.topic,
      policy: iz.policy,
    });
    // FAZ A CHECKPOINT'İ. Buraya kadarki iş RAM'de: worker Faz B sırasında ölürse
    // (ResearchArtifact çağrısı uzun) EvidencePack diskte olmaz ve sonraki tur canlı
    // aramayı BAŞTAN yapar. edinimTaze() ancak kaydedilmiş bir artifact'ı görebilir —
    // yani tazelik kontrolünün işe yaraması bu kayda bağlı.
    //
    // `state` YALNIZCA bu dalda zorunlu: edinim yapılmayan akışta checkpoint'e gerek yok
    // ve adımın sözleşmesini o çağıranlar için genişletmek gereksiz kırılma olurdu.
    if (!rt.state || typeof rt.state.kaydet !== "function") {
      throw new Error("step runtime: canlı kanıt edinimi için state.kaydet gerekli (Faz A checkpoint'i)");
    }
    await rt.state.kaydet(job);
  } else {
    job.evidencePack = evidencePack;
    artifact.uretildi(job, "evidence", {
      sourceHash: artifact.hash(evidencePack.sources),
      evidenceHash: artifact.hash(evidencePack.evidence),
      channelConfigHash: job.channelConfigHash || null,
    });
  }

  // Doğrulama ÖLÇÜLEN çağrının içinde: "summary boş", "evidence policy ihlali" gibi
  // doğrulama hataları telemetriye hata olarak düşmeli (hangi konfigürasyon patlıyor sorusu).
  // Adapterlar ham JSON döndürür; tek doğrulama burada.
  const { sonuc } = await rt.saglayiciCalistir(saglayiciRuntime, job, {
    promptAnahtari: "research",
    calistir: async (_s, _ctx, sr) => content.researchDogrula(
      await sr.adapter.researchYap(konu, sr.context, evidencePack), konuBaslik, evidencePack, ctx.evidencePolicy),
    ciktiCikar: (x) => x ? JSON.stringify(x) : "",
    promptImzasi: "research-artifact-v2",
  });
  job.research = sonuc;
  artifact.uretildi(job, "research", {
    topicHash: artifact.hash(konu),
    channelConfigHash: job.channelConfigHash || null,
  });
  await log.basari("ARASTIRMA_YAPILIYOR", `research artifact üretildi (${(job.research.keyFindings || []).length} bulgu, ${(job.research.claims || []).length} iddia, ${(evidencePack.sources || []).length} kaynak)`, { jobId: job.id });
  job.durum = rt.sonrakiDurum(job, "ANLATI_HAZIRLANIYOR");
}
