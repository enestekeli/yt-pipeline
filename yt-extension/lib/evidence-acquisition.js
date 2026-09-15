// Canlı kanıt edinimi — kanal-bağımsız çekirdek.
//
// Akış: model ADAY bulur → uygulama DOĞRULAR → doğrulananlar EvidencePack'e girer.
// Bu ayrım pazarlık konusu değil: modelin "bu kaynak iyi" demesi kaynağı kanıt yapmaz.
// Bu yüzden burada model çıktısından gelen verified/fetched/provenance alanları OKUNMAZ
// bile; güvenilir alanlar yalnızca doğrulayıcının sonucundan türetilir.
//
// Core yalnızca topic/policy/aday/doğrulama/pack bilir. "Hangi kaynak bilimsel olarak
// yeterli" sorusu kanalın evidence-standard policy'sinindir ve prompta oradan girer.

import * as content from "./content-intelligence.js";

const duzNesne = (d) => d != null && typeof d === "object" && !Array.isArray(d);
const metin = (d) => String(d == null ? "" : d).trim();
const kisalt = (s, n) => { const t = metin(s); return t.length > n ? t.slice(0, n).trimEnd() + "…" : t; };

// Doğrulanmış canlı kaynak bu provenance'ı alır. content-intelligence'taki
// VERIFIED_PROVENANCE listesiyle aynı olmalı — yeni bir enum üretilmiyor.
export const CANLI_PROVENANCE = "fetched_url";

// Kanal politikası. Varsayılanlar ESKİ DAVRANIŞI korur: autoAcquire yoksa hiçbir şey değişmez.
export function acquisitionPolitikasi(evidencePolicy = {}) {
  const p = duzNesne(evidencePolicy) ? evidencePolicy : {};
  return {
    autoAcquire: p.autoAcquire === true,
    requireLiveWebResearch: p.requireLiveWebResearch === true,
    maxDiscoveredSources: Math.min(25, Math.max(1, Number(p.maxDiscoveredSources) || 10)),
  };
}

// Model çıktısı → aday listesi. Bozuk JSON fail-closed: uydurma kaynak üretmektense patla.
export function adaylariAyikla(ham, azami = 10) {
  let d;
  try { d = content.jsonAyikla(ham, "evidenceAcquisition"); }
  catch (e) {
    const m = String((e && e.message) || e);
    // Canlı arama gerektiren adımda düz metin cevabın en olası sebebi aramanın o sohbette
    // kullanılamaması (hesapta web araması kapalı ya da model aramayı reddetti).
    throw new Error(/düz metin/.test(m) ? m + " — Claude hesabında web araması kapalı olabilir (claude.ai → Ayarlar → Özellikler → Web araması)" : m);
  }
  if (!duzNesne(d)) throw new Error("evidenceAcquisition: çıktı nesne değil");
  const liste = Array.isArray(d.discoveredSources) ? d.discoveredSources : null;
  if (!liste) throw new Error("evidenceAcquisition: discoveredSources dizisi yok");
  const adaylar = [];
  liste.slice(0, azami).forEach((x, i) => {
    if (!duzNesne(x)) throw new Error("evidenceAcquisition: aday nesne değil");
    const tempId = metin(x.tempId) || `candidate_${i + 1}`;
    const url = metin(x.url);
    const doi = metin(x.doi);
    const pmid = metin(x.pmid);
    if (!url && !doi && !pmid) return;                 // tutamağı olmayan aday doğrulanamaz
    adaylar.push({
      tempId,
      title: kisalt(x.title || x.name, 300),
      url, doi, pmid,
      publisher: metin(x.publisher),
      publishedAt: metin(x.publishedAt),
      sourceType: metin(x.sourceType) || "web",
      studyType: metin(x.studyType),
      population: metin(x.population),
      evidenceLevel: metin(x.evidenceLevel),
      independentGroup: metin(x.independentGroup),
      supports: (Array.isArray(x.supports) ? x.supports : []).map((s) => (
        duzNesne(s)
          ? { statement: kisalt(s.statement || s.text, 1000), location: metin(s.location) }
          : { statement: kisalt(s, 1000), location: "" }
      )).filter((s) => s.statement),
    });
  });
  return {
    adaylar,
    searchNotes: (Array.isArray(d.searchNotes) ? d.searchNotes : []).map((x) => kisalt(x, 300)).filter(Boolean),
    uncertainties: (Array.isArray(d.uncertainties) ? d.uncertainties : []).map((x) => kisalt(x, 300)).filter(Boolean),
  };
}

// Tekilleştirme kimliği. Aynı yayın hem DOI hem PubMed hem dergi sayfasından bulunabiliyor;
// üçü ayrı kaynak sayılırsa "iki bağımsız kaynak" kuralı sahte biçimde sağlanır — yani
// tekilleştirme kozmetik değil, high-impact kuralının doğruluğunu koruyan şey.
function tekilKimlik(dogrulama) {
  if (dogrulama.doi) return "doi:" + dogrulama.doi;
  if (dogrulama.pmid) return "pmid:" + dogrulama.pmid;
  return "url:" + metin(dogrulama.finalUrl);
}

// Doğrulanan adaylar + mevcut pack → birleşik pack.
// Kaynak/kanıt kimlikleri mevcut pack'in sözleşmesine göre (source_N / evidence_N) üretilir;
// modelin tempId'si KALICI KİMLİK OLARAK KULLANILMAZ.
export function packBirlestir(basePack, adaylar, dogrulamalar, meta = {}) {
  const pack = content.evidencePackDogrula(basePack || {});
  const dogrulamaById = new Map((dogrulamalar || []).map((d) => [metin(d.tempId), d]));
  const mevcutKimlik = new Map();
  for (const s of pack.sources) {
    const anahtar = s.locator ? metin(s.locator) : (s.url ? "url:" + metin(s.url) : "");
    if (anahtar) mevcutKimlik.set(anahtar, s.id);
  }

  const sources = [...pack.sources];
  const evidence = [...pack.evidence];
  const reddedilen = [];
  let eklenen = 0;

  for (const aday of (adaylar || [])) {
    const d = dogrulamaById.get(metin(aday.tempId));
    if (!d || !d.ok) {
      reddedilen.push({ tempId: aday.tempId, reason: metin(d && d.reason) || "MALFORMED_SOURCE" });
      continue;
    }
    const kimlik = tekilKimlik(d);
    let sourceId = mevcutKimlik.get(kimlik);
    if (!sourceId) {
      sourceId = `source_${sources.length + 1}`;
      sources.push({
        id: sourceId,
        title: aday.title || d.finalUrl || sourceId,
        url: metin(d.finalUrl) || aday.url,
        publisher: aday.publisher,
        publishedAt: aday.publishedAt,
        retrievedAt: new Date().toISOString(),
        sourceType: aday.sourceType || "web",
        // Canlı olarak doğrulanan kaynak bilimsel iddiayı taşıyabilir; policy/reference
        // dosyaları bu rolü ALMAZ (bkz. "Harden evidence source semantics").
        evidenceRole: "evidence",
        evidenceLevel: aday.evidenceLevel || "unrated",
        locator: metin(d.locator),
        population: aday.population,
        studyType: aday.studyType,
        // BAĞIMSIZLIK GRUBU MODELDEN ALINMAZ.
        // Bu alan high-impact claim'in "iki bağımsız kaynak" kapısını belirliyor. Model
        // aynı yayıncıyı iki farklı adla yazarsa ("AHA" ve "American Heart Association")
        // kapı sahte biçimde açılırdı — üstelik sessizce. Doğrulayıcı bunu doğrulanmış
        // veriden türetiyor (DOI registrant öneki → yoksa final URL'nin kök alanı);
        // aday.independentGroup ve aday.publisher bilerek YOK SAYILIYOR.
        independentGroup: metin(d.independentGroup) || "unverified:" + sourceId,
        provenance: CANLI_PROVENANCE,
        verified: true,
        fetched: true,
        excerpt: "",
        metadata: { acquisition: "live_web", via: metin(d.via), tempId: metin(aday.tempId) },
      });
      mevcutKimlik.set(kimlik, sourceId);
      eklenen++;
    }
    for (const s of (aday.supports || [])) {
      evidence.push({
        id: `evidence_${evidence.length + 1}`,
        sourceId,
        statement: s.statement,
        location: s.location || metin(d.locator),
        metadata: { extraction: "live_web_claim" },
      });
    }
  }

  const out = content.evidencePackDogrula({
    sources,
    evidence,
    generatedAt: pack.generatedAt,
    metadata: {
      ...pack.metadata,
      acquisition: {
        provider: metin(meta.provider) || "claude",
        mode: "live_web",
        acquiredAt: new Date().toISOString(),
        candidateCount: (adaylar || []).length,
        verifiedCount: eklenen,
        rejectedCount: reddedilen.length,
        rejected: reddedilen.slice(0, 25),
        searchNotes: (meta.searchNotes || []).slice(0, 10),
        uncertainties: (meta.uncertainties || []).slice(0, 10),
      },
    },
  });
  return { pack: out, eklenen, reddedilen };
}

// Kanal politikası bilimsel kanıt istiyorsa, kanıtsız devam etmek SESSİZ kalite kaybıdır:
// model hafızadan cevaplar, çıktı doğru görünür, hiçbir kontrol yakalamaz. Fail-closed.
export function kanitYeterliMi(pack, evidencePolicy = {}) {
  const p = acquisitionPolitikasi(evidencePolicy);
  if (!p.requireLiveWebResearch) return { ok: true };
  const kanitRolu = (pack.sources || []).filter((s) => s.evidenceRole === "evidence" && s.verified === true);
  if (!kanitRolu.length) {
    return { ok: false, hata: "Evidence acquisition produced no verified evidence sources. Research cannot proceed under this channel evidence policy." };
  }
  return { ok: true };
}

// Edinim tazeliği: aynı iş + aynı konu + aynı pinli kanal yapılandırması için tekrar
// canlı arama YAPILMAZ. Servis worker yeniden başladığında adım baştan çalışıyor ve
// koruma olmadan her restart yeni bir web araması demek.
export function edinimIzi(konu, ctx = {}) {
  const baslik = duzNesne(konu) ? metin(konu.baslik) : metin(konu);
  return {
    topic: baslik,
    channelConfigHash: metin(ctx.channelConfigHash),
    policy: JSON.stringify(acquisitionPolitikasi(ctx.evidencePolicy)),
  };
}

export function edinimTaze(job, iz) {
  const a = job && job.artifacts && job.artifacts.evidence;
  if (!a || a.stale) return false;
  const s = a.source || {};
  if (s.acquisitionMode !== "live_web") return false;
  return s.topic === iz.topic && s.channelConfigHash === iz.channelConfigHash && s.policy === iz.policy;
}
