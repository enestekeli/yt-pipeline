// Medya planlama ve Flow görsel üretim adımları.
import * as log from "../lib/log.js";
import * as flow from "../adapters/flow.js";
import * as gorseldb from "../lib/gorseldb.js";
import * as artifact from "../lib/artifact.js";
import * as paralel from "../lib/paralel.js";
import * as orkestra from "../lib/orkestra.js";
import * as jobContext from "../lib/job-context.js";
import * as visualStep from "./visual-step.js";
import * as stepRuntime from "../lib/step-runtime.js";

// Flow batch üretimi: tek istek içinde en fazla 3 sahne promptu gönderilir. x2 ile 6 request eder;
// Flow'u fazla zorlamadan paralellik sağlar. Dönen URL'ler Flow cevabındaki sıraya göre aynı indekslere yazılır.
export const FLOW_GRUP = 3;
// Gruplar arası minimum bekleme: Flow'un "Resource exhausted" oran limitine takılmamak için.
export const FLOW_GRUP_ARALIK_MS = 5_000;
// Grup içi indirme eşzamanlılığı. Grup 6 kare taşıyor; 3 ile süre yarıya iner ve karşı tarafa aynı anda 6 istek gitmez.
export const FLOW_INDIRME_ESZAMANLI = 3;

export async function planla(job) {
  const mod = job.medya_stratejisi?.mod || "full_flow";
  if (mod === "flow_foto") throw new Error("medya araştırma adapteri henüz hazır değil (flow_foto)");
  job.medya_plan = (job.gorsel_promptlar || []).map((p, i) => ({
    idx: i,
    sahneAmaci: null,
    kaynakTipi: "flow",
    secimNedeni: "Operatör Full Flow medya stratejisini seçti.",
    aramaSorgusu: null,
    flowPrompt: p,
    asset: null,
  }));
  await log.basari("MEDYA_PLAN", `${job.medya_plan.length} sahne planlandı (full_flow)`, { jobId: job.id });
  job.durum = "FLOW_URETIM";
}

// Kare operatörün içe aktardığı görsel mi, ve hâlâ güncel promptunun ürünü sayılıyor mu.
export function iceAktarilmis(job, i) {
  const url = (job.video_urller || [])[i];
  if (typeof url !== "string" || !url.startsWith("ice-aktar:")) return false;
  const kayit = job.artifacts && job.artifacts.images && job.artifacts.images[String(i)];
  return !!kayit && !kayit.stale && kayit.source && kayit.source.promptHash === artifact.hash((job.gorsel_promptlar || [])[i]);
}

export async function flowUret(job, runtime) {
  const { state, opBasla, opBitir, blobIndir } = stepRuntime.gerekli(runtime, ["state", "opBasla", "opBitir", "blobIndir"]);

  if (visualStep.flowX2Uygula(job)) {
    await log.bilgi("FLOW_URETIM", `x${job.flow_prompt_carpan} aktif: görsel kuyruğu ${job.gorsel_promptlar.length} kareye çıkarıldı`, { jobId: job.id });
  }

  // Her tik'te bir Flow grubu üret. Üretilen imzalı URL'ler indirmeden ÖNCE kaydedilir.
  // İndirme yarıda kalırsa aynı URL'ler yeniden denenir; yeni Flow isteği/kredi harcaması yapılmaz.
  job.video_urller = job.video_urller || [];
  const idx = job.flow_index || 0;
  if (idx >= job.gorsel_promptlar.length) {
    await eskiNesilleriTemizle(job);
    job.onayIstendi = false;
    job.durum = "ONAY_BEKLIYOR_GORSEL";
    return;
  }

  // İçe aktarılmış kareler (operatörün elle ürettiği, duzenle.json gorsel_ice_aktar) üretilmez:
  // sıradaki kare içe aktarılmışsa atlanır, grup da bir sonraki içe aktarılmış karede kesilir.
  // Yoksa Flow o kareyi yeniden üretip operatörün görselinin üstüne yazardı (kredi de giderdi).
  if (!job.flow_bekleyen && iceAktarilmis(job, idx)) {
    let atla = idx;
    while (atla < job.gorsel_promptlar.length && iceAktarilmis(job, atla)) atla++;
    job.flow_index = atla;
    await log.bilgi("FLOW_URETIM", `içe aktarılmış kareler atlandı: ${idx + 1}-${atla} (toplam ${atla}/${job.gorsel_promptlar.length})`, { jobId: job.id });
    return;
  }

  // Her kare kendi sahne tipi referansını alır; farklı stiller aynı 3'lü Flow grubunda üretilebilir.
  const ctx = await jobContext.olustur(job);
  let son = Math.min(idx + FLOW_GRUP, job.gorsel_promptlar.length);
  for (let k = idx + 1; k < son; k++) if (iceAktarilmis(job, k)) { son = k; break; }
  const grup = job.gorsel_promptlar.slice(idx, son);
  let bekleyen = job.flow_bekleyen;
  if (!bekleyen || bekleyen.idx !== idx || !Array.isArray(bekleyen.urller) || !bekleyen.urller.length) {
    // Oran limiti üretim istekleri arasında ölçülür. Bekleme burada uyuyarak değil, tik zincirine bırakılarak yapılır.
    // Kanal kendi aralığını verebilir (ayarlar.json flow.grupAralikMs): ES hesabı sık
    // "olağan dışı etkinlik" reddi aldığı için daha yavaş gidiyor.
    const grupAralik = Number(ctx.ayarlar?.flow?.grupAralikMs) || FLOW_GRUP_ARALIK_MS;
    const kalanBekleme = orkestra.beklemeKalani(job.flow_son_istek, grupAralik);
    if (kalanBekleme > 0) {
      job.sonrakiKontrol = Date.now() + kalanBekleme;
      await state.kaydet(job);
      return;
    }

    const referansDosyalari = grup.map((p) => flow.sahneReferansi(p, ctx.format));
    await log.bilgi("FLOW_URETIM", `görsel ${idx + 1}-${idx + grup.length} / ${job.gorsel_promptlar.length} üretiliyor`
      + ` · kare başına stil referansı seçiliyor`, { jobId: job.id });
    job.flow_son_istek = Date.now();
    await opBasla(job, "FLOW_URETIM");
    let urller;
    try {
      urller = await flow.uretCoklu(grup, ctx, {
        rpaIslemId: `media:${job.id}:${job.image_generation ?? "ilk"}:${idx}`,
        referansDosyalari,
      });
    } catch (e) {
      // Flow reddi: hangi kare ve neden, işe ve hata metnine açıkça yazılır (isler/is_detay "flow_red").
      // Eskiden yalnız prompt alıntısı vardı; MCP tarafı kareyi listeden arıyordu (2026-10-18).
      if (e && Number.isInteger(e.kareIndeks)) {
        const kare = idx + e.kareIndeks + 1;
        job.flow_red = { kare, sebep: String(e.redSebebi || "").slice(0, 200), zaman: Date.now() };
        const e2 = new Error(String(e.message).replace("flow: FLOW_ENGEL: ", `flow: FLOW_ENGEL: kare ${kare} reddedildi — `)
          + ` → duzenle ile ${kare}. promptu yumuşat (reddedilen öğeyi çıkar: çocuk, kan, gerçek kişi, silah vb.), sonra yeniden_dene`);
        await opBitir(job);
        await state.kaydet(job);
        throw e2;
      }
      throw e;
    }
    delete job.flow_red;
    if (!urller.length) throw new Error("flow: üretim URL'si dönmedi");
    bekleyen = { idx, urller };
    job.flow_bekleyen = bekleyen;
    await opBitir(job);
    await state.kaydet(job);
  }

  const urller = bekleyen.urller;
  await log.bilgi("FLOW_URETIM", `${urller.length} görsel indiriliyor`, { jobId: job.id });
  const bloblar = await paralel.havuz(urller, FLOW_INDIRME_ESZAMANLI,
    (url, i) => blobIndir(url, `görsel ${idx + i + 1}`));

  // DİKEY DOĞRULAMA. Flow'a dikey kodu kredisiz model listesiyle doğrulanıyor ama gelen görselin
  // gerçekten dikey olduğu ancak burada görülür. Değilse kalan gruplar için kredi harcanmadan durulur.
  if ((await jobContext.olustur(job)).format?.enBoy === "dikey" && bloblar.length && typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(bloblar[0]);
    const { width, height } = bmp;
    if (bmp.close) bmp.close();
    if (!(height > width)) {
      throw new Error(`FLOW_EN_BOY: dikey (9:16) istendi ama Flow ${width}x${height} döndürdü — kalan kareler üretilmedi. Flow en-boy kodu doğrulanmalı.`);
    }
  }

  // IndexedDB yazımları mantıksal anahtarla idempotenttir; worker ölürse aynı kayıtlar güncellenir.
  for (let i = 0; i < bloblar.length; i++) await gorseldb.ekle(job.id, job.image_generation ?? null, idx + i, bloblar[i]);
  for (let i = 0; i < urller.length; i++) job.video_urller[idx + i] = urller[i];
  for (let i = 0; i < bloblar.length; i++) {
    artifact.gorselUretildi(job, idx + i, artifact.hash((job.gorsel_promptlar || [])[idx + i]));
  }

  job.flow_index = idx + urller.length;
  delete job.flow_bekleyen;
  await log.basari("FLOW_URETIM", `${urller.length} görsel indirildi (toplam ${job.flow_index}/${job.gorsel_promptlar.length})`, { jobId: job.id });
}

// Yeni nesil TAMAMLANINCA eski nesillerin kareleri silinir. Bu noktaya kadar kredi
// harcanmış kareler korunur (yarım nesil olsa eskiye bakmak isteyen birine şans tanır);
// bu noktadan sonra eski nesle dönen hiçbir yol yok: montaj yalnız aktif nesli okur,
// her geri sarma ve "yeniden üret" nesli artırır. Silinmezse her yeniden üretim ~140 MB
// çöp bırakıyor ve kota dolunca IndexedDB yazmaları sessizce patlıyordu.
// Hata üretimi durdurmaz: temizlik olmazsa iş yine onay kapısına geçer, sebep kayda düşer.
async function eskiNesilleriTemizle(job) {
  const gen = Number(job.image_generation);
  if (!Number.isInteger(gen) || gen <= 0) return;
  try {
    const r = await gorseldb.eskiGenerasyonlariSil(job.id, gen);
    if (r && r.adet) {
      await log.bilgi("FLOW_URETIM", `nesil ${gen} tamamlandı → önceki nesillerin ${r.adet} karesi silindi (~${Math.round(r.bayt / 1048576)} MB); eskiye dönüş yolu yoktu`, { jobId: job.id });
    }
  } catch (e) {
    await log.uyari("FLOW_URETIM", "eski görsel nesilleri temizlenemedi (üretim etkilenmez): " + String((e && e.message) || e), { jobId: job.id });
  }
}

export async function gorselleriOnayla(job, runtime) {
  const { onayKapisi, sonrakiDurum } = stepRuntime.gerekli(runtime, ["onayKapisi", "sonrakiDurum"]);
  // Bu kapı özellikle storyboard revizyonu için otomatik geçmez. Operatör dashboard'da kareleri değiştirebilir.
  if (await onayKapisi(job)) {
    job.onayIstendi = false;
    job.durum = sonrakiDurum(job, "SESLENDIRME");
  }
}
