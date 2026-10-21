// YouTube Analytics adapter V1.
//
// Sorgu ve response normalizasyonu saf tutulur; gercek Google baglantisi ise en altta
// client.query(...) sozlesmesine oturan ince bir REST istemcisidir.

import * as state from "../lib/state.js";

export const OLCUM_PENCERELERI = Object.freeze(["48h", "7d", "28d"]);

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REPORTS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";
const REPORTING_URL = "https://youtubereporting.googleapis.com/v1";
const DATA_SEARCH_URL = "https://youtube.googleapis.com/youtube/v3/search";
const DATA_VIDEOS_URL = "https://youtube.googleapis.com/youtube/v3/videos";
const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const PENCERE_GUN = Object.freeze({ "48h": 2, "7d": 7, "28d": 28 });
// THUMBNAIL GOSTERIMI VE CTR BU LISTEDE YOK — bilerek.
// Analytics API reports.query'de "impressions" thumbnail gosterimi DEGIL, reklam gosterimlerinin
// (adImpressions) eski adi ve para kazanma izni ister; "impressionsClickThroughRate" diye bir
// metrik hic yok. Tek gecersiz metrik butun sorguyu dusurur. Thumbnail gosterimi/CTR 2026-01-15'te
// Reporting API'ye eklendi: channel_reach_basic_a1 raporu, video_thumbnail_impressions ve
// video_thumbnail_impressions_ctr (yuzde). Asagida ayrica cekilir.
// Kaynak: developers.google.com/youtube/analytics/metrics · /youtube/analytics/revision_history
const TEMEL_METRIKLER = Object.freeze([
  "views",
  "estimatedMinutesWatched",
  "averageViewDuration",
  "averageViewPercentage",
  "subscribersGained",
  "subscribersLost",
]);
const RETENTION_METRIKLER = Object.freeze(["audienceWatchRatio", "relativeRetentionPerformance"]);

function metin(d) {
  return String(d == null ? "" : d).trim();
}

async function cfg() {
  const a = await state.ayarlar();
  return (a.youtubeAnalytics) || {};
}

function videoIdDogrula(videoId) {
  const id = metin(videoId);
  if (!VIDEO_ID.test(id)) throw new Error("YouTube video ID geçersiz: 11 karakter bekleniyor");
  return id;
}

function pencereDogrula(pencere) {
  const p = metin(pencere);
  if (!OLCUM_PENCERELERI.includes(p)) throw new Error("bilinmeyen analytics penceresi: " + p);
  return p;
}

function tarihObjesi(d, fallback = null) {
  if (d instanceof Date && Number.isFinite(d.getTime())) return d;
  const s = metin(d);
  if (!s) return fallback;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms) : fallback;
}

function gun(d) {
  return d.toISOString().slice(0, 10);
}

function gunEkle(d, gunSayisi) {
  return new Date(d.getTime() + gunSayisi * 24 * 60 * 60 * 1000);
}

export function olcumAraligi({ publishedAt = null, pencere = "48h", capturedAt = new Date() } = {}) {
  const p = pencereDogrula(pencere);
  const captured = tarihObjesi(capturedAt, new Date());
  const published = tarihObjesi(publishedAt, null);
  if (!published) return { startDate: gun(captured), endDate: gun(captured) };
  const hedef = gunEkle(published, PENCERE_GUN[p]);
  const end = hedef.getTime() < captured.getTime() ? hedef : captured;
  return { startDate: gun(published), endDate: gun(end) };
}

export function analyticsSorgusu({ videoId, publishedAt = null, pencere = "48h", capturedAt = new Date() } = {}) {
  const id = videoIdDogrula(videoId);
  const aralik = olcumAraligi({ publishedAt, pencere, capturedAt });
  return {
    ids: "channel==MINE",
    startDate: aralik.startDate,
    endDate: aralik.endDate,
    filters: "video==" + id,
    metrics: TEMEL_METRIKLER.join(","),
  };
}

export function retentionSorgusu({ videoId, publishedAt = null, pencere = "28d", capturedAt = new Date() } = {}) {
  const id = videoIdDogrula(videoId);
  const aralik = olcumAraligi({ publishedAt, pencere, capturedAt });
  return {
    ids: "channel==MINE",
    startDate: aralik.startDate,
    endDate: aralik.endDate,
    filters: "video==" + id,
    dimensions: "elapsedVideoTimeRatio",
    metrics: RETENTION_METRIKLER.join(","),
    sort: "elapsedVideoTimeRatio",
  };
}

function sayi(d, varsayilan = null) {
  const n = Number(d);
  return Number.isFinite(n) ? n : varsayilan;
}

// Birimler METRIK BASINA SABITTIR, degerden tahmin edilmez. Eskiden "1'den buyukse yuzdedir"
// tahmini vardi: %0,8'lik bir deger 0,8 olarak kalip %80 diye kaydediliyordu.
// Snapshot icinde tum oranlar 0..1 bandinda tutulur.
//   averageViewPercentage (Analytics API)            -> yuzde (0-100)
//   video_thumbnail_impressions_ctr (Reporting API)  -> yuzde
//   audienceWatchRatio, relativeRetentionPerformance -> oran (tekrar izlemede 1'i asabilir)
function yuzdedenOrana(d) {
  const n = sayi(d, null);
  if (n == null) return null;
  return Math.max(0, Math.min(1, n / 100));
}

function oran(d, { clamp = true } = {}) {
  const n = sayi(d, null);
  if (n == null) return null;
  if (!clamp) return n < 0 ? 0 : n;
  return Math.max(0, Math.min(1, n));
}

function responseMap(response) {
  const headers = Array.isArray(response && response.columnHeaders) ? response.columnHeaders : [];
  const rows = Array.isArray(response && response.rows) ? response.rows : [];
  const row = rows[0] || [];
  const out = {};
  headers.forEach((h, i) => {
    const ad = metin(h && h.name);
    if (ad) out[ad] = row[i];
  });
  return out;
}

// reach: reachOzeti() ciktisi (Reporting API). Yoksa gosterim/CTR null kalir — sifir DEGIL:
// "olculmedi" ile "kimse gormedi" ayni sey degil.
export function metrikSnapshotOlustur({ videoId, pencere, response, reach = null, capturedAt = new Date() } = {}) {
  const id = videoIdDogrula(videoId);
  const p = pencereDogrula(pencere);
  const m = responseMap(response);
  const reachTamam = !!(reach && reach.status === "ok");
  const ctr = reachTamam ? reach.ctr : null;
  const averageViewDurationSec = sayi(m.averageViewDuration, null);
  return {
    schemaVersion: 1,
    videoId: id,
    window: p,
    capturedAt: tarihObjesi(capturedAt, new Date()).toISOString(),
    metrics: {
      impressions: reachTamam ? reach.impressions : null,
      impressionsClickThroughRate: ctr,
      views: sayi(m.views, 0),
      estimatedMinutesWatched: sayi(m.estimatedMinutesWatched, 0),
      averageViewDurationSec,
      averageViewPercentage: yuzdedenOrana(m.averageViewPercentage),
      subscribersGained: sayi(m.subscribersGained, 0),
      subscribersLost: sayi(m.subscribersLost, 0),
    },
    derived: {
      watchTimePer1000Impressions: ctr != null && averageViewDurationSec != null
        ? 1000 * ctr * averageViewDurationSec
        : null,
      netSubscribers: sayi(m.subscribersGained, 0) - sayi(m.subscribersLost, 0),
    },
    reach: reach
      ? { status: reach.status, kaynak: "reporting_api:" + REACH_RAPOR_TIPI, gunSayisi: reach.gunSayisi == null ? null : reach.gunSayisi, neden: reach.neden || null }
      : null,
  };
}

export function retentionCurveOlustur({ videoId, response, capturedAt = new Date() } = {}) {
  const id = videoIdDogrula(videoId);
  const headers = Array.isArray(response && response.columnHeaders) ? response.columnHeaders : [];
  const rows = Array.isArray(response && response.rows) ? response.rows : [];
  const names = headers.map((h) => metin(h && h.name));
  const idx = (ad) => names.indexOf(ad);
  const iElapsed = idx("elapsedVideoTimeRatio");
  const iAudience = idx("audienceWatchRatio");
  const iRelative = idx("relativeRetentionPerformance");
  const points = rows.map((row) => ({
    elapsedVideoTimeRatio: oran(row[iElapsed]),
    audienceWatchRatio: oran(row[iAudience], { clamp: false }),
    relativeRetentionPerformance: oran(row[iRelative], { clamp: false }),
  })).filter((p) => p.elapsedVideoTimeRatio != null && p.audienceWatchRatio != null)
    .sort((a, b) => a.elapsedVideoTimeRatio - b.elapsedVideoTimeRatio);
  return {
    schemaVersion: 1,
    videoId: id,
    capturedAt: tarihObjesi(capturedAt, new Date()).toISOString(),
    pointCount: points.length,
    points,
    moments: retentionMoments(points),
  };
}

export function retentionMoments(points, esik = 0.08) {
  const liste = Array.isArray(points) ? points : [];
  const out = [];
  for (let i = 1; i < liste.length; i++) {
    const once = liste[i - 1];
    const simdi = liste[i];
    if (once.audienceWatchRatio == null || simdi.audienceWatchRatio == null) continue;
    const delta = simdi.audienceWatchRatio - once.audienceWatchRatio;
    if (Math.abs(delta) >= esik) {
      out.push({
        type: delta < 0 ? "dip" : "spike",
        elapsedVideoTimeRatio: simdi.elapsedVideoTimeRatio,
        delta,
        from: once.audienceWatchRatio,
        to: simdi.audienceWatchRatio,
      });
    }
  }
  return out;
}

export async function analyticsSnapshotCek(client, args = {}) {
  if (!client || typeof client.query !== "function") throw new Error("youtube analytics client.query gerekli");
  const q = analyticsSorgusu(args);
  const response = await client.query(q);
  return metrikSnapshotOlustur({ ...args, response });
}

export async function retentionSnapshotCek(client, args = {}) {
  if (!client || typeof client.query !== "function") throw new Error("youtube analytics client.query gerekli");
  const q = retentionSorgusu(args);
  const response = await client.query(q);
  return retentionCurveOlustur({ ...args, response });
}

// --- Reporting API: thumbnail gosterimi ve CTR ------------------------------------------------
//
// Reporting API anlik sorgu degil, TOPLU RAPOR: bir kez "is" (job) olusturulur, YouTube her gun
// icin kanalin tum videolarini iceren bir CSV uretir. Is ilk olusturuldugunda geriye donuk 30
// gunun raporlari da uretilir; ilk raporlar 48 saat icinde hazir olur. Ayni gun icin sonradan
// duzeltilmis yeni surum gelebilir — en yeni createTime kullanilir.
// Kaynak: developers.google.com/youtube/reporting/v1/reports

export const REACH_RAPOR_TIPI = "channel_reach_basic_a1";

export async function reachJobHazirla(client) {
  if (!client || typeof client.jobsList !== "function" || typeof client.jobCreate !== "function") {
    throw new Error("youtube reporting client gerekli");
  }
  const liste = await client.jobsList();
  const joblar = Array.isArray(liste && liste.jobs) ? liste.jobs : [];
  const mevcut = joblar.find((j) => j && j.reportTypeId === REACH_RAPOR_TIPI);
  if (mevcut) return { jobId: mevcut.id, yeniOlusturuldu: false, olusturuldu: mevcut.createTime || null };
  const yeni = await client.jobCreate({ reportTypeId: REACH_RAPOR_TIPI, name: "yt-pipeline reach basic" });
  if (!yeni || !yeni.id) throw new Error("Reporting API işi oluşturulamadı");
  return { jobId: yeni.id, yeniOlusturuldu: true, olusturuldu: yeni.createTime || new Date().toISOString() };
}

// Ayni gun icin birden fazla surum varsa en yeni createTime'li raporu tutar.
export function enYeniRaporlar(raporlar) {
  const gunluk = new Map();
  for (const r of Array.isArray(raporlar) ? raporlar : []) {
    if (!r || !r.downloadUrl || !r.startTime) continue;
    const anahtar = r.startTime + "|" + (r.endTime || "");
    const onceki = gunluk.get(anahtar);
    if (!onceki || String(r.createTime || "") > String(onceki.createTime || "")) gunluk.set(anahtar, r);
  }
  return [...gunluk.values()].sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
}

function csvSatiri(satir) {
  const out = [];
  let alan = "";
  let tirnak = false;
  for (let i = 0; i < satir.length; i++) {
    const c = satir[i];
    if (tirnak) {
      if (c === '"' && satir[i + 1] === '"') { alan += '"'; i++; }
      else if (c === '"') tirnak = false;
      else alan += c;
    } else if (c === '"') tirnak = true;
    else if (c === ",") { out.push(alan); alan = ""; }
    else alan += c;
  }
  out.push(alan);
  return out;
}

// channel_reach_basic_a1: date, channel_id, video_id, video_thumbnail_impressions,
// video_thumbnail_impressions_ctr. Sutun sirasina guvenmez, basliktan okur.
export function reachCsvAyristir(csv) {
  const satirlar = String(csv || "").split(/\r?\n/).filter((x) => x.trim());
  if (!satirlar.length) return [];
  const baslik = csvSatiri(satirlar[0]).map((x) => x.trim());
  const ix = (ad) => baslik.indexOf(ad);
  const iDate = ix("date"), iVideo = ix("video_id"), iImp = ix("video_thumbnail_impressions"), iCtr = ix("video_thumbnail_impressions_ctr");
  if (iDate < 0 || iVideo < 0 || iImp < 0 || iCtr < 0) {
    throw new Error("reach raporu beklenen sütunları taşımıyor: " + baslik.join(","));
  }
  return satirlar.slice(1).map((l) => {
    const a = csvSatiri(l);
    const tarihHam = metin(a[iDate]);
    const tarih = /^\d{8}$/.test(tarihHam) ? `${tarihHam.slice(0, 4)}-${tarihHam.slice(4, 6)}-${tarihHam.slice(6, 8)}` : tarihHam;
    return { date: tarih, videoId: metin(a[iVideo]), impressions: sayi(a[iImp], 0), ctr: yuzdedenOrana(a[iCtr]) };
  }).filter((r) => r.videoId && r.date);
}

// Bir videonun pencere icindeki gunlerini toplar. CTR gunluk oranlarin ortalamasi DEGIL,
// gosterim agirlikli: tiklama = gosterim x ctr; toplam tiklama / toplam gosterim.
export function reachOzeti(satirlar, { videoId, publishedAt = null, pencere = "48h", capturedAt = new Date() } = {}) {
  const id = videoIdDogrula(videoId);
  const aralik = olcumAraligi({ publishedAt, pencere, capturedAt });
  const ilgili = (Array.isArray(satirlar) ? satirlar : [])
    .filter((r) => r.videoId === id && r.date >= aralik.startDate && r.date <= aralik.endDate);
  if (!ilgili.length) {
    return { status: "bekliyor", neden: "pencere için reach satırı yok (rapor henüz üretilmemiş olabilir)", gunSayisi: 0 };
  }
  let gosterim = 0;
  let tiklama = 0;
  for (const r of ilgili) {
    gosterim += r.impressions;
    if (r.ctr != null) tiklama += r.impressions * r.ctr;
  }
  return {
    status: "ok",
    impressions: gosterim,
    ctr: gosterim > 0 ? tiklama / gosterim : null,
    gunSayisi: new Set(ilgili.map((r) => r.date)).size,
  };
}

// Pencereyi kapsayan gunlerin raporlarini indirir, videonun satirlarini toplar.
export async function reachVerisiCek(client, { jobId, videoId, publishedAt = null, pencere = "48h", capturedAt = new Date() } = {}) {
  if (!client || typeof client.reportsList !== "function" || typeof client.download !== "function") {
    throw new Error("youtube reporting client gerekli");
  }
  if (!jobId) return { status: "bekliyor", neden: "reach raporu işi yok", gunSayisi: 0 };
  const aralik = olcumAraligi({ publishedAt, pencere, capturedAt });
  const once = new Date(Date.parse(aralik.startDate + "T00:00:00Z") - 24 * 60 * 60 * 1000).toISOString();
  const raporlar = [];
  let pageToken = "";
  for (let sayfa = 0; sayfa < 10; sayfa++) {
    const r = await client.reportsList(jobId, { startTimeAtOrAfter: once, pageToken });
    raporlar.push(...(Array.isArray(r && r.reports) ? r.reports : []));
    pageToken = metin(r && r.nextPageToken);
    if (!pageToken) break;
  }
  const sonGun = aralik.endDate + "T23:59:59Z";
  const secilen = enYeniRaporlar(raporlar).filter((r) => String(r.startTime) <= sonGun);
  const satirlar = [];
  for (const rapor of secilen) {
    satirlar.push(...reachCsvAyristir(await client.download(rapor.downloadUrl)));
  }
  return reachOzeti(satirlar, { videoId, publishedAt, pencere, capturedAt });
}

export function youtubeReportingClient(config = null) {
  const istek = async (method, url, body = null) => {
    const token = await accessTokenAl(config);
    const headers = { Authorization: "Bearer " + token };
    if (body) headers["Content-Type"] = "application/json";
    return fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  };
  const json = async (method, url, body = null) => {
    const r = await istek(method, url, body);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) dataHatasi("YouTube Reporting API başarısız", r, j);
    return j;
  };
  return {
    async jobsList() { return json("GET", REPORTING_URL + "/jobs"); },
    async jobCreate(body) { return json("POST", REPORTING_URL + "/jobs", body); },
    async reportsList(jobId, q = {}) {
      return json("GET", REPORTING_URL + "/jobs/" + encodeURIComponent(jobId) + "/reports?" + queryString(q));
    },
    async download(url) {
      // Token yalniz Reporting API'nin kendi adresine gider; rapor listesinden gelen baska bir
      // adrese Bearer token gonderilmez.
      if (!String(url || "").startsWith(REPORTING_URL + "/")) {
        throw new Error("reach raporu indirme adresi beklenmedik: " + String(url || "").slice(0, 60));
      }
      const r = await istek("GET", url);
      if (!r.ok) throw new Error("reach raporu indirilemedi: HTTP " + r.status);
      return r.text();
    },
  };
}

// Erişim jetonu önbelleği (worker belleği): her sorgu jetonu yeniden almasın. MCP analiz aracı bir
// çağrıda 3-6 sorgu atıyor; eskiden her biri ayrı token isteği yapıyordu.
let jetonOnbellek = null; // { anahtar, jeton, son }
export function _jetonOnbelleginiSil() { jetonOnbellek = null; }

export async function accessTokenAl(config = null) {
  const c = config || await cfg();
  const accessToken = metin(c.accessToken);
  if (accessToken) return accessToken;

  const clientId = metin(c.clientId);
  const clientSecret = metin(c.clientSecret);
  const refreshToken = metin(c.refreshToken);
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("YouTube Analytics OAuth bilgisi eksik: access token ya da clientId/clientSecret/refreshToken gir");
  }

  const onbellekAnahtari = clientId + "|" + refreshToken.slice(-12);
  if (jetonOnbellek && jetonOnbellek.anahtar === onbellekAnahtari && Date.now() < jetonOnbellek.son) return jetonOnbellek.jeton;

  const body = new URLSearchParams();
  body.set("client_id", clientId);
  body.set("client_secret", clientSecret);
  body.set("refresh_token", refreshToken);
  body.set("grant_type", "refresh_token");

  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    // invalid_grant: refresh token öldü. En sık sebep Google Cloud'daki uygulamanın "Test" modunda
    // kalması (token 7 günde düşer) ya da erişimin kaldırılması.
    if (metin(j.error) === "invalid_grant") {
      throw new Error("YouTube Analytics OAuth yenilenmeli: refresh token geçersiz ya da süresi dolmuş (invalid_grant). "
        + "Uygulama Google Cloud'da Test modundaysa token 7 günde ölür: Yayında'ya al ve yeniden yetki ver (KURULUM.md → YouTube Analytics).");
    }
    const neden = metin(j.error_description || j.error || ("HTTP " + r.status));
    throw new Error("YouTube Analytics OAuth token alınamadı: " + neden);
  }
  const sure = Math.max(60, Number(j.expires_in) || 3600);
  jetonOnbellek = { anahtar: onbellekAnahtari, jeton: String(j.access_token), son: Date.now() + (sure - 60) * 1000 };
  return String(j.access_token);
}

function queryString(q) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q || {})) {
    if (v != null && v !== "") p.set(k, String(v));
  }
  return p.toString();
}

export function googleAnalyticsClient(config = null) {
  return {
    async query(q) {
      const token = await accessTokenAl(config);
      const r = await fetch(REPORTS_URL + "?" + queryString(q), {
        method: "GET",
        headers: { Authorization: "Bearer " + token },
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const neden = metin(j.error && (j.error.message || j.error.status) || ("HTTP " + r.status));
        throw new Error("YouTube Analytics reports.query başarısız: " + neden);
      }
      return j;
    },
  };
}

function dataHatasi(prefix, response, body) {
  const neden = metin(body && body.error && (body.error.message || body.error.status) || ("HTTP " + response.status));
  throw new Error(prefix + ": " + neden);
}

export function youtubeDataClient(config = null) {
  const tokenliFetch = async (url, q) => {
    const token = await accessTokenAl(config);
    const r = await fetch(url + "?" + queryString(q), {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) dataHatasi("YouTube Data API başarısız", r, j);
    return j;
  };
  return {
    async search(q) { return tokenliFetch(DATA_SEARCH_URL, q); },
    async videos(q) { return tokenliFetch(DATA_VIDEOS_URL, q); },
  };
}

export function videoMetadataOlustur(item) {
  const it = item && typeof item === "object" ? item : {};
  const idObj = it.id && typeof it.id === "object" ? it.id : {};
  const snippet = it.snippet && typeof it.snippet === "object" ? it.snippet : {};
  const id = metin(idObj.videoId || it.id);
  if (!VIDEO_ID.test(id)) return null;
  return {
    videoId: id,
    title: metin(snippet.title) || null,
    publishedAt: tarihObjesi(snippet.publishedAt, null)?.toISOString() || null,
    channelId: metin(snippet.channelId) || null,
  };
}

export async function kanalVideolariCek(client, secenekler = {}) {
  if (!client || typeof client.search !== "function") throw new Error("youtube data client.search gerekli");
  const maxResults = Math.min(50, Math.max(1, Math.round(Number(secenekler.maxResults) || 25)));
  const response = await client.search({
    part: "snippet",
    forMine: "true",
    type: "video",
    order: "date",
    maxResults,
    pageToken: secenekler.pageToken || "",
  });
  const items = Array.isArray(response.items) ? response.items : [];
  return {
    videos: items.map(videoMetadataOlustur).filter(Boolean),
    nextPageToken: metin(response.nextPageToken) || null,
  };
}

export async function videoBilgisiCek(client, videoId) {
  if (!client || typeof client.videos !== "function") throw new Error("youtube data client.videos gerekli");
  const id = videoIdDogrula(videoId);
  const response = await client.videos({
    part: "snippet",
    id,
    maxResults: 1,
  });
  const items = Array.isArray(response.items) ? response.items : [];
  return videoMetadataOlustur(items[0]) || null;
}

export async function saglik() {
  try {
    await accessTokenAl();
    return { ok: true, tani: "OAuth token hazır; Analytics ve Data API istemcileri kurulabilir" };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}
