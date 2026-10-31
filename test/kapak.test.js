// Kapak görseli üretimi: başlık adımından kapak sahnesi, profil şablonundan prompt, Flow'a referans seçimi.

import fs from "node:fs";
import { test, grup, esit, dogru } from "./yardimci.js";
import { baslikOnerileriAyristir } from "../yt-extension/lib/parsers.js";
import { paketleriKur } from "../yt-extension/steps/package-step.js";
import { doldur, VARSAYILAN } from "../yt-extension/lib/promptlar.js";

const FORMAT = JSON.parse(fs.readFileSync("test/fixtures/ornek-kanal/ayarlar.json", "utf8")).format;

export default async function calistir() {
  grup("kapak görseli");

  await test("başlık cevabındaki kapak sahnesi pakete taşınır", () => {
    const cevap = `###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: What Your Doctor Does in the Second Reading That You Skip at Home
BASLIK_EN:
KAPAK1_KANAL: CHECK YOUR BLOOD PRESSURE
KAPAK1_EN:
KAPAK2_KANAL: TWICE AT HOME
KAPAK2_EN:
KAPAK_SAHNE_EN: A relaxed older adult in a cosy armchair beside a home monitor with a blank screen.
###BITIS###`;
    const [o] = baslikOnerileriAyristir(cevap);
    esit(o.kapakSahne, "A relaxed older adult in a cosy armchair beside a home monitor with a blank screen.");
    const [p] = paketleriKur([o]);
    esit(p.kapakSahne, o.kapakSahne);
    esit(p.kapakYazisi2, "TWICE AT HOME");
  });

  await test("başlık promptu kapak sahnesini ister; sahnede yazı/sayı yasak", () => {
    const p = VARSAYILAN.baslik.metin;
    dogru(p.includes("KAPAK_SAHNE_EN:"), "çıktı biçiminde alan");
    dogru(p.includes("yazı, sayı, ekran değeri"), "reddedilme sebebi olan sayılar yasak");
  });

  await test("kanal kapak şablonu yer tutucusuz tam prompt üretir", () => {
    dogru(FORMAT.kapakGorselSablonu.includes("{UST}") && FORMAT.kapakGorselSablonu.includes("{ALT}") && FORMAT.kapakGorselSablonu.includes("{SAHNE}"));
    const p = doldur(FORMAT.kapakGorselSablonu, { UST: "CHECK YOUR BLOOD PRESSURE", ALT: "TWICE AT HOME", SAHNE: "A relaxed older adult." });
    dogru(!/\{[A-Z]+\}/.test(p), p);
    dogru(p.includes('reads exactly "CHECK YOUR BLOOD PRESSURE"') && p.includes('reads exactly "TWICE AT HOME"'));
  });

  await test("Flow: kapak çağrısı kare stil referansını kullanmaz, önbellek dosyaya göre ayrılır", () => {
    const flow = fs.readFileSync("yt-extension/adapters/flow.js", "utf8");
    dogru(flow.includes('Object.prototype.hasOwnProperty.call(secenekler, "referansDosya")'), "özel referans anahtarı");
    dogru(flow.includes("if (!dosya) return [];"), "boş referans = referanssız");
    dogru(flow.includes("`${projectId}:${dosya}`"), "önbellek anahtarı dosyaya göre");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(bg.includes("referansDosya: fmt.kapakReferansDosya || null"), "kapak çağrısı açıkça referans seçer");
  });

  await test("kapak üretimi kredi korumaları", () => {
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const blok = bg.slice(bg.indexOf('msg.tip === "kapakUret"'), bg.indexOf('msg.tip === "sesTaskAta"'));
    dogru(blok.includes('durum: "uretiliyor"') && blok.indexOf('durum: "uretiliyor"') < blok.indexOf("flow.uretCoklu"), "istekten ÖNCE iz yazılır");
    dogru(blok.includes('onceki.durum === "uretiliyor" && !msg.zorla'), "belirsiz sonuçta açık onay");
    dogru(blok.includes('durum: "indirme_bekliyor", urller'), "URL'ler indirmeden önce kaydedilir");
    dogru(blok.includes('["FLOW_URETIM", "GORSEL_DEGISTIRME"]'), "kare üretimiyle çakışmaz");
    dogru(!/Doctor|chalkboard|FFD400/i.test(blok), "kanal stili kodda değil profilde");
  });

  await test("kapak kayıtları montaj karelerine karışmaz", () => {
    const db = fs.readFileSync("yt-extension/lib/gorseldb.js", "utf8");
    dogru(db.includes('if (kayit.tur === "kapak") continue;'), "jobGorselleri kapakları döndürmez");
    dogru(db.includes('r.tur !== "kapak" && rgen < currentGen'), "generation temizliği kapak silmez");
  });
}
