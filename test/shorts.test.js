// Shorts — 1. aşama: uzun videodan metin taslakları.

import fs from "node:fs";
import { test, grup, esit, dogru } from "./yardimci.js";
import { shortsAyristir } from "../yt-extension/lib/parsers.js";
import { VARSAYILAN } from "../yt-extension/lib/promptlar.js";
import * as saglayici from "../yt-extension/lib/saglayici.js";

export default async function calistir() {
  grup("shorts — metin taslakları");

  await test("###SHORTS_N### blokları ayrıştırılır, çok satırlı metin tek paragrafa iner", () => {
    const cevap = `Önsöz satırı (yok sayılır)
###SHORTS_1###
BASLIK: Why Your Second Reading Is Different
KAYNAK: "The first number is often not the most reliable one"
METIN:
The first blood pressure number is often not the most reliable one.
When the cuff squeezes, your body reacts.

The full explanation is on my channel.
###SHORTS_2###
BASLIK: Crossing Your Legs Changes the Number
KAYNAK: Crossing them at the knee
METIN:
Crossing your legs can raise the reading. The full explanation is on my channel.
###SHORTS_3###
BASLIK: boş
METIN:
###BITIS###`;
    const r = shortsAyristir(cevap);
    esit(r.length, 2, "metni boş blok atlanır");
    esit(r[0].baslik, "Why Your Second Reading Is Different");
    esit(r[0].kaynak, "The first number is often not the most reliable one");
    dogru(!r[0].metin.includes("\n"), "tek paragraf");
    dogru(r[0].metin.endsWith("The full explanation is on my channel."));
    esit(r[1].kelime, 14);
  });

  await test("prompt: tek başına anlaşılır, yeni iddia yok, kapanış ve aralık profilden", () => {
    const p = VARSAYILAN.shorts.metin;
    for (const parca of ["{shortsGovdeMin}", "{shortsGovdeMax}", "{shortsKapanis}", "{senaryo}", "{adet}", "YENİ İDDİA YOK", "###SHORTS_1###", "KAPANIŞ CÜMLESİ YAZMA"]) {
      dogru(p.includes(parca), "eksik: " + parca);
    }
    dogru(!/blood pressure|Ernest|chalk/i.test(p), "prompt kanal-tarafsız");
  });

  await test("sağlayıcı yönlendirmesi ve mesaj sözleşmesi", async () => {
    dogru(saglayici.ADIMLAR.shorts && saglayici.PROMPT_ADIM.shorts === "shorts");
    const { MESAJ_TIPLERI } = await import("../yt-extension/lib/sozlesme.js");
    dogru(MESAJ_TIPLERI.includes("shortsYaz"));
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const blok = bg.slice(bg.indexOf('msg.tip === "shortsYaz"'), bg.indexOf('msg.tip === "shortsIsAc"'));
    dogru(blok.includes('j.durum !== "TAMAM"'), "yalnız tamamlanmış uzun video");
    dogru(!/flow\.|ses\.baslat|kredi/.test(blok.replace(/Kredi harcamaz/g, "")), "1. aşama kredi harcayan çağrı yapmaz");
  });

  await test("kanal profili Shorts aralığını ve kapanışını taşır", () => {
    const f = JSON.parse(fs.readFileSync("test/fixtures/ornek-kanal/ayarlar.json", "utf8")).format;
    dogru(f.shortsKelimeMin < f.shortsKelimeMax && typeof f.shortsKapanis === "string" && f.shortsKapanis.length > 5);
  });

  grup("shorts — dikey alt iş (2. aşama)");

  await test("dikey işte görsel promptu dikey bloğu taşır, yatay işte taşımaz", async () => {
    const { al } = await import("../yt-extension/lib/promptlar.js");
    const ctx = (enBoy) => ({ ayarlar: { promptlar: {} }, promptlar: {}, format: { enBoy } });
    dogru((await al("gorsel", ctx("dikey"))).includes("VERTICAL FRAME — 9:16"));
    dogru(!(await al("gorsel", ctx(undefined))).includes("VERTICAL FRAME"));
  });

  await test("Flow en-boy kodu işten gelir; yatay varsayılan korunur", () => {
    const rpc = fs.readFileSync("yt-extension/adapters/flow-rpc.js", "utf8");
    dogru(rpc.includes("5: enBoyKodu") && rpc.includes("u?.[13]?.[0]?.includes(enBoyKodu)"), "istek ve kredisiz model kontrolü aynı kodu kullanır");
    dogru(rpc.includes('veri.enBoy === "dikey" ? 2 : 3'));
    const flow = fs.readFileSync("yt-extension/adapters/flow.js", "utf8");
    dogru(flow.includes('enBoy === "dikey" ? "IMAGE_ASPECT_RATIO_PORTRAIT" : "IMAGE_ASPECT_RATIO_LANDSCAPE"'));
  });

  await test("yanlış yönde gelen görsel otomatik tekrarı durdurur", async () => {
    const { hataSinifla, SINIF, hataMetni } = await import("../yt-extension/lib/orkestra.js");
    esit(hataSinifla("FLOW_EN_BOY: dikey istendi ama 1920x1080"), SINIF.BELIRSIZ);
    dogru(!hataMetni("FLOW_EN_BOY: x").includes("FLOW_EN_BOY"));
    const media = fs.readFileSync("yt-extension/steps/media-step.js", "utf8");
    dogru(media.indexOf("FLOW_EN_BOY") < media.indexOf("gorseldb.ekle"), "doğrulama kayıttan önce");
  });

  await test("Shorts alt işi kısa akış, dikey biçim, x1 ve açık metinle açılır", () => {
    const st = fs.readFileSync("yt-extension/lib/state.js", "utf8");
    const blok = st.slice(st.indexOf("export async function shortsIsiEkle"), st.indexOf("// Sırada işlenecek job."));
    for (const parca of ['enBoy: "dikey"', "flowCarpan: 1", "snapshot.workflow = kopyala(SHORTS_WORKFLOW)", 'durum: "GORSEL_PROMPT"', "claude_senaryo_hash: null", 'tur: "shorts"', "ana_is_id: ana.id"]) {
      dogru(blok.includes(parca), "eksik: " + parca);
    }
  });

  await test("Shorts workflow tanımı geçerli", async () => {
    const workflow = await import("../yt-extension/lib/workflow.js");
    esit(workflow.dogrula({ id: "shorts", adimlar: ["visual", "media", "audio", "render"] }).length, 0);
    const motor = await import("../yt-extension/lib/workflow-engine.js");
    const is = (durum) => ({ durum, channelId: "k", channelSnapshot: { workflow: { id: "shorts", adimlar: ["visual", "media", "audio", "render"] } } });
    esit(motor.sonrakiDurum(is("ONAY_BEKLIYOR_PROMPT"), "MEDYA_PLAN"), "MEDYA_PLAN");
    esit(motor.sonrakiDurum(is("SESLENDIRME"), "ACIKLAMA_YAZILIYOR"), "ONAY_BEKLIYOR_VIDEO", "açıklama atlanır, render onayına gider");
  });

  await test("kanca kuralı ve son kontrol ilk cümleden başlar", () => {
    const p = VARSAYILAN.shorts.metin;
    dogru(p.includes("KANCA DA KANIT SINIRINDADIR") && p.includes("İLK CÜMLEDEN başlayarak"));
    dogru(p.includes("KESİNLİK KELİMELERİ AYNEN KALIR") && p.includes("TAVSİYE UYARISIYLA GELİR"));
  });

  await test("Shorts ve kapak işlemleri aynı kanalda güncel profili okur", () => {
    const st = fs.readFileSync("yt-extension/lib/state.js", "utf8");
    const blok = st.slice(st.indexOf("export async function sonradanIslemSnapshotu"), st.indexOf("async function jobKanalSnapshot()"));
    dogru(blok.includes("canli.channelId === (job && job.channelId)"), "başka kanalın profili sızmaz");
    dogru(st.includes("const kaynak = await sonradanIslemSnapshotu(ana);"), "alt iş güncel profilden açılır");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    esit((bg.match(/jobContext\.olustur\(\{ \.\.\.j, channelSnapshot: await state\.sonradanIslemSnapshotu\(j\) \}\)/g) || []).length, 2, "shortsYaz + kapakUret");
  });

  await test("modelin kapanışı ayıklanır, sistem kanal cümlesini ekler", async () => {
    const { shortsKapanisiAyikla } = await import("../yt-extension/lib/parsers.js");
    const kanal = "The full explanation is on my channel.";
    esit(shortsKapanisiAyikla("One idea here. Sit quietly first. The full explanation is on the channel.", kanal), "One idea here. Sit quietly first.");
    esit(shortsKapanisiAyikla("One idea here. Sit quietly first.", kanal), "One idea here. Sit quietly first.", "kapanış yoksa dokunulmaz");
    esit(shortsKapanisiAyikla("A point. The full explanation is on my channel. Subscribe for more.", kanal), "A point.");
    const { shortsKapanisCumlesi } = await import("../yt-extension/lib/promptlar.js");
    esit(shortsKapanisCumlesi({ shortsKapanis: kanal }), kanal);
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(bg.includes('govde.replace(/\\s+$/, "") + " " + kapanis'), "kapanış kodla eklenir");
  });

  await test("denetim turu: ayrı prompt, sonuç kartta, başarısızlık işaretlenir", async () => {
    const { shortsAyristir } = await import("../yt-extension/lib/parsers.js");
    const r = shortsAyristir(`###SHORTS_1###
KARAR: DUZELTILDI
SORUNLAR: kanca koşulu genelleştirmiş
BASLIK: T
KAYNAK: k
METIN:
Fixed text.
###BITIS###`);
    esit(r[0].karar, "duzeltildi");
    esit(r[0].sorunlar, "kanca koşulu genelleştirmiş");
    const p = VARSAYILAN.shortsDenetim.metin;
    for (const parca of ["KOŞUL GENELLEŞTİ Mİ", "TAVSİYENİN UYARISI DÜŞTÜ MÜ", "Sorun uydurma", "{taslaklar}"]) dogru(p.includes(parca), "eksik: " + parca);
    dogru(saglayici.PROMPT_ADIM.shortsDenetim === "shorts");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(bg.includes('denetim: d ? (d.karar || "temiz") : "yapilamadi"'));
  });

  // Canlı ilk Shorts: 14 kare / 44.6 sn = 3.2 sn/kare, uzun-form 4.5 sn alt sınırı yüzünden plan hiç
  // kurulmadı ve kareler cümleye bakılmadan 3.2 sn'lik eşit dilimlere dizildi.
  await test("Shorts sahne planı 4.5 sn uzun-form alt sınırına takılmaz", async () => {
    const parsers = await import("../yt-extension/lib/parsers.js");
    const cueler = Array.from({ length: 17 }, (_, i) => ({ start: i * 3, end: (i + 1) * 3, metin: ["arm", "heart", "cuff", "table", "reading"].map((w) => w + String.fromCharCode(97 + i)).join(" ") }));
    const N = 14;
    const bas = Array.from({ length: N }, (_, i) => Math.round((i * 17) / N));
    const plan = bas.map((b, i) => [b, i === N - 1 ? 17 : bas[i + 1]]);
    // Eşit cue'lar: her sahne ~2.6-7.8 sn aralığında olmayabilir; onarım dahil sonucu karşılaştır.
    const uzun = parsers.scenePlanDuzelt(plan, cueler, N);
    const kisa = parsers.scenePlanDuzelt(plan, cueler, N, 2);
    dogru(!uzun.plan, "uzun-form alt sınırında 14 kare/44 sn geçmemeli");
    dogru(!!kisa.plan, "Shorts alt sınırında geçmeli: " + kisa.hata);
    const { sahneMinKlip } = await import("../yt-extension/lib/render-plan.js");
    esit(sahneMinKlip({ tur: "shorts" }), 2);
    esit(sahneMinKlip({ tur: "shorts", channelSnapshot: { format: { shortsSahneMinKlip: 3 } } }), 3);
    esit(sahneMinKlip({}), 4.5, "uzun video değişmez");
    const sp = await import("../yt-extension/lib/sahneplan.js");
    const srt = cueler.map((c, i) => `${i + 1}\n00:00:${String(Math.floor(c.start)).padStart(2, "0")},${String(Math.round((c.start % 1) * 1000)).padStart(3, "0")} --> 00:00:${String(Math.floor(c.end)).padStart(2, "0")},${String(Math.round((c.end % 1) * 1000)).padStart(3, "0")}\n${c.metin}\n`).join("\n");
    const capalar = bas.map((b) => cueler[b].metin);
    const r = await sp.scenePlanUret(srt, Array.from({ length: N }, (_, i) => "p" + i), async () => ({ metin: "", oturum: null }), capalar, { minKlip: 2 });
    dogru(!!r.plan && r.kaynak === "capa", "çapa planı Shorts alt sınırıyla kurulmalı: " + r.hata);
    const r2 = await sp.scenePlanUret(srt, Array.from({ length: N }, (_, i) => "p" + i), async () => ({ metin: "", oturum: null }), capalar);
    dogru(!r2.plan && /4\.5s alt sınır/.test(r2.hata), "uzun-form davranışı aynı kalmalı");
  });
}
