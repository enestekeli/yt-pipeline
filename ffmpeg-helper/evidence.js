// Kaynak doğrulayıcı — modelin BULDUĞU adayları uygulamanın DOĞRULADIĞI yer.
//
// Neden helper'da: doğrulama ağ erişimi istiyor ve uzantı tarafında CORS/izin yüzeyi
// güvenilmez. Ağ işi zaten bu süreçte yapılıyor, ikinci bir ağ mimarisi kurulmuyor.
//
// TEHDİT MODELİ: URL'leri MODEL üretiyor. Yani bu uç, dikkatsiz yazılırsa yerel ağa
// istek atan bir SSRF vekiline dönüşür.
//
// DNS REBINDING (TOCTOU). "Önce çöz, sonra fetch(url)" YETMEZ: fetch hostname'i KENDİ
// DNS'iyle yeniden çözer ve saldırgan denetimindeki bir ad, denetim anında public bir
// IP, bağlantı anında 127.0.0.1 döndürebilir. Bu yüzden bağlantı doğrulanan IP'ye
// SABİTLENİYOR (http.request `lookup` kancası): denetlenen adres ile bağlanılan adres
// aynı olmak zorunda. Her yönlendirme hedefi için aynı döngü baştan işler.
//
// "Doğrulandı" ne demek DEĞİL: kodun bilimsel sonucu kanıtladığı anlamına gelmez.
// Yalnızca "bu locator/kaynak var ve gerçekten alındı" demektir.
"use strict";

const dns = require("dns").promises;
const net = require("net");
const http = require("http");
const https = require("https");

const RED = Object.freeze({
  UNSUPPORTED_SCHEME: "UNSUPPORTED_SCHEME",
  PRIVATE_ADDRESS: "PRIVATE_ADDRESS",
  URL_UNREACHABLE: "URL_UNREACHABLE",
  INVALID_DOI: "INVALID_DOI",
  PMID_NOT_FOUND: "PMID_NOT_FOUND",
  TOO_MANY_REDIRECTS: "TOO_MANY_REDIRECTS",
  TIMEOUT: "TIMEOUT",
  MALFORMED_SOURCE: "MALFORMED_SOURCE",
  DNS_FAIL: "DNS_FAIL",
});

const AZAMI_YONLENDIRME = 5;
const ZAMAN_ASIMI_MS = 12000;
const AZAMI_BAYT = 256 * 1024;

const RE_DOI = /^10\.\d{4,9}\/[-._;()/:a-z0-9<>[\]+]+$/i;

function doiNormalize(ham) {
  let s = String(ham == null ? "" : ham).trim();
  if (!s) return "";
  s = s.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").trim();
  s = s.replace(/[.,;)\]]+$/, "");
  return RE_DOI.test(s) ? s.toLowerCase() : "";
}

function pmidNormalize(ham) {
  const s = String(ham == null ? "" : ham).trim().replace(/^pmid:\s*/i, "");
  return /^\d{1,9}$/.test(s) ? String(Number(s)) : "";
}

function urlNormalize(ham) {
  let u;
  try { u = new URL(String(ham || "")); } catch { return ""; }
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) {
    if (/^(utm_|ref$|ref_|fbclid|gclid|source$)/i.test(k)) u.searchParams.delete(k);
  }
  u.protocol = u.protocol.toLowerCase();
  u.hostname = u.hostname.toLowerCase();
  return u.toString().replace(/\/$/, "");
}

// Bağımsızlık grubu için kayıt edilebilir alan adı. MODELDEN DEĞİL, doğrulanmış final
// URL'den türetiliyor (bkz. bagimsizlikGrubu).
function kokAlan(ham) {
  let u;
  try { u = new URL(String(ham || "")); } catch { return ""; }
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  const p = h.split(".");
  if (p.length <= 2) return h;
  // "nature.com", "ncbi.nlm.nih.gov" → son iki etiket çoğu durumda yeterli; ikinci
  // etiket ülke/kurum eki ise (co.uk, ac.uk, nih.gov) bir etiket daha alınır.
  const son2 = p.slice(-2).join(".");
  if (/^(co|ac|gov|org|net|com|edu)\.[a-z]{2}$/.test(son2) || /^(nlm\.)?nih\.gov$/.test(son2)) return p.slice(-3).join(".");
  return son2;
}

function ozelIpMi(ip) {
  const tur = net.isIP(ip);
  if (tur === 4) {
    const p = ip.split(".").map(Number);
    if (p[0] === 10) return true;
    if (p[0] === 127) return true;
    if (p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    if (p[0] >= 224) return true;
    return false;
  }
  if (tur === 6) {
    const a = ip.toLowerCase().replace(/^\[|\]$/g, "");
    if (a === "::1" || a === "::") return true;
    if (/^f[cd]/.test(a)) return true;
    if (/^fe80/.test(a)) return true;
    const m = a.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return ozelIpMi(m[1]);
    return false;
  }
  return false;
}

// Tek hop güvenlik denetimi. Dönen `ip`, BAĞLANTIDA KULLANILACAK adrestir — çağıran
// başka bir adrese bağlanırsa denetim boşa çıkar.
async function adresGuvenli(ham, cozucu = dns.lookup) {
  let u;
  try { u = new URL(String(ham || "")); } catch { return { ok: false, reason: RED.MALFORMED_SOURCE }; }
  if (!["http:", "https:"].includes(u.protocol)) return { ok: false, reason: RED.UNSUPPORTED_SCHEME };
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host) return { ok: false, reason: RED.MALFORMED_SOURCE };
  if (/^localhost$/i.test(host) || /\.localhost$/i.test(host)) return { ok: false, reason: RED.PRIVATE_ADDRESS };
  if (net.isIP(host)) {
    return ozelIpMi(host) ? { ok: false, reason: RED.PRIVATE_ADDRESS } : { ok: true, url: u.toString(), ip: host };
  }
  let adresler;
  try { adresler = await cozucu(host, { all: true }); }
  catch { return { ok: false, reason: RED.DNS_FAIL }; }
  const liste = Array.isArray(adresler) ? adresler : [adresler];
  if (!liste.length) return { ok: false, reason: RED.DNS_FAIL };
  const ipler = [];
  for (const a of liste) {
    const ip = typeof a === "string" ? a : (a && a.address);
    if (!ip || ozelIpMi(ip)) return { ok: false, reason: RED.PRIVATE_ADDRESS };
    ipler.push(ip);
  }
  // İlk doğrulanan adrese SABİTLENİYOR: bağlantı bu IP'ye kurulur, yeniden çözüm yok.
  return { ok: true, url: u.toString(), ip: ipler[0] };
}

// Tek HTTP isteği — bağlantı `ip`'ye SABİT. `lookup` kancası hostname'i yeniden
// çözdürmüyor; Host başlığı ve TLS SNI orijinal adla kalıyor (sanal host'lar çalışsın).
function varsayilanIstek(url, ip, secenek = {}) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch { return resolve({ hata: RED.MALFORMED_SOURCE }); }
    const mod = u.protocol === "https:" ? https : http;
    const zamanAsimi = Number(secenek.zamanAsimiMs || ZAMAN_ASIMI_MS);
    const istek = mod.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: u.port || (u.protocol === "https:" ? 443 : 80),
      path: u.pathname + u.search,
      method: "GET",
      headers: Object.assign(
        { "User-Agent": "yt-pipeline-evidence/1.0", "Accept": "text/html,application/json;q=0.9,*/*;q=0.8" },
        (secenek && secenek.basliklar) || {}),
      servername: u.hostname,
      lookup: (_host, opts, cb) => {
        const aile = net.isIP(ip);
        if (opts && opts.all) return cb(null, [{ address: ip, family: aile }]);
        return cb(null, ip, aile);
      },
      timeout: zamanAsimi,
    }, (res) => {
      const parcalar = [];
      let bayt = 0;
      const bitir = () => resolve({
        status: res.statusCode,
        location: res.headers && res.headers.location ? String(res.headers.location) : null,
        govde: Buffer.concat(parcalar).toString("utf8"),
      });
      res.on("data", (c) => {
        bayt += c.length;
        if (bayt <= AZAMI_BAYT) { parcalar.push(c); return; }
        // Gövde sınırı: sayfayı saklamıyoruz. ÖNCE çöz, SONRA kes: hatasız destroy'da ne "end"
        // ne "error" geliyor (ölçüldü, Node 24: 600 KB cevapta promise sonsuza dek askıda
        // kalıyordu, sıralı doğrulamada sonraki adaylar da hiç denenmiyordu).
        bitir();
        res.destroy();
      });
      res.on("end", bitir);
      res.on("error", bitir);
      res.on("close", bitir);
    });
    istek.on("timeout", () => { istek.destroy(); resolve({ hata: RED.TIMEOUT }); });
    istek.on("error", () => resolve({ hata: RED.URL_UNREACHABLE }));
    istek.end();
  });
}

// Yönlendirmeleri ELLE takip eder: her hop yeniden denetlenir ve her hop kendi
// doğrulanmış IP'sine sabitlenir.
async function guvenliGetir(ham, secenek = {}) {
  const cozucu = secenek.lookup || dns.lookup;
  const istekYap = secenek.istek || varsayilanIstek;
  const azamiYon = Number(secenek.azamiYonlendirme || AZAMI_YONLENDIRME);
  let hedef = ham;
  for (let hop = 0; hop <= azamiYon; hop++) {
    const g = await adresGuvenli(hedef, cozucu);
    if (!g.ok) return { ok: false, reason: g.reason };
    const r = await istekYap(g.url, g.ip, secenek);
    if (r.hata) return { ok: false, reason: r.hata };
    const kod = Number(r.status);
    if (kod >= 300 && kod < 400) {
      if (!r.location) return { ok: false, reason: RED.URL_UNREACHABLE };
      try { hedef = new URL(r.location, g.url).toString(); } catch { return { ok: false, reason: RED.MALFORMED_SOURCE }; }
      continue;
    }
    if (!(kod >= 200 && kod < 300)) return { ok: false, reason: RED.URL_UNREACHABLE, status: kod };
    return { ok: true, finalUrl: urlNormalize(g.url), status: kod, govde: String(r.govde || "") };
  }
  return { ok: false, reason: RED.TOO_MANY_REDIRECTS };
}

// Sayfadan DOI çıkarımı. PMID ve dergi sayfası aynı yayına işaret ediyorsa TEKİL kimlik
// buradan doğar — yoksa aynı makale iki ayrı "bağımsız kaynak" gibi sayılır ve
// high-impact kapısı sahte biçimde açılır.
function govdedenDoi(govde) {
  const s = String(govde || "");
  const desenler = [
    /<meta[^>]+name=["'](?:citation_doi|dc\.identifier|DC\.Identifier)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["'](?:citation_doi)["']/i,
    /data-doi=["']([^"']+)["']/i,
    /https?:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/[^\s"'<>]+)/i,
    /\bdoi:\s*(10\.\d{4,9}\/[^\s"'<>]+)/i,
  ];
  for (const re of desenler) {
    const m = s.match(re);
    const d = m ? doiNormalize(m[1]) : "";
    if (d) return d;
  }
  return "";
}

// HTTP 200 VARLIK KANITI DEĞİLDİR — smoke testte ölçüldü.
//
// Yayıncı sayfasını/PubMed HTML'ini kazımak iki yönden de yanlış sonuç veriyordu:
//   · doi.org yayıncıya yönlendiriyor, yayıncı bot duvarıyla 403 veriyor → GERÇEK DOI
//     reddediliyordu (yanlış negatif: meşru kanıt kaybı),
//   · PubMed hem gerçek hem OLMAYAN PMID için aynı 203 challenge sayfasını döndürüyordu
//     → uydurma PMID "doğrulanmış kanıt" oluyordu (yanlış pozitif: tam da bu özelliğin
//     önlemek için var olduğu şey).
// Bu yüzden DOI ve PMID artık YETKİLİ API'lerden ve GÖVDE doğrulanarak kontrol ediliyor.

// DOI → doi.org içerik pazarlığı (CSL JSON). Yayıncıya hiç gidilmiyor, bot duvarı yok.
async function doiDogrula(doi, secenek) {
  const r = await guvenliGetir("https://doi.org/" + encodeURI(doi), {
    ...secenek,
    basliklar: { Accept: "application/vnd.citationstyles.csl+json" },
  });
  if (!r.ok) return { ok: false, reason: r.reason === RED.URL_UNREACHABLE ? RED.INVALID_DOI : r.reason };
  let j;
  try { j = JSON.parse(r.govde); } catch { return { ok: false, reason: RED.INVALID_DOI }; }
  const donen = doiNormalize(j && (j.DOI || j.doi));
  if (!donen) return { ok: false, reason: RED.INVALID_DOI };
  return { ok: true, doi: donen, finalUrl: r.finalUrl, kayit: j };
}

// PMID → NCBI esummary (JSON). OLMAYAN id'ye de HTTP 200 dönüyor; ayrım gövdedeki
// `error` alanında. Kayıt ayrıca DOI taşıyor — crosswalk HTML kazımadan buradan çıkıyor.
async function pmidDogrula(pmid, secenek) {
  const r = await guvenliGetir(
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=" + encodeURIComponent(pmid),
    { ...secenek, basliklar: { Accept: "application/json" } });
  if (!r.ok) return { ok: false, reason: r.reason === RED.URL_UNREACHABLE ? RED.PMID_NOT_FOUND : r.reason };
  let j;
  try { j = JSON.parse(r.govde); } catch { return { ok: false, reason: RED.PMID_NOT_FOUND }; }
  const kayit = j && j.result && j.result[pmid];
  if (!kayit || kayit.error) return { ok: false, reason: RED.PMID_NOT_FOUND };
  const idler = Array.isArray(kayit.articleids) ? kayit.articleids : [];
  const doiKaydi = idler.find((x) => x && String(x.idtype).toLowerCase() === "doi");
  return { ok: true, doi: doiNormalize(doiKaydi && doiKaydi.value), finalUrl: "https://pubmed.ncbi.nlm.nih.gov/" + pmid, kayit };
}

// Tek aday → doğrulama sonucu. Öncelik: DOI → PMID → kararlı URL.
// PMID kaydından ve URL sayfasından DOI çıkarılır; bulunursa tekil kimlik DOI olur.
async function adayDogrula(aday, secenek = {}) {
  const tempId = String((aday && aday.tempId) || "").trim() || "candidate";
  const doi = doiNormalize(aday && (aday.doi || aday.DOI));
  const pmid = pmidNormalize(aday && aday.pmid);
  const hamUrl = String((aday && aday.url) || "").trim();
  const denenen = [];
  const sonuc = (ek) => Object.assign({ tempId, ok: true, doi, pmid }, ek);

  if (aday && (aday.doi || aday.DOI) && !doi) denenen.push(RED.INVALID_DOI);
  if (aday && aday.pmid && !pmid) denenen.push(RED.PMID_NOT_FOUND);

  if (doi) {
    const r = await doiDogrula(doi, secenek);
    if (r.ok) return sonuc({ doi: r.doi, locator: "doi:" + r.doi, finalUrl: r.finalUrl, via: "doi" });
    denenen.push(r.reason);
  }
  if (pmid) {
    const r = await pmidDogrula(pmid, secenek);
    if (r.ok) {
      const kayitDoi = doi || r.doi;
      return sonuc({ doi: kayitDoi, locator: kayitDoi ? "doi:" + kayitDoi : "pmid:" + pmid, finalUrl: r.finalUrl, via: "pmid" });
    }
    denenen.push(r.reason);
  }
  if (hamUrl) {
    const r = await guvenliGetir(hamUrl, secenek);
    if (r.ok) {
      const sayfaDoi = doi || govdedenDoi(r.govde);
      return sonuc({ doi: sayfaDoi, locator: sayfaDoi ? "doi:" + sayfaDoi : (pmid ? "pmid:" + pmid : r.finalUrl), finalUrl: r.finalUrl, via: "url" });
    }
    denenen.push(r.reason);
  }
  if (!doi && !pmid && !hamUrl) denenen.push(RED.MALFORMED_SOURCE);
  return { tempId, ok: false, reason: denenen[0] || RED.MALFORMED_SOURCE, denenen };
}

// Bağımsızlık grubu MODELDEN ALINMAZ. Bu alan high-impact claim'in "iki bağımsız kaynak"
// kapısını belirliyor; modelin aynı yayıncıyı iki farklı adla yazması kapıyı sahte biçimde
// açardı. Doğrulanmış veriden türetiliyor: DOI registrant öneki, yoksa final URL'nin
// kayıt edilebilir alan adı.
function bagimsizlikGrubu(dogrulama) {
  const doi = doiNormalize(dogrulama && dogrulama.doi);
  if (doi) return "doi-prefix:" + doi.split("/")[0];
  const alan = kokAlan(dogrulama && dogrulama.finalUrl);
  if (alan) return "domain:" + alan;
  return "unknown:" + String((dogrulama && dogrulama.tempId) || "");
}

async function hepsiniDogrula(adaylar, secenek = {}) {
  const liste = Array.isArray(adaylar) ? adaylar.slice(0, Number(secenek.azamiAday || 25)) : [];
  const out = [];
  for (const a of liste) {
    const r = await adayDogrula(a, secenek);
    if (r.ok) r.independentGroup = bagimsizlikGrubu(r);
    // Gövde çağırana GİTMEZ: sayfa içeriği kanıt değil ve iş durumunu şişirir.
    delete r.govde;
    out.push(r);
  }
  return out;
}

module.exports = {
  RED, doiNormalize, pmidNormalize, urlNormalize, kokAlan, ozelIpMi,
  adresGuvenli, guvenliGetir, govdedenDoi, bagimsizlikGrubu,
  doiDogrula, pmidDogrula, adayDogrula, hepsiniDogrula,
};
