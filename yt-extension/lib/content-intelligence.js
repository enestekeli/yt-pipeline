// Content Intelligence sözleşmeleri: Evidence Pack, ResearchArtifact ve NarrativeArtifact.
//
// Core yalnız generic provenance ve claim/evidence/source ilişkisini bilir. Kanalın "hangi
// claim sert kanıt ister" politikası channelSnapshot/ayarlar içindeki evidencePolicy verisidir.

function duzNesne(d) { return d != null && typeof d === "object" && !Array.isArray(d); }
function metin(d) { return String(d == null ? "" : d).trim(); }
function metinListesi(d) { return Array.isArray(d) ? d.map((x) => metin(x)).filter(Boolean) : []; }
function uniq(a) { return [...new Set((a || []).filter(Boolean))]; }
function kisalt(s, n = 1200) { const t = metin(s); return t.length > n ? t.slice(0, n).trimEnd() + "…" : t; }

const SOURCE_ID = /^[a-zA-Z][a-zA-Z0-9_.:-]{0,80}$/;
const STATUS = ["supported", "partially_supported", "unsupported", "uncertain"];
const VERIFIED_PROVENANCE = ["channel_reference", "fetched_url"];
const EVIDENCE_ROLES = ["policy", "reference", "evidence", "context"];
const EVIDENCE_LEVELS = ["A", "B", "C", "D", "unrated"];

function guvenliId(prefix, i) { return `${prefix}_${i + 1}`; }

// Model metni hata mesajına «…» içinde girer. İşaretin sebebi: orkestratör hatayı mesaj metnindeki
// kelimelerle sınıflıyor; modelin "Bu oturumda web araması yapamıyorum" cevabı "oturum" kelimesi
// yüzünden "giriş düştü, bekle" sayıldı ve iş sessizce oturum beklemeye düştü.
const modelAlintisi = (t) => "«" + String(t || "").replace(/\s+/g, " ").replace(/[«»]/g, "").slice(0, 200) + "»";

export function jsonAyikla(metinDegeri, ad) {
  const ham = metin(metinDegeri);
  if (!ham) throw new Error(`${ad}: boş cevap`);
  const fenced = ham.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let raw = fenced ? fenced[1].trim() : ham;
  const marker = raw.match(/###\s*JSON\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  if (marker) raw = marker[1].trim();
  const ilk = raw.indexOf("{");
  const son = raw.lastIndexOf("}");
  if (ilk < 0) throw new Error(`${ad}: model JSON yerine düz metin döndürdü — ${modelAlintisi(ham)}`);
  if (son > ilk) raw = raw.slice(ilk, son + 1);
  try { return JSON.parse(raw); }
  catch (e) { throw new Error(`${ad}: JSON ayrıştırılamadı — ${modelAlintisi(String(e && e.message || e))}`); }
}

function kaynakDogrula(x, i = 0) {
  if (!duzNesne(x)) throw new Error("evidence source malformed");
  const id = metin(x.id) || guvenliId("source", i);
  if (!SOURCE_ID.test(id)) throw new Error(`malformed source id: ${id}`);
  const provenance = metin(x.provenance || x.sourceType) || "model_suggested";
  const url = metin(x.url);
  if (url) {
    let u;
    try { u = new URL(url); } catch { throw new Error(`malformed source url: ${url.slice(0, 80)}`); }
    if (!["http:", "https:"].includes(u.protocol)) throw new Error(`malformed source url protocol: ${url.slice(0, 80)}`);
  }
  const fetched = !!x.fetched || !!x.retrievedAt || provenance === "channel_reference";
  const verified = x.verified === true;
  if (verified && (!fetched || !VERIFIED_PROVENANCE.includes(provenance))) {
    throw new Error(`source verified ama gerçek provenance yok: ${id}`);
  }
  const role = metin(x.evidenceRole || x.role || x.rol) || "policy";
  const level = metin(x.evidenceLevel || x.level || x.seviye) || "unrated";
  if (!EVIDENCE_ROLES.includes(role)) throw new Error(`unsupported evidence role: ${role}`);
  if (!EVIDENCE_LEVELS.includes(level)) throw new Error(`unsupported evidence level: ${level}`);
  return {
    id,
    title: metin(x.title || x.baslik || x.name || x.ad) || id,
    url,
    publisher: metin(x.publisher || x.yayinci),
    publishedAt: metin(x.publishedAt || x.tarih),
    retrievedAt: metin(x.retrievedAt) || (fetched ? new Date().toISOString() : ""),
    sourceType: metin(x.sourceType || x.type || x.tur) || "reference_file",
    evidenceRole: role,
    evidenceLevel: level,
    locator: metin(x.locator || x.doi || x.pmid || x.guidelineLocator),
    population: metin(x.population || x.populasyon),
    studyType: metin(x.studyType || x.calismaTuru),
    independentGroup: metin(x.independentGroup || x.publisher || x.yayinci || id),
    provenance,
    verified: verified || provenance === "channel_reference",
    fetched,
    excerpt: kisalt(x.excerpt || x.icerik || x.text || x.metin, 1800),
    metadata: duzNesne(x.metadata) ? x.metadata : {},
  };
}

function evidenceDogrula(x, i, sourceIds) {
  if (!duzNesne(x)) throw new Error("evidence malformed");
  const id = metin(x.id) || guvenliId("evidence", i);
  if (!SOURCE_ID.test(id)) throw new Error(`malformed evidence id: ${id}`);
  const sourceId = metin(x.sourceId);
  if (!sourceIds.has(sourceId)) throw new Error(`evidence sourceId mevcut değil: ${sourceId || "(boş)"}`);
  const statement = metin(x.statement || x.text || x.metin || x.excerpt);
  if (!statement) throw new Error(`evidence statement boş: ${id}`);
  return {
    id,
    sourceId,
    statement: kisalt(statement, 1000),
    location: metin(x.location || x.konum),
    metadata: duzNesne(x.metadata) ? x.metadata : {},
  };
}

export function evidencePackDogrula(pack = {}) {
  const sources = (Array.isArray(pack.sources) ? pack.sources : []).map(kaynakDogrula);
  const sourceIds = new Set(sources.map((s) => s.id));
  if (sourceIds.size !== sources.length) throw new Error("duplicate source id");
  const evidence = (Array.isArray(pack.evidence) ? pack.evidence : []).map((e, i) => evidenceDogrula(e, i, sourceIds));
  const evidenceIds = new Set(evidence.map((e) => e.id));
  if (evidenceIds.size !== evidence.length) throw new Error("duplicate evidence id");
  return { sources, evidence, generatedAt: metin(pack.generatedAt) || new Date().toISOString(), metadata: duzNesne(pack.metadata) ? pack.metadata : {} };
}

export function evidencePackOlustur(ctx = {}) {
  const kaynaklar = Array.isArray(ctx.evidenceSources) ? ctx.evidenceSources
    : Array.isArray(ctx.channelSnapshot?.evidenceSources) ? ctx.channelSnapshot.evidenceSources
    : Array.isArray(ctx.ayarlar?.evidenceSources) ? ctx.ayarlar.evidenceSources
    : [];
  const sources = kaynaklar.map((s, i) => ({
    id: metin(s.id) || guvenliId("source", i),
    title: metin(s.title || s.dosya || s.path) || guvenliId("source", i),
    url: metin(s.url),
    publisher: metin(s.publisher),
    publishedAt: metin(s.publishedAt),
    retrievedAt: metin(s.retrievedAt) || new Date().toISOString(),
    sourceType: metin(s.sourceType) || "reference_file",
    evidenceRole: metin(s.evidenceRole || s.role) || "policy",
    evidenceLevel: metin(s.evidenceLevel || s.level) || "unrated",
    locator: metin(s.locator || s.doi || s.pmid || s.guidelineLocator),
    population: metin(s.population),
    studyType: metin(s.studyType),
    independentGroup: metin(s.independentGroup || s.publisher || s.id),
    provenance: metin(s.provenance) || "channel_reference",
    verified: s.verified !== false,
    fetched: true,
    excerpt: kisalt(s.excerpt || s.content || s.metin || s.text, 1800),
    metadata: duzNesne(s.metadata) ? s.metadata : {},
  }));
  const evidence = sources.filter((s) => s.excerpt).map((s, i) => ({
    id: guvenliId("evidence", i),
    sourceId: s.id,
    statement: kisalt(s.excerpt, 1000),
    location: s.metadata?.path || s.title,
    metadata: { extraction: "source_excerpt" },
  }));
  return evidencePackDogrula({ sources, evidence, metadata: { acquisition: "channel_reference_files" } });
}

function modelSourceListesi(d, packSourceIds = new Set()) {
  if (!Array.isArray(d)) return [];
  return d.map((x, i) => {
    if (!duzNesne(x)) throw new Error("evidence source malformed");
    const id = metin(x.id) || guvenliId("source", i);
    const packteVar = packSourceIds.has(id);
    if (packteVar) return kaynakDogrula(x, i);
    if (x.verified === true) throw new Error(`model source verified olamaz: ${id}`);
    const provenance = metin(x.provenance || x.sourceType) || "model_suggested";
    if (VERIFIED_PROVENANCE.includes(provenance)) throw new Error(`model source gerçek acquisition pack'te yok: ${id}`);
    return kaynakDogrula({ ...x, id, verified: false, fetched: false, retrievedAt: "", provenance: "model_suggested" }, i);
  });
}

function evidenceListesi(d, sourceIds) {
  if (!Array.isArray(d)) return [];
  return d.map((x, i) => evidenceDogrula(x, i, sourceIds));
}

function claimListesi(d) {
  if (!Array.isArray(d)) return [];
  return d.map((x, i) => {
    if (typeof x === "string") x = { claim: x };
    if (!duzNesne(x)) return null;
    const claim = metin(x.claim || x.iddia || x.text || x.metin);
    if (!claim) return null;
    const id = metin(x.id) || guvenliId("claim", i);
    const status = STATUS.includes(metin(x.status)) ? metin(x.status) : "uncertain";
    return {
      id,
      claim,
      evidenceIds: uniq(metinListesi(x.evidenceIds || x.evidence || x.kanitlar)),
      sourceIds: uniq(metinListesi(x.sourceIds || x.sources || x.kaynaklar)),
      confidence: metin(x.confidence || x.guven),
      status,
      tags: metinListesi(x.tags || x.etiketler),
      metadata: duzNesne(x.metadata) ? x.metadata : {},
    };
  }).filter(Boolean);
}

function kanitIliskileriniDogrula(research, pack) {
  const sourceIds = new Set(research.sources.map((s) => s.id));
  const evidenceIds = new Set(research.evidence.map((e) => e.id));
  const evidenceToSource = new Map(research.evidence.map((e) => [e.id, e.sourceId]));
  for (const c of research.claims) {
    for (const sid of c.sourceIds) if (!sourceIds.has(sid)) throw new Error(`claim sourceId mevcut değil: ${c.id} → ${sid}`);
    for (const eid of c.evidenceIds) {
      if (!evidenceIds.has(eid)) throw new Error(`claim evidenceId mevcut değil: ${c.id} → ${eid}`);
      const sid = evidenceToSource.get(eid);
      if (sid && !c.sourceIds.includes(sid)) c.sourceIds.push(sid);
    }
  }
  for (const s of research.sources) kaynakDogrula(s);
  for (const e of research.evidence) evidenceDogrula(e, 0, sourceIds);
  return research;
}

function claimHighImpactMi(claim, policy) {
  if (claim?.metadata?.highImpact === true || claim?.highImpact === true) return true;
  const tags = new Set([...(claim.tags || []), ...metinListesi(claim?.metadata?.tags)].map((x) => x.toLowerCase()));
  const policyTags = metinListesi(policy.highImpactClaimTags || ["high-impact", "high_impact"]).map((x) => x.toLowerCase());
  return policyTags.some((t) => tags.has(t));
}

function claimSourceIds(claim, evidenceById) {
  return uniq((claim.sourceIds || []).concat((claim.evidenceIds || []).map((eid) => evidenceById.get(eid)?.sourceId)));
}

export function validateEvidence(researchArtifact, channelPolicy = {}) {
  const policy = duzNesne(channelPolicy) ? channelPolicy : {};
  const errors = [];
  const requireEvidence = policy.requireEvidenceForSupportedClaims !== false;
  const requireVerified = policy.requireVerifiedSourcesForSupportedClaims === true;
  const min = Math.max(0, Number(policy.minEvidenceForSupportedClaims || 0));
  const requiredRole = metin(policy.requiredEvidenceRoleForSupportedClaims || policy.requireEvidenceRoleForSupportedClaims);
  const allowedRoles = metinListesi(policy.allowedEvidenceRolesForSupportedClaims || (requiredRole ? [requiredRole] : []));
  const minIndependentHighImpact = Math.max(0, Number(policy.minIndependentSourcesForHighImpactClaims || 0));
  const sourceById = new Map((researchArtifact.sources || []).map((s) => [s.id, s]));
  const evidenceById = new Map((researchArtifact.evidence || []).map((e) => [e.id, e]));
  for (const c of researchArtifact.claims || []) {
    if (["supported", "partially_supported"].includes(c.status)) {
      if (requireEvidence && !c.evidenceIds.length && !c.sourceIds.length) errors.push(`${c.id}: supported claim kanıtsız`);
      if (min && c.evidenceIds.length < min) errors.push(`${c.id}: evidence sayısı ${min} altında`);
      const ids = claimSourceIds(c, evidenceById);
      if (requireVerified) {
        for (const sid of ids) {
          const src = sourceById.get(sid);
          if (!src || src.verified !== true) errors.push(`${c.id}: verified source yok (${sid})`);
        }
      }
      if (allowedRoles.length) {
        const uygun = ids.map((sid) => sourceById.get(sid)).filter((src) => src && allowedRoles.includes(src.evidenceRole));
        if (!uygun.length) errors.push(`${c.id}: supported claim için uygun evidenceRole yok (${allowedRoles.join("|")})`);
      }
      if (minIndependentHighImpact && claimHighImpactMi(c, policy)) {
        const gruplar = new Set(ids
          .map((sid) => sourceById.get(sid))
          .filter((src) => src && (!allowedRoles.length || allowedRoles.includes(src.evidenceRole)))
          .map((src) => src.independentGroup || src.id));
        if (gruplar.size < minIndependentHighImpact) errors.push(`${c.id}: high-impact claim için bağımsız kaynak sayısı ${minIndependentHighImpact} altında`);
      }
    }
  }
  if (policy.failOnEvidencePolicyViolation === true && errors.length) {
    throw new Error("evidence policy ihlali: " + errors.join(" · "));
  }
  return { ok: errors.length === 0, errors };
}

export function researchDogrula(veri, topic = "", evidencePack = null, channelPolicy = {}) {
  const d = duzNesne(veri) ? veri : null;
  if (!d) throw new Error("research: çıktı nesne değil");
  const pack = evidencePack ? evidencePackDogrula(evidencePack) : evidencePackDogrula({});
  const packSourceIds = new Set(pack.sources.map((s) => s.id));
  const modelSources = modelSourceListesi(d.sources || d.kaynaklar, packSourceIds);
  const allSources = [...pack.sources];
  for (const s of modelSources) {
    if (!allSources.some((x) => x.id === s.id)) allSources.push({ ...s, verified: false, fetched: false, provenance: s.provenance || "model_suggested" });
  }
  const sourceIds = new Set(allSources.map((s) => s.id));
  const allEvidence = [...pack.evidence, ...evidenceListesi(d.evidence || d.kanitlar, sourceIds)];
  const out = {
    topic: metin(d.topic || d.konu || topic),
    summary: metin(d.summary || d.ozet),
    keyFindings: metinListesi(d.keyFindings || d.bulgular || d.findings),
    claims: claimListesi(d.claims || d.iddialar),
    sources: allSources,
    evidence: allEvidence,
    uncertainties: metinListesi(d.uncertainties || d.belirsizlikler || d.risks),
    generatedAt: metin(d.generatedAt) || new Date().toISOString(),
    metadata: duzNesne(d.metadata || d.channelMetadata) ? (d.metadata || d.channelMetadata) : {},
  };
  if (!out.topic) throw new Error("research: topic boş");
  if (!out.summary) throw new Error("research: summary boş");
  if (!out.keyFindings.length) throw new Error("research: keyFindings boş");
  if (!out.claims.length) throw new Error("research: claims boş");
  kanitIliskileriniDogrula(out, pack);
  out.metadata.evidencePolicy = validateEvidence(out, channelPolicy);
  return out;
}

function beatListesi(d) {
  if (!Array.isArray(d)) return [];
  return d.map((x, i) => {
    if (typeof x === "string") return { order: i + 1, beat: metin(x), claimIds: [], evidenceBoundaries: [] };
    if (!duzNesne(x)) return null;
    const beat = metin(x.beat || x.text || x.metin || x.promise || x.olay);
    if (!beat) return null;
    return {
      order: Number.isFinite(Number(x.order || x.sira)) ? Number(x.order || x.sira) : i + 1,
      beat,
      purpose: metin(x.purpose || x.amac),
      evidence: metin(x.evidence || x.kanit),
      claimIds: metinListesi(x.claimIds || x.claims),
      evidenceBoundaries: metinListesi(x.evidenceBoundaries || x.boundaries || x.sinirlar),
    };
  }).filter(Boolean);
}

export function narrativeDogrula(veri, research = null) {
  const d = duzNesne(veri) ? veri : null;
  if (!d) throw new Error("narrative: çıktı nesne değil");
  const claimIds = new Set((research?.claims || []).map((c) => c.id));
  const out = {
    promise: metin(d.promise || d.vaat),
    angle: metin(d.angle || d.aci || d.açı),
    centralMechanism: metin(d.centralMechanism || d.mekanizma || d.anaMekanizma),
    beats: beatListesi(d.beats || d.akış || d.akis),
    opening: metin(d.opening || d.acilis || d.açılış),
    payoff: metin(d.payoff || d.kapanis || d.sonuç),
    exclusions: metinListesi(d.exclusions || d.dislamalar || d.dışlamalar),
    metadata: duzNesne(d.metadata || d.channelMetadata) ? (d.metadata || d.channelMetadata) : {},
  };
  if (!out.promise) throw new Error("narrative: promise boş");
  if (!out.angle) throw new Error("narrative: angle boş");
  if (!out.centralMechanism) throw new Error("narrative: centralMechanism boş");
  if (!out.beats.length) throw new Error("narrative: beats boş");
  for (const b of out.beats) {
    for (const id of b.claimIds || []) if (claimIds.size && !claimIds.has(id)) throw new Error(`narrative: bilinmeyen claim id: ${id}`);
  }
  if (research) {
    const sinirlar = (research.claims || [])
      .filter((c) => ["unsupported", "uncertain"].includes(c.status))
      .map((c) => `${c.id}: ${c.status} — ${c.claim}`);
    if (sinirlar.length) out.metadata.evidenceBoundaries = sinirlar;
  }
  return out;
}

function compactResearch(research) {
  if (!duzNesne(research)) return null;
  return {
    topic: research.topic,
    summary: research.summary,
    keyFindings: research.keyFindings || [],
    claims: (research.claims || []).map((c) => ({ id: c.id, claim: c.claim, status: c.status, confidence: c.confidence, evidenceIds: c.evidenceIds || [], sourceIds: c.sourceIds || [], tags: c.tags || [] })),
    uncertainties: research.uncertainties || [],
    evidence: (research.evidence || []).slice(0, 20).map((e) => ({ id: e.id, sourceId: e.sourceId, statement: kisalt(e.statement, 280) })),
    sources: (research.sources || []).slice(0, 12).map((s) => ({ id: s.id, title: s.title, provenance: s.provenance, evidenceRole: s.evidenceRole, evidenceLevel: s.evidenceLevel, verified: !!s.verified })),
  };
}

export function researchBloku(research) {
  const compact = compactResearch(research);
  if (!compact) return "";
  return `\n\n###RESEARCH_ARTIFACT_COMPACT###\n${JSON.stringify(compact, null, 2)}\n###BITIS###`;
}

export function narrativeBloku(narrative) {
  if (!duzNesne(narrative)) return "";
  return `\n\n###NARRATIVE_ARTIFACT###\n${JSON.stringify(narrative, null, 2)}\n###BITIS###`;
}

// QC'nin CÜMLE DÜZEYİNDE olgu sınırı denetleyebilmesi için gereken katman.
//
// Kalite adımı bugüne kadar kontrolcüye YALNIZCA metni gönderiyordu: "Evidence Standard'a
// göre denetle" deniyor ama hangi claim supported, hangisi uncertain, hangi kaynak neyi
// destekliyor bilgisi önüne konmuyordu. Denetçi neye karşı denetleyeceğini bilmeden
// "DEVAM" veriyordu — uydurulmuş vaka ve desteklenmemiş mekanizma taşıyan bir metin bu
// yüzden kapıdan geçti.
//
// EvidencePack'ten yalnızca KİMLİK ve SINIR alanları giriyor; excerpt/gövde girmiyor:
// denetçinin ihtiyacı "neyin desteklendiği", sayfa metni değil.
export function qcGirdiBloku(job) {
  const research = compactResearch(job && job.research);
  const pack = duzNesne(job && job.evidencePack) ? job.evidencePack : null;
  const narrative = duzNesne(job && job.narrative) ? job.narrative : null;
  if (!research && !pack && !narrative) return "";
  const kaynaklar = pack && Array.isArray(pack.sources)
    ? pack.sources.map((s) => ({
      id: s.id, title: kisalt(s.title, 160), locator: s.locator,
      evidenceRole: s.evidenceRole, evidenceLevel: s.evidenceLevel,
      verified: s.verified, independentGroup: s.independentGroup,
    }))
    : [];
  const kanitlar = pack && Array.isArray(pack.evidence)
    ? pack.evidence.map((e) => ({ id: e.id, sourceId: e.sourceId, statement: kisalt(e.statement, 300) }))
    : [];
  const bloklar = [];
  if (research) bloklar.push(`\n\n###RESEARCH_ARTIFACT_COMPACT###\n${JSON.stringify(research, null, 2)}\n###BITIS###`);
  if (kaynaklar.length || kanitlar.length) {
    bloklar.push(`\n\n###EVIDENCE_PACK###\n${JSON.stringify({ sources: kaynaklar, evidence: kanitlar }, null, 2)}\n###BITIS###`);
  }
  if (narrative) bloklar.push(`\n\n###NARRATIVE_ARTIFACT###\n${JSON.stringify(narrative, null, 2)}\n###BITIS###`);
  return `\nThe script below was written FROM the artifacts that follow. They are the factual authority for this check: a medical mechanism, number, timing, medication statement, outcome or causal claim that is not carried by a supported/partially_supported research claim is OUT OF BOUNDS, no matter how plausible it sounds. Named cases, ages, durations and results must appear in these artifacts; if they do not, they were invented.${bloklar.join("")}\n`;
}

export function scriptGirdiBloku(job) {
  const research = researchBloku(job && job.research);
  const narrative = narrativeBloku(job && job.narrative);
  if (!research && !narrative) return "";
  return `\nUse the structured upstream artifacts below as planning input. Do not copy their JSON into the script. Preserve claim statuses, source/evidence boundaries, uncertainty notes, promise, angle, mechanism and beat order. Unsupported or uncertain claims must not be upgraded into settled facts.${research}${narrative}\n`;
}
