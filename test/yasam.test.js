// Yaşam döngüsü ve eşzamanlılık testleri — GERÇEK background.js koşturularak.
//
// Buradaki senaryolar kaynak metnine değil davranışa bakar: mesaj gönderilir, alarm ateşlenir,
// depo okunur. Yakalamaları gereken hata sınıfı da tam olarak bu: durum makinesi doğru yazılmış
// olmasına rağmen sistemin bütünü yanlış davranıyordu (duraklatma bayrağı takılı kalıyor, iptal
// zincirin yalnızca son halkasını kesiyor, iş kendiliğinden yeniden başlıyor).

import { test, grup, esit, dogru } from "./yardimci.js";
import { eklenti, bekle, kosulBekle } from "./eklenti.js";
import { ILERLETEN_MESAJLAR, MESAJ_TIPLERI } from "../yt-extension/lib/sozlesme.js";
import { SEMA_SURUMU } from "../yt-extension/lib/state.js";
import * as artifact from "../yt-extension/lib/artifact.js";
import * as gorseldb from "../yt-extension/lib/gorseldb.js";

const IS_ID = "abcdef0123456789abcdef0123456789"; // helper'ın döndüğü montaj iş kimliği (32 hex)
const SRT = "1\n00:00:00,000 --> 00:00:02,000\nmerhaba\n\n";

function montajJobu(id, promptAdedi = 2) {
  const promptlar = Array.from({ length: promptAdedi }, (_, i) => "sahne " + i);
  return {
    id,
    schemaVersion: SEMA_SURUMU,
    durum: "ONAY_BEKLIYOR_VIDEO",
    konu: "test",
    senaryo: "metin",
    deneme: 0,
    buyukDeneme: 0,
    hata: null,
    onayIstendi: false,
    elleOnay: false,
    artifacts: {},
    medya_stratejisi: { mod: "full_flow" },
    medya_plan: [],
    gorsel_promptlar: promptlar,
    gorsel_haric: [],
    video_urller: [],
    image_generation: 0,
    montaj_revizyon: 0,
    final_video: null,
    ses_task_id: "task1",
    altyazi_srt: SRT,
    altyazi_stili: { preset: "classic", animation: "none", mode: "phrase" },
    // Scene plan ÖNBELLEĞİ hazır verilir: aksi halde adım Claude'a sahne planı sormaya kalkar.
    // İzi birebir background.js'in hesapladığı gibi kurulur (srt + aktif promptlar).
    scene_plan: {
      izi: artifact.hash({ srt: SRT, promptlar }),
      plan: { plan: promptlar.map((_, i) => ({ gorsel: i, bas: i, bit: i + 1 })) },
      onarildi: false,
      uretildi: Date.now()
    },
    olusturuldu: new Date().toISOString(),
    guncellendi: new Date().toISOString()
  };
}

// Helper'ın normal cevapları. Testler tek tek uç noktaların üstüne yazabilir.
function helperYollari(ag, ekler = {}) {
  const y = Object.assign({
    gorsel: async () => ({ ok: true }),
    tamamla: async () => ({ ok: true, dosya: "C:/cikti/video.mp4", sure_ms: 1234 })
  }, ekler);
  ag.yolla(/\/session$/, { ok: true, token: "tk" });
  ag.yolla(/\/health$/, { ok: true, ffmpeg: true });
  ag.yolla(/\/montaj\/hazirla$/, { ok: true, isId: IS_ID, gorseller: [], ses: false });
  ag.yolla(/\/gorsel\/\d+$/, (u, s) => y.gorsel(u, s));
  ag.yolla(/\/ses$/, { ok: true });
  ag.yolla(/\/ilerleme$/, { ok: true, yuzde: 50 });
  ag.yolla(/\/iptal$/, { ok: true });
  ag.yolla(/\/tamamla$/, (u, s) => y.tamamla(u, s));
  return y;
}

async function medyaYaz(jobId, adet) {
  for (let i = 0; i < adet; i++) await gorseldb.ekle(jobId, 0, i, new Blob([new Uint8Array([i])], { type: "image/jpeg" }));
  await gorseldb.sesEkle(jobId, new Blob([new Uint8Array([9])], { type: "audio/mpeg" }));
}

export default async function calistir() {
  const e = await eklenti();

  grup("yaşam döngüsü — duraklat / devam et");

  await test("uzantı yeniden yüklenince fren ÇEKİLİ gelir ve dakikalık alarm kurulur", async () => {
    await e.sifirla({ duraksatildi: false });
    await e.kurulumOlayi();
    esit(await e.oku("duraksatildi"), true, "onInstalled duraklatmalı");
    dogru(e.alarmlar.some((a) => a.ad === "tik" && a.periodInMinutes === 1), "1 dakikalık tik alarmı kurulmalı");

    await e.sifirla({ duraksatildi: false });
    await e.baslangicOlayi();
    esit(await e.oku("duraksatildi"), true, "onStartup duraklatmalı");
    dogru(e.alarmlar.some((a) => a.ad === "tik"), "açılışta da alarm kurulmalı");
  });

  await test("fren çekiliyken alarm akışı İLERLETMEZ", async () => {
    const job = montajJobu("job_pause");
    job.durum = "SIRADA";
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    await e.alarmAtes();
    await bekle(50);
    esit(await e.durum("job_pause"), "SIRADA", "duraklatılmış sistem adım atmamalı");
  });

  await test("operatör onayı freni MERKEZÎ olarak bırakır (yalnızca 'Devam ettir' değil)", async () => {
    // Asıl hata buydu: reload sonrası fren çekili kalıyor, operatör onay veriyor, iş doğru duruma
    // geçiyor ama alarm her seferinde duraklatma kontrolünden geri döndüğü için hiçbir şey olmuyordu.
    const job = montajJobu("job_resume");
    job.durum = "ONAY_BEKLIYOR_GORSEL";
    await e.sifirla({ duraksatildi: true, jobs: [job] });

    const cevap = await e.mesaj({ tip: "onayVer", id: "job_resume" });
    dogru(cevap.ok, "onay kabul edilmeli: " + JSON.stringify(cevap));
    await kosulBekle("fren bırakıldı", async () => (await e.oku("duraksatildi")) === false);
  });

  await test("REDDEDİLEN aksiyon freni bırakmaz", async () => {
    // Fren yalnızca gerçekten kabul edilen aksiyonlarda bırakılmalı: yanlış durumda gelen bir
    // onay isteği sistemi "çalışıyor" hâline geçirmemeli.
    const job = montajJobu("job_red");
    job.durum = "SESLENDIRME";
    await e.sifirla({ duraksatildi: true, jobs: [job] });

    const cevap = await e.mesaj({ tip: "onayVer", id: "job_red" });
    dogru(!cevap.ok, "onay bekleyen adım olmadığı için reddedilmeli");
    esit(await e.oku("duraksatildi"), true, "reddedilen aksiyon freni bırakmamalı");
  });

  await test("duraklatma SÜREN zinciri de durdurur", async () => {
    // tik kendini 250 ms'de bir zincirliyor. Duraklatma bayrağına yalnızca alarm baksaydı,
    // "durdur" dedikten sonra akış zincir üzerinden ilerlemeye devam ederdi.
    const job = montajJobu("job_zincir");
    job.durum = "SIRADA";
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await e.mesaj({ tip: "tik" });
    esit(await e.durum("job_zincir"), "SENARYO_YAZILIYOR", "tik bir adım ilerletmeli");

    await chrome.storage.local.set({ duraksatildi: true });
    await bekle(400); // zincir penceresinden uzun
    esit(await e.durum("job_zincir"), "SENARYO_YAZILIYOR", "fren çekilince zincir ilerlememeli");
  });

  await test("ilerletici mesajların hepsi mesaj sözleşmesinde tanımlı", () => {
    for (const tip of ILERLETEN_MESAJLAR) {
      dogru(MESAJ_TIPLERI.includes(tip), "sözleşmede olmayan ilerletici mesaj: " + tip);
    }
  });

  grup("yaşam döngüsü — worker ölümü");

  await test("worker ölse bile alarm akışı devralır (RAM'de zincir yok)", async () => {
    // Operatör onayladı, worker onay ile render arasında öldü: RAM'de ne zincir zamanlayıcısı
    // ne de "bu iş işleniyor" izi kaldı. Tüm durum depoda olduğundan sonraki alarm işi
    // baştan sona götürebilmeli.
    const job = montajJobu("job_worker", 2);
    job.elleOnay = true; // onay verilmiş, kaydedilmiş; sonrası worker'la birlikte gitti
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await medyaYaz("job_worker", 2);
    helperYollari(e.ag);

    await e.alarmAtes();
    await kosulBekle("video hazır", async () => (await e.durum("job_worker")) === "TAMAM", 6000);
    const bitmis = await e.job("job_worker");
    dogru(String(bitmis.final_video || "").includes("video.mp4"), "final video yazılmalı");
    dogru(!bitmis.render_izni, "render izni tüketilmeli");
    esit(await e.oku("montajDurum"), undefined, "montaj ilerlemesi temizlenmeli");
  });

  grup("render iptali — zincirin tamamı");

  await test("YÜKLEME sırasında iptal: kalan dosyalar gönderilmez, render hiç başlamaz", async () => {
    // Eski davranış: helper iş kimliği (isId) ancak yükleme bittikten sonra yayınlanıyordu.
    // Operatör yükleme sırasında "durdur" derse iptal() öldürecek iş bulamıyor, arayüze
    // BAŞARILI dönüyordu; yükleme ve render ise sessizce devam ediyordu.
    const job = montajJobu("job_iptal_yukleme", 6);
    job.elleOnay = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await medyaYaz("job_iptal_yukleme", 6);

    let kapiyiAc;
    const kapi = new Promise((r) => { kapiyiAc = r; });
    helperYollari(e.ag, { gorsel: async () => { await kapi; return { ok: true }; } });

    await e.mesaj({ tip: "tik" });
    // İlk grup yüklemede takılı kalsın (eşzamanlılık 4).
    await kosulBekle("yükleme başladı", async () => e.ag.sayi(/\/gorsel\/\d+$/) >= 4);
    esit(await e.durum("job_iptal_yukleme"), "FFMPEG_MONTAJ", "iptal anında montaj sürüyor olmalı");

    const cevap = await e.mesaj({ tip: "renderIptal", id: "job_iptal_yukleme" });
    dogru(cevap.ok, "iptal kabul edilmeli: " + JSON.stringify(cevap));
    // isId yüklemeden ÖNCE yayınlandığı için helper'a gerçekten haber gidebilmeli.
    dogru(e.ag.sayi(new RegExp("/montaj/" + IS_ID + "/iptal$")) >= 1, "helper'a iptal isteği gitmeli");

    kapiyiAc();
    await kosulBekle("iş altyazı seçimine döndü", async () => (await e.durum("job_iptal_yukleme")) === "ONAY_BEKLIYOR_VIDEO");
    esit(e.ag.sayi(/\/gorsel\/\d+$/), 4, "iptalden sonra yeni dosya yüklenmemeli");
    esit(e.ag.sayi(/\/tamamla$/), 0, "render hiç başlamamalı");

    const j = await e.job("job_iptal_yukleme");
    dogru(!j.render_iptal, "iptal bayrağı tüketilmeli");
    dogru(!j.render_izni, "iptalden sonra render izni kalmamalı");
    esit(j.elleOnay, false, "onay geri alınmalı — iş operatörü beklemeli");
    esit(j.deneme, 0, "iptal HATA sayılmamalı");
    esit(await e.oku("montajDurum"), undefined, "montaj ilerlemesi temizlenmeli");
  });

  await test("RENDER başladıktan sonra iptal: süreç öldürülür, iş altyazı seçimine döner", async () => {
    const job = montajJobu("job_iptal_render", 2);
    job.elleOnay = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await medyaYaz("job_iptal_render", 2);

    let tamamlaCevabi;
    const renderBitti = new Promise((r) => { tamamlaCevabi = r; });
    helperYollari(e.ag, { tamamla: async () => renderBitti });
    // Helper gerçek hayatta iptalde ffmpeg'i öldürür ve /tamamla hata döner.
    e.ag.yollar.unshift({
      desen: new RegExp("/montaj/" + IS_ID + "/iptal$"),
      cevap: async () => { tamamlaCevabi({ ok: false, httpOk: false, hata: "render iptal edildi" }); return { ok: true }; }
    });

    await e.mesaj({ tip: "tik" });
    await kosulBekle("render başladı", async () => e.ag.sayi(/\/tamamla$/) >= 1);

    const cevap = await e.mesaj({ tip: "renderIptal", id: "job_iptal_render" });
    dogru(cevap.ok, "iptal kabul edilmeli: " + JSON.stringify(cevap));

    await kosulBekle("iş altyazı seçimine döndü", async () => (await e.durum("job_iptal_render")) === "ONAY_BEKLIYOR_VIDEO");
    const j = await e.job("job_iptal_render");
    esit(j.final_video, null, "iptal edilen render video üretmemeli");
    esit(j.deneme, 0, "iptal tekrar deneme sayacını işletmemeli");
    dogru(!j.hata, "iptal HATA olarak kaydedilmemeli");
  });

  await test("iptalden sonra iş KENDİLİĞİNDEN yeniden başlamaz (1 dakika sonraki alarm)", async () => {
    // İptalin en sinsi hatası: iş durdu görünüyor, sonraki alarm onu yeniden montaja sokuyor.
    const job = montajJobu("job_iptal_sonrasi", 2);
    job.elleOnay = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await medyaYaz("job_iptal_sonrasi", 2);

    let kapiyiAc;
    const kapi = new Promise((r) => { kapiyiAc = r; });
    helperYollari(e.ag, { gorsel: async () => { await kapi; return { ok: true }; } });

    await e.mesaj({ tip: "tik" });
    await kosulBekle("yükleme başladı", async () => e.ag.sayi(/\/gorsel\/\d+$/) >= 1);
    await e.mesaj({ tip: "renderIptal", id: "job_iptal_sonrasi" });
    kapiyiAc();
    await kosulBekle("iptal tamamlandı", async () => (await e.durum("job_iptal_sonrasi")) === "ONAY_BEKLIYOR_VIDEO");

    // Bir dakika sonraki alarm — üstelik sistem duraklatılmış DEĞİL.
    e.ag.istekler.length = 0;
    await e.alarmAtes();
    await bekle(400);
    esit(await e.durum("job_iptal_sonrasi"), "ONAY_BEKLIYOR_VIDEO", "iş onay kapısında beklemeli");
    esit(e.ag.sayi(/\/montaj\/hazirla$/), 0, "yeni montaj hazırlanmamalı");
    esit(e.ag.sayi(/\/tamamla$/), 0, "render başlamamalı");
  });

  await test("iptalden sonra operatör yeniden onaylayınca render NORMAL çalışır", async () => {
    // İptal işareti tüketilmezse aynı iş bir daha hiç render alamaz — sessiz kilitlenme.
    const job = montajJobu("job_iptal_sonra_onay", 2);
    job.elleOnay = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await medyaYaz("job_iptal_sonra_onay", 2);

    let kapiyiAc;
    const kapi = new Promise((r) => { kapiyiAc = r; });
    const y = helperYollari(e.ag, { gorsel: async () => { await kapi; return { ok: true }; } });

    await e.mesaj({ tip: "tik" });
    await kosulBekle("yükleme başladı", async () => e.ag.sayi(/\/gorsel\/\d+$/) >= 1);
    await e.mesaj({ tip: "renderIptal", id: "job_iptal_sonra_onay" });
    kapiyiAc();
    await kosulBekle("iptal tamamlandı", async () => (await e.durum("job_iptal_sonra_onay")) === "ONAY_BEKLIYOR_VIDEO");

    y.gorsel = async () => ({ ok: true }); // bu kez yükleme takılmıyor
    const cevap = await e.mesaj({ tip: "onayVer", id: "job_iptal_sonra_onay" });
    dogru(cevap.ok, "yeniden onay kabul edilmeli: " + JSON.stringify(cevap));
    await kosulBekle("video hazır", async () => (await e.durum("job_iptal_sonra_onay")) === "TAMAM", 6000);
  });

  grup("CapCut motoru — durum makinesi");

  // CapCut yolu FFmpeg'den TEMELDEN farklı bitiyor: proje kuruluyor, sonra iş operatörün
  // Export'una bakıyor. Sınanan şey bu ayrımın korunması — hiçbir dalda erken TAMAM yok.
  const capcutKur = async (ek = {}) => {
    const job = montajJobu("job_capcut", 2);
    job.elleOnay = true;
    Object.assign(job, ek);
    await e.sifirla({ duraksatildi: false, jobs: [job], ayarlar: { montajMotoru: "capcut", ffmpeg: { port: 8765 } } });
    await medyaYaz("job_capcut", 2);
    const IS_ID = "d".repeat(32);
    const say = { olustur: 0 };
    // ok:true ŞART: yardımcı istemcisi ok olmayan cevabı hata sayıyor. Unutulursa istek
    // patlar, iş de haliyle TAMAM olmaz — testler YANLIŞ SEBEPTEN yeşil görünür.
    let durum = { ok: true, durum: "bekleniyor" };
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/health$/, { ok: true, ffmpeg: true });
    e.ag.yolla(/\/capcut\/hazirla$/, () => ({ ok: true, isId: IS_ID, projeAdi: "ytp_" + IS_ID, gorseller: [true, true], ses: true, devam: say.olustur > 0, projeHazir: say.olustur > 0 }));
    e.ag.yolla(/\/olustur$/, () => { say.olustur++; return { ok: true, proje: "ytp_" + IS_ID, klasor: "C:/x", sahne: 2, altyazi: 1, sure: 24 }; });
    e.ag.yolla(/\/durum$/, () => durum);
    return { job, IS_ID, say, ayarla: (d) => { durum = { ok: true, ...d }; } };
  };

  await test("proje kuruluyor ama iş TAMAM olmuyor — operatör Export'a basmalı", async () => {
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.render_asama === "export_bekliyor");
    const j = await e.job("job_capcut");
    esit(j.durum, "FFMPEG_MONTAJ", "export beklenirken iş montajda kalmalı");
    esit(j.capcut_proje, "ytp_" + k.IS_ID);
    esit(j.final_video, null, "export alınmadan video hazır sayılmamalı");
    esit(k.say.olustur, 1);
  });

  await test("worker ölüp adım tekrarlanınca hazır projeye DOKUNULMAZ", async () => {
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.capcut_is_id);
    await e.alarmAtes();               // worker öldü, alarm devraldı
    await bekle(150);
    await e.alarmAtes();
    await bekle(150);
    esit(k.say.olustur, 1, "draft yeniden yazılırsa operatör düzenlemeleri silinir");
  });

  await test("geçersiz export (720p) işi TAMAM'a çekmez", async () => {
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.capcut_is_id);
    k.ayarla({ durum: "gecersiz", hatalar: ["çözünürlük 1280x720, beklenen 1920x1080"] });
    await e.alarmAtes();
    await bekle(200);
    const j = await e.job("job_capcut");
    esit(j.durum, "FFMPEG_MONTAJ", "doğrulamayı geçmeyen çıktı kabul edilmemeli");
    esit(j.final_video, null);
  });

  await test("doğrulanmış export işi TAMAM'a çeker ve kaynağı damgalar", async () => {
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.capcut_is_id);
    k.ayarla({ durum: "hazir", dosya: "C:/Users/x/Desktop/ytp_" + k.IS_ID + ".mp4" });
    await e.alarmAtes();
    await kosulBekle("iş tamamlandı", async () => (await e.durum("job_capcut")) === "TAMAM");
    const j = await e.job("job_capcut");
    dogru(String(j.final_video).includes(".mp4"), "çıktı yolu yazılmalı");
    esit(j.render_asama, "tamam");
    dogru(!j.render_izni, "render izni tüketilmeli");
    // CapCut'ta "aynı girdi → aynı çıktı" garantisi YOK: operatör timeline'a dokunmuş
    // olabilir. Sonradan "neden yeniden render aldı/almadı" karmaşası çıkmasın diye damga.
    esit(j.artifacts.mp4.source.motor, "capcut");
    esit(j.artifacts.mp4.source.operatorDuzenleyebilir, true);
  });

  await test("proje geçersizleşirse yeniden kurulur", async () => {
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.capcut_is_id);
    k.ayarla({ durum: "proje_yok" });
    await e.alarmAtes();
    await kosulBekle("proje bilgisi düştü", async () => !(await e.job("job_capcut"))?.capcut_is_id);
    esit((await e.job("job_capcut")).render_asama, "hazirlik");
  });

  await test("motor iş üzerinde SABİTLENİR — ayar sonradan değişse bile", async () => {
    // Süren iş motor değiştirirse medya yardımcıya başka kimlikle yüklenmiş olur ve
    // üretilmiş proje/çıktı sahipsiz kalır.
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("motor sabitlendi", async () => (await e.job("job_capcut"))?.render_motoru === "capcut");
    await chrome.storage.local.set({ ayarlar: { montajMotoru: "ffmpeg", ffmpeg: { port: 8765 } } });
    await e.alarmAtes();
    await bekle(200);
    esit((await e.job("job_capcut")).render_motoru, "capcut", "süren iş motor değiştirmemeli");
    esit(e.ag.sayi(/\/montaj\/hazirla$/), 0, "FFmpeg yoluna hiç girilmemeli");
  });

  await e.sifirla();
}
