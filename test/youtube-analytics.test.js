// YouTube Analytics adapter V1 testleri.

import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import {
  accessTokenAl,
  analyticsSorgusu,
  analyticsSnapshotCek,
  enYeniRaporlar,
  googleAnalyticsClient,
  kanalVideolariCek,
  metrikSnapshotOlustur,
  reachCsvAyristir,
  reachJobHazirla,
  reachOzeti,
  reachVerisiCek,
  retentionCurveOlustur,
  retentionMoments,
  retentionSnapshotCek,
  retentionSorgusu,
  saglik,
  videoBilgisiCek,
  videoMetadataOlustur,
  youtubeDataClient,
  youtubeReportingClient,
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
    // Analytics API reports.query'de "impressions" reklam gosterimlerinin (adImpressions) eski adi,
    // "impressionsClickThroughRate" diye bir metrik yok; tek gecersiz metrik butun sorguyu dusurur.
    // Thumbnail gosterimi/CTR Reporting API'den (channel_reach_basic_a1) gelir.
    const metrikler = q.metrics.split(",");
    dogru(!metrikler.includes("impressions"), "reklam gosterimi (adImpressions eski adi) istenmemeli");
    dogru(!metrikler.includes("impressionsClickThroughRate"), "var olmayan CTR metrigi istenmemeli");
    dogru(metrikler.includes("views") && metrikler.includes("averageViewPercentage"), "temel metrikler durmali");
    esit("sort" in q, false);
  });

  await test("metric snapshot yuzdeleri ve turetilmis alanlari normalleştirir", () => {
    const r = metrikSnapshotOlustur({
      videoId: VIDEO_ID,
      pencere: "7d",
      capturedAt: CAPTURED_AT,
      response: response([
        "views",
        "estimatedMinutesWatched",
        "averageViewDuration",
        "averageViewPercentage",
        "subscribersGained",
        "subscribersLost",
      ], [[130, 780, 360, 42, 9, 2]]),
      reach: { status: "ok", impressions: 2000, ctr: 0.065, gunSayisi: 7 },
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
    esit(r.reach.status, "ok");
  });

  await test("reach yoksa gosterim/CTR SIFIR degil null; yuzde birimi degerden tahmin edilmez", () => {
    const r = metrikSnapshotOlustur({
      videoId: VIDEO_ID,
      pencere: "48h",
      capturedAt: CAPTURED_AT,
      response: response(["views", "averageViewPercentage"], [[5, 0.8]]),
    });
    esit(r.metrics.impressions, null, "olculmedi ile kimse gormedi ayni sey degil");
    esit(r.metrics.impressionsClickThroughRate, null);
    esit(r.derived.watchTimePer1000Impressions, null);
    // Eski tahmin "1'den kucukse zaten orandir" diyordu: %0,8 -> %80 kaydediliyordu.
    esit(r.metrics.averageViewPercentage, 0.008, "%0,8 izlenme yuzdesi %80 olmamali");
    esit(r.reach, null);

    const bekleyen = metrikSnapshotOlustur({
      videoId: VIDEO_ID, pencere: "48h", capturedAt: CAPTURED_AT,
      response: response(["views"], [[5]]),
      reach: { status: "bekliyor", neden: "rapor yok", gunSayisi: 0 },
    });
    esit(bekleyen.metrics.impressions, null, "bekleyen reach sayi uretmemeli");
    esit(bekleyen.reach.status, "bekliyor");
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
        return response(["views", "averageViewDuration"], [[12, 40]]);
      },
    };

    const analytics = await analyticsSnapshotCek(client, {
      videoId: VIDEO_ID,
      pencere: "48h",
      publishedAt: PUBLISHED_AT,
      capturedAt: CAPTURED_AT,
      reach: { status: "ok", impressions: 100, ctr: 0.05, gunSayisi: 2 },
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

  grup("youtube reporting — thumbnail gosterimi ve CTR");

  const CSV_BASLIK = "date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr";

  await test("reach CSV basliktan okunur, tarih ve yuzde CTR normalize edilir", async () => {
    const satirlar = reachCsvAyristir([
      "channel_id,video_thumbnail_impressions_ctr,date,video_id,video_thumbnail_impressions",
      `UCx,2.5,20260902,${VIDEO_ID},400`,
      `UCx,1.0,2026-09-03,"${VIDEO_ID}",100`,
      "",
    ].join("\n"));
    esit(satirlar.length, 2);
    esit(satirlar[0].date, "2026-09-02");
    esit(satirlar[0].impressions, 400);
    esit(satirlar[0].ctr, 0.025, "ctr yuzde olarak gelir (resmi tanim)");
    esit(satirlar[1].videoId, VIDEO_ID, "tirnakli alan cozulmeli");
    await patlar(() => reachCsvAyristir("date,video_id\n20260902,x"), /beklenen sütun/);
  });

  await test("ayni gunun sonraki surumu (backfill) eskisinin yerine gecer", () => {
    const r = enYeniRaporlar([
      { startTime: "2026-09-02T07:00:00Z", endTime: "2026-09-03T07:00:00Z", createTime: "2026-09-04T01:00:00Z", downloadUrl: "u1" },
      { startTime: "2026-09-02T07:00:00Z", endTime: "2026-09-03T07:00:00Z", createTime: "2026-09-09T01:00:00Z", downloadUrl: "u2" },
      { startTime: "2026-09-01T07:00:00Z", endTime: "2026-09-02T07:00:00Z", createTime: "2026-09-03T01:00:00Z", downloadUrl: "u0" },
    ]);
    esit(r.map((x) => x.downloadUrl).join(","), "u0,u2");
  });

  await test("reach ozeti pencereyle sinirli ve CTR gosterim agirlikli", () => {
    const satirlar = [
      { date: "2026-09-01", videoId: VIDEO_ID, impressions: 900, ctr: 0.01 },
      { date: "2026-09-02", videoId: VIDEO_ID, impressions: 100, ctr: 0.1 },
      { date: "2026-09-02", videoId: "zZzZzZzZzZz", impressions: 5000, ctr: 0.5 },
      { date: "2026-09-10", videoId: VIDEO_ID, impressions: 7777, ctr: 0.9 },
    ];
    const o = reachOzeti(satirlar, { videoId: VIDEO_ID, publishedAt: PUBLISHED_AT, pencere: "48h", capturedAt: CAPTURED_AT });
    esit(o.status, "ok");
    esit(o.impressions, 1000, "pencere disi gun ve baska video sayilmamali");
    esit(Number(o.ctr.toFixed(4)), 0.019, "(900*0.01 + 100*0.1)/1000 — gunluk ortalama 0.055 DEGIL");
    esit(o.gunSayisi, 2);
    esit(reachOzeti([], { videoId: VIDEO_ID, publishedAt: PUBLISHED_AT, pencere: "48h", capturedAt: CAPTURED_AT }).status, "bekliyor");
  });

  await test("reach verisi raporlari sayfalayip indirir; is yoksa bekliyor doner", async () => {
    const indirilen = [];
    const client = {
      async reportsList(jobId, q) {
        esit(jobId, "job-1");
        if (!q.pageToken) return { reports: [{ startTime: "2026-09-01T07:00:00Z", endTime: "2026-09-02T07:00:00Z", createTime: "a", downloadUrl: "d1" }], nextPageToken: "p2" };
        return { reports: [{ startTime: "2026-09-02T07:00:00Z", endTime: "2026-09-03T07:00:00Z", createTime: "a", downloadUrl: "d2" }] };
      },
      async download(url) {
        indirilen.push(url);
        const gun = url === "d1" ? "20260901" : "20260902";
        return CSV_BASLIK + "\n" + `${gun},UCx,${VIDEO_ID},500,2`;
      },
    };
    const o = await reachVerisiCek(client, { jobId: "job-1", videoId: VIDEO_ID, publishedAt: PUBLISHED_AT, pencere: "48h", capturedAt: CAPTURED_AT });
    esit(indirilen.join(","), "d1,d2");
    esit(o.impressions, 1000);
    esit(o.ctr, 0.02);
    const yok = await reachVerisiCek(client, { jobId: null, videoId: VIDEO_ID, publishedAt: PUBLISHED_AT, pencere: "48h", capturedAt: CAPTURED_AT });
    esit(yok.status, "bekliyor");
  });

  await test("reach isi varsa yeniden olusturulmaz, yoksa bir kez olusturulur", async () => {
    const olusturulan = [];
    const varOlan = await reachJobHazirla({
      async jobsList() { return { jobs: [{ id: "j-eski", reportTypeId: "channel_reach_basic_a1" }, { id: "j-baska", reportTypeId: "channel_basic_a2" }] }; },
      async jobCreate(b) { olusturulan.push(b); return { id: "j-yeni" }; },
    });
    esit(varOlan.jobId, "j-eski");
    esit(olusturulan.length, 0);
    const yeni = await reachJobHazirla({
      async jobsList() { return {}; },
      async jobCreate(b) { olusturulan.push(b); return { id: "j-yeni", createTime: "2026-09-14T00:00:00Z" }; },
    });
    esit(yeni.jobId, "j-yeni");
    esit(yeni.yeniOlusturuldu, true);
    esit(olusturulan[0].reportTypeId, "channel_reach_basic_a1");
  });

  await test("reporting client token'i yalniz Reporting API adresine gonderir", async () => {
    const cagrilar = [];
    const eskiFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      cagrilar.push({ url, auth: init && init.headers && init.headers.Authorization });
      return { ok: true, status: 200, json: async () => ({ jobs: [] }), text: async () => CSV_BASLIK };
    };
    const c = youtubeReportingClient({ accessToken: "tok" });
    await c.jobsList();
    await c.download("https://youtubereporting.googleapis.com/v1/media/CHANNEL/x?alt=media");
    await patlar(() => c.download("https://evil.example.com/steal"), /beklenmedik/);
    esit(cagrilar.length, 2, "yabanci adrese istek gitmemeli");
    dogru(cagrilar.every((x) => x.url.startsWith("https://youtubereporting.googleapis.com/v1/")), "tum istekler Reporting API'ye");
    esit(cagrilar[0].auth, "Bearer tok");
    globalThis.fetch = eskiFetch;
  });

  grup("youtube analytics");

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
