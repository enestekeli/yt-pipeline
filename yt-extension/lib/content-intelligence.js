// Research/Narrative artifact sözleşmeleri.
//
// Core burada yalnızca yapı ve kanal-bağımsız kompozisyonu bilir. Kanalın neye kanıt
// saydığı, hangi tonu sevdiği ve hangi alanı işlediği prompt/format kanal paketinden gelir.

function duzNesne(d) {
  return d != null && typeof d === "object" && !Array.isArray(d);
}

function metin(d) {
  return String(d == null ? "" : d).trim();
}

function metinListesi(d) {
  if (!Array.isArray(d)) return [];
  return d.map((x) => metin(x)).filter(Boolean);
}

function claimListesi(d) {
  if (!Array.isArray(d)) return [];
  return d.map((x) => {
    if (typeof x === "string") return { claim: metin(x) };
    if (!duzNesne(x)) return null;
    const claim = metin(x.claim || x.iddia || x.text || x.metin);
    if (!claim) return null;
    return {
      claim,
      evidence: metin(x.evidence || x.kanit || x.kaynakNotu),
      sourceIds: metinListesi(x.sourceIds || x.sources || x.kaynaklar),
      confidence: metin(x.confidence || x.guven),
    };
  }).filter(Boolean);
}

function sourceListesi(d) {
  if (!Array.isArray(d)) return [];
  return d.map((x) => {
    if (typeof x === "string") return { title: metin(x) };
    if (!duzNesne(x)) return null;
    const title = metin(x.title || x.baslik || x.name || x.ad);
    const url = metin(x.url || x.link);
    const note = metin(x.note || x.not || x.ozet);
    if (!title && !url && !note) return null;
    return { title, url, note };
  }).filter(Boolean);
}

function beatListesi(d) {
  if (!Array.isArray(d)) return [];
  return d.map((x, i) => {
    if (typeof x === "string") return { order: i + 1, beat: metin(x) };
    if (!duzNesne(x)) return null;
    const beat = metin(x.beat || x.text || x.metin || x.promise || x.olay);
    if (!beat) return null;
    return {
      order: Number.isFinite(Number(x.order || x.sira)) ? Number(x.order || x.sira) : i + 1,
      beat,
      purpose: metin(x.purpose || x.amac),
      evidence: metin(x.evidence || x.kanit),
    };
  }).filter(Boolean);
}

export function jsonAyikla(metinDegeri, ad) {
  const ham = metin(metinDegeri);
  if (!ham) throw new Error(`${ad}: boş cevap`);
  const fenced = ham.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let raw = fenced ? fenced[1].trim() : ham;
  const marker = raw.match(/###\s*JSON\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  if (marker) raw = marker[1].trim();
  const ilk = raw.indexOf("{");
  const son = raw.lastIndexOf("}");
  if (ilk >= 0 && son > ilk) raw = raw.slice(ilk, son + 1);
  try { return JSON.parse(raw); }
  catch (e) { throw new Error(`${ad}: JSON ayrıştırılamadı — ${String(e && e.message || e)}`); }
}

export function researchDogrula(veri, topic = "") {
  const d = duzNesne(veri) ? veri : null;
  if (!d) throw new Error("research: çıktı nesne değil");
  const out = {
    topic: metin(d.topic || d.konu || topic),
    summary: metin(d.summary || d.ozet),
    keyFindings: metinListesi(d.keyFindings || d.bulgular || d.findings),
    claims: claimListesi(d.claims || d.iddialar),
    sources: sourceListesi(d.sources || d.kaynaklar),
    uncertainties: metinListesi(d.uncertainties || d.belirsizlikler || d.risks),
    generatedAt: metin(d.generatedAt) || new Date().toISOString(),
  };
  const metadata = duzNesne(d.metadata || d.channelMetadata) ? (d.metadata || d.channelMetadata) : null;
  if (metadata) out.metadata = metadata;
  if (!out.topic) throw new Error("research: topic boş");
  if (!out.summary) throw new Error("research: summary boş");
  if (!out.keyFindings.length) throw new Error("research: keyFindings boş");
  if (!out.claims.length) throw new Error("research: claims boş");
  return out;
}

export function narrativeDogrula(veri) {
  const d = duzNesne(veri) ? veri : null;
  if (!d) throw new Error("narrative: çıktı nesne değil");
  const out = {
    promise: metin(d.promise || d.vaat),
    angle: metin(d.angle || d.aci || d.açı),
    centralMechanism: metin(d.centralMechanism || d.mekanizma || d.anaMekanizma),
    beats: beatListesi(d.beats || d.akış || d.akis),
    opening: metin(d.opening || d.acilis || d.açılış),
    payoff: metin(d.payoff || d.kapanis || d.sonuç),
    exclusions: metinListesi(d.exclusions || d.dislamalar || d.dışlamalar),
  };
  const metadata = duzNesne(d.metadata || d.channelMetadata) ? (d.metadata || d.channelMetadata) : null;
  if (metadata) out.metadata = metadata;
  if (!out.promise) throw new Error("narrative: promise boş");
  if (!out.angle) throw new Error("narrative: angle boş");
  if (!out.centralMechanism) throw new Error("narrative: centralMechanism boş");
  if (!out.beats.length) throw new Error("narrative: beats boş");
  return out;
}

export function researchBloku(research) {
  if (!duzNesne(research)) return "";
  return `\n\n###RESEARCH_ARTIFACT###\n${JSON.stringify(research, null, 2)}\n###BITIS###`;
}

export function narrativeBloku(narrative) {
  if (!duzNesne(narrative)) return "";
  return `\n\n###NARRATIVE_ARTIFACT###\n${JSON.stringify(narrative, null, 2)}\n###BITIS###`;
}

export function scriptGirdiBloku(job) {
  const research = researchBloku(job && job.research);
  const narrative = narrativeBloku(job && job.narrative);
  if (!research && !narrative) return "";
  return `\nUse the structured upstream artifacts below as planning input. Do not copy their JSON into the script. Preserve the facts, uncertainty boundaries, promise, angle, mechanism and beat order unless the channel prompt explicitly narrows them.${research}${narrative}\n`;
}
