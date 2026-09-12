// Growth Record analytics guncelleyici.
//
// Bu katman YouTube client'in nasil kuruldugunu bilmez; sadece adapterin client.query
// sozlesmesini kullanir. Boylece OAuth/canli entegrasyon geldiginde Growth Record bicimi
// degismeden kalir.

import {
  OLCUM_PENCERELERI,
  analyticsSnapshotCek,
  retentionSnapshotCek,
} from "../adapters/youtube-analytics.js";
import { growthRecordOlustur } from "./growth-record.js";

const PENCERE_MS = Object.freeze({
  "48h": 2 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "28d": 28 * 24 * 60 * 60 * 1000,
});

function duzNesne(d) {
  return d != null && typeof d === "object" && !Array.isArray(d);
}

function kopyala(d) {
  if (d === undefined) return undefined;
  if (typeof structuredClone === "function") return structuredClone(d);
  return JSON.parse(JSON.stringify(d));
}

function tarih(d) {
  if (d instanceof Date && Number.isFinite(d.getTime())) return d;
  const ms = Date.parse(String(d || ""));
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function videoId(record) {
  const id = record && record.video && record.video.youtubeVideoId;
  return /^[a-zA-Z0-9_-]{11}$/.test(String(id || "")) ? String(id) : null;
}

export function olgunAnalyticsPencereleri(record, capturedAt = new Date()) {
  const r = duzNesne(record) ? record : {};
  const published = tarih(r.video && r.video.publishedAt);
  const captured = tarih(capturedAt) || new Date();
  if (!videoId(r) || !published) return [];
  const yasMs = captured.getTime() - published.getTime();
  if (yasMs < 0) return [];
  return OLCUM_PENCERELERI.filter((p) => yasMs >= PENCERE_MS[p]);
}

export async function growthRecordAnalyticsGuncelle(record, client, secenekler = {}) {
  if (!client || typeof client.query !== "function") throw new Error("youtube analytics client.query gerekli");
  const capturedAt = tarih(secenekler.capturedAt) || new Date();
  const force = !!secenekler.force;
  const retention = secenekler.retention !== false;
  const r = kopyala(duzNesne(record) ? record : {});
  r.analytics = duzNesne(r.analytics) ? r.analytics : { "48h": null, "7d": null, "28d": null };
  r.retention = duzNesne(r.retention) ? r.retention : { curve: null, mappedMoments: [] };
  if (!Array.isArray(r.retention.mappedMoments)) r.retention.mappedMoments = [];

  const id = videoId(r);
  const publishedAt = r.video && r.video.publishedAt;
  const olgunlar = olgunAnalyticsPencereleri(r, capturedAt);
  const sonuc = {
    record: r,
    changed: false,
    fetchedAnalytics: [],
    fetchedRetention: false,
    skippedReason: null,
  };

  if (!id) {
    sonuc.skippedReason = "youtubeVideoId eksik";
    return sonuc;
  }
  if (!tarih(publishedAt)) {
    sonuc.skippedReason = "publishedAt eksik";
    return sonuc;
  }

  for (const pencere of olgunlar) {
    if (r.analytics[pencere] && !force) continue;
    r.analytics[pencere] = await analyticsSnapshotCek(client, {
      videoId: id,
      publishedAt,
      pencere,
      capturedAt,
    });
    sonuc.changed = true;
    sonuc.fetchedAnalytics.push(pencere);
  }

  if (retention && olgunlar.includes("28d") && (force || !r.retention.curve)) {
    const curve = await retentionSnapshotCek(client, {
      videoId: id,
      publishedAt,
      pencere: "28d",
      capturedAt,
    });
    r.retention.curve = curve;
    r.retention.mappedMoments = Array.isArray(curve.moments) ? curve.moments : [];
    sonuc.changed = true;
    sonuc.fetchedRetention = true;
  }

  if (!sonuc.changed && !olgunlar.length) sonuc.skippedReason = "olgun analytics penceresi yok";
  return sonuc;
}

export async function growthRecordJobdanAnalyticsGuncelle(job, client, secenekler = {}) {
  const taban = duzNesne(secenekler.record) ? secenekler.record : growthRecordOlustur(job, secenekler.createdAt || new Date());
  return growthRecordAnalyticsGuncelle(taban, client, secenekler);
}
