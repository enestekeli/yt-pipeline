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

// Sahte istek katmanı. Gerçek `varsayilanIstek` gibi (url, ip) alır — böylece testler
// bağlantının DOĞRULANAN IP'ye sabitlendiğini de gözleyebiliyor.
function sahteIstek(harita, kayit = null) {
  return async (url, ip) => {
    if (kayit) kayit.push({ url, ip });
    const k = Object.keys(harita).find((x) => url.startsWith(x));
    const v = k ? harita[k] : null;
    if (!v) return { status: 404, location: null, govde: "" };
    if (v.redirect) return { status: 302, location: v.redirect, govde: "" };
    return { status: v.status || 200, location: null, govde: v.govde || "" };
  };
}

const AGAC = (istek, lookup = publicLookup) => ({ istek, lookup });

// Yetkili API taklitleri. DOI doi.org içerik pazarlığından (CSL JSON), PMID NCBI
// esummary'den doğrulanıyor — HTML kazıma yok (bkz. evidence.js "HTTP 200 varlık
// kanıtı değildir").
const doiUcu = (doi) => "https://doi.org/" + encodeURI(doi);
const doiCevabi = (doi) => ({ status: 200, govde: JSON.stringify({ DOI: doi, type: "journal-article" }) });
const pmidUcu = (id) => "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=" + id;
const pmidCevabi = (id, doi) => ({ status: 200, govde: JSON.stringify({
  result: { [id]: { uid: id, articleids: doi ? [{ idtype: "doi", value: doi }] : [] } } }) });

const aday = (o) => Object.assign({ tempId: "candidate_1", title: "T", url: "", doi: "", pmid: "", supports: [{ statement: "S", location: "p1" }] }, o);

// Helper istemcisi gerçek fetch kullanıyor; adım seviyesindeki testlerde /session ve
// /evidence/dogrula uçları taklit ediliyor. Dönen: eski fetch'i geri koyan fonksiyon.
function helperKur(sonuclar) {
  const eski = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    const govde = u.includes("/session") ? { ok: true, token: "t" } : { ok: true, sonuclar };
    return { ok: true, status: 200, json: async () => govde };
  };
  return () => { globalThis.fetch = eski; };
}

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
    const r = await dogrulayici.adayDogrula(aday({ doi: "not-a-doi" }), AGAC(sahteIstek({})));
    dogru(!r.ok, "bozuk DOI doğrulanmamalı");
    esit(r.reason, dogrulayici.RED.INVALID_DOI);
  });

  await test("D. bilinmeyen PMID doğrulanamaz", async () => {
    esit(dogrulayici.pmidNormalize("PMID: 38205630"), "38205630");
    esit(dogrulayici.pmidNormalize("abc"), "", "sayısal olmayan PMID boş dönmeli");
    const r = await dogrulayici.adayDogrula(aday({ pmid: "99999999" }), AGAC(sahteIstek({})));
    dogru(!r.ok, "bulunamayan PMID doğrulanmamalı");
    esit(r.reason, dogrulayici.RED.PMID_NOT_FOUND);

    // SMOKE TESTTE ÖLÇÜLDÜ: PubMed OLMAYAN id'ye de HTTP 200 dönüyor; ayrım yalnızca
    // gövdedeki `error` alanında. Durum koduna güvenmek uydurma PMID'yi kanıt yapardı.
    const esum = (id) => "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=" + id;
    const hayalet = await dogrulayici.adayDogrula(aday({ pmid: "999999999" }), AGAC(sahteIstek({
      [esum("999999999")]: { status: 200, govde: JSON.stringify({ result: { "999999999": { uid: "999999999", error: "cannot get document summary" } } }) },
    })));
    dogru(!hayalet.ok, "HTTP 200 + error alanı olan PMID KABUL EDİLMEMELİ");
    esit(hayalet.reason, dogrulayici.RED.PMID_NOT_FOUND);
  });

  await test("E. DOI/PMID olmadan kararlı public URL kabul edilir", async () => {
    const r = await dogrulayici.adayDogrula(aday({ url: "https://ex.org/paper" }),
      AGAC(sahteIstek({ "https://ex.org/paper": { status: 200 } })));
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
      { istek: sahteIstek({ "https://ex.org/start": { redirect: "http://inner.local/admin" } }), lookup });
    dogru(!r.ok, "yerel ağa yönlendirme izlenmemeli");
    esit(r.reason, dogrulayici.RED.PRIVATE_ADDRESS);
    dogru(cagri >= 2, "her hop için DNS denetimi yapılmalı");
  });

  await test("F4. yönlendirme döngüsü sınırlanır", async () => {
    const r = await dogrulayici.guvenliGetir("https://ex.org/a",
      AGAC(sahteIstek({ "https://ex.org/": { redirect: "https://ex.org/a" } })));
    dogru(!r.ok);
    esit(r.reason, dogrulayici.RED.TOO_MANY_REDIRECTS);
  });

  // DNS REBINDING (TOCTOU). "Çöz → doğrula → fetch(url)" yetmez: fetch hostname'i KENDİ
  // DNS'iyle yeniden çözer ve saldırgan ikinci çözümde 127.0.0.1 döndürebilir.
  // Bağlantı doğrulanan IP'ye sabitlenmeli; bu test bunu doğrudan gözlüyor.
  await test("F5. bağlantı DOĞRULANAN IP'ye sabitlenir (DNS rebinding)", async () => {
    let cozum = 0;
    const rebinding = async () => {
      cozum++;
      return cozum === 1 ? [{ address: "93.184.216.34" }] : [{ address: "127.0.0.1" }];
    };
    const kayit = [];
    const r = await dogrulayici.guvenliGetir("https://rebind.example/x",
      { istek: sahteIstek({ "https://rebind.example/x": { status: 200 } }, kayit), lookup: rebinding });
    dogru(r.ok, "ilk çözüm public olduğu için istek yapılmalı");
    esit(kayit.length, 1, "tek istek bekleniyor");
    esit(kayit[0].ip, "93.184.216.34", "bağlantı DOĞRULANAN IP'ye gitmeli, yeniden çözülmemeli");
    dogru(kayit[0].ip !== "127.0.0.1", "rebinding ile yerel adrese bağlanılmamalı");
  });

  await test("F6. çok adresli DNS'te TEK bir özel adres bile tümünü reddeder", async () => {
    const karisik = async () => [{ address: "93.184.216.34" }, { address: "127.0.0.1" }];
    const g = await dogrulayici.adresGuvenli("https://mixed.example/x", karisik);
    dogru(!g.ok, "adreslerden biri özelse kabul edilmemeli");
    esit(g.reason, dogrulayici.RED.PRIVATE_ADDRESS);
  });

  grup("kanıt edinimi — EvidencePack birleştirme");

  const bosPack = content.evidencePackDogrula({});

  await test("A. doğrulanan aday tam kaynak semantiğiyle pack'e girer", async () => {
    const adaylar = [aday({ tempId: "c1", doi: "10.1161/hyp.1", publisher: "AHA" })];
    const dogrulamalar = await dogrulayici.hepsiniDogrula(adaylar,
      AGAC(sahteIstek({ [doiUcu("10.1161/hyp.1")]: doiCevabi("10.1161/hyp.1") })));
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

  // Doğrulama sonuçları ELLE KURULMUYOR: gerçek hepsiniDogrula() çalıştırılıyor.
  // Elle kurulsaydı test yalnızca packBirlestir'i kanıtlardı; oysa asıl soru
  // "verifier PMID ve dergi sayfasından AYNI DOI'yi çıkarabiliyor mu" — çıkaramazsa
  // aynı makale iki ayrı kaynak olur ve high-impact bağımsızlık hesabı şişer.
  await test("G. aynı yayın DOI + PubMed + dergi sayfasından gelirse TEK kaynak olur (gerçek verifier)", async () => {
    const DOI = "10.1161/hyp.1";
    const ag = AGAC(sahteIstek({
      [doiUcu(DOI)]: doiCevabi(DOI),
      [pmidUcu("38205630")]: pmidCevabi("38205630", DOI),   // crosswalk: esummary DOI taşır
      "https://journal.org/article": { status: 200, govde: `<a href="https://doi.org/${DOI}">DOI</a>` },
    }));
    const adaylar = [
      aday({ tempId: "c1", doi: DOI }),
      aday({ tempId: "c2", pmid: "38205630" }),
      aday({ tempId: "c3", url: "https://journal.org/article" }),
    ];
    const dogrulamalar = await dogrulayici.hepsiniDogrula(adaylar, ag);
    dogru(dogrulamalar.every((d) => d.ok), "üç aday da doğrulanmalı");
    esit(dogrulamalar.map((d) => d.doi), [DOI, DOI, DOI], "PMID ve dergi sayfasından aynı DOI çıkarılmalı");

    const { pack, eklenen } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    esit(eklenen, 1, "aynı DOI üç kez kaynak olmamalı");
    esit(pack.sources.length, 1);
    esit(pack.evidence.length, 3, "üç supports kaydı aynı kaynağa bağlanmalı");
    dogru(pack.evidence.every((e) => e.sourceId === pack.sources[0].id));
  });

  await test("G2. DOI çıkarılamayan farklı yayınlar ayrı kaynak kalır", async () => {
    const ag = AGAC(sahteIstek({
      "https://a.org/x": { status: 200, govde: "doi yok" },
      "https://b.org/y": { status: 200, govde: "doi yok" },
    }));
    const adaylar = [aday({ tempId: "c1", url: "https://a.org/x" }), aday({ tempId: "c2", url: "https://b.org/y" })];
    const dogrulamalar = await dogrulayici.hepsiniDogrula(adaylar, ag);
    const { eklenen } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    esit(eklenen, 2, "farklı yayınlar birleştirilmemeli");
  });

  // independentGroup high-impact kapısını belirliyor. Model aynı yayıncıyı iki farklı
  // adla yazarsa ("AHA" / "American Heart Association") kapı sahte biçimde açılırdı.
  await test("A2. independentGroup MODELDEN alınmaz, doğrulanmış veriden türetilir", async () => {
    const ag = AGAC(sahteIstek({
      [doiUcu("10.1161/a")]: doiCevabi("10.1161/a"),
      [doiUcu("10.1161/b")]: doiCevabi("10.1161/b"),
    }));
    const adaylar = [
      aday({ tempId: "c1", doi: "10.1161/a", publisher: "AHA", independentGroup: "GRUP-1" }),
      aday({ tempId: "c2", doi: "10.1161/b", publisher: "American Heart Association", independentGroup: "GRUP-2" }),
    ];
    const dogrulamalar = await dogrulayici.hepsiniDogrula(adaylar, ag);
    const { pack } = acquisition.packBirlestir(bosPack, adaylar, dogrulamalar, {});
    esit(pack.sources.length, 2, "iki ayrı DOI iki kaynak olmalı");
    const gruplar = pack.sources.map((s) => s.independentGroup);
    dogru(!gruplar.includes("GRUP-1") && !gruplar.includes("GRUP-2"), "model independentGroup'u kullanılmamalı");
    dogru(!gruplar.includes("AHA"), "model publisher'ı grup olarak kullanılmamalı");
    esit(gruplar[0], gruplar[1], "aynı DOI registrant → AYNI bağımsızlık grubu");
    esit(gruplar[0], "doi-prefix:10.1161");
  });

  await test("A3. farklı registrant/alan → farklı bağımsızlık grubu", async () => {
    esit(dogrulayici.bagimsizlikGrubu({ doi: "10.1016/x" }), "doi-prefix:10.1016");
    esit(dogrulayici.bagimsizlikGrubu({ finalUrl: "https://www.nature.com/articles/x" }), "domain:nature.com");
    dogru(dogrulayici.bagimsizlikGrubu({ doi: "10.1161/a" }) !== dogrulayici.bagimsizlikGrubu({ doi: "10.1016/b" }),
      "farklı registrant farklı grup olmalı");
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

  // FAZ A CHECKPOINT'İ. edinimTaze() ancak DİSKE YAZILMIŞ bir artifact'ı görebilir.
  // Faz A ile Faz B arasında kayıt yoksa, worker uzun süren ResearchArtifact çağrısı
  // sırasında ölünce EvidencePack kaybolur ve sonraki tur canlı aramayı baştan yapar.
  // Bu test kaydın GERÇEKTEN ve Faz B'den ÖNCE olduğunu doğruluyor.
  await test("L2. Faz A bitince checkpoint DİSKE yazılır (Faz B'den önce)", async () => {
    chromeKur({ ayarlar: { ffmpeg: { port: 8765 } } });
    const geriAl = helperKur([{ tempId: "c1", ok: true, doi: "10.1161/hyp.9", locator: "doi:10.1161/hyp.9", finalUrl: "https://ex.org/p", via: "doi", independentGroup: "doi-prefix:10.1161" }]);
    const researchStep = await import("../yt-extension/steps/research-step.js?checkpoint");
    const sira = [];
    const job = { id: "acq-checkpoint", durum: "ARASTIRMA_YAPILIYOR", konu: "Konu", channelConfigHash: "h1" };
    const ctx = {
      channelConfigHash: "h1",
      evidenceSources: [],
      evidencePolicy: { autoAcquire: true, maxDiscoveredSources: 5 },
    };
    const adapter = {
      evidenceAcquire: async () => ({
        adaylar: [aday({ tempId: "c1", doi: "10.1161/hyp.9" })],
        searchNotes: [], uncertainties: [],
      }),
      researchYap: async (_k, _c, pack) => {
        sira.push("fazB");
        return {
          topic: "Konu", summary: "s", keyFindings: ["k"],
          claims: [{ id: "claim_1", claim: "c", status: "supported", sourceIds: [pack.sources[0].id] }],
        };
      },
    };
    await researchStep.calistir(job, {
      saglayiciCoz: async () => ({ saglayici: "claude", context: ctx, adapter }),
      saglayiciCalistir: async (sr, j, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
      sonrakiDurum: () => "ANLATI_HAZIRLANIYOR",
      state: { kaydet: async () => { sira.push("checkpoint"); } },
    });
    geriAl();
    esit(sira, ["checkpoint", "fazB"], "checkpoint Faz B'den ÖNCE yazılmalı");
    esit(job.artifacts.evidence.source.acquisitionMode, "live_web");
    dogru(acquisition.edinimTaze(job, acquisition.edinimIzi(job.konu, ctx)),
      "kaydedilen artifact sonraki turda taze sayılmalı — canlı arama tekrarlanmamalı");
  });

  await test("L3. checkpoint yazılamıyorsa edinim SESSİZ devam etmez", async () => {
    chromeKur({ ayarlar: { ffmpeg: { port: 8765 } } });
    const geriAl = helperKur([{ tempId: "c1", ok: true, doi: "10.1161/hyp.9", locator: "doi:10.1161/hyp.9", finalUrl: "https://ex.org/p", via: "doi", independentGroup: "doi-prefix:10.1161" }]);
    const researchStep = await import("../yt-extension/steps/research-step.js?no-state");
    const job = { id: "acq-nostate", durum: "ARASTIRMA_YAPILIYOR", konu: "Konu", channelConfigHash: "h1" };
    const ctx = { channelConfigHash: "h1", evidenceSources: [], evidencePolicy: { autoAcquire: true } };
    await patlar(() => researchStep.calistir(job, {
      saglayiciCoz: async () => ({
        saglayici: "claude", context: ctx,
        adapter: { evidenceAcquire: async () => ({ adaylar: [aday({ tempId: "c1", doi: "10.1161/hyp.9" })], searchNotes: [], uncertainties: [] }), researchYap: async () => ({}) },
      }),
      saglayiciCalistir: async (sr, j, opts) => ({ sonuc: await opts.calistir(sr.saglayici, sr.context, sr), saglayici: sr.saglayici, runtime: sr }),
      sonrakiDurum: () => "ANLATI_HAZIRLANIYOR",
    }), /state\.kaydet gerekli/, "checkpoint yapılamıyorsa açıkça patlamalı");
    geriAl();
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

  grup("kanıt sınırı — senaryo ve QC katmanı");

  // ÜRETİLEN GERÇEK METİNDE ÖLÇÜLDÜ: sistem tracker'da EMEKLİYE AYRILMIŞ isimlerle
  // (Arthur, Margaret) uydurma vaka üretti ve "üç haftada tansiyonu düzeldi" gibi sonuç
  // iddiaları yazdı; QC bunu DEVAM ile geçirdi. Kök sebep senaryo promptunun legacy
  // omurgasıydı — Research/Narrative gönderilse bile hemen arkasından eski kalıp
  // emrediliyordu. Bu testler o talimatların geri gelmesini engelliyor.
  await test("P1. senaryo promptu UYDURMA vaka lisansı vermez", async () => {
    const fs = await import("node:fs");
    const ham = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    const bas = ham.indexOf("  senaryo: {"), son = ham.indexOf("  baslik: {");
    const govde = ham.slice(bas, son);
    dogru(!/ZERO TO FOUR concrete stories/i.test(govde), "'0-4 uydurma hikaye' talimati kalmamali");
    dogru(!/a first name, an age if useful, one ordinary detail/i.test(govde), "isim+yas+detay kalibi kalmamali");
    dogru(/CASES COME FROM THE RESEARCH LAYER/i.test(govde), "vakalar research katmanindan gelmeli");
    dogru(/Never invent a first name/i.test(govde), "isim uydurma yasagi acik olmali");
  });

  await test("P2. senaryo promptunda sert kanıt sınırı var", async () => {
    const fs = await import("node:fs");
    const ham = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    const bas = ham.indexOf("  senaryo: {"), son = ham.indexOf("  baslik: {");
    const govde = ham.slice(bas, son);
    dogru(/EVIDENCE BOUNDARY/i.test(govde), "kanit siniri bolumu olmali");
    dogru(/supported" or "partially_supported/i.test(govde), "claim statusune baglanmali");
    dogru(!/\[KAYNAK\?\]/.test(govde), "legacy [KAYNAK?] isareti kalmamali");
    dogru(!/You have no way to check them here/i.test(govde), "legacy 'kontrol edemezsin' talimati kalmamali");
    dogru(!/credential .{0,40}WRITTEN FOR THIS TOPIC/i.test(govde), "konuya gore credential uydurma lisansi kalmamali");
  });

  await test("P3. QC girdi bloğu araştırma + kanıt + anlatıyı taşır", () => {
    const job = {
      research: { topic: "t", summary: "s", keyFindings: ["k"], claims: [{ id: "claim_1", claim: "c", status: "supported", sourceIds: ["source_1"], evidenceIds: [] }], sources: [], evidence: [], uncertainties: [] },
      narrative: { promise: "p", beats: [] },
      evidencePack: content.evidencePackDogrula({
        sources: [{ id: "source_1", title: "Kaynak", locator: "doi:10.1/x", evidenceRole: "evidence", verified: true, provenance: "fetched_url", fetched: true, independentGroup: "doi-prefix:10.1" }],
        evidence: [{ id: "evidence_1", sourceId: "source_1", statement: "bulgu" }],
      }),
    };
    const blok = content.qcGirdiBloku(job);
    dogru(blok.includes("###RESEARCH_ARTIFACT_COMPACT###"), "research QC'ye gitmeli");
    dogru(blok.includes("###EVIDENCE_PACK###"), "evidence pack QC'ye gitmeli");
    dogru(blok.includes("###NARRATIVE_ARTIFACT###"), "narrative QC'ye gitmeli");
    dogru(blok.includes("source_1") && blok.includes("doi:10.1/x"), "kaynak kimligi ve locator gorunmeli");
    dogru(/OUT OF BOUNDS/i.test(blok), "olgu siniri talimati olmali");
    esit(content.qcGirdiBloku({}), "", "artifact yoksa blok bos olmali");
  });

  await test("P4. QC promptu cümle düzeyinde olgu sınırını KRİTİK kapı yapar", async () => {
    chromeKur({ ayarlar: {} });
    const promptlar = await import("../yt-extension/lib/promptlar.js?qc-gate");
    const { VARSAYILAN } = promptlar;
    const p = await promptlar.al("geminiKontrol");
    dogru(p.includes("0. OLGU SINIRI"), "olgu siniri maddesi olmali");
    dogru(/CÜMLE CÜMLE/i.test(p), "cumle duzeyinde tarama istenmeli");
    dogru(/\[KRİTİK\]'tir/.test(p), "ihlal KRITIK olmali");
    dogru(/uydurulmu/i.test(p), "artifactte olmayan vaka uydurma sayilmali");
    // Şablon yer tutucuyu TAŞIR; değeri çağrı anında adapter dolduruyor (promptlar.doldur).
    dogru(p.includes("{kanitBloku}"), "sablon kanitBloku yer tutucusunu tasimali");
    esit(VARSAYILAN.geminiKontrol.yerTutucular.includes("{kanitBloku}"), true, "yer tutucu sozlesmede kayitli olmali");
  });

  // P1-P4 promptların İÇERİĞİNİ kanıtlıyor ama BAĞLANTIYI değil. Mutasyon testi bu
  // boşluğu gösterdi: quality-step'te `kanitBloku = ""` yapıldığında hiçbir test
  // kırılmıyordu. ES modül exportları salt-okunur olduğu için adapter çağrısına çalışma
  // anında giremiyoruz; repo bu sınıf sessiz sapma için kaynak taraması kullanıyor
  // (bkz. test/sozlesme.test.js) — aynı desen.
  await test("P5. kalite adımı kanıt bloğunu HER İKİ adapter'a da geçirir", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("yt-extension/steps/quality-step.js", "utf8");
    dogru(/const kanitBloku = content\.qcGirdiBloku\(job\)/.test(src),
      "kanit blogu job'dan uretilmeli (sabit bos string olmamali)");
    dogru(/gemini\.kontrolEt\(job\.senaryo, ctx, kanitBloku\)/.test(src),
      "gemini yoluna kanit blogu gecmeli");
    dogru(/kaliteKontrol\(job\.senaryo, ctx, kanitBloku\)/.test(src),
      "ortak adapter yoluna kanit blogu gecmeli");

    // Adapter sözleşmesi: üçüncü parametreyi gerçekten prompta koyuyor mu?
    for (const yol of ["yt-extension/adapters/claude.js", "yt-extension/adapters/gemini.js"]) {
      const a = fs.readFileSync(yol, "utf8");
      dogru(/\{ senaryo, kanitBloku \}/.test(a), yol + ": kanitBloku prompta doldurulmali");
    }
  });

  await test("P6. kanıt katmanı yoksa QC sessiz kalmaz", () => {
    esit(content.qcGirdiBloku({ senaryo: "metin" }), "",
      "research/evidencePack/narrative yoksa blok bos olmali — quality-step bunu uyari olarak loglar");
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

  await test("düz metin cevap net hata verir ve oturum beklemesine düşmez", async () => {
    const { adaylariAyikla } = await import("../yt-extension/lib/evidence-acquisition.js");
    const { hataSinifla, SINIF } = await import("../yt-extension/lib/orkestra.js");
    let mesaj = "";
    try { adaylariAyikla("Bu oturumda web araması yapamıyorum, kaynakları şuradan bulabilirsiniz."); } catch (e) { mesaj = e.message; }
    dogru(/düz metin/.test(mesaj) && /web araması kapalı olabilir/.test(mesaj), mesaj);
    dogru(mesaj.includes("«Bu oturumda"), "model cevabı operatöre görünür");
    esit(hataSinifla(mesaj), SINIF.GENEL);
  });

  await test("kanıt edinimi Claude isteğine web_search aracını ekler, diğer adımlar eklemez", async () => {
    const fs = await import("node:fs");
    const kod = fs.readFileSync("yt-extension/adapters/claude.js", "utf8");
    dogru(kod.includes('tools: webArama ? [{ type: "web_search_v0", name: "web_search" }] : []'), "ölçülen araç girdisi");
    const blok = kod.slice(kod.indexOf("export async function evidenceAcquire"), kod.indexOf("export async function researchYap"));
    esit((blok.match(/\{ webArama: true \}/g) || []).length, 2, "ilk istek + hatırlatma turu");
    esit((kod.match(/webArama: true/g) || []).length, 2, "başka adım web araması açmaz");
  });
}
