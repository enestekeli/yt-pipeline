// CapCut Desktop render motoru — extension tarafı.
//
// SÖZLEŞME FFMPEG'DEN FARKLI, taklit edilmemeli:
//   FFmpeg:  hazırla → yükle → render → MP4 hazır
//   CapCut:  hazırla → yükle → PROJE hazır → operatör Export'a basar → MP4 yakalanır
// Yani `projeKur` dönünce iş BİTMİŞ DEĞİL. Adaptör hiçbir yerde MP4 döndürmüyor; yalnızca
// projeyi hazırlıyor ve sonra `durum()` ile export'u bekliyor. Bu ayrım korunmazsa orkestratör
// işi TAMAM'a çeker ve operatör hiç export etmeden video "hazır" görünür.
//
// Neden bu motor: aynı iş (80 görsel / 5 dk / 1080p30) FFmpeg'de 238,7 sn, CapCut'ta 30 sn
// render ediliyor. Karşılığında unattended çalışma kayboluyor — seçim ayardan yapılıyor.

import * as gorseldb from "../lib/gorseldb.js";
import * as log from "../lib/log.js";
import * as paralel from "../lib/paralel.js";
import * as artifact from "../lib/artifact.js";
import { cfg, api as istemciApi, blobYukle as istemciBlobYukle, saglik } from "./helper-istemci.js";

const YUKLEME_ESZAMANLI = 4;

const api = (c, yol, secenekler, timeoutMs) => istemciApi(c, yol, secenekler, timeoutMs, "capcut");
const blobYukle = (c, yol, blob) => istemciBlobYukle(c, yol, blob, 120000, "capcut");

export { saglik };

// --- Medya kimliği ----------------------------------------------------------
// Helper "bu medya değişti mi?" sorusunu bu değerle cevaplıyor: değişmişse diskteki bayat
// dosyaları siliyor ve üretilmiş projeyi geçersiz kılıyor. Gönderilmezse koruma çalışmaz
// (helper o durumda güvenli tarafa geçip her hazırlıkta tam yükleme yaptırır, yani maliyet
// artar) — dolayısıyla burada ZORUNLU sayılıyor.
//
// İçine YALNIZCA medyanın kendisini belirleyen şeyler girer; render ayarları GİRMEZ. Ayar
// değişimi medyayı bayatlatmaz, sadece draft'ı etkiler ve onu helper kendi izinde zaten
// izliyor.
export function medyaIzi(job) {
  const haric = new Set((job.gorsel_haric || []).map(Number));
  const gorseller = (job.gorsel_promptlar || []).map((p, i) => {
    if (haric.has(i)) return null;                       // render'a girmiyor
    const kayit = job.artifacts && job.artifacts.images && job.artifacts.images[String(i)];
    // Öncelik üretilmiş karenin kaynak hash'i; yoksa promptun kendisi. İkisi de aynı soruyu
    // cevaplıyor: bu indekste HANGİ görsel var?
    return (kayit && kayit.source && kayit.source.promptHash) || artifact.hash(p);
  });
  return artifact.hash({
    gen: job.image_generation ?? null,     // regen sayacı: tüm kareler değişti demek
    gorseller,
    // Ses kimliği: yeniden seslendirmede task değişiyor, artifact rev'i de artıyor.
    sesTask: job.ses_task_id || null,
    sesRev: (job.artifacts && job.artifacts.ses && job.artifacts.ses.rev) || 0,
  });
}

// --- Proje kurulumu ---------------------------------------------------------
// plan: motordan bağımsız render planı (bkz. lib/render-plan.js) — SAHNE SÜRELERİ İÇERMEZ.
// Süreler ve altyazı segmentleri yardımcıda, FFmpeg yolunun kullandığı aynı zamanlama
// kaynağından (timingPlani + scene plan) türetiliyor. Extension'ın kendi zamanlamasını
// hesaplaması iki ayrı uygulama demekti: aynı iş iki motorda farklı sahne süreleriyle çıkar
// ve scene plan'ın kurgu zekâsı yalnızca bir motorda çalışırdı.
//
// DÖNÜŞ SÖZLEŞMESİ — HER DALDA AYNI ŞEKİL:
//   { isId, proje, projeHazir, yenidenKuruldu, timingKaynak, timingRev, scenePlanRedSebebi, timingGirdi, cikis }
// MP4 YOK: proje kuruldu demek iş bitti demek değil (bkz. dosya başı).
//
// Şeklin sabit olması şart: fonksiyonun bir dalı zengin, diğeri eksik obje döndürseydi
// çağıran taraf yalnızca RESUME senaryosunda undefined görürdü — yani en zor fark edilen
// yolda. Sahne/altyazı sayısı ve süre zaten çağıranın elindeki planda:
//   plan.sahneler.length · plan.altyazilar.length · plan.ses.sure
// projeBasligi: proje/klasör adının türeyeceği metin (render-step Türkçesini verir);
// verilmezse işin başlığı kullanılır.
export async function projeKur(job, plan, projeBasligi = null) {
  const c = await cfg();
  const s = await saglik();
  if (!s || !s.ok) throw new Error("oturum: yardımcı çalışmıyor — ffmpeg-helper/start.bat dosyasını çalıştır");

  const kayitlar = await gorseldb.jobGorselleri(job.id, job.image_generation ?? null);
  const { gorseller, sesler } = gorseldb.montajMedyaSeti(
    kayitlar, (job.gorsel_promptlar || []).length, "capcut", job.gorsel_haric || []);
  if (!gorseller.length) throw new Error("capcut: dizecek görsel yok (IndexedDB boş)");
  if (!sesler.length) throw new Error("capcut: ses dosyası yok");
  if (gorseller.length !== plan.gorselSayisi) {
    // Plan ile medya seti ayrışırsa sahneler yanlış görsellere bağlanır; sessiz kalmamalı.
    throw new Error(`capcut: plan ${plan.gorselSayisi} sahne diyor ama ${gorseller.length} görsel var`);
  }

  const hazirlik = await api(c, "/capcut/hazirla", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jobId: capcutIsAnahtari(job),
      gorselSayisi: plan.gorselSayisi,
      // Proje/export dosya adı bundan türetiliyor. İZE GİRMİYOR: başlık değişince projenin
      // geçersizleşmesi ve operatörün düzenlediği draft'ın çöpe gitmesi anlamsız olurdu.
      baslik: projeBasligi || job.baslik || "",
      srt: plan.srt,
      ayar: plan.ayar,
      ...(plan.scenePlan ? { scenePlan: plan.scenePlan } : {}),
      medyaIzi: medyaIzi(job),
    }),
  }, 30000);

  const isId = hazirlik.isId;
  if (!/^[a-f0-9]{32}$/.test(String(isId || ""))) throw new Error("capcut: geçersiz iş kimliği");

  // SÜRÜM UYUMU. Burada, MEDYA YÜKLENMEDEN önce bakılıyor: uyumsuz sürümde üretilen draft
  // açılmayabilir ve bunu ancak tüm medya taşındıktan sonra, projeyi elle açınca görürsün.
  // Fırlatmak yerine çağırana bildiriliyor — karar (FFmpeg'e düşmek) akışın işi.
  if (hazirlik.uyum && hazirlik.uyum.ok === false) {
    return {
      isId,
      uyumsuz: hazirlik.uyum,
      proje: null,
      projeHazir: false,
      yenidenKuruldu: false,
      timingKaynak: null,
      timingRev: null,
      scenePlanRedSebebi: null,
      timingGirdi: null,
      cikis: null
    };
  }
  // SÜRÜM BİLİNMİYOR: akış durmuyor (kurulum yolunu okuyamamak şemanın bozulduğu anlamına
  // gelmez) ama SESSİZ de kalmıyor. CapCut kurulum yapısını değiştirip tarayıcımız sürümü
  // bulamaz hale gelirse, guard'ın önlemek istediği sessiz şema riski geri gelirdi.
  if (hazirlik.uyum && hazirlik.uyum.bilinmiyor) {
    await log.uyari("CAPCUT_PROJE", "CapCut sürümü doğrulanamadı — uyumluluk garanti değil: " + hazirlik.uyum.mesaj, { jobId: job.id });
  }

  // Yalnızca EKSİK olanlar yükleniyor. Helper medya kimliğine güvenemediğinde hepsini eksik
  // bildiriyor; o durumda tam yükleme yapılması doğru davranış.
  //
  // Bu adım aşağıdaki "draft'a dokunma" erken dönüşünden ÖNCE: proje hazır olsa bile diskteki
  // bir medya dosyası kaybolmuş olabilir (draft mutlak yolla bağlı). Dosyayı geri koymak
  // draft'ı bozmuyor — yolları değişmiyor — ama eksik bırakmak CapCut'ta kırık medya demek.
  const eksikler = gorseller.map((_, i) => i).filter((i) => !hazirlik.gorseller[i]);
  if (eksikler.length) {
    await log.bilgi("CAPCUT_PROJE", `${eksikler.length}/${gorseller.length} görsel yardımcıya gönderiliyor`, { jobId: job.id });
    await paralel.havuz(eksikler, YUKLEME_ESZAMANLI, async (i) => {
      await blobYukle(c, `/capcut/${isId}/gorsel/${i}`, gorseller[i].blob);
    });
  }
  if (!hazirlik.ses) await blobYukle(c, `/capcut/${isId}/ses`, sesler[0].blob);

  // PROJE ZATEN KURULU VE GİRDİLER DEĞİŞMEMİŞSE DRAFT'A DOKUNMA.
  //
  // Koşulsuz /olustur çağırmak CapCut yolunda iki gerçek zarar veriyor:
  //   · Operatör draft'ı açıp elle düzenlemiş olabilir (bu motoru seçmenin yarısı bu) —
  //     yeniden yazmak o düzenlemeleri siler.
  //   · /olustur proje damgasını tazeliyor. Operatör export'u çoktan almış ama extension
  //     henüz yakalamamışsa, GERÇEK export yeni damgadan eski kalır ve bayat sayılır.
  // Worker ölüp adım tekrarlandığında (MV3'te olağan) tam olarak bu yola giriliyordu.
  if (hazirlik.devam === true && hazirlik.projeHazir === true) {
    return {
      isId,
      proje: hazirlik.projeAdi,
      projeHazir: true,
      yenidenKuruldu: false,
      timingKaynak: null,
      timingRev: null,
      scenePlanRedSebebi: null,
      timingGirdi: null,
      cikis: null
    };
  }

  const sonuc = await api(c, `/capcut/${isId}/olustur`, { method: "POST" }, 120000);
  // Efekt paketleri MAKİNEYE bağlı: başka bilgisayarda seçilen animasyon indirilmemiş olur.
  // Helper şablondakine düşüyor; operatör bunu görmezse "seçtim ama olmadı" der.
  for (const uyari of (sonuc.animasyonUyari || [])) {
    await log.uyari("CAPCUT_PROJE", "animasyon kullanılamadı: " + uyari
      + " — CapCut'ta bir kez kullanırsan iner. Şimdilik şablondaki animasyon uygulandı.", { jobId: job.id });
  }
  // Tanısal bilgi sözleşmeye değil akış kaydına gidiyor: yalnızca bu dalda anlamlı olduğu
  // için dönüş şeklini dallara göre farklılaştırırdı.
  // SESSİZ EŞİT-DAĞITIM DÜŞÜŞÜ YOK.
  // CapCut, FFmpeg ile aynı zamanlayıcıyı kullanıyor: sahne planı reddedilirse sahneler
  // esitSure'ye kayıyor ve görseller altyazıdan bağımsız yerleşiyor. Proje yine "hazır"
  // görünüyor, sahne sayısı doğru, süre doğru — yalnızca izleyen fark ediyor.
  if (sonuc.scenePlanRedSebebi) {
    await log.hata("CAPCUT_PROJE",
      `SAHNE PLANI REDDEDİLDİ → görseller altyazıyla SENKRON DEĞİL, fallback zamanlamaya düşüldü. Sebep: ${sonuc.scenePlanRedSebebi}`
      + (sonuc.timingGirdi ? ` | girdi: ${sonuc.timingGirdi}` : ""),
      { jobId: job.id });
  }
  await log.basari("CAPCUT_PROJE", `proje hazır: ${sonuc.sahne} sahne · ${sonuc.altyazi} altyazı · `
    + `${Number(sonuc.sure || 0).toFixed(1)} sn`
    + ` · zamanlama: ${sonuc.timingKaynak || "?"}`
    + (sonuc.animasyonDusen ? ` · ${sonuc.animasyonDusen} altyazıda animasyon düşürüldü (segmentten uzun)` : ""),
    { jobId: job.id });
  return {
    isId,
    proje: sonuc.proje,
    projeHazir: true,
    yenidenKuruldu: true,
    timingKaynak: sonuc.timingKaynak || null,
    timingRev: sonuc.timingRev || null,
    scenePlanRedSebebi: sonuc.scenePlanRedSebebi || null,
    timingGirdi: sonuc.timingGirdi || null,
    cikis: sonuc.cikis || null
  };
}

// Export durumu. Dönen durum:
//   proje_yok   → proje üretilmemiş/geçersizleşmiş, yeniden kurulmalı
//   bekleniyor  → operatör henüz Export'a basmadı
//   yaziliyor   → dosya görüldü ama hâlâ yazılıyor
//   gecersiz    → dosya var ama doğrulamayı geçmedi (hatalar[] sebebi söyler)
//   hazir       → doğrulanmış MP4 (dosya)
export async function durum(job) {
  const c = await cfg();
  const isId = await isIdCoz(c, job);
  return api(c, `/capcut/${isId}/durum`, {}, 15000);
}

// Dashboard'ın kullanabileceği efekt listesi. Uç token istiyor ve token background'da;
// bu yüzden ekran doğrudan helper'a gitmiyor, buradan geçiyor.
//
// Yalnızca PAKETİ DİSKTE OLAN efektler dönüyor (helper filtreliyor): katalogda 597 animasyon
// var ama indirilmiş olanı 8. Listede görünüp seçilince çalışmayan bir efekt, hatayı
// operatörün üstüne yıkmak olurdu.
export async function katalog() {
  const c = await cfg();
  return api(c, "/capcut/katalog", {}, 15000);
}

// Helper isId'yi jobId'den türetiyor; extension aynı anahtarı üretebilmeli.
// Anahtara montaj revizyonu giriyor: ↺ ile yeniden kurulan montaj AYRI bir iş olmalı, yoksa
// önceki turun projesi ve export'u yeni iş sanılır.
export function capcutIsAnahtari(job) {
  return `${job.id}_rev${Number(job.montaj_revizyon || 0)}`;
}

async function isIdCoz(c, job) {
  // isId hesabı helper'da (sha256("capcut:"+jobId)); burada tekrarlamak yerine hazırlık
  // sonucundan gelen değeri job üzerinde taşıyoruz.
  if (job.capcut_is_id && /^[a-f0-9]{32}$/.test(job.capcut_is_id)) return job.capcut_is_id;
  throw new Error("capcut: iş kimliği yok — proje henüz kurulmamış");
}
