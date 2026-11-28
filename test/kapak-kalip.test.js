// Kapak kalıpları (K1–K6): başlık cevabından kalıp alanları, geçmiş bloğu, denetim, şablon doldurma.

import fs from "node:fs";
import { test, grup, esit, dogru } from "./yardimci.js";
import { baslikOnerileriAyristir } from "../yt-extension/lib/parsers.js";
import { paketleriKur, onerileriDenetle } from "../yt-extension/steps/package-step.js";
import { doldur } from "../yt-extension/lib/promptlar.js";
import * as kk from "../yt-extension/lib/kapak-kalip.js";

const CEVAP = `###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: Noah Reached Out and Took the Tired Dove Into the Ark
BASLIK_EN:
KAPAK1_KANAL: THREE VERBS
KAPAK1_EN:
KAPAK2_KANAL: FOR ONE TIRED BIRD
KAPAK2_EN:
KAPAK_SAHNE_EN: An old man's two weathered hands reach from a small ark window and take a tired grey dove into cupped palms.
KAPAK_KALIP: 5
KAPAK_ISIK_EN: grey overcast, cold slate water
KAPAK_KELIME: מָנוֹחַ
KAPAK_OKUNUS: manoach
KAPAK_ANLAM: a resting place
KAPAK_KANIT: he put forth his hand, and took her
###ONERI_2###
KAYNAK: PROJE
BASLIK_KANAL: Why Did Noah Send a Raven First?
BASLIK_EN:
KAPAK1_KANAL: ONE VERSE, THEN GONE
KAPAK1_EN:
KAPAK2_KANAL: WHICH BIRD RETURNED NOT?
KAPAK2_EN:
KAPAK_SAHNE_EN: A black raven wheels away from the ark over a still flood.
KAPAK_KALIP: K4
KAPAK_ISIK_EN: cool violet dusk
KAPAK_KELIME: YOK
KAPAK_OKUNUS: YOK
KAPAK_ANLAM: YOK
KAPAK_KANIT: which went forth to and fro
###BITIS###`;

const SABLONLAR = { "1": "K1 {ISIK} {UST}/{ALT} {SAHNE}", "4": "K4 {ISIK} {UST}/{ALT}", "5": "K5 {ISIK} {UST}/{ALT} {KELIME} {OKUNUS} {ANLAM}" };
const FORMAT = { kapakGorselSablonu: "ESKI {UST}/{ALT}", kapakGorselSablonlari: SABLONLAR };
const sec = (oneri) => ({ baslikDe: oneri.baslikDe, kapaklar: oneri.kapaklar, kapakSahne: oneri.kapakSahne, kapakKalip: oneri.kapakKalip, kapakIsik: oneri.kapakIsik, kapakKelime: oneri.kapakKelime, kapakOkunus: oneri.kapakOkunus, kapakAnlam: oneri.kapakAnlam, kapakKanit: oneri.kapakKanit });
const kodlar = (u) => u.map((x) => x.kod);

export default async function calistir() {
  grup("kapak kalıpları (K1–K6)");

  await test("başlık cevabındaki kalıp alanları ayrıştırılır; YOK boş sayılır, 'K4' → 4", () => {
    const o = baslikOnerileriAyristir(CEVAP);
    esit(o.length, 2);
    esit(o[0].kapakKalip, "5");
    esit(o[0].kapakKelime, "מָנוֹחַ");
    esit(o[0].kapakOkunus, "manoach");
    esit(o[0].kapakKanit, "he put forth his hand, and took her");
    esit(o[1].kapakKelime, "");
    const p = paketleriKur(o.map(sec));
    esit(p[0].kapakKalip, 5);
    esit(p[1].kapakKalip, 4);
    esit(p[0].kapakIsik, "grey overcast, cold slate water");
  });

  await test("eski cevap (kalıp satırı yok) bozulmaz, kalıp boş kalır", () => {
    const eski = CEVAP.split("\n").filter((s) => !/^KAPAK_(KALIP|ISIK_EN|KELIME|OKUNUS|ANLAM|KANIT):/.test(s)).join("\n");
    const o = baslikOnerileriAyristir(eski);
    esit(o.length, 2);
    esit(o[0].kapakKalip, "");
    esit(paketleriKur(o.map(sec))[0].kapakKalip, "");
  });

  await test("şablon paketin kalıbıyla dolar; kalıp yoksa eski tek şablon", () => {
    const [a, b] = paketleriKur(baslikOnerileriAyristir(CEVAP).map(sec));
    const ra = kk.kapakPromptuKur(FORMAT, a, doldur);
    esit(ra.sablon, "kalip");
    esit(ra.prompt, "K5 grey overcast, cold slate water THREE VERBS/FOR ONE TIRED BIRD מָנוֹחַ MANOACH a resting place");
    esit(kk.kapakPromptuKur(FORMAT, b, doldur).prompt, "K4 cool violet dusk ONE VERSE, THEN GONE/WHICH BIRD RETURNED NOT?");
    const eski = kk.kapakPromptuKur(FORMAT, { ...a, kapakKalip: "" }, doldur);
    esit(eski.sablon, "eski");
    esit(eski.prompt, "ESKI THREE VERBS/FOR ONE TIRED BIRD");
    // Profilde o kalıbın şablonu yoksa da eski şablon
    esit(kk.kapakPromptuKur(FORMAT, { ...a, kapakKalip: 3 }, doldur).sablon, "eski");
  });

  await test("K5/K6 kelimesiz paket prompt kurmaz (hata), ışık boşsa varsayılan soğuk gün ışığı", () => {
    const r = kk.kapakPromptuKur(FORMAT, { kapakKalip: 5, kapakYazisi: "A", kapakYazisi2: "B", kapakSahne: "x" }, doldur);
    dogru(/kelime/.test(r.hata));
    const r1 = kk.kapakPromptuKur(FORMAT, { kapakKalip: 1, kapakYazisi: "A", kapakYazisi2: "B", kapakSahne: "S" }, doldur);
    dogru(/not golden/.test(r1.prompt));
  });

  await test("geçmiş: en yeniden eskiye, IPTAL ve paketsiz iş atlanır, A paketi esas", () => {
    const j = (id, t, p, durum = "TAMAM") => ({ id, olusturuldu: t, durum, baslik_paketleri: p ? [p] : null });
    const g = kk.kapakGecmisi([
      j("a", 1, { baslik: "Eski", kapakKalip: 2, kapakYazisi: "X", kapakYazisi2: "Y" }),
      j("b", 3, { baslik: "Yeni", kapakKalip: 6, kapakKelime: "כָּנָף", kapakYazisi: "HE CUT", kapakYazisi2: "THE CORNER" }),
      j("c", 4, { baslik: "İptal", kapakKalip: 1 }, "IPTAL"),
      j("d", 5, null),
      j("bu", 6, { baslik: "Bu iş", kapakKalip: 3 }),
    ], 8, "bu");
    esit(g.map((x) => x.kalip), [6, 2]);
    const blok = kk.gecmisBloku(g);
    dogru(blok.includes("[K6] HE CUT / THE CORNER · kelime כָּנָף"));
    dogru(blok.includes("Bir önceki video K6: bu videoda K6 KULLANILMAZ"));
    dogru(blok.includes("כָּנָף"));
    esit(kk.gecmisBloku([]), "");
  });

  await test("denetim: art arda aynı kalıp ve nikudsuz kelime yasak; Yunanca panel yasak", () => {
    const gecmis = [{ baslik: "Önceki", kalip: 5, kelime: "בְּאֵר" }];
    const tam = { kapakKalip: 5, kapakKelime: "מָנוֹחַ", kapakOkunus: "MANOACH", kapakAnlam: "rest", kapakIsik: "grey overcast", kapakKanit: "took her" };
    const u1 = kk.kalipKontrol(tam, gecmis);
    esit(kodlar(u1), ["kalip_tekrar"]);
    esit(u1[0].seviye, "yasak");
    esit(kodlar(kk.kalipKontrol({ ...tam, kapakKelime: "מנוח" }, [])), ["kelime_nikudsuz"]);
    esit(kodlar(kk.kalipKontrol({ ...tam, kapakKelime: "λόγος" }, [])), ["kelime_yunanca"]);
    esit(kodlar(kk.kalipKontrol(tam, [{ baslik: "x", kalip: 2 }, { baslik: "y", kalip: 6, kelime: "מָנוֹחַ" }])), ["kelime_tekrar"]);
  });

  await test("denetim: ışık/kanıt boş, altın saat, sahnede haç → uyarı; K1'de kelime fazla", () => {
    const u = kk.kalipKontrol({ kapakKalip: 1, kapakKelime: "קֶשֶׁת", kapakIsik: "warm golden hour", kapakSahne: "a wooden cross on a hill" }, []);
    esit(kodlar(u), ["kelime_fazla", "isik_altin", "kanit_yok", "sahne_yasak"]);
    dogru(u.every((x) => x.seviye === "uyari"));
    esit(kodlar(kk.kalipKontrol({ kapakKalip: "" }, [])), ["kalip_yok"]);
  });

  await test("öneri denetimi: kalıp kuralları yalnız profilde kalıp şablonları varsa çalışır", () => {
    const o = baslikOnerileriAyristir(CEVAP).map((x) => ({ ...x, kapakKalip: "4" }));
    const gecmis = [{ baslik: "Önceki", kalip: 4 }];
    const acik = onerileriDenetle(o, { bilinmiyor: true, kapaliKodlar: {} }, { kapakGorselSablonlari: SABLONLAR }, undefined, gecmis);
    dogru(acik[1].kontrol.uyarilar.some((u) => u.kod === "kalip_tekrar"));
    const kapali = onerileriDenetle(o, { bilinmiyor: true, kapaliKodlar: {} }, {}, undefined, gecmis);
    dogru(!kapali[1].kontrol.uyarilar.some((u) => u.kod));
  });

  await test("iş klasörü kapak dosyası: başlık, kalıp, panel, kanıt ve tam prompt", () => {
    const [a] = paketleriKur(baslikOnerileriAyristir(CEVAP).map(sec));
    const d = kk.kapakDosyasi(FORMAT, a, "A");
    dogru(d.startsWith("PAKET A — Noah Reached Out"));
    dogru(d.includes("Kalıp: K5"));
    dogru(d.includes("Panel: מָנוֹחַ · manoach · a resting place"));
    dogru(d.includes("Senaryo kanıtı: he put forth his hand"));
    dogru(d.includes("K5 grey overcast"));
  });

  await test("gerçek kanal profilleri: 6 kalıp şablonu var, yer tutucular tam, ES aksan notu var", () => {
    for (const [kanal, es] of [["bible-study", false], ["bajo-el-versiculo", true]]) {
      const yol = `kanallar/${kanal}/ayarlar.json`;
      if (!fs.existsSync(yol)) continue;
      const f = JSON.parse(fs.readFileSync(yol, "utf8")).format;
      const s = f.kapakGorselSablonlari;
      dogru(s && Object.keys(s).sort().join() === "1,2,3,4,5,6", `${kanal}: 6 kalıp yok`);
      for (const k of ["1", "2", "3", "4", "5", "6"]) {
        for (const yt of ["{ISIK}", "{UST}", "{ALT}", "{SAHNE}"]) dogru(s[k].includes(yt), `${kanal} K${k}: ${yt} yok`);
      }
      for (const k of ["5", "6"]) for (const yt of ["{KELIME}", "{OKUNUS}", "{ANLAM}"]) dogru(s[k].includes(yt), `${kanal} K${k}: ${yt} yok`);
      dogru(!s["1"].includes("{KELIME}"));
      esit(/inverted question mark/.test(s["1"]), es);
      dogru(f.kapakFormulu.includes("COVER LAYOUTS"));
      dogru(!f.baslikKurallari.kapakYasaklari.some((y) => /^tırnak/.test(y.ad)), `${kanal}: tırnak yasağı kalmış`);
      const b = fs.readFileSync(`kanallar/${kanal}/promptlar/baslik.txt`, "utf8");
      dogru(/KAPAK_KALIP: \(1–6\)/.test(b) && b.includes("KAPAK_KANIT:"), `${kanal}: baslik.txt çıktı satırları yok`);
    }
  });
}
