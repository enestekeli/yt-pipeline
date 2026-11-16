// Claude Code → uzantı düzenleme kanalı: duzenle.json biçim çözücüsü + helper dosya işlemleri.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";
import { duzenlemeyiCoz } from "../yt-extension/lib/disk-duzenleme.js";

const require = createRequire(import.meta.url);
const kanal = require("../ffmpeg-helper/kanal.js");

const JOB = {
  senaryo: "Birinci cümle burada. İkinci cümle burada. Son cümle.",
  gorsel_promptlar: ["p1", "p2", "p3"],
  gorsel_capalar: ["c1", "c2", "c3"],
};

export default async function calistir() {
  grup("disk-düzenleme — duzenle.json çözücü");

  await test("gorsel_ice_aktar: aralık ve ad biçimi çözülür, geçersiz numara ve yol reddedilir", () => {
    const r = duzenlemeyiCoz({ gorsel_ice_aktar: "1-2" }, JOB);
    dogru(r.ok, r.hata);
    esit(r.iceAktar, [{ idx: 0 }, { idx: 1 }]);
    esit(Object.keys(r.degisiklikler).length, 0, "yalnız içe aktarma metin alanına dokunmaz");
    const r2 = duzenlemeyiCoz({ gorsel_ice_aktar: { "3": "kare3.png" } }, JOB);
    esit(r2.iceAktar, [{ idx: 2, ad: "kare3.png" }]);
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: "1-4" }, JOB).ok, "aralık dışı numara");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: "1,1" }, JOB).ok, "çift numara");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: { "1": "../x.jpg" } }, JOB).ok, "klasör dışına çıkan ad");
    dogru(!duzenlemeyiCoz({ gorsel_ice_aktar: { "1": "x.gif" } }, JOB).ok, "görsel olmayan uzantı");
    const r3 = duzenlemeyiCoz({ gorsel_promptlar: ["a", "b", "c", "d"], gorsel_ice_aktar: "4" }, JOB);
    dogru(r3.ok, "aynı dosyadaki yeni prompt listesinin uzunluğu esas alınır");
  });

  await test("ice-aktar: kare numarasıyla dosya bulunur, klasör dışı ve belirsiz ad reddedilir", () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-ice-"));
    const d = path.join(kok, "kanallar", "deneme", "isler", "2026-11-06_is", "ice-aktar");
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "001.jpg"), Buffer.from([1, 2, 3]));
    fs.writeFileSync(path.join(d, "2 - sahne.png"), Buffer.from([4]));
    fs.writeFileSync(path.join(d, "3.jpg"), Buffer.from([5]));
    fs.writeFileSync(path.join(d, "03.png"), Buffer.from([6]));
    const a = kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 1 });
    esit(a.ad, "001.jpg"); esit(a.mime, "image/jpeg"); esit(Buffer.from(a.base64, "base64").length, 3);
    esit(kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 2 }).mime, "image/png");
    let hata = "";
    try { kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 3 }); } catch (e) { hata = e.message; }
    dogru(/birden fazla/.test(hata), "aynı numaralı iki dosya belirsiz sayılmalı: " + hata);
    hata = "";
    try { kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { ad: "../../x.jpg" }); } catch (e) { hata = e.message; }
    dogru(/geçersiz/.test(hata), "klasör dışı ad reddedilmeli");
    hata = "";
    try { kanal.iceAktarOku(kok, "deneme", "2026-11-06_is", { no: 9 }); } catch (e) { hata = e.message; }
    dogru(/dosya yok/.test(hata), "olmayan kare");
    fs.rmSync(kok, { recursive: true, force: true });
  });

  await test("FLOW_URETIM: içe aktarılmış kareler atlanır, prompt değişince kare yeniden üretilecek sayılır", async () => {
    const mediaStep = await import("../yt-extension/steps/media-step.js");
    const artifact = await import("../yt-extension/lib/artifact.js");
    const job = { id: "ice-test", gorsel_promptlar: ["a", "b", "c", "d"], flow_x2: true, flow_index: 0, video_urller: [] };
    for (const i of [0, 1, 3]) {
      artifact.gorselUretildi(job, i, artifact.hash(job.gorsel_promptlar[i]));
      job.video_urller[i] = "ice-aktar:" + (i + 1) + ".jpg";
    }
    dogru(mediaStep.iceAktarilmis(job, 0) && !mediaStep.iceAktarilmis(job, 2));
    const runtime = { state: { kaydet: async () => {} }, opBasla: async () => {}, opBitir: async () => {}, blobIndir: async () => { throw new Error("indirme olmamalı"); } };
    await mediaStep.flowUret(job, runtime);
    esit(job.flow_index, 2, "1-2 atlanmalı, Flow 3. kareden başlamalı");
    job.gorsel_promptlar[3] = "d yeni";
    dogru(!mediaStep.iceAktarilmis(job, 3), "promptu değişen kare artık içe aktarılmış sayılmaz");
  });

  await test("promptlari_hazir: tam prompt+çapa dizisiyle kabul, eksikte reddedilir; adım kapanınca iş prompt onayına geçer", async () => {
    const r = duzenlemeyiCoz({ promptlari_hazir: true, gorsel_promptlar: ["a", "b"], gorsel_capalar: ["x", "y"] }, { gorsel_promptlar: [] });
    dogru(r.ok && r.promptlariHazir, r.hata);
    dogru(!duzenlemeyiCoz({ promptlari_hazir: true, gorsel_promptlar: { "1": "a" } }, JOB).ok, "numaralı düzenleme yetmez");
    dogru(!duzenlemeyiCoz({ promptlari_hazir: true, gorsel_promptlar: ["a", "b"] }, JOB).ok, "çapasız reddedilir");
    const visualStep = await import("../yt-extension/steps/visual-step.js");
    const job = { id: "hazir", durum: "HATA", hata_durum: "GORSEL_PROMPT", hata: "x", gorsel_promptlar: ["a (A) wide shot. x", "b (I) close. y"], gorsel_capalar: ["c1", "c2"] };
    visualStep.hazirPromptlariKapat(job, { flowCarpan: 1 });
    esit(job.durum, "ONAY_BEKLIYOR_PROMPT"); esit(job.hata, null); esit(job.flow_index, 0); esit(job.flow_x2, true);
    esit(job.gorsel_promptlar.length, 2, "promptlar olduğu gibi kalır");
    let hata = "";
    try { visualStep.hazirPromptlariKapat({ gorsel_promptlar: ["a"] }, { flowCarpan: 2 }); } catch (e) { hata = e.message; }
    dogru(/x2/.test(hata), "x2 kanalda reddedilir");
  });

  await test("numaralı prompt düzenlemesi tam listeye çevrilir, çapalar korunur", () => {
    const r = duzenlemeyiCoz({ gorsel_promptlar: { "2": " yeni p2 " }, not: "kadraj hatası" }, JOB);
    dogru(r.ok, r.hata);
    esit(r.degisiklikler.gorsel_promptlar, ["p1", "yeni p2", "p3"]);
    esit(r.degisiklikler.gorsel_capalar, ["c1", "c2", "c3"], "çapa verilmezse mevcut çapalar silinmemeli");
    esit(r.not, "kadraj hatası");
    esit(JOB.gorsel_promptlar, ["p1", "p2", "p3"], "iş nesnesi değiştirilmemeli (saf)");
  });

  await test("prompt başına kopyalanan kendi sıra numarası silinir; başka sayı içerik sayılır", () => {
    esit(duzenlemeyiCoz({ gorsel_promptlar: { "2": "2. yeni p2" } }, JOB).degisiklikler.gorsel_promptlar, ["p1", "yeni p2", "p3"]);
    esit(duzenlemeyiCoz({ gorsel_promptlar: { "2": "3 kings at dusk" } }, JOB).degisiklikler.gorsel_promptlar[1], "3 kings at dusk");
    esit(duzenlemeyiCoz({ gorsel_promptlar: ["1. a", "2) b", "c"] }, JOB).degisiklikler.gorsel_promptlar, ["a", "b", "c"]);
    dogru(/boş/.test(duzenlemeyiCoz({ gorsel_promptlar: { "2": "2." } }, JOB).hata), "yalnız numara boş sayılmalı");
  });

  await test("parça değiştirme tam bir kez geçen metinde çalışır; bulunamaz ya da tekrar ederse reddedilir", () => {
    const r = duzenlemeyiCoz({ degistir: [{ alan: "senaryo", eski: "İkinci cümle", yeni: "Düzeltilmiş cümle" }] }, JOB);
    dogru(r.ok, r.hata);
    esit(r.degisiklikler.senaryo, "Birinci cümle burada. Düzeltilmiş cümle burada. Son cümle.");
    const yok = duzenlemeyiCoz({ degistir: [{ eski: "olmayan", yeni: "x" }] }, JOB);
    dogru(!yok.ok && /bulunamadı/.test(yok.hata), yok.hata);
    const coklu = duzenlemeyiCoz({ degistir: [{ eski: "burada", yeni: "x" }] }, JOB);
    dogru(!coklu.ok && /birden fazla/.test(coklu.hata), coklu.hata);
  });

  await test("ardışık parça değişiklikleri birbirinin üstüne uygulanır", () => {
    const r = duzenlemeyiCoz({ degistir: [
      { eski: "Birinci", yeni: "İlk" },
      { eski: "İlk cümle", yeni: "Açılış cümlesi" },
    ] }, JOB);
    dogru(r.ok, r.hata);
    dogru(r.degisiklikler.senaryo.startsWith("Açılış cümlesi burada."), r.degisiklikler.senaryo);
  });

  await test("fail-closed: tanınmayan alan, aralık dışı numara, boş metin dosyanın tamamını reddeder", () => {
    dogru(!duzenlemeyiCoz({ durum: "TAMAM" }, JOB).ok, "durum gibi sistem alanı yazılamamalı");
    dogru(/geçersiz numara/.test(duzenlemeyiCoz({ gorsel_promptlar: { "4": "x" } }, JOB).hata));
    dogru(/geçersiz numara/.test(duzenlemeyiCoz({ gorsel_promptlar: { "0": "x" } }, JOB).hata));
    dogru(/boş/.test(duzenlemeyiCoz({ gorsel_promptlar: { "1": "  " } }, JOB).hata));
    dogru(!duzenlemeyiCoz({ senaryo: 42 }, JOB).ok);
    dogru(!duzenlemeyiCoz([], JOB).ok);
    dogru(/düzenlenecek bir şey yok/.test(duzenlemeyiCoz({ not: "yalnız not" }, JOB).hata));
  });

  await test("bayat_isaretleme: false kabul edilir ve çözüme taşınır; varsayılan bayat işaretler", () => {
    const r = duzenlemeyiCoz({ gorsel_promptlar: { "2": "yeni p2" }, bayat_isaretleme: false }, JOB);
    dogru(r.ok, r.hata);
    esit(r.bayatIsaretleme, false);
    esit(duzenlemeyiCoz({ gorsel_promptlar: { "2": "yeni p2" } }, JOB).bayatIsaretleme, true);
    dogru(!duzenlemeyiCoz({ bayat_isaretleme: false }, JOB).ok, "tek başına bayat_isaretleme düzenleme değildir");
  });

  await test("tam alan değerleri ve tam dizi kabul edilir", () => {
    const r = duzenlemeyiCoz({ baslik: "Yeni Başlık", gorsel_promptlar: ["a", "b", "c"] }, JOB);
    dogru(r.ok, r.hata);
    esit(r.degisiklikler.baslik, "Yeni Başlık");
    esit(r.degisiklikler.gorsel_promptlar, ["a", "b", "c"]);
  });

  grup("disk-düzenleme — helper dosya işlemleri");

  const kokKur = () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-duz-"));
    fs.mkdirSync(path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bir-is"), { recursive: true });
    fs.mkdirSync(path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bos-is"), { recursive: true });
    return kok;
  };

  await test("yalnız duzenle.json bulunan iş klasörleri listelenir; bozuk JSON hata olarak döner", () => {
    const kok = kokKur();
    const klasor = path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bir-is");
    fs.writeFileSync(path.join(klasor, "duzenle.json"), "﻿" + JSON.stringify({ baslik: "x" }), "utf8");
    let l = kanal.duzenlemeleriListele(kok, "kanal-a");
    esit(l.length, 1);
    esit([l[0].is, l[0].icerik], ["2026-10-03_bir-is", { baslik: "x" }], "BOM'lu dosya da okunmalı");
    fs.writeFileSync(path.join(klasor, "duzenle.json"), "{ bozuk", "utf8");
    l = kanal.duzenlemeleriListele(kok, "kanal-a");
    dogru(/geçerli JSON değil/.test(l[0].hata), l[0].hata);
    esit(kanal.duzenlemeleriListele(kok, "yok-kanal"), []);
  });

  await test("sonuç bildirimi dosyayı damgalı adla saklar; arada değişmiş dosyaya dokunmaz", () => {
    const kok = kokKur();
    const klasor = path.join(kok, "kanallar", "kanal-a", "isler", "2026-10-03_bir-is");
    fs.writeFileSync(path.join(klasor, "duzenle.json"), "{}", "utf8");
    const [d] = kanal.duzenlemeleriListele(kok, "kanal-a");
    esit(kanal.duzenlemeSonucuYaz(kok, "kanal-a", d.is, "uygulandi", "ok", d.mtimeMs - 5000), null,
      "okunduktan sonra yeniden yazılmış dosya arşivlenmemeli");
    const ad = kanal.duzenlemeSonucuYaz(kok, "kanal-a", d.is, "uygulandi", "görsel 2", d.mtimeMs);
    dogru(/^duzenle\.uygulandi-\d{8}-\d{6}\.json$/.test(ad), ad);
    dogru(!fs.existsSync(path.join(klasor, "duzenle.json")), "işlenen dosya yerinde kalmamalı");
    esit(fs.readFileSync(path.join(klasor, ad.replace(/\.json$/, ".sonuc.txt")), "utf8").trim(), "görsel 2");
    esit(kanal.duzenlemeSonucuYaz(kok, "kanal-a", d.is, "uygulandi", "x", null), null, "dosya yoksa null");
    let hata = null;
    try { kanal.duzenlemeSonucuYaz(kok, "kanal-a", "../kacis", "uygulandi", "x", null); } catch (e) { hata = e; }
    dogru(hata, "yol kaçışı reddedilmeli");
  });
}
