// Montaj (render) adımı: video onay kapısı, sahne planı, FFmpeg ve CapCut motorları.
//
// Bu adım HATTIN SONU: bir MP4 doğrulanana kadar hiçbir dal işi TAMAM'a çekmez. Motor
// ayrımı (ffmpeg / capcut) durum adında değil iş alanlarında taşınır — durum adı
// FFMPEG_MONTAJ kalıyor, şema göçü riski alınmıyor.
import * as log from "../lib/log.js";
import * as claude from "../adapters/claude.js";
import * as ses from "../adapters/ses.js";
import * as ffmpeg from "../adapters/ffmpeg.js";
import * as capcut from "../adapters/capcut.js";
import * as gorseldb from "../lib/gorseldb.js";
import * as parsers from "../lib/parsers.js";
import * as artifact from "../lib/artifact.js";
import * as bildirim from "../lib/bildirim.js";
import * as renderPlan from "../lib/render-plan.js";
import * as jobContext from "../lib/job-context.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import { PROMPT_IMZASI } from "../lib/sahneplan.js";
import { MONTAJ_MOTORLARI, VARSAYILAN_MONTAJ_MOTORU } from "../lib/sozlesme.js";

// Render semantiği sürümü. Aynı SRT/ayar/medya girdileriyle farklı MP4 üretecek
// FFmpeg filtre veya ASS compiler davranışı değişirse artır (girdi değişmese bile).
// Örnekler: highlight rengi, gap davranışı, xfade parametresi, font size vb.
export const FFMPEG_FILTRE_REV = 18; // 18: mikro-SRT + active_word/phrase render ayrımı, font/margin değişiklikleri

// Sahne planı için LLM'e tanınan toplam süre (çapa yolu tutunca hiç kullanılmaz).
const SAHNE_PLANI_ZAMAN_ASIMI_MS = 90000;

// Montaj motorunu işe SABİTLE. Ayar sonradan değişse bile süren iş motor değiştirmemeli:
// medya yardımcıya motorun kendi kimliğiyle yüklendi, proje/çıktı ona göre üretiliyor.
// Motor ancak montaj yeniden kurulduğunda (↺ / montaj_revizyon artınca) yeniden seçilir.
export async function montajMotoru(job, state) {
  // Shorts CapCut'ta kurulur (operatör kararı): dikey tuval, kapanış kartı ve altyazı konumu
  // CapCut taslağında uygulanıyor; FFmpeg yolu bunları bilmez. Ayar ne derse desin sabit.
  if (job.tur === "shorts") { job.render_motoru = "capcut"; return "capcut"; }
  if (MONTAJ_MOTORLARI.includes(job.render_motoru)) return job.render_motoru;
  const a = await state.ayarlar();
  const secilen = MONTAJ_MOTORLARI.includes(a.montajMotoru) ? a.montajMotoru : VARSAYILAN_MONTAJ_MOTORU;
  job.render_motoru = secilen;
  return secilen;
}

// render_asama UI etiketi değil: worker ölüp iş yeniden ele alındığında "neredeydik"
// sorusunu bu alan cevaplıyor.
async function asamaYaz(job, asama, state) {
  if (job.render_asama === asama) return;
  job.render_asama = asama;
  await state.kaydet(job);
}

export function timingReviewKarari(job, timingKaynak, scenePlanRedSebebi) {
  const kaynak = String(timingKaynak || "").trim();
  const policy = job && job.channelSnapshot && job.channelSnapshot.videoQuality
    && job.channelSnapshot.videoQuality.timing && typeof job.channelSnapshot.videoQuality.timing === "object"
    ? job.channelSnapshot.videoQuality.timing
    : null;

  // Geriye uyumluluk: kanal policy yoksa eski davranış korunur. Yalnız helper'ın açıkça
  // reddettiği scene plan review'a düşer; scene plan üretilmemiş fallback eski akış gibi biter.
  if (!policy) {
    return scenePlanRedSebebi
      ? { review: true, sebep: scenePlanRedSebebi, policy: null }
      : { review: false, sebep: null, policy: null };
  }

  const required = String(policy.required || "").trim();
  const accepted = Array.isArray(policy.accepted)
    ? policy.accepted.map((x) => String(x || "").trim()).filter(Boolean)
    : [];
  const kabul = accepted.length ? accepted : (required ? [required] : ["semantic_scene_plan"]);
  const fallbackPolicy = String(policy.fallbackPolicy || "review").trim();
  const kaynakKabul = kaynak && kabul.includes(kaynak);

  if (kaynakKabul) return { review: false, sebep: null, policy };
  if (fallbackPolicy === "accept" && !required && !accepted.length && !scenePlanRedSebebi)
    return { review: false, sebep: null, policy };
  if (fallbackPolicy === "accept" && kaynak && accepted.includes(kaynak))
    return { review: false, sebep: null, policy };

  const hedef = accepted.length ? accepted.join(", ") : (required || "semantic_scene_plan");
  const sebep = scenePlanRedSebebi
    ? scenePlanRedSebebi
    : `kanal timing policy ${hedef} istedi; helper ${kaynak || "bilinmeyen"} üretti`;
  return { review: true, sebep, policy };
}

// CapCut proje adı TÜRKÇE başlıktan türer: operatör CapCut'ta projeleri Türkçe adla
// bulsun. Çeviri bir kez yapılır ve kaynağıyla birlikte işe yazılır; başlık sonradan
// değişirse (başlık adımı yeniden çalıştı) yeniden çevrilir. Kanal zaten Türkçeyse
// sağlayıcıya gidilmez. Çeviri başarısız olursa özgün başlık kullanılır — ad yüzünden
// montaj durmamalı.
export async function projeAdiBasligi(job, runtime) {
  const baslik = String(job.baslik || "").trim();
  if (!baslik) return "";
  const kayit = job.baslik_tr;
  if (kayit && kayit.kaynak === baslik && kayit.metin) return kayit.metin;
  try {
    const sr = await runtime.saglayiciCoz("baslik", job);
    const dil = String((sr.context && sr.context.format && sr.context.format.dil) || "").toLocaleLowerCase("tr");
    const tr = dil.startsWith("türk") ? baslik : await sr.adapter.basligiTurkceyeCevir(baslik);
    if (!tr) throw new Error("çeviri boş döndü");
    job.baslik_tr = { kaynak: baslik, metin: tr };
    if (tr !== baslik) await log.bilgi("FFMPEG_MONTAJ", `CapCut proje adı Türkçe başlıktan: "${tr}"`, { jobId: job.id });
    return tr;
  } catch (e) {
    await log.uyari("FFMPEG_MONTAJ", "başlık Türkçeye çevrilemedi, CapCut projesi özgün başlıkla adlandırılıyor: " + String((e && e.message) || e), { jobId: job.id });
    return baslik;
  }
}

// CapCut motoru adımı. FFmpeg'den TEMELDEN farklı bitiyor: proje kuruluyor, sonra iş
// operatörün Export'una bakıyor. Tik her uyandığında buradan geçip export'u yokluyor.
//
// Hiçbir dalda "TAMAM" denmiyor — yalnızca doğrulanmış MP4 yakalandığında. Bu ayrım
// kaybolursa operatör hiç export etmeden video hazır görünür.
async function capcutAdimi(job, scenePlan, runtime) {
  const { state, zamanlama } = runtime;
  const SES_POLL_ARALIK_MS = zamanlama.sesPollAralikMs;
  // Plan YALNIZCA proje kurulurken gerekiyor. Export beklenirken kurmak boşa iş; dahası
  // plan eksikse (ör. bir görsel sonradan stale oldu) sırf yoklama yapmak isterken hata
  // fırlatıp operatörün beklediği işi düşürüyordu.
  const planiKur = async () => {
    const ayarlar = await state.ayarlar();
    const plan = renderPlan.planKur({ ...job, scene_plan: scenePlan ? { plan: scenePlan } : job.scene_plan }, ayarlar);
    if (plan.hatalar.length) throw new Error("capcut: plan eksik — " + plan.hatalar.join(" · "));
    return plan;
  };

  // Proje kurulu değilse kur. projeKur idempotent: hazır projeye DOKUNMUYOR (operatörün
  // düzenlemeleri ve mevcut export korunur).
  if (job.render_asama !== "export_bekliyor" || !job.capcut_is_id) {
    await asamaYaz(job, "medya_yukleniyor", state);
    const projeBasligi = await projeAdiBasligi(job, runtime);
    const r = await capcut.projeKur(job, await planiKur(), projeBasligi);
    if (r.uyumsuz && job.tur === "shorts") {
      // FFmpeg dikey tuvali ve kapanış kartını bilmiyor: Shorts için sessiz yatay yedek yok.
      throw new Error("capcut: Shorts CapCut gerektiriyor ama sürüm uyumsuz — " + r.uyumsuz.mesaj);
    }
    if (r.uyumsuz) {
      // CapCut güncellenmiş ve şablon eski şemadan çıkarılmış. Üretilecek draft açılmayabilir.
      // VARSAYILAN: DUR. Eskiden sessizce FFmpeg'e düşüyordu; 2026-10-14'te CapCut 9.6'ya
      // geçince iş kimse fark etmeden FFmpeg render'ına girdi ve CapCut draft'ı hiç oluşmadı.
      // Operatör CapCut istediyse FFmpeg çıktısı "biten video" değil, yanlış video. Düşme
      // yalnız ayarla (capcutUyumsuzsaFfmpeg) açılır; o zaman da akış kaydına düşer.
      const ayarlar = await state.ayarlar();
      if (!ayarlar.capcutUyumsuzsaFfmpeg) {
        // CAPCUT_ENGEL: yeniden denemek sürümü değiştirmez; genel hata gibi 3 tur beklemek yerine hemen HATA.
        throw new Error("capcut: CAPCUT_ENGEL: sürüm uyumsuz — " + r.uyumsuz.mesaj
          + " ÇÖZÜM: 1) CapCut'ta 'sablon' projesini aç, küçük bir değişiklik yapıp kaydet, CapCut'ı tamamen kapat; "
          + "2) node ffmpeg-helper/capcut/sablon-cikar.js çalıştır; 3) işi yeniden dene. "
          + "FFmpeg'e düşmesini istiyorsan Ayarlar'dan 'CapCut uyumsuzsa FFmpeg ile bitir' seçeneğini aç.");
      }
      job.render_motoru = "ffmpeg";
      delete job.render_asama;
      delete job.capcut_is_id;
      delete job.capcut_proje;
      await log.uyari("FFMPEG_MONTAJ", "CapCut devre dışı → FFmpeg ile devam: " + r.uyumsuz.mesaj, { jobId: job.id });
      await state.kaydet(job);
      return;
    }
    job.capcut_is_id = r.isId;
    job.capcut_proje = r.proje;
    job.timing_kaynak = r.timingKaynak || null;
    job.timing_rev = r.timingRev || null;
    job.scene_plan_red_sebebi = r.scenePlanRedSebebi || null;
    job.scene_plan_timing_girdi = r.timingGirdi || null;
    const timingKarari = timingReviewKarari(job, r.timingKaynak, r.scenePlanRedSebebi);
    if (r.scenePlanRedSebebi) {
      delete job.scene_plan;
      job.scene_plan_hatasi = r.scenePlanRedSebebi;
    }
    if (timingKarari.review) {
      job.video_health = { timing: "degraded", reason: timingKarari.sebep, source: r.timingKaynak || null, revision: r.timingRev || null };
    } else {
      delete job.video_health;
      if (!r.scenePlanRedSebebi) delete job.scene_plan_hatasi;
    }
    job.render_asama = "export_bekliyor";
    await state.kaydet(job);
    if (r.yenidenKuruldu) {
      await log.basari("FFMPEG_MONTAJ", `CapCut projesi hazır: ${r.proje} — CapCut'ta açıp Export'a bas (1080p/30fps)`, { jobId: job.id });
      await bildirim.kapiBildir(job);
    }
  }

  await capcutExportYokla(job, runtime);
}

// Export'u yokla. Uzun sürebilir (operatöre bağlı) — tik zincirini meşgul etmemek için
// yoklama aralığı ses yoklamasıyla aynı bütçeden. Ayrı fonksiyon: export bekleyen iş artık
// kuyruğu tutmuyor (atilBekliyor), yoklamayı tik her export_bekliyor iş için buradan yapar.
export async function capcutExportYokla(job, runtime) {
  const { state, zamanlama } = runtime;
  const SES_POLL_ARALIK_MS = zamanlama.sesPollAralikMs;
  const durum = await capcut.durum(job);
  job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;

  if (durum.durum === "proje_yok") {
    // Girdiler değişmiş ya da proje silinmiş: bir sonraki tikte yeniden kurulacak.
    delete job.capcut_is_id;
    job.render_asama = "hazirlik";
    await log.uyari("FFMPEG_MONTAJ", "CapCut projesi geçersizleşti — yeniden kurulacak", { jobId: job.id });
    await state.kaydet(job);
    return;
  }
  if (durum.durum === "gecersiz") {
    // En sık sebep: operatör 720p export etti ya da kuyrukta YANLIŞ projeyi export etti.
    // İş TAMAM'a çekilmiyor; operatör doğru ayarla yeniden export edince yakalanacak.
    await log.uyari("FFMPEG_MONTAJ", "export doğrulamayı geçmedi: " + (durum.hatalar || []).join(" · ")
      + " — CapCut'ta 1080p/30fps ile yeniden export et", { jobId: job.id });
    await state.kaydet(job);
    return;
  }
  if (durum.durum !== "hazir") {
    if (durum.durum === "cikti_yaziliyor" || durum.durum === "yaziliyor") job.render_asama = "cikti_yaziliyor";
    await state.kaydet(job);
    return;
  }

  const finalTimingKarari = timingReviewKarari(job, job.timing_kaynak, job.scene_plan_red_sebebi);
  job.final_video = "capcut. Çıktı: " + durum.dosya;
  job.montaj_ozet = "capcut montaj (" + job.capcut_proje + ")" + (finalTimingKarari.review ? " · ⚠️ SENKRON REVIEW" : "");
  // KAYNAK DAMGASI: CapCut yolunda "aynı girdi → aynı çıktı" garantisi YOK, operatör
  // timeline'a dokunmuş olabilir. İleride "neden yeniden render aldı/almadı" karmaşası
  // çıkmasın diye artifact'a yazılıyor.
  artifact.uretildi(job, "mp4", { motor: "capcut", proje: job.capcut_proje, operatorDuzenleyebilir: true, timingKaynak: job.timing_kaynak || null, timingRev: job.timing_rev || null });
  delete job.render_izni;
  job.render_asama = "tamam";
  job.durum = finalTimingKarari.review ? "ONAY_BEKLIYOR_VIDEO" : "TAMAM";
  const toplamSure = job.olusturuldu ? Date.now() - new Date(job.olusturuldu).getTime() : 0;
  if (finalTimingKarari.review) {
    await log.uyari("FFMPEG_MONTAJ", "CapCut çıktısı doğrulandı ama kanal timing policy nedeniyle video review kapısında tutuluyor: " + durum.dosya, { jobId: job.id, sure: toplamSure });
  } else {
    await log.basari("FFMPEG_MONTAJ", "CapCut çıktısı doğrulandı: " + durum.dosya, { jobId: job.id, sure: toplamSure });
  }
  await state.kaydet(job);
}

// ONAY_BEKLIYOR_VIDEO: operatör ya render izni verir ya da senkron uyarılı MP4'ü bilinçli kabul eder.
export async function videoOnayi(job, runtime) {
  const { onayKapisi } = stepRuntime.gerekli(runtime, ["onayKapisi"]);
    if (await onayKapisi(job)) {
      if (job.final_video && job.video_health && job.video_health.timing === "degraded") {
        job.video_health = { ...job.video_health, reviewed: true, reviewedAt: new Date().toISOString() };
        delete job.render_izni;
        job.render_asama = "tamam";
        job.durum = "TAMAM";
        await log.basari("ONAY_BEKLIYOR_VIDEO", "operatör senkron uyarılı MP4'ü bilinçli kabul etti", { jobId: job.id });
      } else {
        job.render_izni = true;
        job.durum = "FFMPEG_MONTAJ";
      }
    }
}

// FFMPEG_MONTAJ: altyazı kurtarma → tazelik kapısı → sahne planı → motor seçimi.
// Yerel ffmpeg yardımcısı: görseller + zoom + altyazı + ses → MP4 (tek adım, arka planda, sağlam).
export async function montajla(job, runtime) {
  const { state, adimiCalistir, blobIndir, zamanlama } =
    stepRuntime.gerekli(runtime, ["state", "adimiCalistir", "blobIndir", "zamanlama"]);
  // Yoklama aralığı ve altyazı kurtarma penceresi audio adımıyla AYNI kaynaktan gelir.
  const SES_POLL_ARALIK_MS = zamanlama.sesPollAralikMs;
  const ALTYAZI_KURTARMA_SURESI_MS = zamanlama.altyaziKurtarmaSuresiMs;

    if (!job.render_izni) {
      job.durum = "ONAY_BEKLIYOR_VIDEO";
      job.elleOnay = false;
      job.final_video = null;
      await log.uyari("FFMPEG_MONTAJ", "render izni yok — altyazı stili/onay ekranına dönüldü", { jobId: job.id });
      await state.kaydet(job);
      return;
    }
    // SES DEPODA MI? Montaj sesi job.ses_url'den değil IndexedDB'den okuyor. URL yazılmış
    // ama blob saklanmamışsa montaj "ses dosyası yok" diye patlıyor ve tek çare üretilmiş
    // görselleri çöpe atıp baştan başlamak oluyordu. URL duruyorsa burada indirip onarıyoruz;
    // indirme de olmazsa hata zaten aynı yerden çıkar, sessiz bir bozulma eklenmiş olmaz.
    try {
      // Tek anahtar: bütün görsel kayıtlarını çekmek yalnız "ses var mı" sorusu için fazlaydı.
      const sesVar = await gorseldb.sesMevcutMu(job.id);
      if (!sesVar && job.test_modu && job.anlatim) {
        // Test işinde yeniden üretmek bedava ve indirmeden güvenli: ses gövdede geliyor.
        const f2 = await claude.formatOku(await jobContext.olustur(job));
        const sesAdi2 = (await state.ayarlar()).yerel_tts_ses
          || (String(f2.dil).toLowerCase().startsWith("türk") ? "tr-TR-AhmetNeural" : "en-US-AndrewNeural");
        const y2 = await ffmpeg.yerelSes(job.anlatim, sesAdi2);
        await gorseldb.sesEkle(job.id, y2.blob);
        job.ses_url = y2.url;
        await log.uyari("FFMPEG_MONTAJ", "ses deposu boştu — yerel TTS ile yeniden üretildi (kredi harcanmadı)", { jobId: job.id });
      } else if (!sesVar && job.ses_url) {
        const b = await blobIndir(job.ses_url, "ses");
        await gorseldb.sesEkle(job.id, b);
        await log.uyari("FFMPEG_MONTAJ", "ses deposu boştu — kayıtlı URL'den yeniden indirildi", { jobId: job.id });
      }
    } catch (e) {
      await log.uyari("FFMPEG_MONTAJ", "ses onarımı denendi, olmadı: " + String(e && e.message || e), { jobId: job.id });
    }

    // CapCut projesi kurulu ve top OPERATÖRDE: burada yapılacak tek iş export'u yoklamak.
    // Bu dal olmadan her tik (15 sn) altyazı tazeliği + scene plan + render planı yeniden
    // kuruluyordu; operatör saatlerce beklerken bu hem boşa iş hem log çöplüğü demek.
    if (job.render_asama === "export_bekliyor" && job.capcut_is_id && (await montajMotoru(job, state)) === "capcut") {
      await capcutAdimi(job, null, runtime);
      return;
    }
    // altyazi_srt boşsa GenAIPro'dan tekrar dene (ses yeniden indirilmez, sadece subtitle endpoint).
    // altyaziGetir tek sorgu yapar (bloke etmez); hazır değilse süre bütçeli retry (altyazi_kurtarma_sonu).
    if ((!job.altyazi_srt || !job.altyazi_srt.trim()) && job.ses_task_id && !job.ses_parcalar) {
      try {
        const r = await ses.altyaziGetir(job.ses_task_id);
        if (r.vttMetin) {
          let srt = parsers.yapisikKelimeleriAyir(parsers.vttToSrt(r.vttMetin), job.anlatim || job.senaryo).srt;
          const kw = parsers.kelimeZamanlariSrtden(srt);
          if (kw && kw.length) { job.kelime_zamanlari = kw; srt = parsers.mikroSrtToNormalSrt(srt); job.altyazi_kaynak_mod = "active_word"; }
          const cueSayisi = parsers.srtCueSayisi(srt);
          if (cueSayisi > 0) {
            job.altyazi_srt = srt;
            job.altyazi_url = r.altyaziUrl;
            await log.basari("FFMPEG_MONTAJ", `altyazı kurtarıldı: ${cueSayisi} cue`, { jobId: job.id });
          } else {
            await log.uyari("FFMPEG_MONTAJ", "altyazı VTT alındı ama boş → altyazısız devam", { jobId: job.id });
          }
        } else if (r.tani) {
          await log.uyari("FFMPEG_MONTAJ", "altyazı alınamadı — " + r.tani, { jobId: job.id });
        }
      } catch (e) {
        await log.uyari("FFMPEG_MONTAJ", "altyazı sorgu hatası: " + String(e && e.message || e), { jobId: job.id });
      }
      if (!job.altyazi_srt?.trim()) {
        // Bütçe duvar saatinde: deneme sayısı alarm periyoduna bağlıydı.
        if (!job.altyazi_kurtarma_sonu) job.altyazi_kurtarma_sonu = Date.now() + ALTYAZI_KURTARMA_SURESI_MS;
        if (Date.now() <= job.altyazi_kurtarma_sonu) {
          // sonrakiKontrol olmadan 250 ms zincirlemesiyle bütçe saniyeler içinde tükenir.
          job.sonrakiKontrol = Date.now() + SES_POLL_ARALIK_MS;
          const kalanDk = Math.max(0, Math.round((job.altyazi_kurtarma_sonu - Date.now()) / 60000));
          await log.bilgi("FFMPEG_MONTAJ", `altyazı henüz hazır değil (${kalanDk} dk kaldı), sonraki tike ertelendi`, { jobId: job.id });
          await state.kaydet(job);
          return;
        }
        delete job.altyazi_kurtarma_sonu;
        throw new Error(`SES_ALTYAZI_YOK: altyazı ${Math.round(ALTYAZI_KURTARMA_SURESI_MS / 60000)} dakikalık kurtarma penceresinde alınamadı — render durduruldu`);
      }
      delete job.altyazi_kurtarma_sonu;
    } else if (!job.altyazi_srt || !job.altyazi_srt.trim()) {
      throw new Error("SES_ALTYAZI_YOK: altyazi_srt boş ve ses_task_id yok — render durduruldu");
    }
    // Freshness guard: kısmi regen veya prompt-hash uyuşmazlığı sessiz yanlış MP4 üretir.
    const rg = artifact.renderGirdileriGuncelMi(job);
    if (!rg.guncel) throw new Error(`render engellendi: ${rg.neden}. Dashboard'dan stale görselleri yenile.`);
    // Scene Plan V2.0: görsel promptları + SRT cue'larını Claude'a vererek
    // hangi görselin ne zaman gösterileceğini planlatır.
    // gorsel_haric'teki indeksler montajdan çıkarıldığından plan aynı aktif sayıyla üretilmeli.
    const haricSet = new Set((job.gorsel_haric || []).map(Number).filter(Number.isInteger));
    const aktifPromptlar = (job.gorsel_promptlar || []).filter((_, i) => !haricSet.has(i));
    // Çapalar promptlarla aynı süzgeçten geçer; aksi halde haric edilen bir kare
    // çapa listesinde kalır ve kalan her görsel bir kayar.
    const tumCapalar = job.gorsel_capalar || [];
    const aktifCapalar = tumCapalar.length === (job.gorsel_promptlar || []).length
      ? tumCapalar.filter((_, i) => !haricSet.has(i))
      : null;
    let scenePlan = null;
    if (job.altyazi_srt?.trim() && aktifPromptlar.length > 0) {
      // Önbellek izi: planı belirleyen TEK şey altyazı cue'ları + eşleştirilecek prompt
      // metinleri. İkisi de aynıysa Claude aynı planı üretir — yeniden sormak 90 saniye
      // ve bir tur bekleme demek. ↺ ile montaj yeniden kurulduğunda bu bedel her seferinde
      // ödeniyordu. Girdi değişirse iz tutmaz ve plan kendiliğinden yenilenir.
      // minKlip ize girer: alt sınır değişince eski (reddedilmiş/farklı) plan önbellekten gelmesin.
      // planBicimi: kesin (v2) çapa planı geldiğinde eski cue tabanlı planlar önbellekten dönmesin.
      const scenePlanIzi = artifact.hash({ srt: job.altyazi_srt, promptlar: aktifPromptlar, capalar: aktifCapalar, ...(renderPlan.sahneMinKlip(job) !== 4.5 ? { minKlip: renderPlan.sahneMinKlip(job) } : {}), ...(aktifCapalar ? { planBicimi: 2, kelimeZ: (job.kelime_zamanlari || []).length } : {}) });
      const onbellek = job.scene_plan;
      // Önbellekteki plan HELPER SÖZLEŞMESİNE de uymalı, yalnızca izi tutmalı değil.
      // Yaşanan vaka: bir sürüm planı düz [[bas,son]] dizisi olarak yazdı; helper bunu
      // reddedip fallback zamanlamaya düştü ve kod düzeldikten sonra bile bozuk plan önbellekte
      // kaldığı için her render aynı şekilde düşmeye devam etti. Girdi değişmediği için
      // iz de değişmiyordu — yani önbellek kendi kendini iyileştiremiyordu.
      const onbellekBicimTamam = !!(onbellek && onbellek.plan
        && Array.isArray(onbellek.plan.plan) && [1, 2].includes(onbellek.plan.scenePlanVersion));
      if (onbellek && onbellek.izi === scenePlanIzi && onbellek.plan && !onbellekBicimTamam) {
        delete job.scene_plan;
        await log.uyari("FFMPEG_MONTAJ", "önbellekteki sahne planı güncel biçimde değil — atıldı, plan yeniden kurulacak", { jobId: job.id });
      }
      if (onbellek && onbellek.izi === scenePlanIzi && onbellekBicimTamam) {
        scenePlan = onbellek.plan;
        job.scene_plan_hatasi = null;
        job.scene_plan_onarildi = !!onbellek.onarildi;
        await log.bilgi("FFMPEG_MONTAJ", `scene plan önbellekten alındı: ${scenePlan.plan.length} sahne (LLM'e sorulmadı)`, { jobId: job.id });
      } else {
        try {
          // Zaman aşımı planlayıcının İÇİNDE (lib/sahneplan.js): süre dolunca deneme döngüsü
          // durur ve adapter sayfadaki isteği iptal eder. Eskiden buradaki Promise.race yalnız
          // sonucu yok sayıyor, kaybeden istek arka planda ikinci bir sohbet turu daha yakıyordu.
          const sonuc = await adimiCalistir("scenePlan", job, null,
            (s) => providerRuntime.adapterAl(s).scenePlanOlustur(job.altyazi_srt, aktifPromptlar, aktifCapalar,
              { minKlip: renderPlan.sahneMinKlip(job), zamanAsimiMs: SAHNE_PLANI_ZAMAN_ASIMI_MS,
                kelimeZamanlari: Array.isArray(job.kelime_zamanlari) && job.kelime_zamanlari.length ? job.kelime_zamanlari : null }),
            (x) => x && x.plan ? JSON.stringify(x.plan.plan) : null,
            PROMPT_IMZASI).then((x) => x.sonuc);
          scenePlan = (sonuc && sonuc.plan) || null;
          // Sebep job'a yazılır: iş sayfasında görünsün. Eskiden yalnızca service worker
          // konsoluna düşüyordu ve pratikte hiç okunmuyordu.
          job.scene_plan_hatasi = (sonuc && sonuc.hata) || null;
          job.scene_plan_onarildi = !!(sonuc && sonuc.onarildi);
          job.scene_plan_kaynak = (sonuc && sonuc.kaynak) || "llm";
          // Çapa sırası bozuksa plan yine kurulur ama KÖK SEBEP görsel prompt sırasıdır:
          // kareler senaryodaki sıraya göre yazılmamış. Sessiz geçerse her turda geri gelir.
          const sirasiz = (sonuc && sonuc.capaSirasizIndeksler) || [];
          if (sirasiz.length) {
            await log.uyari("FFMPEG_MONTAJ",
              `görsel promptları senaryo sırasında değil — ${sirasiz.length} kare geriye atıfta bulunuyor (indeks: ${sirasiz.join(", ")}). Sıra düzeltilmeden bu kareler yanlış anda görünür.`,
              { jobId: job.id });
          }
          if (scenePlan) {
            // Yalnızca BAŞARI önbelleklenir: başarısızlık çoğu zaman geçici (zaman aşımı,
            // oturum) ve sonraki ↺'da yeniden denenmeli.
            job.scene_plan = { izi: scenePlanIzi, plan: scenePlan, onarildi: job.scene_plan_onarildi, uretildi: Date.now() };
            // Render dakikalarca sürüyor ve MV3 worker'ı bu sırada ölebilir; plan tik
            // sonundaki kaydı beklerse o emek çöpe gider. Hemen kalıcı yap.
            await state.kaydet(job);
            const ek = job.scene_plan_onarildi ? " · süre ihlalleri onarıldı" : "";
            const kaynakEk = job.scene_plan_kaynak === "capa"
              ? ` · ÇAPA ile yerleştirildi (${(sonuc && sonuc.capaCozulen) || 0}/${aktifPromptlar.length} alıntı metinde bulundu${sonuc && sonuc.capaZamanKaynagi === "kelime" ? ", kelime zamanlarıyla" : sonuc && sonuc.capaZamanKaynagi === "cue" ? ", satır oranıyla" : ""}, LLM'e sorulmadı)`
              : ` · LLM eşleştirmesi — ${(sonuc && sonuc.capaNeden) || "çapa yolu denenmedi"}`;
            await log.basari("FFMPEG_MONTAJ", `scene plan hazır: ${scenePlan.plan.length} sahne${ek}${kaynakEk}`, { jobId: job.id });
          } else {
            delete job.scene_plan;
            await log.uyari("FFMPEG_MONTAJ", "scene plan yok → speech_aware_fallback timing: " + job.scene_plan_hatasi + (sonuc && sonuc.capaNeden ? " · çapa: " + sonuc.capaNeden : ""), { jobId: job.id });
          }
        } catch (e) {
          job.scene_plan_hatasi = String(e?.message || e);
          await log.uyari("FFMPEG_MONTAJ", "scene plan hatası → speech_aware_fallback timing: " + job.scene_plan_hatasi, { jobId: job.id });
        }
      }
    }
    // --- MOTOR AYRIMI --------------------------------------------------
    // Durum adı FFMPEG_MONTAJ kalıyor (şema göçü riski almıyoruz); ayrım job alanlarında.
    const motor = await montajMotoru(job, state);
    if (motor === "capcut") {
      await capcutAdimi(job, scenePlan, runtime);
      return;
    }

    await log.bilgi("FFMPEG_MONTAJ", "yerel ffmpeg ile montaj başladı (görseller yardımcıya gönderiliyor)", { jobId: job.id });
    await asamaYaz(job, "render", state);
    const renderAnahtari = renderPlan.renderAnahtari(job, "ffmpeg", FFMPEG_FILTRE_REV);
    const ekAyar = {
      altyaziStili:    job.altyazi_stili || ((job.channelSnapshot && job.channelSnapshot.format) || {}).altyaziVarsayilan || { preset: "classic", animation: "none", mode: "phrase" },
      kelimeZamanlari: job.kelime_zamanlari || null,
    };
    const r = await ffmpeg.montajla(job.id, job.image_generation ?? null, job.altyazi_srt, ekAyar, (job.gorsel_promptlar || []).length, job.gorsel_haric || [], renderAnahtari, scenePlan);
    if (!r || typeof r.dosya !== "string" || !/\.mp4$/i.test(r.dosya)) throw new Error("ffmpeg: geçerli MP4 dönmedi");
    // SESSİZ FALLBACK DÜŞÜŞÜ ARTIK YOK.
    // Helper sahne planını KENDİ doğrulayıcısıyla reddedebiliyor ve eskiden bunu yalnızca
    // kendi konsoluna yazıyordu: uzantı işi TAMAM'a çekiyor, senkronsuz video yayına hazır
    // sayılıyordu ve sebep hiçbir yere kaydedilmiyordu. Çıktı biçimsel olarak doğru
    // olduğu için hiçbir kontrol bunu yakalayamazdı — yalnızca videoyu izleyen fark eder.
    job.timing_kaynak = r.timingKaynak || null;
    job.timing_rev = r.timingRev || null;
    job.scene_plan_red_sebebi = r.scenePlanRedSebebi || null;
    job.scene_plan_timing_girdi = r.timingGirdi || null;
    const timingKarari = timingReviewKarari(job, r.timingKaynak, r.scenePlanRedSebebi);
    if (r.scenePlanRedSebebi) {
      await log.hata("FFMPEG_MONTAJ",
        `SAHNE PLANI REDDEDİLDİ → görseller altyazıyla SENKRON DEĞİL. Sebep: ${r.scenePlanRedSebebi}`
        + (r.timingGirdi ? ` | girdi: ${r.timingGirdi}` : ""),
        { jobId: job.id });
      // ÖNBELLEK KENDİ KENDİNİ İYİLEŞTİRSİN.
      // İz yalnızca srt+prompt+çapa'dan hesaplanıyor; helper'ın reddi bu girdilerin
      // hiçbirini değiştirmediği için plan sonsuza kadar önbellekte kalıyor ve HER
      // render aynı sebeple düşüyordu. Reddedilen plan saklanmaya değmez: atılır, bir
      // sonraki tur taze kurar. (Aynı tuzak biçim bozukluğu için kapatılmıştı ama
      // helper reddi için açık kalmıştı.)
      delete job.scene_plan;
      job.scene_plan_hatasi = r.scenePlanRedSebebi;
    }
    if (timingKarari.review) {
      job.video_health = { timing: "degraded", reason: timingKarari.sebep, source: r.timingKaynak || null, revision: r.timingRev || null };
    } else {
      delete job.video_health;
      if (!r.scenePlanRedSebebi) delete job.scene_plan_hatasi;
      if (r.timingKaynak === "semantic_scene_plan") {
        await log.bilgi("FFMPEG_MONTAJ", "zamanlama: sahne planı kullanıldı (görseller altyazıyla senkron)", { jobId: job.id });
      }
    }
    job.final_video = "ffmpeg. Çıktı: " + r.dosya;
    job.montaj_ozet = "ffmpeg montaj" + (timingKarari.review ? " · ⚠️ SENKRON REVIEW" : "");
    const toplamSureF = job.olusturuldu ? Date.now() - new Date(job.olusturuldu).getTime() : 0;
    if (timingKarari.review) {
      await log.uyari("FFMPEG_MONTAJ", "MP4 üretildi ama kanal timing policy nedeniyle video review kapısında tutuluyor: " + r.dosya, { jobId: job.id, sure: toplamSureF });
    } else {
      await log.basari("FFMPEG_MONTAJ", "video hazır: " + r.dosya + " (" + Math.round((r.sure_ms || 0) / 1000) + " sn render)", { jobId: job.id, sure: toplamSureF });
    }
    artifact.uretildi(job, "mp4", { motor: "ffmpeg", audioRev: job.artifacts?.ses?.rev || 0, renderRev: FFMPEG_FILTRE_REV, timingKaynak: r.timingKaynak || null, timingRev: r.timingRev || null });
    delete job.render_izni;
    job.render_asama = "tamam";
    job.durum = timingKarari.review ? "ONAY_BEKLIYOR_VIDEO" : "TAMAM";
    await state.kaydet(job);
    await ffmpeg.ilerlemeTemizle();
    // Medya SİLİNMİYOR (re-montaj/↺ için korunuyor; elle "Biteni temizle" ile silinir).
}
