// Kaynak doğrulayıcı — modelin BULDUĞU adayları uygulamanın DOĞRULADIĞI yer.
//
// Neden helper'da: doğrulama ağ erişimi istiyor ve uzantı tarafında CORS/izin yüzeyi
// güvenilmez. Ağ işi zaten bu süreçte yapılıyor, ikinci bir ağ mimarisi kurulmuyor.
//
// TEHDİT MODELİ: URL'leri MODEL üretiyor. Yani bu uç, dikkatsiz yazılırsa yerel ağa
// istek atan bir SSRF vekiline dönüşür. Bu yüzden:
//   · yalnızca http/https,
//   · hostname DNS'te ÇÖZÜLÜP dönen IP'ler denetlenir (public görünen bir ad özel bir
//     adrese çözülebilir — yalnız metinsel kontrol yetmez),
//   · her yönlendirme hedefi aynı kurallardan YENİDEN geçer,
//   · zaman aşımı, azami yönlendirme ve azami indirilen bayt sınırlıdır.
//
// "Doğrulandı" ne demek DEĞİL: kodun bilimsel sonucu kanıtladığı anlamına gelmez.
// Yalnızca "bu locator/kaynak var ve gerçekten erişildi" demektir.
"use strict";

const dns = require("dns").promises;
const net = require("net");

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
const AZAMI_BAYT = 512 * 1024;

// DOI sözdizimi: 10.<registrant>/<suffix>. "doi:" ve doi.org öneki kırpılır.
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

// Yönlendirme/karşılaştırma için kararlı URL: şema+host küçük harf, izleme parametreleri
// ve fragment atılır. Aynı yayının farklı bağlantılarla iki kez kaynak olmasını engelliyor.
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

// Metinsel IP denetimi. Hostname bir IP ise doğrudan, değilse DNS sonucu için kullanılır.
function ozelIpMi(ip) {
  const tur = net.isIP(ip);
  if (tur === 4) {
    const p = ip.split(".").map(Number);
    if (p[0] === 10) return true;
    if (p[0] === 127) return true;
    if (p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;            // link-local
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true; // CGNAT
    if (p[0] >= 224) return true;                              // multicast + reserved
    return false;
  }
  if (tur === 6) {
    const a = ip.toLowerCase().replace(/^\[|\]$/g, "");
    if (a === "::1" || a === "::") return true;
    if (/^f[cd]/.test(a)) return true;   // unique local
    if (/^fe80/.test(a)) return true;    // link-local
    // IPv4-mapped (::ffff:10.0.0.1) içteki adrese göre değerlendirilir.
    const m = a.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return ozelIpMi(m[1]);
    return false;
  }
  return false;
}

// Tek hop güvenlik denetimi. DNS çözümü dahil — yalnız metin kontrolü yetmez, çünkü
// saldırgan kontrolündeki bir ad 127.0.0.1'e çözülebilir.
async function adresGuvenli(ham, cozucu = dns.lookup) {
  let u;
  try { u = new URL(String(ham || "")); } catch { return { ok: false, reason: RED.MALFORMED_SOURCE }; }
  if (!["http:", "https:"].includes(u.protocol)) return { ok: false, reason: RED.UNSUPPORTED_SCHEME };
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host) return { ok: false, reason: RED.MALFORMED_SOURCE };
  if (/^localhost$/i.test(host) || /\.localhost$/i.test(host)) return { ok: false, reason: RED.PRIVATE_ADDRESS };
  if (net.isIP(host)) {
    return ozelIpMi(host) ? { ok: false, reason: RED.PRIVATE_ADDRESS } : { ok: true, url: u.toString() };
  }
  let adresler;
  try { adresler = await cozucu(host, { all: true }); }
  catch { return { ok: false, reason: RED.DNS_FAIL }; }
  const liste = Array.isArray(adresler) ? adresler : [adresler];
  if (!liste.length) return { ok: false, reason: RED.DNS_FAIL };
  for (const a of liste) {
    const ip = typeof a === "string" ? a : (a && a.address);
    if (!ip || ozelIpMi(ip)) return { ok: false, reason: RED.PRIVATE_ADDRESS };
  }
  return { ok: true, url: u.toString() };
}

// Yönlendirmeleri ELLE takip eder: her hop yeniden denetlenmeli. fetch'in kendi
// redirect:"follow" davranışı ara hop'ları bize göstermez ve denetim delinir.
async function guvenliGetir(ham, secenek = {}) {
  const getir = secenek.fetch || globalThis.fetch;
  const cozucu = secenek.lookup || dns.lookup;
  const azamiYon = Number(secenek.azamiYonlendirme || AZAMI_YONLENDIRME);
  const zamanAsimi = Number(secenek.zamanAsimiMs || ZAMAN_ASIMI_MS);
  let hedef = ham;
  for (let hop = 0; hop <= azamiYon; hop++) {
    const g = await adresGuvenli(hedef, cozucu);
    if (!g.ok) return { ok: false, reason: g.reason };
    const kontrol = new AbortController();
    const t = setTimeout(() => kontrol.abort(), zamanAsimi);
    let r;
    try {
      r = await getir(g.url, { method: "GET", redirect: "manual", signal: kontrol.signal, headers: { "User-Agent": "yt-pipeline-evidence/1.0" } });
    } catch (e) {
      clearTimeout(t);
      return { ok: false, reason: (e && e.name === "AbortError") ? RED.TIMEOUT : RED.URL_UNREACHABLE };
    }
    clearTimeout(t);
    const kod = r.status;
    if (kod >= 300 && kod < 400) {
      const loc = r.headers && typeof r.headers.get === "function" ? r.headers.get("location") : null;
      if (!loc) return { ok: false, reason: RED.URL_UNREACHABLE };
      try { hedef = new URL(loc, g.url).toString(); } catch { return { ok: false, reason: RED.MALFORMED_SOURCE }; }
      continue;
    }
    if (kod < 200 || kod >= 400) return { ok: false, reason: RED.URL_UNREACHABLE, status: kod };
    // Gövde yalnızca sınırlı okunur: kanıt olarak sayfa içeriği saklanmıyor, varlık yeter.
    let bayt = 0;
    try {
      if (r.body && typeof r.body.getReader === "function") {
        const okuyucu = r.body.getReader();
        while (bayt < AZAMI_BAYT) {
          const { done, value } = await okuyucu.read();
          if (done) break;
          bayt += (value && value.length) || 0;
        }
        try { await okuyucu.cancel(); } catch {}
      }
    } catch { /* gövde okunamadı; varlık yine de doğrulandı */ }
    return { ok: true, finalUrl: urlNormalize(g.url), status: kod, bayt };
  }
  return { ok: false, reason: RED.TOO_MANY_REDIRECTS };
}

// Tek aday → doğrulama sonucu.
// Öncelik: DOI → PMID → kararlı URL. İlk başarılı olan locator'ı belirler.
async function adayDogrula(aday, secenek = {}) {
  const tempId = String((aday && aday.tempId) || "").trim() || "candidate";
  const doi = doiNormalize(aday && (aday.doi || aday.DOI));
  const pmid = pmidNormalize(aday && aday.pmid);
  const hamUrl = String((aday && aday.url) || "").trim();
  const denenen = [];

  if (aday && (aday.doi || aday.DOI) && !doi) denenen.push(RED.INVALID_DOI);
  if (aday && aday.pmid && !pmid) denenen.push(RED.PMID_NOT_FOUND);

  if (doi) {
    const r = await guvenliGetir("https://doi.org/" + encodeURI(doi), secenek);
    if (r.ok) return { tempId, ok: true, locator: "doi:" + doi, doi, pmid, finalUrl: r.finalUrl, via: "doi" };
    denenen.push(r.reason === RED.URL_UNREACHABLE ? RED.INVALID_DOI : r.reason);
  }
  if (pmid) {
    const r = await guvenliGetir("https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/", secenek);
    if (r.ok) return { tempId, ok: true, locator: "pmid:" + pmid, doi, pmid, finalUrl: r.finalUrl, via: "pmid" };
    denenen.push(r.reason === RED.URL_UNREACHABLE ? RED.PMID_NOT_FOUND : r.reason);
  }
  if (hamUrl) {
    const r = await guvenliGetir(hamUrl, secenek);
    if (r.ok) return { tempId, ok: true, locator: doi ? "doi:" + doi : (pmid ? "pmid:" + pmid : r.finalUrl), doi, pmid, finalUrl: r.finalUrl, via: "url" };
    denenen.push(r.reason);
  }
  if (!doi && !pmid && !hamUrl) denenen.push(RED.MALFORMED_SOURCE);
  return { tempId, ok: false, reason: denenen[0] || RED.MALFORMED_SOURCE, denenen };
}

async function hepsiniDogrula(adaylar, secenek = {}) {
  const liste = Array.isArray(adaylar) ? adaylar.slice(0, Number(secenek.azamiAday || 25)) : [];
  const out = [];
  for (const a of liste) out.push(await adayDogrula(a, secenek));   // sıralı: yerel ağa yük bindirmiyoruz
  return out;
}

module.exports = { RED, doiNormalize, pmidNormalize, urlNormalize, ozelIpMi, adresGuvenli, guvenliGetir, adayDogrula, hepsiniDogrula };
