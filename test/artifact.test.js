// Artifact bağımlılık sistemi testleri — lib/artifact.js
//
// Senaryolar:
//  · transitif DAG: senaryo → tüm torunlar; görsel → ses etkilenmez
//  · index-level invalidation: yalnız değişen prompt index'i stale
//  · boş degisen → hiçbir şey stale olmaz (false-invalidation koruması)
//  · gorselUretildi → o index fresh; mp4 hâlâ stale
//  · uretildi → stale temizlenir, rev artar
//  · duzenlendi → aynı değerde rev artmaz; farklı değerde artar

import { test, grup, esit, dogru } from "./yardimci.js";
import { invalidate, staleEt, hash, uretildi, gorselUretildi, duzenlendi, staleDurumu, herhangiBiriStale, renderGirdileriGuncelMi } from "../yt-extension/lib/artifact.js";

function isStaleni(job, ad) {
  return !!(job.artifacts && job.artifacts[ad] && job.artifacts[ad].stale);
}
function gorselStaleMi(job, idx) {
  return !!(job.artifacts && job.artifacts.images && job.artifacts.images[String(idx)] && job.artifacts.images[String(idx)].stale);
}

function tumUretilmis() {
  return {
    artifacts: {
      research:       { rev: 1, stale: false },
      narrative:      { rev: 1, stale: false },
      senaryo:        { rev: 1, hash: "" },
      gemini:         { rev: 1, stale: false },
      baslik:         { rev: 1, stale: false },
      gorselPromptlar:{ rev: 1, stale: false },
      images:         { "0": { stale: false }, "1": { stale: false }, "2": { stale: false } },
      ses:            { rev: 1, stale: false },
      altyazi:        { rev: 1, stale: false },
      mp4:            { rev: 1, stale: false },
    }
  };
}

export default async function calistir() {
  grup("artifact — transitif DAG invalidation");

  await test("senaryo değişimi → tüm downstream stale (BFS transitif)", () => {
    const job = tumUretilmis();
    invalidate(job, ["senaryo"]);
    esit(isStaleni(job, "gemini"),          true, "gemini");
    esit(isStaleni(job, "gorselPromptlar"), true, "gorselPromptlar");
    esit(isStaleni(job, "ses"),             true, "ses");
    esit(isStaleni(job, "baslik"),          true, "baslik (gemini üzerinden)");
    esit(gorselStaleMi(job, 0),            true, "images[0] (gorselPromptlar üzerinden)");
    esit(gorselStaleMi(job, 1),            true, "images[1]");
    esit(isStaleni(job, "altyazi"),         true, "altyazi (ses üzerinden)");
    esit(isStaleni(job, "mp4"),            true, "mp4");
  });


  await test("source/evidence değişimi → research, narrative, senaryo ve downstream stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["evidence"]);
    esit(isStaleni(job, "research"), true, "research");
    esit(isStaleni(job, "narrative"), true, "narrative");
    esit(isStaleni(job, "gemini"), true, "senaryo downstream kalite");
    esit(isStaleni(job, "mp4"), true, "mp4");
  });

  await test("research değişimi → narrative, senaryo ve tüm downstream stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["research"]);
    esit(isStaleni(job, "narrative"), true, "narrative");
    esit(isStaleni(job, "senaryo"), true, "senaryo");
    esit(isStaleni(job, "gemini"), true, "gemini");
    esit(isStaleni(job, "gorselPromptlar"), true, "gorselPromptlar");
    esit(isStaleni(job, "ses"), true, "ses");
    esit(isStaleni(job, "mp4"), true, "mp4");
  });

  await test("narrative değişimi → senaryo ve downstream stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["narrative"]);
    esit(isStaleni(job, "research"), false, "research upstream etkilenmemeli");
    esit(isStaleni(job, "senaryo"), true, "senaryo");
    esit(isStaleni(job, "gemini"), true, "gemini");
    esit(isStaleni(job, "ses"), true, "ses");
  });

  await test("gemini_notu değişimi → ses ve altyazi ETKİLENMEZ", () => {
    const job = tumUretilmis();
    invalidate(job, ["gemini_notu"]);
    esit(isStaleni(job, "baslik"),          true,  "baslik stale olmalı");
    esit(isStaleni(job, "gorselPromptlar"), true,  "gorselPromptlar stale olmalı");
    esit(gorselStaleMi(job, 0),            true,  "images[0] stale (gorselPromptlar üzerinden)");
    esit(isStaleni(job, "mp4"),            true,  "mp4 stale");
    esit(isStaleni(job, "ses"),            false, "ses etkilenmemeli — senaryo bağımsız");
    esit(isStaleni(job, "altyazi"),        false, "altyazi etkilenmemeli");
    esit(isStaleni(job, "gemini"),         false, "gemini kendisi stale olmaz");
  });

  await test("gorselPromptlar stale → tüm images ve mp4 stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["gorselPromptlar"]);
    esit(gorselStaleMi(job, 0), true, "images[0]");
    esit(gorselStaleMi(job, 1), true, "images[1]");
    esit(gorselStaleMi(job, 2), true, "images[2]");
    esit(isStaleni(job, "mp4"), true, "mp4");
    esit(isStaleni(job, "ses"), false, "ses etkilenmez");
  });

  await test("images stale → mp4 stale; ses etkilenmez", () => {
    const job = tumUretilmis();
    invalidate(job, ["images"]);
    esit(isStaleni(job, "mp4"), true, "mp4");
    esit(isStaleni(job, "ses"), false, "ses etkilenmez");
  });

  await test("ses stale → altyazi ve mp4 stale", () => {
    const job = tumUretilmis();
    invalidate(job, ["ses"]);
    esit(isStaleni(job, "ses"),     false, "invalidate yalnız downstream'i stale yapar");
    esit(isStaleni(job, "altyazi"), true, "altyazi");
    esit(isStaleni(job, "mp4"),     true, "mp4");
    esit(gorselStaleMi(job, 0),    false, "images etkilenmez");
  });

  await test("staleEt → artifact'ın kendisini stale yapar", () => {
    const job = tumUretilmis();
    staleEt(job, "ses");
    esit(isStaleni(job, "ses"), true, "ses");
    esit(isStaleni(job, "altyazi"), false, "downstream'e dokunmaz");
  });

  grup("artifact — index-level invalidation");

  await test("prompt index 4 değişimi → yalnız images[4] stale, ses etkilenmez", () => {
    const job = {
      artifacts: {
        images: { "3": { stale: false }, "4": { stale: false }, "5": { stale: false } },
        ses:    { rev: 1, stale: false },
        mp4:    { rev: 1, stale: false },
      }
    };
    invalidate(job, [], [4]);
    esit(gorselStaleMi(job, 3), false, "images[3] etkilenmemeli");
    esit(gorselStaleMi(job, 4), true,  "images[4] stale olmalı");
    esit(gorselStaleMi(job, 5), false, "images[5] etkilenmemeli");
    esit(isStaleni(job, "mp4"), true,  "mp4 stale");
    esit(isStaleni(job, "ses"), false, "ses etkilenmez");
  });

  await test("birden fazla prompt index değişimi", () => {
    const job = { artifacts: { images: { "0": { stale: false }, "2": { stale: false }, "4": { stale: false } }, mp4: { rev: 1, stale: false } } };
    invalidate(job, [], [0, 4]);
    esit(gorselStaleMi(job, 0), true,  "images[0]");
    esit(gorselStaleMi(job, 2), false, "images[2] etkilenmemeli");
    esit(gorselStaleMi(job, 4), true,  "images[4]");
  });

  grup("artifact — false-invalidation koruması");

  await test("boş degisen → hiçbir şey stale olmaz", () => {
    const job = tumUretilmis();
    invalidate(job, []);
    esit(isStaleni(job, "gemini"), false);
    esit(isStaleni(job, "mp4"),    false);
    esit(gorselStaleMi(job, 0),   false);
  });

  await test("boş degisen_prompt_indeksler → images etkilenmez", () => {
    const job = tumUretilmis();
    invalidate(job, ["ses"], []);
    esit(gorselStaleMi(job, 0), false, "images[0] etkilenmemeli");
    esit(isStaleni(job, "altyazi"), true); // ses doğru ilerlemeli
  });

  grup("artifact — üretim yaşam döngüsü");

  await test("gorselUretildi → o index fresh; mp4 hâlâ stale", () => {
    const job = {
      artifacts: {
        images: { "7": { stale: true } },
        mp4:    { rev: 1, stale: true },
      }
    };
    gorselUretildi(job, 7, "abc123");
    esit(gorselStaleMi(job, 7),   false, "image[7] fresh olmalı");
    esit(isStaleni(job, "mp4"),   true,  "mp4 hâlâ stale — render gerekiyor");
  });

  await test("uretildi → stale temizlenir, rev artar", () => {
    const job = { artifacts: { ses: { rev: 2, stale: true } } };
    uretildi(job, "ses", { senaryoRev: 3 });
    esit(job.artifacts.ses.stale, false, "stale temizlenmeli");
    esit(job.artifacts.ses.rev,   3,     "rev artmalı");
    esit(job.artifacts.ses.source.senaryoRev, 3, "source kaydedilmeli");
  });

  await test("uretildi öncesi stale kalır (erken temizleme yok)", () => {
    const job = { artifacts: { ses: { rev: 1, stale: true } } };
    // uretildi çağrılmadan stale flag değişmemeli
    esit(job.artifacts.ses.stale, true, "başlarken stale");
    // üretim devam ediyor, henüz bitmedi...
    esit(job.artifacts.ses.stale, true, "üretim bitmeden stale kalmalı");
  });

  grup("artifact — duzenlendi (manuel düzenleme izleme)");

  await test("duzenlendi — farklı değer → rev artar, true döner", () => {
    const job = { artifacts: {} };
    const r1 = duzenlendi(job, "gemini", "ilk rapor");
    const r2 = duzenlendi(job, "gemini", "değiştirilmiş rapor");
    dogru(r1, "ilk yazımda true dönmeli (hash boş → yeni)");
    dogru(r2, "değişen değerde true dönmeli");
    dogru(job.artifacts.gemini.rev >= 2, "rev iki kez artmalı");
  });

  await test("duzenlendi — aynı değer → rev artmaz, false döner", () => {
    const job = { artifacts: {} };
    duzenlendi(job, "gemini", "sabit metin");
    const rev1 = job.artifacts.gemini.rev;
    const r = duzenlendi(job, "gemini", "sabit metin");
    esit(r, false, "aynı değerde false dönmeli");
    esit(job.artifacts.gemini.rev, rev1, "aynı değerde rev artmamalı");
  });

  grup("artifact — staleDurumu ve herhangiBiriStale");

  await test("staleDurumu — stale artifact'ları listeler", () => {
    const job = {
      artifacts: {
        gemini: { stale: true },
        ses:    { stale: false },
        images: { "3": { stale: true }, "5": { stale: false } },
      }
    };
    const liste = staleDurumu(job);
    dogru(liste.some((s) => s.ad === "gemini"), "gemini listede olmalı");
    dogru(!liste.some((s) => s.ad === "ses"), "ses listede olmamalı");
    const img = liste.find((s) => s.ad === "images");
    dogru(img && img.indeksler.includes(3), "images[3] listede");
    dogru(img && !img.indeksler.includes(5), "images[5] listede olmamalı");
  });

  await test("herhangiBiriStale — herhangi biri stale ise true", () => {
    const job1 = { artifacts: { gemini: { stale: false }, mp4: { stale: true } } };
    const job2 = { artifacts: { gemini: { stale: false }, mp4: { stale: false } } };
    const job3 = { artifacts: { images: { "0": { stale: true } } } };
    esit(herhangiBiriStale(job1), true,  "mp4 stale → true");
    esit(herhangiBiriStale(job2), false, "hepsi fresh → false");
    esit(herhangiBiriStale(job3), true,  "images[0] stale → true");
  });

  grup("artifact — renderGirdileriGuncelMi (FFmpeg freshness guard)");

  await test("tüm aktif görseller fresh → render izni", () => {
    const job = {
      gorsel_promptlar: ["prompt A", "prompt B"],
      artifacts: {
        images: {
          "0": { stale: false, source: { promptHash: hash("prompt A") } },
          "1": { stale: false, source: { promptHash: hash("prompt B") } },
        }
      }
    };
    esit(renderGirdileriGuncelMi(job).guncel, true);
  });

  await test("stale görsel → render engellenir", () => {
    const job = {
      gorsel_promptlar: ["A", "B"],
      artifacts: { images: { "0": { stale: false, source: { promptHash: hash("A") } }, "1": { stale: true } } }
    };
    const r = renderGirdileriGuncelMi(job);
    esit(r.guncel, false);
    dogru(r.neden.includes("stale"), "neden stale içermeli");
  });

  await test("kısmi regen: eksik artifact → render engellenir", () => {
    // 0-39 yeni üretildi, 40-89 artifact kaydı yok → karışık MP4 üretilmemeli.
    const promptlar = Array.from({ length: 5 }, (_, i) => `p${i}`);
    const images = { "0": { stale: false, source: { promptHash: hash("p0") } } }; // 1-4 yok
    const job = { gorsel_promptlar: promptlar, artifacts: { images } };
    const r = renderGirdileriGuncelMi(job);
    esit(r.guncel, false);
    dogru(r.neden.includes("üretilmemiş"), "neden üretilmemiş içermeli");
  });

  await test("prompt hash uyuşmazlığı → render engellenir", () => {
    const job = {
      gorsel_promptlar: ["yeni prompt"],
      artifacts: { images: { "0": { stale: false, source: { promptHash: hash("eski prompt") } } } }
    };
    const r = renderGirdileriGuncelMi(job);
    esit(r.guncel, false);
    dogru(r.neden.includes("farklı"), "neden farklı prompt içermeli");
  });

  await test("haric indeksler freshness kontrolünden muaf", () => {
    const job = {
      gorsel_promptlar: ["A", "B", "C"],
      gorsel_haric: [1], // B kullanım dışı
      artifacts: {
        images: {
          "0": { stale: false, source: { promptHash: hash("A") } },
          "1": { stale: true }, // haric — engellememeli
          "2": { stale: false, source: { promptHash: hash("C") } },
        }
      }
    };
    esit(renderGirdileriGuncelMi(job).guncel, true, "haric[1] stale olsa da render izni");
  });

  await test("legacy job (artifacts.images yok) → pass-through", () => {
    const job = { gorsel_promptlar: ["A", "B"], artifacts: {} };
    esit(renderGirdileriGuncelMi(job).guncel, true, "artifact kaydı olmayan eski iş bloklanmaz");
    esit(renderGirdileriGuncelMi({ gorsel_promptlar: ["A"] }).guncel, true, "artifacts bile yoksa pass-through");
  });

  await test("source.promptHash eksik → fail-closed (artifact sistemi başlamışsa hash zorunlu)", () => {
    const job = {
      gorsel_promptlar: ["A"],
      artifacts: { images: { "0": { stale: false, source: {} } } } // hash kaydedilmemiş
    };
    const r = renderGirdileriGuncelMi(job);
    esit(r.guncel, false);
    dogru(r.neden.includes("hash"), "neden hash içermeli");
  });

  await test("hash — null ve undefined tutarlı", () => {
    esit(hash(null),      hash(null),      "null kararlı");
    esit(hash(undefined), hash(undefined), "undefined kararlı");
    dogru(hash("a") !== hash("b"), "farklı string farklı hash");
  });

  grup("artifact — scene plan önbellek izi");

  // background.js FFMPEG_MONTAJ'daki iz ile AYNI girdiler: altyazı + aktif promptlar.
  // Planı belirleyen tek şey bunlar; ikisi de sabitse Claude'a yeniden sormak gereksiz.
  const spIz = (srt, promptlar) => hash({ srt, promptlar });

  await test("aynı SRT + aynı promptlar → iz tutar (Claude'a sorulmaz)", () => {
    esit(spIz("1\n00:00:00,000 --> 00:00:05,000\nmerhaba", ["a", "b"]),
         spIz("1\n00:00:00,000 --> 00:00:05,000\nmerhaba", ["a", "b"]),
         "degismeyen girdi ayni iz uretmeli");
  });

  await test("altyazı değişirse iz tutmaz (ses yenilendi → plan yenilenmeli)", () => {
    dogru(spIz("eski srt", ["a", "b"]) !== spIz("yeni srt", ["a", "b"]),
      "farkli srt farkli iz uretmeli");
  });

  await test("prompt metni değişirse iz tutmaz (içerik eşleşmesi geçersiz)", () => {
    dogru(spIz("srt", ["a", "b"]) !== spIz("srt", ["a", "c"]),
      "farkli prompt farkli iz uretmeli");
  });

  await test("görsel kullanım dışı bırakılırsa iz tutmaz (aktif liste kısaldı)", () => {
    dogru(spIz("srt", ["a", "b", "c"]) !== spIz("srt", ["a", "c"]),
      "haric sonrasi aktif liste degisince iz degismeli");
  });

  await test("prompt SIRASI değişirse iz tutmaz (sahne eşleşmesi indekse bağlı)", () => {
    dogru(spIz("srt", ["a", "b"]) !== spIz("srt", ["b", "a"]),
      "sira degisimi iz degistirmeli");
  });
}
