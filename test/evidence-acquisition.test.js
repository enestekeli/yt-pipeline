// Canlı kanıt edinimi testleri.
//
// CI'da internet YOK: ağ katmanı da model cevabı da enjekte ediliyor. Testin amacı
// "internet çalışıyor mu" değil, "modelin söylediği şey uygulamanın güvendiği şeye
// dönüşemiyor mu" — yani güven sınırının kendisi.

import { test, grup, esit, dogru, patlar, chromeKur } from "./yardimci.js";
import * as acquisition from "../yt-extension/lib/evidence-acquisition.js";
import * as content from "../yt-extension/lib/content-intelligence.js";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const dogrulayici = require("../ffmpeg-helper/evidence.js");

// --- sahte ağ -------------------------------------------------------------
// lookup: her adı public bir IP'ye çözer (aksi belirtilmedikçe).
const publicLookup = async () => [{ address: "93.184.216.34" }];
const privateLookup = async () => [{ address: "10.0.0.5" }];

function sahteFetch(harita) {
  return async (url) => {
    const k = Object.keys(harita).find((x) => url.startsWith(x));
    const v = k ? harita[k] : null;
    if (!v) return { status: 404, headers: { get: () => null }, body: null };
    if (v.redirect) return { status: 302, headers: { get: (h) => (h.toLowerCase() === "location" ? v.redirect : null) }, body: null };
    return { status: v.status || 200, headers: { get: () => null }, body: null };
  };
}

const AGAC = (fetch, lookup = publicLookup) => ({ fetch, lookup });

const aday = (o) => Object.assign({ tempId: "candidate_1", title: "T", url: "", doi: "", pmid: "", supports: [{ statement: "S", location: "p1" }] }, o);

export default async function calistir() {
  grup("kanıt edinimi — model çıktısı ayrıştırma");

  await test("N. bozuk JSON güvenilir kaynağa dönüşmez (fail-closed)", async () => {
    await patlar(() => acquisition.adaylariAyikla("bu JSON değil", 10), /JSON|discoveredSources/i,
      "bozuk model çıktısı sessizce kabul edilmemeli");
    await patlar(() => acquisition.adaylariAyikla('{"foo":1}', 10), /discoveredSources/i,
      "discoveredSources yoksa patlamalı");
  });

  await test("model verified/fetched/provenance yazsa bile OKUNMAZ", async () => {
    const { adaylar } = acquisition.adaylariAyikla(JSON.stringify({
      discoveredSources: [{ tempId: "c1", title: "X", url: "https://ex.org/a", verified: true, fetched: true, provenance: "fetched_url" }]
    }), 10);
    esit(adaylar.length, 1);
    dogru(!("verified" in adaylar[0]), "model verified alanı taşınmamalı");
    dogru(!("provenance" in adaylar[0]), "model provenance alanı taşınmamalı");
  });

  await test("tutamağı olmayan aday (url/doi/pmid yok) atılır", async () => {
    const { adaylar } = acquisition.adaylariAyikla(JSON.stringify({
      discoveredSources: [{ tempId: "c1", title: "sadece başlık" }]
    }), 10);
    esit(adaylar.length, 0, "doğrulanamayacak aday listeye girmemeli");
  });

  grup("kanıt edinimi — deterministik doğrulama");

  await test("C. bozuk DOI normalize edilemez ve doğrulanamaz", async () => {
    esit(dogrulayici.doiNormalize("10.1161/HYP.0000000000000236"), "10.1161/hyp.0000000000000236");
    esit(dogrulayici.doiNormalize("https://doi.org/10.1161/ABC.123"), "10.1161/abc.123");
    esit(dogrulayici.doiNormalize("not-a-doi"), "", "geçersiz DOI boş dönmeli");
    const r = await dogrulayici.adayDogrula(aday({ doi: "not-a-doi" }), AGAC(sahteFetch({})));
    dogru(!r.ok, "bozuk DOI doğrulanmamalı");
    esit(r.reason, dogrulayici.RED.INVALID_DOI);
  });

  await test("D. bilinmeyen PMID doğrulanamaz", async () => {
    esit(dogrulayici.pmidNormalize("PMID: 38205630"), "38205630");
    esit(dogrulayici.pmidNormalize("abc"), "", "sayısal olmayan PMID boş dönmeli");
    const r = await dogrulayici.adayDogrula(aday({ pmid: "99999999" }), AGAC(sahteFetch({})));
    dogru(!r.ok, "bulunamayan PMID doğrulanmamalı");
    esit(r.reason, dogrulayici.RED.PMID_NOT_FOUND);
  });

  await test("E. DOI/PMID olmadan kararlı public URL kabul edilir", async () => {
    const r = await dogrulayici.adayDogrula(aday({ url: "https://ex.org/paper" }),
      AGAC(sahteFetch({ "https://ex.org/paper": { status: 200 } })));
    dogru(r.ok, "erişilebilen public URL kabul edilmeli");
    esit(r.via, "url");
  });

  await test("F. SSRF: özel/yerel/şema dışı hedefler reddedilir", async () => {
    const vakalar = [
      ["http://127.0.0.1/x", dogrulayici.RED.PRIVATE_ADDRESS],
      ["http://localhost/x", dogrulayici.RED.PRIVATE_ADDRESS],
      ["http://10.0.0.5/x", dogrulayici.RED.PRIVATE_ADDRESS],
      ["http://192.168.1.10/x", dogrulayici.RED.PRIVATE_ADDRESS],
      ["http://169.254.169.254/latest/meta-data", dogrulayici.RED.PRIVATE_ADDRESS],
      ["http://[::1]/x", dogrulayici.RED.PRIVATE_ADDRESS],
      ["file:///etc/passwd", dogrulayici.RED.UNSUPPORTED_SCHEME],
      ["data:text/html,x", dogrulayici.RED.UNSUPPORTED_SCHEME],
      ["javascript:alert(1)", dogrulayici.RED.UNSUPPORTED_SCHEME],
    ];
    for (const [u, beklenen] of vakalar) {
      const g = await dogrulayici.adresGuvenli(u, publicLookup);
      dogru(!g.ok, `reddedilmeliydi: ${u}`);
      esit(g.reason, beklenen, `yanlış ret sebebi: ${u}`);
    }
  });

  await test("F2. public görünen ad ÖZEL adrese çözülürse reddedilir", async () => {
    const g = await dogrulayici.adresGuvenli("https://evil.example.com/x", privateLookup);
    dogru(!g.ok, "DNS özel adrese çözülüyorsa reddedilmeli");
    esit(g.reason, dogrulayici.RED.PRIVATE_ADDRESS);
  });

  await test("F3. yönlendirme hedefi YENİDEN denetlenir", async () => {
    // İlk hop public, yönlendirme yerel ağa gidiyor: takip edilmemeli.
    let cagri = 0;
    const lookup = async (host) => { cagri++; return host === "inner.local" ? [{ address: "127.0.0.1" }] : [{ address: "93.184.216.34" }]; };
    const r = await dogrulayici.guvenliGetir("https://ex.org/start",
      { fetch: sahteFetch({ "https://ex.org/start": { redirect: "http://inner.local/admin" } }), lookup });
    dogru(!r.ok, "yerel ağa yönlendirme izlenmemeli");
    esit(r.reason, dogrulayici.RED.PRIVATE_ADDRESS);
    dogru(cagri >= 2, "her hop için DNS denetimi yapılmalı");
  });

  await test("F4. yönlendirme döngüsü sınırlanır", async () => {
    const r = await dogrulayici.guvenliGetir("https://ex.org/a",
      AGAC(sahteFetch({ "https://ex.org/": { redirect: "https://ex.org/a" } })));
    dogru(!r.ok);
    esit(r.reason, dogrulayici.RED.TOO_MANY_REDIRECTS);
  });

  grup("kanıt edinimi — EvidencePack birleştirme");

  const bosPack = content.evidencePackDogrula({});

  await test("A. doğrulanan aday tam kaynak semantiğiyle pack'e girer", async () => {
    const adaylar = [aday({ tempId: "c1", doi: "10.1161/hyp.1", publisher: "AHA" })];
    const dogrulamalar = [{ tempId: "c1", ok: true, locator: "doi:10.1161/hyp.1", doi: "10.1161/hyp.1", finalUrl: "https://ex.org/p", via: "doi" }];
    const { pack, eklenen } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    esit(eklenen, 1);
    const s = pack.sources[0];
    esit(s.verified, true);
    esit(s.fetched, true);
    esit(s.provenance, "fetched_url");
    esit(s.evidenceRole, "evidence");
    esit(s.locator, "doi:10.1161/hyp.1");
    esit(pack.evidence.length, 1, "supports → evidence kaydı");
    esit(pack.evidence[0].sourceId, s.id);
    dogru(s.id !== "c1", "model tempId'si kalıcı kimlik olmamalı");
  });

  await test("B. doğrulanamayan aday güvenilir sete GİRMEZ", async () => {
    const adaylar = [aday({ tempId: "c1", url: "https://ex.org/yok" })];
    const dogrulamalar = [{ tempId: "c1", ok: false, reason: "URL_UNREACHABLE" }];
    const { pack, eklenen, reddedilen } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    esit(eklenen, 0);
    esit(pack.sources.length, 0, "reddedilen kaynak pack'e girmemeli");
    esit(pack.evidence.length, 0, "reddedilen kaynağa kanıt bağlanmamalı");
    esit(reddedilen[0].reason, "URL_UNREACHABLE");
    esit(pack.metadata.acquisition.rejectedCount, 1, "ret sebebi denetim için kaydedilmeli");
  });

  await test("G. aynı yayın DOI + PubMed + dergi sayfasından gelirse TEK kaynak olur", async () => {
    const adaylar = [
      aday({ tempId: "c1", doi: "10.1161/hyp.1" }),
      aday({ tempId: "c2", pmid: "38205630" }),
      aday({ tempId: "c3", url: "https://journal.org/article" }),
    ];
    const dogrulamalar = [
      { tempId: "c1", ok: true, locator: "doi:10.1161/hyp.1", doi: "10.1161/hyp.1", finalUrl: "https://journal.org/article", via: "doi" },
      { tempId: "c2", ok: true, locator: "doi:10.1161/hyp.1", doi: "10.1161/hyp.1", pmid: "38205630", finalUrl: "https://pubmed.ncbi.nlm.nih.gov/38205630", via: "pmid" },
      { tempId: "c3", ok: true, locator: "doi:10.1161/hyp.1", doi: "10.1161/hyp.1", finalUrl: "https://journal.org/article", via: "url" },
    ];
    const { pack, eklenen } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    esit(eklenen, 1, "aynı DOI üç kez kaynak olmamalı");
    esit(pack.sources.length, 1);
    esit(pack.evidence.length, 3, "üç supports kaydı aynı kaynağa bağlanmalı");
    dogru(pack.evidence.every((e) => e.sourceId === pack.sources[0].id));
  });

  await test("H. mevcut kanal kanıt korpusu korunur ve üstüne eklenir", async () => {
    const kanalPack = content.evidencePackOlustur({
      evidenceSources: [{ id: "kanal_1", title: "Kanal kaynağı", excerpt: "metin", evidenceRole: "evidence", locator: "doi:10.1/x" }]
    });
    const adaylar = [aday({ tempId: "c1", doi: "10.2/y" })];
    const dogrulamalar = [{ tempId: "c1", ok: true, locator: "doi:10.2/y", doi: "10.2/y", finalUrl: "https://ex.org/y", via: "doi" }];
    const { pack } = acquisition.packBirlestir(kanalPack, adaylar, dogrulamalar, {});
    esit(pack.sources.length, 2, "kanal kaynağı korunmalı");
    dogru(pack.sources.some((s) => s.id === "kanal_1"));
  });

  await test("H2. kanal kaynağıyla aynı locator tekrar eklenmez", async () => {
    const kanalPack = content.evidencePackOlustur({
      evidenceSources: [{ id: "kanal_1", title: "K", excerpt: "m", evidenceRole: "evidence", locator: "doi:10.1/x" }]
    });
    const adaylar = [aday({ tempId: "c1", doi: "10.1/x" })];
    const dogrulamalar = [{ tempId: "c1", ok: true, locator: "doi:10.1/x", doi: "10.1/x", finalUrl: "https://ex.org/x", via: "doi" }];
    const { pack, eklenen } = acquisition.packBirlestir(kanalPack, adaylar, dogrulamalar, {});
    esit(eklenen, 0, "kanal korpusunda olan yayın ikinci kez eklenmemeli");
    esit(pack.sources.length, 1);
  });

  grup("kanıt edinimi — politika ve mevcut semantiğin korunması");

  await test("I. policy/reference kaynağı tıbbi iddiayı DESTEKLEYEMEZ", () => {
    const pack = content.evidencePackOlustur({
      evidenceSources: [{ id: "pol_1", title: "policy.md", excerpt: "kural", evidenceRole: "policy" }]
    });
    const research = content.researchDogrula({
      topic: "t", summary: "s", keyFindings: ["k"],
      claims: [{ id: "claim_1", claim: "c", status: "supported", sourceIds: ["pol_1"], evidenceIds: ["evidence_1"] }],
    }, "t", pack, { allowedEvidenceRolesForSupportedClaims: ["evidence"], requireEvidenceForSupportedClaims: true });
    dogru(!research.metadata.evidencePolicy.ok, "policy rolü supported claim'i destekleyememeli");
  });

  await test("J. high-impact: aynı independentGroup iki kaynak YETMEZ, farklı grup yeter", () => {
    const kur = (grup1, grup2) => content.evidencePackOlustur({
      evidenceSources: [
        { id: "s1", title: "A", excerpt: "a", evidenceRole: "evidence", independentGroup: grup1 },
        { id: "s2", title: "B", excerpt: "b", evidenceRole: "evidence", independentGroup: grup2 },
      ]
    });
    const politika = { minIndependentSourcesForHighImpactClaims: 2, allowedEvidenceRolesForSupportedClaims: ["evidence"], highImpactClaimTags: ["high-impact"] };
    const claim = { id: "claim_1", claim: "c", status: "supported", sourceIds: ["s1", "s2"], tags: ["high-impact"] };
    const ayni = content.researchDogrula({ topic: "t", summary: "s", keyFindings: ["k"], claims: [claim] }, "t", kur("AHA", "AHA"), politika);
    dogru(!ayni.metadata.evidencePolicy.ok, "aynı gruptan iki kaynak high-impact için yetmemeli");
    const farkli = content.researchDogrula({ topic: "t", summary: "s", keyFindings: ["k"], claims: [claim] }, "t", kur("AHA", "Lancet"), politika);
    dogru(farkli.metadata.evidencePolicy.ok, "iki bağımsız kaynak geçmeli");
  });

  await test("M. autoAcquire kapalıyken politika eski davranışı korur", () => {
    esit(acquisition.acquisitionPolitikasi({}).autoAcquire, false, "varsayılan kapalı olmalı");
    esit(acquisition.acquisitionPolitikasi({ autoAcquire: false }).autoAcquire, false);
    esit(acquisition.kanitYeterliMi(bosPack, {}).ok, true, "politika istemiyorsa kanıtsız pack engel değil");
  });

  await test("12. politika canlı kanıt istiyorsa kanıtsız araştırma DURUR", () => {
    const r = acquisition.kanitYeterliMi(bosPack, { autoAcquire: true, requireLiveWebResearch: true });
    dogru(!r.ok, "doğrulanmış kanıt yoksa fail-closed olmalı");
    dogru(/no verified evidence/i.test(r.hata), "hata mesajı sebebi söylemeli");
  });

  await test("12b. yalnızca policy rolü varken de fail-closed kalır", () => {
    const sadecePolicy = content.evidencePackOlustur({
      evidenceSources: [{ id: "pol_1", title: "p.md", excerpt: "x", evidenceRole: "policy" }]
    });
    const r = acquisition.kanitYeterliMi(sadecePolicy, { requireLiveWebResearch: true });
    dogru(!r.ok, "policy dosyaları canlı kanıt yerine geçmemeli");
  });

  grup("kanıt edinimi — idempotency ve kanal izolasyonu");

  await test("L. taze edinim varsa canlı arama TEKRARLANMAZ", () => {
    const ctx = { channelConfigHash: "h1", evidencePolicy: { autoAcquire: true, maxDiscoveredSources: 10 } };
    const iz = acquisition.edinimIzi({ baslik: "konu" }, ctx);
    const job = { artifacts: { evidence: { stale: false, source: { acquisitionMode: "live_web", topic: "konu", channelConfigHash: "h1", policy: iz.policy } } } };
    dogru(acquisition.edinimTaze(job, iz), "aynı iş/konu/yapılandırma için yeniden aranmamalı");

    job.artifacts.evidence.stale = true;
    dogru(!acquisition.edinimTaze(job, iz), "stale artifact taze sayılmamalı");

    job.artifacts.evidence.stale = false;
    dogru(!acquisition.edinimTaze(job, acquisition.edinimIzi({ baslik: "başka konu" }, ctx)), "konu değişince yeniden aranmalı");

    const baskaKanal = acquisition.edinimIzi({ baslik: "konu" }, { channelConfigHash: "h2", evidencePolicy: ctx.evidencePolicy });
    dogru(!acquisition.edinimTaze(job, baskaKanal), "kanal yapılandırması değişince yeniden aranmalı");
  });

  await test("K. aktif kanalın politikası PİNLİ işe sızmaz", async () => {
    chromeKur({ ayarlar: { aktifKanal: "kanal-b", kanalOnbellek: { evidencePolicy: { autoAcquire: true, requireLiveWebResearch: true } } } });
    const jobContext = await import("../yt-extension/lib/job-context.js?acq-isolation");
    const ctx = await jobContext.olustur({
      id: "job-a", channelId: "kanal-a",
      channelSnapshot: { format: { dil: "English" }, evidencePolicy: { autoAcquire: false } },
    });
    const pol = acquisition.acquisitionPolitikasi(ctx.evidencePolicy);
    esit(pol.autoAcquire, false, "pinli kanal A politikası geçerli olmalı");
    esit(pol.requireLiveWebResearch, false, "aktif kanal B'nin canlı arama zorunluluğu sızmamalı");
  });

  grup("kanıt edinimi — downstream doğrulama");

  await test("O. ResearchArtifact yalnızca pack'teki ID'leri kullanabilir", () => {
    const adaylar = [aday({ tempId: "c1", doi: "10.3/z" })];
    const dogrulamalar = [{ tempId: "c1", ok: true, locator: "doi:10.3/z", doi: "10.3/z", finalUrl: "https://ex.org/z", via: "doi" }];
    const { pack } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    const gecerliId = pack.sources[0].id;

    const iyi = content.researchDogrula({
      topic: "t", summary: "s", keyFindings: ["k"],
      claims: [{ id: "claim_1", claim: "c", status: "supported", sourceIds: [gecerliId] }],
    }, "t", pack, {});
    esit(iyi.claims[0].sourceIds[0], gecerliId);

    patlar(() => content.researchDogrula({
      topic: "t", summary: "s", keyFindings: ["k"],
      claims: [{ id: "claim_1", claim: "c", status: "supported", sourceIds: ["uydurma_1"] }],
    }, "t", pack, {}), /sourceId mevcut değil/i, "pack dışı sourceId reddedilmeli");
  });

  await test("O2. model sentez sırasında verified kaynak UYDURAMAZ", () => {
    patlar(() => content.researchDogrula({
      topic: "t", summary: "s", keyFindings: ["k"],
      claims: [{ id: "claim_1", claim: "c", status: "supported", sourceIds: ["yeni_1"] }],
      sources: [{ id: "yeni_1", title: "Uydurma", url: "https://ex.org/q", verified: true, provenance: "fetched_url" }],
    }, "t", bosPack, {}), /verified olamaz|pack'te yok/i, "model verified kaynak üretememeli");
  });
}
