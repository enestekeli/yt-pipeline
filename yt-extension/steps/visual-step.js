import { bekliyorMu } from "../lib/external-ai.js";
// Görsel prompt hazırlık adımı.
//
// Senaryodan storyboard/Flow promptlarını üretir, kare sayısını metinden hesaplar ve
// Flow kuyruğunu iş üzerinde sabitler. Flow üretim blokları şimdilik orkestratörde kalır.

import * as gorselKontrol from "../lib/gorsel-kontrol.js";
import * as log from "../lib/log.js";
import * as format from "../lib/format.js";
import * as artifact from "../lib/artifact.js";
import * as providerRuntime from "../lib/provider-runtime.js";
import * as stepRuntime from "../lib/step-runtime.js";
import * as scriptStep from "./script-step.js";
import * as claude from "../adapters/claude.js";
import { gorselRuntimeTemizle } from "../lib/rewind.js";
import { promptlariZenginlestir, karakterleriBirlestir } from "../lib/prompt-zenginlestir.js";

export const FLOW_PROMPT_CARPAN = 2;

// Çarpan İŞ ÜZERİNDE sabitlenir: akış ortasında ayar değişirse yarısı x2 yarısı x1
// üretilmiş bir kuyruk kalırdı ve indeks hizası bozulurdu.
export function promptCarpani(job) {
  if (job && job.test_modu) return 1;
  const pinli = Number(job && job.flow_prompt_carpan);
  return Number.isFinite(pinli) && pinli >= 1 ? pinli : FLOW_PROMPT_CARPAN;
}

export function flowPromptlariniCogalt(promptlar, carpan = FLOW_PROMPT_CARPAN) {
  const liste = (promptlar || []).filter(Boolean);
  if (carpan <= 1) return liste;
  return liste.flatMap((p) => Array.from({ length: carpan }, () => p));
}

export function flowCapalariniCogalt(capalar, carpan = FLOW_PROMPT_CARPAN) {
  const liste = Array.isArray(capalar) ? capalar.map((c) => String(c || "")) : [];
  if (carpan <= 1) return liste;
  return liste.flatMap((c) => Array.from({ length: carpan }, () => c));
}

export function flowX2Uygula(job) {
  if (!job || job.flow_x2 || Number(job.flow_index || 0) > 0 || !Array.isArray(job.gorsel_promptlar)) return false;
  const carpan = promptCarpani(job);
  job.gorsel_promptlar = flowPromptlariniCogalt(job.gorsel_promptlar, carpan);
  if (Array.isArray(job.gorsel_capalar) && job.gorsel_capalar.length) {
    job.gorsel_capalar = flowCapalariniCogalt(job.gorsel_capalar, carpan);
  }
  // Çarpan 1 olsa da işaretleniyor: aksi halde her tikte yeniden denenirdi.
  job.flow_x2 = true;
  job.flow_prompt_carpan = carpan;
  job.flow_bekleyen = null;
  return true;
}

// Operatörün hazır promptları (duzenle.json "promptlari_hazir": true, 2026-11-06): GORSEL_PROMPT
// adımı sağlayıcıya gitmeden kapanır ve iş prompt onayına geçer. Promptlar olduğu gibi kalır
// (zenginleştirme eklenmez: operatör kareleri bu metinle üretmiş olabilir). jobDuzenlemesiUygula
// promptları ve çapaları zaten yazmıştır; burada adımın kapanış işleri yapılır.
export function hazirPromptlariKapat(job, fmt) {
  const carpan = job.test_modu ? 1 : Math.max(1, Number(fmt && fmt.flowCarpan) || FLOW_PROMPT_CARPAN);
  if (carpan > 1) throw new Error(`kanalın Flow çarpanı x${carpan}; hazır promptlar yalnız x1 kanalda verilir`);
  // Önceki nesil temizlenir (flow_index, bekleyen grup, kare kayıtları, x2 işareti), sonra işaretlenir.
  gorselRuntimeTemizle(job);
  job.flow_prompt_carpan = carpan;
  job.gorsel_adet = (job.gorsel_promptlar || []).length;
  job.flow_x2 = true;
  delete job._gorsel_format_hata;
  artifact.uretildi(job, "gorselPromptlar", { senaryoRev: job.artifacts?.senaryo?.rev || 0, geminiRev: job.artifacts?.gemini?.rev || 0, kaynak: "operator" });
  job.gorsel_kontrol = gorselKontrol.topluKontrol(job.gorsel_promptlar, fmt || {}, carpan);
  job.deneme = 0; job.buyukDeneme = 0; job.hata = null; job.hata_durum = null;
  job.onayIstendi = false;
  job.durum = "ONAY_BEKLIYOR_PROMPT";
}

// GORSEL_PROMPT. Görsel promptları seçili sağlayıcıyla üretir; state kaydı orkestratörde kalır.
export async function promptlariHazirla(job, runtime) {
  stepRuntime.gerekli(runtime, ["saglayiciCoz", "saglayiciCalistir"]);

  // TEK ÇÖZÜMLEME. Bu adım çağrıdan ÖNCE sağlayıcıya bakmak zorunda (bayat metin kararı,
  // ctx'ten kare sayısı, log etiketi). Eskiden burada bir forStep, telemetri sarmalayıcısı
  // içinde bir forStep daha çalışıyordu: operatör arada sağlayıcı ayarını değiştirirse
  // prompt A'ya göre kurulup istek B'ye gidiyor, oturum da B'ye yazılıyordu. Çözülmüş
  // runtime doğrudan geçirilerek ikinci okuma kapatıldı.
  // Sohbetteki metin bayatsa güncelini geç: sahneler seslendirilen metne göre yazılmalı.
  const gorselRuntime = await runtime.saglayiciCoz("gorselPrompt", job);
  const gorselPromptSaglayici = gorselRuntime.saglayici;
  const bayatGorsel = scriptStep.saglayiciIcinGuncelSenaryo(job, gorselPromptSaglayici);
  if (bayatGorsel) await log.bilgi("GORSEL_PROMPT", `senaryo düzenlenmiş — sahneler ${gorselRuntime.etiket} tarafında güncel metne göre yazılacak`, { jobId: job.id });

  // KARE SAYISI METİNDEN TÜRER. Sabit sayı, süresi değişen videoda her seferinde elle ayar gerektiriyordu.
  const ctx = gorselRuntime.context;
  const fmtGorsel = await format.formatOku(ctx);
  const kelimeSayisi = format.kelimeSay(job.senaryo);
  const kareAdedi = format.kareSayisiHesapla(kelimeSayisi, fmtGorsel);
  job.gorsel_adet = kareAdedi;
  await log.bilgi("GORSEL_PROMPT", `${kelimeSayisi} kelime / ${fmtGorsel.kelimeBasinaKare || "-"} = ${kareAdedi} kare istenecek`, { jobId: job.id });

  const gorselFormatHata = !!job._gorsel_format_hata;
  let _gorselSonuc, _gorselSaglayici;
  try {
    ({ sonuc: _gorselSonuc, saglayici: _gorselSaglayici } = await runtime.saglayiciCalistir(gorselRuntime, job, {
      promptAnahtari: "gorsel",
      calistir: () => claude.gorselPromptYaz(bayatGorsel, job.gemini_notu, job.claudeOturum, kareAdedi, gorselFormatHata, ctx, job.senaryo),
      ciktiCikar: (x) => (x && x.promptlar || []).join(" | "),
    }));
  } catch (e) {
    if (!bekliyorMu(e)) job._gorsel_format_hata = true;
    throw e;
  }

  const r = _gorselSonuc;
  const gorselSaglayici = _gorselSaglayici;
  // Çarpanı burada AYARDAN okuyup işe sabitliyoruz; sonraki adımlar pinli değeri okur.
  const carpan = job.test_modu ? 1 : Math.max(1, Number(fmtGorsel.flowCarpan) || FLOW_PROMPT_CARPAN);
  job.flow_prompt_carpan = carpan;
  // Deterministik ekler (tek şerit, az öğeli şema, okunmaz yazı, fotoğraf kelimesi): bkz. lib/prompt-zenginlestir.js
  // Kişi kartları: kanalın kalıcı kartları + bu videoya özel geçici kartlar (MCP kisi_karti).
  const zengin = promptlariZenginlestir(r.promptlar, { karakterler: karakterleriBirlestir(ctx && ctx.karakterler, job.gecici_karakterler) });
  if (zengin.degisen) await log.bilgi("GORSEL_PROMPT", `${zengin.degisen} prompta otomatik kural eklendi (şerit/şema/okunmaz yazı/fotoğraf/Kudüs/sandalet/kıyafet/gemi/balık/karakter kartı)`, { jobId: job.id });
  // Şerit yazısı uzunluğu düzeltilemez (metin senaryodan): operatör/Claude prompt onayında kısaltsın.
  if (zengin.uyarilar && zengin.uyarilar.length) await log.uyari("GORSEL_PROMPT", "şerit yazısı uzun — Flow kelime sırasını bozuyor, prompt onayında kısalt: " + zengin.uyarilar.join(" · "), { jobId: job.id });
  job.gorsel_promptlar = flowPromptlariniCogalt(zengin.promptlar, carpan);
  // Çapalar promptlarla AYNI çoğaltmadan geçmeli: x2 uygulanınca indeksler kayar.
  job.gorsel_capalar = flowCapalariniCogalt(r.capalar || [], carpan);
  // Aynı çapa iki ardışık karede: ikincisi zamanlamada bulunamaz, tahminle yerleşir. Kural prompta
  // yazıldı; yine olursa görünür olsun (operatör/Claude duzenle ile ikinciyi sonraki cümleye çeker).
  const tekrarlar = [];
  const temelCapalar = r.capalar || [];
  for (let i = 1; i < temelCapalar.length; i++) {
    const a = String(temelCapalar[i - 1] || "").trim().toLowerCase(), b = String(temelCapalar[i] || "").trim().toLowerCase();
    if (a && a === b) tekrarlar.push(i + 1);
  }
  if (tekrarlar.length) await log.uyari("GORSEL_PROMPT", `${tekrarlar.length} karede çapa bir öncekiyle aynı (kare ${tekrarlar.slice(0, 12).join(", ")}) — zamanlama bu kareleri tahminle yerleştirir; çapayı sonraki cümleye çek`, { jobId: job.id });
  gorselRuntimeTemizle(job);
  job.flow_x2 = true;
  // Oturum ve "sohbet metni gördü" işareti YALNIZCA Claude yolunda geçerli.
  delete job._gorsel_format_hata;
  providerRuntime.oturumYaz(job, gorselSaglayici, r.oturum);
  if (bayatGorsel) scriptStep.senaryoSohbetDurumlariniGuncelle(job, gorselSaglayici);
  await log.basari("GORSEL_PROMPT", `${job.gorsel_promptlar.length} görsel kuyruğu hazır (${r.promptlar.length} prompt x${carpan}, ${gorselSaglayici})`, { jobId: job.id });
  artifact.uretildi(job, "gorselPromptlar", { senaryoRev: job.artifacts?.senaryo?.rev || 0, geminiRev: job.artifacts?.gemini?.rev || 0 });
  // Flow'a gitmeden kural kontrolü. Onay kapısı sonucu gösterir ve "yasak" varsa durur.
  job.gorsel_kontrol = gorselKontrol.topluKontrol(job.gorsel_promptlar, fmtGorsel, carpan);
  const kontrolMetni = gorselKontrol.ozetMetni(job.gorsel_kontrol);
  if (job.gorsel_kontrol.sorunlu) await log.uyari("GORSEL_PROMPT", kontrolMetni, { jobId: job.id });
  else await log.bilgi("GORSEL_PROMPT", kontrolMetni, { jobId: job.id });
  job.onayIstendi = false;
  job.durum = "ONAY_BEKLIYOR_PROMPT";
}
