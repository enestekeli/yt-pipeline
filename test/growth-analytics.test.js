// Growth Record analytics yazici testleri.

import { test, grup, esit } from "./yardimci.js";
import {
  growthRecordAnalyticsGuncelle,
  growthRecordJobdanAnalyticsGuncelle,
  olgunAnalyticsPencereleri,
  analyticsTaramaZamaniGeldiMi,
} from "../yt-extension/lib/growth-analytics.js";
import fs from "node:fs";

// Pencereler bitisinden 3 gun sonra olgun sayilir (veri gecikmesi). Tarih yardimcisi.
const GUN = 24 * 60 * 60 * 1000;
const sonra = (gun, saat = 0) => new Date(Date.parse("2026-09-01T10:00:00.000Z") + gun * GUN + saat * 60 * 60 * 1000).toISOString();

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
        "views",
        "estimatedMinutesWatched",
        "averageViewDuration",
        "averageViewPercentage",
        "subscribersGained",
        "subscribersLost",
      ], [[80, 400, 300, 40, 5, 1]]);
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

  await test("olgun pencereler yayin tarihinden + veri gecikmesiyle hesaplanir", () => {
    // Eskiden 48h penceresi tam 48. saatte okunuyordu; YouTube verisi gecikmeli geldigi ve
    // snapshot bir daha cekilmedigi icin sayilar kalici olarak eksik kaliyordu.
    esit(olgunAnalyticsPencereleri(record(), sonra(2)), [], "48. saatte henuz olgun degil");
    esit(olgunAnalyticsPencereleri(record(), sonra(4, 23)), []);
    esit(olgunAnalyticsPencereleri(record(), sonra(5)), ["48h"]);
    esit(olgunAnalyticsPencereleri(record(), sonra(10)), ["48h", "7d"]);
    esit(olgunAnalyticsPencereleri(record(), sonra(31)), ["48h", "7d", "28d"]);
  });

  await test("bos analytics pencerelerini doldurur ve mevcut pencereyi ezmez", async () => {
    const client = clientOlustur();
    const r = record();
    r.analytics["48h"] = { onceki: true };

    const sonuc = await growthRecordAnalyticsGuncelle(r, client, {
      capturedAt: sonra(10),
    });

    esit(sonuc.changed, true);
    esit(sonuc.fetchedAnalytics, ["7d"]);
    esit(sonuc.record.analytics["48h"], { onceki: true });
    esit(sonuc.record.analytics["7d"].metrics.views, 80);
    // 7d penceresi + 7 gunde cekilen ilk retention egrisi; 48h pencereye dokunulmadi.
    esit(client.sorgular.length, 2);
    esit(client.sorgular.filter((q) => q.dimensions !== "elapsedVideoTimeRatio").length, 1, "tek metrik sorgusu (yalniz 7d)");
    esit(client.sorgular[0].filters, "video==" + VIDEO_ID);
  });

  await test("force mevcut pencereleri yeniden ceker", async () => {
    const client = clientOlustur();
    const r = record();
    r.analytics["48h"] = { onceki: true };

    const sonuc = await growthRecordAnalyticsGuncelle(r, client, {
      capturedAt: sonra(5),
      force: true,
    });

    esit(sonuc.fetchedAnalytics, ["48h"]);
    esit(sonuc.record.analytics["48h"].metrics.views, 80);
  });

  await test("28 gun dolunca retention curve ve mapped moments yazilir", async () => {
    const client = clientOlustur();
    const sonuc = await growthRecordAnalyticsGuncelle(record(), client, {
      capturedAt: sonra(31),
    });

    esit(sonuc.fetchedAnalytics, ["48h", "7d", "28d"]);
    esit(sonuc.fetchedRetention, true);
    esit(sonuc.record.retention.curve.pointCount, 3);
    esit(sonuc.record.retention.mappedMoments.map((m) => m.type), ["dip", "spike"]);
    esit(client.sorgular.length, 4);
  });

  await test("temel sorgu hata verse de retention cekilir; hatalar kaydedilir, firlatilmaz", async () => {
    // Eski davranis: gecersiz metrikle temel sorgu dusunce butun guncelleme firliyor ve tek
    // basina calisabilecek retention egrisi hic cekilmiyordu.
    const sorgular = [];
    const client = {
      async query(q) {
        sorgular.push(q);
        if (q.dimensions === "elapsedVideoTimeRatio") {
          return response(["elapsedVideoTimeRatio", "audienceWatchRatio"], [[0, 1], [0.5, 0.2]]);
        }
        throw new Error("Unknown identifier given in field parameters.metrics");
      },
    };
    const sonuc = await growthRecordAnalyticsGuncelle(record(), client, { capturedAt: sonra(31) });
    esit(sonuc.fetchedRetention, true, "retention temel sorgudan bagimsiz olmali");
    esit(sonuc.record.retention.curve.pointCount, 2);
    esit(sonuc.fetchedAnalytics, []);
    esit(sonuc.hatalar.map((h) => h.adim).join(","), "analytics:48h,analytics:7d,analytics:28d");
    esit(sonuc.changed, true);
  });

  await test("reach bekliyorsa pencere 12 saat sonra yeniden denenir, hazirsa dokunulmaz", async () => {
    let reachSira = 0;
    const reachClient = {
      async reportsList() {
        return { reports: [{ startTime: "2026-09-01T07:00:00Z", endTime: "2026-09-02T07:00:00Z", createTime: "c", downloadUrl: "d" }] };
      },
      async download() {
        reachSira++;
        if (reachSira === 1) return "date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr";
        return "date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr\n20260901,UCx," + VIDEO_ID + ",1000,3";
      },
    };
    const client = clientOlustur();
    const ilk = await growthRecordAnalyticsGuncelle(record(), client, { capturedAt: sonra(5), reachClient, reachJobId: "j" });
    esit(ilk.record.analytics["48h"].reach.status, "bekliyor");
    esit(ilk.record.analytics["48h"].metrics.impressions, null);

    const erken = await growthRecordAnalyticsGuncelle(ilk.record, client, { capturedAt: sonra(5, 6), reachClient, reachJobId: "j" });
    esit(erken.fetchedAnalytics, [], "12 saat dolmadan tekrar denenmemeli");

    const ikinci = await growthRecordAnalyticsGuncelle(ilk.record, client, { capturedAt: sonra(5, 13), reachClient, reachJobId: "j" });
    esit(ikinci.fetchedAnalytics, ["48h"]);
    esit(ikinci.record.analytics["48h"].metrics.impressions, 1000);
    esit(ikinci.record.analytics["48h"].metrics.impressionsClickThroughRate, 0.03);

    const ucuncu = await growthRecordAnalyticsGuncelle(ikinci.record, client, { capturedAt: sonra(7), reachClient, reachJobId: "j" });
    esit(ucuncu.fetchedAnalytics, [], "reach tamamsa pencere yeniden cekilmemeli");
  });

  await test("retention 7 gun olgunlasinca cekilir, 28 gunde bir kez guncellenir", async () => {
    const client = clientOlustur();
    const yedi = await growthRecordAnalyticsGuncelle(record(), client, { capturedAt: sonra(10) });
    esit(yedi.fetchedRetention, true, "31 gun beklenmemeli");
    esit(yedi.record.retention.curve.window, "7d");
    const sorgu7 = client.sorgular.find((q) => q.dimensions === "elapsedVideoTimeRatio");
    esit(sorgu7.endDate, "2026-09-08", "7 gunluk pencerenin bitisi");

    const tekrar = await growthRecordAnalyticsGuncelle(yedi.record, client, { capturedAt: sonra(20) });
    esit(tekrar.fetchedRetention, false, "7d egrisi varken 28d olgunlasmadan tekrar cekilmemeli");

    const yirmiSekiz = await growthRecordAnalyticsGuncelle(yedi.record, client, { capturedAt: sonra(31) });
    esit(yirmiSekiz.fetchedRetention, true);
    esit(yirmiSekiz.record.retention.curve.window, "28d");

    const son = await growthRecordAnalyticsGuncelle(yirmiSekiz.record, client, { capturedAt: sonra(40) });
    esit(son.fetchedRetention, false, "28d egrisi bir kez cekilir");
  });

  await test("otomatik tarama is basina 6 saatte bir, hata aldikca geri cekilir (en fazla 48 saat)", () => {
    const t0 = Date.parse("2026-09-14T00:00:00Z");
    const saat = (h) => t0 + h * 60 * 60 * 1000;
    const denendi = new Date(t0).toISOString();
    esit(analyticsTaramaZamaniGeldiMi({}, t0), true, "hic denenmemis is hemen denenir");
    esit(analyticsTaramaZamaniGeldiMi({ growth_analytics_denendi: denendi }, saat(5.9)), false);
    esit(analyticsTaramaZamaniGeldiMi({ growth_analytics_denendi: denendi }, saat(6)), true);
    esit(analyticsTaramaZamaniGeldiMi({ growth_analytics_denendi: denendi, growth_analytics_hata_sayisi: 2 }, saat(23.9)), false, "2 hata -> 24 saat");
    esit(analyticsTaramaZamaniGeldiMi({ growth_analytics_denendi: denendi, growth_analytics_hata_sayisi: 2 }, saat(24)), true);
    esit(analyticsTaramaZamaniGeldiMi({ growth_analytics_denendi: denendi, growth_analytics_hata_sayisi: 8 }, saat(47.9)), false);
    esit(analyticsTaramaZamaniGeldiMi({ growth_analytics_denendi: denendi, growth_analytics_hata_sayisi: 8 }, saat(48)), true, "ust sinir 48 saat");

    // Arka plan taramasi bu kapiyi kullanmali; kanal video listesi onbellekten gelmeli; Reporting
    // API izni manifestte olmali.
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const tara = bg.slice(bg.indexOf("async function analyticsTara("), bg.indexOf("async function analyticsTara(") + 900);
    esit(tara.includes(".filter((j) => analyticsTaramaZamaniGeldiMi(j))"), true, "tarama bekleme kapisindan gecmeli");
    esit(tara.includes("growth_analytics_hata_sayisi"), true, "hata sayisi yazilmali");
    esit(bg.includes("youtubeAnalytics.kanalVideolariCek(") && bg.split("youtubeAnalytics.kanalVideolariCek(").length, 2, "search.list tek yerden, onbellek icinden");
    esit(bg.includes("await kanalVideolariOnbellekli(dataClient)"), true);
    const manifest = JSON.parse(fs.readFileSync("yt-extension/manifest.json", "utf8"));
    esit(manifest.host_permissions.includes("https://youtubereporting.googleapis.com/*"), true, "Reporting API izni");
  });

  await test("eksik video bilgisi veya erken pencere sessizce atlanir", async () => {
    const client = clientOlustur();

    const eksikId = await growthRecordAnalyticsGuncelle({
      video: { publishedAt: PUBLISHED_AT },
    }, client, { capturedAt: sonra(31) });
    esit(eksikId.changed, false);
    esit(eksikId.skippedReason, "youtubeVideoId eksik");

    const erken = await growthRecordAnalyticsGuncelle(record(), client, {
      capturedAt: sonra(2),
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
      capturedAt: sonra(5),
      createdAt: "2026-09-12T10:00:00.000Z",
    });

    esit(sonuc.record.jobId, "job_1");
    esit(sonuc.record.analytics["48h"].metrics.views, 80);
    esit(sonuc.record.experiment.status, "planned");
  });
}
