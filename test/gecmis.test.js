// İş geçmişi diskten (2026-10-24): helper arşiv okuyucusu + uzantıda depo/arşiv birleştirmesi.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";

const require = createRequire(import.meta.url);
const kanal = require("../ffmpeg-helper/kanal.js");

function arsivKur() {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-gecmis-"));
  const isler = path.join(kok, "kanallar", "kanal-a", "isler");
  const yaz = (klasor, dosya, veri) => {
    fs.mkdirSync(path.join(isler, klasor), { recursive: true });
    fs.writeFileSync(path.join(isler, klasor, dosya), typeof veri === "string" ? veri : JSON.stringify(veri), "utf8");
  };
  yaz("2026-10-01_kaya", "meta.json", { id: "job_eski", durum: "TAMAM", olusturuldu: "2026-10-01T00:00:00Z", baslik: "Why Did Moses Strike the Rock TWICE?", konu: "Moses rock" });
  yaz("2026-10-01_kaya", "01b-secilen-konu.json", { baslik: "Why Did Moses Strike the Rock TWICE?", heroMechanism: "OBJECT — kaya", payoff: "tsur ve sela", gunlukKarar: "YOK" });
  yaz("2026-10-01_kaya", "03-secilen-basliklar.json", [{ baslik: "Why Did Moses Strike the Rock TWICE?", kapakYazisi: "WHY TWICE?" }, { baslik: "Which ROD Did Moses Use?" }]);
  yaz("2026-10-01_kaya", "05-kelime-zamanlari.json", [{ text: "Moses", start: 0, end: 0.5 }]);
  yaz("2026-10-02_is", "01a-konu-onerileri.txt", "yarım klasör");
  yaz("2026-10-03_bozuk", "meta.json", "{ bozuk json");
  return kok;
}

export default async function gecmisTestleri() {
  grup("iş geçmişi diskten — helper arşiv okuyucusu ve uzantı birleştirmesi");

  await test("helper: arşivden iş biçiminde özet; yarım/bozuk klasör atlanır; kelime zamanları ayrı okunur", () => {
    const kok = arsivKur();
    const g = kanal.gecmisOku(kok, "kanal-a");
    esit(g.length, 1, JSON.stringify(g.map((x) => x.arsiv_klasor)));
    const x = g[0];
    esit([x.id, x.arsiv_klasor, x.durum], ["job_eski", "2026-10-01_kaya", "TAMAM"]);
    esit(x.secilen_konu.heroMechanism, "OBJECT — kaya");
    esit(x.secilen_konu.payoff, "tsur ve sela");
    dogru(!("gunlukKarar" in x.secilen_konu), "yalnız geçmişin okuduğu alanlar");
    esit(x.baslik_paketleri.map((p) => p.baslik), ["Why Did Moses Strike the Rock TWICE?", "Which ROD Did Moses Use?"]);
    esit(x.kelime_zamanlari_var, true);
    esit(kanal.isKelimeZamanlariOku(kok, "kanal-a", "2026-10-01_kaya"), [{ text: "Moses", start: 0, end: 0.5 }]);
    esit(kanal.isKelimeZamanlariOku(kok, "kanal-a", "2026-10-02_is"), null);
    esit(kanal.gecmisOku(kok, "yok-kanal"), []);
  });

  await test("uzantı: depodaki işler + arşivde olup depoda olmayanlar; helper kapalıysa yalnız depo", async () => {
    chromeKur({
      ayarlar: { ffmpeg: { port: 8766 } },
      jobs: [
        { id: "job_yeni", channelId: "kanal-a", durum: "SENARYO_YAZILIYOR", schemaVersion: 7, arsiv_klasor: "2026-10-24_yeni" },
        { id: "job_depoda", channelId: "kanal-a", durum: "ONAY_BEKLIYOR_VIDEO", schemaVersion: 7, arsiv_klasor: "2026-10-20_depoda", secilen_konu: { heroMechanism: "depodaki" } },
      ],
    });
    const arsiv = [
      { id: "job_eski", arsiv_klasor: "2026-10-01_kaya", durum: "TAMAM", secilen_konu: { heroMechanism: "OBJECT — kaya" }, baslik_paketleri: [] },
      { id: "job_depoda", arsiv_klasor: "2026-10-20_depoda", durum: "ONAY_BEKLIYOR_VIDEO", secilen_konu: { heroMechanism: "eski kopya" } },
      { id: "job_yeni", arsiv_klasor: "2026-10-24_yeni", durum: "SENARYO_YAZILIYOR" },
    ];
    let istek = 0, kapali = false;
    const fetchOnceki = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (kapali) throw new Error("ECONNREFUSED");
      if (u.endsWith("/session")) return { ok: true, status: 200, json: async () => ({ ok: true, token: "tk" }) };
      if (u.endsWith("/kanal/kanal-a/gecmis")) { istek++; return { ok: true, status: 200, json: async () => ({ ok: true, isler: arsiv }) }; }
      if (u.includes("/loglar") || u.includes("/log")) return { ok: true, status: 200, json: async () => ({ ok: true }) };
      throw new Error("beklenmeyen istek " + u);
    };
    try {
      const ki = await import("../yt-extension/lib/kanal-istemci.js?gecmis1");
      const state = await import("../yt-extension/lib/state.js?gecmis1");
      const job = await state.bul("job_yeni");
      const liste = await ki.gecmisliJoblar(job);
      esit(liste.map((j) => j.id).sort(), ["job_depoda", "job_eski"], "işin kendisi yok, depodaki tekrar etmez");
      esit(liste.find((j) => j.id === "job_depoda").secilen_konu.heroMechanism, "depodaki", "depodaki kayıt kazanır");
      esit(liste.find((j) => j.id === "job_eski").channelId, "kanal-a");
      await ki.gecmisliJoblar(job);
      esit(istek, 1, "10 dk önbellek");
      kapali = true;
      const ki2 = await import("../yt-extension/lib/kanal-istemci.js?gecmis2");
      const yalniz = await ki2.gecmisliJoblar(job);
      esit(yalniz.map((j) => j.id), ["job_depoda"], "helper kapalıyken yalnız depo");
    } finally { globalThis.fetch = fetchOnceki; }
  });
}
