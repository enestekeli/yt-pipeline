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
    // Sahte yardımcı GERÇEĞİNİ modelliyor: kimlik jobId'den türüyor ve her montaj turu ayrı
    // jobId demek (job_rev0, job_rev1...). Tek sabit kimlik dönen bir stub, ↺ sonrası yeni
    // turun eski projeyi kullandığı hatayı GİZLERDİ.
    const projeler = new Map();   // jobId → { isId, kuruldu }
    const kayit = (jobId) => {
      if (!projeler.has(jobId)) projeler.set(jobId, { isId: IS_ID.slice(0, 30) + String(projeler.size).padStart(2, "0"), kuruldu: false });
      return projeler.get(jobId);
    };
    e.ag.yolla(/\/capcut\/hazirla$/, (u, secenekler) => {
      const govde = JSON.parse(String(secenekler.body));
      const k2 = kayit(govde.jobId);
      return { ok: true, isId: k2.isId, projeAdi: "ytp_" + k2.isId, gorseller: [true, true], ses: true, devam: k2.kuruldu, projeHazir: k2.kuruldu };
    });
    e.ag.yolla(/\/olustur$/, (u) => {
      const isId = u.split("/").slice(-2)[0];
      for (const k2 of projeler.values()) if (k2.isId === isId) k2.kuruldu = true;
      say.olustur++;
      return { ok: true, proje: "ytp_" + isId, klasor: "C:/x", sahne: 2, altyazi: 1, sure: 24 };
    });
    e.ag.yolla(/\/durum$/, () => durum);
    return { job, IS_ID, say, ayarla: (d) => { durum = { ok: true, ...d }; } };
  };

  await test("proje kuruluyor ama iş TAMAM olmuyor — operatör Export'a basmalı", async () => {
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.render_asama === "export_bekliyor");
    const j = await e.job("job_capcut");
    esit(j.durum, "FFMPEG_MONTAJ", "export beklenirken iş montajda kalmalı");
    dogru(String(j.capcut_proje).startsWith("ytp_"), "proje adı yazılmalı: " + j.capcut_proje);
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

  await test("↺ yeni tur: ESKİ CapCut projesi kullanılmaz", async () => {
    // montaj_revizyon ad alanı koruması sağlıyor ama extension tarafında baypas ediliyordu:
    // ↺ sonrası capcut_is_id ve render_asama duruyordu, yeni tur "export_bekliyor" görüp
    // projeyi hiç kurmadan ESKİ revizyonun projesini yokluyordu. O eski proje export
    // edilirse iş TAMAM'a çekiliyordu — yani önceki turun videosu yeni turun sonucu olurdu.
    // Önceki turdan kalmış bir çıktı damgası: ↺ sonrası bunun GÜNCEL sanılmaması lazım.
    const k = await capcutKur({ artifacts: { mp4: { source: { motor: "capcut" } } } });
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.capcut_is_id);
    const oncekiHazirlik = e.ag.sayi(/\/capcut\/hazirla$/);

    const cevap = await e.mesaj({ tip: "montajaDon", id: "job_capcut" });
    dogru(cevap.ok, "↺ kabul edilmeli: " + JSON.stringify(cevap));
    const yeni = await e.job("job_capcut");
    esit(yeni.montaj_revizyon, 1, "yeni tur");
    dogru(!yeni.capcut_is_id, "eski proje kimliği DÜŞMELİ");
    dogru(!yeni.render_asama, "aşama sıfırlanmalı");
    dogru(!yeni.render_motoru, "motor yeniden seçilebilmeli");
    dogru(yeni.artifacts?.mp4?.stale, "eski mp4 damgası GÜNCEL sayılmamalı");

    await kosulBekle("yeni proje kuruldu", async () => (await e.job("job_capcut"))?.capcut_is_id, 3000);
    dogru(e.ag.sayi(/\/capcut\/hazirla$/) > oncekiHazirlik, "yeni tur için hazırlık isteği gitmeli");
    esit(k.say.olustur, 2, "yeni tur için proje yeniden kurulmalı");
  });

  await test("↺ sonrası motor ayardan YENİDEN seçilir", async () => {
    // Süren iş motor değiştirmemeli, ama ↺ diyen operatör ayarı değiştirdiyse onu görmeli.
    // render_motoru düşmezse commit'in kendi sözleşmesi ("motor ancak yeni turda seçilir")
    // koda uymuyordu: seçim fiilen uygulanmıyordu.
    const k = await capcutKur();
    helperYollari(e.ag);                       // FFmpeg yolu da cevaplasın
    await e.mesaj({ tip: "tik" });
    await kosulBekle("capcut sabitlendi", async () => (await e.job("job_capcut"))?.render_motoru === "capcut");
    await chrome.storage.local.set({ ayarlar: { montajMotoru: "ffmpeg", ffmpeg: { port: 8765 } } });
    // Alan depoda görünür görünmez tik BİTMİŞ olmuyor; süren tik varken ↺ bilerek reddediliyor
    // (yoksa tik kendi kopyasını kaydedip yeni turu ezerdi). Operatörün "biraz sonra tekrar
    // dene" davranışını taklit et.
    let cevap = null;
    await kosulBekle("↺ kabul edildi", async () => {
      cevap = await e.mesaj({ tip: "montajaDon", id: "job_capcut" });
      return cevap.ok;
    }, 4000);
    // Sayaç ↺ KABUL EDİLDİKTEN sonra alınıyor: reddedilen denemeler sırasında süren tik
    // eski projeyi yoklamaya devam ediyor olabilir — sınanan şey yeni turun ne yaptığı.
    const oncekiDurumSorgu = e.ag.sayi(/\/capcut\/.*\/durum$/);
    await kosulBekle("ffmpeg ile tamamlandı", async () => (await e.durum("job_capcut")) === "TAMAM", 6000);

    const j = await e.job("job_capcut");
    esit(j.render_motoru, "ffmpeg", "yeni tur ayardaki motoru kullanmalı");
    dogru(String(j.final_video).includes("video.mp4"), "FFmpeg çıktısı yazılmalı");
    esit(e.ag.sayi(/\/capcut\/.*\/durum$/), oncekiDurumSorgu, "yeni turda CapCut yoklanmamalı");
  });

  await test("CapCut sürümü uyumsuzsa iş MEDYA YÜKLENMEDEN HATA ile durur ve çözüm adımlarını söyler", async () => {
    // 2026-10-14: CapCut 9.6'ya geçince iş sessizce FFmpeg'e düştü, CapCut draft'ı hiç oluşmadı
    // ve operatör logdan fark etti. Operatör CapCut seçtiyse FFmpeg çıktısı yanlış video;
    // varsayılan artık durmak, düşme yalnız ayarla.
    await capcutKur();
    e.ag.temizle();
    helperYollari(e.ag);
    e.ag.yolla(/\/capcut\/hazirla$/, () => ({
      ok: true, isId: "d".repeat(32), projeAdi: "ytp_x", gorseller: [false, false], ses: false,
      uyum: { ok: false, kurulu: "9.4.0", beklenen: "9.3.0", mesaj: "şema değişmiş olabilir" },
    }));
    await e.mesaj({ tip: "tik" });
    await kosulBekle("iş hata ile durdu", async () => (await e.durum("job_capcut")) === "HATA");
    const h = await e.job("job_capcut");
    dogru(/sürüm uyumsuz/.test(h.hata) && /sablon-cikar\.js/.test(h.hata) && /capcutUyumsuzsaFfmpeg|FFmpeg ile bitir/.test(h.hata), "hata çözüm adımlarını söylemeli: " + h.hata);
    esit(h.render_motoru, "capcut", "motor değişmemeli");
    esit(e.ag.sayi(/\/capcut\/.*\/gorsel\/\d+$/), 0, "uyumsuzluk MEDYA YÜKLENMEDEN yakalanmalı");
    esit(e.ag.sayi(/\/capcut\/.*\/olustur$/), 0, "açılmayacak draft üretilmemeli");
  });

  await test("ayar açıkken (capcutUyumsuzsaFfmpeg) uyumsuz sürümde MEDYA YÜKLENMEDEN FFmpeg'e düşülür", async () => {
    await capcutKur();
    await chrome.storage.local.set({ ayarlar: { ...((await chrome.storage.local.get("ayarlar")).ayarlar || {}), capcutUyumsuzsaFfmpeg: true } });
    // capcutKur kendi /hazirla stub'ını kurdu ve İLK eşleşen kazanıyor; uyumsuz cevabı
    // görünür kılmak için yollar sıfırlanıp yeniden kuruluyor.
    e.ag.temizle();
    helperYollari(e.ag);
    e.ag.yolla(/\/capcut\/hazirla$/, () => ({
      ok: true, isId: "d".repeat(32), projeAdi: "ytp_x", gorseller: [false, false], ses: false,
      uyum: { ok: false, kurulu: "9.4.0", beklenen: "9.3.0", mesaj: "şema değişmiş olabilir" },
    }));
    await e.mesaj({ tip: "tik" });
    await kosulBekle("motor ffmpeg'e düştü", async () => (await e.job("job_capcut"))?.render_motoru === "ffmpeg");
    await e.alarmAtes();                       // fallback sonrası akış FFmpeg yolundan devam eder
    await kosulBekle("ffmpeg ile tamamlandı", async () => (await e.durum("job_capcut")) === "TAMAM", 6000);

    const j = await e.job("job_capcut");
    esit(j.render_motoru, "ffmpeg", "uyumsuz sürümde CapCut kullanılmamalı");
    esit(e.ag.sayi(/\/capcut\/.*\/gorsel\/\d+$/), 0, "uyumsuzluk MEDYA YÜKLENMEDEN yakalanmalı");
    esit(e.ag.sayi(/\/capcut\/.*\/olustur$/), 0, "açılmayacak draft üretilmemeli");
    dogru(!j.capcut_is_id, "CapCut kimliği taşınmamalı");
  });

  await test("export beklerken DURDUR: bayrak takılı kalmaz, eski proje taşınmaz", async () => {
    // Gerçek turda çıkan hata: iptal YALNIZCA tikin catchinde tüketiliyordu. FFmpeg yolunda
    // /tamamla isteği iptalde patladığı için oraya düşülüyordu; CapCut beklerken hiçbir şey
    // patlamıyor, bayrak depoda takılı kalıyor ve operatör "durdur"a bastığında HİÇBİR ŞEY
    // OLMUYORDU. Ayrıca ffmpeg.iptal hatası bayrağı geri alıyordu.
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("export bekleniyor", async () => (await e.job("job_capcut"))?.render_asama === "export_bekliyor");
    const eskiId = (await e.job("job_capcut")).capcut_is_id;

    const cevap = await e.mesaj({ tip: "renderIptal", id: "job_capcut" });
    dogru(cevap.ok, "iptal kabul edilmeli: " + JSON.stringify(cevap));
    await e.alarmAtes();                       // bir sonraki tik bayrağı tüketir
    await kosulBekle("altyazı seçimine dönüldü", async () => (await e.durum("job_capcut")) === "ONAY_BEKLIYOR_VIDEO", 4000);

    const j = await e.job("job_capcut");
    dogru(!j.render_iptal, "bayrak tüketilmeli — takılı kalırsa render bir daha hiç başlamaz");
    dogru(!j.capcut_is_id, "iptal edilen turun projesi taşınmamalı");
    dogru(!j.render_asama, "aşama sıfırlanmalı");
    esit(j.montaj_revizyon, 1, "yeni tur");
    dogru(eskiId && j.capcut_proje !== eskiId, "eski proje kimliği kalmamalı");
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

  grup("yaşam döngüsü — altyazı stili ve montaj turu");

  await test("stil seçilmeden verilen video onayı kanalın varsayılan altyazısını uygular", async () => {
    const job = montajJobu("job_altyazi_vars");
    delete job.altyazi_stili;
    await e.sifirla({ duraksatildi: true, jobs: [job], ayarlar: { format: { altyaziVarsayilan: { kapali: true } } } });
    helperYollari(e.ag);
    const cevap = await e.mesaj({ tip: "onayVer", id: "job_altyazi_vars" });
    dogru(cevap.ok, JSON.stringify(cevap));
    esit((await e.job("job_altyazi_vars")).altyazi_stili.kapali, true, "altyazısız kanal varsayılanı uygulanmalı");
  });

  await test("montaj onayına dönüp STİLİ değiştirmek projeyi yeni turda kurar; aynı stil turu bozmaz", async () => {
    const job = montajJobu("job_stil_degis");
    job.capcut_proje = "eski_proje"; job.render_motoru = "capcut";
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    helperYollari(e.ag);
    dogru((await e.mesaj({ tip: "onayVer", id: "job_stil_degis", altyaziStili: { preset: "classic", animation: "none", mode: "phrase" } })).ok);
    esit((await e.job("job_stil_degis")).montaj_revizyon, 0, "stil aynıysa tur yenilenmemeli");

    const ikinci = montajJobu("job_stil_degis2");
    ikinci.capcut_proje = "altyazili_proje"; ikinci.render_motoru = "capcut";
    await e.sifirla({ duraksatildi: true, jobs: [ikinci] });
    helperYollari(e.ag);
    dogru((await e.mesaj({ tip: "onayVer", id: "job_stil_degis2", altyaziStili: { kapali: true } })).ok);
    const j = await e.job("job_stil_degis2");
    esit(j.montaj_revizyon, 1, "stil değişince yeni montaj turu");
    dogru(j.capcut_proje !== "altyazili_proje", "eski (altyazılı) proje yeniden kullanılmamalı");
    esit(j.altyazi_stili.kapali, true);
  });

  grup("yaşam döngüsü — başlık seçimi sırası");

  await test("baslikSec verilen sırayı A/B/C yapar; a_basligi paket kurulunca A'nın yerine geçer", async () => {
    const job = montajJobu("job_baslik_sira");
    job.durum = "ONAY_BEKLIYOR_BASLIK";
    job.baslik_onerileri = ["B0", "B1", "B2", "B3"].map((b) => ({ baslikDe: b, baslikEn: b + "-en", kapaklar: [{ de: "K" + b, en: "" }] }));
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "baslikSec", id: "job_baslik_sira", indeksler: [3, 0, 2], aBasligi: "Serbest A" });
    dogru(c.ok, JSON.stringify(c));
    let j = await e.job("job_baslik_sira");
    esit(j.secilen_basliklar.map((b) => b.baslikDe), ["B3", "B0", "B2"], "numara sırasına dizilmemeli");
    esit(j.baslik_ozel, "Serbest A");
    await kosulBekle("paket kuruldu", async () => (await e.job("job_baslik_sira")).baslik === "Serbest A", 5000);
    j = await e.job("job_baslik_sira");
    esit(j.baslik_paketleri[0].baslik, "Serbest A", "A paketi serbest metin olmalı");
    esit(j.baslik_paketleri[1].baslik, "B0");
    dogru(!j.baslik_ozel, "tüketilmeli");
  });

  grup("yaşam döngüsü — erken seslendirme (görsel üretimiyle paralel)");

  // GenAIPro sayfa fonksiyonları ada göre taklit edilir; her baslat yeni task verir.
  function genaiproStub(sayac) {
    const VTT = "WEBVTT\n\n00:00:00.000 --> 00:00:00.500\nmerhaba\n\n00:00:00.500 --> 00:00:01.000\ndünya\n";
    const orijinal = chrome.scripting.executeScript;
    const tabsGetOrijinal = chrome.tabs.get;
    chrome.tabs.get = async (id) => ({ id, status: "complete", url: "https://genaipro.io/labs" });
    chrome.scripting.executeScript = async ({ func, args }) => {
      const ad = func && func.name;
      if (ad === "sayfadaKredi") return [{ result: { ok: true, kalan: 999999 } }];
      if (ad === "sayfadaSesBaslat") { sayac.baslat += 1; sayac.hiz = args && args[4] && args[4].speed; return [{ result: { ok: true, taskId: "t_erken" + sayac.baslat } }]; }
      if (ad === "sayfadaSesBekle") return [{ result: { ok: true, hazir: true, url: "http://ses.test/" + args[0] + ".mp3", vttMetin: VTT, altyaziIstendi: true } }];
      return orijinal({ func, args });
    };
    return () => { chrome.scripting.executeScript = orijinal; chrome.tabs.get = tabsGetOrijinal; };
  }

  await test("kalite kararından sonra ses görsel üretimiyle paralel hazırlanır; SESLENDIRME adımı hazır sesi atlar", async () => {
    const job = montajJobu("job_erken");
    job.durum = "ONAY_BEKLIYOR_PROMPT"; // görsel promptları onay bekliyor: Flow henüz başlamadı
    job.test_modu = false; delete job.ses_task_id; delete job.altyazi_srt; job.gorsel_promptlar = [];
    job.senaryo = "Merhaba dünya. Bu bir deneme senaryosu."; job.baslik = "Deneme";
    artifact.senaryoRevGuncelle(job);
    await e.sifirla({ duraksatildi: false, jobs: [job], ayarlar: { genaipro: { apiKey: "k", voiceId: "v" }, format: { sesHizi: 1.1 }, ffmpeg: { port: 8765 } } });
    e.ag.temizle(); helperYollari(e.ag);
    e.ag.yolla(/^http:\/\/ses\.test\//, () => ({ bayt: "MP3", tip: "audio/mpeg" }));
    const sayac = { baslat: 0 };
    const geri = genaiproStub(sayac);
    try {
      await e.mesaj({ tip: "tik" });
      await kosulBekle("ses erken başladı", async () => (await e.job("job_erken"))?.ses_task_id === "t_erken1");
      esit(await e.durum("job_erken"), "ONAY_BEKLIYOR_PROMPT", "erken ses iş durumunu değiştirmemeli");
      esit(sayac.hiz, 1.1, "kanal hızı GenAIPro'ya gitmeli");
      await e.mesaj({ tip: "tik" });
      await kosulBekle("ses hazır", async () => (await e.job("job_erken"))?.ses_hazir === true);
      let j = await e.job("job_erken");
      dogru(j.altyazi_srt && j.kelime_zamanlari && j.kelime_zamanlari.length === 2, "altyazı ve kelime zamanları gelmeli");
      esit(j.durum, "ONAY_BEKLIYOR_PROMPT");
      dogru(!j.sonrakiKontrol, "erken yol sonrakiKontrol kurmamalı (Flow zincirini bekletir)");
      // Görsel onayı geçildi → SESLENDIRME hazır sesi görüp atlar, kredi harcamaz.
      j.durum = "SESLENDIRME"; await e.jobYaz(j);
      await e.mesaj({ tip: "tik" });
      await kosulBekle("seslendirme atlandı", async () => (await e.durum("job_erken")) !== "SESLENDIRME");
      esit(sayac.baslat, 1, "ikinci seslendirme OLMAMALI");
      j = await e.job("job_erken");
      dogru(!j.ses_hazir, "bayrak tüketilmeli");
      dogru(j.altyazi_srt && j.ses_task_id === "t_erken1", "ses verisi korunmalı");
    } finally { geri(); }
  });

  await test("ses başladıktan sonra senaryo değişirse 'ses bayat' işaretlenir ve SESLENDIRME yeniden seslendirir", async () => {
    const job = montajJobu("job_bayat");
    job.durum = "ONAY_BEKLIYOR_PROMPT";
    job.test_modu = false; delete job.ses_task_id; delete job.altyazi_srt; job.gorsel_promptlar = [];
    job.senaryo = "İlk senaryo metni."; job.baslik = "Deneme";
    artifact.senaryoRevGuncelle(job);
    await e.sifirla({ duraksatildi: false, jobs: [job], ayarlar: { genaipro: { apiKey: "k", voiceId: "v" }, ffmpeg: { port: 8765 } } });
    e.ag.temizle(); helperYollari(e.ag);
    e.ag.yolla(/^http:\/\/ses\.test\//, () => ({ bayt: "MP3", tip: "audio/mpeg" }));
    const sayac = { baslat: 0 };
    const geri = genaiproStub(sayac);
    try {
      await e.mesaj({ tip: "tik" });
      await kosulBekle("ses erken başladı", async () => (await e.job("job_bayat"))?.ses_task_id === "t_erken1");
      const c = await e.mesaj({ tip: "jobPatch", id: "job_bayat", degisiklikler: { senaryo: "Düzeltilmiş senaryo metni." } });
      dogru(c.ok, JSON.stringify(c));
      let j = await e.job("job_bayat");
      esit(j.ses_bayat, true, "senaryo düzenlemesi sesi hemen bayat işaretlemeli");
      await e.mesaj({ tip: "tik" });
      await bekle(300);
      esit(sayac.baslat, 1, "bayat ses erken yoldan YENİDEN başlatılmamalı (kredi)");
      j = await e.job("job_bayat");
      j.durum = "SESLENDIRME"; await e.jobYaz(j);
      await e.mesaj({ tip: "tik" });
      await kosulBekle("yeniden seslendirme", async () => (await e.job("job_bayat"))?.ses_task_id === "t_erken2");
      j = await e.job("job_bayat");
      dogru(!j.ses_bayat && !j.ses_hazir, "bayat bayrağı temizlenmeli");
      esit(j.durum, "SESLENDIRME", "yeni task beklenmeli");
    } finally { geri(); }
  });

  await test("ayar kapalıyken (sesErken=false) ya da test işinde erken ses başlamaz", async () => {
    const job = montajJobu("job_kapali");
    job.durum = "ONAY_BEKLIYOR_PROMPT"; job.test_modu = false; delete job.ses_task_id; job.gorsel_promptlar = [];
    job.senaryo = "Metin."; artifact.senaryoRevGuncelle(job);
    await e.sifirla({ duraksatildi: false, jobs: [job], ayarlar: { sesErken: false, genaipro: { apiKey: "k", voiceId: "v" }, ffmpeg: { port: 8765 } } });
    e.ag.temizle(); helperYollari(e.ag);
    const sayac = { baslat: 0 };
    const geri = genaiproStub(sayac);
    try {
      await e.mesaj({ tip: "tik" });
      await bekle(300);
      esit(sayac.baslat, 0);
      dogru(!(await e.job("job_kapali")).ses_task_id);
    } finally { geri(); }
  });

  grup("yaşam döngüsü — işi bitir");

  await test("'İşi bitir': onay bekleyen iş TAMAM olur, medya korunur, elle bitirildiği kayıtlı", async () => {
    const job = montajJobu("job_bitir");
    job.durum = "ONAY_BEKLIYOR_GORSEL";
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    await medyaYaz("job_bitir", 2);
    const c = await e.mesaj({ tip: "jobBitir", id: "job_bitir" });
    dogru(c.ok && !c.beklemede, JSON.stringify(c));
    const j = await e.job("job_bitir");
    esit(j.durum, "TAMAM");
    esit(j.elle_bitirildi.durum, "ONAY_BEKLIYOR_GORSEL", "hangi aşamada bitirildiği kayıtlı olmalı");
    esit((await gorseldb.jobGorselleri("job_bitir", 0)).filter((r) => r.tur !== "ses").length, 2, "görseller silinmemeli");
    dogru(!(await e.mesaj({ tip: "jobBitir", id: "job_bitir" })).ok, "bitmiş iş yeniden bitirilemez");
  });

  await test("'İşi bitir' bayrağı adım sürerken bırakıldıysa sonraki tik uygular; FFmpeg render sürerken reddedilir", async () => {
    const job = montajJobu("job_bitir_bayrak");
    job.durum = "SESLENDIRME"; job.bitir_istendi = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await e.alarmAtes();
    await kosulBekle("bayrak uygulandı", async () => (await e.durum("job_bitir_bayrak")) === "TAMAM");
    dogru(!(await e.job("job_bitir_bayrak")).bitir_istendi, "bayrak tüketilmeli");

    const render = montajJobu("job_bitir_render");
    render.durum = "FFMPEG_MONTAJ"; render.render_motoru = "ffmpeg"; render.render_asama = "render";
    await e.sifirla({ duraksatildi: true, jobs: [render] });
    const c = await e.mesaj({ tip: "jobBitir", id: "job_bitir_render" });
    dogru(!c.ok && /render/i.test(c.hata), "FFmpeg render sürerken bitirme reddedilmeli: " + JSON.stringify(c));
    const cc = montajJobu("job_bitir_capcut");
    cc.durum = "FFMPEG_MONTAJ"; cc.render_motoru = "capcut"; cc.render_asama = "export_bekliyor";
    await e.sifirla({ duraksatildi: true, jobs: [cc] });
    dogru((await e.mesaj({ tip: "jobBitir", id: "job_bitir_capcut" })).ok, "CapCut export beklerken bitirilebilmeli");
    esit((await e.job("job_bitir_capcut")).render_asama, "tamam", "export kuyruğundan düşmeli");
  });

  await e.sifirla();
}
