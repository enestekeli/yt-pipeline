// Growth Record V1.
//
// Render sonrasi ogrenme katmaninin ilk kalici sozlesmesi. Bu modul saf tutulur:
// chrome.storage, helper, YouTube API ya da dashboard bilmez. Tek isi tamamlanmis bir
// job'dan gelecekte analytics/retention/learning ile doldurulacak ilk kaydi uretmektir.

function duzNesne(d) {
  return d != null && typeof d === "object" && !Array.isArray(d);
}

function metin(d) {
  return String(d == null ? "" : d).trim();
}

function tarih(d) {
  const t = metin(d);
  if (!t) return null;
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function videoIdDogrula(d) {
  const id = metin(d);
  return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
}

function konuMetni(job) {
  const secilen = job && job.secilen_konu;
  if (typeof secilen === "string") return metin(secilen) || null;
  if (duzNesne(secilen)) return metin(secilen.baslik || secilen.title || secilen.konu) || null;
  return metin(job && job.konu) || null;
}

function kelimeSay(metinDegeri) {
  const parcalar = metin(metinDegeri).match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)?/g);
  return parcalar ? parcalar.length : 0;
}

function aktifIndeksler(job) {
  const promptlar = Array.isArray(job && job.gorsel_promptlar) ? job.gorsel_promptlar : [];
  const haric = new Set((Array.isArray(job && job.gorsel_haric) ? job.gorsel_haric : []).map(Number));
  return promptlar.map((_, i) => i).filter((i) => !haric.has(i));
}

function packages(job) {
  return (Array.isArray(job && job.baslik_paketleri) ? job.baslik_paketleri : [])
    .map((p, i) => ({
      variant: String.fromCharCode(65 + i),
      title: metin(p && p.baslik) || null,
      titleEn: metin(p && p.baslikEn) || null,
      thumbnailText: metin(p && p.kapakYazisi) || null,
      thumbnailTextEn: metin(p && p.kapakYazisiEn) || null,
      thumbnailTextAlt: metin(p && p.kapakYazisi2) || null,
      thumbnailTextAltEn: metin(p && p.kapakYazisi2En) || null,
    }));
}

function srtZamanSn(z) {
  const m = String(z || "").match(/(\d{2}):(\d{2}):(\d{2}),(\d{3})/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

function srtCueMetinleri(srt) {
  return metin(srt).split(/\n\s*\n/).map((blok) => {
    const satirlar = blok.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const zamanSatiri = satirlar.find((s) => s.includes("-->"));
    if (!zamanSatiri) return null;
    const [bas, son] = zamanSatiri.split("-->").map((x) => x.trim());
    const zamanIndex = satirlar.indexOf(zamanSatiri);
    return {
      start: srtZamanSn(bas),
      end: srtZamanSn(son),
      text: satirlar.slice(zamanIndex + 1).join(" "),
    };
  }).filter(Boolean);
}

function ctaTimestamps(job) {
  const cueListesi = srtCueMetinleri(job && job.altyazi_srt);
  // Ölçüldü 2026-10-15 (Havva işi): "like" tek başına "like a vessel on a wheel" gibi benzetmeleri
  // yakalıyordu, 19 kayıttan 15'i CTA değildi. Yalnız gerçek çağrı kalıpları (EN/ES/DE).
  const pattern = /\b(subscribe|subscribed|suscr[ií]b\w*|abonnier\w*|(?:leave|drop|write|post) (?:a |your )?comment|in the comments?|comments? (?:below|section)|tell (?:me|us) (?:in|below|what)|let (?:me|us) know|share (?:it|this|the video)|comparte|compártelo|en los comentarios|comenta|kommentar\w*|teil\w* (?:es|das|dieses)|hit (?:the )?(?:bell|like)|like button|thumbs up|give (?:it|this) a (?:like|thumbs)|type \S+ (?:in|below))\b/i;
  return cueListesi
    .filter((cue) => Number.isFinite(cue.start) && pattern.test(cue.text))
    .slice(0, 20)
    .map((cue) => ({ start: cue.start, end: cue.end, text: cue.text.slice(0, 160) }));
}

function sceneCount(job) {
  const plan = job && job.scene_plan && job.scene_plan.plan && job.scene_plan.plan.plan;
  if (Array.isArray(plan)) return plan.length;
  return aktifIndeksler(job).length;
}

function narrativeSummary(job) {
  const n = duzNesne(job && job.narrative) ? job.narrative : null;
  if (!n) return null;
  return {
    promise: metin(n.promise) || null,
    angle: metin(n.angle) || null,
    centralMechanism: metin(n.centralMechanism) || null,
    beatCount: Array.isArray(n.beats) ? n.beats.length : 0,
  };
}

function researchSummary(job) {
  const r = duzNesne(job && job.research) ? job.research : null;
  if (!r) return null;
  return {
    summary: metin(r.summary) || null,
    keyFindingCount: Array.isArray(r.keyFindings) ? r.keyFindings.length : 0,
    claimCount: Array.isArray(r.claims) ? r.claims.length : 0,
    sourceCount: Array.isArray(r.sources) ? r.sources.length : 0,
  };
}

export function growthRecordOlustur(job, simdi = new Date()) {
  const j = duzNesne(job) ? job : {};
  const snapshot = duzNesne(j.channelSnapshot) ? j.channelSnapshot : {};
  const workflow = duzNesne(snapshot.workflow) ? snapshot.workflow : null;
  const paketler = packages(j);
  const analytics = duzNesne(j.growth_analytics) ? j.growth_analytics : {};
  const retentionCurve = duzNesne(j.growth_retention_curve) ? j.growth_retention_curve : null;
  const retentionMoments = Array.isArray(j.growth_retention_moments)
    ? j.growth_retention_moments
    : (retentionCurve && Array.isArray(retentionCurve.moments) ? retentionCurve.moments : []);
  return {
    schemaVersion: 1,
    jobId: metin(j.id) || null,
    channelId: metin(j.channelId) || null,
    createdAt: simdi instanceof Date ? simdi.toISOString() : new Date(simdi).toISOString(),
    pipeline: {
      workflowId: workflow ? metin(workflow.id) || null : null,
      finalState: metin(j.durum) || null,
      renderEngine: metin(j.render_motoru) || null,
      timingSource: metin(j.timing_kaynak) || null,
      timingRevision: j.timing_rev == null ? null : j.timing_rev,
      mp4ArtifactRev: j.artifacts && j.artifacts.mp4 ? j.artifacts.mp4.rev || null : null,
    },
    video: {
      youtubeVideoId: videoIdDogrula(j.youtube_video_id || j.youtubeVideoId),
      finalVideo: metin(j.final_video) || null,
      publishedAt: tarih(j.published_at || j.publishedAt),
      completedAt: tarih(j.guncellendi) || tarih(j.olusturuldu),
    },
    creative: {
      topic: konuMetni(j),
      title: metin(j.baslik) || (paketler[0] && paketler[0].title) || null,
      packages: paketler,
      selectedInitialVariant: paketler.length ? "A" : null,
      scriptWordCount: kelimeSay(j.senaryo),
      sceneCount: sceneCount(j),
      activeSceneIndexes: aktifIndeksler(j),
      hookType: null,
      thumbnailMode: null,
      ctaTimestamps: ctaTimestamps(j),
      mainRevealTimestamp: null,
      research: researchSummary(j),
      narrative: narrativeSummary(j),
    },
    analytics: {
      "48h": duzNesne(analytics["48h"]) ? analytics["48h"] : null,
      "7d": duzNesne(analytics["7d"]) ? analytics["7d"] : null,
      "28d": duzNesne(analytics["28d"]) ? analytics["28d"] : null,
    },
    retention: {
      curve: retentionCurve,
      mappedMoments: retentionMoments,
    },
    experiment: {
      experimentId: null,
      youtubeTestId: null,
      status: paketler.length > 1 ? "planned" : null,
      winner: null,
      metricBasis: null,
      startedAt: null,
      endedAt: null,
    },
    learning: null,
  };
}
