// Yerel TTS (2026-11-13): GenAIPro yerine kullanıcının Masaüstü\tts klasöründeki Chatterbox motoru.
//
// Akış ARKA PLANDA, iş klasöründe dosyalarla yürür (uzantı her 30 sn durum sorar):
//   1) speak.py  → yerel-tts.mp3            (tts\.venv; Turbo EN / Multilingual diğer diller)
//   2) yerel-tts.mp3 → harici-ses.mp3       (dış ses yolunun dosya adı; montaj aynı)
//   3) ses_hizala.py (Whisper) → harici-ses.srt/.ozet.json/.metin.txt  (kelime zamanları)
//   4) harici-ses.kaynak.json {kaynak:"yerel-tts", metinHash}
// Bitince seslendirme adımının mevcut "dış ses" dalı dosyaları önbellekten anında alır.
// Durum: yerel-tts.durum.json {asama: sirada|ses|hizalama|bitti|hata, ...}.
// GPU tek: aynı anda tek üretim; kilit dosyası tts klasöründe (.ytp-kilit), iki kanal yardımcısı da görür.
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { spawn } = require("child_process");
const baseline = require("./baseline.js");

const VARSAYILAN_DIZIN = path.join(os.homedir(), "Desktop", "tts");
const WHISPER_PY = path.join(os.homedir(), ".ytp-whisper", "Scripts", "python.exe");
const KILIT_ESKIME_MS = 3 * 60 * 60 * 1000;

const hash = (s) => crypto.createHash("sha1").update(String(s).trim()).digest("hex").slice(0, 16);
const jsonOku = (y) => { try { return JSON.parse(fs.readFileSync(y, "utf8")); } catch (e) { return null; } };
const yaz = (y, v) => fs.writeFileSync(y, JSON.stringify(v, null, 2), "utf8");
const canli = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };

function kilitAl(dizin, sahip) {
  const y = path.join(dizin, ".ytp-kilit");
  const k = jsonOku(y);
  if (k && k.sahip !== sahip && canli(k.pid) && Date.now() - (k.zaman || 0) < KILIT_ESKIME_MS) return k;
  yaz(y, { sahip, pid: process.pid, zaman: Date.now() });
  return null;
}
function kilitBirak(dizin, sahip) {
  const y = path.join(dizin, ".ytp-kilit");
  const k = jsonOku(y);
  if (k && k.sahip === sahip) { try { fs.unlinkSync(y); } catch (e) {} }
}

function calistir(exe, args, cwd, satir) {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    let son = "";
    const oku = (d) => {
      const s = String(d); son = (son + s).slice(-2000);
      for (const l of s.split(/\r?\n/)) if (l.trim()) satir && satir(l);
    };
    p.stdout.on("data", oku); p.stderr.on("data", oku);
    p.on("error", reject);
    p.on("close", (kod) => (kod === 0 ? resolve(son) : reject(new Error(path.basename(args[1] || exe) + " çıkış " + kod + " — " + son.slice(-400)))));
  });
}

// Çalışan üretimler (bu yardımcı süreci içinde). Yardımcı yeniden başlarsa durum dosyası
// "ses/hizalama" kalır ama süreç yoktur → pid kontrolüyle yeniden başlatılır.
const calisan = new Map();

function durumOku(klasor) {
  return jsonOku(path.join(klasor, "yerel-tts.durum.json"));
}

// Başlat ya da durumu döndür (idempotent). girdi: {klasor, metin, ttsMetin, dil, ses, dizin, ayar}
function basla(girdi) {
  const { klasor } = girdi;
  if (!fs.existsSync(klasor)) throw new Error("yerel tts: iş klasörü yok: " + klasor);
  const dizin = girdi.dizin || VARSAYILAN_DIZIN;
  const py = path.join(dizin, ".venv", "Scripts", "python.exe");
  if (!fs.existsSync(path.join(dizin, "speak.py")) || !fs.existsSync(py)) throw new Error("yerel tts: " + dizin + " içinde speak.py / .venv yok");
  if (!fs.existsSync(WHISPER_PY)) throw new Error("yerel tts: Whisper ortamı yok (" + WHISPER_PY + ")");
  const metinHash = hash(girdi.metin);
  const durumYolu = path.join(klasor, "yerel-tts.durum.json");
  const d = jsonOku(durumYolu);
  if (d && d.metinHash === metinHash) {
    if (d.asama === "bitti") return d;
    if (["ses", "hizalama"].includes(d.asama) && (calisan.has(klasor) || canli(d.pid))) return d;
    if (d.asama === "hata" && !girdi.yeniden) return d;
  }
  if (calisan.has(klasor)) return d || { asama: "ses" };
  const sahip = klasor;
  const kilit = fs.existsSync(path.join(dizin, "local_service.py")) ? null : kilitAl(dizin, sahip);
  if (kilit) {
    const s = { asama: "sirada", metinHash, bekledigi: path.basename(kilit.sahip), zaman: Date.now() };
    yaz(durumYolu, s);
    baseline.yaz("tts_gpu_wait", { sonuc: "sirada" });
    return s;
  }
  const durum = { asama: "ses", metinHash, dil: girdi.dil, ses: girdi.ses, pid: process.pid, basladi: Date.now(), ilerleme: null };
  yaz(durumYolu, durum);
  const guncelle = (ek) => { Object.assign(durum, ek, { zaman: Date.now() }); yaz(durumYolu, durum); };
  const olcumId = crypto.randomBytes(8).toString("hex");
  const baslangic = Date.now();
  let asama = "ses", asamaBaslangic = baslangic;
  baseline.yaz("tts_start", { id: olcumId, karakter: String(girdi.metin).length });
  const is = (async () => {
    const ttsYolu = path.join(klasor, "yerel-tts.metin.txt");
    fs.writeFileSync(ttsYolu, girdi.ttsMetin || girdi.metin, "utf8");
    const mp3 = path.join(klasor, "yerel-tts.mp3");
    const a = girdi.ayar || {};
    const args = [path.join(dizin, "speak.py"), "-f", ttsYolu, "-o", mp3, "--lang", girdi.dil || "en"];
    if (girdi.ses) args.push("--voice", girdi.ses);
    for (const [k, bayrak] of [["temperature", "--temperature"], ["exaggeration", "--exaggeration"], ["cfg", "--cfg"]]) {
      if (Number.isFinite(Number(a[k]))) args.push(bayrak, String(a[k]));
    }
    let sonYaz = 0;
    await calistir(py, args, dizin, (l) => {
      const m = l.match(/^\s*\[(\d+)\/(\d+)\]/);
      if (m && Date.now() - sonYaz > 5000) { sonYaz = Date.now(); guncelle({ ilerleme: `${m[1]}/${m[2]}` }); baseline.yaz("tts_progress", { id: olcumId, ilerleme: Number(m[1]), toplam: Number(m[2]) }); }
    });
    if (!fs.existsSync(mp3)) throw new Error("yerel tts: ses dosyası oluşmadı");
    // Eski dış ses varsa silinmez, yanına kaldırılır.
    const ttsBitti = Date.now();
    const hedef = path.join(klasor, "harici-ses.mp3");
    for (const ad of fs.readdirSync(klasor)) {
      if (/^harici-ses\.(mp3|mpeg|wav|m4a)$/i.test(ad)) fs.renameSync(path.join(klasor, ad), path.join(klasor, ad + ".eski-" + Date.now()));
    }
    fs.renameSync(mp3, hedef);
    kilitBirak(dizin, sahip);
    guncelle({ asama: "hizalama", ilerleme: null, ttsDuvarSn: Math.round((ttsBitti - durum.basladi) / 100) / 10 });
    const hizalamaBasladi = Date.now();
    baseline.yaz("tts_stage_end", { id: olcumId, asama, sonuc: "ok", sureMs: Date.now() - asamaBaslangic });
    asama = "hizalama"; asamaBaslangic = Date.now();
    baseline.yaz("tts_stage_start", { id: olcumId, asama });
    const orijinal = String(girdi.metin).trim();
    const metinYolu = path.join(klasor, "harici-ses.metin.txt");
    fs.writeFileSync(metinYolu, orijinal, "utf8");
    const srt = path.join(klasor, "harici-ses.srt");
    const cikti = await calistir(WHISPER_PY, ["-I", path.join(__dirname, "ses_hizala.py"), hedef, metinYolu, srt, girdi.dil || "en", "small"], __dirname);
    const ozet = JSON.parse(String(cikti).trim().split(/\r?\n/).filter((x) => x.trim().startsWith("{")).pop());
    if (!ozet.ok) throw new Error("yerel tts: hizalama — " + (ozet.hata || "başarısız"));
    yaz(path.join(klasor, "harici-ses.ozet.json"), ozet);
    yaz(path.join(klasor, "harici-ses.kaynak.json"), { kaynak: "yerel-tts", metinHash, ses: girdi.ses, dil: girdi.dil, zaman: Date.now() });
    const bitti = Date.now();
    guncelle({ asama: "bitti", bitti, sure: ozet.sure, eslesme: ozet.eslesme, hizalamaSn: Math.round((bitti - hizalamaBasladi) / 100) / 10, toplamSn: Math.round((bitti - durum.basladi) / 100) / 10 });
    baseline.yaz("tts_stage_end", { id: olcumId, asama, sonuc: "ok", sureMs: Date.now() - asamaBaslangic });
    baseline.yaz("tts_end", { id: olcumId, sonuc: "ok", sureMs: Date.now() - baslangic, sesSn: ozet.sure, eslesme: ozet.eslesme });
  })().catch((e) => {
    baseline.yaz("tts_stage_end", { id: olcumId, asama, sonuc: "hata", sureMs: Date.now() - asamaBaslangic });
    baseline.yaz("tts_end", { id: olcumId, sonuc: "hata", sureMs: Date.now() - baslangic });
    guncelle({ asama: "hata", hata: String((e && e.message) || e).slice(0, 800) });
  })
    .finally(() => { calisan.delete(klasor); kilitBirak(dizin, sahip); });
  calisan.set(klasor, is);
  return durum;
}

// Dış ses yolu için: dosya yerel TTS'ten geldiyse ve metin değiştiyse eski sesi kullanma.
function uretimSuruyorMu(klasor) {
  return calisan.has(klasor);
}

function yerelTtsEskiMi(klasor, metin) {
  const k = jsonOku(path.join(klasor, "harici-ses.kaynak.json"));
  return !!(k && k.kaynak === "yerel-tts" && k.metinHash !== hash(metin));
}

module.exports = { uretimSuruyorMu, basla, durumOku, yerelTtsEskiMi, VARSAYILAN_DIZIN };
