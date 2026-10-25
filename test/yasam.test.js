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
  ag.yolla(/\/gorsel\/\d+$/, (u, s) => y.gorsel(u, s));
  ag.yolla(/\/ses$/, { ok: true });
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

  await test("fren çekiliyken BAŞLAMIŞ sesin yoklaması sürer; görev başlamamışsa (yeni TTS) adım atılmaz", async () => {
    // 2026-10-26: ses gece hazır oldu, Chrome yeniden açılınca akış duraklatılmış kaldı, iş 9 saat bekledi.
    const surdu = async (id) => ((await e.oku("loglar")) || []).some((k) => k.jobId === id && /kredisiz adım sürüyor/.test(k.mesaj));
    const yokla = montajJobu("job_ses_yokla");
    yokla.durum = "SESLENDIRME"; // ses_task_id: "task1" — görev başlamış, adım yalnız yoklar
    await e.sifirla({ duraksatildi: true, jobs: [yokla] });
    await e.alarmAtes();
    await kosulBekle("kredisiz yoklama sürdü", () => surdu("job_ses_yokla"));
    esit(await e.oku("duraksatildi"), true, "fren bırakılmamalı");

    const yeni = montajJobu("job_ses_yeni");
    yeni.durum = "SESLENDIRME";
    delete yeni.ses_task_id; // görev yok: adım kredi harcayıp TTS başlatırdı
    await e.sifirla({ duraksatildi: true, jobs: [yeni] });
    await e.alarmAtes();
    await bekle(300);
    dogru(!(await surdu("job_ses_yeni")), "görevi başlamamış ses frende sürmemeli");
    const j = await e.job("job_ses_yeni");
    dogru(!j.ses_task_id && !j.hata, "adım hiç çalışmamalı: " + JSON.stringify({ hata: j.hata, task: j.ses_task_id }));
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

  await test("kuyruk açmak için ONAY_BEKLIYOR_VIDEO'ya park edilen iş: export yeniden onaysız yakalanır", async () => {
    // Gerçek turda çıkan hata (2026-10-18): export bekleyen iş yeni video sıraya düşmesin diye
    // adimaDon ile ONAY_BEKLIYOR_VIDEO'ya park ediliyor (proje ve capcut_is_id korunuyor).
    // Yoklama yalnız FFMPEG_MONTAJ'a bakıyordu; iki export 2,5 saat masaüstünde durdu.
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.render_asama === "export_bekliyor");
    const c = await e.mesaj({ tip: "adimaDon", id: "job_capcut", hedef: "ONAY_BEKLIYOR_VIDEO" });
    dogru(c.ok, "park etme kabul edilmeli: " + JSON.stringify(c));
    let j = await e.job("job_capcut");
    esit(j.durum, "ONAY_BEKLIYOR_VIDEO");
    esit(j.render_asama, "export_bekliyor", "park edilirken proje korunmalı");
    dogru(!!j.capcut_is_id, "park edilirken capcut_is_id korunmalı");

    await e.alarmAtes();
    await bekle(200);
    esit((await e.durum("job_capcut")), "ONAY_BEKLIYOR_VIDEO", "export yokken park edilmiş iş yerinde kalmalı");

    k.ayarla({ durum: "hazir", dosya: "C:/Users/x/Desktop/ytp_" + k.IS_ID + ".mp4" });
    await e.alarmAtes();
    await kosulBekle("park edilmiş işin export'u yakalandı", async () => (await e.durum("job_capcut")) === "TAMAM");
    j = await e.job("job_capcut");
    esit(j.render_asama, "tamam");
    dogru(String(j.final_video).includes(".mp4"), "çıktı yolu yazılmalı");
    esit(e.ag.sayi(/\/capcut\/.*\/olustur$/), 1, "park edilmiş iş yeniden onaylanmadan yakalanmalı, proje yeniden kurulmamalı");
  });

  await test("akış DURAKLATILMIŞKEN de export yakalanır (yeniden yükleme sonrası), başka adım çalışmaz", async () => {
    // 2026-10-20: uzantı yeniden yüklenince akış duraklatıldı; alarm hiçbir şey yapmadan döndüğü için
    // masaüstündeki iki export ~24 saat yakalanmadı.
    const k = await capcutKur();
    await e.mesaj({ tip: "tik" });
    await kosulBekle("proje kuruldu", async () => (await e.job("job_capcut"))?.render_asama === "export_bekliyor");
    await chrome.storage.local.set({ duraksatildi: true });       // yeniden yükleme / Chrome açılışı
    const olusturOnce = k.say.olustur;
    k.ayarla({ durum: "hazir", dosya: "C:/Users/x/Desktop/ytp_" + k.IS_ID + ".mp4" });
    let j = await e.job("job_capcut"); j.sonrakiKontrol = 0; await e.jobYaz(j);
    await e.alarmAtes();
    await kosulBekle("duraklatılmışken export yakalandı", async () => (await e.durum("job_capcut")) === "TAMAM");
    esit(k.say.olustur, olusturOnce, "duraklatılmışken başka adım (proje kurma) çalışmamalı");
    esit((await chrome.storage.local.get("duraksatildi")).duraksatildi, true, "fren bırakılmamalı");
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
    dogru(/sürüm uyumsuz/.test(h.hata) && /sablon-cikar\.js/.test(h.hata) && !/FFmpeg/.test(h.hata), "hata çözüm adımlarını söylemeli, FFmpeg yedeğinden söz etmemeli: " + h.hata);
    esit(h.render_motoru, "capcut", "motor değişmemeli");
    esit(e.ag.sayi(/\/capcut\/.*\/gorsel\/\d+$/), 0, "uyumsuzluk MEDYA YÜKLENMEDEN yakalanmalı");
    esit(e.ag.sayi(/\/capcut\/.*\/olustur$/), 0, "açılmayacak draft üretilmemeli");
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
    const c = await e.mesaj({ tip: "baslikSec", id: "job_baslik_sira", indeksler: [3, 0, 2], aBasligi: "Serbest A", aKapak1: "SERBEST KAPAK" });
    dogru(c.ok, JSON.stringify(c));
    let j = await e.job("job_baslik_sira");
    esit(j.secilen_basliklar.map((b) => b.baslikDe), ["B3", "B0", "B2"], "numara sırasına dizilmemeli");
    esit(j.baslik_ozel, "Serbest A");
    await kosulBekle("paket kuruldu", async () => (await e.job("job_baslik_sira")).baslik === "Serbest A", 5000);
    j = await e.job("job_baslik_sira");
    esit(j.baslik_paketleri[0].baslik, "Serbest A", "A paketi serbest metin olmalı");
    esit(j.baslik_paketleri[0].kapakYazisi, "SERBEST KAPAK", "serbest kapak yazısı öneriden gelenin yerine geçmeli");
    esit(j.baslik_paketleri[0].kapakYazisi2, "", "verilmeyen 2. kapak yazısı öneriden kalır");
    dogru(!j.baslik_ozel_kapaklar, "kapak yazıları tüketilmeli");
    esit(j.baslik_paketleri[1].baslik, "B0");
    dogru(!j.baslik_ozel, "tüketilmeli");
  });

  await test("artifactYenile ve adimaDon iş akışında olmayan adıma geri sarmaz", async () => {
    // Shorts alt işinin akışında kalite (GEMINI_KONTROL) yok: durum atanır, sonraki tik "tanınmayan
    // durum" ile HATA'ya çekerdi ve yenidenDene aynı duruma dönüp yine HATA verirdi.
    const job = montajJobu("job_akis_disi");
    job.durum = "ONAY_BEKLIYOR_VIDEO";
    job.channelId = "kanal-x";
    job.channelSnapshot = { workflow: { id: "shorts", adimlar: ["visual", "media", "audio", "render"] } };
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "artifactYenile", id: "job_akis_disi", dan: "gemini" });
    dogru(!c.ok && /akışında o adım yok/.test(c.hata), JSON.stringify(c));
    const d = await e.mesaj({ tip: "adimaDon", id: "job_akis_disi", hedef: "SENARYO_YAZILIYOR" });
    dogru(!d.ok && /akışında o adım yok/.test(d.hata), JSON.stringify(d));
    esit(await e.durum("job_akis_disi"), "ONAY_BEKLIYOR_VIDEO", "durum değişmemeli");
    const ok = await e.mesaj({ tip: "artifactYenile", id: "job_akis_disi", dan: "ses" });
    dogru(ok.ok, "akıştaki adım (audio) kapıdan geçmeli: " + JSON.stringify(ok));
    esit(await e.durum("job_akis_disi"), "SESLENDIRME");
  });

  await test("açıklamayı yeniden üretmek (MCP aciklama_yenile) sesten önceki işi seslendirmesiz ilerletmez", async () => {
    const job = montajJobu("job_aciklama_erken");
    job.durum = "ONAY_BEKLIYOR_GORSEL";
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "artifactYenile", id: "job_aciklama_erken", dan: "aciklama" });
    dogru(!c.ok && /ses ve altyazı hazır olmadan/.test(c.hata), JSON.stringify(c));
    esit(await e.durum("job_aciklama_erken"), "ONAY_BEKLIYOR_GORSEL", "durum değişmemeli");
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

  await test("'İşi bitir' bayrağı adım sürerken bırakıldıysa sonraki tik uygular; CapCut medya yüklenirken reddedilir", async () => {
    const job = montajJobu("job_bitir_bayrak");
    job.durum = "SESLENDIRME"; job.bitir_istendi = true;
    await e.sifirla({ duraksatildi: false, jobs: [job] });
    await e.alarmAtes();
    await kosulBekle("bayrak uygulandı", async () => (await e.durum("job_bitir_bayrak")) === "TAMAM");
    dogru(!(await e.job("job_bitir_bayrak")).bitir_istendi, "bayrak tüketilmeli");

    const render = montajJobu("job_bitir_render");
    render.durum = "FFMPEG_MONTAJ"; render.render_motoru = "capcut"; render.render_asama = "medya_yukleniyor";
    await e.sifirla({ duraksatildi: true, jobs: [render] });
    const c = await e.mesaj({ tip: "jobBitir", id: "job_bitir_render" });
    dogru(!c.ok && /kuruluyor|yükleniyor/i.test(c.hata), "CapCut medya yüklenirken bitirme reddedilmeli: " + JSON.stringify(c));
    const cc = montajJobu("job_bitir_capcut");
    cc.durum = "FFMPEG_MONTAJ"; cc.render_motoru = "capcut"; cc.render_asama = "export_bekliyor";
    await e.sifirla({ duraksatildi: true, jobs: [cc] });
    dogru((await e.mesaj({ tip: "jobBitir", id: "job_bitir_capcut" })).ok, "CapCut export beklerken bitirilebilmeli");
    esit((await e.job("job_bitir_capcut")).render_asama, "tamam", "export kuyruğundan düşmeli");
  });


  grup("kare yenileme — toplu kuyruk");

  await test("toplu yenileme: henüz üretilmemiş kare varsa hiçbiri kuyruğa alınmaz, kare numarası söylenir", async () => {
    const job = montajJobu("job_toplu_red", 8);
    job.durum = "ONAY_BEKLIYOR_GORSEL"; job.flow_index = 6;
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "gorselDegistirToplu", id: "job_toplu_red", indeksler: [1, 6, 7] });
    dogru(!c.ok && /henüz üretilmemiş: kare 7, 8/.test(c.hata), JSON.stringify(c));
    const j = await e.job("job_toplu_red");
    esit(j.durum, "ONAY_BEKLIYOR_GORSEL");
    dogru(!j.gorsel_degistir_kuyruk, "kuyruk yazılmamalı");
    esit(await e.oku("duraksatildi"), true, "reddedilen istek freni bırakmaz");
  });

  await test("toplu yenileme: kuyruk + istek kimliği yazılır; kesin hatada kalan kareler raporlanır, iş kapıya döner", async () => {
    // Test ortamında Flow projesi seçili değil: üretim kesin hatayla düşer (kredi harcanmadı).
    const job = montajJobu("job_toplu", 6);
    job.durum = "ONAY_BEKLIYOR_GORSEL"; job.flow_index = 6;
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const c = await e.mesaj({ tip: "gorselDegistirToplu", id: "job_toplu", indeksler: [1, 4, 4, 5] });
    dogru(c.ok && c.adet === 3 && Number.isFinite(c.istek), "tekrarlı indeks tekilleşir: " + JSON.stringify(c));
    await kosulBekle("iş kapıya döndü", async () => (await e.durum("job_toplu")) === "ONAY_BEKLIYOR_GORSEL");
    const j = await e.job("job_toplu");
    esit(j.gorsel_degistir_sonuc.istek, c.istek);
    esit(j.gorsel_degistir_sonuc.istenen, [2, 5, 6]);
    esit(j.gorsel_degistir_sonuc.yenilenen, []);
    esit(j.gorsel_degistir_sonuc.kalan, [2, 5, 6], "hiçbiri yenilenmedi → hepsi kalan");
    dogru(j.gorsel_degistir_sonuc.hata && j.gorsel_degistir_sonuc.bitti, JSON.stringify(j.gorsel_degistir_sonuc));
    esit(j.gorsel_degistir_hatasi.kare, 2);
    for (const alan of ["gorsel_degistir_kuyruk", "gorsel_degistir_istek", "gorsel_degistir_idx", "gorsel_degistir_sonra", "gorsel_degistir_bekleyen"]) {
      dogru(!(alan in j), alan + " temizlenmeli");
    }
    esit(j.durum, "ONAY_BEKLIYOR_GORSEL", "HATA'ya düşmemeli");
  });


  grup("2026-10-24 — geçici kişi kartı ve takılma uyarısı");

  await test("geçici kişi kartı: üretilmemiş karelere uygulanır, üretilmişler raporlanır; geçersiz ad reddedilir", async () => {
    const job = montajJobu("job_kart", 4);
    job.durum = "ONAY_BEKLIYOR_GORSEL"; job.flow_index = 2;
    job.gorsel_promptlar = [
      "1. Gate (A) The man born blind sits by the gate.",
      "2. Pool (H) the pool of Siloam at noon.",
      "3. Neighbors (A) neighbors question the beggar in the street.",
      "4. Clay (A) Jesus kneels, the blind man waiting beside him.",
    ];
    job.gorsel_capalar = ["a", "b", "c", "d"];
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    const kart = "a thin man of about thirty with short black hair, a short black beard and a torn brown tunic";
    const c = await e.mesaj({ tip: "mcpKisiKarti", id: "job_kart", kisiler: { "the blind man": { kart, eslesme: ["the man born blind", "the beggar"] } } });
    dogru(c.ok, JSON.stringify(c));
    esit(c.uygulanan_kare, [3, 4], "üretilmemiş kareler");
    esit(c.uretilmis_kareler, [1], "üretilmiş karede kişi geçiyor ama dokunulmadı");
    const j = await e.job("job_kart");
    dogru(/The beggar is a thin man of about thirty/.test(j.gorsel_promptlar[2]) && /The blind man is a thin man/.test(j.gorsel_promptlar[3]), JSON.stringify(j.gorsel_promptlar));
    dogru(!/is a thin man/.test(j.gorsel_promptlar[0]), "üretilmiş kare değişmedi");
    esit(j.gorsel_capalar, ["a", "b", "c", "d"], "çapalar korunur");
    esit(Object.keys(j.gecici_karakterler.kisiler), ["the blind man"]);
    const red = await e.mesaj({ tip: "mcpKisiKarti", id: "job_kart", kisiler: { "kör adam!": { kart } } });
    dogru(!red.ok && /İngilizce/.test(red.hata), JSON.stringify(red));
  });

  await test("MCP köprüsü takılmayı söyler: fren çekiliyken akıştaki iş takildi döner", async () => {
    const job = montajJobu("job_takili", 3);
    job.durum = "FLOW_URETIM"; job.flow_index = 1;
    await e.sifirla({ duraksatildi: true, jobs: [job] });
    let verildi = false, sonuc = null;
    e.ag.yolla(/\/session$/, { ok: true, token: "tk" });
    e.ag.yolla(/\/mcp\/uzanti\/komutlar$/, () => {
      if (verildi) return { ok: true, komutlar: [] };
      verildi = true;
      return { ok: true, komutlar: [{ id: "k1", mesaj: { tip: "mcpIs", id: "job_takili" } }] };
    });
    e.ag.yolla(/\/mcp\/uzanti\/sonuc$/, (u, secenekler) => { sonuc = JSON.parse(secenekler.body); return { ok: true }; });
    await e.alarmAtes();
    await kosulBekle("köprü cevabı", async () => !!sonuc);
    const t = sonuc.cevap && sonuc.cevap.is && sonuc.cevap.is.takildi;
    dogru(t && /duraklatılmış/.test(t.sebep), JSON.stringify(sonuc.cevap && sonuc.cevap.is && { durum: sonuc.cevap.is.durum, takildi: t }));
  });

  await e.sifirla();
}
