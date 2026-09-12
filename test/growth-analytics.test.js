// Growth Record analytics yazici testleri.

import { test, grup, esit } from "./yardimci.js";
import {
  growthRecordAnalyticsGuncelle,
  growthRecordJobdanAnalyticsGuncelle,
  olgunAnalyticsPencereleri,
} from "../yt-extension/lib/growth-analytics.js";

const VIDEO_ID = "aB3dE5gH7iJ";
const PUBLISHED_AT = "2026-09-01T10:00:00.000Z";

function response(headers, rows) {
  return {
    columnHeaders: headers.map((name) => ({ name })),
    rows,
  };
}

function clientOlustur() {
  const sorgular = [];
  return {
    sorgular,
    async query(q) {
      sorgular.push(q);
      if (q.dimensions === "elapsedVideoTimeRatio") {
        return response(["elapsedVideoTimeRatio", "audienceWatchRatio"], [
          [0, 1],
          [0.1, 0.87],
          [0.2, 1.01],
        ]);
      }
      return response([
        "impressions",
        "impressionsClickThroughRate",
        "views",
        "estimatedMinutesWatched",
        "averageViewDuration",
        "averageViewPercentage",
        "subscribersGained",
        "subscribersLost",
      ], [[1000, 4.5, 80, 400, 300, 40, 5, 1]]);
    },
  };
}

function record() {
  return {
    schemaVersion: 1,
    video: { youtubeVideoId: VIDEO_ID, publishedAt: PUBLISHED_AT },
    analytics: { "48h": null, "7d": null, "28d": null },
    retention: { curve: null, mappedMoments: [] },
  };
}

export default async function growthAnalyticsTestleri() {
  grup("growth analytics");

  await test("olgun pencereler yayin tarihinden hesaplanir", () => {
    esit(olgunAnalyticsPencereleri(record(), "2026-09-02T09:00:00.000Z"), []);
    esit(olgunAnalyticsPencereleri(record(), "2026-09-03T10:00:00.000Z"), ["48h"]);
    esit(olgunAnalyticsPencereleri(record(), "2026-09-08T10:00:00.000Z"), ["48h", "7d"]);
    esit(olgunAnalyticsPencereleri(record(), "2026-09-29T10:00:00.000Z"), ["48h", "7d", "28d"]);
  });

  await test("bos analytics pencerelerini doldurur ve mevcut pencereyi ezmez", async () => {
    const client = clientOlustur();
    const r = record();
    r.analytics["48h"] = { onceki: true };

    const sonuc = await growthRecordAnalyticsGuncelle(r, client, {
      capturedAt: "2026-09-08T10:00:00.000Z",
    });

    esit(sonuc.changed, true);
    esit(sonuc.fetchedAnalytics, ["7d"]);
    esit(sonuc.record.analytics["48h"], { onceki: true });
    esit(sonuc.record.analytics["7d"].metrics.views, 80);
    esit(client.sorgular.length, 1);
    esit(client.sorgular[0].filters, "video==" + VIDEO_ID);
  });

  await test("force mevcut pencereleri yeniden ceker", async () => {
    const client = clientOlustur();
    const r = record();
    r.analytics["48h"] = { onceki: true };

    const sonuc = await growthRecordAnalyticsGuncelle(r, client, {
      capturedAt: "2026-09-03T10:00:00.000Z",
      force: true,
    });

    esit(sonuc.fetchedAnalytics, ["48h"]);
    esit(sonuc.record.analytics["48h"].metrics.views, 80);
  });

  await test("28 gun dolunca retention curve ve mapped moments yazilir", async () => {
    const client = clientOlustur();
    const sonuc = await growthRecordAnalyticsGuncelle(record(), client, {
      capturedAt: "2026-09-29T10:00:00.000Z",
    });

    esit(sonuc.fetchedAnalytics, ["48h", "7d", "28d"]);
    esit(sonuc.fetchedRetention, true);
    esit(sonuc.record.retention.curve.pointCount, 3);
    esit(sonuc.record.retention.mappedMoments.map((m) => m.type), ["dip", "spike"]);
    esit(client.sorgular.length, 4);
  });

  await test("eksik video bilgisi veya erken pencere sessizce atlanir", async () => {
    const client = clientOlustur();

    const eksikId = await growthRecordAnalyticsGuncelle({
      video: { publishedAt: PUBLISHED_AT },
    }, client, { capturedAt: "2026-09-29T10:00:00.000Z" });
    esit(eksikId.changed, false);
    esit(eksikId.skippedReason, "youtubeVideoId eksik");

    const erken = await growthRecordAnalyticsGuncelle(record(), client, {
      capturedAt: "2026-09-02T09:00:00.000Z",
    });
    esit(erken.changed, false);
    esit(erken.skippedReason, "olgun analytics penceresi yok");
    esit(client.sorgular.length, 0);
  });

  await test("job'dan record uretip analytics doldurabilir", async () => {
    const client = clientOlustur();
    const sonuc = await growthRecordJobdanAnalyticsGuncelle({
      id: "job_1",
      durum: "TAMAM",
      final_video: "video.mp4",
      youtube_video_id: VIDEO_ID,
      published_at: PUBLISHED_AT,
      baslik_paketleri: [{ baslik: "A" }, { baslik: "B" }],
    }, client, {
      capturedAt: "2026-09-03T10:00:00.000Z",
      createdAt: "2026-09-12T10:00:00.000Z",
    });

    esit(sonuc.record.jobId, "job_1");
    esit(sonuc.record.analytics["48h"].metrics.views, 80);
    esit(sonuc.record.experiment.status, "planned");
  });
}
