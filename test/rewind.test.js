// Rewind sistemi testleri — saf fonksiyon, IndexedDB yok.
//
// adimaDon: op kontrolü, runtimeTemizle, politika.hazirla, durum atama.
// REWIND_POLITIKASI: her state'in hazirla etkisi ayrı ayrı test edilir.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import { adimaDon, REWIND_POLITIKASI } from "../yt-extension/lib/rewind.js";

// artifact stub: invalidate çağrılarını takip eder.
function stubArtifact() {
  const cagrilar = [];
  return {
    invalidate(job, fields) { cagrilar.push(fields.slice()); },
    cagrilar,
  };
}

function baseJob(overrides = {}) {
  return {
    id: "test-job",
    durum: "TAMAM",
    deneme: 5,
    buyukDeneme: 2,
    hata: "önceki hata",
    hata_durum: "SESLENDIRME",
    onayIstendi: true,
    oturumBildirildi: true,
    elleOnay: true,
    sonrakiKontrol: 9999,
    ...overrides,
  };
}

export default async function calistir() {
  grup("rewind — adimaDon temel davranış");

  await test("bilinmeyen hedef → hata fırlatır", async () => {
    await patlar(() => adimaDon(baseJob(), "YOK_DIYE_BIR_DURUM", stubArtifact()), /bilinmeyen hedef/);
  });

  await test("job.op varsa → hata fırlatır", async () => {
    const job = baseJob({ op: "tts:xyz" });
    await patlar(() => adimaDon(job, "SESLENDIRME", stubArtifact()), /ücretli işlem/);
  });

  await test("geçerli hedef → durum güncellenir", () => {
    const job = baseJob();
    adimaDon(job, "FFMPEG_MONTAJ", stubArtifact());
    esit(job.durum, "FFMPEG_MONTAJ", "durum atandı");
  });

  await test("runtimeTemizle: retry sayaçları sıfırlanır", () => {
    const job = baseJob();
    adimaDon(job, "FFMPEG_MONTAJ", stubArtifact());
    esit(job.deneme, 0, "deneme sıfır");
    esit(job.buyukDeneme, 0, "buyukDeneme sıfır");
    esit(job.hata, null, "hata null");
    esit(job.onayIstendi, false, "onayIstendi false");
    esit(job.oturumBildirildi, false, "oturumBildirildi false");
    dogru(!("elleOnay" in job), "elleOnay silindi");
    dogru(!("sonrakiKontrol" in job), "sonrakiKontrol silindi");
  });

  await test("maliyet döner: yok/flow/tts", () => {
    esit(adimaDon(baseJob(), "FFMPEG_MONTAJ", stubArtifact()), "yok");
    esit(adimaDon(baseJob(), "FLOW_URETIM",   stubArtifact()), "flow");
    esit(adimaDon(baseJob(), "SESLENDIRME",   stubArtifact()), "tts");
  });

  grup("rewind — REWIND_POLITIKASI tüm state'ler");

  await test("KONU_BULMA: konu_onerileri null, secilen_konu silindi", () => {
    const job = baseJob({ konu_onerileri: ["a", "b"], secilen_konu: "a" });
    adimaDon(job, "KONU_BULMA", stubArtifact());
    esit(job.konu_onerileri, null);
    dogru(!("secilen_konu" in job), "secilen_konu silindi");
  });

  await test("ONAY_BEKLIYOR_KONU: secilen_konu silindi, onerileri korunur", () => {
    const job = baseJob({ konu_onerileri: ["a"], secilen_konu: "a" });
    adimaDon(job, "ONAY_BEKLIYOR_KONU", stubArtifact());
    dogru(!("secilen_konu" in job), "secilen_konu silindi");
    esit(job.konu_onerileri.length, 1, "öneriler korundu");
  });

  await test("SENARYO_YAZILIYOR: artifact.invalidate(['senaryo']) çağrıldı", () => {
    const art = stubArtifact();
    adimaDon(baseJob(), "SENARYO_YAZILIYOR", art);
    esit(art.cagrilar.length, 1, "bir invalidate");
    esit(art.cagrilar[0][0], "senaryo");
  });

  await test("GEMINI_KONTROL: gemini_notu ve gemini_karar null", () => {
    const job = baseJob({ gemini_notu: "iyi", gemini_karar: "onayla" });
    adimaDon(job, "GEMINI_KONTROL", stubArtifact());
    esit(job.gemini_notu, null);
    esit(job.gemini_karar, null);
  });

  await test("BASLIK_VE_PAKET: artifact.invalidate(['baslik']), secilen_basliklar silindi", () => {
    const art = stubArtifact();
    const job = baseJob({ baslik_onerileri: ["x"], secilen_basliklar: ["a"] });
    adimaDon(job, "BASLIK_VE_PAKET", art);
    esit(job.baslik_onerileri, null);
    dogru(!("secilen_basliklar" in job));
    dogru(art.cagrilar.some((c) => c.includes("baslik")), "baslik invalidate");
  });

  await test("GORSEL_PROMPT: generation artar, haric ve revizyonlar sıfırlanır", () => {
    const art = stubArtifact();
    const job = baseJob({
      image_generation: 2,
      gorsel_haric: [1, 2],
      gorsel_revizyonlar: { "1": "revize" },
      montaj_revizyon: 1,
      final_video: "x.mp4",
    });
    adimaDon(job, "GORSEL_PROMPT", art);
    esit(job.image_generation, 3, "generation arttı");
    esit(job.gorsel_haric.length, 0, "haric sıfırlandı");
    esit(Object.keys(job.gorsel_revizyonlar).length, 0, "revizyonlar sıfırlandı");
    esit(job.montaj_revizyon, 2, "montaj_revizyon arttı");
    esit(job.final_video, null, "final_video null");
    dogru(art.cagrilar.some((c) => c.includes("gorselPromptlar")), "gorselPromptlar invalidate");
  });

  await test("FLOW_URETIM: generation artar, promptlar korunur", () => {
    const job = baseJob({
      gorsel_promptlar: ["a", "b"],
      image_generation: 1,
      flow_index: 5,
      montaj_revizyon: 0,
    });
    adimaDon(job, "FLOW_URETIM", stubArtifact());
    esit(job.image_generation, 2, "generation arttı");
    esit(job.flow_index, 0, "flow_index sıfırlandı");
    esit(job.gorsel_promptlar.length, 2, "promptlar korundu");
  });

  await test("SESLENDIRME: ses alanları silindi, montaj_revizyon arttı", () => {
    const job = baseJob({
      ses_task_id: "tid",
      ses_url: "http://example.com/ses.mp3",
      altyazi_srt: "1\n...",
      montaj_revizyon: 3,
      final_video: "v.mp4",
    });
    adimaDon(job, "SESLENDIRME", stubArtifact());
    dogru(!("ses_task_id" in job), "ses_task_id silindi");
    dogru(!("ses_url" in job), "ses_url silindi");
    dogru(!("altyazi_srt" in job), "altyazi_srt silindi");
    esit(job.montaj_revizyon, 4, "montaj_revizyon arttı");
    esit(job.final_video, null);
  });

  await test("FFMPEG_MONTAJ: final_video null, revizyon arttı", () => {
    const job = baseJob({
      final_video: "eski.mp4",
      montaj_revizyon: 2,
      gorsel_degistir_idx: 3,
    });
    adimaDon(job, "FFMPEG_MONTAJ", stubArtifact());
    esit(job.final_video, null);
    esit(job.montaj_revizyon, 3, "revizyon arttı");
    dogru(!("gorsel_degistir_idx" in job), "gorsel_degistir_idx silindi");
  });

  await test("ONAY_BEKLIYOR_VIDEO: elleOnay false, final_video null", () => {
    const job = baseJob({ elleOnay: true, final_video: "v.mp4" });
    // runtimeTemizle zaten elleOnay'ı siliyor; politika ayrıca final_video'yu da null yapar
    adimaDon(job, "ONAY_BEKLIYOR_VIDEO", stubArtifact());
    esit(job.final_video, null);
  });

  grup("rewind — REWIND_POLITIKASI kapsam kontrolü");

  await test("tüm AKIS_DURUMLARI geri-dönülebilir (rewind.js'de tanımlı)", () => {
    // SIRADA, BASLIK_PAKETI, SENARYO_DUZELTILIYOR hariç — bunlar sistem otomatik geçişleri
    const istisnalar = new Set(["SIRADA", "BASLIK_PAKETI", "SENARYO_DUZELTILIYOR"]);
    const AKIS = [
      "KONU_BULMA", "ONAY_BEKLIYOR_KONU", "SENARYO_YAZILIYOR", "GEMINI_KONTROL",
      "GEMINI_ONAY_BEKLIYOR", "BASLIK_VE_PAKET", "ONAY_BEKLIYOR_BASLIK",
      "GORSEL_PROMPT", "ONAY_BEKLIYOR_PROMPT", "FLOW_URETIM", "ONAY_BEKLIYOR_GORSEL",
      "SESLENDIRME", "ONAY_BEKLIYOR_VIDEO", "FFMPEG_MONTAJ"
    ];
    for (const durum of AKIS) {
      if (istisnalar.has(durum)) continue;
      dogru(durum in REWIND_POLITIKASI, `${durum} REWIND_POLITIKASI'nda tanımlı`);
    }
  });
}
