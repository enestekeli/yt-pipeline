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
