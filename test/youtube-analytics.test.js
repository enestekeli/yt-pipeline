// YouTube Analytics adapter V1 testleri.

import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import {
  accessTokenAl,
  analyticsSorgusu,
  analyticsSnapshotCek,
  googleAnalyticsClient,
  kanalVideolariCek,
  metrikSnapshotOlustur,
  retentionCurveOlustur,
  retentionMoments,
  retentionSnapshotCek,
  retentionSorgusu,
  saglik,
  videoBilgisiCek,
  videoMetadataOlustur,
  youtubeDataClient,
} from "../yt-extension/adapters/youtube-analytics.js";

const VIDEO_ID = "aB3dE5gH7iJ";
const CAPTURED_AT = "2026-09-12T00:00:00.000Z";
const PUBLISHED_AT = "2026-09-01T10:00:00.000Z";

function response(headers, rows) {
  return {
    columnHeaders: headers.map((name) => ({ name })),
    rows,
  };
}

export default async function youtubeAnalyticsTestleri() {
  grup("youtube analytics");

  await test("analytics sorgusu video ve olcum penceresini sabit sozlesmeye cevirir", () => {
    const q = analyticsSorgusu({
      videoId: VIDEO_ID,
      publishedAt: PUBLISHED_AT,
      capturedAt: CAPTURED_AT,
      pencere: "48h",
    });

    esit(q.ids, "channel==MINE");
    esit(q.startDate, "2026-09-01");
    esit(q.endDate, "2026-09-03");
    esit(q.filters, "video==" + VIDEO_ID);
    dogru(q.metrics.includes("impressionsClickThroughRate"), "CTR metrigi istenmeli");
    esit("sort" in q, false);
  });

  await test("metric snapshot yuzdeleri ve turetilmis alanlari normalleştirir", () => {
    const r = metrikSnapshotOlustur({
      videoId: VIDEO_ID,
      pencere: "7d",
      capturedAt: CAPTURED_AT,
      response: response([
        "impressions",
        "impressionsClickThroughRate",
        "views",
        "estimatedMinutesWatched",
        "averageViewDuration",
        "averageViewPercentage",
        "subscribersGained",
        "subscribersLost",
      ], [[2000, 6.5, 130, 780, 360, 42, 9, 2]]),
    });

    esit(r.schemaVersion, 1);
    esit(r.videoId, VIDEO_ID);
    esit(r.window, "7d");
    esit(r.metrics.impressions, 2000);
    esit(r.metrics.impressionsClickThroughRate, 0.065);
    esit(r.metrics.averageViewDurationSec, 360);
    esit(r.metrics.averageViewPercentage, 0.42);
    esit(r.derived.watchTimePer1000Impressions, 23400);
    esit(r.derived.netSubscribers, 7);
  });

  await test("retention curve siralanir ve dip/spike momentleri cikarilir", () => {
    const r = retentionCurveOlustur({
      videoId: VIDEO_ID,
      capturedAt: CAPTURED_AT,
      response: response([
        "elapsedVideoTimeRatio",
        "audienceWatchRatio",
        "relativeRetentionPerformance",
      ], [
        [0.2, 1.02, 1.1],
        [0, 1, 1],
        [0.1, 0.88, 0.95],
      ]),
    });

    esit(r.pointCount, 3);
    esit(r.points.map((p) => p.elapsedVideoTimeRatio).join(","), "0,0.1,0.2");
    esit(r.points[2].audienceWatchRatio, 1.02);
    esit(r.moments.length, 2);
    esit(r.moments[0].type, "dip");
    esit(r.moments[1].type, "spike");
  });

  await test("snapshot cekimleri client.query ustunden sozlesmeli calisir", async () => {
    const sorgular = [];
    const client = {
      async query(q) {
        sorgular.push(q);
        if (q.dimensions === "elapsedVideoTimeRatio") {
          return response(["elapsedVideoTimeRatio", "audienceWatchRatio"], [[0, 1]]);
        }
        return response(["views", "impressionsClickThroughRate", "averageViewDuration"], [[12, 5, 40]]);
      },
    };

    const analytics = await analyticsSnapshotCek(client, {
      videoId: VIDEO_ID,
      pencere: "48h",
      publishedAt: PUBLISHED_AT,
      capturedAt: CAPTURED_AT,
    });
    const retention = await retentionSnapshotCek(client, {
      videoId: VIDEO_ID,
      publishedAt: PUBLISHED_AT,
      capturedAt: CAPTURED_AT,
    });

    esit(sorgular.length, 2);
    esit(analytics.metrics.views, 12);
    esit(analytics.metrics.impressionsClickThroughRate, 0.05);
    esit(retention.pointCount, 1);
    esit(sorgular[1].metrics, "audienceWatchRatio,relativeRetentionPerformance");
  });

  await test("gecersiz video id ve pencere reddedilir", async () => {
    await patlar(() => analyticsSorgusu({ videoId: "short", pencere: "48h" }), /video ID/i);
    await patlar(() => retentionSorgusu({ videoId: VIDEO_ID, pencere: "3d" }), /analytics penceresi/i);
    esit(retentionMoments([{ audienceWatchRatio: 1 }, { audienceWatchRatio: 0.96 }]).length, 0);
  });

  await test("OAuth access token dogrudan veya refresh token ile alinir", async () => {
    esit(await accessTokenAl({ accessToken: "ya29.direct" }), "ya29.direct");

    const eskiFetch = globalThis.fetch;
    let govde = "";
    globalThis.fetch = async (url, secenekler) => {
      govde = String(secenekler.body || "");
      esit(String(url), "https://oauth2.googleapis.com/token");
      return {
        ok: true,
        async json() { return { access_token: "ya29.refreshed" }; },
      };
    };
    try {
      const token = await accessTokenAl({
        clientId: "client-id",
        clientSecret: "client-secret",
        refreshToken: "refresh-token",
      });
      esit(token, "ya29.refreshed");
      dogru(govde.includes("grant_type=refresh_token"), "refresh grant kullanilmali");
      dogru(govde.includes("client_id=client-id"), "client id gonderilmeli");
      dogru(govde.includes("refresh_token=refresh-token"), "refresh token gonderilmeli");
    } finally {
      globalThis.fetch = eskiFetch;
    }
  });

  await test("Google Analytics client reports.query endpoint'ine gider", async () => {
    const eskiFetch = globalThis.fetch;
    let gorulenUrl = "";
    let auth = "";
    globalThis.fetch = async (url, secenekler) => {
      gorulenUrl = String(url);
      auth = secenekler.headers.Authorization;
      return {
        ok: true,
        async json() { return response(["views"], [[3]]); },
      };
    };
    try {
      const client = googleAnalyticsClient({ accessToken: "ya29.token" });
      const r = await client.query(analyticsSorgusu({
        videoId: VIDEO_ID,
        publishedAt: PUBLISHED_AT,
        capturedAt: CAPTURED_AT,
        pencere: "48h",
      }));
      dogru(gorulenUrl.startsWith("https://youtubeanalytics.googleapis.com/v2/reports?"), "reports endpoint kullanilmali");
      dogru(gorulenUrl.includes("filters=video%3D%3D" + VIDEO_ID), "video filtresi query string'e girmeli");
      esit(auth, "Bearer ya29.token");
      esit(r.rows[0][0], 3);
    } finally {
      globalThis.fetch = eskiFetch;
    }
  });

  await test("YouTube Data API kanal videolarini ve tek video bilgisini normalize eder", async () => {
    const item = {
      id: { videoId: VIDEO_ID },
      snippet: { title: "Video Title", publishedAt: PUBLISHED_AT, channelId: "channel-1" },
    };
    const meta = videoMetadataOlustur(item);
    esit(meta.videoId, VIDEO_ID);
    esit(meta.title, "Video Title");
    esit(meta.publishedAt, PUBLISHED_AT);

    const sorgular = [];
    const client = {
      async search(q) {
        sorgular.push(["search", q]);
        return { items: [item], nextPageToken: "next-1" };
      },
      async videos(q) {
        sorgular.push(["videos", q]);
        return { items: [{ id: VIDEO_ID, snippet: item.snippet }] };
      },
    };

    const liste = await kanalVideolariCek(client, { maxResults: 99 });
    const tek = await videoBilgisiCek(client, VIDEO_ID);
    esit(liste.videos.length, 1);
    esit(liste.nextPageToken, "next-1");
    esit(sorgular[0][1].forMine, "true");
    esit(sorgular[0][1].maxResults, 50);
    esit(tek.videoId, VIDEO_ID);
    esit(sorgular[1][1].id, VIDEO_ID);
  });

  await test("YouTube Data client search endpoint'ine bearer ile gider", async () => {
    const eskiFetch = globalThis.fetch;
    let gorulenUrl = "";
    let auth = "";
    globalThis.fetch = async (url, secenekler) => {
      gorulenUrl = String(url);
      auth = secenekler.headers.Authorization;
      return {
        ok: true,
        async json() { return { items: [] }; },
      };
    };
    try {
      const client = youtubeDataClient({ accessToken: "ya29.token" });
      await client.search({ part: "snippet", forMine: "true" });
      dogru(gorulenUrl.startsWith("https://youtube.googleapis.com/youtube/v3/search?"), "Data API search endpoint kullanilmali");
      esit(auth, "Bearer ya29.token");
    } finally {
      globalThis.fetch = eskiFetch;
    }
  });

  await test("saglik ayarlardaki OAuth bilgisini kontrol eder", async () => {
    chromeKur({ ayarlar: { youtubeAnalytics: { accessToken: "ya29.ready" } } });
    const r = await saglik();
    esit(r.ok, true);
    dogru(r.tani.includes("OAuth token"), "tani OAuth hazirligini soylemeli");

    chromeKur({ ayarlar: { youtubeAnalytics: {} } });
    const eksik = await saglik();
    esit(eksik.ok, false);
    dogru(eksik.tani.includes("OAuth bilgisi eksik"), "eksik credential acik gorunmeli");
  });
}
