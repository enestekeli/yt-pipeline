// YouTube Analytics adapter V1.
//
// Sorgu ve response normalizasyonu saf tutulur; gercek Google baglantisi ise en altta
// client.query(...) sozlesmesine oturan ince bir REST istemcisidir.

import * as state from "../lib/state.js";

export const OLCUM_PENCERELERI = Object.freeze(["48h", "7d", "28d"]);

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REPORTS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";
const DATA_SEARCH_URL = "https://youtube.googleapis.com/youtube/v3/search";
const DATA_VIDEOS_URL = "https://youtube.googleapis.com/youtube/v3/videos";
const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
const PENCERE_GUN = Object.freeze({ "48h": 2, "7d": 7, "28d": 28 });
const TEMEL_METRIKLER = Object.freeze([
  "impressions",
  "impressionsClickThroughRate",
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

// API bazen oranlari 0.065, bazen 6.5 gibi yuzde deger olarak verebilir. Snapshot icinde
// tum oranlar 0..1 bandinda tutulur; audienceWatchRatio tekrar izlemelerde 1'i asabilir.
function oran(d, { clamp = true, percent = true } = {}) {
  let n = sayi(d, null);
  if (n == null) return null;
  if (percent && Math.abs(n) > 1) n = n / 100;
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

export function metrikSnapshotOlustur({ videoId, pencere, response, capturedAt = new Date() } = {}) {
  const id = videoIdDogrula(videoId);
  const p = pencereDogrula(pencere);
  const m = responseMap(response);
  const ctr = oran(m.impressionsClickThroughRate);
  const averageViewDurationSec = sayi(m.averageViewDuration, null);
  return {
    schemaVersion: 1,
    videoId: id,
    window: p,
    capturedAt: tarihObjesi(capturedAt, new Date()).toISOString(),
    metrics: {
      impressions: sayi(m.impressions, 0),
      impressionsClickThroughRate: ctr,
      views: sayi(m.views, 0),
      estimatedMinutesWatched: sayi(m.estimatedMinutesWatched, 0),
      averageViewDurationSec,
      averageViewPercentage: oran(m.averageViewPercentage),
      subscribersGained: sayi(m.subscribersGained, 0),
      subscribersLost: sayi(m.subscribersLost, 0),
    },
    derived: {
      watchTimePer1000Impressions: ctr != null && averageViewDurationSec != null
        ? 1000 * ctr * averageViewDurationSec
        : null,
      netSubscribers: sayi(m.subscribersGained, 0) - sayi(m.subscribersLost, 0),
    },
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
    elapsedVideoTimeRatio: oran(row[iElapsed], { percent: false }),
    audienceWatchRatio: oran(row[iAudience], { clamp: false, percent: false }),
    relativeRetentionPerformance: oran(row[iRelative], { clamp: false, percent: false }),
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
    const neden = metin(j.error_description || j.error || ("HTTP " + r.status));
    throw new Error("YouTube Analytics OAuth token alınamadı: " + neden);
  }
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
