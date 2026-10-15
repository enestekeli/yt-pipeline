// Seslendirme, ses dosyası saklama ve altyazı hazırlama adımı.
import * as log from "../lib/log.js";
import * as claude from "../adapters/claude.js";
import * as ses from "../adapters/ses.js";
import * as ffmpeg from "../adapters/ffmpeg.js";
import * as gorseldb from "../lib/gorseldb.js";
import * as parsers from "../lib/parsers.js";
import * as artifact from "../lib/artifact.js";
import * as jobContext from "../lib/job-context.js";
import * as stepRuntime from "../lib/step-runtime.js";

// Ses artifact'ı senaryo değişince bayatlar (INVALIDASYON_DAG: senaryo → ses).
export const sesBayatMi = (job) => !!(job && job.artifacts && job.artifacts.ses && job.artifacts.ses.stale);

// ERKEN SESLENDİRME (secenekler.erken): kalite kararı "devam" dedikten sonra, görsel promptları
// ve Flow üretimi sürerken ses paralel hazırlanır (background.erkenSesYokla). Erken modda adım
// iş DURUMUNU değiştirmez: bekleme job.ses_erken_sonraki ile ölçülür (job.sonrakiKontrol
// Flow'un tik zincirini de bekletirdi), bitince job.ses_hazir = true yazılır. Görsel onayından
// sonra gelen normal SESLENDIRME adımı hazır sesi görüp atlar; senaryo bu arada değiştiyse
// (ses bayat) kredi harcayıp yeniden seslendirir — çapalar kelime zamanlarıyla eşleşmeli.
export async function seslendir(job, runtime, secenekler = {}) {
  const { state, opBasla, opBitir, blobIndir, sonrakiDurum, zamanlama } =
    stepRuntime.gerekli(runtime, ["state", "opBasla", "opBitir", "blobIndir", "sonrakiDurum", "zamanlama"]);
  const erken = !!secenekler.erken;
  const bekleKur = (ms) => { if (erken) job.ses_erken_sonraki = Date.now() + ms; else job.sonrakiKontrol = Date.now() + ms; };
  if (!erken && (job.ses_hazir || job.ses_task_id) && sesBayatMi(job)) {
    // Senaryo, ses başladıktan/bittikten sonra değişti: eski ses kelime zamanlarıyla tutmaz.
    await log.uyari("SESLENDIRME", "senaryo ses başladıktan sonra değişti (ses bayat) → yeniden seslendirme, GenAIPro kredisi bir kez daha harcanacak", { jobId: job.id });
    delete job.ses_task_id; delete job.ses_parcalar; delete job.ses_url; delete job.altyazi_srt; delete job.altyazi_url;
    delete job.kelime_zamanlari; delete job.altyazi_istendi; delete job.altyazi_son_istek; delete job.ses_bekleme_sonu; delete job.altyazi_bekleme_sonu;
    delete job.ses_hazir; delete job.ses_bayat; delete job.aciklama_hazir; delete job.ses_erken_sonraki;
    await state.kaydet(job);
  } else if (!erken && job.ses_hazir) {
    await log.bilgi("SESLENDIRME", "ses görsel üretimiyle paralel hazırlanmıştı — adım atlanıyor", { jobId: job.id });
    delete job.ses_hazir; delete job.ses_erken_sonraki;
    job.onayIstendi = false;
    job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
    return;
  }
  // Bütçeler TEK KAYNAKTAN (lib/step-runtime.js → ZAMANLAMA): render adımı da aynı
  // değerleri okuyor, birini değiştirmek diğerini sessizce ıskalamıyor.
  const SES_POLL_ARALIK_MS = zamanlama.sesPollAralikMs;
  const SES_AZAMI_BEKLEME_MS = zamanlama.sesAzamiBeklemeMs;
  const ALTYAZI_AZAMI_BEKLEME_MS = zamanlama.altyaziAzamiBeklemeMs;
  const ALTYAZI_TEKRAR_ARALIK_MS = zamanlama.altyaziTekrarAralikMs;

// Senaryo zaten TTS'e hazır üretiliyor (işaretsiz, temiz metin) → ayrı anlatım adımı yok.
if (!job.anlatim) job.anlatim = job.senaryo;

// TEST İŞİ: seslendirme yerel yardımcıdan (edge-tts). GenAIPro uzun-formda video başına
// ~25 bin karakter yiyor ve deneme turunda bu maliyet üretime hiç dönüşmüyor. Yerel yol
// ses + KELİME DÜZEYİ SRT döndürüyor; şekil GenAIPro'nunkiyle aynı olduğu için aşağıdaki
// ayrıştırma hattı (kelimeZamanlariSrtden / mikroSrtToNormalSrt) değişmeden çalışıyor.
if (job.test_modu) {
  const f = await claude.formatOku(await jobContext.olustur(job));
  const sesAdi = (await state.ayarlar()).yerel_tts_ses
    || (String(f.dil).toLowerCase().startsWith("türk") ? "tr-TR-AhmetNeural" : "en-US-AndrewNeural");
  const y = await ffmpeg.yerelSes(job.anlatim, sesAdi);
  // MP3 DOĞRUDAN DEPOYA. Montaj sesi job.ses_url'den değil IndexedDB'den okuyor
  // (gorseldb.montajMedyaSeti); yalnızca URL yazmak "capcut: ses dosyası yok" demek.
  // Blob gövdede geldi, ayrıca indirilmiyor — .mp3 isteğini indirme yöneticileri kapıyor.
  await gorseldb.sesEkle(job.id, y.blob);
  job.ses_url = y.url;
  const mikro = parsers.yapisikKelimeleriAyir(parsers.vttToSrt(y.srt), job.anlatim).srt;
  const kelimeZ = parsers.kelimeZamanlariSrtden(mikro);
  if (kelimeZ && kelimeZ.length) job.kelime_zamanlari = kelimeZ; else delete job.kelime_zamanlari;
  job.altyazi_srt = parsers.mikroSrtToNormalSrt(mikro);
  job.altyazi_kaynak_mod = "active_word";
  if (!parsers.srtCueSayisi(job.altyazi_srt)) throw new Error("SES_ALTYAZI_YOK: yerel TTS geçerli SRT üretemedi");
  await log.basari("SESLENDIRME", `TEST — yerel TTS (${sesAdi}): ${Math.round(y.sure)}s, ${y.kelime} kelime, GenAIPro kredisi harcanmadı`, { jobId: job.id });
  artifact.uretildi(job, "ses", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
  job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
  return;
}

// 1) İş henüz başlatılmadıysa: önce KREDİ KONTROLÜ, sonra başlat ve task_id'yi HEMEN kaydet.
//    Böylece sonraki bir hata tekrar denemeye yol açsa bile aynı iş beklenir, kredi 2. kez gitmez.
const sesAyar = await ses.ayar();
const parcali = Array.isArray(job.ses_parcalar) && job.ses_parcalar.length > 0;
if (!job.ses_task_id) {
  const gereken = (job.anlatim || "").length;
  try {
    const kalan = await ses.kredi();
    await log.bilgi("SESLENDIRME", `kredi: ${kalan} · bu video: ~${gereken}`, { jobId: job.id });
    if (kalan < gereken) {
      throw new Error(`oturum: GenAIPro kredisi yetersiz (kalan ${kalan}, gereken ~${gereken}) — kredi yükleyince kaldığı yerden devam eder`);
    }
  } catch (e) {
    if (/yetersiz/i.test(String(e))) throw e; // kredi yoksa dur, boşa deneme yapma
    await log.uyari("SESLENDIRME", "kredi okunamadı, yine de denenecek: " + String(e && e.message || e), { jobId: job.id });
  }
  // Hız KANAL profilinden (format.sesHizi); ölçüm 2026-10-15: 1.0'da ~147 kelime/dk, referanslar ~185.
  const fmt = await claude.formatOku(await jobContext.olustur(job));
  const hiz = Number(fmt.sesHizi) || undefined;
  // PARÇALI (eleven_v4 hazırlığı, ayarla açılır): bölme BİR KEZ yapılıp işe yazılır; sonra her
  // parça ayrı task olarak başlatılır ve her task_id hemen kaydedilir (yarıda kalırsa kalan
  // parçalar sonraki tikte başlatılır, başlayanlar için kredi ikinci kez gitmez).
  if (!parcali && ses.parcalaGerekli(sesAyar, job.anlatim)) {
    const sinir = ses.parcaSiniri(sesAyar);
    job.ses_parcalar = parsers.metniParcala(job.anlatim, sinir).map((p) => ({ metin: p, karakter: p.length }));
    await state.kaydet(job);
    await log.bilgi("SESLENDIRME", `uzun metin ${job.ses_parcalar.length} parçaya bölündü (parça ≤ ${sinir} karakter, model ${sesAyar.modelId || "?"})`, { jobId: job.id });
  }
  if (Array.isArray(job.ses_parcalar) && job.ses_parcalar.length) {
    const n = job.ses_parcalar.length;
    for (let i = 0; i < n; i++) {
      const p = job.ses_parcalar[i];
      if (p.taskId) continue;
      await opBasla(job, "SESLENDIRME");
      p.taskId = await ses.baslat(p.metin, { hiz });
      delete p.metin; // metin işte zaten var; parça kopyasını taşıma
      await opBitir(job);
      await state.kaydet(job);
      await log.basari("SESLENDIRME", `parça ${i + 1}/${n} başladı (task ${p.taskId}), ${p.karakter} karakter${hiz ? `, hız ${hiz}` : ""}`, { jobId: job.id });
    }
    job.ses_task_id = job.ses_parcalar[0].taskId;
    await state.kaydet(job);
    return;
  }
  await opBasla(job, "SESLENDIRME"); // KREDİ harcanmak üzere — worker ölürse iz kalsın
  job.ses_task_id = await ses.baslat(job.anlatim, { hiz });
  await opBitir(job);
  await state.kaydet(job); // KRİTİK: task_id'yi kaybetme
  await log.basari("SESLENDIRME", `üretim başladı (task ${job.ses_task_id}), ${gereken} karakter${hiz ? `, hız ${hiz}` : ""}`, { jobId: job.id });
  return; // sonraki tik sonucu bekleyecek
}

// 2) Var olan işi bekle — bu adım kredi HARCAMAZ, güvenle tekrarlanabilir.
let s;
if (parcali) {
  // Her parça kendi task'ıyla beklenir; hepsi ses + VTT verince yardımcıda birleştirilir.
  const n = job.ses_parcalar.length;
  for (const p of job.ses_parcalar) {
    if (p.hazir) continue;
    const tekrar = !!p.altyazi_istendi && (Date.now() - Number(p.altyazi_son_istek || 0)) >= ALTYAZI_TEKRAR_ARALIK_MS;
    if (tekrar || !p.altyazi_istendi) p.altyazi_son_istek = Date.now();
    const r = await ses.bekle(p.taskId, p.altyazi_istendi, tekrar, "active_word");
    if (r.altyaziIstendi) p.altyazi_istendi = true;
    if (r.hazir && r.url && r.vttMetin) { p.url = r.url; p.vtt = r.vttMetin; p.kelimeZamanlari = r.kelimeZamanlari || null; p.hazir = true; }
    else if (r.hazir) p.sesHazir = true;
  }
  await state.kaydet(job);
  const kalan = job.ses_parcalar.filter((p) => !p.hazir);
  if (kalan.length) {
    const hepsiSes = kalan.every((p) => p.sesHazir);
    const anahtar = hepsiSes ? "altyazi_bekleme_sonu" : "ses_bekleme_sonu";
    const butce = hepsiSes ? ALTYAZI_AZAMI_BEKLEME_MS : SES_AZAMI_BEKLEME_MS;
    if (!job[anahtar]) job[anahtar] = Date.now() + butce;
    if (Date.now() > job[anahtar]) {
      delete job[anahtar];
      if (hepsiSes) throw new Error(`SES_ALTYAZI_YOK: parçalı ses hazır ama ${kalan.length} parçanın altyazısı ${Math.round(butce / 60000)} dakikada dönmedi — task'lar korunuyor; ↻ aynı task'lardan tekrar dener`);
      job.ses_zaman_asimi = true;
      throw new Error(`SES_ZAMAN_ASIMI: parçalı ses üretimi ${Math.round(butce / 60000)} dakikada tamamlanmadı (${n - kalan.length}/${n} hazır) — task'lar korunuyor. ↻ AYNI görevleri beklemeye devam eder (kredi harcamaz).`);
    }
    bekleKur(SES_POLL_ARALIK_MS);
    await log.bilgi("SESLENDIRME", `parçalı ses: ${n - kalan.length}/${n} parça hazır, bekleniyor...`, { jobId: job.id });
    return;
  }
  delete job.ses_bekleme_sonu;
  delete job.altyazi_bekleme_sonu;
  // Birleştirme: parçalar yardımcıya yüklenir, ffmpeg concat + ffprobe süreleri döner; SRT ve
  // kelime zamanları ölçülen sürelerle kaydırılır. Yükleme/birleştirme hatası SESLENDIRME'de kalır
  // ve aynı task'larla tekrarlanır (kredi harcanmaz).
  for (let i = 0; i < n; i++) {
    const blob = await blobIndir(job.ses_parcalar[i].url, `ses parça ${i + 1}`);
    await ffmpeg.sesParcaYukle(job.id, i, blob);
  }
  const b = await ffmpeg.sesBirlestir(job.id, n);
  const srtler = [];
  let kz = [];
  let kzTam = true;
  let ofset = 0;
  for (let i = 0; i < n; i++) {
    const p = job.ses_parcalar[i];
    srtler.push({ srt: parsers.vttToSrt(p.vtt), offset: ofset });
    if (Array.isArray(p.kelimeZamanlari) && p.kelimeZamanlari.length) kz = kz.concat(parsers.kelimeZamanlariKaydir(p.kelimeZamanlari, ofset));
    else kzTam = false;
    ofset += Number(b.sureler[i]) || 0;
  }
  s = { url: "birlesik:" + job.id, altyaziUrl: null, vttMetin: null, srtMetin: parsers.srtBirlestir(srtler),
    kelimeZamanlari: kzTam && kz.length ? kz : null, sesBlob: b.blob, alignmentTani: null };
  await log.basari("SESLENDIRME", `${n} parça birleştirildi: ${b.sureler.map((x) => Math.round(x)).join(" + ")} sn = ${Math.round(b.toplam || ofset)} sn`, { jobId: job.id });
} else {
// Altyazı export'unun yeniden POST edilip edilmeyeceğine BURADA, duvar saatine göre
// karar verilir; adapter'daki "poll sayacı % 4" yoklama aralığına bağlıydı.
const altyaziTekrar = !!job.altyazi_istendi &&
  (Date.now() - Number(job.altyazi_son_istek || 0)) >= ALTYAZI_TEKRAR_ARALIK_MS;
if (altyaziTekrar || !job.altyazi_istendi) job.altyazi_son_istek = Date.now();
// Her zaman active_word (mikro-SRT) iste: aynı task destekliyor, kelime zamanlamaları
// çıkarılıyor, mikroSrtToNormalSrt ile doğal gruplara (max 42 karakter / 7 sn / cümle sonu)
// bölünüyor. Bu, GenAIPro'nun kendi phrase gruplama mantığından bağımsız ve daha tutarlı.
s = await ses.bekle(job.ses_task_id, job.altyazi_istendi, altyaziTekrar, "active_word");
if (s.altyaziIstendi) job.altyazi_istendi = true;
if (!s.hazir) {
  // ses.bekle() BLOKLAMIYOR (tek sorgu). Bu yüzden burada açıkça beklemek şart, yoksa
  // durum SESLENDIRME'de kaldığı için tik 250 ms'de bir zincirlenir ve GenAIPro saniyede
  // ~4 kez sorgulanır. sonrakiKontrol zincirlemeyi SES_POLL_ARALIK_MS kadar erteler.
  //
  // Bütçe tik SAYISI değil duvar saati: tik sayısına dayandığında sınırın gerçek
  // karşılığı alarm periyoduna bağlı kalıyordu ve buradaki yorum 7.5 dk derken
  // gerçek değer 30 dk'ydı (yoklama 15 sn değil 60 sn'de bir oluyordu).
  if (!job.ses_bekleme_sonu) job.ses_bekleme_sonu = Date.now() + SES_AZAMI_BEKLEME_MS;
  if (Date.now() > job.ses_bekleme_sonu) {
    delete job.ses_bekleme_sonu;
    job.ses_zaman_asimi = true; // yenidenDene aynı task'ı beklemeye döner (kredi harcanmaz)
    throw new Error(`SES_ZAMAN_ASIMI: ses üretimi ${Math.round(SES_AZAMI_BEKLEME_MS / 60000)} dakikada tamamlanmadı — task korunuyor. ↻ AYNI görevi beklemeye devam eder (kredi harcamaz).`);
  }
  bekleKur(SES_POLL_ARALIK_MS);
  const kalanDk = Math.max(0, Math.round((job.ses_bekleme_sonu - Date.now()) / 60000));
  await log.bilgi("SESLENDIRME", `ses hazırlanıyor, bekleniyor... (${kalanDk} dk kaldı)`, { jobId: job.id });
  return; // durum SESLENDIRME'de kalır, sonraki tik tekrar bakar
}
delete job.ses_bekleme_sonu;
// Ses hazır olduğu ilk sorguda altyazı genelde HENÜZ üretilmemiştir (üretimi ses.bekle
// tetikler). Bu yüzden altyazıya süre tanınır. Süre dolarsa iş durur:
// altyazısız video onayına geçmek sessiz kalite kaybı üretir.
// İçerik elde edildiyse URL olmasa da yeterli: export sonucu doğrudan cevapta gelebiliyor.
if (!s.altyaziUrl && !s.vttMetin) {
  if (!job.altyazi_bekleme_sonu) job.altyazi_bekleme_sonu = Date.now() + ALTYAZI_AZAMI_BEKLEME_MS;
  if (Date.now() <= job.altyazi_bekleme_sonu) {
    // Yoklamalar arasında gerçekten beklenmeli; yoksa 250 ms zincirlemesiyle bütçe
    // saniyeler içinde tükenir ve altyazıya hiç şans tanınmamış olur.
    bekleKur(SES_POLL_ARALIK_MS);
    const kalanDk = Math.max(0, Math.round((job.altyazi_bekleme_sonu - Date.now()) / 60000));
    await log.bilgi("SESLENDIRME", `ses hazır, altyazı bekleniyor (${kalanDk} dk kaldı)` + (s.tani ? ` — ${s.tani}` : ""), { jobId: job.id });
    return; // SESLENDIRME'de kal, sonraki tik tekrar baksın
  }
  delete job.altyazi_bekleme_sonu;
  throw new Error(`SES_ALTYAZI_YOK: ses hazır ama GenAIPro altyazı URL'si ${Math.round(ALTYAZI_AZAMI_BEKLEME_MS / 60000)} dakikada dönmedi — task korunuyor; ↻ aynı task'tan altyazıyı tekrar dener`);
}
delete job.altyazi_bekleme_sonu;
await log.basari("SESLENDIRME", "ses hazır" + (s.altyaziUrl ? " + altyazı" : " (altyazı yok)"), { jobId: job.id });
}
// MP3 zorunludur. İndirme/saklama başarısızsa SESLENDIRME durumunda kal ve aynı task'ı
// yeniden kontrol et; ikinci kez kredi harcanmaz, sessiz montaja kesinlikle geçilmez.
const sesBlob = s.sesBlob || await blobIndir(s.url, "ses");
await gorseldb.sesEkle(job.id, sesBlob);
job.ses_url = s.url;
job.altyazi_url = s.altyaziUrl || null;
if (s.kelimeZamanlari) {
  job.kelime_zamanlari = s.kelimeZamanlari;
  await log.bilgi("SESLENDIRME", `alignment bulundu: ${s.kelimeZamanlari.length} kelime (${s.alignmentTani && s.alignmentTani.secilen || "?"})`, { jobId: job.id });
} else {
  delete job.kelime_zamanlari;
  if (s.alignmentTani) await log.bilgi("SESLENDIRME", `alignment yok — probe: ${JSON.stringify(s.alignmentTani)}`, { jobId: job.id });
}
// altyazı: VTT sayfa bağlamında çekildi (s.vttMetin) → SRT'ye çevir.
// CDN URL'lerini background fetch edemeyebilir; sayfa bağlamı her URL'e erişir.
if (s.vttMetin || s.srtMetin) {
  let srt = s.srtMetin || parsers.vttToSrt(s.vttMetin);
  // Yapışık kelimeler ("them.And", "Judahhas") senaryoya göre ayrılır; çapa eşleşmesi ve
  // altyazı metni temiz kalsın.
  const ayirma = parsers.yapisikKelimeleriAyir(srt, job.anlatim || job.senaryo);
  if (ayirma.ayrilan) {
    srt = ayirma.srt;
    await log.bilgi("SESLENDIRME", `mikro-SRT'de ${ayirma.ayrilan} yapışık kelime senaryoya göre ayrıldı`, { jobId: job.id });
  }
  // Mikro-SRT → kelime zamanları + doğal gruplu SRT (her iki mod da buradan beslenior).
  const mikroKelime = parsers.kelimeZamanlariSrtden(srt);
  if (mikroKelime && mikroKelime.length) {
    job.kelime_zamanlari = mikroKelime;
    srt = parsers.mikroSrtToNormalSrt(srt);
    await log.bilgi("SESLENDIRME", `mikro-SRT kelime zamanına çevrildi: ${mikroKelime.length} kelime`, { jobId: job.id });
  } else {
    delete job.kelime_zamanlari;
  }
  // Her zaman active_word kaynak: kelime_zamanlari mevcut → mod geçişleri re-fetch gerektirmez.
  job.altyazi_kaynak_mod = "active_word";
  const cueSayisi = parsers.srtCueSayisi(srt);
  if (cueSayisi > 0) {
    job.altyazi_srt = srt;
    await log.basari("SESLENDIRME", `altyazı SRT hazır: ${cueSayisi} cue, ${srt.length} karakter`, { jobId: job.id });
  } else {
    throw new Error("SES_ALTYAZI_YOK: GenAIPro VTT döndü ama geçerli SRT cue üretilemedi — render durduruldu");
  }
} else if (s.altyaziUrl) {
  await log.uyari("SESLENDIRME", "VTT URL var ama içerik çekilemedi → FFMPEG_MONTAJ tekrar dener", { jobId: job.id });
} else {
  await log.uyari("SESLENDIRME", "GenAIPro altyazı URL'si dönmedi → FFMPEG_MONTAJ tetikleyecek", { jobId: job.id });
}
artifact.uretildi(job, "ses", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
if (job.altyazi_srt) artifact.uretildi(job, "altyazi", { senaryoRev: job.artifacts?.senaryo?.rev || 0 });
if (erken) {
  job.ses_hazir = true;
  delete job.ses_erken_sonraki; delete job.ses_erken_hata; delete job.ses_erken_deneme;
  await log.basari("SESLENDIRME", "ses görsel üretimiyle PARALEL hazırlandı — görsel onayından sonra beklenmeyecek", { jobId: job.id });
  return;
}
job.onayIstendi = false;
job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
return;
}
