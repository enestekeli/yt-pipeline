// CapCut draft üreticisi testleri.
//
// Üretici gerçek dosya yazıyor ama CapCut'ın klasörüne DEĞİL: testler geçici bir köke yazıp
// çıktıyı okuyor. Böylece testler operatörün proje listesini kirletmiyor.
//
// Sınanan şey "JSON şu alanı içeriyor mu" değil, üreticinin bozulduğunda SESSİZ kalan
// özellikleri: kimlik tekilliği (CapCut kopya id'de segmentleri birleştiriyor), referans
// bütünlüğü (kırık ref = boş timeline), geçişin son segmentte olmaması, zaman çizelgesinin
// boşluksuz olması, çok-çizelge yapısının yazılması (eksikse proje AÇILMIYOR — canlı yaşandı).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import { eklenti } from "./eklenti.js";

const require = createRequire(import.meta.url);
const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const taslak = require(path.join(KOK, "ffmpeg-helper", "capcut", "taslak.js"));
const exportIzle = require(path.join(KOK, "ffmpeg-helper", "capcut", "export-izle.js"));
const kimlik = require(path.join(KOK, "ffmpeg-helper", "capcut", "kimlik.js"));
const altyaziModulu = require(path.join(KOK, "ffmpeg-helper", "capcut", "altyazi.js"));
const cikisModulu = require(path.join(KOK, "ffmpeg-helper", "capcut", "cikis.js"));

const gecici = () => fs.mkdtempSync(path.join(os.tmpdir(), "ytp-capcut-"));

function ornekMedya(dizin) {
  const gorsel = path.join(dizin, "g.jpg");
  const ses = path.join(dizin, "s.mp3");
  fs.writeFileSync(gorsel, Buffer.from([0xff, 0xd8, 0xff]));
  fs.writeFileSync(ses, Buffer.from([0x49, 0x44, 0x33]));
  return { gorsel, ses };
}

function ornekPlan(dizin, { sahne = 3, altyazi = 2, sure = 4 } = {}) {
  const { gorsel, ses } = ornekMedya(dizin);
  return {
    canvas: { genislik: 1920, yukseklik: 1080, fps: 30 },
    sahneler: Array.from({ length: sahne }, (_, i) => ({
      gorsel, sure, gecis: { tur: "mix", sure: 0.7 },
      zoom: i % 2 === 0 ? { bas: 1.0, son: 1.2 } : null,
    })),
    ses: { yol: ses, sure: sahne * sure },
    altyazilar: Array.from({ length: altyazi }, (_, i) => ({ bas: i * 2, son: i * 2 + 2, metin: "satir " + i })),
  };
}

const draftOku = (r) => JSON.parse(fs.readFileSync(path.join(r.klasor, "draft_content.json"), "utf8"));

export default async function calistir() {
  // Extension adaptörü ESM; chrome API'lerine yalnızca ÇAĞRI anında dokunuyor, bu yüzden
  // saf fonksiyonları (medyaIzi, capcutIsAnahtari) doğrudan içe aktarılabiliyor.
  const adapter = await import(pathToFileURL(path.join(KOK, "yt-extension", "adapters", "capcut.js")).href);

  grup("capcut — çıkış bölümü (bitiş ekranı)");

  await test("cikisPlani: son paragraf biliniyorsa oradan başlar, kısa kalırsa kuyruk; bilinmiyorsa son saniyeler", () => {
    const a = cikisModulu.cikisPlani({ sesSn: 100, sure: 20, sonParagrafBas: 88 });
    esit(a, { bas: 88, son: 108, sure: 20, kuyruk: 8, kaynak: "son_paragraf" });
    const b = cikisModulu.cikisPlani({ sesSn: 100, sure: 20, sonParagrafBas: 70 });
    esit(b, { bas: 80, son: 100, sure: 20, kuyruk: 0, kaynak: "son_paragraf" }, "paragraf 20 sn'den uzunsa çıkış yine son 20 sn");
    const c = cikisModulu.cikisPlani({ sesSn: 100, sure: 20, sonParagrafBas: null });
    esit(c, { bas: 80, son: 100, sure: 20, kuyruk: 0, kaynak: "son_saniyeler" });
    esit(cikisModulu.cikisPlani({ sesSn: 12, sure: 20 }), null, "çok kısa video: çıkış yok");
  });

  await test("sahneleriKes: kesim noktasındaki sahne kısalır (zoom oranlanır), sonrakiler düşer; altyazı çıkışta susar", () => {
    const sahneler = [{ sure: 10, zoom: { bas: 1, son: 1.4 } }, { sure: 10, zoom: { bas: 1, son: 1.2 } }, { sure: 10, zoom: null }];
    const k = cikisModulu.sahneleriKes(sahneler, 15);
    esit(k.sahneler.length, 2);
    esit(k.sahneler[1].sure, 5);
    esit(k.sahneler[1].zoom, { bas: 1, son: 1.1 }, "zoom bitişi kalan süreye oranlanmalı");
    esit(k.kaynakIndeks, 1, "çıkış görseli kesim noktasındaki kareden");
    const tam = cikisModulu.sahneleriKes(sahneler, 20);
    esit(tam.sahneler.length, 2); esit(tam.sahneler[1].sure, 10); esit(tam.kaynakIndeks, 1);
    esit(cikisModulu.altyazilariKes([{ bas: 0, son: 5, metin: "a" }, { bas: 13, son: 17, metin: "b" }, { bas: 16, son: 19, metin: "c" }], 15),
      [{ bas: 0, son: 5, metin: "a" }, { bas: 13, son: 15, metin: "b" }]);
  });

  await test("projeUret: çıkış klibi sona eklenir (zoomsuz), son sahnenin geçişi çıkışa akar, çıkış sesi ikinci ses izinde", () => {
    const d = gecici();
    const plan = ornekPlan(d, { sahne: 2, altyazi: 1, sure: 4 });
    const { gorsel, ses } = ornekMedya(d);
    plan.cikis = { gorsel, bas: 8, sure: 20, gecis: 1, ses: { yol: ses, bas: 7.5, sure: 20.5 } };
    const r = taslak.projeUret({ ad: "cikis", plan, capcutKok: d });
    esit(r.sahne, 3, "2 sahne + çıkış klibi");
    esit(Math.round(r.toplamSn), 28, "8 sn sahne + 20 sn çıkış");
    const draft = draftOku(r);
    const video = draft.tracks.find((t) => t.type === "video");
    const sonSeg = video.segments[video.segments.length - 1];
    esit(sonSeg.target_timerange.start, 8_000_000);
    esit(sonSeg.target_timerange.duration, 20_000_000);
    esit(sonSeg.common_keyframes.length, 0, "çıkış klibinde zoom yok");
    const oncekiSeg = video.segments[video.segments.length - 2];
    const gecisler = (oncekiSeg.extra_material_refs || []).map((id) => (draft.materials.transitions || []).find((m) => m.id === id)).filter(Boolean);
    esit(gecisler.length, 1, "son gerçek sahneden çıkışa geçiş olmalı");
    esit(gecisler[0].duration, 1_000_000, "geçiş 1 sn");
    const sesIzleri = draft.tracks.filter((t) => t.type === "audio");
    esit(sesIzleri.length, 2, "anlatım + çıkış sesi ayrı izlerde");
    esit(sesIzleri[1].segments[0].target_timerange.start, 7_500_000);
    esit(draft.duration, 28_000_000);
  });

  await test("planKur: uzun formda çıkış ayarı kanal süresiyle gider, son paragraf kelime zamanlarından bulunur; Shorts'ta yok", async () => {
    const rp = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "render-plan.js")).href);
    const kz = [["First", 0], ["words", 0.4], ["here.", 0.8], ["Thank", 30], ["you", 30.3], ["for", 30.5], ["watching", 30.8], ["today.", 31.2]].map(([t, s]) => ({ text: t, start: s, end: s + 0.3 }));
    const job = { id: "c1", channelId: "bible-study", gorsel_promptlar: ["a", "b"], altyazi_srt: "1\n00:00:00,000 --> 00:00:01,000\nFirst words here.\n\n2\n00:00:30,000 --> 00:00:32,000\nThank you for watching today.\n",
      senaryo: "First words here.\n\nThank you for watching today.", kelime_zamanlari: kz, channelSnapshot: { format: {} } };
    const plan = rp.planKur(job, { format: { cikisSure: 20 } });
    esit(plan.ayar.cikis, { sure: 20, sonParagrafBas: 30, kanal: "bible-study" });
    esit(rp.sonParagrafBaslangici({ senaryo: "Tek paragraf.", altyazi_srt: "" }), null, "zaman verisi yoksa null");
    dogru(!rp.planKur({ ...job, tur: "shorts" }, { format: { cikisSure: 20 } }).ayar.cikis, "Shorts'ta çıkış yok");
    dogru(!rp.planKur(job, { format: { cikisSure: 0 } }).ayar.cikis, "0 = kapalı");
  });

  grup("capcut — medya kimliği (adapter)");

  const ornekJob = {
    id: "job_1", montaj_revizyon: 0, image_generation: 0,
    gorsel_promptlar: ["a", "b", "c"], gorsel_haric: [],
    ses_task_id: "t1",
    artifacts: {
      images: { "0": { source: { promptHash: "h0" } }, "1": { source: { promptHash: "h1" } } },
      ses: { rev: 2 },
    },
  };
  const iz = (yama) => adapter.medyaIzi({ ...ornekJob, ...yama });

  await test("aynı medya → aynı kimlik (kararlı)", () => {
    esit(iz({}), iz({}), "kimlik her çağrıda aynı olmalı; yoksa her hazırlıkta tam yükleme");
  });

  await test("medyayı DEĞİŞTİREN her şey kimliği değiştirir", () => {
    const t = iz({});
    dogru(t !== iz({ image_generation: 1 }), "generation (tüm kareler yeniden üretildi)");
    dogru(t !== iz({ gorsel_promptlar: ["a", "b", "Z"] }), "prompt metni");
    dogru(t !== iz({ gorsel_haric: [1] }), "kare kullanım dışı bırakıldı");
    dogru(t !== iz({ ses_task_id: "t2" }), "yeni seslendirme task'ı");
    dogru(t !== iz({ artifacts: { ...ornekJob.artifacts, ses: { rev: 3 } } }), "ses revizyonu");
    dogru(t !== iz({
      artifacts: { ...ornekJob.artifacts, images: { "0": { source: { promptHash: "X" } }, "1": { source: { promptHash: "h1" } } } },
    }), "tek karenin kaynak hash'i (operatör o kareyi değiştirdi)");
  });

  await test("medyayı DEĞİŞTİRMEYEN şeyler kimliği değiştirmez", () => {
    // Render ayarları ve montaj revizyonu draft'ı etkiler, medyayı değil. Kimliğe girerlerse
    // her ayar denemesinde 80 görsel yeniden yüklenirdi.
    const t = iz({});
    esit(iz({ montaj_revizyon: 5 }), t, "montaj revizyonu medyayı bayatlatmaz");
    esit(iz({ altyazi_stili: { preset: "neon" } }), t, "altyazı stili medyayı bayatlatmaz");
    esit(iz({ durum: "FFMPEG_MONTAJ" }), t, "durum medyayı bayatlatmaz");
  });

  await test("iş anahtarı montaj revizyonunu TAŞIR", () => {
    // ↺ ile yeniden kurulan montaj ayrı bir iş olmalı: aynı anahtar kullanılsa önceki turun
    // projesi ve export'u yeni iş sanılırdı (helper tazeliği proje üretim damgasına bakıyor).
    dogru(adapter.capcutIsAnahtari(ornekJob) !== adapter.capcutIsAnahtari({ ...ornekJob, montaj_revizyon: 1 }));
    esit(adapter.capcutIsAnahtari(ornekJob), adapter.capcutIsAnahtari({ ...ornekJob }), "aynı iş aynı anahtar");
  });

  grup("capcut — Türkçe proje adı");

  await test("çeviri cevabı tek satıra indirilir: önek, tırnak ve açıklama atılır", async () => {
    const parsers = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "parsers.js")).href);
    esit(parsers.tekSatirBaslik('"Böbrekler Tuzu Neden Hatırlar?"'), "Böbrekler Tuzu Neden Hatırlar?");
    esit(parsers.tekSatirBaslik("İşte çeviri:\n\nTürkçe: «Umut Bir Duygu Değil»\nAçıklama: ..."), "Umut Bir Duygu Değil");
    esit(parsers.tekSatirBaslik(""), "");
    dogru(parsers.baslikCeviriIstegi("Why Your Kidneys").includes("Why Your Kidneys"), "istek başlığı taşımalı");
  });

  await test("proje adı Türkçe başlıktan; bir kez çevrilir, başlık değişince yeniden, hata akışı durdurmaz", async () => {
    const e = await eklenti();
    await e.sifirla({ ayarlar: { ffmpeg: { port: 8765 } } });
    const render = await import(pathToFileURL(path.join(KOK, "yt-extension", "steps", "render-step.js")).href);
    let cagri = 0, dil = "İspanyolca", patlat = false;
    const runtime = { saglayiciCoz: async () => ({
      context: { format: { dil } },
      adapter: { basligiTurkceyeCevir: async (b) => { cagri++; if (patlat) throw new Error("oturum düştü"); return "TR: " + b; } },
    }) };
    const job = { id: "j-ad", baslik: "La Esperanza No Es Un Sentimiento" };
    esit(await render.projeAdiBasligi(job, runtime), "TR: La Esperanza No Es Un Sentimiento");
    esit(await render.projeAdiBasligi(job, runtime), "TR: La Esperanza No Es Un Sentimiento");
    esit(cagri, 1, "aynı başlık ikinci kez çevrilmemeli");
    job.baslik = "Misericordia No Es Lástima";
    esit(await render.projeAdiBasligi(job, runtime), "TR: Misericordia No Es Lástima");
    esit(cagri, 2, "başlık değişince yeniden çevrilmeli");
    patlat = true;
    const j2 = { id: "j-hata", baslik: "Why Kidneys Remember Salt" };
    esit(await render.projeAdiBasligi(j2, runtime), "Why Kidneys Remember Salt", "çeviri patlarsa özgün başlık");
    esit(j2.baslik_tr, undefined, "başarısız çeviri işe yazılmamalı");
    patlat = false; dil = "Türkçe";
    const j3 = { id: "j-tr", baslik: "Tuz ve Böbrek" };
    const once = cagri;
    esit(await render.projeAdiBasligi(j3, runtime), "Tuz ve Böbrek");
    esit(cagri, once, "kanal zaten Türkçeyse sağlayıcıya gidilmemeli");
    esit(await render.projeAdiBasligi({ id: "j-bos", baslik: "" }, runtime), "", "başlıksız işte çeviri yok");
  });

  await test("projeKur proje adını verilen Türkçe başlıktan kurar", async () => {
    const e = await eklenti();
    await e.sifirla({ ayarlar: { ffmpeg: { port: 8765 } } });
    const gorseldb = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "gorseldb.js")).href);
    const job = { id: "job_capcut_tr", baslik: "English Title", montaj_revizyon: 0, image_generation: 0, gorsel_promptlar: ["a"], gorsel_haric: [], ses_task_id: "t1", artifacts: {} };
    await gorseldb.ekle(job.id, 0, 0, new Blob([new Uint8Array([1])], { type: "image/jpeg" }));
    await gorseldb.sesEkle(job.id, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));
    let gidenBaslik = null;
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/health$/, { ok: true, ffmpeg: true });
    e.ag.yolla(/\/capcut\/hazirla$/, (_u, s) => {
      gidenBaslik = JSON.parse(s.body).baslik;
      return { ok: true, isId: "c".repeat(32), projeAdi: "x", gorseller: [true], ses: true, devam: true, projeHazir: true };
    });
    const capcut = await import(pathToFileURL(path.join(KOK, "yt-extension", "adapters", "capcut.js")).href);
    await capcut.projeKur(job, { ayar: {}, gorselSayisi: 1, srt: "1\n00:00:00,000 --> 00:00:03,000\nbir\n" }, "Türkçe Başlık");
    esit(gidenBaslik, "Türkçe Başlık");
    await capcut.projeKur(job, { ayar: {}, gorselSayisi: 1, srt: "1\n00:00:00,000 --> 00:00:03,000\nbir\n" });
    esit(gidenBaslik, "English Title", "Türkçe verilmezse işin başlığı");
  });

  grup("capcut — adaptör: hazır projeye dokunmama");

  // Gerçek adaptör, sahte yardımcı üzerinden koşturuluyor (chrome/fetch/IndexedDB stub'ları
  // test/eklenti.js'ten). Sınanan şey CapCut yolunun en pahalı hatası: hazır bir draft'ı
  // yeniden yazmak.
  await test("proje hazır ve girdiler aynıysa /olustur TEKRAR çağrılmaz", async () => {
    const e = await eklenti();
    await e.sifirla({ ayarlar: { ffmpeg: { port: 8765 } } });

    const gorseldb = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "gorseldb.js")).href);
    const job = {
      id: "job_capcut_1", montaj_revizyon: 0, image_generation: 0,
      gorsel_promptlar: ["a", "b"], gorsel_haric: [], ses_task_id: "t1", artifacts: {},
    };
    for (let i = 0; i < 2; i++) await gorseldb.ekle(job.id, 0, i, new Blob([new Uint8Array([i])], { type: "image/jpeg" }));
    await gorseldb.sesEkle(job.id, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));

    const IS_ID = "a".repeat(32);
    let projeHazir = false;         // ilk hazırlıkta proje yok, /olustur sonrası var
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/health$/, { ok: true, ffmpeg: true });
    e.ag.yolla(/\/capcut\/hazirla$/, () => ({
      ok: true, isId: IS_ID, projeAdi: "ytp_" + IS_ID,
      gorseller: [true, true], ses: true, devam: true, projeHazir,
    }));
    e.ag.yolla(/\/olustur$/, () => {
      projeHazir = true;
      return { ok: true, proje: "ytp_" + IS_ID, klasor: "C:/x", sahne: 2, altyazi: 1, sure: 8 };
    });

    const capcut = await import(pathToFileURL(path.join(KOK, "yt-extension", "adapters", "capcut.js")).href);
    const plan = { ayar: { genislik: 1920, yukseklik: 1080, fps: 30 }, gorselSayisi: 2, srt: "1\n00:00:00,000 --> 00:00:03,000\nbir\n" };

    const ilk = await capcut.projeKur(job, plan);
    esit(ilk.yenidenKuruldu, true, "ilk çağrıda proje kurulmalı");
    esit(e.ag.sayi(/\/olustur$/), 1);

    // Worker ölüp adım tekrarlandı: proje hazır, girdiler aynı.
    const ikinci = await capcut.projeKur(job, plan);
    esit(ikinci.yenidenKuruldu, false, "hazır projeye DOKUNULMAMALI");
    esit(ikinci.projeHazir, true);

    // İki dal AYNI ŞEKLİ döndürmeli: biri zengin biri eksik olsaydı çağıran yalnızca
    // resume senaryosunda undefined görürdü — en zor fark edilen yol.
    esit(Object.keys(ilk).sort(), Object.keys(ikinci).sort(), "kurulum ve devam aynı sözleşmeyi döndürmeli");
    esit(Object.keys(ilk).sort(), [
      "cikis", "isId", "proje", "projeHazir", "scenePlanRedSebebi", "timingGirdi", "timingKaynak", "timingRev", "yenidenKuruldu"
    ]);
    esit(e.ag.sayi(/\/olustur$/), 1, "draft yeniden yazılırsa operatör düzenlemeleri silinir ve "
      + "proje damgası tazelenip gerçek export bayat sayılır");
    esit(ikinci.proje, "ytp_" + IS_ID, "proje adı hazırlık cevabından gelmeli");
  });

  await test("girdiler değiştiyse proje YENİDEN kurulur", async () => {
    const e = await eklenti();
    await e.sifirla({ ayarlar: { ffmpeg: { port: 8765 } } });
    const gorseldb = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "gorseldb.js")).href);
    const job = {
      id: "job_capcut_2", montaj_revizyon: 0, image_generation: 0,
      gorsel_promptlar: ["a"], gorsel_haric: [], ses_task_id: "t1", artifacts: {},
    };
    await gorseldb.ekle(job.id, 0, 0, new Blob([new Uint8Array([1])], { type: "image/jpeg" }));
    await gorseldb.sesEkle(job.id, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));

    const IS_ID = "b".repeat(32);
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/health$/, { ok: true, ffmpeg: true });
    // devam:false → helper girdilerin değiştiğini söylüyor
    e.ag.yolla(/\/capcut\/hazirla$/, { ok: true, isId: IS_ID, projeAdi: "ytp_" + IS_ID, gorseller: [true], ses: true, devam: false, projeHazir: false });
    e.ag.yolla(/\/olustur$/, { ok: true, proje: "ytp_" + IS_ID, klasor: "C:/x", sahne: 1, altyazi: 0, sure: 4 });

    const capcut = await import(pathToFileURL(path.join(KOK, "yt-extension", "adapters", "capcut.js")).href);
    const r = await capcut.projeKur(job, { ayar: { genislik: 1920, yukseklik: 1080, fps: 30 }, gorselSayisi: 1, srt: "" });
    esit(r.yenidenKuruldu, true);
    esit(e.ag.sayi(/\/olustur$/), 1);
  });

  await test("proje hazır olsa da EKSİK medya yine yüklenir", async () => {
    // Draft mutlak yolla bağlı: diskteki dosya kaybolduysa geri konmalı. Dosyayı yerine
    // koymak draft'ı bozmuyor (yollar değişmiyor), eksik bırakmak CapCut'ta kırık medya demek.
    const e = await eklenti();
    await e.sifirla({ ayarlar: { ffmpeg: { port: 8765 } } });
    const gorseldb = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "gorseldb.js")).href);
    const job = {
      id: "job_capcut_3", montaj_revizyon: 0, image_generation: 0,
      gorsel_promptlar: ["a", "b"], gorsel_haric: [], ses_task_id: "t1", artifacts: {},
    };
    for (let i = 0; i < 2; i++) await gorseldb.ekle(job.id, 0, i, new Blob([new Uint8Array([i])], { type: "image/jpeg" }));
    await gorseldb.sesEkle(job.id, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));

    const IS_ID = "c".repeat(32);
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/health$/, { ok: true, ffmpeg: true });
    e.ag.yolla(/\/capcut\/hazirla$/, { ok: true, isId: IS_ID, projeAdi: "ytp_" + IS_ID, gorseller: [true, false], ses: true, devam: true, projeHazir: true });
    e.ag.yolla(/\/gorsel\/\d+$/, { ok: true });

    const capcut = await import(pathToFileURL(path.join(KOK, "yt-extension", "adapters", "capcut.js")).href);
    const r = await capcut.projeKur(job, { ayar: { genislik: 1920, yukseklik: 1080, fps: 30 }, gorselSayisi: 2, srt: "" });
    esit(e.ag.sayi(/\/gorsel\/1$/), 1, "eksik kare yüklenmeli");
    esit(e.ag.sayi(/\/gorsel\/0$/), 0, "yüklü kare tekrar gönderilmemeli");
    esit(e.ag.sayi(/\/olustur$/), 0, "medya onarımı draft'ı yeniden yazdırmamalı");
    esit(r.yenidenKuruldu, false);
  });

  await test("plan ile medya seti ayrışırsa üretim durur", async () => {
    const e = await eklenti();
    await e.sifirla({ ayarlar: { ffmpeg: { port: 8765 } } });
    const gorseldb = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "gorseldb.js")).href);
    const job = {
      id: "job_capcut_4", montaj_revizyon: 0, image_generation: 0,
      gorsel_promptlar: ["a", "b"], gorsel_haric: [], ses_task_id: "t1", artifacts: {},
    };
    for (let i = 0; i < 2; i++) await gorseldb.ekle(job.id, 0, i, new Blob([new Uint8Array([i])], { type: "image/jpeg" }));
    await gorseldb.sesEkle(job.id, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/health$/, { ok: true, ffmpeg: true });

    const capcut = await import(pathToFileURL(path.join(KOK, "yt-extension", "adapters", "capcut.js")).href);
    await patlar(() => capcut.projeKur(job, {
      ayar: { genislik: 1920, yukseklik: 1080, fps: 30 }, gorselSayisi: 1, srt: "",   // 1 sahne ama 2 görsel
    }), /1 sahne diyor ama 2 görsel/);
    esit(e.ag.sayi(/\/capcut\/hazirla$/), 0, "uyuşmazlıkta hazırlık isteği bile gönderilmemeli");
  });

  grup("capcut — plan doğrulama");

  await test("bozuk plan üretimden ÖNCE reddedilir", async () => {
    const d = gecici();
    const plan = ornekPlan(d);
    plan.sahneler[1].sure = 0;
    await patlar(() => taslak.projeUret({ ad: "t1", plan, capcutKok: d }), /süre pozitif/);
  });

  await test("var olmayan medya reddedilir", async () => {
    const d = gecici();
    const plan = ornekPlan(d);
    plan.sahneler[0].gorsel = path.join(d, "yok.jpg");
    await patlar(() => taslak.projeUret({ ad: "t2", plan, capcutKok: d }), /görsel bulunamadı/);
  });

  await test("vurgu aralığı metnin dışındaysa reddedilir", () => {
    const d = gecici();
    const plan = ornekPlan(d);
    plan.altyazilar[0].vurgu = [0, 999];
    esit(taslak.planDogrula(plan).length, 1, "tek hata bekleniyor");
  });

  await test("proje adı beyaz listeden geçmeli (klasör + dosya adı oluyor)", async () => {
    const d = gecici();
    await patlar(() => taslak.projeUret({ ad: "../kacis", plan: ornekPlan(d), capcutKok: d }), /proje adı/);
    await patlar(() => taslak.projeUret({ ad: "a b", plan: ornekPlan(d), capcutKok: d }), /proje adı/);
  });

  grup("capcut — draft bütünlüğü");

  await test("her materyal kimliği TEKİL", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "tekil", plan: ornekPlan(d, { sahne: 6, altyazi: 5 }), capcutKok: d });
    const draft = draftOku(r);
    const idler = [];
    for (const liste of Object.values(draft.materials)) {
      if (Array.isArray(liste)) for (const o of liste) if (o && o.id) idler.push(o.id);
    }
    for (const t of draft.tracks) for (const s of t.segments) idler.push(s.id);
    esit(new Set(idler).size, idler.length, "kopya kimlik segmentleri birbirine bağlar");
  });

  await test("her referans çözülüyor (kırık ref = boş timeline)", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "ref", plan: ornekPlan(d, { sahne: 5, altyazi: 4 }), capcutKok: d });
    const draft = draftOku(r);
    const mevcut = new Set();
    for (const liste of Object.values(draft.materials)) {
      if (Array.isArray(liste)) for (const o of liste) if (o && o.id) mevcut.add(o.id);
    }
    const eksik = [];
    for (const t of draft.tracks) {
      for (const s of t.segments) {
        if (s.material_id && !mevcut.has(s.material_id)) eksik.push(s.material_id);
        for (const ref of s.extra_material_refs || []) if (!mevcut.has(ref)) eksik.push(ref);
      }
    }
    esit(eksik.length, 0, "çözülemeyen referans: " + eksik.slice(0, 3).join(", "));
  });

  await test("zaman çizelgesi boşluksuz ve toplam süre tutuyor", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "sure", plan: ornekPlan(d, { sahne: 4, sure: 3 }), capcutKok: d });
    const draft = draftOku(r);
    const video = draft.tracks.find((t) => t.type === "video");
    let imlec = 0;
    for (const s of video.segments) {
      esit(s.target_timerange.start, imlec, "segmentler ardışık olmalı");
      imlec += s.target_timerange.duration;
    }
    esit(draft.duration, imlec, "draft süresi segment toplamı olmalı");
    esit(imlec, 12_000_000, "4 sahne x 3 sn = 12 sn");
    esit(r.toplamSn, 12);
  });

  await test("geçiş SON segmentte olmaz (yoksa CapCut sonda takılıyor)", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "gecis", plan: ornekPlan(d, { sahne: 4 }), capcutKok: d });
    const draft = draftOku(r);
    const gecisIdleri = new Set((draft.materials.transitions || []).map((t) => t.id));
    const video = draft.tracks.find((t) => t.type === "video");
    const gecisli = video.segments.map((s) => (s.extra_material_refs || []).some((r2) => gecisIdleri.has(r2)));
    esit(gecisli, [true, true, true, false], "geçiş yalnızca son olmayan segmentlerde");
    esit((draft.materials.transitions || []).length, 3, "n-1 geçiş materyali");
  });

  await test("zoom keyframe'leri sahne süresine ve değerlerine oturuyor", () => {
    const d = gecici();
    const plan = ornekPlan(d, { sahne: 2, sure: 5 });
    plan.sahneler[0].zoom = { bas: 1.0, son: 1.35 };
    plan.sahneler[1].zoom = null;
    const r = taslak.projeUret({ ad: "zoom", plan, capcutKok: d });
    const video = draftOku(r).tracks.find((t) => t.type === "video");
    const kf = video.segments[0].common_keyframes.find((k) => k.property_type === "KFTypeScaleX");
    esit(kf.keyframe_list.length, 2, "iki uç keyframe");
    esit(kf.keyframe_list[0].time_offset, 0);
    esit(kf.keyframe_list[0].values, [1.0]);
    esit(kf.keyframe_list[1].time_offset, 5_000_000, "son keyframe klip sonunda");
    esit(kf.keyframe_list[1].values, [1.35]);
    esit((video.segments[1].common_keyframes || []).length, 0, "zoomsuz sahnede keyframe olmamalı");
  });

  await test("active_word vurgusu metnin doğru aralığını sarıya çeviriyor", () => {
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyazilar = [{ bas: 0, son: 1, metin: "bir iki uc", vurgu: [4, 7] }];
    const r = taslak.projeUret({ ad: "vurgu", plan, capcutKok: d });
    const metin = draftOku(r).materials.texts[0];
    const icerik = JSON.parse(metin.content);
    esit(icerik.text, "bir iki uc");
    esit(icerik.styles.length, 3, "önce/vurgulu/sonra");
    esit(icerik.styles.map((s) => s.range), [[0, 4], [4, 7], [7, 10]]);
    esit(icerik.styles[1].fill.content.solid.color, [1, 1, 0], "vurgu sarı");
    dogru(icerik.styles[0].fill.content.solid.color[2] !== 0 || icerik.styles[0].fill.content.solid.color[1] !== 1,
      "vurgusuz parçalar sarı OLMAMALI");
  });

  await test("vurgusuz altyazıda tek stil, tüm metni kapsıyor", () => {
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyazilar = [{ bas: 0, son: 2, metin: "duz cue" }];
    const r = taslak.projeUret({ ad: "duz", plan, capcutKok: d });
    const icerik = JSON.parse(draftOku(r).materials.texts[0].content);
    esit(icerik.styles.length, 1);
    esit(icerik.styles[0].range, [0, 7]);
  });

  grup("capcut — altyazı giriş/çıkış animasyonu");

  // Şablondaki altyazıda sticker_animation olabilir (CapCut stil verirken ekliyor: 500 ms
  // belirme + 500 ms sönme). Demet klonlama onu da taşır. 4 sn'lik phrase cue'sunda istenen
  // şey; ~0,4 sn'lik active_word kelime segmentinde ise animasyon segmentten UZUN kalıyor.
  const animasyonRefleri = (draft, segIndeks) => {
    const anim = new Set((draft.materials.material_animations || []).map((m) => m.id));
    const seg = draft.tracks.find((t) => t.type === "text").segments[segIndeks];
    return (seg.extra_material_refs || []).filter((r) => anim.has(r));
  };
  const sablonAnimasyonluMu = () => {
    const sab = taslak.sablonOku();
    const anim = new Set((sab.draft.materials.material_animations || []).map((m) => m.id));
    return (sablon.metin.extra_material_refs || []).some((r) => anim.has(r));
  };
  const sablon = taslak.sablonOku();

  await test("uzun cue animasyonu KORUR (şablonda varsa)", () => {
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyazilar = [{ bas: 0, son: 5, metin: "uzun cue" }];   // 5 sn > 1 sn animasyon
    const r = taslak.projeUret({ ad: "anim_uzun", plan, capcutKok: d });
    const anim = (taslak.sablonOku().draft.materials.material_animations || []).length;
    if (!anim) return; // şablonda animasyon yoksa bu testin sınayacağı şey yok
    esit(r.animasyonDusen, 0, "uzun cue'da animasyon düşürülmemeli");
    dogru(animasyonRefleri(draftOku(r), 0).length > 0, "animasyon referansı korunmalı");
  });

  await test("stil: ASS rengi BGR — sarıyı maviye çevirmemeli", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // ASS &HAABBGGRR: kanallar TERS. RGB sanmak sarıyı maviye çevirir ve bu sessiz,
    // fark edilmesi zor bir hata — gözle ancak videoyu izlerken görülür.
    esit(stil.assRengiHex("&H0000FFFF"), "#ffff00", "sarı");
    esit(stil.assRengiHex("&H00FF0000"), "#0000ff", "ASS mavisi RGB kırmızısı DEĞİL");
    esit(stil.assRengiHex("&H00FFFFFF"), "#ffffff", "beyaz");
    esit(stil.assRengiHex("&H000080FF"), "#ff8000", "turuncu");
    const n = stil.assRengiNormal("&H0000FFFF");
    esit(n[0], 1); esit(n[1], 1); esit(n[2], 0);
    esit(stil.assRengiHex("bozuk"), null, "geçersiz girdi sessizce yanlış renk üretmemeli");
  });

  await test("stil: boyut REFERANSA göre oranlanır — presetler ayrışmalı", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // FFmpeg pt ile CapCut birimi aynı şey değil (şablon 12, presetler 26-68).
    // "56 pt = 56" yazmak altyazıyı ekrana sığmayacak kadar büyütürdü.
    esit(stil.boyutOrani(stil.REFERANS_FFMPEG_PT), 1, "referansın kendisi ölçeği değiştirmemeli");
    dogru(stil.boyutOrani(26) < stil.boyutOrani(32), "minimal documentary'den küçük olmalı");
    dogru(stil.boyutOrani(68) > stil.boyutOrani(56), "impact youtube_bold'dan büyük olmalı");
    dogru(stil.boyutOrani(10000) <= 2.5, "uç değer şablonu tanınmaz hale getirmemeli");
    dogru(stil.boyutOrani(1) >= 0.3, "uç değer okunamaz hale getirmemeli");
    esit(stil.boyutOrani(null), 1, "eksik girdi ölçeği bozmamalı");
  });

  await test("stil: preset SLIDER OLMADAN da boyutu belirler", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // İlk sürümde ölçek yalnızca kullanıcı slider'ı varsa uygulanıyordu: banka boşken
    // classic/minimal/impact hepsi şablonun 12'siyle çıkıyor, preset seçmek boyut
    // açısından hiçbir şey değiştirmiyordu.
    const yap = () => ({ font_size: 12, content: JSON.stringify({ text: "x", styles: [{ size: 12 }] }) });
    const kucuk = yap(), buyuk = yap();
    stil.stilUygula(kucuk, { presetFontSize: 26 });   // minimal
    stil.stilUygula(buyuk, { presetFontSize: 68 });   // impact
    dogru(kucuk.font_size < buyuk.font_size, "preset varsayılanları CapCut'ta ayrışmalı");
    // Kullanıcı slider'ı preset varsayılanının önüne geçer.
    const ozel = yap();
    stil.stilUygula(ozel, { presetFontSize: 26, fontSize: 100 });
    dogru(ozel.font_size > kucuk.font_size, "slider preset'i ezmeli");
  });

  await test("stil: hem üst alanlar hem content.styles yazılır", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // CapCut stili İKİ yerde tutuyor. Yalnızca biri yazılırsa ekranda bir şey, export'ta
    // başka bir şey görünebiliyor.
    const t = {
      font_size: 12, text_color: "#ffffff", bold_width: 0,
      content: JSON.stringify({ text: "selam", styles: [{ size: 12, fill: { content: { solid: { color: [1, 1, 1] } } } }] }),
    };
    stil.stilUygula(t, { fontSize: 70, presetFontSize: 56, primaryColour: "&H0000FFFF", bold: true });
    dogru(t.font_size > 12, "üst alan ölçeklenmeli");
    esit(t.text_color, "#ffff00", "üst alan rengi");
    // bold_width SAYISAL bir ölçek ve karşılığı ölçülmedi — kendi kuralımız gereği
    // ölçülene kadar o alana dokunulmuyor. Yazılan yalnızca belgelenmiş boolean.
    esit(t.bold_width, 0, "ölçülmemiş sayısal alana dokunulmamalı");
    const c = JSON.parse(t.content);
    dogru(c.styles[0].size > 12, "aralık stili de ölçeklenmeli");
    esit(c.styles[0].fill.content.solid.color[2], 0, "aralık stili rengi");
    esit(c.styles[0].bold, true);
  });

  await test("stil: aktif kelime vurgusu EZİLMEZ", () => {
    // Gerçek regresyon: stil vurgudan SONRA uygulanıyordu ve tüm aralıkların rengini
    // preset rengine eşitleyip sarı vurguyu siliyordu. active_word açıkken hiçbir kelime
    // vurgulanmıyordu — video izlenmeden fark edilmeyecek bir hata.
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyaziStili = { preset: "classic", presetFontSize: 66, primaryColour: "&H00FFFFFF", bold: true };
    plan.altyazilar = [{ bas: 0, son: 2, metin: "bugun burada", vurgu: [6, 12] }];
    const r = taslak.projeUret({ ad: "vurgu_korunur", plan, capcutKok: d });
    const draft = draftOku(r);
    const metin = draft.materials.texts.find((t) => String(t.content).includes("bugun burada"));
    dogru(metin, "metin materyali yazılmalı");
    const stiller = JSON.parse(metin.content).styles;
    dogru(stiller.length > 1, "vurgu aralıkları üretilmeli: " + stiller.length);
    const renkler = stiller.map((st) => (st.fill && st.fill.content && st.fill.content.solid || {}).color || []);
    dogru(renkler.some((c) => c[0] === 1 && c[1] === 1 && c[2] === 0), "aktif kelime SARI kalmalı");
    dogru(renkler.some((c) => c[2] === 1), "diğer kelimeler preset rengini almalı");
  });

  await test("stil: kontur İKİ alana birden yazılır (ölçüldü)", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // draft-diff ölçümü (CapCut 9.3): arayüzde kalınlık 50 → 0.1, 66 → 0.13184.
    // İki alan BİRLİKTE değişti; yalnızca birini yazmak ekranla export'u ayırırdı.
    esit(stil.konturGenisligi(2), 0.1, "classic'in outline 2'si şablon varsayılanı");
    esit(stil.konturGenisligi(4), 0.2, "üst uç CapCut kaydırıcısının sonu");
    esit(stil.konturGenisligi(0), 0, "box preset'inde kontur kapanmalı");
    dogru(stil.konturGenisligi(100) <= 0.2, "tavan aşılmamalı");

    const t = {
      border_width: 0.1, border_color: "#000000",
      content: JSON.stringify({ text: "x", styles: [{ strokes: [{ width: 0.1, content: { solid: { color: [0, 0, 0] } } }] }] }),
    };
    stil.stilUygula(t, { outline: 4, outlineColour: "&H0000FFFF" });
    esit(t.border_width, 0.2, "üst alan");
    esit(t.border_color, "#ffff00", "üst alan rengi");
    const c = JSON.parse(t.content);
    esit(c.styles[0].strokes[0].width, 0.2, "aralık stili de yazılmalı");
    esit(c.styles[0].strokes[0].content.solid.color[2], 0, "aralık kontur rengi");
  });

  await test("stil: arka plan kutusu + check_flag biti (ölçüldü)", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // ÖLÇÜM (CapCut 9.3): arka plan açılınca background_style 0→1 VE check_flag 47→63.
    // Aynı dosyadaki üç altyazı da bunu doğruluyor: açık olan 63, kapalı ikisi 47.
    // check_flag yazılmazsa CapCut kutuyu yok sayabilir — kullanıcı "box" seçer, kutu çıkmaz.
    // capcut-cli bu alana sabit 7 yazıyor ve bitleri açıklamıyor; bizim değerlerimize uymuyor.
    const t = { background_style: 0, background_alpha: 1, background_color: "#000000", check_flag: 47,
                content: JSON.stringify({ text: "x", styles: [{}] }) };
    stil.stilUygula(t, { arkaPlan: true, arkaPlanSaydamlik: 0.5, arkaPlanRengi: "&H00203040" });
    esit(t.background_style, 1);
    esit(t.check_flag, 63, "arka plan biti set edilmeli");
    // Bit ayrışması pyCapCut'ta belgelenmiş: taban 7, kontur |8, arka plan |16, gölge |32.
    // Şablonumuzdaki 47 = 7|8|32 bunu birebir doğruluyor.
    esit(stil.BAYRAK_TABAN | stil.BAYRAK_KONTUR | stil.BAYRAK_GOLGE, 47, "şablonun 47'si açıklanabilmeli");
    esit(47 | stil.BAYRAK_ARKAPLAN, 63);
    esit(t.background_alpha, 0.5);
    esit(t.background_color, "#403020", "ASS BGR → RGB");
    // Geometri alanları [0,1] — iki bağımsız repo aynı ölçeği veriyor, hepsi şablonda mevcut.
    // VERİLMEYEN alan şablondan gelmeli: sıfırlamak operatörün kutu ayarını sessizce ezerdi.
    const g = { background_style: 1, background_width: 0.14, background_round_radius: 0, check_flag: 63,
                content: JSON.stringify({ text: "x", styles: [{}] }) };
    stil.stilUygula(g, { arkaPlan: true, arkaPlanYuvarlaklik: 0.4 });
    esit(g.background_round_radius, 0.4, "verilen alan yazılmalı");
    esit(g.background_width, 0.14, "verilmeyen alan şablondan gelmeli");
    // Kapatmak biti GERİ almalı; yoksa kutu kapalı görünüp bayrak açık kalırdı.
    stil.stilUygula(t, { arkaPlan: false });
    esit(t.background_style, 0);
    esit(t.check_flag, 47, "bit geri alınmalı");
  });

  await test("stil: ASS alfası SAYDAMLIK — opaklık sanılmamalı", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // ASS'te AA 00 = tam OPAK, FF = tam saydam. Ters çevirmezsek box preset'inin
    // arka planı (&H80000000) yanlış yoğunlukta çıkar.
    dogru(Math.abs(stil.assSaydamlik("&H80000000") - 0.498) < 0.01, "yarı saydam");
    esit(stil.assSaydamlik("&H00000000"), 1, "AA=00 tam opak");
    esit(stil.assSaydamlik("&HFF000000"), 0, "AA=FF tam saydam");
    esit(stil.assSaydamlik("bozuk"), null);
  });

  await test("stil: kontur biti check_flag ile senkron (ölçüldü)", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // ÖLÇÜM (CapCut 9.3): vuruş kapatılınca check_flag 63 → 55, yani 8'lik bit temizleniyor.
    // Yönetmezsek box preset'i "kontur yok" (width 0) derken bayrakta "kontur açık" kalırdı.
    const yap = () => ({ border_width: 0.1, check_flag: 63,
      content: JSON.stringify({ text: "x", styles: [{ strokes: [{ width: 0.1, content: { solid: { color: [0, 0, 0] } } }] }] }) });

    const kapali = yap();
    stil.stilUygula(kapali, { outline: 0 });
    esit(kapali.check_flag, 55, "kontur biti temizlenmeli");
    esit(kapali.border_width, 0);
    // CapCut kapalıyken diziyi tamamen siliyor; boş dizi bırakmak draft'ı onun yazdığından
    // ayırt edilebilir kılardı.
    dogru(JSON.parse(kapali.content).styles[0].strokes === undefined, "dizi silinmeli");

    const acik = yap(); acik.check_flag = 55;
    stil.stilUygula(acik, { outline: 4 });
    esit(acik.check_flag, 63, "kontur biti set edilmeli");
  });

  await test("stil: kontur dizisi YOKSA oluşturulur", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // CapCut bazı kayıtlarda content.styles[].strokes dizisini düşürüyor (ölçümde görüldü).
    // "Varsa güncelle" mantığı o şablonda konturu sessizce uygulamıyordu.
    const t = { border_width: 0.1, content: JSON.stringify({ text: "x", styles: [{ size: 12 }] }) };
    stil.stilUygula(t, { outline: 3, outlineColour: "&H0000FFFF" });
    const st = JSON.parse(t.content).styles[0];
    esit(st.strokes.length, 1, "dizi oluşturulmalı");
    esit(st.strokes[0].width, 0.15);
    esit(st.strokes[0].content.solid.color[1], 1, "renk de yazılmalı");
  });

  await test("animasyon adı sözleşme zincirinden GEÇER (stil → plan)", async () => {
    // Ad dört durakta taşınıyor: dashboard → altyaziStiliDogrula → render-plan → helper.
    // Herhangi biri düşürürse seçim sessizce kaybolur; kullanıcı "seçtim ama olmadı" der.
    const rp = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "render-plan.js")).href);
    const job = {
      id: "j1", altyazi_srt: "1\n00:00:00,000 --> 00:00:02,000\nmerhaba\n",
      gorsel_promptlar: ["a", "b"], gorsel_haric: [],
      altyazi_stili: { preset: "classic", animation: "fade", mode: "phrase",
                       animasyonGiris: "Katlanma", animasyonCikis: "Yan Pop" },
    };
    const plan = rp.planKur(job, { ffmpeg: {} });
    esit(plan.ayar.altyaziStili.animasyonGiris, "Katlanma");
    esit(plan.ayar.altyaziStili.animasyonCikis, "Yan Pop");
  });

  await test("katalog animasyonu draft'a YAZILIR (kimlik + ad + yol)", () => {
    // Katalog G/Ç'si üreticiye girmiyor: çağıran kaydı çözüp veriyor, taslak yalnızca yazıyor.
    // Böylece bu test CapCut kurulumu olmadan da koşuyor.
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyaziStili = { preset: "classic", animation: "fade", mode: "phrase" };
    plan.altyazilar = [{ bas: 0, son: 5, metin: "animasyon degisimi" }];
    plan.altyaziAnimasyonlari = {
      giris: { ad: "Sahte Giriş", effectId: "111", yol: d },
      cikis: { ad: "Sahte Çıkış", effectId: "222", yol: d },
    };
    const r = taslak.projeUret({ ad: "katalog_anim", plan, capcutKok: d });
    const anims = (draftOku(r).materials.material_animations || []).flatMap((m) => m.animations || []);
    const giris = anims.find((a) => a.type === "in");
    const cikis = anims.find((a) => a.type === "out");
    if (giris) {
      esit(giris.name, "Sahte Giriş");
      esit(giris.resource_id, "111");
      esit(giris.id, "111", "id de yazılmalı — CapCut ikisine birden bakıyor");
      esit(giris.third_resource_id, "111");
    }
    // effectId ve resourceId AYRILDIĞINDA doğru olan yazılmalı. Bu makinedeki 597 kaydın
    // hepsinde ikisi aynı, yani gerçek veriyle test bu ayrımı GÖSTEREMEZ — sentetik kayıt şart.
    {
      const d2 = gecici();
      const p2 = ornekPlan(d2, { altyazi: 0 });
      p2.altyaziStili = { preset: "classic", animation: "fade", mode: "phrase" };
      p2.altyazilar = [{ bas: 0, son: 5, metin: "ayrik kimlik" }];
      p2.altyaziAnimasyonlari = { giris: { ad: "Ayrık", effectId: "AAA", resourceId: "BBB", yol: d2 } };
      const r2 = taslak.projeUret({ ad: "katalog_anim_ayrik", plan: p2, capcutKok: d2 });
      const g2 = (draftOku(r2).materials.material_animations || []).flatMap((m) => m.animations || []).find((a) => a.type === "in");
      if (g2) {
        esit(g2.id, "AAA", "id effectId olmalı");
        esit(g2.resource_id, "BBB", "resource_id resourceId olmalı");
        esit(g2.third_resource_id, "BBB");
      }
      // Süre KORUNUR: katalogdan gelen şey kimlik, zamanlama değil.
      dogru(Number(giris.duration) > 0, "süre şablondan kalmalı");
    }
    if (cikis) esit(cikis.resource_id, "222");
    dogru((r.animasyonSecimi || []).length > 0, "seçim bildirilmeli");
  });

  await test("katalog animasyonu: yol YOKSA mevcut yol korunur", () => {
    // Yanlış yol yazmak animasyonun sessizce boş geçmesi demek; kayıt yol taşımıyorsa
    // şablonunki bırakılıyor.
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyaziStili = { preset: "classic", animation: "fade", mode: "phrase" };
    plan.altyazilar = [{ bas: 0, son: 5, metin: "yolsuz kayit" }];
    plan.altyaziAnimasyonlari = { giris: { ad: "Yolsuz", effectId: "333" } };
    const r = taslak.projeUret({ ad: "katalog_anim_yolsuz", plan, capcutKok: d });
    const giris = (draftOku(r).materials.material_animations || []).flatMap((m) => m.animations || []).find((a) => a.type === "in");
    if (giris) {
      esit(giris.resource_id, "333", "kimlik yazılmalı");
      dogru(String(giris.path || "").length > 0, "yol boş bırakılmamalı");
    }
  });

  await test("katalog: efekt adından kimlik bulunur, DB'ye YAZILMAZ", () => {
    // CapCut indirdiği efektleri kendi SQLite kataloğunda tutuyor. Bu sayede "Daktilo
    // animasyonu" demek için kimliği elle yazmak gerekmiyor. Test sentetik bir veritabanıyla
    // koşuyor: CI'da CapCut kurulu değil ve olsa bile ORAYA DOKUNMAK yasak.
    const katalog = require(path.join(KOK, "ffmpeg-helper", "capcut", "katalog.js"));
    let DatabaseSync;
    try { ({ DatabaseSync } = require("node:sqlite")); } catch (e) { return; }   // eski Node

    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "katalog-"));
    const dizin = path.join(kok, "0001");
    fs.mkdirSync(dizin, { recursive: true });
    const dbYol = path.join(dizin, "rp.db");
    const db = new DatabaseSync(dbYol);
    db.exec("create table effect (title text, effect_id text, resource_id text, md5 text, effect_type int)");
    db.exec("insert into effect values ('Daktilo','111','111','abc',18)");
    db.exec("insert into effect values ('Aydınlatma','222','222','def',18)");
    db.exec("insert into effect values ('parlak neon','333','333','ghi',29)");
    db.exec("insert into effect values (null,'444','444','x',18)");          // adsız kayıt
    db.close();
    const oncekiBoyut = fs.statSync(dbYol).size;

    try {
      const animasyonlar = katalog.tara(katalog.TURLER.metinAnimasyonu, { kok });
      esit(animasyonlar.length, 2, "adsız kayıt listeye girmemeli");
      // Türkçe duyarsız eşleşme: operatör "daktilo" yazınca "Daktilo" bulunmalı.
      esit(katalog.bul(katalog.TURLER.metinAnimasyonu, "daktilo", { kok }).effectId, "111");
      esit(katalog.bul(katalog.TURLER.metinAnimasyonu, "DAKTİLO", { kok }).effectId, "111");
      esit(katalog.bul(katalog.TURLER.metinAnimasyonu, "yok böyle", { kok }), null);
      // Tür ayrımı: parıltı animasyon listesine sızmamalı.
      esit(katalog.bul(katalog.TURLER.metinAnimasyonu, "parlak neon", { kok }), null);
      esit(katalog.bul(katalog.TURLER.metinParlamasi, "parlak neon", { kok }).effectId, "333");

      // KIRMIZI ÇİZGİ: CapCut'ın veritabanı kullanıcının kendi durumu. Bozarsak kurulumunu
      // bozarız — okuma işlemi dosyayı DEĞİŞTİRMEMELİ.
      esit(fs.statSync(dbYol).size, oncekiBoyut, "veritabanı yazılmamalı");
    } finally {
      fs.rmSync(kok, { recursive: true, force: true });
    }
  });

  await test("katalog: okunamayan veritabanı taramayı düşürmez", () => {
    const katalog = require(path.join(KOK, "ffmpeg-helper", "capcut", "katalog.js"));
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "katalog-bozuk-"));
    fs.mkdirSync(path.join(kok, "0001"), { recursive: true });
    fs.writeFileSync(path.join(kok, "0001", "rp.db"), "bu bir sqlite dosyası değil");
    try {
      // CapCut birden çok katalog tutuyor; birinin bozuk olması diğerlerini de kaybettirmemeli.
      esit(katalog.tara(katalog.TURLER.metinAnimasyonu, { kok }).length, 0, "hata fırlatmamalı");
    } finally {
      fs.rmSync(kok, { recursive: true, force: true });
    }
  });

  await test("parıltı düşürmek ANİMASYON sayacını kirletmez", () => {
    // Aynı `atilan` setini paylaştırınca "X altyazıda animasyon düşürüldü (segmentten uzun)"
    // telemetrisi yalan söylüyordu: classic gibi parıltı istemeyen her preset'te sayaç
    // artıyordu, oysa animasyon hiç düşmemişti.
    const sablon = taslak.sablonOku();
    if (!(sablon.draft.materials.effects || []).some((e) => String(e.type) === "bloom")) return;
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyaziStili = { preset: "classic", animation: "fade", mode: "phrase", parlama: false };
    plan.altyazilar = [{ bas: 0, son: 5, metin: "uzun cue, animasyon sığar" }];
    const r = taslak.projeUret({ ad: "sayac_ayrimi", plan, capcutKok: d });
    esit(r.animasyonDusen, 0, "animasyon düşmedi, sayaç sıfır kalmalı");
    dogru(r.parlamaDusen > 0, "parıltı düşürme AYRI sayılmalı");
  });

  await test("parıltı: yalnızca istendiğinde taşınır (neon)", () => {
    // Parıltı ayrı bir materyal (type "bloom"), animasyon gibi. Şablonda AÇIK tutuluyor ki
    // klonlanacak nesne var olsun; istenmediğinde düşürülüyor. Düşürülmezse HER preset
    // parlar — operatör classic seçer, videoda neon görür.
    const sablon = taslak.sablonOku();
    const bloomVar = (sablon.draft.materials.effects || []).some((e) => String(e.type) === "bloom");
    if (!bloomVar) return;   // şablonda parıltı yoksa sınanacak şey yok

    const uret = (parlama) => {
      const d = gecici();
      const plan = ornekPlan(d, { altyazi: 0 });
      plan.altyaziStili = { preset: parlama ? "neon" : "classic", animation: "none", mode: "phrase", parlama };
      plan.altyazilar = [{ bas: 0, son: 3, metin: "parlama denemesi" }];
      const r = taslak.projeUret({ ad: "parlama_" + parlama, plan, capcutKok: d });
      const draft = draftOku(r);
      const bloomlar = (draft.materials.effects || []).filter((e) => String(e.type) === "bloom");
      const refler = new Set((draft.tracks.find((t) => t.type === "text").segments[0].extra_material_refs) || []);
      return { adet: bloomlar.length, bagli: bloomlar.some((b) => refler.has(b.id)),
               bayrak: draft.materials.texts[0].check_flag };
    };

    const acik = uret(true);
    esit(acik.adet, 1, "neon'da parıltı materyali yazılmalı");
    dogru(acik.bagli, "materyal segmente bağlı olmalı — yetim materyal görünmez");
    dogru((acik.bayrak & 64) !== 0, "64 biti set edilmeli: " + acik.bayrak);

    const kapali = uret(false);
    esit(kapali.adet, 0, "classic'te parıltı materyali KALMAMALI");
    esit(kapali.bayrak & 64, 0, "64 biti temizlenmeli: " + kapali.bayrak);
  });

  await test("stil: gölge — has_shadow + shadows dizisi, check_flag'e DOKUNULMAZ", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // ÖLÇÜLDÜ (CapCut 9.3): gölge açılınca has_shadow false→true ve content.styles[].shadows[]
    // oluşuyor; diffuse 0.025 = 15/100/6 (pyCapCut ölçeği birebir doğrulandı).
    // AMA check_flag DEĞİŞMEDİ (55 → 55): pyCapCut gölgeyi |32 ile işaretliyor, CapCut 9.3'te
    // o bit gölgeyi izlemiyor. Belgeli diye yazsaydık kendi ölçümümüze aykırı davranırdık.
    const yap = () => ({ has_shadow: false, shadow_color: "#000000", shadow_alpha: 0.9,
      shadow_distance: 5, shadow_angle: -45, check_flag: 55,
      content: JSON.stringify({ text: "x", styles: [{}] }) });

    const t = yap();
    stil.stilUygula(t, { golge: true });
    esit(t.has_shadow, true);
    // İlk ölçümde bayrak değişmemişti ve "bit gölgeyi izlemiyor" sanmıştım; bit ZATEN
    // set'ti. Parıltı ölçümü ortaya çıkardı: 55 → 71, yani 32 düşüyor 64 geliyor.
    // Asıl belirleyici BAYRAK — background_style 1 kaldığı halde 16 biti düşmüştü.
    esit(t.check_flag, 55, "gölge biti zaten set'ti, değişmemeli");
    const g = JSON.parse(t.content).styles[0].shadows[0];
    dogru(Math.abs(g.diffuse - 15 / 100 / 6) < 1e-9, "diffuse ölçeği: " + g.diffuse);
    esit(g.distance, 5, "parametre ŞABLONDAN gelmeli");
    esit(g.angle, -45);

    // Kapatınca CapCut diziyi hiç tutmuyor (kapalıyken undefined ölçüldü).
    stil.stilUygula(t, { golge: false });
    esit(t.has_shadow, false);
    esit(t.check_flag, 55 & ~32, "kapatınca gölge biti temizlenmeli");
    dogru(JSON.parse(t.content).styles[0].shadows === undefined, "dizi silinmeli");
  });

  await test("stil: ölçülmemiş alanlara DOKUNULMAZ", () => {
    const stil = require(path.join(KOK, "ffmpeg-helper", "capcut", "stil.js"));
    // Kontur kalınlığı, arka plan ve gölge için CapCut'ın sayısal ölçeği ölçülmedi.
    // Formül uydurmak tam da kaçındığımız şey; bu alanlar draft-diff ölçümünü bekliyor.
    const t = {
      font_size: 12, text_color: "#ffffff", background_alpha: 1,
      has_shadow: false, shadow_distance: 5,
      content: JSON.stringify({ text: "x", styles: [{ size: 12 }] }),
    };
    stil.stilUygula(t, { fontSize: 70, presetFontSize: 56, primaryColour: "&H00FFFFFF", bold: false });
    esit(t.background_alpha, 1, "arka plan ölçülene kadar şablondan gelmeli");
    esit(t.has_shadow, false); esit(t.shadow_distance, 5);
  });

  await test("draft-diff: yalnızca DEĞİŞEN alanı bildirir, gürültüyü eler", () => {
    // Belgelenmemiş şemada alan tahmin etmek sessizce yanlış draft üretmenin en kısa yolu.
    // Bu araç ölçüm sağlıyor: CapCut'ta tek bir şey değiştir, aracı çalıştır, hangi alanın
    // o özelliği taşıdığını GÖR. Aracın kendisi yanlış çalışırsa ölçüm de yanlış olur.
    const diff = require(path.join(KOK, "ffmpeg-helper", "capcut", "draft-diff.js"));
    const yap = (boyut, renk, id) => ({
      materials: { texts: [{ id: id || "t1", content: JSON.stringify({ text: "merhaba", styles: [{ size: boyut, fill: { content: { solid: { color: renk } } } }] }) }] },
      create_time: Math.random(),
    });

    const r = diff.fark(yap(12, [1, 1, 1]), yap(18, [1, 1, 1]));
    esit(r.degisen.length, 1, "tek değişiklik tek satır olmalı");
    dogru(r.degisen[0].yol.endsWith("styles[#0].size"), "yol alana kadar inmeli: " + r.degisen[0].yol);
    esit(r.degisen[0].once, 12); esit(r.degisen[0].sonra, 18);
    // CapCut her kayıtta zaman damgası/kimlik üretiyor; elenmeseydi gerçek fark gürültüde kaybolurdu.
    dogru(r.gizlenen > 0, "gürültü elenmiş olmalı");

    // İçerik JSON STRING olarak saklanıyor. Ayrıştırılmazsa fark "tüm content değişti"
    // diye tek satır olur ve aradığımız alanı hiç göstermez.
    const ham = diff.fark(yap(12, [1, 1, 1]), yap(12, [1, 0, 0]));
    dogru(ham.degisen.every((d) => d.yol.includes("fill")), "renk farkı fill altında görünmeli");

    // Dizi elemanları KİMLİĞE göre eşleşmeli: CapCut kayıtta sırayı değiştirebiliyor ve
    // indeks eşlemesi o durumda her elemanı "değişmiş" gösterirdi.
    const cok = (sira) => ({ materials: { texts: sira.map((id) => ({ id, content: JSON.stringify({ text: id }) })) } });
    esit(diff.fark(cok(["a", "b"]), cok(["b", "a"])).degisen.length, 0, "sıra değişimi fark sayılmamalı");
  });

  await test("draft-diff: stil taşıyan alanları gürültü sanıp GİZLEMEZ", () => {
    // İlk sürümde filtre `_id$` ve `path` de eliyordu — tam da avladığımız alanlar: font
    // değiştirince font_path, glow/animasyon seçince effect_id/resource_id değişiyor.
    // Ölçüm aletinin sakladığı her alan, göremediğimiz bir bilgi demek.
    const diff = require(path.join(KOK, "ffmpeg-helper", "capcut", "draft-diff.js"));
    const yap = (ek) => ({ materials: { texts: [Object.assign({ id: "t1", content: JSON.stringify({ text: "x" }) }, ek)] } });
    for (const alan of ["font_path", "effect_id", "resource_id", "third_resource_id"]) {
      const r = diff.fark(yap({ [alan]: "a" }), yap({ [alan]: "b" }));
      esit(r.degisen.length, 1, alan + " görünmeli");
      dogru(r.degisen[0].yol.endsWith(alan), alan + " yolu doğru olmalı: " + r.degisen[0].yol);
    }
    // --genis bilerek daha çok eliyor; yalnızca fark okunamayacak kadar kalabalıksa açılır.
    esit(diff.fark(yap({ effect_id: "a" }), yap({ effect_id: "b" }), { genis: true }).degisen.length, 0);
  });

  await test("draft-diff: kimlikler tazelenirse fark PARÇALANMAZ", () => {
    // CapCut bazı kimlikleri her kayıtta yeniden üretiyor. Kimlik eşlemesi o durumda
    // "hepsi silindi + hepsi eklendi" der ve içerideki size 12 -> 20 farkına HİÇ inemez —
    // yani ölçmek istediğimiz şeyi tam da kaçırırız.
    const diff = require(path.join(KOK, "ffmpeg-helper", "capcut", "draft-diff.js"));
    const yap = (id, boyut) => ({ materials: { texts: [{ id, content: JSON.stringify({ styles: [{ size: boyut }] }) }] } });
    const r = diff.fark(yap("ESKI", 12), yap("YENI", 20));
    dogru(r.degisen.some((d) => d.yol.endsWith("size") && d.once === 12 && d.sonra === 20),
      "kimlik değişse de içerideki alan farkı görünmeli");
    esit(r.silinen.length, 0, "eleman silinmiş sayılmamalı");
    dogru(r.sirayaDusuldu.length > 0, "sıraya düşüldüğü BİLDİRİLMELİ — sessiz kabul olmamalı");
  });

  await test("altyazı preset bankası: metni preset adı olan kalıp seçilir", () => {
    // Preset'ler koddan üretilmiyor: CapCut'ta elle tasarlanmış örnek altyazılar klonlanıyor.
    // Şablondaki her örneğin METNİ preset anahtarının kendisi.
    const sablon = taslak.sablonOku();
    const banka = sablon.altyaziPresetleri;
    dogru(banka && typeof banka === "object", "banka okunmalı");
    for (const anahtar of Object.keys(banka)) {
      dogru(["classic", "youtube_bold", "documentary", "impact", "box", "minimal", "neon"].includes(anahtar),
        "yalnızca bilinen preset adları bankaya girmeli: " + anahtar);
    }
  });

  await test("bankada olmayan preset SESSİZCE varsayılana düşmez", () => {
    // Şablona henüz eklenmemiş bir preset istendiğinde iş durmuyor ama çağıran bunu
    // bilmeli — yoksa operatör "neden başka göründü" diye boşuna arar.
    const d = gecici();
    const plan = ornekPlan(d);
    plan.altyaziStili = { preset: "neon" };
    const r = taslak.projeUret({ ad: "preset_yok", plan, capcutKok: d });
    esit(r.istenenPreset, "neon");
    if (!taslak.sablonOku().altyaziPresetleri.neon) {
      esit(r.kullanilanPreset, null, "bulunamadı bilgisi taşınmalı");
    }
  });

  await test("altyazı stili değişince CapCut projesi GEÇERSİZLEŞİR", () => {
    // Stil draft'ı gerçekten değiştiriyor. İze girmezse operatör preset'i değiştirir,
    // proje "aynı girdi" sayılır ve ESKİ stille kalırdı.
    const taban = { gorselSayisi: 3, srt: "1\n00:00:00,000 --> 00:00:02,000\nmerhaba\n", scenePlan: null };
    const iz = (stil) => kimlik.hazirlikIzi({ ...taban, ayar: { genislik: 1920, yukseklik: 1080, fps: 30, altyaziStili: stil } });
    const a = iz({ preset: "classic", mode: "phrase" });
    dogru(iz({ preset: "neon", mode: "phrase" }) !== a, "preset değişimi ize girmeli");
    dogru(iz({ preset: "classic", mode: "active_word" }) !== a, "mod değişimi ize girmeli");
    dogru(iz({ preset: "classic", mode: "phrase", fontSize: 70 }) !== a, "boyut değişimi ize girmeli");
    dogru(iz({ preset: "classic", mode: "phrase", primaryColour: "&H000080FF" }) !== a, "renk değişimi ize girmeli");
    esit(iz({ preset: "classic", mode: "phrase" }), a, "aynı stil aynı iz");
  });

  await test("sürüm uyumu: MAJOR.MINOR.PATCH tutmuyorsa CapCut kullanılmaz", () => {
    const surum = require(path.join(KOK, "ffmpeg-helper", "capcut", "surum.js"));
    const sablon = { capcut_surum: "9.3.0" };
    dogru(surum.uyumDurumu({ sablon, kurulu: "9.3.0.3970" }).ok, "aynı major.minor.patch uyumlu");
    // Build numarası (9.3.0.3970'teki 3970) paketleme farkı, şemayı etkilemiyor.
    dogru(surum.uyumDurumu({ sablon, kurulu: "9.3.0.9999" }).ok, "build farkı alarm üretmemeli");
    // PATCH yok sayılmıyor: "patch şema değiştirmez" doğrulanmış bir CapCut sözleşmesi değil.
    // Yanlış alarmın bedeli bir turu FFmpeg'de geçirmek; kaçırılan alarmın bedeli tüm kredi
    // harcandıktan sonra açılmayan bir draft.
    dogru(!surum.uyumDurumu({ sablon, kurulu: "9.3.1" }).ok, "patch değişimi de şüpheli sayılmalı");
    dogru(!surum.uyumDurumu({ sablon, kurulu: "9.4.0" }).ok, "minor değişimi şema riski");
    dogru(!surum.uyumDurumu({ sablon, kurulu: "10.0.0" }).ok, "major değişimi şema riski");
    // Kararsız kalınan durumda hattı FFmpeg'e düşürmek daha büyük zarar olurdu; ama
    // "bilinmiyor" bilgisi çağırana taşınmalı, sessizce yutulmamalı.
    const okunamadi = surum.uyumDurumu({ sablon, kurulu: null });
    dogru(okunamadi.ok && okunamadi.bilinmiyor, "sürüm okunamazsa akış durmamalı ama bilinmiyor denmeli");
  });

  await test("sürüm onayı: kanarya açıldıysa guard susar", () => {
    // TAŞINABİLİRLİK. Yeni makinede CapCut sürümü farklı olunca hat sessizce FFmpeg'e
    // düşüyor: video yine biter ama yavaş, operatör sebebini fark etmez. Onay bunu çözüyor —
    // operatör kanarya projesini AÇIP gördükten sonra guard'a "bu sürüm çalışıyor" diyor.
    // "Muhtemelen uyumlu" değil, "açıldığı görüldü".
    const surum = require(path.join(KOK, "ffmpeg-helper", "capcut", "surum.js"));
    const sablon = { capcut_surum: "9.3.0" };
    // Onay MAKİNEYE ÖZEL: uyumDurumu onay dosyasını okuyor, test onu taklit ediyor.
    const uyumsuz = surum.uyumDurumu({ sablon, kurulu: "9.9.9", onayliMi: false });
    dogru(!uyumsuz.ok, "onay yokken uyumsuz sayılmalı");
    dogru(!/DİKKAT/.test(uyumsuz.mesaj), "enjekte sürümde kısayol/süreç ipucu (PowerShell) çalışmamalı");
    dogru(typeof surum.kisayolHedefleri === "function" && typeof surum.yanlisExeIpucu === "function");
    dogru(!uyumsuz.onayli);
  });

  await test("sürüm sıralaması sayısal: 10.1 > 9.3", () => {
    const surum = require(path.join(KOK, "ffmpeg-helper", "capcut", "surum.js"));
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "capps-"));
    // CapCut eski sürüm klasörlerini silmiyor; sözlük sırası "9.3" > "10.1" derdi.
    for (const ad of ["5.8.0.2216", "9.3.0.3970", "10.1.0.4100", "CapCut.exe"]) {
      fs.mkdirSync(path.join(d, ad), { recursive: true });
    }
    const eski = process.env.CAPCUT_SURUM; delete process.env.CAPCUT_SURUM;
    try { esit(surum.kuruluSurum(d), "10.1.0.4100"); }
    finally { if (eski !== undefined) process.env.CAPCUT_SURUM = eski; fs.rmSync(d, { recursive: true, force: true }); }
  });

  grup("CapCut şema yaması — şablon UI'sız yeni sürüme taşınır");

  const semaYama = require(path.join(KOK, "ffmpeg-helper", "capcut", "sema-yama.js"));
  const SABLON_GERCEK = path.join(KOK, "ffmpeg-helper", "capcut", "sablon");
  const kopyala = (k, h) => { fs.mkdirSync(h, { recursive: true }); for (const ad of fs.readdirSync(k)) { const a = path.join(k, ad), b = path.join(h, ad); if (fs.statSync(a).isDirectory()) kopyala(a, b); else fs.copyFileSync(a, b); } };
  const sablonDraft = () => JSON.parse(fs.readFileSync(path.join(SABLON_GERCEK, "draft_content.json"), "utf8"));
  const mtimeAyarla = (yol, ms) => fs.utimesSync(yol, new Date(ms), new Date(ms));
  // Sahte CapCut projesi: orijinal (bizim yazdığımız) + CapCut'ın yeniden yazdığı güncel hâl.
  const sahteProje = (kok, ad, { orijinal, guncel, orijinalAd = "draft_content.json.bak", t = Date.now() }) => {
    const d = path.join(kok, ad);
    fs.mkdirSync(path.join(d, "Timelines", "TL1"), { recursive: true });
    fs.writeFileSync(path.join(d, orijinalAd), JSON.stringify(orijinal), "utf8");
    mtimeAyarla(path.join(d, orijinalAd), t - 60000);
    fs.writeFileSync(path.join(d, "draft_content.json"), JSON.stringify(guncel), "utf8");
    mtimeAyarla(path.join(d, "draft_content.json"), t);
    for (const y of ["attachment_pc_common.json", "attachment_editing.json", "draft_settings", "draft_meta_info.json"]) {
      const kaynak = path.join(SABLON_GERCEK, y);
      if (fs.existsSync(kaynak)) { fs.copyFileSync(kaynak, path.join(d, y)); fs.copyFileSync(kaynak, path.join(d, "Timelines", "TL1", y)); }
    }
    return d;
  };

  await test("şema yaması: yalnız eklenen/silinen anahtar kuralları türetilir; sabit, uuid, kısmi, güvensiz ayrımı", () => {
    const eski = {
      version: 360000, new_version: "185.0.0",
      last_modified_platform: { app_version: "9.5.0", device_id: "aaaa", os: "windows" },
      materials: { videos: [{ id: "A", path: "x" }, { id: "B", path: "y" }], audios: [{ id: "C", eski_alan: 1 }], loudnesses: [{ id: "L1" }] },
      tracks: [{ segments: [{ id: "S1", extra_material_refs: ["L1"] }, { id: "S2", extra_material_refs: ["L1"] }] }],
    };
    const yeni = JSON.parse(JSON.stringify(eski));
    yeni.new_version = "189.0.0";
    yeni.last_modified_platform = { app_version: "9.6.0", device_id: "bbbb", os: "windows" };
    yeni.materials.ai_generate_holders = [];
    for (const v of yeni.materials.videos) v.is_video_copilot_aigc_content = false;
    delete yeni.materials.audios[0].eski_alan;
    yeni.materials.audios[0].aigc_audio_type = "none";
    yeni.materials.loudnesses[0].id = "L9";                       // CapCut her kayıtta yeniler → değer değişimi, kural değil
    yeni.tracks[0].segments[0].extra_material_refs = ["L9"];
    yeni.tracks[0].segments[1].extra_material_refs = ["L9"];
    yeni.tracks[0].segments[0].render_id = "0F3A5C1B-1111-4AAA-8BBB-0123456789AB";   // farklı uuid'ler → uuid kuralı
    yeni.tracks[0].segments[1].render_id = "1F3A5C1B-2222-4AAA-8BBB-0123456789AB";
    yeni.tracks[0].segments[0].sadece_birinde = 1;                 // kısmi → atlanır

    const yama = semaYama.yamaTuret(eski, yeni);
    const kural = (yol) => yama.kurallar.find((k) => k.yol === yol);
    esit(JSON.stringify(kural("materials").ekle.ai_generate_holders), JSON.stringify({ sabit: [] }));
    esit(JSON.stringify(kural("materials.videos[]").ekle.is_video_copilot_aigc_content), JSON.stringify({ sabit: false }));
    esit(JSON.stringify(kural("materials.audios[]").ekle.aigc_audio_type), JSON.stringify({ sabit: "none" }));
    esit(JSON.stringify(kural("materials.audios[]").sil), JSON.stringify(["eski_alan"]));
    esit(JSON.stringify(kural("tracks[].segments[]").ekle.render_id), JSON.stringify({ uuid: true }));
    dogru(!kural("materials.loudnesses[]"), "değer değişimi kural üretmemeli");
    dogru(!kural("tracks[].segments[]").ekle.extra_material_refs, "değişen diziler kural değil");
    dogru(yama.atlanan.some((a) => a.alan === "sadece_birinde"), "kısmi ekleme atlanmalı: " + JSON.stringify(yama.atlanan));
    esit(yama.guvensiz.length, 0);
    esit(yama.surum.new_version, "189.0.0"); esit(yama.surum.app_version, "9.6.0");
    dogru(!("device_id" in yama.platform), "makine kimliği taşınmamalı");

    // Şablona uygula: var olan anahtara dokunmaz, uuid'ler yeni ve birbirinden farklı.
    const sablon = { new_version: "185.0.0", last_modified_platform: { app_version: "9.5.0", device_id: "0000" },
      materials: { videos: [{ id: "V", is_video_copilot_aigc_content: true }], audios: [{ id: "A", eski_alan: 7 }] },
      tracks: [{ segments: [{ id: "T1" }, { id: "T2" }] }] };
    const r = semaYama.yamaUygula(sablon, yama);
    esit(r.draft.materials.videos[0].is_video_copilot_aigc_content, true, "var olan değer korunmalı");
    esit(r.draft.materials.audios[0].aigc_audio_type, "none");
    dogru(!("eski_alan" in r.draft.materials.audios[0]), "silinen alan kalkmalı");
    esit(JSON.stringify(r.draft.materials.ai_generate_holders), "[]");
    const [u1, u2] = r.draft.tracks[0].segments.map((s) => s.render_id);
    dogru(/^[0-9A-F-]{36}$/.test(u1) && u1 !== u2, "uuid'ler üretilmeli ve farklı olmalı");
    esit(r.draft.new_version, "189.0.0"); esit(r.draft.last_modified_platform.app_version, "9.6.0");
    esit(r.draft.last_modified_platform.device_id, "0000", "şablonun kimliği korunmalı");
    dogru(r.surumDegisti && r.uygulanan >= 5);
    esit(r.eslesmeyen.length, 0);

    // Güvensiz: sabit olmayan, uuid olmayan ekleme → yama üretilmez.
    const yeni2 = JSON.parse(JSON.stringify(eski));
    yeni2.materials.videos[0].hash = "abc"; yeni2.materials.videos[1].hash = "def";
    dogru(semaYama.yamaTuret(eski, yeni2).guvensiz.some((g) => g.alan === "hash"), "değişken değerli ekleme güvensiz");
  });

  await test("şema yaması gerçek veri: 9.5 şablonundan 9.6 kuralları türer, uygulanınca anahtar kümesi birebir", () => {
    // test/veri/capcut-sablon-9.5.json: 9.5.0 ile çıkarılmış şablon (git 246f659^); sablon/ 9.6.0.
    const eski = JSON.parse(fs.readFileSync(path.join(KOK, "test", "veri", "capcut-sablon-9.5.json"), "utf8"));
    const yeni = sablonDraft();
    const yama = semaYama.yamaTuret(eski, yeni);
    esit(yama.guvensiz.length, 0, "9.5→9.6 geçişi güvensiz kural içermemeli: " + JSON.stringify(yama.guvensiz));
    const videoKurali = yama.kurallar.find((k) => k.yol === "materials.videos[]");
    dogru(videoKurali && "is_video_copilot_aigc_content" in videoKurali.ekle, "ölçülen 9.6 alanı kuralda olmalı");
    esit(yama.surum.new_version, yeni.new_version);
    const r = semaYama.yamaUygula(eski, yama);
    const ka = semaYama.anahtarKumesi(r.draft), kb = semaYama.anahtarKumesi(yeni);
    const eksik = [...kb].filter((k) => !ka.has(k)), fazla = [...ka].filter((k) => !kb.has(k));
    esit(eksik.length + fazla.length, 0, "eksik: " + eksik.join(",") + " fazla: " + fazla.join(","));
  });

  await test("şema yaması uçtan uca: göç → guard susar → CapCut doğrular → ikinci tur", () => {
    const kok = gecici();                                  // sahte CapCut proje klasörü
    const sablonDizin = path.join(gecici(), "sablon");
    const yedekDizin = path.join(gecici(), "yedek");
    kopyala(SABLON_GERCEK, sablonDizin);
    const surumOnce = JSON.parse(fs.readFileSync(path.join(sablonDizin, "SURUM.json"), "utf8"));

    // Kaynak çift yokken açık sebep (ve ipucu çağıranda).
    const yok = semaYama.sablonuYamala({ capcutKok: kok, sablonDizin, yedekDizin, kurulu: "9.7.0.5000" });
    dogru(!yok.ok && /kaynak çift yok/.test(yok.sebep), JSON.stringify(yok));

    // 1) GÖÇ: bizim 9.6 draft'ımızı CapCut 9.7 yeniden yazmış (yeni alan + sürüm damgası).
    const orijinal = sablonDraft();
    const guncel = JSON.parse(JSON.stringify(orijinal));
    guncel.new_version = "191.0.0";
    guncel.last_modified_platform.app_version = "9.7.0";
    for (const v of guncel.materials.videos) v.yeni_97_alani = { a: 1 };
    guncel.materials.yeni_97_listesi = [];
    sahteProje(kok, "p1", { orijinal, guncel, t: Date.now() - 5000 });
    const goc = semaYama.sablonuYamala({ capcutKok: kok, sablonDizin, yedekDizin, kurulu: "9.7.0.5000" });
    dogru(goc.ok && goc.degisiklik && goc.tur === "goc", JSON.stringify(goc));
    esit(goc.kaynak, "p1");
    const yamali = JSON.parse(fs.readFileSync(path.join(sablonDizin, "draft_content.json"), "utf8"));
    esit(yamali.new_version, "191.0.0");
    dogru(yamali.materials.videos.every((v) => v.yeni_97_alani && v.yeni_97_alani.a === 1), "yeni alan tüm video materyallerine girmeli");
    esit(JSON.stringify(yamali.materials.yeni_97_listesi), "[]");
    esit(yamali.materials.videos.length, orijinal.materials.videos.length, "şablonun kalıpları korunmalı");
    const surumSonra = JSON.parse(fs.readFileSync(path.join(sablonDizin, "SURUM.json"), "utf8"));
    esit(surumSonra.capcut_surum, "9.7.0"); esit(surumSonra.draft_new_version, "191.0.0");
    esit(surumSonra.yama.eski_surum, surumOnce.capcut_surum); esit(surumSonra.yama.dogrulandi, false);
    dogru(fs.existsSync(path.join(goc.yedek, "draft_content.json")), "eski şablon yedeklenmeli");
    dogru(!fs.readFileSync(path.join(sablonDizin, "draft_content.json"), "utf8").includes(os.homedir()), "kişisel yol kalmamalı");
    const surum = require(path.join(KOK, "ffmpeg-helper", "capcut", "surum.js"));
    dogru(surum.uyumDurumu({ sablon: surumSonra, kurulu: "9.7.0.5000" }).ok, "yamadan sonra guard susmalı");

    // 2) DOĞRULAMA: yamalı şablondan kurulan proje CapCut'ta açılmış, yeniden yazılan hâl aynı.
    sahteProje(kok, "p2", { orijinal: yamali, guncel: yamali, orijinalAd: semaYama.KAYNAK_KOPYA, t: Date.now() - 2000 });
    const dogrulama = semaYama.sablonuYamala({ capcutKok: kok, sablonDizin, yedekDizin, kurulu: "9.7.0.5000" });
    dogru(dogrulama.ok && !dogrulama.degisiklik && dogrulama.dogrulandi && dogrulama.tur === "dogrulama", JSON.stringify(dogrulama));
    esit(JSON.parse(fs.readFileSync(path.join(sablonDizin, "SURUM.json"), "utf8")).yama.dogrulandi, true);

    // 3) İKİNCİ TUR: CapCut doğrulamada bir alan daha eklediyse aynı makineyle uygulanır.
    const guncel2 = JSON.parse(JSON.stringify(yamali));
    for (const t of guncel2.materials.texts) t.ikinci_tur = 0;
    sahteProje(kok, "p3", { orijinal: yamali, guncel: guncel2, orijinalAd: semaYama.KAYNAK_KOPYA, t: Date.now() });
    const tur2 = semaYama.sablonuYamala({ capcutKok: kok, sablonDizin, yedekDizin, kurulu: "9.7.0.5000" });
    dogru(tur2.ok && tur2.degisiklik && tur2.tur === "dogrulama", JSON.stringify(tur2));
    const son = JSON.parse(fs.readFileSync(path.join(sablonDizin, "draft_content.json"), "utf8"));
    dogru(son.materials.texts.every((t) => t.ikinci_tur === 0), "ikinci tur alanı girmeli");

    // Güvensiz kaynak: değişken değerli ekleme → yama yapılmaz, şablon dokunulmaz.
    const sonMetin = fs.readFileSync(path.join(sablonDizin, "draft_content.json"), "utf8");
    const guncel3 = JSON.parse(JSON.stringify(son));
    guncel3.materials.videos.forEach((v, i) => { v.sayac = i; });
    sahteProje(kok, "p4", { orijinal: son, guncel: guncel3, orijinalAd: semaYama.KAYNAK_KOPYA, t: Date.now() + 1000 });
    const red = semaYama.sablonuYamala({ capcutKok: kok, sablonDizin, yedekDizin, kurulu: "9.7.0.5000" });
    dogru(!red.ok && /güvensiz/.test(red.sebep), JSON.stringify(red));
    esit(fs.readFileSync(path.join(sablonDizin, "draft_content.json"), "utf8"), sonMetin, "güvensiz yama şablona dokunmamalı");
  });

  await test("otomatik bakım: uyumluysa ve yama yoksa dokunmaz; uyumsuzda ipucu taşır", () => {
    const sablonDizin = path.join(gecici(), "sablon");
    kopyala(SABLON_GERCEK, sablonDizin);
    const bos = gecici();
    esit(semaYama.otomatikBakim({ uyum: { ok: true, bilinmiyor: false, kurulu: "9.6.0.1" }, capcutKok: bos, sablonDizin }).yapildi, false);
    const b = semaYama.otomatikBakim({ uyum: { ok: false, bilinmiyor: false, kurulu: "9.7.0.1" }, capcutKok: bos, sablonDizin });
    dogru(!b.yapildi && /OTOMATİK YAMA/.test(b.ipucu) && /kaynak çift yok/.test(b.sebep), JSON.stringify(b));
    esit(semaYama.otomatikBakim({ uyum: { ok: true, bilinmiyor: true, kurulu: null } }).yapildi, false);
  });

  await test("üretilen projede dokunulmamış kopya durur (yama kaynağı)", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "kopya", plan: ornekPlan(d), capcutKok: d });
    const kopya = path.join(r.klasor, taslak.KAYNAK_KOPYA);
    dogru(fs.existsSync(kopya), "draft_content.ytp.json yazılmalı");
    esit(fs.readFileSync(kopya, "utf8"), fs.readFileSync(path.join(r.klasor, "draft_content.json"), "utf8"), "birebir kopya");
  });

  await test("medya kirası: CapCut klasörü 48 saatlik temizlikte SİLİNMEZ", () => {
    // CapCut draft'ı görsellere MUTLAK YOLLA bakıyor. Klasör silinirse operatörün elindeki
    // proje sessizce bozulur ve sebebi anlaşılmaz. FFmpeg yolunda böyle bir bağ yok.
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "kira-"));
    const eski = Date.now() - 72 * 60 * 60 * 1000;   // 48 saatlik sınırın ötesinde
    const kur = (ad, meta) => {
      const d = path.join(kok, ad);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, "meta.json"), JSON.stringify(meta));
      fs.writeFileSync(path.join(d, "img_0000.jpg"), "x");
      fs.utimesSync(d, eski / 1000, eski / 1000);
      return d;
    };
    const kiraliCapcut = kur("a".repeat(32), { motor: "capcut", projeAdi: "p1", kiraSonu: Date.now() + 60000 });
    const kirasiDolmus = kur("b".repeat(32), { motor: "capcut", projeAdi: "p2", kiraSonu: Date.now() - 60000 });
    const ffmpegIsi = kur("c".repeat(32), { motor: "ffmpeg", jobId: "j" });

    const eskiDir = process.env.YUKLEME_DIR;
    process.env.YUKLEME_DIR = kok;
    try {
      delete require.cache[require.resolve(path.join(KOK, "ffmpeg-helper", "server.js"))];
      const srv = require(path.join(KOK, "ffmpeg-helper", "server.js"));
      srv._test.eskiYuklemeleriTemizle();
      dogru(fs.existsSync(kiraliCapcut), "kirası SÜREN CapCut medyası korunmalı");
      dogru(!fs.existsSync(kirasiDolmus), "kirası DOLAN CapCut medyası temizlenmeli");
      dogru(!fs.existsSync(ffmpegIsi), "FFmpeg işinde kira yok: eski klasör temizlenmeli");
    } finally {
      if (eskiDir === undefined) delete process.env.YUKLEME_DIR; else process.env.YUKLEME_DIR = eskiDir;
      delete require.cache[require.resolve(path.join(KOK, "ffmpeg-helper", "server.js"))];
      fs.rmSync(kok, { recursive: true, force: true });
    }
  });

  await test("proje adı CapCut'ın 45 karakter sınırına sığar", () => {
    // ÖLÇÜLDÜ: CapCut export dosya adını 45 karakterde kesiyor. 57 karakterlik proje adı
    // diskte "...horen_.mp4" olarak çıktı — kesilen kısımda KİMLİK vardı. Yani ad alanı
    // koruması yok oluyor: benzer başlıklı iki iş aynı dosya adını üretir.
    const uzun = "Was Erdbeben-Retter unter den Trümmern hören das ist wirklich unglaublich";
    const ad = kimlik.projeAdi("a".repeat(32), uzun);
    dogru(ad.length <= 45, "CapCut sınırına sığmalı: " + ad.length);
    dogru(ad.endsWith("_aaaaaaaa"), "kimlik KESİLMEMELİ: " + ad);
    // Farklı işler, aynı uzun başlık → adlar yine ayrışmalı.
    dogru(kimlik.projeAdi("b".repeat(32), uzun) !== ad, "kimlik ad alanını korumalı");
  });

  await test("izleyici KESİLMİŞ export adını da tanır", () => {
    const izle = require(path.join(KOK, "ffmpeg-helper", "capcut", "export-izle.js"));
    const proje = "was_erdbeben_retter_unter_den_trummern_horen_das_6f5390b1";
    // Gerçek olay: operatör export aldı, dosya diskte duruyordu ama adı kesik olduğu için
    // izleyici bulamadı ve iş "export bekleniyor"da kaldı — 1 GB'lık dosya boşa gitti.
    dogru(izle.adEsleseniAyikla("was_erdbeben_retter_unter_den_trummern_horen_.mp4", proje), "kesik ad");
    dogru(izle.adEsleseniAyikla(proje + ".mp4", proje), "tam ad");
    dogru(izle.adEsleseniAyikla(proje + " (1).mp4", proje), "CapCut kopya eki");
    // Yanlış eşleşme riski: önek çok kısaysa reddedilir. Ayrıca eşleşen dosya tazelik,
    // çözünürlük, fps ve SÜRE denetiminden de geçmek zorunda.
    dogru(!izle.adEsleseniAyikla("was_.mp4", proje), "çok kısa önek kabul edilmemeli");
    // Önek eşleşmesi YALNIZCA eski uzun adlar için. Yeni adlar 40 karakter tavanıyla
    // üretiliyor ve CapCut onları kesmiyor; orada önek kabul etmek kazanılmış ad alanı
    // korumasını sebepsiz gevşetirdi.
    const kisa = "was_erdbeben_retter_unter_den_t_6f5390b1";      // 40 karakter, yeni biçim
    dogru(kisa.length <= 45, "yeni ad zaten sınırın altında");
    dogru(izle.adEsleseniAyikla(kisa + ".mp4", kisa), "tam ad yine eşleşmeli");
    dogru(!izle.adEsleseniAyikla("was_erdbeben_retter_u.mp4", kisa),
      "kesilmesi mümkün olmayan adda önek KABUL EDİLMEMELİ");
    dogru(!izle.adEsleseniAyikla("baska_bir_video.mp4", proje), "alakasız dosya");
    dogru(!izle.adEsleseniAyikla(proje + "_ekstra.mp4", proje), "proje adından UZUN ad önek değildir");
  });

  await test("proje adı BAŞLIKTAN türer, sonda kimlik kalır", () => {
    const isId = "a".repeat(32);
    const ad = kimlik.projeAdi(isId, "Bir Şehrin Çöküşü: 1923'te Ne Oldu?");
    dogru(ad.startsWith("bir_sehrin_cokusu_1923"), "başlık okunur olmalı: " + ad);
    dogru(ad.endsWith("_" + isId.slice(0, 8)), "ad alanı koruması için kimlik kalmalı: " + ad);
    dogru(/^[a-z0-9_]+$/.test(ad), "dosya adı güvenli olmalı: " + ad);
    esit(kimlik.projeAdi(isId, ""), "ytp_" + isId, "başlık yoksa eski ada düşer");
    dogru(kimlik.projeAdi(isId, "Ayni Baslik") !== kimlik.projeAdi("b".repeat(32), "Ayni Baslik"),
      "aynı başlıklı iki iş çakışmamalı");
  });

  await test("KISA cue animasyonu DÜŞÜRÜR (animasyon segmentten uzunsa)", () => {
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    // 10 ms: makul HER animasyon süresinden kısa. Eşiği şablondan hesaplamaya çalışmak
    // kırılgandı (şablondaki her metnin animasyonu farklı olabiliyor, klonlanan hangisiyse
    // eşik o). Sınanan kural "animasyon segmentten uzunsa düşer" — bu cue onu her şablonda
    // tetikler.
    plan.altyazilar = [{ bas: 0, son: 0.01, metin: "kisa cue", vurgu: [0, 4] }];
    const animUs = (taslak.sablonOku().draft.materials.material_animations || [])
      .reduce((t, m) => t + (m.animations || []).length, 0);
    const r = taslak.projeUret({ ad: "anim_kisa", plan, capcutKok: d });
    if (!animUs) return;                       // şablonda animasyon yoksa sınanacak şey yok
    esit(r.animasyonDusen, 1, "kısa cue'da animasyon düşürülmeli");
    esit(animasyonRefleri(draftOku(r), 0).length, 0, "animasyon referansı kalmamalı");
  });

  // Sözleşme TEK kaynaktan okunuyor: plan.altyaziStili.animation + .mode. Ayrı bir
  // altyaziAnimasyonu bayrağı ikinci bir doğruluk kaynağı yaratıyordu.
  const animasyonDurumu = (ad, stil) => {
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyaziStili = stil;
    plan.altyazilar = [{ bas: 0, son: 5, metin: "yeterince uzun cue" }];
    const r = taslak.projeUret({ ad, plan, capcutKok: d });
    return animasyonRefleri(draftOku(r), 0).length;
  };

  await test("animasyon: phrase + none → animasyon YOK", () => {
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    esit(animasyonDurumu("anim_p_none", { preset: "classic", animation: "none", mode: "phrase" }), 0);
  });

  await test("animasyon: phrase + fade → native kalıp KORUNUR", () => {
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    dogru(animasyonDurumu("anim_p_fade", { preset: "classic", animation: "fade", mode: "phrase" }) > 0,
      "fade istendiğinde şablonun native animasyonu kalmalı");
  });

  await test("animasyon: active_word + fade → yine animasyon YOK", () => {
    // En kritik dal. Fizik guard'ı bunu YAKALAMAZ: 100+67 = 167 ms, kelime segmenti ~350 ms.
    // Her kelime ayrı segment olduğu için animasyon her kelimede yeniden oynar ve karaoke
    // yerine titreyen bir cümle çıkar. FFmpeg tarafı da active_word'de fade'i kapatıyor.
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    esit(animasyonDurumu("anim_aw_fade", { preset: "classic", animation: "fade", mode: "active_word" }), 0);
  });

  await test("animasyon: active_word + none → animasyon YOK", () => {
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    esit(animasyonDurumu("anim_aw_none", { preset: "classic", animation: "none", mode: "active_word" }), 0);
  });

  await test("animasyon: fade istense bile cue KISAysa düşer (fizik)", () => {
    // Semantik kural fiziği kapsamıyor: sözleşme "fade" dese de animasyon segmentten
    // uzunsa oynayamaz. İki kural ayrı sebeplerle var.
    if (!(taslak.sablonOku().draft.materials.material_animations || []).length) return;
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyaziStili = { preset: "classic", animation: "fade", mode: "phrase" };
    plan.altyazilar = [{ bas: 0, son: 0.01, metin: "kisacik" }];
    const r = taslak.projeUret({ ad: "anim_kisa_fade", plan, capcutKok: d });
    esit(animasyonRefleri(draftOku(r), 0).length, 0, "segmentten uzun animasyon düşmeli");
    esit(r.animasyonDusen, 1);
  });

  await test("düşürülen animasyon materyali de yazılmıyor (yetim materyal kalmasın)", () => {
    const d = gecici();
    const plan = ornekPlan(d, { altyazi: 0 });
    plan.altyazilar = [{ bas: 0, son: 0.3, metin: "kisa" }];
    const r = taslak.projeUret({ ad: "anim_yetim", plan, capcutKok: d });
    const draft = draftOku(r);
    const mevcut = new Set();
    for (const liste of Object.values(draft.materials)) {
      if (Array.isArray(liste)) for (const o of liste) if (o && o.id) mevcut.add(o.id);
    }
    const eksik = [];
    for (const t of draft.tracks) for (const seg of t.segments) {
      for (const ref of seg.extra_material_refs || []) if (!mevcut.has(ref)) eksik.push(ref);
    }
    esit(eksik.length, 0, "referans bütünlüğü korunmalı");
  });

  grup("capcut — export yakalama ve doğrulama");

  // CapCut'ın headless render API'si yok: operatör Export'a basıyor, biz çıktıyı proje adından
  // yakalıyoruz. İki tehlike var — yanlış dosyayı almak ve yarım yazılmış dosyayı almak.
  const sahteVideo = (bilgi) => ({
    streams: [
      { codec_type: "video", width: bilgi.w ?? 1920, height: bilgi.h ?? 1080, r_frame_rate: (bilgi.fps ?? 30) + "/1" },
      ...(bilgi.sessiz ? [] : [{ codec_type: "audio" }]),
    ],
    format: { duration: String(bilgi.sure ?? 300) },
  });
  const beklenen = { genislik: 1920, yukseklik: 1080, fps: 30, sure: 300 };

  await test("doğru çıktı kabul edilir", () => {
    esit(exportIzle.ciktiyiDenetle(sahteVideo({}), beklenen), []);
  });

  await test("720p export REDDEDİLİR (CapCut varsayılanı 720p'ye düşürüyor)", () => {
    const h = exportIzle.ciktiyiDenetle(sahteVideo({ w: 1280, h: 720 }), beklenen);
    esit(h.length, 1);
    dogru(h[0].includes("1280x720"), "hata çözünürlüğü söylemeli: " + h[0]);
  });

  await test("yanlış fps reddedilir", () => {
    dogru(exportIzle.ciktiyiDenetle(sahteVideo({ fps: 25 }), beklenen).length === 1);
    esit(exportIzle.ciktiyiDenetle(sahteVideo({ fps: 30.2 }), beklenen), [], "küçük sapma tolere edilmeli");
  });

  await test("süre tutmuyorsa reddedilir — kuyrukta YANLIŞ projeyi export etmenin tek belirtisi", () => {
    // Ad, çözünürlük ve fps tutar ama süre tutmaz: operatör başka işin projesini export etmiştir.
    const h = exportIzle.ciktiyiDenetle(sahteVideo({ sure: 412 }), beklenen);
    esit(h.length, 1);
    dogru(h[0].includes("süre"), h[0]);
    esit(exportIzle.ciktiyiDenetle(sahteVideo({ sure: 300.4 }), beklenen), [], "±0,5 sn tolere edilmeli");
  });

  await test("ses akışı yoksa reddedilir", () => {
    const h = exportIzle.ciktiyiDenetle(sahteVideo({ sessiz: true }), beklenen);
    esit(h, ["ses akışı yok"]);
  });

  await test("çıktı adı: ' (1)' ekli kopya da bulunur, EN YENİSİ kazanır", () => {
    const d = gecici();
    const eski = path.join(d, "ytp_abc.mp4");
    const yeni = path.join(d, "ytp_abc (1).mp4");
    fs.writeFileSync(eski, Buffer.alloc(10));
    fs.writeFileSync(yeni, Buffer.alloc(20));
    const gecmis = new Date(Date.now() - 60_000);
    fs.utimesSync(eski, gecmis, gecmis);
    const bulunan = exportIzle.ciktiBul("ytp_abc", [d]);
    esit(path.basename(bulunan.dosya), "ytp_abc (1).mp4", "CapCut aynı adda dosya varsa (1) ekliyor");
  });

  await test("başka projenin dosyası yakalanmaz", () => {
    const d = gecici();
    fs.writeFileSync(path.join(d, "ytp_baskasi.mp4"), Buffer.alloc(10));
    esit(exportIzle.ciktiBul("ytp_abc", [d]), null);
  });

  await test("boyut sabitlenmeden doğrulamaya geçilmez (yarım yazılmış dosya)", async () => {
    const d = gecici();
    const dosya = path.join(d, "ytp_yaz.mp4");
    fs.writeFileSync(dosya, Buffer.alloc(100));
    const probe = async () => sahteVideo({});
    const sonra = Date.now() + 5000;   // dosya durağanlaşmış say
    const sor = (onceki) => exportIzle.durumSorgula({ projeAdi: "ytp_yaz", beklenen, ekKlasorler: [d], ffprobeJson: probe, onceki, simdi: sonra });
    const ilk = await sor(null);
    esit(ilk.durum, "yaziliyor", "ilk görüşte doğrulama yapılmamalı");
    fs.writeFileSync(dosya, Buffer.alloc(200));   // hâlâ yazılıyor
    const ikinci = await sor(ilk.iz);
    esit(ikinci.durum, "yaziliyor", "boyut değiştiyse hâlâ yazılıyor");
    const ucuncu = await sor(ikinci.iz);
    esit(ucuncu.durum, "hazir", "boyut sabitlenince doğrulanır");
  });

  await test("boyut aynı ama dosya AZ ÖNCE yazılmışsa hâlâ 'yazılıyor'", async () => {
    // Çağıran hızlı yoklarsa iki ölçüm arasında dosya büyümemiş görünebilir; yine de bitmemiş
    // olabilir. Endpoint çağıranın yoklama sıklığına güvenmemeli.
    const d = gecici();
    const dosya = path.join(d, "ytp_taze.mp4");
    fs.writeFileSync(dosya, Buffer.alloc(100));
    const iz = { dosya, boyut: 100 };
    const r = await exportIzle.durumSorgula({ projeAdi: "ytp_taze", beklenen, ekKlasorler: [d], ffprobeJson: async () => sahteVideo({}), onceki: iz });
    esit(r.durum, "yaziliyor", "durağanlık şartı sağlanmadan hazır denmemeli");
  });

  await test("ESKİ export yeni işin çıktısı sanılmaz (tazelik kontrolü)", async () => {
    // Aynı iş ikinci kez CapCut'a gönderildiğinde önceki turun dosyası hâlâ diskte: adı,
    // çözünürlüğü, fps'i ve süresi birebir tutar. Tazelik kontrolü olmasa watcher operatör
    // Export'a hiç basmadan "hazır" derdi.
    const d = gecici();
    const dosya = path.join(d, "ytp_eski.mp4");
    fs.writeFileSync(dosya, Buffer.alloc(100));
    const gecmis = new Date(Date.now() - 24 * 60 * 60 * 1000);   // dünkü export
    fs.utimesSync(dosya, gecmis, gecmis);
    const projeUretildi = Date.now();

    esit(exportIzle.ciktiBul("ytp_eski", [d], projeUretildi), null, "eski dosya aday sayılmamalı");
    const r = await exportIzle.durumSorgula({
      projeAdi: "ytp_eski", beklenen, ekKlasorler: [d],
      ffprobeJson: async () => sahteVideo({}), onceki: null, enErkenMtime: projeUretildi,
    });
    esit(r.durum, "bekleniyor", "proje yeniden üretildiyse eski çıktı yok sayılmalı");

    // Aynı dosya YENİ tarihle yazılırsa kabul edilir.
    fs.writeFileSync(dosya, Buffer.alloc(100));
    const iz = { dosya, boyut: 100 };
    const r2 = await exportIzle.durumSorgula({
      projeAdi: "ytp_eski", beklenen, ekKlasorler: [d], ffprobeJson: async () => sahteVideo({}),
      onceki: iz, enErkenMtime: projeUretildi, simdi: Date.now() + 5000,
    });
    esit(r2.durum, "hazir", "yeni export kabul edilmeli");
  });

  await test("adı farklı kaydedilen export, proje sonrası tek aday süre/çözünürlük/fps tutarsa kabul edilir", async () => {
    // Jacob: operatör export'u başka adla masaüstüne kaydetti, iş "export bekleniyor"da kaldı.
    const d = gecici();
    const projeUretildi = Date.now() - 60000;
    const dosya = path.join(d, "jacob final kesin son.mp4");
    fs.writeFileSync(dosya, Buffer.alloc(100));
    const sor = (ek = {}) => exportIzle.durumSorgula({ projeAdi: "ytp_jacob", beklenen, ekKlasorler: [d], ffprobeJson: async () => sahteVideo({}), onceki: null, enErkenMtime: projeUretildi, simdi: Date.now() + 5000, ...ek });
    const r = await sor();
    esit(r.durum, "hazir", "ad eşleşmese de tek geçerli aday kabul edilmeli");
    dogru(r.adEslesmedi === true && r.dosya === dosya, JSON.stringify(r));
    // enErkenMtime yoksa adsız arama YAPILMAZ (başka işin videosu yakalanmasın).
    esit((await sor({ enErkenMtime: 0 })).durum, "bekleniyor");
    // Süresi tutmayan aday elenir.
    esit((await exportIzle.durumSorgula({ projeAdi: "ytp_jacob", beklenen, ekKlasorler: [d], ffprobeJson: async () => sahteVideo({ sure: 999 }), onceki: null, enErkenMtime: projeUretildi, simdi: Date.now() + 5000 })).durum, "bekleniyor");
    // İki aday birden geçerse hangisi bu işin bilinemez: kabul edilmez, adaylar raporlanır.
    fs.writeFileSync(path.join(d, "baska export.mp4"), Buffer.alloc(100));
    const belirsiz = await sor();
    esit(belirsiz.durum, "bekleniyor");
    esit((belirsiz.belirsizAdaylar || []).length, 2);
  });

  await test("iki motor aynı jobId için AYRI kimlik üretir", () => {
    // Aynı kimlik iki motorun aynı iş klasörünü ve meta.json'unu paylaşması demekti.
    const ffmpegIsId = require("node:crypto").createHash("sha256").update("job_1").digest("hex").slice(0, 32);
    dogru(kimlik.isIdUret("job_1") !== ffmpegIsId, "CapCut kendi ad alanında olmalı");
    esit(kimlik.isIdUret("job_1"), kimlik.isIdUret("job_1"), "aynı iş aynı kimliği vermeli");
    dogru(kimlik.isIdUret("job_1") !== kimlik.isIdUret("job_2"));
    esit(kimlik.projeAdi(kimlik.isIdUret("job_1")).startsWith("ytp_"), true);
  });

  await test("hazırlık izi: CapCut'ı ilgilendirmeyen değişiklikler izi DEĞİŞTİRMEZ", () => {
    // İz tüm `ayar` nesnesini kapsasaydı exportKlasorleri ya da FFmpeg'e özgü preset/crf
    // değişince operatör CapCut'ta hazır duran projeyi yeniden üretilmiş bulurdu.
    const temel = {
      gorselSayisi: 3,
      srt: "1\n00:00:00,000 --> 00:00:02,000\nbir\n",
      scenePlan: { scenePlanVersion: 2, plan: [{ imageIndex: 0, cueStart: 0, cueEnd: 2, reason: "acilis" }] },
      ayar: { genislik: 1920, yukseklik: 1080, fps: 30 },
    };
    const iz = kimlik.hazirlikIzi(temel);
    esit(kimlik.hazirlikIzi(temel), iz, "aynı girdi aynı iz");
    esit(kimlik.hazirlikIzi({ ...temel, ayar: { ...temel.ayar, exportKlasorleri: ["C:/bir"] } }), iz,
      "export klasörü izi değiştirmemeli");
    esit(kimlik.hazirlikIzi({ ...temel, ayar: { ...temel.ayar, preset: "veryfast", crf: 18, zoomRenk: "rgb" } }), iz,
      "FFmpeg ayarları izi değiştirmemeli");
    // Scene plan'ın tanısal alanları zamanlamayı belirlemiyor; değişince proje geçersizleşmemeli.
    esit(kimlik.hazirlikIzi({
      ...temel,
      scenePlan: { scenePlanVersion: 2, plan: [{ imageIndex: 0, cueStart: 0, cueEnd: 2, reason: "BAŞKA GEREKÇE", visualSubject: "x" }] },
    }), iz, "scene plan'ın tanısal alanları izi değiştirmemeli");
  });

  await test("hazırlık izi: draft'ı ETKİLEYEN her girdi izi değiştirir", () => {
    const temel = {
      gorselSayisi: 3,
      srt: "1\n00:00:00,000 --> 00:00:02,000\nbir\n",
      scenePlan: { scenePlanVersion: 2, plan: [{ imageIndex: 0, cueStart: 0, cueEnd: 2 }] },
      ayar: { genislik: 1920, yukseklik: 1080, fps: 30 },
    };
    const iz = kimlik.hazirlikIzi(temel);
    const farkli = (yama) => kimlik.hazirlikIzi({ ...temel, ...yama });
    dogru(farkli({ gorselSayisi: 4 }) !== iz, "görsel sayısı");
    dogru(farkli({ srt: "1\n00:00:00,000 --> 00:00:03,000\nbir\n" }) !== iz, "altyazı zamanı (sahne süreleri buradan türüyor)");
    dogru(farkli({ srt: "1\n00:00:00,000 --> 00:00:02,000\niki\n" }) !== iz, "altyazı metni");
    dogru(farkli({ scenePlan: { scenePlanVersion: 2, plan: [{ imageIndex: 1, cueStart: 0, cueEnd: 2 }] } }) !== iz, "scene plan eşleştirmesi");
    dogru(farkli({ scenePlan: null }) !== iz, "scene plan kaldırıldı");
    dogru(farkli({ ayar: { ...temel.ayar, fps: 25 } }) !== iz, "fps");
    dogru(farkli({ ayar: { ...temel.ayar, genislik: 1280, yukseklik: 720 } }) !== iz, "çözünürlük");
  });

  await test("tazelik payı dosya sistemi kaymasını tolere eder", () => {
    const d = gecici();
    const dosya = path.join(d, "ytp_pay.mp4");
    fs.writeFileSync(dosya, Buffer.alloc(100));
    // Dosya, proje üretiminden 1 sn ÖNCE damgalanmış görünüyor (saat kayması) → yine de kabul.
    const projeUretildi = Date.now() + 1000;
    dogru(!!exportIzle.ciktiBul("ytp_pay", [d], projeUretildi), "küçük kayma çıktıyı düşürmemeli");
  });

  await test("dosya yoksa bekleniyor", async () => {
    const d = gecici();
    const r = await exportIzle.durumSorgula({ projeAdi: "ytp_yok", beklenen, ekKlasorler: [d], ffprobeJson: async () => null, onceki: null });
    esit(r.durum, "bekleniyor");
  });

  grup("capcut — active_word segmentleri");

  const cue = (start, end, metin) => ({ start, end, metin });
  const kw = (text, start, end) => ({ text, start, end });
  const segmentle = (cueler, kelimeler, ek = {}) =>
    altyaziModulu.altyaziSegmentleri(cueler, { mod: "active_word", kelimeZamanlari: kelimeler, kelimeOnceleme: 0, ...ek });

  await test("TEKRARLANAN kelimede doğru olanı vurgular", () => {
    // Baştan ilk eşleşmeyi almak, ikinci "bu" konuşulurken BİRİNCİ "bu"yu boyar: videoda
    // vurgu geri sıçramış gibi görünür. ASS yolu bu sayacı zaten tutuyor.
    const metin = "bu sistem bu sistemi gelistirir";
    const s2 = segmentle([cue(0, 2, metin)], [
      kw("bu", 0, 0.3), kw("sistem", 0.3, 0.6), kw("bu", 0.6, 0.9), kw("sistemi", 0.9, 1.4), kw("gelistirir", 1.4, 2),
    ]);
    const vurgular = s2.filter((x) => x.vurgu).map((x) => x.vurgu);
    esit(vurgular[0], [0, 2], "ilk 'bu'");
    esit(vurgular[1], [3, 9], "ilk 'sistem'");
    esit(vurgular[2], [10, 12], "İKİNCİ 'bu' — ilkine geri dönmemeli");
    esit(vurgular[3], [13, 20], "'sistemi' (sistem'in devamı değil, ayrı kelime)");
    esit(metin.slice(10, 12), "bu");
    esit(metin.slice(13, 20), "sistemi");
  });

  await test("metinde bulunmayan kelime vurgusuz geçer", () => {
    // Yanlış kelimeyi boyamaktansa hiç boyamamak doğru.
    const s2 = segmentle([cue(0, 1, "bir iki")], [kw("uc", 0, 0.5)]);
    dogru(s2.every((x) => !x.vurgu), "eşleşmeyen kelime vurgu üretmemeli");
    esit(s2[0].metin, "bir iki", "metin yine de gösterilmeli");
  });

  await test("vurgu penceresi cue sınırına kırpılır ve süreklilik korunur", () => {
    const s2 = segmentle([cue(5, 7, "bir iki")], [kw("bir", 4.5, 5.4), kw("iki", 5.4, 7.5)], { kelimeOnceleme: 0.08 });
    const v = s2.filter((x) => x.vurgu);
    esit(v[0].bas, 5, "cue başlangıcının gerisine taşmamalı");
    esit(v[v.length - 1].son, 7, "cue bitişini aşmamalı");
    esit(v[1].bas, v[0].son, "kelimeler arası süreklilik");
  });

  await test("kelimeler arası boşlukta vurgusuz segment üretilir", () => {
    const s2 = segmentle([cue(0, 3, "bir iki")], [kw("bir", 0, 0.5), kw("iki", 2, 2.5)]);
    const bosluk = s2.find((x) => !x.vurgu && x.bas >= 0.5 && x.son <= 2);
    dogru(!!bosluk, "sessiz aralıkta düz metin gösterilmeli");
  });

  await test("phrase modunda cue'lar olduğu gibi geçer", () => {
    const cueler = [cue(0, 2, "bir"), cue(2, 4, "iki")];
    const s2 = altyaziModulu.altyaziSegmentleri(cueler, { mod: "phrase", kelimeZamanlari: [kw("bir", 0, 1)] });
    esit(s2.length, 2);
    dogru(s2.every((x) => !x.vurgu), "phrase modunda vurgu olmamalı");
    esit(s2[0], { bas: 0, son: 2, metin: "bir" });
  });

  await test("active_word istense de kelime zamanı yoksa phrase'e düşer", () => {
    const s2 = altyaziModulu.altyaziSegmentleri([cue(0, 2, "bir")], { mod: "active_word", kelimeZamanlari: [] });
    esit(s2.length, 1);
    dogru(!s2[0].vurgu);
  });

  await test("kelimeAraligi büyük/küçük harf ve noktalamayı yok sayar", () => {
    esit(altyaziModulu.kelimeAraligi("Bu, sistem!", "bu"), [0, 3], "noktalama aralığa dahil (metindeki hâli)");
    esit(altyaziModulu.kelimeAraligi("Bu SİSTEM", "sistem"), [3, 9]);
    esit(altyaziModulu.kelimeAraligi("bir iki", "uc"), null);
  });

  grup("capcut — proje kabuğu");

  await test("çok-çizelge yapısı yazılıyor (eksikse proje AÇILMIYOR)", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "kabuk", plan: ornekPlan(d), capcutKok: d });
    const tlYol = path.join(r.klasor, "Timelines", r.timelineId, "draft_content.json");
    dogru(fs.existsSync(tlYol), "Timelines/<id>/draft_content.json yazılmalı");
    const ust = fs.readFileSync(path.join(r.klasor, "draft_content.json"), "utf8");
    esit(fs.readFileSync(tlYol, "utf8"), ust, "üst seviye ve çizelge kopyası aynı olmalı");
    const proje = JSON.parse(fs.readFileSync(path.join(r.klasor, "Timelines", "project.json"), "utf8"));
    esit(proje.main_timeline_id, r.timelineId, "ana çizelge kimliği draft.id olmalı");
    esit(proje.timelines[0].id, r.timelineId);
    const yerlesim = JSON.parse(fs.readFileSync(path.join(r.klasor, "timeline_layout.json"), "utf8"));
    esit(yerlesim.dockItems[0].timelineIds, [r.timelineId]);
  });

  await test("proje CapCut'ın liste dosyasına kaydediliyor", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "kayit", plan: ornekPlan(d), capcutKok: d });
    const kok = JSON.parse(fs.readFileSync(path.join(d, "root_meta_info.json"), "utf8"));
    const kayit = kok.all_draft_store.find((x) => x.draft_name === "kayit");
    dogru(!!kayit, "proje listede olmalı");
    esit(kayit.draft_fold_path, r.klasor);
    esit(kayit.tm_duration, Math.round(r.toplamSn * 1e6));
  });

  await test("aynı ad yeniden üretilince listede TEK kayıt kalıyor", () => {
    const d = gecici();
    taslak.projeUret({ ad: "tekrar", plan: ornekPlan(d), capcutKok: d });
    taslak.projeUret({ ad: "tekrar", plan: ornekPlan(d, { sahne: 5 }), capcutKok: d });
    const kok = JSON.parse(fs.readFileSync(path.join(d, "root_meta_info.json"), "utf8"));
    esit(kok.all_draft_store.filter((x) => x.draft_name === "tekrar").length, 1);
  });

  await test("şablonda makineye özgü kimlik/yol KALMAMIŞ olmalı", () => {
    // Şablon sürüm kontrolüne giriyor; kullanıcı klasörü ve donanım kimlikleri sızmamalı.
    const sablonDizin = path.join(KOK, "ffmpeg-helper", "capcut", "sablon");
    const ham = fs.readFileSync(path.join(sablonDizin, "draft_content.json"), "utf8");
    dogru(!ham.includes(os.homedir().replace(/\\/g, "/")), "kullanıcı klasörü belirtece çevrilmeli");
    dogru(ham.includes("%KULLANICI_KOK%"), "işlevsel yollar belirteçle taşınmalı");
    dogru(!/"device_id":\s*"(?!0{32})/.test(ham), "cihaz kimliği sıfırlanmalı");
  });

  await test("üretilen projede belirteç ÇÖZÜLMÜŞ olmalı (CapCut belirteci anlamaz)", () => {
    const d = gecici();
    const r = taslak.projeUret({ ad: "belirtec", plan: ornekPlan(d), capcutKok: d });
    const ham = fs.readFileSync(path.join(r.klasor, "draft_content.json"), "utf8");
    dogru(!ham.includes("%KULLANICI_KOK%"), "belirteç üretimde yerele çevrilmeli");
    dogru(ham.includes("Cache/effect/"), "geçiş effect yolu korunmalı");
  });

  grup("capcut — Shorts dikey taslak");

  await test("dikey tuval, altyazı Shorts arayüzünün üstünde, kapanış kartı sonda", () => {
    const d = gecici();
    const plan = ornekPlan(d, { sahne: 3, altyazi: 2, sure: 4 });
    plan.canvas = { genislik: 1080, yukseklik: 1920, fps: 30 };
    plan.metinKonumY = -0.38;
    plan.kapanisKarti = { metin: "Full video on the channel", bas: 9.5, son: 12 };
    const r = taslak.projeUret({ ad: "shorts", plan, capcutKok: d });
    const draft = draftOku(r);
    esit(draft.canvas_config.width, 1080);
    esit(draft.canvas_config.height, 1920);
    // Kart AYRI metin izinde: altyazı cue'ları sesin sonuna kadar sürüyorsa aynı izde kartla
    // çakışırdı, CapCut tek izde üst üste segment beklemiyor.
    const metinIzleri = draft.tracks.filter((t) => t.type === "text");
    esit(metinIzleri.length, 2, "altyazı izi + kart izi");
    esit(metinIzleri[0].segments.length, 2, "2 altyazı");
    esit(metinIzleri[1].segments.length, 1, "1 kart");
    const [a0, a1] = metinIzleri[0].segments, kart = metinIzleri[1].segments[0];
    esit(a0.clip.transform.y, -0.38);
    esit(a1.clip.transform.y, -0.38);
    esit(kart.clip.transform.y, 0.3);
    esit(kart.target_timerange.start, 9500000);
    esit(kart.target_timerange.duration, 2500000);
    const kartMetni = draft.materials.texts.find((m) => m.id === kart.material_id);
    esit(JSON.parse(kartMetni.content).text, "Full video on the channel");
    const mevcut = new Set();
    for (const liste of Object.values(draft.materials)) if (Array.isArray(liste)) for (const o of liste) if (o && o.id) mevcut.add(o.id);
    for (const ref of [kart.material_id, ...(kart.extra_material_refs || [])]) dogru(mevcut.has(ref), "kartın referansı çözülmeli: " + ref);
  });

  await test("yatay taslak eskisi gibi: konum ve kart yok", () => {
    const d = gecici();
    const draft = draftOku(taslak.projeUret({ ad: "yatay", plan: ornekPlan(d), capcutKok: d }));
    const metinIzi = draft.tracks.find((t) => t.type === "text");
    esit(metinIzi.segments.length, 2);
    dogru(metinIzi.segments.every((x) => x.clip.transform.y !== -0.38));
  });

  await test("Shorts alanları yatay işlerin hazırlık izini değiştirmez", () => {
    const yatay = { genislik: 1920, yukseklik: 1080, fps: 30, altyaziStili: { preset: "classic", mode: "phrase" } };
    const temel = { gorselSayisi: 3, srt: "x", ayar: yatay };
    esit(kimlik.hazirlikIzi(temel), kimlik.hazirlikIzi({ ...temel, ayar: { ...yatay, dikey: false, kapanisKarti: null } }));
    dogru(kimlik.hazirlikIzi(temel) !== kimlik.hazirlikIzi({ ...temel, ayar: { ...yatay, dikey: true } }));
  });

  await test("Shorts işi CapCut'a sabitlenir, dikey çıktı ayarı ve kart metni kanal biçiminden", async () => {
    const rp = await import(pathToFileURL(path.join(KOK, "yt-extension", "lib", "render-plan.js")).href);
    const job = { id: "s1", tur: "shorts", gorsel_promptlar: ["a"], altyazi_srt: "1\n00:00:00,000 --> 00:00:01,000\nx\n", channelSnapshot: { format: { shortsKapanisKarti: "Watch the full video" } } };
    const plan = rp.planKur(job, {});
    esit(plan.ayar.genislik, 1080);
    esit(plan.ayar.yukseklik, 1920);
    dogru(plan.ayar.dikey === true);
    esit(plan.ayar.kapanisKarti.metin, "Watch the full video");
    const yatay = rp.planKur({ ...job, tur: undefined }, {});
    dogru(!yatay.ayar.dikey && !yatay.ayar.kapanisKarti);
    const rs = fs.readFileSync(path.join(KOK, "yt-extension", "steps", "render-step.js"), "utf8");
    dogru(/if \(job\.render_motoru !== "capcut"\) job\.render_motoru = "capcut";/.test(rs), "tek motor: her iş CapCut'a sabitlenir");
    dogru(/CAPCUT_ENGEL/.test(rs) && !/render_motoru = "ffmpeg"/.test(rs), "uyumsuz sürümde FFmpeg yedeği yok, iş CAPCUT_ENGEL ile durur");
  });
}
