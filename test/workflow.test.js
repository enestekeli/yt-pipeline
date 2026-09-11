import { test, grup, esit, dogru } from "./yardimci.js";
import * as workflow from "../yt-extension/lib/workflow.js";
import * as workflowEngine from "../yt-extension/lib/workflow-engine.js";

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

  await test("workflow yoksa veya bozuksa varsayılan üretime düşer", () => {
    esit(workflowEngine.workflowCoz({}).id, workflow.VARSAYILAN_URETIM.id, "workflow yoksa default");
    esit(workflowEngine.workflowCoz({ channelSnapshot: { workflow: null } }).id,
      workflow.VARSAYILAN_URETIM.id, "workflow null ise default");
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
}
