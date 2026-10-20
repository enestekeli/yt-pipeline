// CapCut draft zamanlama denetimi (ffmpeg-helper/capcut/zamanlama.js): sahte draft üzerinde.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";

const require = createRequire(import.meta.url);
const z = require("../ffmpeg-helper/capcut/zamanlama.js");

// 4 kare; çapalar 0, 2, 9, 12. sn'de söyleniyor. Draft 4,5 sn alt sınırıyla 0 / 4.5 / 9 / 13.5'te
// kesmiş: 2. kare 2,5 sn geç, 4. kare 1,5 sn geç giriyor.
const SRT = [
  "1\n00:00:00,000 --> 00:00:02,000\nthe city wakes up",
  "2\n00:00:02,000 --> 00:00:09,000\ntwo men pull the family out of town",
  "3\n00:00:09,000 --> 00:00:12,000\nshe turns her head",
  "4\n00:00:12,000 --> 00:00:18,000\nand becomes a pillar of salt",
].join("\n\n") + "\n";
const CAPALAR = "1. The city wakes up\n2. Two men pull the family\n3. She turns her head\n4. And becomes a pillar\n";

function draftKur(kok) {
  const segs = [[0, 4.5], [4.5, 4.5], [9, 4.5], [13.5, 4.5]];
  const d = {
    materials: { videos: segs.map((_, i) => ({ id: "m" + i, path: `C:/ytp/x/img_${String(i).padStart(4, "0")}.jpg` })) },
    tracks: [{ type: "video", segments: segs.map(([b, s], i) => ({ material_id: "m" + i,
      target_timerange: { start: b * 1e6, duration: s * 1e6 }, source_timerange: { start: 0, duration: s * 1e6 },
      common_keyframes: [{ keyframe_list: [{ time_offset: s * 1e6 }] }] })) }, { type: "text", segments: [] }],
    duration: 18e6,
  };
  fs.mkdirSync(path.join(kok, "Timelines", "T1"), { recursive: true });
  for (const p of ["draft_content.json", "template-2.tmp", "Timelines/T1/draft_content.json"]) fs.writeFileSync(path.join(kok, p), JSON.stringify(d));
}

export default async function calistir() {
  grup("CapCut draft zamanlaması");

  await test("çapa zamanı SRT kelimelerinden bulunur; sıralı arama", () => {
    const t = z.capaZamanlari(SRT, ["The city wakes", "Two men pull", "She turns her", "And becomes a"]);
    esit(t.map((x) => +x.toFixed(2)), [0, 2, 9, 12]);
    esit(z.capaZamanlari(SRT, ["olmayan cümle burada"]), [null]);
  });

  await test("rapor kaymayı ölçer; uygula tüm draft kopyalarını yazar, ilk hali .eski'de kalır", () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-draft-"));
    const draftDir = path.join(kok, "draft"); const isKlasoru = path.join(kok, "is");
    fs.mkdirSync(draftDir); fs.mkdirSync(isKlasoru);
    draftKur(draftDir);
    fs.writeFileSync(path.join(isKlasoru, "05-altyazi.srt"), SRT);
    fs.writeFileSync(path.join(isKlasoru, "04-gorsel-capalar.txt"), CAPALAR);

    const rapor = z.denetle({ draftDir, isKlasoru, esik: 1.0 });
    esit(rapor.kare, 4);
    esit(rapor.degisiklikler.map((x) => [x.kare, x.eski, x.yeni]), [[2, 4.5, 2], [4, 13.5, 12]]);
    dogru(!fs.existsSync(path.join(draftDir, "draft_content.json.eski")), "yalnız rapor dosyaya dokunmamalı");

    const yazildi = z.denetle({ draftDir, isKlasoru, esik: 1.0, yaz: true });
    esit(yazildi.yazilan_dosya, 3, "üst seviye + template + Timelines kopyası");
    for (const p of ["draft_content.json", "template-2.tmp", "Timelines/T1/draft_content.json"]) {
      const d = JSON.parse(fs.readFileSync(path.join(draftDir, p), "utf8"));
      const s = d.tracks[0].segments.map((x) => [x.target_timerange.start / 1e6, x.target_timerange.duration / 1e6]);
      esit(s, [[0, 2], [2, 7], [9, 3], [12, 6]], p);
      esit(d.tracks[0].segments[0].common_keyframes[0].keyframe_list[0].time_offset, 2e6, "anahtar kare süreyle ölçeklenmeli");
      dogru(fs.existsSync(path.join(draftDir, p + ".eski")), p + " yedeği");
    }
    esit(z.denetle({ draftDir, isKlasoru, esik: 1.0 }).degisecek_sinir, 0, "ikinci geçişte düzeltilecek yok");
    const ilk = JSON.parse(fs.readFileSync(path.join(draftDir, "draft_content.json.eski"), "utf8"));
    esit(ilk.tracks[0].segments[1].target_timerange.start, 4.5e6, "yedek İLK hali korumalı");
  });

  await test("rapor düzeltilemeyen sınırı sebebiyle ve çıkışta kalan kareleri söyler", () => {
    // 2026-10-21 ES alma: "esigi_asan 1, degisecek_sinir 0" + "düzeltme gerekmez" çelişkisi.
    // Kare 1'in çapası 0,59'da (ilk kare 0'da sabit); kare 3'ün çapası 4,9'da ama kare 2 4,5'te
    // başlıyor ve en az 1 sn kalmalı → 5,5'e kadar çekilebilir. 5. kare draft'ta yok (çıkış).
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-draft-"));
    const draftDir = path.join(kok, "draft"); const isKlasoru = path.join(kok, "is");
    fs.mkdirSync(draftDir); fs.mkdirSync(isKlasoru);
    draftKur(draftDir);
    const srt = [
      "1\n00:00:00,590 --> 00:00:04,500\nthe city wakes up",
      "2\n00:00:04,500 --> 00:00:04,900\ntwo men pull",
      "3\n00:00:04,900 --> 00:00:13,500\nshe turns her head",
      "4\n00:00:13,500 --> 00:00:18,000\nand becomes a pillar of salt",
    ].join("\n\n") + "\n";
    fs.writeFileSync(path.join(isKlasoru, "05-altyazi.srt"), srt);
    fs.writeFileSync(path.join(isKlasoru, "04-gorsel-capalar.txt"), CAPALAR + "5. Lot looks back\n");
    const r = z.denetle({ draftDir, isKlasoru, esik: 0 });
    esit(r.duzeltilemeyen.map((x) => x.kare), [1, 3], JSON.stringify(r.duzeltilemeyen));
    dogru(/ilk kare/.test(r.duzeltilemeyen[0].sebep) && /en az 1 sn/.test(r.duzeltilemeyen[1].sebep), JSON.stringify(r.duzeltilemeyen));
    esit(r.duzeltilemeyen[1].yeni_kayma_sn, 0.6);
    esit(r.cikista_kalan_kareler, [5]);
  });

  await test("eşik altı kayma değişmez, her kare en az en kısa süre kalır", () => {
    const satirlar = [
      { baslangic: 0, sure: 4.5, capa: 0, kayma: 0 },
      { baslangic: 4.5, sure: 4.5, capa: 4.0, kayma: 0.5 },
      { baslangic: 9, sure: 4.5, capa: 4.2, kayma: 4.8 },
    ];
    const { sinirlar } = z.hedefSinirlar(satirlar, { esik: 2.5, minSure: 1.0 });
    esit(sinirlar[1], 4.5, "eşik altı kayma değişmemeli");
    esit(sinirlar[2], 5.5, "önceki kare en az 1 sn kalmalı");
  });
}
