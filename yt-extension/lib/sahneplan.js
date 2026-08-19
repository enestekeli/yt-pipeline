// Sahne planı üretimi — SAĞLAYICIDAN BAĞIMSIZ.
//
// Bu mantık claude.js içinde yaşıyordu, ama aslında Claude'a özgü hiçbir yanı yok:
// her şey (görsel listesi, cue listesi, taslak) isteğin içinde açıkça gönderiliyor,
// sohbet bağlamı gerekmiyor. Faz 1'de aynı adımı Gemini'ye de verebilmek için buraya
// taşındı; sağlayıcı yalnızca `gonderFn` olarak geliyor.
//
// gonderFn(istek, sonuncuOturum) → { metin, oturum }
//   Claude sohbeti sürdürebilsin diye oturum taşınır; Gemini null döndürür, sorun olmaz.

import * as parsers from "./parsers.js";

// Prompt kimliği: bu şablon Prompt Merkezi'nde DEĞİL, burada hardcoded. Telemetri
// "hangi prompt sürümü" diyebilsin diye kural metninin kendisi imza olarak dışa açılır —
// kurallar değişince imza da değişir, kimse elle sürüm numarası bakımı yapmaz.
export const PROMPT_IMZASI = [
  "exclusive-cueEnd", "draft-even-split", "min-4.5s", "max-SCENE_MAX_KAT",
  "contiguous", "every-image-one-cue", "retry-with-full-task",
].join("|");

export async function scenePlanUret(srtMetni, aktifPromptlar, gonderFn) {
  try {
    const gorselSayisi = aktifPromptlar.length;
    const cueler = parsers.srtCuelerAyistir(srtMetni);
    if (!cueler.length) {
      return { plan: null, onarildi: false, hata: "altyazıdan hiç cue çıkarılamadı (SRT boş ya da bozuk)" };
    }
    if (cueler.length < gorselSayisi) {
      return { plan: null, onarildi: false, hata: `altyazıda ${cueler.length} cue var ama ${gorselSayisi} görsel — her görsele en az bir cue düşmüyor` };
    }
    const toplamSn = cueler[cueler.length - 1].end;
    const idealSure = toplamSn / gorselSayisi;
    if (idealSure < 4.5) {
      return { plan: null, onarildi: false, hata: `ortalama sahne ${idealSure.toFixed(1)}s (${Math.round(toplamSn)}s ses / ${gorselSayisi} görsel) — 4.5s alt sınırın altında, görsel sayısı fazla` };
    }

    const maxKlip = (idealSure * parsers.SCENE_MAX_KAT).toFixed(1);
    const gorselListesi = aktifPromptlar.map((p, i) => `${i}: ${String(p).slice(0, 80)}`).join("\n");
    const cueListesi = cueler.map((c, i) => `${i}: ${c.start.toFixed(0)}s "${c.metin.slice(0, 30)}"`).join("\n");

    // Eşit dağılım TASLAĞI. Boş sayfa vermek, 85 kalemlik dağıtım aritmetiğini sıfırdan
    // kurdurmak demekti ve dağılıyordu: gerçek vakada 285 cue'nun tamamı ilk 16 görsele
    // yığılıp sınır dışına taştı ("image 16: [284,302] out of bounds").
    // Taslakla iş "sıfırdan kur" değil "sınırları içeriğe göre KAYDIR" oluyor — model
    // hiçbir şey değiştirmese bile çıktı geçerli kalır.
    const taslak = Array.from({ length: gorselSayisi }, (_, i) => [
      Math.round((i * cueler.length) / gorselSayisi),
      Math.round(((i + 1) * cueler.length) / gorselSayisi)
    ]);
    const ortCue = (cueler.length / gorselSayisi).toFixed(1);

    const anaIstek =
`Assign ${gorselSayisi} images to subtitle cue ranges for a video.

IMAGES (index: visual description):
${gorselListesi}

CUES (index: start→end seconds "narration"):
${cueListesi}

There are ${cueler.length} cues and ${gorselSayisi} images — about ${ortCue} cues per image.

START FROM THIS DRAFT (even split). Your job is to SHIFT the boundaries so each image
covers the narration it depicts. Keep every boundary within a few cues of the draft:
${JSON.stringify(taslak)}

Rules:
- Output a JSON array of [cueStart,cueEnd] pairs, one per image (EXCLUSIVE end: cueEnd = first cue of next image)
- Adjacent images share the boundary: image[i].cueEnd === image[i+1].cueStart
- Image 0 must use cueStart=0; image ${gorselSayisi - 1} must use cueEnd=${cueler.length}
- Cue indexes are 0..${cueler.length - 1}; no cueEnd may exceed ${cueler.length}
- Every image must get at least one cue — the array has exactly ${gorselSayisi} pairs
- Match each image's visual content to the narration that describes it
- Target: each image on screen at least 4.5s and at most ${maxKlip}s (average is ${idealSure.toFixed(1)}s)
- Prioritise content matching over hitting the duration target exactly

Output ONLY the JSON array, no explanation:
[[0,5],[5,12],...]`;

    let sonucArr = null;
    let onarildi = false;
    let oturum = null;
    let oncekiHam = null;
    let oncekiHata = null;

    for (let deneme = 0; deneme < 2 && !sonucArr; deneme++) {
      try {
        // Düzeltme turunda GÖREVİN TAMAMI yeniden gönderilir. Claude'da oturum taşındığı
        // için ilk istek sohbette duruyor, ama Gemini'de sohbet zinciri YOK: yalnızca
        // "bunu düzelt" demek, modelin kaç görsel/kaç cue olduğunu, sınır ve süre
        // kurallarını görmeden düzeltme yazması demekti.
        const istek = (deneme === 0 || !oncekiHata)
          ? anaIstek
          : `${anaIstek}

---
YOUR PREVIOUS OUTPUT WAS INVALID.
Error: ${oncekiHata}
Previous output: ${oncekiHam}

Apply the rules above and output ONLY the corrected JSON array:`;

        const r = await gonderFn(istek, oturum);
        oturum = (r && r.oturum) || null; // Claude aynı sohbette devam eder; Gemini'de null

        const m = String((r && r.metin) || "").match(/\[\s*\[[\s\S]*?\]\s*\]/);
        if (!m) {
          oncekiHam = String((r && r.metin) || "").slice(0, 300);
          oncekiHata = "cevapta JSON dizisi bulunamadı";
          continue;
        }
        let arr;
        try { arr = JSON.parse(m[0]); } catch (pe) {
          oncekiHam = m[0].slice(0, 300);
          oncekiHata = "JSON ayrıştırılamadı";
          continue;
        }
        // Süre ihlalleri onarılır: içerik eşleştirmesi korunur, yalnızca sahne sınırları
        // en yakın uygun cue'ya kaydırılır. Yapısal bozuklukta düzeltme turu atılır.
        const sonuc = parsers.scenePlanDuzelt(arr, cueler, gorselSayisi);
        if (sonuc.plan) {
          sonucArr = sonuc.plan;
          onarildi = sonuc.onarildi;
        } else {
          oncekiHam = m[0].slice(0, 500);
          oncekiHata = sonuc.hata;
        }
      } catch (e) {
        oncekiHata = "istek hatası: " + (e?.message || String(e));
        console.warn("[scenePlan] deneme", deneme + 1, "hatası:", oncekiHata);
      }
    }

    if (!sonucArr) {
      const hata = `2 denemede geçerli plan alınamadı — son hata: ${oncekiHata || "bilinmiyor"}`;
      console.warn("[scenePlan]", hata, "| ham:", oncekiHam);
      return { plan: null, onarildi: false, hata };
    }

    if (onarildi) console.log("[scenePlan] süre ihlalleri onarıldı — sahne sınırları en yakın uygun cue'ya kaydırıldı");
    return {
      plan: {
        scenePlanVersion: 1,
        plan: sonucArr.map((p, i) => ({ imageIndex: i, cueStart: p[0], cueEnd: p[1] }))
      },
      onarildi,
      hata: null
    };
  } catch (e) {
    // Buraya düşmek beklenmedik bir çökme demek; sebebi yutulmasın, çağıran loglayabilsin.
    return { plan: null, onarildi: false, hata: "beklenmedik hata: " + (e?.message || String(e)) };
  }
}
