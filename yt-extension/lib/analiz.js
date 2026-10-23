// MCP "analiz" aracının motoru (2026-10-22, istek 26). YouTube Analytics + Data + Reporting API,
// YALNIZ OKUMA. Rakam döner, anahtar/jeton dönmez. Studio'dan piksel ölçmenin yerine.
//
// Türler:
//   videolar  kanalın videoları: görüntüleme, izlenme dakikası, ort. izlenme, abone, gösterim, CTR
//   video     tek video özeti (aynı metrikler + yayın tarihi, süre)
//   tutma     100 noktalık tutma eğrisi; 0:30, 1:00, %25/%50/%75'te kalan oran; en dik 5 düşüş
//             (işin kelime zamanları varsa düşüş anındaki cümleyle)
//   trafik    trafik kaynakları; video verilirse onu öneren videolar
//   gunluk    gün gün görüntüleme/izlenme/abone (+ gösterim/CTR rapor varsa)
//   kitle     yaş/cinsiyet, cihaz, ülke, abone payı
//
// Gösterim ve CTR Analytics API'de YOK; Reporting API'nin günlük toplu raporundan
// (channel_reach_basic_a1) gelir ve 1-2 gün geriden gelir. Rapor işi yoksa ya da veri henüz
// üretilmemişse alanlar null döner, sebep "not" alanında yazar.
//
// SAF çekirdek + bağımlılık enjeksiyonu: istemciler (analytics/data/reporting) dışarıdan verilir;
// testler sahte istemciyle çalışır.

import { reachCsvAyristir, enYeniRaporlar } from "../adapters/youtube-analytics.js";

export const ANALIZ_TURLERI = Object.freeze(["videolar", "video", "tutma", "trafik", "gunluk", "kitle"]);
const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const ONBELLEK_MS = 10 * 60 * 1000;
const onbellek = new Map();

const yuvarla = (x, b = 1) => (x == null || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 10 ** b) / 10 ** b);
const gunStr = (d) => d.toISOString().slice(0, 10);
const sureYaz = (sn) => {
  const t = Math.max(0, Math.round(Number(sn) || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

// "28d" → son 28 gün (bugün dahil). 1–365 gün.
export function pencereAraligi(pencere = "28d", simdi = new Date()) {
  const m = /^(\d{1,3})d$/.exec(String(pencere || "28d").trim());
  const gun = Math.min(365, Math.max(1, m ? Number(m[1]) : 28));
  const bitis = new Date(Date.UTC(simdi.getUTCFullYear(), simdi.getUTCMonth(), simdi.getUTCDate()));
  const baslangic = new Date(bitis.getTime() - (gun - 1) * 86400000);
  return { startDate: gunStr(baslangic), endDate: gunStr(bitis), gun };
}

// reports.query cevabı → satır nesneleri (sütun adlarıyla).
export function satirlar(cevap) {
  const basliklar = (cevap && Array.isArray(cevap.columnHeaders) ? cevap.columnHeaders : []).map((h) => h.name);
  return (cevap && Array.isArray(cevap.rows) ? cevap.rows : []).map((r) => Object.fromEntries(basliklar.map((b, i) => [b, r[i]])));
}

// ISO 8601 süre (PT1H2M3S) → saniye.
export function isoSure(s) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(String(s || ""));
  if (!m) return null;
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0);
}

// Kelime zamanlarından t saniyesindeki cümle parçası (düşüşü metne bağlamak için).
export function anCumlesi(kelimeZamanlari, t, once = 6, sonra = 10) {
  const kz = Array.isArray(kelimeZamanlari) ? kelimeZamanlari : [];
  if (!kz.length || !Number.isFinite(t)) return null;
  let i = kz.findIndex((k) => Number(k.end) >= t);
  if (i < 0) i = kz.length - 1;
  return kz.slice(Math.max(0, i - once), i + sonra).map((k) => k.text).join(" ");
}

// Tutma eğrisi özeti. noktalar: [{oran (0-1), izleme (audienceWatchRatio), goreceli}]
export function tutmaOzeti(noktalar, sureSn, kelimeZamanlari = null) {
  const n = (Array.isArray(noktalar) ? noktalar : []).filter((p) => Number.isFinite(p.oran) && Number.isFinite(p.izleme)).sort((a, b) => a.oran - b.oran);
  if (!n.length) return { noktalar: [], kalan: {}, dususler: [] };
  const deger = (oran) => n.reduce((en, p) => (Math.abs(p.oran - oran) < Math.abs(en.oran - oran) ? p : en), n[0]).izleme;
  const kalan = {};
  if (sureSn > 0) {
    if (sureSn >= 30) kalan["0:30"] = yuvarla(deger(30 / sureSn) * 100);
    if (sureSn >= 60) kalan["1:00"] = yuvarla(deger(60 / sureSn) * 100);
  }
  for (const y of [25, 50, 75]) kalan[`%${y}`] = yuvarla(deger(y / 100) * 100);
  const dususler = [];
  for (let i = 1; i < n.length; i++) {
    const fark = n[i].izleme - n[i - 1].izleme;
    if (fark < 0) dususler.push({ oran: n[i].oran, fark });
  }
  dususler.sort((a, b) => a.fark - b.fark);
  const enDik = dususler.slice(0, 5).sort((a, b) => a.oran - b.oran).map((d) => {
    const t = sureSn > 0 ? d.oran * sureSn : null;
    return {
      an: t == null ? null : sureYaz(t), yuzde: yuvarla(d.oran * 100), dusus_puan: yuvarla(-d.fark * 100),
      cumle: t == null ? null : anCumlesi(kelimeZamanlari, t),
    };
  });
  return {
    noktalar: n.map((p) => ({ yuzde: yuvarla(p.oran * 100), kalan: yuvarla(p.izleme * 100), goreceli: yuvarla(p.goreceli, 2) })),
    kalan, dususler: enDik,
  };
}

// Reporting CSV satırları → video başına (ya da gün başına) gösterim ve tıklama toplamı.
export function reachTopla(rows, { anahtar = "videoId", videoId = null } = {}) {
  const t = new Map();
  for (const r of rows || []) {
    if (videoId && r.videoId !== videoId) continue;
    const k = r[anahtar];
    const o = t.get(k) || { gosterim: 0, tiklama: 0 };
    o.gosterim += Number(r.impressions) || 0;
    if (r.ctr != null) o.tiklama += (Number(r.impressions) || 0) * r.ctr;
    t.set(k, o);
  }
  return t;
}
const ctrYuzde = (o) => (o && o.gosterim > 0 ? yuvarla((o.tiklama / o.gosterim) * 100, 2) : null);

async function reachSatirlari(reporting, jobId, aralik) {
  if (!reporting || !jobId) return { rows: null, not: "gösterim/CTR raporu işi yok (Reporting API)" };
  const once = new Date(Date.parse(aralik.startDate + "T00:00:00Z") - 86400000).toISOString();
  const raporlar = [];
  let pageToken = "";
  for (let s = 0; s < 10; s++) {
    const r = await reporting.reportsList(jobId, { startTimeAtOrAfter: once, pageToken });
    raporlar.push(...(Array.isArray(r && r.reports) ? r.reports : []));
    pageToken = String((r && r.nextPageToken) || "");
    if (!pageToken) break;
  }
  const secilen = enYeniRaporlar(raporlar).filter((r) => String(r.startTime) <= aralik.endDate + "T23:59:59Z").slice(-92);
  if (!secilen.length) return { rows: [], not: "gösterim/CTR raporu henüz üretilmemiş (iş oluşturulduktan ~48 saat sonra gelir, 1-2 gün geriden)" };
  const rows = [];
  for (const r of secilen) rows.push(...reachCsvAyristir(await reporting.download(r.downloadUrl)));
  return { rows: rows.filter((x) => x.date >= aralik.startDate && x.date <= aralik.endDate), not: null };
}

async function videoBilgileri(data, idler) {
  const out = new Map();
  const liste = [...new Set(idler.filter((x) => VIDEO_ID.test(String(x || ""))))];
  for (let i = 0; i < liste.length; i += 50) {
    const r = await data.videos({ part: "snippet,contentDetails", id: liste.slice(i, i + 50).join(","), maxResults: 50 });
    for (const it of (r && r.items) || []) {
      out.set(it.id, { baslik: it.snippet && it.snippet.title, yayin: it.snippet && it.snippet.publishedAt,
        sure_sn: isoSure(it.contentDetails && it.contentDetails.duration), kanal: it.snippet && it.snippet.channelTitle });
    }
  }
  return out;
}

const TEMEL = "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained";
const temelSatir = (r) => ({
  goruntuleme: Number(r.views) || 0, izlenme_dk: Math.round(Number(r.estimatedMinutesWatched) || 0),
  ort_izlenme: sureYaz(r.averageViewDuration), ort_izlenme_yuzde: yuvarla(r.averageViewPercentage), abone: Number(r.subscribersGained) || 0,
});

// deps: { analytics: {query}, data: {videos}, reporting: {reportsList, download} | null, reachJobId: async () => id|null,
//         kelimeZamanlari: async (videoId, baslik) => [...]|null, simdi }
export async function analiz(istek, deps) {
  const tur = String((istek && istek.tur) || "");
  if (!ANALIZ_TURLERI.includes(tur)) throw new Error("tur: " + ANALIZ_TURLERI.join(" | "));
  const videoId = istek.videoId ? String(istek.videoId).trim() : null;
  if (videoId && !VIDEO_ID.test(videoId)) throw new Error("video_id geçersiz (11 karakter)");
  if (["video", "tutma"].includes(tur) && !videoId) throw new Error(tur + " için video_id gerekli");
  const simdi = deps.simdi || new Date();
  const aralik = pencereAraligi(istek.pencere || "28d", simdi);
  const anahtar = JSON.stringify([deps.onbellekAnahtari || "", tur, videoId, aralik.startDate, aralik.endDate]);
  const kayit = onbellek.get(anahtar);
  if (kayit && simdi.getTime() - kayit.zaman < ONBELLEK_MS && !istek.taze) return { ...kayit.sonuc, onbellek: true };

  const sorgu = (q) => deps.analytics.query({ ids: "channel==MINE", startDate: aralik.startDate, endDate: aralik.endDate, ...q });
  const filtre = videoId ? `video==${videoId}` : undefined;
  const reachJob = async () => (deps.reachJobId ? deps.reachJobId() : null);
  let sonuc;

  if (tur === "videolar") {
    const sat = satirlar(await sorgu({ metrics: TEMEL, dimensions: "video", sort: "-views", maxResults: 50 }));
    const bilgi = await videoBilgileri(deps.data, sat.map((r) => r.video));
    const reach = await reachSatirlari(deps.reporting, await reachJob(), aralik);
    const rt = reach.rows ? reachTopla(reach.rows) : new Map();
    sonuc = { tur, aralik, not: reach.not || undefined, videolar: sat.map((r) => {
      const b = bilgi.get(r.video) || {}; const re = rt.get(r.video);
      return { video_id: r.video, baslik: b.baslik || null, yayin: b.yayin ? String(b.yayin).slice(0, 10) : null, ...temelSatir(r),
        gosterim: re ? re.gosterim : null, ctr_yuzde: ctrYuzde(re) };
    }) };
  } else if (tur === "video") {
    const [r] = satirlar(await sorgu({ metrics: TEMEL, filters: filtre }));
    const b = (await videoBilgileri(deps.data, [videoId])).get(videoId) || {};
    const reach = await reachSatirlari(deps.reporting, await reachJob(), aralik);
    const re = reach.rows ? reachTopla(reach.rows, { videoId }).get(videoId) : null;
    sonuc = { tur, aralik, video_id: videoId, baslik: b.baslik || null, yayin: b.yayin || null, sure: b.sure_sn ? sureYaz(b.sure_sn) : null,
      ...(r ? temelSatir(r) : { goruntuleme: 0 }), gosterim: re ? re.gosterim : null, ctr_yuzde: ctrYuzde(re), not: reach.not || undefined };
  } else if (tur === "tutma") {
    const b = (await videoBilgileri(deps.data, [videoId])).get(videoId) || {};
    // Tutma eğrisi videonun ömrü boyunca (yayından bugüne); pencere yok sayılır.
    const bas = b.yayin ? String(b.yayin).slice(0, 10) : aralik.startDate;
    const sat = satirlar(await deps.analytics.query({ ids: "channel==MINE", startDate: bas, endDate: aralik.endDate,
      metrics: "audienceWatchRatio,relativeRetentionPerformance", dimensions: "elapsedVideoTimeRatio", filters: filtre }));
    // Başlık da verilir: iş uzantıdan temizlendiyse arşivde başlıkla eşlenir (background mcpAnaliz).
    const kz = deps.kelimeZamanlari ? await deps.kelimeZamanlari(videoId, b.baslik || null) : null;
    const oz = tutmaOzeti(sat.map((r) => ({ oran: Number(r.elapsedVideoTimeRatio), izleme: Number(r.audienceWatchRatio), goreceli: Number(r.relativeRetentionPerformance) })), b.sure_sn || 0, kz);
    sonuc = { tur, video_id: videoId, baslik: b.baslik || null, sure: b.sure_sn ? sureYaz(b.sure_sn) : null, aralik: { startDate: bas, endDate: aralik.endDate },
      kalan_yuzde: oz.kalan, en_dik_dususler: oz.dususler, egri: oz.noktalar,
      not: [kz ? null : "kelime zamanları bulunamadı (iş bu videoya bağlı değil): düşüşler cümleye eşlenmedi",
        "kalan = audienceWatchRatio ×100 (tekrar izlemeyle %100'ü aşabilir); goreceli = benzer uzunluktaki videolara göre (0.5 ortalama)"].filter(Boolean).join(" · ") };
  } else if (tur === "trafik") {
    const kaynaklar = satirlar(await sorgu({ metrics: "views,estimatedMinutesWatched", dimensions: "insightTrafficSourceType", filters: filtre, sort: "-views" }));
    const toplam = kaynaklar.reduce((t, r) => t + (Number(r.views) || 0), 0);
    sonuc = { tur, aralik, video_id: videoId || undefined, kaynaklar: kaynaklar.map((r) => ({ kaynak: r.insightTrafficSourceType,
      goruntuleme: Number(r.views) || 0, pay_yuzde: toplam ? yuvarla((Number(r.views) / toplam) * 100) : null, izlenme_dk: Math.round(Number(r.estimatedMinutesWatched) || 0) })) };
    if (videoId) {
      const oneren = satirlar(await sorgu({ metrics: "views", dimensions: "insightTrafficSourceDetail",
        filters: `video==${videoId};insightTrafficSourceType==RELATED_VIDEO`, sort: "-views", maxResults: 10 }));
      const bilgi = await videoBilgileri(deps.data, oneren.map((r) => r.insightTrafficSourceDetail));
      sonuc.oneren_videolar = oneren.map((r) => ({ video_id: r.insightTrafficSourceDetail, goruntuleme: Number(r.views) || 0,
        baslik: (bilgi.get(r.insightTrafficSourceDetail) || {}).baslik || null, kanal: (bilgi.get(r.insightTrafficSourceDetail) || {}).kanal || null }));
      const aramalar = satirlar(await sorgu({ metrics: "views", dimensions: "insightTrafficSourceDetail",
        filters: `video==${videoId};insightTrafficSourceType==YT_SEARCH`, sort: "-views", maxResults: 10 }));
      sonuc.aramalar = aramalar.map((r) => ({ arama: r.insightTrafficSourceDetail, goruntuleme: Number(r.views) || 0 }));
    }
  } else if (tur === "gunluk") {
    const sat = satirlar(await sorgu({ metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost", dimensions: "day", filters: filtre, sort: "day" }));
    const reach = await reachSatirlari(deps.reporting, await reachJob(), aralik);
    const rt = reach.rows ? reachTopla(reach.rows, { anahtar: "date", videoId }) : new Map();
    sonuc = { tur, aralik, video_id: videoId || undefined, not: reach.not || undefined, gunler: sat.map((r) => {
      const re = rt.get(r.day);
      return { gun: r.day, goruntuleme: Number(r.views) || 0, izlenme_dk: Math.round(Number(r.estimatedMinutesWatched) || 0),
        abone_net: (Number(r.subscribersGained) || 0) - (Number(r.subscribersLost) || 0), gosterim: re ? re.gosterim : null, ctr_yuzde: ctrYuzde(re) };
    }) };
  } else if (tur === "kitle") {
    const yas = satirlar(await sorgu({ metrics: "viewerPercentage", dimensions: "ageGroup,gender", filters: filtre }));
    const cihaz = satirlar(await sorgu({ metrics: "views", dimensions: "deviceType", filters: filtre, sort: "-views" }));
    const ulke = satirlar(await sorgu({ metrics: "views", dimensions: "country", filters: filtre, sort: "-views", maxResults: 10 }));
    const abone = satirlar(await sorgu({ metrics: "views", dimensions: "subscribedStatus", filters: filtre }));
    const pay = (liste, alan) => { const t = liste.reduce((s, r) => s + (Number(r.views) || 0), 0);
      return liste.map((r) => ({ [alan]: r[alan], goruntuleme: Number(r.views) || 0, pay_yuzde: t ? yuvarla((Number(r.views) / t) * 100) : null })); };
    const yasTop = new Map();
    for (const r of yas) yasTop.set(r.ageGroup, (yasTop.get(r.ageGroup) || 0) + (Number(r.viewerPercentage) || 0));
    const cins = new Map();
    for (const r of yas) cins.set(r.gender, (cins.get(r.gender) || 0) + (Number(r.viewerPercentage) || 0));
    sonuc = { tur, aralik, video_id: videoId || undefined,
      yas: [...yasTop].map(([y, p]) => ({ yas: y, yuzde: yuvarla(p) })), cinsiyet: [...cins].map(([g, p]) => ({ cinsiyet: g, yuzde: yuvarla(p) })),
      cihaz: pay(cihaz, "deviceType"), ulke: pay(ulke, "country"), abone_durumu: pay(abone, "subscribedStatus") };
  }
  onbellek.set(anahtar, { zaman: simdi.getTime(), sonuc });
  return sonuc;
}

export function _onbellegiTemizle() { onbellek.clear(); }
