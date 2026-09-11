import { test, grup, esit, dogru } from "./yardimci.js";
import * as workflow from "../yt-extension/lib/workflow.js";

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
}
