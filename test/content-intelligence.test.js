import fs from "node:fs";
import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import * as content from "../yt-extension/lib/content-intelligence.js";
import * as researchStep from "../yt-extension/steps/research-step.js";
import * as scriptStep from "../yt-extension/steps/script-step.js";
import * as workflowEngine from "../yt-extension/lib/workflow-engine.js";

function packliContext(policy = {}) {
  return {
    evidenceSources: [{
      id: "source_1",
      title: "Channel reference",
      content: "Older-adult health scripts must keep medication and emergency advice bounded.",
      provenance: "channel_reference",
      evidenceRole: "evidence",
      evidenceLevel: "B",
      locator: "PMID:test",
      population: "older adults",
      studyType: "clinical guideline",
      independentGroup: "group_1",
      verified: true,
      metadata: { path: "kanallar/test/evidence/ref.json" },
    }],
    evidencePolicy: policy,
    format: { kelimeMin: 100, dil: "Türkçe" },
  };
}

function validResearch(evidenceIds = ["evidence_1"], sourceIds = ["source_1"], status = "supported") {
  return {
    topic: "Hydration after 70",
    summary: "Evidence-bounded summary.",
    keyFindings: ["Medication and emergency advice must stay bounded."],
    claims: [{
      id: "claim_1",
      claim: "Medication-related advice should be framed as a discussion with a qualified professional.",
      evidenceIds,
      sourceIds,
      confidence: "medium",
      status,
    }],
    sources: [],
    evidence: [],
    uncertainties: [],
  };
}

export default async function calistir() {
  grup("content intelligence — evidence pack v2");

  await test("channel reference evidence pack gerçek provenance ile kurulur", () => {
    const pack = content.evidencePackOlustur(packliContext());
    esit(pack.sources[0].id, "source_1");
    esit(pack.sources[0].provenance, "channel_reference");
    esit(pack.sources[0].evidenceRole, "evidence");
    esit(pack.sources[0].evidenceLevel, "B");
    esit(pack.sources[0].verified, true);
    esit(pack.evidence[0].sourceId, "source_1");
  });

  await test("ResearchArtifact V2 claim → evidence → source zincirini korur", () => {
    const pack = content.evidencePackOlustur(packliContext());
    const research = content.researchDogrula(validResearch(), "Hydration", pack, {
      requireVerifiedSourcesForSupportedClaims: true,
      minEvidenceForSupportedClaims: 1,
      failOnEvidencePolicyViolation: true,
    });
    esit(research.claims[0].evidenceIds[0], "evidence_1");
    esit(research.claims[0].sourceIds[0], "source_1");
    esit(research.metadata.evidencePolicy.ok, true);
  });

  await test("eksik sourceId fail-closed çalışır", async () => {
    const pack = content.evidencePackOlustur(packliContext());
    await patlar(() => content.researchDogrula(validResearch(["evidence_1"], ["missing_source"]), "Hydration", pack), /claim sourceId mevcut değil/);
  });

  await test("model kendi kaynağını verified/channel_reference diye içeri sokamaz", async () => {
    const pack = content.evidencePackOlustur(packliContext());
    const veri = {
      ...validResearch([], ["fake_source"], "supported"),
      sources: [{ id: "fake_source", title: "Invented", url: "https://example.com/fake", provenance: "channel_reference", verified: true }],
    };
    await patlar(() => content.researchDogrula(veri, "Hydration", pack), /model source verified olamaz|acquisition pack'te yok/);
  });


  await test("policy/reference source supported scientific claim'i tek başına destekleyemez", async () => {
    const pack = content.evidencePackOlustur({ evidenceSources: [{
      id: "policy_1",
      title: "Boundary policy",
      content: "Avoid medication advice without support.",
      provenance: "channel_reference",
      evidenceRole: "policy",
      verified: true,
    }] });
    await patlar(() => content.researchDogrula(validResearch(["evidence_1"], ["policy_1"], "supported"), "Hydration", pack, {
      requireVerifiedSourcesForSupportedClaims: true,
      requiredEvidenceRoleForSupportedClaims: "evidence",
      failOnEvidencePolicyViolation: true,
    }), /uygun evidenceRole yok/);
  });

  await test("high-impact claim için iki bağımsız evidence source gerekir", async () => {
    const pack = content.evidencePackDogrula({
      sources: [
        { id: "source_1", title: "Study A", provenance: "channel_reference", evidenceRole: "evidence", evidenceLevel: "B", verified: true, fetched: true, independentGroup: "same", excerpt: "A" },
        { id: "source_2", title: "Study B", provenance: "channel_reference", evidenceRole: "evidence", evidenceLevel: "B", verified: true, fetched: true, independentGroup: "same", excerpt: "B" },
      ],
      evidence: [
        { id: "evidence_1", sourceId: "source_1", statement: "A" },
        { id: "evidence_2", sourceId: "source_2", statement: "B" },
      ],
    });
    await patlar(() => content.researchDogrula({
      ...validResearch(["evidence_1", "evidence_2"], ["source_1", "source_2"], "supported"),
      claims: [{ ...validResearch(["evidence_1", "evidence_2"], ["source_1", "source_2"], "supported").claims[0], tags: ["high-impact"] }],
    }, "Hydration", pack, {
      requiredEvidenceRoleForSupportedClaims: "evidence",
      minIndependentSourcesForHighImpactClaims: 2,
      failOnEvidencePolicyViolation: true,
    }), /bağımsız kaynak sayısı 2 altında/);
  });

  await test("high-impact claim iki bağımsız evidence source ile geçer", () => {
    const pack = content.evidencePackDogrula({
      sources: [
        { id: "source_1", title: "Study A", provenance: "channel_reference", evidenceRole: "evidence", evidenceLevel: "B", verified: true, fetched: true, independentGroup: "a", excerpt: "A" },
        { id: "source_2", title: "Study B", provenance: "channel_reference", evidenceRole: "evidence", evidenceLevel: "B", verified: true, fetched: true, independentGroup: "b", excerpt: "B" },
      ],
      evidence: [
        { id: "evidence_1", sourceId: "source_1", statement: "A" },
        { id: "evidence_2", sourceId: "source_2", statement: "B" },
      ],
    });
    const research = content.researchDogrula({
      ...validResearch(["evidence_1", "evidence_2"], ["source_1", "source_2"], "supported"),
      claims: [{ ...validResearch(["evidence_1", "evidence_2"], ["source_1", "source_2"], "supported").claims[0], metadata: { highImpact: true } }],
    }, "Hydration", pack, {
      requiredEvidenceRoleForSupportedClaims: "evidence",
      minIndependentSourcesForHighImpactClaims: 2,
      failOnEvidencePolicyViolation: true,
    });
    esit(research.metadata.evidencePolicy.ok, true);
  });

  await test("malformed source URL fail-closed çalışır", async () => {
    await patlar(() => content.evidencePackDogrula({
      sources: [{ id: "source_1", title: "Bad", url: "javascript:alert(1)", provenance: "channel_reference", verified: true }],
      evidence: [],
    }), /malformed source url protocol/);
  });

  await test("strict channel policy destekli ama kanıtsız claim'i reddeder", async () => {
    await patlar(() => content.researchDogrula(validResearch([], [], "supported"), "Hydration", null, {
      requireEvidenceForSupportedClaims: true,
      requireVerifiedSourcesForSupportedClaims: true,
      minEvidenceForSupportedClaims: 1,
      failOnEvidencePolicyViolation: true,
    }), /evidence policy ihlali/);
  });

  await test("unsupported ve uncertain claim narrative/script tarafında yükseltilmez", () => {
    const research = content.researchDogrula({
      ...validResearch([], [], "uncertain"),
      uncertainties: ["Source missing; do not state as fact."],
    }, "Hydration");
    const narrative = content.narrativeDogrula({
      promise: "Understand the boundary.",
      angle: "Careful explainer.",
      centralMechanism: "Evidence boundaries shape the advice.",
      beats: [{ order: 1, beat: "Explain the boundary", claimIds: ["claim_1"] }],
      opening: "A familiar moment.",
      payoff: "Ask a professional.",
      exclusions: ["Do not present as a settled fact."],
    }, research);
    dogru(narrative.metadata.evidenceBoundaries[0].includes("uncertain"), "narrative uncertainty boundary taşımalı");
    const block = content.scriptGirdiBloku({ research, narrative });
    dogru(block.includes("Unsupported or uncertain claims must not be upgraded"), "script block yükseltme yasağını taşımalı");
    dogru(block.includes('"status": "uncertain"'), "claim status script girdisinde görünmeli");
  });

  await test("ResearchStep pinned evidence policy ve source pack ile çalışır", async () => {
    const ctx = packliContext({ requireVerifiedSourcesForSupportedClaims: true, minEvidenceForSupportedClaims: 1, failOnEvidencePolicyViolation: true });
    const job = { id: "research-v2", durum: "ARASTIRMA_YAPILIYOR", konu: "Hydration", channelSnapshot: { workflow: { id: "r", adimlar: ["topic", "research", "script"] } } };
    await researchStep.calistir(job, {
      saglayiciCoz: async () => ({ saglayici: "claude", context: ctx, adapter: { researchYap: async (_konu, _ctx, evidencePack) => validResearch([evidencePack.evidence[0].id], [evidencePack.sources[0].id]) } }),
      saglayiciCalistir: async (sr, j, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
      sonrakiDurum: workflowEngine.sonrakiDurum,
    });
    esit(job.evidencePack.sources[0].verified, true);
    esit(job.research.claims[0].sourceIds[0], "source_1");
    esit(job.durum, "SENARYO_YAZILIYOR");
  });

  await test("ResearchStep pinned strict policy ihlalinde canlı/global fallback'e düşmez", async () => {
    const job = { id: "research-strict", durum: "ARASTIRMA_YAPILIYOR", konu: "Hydration", channelSnapshot: { workflow: { id: "r", adimlar: ["topic", "research", "script"] } } };
    await patlar(() => researchStep.calistir(job, {
      saglayiciCoz: async () => ({
        saglayici: "claude",
        context: { evidenceSources: [], evidencePolicy: { requireVerifiedSourcesForSupportedClaims: true, minEvidenceForSupportedClaims: 1, failOnEvidencePolicyViolation: true } },
        adapter: { researchYap: async () => validResearch([], [], "supported") },
      }),
      saglayiciCalistir: async (sr, j, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
      sonrakiDurum: workflowEngine.sonrakiDurum,
    }), /evidence policy ihlali/);
    esit(job.research, undefined, "policy ihlalinde research yazılmamalı");
  });

  await test("senaryo düzeltme current script + QC + research + narrative upstream'ini açıkça yollar", async () => {
    let upstream = null;
    const metin = Array.from({ length: 120 }, (_, i) => `duzeltilmis${i}`).join(" ");
    const job = {
      id: "script-correction-upstream",
      durum: "SENARYO_DUZELTILIYOR",
      senaryo: "mevcut senaryo",
      gemini_notu: "QC raporu",
      research: content.researchDogrula(validResearch([], [], "uncertain"), "Hydration"),
      narrative: { promise: "vaat", angle: "açı", centralMechanism: "mekanizma", beats: [{ order: 1, beat: "beat" }] },
    };
    await scriptStep.duzelt(job, {
      saglayiciCoz: async () => ({
        saglayici: "gemini",
        context: { format: { kelimeMin: 100, dil: "Türkçe" } },
        oturum: null,
        oturumYaz: () => {},
        adapter: { senaryoDuzelt: async (_not, _oturum, guncel, _ctx, up) => { upstream = { ...up, guncel }; return { metin, oturum: null }; } },
      }),
      sonrakiDurum: workflowEngine.sonrakiDurum,
    });
    esit(upstream.guncel, "mevcut senaryo", "current script explicit gitmeli");
    esit(upstream.research.topic, "Hydration after 70", "ResearchArtifact explicit gitmeli");
    esit(upstream.narrative.promise, "vaat", "NarrativeArtifact explicit gitmeli");
    esit(job.gemini_notu, null, "QC notu tüketilmeli");
  });

  await test("Dr Ernest evidence policy kanal paketinde durur, core'a gömülmez", () => {
    const ayar = JSON.parse(fs.readFileSync("test/fixtures/ornek-kanal/ayarlar.json", "utf8"));
    dogru(ayar.evidencePolicy && ayar.evidencePolicy.failOnEvidencePolicyViolation === true, "Dr Ernest policy kanal ayarında olmalı");
    esit(ayar.evidencePolicy.requiredEvidenceRoleForSupportedClaims, "evidence", "supported claim için scientific evidence role istenmeli");
    esit(ayar.evidencePolicy.minIndependentSourcesForHighImpactClaims, 2, "high-impact claim iki bağımsız kaynak istemeli");
    const core = fs.readFileSync("yt-extension/lib/content-intelligence.js", "utf8");
    dogru(!core.includes("Dr. Ernest") && !core.includes("senior-health"), "core kanal özel metin taşımamalı");
  });
}
