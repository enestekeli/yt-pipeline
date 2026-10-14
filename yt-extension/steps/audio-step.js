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

export async function seslendir(job, runtime) {
  const { state, opBasla, opBitir, blobIndir, sonrakiDurum, zamanlama } =
    stepRuntime.gerekli(runtime, ["state", "opBasla", "opBitir", "blobIndir", "sonrakiDurum", "zamanlama"]);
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
  await opBasla(job, "SESLENDIRME"); // KREDİ harcanmak üzere — worker ölürse iz kalsın
  job.ses_task_id = await ses.baslat(job.anlatim);
  await opBitir(job);
  await state.kaydet(job); // KRİTİK: task_id'yi kaybetme
  await log.basari("SESLENDIRME", `üretim başladı (task ${job.ses_task_id}), ${gereken} karakter`, { jobId: job.id });
  return; // sonraki tik sonucu bekleyecek
}

// 2) Var olan işi bekle — bu adım kredi HARCAMAZ, güvenle tekrarlanabilir.
// Altyazı export'unun yeniden POST edilip edilmeyeceğine BURADA, duvar saatine göre
// karar verilir; adapter'daki "poll sayacı % 4" yoklama aralığına bağlıydı.
const altyaziTekrar = !!job.altyazi_istendi &&
  (Date.now() - Number(job.altyazi_son_istek || 0)) >= ALTYAZI_TEKRAR_ARALIK_MS;
if (altyaziTekrar || !job.altyazi_istendi) job.altyazi_son_istek = Date.now();
// Her zaman active_word (mikro-SRT) iste: aynı task destekliyor, kelime zamanlamaları
// çıkarılıyor, mikroSrtToNormalSrt ile doğal gruplara (max 42 karakter / 7 sn / cümle sonu)
// bölünüyor. Bu, GenAIPro'nun kendi phrase gruplama mantığından bağımsız ve daha tutarlı.
const s = await ses.bekle(job.ses_task_id, job.altyazi_istendi, altyaziTekrar, "active_word");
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
  job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;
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
    job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;
    const kalanDk = Math.max(0, Math.round((job.altyazi_bekleme_sonu - Date.now()) / 60000));
    await log.bilgi("SESLENDIRME", `ses hazır, altyazı bekleniyor (${kalanDk} dk kaldı)` + (s.tani ? ` — ${s.tani}` : ""), { jobId: job.id });
    return; // SESLENDIRME'de kal, sonraki tik tekrar baksın
  }
  delete job.altyazi_bekleme_sonu;
  throw new Error(`SES_ALTYAZI_YOK: ses hazır ama GenAIPro altyazı URL'si ${Math.round(ALTYAZI_AZAMI_BEKLEME_MS / 60000)} dakikada dönmedi — task korunuyor; ↻ aynı task'tan altyazıyı tekrar dener`);
}
delete job.altyazi_bekleme_sonu;
await log.basari("SESLENDIRME", "ses hazır" + (s.altyaziUrl ? " + altyazı" : " (altyazı yok)"), { jobId: job.id });
// MP3 zorunludur. İndirme/saklama başarısızsa SESLENDIRME durumunda kal ve aynı task'ı
// yeniden kontrol et; ikinci kez kredi harcanmaz, sessiz montaja kesinlikle geçilmez.
const sesBlob = await blobIndir(s.url, "ses");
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
if (s.vttMetin) {
  let srt = parsers.vttToSrt(s.vttMetin);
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
job.onayIstendi = false;
job.durum = sonrakiDurum(job, "ACIKLAMA_YAZILIYOR");
return;
}
