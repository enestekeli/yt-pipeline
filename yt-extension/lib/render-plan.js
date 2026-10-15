// VideoRenderPlan — motordan BAĞIMSIZ render planı.
//
// Plan "NE istendiğini" taşır, "nasıl render edileceğini" değil: kaç aktif sahne var, hangi
// altyazı, hangi sahne planı, hangi çıktı ayarı. Süreler, zoom değerleri, kare sayıları ve
// altyazı segmentleri PLANIN İÇİNDE YOKTUR — onları yardımcı, iki motor için de aynı
// zamanlama kaynağından (timingPlani + scene plan) türetiyor.
//
// Neden bu ayrım: extension kendi zamanlamasını hesaplasaydı iki motor aynı iş için farklı
// sahne süreleri üretir ve scene plan'ın kurgu zekâsı yalnızca bir motorda çalışırdı.
// Ortak olan şey VERİ SÖZLEŞMESİ, renderer kabiliyeti değil — CapCut ileride bir geçişi
// destekleyip FFmpeg desteklemeyebilir; plan yine ikisine de aynı şeyi söyler.

import { ALTYAZI_PRESETLERI, ALTYAZI_ANIMASYONLARI, ALTYAZI_MODLARI } from "./sozlesme.js";
import { VARSAYILAN as FORMAT_VARSAYILAN } from "./format.js";
import * as parsers from "./parsers.js";

// Senaryonun SON paragrafının söylendiği saniye (çıkış bölümü bu paragrafa oturur). Paragraf
// boş satırla ayrılır; ilk ~10 kelimesi çapa olarak kelime zamanlarında (yoksa cue'larda)
// aranır. Bulunamazsa null: yardımcı çıkışı son `cikisSure` saniyeye koyar.
export function sonParagrafBaslangici(job) {
  const metin = String((job && (job.anlatim || job.senaryo)) || "").replace(/\r\n/g, "\n").trim();
  if (!metin) return null;
  const paragraflar = metin.split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean);
  const son = paragraflar[paragraflar.length - 1];
  if (!son) return null;
  const capa = son.split(/\s+/).slice(0, 10).join(" ");
  const cueler = parsers.srtCuelerAyistir(String((job && job.altyazi_srt) || ""));
  const kz = Array.isArray(job.kelime_zamanlari) && job.kelime_zamanlari.length ? job.kelime_zamanlari : null;
  if (!cueler.length && !kz) return null;
  const r = parsers.capaSoylenmeZamanlari([capa], cueler, kz);
  const t = r && r.zamanlar ? r.zamanlar[0] : null;
  return Number.isFinite(t) ? Math.round(t * 1000) / 1000 : null;
}

// Aktif (kullanım dışı bırakılmamış) görsel indeksleri. Render'a giren kare sayısı budur;
// gorsel_promptlar.length DEĞİL — haric edilenler montaja hiç girmiyor.
export function aktifIndeksler(job) {
  const haric = new Set((job.gorsel_haric || []).map(Number).filter(Number.isInteger));
  return (job.gorsel_promptlar || []).map((_, i) => i).filter((i) => !haric.has(i));
}

// Çıktı ayarı: yardımcının beklediği alanlar + altyazı stili ve kelime zamanları.
// Motor seçimi burada YOK — plan motora bağlı değil.
// Sahne başına alt süre (sn). Uzun-form 4.5 (titreme olmasın); Shorts hızlı kesilir, kanal biçiminden
// (shortsSahneMinKlip) ya da 2. Helper ve eklenti planlayıcısı AYNI değeri kullanır, yoksa biri
// kurduğu planı öteki reddeder.
export function sahneMinKlip(job) {
  if (!job || job.tur !== "shorts") return 4.5;
  const f = (job.channelSnapshot && job.channelSnapshot.format) || {};
  const v = Number(f.shortsSahneMinKlip);
  return Number.isFinite(v) && v >= 1.5 && v <= 6 ? v : 2;
}

function ciktiAyari(job, ayarlar) {
  const ff = (ayarlar && ayarlar.ffmpeg && ayarlar.ffmpeg.ayar) || {};
  const fmt = Object.assign({}, FORMAT_VARSAYILAN, (ayarlar && ayarlar.format) || {});
  const zoomSon = Number(fmt.zoomSon);
  if (Number.isFinite(zoomSon) && zoomSon > 1) ff.zoomSon = zoomSon;
  // Stil seçilmemişse kanalın varsayılanı (format.altyaziVarsayilan, ör. {"kapali": true}).
  const stil = job.altyazi_stili || ((job.channelSnapshot && job.channelSnapshot.format) || {}).altyaziVarsayilan || {};
  const preset = ALTYAZI_PRESETLERI.includes(stil.preset) ? stil.preset : "classic";
  // SHORTS: dikey tuval, altyazı Shorts arayüzünün (alt ~%25) üstünde, sonda kapanış kartı.
  // Kartın metni işin kanal biçiminden (shortsKapanisKarti); yoksa genel varsayılan.
  const shorts = job.tur === "shorts";
  const isFormat = (job.channelSnapshot && job.channelSnapshot.format) || {};
  const shortsAyar = shorts ? {
    genislik: 1080,
    yukseklik: 1920,
    dikey: true,
    minKlip: sahneMinKlip(job),
    kapanisKarti: {
      metin: String(isFormat.shortsKapanisKarti || "").trim() || "Full video on the channel",
      sure: Number(isFormat.shortsKapanisSure) || 2.5,
    },
  } : {};
  const cikisSure = Number(fmt.cikisSure);
  const cikis = !shorts && Number.isFinite(cikisSure) && cikisSure >= 5
    ? { sure: cikisSure, sonParagrafBas: sonParagrafBaslangici(job), kanal: job.channelId || null }
    : null;
  return {
    ...ff,
    ...shortsAyar,
    ...(cikis ? { cikis } : {}),
    altyaziStili: {
      preset,
      animation: ALTYAZI_ANIMASYONLARI.includes(stil.animation) ? stil.animation : (preset === "classic" ? "none" : "fade"),
      mode: ALTYAZI_MODLARI.includes(stil.mode) ? stil.mode : "phrase",
      // Kapalıyken bile SRT plana giriyor: zamanlama ondan türüyor (bkz. sozlesme.js).
      ...(stil.kapali === true ? { kapali: true } : {}),
      ...(stil.fontSize != null ? { fontSize: stil.fontSize } : {}),
      ...(stil.primaryColour ? { primaryColour: stil.primaryColour } : {}),
      // Katalogdan seçilen animasyon adları; helper kimliğe çeviriyor.
      ...(stil.animasyonGiris ? { animasyonGiris: stil.animasyonGiris } : {}),
      ...(stil.animasyonCikis ? { animasyonCikis: stil.animasyonCikis } : {}),
    },
    // active_word yalnızca kelime zamanları varsa anlamlı; yoksa yardımcı phrase'e düşüyor.
    kelimeZamanlari: Array.isArray(job.kelime_zamanlari) && job.kelime_zamanlari.length ? job.kelime_zamanlari : null,
  };
}

// job + ayarlar → plan. scenePlan job'daki ÖNBELLEKTEN gelir (background.js doldurur);
// burada üretilmez, çünkü Claude çağrısı gerektirir ve plan üretimi saf kalmalı.
export function planKur(job, ayarlar) {
  const indeksler = aktifIndeksler(job);
  const srt = String(job.altyazi_srt || "");
  const hatalar = [];
  if (!indeksler.length) hatalar.push("render'a girecek görsel yok");
  if (!srt.trim()) hatalar.push("altyazı (SRT) yok");
  return {
    gorselSayisi: indeksler.length,
    indeksler,                                   // hangi kareler — medya seti bununla süzülüyor
    srt,
    scenePlan: (job.scene_plan && job.scene_plan.plan) || null,
    ayar: ciktiAyari(job, ayarlar),
    hatalar,
  };
}

// Render anahtarı: aynı işin farklı montaj turları AYRI iş sayılmalı. Aksi halde önceki
// turun çıktısı/projesi yeni turun sonucu sanılır.
export function renderAnahtari(job, motor, filtreRev) {
  const rev = Number(job.montaj_revizyon || 0);
  return motor === "capcut"
    ? `${job.id}_rev${rev}`
    : `${job.id}_rev${rev}_flt${filtreRev}`;
}
