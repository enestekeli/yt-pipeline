// Kanal profili diskte: okuma/yazma, prompt dosyaları ve YOL KAÇIŞI koruması.
//
// Yol kaçışı burada gerçek bir tehdit: kanal ve iş adları HTTP üzerinden geliyor ve
// doğrudan dosya yoluna dönüşüyor. "../../.." kabul edilirse helper repo dışına yazar.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";

const require = createRequire(import.meta.url);
const kanal = require("../ffmpeg-helper/kanal.js");

function gecici() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-kanal-"));
  return d;
}

export default async function kanalTestleri() {
  grup("kanal profili — disk");

  test("yazılan ayarlar aynen geri okunur", () => {
    const kok = gecici();
    kanal.yaz(kok, "zwischen-den-leben", { format: { dil: "Almanca", kelimeMin: 3400 } });
    const geri = kanal.oku(kok, "zwischen-den-leben");
    esit(geri.format.dil, "Almanca");
    esit(geri.format.kelimeMin, 3400);
  });

  test("promptlar ayrı .txt dosyasına yazılır, okurken geri birleşir", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { format: { dil: "Almanca" }, promptlar: { konu: "özel konu promptu" } });

    // Dosya gerçekten .txt olarak duruyor mu — elle düzenlenebilirlik bu özelliğin sebebi.
    const yol = path.join(kok, "kanallar", "kanal-a", "promptlar", "konu.txt");
    dogru(fs.existsSync(yol), "konu.txt yazılmalı");
    esit(fs.readFileSync(yol, "utf8"), "özel konu promptu");

    // ayarlar.json içinde TEKRARLANMAMALI, yoksa iki kaynak birbirinden ayrışır.
    const ham = fs.readFileSync(path.join(kok, "kanallar", "kanal-a", "ayarlar.json"), "utf8");
    dogru(!ham.includes("özel konu promptu"), "prompt ayarlar.json'a gömülmemeli");

    // Okurken sözleşme korunuyor: uzantı hâlâ ayarlar.promptlar[anahtar] görüyor.
    esit(kanal.oku(kok, "kanal-a").promptlar.konu, "özel konu promptu");
  });

  test("boş override dosyayı SİLER — varsayılana dönmek budur", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { promptlar: { konu: "özel" } });
    const yol = path.join(kok, "kanallar", "kanal-a", "promptlar", "konu.txt");
    dogru(fs.existsSync(yol), "önce yazılmalı");

    kanal.yaz(kok, "kanal-a", { promptlar: { konu: "   " } });
    dogru(!fs.existsSync(yol), "boş override dosyayı silmeli");
    esit(kanal.oku(kok, "kanal-a").promptlar, undefined);
  });

  test("workflow ayrı dosyadan okunur ve normal ayar kaydıyla korunur", () => {
    const kok = gecici();
    const wYol = path.join(kok, "kanallar", "kanal-a", "workflow.json");
    const workflow = { id: "ozel", adimlar: ["topic", "script", "render"] };

    kanal.yaz(kok, "kanal-a", { format: { dil: "Almanca" }, workflow });

    dogru(fs.existsSync(wYol), "workflow.json yazılmalı");
    esit(kanal.oku(kok, "kanal-a").workflow.id, "ozel");
    const ham = fs.readFileSync(path.join(kok, "kanallar", "kanal-a", "ayarlar.json"), "utf8");
    dogru(!ham.includes("workflow"), "workflow ayarlar.json'a gömülmemeli");

    kanal.yaz(kok, "kanal-a", { format: { dil: "Türkçe" } });

    dogru(fs.existsSync(wYol), "workflow alanı verilmediyse mevcut workflow.json korunmalı");
    esit(kanal.oku(kok, "kanal-a").workflow.adimlar.join(","), "topic,script,render");
    esit(kanal.oku(kok, "kanal-a").format.dil, "Türkçe");
  });

  test("evidence klasörü channel reference source olarak okunur", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { format: { dil: "Türkçe" } });
    const evDizin = path.join(kok, "kanallar", "kanal-a", "evidence");
    fs.mkdirSync(evDizin, { recursive: true });
    fs.writeFileSync(path.join(evDizin, "kaynak.md"), "Doğrulanmış kanal referans metni.", "utf8");

    const geri = kanal.oku(kok, "kanal-a");
    esit(geri.evidenceSources[0].id, "kaynak", "dosya adı source id olmalı");
    esit(geri.evidenceSources[0].provenance, "channel_reference", "provenance gerçek kanal referansı olmalı");
    esit(geri.evidenceSources[0].verified, true, "kanal referansı verified okunmalı");
    esit(geri.evidenceSources[0].evidenceRole, "policy", "düz md/txt policy sayılmalı, bilimsel evidence değil");
    dogru(geri.evidenceSources[0].metadata.path.endsWith("kanallar/kanal-a/evidence/kaynak.md"), "göreli path metadata'ya yazılmalı");

    kanal.yaz(kok, "kanal-a", geri);
    const ham = fs.readFileSync(path.join(kok, "kanallar", "kanal-a", "ayarlar.json"), "utf8");
    dogru(!ham.includes("evidenceSources"), "okuma cache'i ayarlar.json'a gömülmemeli");
  });

  test("policies klasörü generic kanal context'i olarak okunur", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { format: { dil: "Türkçe" } });
    const pDizin = path.join(kok, "kanallar", "kanal-a", "policies");
    fs.mkdirSync(pDizin, { recursive: true });
    fs.writeFileSync(path.join(pDizin, "persona.md"), "Kanal persona metni.", "utf8");
    fs.writeFileSync(path.join(pDizin, "script-style.json"), JSON.stringify({
      title: "Script Style",
      content: "Kanal senaryo stili."
    }), "utf8");

    const geri = kanal.oku(kok, "kanal-a");
    esit(geri.policies.persona.id, "persona", "dosya adı policy id olmalı");
    esit(geri.policies.persona.content, "Kanal persona metni.");
    esit(geri.policies["script-style"].title, "Script Style");
    esit(geri.policies["script-style"].content, "Kanal senaryo stili.");
    dogru(geri.policies.persona.metadata.path.endsWith("kanallar/kanal-a/policies/persona.md"), "göreli path metadata'ya yazılmalı");

    kanal.yaz(kok, "kanal-a", geri);
    const ham = fs.readFileSync(path.join(kok, "kanallar", "kanal-a", "ayarlar.json"), "utf8");
    dogru(!ham.includes("policies"), "policies okuma cache'i ayarlar.json'a gömülmemeli");
  });

  test("karakterler.json profile okunur, ayarlar.json'a yazılmaz; dosya da ezilmez", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { format: { dil: "English" } });
    const kYol = path.join(kok, "kanallar", "kanal-a", "karakterler.json");
    const icerik = { kisiler: { Moses: { kart: "an old man of about eighty with a long white beard" } }, yerler: ["Zin"] };
    fs.writeFileSync(kYol, JSON.stringify(icerik), "utf8");
    const geri = kanal.oku(kok, "kanal-a");
    esit(geri.karakterler, icerik);
    kanal.yaz(kok, "kanal-a", { ...geri, karakterler: { kisiler: {} } });
    dogru(!fs.readFileSync(path.join(kok, "kanallar", "kanal-a", "ayarlar.json"), "utf8").includes("karakterler"), "ayarlar.json'a gömülmemeli");
    esit(JSON.parse(fs.readFileSync(kYol, "utf8")), icerik, "uzantıdan gelen kopya dosyayı ezmemeli");
  });


  test("evidence JSON clinical metadata ile evidence role taşıyabilir", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", {});
    const evDizin = path.join(kok, "kanallar", "kanal-a", "evidence");
    fs.mkdirSync(evDizin, { recursive: true });
    fs.writeFileSync(path.join(evDizin, "study.json"), JSON.stringify({
      id: "study_1",
      title: "Clinical study",
      evidenceRole: "evidence",
      evidenceLevel: "B",
      locator: "PMID:123",
      population: "older adults",
      studyType: "cohort",
      independentGroup: "journal-a",
      excerpt: "Study statement."
    }), "utf8");

    const geri = kanal.oku(kok, "kanal-a");
    esit(geri.evidenceSources[0].id, "study_1");
    esit(geri.evidenceSources[0].evidenceRole, "evidence");
    esit(geri.evidenceSources[0].evidenceLevel, "B");
    esit(geri.evidenceSources[0].locator, "PMID:123");
  });

  test("workflow:null açık silme isteğidir", () => {
    const kok = gecici();
    const wYol = path.join(kok, "kanallar", "kanal-a", "workflow.json");

    kanal.yaz(kok, "kanal-a", { workflow: { id: "ozel", adimlar: ["topic"] } });
    dogru(fs.existsSync(wYol), "önce workflow yazılmalı");

    kanal.yaz(kok, "kanal-a", { workflow: null });

    dogru(!fs.existsSync(wYol), "workflow:null workflow dosyasını silmeli");
    esit(kanal.oku(kok, "kanal-a").workflow, undefined);
  });

  test("bozuk ayarlar.json SESSİZCE boş dönmez, hata verir", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { format: { dil: "Almanca" } });
    fs.writeFileSync(path.join(kok, "kanallar", "kanal-a", "ayarlar.json"), "{ bozuk,", "utf8");
    let patladi = false;
    try { kanal.oku(kok, "kanal-a"); } catch (e) { patladi = true; }
    dogru(patladi, "bozuk JSON hata vermeli — 'ayarlarım silinmiş' görüntüsü yanlış teşhise götürür");
  });

  test("liste yalnızca klasörleri döner, .gitkeep'i atlar", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", {});
    kanal.yaz(kok, "kanal-b", {});
    fs.writeFileSync(path.join(kok, "kanallar", ".gitkeep"), "", "utf8");
    fs.mkdirSync(path.join(kok, "kanallar", "yedek"), { recursive: true });   // ayarlar.json'suz yardımcı klasör
    esit(kanal.liste(kok).join(","), "kanal-a,kanal-b");
  });

  test("iş klasörü adı işe sabitlenir; başlık seçilince değişmez, bitmiş eski işlerde eski formül kalır", async () => {
    const { isKlasorAdi } = await import("../yt-extension/lib/kanal-istemci.js");
    const job = { olusturuldu: "2026-10-02T09:00:00Z", konu: "Neden Böbrekler Tuzu Hatırlar?" };
    const ad = isKlasorAdi(job);
    esit(ad, "2026-10-02_neden-bobrekler-tuzu-hatirlar", "konu belirlenince ad konudan türer");
    job.arsiv_klasor = ad;
    job.baslik = "Tuz ve Böbrek: Gizli Bağlantı";
    esit(isKlasorAdi(job), ad, "sabitlenmiş ad başlıkla değişmemeli");
    esit(isKlasorAdi({ olusturuldu: "2026-10-02T09:00:00Z", konu: "eski konu", baslik: "Eski Başlık" }),
      "2026-10-02_eski-baslik", "sabitlenmemiş eski iş eski formülü (başlık) kullanmalı — mevcut klasörü bölünmesin");
    esit(isKlasorAdi({ olusturuldu: "2026-10-02T09:00:00Z", arsiv_klasor: "../kacis" }), "2026-10-02_is", "bozuk sabit ad yok sayılmalı");
  });

  test("iş arşivi kanalın altına yazılır ve göreli yol döner", () => {
    const kok = gecici();
    const yol = kanal.isYaz(kok, "kanal-a", "2026-09-08_bir-video", "02-senaryo.txt", "metin");
    esit(yol, "kanallar/kanal-a/isler/2026-09-08_bir-video/02-senaryo.txt");
    esit(fs.readFileSync(path.join(kok, "kanallar", "kanal-a", "isler", "2026-09-08_bir-video", "02-senaryo.txt"), "utf8"), "metin");
  });

  test("aktif kanal referans görseli kanal klasöründen okunur", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", {});
    const refDizin = path.join(kok, "kanallar", "kanal-a", "referans");
    fs.mkdirSync(refDizin, { recursive: true });
    fs.writeFileSync(path.join(refDizin, "stil-referansi.png"), Buffer.from([1, 2, 3, 4]));

    const ref = kanal.referansOku(kok, "kanal-a");
    esit(ref.dosya, "stil-referansi.png");
    esit(ref.mime, "image/png");
    esit(ref.base64, Buffer.from([1, 2, 3, 4]).toString("base64"));
    esit(ref.yol, "kanallar/kanal-a/referans/stil-referansi.png");
    esit(ref.size, 4);
  });

  test("referans görsel yoksa null döner", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", {});
    esit(kanal.referansOku(kok, "kanal-a"), null);
  });

  test("referans dosya adı yol kaçışına ve desteklenmeyen türe kapalıdır", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", {});
    for (const kotu of ["../stil-referansi.png", "alt/stil.png", ".gizli.png"]) {
      let patladi = false;
      try { kanal.referansOku(kok, "kanal-a", kotu); } catch (e) { patladi = true; }
      dogru(patladi, "geçersiz referans dosyası kabul edilmemeli: " + kotu);
    }
    const refDizin = path.join(kok, "kanallar", "kanal-a", "referans");
    fs.mkdirSync(refDizin, { recursive: true });
    fs.writeFileSync(path.join(refDizin, "stil.txt"), "x", "utf8");
    let patladi = false;
    try { kanal.referansOku(kok, "kanal-a", "stil.txt"); } catch (e) { patladi = true; }
    dogru(patladi, "var olan ama desteklenmeyen referans türü kabul edilmemeli");
  });

  grup("kanal profili — yol kaçışı");

  // Kara liste değil beyaz liste kullanıldığı için bu vakaların HEPSİ aynı kapıdan dönüyor.
  for (const kotu of ["..", "../gizli", "a/../../b", "/etc/passwd", "C:\\Windows", ".gizli", "", "kanal adı", "KANAL"]) {
    test("kanal adı reddedilir: " + JSON.stringify(kotu), () => {
      const kok = gecici();
      let patladi = false;
      try { kanal.yaz(kok, kotu, {}); } catch (e) { patladi = true; }
      dogru(patladi, "geçersiz kanal adı kabul edilmemeli");
    });
  }

  test("iş dosyası adı yol ayracı içeremez", () => {
    const kok = gecici();
    for (const kotu of ["../kacis.txt", "alt/klasor.txt", "..", ".gizli"]) {
      let patladi = false;
      try { kanal.isYaz(kok, "kanal-a", "is-1", kotu, "x"); } catch (e) { patladi = true; }
      dogru(patladi, "geçersiz dosya adı kabul edilmemeli: " + kotu);
    }
  });

  test("prompt anahtarı dosya adına dönerken süzülür", () => {
    const kok = gecici();
    kanal.yaz(kok, "kanal-a", { promptlar: { "../kacis": "kötü", konu: "iyi" } });
    const pd = path.join(kok, "kanallar", "kanal-a", "promptlar");
    esit(fs.readdirSync(pd).join(","), "konu.txt");
  });

  grup("kanal profili — slug");

  test("Türkçe harfler ASCII'ye iner", () => {
    esit(kanal.slug("Zwischen den Leben"), "zwischen-den-leben");
    esit(kanal.slug("Şifalı Bitkiler"), "sifali-bitkiler");
    esit(kanal.slug("Dr. Ernest Clyde"), "dr-ernest-clyde");
  });

  test("isKlasoruTasi: geçici _is klasörü sabit ada taşınır; hedef varsa yalnız eksik dosyalar gider", () => {
    const kok = gecici();
    const d = path.join(kok, "kanallar", "k1", "isler");
    fs.mkdirSync(path.join(d, "2026-10-15_is"), { recursive: true });
    fs.writeFileSync(path.join(d, "2026-10-15_is", "01a-konu-onerileri.txt"), "fikirler");
    // Hedef yok → klasör olduğu gibi yeniden adlandırılır.
    esit(kanal.isKlasoruTasi(kok, "k1", "2026-10-15_is", "2026-10-15_keci").tasindi, true);
    dogru(!fs.existsSync(path.join(d, "2026-10-15_is")) && fs.existsSync(path.join(d, "2026-10-15_keci", "01a-konu-onerileri.txt")));
    // Hedef var → hedefteki dosya korunur, eksik olan taşınır, kaynak silinir.
    fs.mkdirSync(path.join(d, "2026-10-16_is"));
    fs.writeFileSync(path.join(d, "2026-10-16_is", "01a-konu-onerileri.txt"), "eski");
    fs.writeFileSync(path.join(d, "2026-10-16_is", "meta.json"), "{}");
    fs.mkdirSync(path.join(d, "2026-10-16_lot"));
    fs.writeFileSync(path.join(d, "2026-10-16_lot", "01a-konu-onerileri.txt"), "yeni");
    const r = kanal.isKlasoruTasi(kok, "k1", "2026-10-16_is", "2026-10-16_lot");
    esit(r, { tasindi: true, dosya: 1 });
    esit(fs.readFileSync(path.join(d, "2026-10-16_lot", "01a-konu-onerileri.txt"), "utf8"), "yeni", "hedefteki dosya ezilmemeli");
    dogru(fs.existsSync(path.join(d, "2026-10-16_lot", "meta.json")) && !fs.existsSync(path.join(d, "2026-10-16_is")));
    esit(kanal.isKlasoruTasi(kok, "k1", "yok_is", "2026-10-16_lot").tasindi, false);
    let hata = null; try { kanal.isKlasoruTasi(kok, "k1", "../kacis", "x"); } catch (e) { hata = e.message; }
    dogru(/geçersiz/.test(hata || ""), "klasör dışına çıkılamaz");
  });

  test("boş girdi kullanılabilir bir ada düşer", () => {
    esit(kanal.slug(""), "kanal");
    esit(kanal.slug("!!!"), "kanal");
  });
}
