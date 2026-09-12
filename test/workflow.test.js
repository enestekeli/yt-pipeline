import { test, grup, esit, dogru } from "./yardimci.js";
import * as workflow from "../yt-extension/lib/workflow.js";
import * as workflowEngine from "../yt-extension/lib/workflow-engine.js";
import * as packageStep from "../yt-extension/steps/package-step.js";
import * as mediaStep from "../yt-extension/steps/media-step.js";
import * as qualityStep from "../yt-extension/steps/quality-step.js";
import * as researchStep from "../yt-extension/steps/research-step.js";
import * as narrativeStep from "../yt-extension/steps/narrative-step.js";
import * as scriptStep from "../yt-extension/steps/script-step.js";
import * as legacyState from "../yt-extension/steps/legacy-state.js";


function sentetikRuntime(metin) {
  const calls = [];
  const runtime = {
    calls,
    saglayiciCoz: async (adim, job) => ({
      adim,
      saglayici: "gemini",
      model: "sentetik",
      context: {
        channelSnapshot: job.channelSnapshot,
        format: job.channelSnapshot?.format || {},
        promptlar: job.channelSnapshot?.promptlar || {},
        evidenceSources: job.channelSnapshot?.evidenceSources || [],
        evidencePolicy: job.channelSnapshot?.evidencePolicy || {},
      },
      adapter: {
        konuOnerisiTest: async () => ({ oneriler: [{ baslik: "Sentetik konu", aciklama: "test açıklaması", neden: "test" }], oturum: null }),
        researchYap: async (_konu, ctx, evidencePack) => {
          calls.push({ adim: "research", ctx, evidencePack });
          const ev = evidencePack?.evidence?.[0];
          const claim = ev
            ? { id: "claim_1", claim: "pinli iddia", evidenceIds: [ev.id], sourceIds: [ev.sourceId], confidence: "medium", status: "supported" }
            : { id: "claim_1", claim: "pinli iddia", evidenceIds: [], sourceIds: [], confidence: "low", status: "uncertain" };
          return { topic: "Sentetik konu", summary: "Snapshot research", keyFindings: ["pinli bulgu"], claims: [claim], sources: [], evidence: [], uncertainties: ["pinli belirsizlik"], generatedAt: "2026-09-11T00:00:00.000Z" };
        },
        narrativeHazirla: async (_konu, research, ctx) => {
          calls.push({ adim: "narrative", research, ctx });
          return { promise: "pinli vaat", angle: "pinli açı", centralMechanism: "pinli mekanizma", beats: [{ order: 1, beat: "pinli beat" }], opening: "pinli açılış", payoff: "pinli payoff", exclusions: ["pinli dışlama"] };
        },
      },
      oturum: null,
      oturumYaz: () => {},
    }),
    saglayiciCalistir: async (sr, job, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
    adimiCalistir: async (adim, job, _promptAnahtari, calistir) => {
      if (adim === "senaryo") {
        calls.push({ adim: "senaryo", research: job.research || null, narrative: job.narrative || null });
        return { sonuc: { metin, oturum: null }, saglayici: "gemini" };
      }
      throw new Error(`sentetik runtime bilinmeyen adım çağrısı: ${adim}`);
    },
    onayKapisi: async (job) => !!job.elleOnay,
    sonrakiDurum: workflowEngine.sonrakiDurum,
  };
  return runtime;
}

async function sentetikWorkflowDongusu(job, runtime, limit = 20) {
  const ziyaret = [];
  for (let i = 0; i < limit; i++) {
    ziyaret.push(job.durum);
    if (["TAMAM", "HATA", "IPTAL"].includes(job.durum)) return ziyaret;

    if (job.durum === "ONAY_BEKLIYOR_VIDEO") {
      // Bu harness workflow engine döngüsünü test eder; ağır FFmpeg/CapCut render ayrı E2E'de.
      // Render entry state'e gelindiyse sentetik olarak doğrulanmış çıktı kabul edilir.
      job.final_video = "sentetik.mp4";
      job.render_asama = "tamam";
      job.durum = "TAMAM";
      continue;
    }

    if (await workflowEngine.durumuIlerlet(job, runtime)) continue;

    if (job.durum === "SIRADA") {
      job.durum = workflowEngine.sonrakiDurum(job, job.konu?.trim() ? "SENARYO_YAZILIYOR" : "KONU_BULMA");
      continue;
    }

    if (job.durum === "ONAY_BEKLIYOR_KONU") {
      const secim = job.konu_onerileri && job.konu_onerileri[0];
      if (!secim) throw new Error("sentetik workflow: konu önerisi yok");
      job.secilen_konu = secim;
      job.konu = secim.baslik;
      job.durum = workflowEngine.sonrakiDurum(job, "SENARYO_YAZILIYOR");
      continue;
    }

    throw new Error(`sentetik workflow beklenmeyen durum: ${job.durum}`);
  }
  throw new Error(`sentetik workflow limit aşıldı: ${ziyaret.join(" → ")}`);
}

function chromeStubKur() {
  globalThis.chrome = globalThis.chrome || {};
  globalThis.chrome.storage = globalThis.chrome.storage || {};
  globalThis.chrome.storage.local = globalThis.chrome.storage.local || {
    get: async () => ({}),
    set: async () => {},
  };
}

export default async function calistir() {
  grup("workflow — tanımlar ve doğrulama");

  await test("test-minimal akışı başarıyla doğrulanır", () => {
    const minimal = {
      id: "minimal",
      adimlar: ["topic", "script", "render"],
    };
    const hatalar = workflow.dogrula(minimal);
    esit(hatalar.length, 0, "Minimal akış hata vermemeli");
    esit(workflow.gecerliMi(minimal), true, "Minimal akış geçerli sayılmalı");
    
    const cozulmus = workflow.adimlar(minimal);
    esit(cozulmus.length, 3, "Üç adım çözülmeli");
    esit(cozulmus[0].id, "topic");
    esit(cozulmus[1].id, "script");
    esit(cozulmus[2].id, "render");
  });

  await test("test-full akışı başarıyla doğrulanır (VARSAYILAN_URETIM)", () => {
    const hatalar = workflow.dogrula(workflow.VARSAYILAN_URETIM);
    esit(hatalar.length, 0, "Varsayılan üretim akışı hata vermemeli");
    
    const cozulmus = workflow.adimlar(workflow.VARSAYILAN_URETIM);
    esit(cozulmus.length, 9, "Varsayılan akışta 9 adım olmalı");
    
    // Doğru adımları içeriyor mu?
    const isimler = cozulmus.map(a => a.id);
    const beklenen = ["topic", "script", "quality", "package", "visual", "media", "audio", "description", "render"];
    esit(isimler.join(","), beklenen.join(","), "Adım sırası korunmalı");
  });

  await test("eski durum adları içeren tanım REDDEDİLİR", () => {
    const hatali = {
      id: "hatali",
      adimlar: ["KONU_BULMA", "SENARYO_YAZILIYOR"],
    };
    const hatalar = workflow.dogrula(hatali);
    dogru(hatalar.length > 0, "Eski adımlar hata vermeli");
    dogru(hatalar[0].includes("eski durum adı içeremez"), "Hata mesajı eski adı yakalamalı");
  });

  await test("bilinmeyen adım içeren tanım REDDEDİLİR", () => {
    const hatali = {
      id: "hatali",
      adimlar: ["topic", "bilinmeyen_adim"],
    };
    const hatalar = workflow.dogrula(hatali);
    dogru(hatalar.length > 0, "Bilinmeyen adım hata vermeli");
    dogru(hatalar[0].includes("adım kaydında yok"), "Hata mesajı bilinmeyen adımı belirtmeli");
  });

  await test("workflow sırası varsayılan üretim sırasını tersine çeviremez", () => {
    const hatali = {
      id: "ters-sira",
      adimlar: ["topic", "quality", "script", "render"],
    };
    const hatalar = workflow.dogrula(hatali);
    dogru(hatalar.some((h) => h.includes("workflow adım sırası ters")), "Ters sıra hata vermeli");
    esit(workflow.gecerliMi(hatali), false, "Ters sıradaki workflow geçerli sayılmamalı");
  });

  await test("research/narrative canonical sırada opsiyonel çalışabilir", () => {
    for (const adimlar of [
      ["topic", "research", "script"],
      ["topic", "research", "narrative", "script"],
      ["topic", "script", "render"],
    ]) {
      const hatalar = workflow.dogrula({ id: "opsiyonel", adimlar });
      esit(hatalar.length, 0, adimlar.join(" → "));
    }
    const ters = workflow.dogrula({ id: "ters", adimlar: ["topic", "script", "research"] });
    dogru(ters.some((h) => h.includes("workflow adım sırası ters")), "topic → script → research geçersiz olmalı");
  });

  await test("Dr Ernest kanal workflow'u research ve narrative içerir", async () => {
    const fs = await import("node:fs");
    const ham = fs.readFileSync("kanallar/dr-ernest-clyde/workflow.json", "utf8");
    const tanim = JSON.parse(ham);
    esit(workflow.dogrula(tanim).length, 0, "Dr Ernest workflow geçerli olmalı");
    dogru(tanim.adimlar.includes("research"), "research adımı açık olmalı");
    dogru(tanim.adimlar.includes("narrative"), "narrative adımı açık olmalı");
  });

  grup("workflow engine — V1");

  await test("iş pinli channelSnapshot.workflow ile çözülür", () => {
    const job = {
      durum: "SENARYO_YAZILIYOR",
      channelSnapshot: {
        workflow: { id: "pinned-minimal", adimlar: ["topic", "script", "render"] },
      },
    };
    const canliKanal = { workflow: workflow.VARSAYILAN_URETIM };

    esit(workflowEngine.workflowCoz(job).id, "pinned-minimal", "canlı kanal değil iş snapshot'ı kullanılmalı");
    esit(canliKanal.workflow.id, "default-production", "test canlı kanal objesini sadece sızıntı kontrolü için tutar");
    esit(workflowEngine.durumAdimi(job).id, "script", "mevcut legacy durum generic script adımına çözülmeli");
  });

  await test("workflow yoksa varsayılan üretime düşer (channelId null / unbound işler)", () => {
    // channelId null → eski/unbound iş: geriye uyumluluk, sessizce default.
    esit(workflowEngine.workflowCoz({}).id, workflow.VARSAYILAN_URETIM.id, "job yok → default");
    esit(workflowEngine.workflowCoz({ channelId: null, channelSnapshot: null }).id,
      workflow.VARSAYILAN_URETIM.id, "channelId null, snapshot null → default");
    // channelId set olmayan job için snapshot varsa ama workflow yok → default (eski davranış).
    esit(workflowEngine.workflowCoz({ channelId: "", channelSnapshot: { format: {} } }).id,
      workflow.VARSAYILAN_URETIM.id, "channelId boş, snapshot var ama workflow yok → default");
    // Açık null → 'bu kanalın workflow.json'ı yok' sözleşmesi; default'a düş.
    esit(workflowEngine.workflowCoz({ channelSnapshot: { workflow: null } }).id,
      workflow.VARSAYILAN_URETIM.id, "workflow: null → default");
  });

  await test("explicit bozuk workflow sessizce varsayılana düşmez", () => {
    const bozuk = {
      channelSnapshot: { workflow: { id: "bozuk", adimlar: ["KONU_BULMA"] } },
    };
    let patladi = false;
    try { workflowEngine.workflowCoz(bozuk); } catch (e) {
      patladi = String(e && e.message || e).includes("geçersiz workflow");
    }
    dogru(patladi, "explicit bozuk workflow fail-closed olmalı");
  });

  // --- REGRESSION: Dr Ernest benzeri workflow ---

  await test("channelId set edilmiş iş snapshot workflow eksikse workflowCoz fail-visible atar", () => {
    // stale kanalOnbellek: snapshot var, channelId set, ama workflow property yok.
    // Sessizce varsayılan workflow'a düşmek research/narrative'i görünmez atlattırır.
    const stale = { channelId: "dr-ernest-clyde", channelSnapshot: { format: { dil: "English" } } };
    let patladi = false;
    let mesaj = "";
    try { workflowEngine.workflowCoz(stale); } catch (e) {
      patladi = true;
      mesaj = String(e && e.message || e);
    }
    dogru(patladi, "channelId set + snapshot var + workflow eksik → hata fırlatmalı");
    dogru(mesaj.includes("channelSnapshot.workflow eksik"), "hata mesajı sorunu açıklamalı");
    dogru(mesaj.includes("dr-ernest-clyde"), "hata mesajı kanal adını içermeli");
  });

  await test("ONAY_BEKLIYOR_KONU sonrası Dr Ernest workflow'unda ilk durum ARASTIRMA_YAPILIYOR", () => {
    // Kök neden testi: ONAY_BEKLIYOR_KONU → sonrakiDurum(job, 'SENARYO_YAZILIYOR')
    // Dr Ernest workflow (topic→research→narrative→script) ile SENARYO_YAZILIYOR değil
    // ARASTIRMA_YAPILIYOR dönmeli.
    const drErnestWorkflow = {
      id: "dr-ernest-content-intelligence",
      adimlar: ["topic", "research", "narrative", "script", "quality", "package", "visual", "media", "audio", "description", "render"]
    };
    const job = {
      id: "regression-konu-onay",
      durum: "ONAY_BEKLIYOR_KONU",
      channelId: "dr-ernest-clyde",
      channelSnapshot: { workflow: drErnestWorkflow },
    };
    esit(
      workflowEngine.sonrakiDurum(job, "SENARYO_YAZILIYOR"),
      "ARASTIRMA_YAPILIYOR",
      "ONAY_BEKLIYOR_KONU sonrası Dr Ernest workflow'unda research atlanmamalı"
    );
  });

  await test("ONAY_BEKLIYOR_KONU sonrası varsayılan workflow SENARYO_YAZILIYOR'a gider (default kırılmaz)", () => {
    // Varsayılan üretim workflow'u (topic→script) değişmemeli.
    const job = {
      id: "regression-default",
      durum: "ONAY_BEKLIYOR_KONU",
      channelId: null,
      channelSnapshot: { workflow: null }, // açık null → default'a düş
    };
    esit(
      workflowEngine.sonrakiDurum(job, "SENARYO_YAZILIYOR"),
      "SENARYO_YAZILIYOR",
      "varsayılan workflow'da topic onayı doğrudan script'e geçmeli"
    );
  });

  await test("Dr Ernest workflow'unda ONAY_BEKLIYOR_KONU sonrası sıra: ARASTIRMA → ANLATI → SENARYO", () => {
    const drErnestWorkflow = {
      id: "dr-ernest-content-intelligence",
      adimlar: ["topic", "research", "narrative", "script", "quality", "package", "visual", "media", "audio", "description", "render"]
    };
    // ARASTIRMA_YAPILIYOR sonrası → ANLATI_HAZIRLANIYOR
    const jobResearch = {
      id: "dr-ernest-research",
      durum: "ARASTIRMA_YAPILIYOR",
      channelId: "dr-ernest-clyde",
      channelSnapshot: { workflow: drErnestWorkflow },
    };
    esit(
      workflowEngine.sonrakiDurum(jobResearch, "ANLATI_HAZIRLANIYOR"),
      "ANLATI_HAZIRLANIYOR",
      "research adımı narrative'e geçmeli"
    );
    // ANLATI_HAZIRLANIYOR sonrası → SENARYO_YAZILIYOR
    const jobNarrative = {
      id: "dr-ernest-narrative",
      durum: "ANLATI_HAZIRLANIYOR",
      channelId: "dr-ernest-clyde",
      channelSnapshot: { workflow: drErnestWorkflow },
    };
    esit(
      workflowEngine.sonrakiDurum(jobNarrative, "SENARYO_YAZILIYOR"),
      "SENARYO_YAZILIYOR",
      "narrative adımı script'e geçmeli"
    );
  });

  await test("evidencePolicy KANAL_ALANLARI üzerinden kanalUygula'ya aktarılır", async () => {
    const { kanalUygula, KANAL_ALANLARI } = await import("../yt-extension/lib/ayarlar.js");
    dogru(KANAL_ALANLARI.includes("evidencePolicy"), "evidencePolicy KANAL_ALANLARI'nda olmalı");
    dogru(KANAL_ALANLARI.includes("evidenceSources"), "evidenceSources KANAL_ALANLARI'nda olmalı");
    const yerel = { kanalOnbellek: { evidencePolicy: { autoAcquire: true, requireLiveWebResearch: true, maxDiscoveredSources: 5 } } };
    const sonuc = kanalUygula(yerel);
    dogru(sonuc.evidencePolicy && sonuc.evidencePolicy.autoAcquire === true, "autoAcquire kanalUygula'dan geçmeli");
    dogru(sonuc.evidencePolicy && sonuc.evidencePolicy.requireLiveWebResearch === true, "requireLiveWebResearch kanalUygula'dan geçmeli");
  });

  await test("sentetik Dr Ernest benzeri loop: ONAY_BEKLIYOR_KONU → ARASTIRMA → ANLATI → SENARYO → terminal", async () => {
    chromeStubKur();
    const metin = Array.from({ length: 900 }, (_, i) => `kelime${i}`).join(" ");
    const drErnestWorkflow = {
      id: "dr-ernest-ci",
      adimlar: ["topic", "research", "narrative", "script"],
    };
    const job = {
      id: "w-dr-ernest-regression",
      durum: "SIRADA",
      test_modu: true,
      channelId: "dr-ernest-clyde",
      channelSnapshot: {
        workflow: drErnestWorkflow,
        format: { kelimeMin: 100, dil: "English", kanalStil: "Dr Ernest" },
        promptlar: { research: "DR ERNEST RESEARCH PROMPT", narrative: "DR ERNEST NARRATIVE PROMPT" },
        evidenceSources: [{ id: "source_1", title: "Dr Ernest kaynak", content: "Klinik kanıt", provenance: "channel_reference", verified: true }],
        evidencePolicy: { autoAcquire: false }, // test ortamı: canlı web araması yapma
      },
    };
    const runtime = sentetikRuntime(metin);
    const ziyaret = await sentetikWorkflowDongusu(job, runtime);
    // Sıra garantisi: research atlanmamalı
    dogru(ziyaret.indexOf("ARASTIRMA_YAPILIYOR") < ziyaret.indexOf("ANLATI_HAZIRLANIYOR"),
      "ARASTIRMA_YAPILIYOR, ANLATI_HAZIRLANIYOR'dan ÖNCE gelmeli");
    dogru(ziyaret.indexOf("ANLATI_HAZIRLANIYOR") < ziyaret.indexOf("SENARYO_YAZILIYOR"),
      "ANLATI_HAZIRLANIYOR, SENARYO_YAZILIYOR'dan ÖNCE gelmeli");
    dogru(!ziyaret.includes("GEMINI_KONTROL"), "dr-ernest-ci workflow'unda quality yoksa atlanmalı");
    esit(job.durum, "TAMAM", "Dr Ernest benzeri workflow terminale ulaşmalı");
    dogru(job.research && job.research.keyFindings.length > 0, "research artifact üretilmeli");
    dogru(job.narrative && job.narrative.centralMechanism, "narrative artifact üretilmeli");
  });

  await test("workflow dışındaki legacy üretim durumu engine tarafından çalıştırılmaz", async () => {
    const job = {
      durum: "GEMINI_KONTROL",
      channelSnapshot: {
        workflow: { id: "minimal", adimlar: ["topic", "script", "render"] },
      },
    };
    esit(workflowEngine.durumAdimi(job), null, "quality adımı minimal workflow dışında kalmalı");
    esit(await workflowEngine.durumuIlerlet(job, {}), false, "workflow dışı adım çalıştırılmamalı");
  });

  await test("workflow dışı hedef sonraki workflow entry state'ine atlanır", () => {
    const job = {
      durum: "SENARYO_YAZILIYOR",
      channelSnapshot: {
        workflow: { id: "minimal", adimlar: ["topic", "script", "render"] },
      },
    };
    esit(workflowEngine.sonrakiDurum(job, "GEMINI_KONTROL"), "ONAY_BEKLIYOR_VIDEO",
      "script sonrası quality/package/visual/media/audio/description yoksa render onayına gidilmeli");
  });

  await test("workflow içindeki hedef aynen korunur", () => {
    const job = {
      durum: "SENARYO_YAZILIYOR",
      channelSnapshot: {
        workflow: workflow.VARSAYILAN_URETIM,
      },
    };
    esit(workflowEngine.sonrakiDurum(job, "GEMINI_KONTROL"), "GEMINI_KONTROL",
      "varsayılan akışta kalite adımı atlanmamalı");
  });

  await test("orkestratör onay durumu kendi step sahibinden devam eder", () => {
    const job = {
      durum: "GEMINI_ONAY_BEKLIYOR",
      channelSnapshot: {
        workflow: { id: "quality-audio", adimlar: ["topic", "script", "quality", "audio", "render"] },
      },
    };
    esit(legacyState.durumSahibi("GEMINI_ONAY_BEKLIYOR"), "quality", "kalite onayı quality adımına ait olmalı");
    esit(workflowEngine.sonrakiDurum(job, "BASLIK_VE_PAKET"), "SESLENDIRME",
      "quality onayından sonra package/visual/media yoksa topic'e değil audio'ya geçmeli");
  });

  await test("prompt onayı visual sahibinden devam eder", () => {
    const job = {
      durum: "ONAY_BEKLIYOR_PROMPT",
      channelSnapshot: {
        workflow: { id: "visual-audio", adimlar: ["topic", "script", "visual", "audio", "render"] },
      },
    };
    esit(legacyState.durumSahibi("ONAY_BEKLIYOR_PROMPT"), "visual", "prompt onayı visual adımına ait olmalı");
    esit(workflowEngine.sonrakiDurum(job, "MEDYA_PLAN"), "SESLENDIRME",
      "visual onayından sonra media yoksa audio'ya geçmeli");
  });

  await test("workflow sonuna gelindiyse eski hedefe düşmek yerine TAMAM olur", () => {
    const job = {
      durum: "SENARYO_YAZILIYOR",
      channelSnapshot: {
        workflow: { id: "script-only", adimlar: ["topic", "script"] },
      },
    };
    esit(workflowEngine.sonrakiDurum(job, "GEMINI_KONTROL"), "TAMAM",
      "script-only workflow sonunda quality hedefi hata üretmek yerine terminal olmalı");
  });

  await test("son approval state workflow sonunda terminal olabilir", () => {
    const job = {
      durum: "GEMINI_ONAY_BEKLIYOR",
      channelSnapshot: {
        workflow: { id: "quality-only", adimlar: ["topic", "script", "quality"] },
      },
    };
    esit(workflowEngine.sonrakiDurum(job, "BASLIK_VE_PAKET"), "TAMAM",
      "quality onayı workflow'un son adımıysa package hedefi yerine terminale geçmeli");
  });

  await test("ScriptStep minimal workflow'da render onayına executable akar", async () => {
    chromeStubKur();
    const metin = Array.from({ length: 900 }, (_, i) => `kelime${i}`).join(" ");
    const job = {
      id: "w-script-minimal",
      durum: "SENARYO_YAZILIYOR",
      konu: "minimal test",
      channelSnapshot: {
        workflow: { id: "minimal", adimlar: ["topic", "script", "render"] },
        format: { kelimeMin: 100, dil: "Türkçe" },
      },
    };
    await scriptStep.calistir(job, {
      adimiCalistir: async () => ({ sonuc: { metin, oturum: null }, saglayici: "gemini" }),
      sonrakiDurum: workflowEngine.sonrakiDurum,
    });
    esit(job.durum, "ONAY_BEKLIYOR_VIDEO", "script sonrası workflow quality/package/visual/media/audio/description adımlarını atlayıp render onayına gitmeli");
    dogru(job.senaryo === metin, "script step gerçek senaryo çıktısını yazmalı");
  });

  await test("ScriptStep workflow sonunda executable terminale geçer", async () => {
    chromeStubKur();
    const metin = Array.from({ length: 900 }, (_, i) => `kelime${i}`).join(" ");
    const job = {
      id: "w-script-only",
      durum: "SENARYO_YAZILIYOR",
      konu: "script only test",
      channelSnapshot: {
        workflow: { id: "script-only", adimlar: ["topic", "script"] },
        format: { kelimeMin: 100, dil: "Türkçe" },
      },
    };
    await scriptStep.calistir(job, {
      adimiCalistir: async () => ({ sonuc: { metin, oturum: null }, saglayici: "gemini" }),
      sonrakiDurum: workflowEngine.sonrakiDurum,
    });
    esit(job.durum, "TAMAM", "script workflow'un son adımıysa eski quality hedefine düşmeden terminal olmalı");
  });

  await test("sentetik minimal workflow engine loop ile topic → script → render → TAMAM akar", async () => {
    chromeStubKur();
    const metin = Array.from({ length: 900 }, (_, i) => `kelime${i}`).join(" ");
    const job = {
      id: "w-loop-minimal",
      durum: "SIRADA",
      test_modu: true,
      channelSnapshot: {
        workflow: { id: "minimal", adimlar: ["topic", "script", "render"] },
        format: { kelimeMin: 100, dil: "Türkçe" },
      },
    };
    const ziyaret = await sentetikWorkflowDongusu(job, sentetikRuntime(metin));
    esit(job.durum, "TAMAM", "minimal workflow terminale ulaşmalı");
    esit(job.senaryo, metin, "script çıktısı lifecycle boyunca job'da kalmalı");
    dogru(ziyaret.includes("KONU_BULMA"), "topic handler registry üzerinden çalışmalı");
    dogru(ziyaret.includes("SENARYO_YAZILIYOR"), "script handler registry üzerinden çalışmalı");
    dogru(ziyaret.includes("ONAY_BEKLIYOR_VIDEO"), "render entry state'e giriş yapılmalı");
  });


  await test("sentetik content-intelligence workflow topic → research → narrative → script akar", async () => {
    chromeStubKur();
    const metin = Array.from({ length: 900 }, (_, i) => `kelime${i}`).join(" ");
    const job = {
      id: "w-loop-content-intelligence",
      durum: "SIRADA",
      test_modu: true,
      channelSnapshot: {
        workflow: { id: "ci", adimlar: ["topic", "research", "narrative", "script"] },
        format: { kelimeMin: 100, dil: "Türkçe", kanalStil: "PINLI KANAL" },
        promptlar: { research: "PINLI RESEARCH", narrative: "PINLI NARRATIVE" },
        evidenceSources: [{ id: "source_1", title: "Pinli kaynak", content: "Pinli evidence metni", provenance: "channel_reference", verified: true }],
      },
    };
    const runtime = sentetikRuntime(metin);
    const ziyaret = await sentetikWorkflowDongusu(job, runtime);
    esit(job.durum, "TAMAM", "content-intelligence workflow terminale ulaşmalı");
    dogru(ziyaret.includes("ARASTIRMA_YAPILIYOR"), "research step çalışmalı");
    dogru(ziyaret.includes("ANLATI_HAZIRLANIYOR"), "narrative step çalışmalı");
    dogru(job.evidencePack && job.evidencePack.sources[0].id === "source_1", "EvidencePack job'a yazılmalı");
    dogru(job.research && job.research.claims[0].evidenceIds[0] === "evidence_1", "ResearchArtifact evidence id ile bağlanmalı");
    dogru(job.narrative && job.narrative.centralMechanism === "pinli mekanizma", "NarrativeArtifact job'a yazılmalı");
    const scriptCall = runtime.calls.find((c) => c.adim === "senaryo");
    dogru(scriptCall && scriptCall.research && scriptCall.narrative, "ScriptStep upstream artifact'ları görmeli");
  });

  await test("research/narrative provider context pinli channelSnapshot'tan gelir", async () => {
    chromeStubKur();
    const job = {
      id: "w-pinned-content",
      durum: "ARASTIRMA_YAPILIYOR",
      konu: "pinli konu",
      channelSnapshot: {
        workflow: { id: "pinned", adimlar: ["topic", "research", "narrative", "script"] },
        format: { kelimeMin: 100, kanalStil: "PINLI KANAL" },
        promptlar: { research: "PINLI PROMPT" },
        evidenceSources: [{ id: "source_1", title: "Pinli kaynak", content: "Pinli evidence", provenance: "channel_reference", verified: true }],
      },
    };
    const runtime = sentetikRuntime("metin");
    await researchStep.calistir(job, runtime);
    const call = runtime.calls.find((c) => c.adim === "research");
    esit(call.ctx.channelSnapshot.format.kanalStil, "PINLI KANAL", "aktif kanal değil pinli snapshot kullanılmalı");
    esit(call.ctx.channelSnapshot.promptlar.research, "PINLI PROMPT", "research promptu snapshot'tan gelmeli");
    esit(call.evidencePack.sources[0].id, "source_1", "evidence pack pinli snapshot kaynağından kurulmalı");
  });

  await test("sentetik script-only workflow engine loop ile render'a uğramadan TAMAM olur", async () => {
    chromeStubKur();
    const metin = Array.from({ length: 900 }, (_, i) => `kelime${i}`).join(" ");
    const job = {
      id: "w-loop-script-only",
      durum: "SIRADA",
      test_modu: true,
      channelSnapshot: {
        workflow: { id: "script-only", adimlar: ["topic", "script"] },
        format: { kelimeMin: 100, dil: "Türkçe" },
      },
    };
    const ziyaret = await sentetikWorkflowDongusu(job, sentetikRuntime(metin));
    esit(job.durum, "TAMAM", "script-only workflow terminale ulaşmalı");
    dogru(!ziyaret.includes("ONAY_BEKLIYOR_VIDEO"), "workflow'da render yoksa video onay kapısına gidilmemeli");
  });

  await test("PackageStep sınır geçişi workflow engine üzerinden atlar", async () => {
    chromeStubKur();
    const job = {
      id: "w-package",
      durum: "ONAY_BEKLIYOR_BASLIK",
      secilen_basliklar: [
        { baslikDe: "A", baslikEn: "A", kapaklar: [] },
        { baslikDe: "B", baslikEn: "B", kapaklar: [] },
        { baslikDe: "C", baslikEn: "C", kapaklar: [] },
      ],
      channelSnapshot: {
        workflow: { id: "package-audio", adimlar: ["topic", "script", "package", "audio", "render"] },
      },
      artifacts: { senaryo: { rev: 1 }, gemini: { rev: 0 } },
    };
    await packageStep.onayla(job, { sonrakiDurum: workflowEngine.sonrakiDurum });
    esit(job.durum, "SESLENDIRME", "package sonrası visual/media yoksa audio entry state'ine geçmeli");
  });

  await test("MediaStep onay sınırı workflow engine üzerinden atlar", async () => {
    const job = {
      id: "w-media",
      durum: "ONAY_BEKLIYOR_GORSEL",
      channelSnapshot: {
        workflow: { id: "media-render", adimlar: ["media", "render"] },
      },
    };
    await mediaStep.gorselleriOnayla(job, {
      onayKapisi: async () => true,
      sonrakiDurum: workflowEngine.sonrakiDurum,
    });
    esit(job.durum, "ONAY_BEKLIYOR_VIDEO", "media sonrası audio/description yoksa render onayına geçmeli");
  });

  await test("ResearchStep malformed provider çıktısında boş artifact yazmaz", async () => {
    const job = { id: "bad-research", durum: "ARASTIRMA_YAPILIYOR", konu: "x", channelSnapshot: { workflow: { id: "r", adimlar: ["topic", "research", "script"] } } };
    let patladi = false;
    try {
      await researchStep.calistir(job, {
        saglayiciCoz: async () => ({ saglayici: "gemini", context: {}, adapter: { researchYap: async () => { throw new Error("research: summary boş"); } } }),
        saglayiciCalistir: async (sr, j, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
        sonrakiDurum: workflowEngine.sonrakiDurum,
      });
    } catch (e) { patladi = String(e && e.message || e).includes("research"); }
    dogru(patladi, "malformed research kontrollü hata vermeli");
    esit(job.research, undefined, "boş/bozuk ResearchArtifact yazılmamalı");
  });

  await test("NarrativeStep malformed provider çıktısında boş artifact yazmaz", async () => {
    const job = { id: "bad-narrative", durum: "ANLATI_HAZIRLANIYOR", konu: "x", research: { summary: "ok" }, channelSnapshot: { workflow: { id: "n", adimlar: ["topic", "research", "narrative", "script"] } } };
    let patladi = false;
    try {
      await narrativeStep.calistir(job, {
        saglayiciCoz: async () => ({ saglayici: "gemini", context: {}, adapter: { narrativeHazirla: async () => { throw new Error("narrative: beats boş"); } } }),
        saglayiciCalistir: async (sr, j, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
        sonrakiDurum: workflowEngine.sonrakiDurum,
      });
    } catch (e) { patladi = String(e && e.message || e).includes("narrative"); }
    dogru(patladi, "malformed narrative kontrollü hata vermeli");
    esit(job.narrative, undefined, "boş/bozuk NarrativeArtifact yazılmamalı");
  });

  await test("QualityStep StepRuntime importuyla gercekten calisir", async () => {
    chromeStubKur();
    const job = { id: "w-quality", durum: "GEMINI_KONTROL", senaryo: "metin", artifacts: { senaryo: { rev: 1 } } };
    await qualityStep.calistir(job, {
      adimiCalistir: async () => ({ sonuc: "###KARAR: DEVAM###\nTemiz." }),
    });
    esit(job.durum, "GEMINI_ONAY_BEKLIYOR", "quality step calisip onay kapisina gecmeli");
  });

  // --- Artifact Reconcile Regresyon Testleri ---

  grup("reconcileGorseller - metadata drift kurtarma");

  {
    const { hash, renderGirdileriGuncelMi, reconcileGorseller } = await import("../yt-extension/lib/artifact.js");

    // Reconcile testleri icin basit IndexedDB get() stub'i
    function idbStubKur(dbKayitlar = {}) {
      globalThis.indexedDB = {
        open() {
          const req = { result: null, onsuccess: null };
          setTimeout(() => {
            req.result = {
              objectStoreNames: { contains: () => true },
              close() {},
              transaction() {
                return {
                  objectStore: () => ({
                    get(id) {
                      const reqGet = { result: null, onsuccess: null };
                      setTimeout(() => {
                        reqGet.result = dbKayitlar[id] || null;
                        if (reqGet.onsuccess) reqGet.onsuccess();
                      }, 0);
                      return reqGet;
                    }
                  })
                };
              }
            };
            if (req.onsuccess) req.onsuccess();
          }, 0);
          return req;
        }
      };
    }

    await test("Metadata drift: tum blob'lar mevcut -> reconcile sonrasi freshness guard gecer", async () => {
      const promptlar = ["prompt A", "prompt B", "prompt C"];
      const job = {
        id: "r1",
        gorsel_promptlar: promptlar,
        gorsel_haric: [],
        image_generation: null,
        artifacts: {
          images: {
            "0": { stale: true,  source: { promptHash: "eskiHash" }, uretildiAt: 1000 },
            "1": { stale: false, source: { promptHash: hash(promptlar[1]) }, uretildiAt: 1001 },
            "2": { stale: true,  source: { promptHash: "baskaBozukHash" }, uretildiAt: 1002 },
          },
        },
      };
      
      idbStubKur({
        "gorsel:r1:0": { boyut: 100 },
        "gorsel:r1:1": { boyut: 100 },
        "gorsel:r1:2": { boyut: 100 }
      });

      const r = await reconcileGorseller(job);
      esit(r.eksikler.length, 0, "eksik blob olmamali");

      const { guncel, neden } = renderGirdileriGuncelMi(job);
      dogru(guncel, `reconcile sonrasi freshness guard gecmeli (neden: ${neden})`);
      esit(job.artifacts.images["0"].stale, false, "index 0 stale olmamali");
      esit(job.artifacts.images["2"].stale, false, "index 2 stale olmamali");
    });

    await test("Metadata drift: baska generation blob mevcut ama current yok -> fresh ilan edilmemeli", async () => {
      const job = {
        id: "r_gen",
        gorsel_promptlar: ["p0"],
        gorsel_haric: [],
        image_generation: 1,
        artifacts: { images: { "0": { stale: true, source: { promptHash: "eski" } } } },
      };
      // id="gorsel:r_gen:1:0" aranacak ama sadece "gorsel:r_gen:0:0" (eski gen) mevcut:
      idbStubKur({
        "gorsel:r_gen:0:0": { boyut: 100 }
      });

      const r = await reconcileGorseller(job);
      esit(r.eksikler.length, 1, "current gen bulunamadigi icin eksik sayilmali");
      esit(job.artifacts.images["0"].stale, true, "farkli gen blob'u yuzunden fresh ilan edilmemeli");
    });

    await test("Metadata drift: gorsel_haric olanlar atlanir -> lookup/onarimdan atlanmali", async () => {
      const job = {
        id: "r2",
        gorsel_promptlar: ["p0", "p1"],
        gorsel_haric: [1],
        image_generation: null,
        artifacts: {
          images: {
            "0": { stale: true, source: { promptHash: "eski" } },
            "1": { stale: true, source: { promptHash: "eski" } },
          },
        },
      };
      // Yalnizca 0. indeks mevcut
      idbStubKur({
        "gorsel:r2:0": { boyut: 100 }
      });

      const r = await reconcileGorseller(job);
      esit(r.eksikler.length, 0, "haric olan haric tutulmali");
      
      const { guncel } = renderGirdileriGuncelMi(job);
      dogru(guncel, "haric indeks atlandiginda guard gecmeli");
      esit(job.artifacts.images["1"].stale, true, "haric index (1) stale kalmali");
      esit(job.artifacts.images["0"].stale, false, "index 0 onarilmis olmali");
    });

    await test("Metadata drift: sifir boyutlu blob -> fresh ilan edilmemeli", async () => {
      const job = {
        id: "r3",
        gorsel_promptlar: ["p0"],
        gorsel_haric: [],
        image_generation: null,
        artifacts: { images: { "0": { stale: true, source: { promptHash: "eski" } } } },
      };
      idbStubKur({
        "gorsel:r3:0": { boyut: 0 } // sifir boyut = bozuk
      });

      const r = await reconcileGorseller(job);
      esit(r.eksikler.length, 1, "sifir boyutlu blob eksik sayilmali");
      esit(job.artifacts.images["0"].stale, true, "sifir boyutlu blob yuzunden fresh ilan edilmemeli");
    });

    await test("Metadata drift: eksik blob varsa -> eksikler listesine girmeli ve guard fail", async () => {
      const job = {
        id: "r4",
        gorsel_promptlar: ["p0", "p1"],
        gorsel_haric: [],
        image_generation: null,
        artifacts: {
          images: {
            "0": { stale: true, source: { promptHash: "eski" } },
            "1": { stale: true, source: { promptHash: "eski" } },
          },
        },
      };
      idbStubKur({
        "gorsel:r4:0": { boyut: 100 }
      });

      const r = await reconcileGorseller(job);
      esit(r.eksikler.length, 1, "index 1 blob yok");
      esit(r.eksikler[0], 1, "eksik olan indeks donmeli");
      esit(job.artifacts.images["0"].stale, false, "mevcut olan onarilmali");
      esit(job.artifacts.images["1"].stale, true, "eksik olan stale kalmali");

      const { guncel, neden } = renderGirdileriGuncelMi(job);
      dogru(!guncel, `blob eksik oldugunda guard gecmemeli (neden: ${neden})`);
    });
  }
}