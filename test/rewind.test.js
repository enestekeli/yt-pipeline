// Rewind sistemi testleri — saf fonksiyon, IndexedDB yok.
//
// adimaDon: op kontrolü, runtimeTemizle, politika.hazirla, durum atama.
// REWIND_POLITIKASI: her state'in hazirla etkisi ayrı ayrı test edilir.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import { adimaDon, gorselRuntimeTemizle, REWIND_POLITIKASI, ekSahneEklenebilir, altyaziyaDonulebilir } from "../yt-extension/lib/rewind.js";

// artifact stub: invalidate çağrılarını takip eder.
function stubArtifact() {
  const cagrilar = [];
  const staleCagrilari = [];
  return {
    invalidate(job, fields) { cagrilar.push(fields.slice()); },
    staleEt(job, ad) {
      staleCagrilari.push(ad);
      if (!job.artifacts) job.artifacts = {};
      if (!job.artifacts[ad]) job.artifacts[ad] = {};
      job.artifacts[ad].stale = true;
    },
    cagrilar,
    staleCagrilari,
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

  await test("KONU_BULMA: konu ve downstream runtime temizlenir", () => {
    const art = stubArtifact();
    const job = baseJob({
      konu_onerileri: ["a", "b"],
      secilen_konu: "a",
      ses_task_id: "old-task",
      anlatim: "old",
      secilen_basliklar: ["A", "B", "C"],
      flow_index: 12,
    });
    adimaDon(job, "KONU_BULMA", art);
    esit(job.konu_onerileri, null);
    dogru(!("secilen_konu" in job), "secilen_konu silindi");
    dogru(!("ses_task_id" in job), "eski TTS task'ı silindi");
    dogru(!("anlatim" in job), "eski anlatım cache'i silindi");
    dogru(!("secilen_basliklar" in job), "eski başlık seçimi silindi");
    esit(job.flow_index, 0, "flow cursor sıfırlandı");
    dogru(art.cagrilar.some((c) => c.includes("senaryo")), "senaryo invalidate");
  });

  await test("ONAY_BEKLIYOR_KONU: secilen_konu silindi, onerileri korunur, downstream temizlenir", () => {
    const job = baseJob({ konu_onerileri: ["a"], secilen_konu: "a", ses_task_id: "old-task" });
    adimaDon(job, "ONAY_BEKLIYOR_KONU", stubArtifact());
    dogru(!("secilen_konu" in job), "secilen_konu silindi");
    esit(job.konu_onerileri.length, 1, "öneriler korundu");
    dogru(!("ses_task_id" in job), "eski TTS task'ı silindi");
  });

  await test("SENARYO_YAZILIYOR: artifact.invalidate(['senaryo']) çağrıldı", () => {
    const art = stubArtifact();
    const job = baseJob({
      flow_index: 90,
      flow_bekleyen: { idx: 88, urller: ["u"] },
      flow_x2: true,
      video_urller: ["old"],
      image_generation: 2,
      gorsel_haric: [1],
      gorsel_revizyonlar: { "1": "rev" },
      ses_task_id: "old-task",
      ses_url: "old.mp3",
      altyazi_srt: "old",
      anlatim: "old text",
      secilen_basliklar: ["A-eski", "B-eski", "C-eski"],
      baslik_onerileri: ["eski"],
      baslik_paketleri: [{ baslik: "eski" }],
      montaj_revizyon: 4,
      final_video: "old.mp4",
      artifacts: { images: { "0": { stale: false } } },
    });
    adimaDon(job, "SENARYO_YAZILIYOR", art);
    esit(art.cagrilar.length, 1, "bir invalidate");
    esit(art.cagrilar[0][0], "senaryo");
    esit(job.flow_index, 0, "flow cursor sıfırlandı");
    dogru(!("flow_bekleyen" in job), "bekleyen Flow sonucu silindi");
    dogru(!("flow_x2" in job), "Flow çarpan izi silindi");
    esit(job.video_urller.length, 0, "eski URL listesi aktif akıştan çıkarıldı");
    esit(job.image_generation, 3, "yeni görsel generation açıldı");
    esit(Object.keys(job.artifacts.images).length, 0, "eski image artifact kayıtları aktif generation'dan ayrıldı");
    dogru(!("ses_task_id" in job), "eski TTS task'ı silindi");
    dogru(!("anlatim" in job), "eski anlatım cache'i silindi");
    dogru(!("secilen_basliklar" in job), "eski başlık seçimi silindi");
    esit(job.baslik_onerileri, null, "eski başlık önerileri temizlendi");
    esit(job.baslik_paketleri, null, "eski başlık paketleri temizlendi");
    esit(job.montaj_revizyon, 5, "montaj bir kez invalid oldu");
    esit(job.final_video, null, "eski final video düşürüldü");
  });

  await test("GEMINI_KONTROL: gemini_notu temizlenir ve downstream stale olur", () => {
    const art = stubArtifact();
    const job = baseJob({
      gemini_notu: "iyi",
      gemini_karar: "onayla",
      flow_index: 12,
      secilen_basliklar: ["A-eski", "B-eski", "C-eski"],
    });
    adimaDon(job, "GEMINI_KONTROL", art);
    esit(job.gemini_notu, null);
    esit(job.gemini_karar, null);
    esit(job.flow_index, 0, "görsel cursor sıfırlandı");
    dogru(!("secilen_basliklar" in job), "eski başlık seçimi silindi");
    dogru(art.cagrilar.some((c) => c.includes("gemini")), "gemini invalidate");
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
      flow_x2: true,
      flow_prompt_carpan: 2,
      montaj_revizyon: 0,
    });
    adimaDon(job, "FLOW_URETIM", stubArtifact());
    esit(job.image_generation, 2, "generation arttı");
    esit(job.flow_index, 0, "flow_index sıfırlandı");
    esit(job.gorsel_promptlar.length, 2, "promptlar korundu");
    esit(job.flow_x2, true, "zaten x2 uygulanmış prompt listesi tekrar çoğaltılmamalı");
    esit(job.flow_prompt_carpan, 2, "prompt çarpanı korundu");
  });

  await test("yeni prompt seti: Flow 0'dan ve yeni generation ile başlar", () => {
    const job = baseJob({
      gorsel_promptlar: ["yeni-1", "yeni-2"],
      flow_index: 90,
      flow_bekleyen: { idx: 88, urller: ["old"] },
      video_urller: ["old"],
      image_generation: 7,
      artifacts: { images: { "0": { stale: false } } },
    });
    gorselRuntimeTemizle(job);
    esit(job.flow_index, 0, "Flow başa döndü");
    esit(job.image_generation, 8, "yeni generation açıldı");
    esit(job.gorsel_promptlar.length, 2, "yeni prompt seti korunur");
    esit(job.video_urller.length, 0, "eski URL listesi temizlendi");
    dogru(!("flow_bekleyen" in job), "bekleyen Flow sonucu silindi");
    esit(Object.keys(job.artifacts.images).length, 0, "eski image artifact kayıtları ayrıldı");
  });

  await test("SESLENDIRME: ses alanları silindi, artifact stale ve montaj_revizyon arttı", () => {
    const art = stubArtifact();
    const job = baseJob({
      ses_task_id: "tid",
      ses_url: "http://example.com/ses.mp3",
      altyazi_srt: "1\n...",
      montaj_revizyon: 3,
      final_video: "v.mp4",
      // Süre bütçesi son tarihleri: kalırlarsa yeni bekleme daha ilk yoklamada dolmuş sayılır.
      ses_bekleme_sonu: Date.now() - 1000,
      altyazi_bekleme_sonu: Date.now() - 1000,
      altyazi_kurtarma_sonu: Date.now() - 1000,
      // Eski task'ın altyazı izleri: kalırlarsa yeni task için ilk export isteği atlanır.
      altyazi_istendi: true,
      altyazi_son_istek: Date.now() - 1000,
    });
    adimaDon(job, "SESLENDIRME", art);
    dogru(!("ses_task_id" in job), "ses_task_id silindi");
    dogru(!("ses_url" in job), "ses_url silindi");
    dogru(!("altyazi_srt" in job), "altyazi_srt silindi");
    dogru(!("ses_bekleme_sonu" in job), "ses bekleme son tarihi silindi");
    dogru(!("altyazi_bekleme_sonu" in job), "altyazi bekleme son tarihi silindi");
    dogru(!("altyazi_kurtarma_sonu" in job), "altyazi kurtarma son tarihi silindi");
    dogru(!("altyazi_istendi" in job), "altyazi istendi bayragi silindi — yeni task icin export tekrar tetiklenmeli");
    dogru(!("altyazi_son_istek" in job), "altyazi son istek zamani silindi");
    esit(job.montaj_revizyon, 4, "montaj_revizyon arttı");
    esit(job.final_video, null);
    dogru(art.staleCagrilari.includes("ses"), "ses artifact'ının kendisi stale");
    dogru(art.cagrilar.some((c) => c.includes("ses")), "ses downstream invalidate");
    esit(job.artifacts.ses.stale, true, "ses.stale true");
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
    esit(job.render_izni, true, "yeniden render açık izinle başlar");
    dogru(!("gorsel_degistir_idx" in job), "gorsel_degistir_idx silindi");
  });

  await test("ONAY_BEKLIYOR_VIDEO: elleOnay false, final_video null, render izni temiz", () => {
    const job = baseJob({ elleOnay: true, final_video: "v.mp4", render_izni: true });
    // runtimeTemizle zaten elleOnay'ı siliyor; politika ayrıca final_video'yu da null yapar
    adimaDon(job, "ONAY_BEKLIYOR_VIDEO", stubArtifact());
    esit(job.final_video, null);
    dogru(!("render_izni" in job), "render_izni silindi");
  });

  grup("rewind — REWIND_POLITIKASI kapsam kontrolü");

  await test("tüm AKIS_DURUMLARI geri-dönülebilir (rewind.js'de tanımlı)", () => {
    // SIRADA, SENARYO_DUZELTILIYOR, ACIKLAMA_YAZILIYOR hariç — bunlar sistem otomatik geçişleri.
    // ACIKLAMA_YAZILIYOR'a dönmek için dashboard'daki artifact yenileme yolu kullanılır.
    const istisnalar = new Set(["SIRADA", "SENARYO_DUZELTILIYOR", "ACIKLAMA_YAZILIYOR"]);
    const AKIS = [
      "KONU_BULMA", "ONAY_BEKLIYOR_KONU", "SENARYO_YAZILIYOR", "GEMINI_KONTROL",
      "GEMINI_ONAY_BEKLIYOR", "BASLIK_VE_PAKET", "ONAY_BEKLIYOR_BASLIK",
      "GORSEL_PROMPT", "ONAY_BEKLIYOR_PROMPT", "FLOW_URETIM", "ONAY_BEKLIYOR_GORSEL",
      "SESLENDIRME", "ACIKLAMA_YAZILIYOR", "ONAY_BEKLIYOR_VIDEO", "FFMPEG_MONTAJ"
    ];
    for (const durum of AKIS) {
      if (istisnalar.has(durum)) continue;
      dogru(durum in REWIND_POLITIKASI, `${durum} REWIND_POLITIKASI'nda tanımlı`);
    }
  });

  grup("Rewind — operatör düğmesi kapıları");

  await test("10 sahne ekle: yalnız görseller üretildikten sonra; onay kapıları atlanamaz", () => {
    const p = ["a", "b"];
    dogru(!ekSahneEklenebilir({ durum: "ONAY_BEKLIYOR_BASLIK", senaryo: "x" }), "başlık seçimi beklenirken kapalı");
    dogru(!ekSahneEklenebilir({ durum: "ONAY_BEKLIYOR_PROMPT", gorsel_promptlar: p }), "prompt onayı atlanmamalı");
    dogru(ekSahneEklenebilir({ durum: "ONAY_BEKLIYOR_GORSEL", gorsel_promptlar: p }));
    dogru(ekSahneEklenebilir({ durum: "TAMAM", gorsel_promptlar: p }));
    dogru(ekSahneEklenebilir({ durum: "HATA", hata_durum: "SESLENDIRME", gorsel_promptlar: p }));
    dogru(!ekSahneEklenebilir({ durum: "HATA", hata_durum: "BASLIK_VE_PAKET", gorsel_promptlar: p }), "erken hatada kapalı");
    dogru(!ekSahneEklenebilir({ durum: "HATA", hata_durum: "FLOW_URETIM", flow_belirsiz: true, gorsel_promptlar: p }),
      "belirsiz Flow hatasında kapalı — bekleyen prompt koruması atlanmamalı");
  });

  await test("altyazı + render: ses/altyazı hazır ve iş ses sonrasındaysa açık", () => {
    dogru(!altyaziyaDonulebilir({ durum: "ONAY_BEKLIYOR_BASLIK" }), "altyazısız iş montaja atlamamalı");
    dogru(!altyaziyaDonulebilir({ durum: "SENARYO_YAZILIYOR", altyazi_srt: "1\n..." }), "eski turdan kalan altyazı yetmez");
    dogru(altyaziyaDonulebilir({ durum: "TAMAM", altyazi_srt: "1\n..." }));
    dogru(altyaziyaDonulebilir({ durum: "HATA", hata_durum: "FFMPEG_MONTAJ", altyazi_srt: "1\n..." }));
    dogru(!altyaziyaDonulebilir({ durum: "HATA", hata_durum: "KONU_BULMA", altyazi_srt: "1\n..." }));
  });
}
