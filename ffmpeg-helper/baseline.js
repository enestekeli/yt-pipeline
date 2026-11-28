// Faz 0: opt-in, içeriksiz, sınırlı ve üretimden bağımsız ölçüm.
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { performance, monitorEventLoopDelay } = require("perf_hooks");

const ALANLAR = new Set(["id", "asama", "sonuc", "sureMs", "kuyrukMs", "islemMs",
  "pid", "aktif", "bekleyen", "rss", "heap", "bosRam", "toplamRam", "cpuMs", "aralikMs",
  "eventLoopP95Ms", "status", "ilerleme", "toplam", "eslesme", "sesSn", "karakter", "dropped",
  "decodeMs","inferenceMs","alignMs","audioBytes"]);
const METIN = new Set(["id", "asama", "sonuc"]);
function satir(event, alanlar = {}) {
  const veri = { ts: new Date().toISOString(), event };
  for (const [k, v] of Object.entries(alanlar)) {
    if (!ALANLAR.has(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) veri[k] = v;
    if (METIN.has(k) && typeof v === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(v)) veri[k] = v;
  }
  return JSON.stringify(veri) + "\n";
}

function olustur({ etkin = false, dosya, maxBytes = 10 * 1024 * 1024, maxPending = 256 } = {}) {
  let zincir = Promise.resolve(), bekleyen = 0, bayt = 0, dropped = 0, kapali = false;
  function yaz(event, alanlar) {
    if (!etkin || kapali) return;
    try {
      if (bekleyen >= maxPending) { dropped++; return; }
      const metin = satir(event, { ...alanlar, ...(dropped ? { dropped } : {}) });
      const boyut = Buffer.byteLength(metin);
      if (bayt + boyut > maxBytes) { kapali = true; return; }
      dropped = 0; bayt += boyut; bekleyen++;
      zincir = zincir.then(async () => {
        await fs.promises.mkdir(path.dirname(dosya), { recursive: true });
        await fs.promises.appendFile(dosya, metin, { mode: 0o600 });
      }).catch(() => { kapali = true; }).finally(() => { bekleyen--; });
    } catch (e) { /* ölçüm üretimi engellemez */ }
  }
  return { yaz, flush: () => zincir, durum: () => ({ etkin, kapali, dropped, bayt }) };
}

const etkin = process.env.YTP_BASELINE === "1";
const port = String(process.env.PORT || "8765").replace(/[^0-9]/g, "");
const dosya = path.join(__dirname, "..", ".mcp", "baseline",
  "helper-" + port + "-" + process.pid + "-" + crypto.randomBytes(4).toString("hex") + ".jsonl");
const kayit = olustur({ etkin, dosya });
let timer;
function baslat() {
  if (!etkin || timer) return;
  try {
    const histogram = monitorEventLoopDelay({ resolution: 20 });
    histogram.enable();
    let cpu = process.cpuUsage(), once = performance.now();
    kayit.yaz("helper_start", { pid: process.pid, asama:"engine-phase6-v1" });
    timer = setInterval(() => {
      try {
        const simdi = performance.now(), fark = process.cpuUsage(cpu), mem = process.memoryUsage();
        cpu = process.cpuUsage(); 
        kayit.yaz("helper_sample", { pid: process.pid, rss: mem.rss, heap: mem.heapUsed,
          bosRam: os.freemem(), toplamRam: os.totalmem(), cpuMs: (fark.user + fark.system) / 1000,
          aralikMs: simdi - once, eventLoopP95Ms: histogram.percentile(95) / 1e6 });
        once = simdi; histogram.reset();
      } catch (e) {}
    }, 15000);
    timer.unref();
    console.log("[baseline] " + dosya);
  } catch (e) {}
}
function httpOlc(req, res, url) {
  if (!etkin) return;
  const rota = /^\/kanal\/[^/]+\/harici-ses$/.test(url) ? "harici_ses"
    : /^\/kanal\/[^/]+\/yerel-tts$/.test(url) ? "yerel_tts"
    : url === "/mcp/claude/komut" ? "mcp_komut"
    : /^\/mcp\/claude\/sonuc\/[^/]+$/.test(url) ? "mcp_sonuc" : null;
  if (!rota) return;
  const t = performance.now();
  let bitti = false;
  function bitir(sonuc) {
    if (bitti) return; bitti = true;
    kayit.yaz("http_end", { asama: rota, sonuc, sureMs: performance.now() - t, status: res.statusCode });
  }
  res.once("finish", () => bitir("finish"));
  res.once("close", () => bitir("close"));
}
module.exports = { olustur, satir, baslat, httpOlc, yaz: kayit.yaz, etkin };
