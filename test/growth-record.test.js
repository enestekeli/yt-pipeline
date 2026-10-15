// Growth Record V1 testleri.

import { test, grup, esit, dogru } from "./yardimci.js";
import { growthRecordOlustur } from "../yt-extension/lib/growth-record.js";

export default async function growthRecordTestleri() {
  grup("growth record");

  await test("tamamlanmis job'dan analytics icin bos record uretilir", () => {
    const job = {
      id: "job_1",
      channelId: "dr-ernest-clyde",
      channelSnapshot: { workflow: { id: "dr-ernest-content-intelligence", adimlar: ["topic", "script", "render"] } },
      durum: "TAMAM",
      render_motoru: "ffmpeg",
      timing_kaynak: "semantic_scene_plan",
      timing_rev: 4,
      guncellendi: "2026-09-12T10:00:00.000Z",
      konu: "Night leg swelling after 60",
      baslik: "Your Legs Are Warning You At Night",
      final_video: "ffmpeg. Cikti: C:/Users/Windows/Downloads/yt-pipeline/yt_abc.mp4",
      youtube_video_id: "aB3dE5gH7iJ",
      published_at: "2026-09-12T13:30:00.000Z",
      senaryo: "Hello older viewer. This is the opening mechanism reveal.",
      baslik_paketleri: [
        { baslik: "Title A", baslikEn: "Title A", kapakYazisi: "LEG WARNING", kapakYazisi2: "AFTER 60" },
        { baslik: "Title B", baslikEn: "Title B", kapakYazisi: "NIGHT CLUE", kapakYazisi2: "CHECK THIS" },
        { baslik: "Title C", baslikEn: "Title C", kapakYazisi: "NOT AGE", kapakYazisi2: "REAL REASON" },
      ],
      gorsel_promptlar: ["scene 1", "scene 2", "scene 3"],
      gorsel_haric: [1],
      artifacts: { mp4: { rev: 2 } },
      research: { summary: "Research summary", keyFindings: ["a"], claims: ["b"], sources: [{ id: "s1" }] },
      narrative: { promise: "Promise", angle: "Angle", centralMechanism: "Mechanism", beats: [{ beat: "one" }] },
    };

    const r = growthRecordOlustur(job, new Date("2026-09-12T11:00:00.000Z"));

    esit(r.schemaVersion, 1);
    esit(r.jobId, "job_1");
    esit(r.channelId, "dr-ernest-clyde");
    esit(r.pipeline.workflowId, "dr-ernest-content-intelligence");
    esit(r.pipeline.finalState, "TAMAM");
    esit(r.pipeline.renderEngine, "ffmpeg");
    esit(r.pipeline.timingSource, "semantic_scene_plan");
    esit(r.pipeline.mp4ArtifactRev, 2);
    esit(r.video.youtubeVideoId, "aB3dE5gH7iJ");
    esit(r.video.publishedAt, "2026-09-12T13:30:00.000Z");
    esit(r.video.finalVideo.includes("yt_abc.mp4"), true);
    esit(r.creative.topic, "Night leg swelling after 60");
    esit(r.creative.title, "Your Legs Are Warning You At Night");
    esit(r.creative.packages.length, 3);
    esit(r.creative.packages[1].variant, "B");
    esit(r.creative.selectedInitialVariant, "A");
    esit(r.creative.sceneCount, 2);
    esit(r.creative.activeSceneIndexes.join(","), "0,2");
    dogru(r.creative.scriptWordCount > 0, "senaryo kelime sayisi yazilmali");
    esit(r.creative.research.sourceCount, 1);
    esit(r.creative.narrative.beatCount, 1);
    esit(r.analytics["48h"], null);
    esit(r.analytics["7d"], null);
    esit(r.analytics["28d"], null);
    esit(r.retention.curve, null);
    esit(r.retention.mappedMoments.length, 0);
    esit(r.experiment.status, "planned");
    esit(r.learning, null);
  });

  await test("secilen konu nesnesi ve SRT CTA timestamp'i okunur", () => {
    const job = {
      id: "job_2",
      durum: "TAMAM",
      secilen_konu: { baslik: "Selected topic" },
      final_video: "ffmpeg. Cikti: video.mp4",
      altyazi_srt: [
        "1",
        "00:00:01,000 --> 00:00:03,000",
        "First we reveal the simple mechanism.",
        "",
        "2",
        "00:00:10,500 --> 00:00:13,000",
        "Before we continue, type 3 in the comments.",
        "",
        "3",
        "00:00:20,000 --> 00:00:23,000",
        "The man is shaped, like a vessel on a wheel.",
        "",
        "4",
        "00:00:30,000 --> 00:00:33,000",
        "If you like this kind of study, share it with a friend.",
      ].join("\n"),
    };

    const r = growthRecordOlustur(job, "2026-09-12T12:00:00.000Z");

    esit(r.creative.topic, "Selected topic");
    esit(r.creative.ctaTimestamps.length, 2, "benzetme 'like a vessel' CTA sayılmamalı; 'share it' sayılmalı");
    esit(r.creative.ctaTimestamps[0].start, 10.5);
    esit(r.creative.ctaTimestamps[1].start, 30);
    dogru(r.creative.ctaTimestamps[0].text.includes("type 3"), "CTA metni saklanmali");
    esit(r.experiment.status, null);
  });

  await test("job uzerindeki analytics snapshotlari record'a korunarak aktarilir", () => {
    const job = {
      id: "job_3",
      durum: "TAMAM",
      final_video: "video.mp4",
      youtube_video_id: "aB3dE5gH7iJ",
      published_at: "2026-08-01T10:00:00.000Z",
      growth_analytics: {
        "48h": { views: 120, impressions: 1000 },
        "7d": { views: 360 },
      },
      growth_retention_curve: { points: [{ elapsedVideoTimeRatio: 0.5, audienceWatchRatio: 0.42 }], moments: [{ type: "dip", at: 0.5 }] },
    };

    const r = growthRecordOlustur(job, "2026-09-12T12:00:00.000Z");

    esit(r.analytics["48h"].views, 120);
    esit(r.analytics["7d"].views, 360);
    esit(r.analytics["28d"], null);
    esit(r.retention.curve.points.length, 1);
    esit(r.retention.mappedMoments[0].type, "dip");
  });
}
