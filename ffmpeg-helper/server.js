// YT Pipeline — yerel FFmpeg montaj yardımcısı.
// Yalnızca Chrome extension origin'lerine oturum anahtarı verir. Medyalar tek büyük base64 JSON
// yerine ham dosya akışlarıyla ayrı ayrı yüklenir; montaj job başına kilitli ve idempotenttir.

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const PORT = parseInt(process.env.PORT || "8765", 10);
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";
const TOKEN = crypto.randomBytes(32).toString("hex");
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
const ENV_EXTENSION_ID = String(process.env.EXTENSION_ID || "").trim();
let bagliOrigin = /^[a-p]{32}$/.test(ENV_EXTENSION_ID) ? "chrome-extension://" + ENV_EXTENSION_ID : null;
// STRICT_ORIGIN=1 → yalnızca gerçek chrome-extension origin'i oturum anahtarı alabilir.
const KATI_ORIGIN = /^(1|true|evet)$/i.test(String(process.env.STRICT_ORIGIN || ""));
const MAKS_DOSYA = 64 * 1024 * 1024;
const MAKS_JSON = 2 * 1024 * 1024;

const INDIR = path.join(os.homedir(), "Downloads");
const CIKTI_DIR = fs.existsSync(INDIR) ? path.join(INDIR, "yt-pipeline") : path.join(__dirname, "cikti");
const YUKLEME_DIR = path.join(os.tmpdir(), "yt-pipeline-uploads");
fs.mkdirSync(CIKTI_DIR, { recursive: true });
fs.mkdirSync(YUKLEME_DIR, { recursive: true });

const aktifRenderlar = new Map();
const aktifYuklemeler = new Set();
const renderIlerlemesi = new Map(); // isId → { yuzde, sn, ts }

function ffmpegSurum() {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFMPEG, ["-version"]);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(null));
      p.on("close", (c) => resolve(c === 0 ? (out.split("\n")[0] || "ffmpeg").trim() : null));
    } catch (e) { resolve(null); }
  });
}

// NVENC (NVIDIA donanım hızlandırma) mevcut mu? Sonuç önbelleklenir; ilk başarılı
// tespitten sonra tekrar test edilmez. Süreç uzunca sürer (spawn), o yüzden bir kez.
let nvencCache = null;

// Encoder listesinde h264_nvenc görünmesi ÇALIŞTIĞI anlamına gelmez: ffmpeg NVENC destekli
// derlenmiş olsa bile makinede NVIDIA sürücüsü/CUDA runtime yoksa encoder açılmaz. Bu yüzden
// listeye bakmak yetmez, tek karelik gerçek bir encode denemesi yapılır.
function nvencListedeMi() {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFMPEG, ["-hide_banner", "-encoders"]);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(false));
      p.on("close", () => resolve(/h264_nvenc/.test(out)));
    } catch (e) { resolve(false); }
  });
}

function nvencDeneme() {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFMPEG, [
        "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=black:s=256x144:d=0.1",
        "-frames:v", "1", "-c:v", "h264_nvenc", "-f", "null", "-"
      ]);
      p.on("error", () => resolve(false));
      p.on("close", (c) => resolve(c === 0));
    } catch (e) { resolve(false); }
  });
}

async function nvencVarMi() {
  if (nvencCache !== null) return nvencCache;
  nvencCache = (await nvencListedeMi()) && (await nvencDeneme());
  if (!nvencCache) console.log("[encoder] NVENC kullanılamıyor → libx264 (CPU) kullanılacak.");
  return nvencCache;
}

function ffmpegCalistir(args, workdir, onIlerleme) {
  return new Promise((resolve, reject) => {
    let bitti = false;
    const p = spawn(FFMPEG, args, { cwd: workdir });
    let err = "";
    const zamanlayici = setTimeout(() => {
      if (bitti) return;
      try { p.kill(); } catch (e) {}
      bitir(new Error("ffmpeg 2 saat içinde tamamlanmadı"));
    }, 2 * 60 * 60 * 1000);
    const bitir = (hata) => {
      if (bitti) return;
      bitti = true;
      clearTimeout(zamanlayici);
      hata ? reject(hata) : resolve();
    };
    p.stderr.on("data", (d) => {
      const s = String(d);
      err += s;
      if (err.length > 20000) err = err.slice(-20000);
      if (onIlerleme) {
        const m = s.match(/time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})/);
        if (m) {
          const sn = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 100;
          onIlerleme(sn);
        }
      }
    });
    p.on("error", (e) => bitir(new Error("ffmpeg başlatılamadı: " + e.message + " (ffmpeg PATH'te mi?)")));
    p.on("close", (code) => code === 0 ? bitir() : bitir(new Error("ffmpeg hata (" + code + "):\n" + err.slice(-1500))));
  });
}

function ffprobeJson(dosya) {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFPROBE, ["-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", dosya]);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(null));
      p.on("close", (code) => {
        if (code !== 0) { resolve(null); return; }
        try { resolve(JSON.parse(out)); } catch (e) { resolve(null); }
      });
    } catch (e) { resolve(null); }
  });
}

async function ciktiDogrula(dosya) {
  try {
    const st = fs.statSync(dosya);
    if (!st.isFile() || st.size < 1024) return false;
    const j = await ffprobeJson(dosya);
    const turler = (j && j.streams || []).map((s) => s.codec_type);
    const sure = Number(j && j.format && j.format.duration);
    return turler.includes("video") && turler.includes("audio") && Number.isFinite(sure) && sure > 0;
  } catch (e) { return false; }
}

function sesSuresiOlc(dosya) {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", dosya]);
      let out = "";
      p.stdout.on("data", (d) => (out += d));
      p.on("error", () => resolve(0));
      p.on("close", () => { const s = parseFloat((out || "").trim()); resolve(Number.isFinite(s) && s > 0 ? s : 0); });
    } catch (e) { resolve(0); }
  });
}

function altyaziYolKacis(p) {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

const metaYolu = (isId) => path.join(YUKLEME_DIR, isId, "meta.json");
const isKlasoru = (isId) => path.join(YUKLEME_DIR, isId);
const gorselYolu = (isId, i) => path.join(isKlasoru(isId), "img_" + String(i).padStart(4, "0") + ".bin");
const sesYolu = (isId) => path.join(isKlasoru(isId), "ses.bin");
const isIdUret = (jobId) => crypto.createHash("sha256").update(String(jobId)).digest("hex").slice(0, 32);
const dosyaVar = (p) => { try { return fs.statSync(p).size > 0; } catch (e) { return false; } };

function metaOku(isId) {
  try { return JSON.parse(fs.readFileSync(metaYolu(isId), "utf8")); } catch (e) { return null; }
}

function metaYaz(isId, meta) {
  const klasor = isKlasoru(isId);
  fs.mkdirSync(klasor, { recursive: true });
  const gecici = path.join(klasor, "meta." + crypto.randomBytes(6).toString("hex") + ".tmp");
  fs.writeFileSync(gecici, JSON.stringify(meta), "utf8");
  const hedef = metaYolu(isId);
  try { if (fs.existsSync(hedef)) fs.rmSync(hedef, { force: true }); } catch (e) {}
  fs.renameSync(gecici, hedef);
}

// --- Render parmak izi ---
// Başarılı render sonrası iş klasörü (meta.json dahil) siliniyor. Bu yüzden "bu MP4 hangi
// girdilerle üretildi" bilgisi ÇIKTI klasöründe, MP4'ün yanında ayrı bir dosyada tutulur.
// Aksi halde sonraki istek eski SRT'yi boş görüp sağlam çıktıyı siler ve her şey yeniden yüklenir.
const ciktiMetaYolu = (isId) => path.join(CIKTI_DIR, "yt_" + isId + ".meta.json");

// Anahtar sırasından bağımsız, kararlı serileştirme — aynı ayar farklı sırayla gelirse
// parmak izi değişmesin.
function kararliJson(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(kararliJson).join(",") + "]";
  return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + kararliJson(v[k])).join(",") + "}";
}

function parmakIzi(gorselSayisi, srt, ayar) {
  return crypto.createHash("sha256").update(kararliJson({
    gorselSayisi: Number(gorselSayisi) || 0,
    srt: String(srt || ""),
    ayar: ayar || {}
  })).digest("hex");
}

function ciktiMetaOku(isId) {
  try { return JSON.parse(fs.readFileSync(ciktiMetaYolu(isId), "utf8")); } catch (e) { return null; }
}

function ciktiMetaYaz(isId, veri) {
  try { fs.writeFileSync(ciktiMetaYolu(isId), JSON.stringify(veri), "utf8"); } catch (e) {}
}

// Render ayarları uzaktan geliyor; sınırsız kabul edilirse `genislik: 100000` veya `fps: 10000`
// gibi bir değer makineyi kilitleyebilir. Aralık dışındaki her alan sessizce güvenli değere çekilir.
const NVENC_PRESETLERI = new Set(["p1", "p2", "p3", "p4", "p5", "p6", "p7"]);
const X264_PRESETLERI = new Set(["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"]);

// Seçilen encoder için geçerli preset'i verir; kullanıcının ayarı diğer encoder'a aitse
// varsayılana düşer. Böylece NVENC → CPU fallback'i geçersiz preset yüzünden patlamaz.
function presetSec(hw, istenen) {
  const p = String(istenen || "");
  if (hw) return NVENC_PRESETLERI.has(p) ? p : "p4";
  return X264_PRESETLERI.has(p) ? p : "veryfast";
}

function sayiSinirla(deger, min, max, varsayilan) {
  const n = Number(deger);
  if (!Number.isFinite(n)) return varsayilan;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function ayarlariSinirla(ham) {
  const a = Object.assign({}, ham || {});
  a.genislik = sayiSinirla(a.genislik, 256, 3840, 1920);
  a.yukseklik = sayiSinirla(a.yukseklik, 144, 2160, 1080);
  a.fps = sayiSinirla(a.fps, 10, 60, 30);
  a.crf = sayiSinirla(a.crf, 0, 51, 23);
  a.altyaziFontSize = sayiSinirla(a.altyaziFontSize, 8, 96, 16);
  const zh = Number(a.zoomHedef);
  a.zoomHedef = Number.isFinite(zh) ? Math.min(2, Math.max(1, zh)) : 1.4;
  const gs = Number(a.gecisSuresi);
  a.gecisSuresi = Number.isFinite(gs) ? Math.min(2, Math.max(0.1, gs)) : 0.7;
  // Preset ve altyazı stili doğrudan ffmpeg argümanına gidiyor; beyaz liste / karakter filtresi şart.
  // Preset'ler encoder'a ÖZGÜ: "p4" yalnızca NVENC'te, "veryfast" yalnızca libx264'te geçerli.
  // Tek listede toplamak, NVENC render sırasında düşüp CPU'ya geçildiğinde libx264'e "p4"
  // verilmesine ve fallback'in de patlamasına yol açıyordu. Geçerlilik encoder seçilirken
  // ayrıca kontrol edilir (bkz. presetSec); burada yalnızca tanınmayan değer atılır.
  if (!NVENC_PRESETLERI.has(String(a.preset || "")) && !X264_PRESETLERI.has(String(a.preset || ""))) delete a.preset;
  if (a.altyaziStil != null) {
    const temiz = String(a.altyaziStil).replace(/['"\\\r\n]/g, "").slice(0, 500);
    if (temiz) a.altyaziStil = temiz; else delete a.altyaziStil;
  }
  return a;
}

// Global render kuyruğu: job başına kilit vardı ama farklı job'lar aynı anda ağır ffmpeg
// süreçleri başlatabiliyordu. Aynı anda en fazla AZAMI_RENDER tanesi çalışır.
const AZAMI_RENDER = Math.max(1, sayiSinirla(process.env.MAX_RENDER, 1, 4, 1));
let calisanRender = 0;
const renderKuyrugu = [];

function renderSirasiAl() {
  if (calisanRender < AZAMI_RENDER) { calisanRender++; return Promise.resolve(); }
  return new Promise((resolve) => renderKuyrugu.push(resolve));
}

function renderSirasiBirak() {
  const sonraki = renderKuyrugu.shift();
  if (sonraki) sonraki();
  else calisanRender = Math.max(0, calisanRender - 1);
}

function yuklemeDurumu(isId, meta) {
  return {
    gorseller: Array.from({ length: meta.gorselSayisi }, (_, i) => dosyaVar(gorselYolu(isId, i))),
    ses: dosyaVar(sesYolu(isId))
  };
}

function jsonOku(req, limit = MAKS_JSON) {
  return new Promise((resolve, reject) => {
    const parcalar = [];
    let boyut = 0, bitti = false;
    const hata = (e) => { if (!bitti) { bitti = true; reject(e); } };
    req.on("data", (c) => {
      boyut += c.length;
      if (boyut > limit) { hata(new Error("JSON gövdesi çok büyük")); req.destroy(); return; }
      parcalar.push(c);
    });
    req.on("end", () => {
      if (bitti) return;
      try {
        const j = JSON.parse(Buffer.concat(parcalar).toString("utf8"));
        bitti = true;
        resolve(j);
      }
      catch (e) { hata(new Error("geçersiz JSON")); }
    });
    req.on("error", hata);
    req.on("aborted", () => hata(new Error("istek yarıda kesildi")));
  });
}

// İstek gövdesini bellekte toplamadan doğrudan geçici dosyaya aktarır ve atomik olarak yerine koyar.
function akisiDosyayaYaz(req, hedef, limit = MAKS_DOSYA) {
  return new Promise((resolve, reject) => {
    const gecici = hedef + "." + crypto.randomBytes(6).toString("hex") + ".upload";
    const out = fs.createWriteStream(gecici, { flags: "wx" });
    let boyut = 0, bitti = false;
    const temizle = () => { try { fs.rmSync(gecici, { force: true }); } catch (e) {} };
    const hata = (e) => {
      if (bitti) return;
      bitti = true;
      try { req.unpipe(out); } catch (x) {}
      out.destroy();
      temizle();
      reject(e);
    };
    req.on("data", (c) => {
      boyut += c.length;
      if (boyut > limit) hata(new Error("dosya çok büyük (>64 MB)"));
    });
    req.on("aborted", () => hata(new Error("yükleme yarıda kesildi")));
    req.on("error", hata);
    out.on("error", hata);
    out.on("finish", () => {
      if (bitti) return;
      if (!boyut) { hata(new Error("boş dosya")); return; }
      try {
        if (fs.existsSync(hedef)) fs.rmSync(hedef, { force: true });
        fs.renameSync(gecici, hedef);
        bitti = true;
        resolve(boyut);
      } catch (e) { hata(e); }
    });
    req.pipe(out);
  });
}

async function montajYap(isId, meta, geciciCikti) {
  const workdir = isKlasoru(isId);
  const ayar = meta.ayar || {};
  const W = Number(ayar.genislik) || 1280;
  const H = Number(ayar.yukseklik) || 720;
  const F = Number(ayar.fps) || 60;
  const zoomHedef = ayar.zoom === false ? 1.0 : (Number(ayar.zoomHedef) || 1.4);
  const artis = Math.max(0, zoomHedef - 1).toFixed(8);
  const sesP = sesYolu(isId);
  const sesSn = await sesSuresiOlc(sesP);
  if (!sesSn) throw new Error("ses süresi ölçülemedi");

  const inputArgs = [];
  const filtreler = [];
  const gorselSayisi = meta.gorselSayisi;
  const gecisAcik = ayar.gecis !== false && gorselSayisi > 1;
  const istenenGecisSn = Math.min(2, Math.max(0.1, Number(ayar.gecisSuresi) || 0.7));
  const sesKare = Math.max(gorselSayisi * 2, Math.ceil(sesSn * F));
  // Geçiş, komşu kliplerin üst üste binen bölümüdür. Kare bazında hesaplamak hem xfade
  // offset'lerini kararlı tutar hem de toplam görüntü süresinin ses süresini aşmamasını sağlar.
  const azamiGecisKare = Math.max(1, Math.floor((sesKare / gorselSayisi) * 0.4));
  const gecisKare = gecisAcik ? Math.min(Math.max(1, Math.round(istenenGecisSn * F)), azamiGecisKare) : 0;
  const gecisSn = gecisKare / F;
  const toplamKlipKare = sesKare + gecisKare * (gorselSayisi - 1);
  const tabanKare = Math.floor(toplamKlipKare / gorselSayisi);
  const fazlaKare = toplamKlipKare % gorselSayisi;
  const sureler = [];
  for (let i = 0; i < meta.gorselSayisi; i++) {
    const D = tabanKare + (i < fazlaKare ? 1 : 0);
    sureler.push(D / F);
    // Zoom `perspective` ile yapılır, `zoompan` ile DEĞİL.
    //
    // zoompan crop koordinatlarını tam piksele yuvarlar: kamera 2-3 kare yerinde durup sonra
    // 1 piksel sıçrar. 4x büyüt → 3x zoompan → küçült zinciri bunu azaltıyordu ama bitirmiyordu
    // (ölçüldü: ardışık kare PSNR'ı 35.2-41.7 dB arasında düzensiz — çukurlar sıçrama kareleri).
    // perspective kayan noktalı koordinat + cubic interpolasyonla alt piksel hareket üretir
    // (aynı ölçüm: 40.2-41.1 dB, 0.9 dB'lik dar bant = düzgün hareket) ve 4x süpersampling
    // gerekmediği için ~3.7x daha hızlıdır.
    //
    // Denenip ELENENLER: taban çözünürlüğü W*zoomHedef'e çıkarmak kaliteyi ölçülebilir şekilde
    // iyileştirmedi (+0.09 dB) ama süreyi %60 artırdı — sınırlayıcı olan taban değil,
    // perspective'in kendi resampler'ı. unsharp ile telafi PSNR'ı DÜŞÜRDÜ (aşırı vurgu).
    // format=gbrp, yuv420p'ye göre +0.74 dB veriyor; korunuyor.
    const kareBoleni = Math.max(1, D - 1);
    const z = "(1+" + artis + "*min(on/" + kareBoleni + "\\,1))";
    // Görsel gerçek, sabit FPS'li bir klip olarak açılır; perspective her karede yeni zoom
    // değeri hesaplayabilsin diye. (zoompan'da tersi gerekiyordu: TEK kare + d=D.)
    inputArgs.push("-loop", "1", "-framerate", String(F), "-t", (D / F).toFixed(9), "-i", gorselYolu(isId, i));

    // sense=source: verilen dört köşe KAYNAKTAKİ dikdörtgendir, hedefin köşelerine gerilir.
    // Zoom z arttıkça bu dikdörtgen merkeze doğru daralır → içeri zoom.
    const sol = "'(W-W/" + z + ")/2'", sag = "'(W+W/" + z + ")/2'";
    const ust = "'(H-H/" + z + ")/2'", alt = "'(H+H/" + z + ")/2'";
    const zoomFiltre = ayar.zoom === false ? "" :
      ",format=gbrp,perspective=" +
      "x0=" + sol + ":y0=" + ust + ":" +   // sol üst
      "x1=" + sag + ":y1=" + ust + ":" +   // sağ üst
      "x2=" + sol + ":y2=" + alt + ":" +   // sol alt
      "x3=" + sag + ":y3=" + alt +         // sağ alt
      ":sense=source:eval=frame:interpolation=cubic";

    filtreler.push(
      "[" + i + ":v]scale=" + W + ":" + H + ":force_original_aspect_ratio=increase:flags=lanczos," +
      "crop=" + W + ":" + H + ":x=(iw-ow)/2:y=(ih-oh)/2" +
      zoomFiltre +
      ",trim=end_frame=" + D + ",fps=" + F +
      ",setsar=1,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS[v" + i + "]"
    );
  }
  const sesIdx = meta.gorselSayisi;
  inputArgs.push("-i", sesP);
  if (gecisKare > 0) {
    let onceki = "v0";
    let birikenSn = sureler[0];
    for (let i = 1; i < gorselSayisi; i++) {
      const etiket = i === gorselSayisi - 1 ? "vcat" : "xf" + i;
      const offset = Math.max(0, birikenSn - gecisSn * i);
      filtreler.push(
        "[" + onceki + "][v" + i + "]xfade=transition=fade:duration=" + gecisSn.toFixed(6) +
        ":offset=" + offset.toFixed(6) + "[" + etiket + "]"
      );
      onceki = etiket;
      birikenSn += sureler[i];
    }
  } else if (gorselSayisi === 1) {
    filtreler.push("[v0]null[vcat]");
  } else {
    const concatGiris = Array.from({ length: gorselSayisi }, (_, i) => "[v" + i + "]").join("");
    filtreler.push(concatGiris + "concat=n=" + gorselSayisi + ":v=1:a=0[vcat]");
  }
  if (meta.srt && meta.srt.trim()) {
    const srtP = path.join(workdir, "altyazi.srt");
    fs.writeFileSync(srtP, meta.srt, "utf8");
    const varsayilanFontSize = Number(ayar.altyaziFontSize) || 16;
    const stil = ayar.altyaziStil || ("FontName=Arial,FontSize=" + varsayilanFontSize + ",Bold=1,PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=28");
    filtreler.push("[vcat]subtitles='" + altyaziYolKacis(srtP) + "':force_style='" + stil + "'[vout]");
  } else filtreler.push("[vcat]null[vout]");

  const filtreDosya = path.join(workdir, "filtre.txt");
  fs.writeFileSync(filtreDosya, filtreler.join(";\n"), "utf8");
  // Encoder seçimi: NVENC varsa donanım (5-10x hızlı, kalite kaybı yok görsel olarak).
  // Yoksa libx264 CPU. hwEncoderKapali=true olursa zorla CPU'ya düşer.
  const nvenc = ayar.hwEncoderKapali === true ? false : await nvencVarMi();
  const encoderArgs = (hw) => (hw
    ? ["-c:v", "h264_nvenc", "-preset", presetSec(true, ayar.preset), "-tune", "hq", "-rc", "vbr", "-cq", String(ayar.crf || 22), "-b:v", "0"]
    : ["-c:v", "libx264", "-preset", presetSec(false, ayar.preset), "-crf", String(ayar.crf || 23)]);
  const argsUret = (hw) => [
    "-y", ...inputArgs,
    "-filter_complex_script", filtreDosya,
    "-map", "[vout]", "-map", sesIdx + ":a",
    ...encoderArgs(hw),
    "-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-r", String(F), "-shortest",
    geciciCikti
  ];
  const ilerlemeCb = sesSn > 0 ? (gelenSn) => {
    const yuzde = Math.min(99, Math.round(gelenSn / sesSn * 100));
    renderIlerlemesi.set(isId, { yuzde, sn: gelenSn, ts: Date.now() });
  } : null;

  const t0 = Date.now();
  try {
    await ffmpegCalistir(argsUret(nvenc), workdir, ilerlemeCb);
  } catch (e) {
    // NVENC smoke testi geçse bile gerçek render sırasında (sürücü sıfırlanması, başka bir
    // süreç oturumları tüketmiş olabilir) düşebilir. Tüm montajı kaybetmek yerine CPU'ya düş.
    if (!nvenc) throw e;
    nvencCache = false;
    console.log("[encoder] NVENC render sırasında başarısız → libx264 ile yeniden deneniyor: " + String((e && e.message) || e));
    try { fs.rmSync(geciciCikti, { force: true }); } catch (e2) {}
    renderIlerlemesi.delete(isId);
    await ffmpegCalistir(argsUret(false), workdir, ilerlemeCb);
  }
  renderIlerlemesi.delete(isId);
  return Date.now() - t0;
}

async function renderla(isId) {
  if (aktifRenderlar.has(isId)) return aktifRenderlar.get(isId);
  const islem = (async () => {
    const meta = metaOku(isId);
    if (!meta) throw new Error("montaj işi bulunamadı");
    const durum = yuklemeDurumu(isId, meta);
    if (!durum.ses || durum.gorseller.some((x) => !x)) throw new Error("medya yüklemeleri eksik");
    const cikti = path.join(CIKTI_DIR, meta.dosyaAdi);
    const izi = parmakIzi(meta.gorselSayisi, meta.srt, meta.ayar);
    // Yalnızca parmak izi TUTUYORSA yeniden kullan. İzi bilinmeyen eski çıktılar yeniden render edilir.
    const oncekiCiktiMeta = ciktiMetaOku(isId);
    if (oncekiCiktiMeta && oncekiCiktiMeta.izi === izi && (await ciktiDogrula(cikti))) {
      return { dosya: cikti, sure_ms: 0, yenidenKullanildi: true };
    }

    const geciciCikti = cikti + "." + isId.slice(0, 8) + ".part.mp4";
    try { fs.rmSync(geciciCikti, { force: true }); } catch (e) {}
    // Global kuyruk: sıra gelene kadar bekle, ffmpeg süreçleri üst üste binmesin.
    await renderSirasiAl();
    let sure;
    try {
      sure = await montajYap(isId, meta, geciciCikti);
    } finally {
      renderSirasiBirak();
    }
    if (!(await ciktiDogrula(geciciCikti))) throw new Error("ffmpeg çıktı doğrulaması başarısız (video+ses bulunamadı)");
    try { fs.rmSync(cikti, { force: true }); } catch (e) {}
    fs.renameSync(geciciCikti, cikti); // doğrulanmış dosyayı tek atomik adımla görünür yap
    // Parmak izini MP4 görünür olduktan SONRA yaz — yarıda kalan render "geçerli" sayılmasın.
    ciktiMetaYaz(isId, { izi, jobId: meta.jobId, dosyaAdi: meta.dosyaAdi, uretildi: Date.now() });
    try { fs.rmSync(isKlasoru(isId), { recursive: true, force: true }); } catch (e) {}
    return { dosya: cikti, sure_ms: sure, yenidenKullanildi: false };
  })();
  aktifRenderlar.set(isId, islem);
  try { return await islem; }
  finally { aktifRenderlar.delete(isId); renderIlerlemesi.delete(isId); }
}

function izinliOrigin(req) {
  const origin = String(req.headers.origin || "");
  // Origin YOK: web sayfası DEĞİL (tarayıcı, web fetch'ine cross-origin Origin'i HER ZAMAN ekler).
  // Extension service worker'ın localhost fetch'i Origin göndermeyebilir → yerel/SW kabul et.
  if (!origin) return "*";
  // Origin VAR ama chrome-extension değil → web sayfası → reddet.
  if (!EXTENSION_ORIGIN.test(origin)) return null;
  // Başka bir extension'a kilitliyse reddet.
  if (bagliOrigin && origin !== bagliOrigin) return null;
  return origin;
}

function corsAyarla(req, res) {
  const origin = izinliOrigin(req);
  if (!origin) return null;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  return origin;
}

function tokenGecerli(req) {
  const gelen = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (gelen.length !== TOKEN.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(gelen), Buffer.from(TOKEN)); } catch (e) { return false; }
}

function cevap(res, status, govde) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(govde));
}

function eskiYuklemeleriTemizle() {
  const sinir = Date.now() - 48 * 60 * 60 * 1000;
  try {
    for (const ad of fs.readdirSync(YUKLEME_DIR)) {
      if (aktifRenderlar.has(ad)) continue;
      const p = path.join(YUKLEME_DIR, ad);
      try { if (fs.statSync(p).mtimeMs < sinir) fs.rmSync(p, { recursive: true, force: true }); } catch (e) {}
    }
  } catch (e) {}
}

const sunucu = http.createServer(async (req, res) => {
  const origin = corsAyarla(req, res);
  const url = (req.url || "").split("?")[0];
  try {
    if (req.method === "OPTIONS") {
      if (!origin) { cevap(res, 403, { ok: false, hata: "origin reddedildi" }); return; }
      res.writeHead(204); res.end(); return;
    }
    if (req.method === "GET" && url === "/health") {
      if (!origin) { cevap(res, 403, { ok: false, hata: "yalnızca Chrome extension erişebilir" }); return; }
      const surum = await ffmpegSurum();
      cevap(res, 200, { ok: true, ffmpeg: !!surum, surum, ciktiDir: CIKTI_DIR });
      return;
    }
    if (req.method === "GET" && url === "/session") {
      if (!origin) { cevap(res, 403, { ok: false, hata: "yalnızca Chrome extension erişebilir" }); return; }
      // Origin'siz istekler (curl, aynı makinedeki başka bir yerel süreç) da token alabiliyor.
      // Doğrulandı: Origin başlığı olmayan bir curl isteği geçerli token aldı ve render başlattı.
      // Sert engelleme VARSAYILAN DEĞİL, çünkü extension service worker'ının localhost fetch'inde
      // Origin gönderip göndermediği bu kurulumda doğrulanamadı; yanlış varsayım boru hattını
      // komple kırar. STRICT_ORIGIN=1 ile açılır (bkz. README).
      if (origin === "*") {
        if (KATI_ORIGIN) {
          cevap(res, 403, { ok: false, hata: "STRICT_ORIGIN açık: oturum anahtarı yalnızca chrome-extension origin'ine verilir" });
          return;
        }
        console.log("UYARI: Origin'siz isteğe oturum anahtarı verildi. Aynı makinedeki her yerel süreç bunu yapabilir.");
        console.log("  Extension çalıştığını doğruladıktan sonra STRICT_ORIGIN=1 ile kapatabilirsin.");
      }
      // EXTENSION_ID verilmemişse ilk yetkili extension origin'ine kilitlenir. Bu bir zafiyettir:
      // makinedeki başka bir extension önce davranırsa helper'ı sahiplenebilir.
      if (!bagliOrigin && origin !== "*") {
        bagliOrigin = origin;
        console.log("Extension origin kilitlendi: " + bagliOrigin);
        if (!ENV_EXTENSION_ID) console.log("  UYARI: EXTENSION_ID verilmedi → ilk isteyen extension kilidi aldı. start.bat içinde ayarla.");
      }
      cevap(res, 200, { ok: true, token: TOKEN });
      return;
    }
    if (url.startsWith("/montaj/")) {
      if (req.headers.origin && !origin) { cevap(res, 403, { ok: false, hata: "origin reddedildi" }); return; }
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
    }

    if (req.method === "POST" && url === "/montaj/hazirla") {
      const veri = await jsonOku(req);
      const jobId = String(veri.jobId || "").trim();
      const gorselSayisi = Number(veri.gorselSayisi);
      if (!jobId || !Number.isInteger(gorselSayisi) || gorselSayisi < 1 || gorselSayisi > 250) throw new Error("jobId/görsel sayısı geçersiz");
      const isId = isIdUret(jobId);
      // Ayarları aralığa çek — parmak izi de sınırlanmış değerlerden hesaplanmalı ki
      // aynı istek her seferinde aynı izi üretsin.
      veri.ayar = ayarlariSinirla(veri.ayar);
      // Çıktı adı job'un SHA-256 kimliğinden gelir; iki farklı job aynı kullanıcı dosya adını verse bile
      // birbirinin geçerli çıktısını yeniden kullanamaz veya üzerine yazamaz.
      const dosyaAdi = "yt_" + isId + ".mp4";
      const cikti = path.join(CIKTI_DIR, dosyaAdi);
      let meta = metaOku(isId);
      if (await ciktiDogrula(cikti)) {
        // Girdiler (görsel sayısı + SRT + ayarlar) aynıysa mevcut MP4'ü yeniden kullan.
        // Karşılaştırma çıktının yanındaki parmak izinden yapılır; iş klasörü silinmiş olabilir.
        const yeniIz = parmakIzi(gorselSayisi, veri.srt, veri.ayar);
        const ciktiMeta = ciktiMetaOku(isId);
        if (ciktiMeta && ciktiMeta.izi === yeniIz) {
          cevap(res, 200, { ok: true, tamam: true, dosya: cikti, sure_ms: 0, yenidenKullanildi: true });
          return;
        }
        // Eski MP4 SİLİNMEZ. Yeni render .part.mp4'e yapılır, ffprobe ile doğrulanır ve atomik
        // rename ile üzerine geçer. Burada silseydik yükleme veya render yarıda kalınca elde
        // hiçbir çıktı kalmazdı — sağlam bir videoyu, yerine yenisi geçeceği garanti olmadan atmak.
        console.log("[hazirla] render girdileri değişti → yeniden render yapılacak (mevcut MP4 yenisi doğrulanana kadar korunuyor).");
      }
      if (meta && meta.gorselSayisi !== gorselSayisi) {
        if (aktifRenderlar.has(isId)) throw new Error("montaj sürerken görsel sayısı değiştirilemez");
        fs.rmSync(isKlasoru(isId), { recursive: true, force: true });
        meta = null;
      }
      meta = Object.assign({}, meta || {}, {
        jobId, gorselSayisi, dosyaAdi,
        srt: String(veri.srt || ""), ayar: veri.ayar || {}, guncellendi: Date.now()
      });
      metaYaz(isId, meta);
      cevap(res, 200, { ok: true, tamam: false, isId, renderSuruyor: aktifRenderlar.has(isId), ...yuklemeDurumu(isId, meta) });
      return;
    }

    let m = url.match(/^\/montaj\/([a-f0-9]{32})\/gorsel\/(\d{1,3})$/);
    if (req.method === "POST" && m) {
      const isId = m[1], indeks = Number(m[2]), meta = metaOku(isId);
      if (!meta || indeks < 0 || indeks >= meta.gorselSayisi) throw new Error("montaj işi/görsel indeksi geçersiz");
      if (aktifRenderlar.has(isId)) { cevap(res, 409, { ok: false, hata: "render başladı" }); return; }
      const hedef = gorselYolu(isId, indeks);
      if (aktifYuklemeler.has(hedef)) { cevap(res, 409, { ok: false, hata: "yükleme zaten sürüyor" }); return; }
      aktifYuklemeler.add(hedef);
      try { const boyut = await akisiDosyayaYaz(req, hedef); cevap(res, 200, { ok: true, boyut }); }
      finally { aktifYuklemeler.delete(hedef); }
      return;
    }

    m = url.match(/^\/montaj\/([a-f0-9]{32})\/ses$/);
    if (req.method === "POST" && m) {
      const isId = m[1], meta = metaOku(isId);
      if (!meta) throw new Error("montaj işi bulunamadı");
      if (aktifRenderlar.has(isId)) { cevap(res, 409, { ok: false, hata: "render başladı" }); return; }
      const hedef = sesYolu(isId);
      if (aktifYuklemeler.has(hedef)) { cevap(res, 409, { ok: false, hata: "yükleme zaten sürüyor" }); return; }
      aktifYuklemeler.add(hedef);
      try { const boyut = await akisiDosyayaYaz(req, hedef); cevap(res, 200, { ok: true, boyut }); }
      finally { aktifYuklemeler.delete(hedef); }
      return;
    }

    m = url.match(/^\/montaj\/([a-f0-9]{32})\/ilerleme$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const prog = renderIlerlemesi.get(m[1]);
      cevap(res, 200, { ok: true, aktif: !!prog, yuzde: prog ? prog.yuzde : null, sn: prog ? prog.sn : null });
      return;
    }

    m = url.match(/^\/montaj\/([a-f0-9]{32})\/tamamla$/);
    if (req.method === "POST" && m) {
      const sonuc = await renderla(m[1]);
      cevap(res, 200, { ok: true, ...sonuc });
      return;
    }

    cevap(res, 404, { ok: false, hata: "bilinmeyen uç" });
  } catch (e) {
    console.error("[hata]", e.message);
    if (!res.headersSent && !res.destroyed) cevap(res, 500, { ok: false, hata: String((e && e.message) || e) });
  }
});

sunucu.on("error", (e) => {
  console.error("Sunucu başlatılamadı:", e.message);
  process.exitCode = 1;
});

sunucu.listen(PORT, "127.0.0.1", async () => {
  eskiYuklemeleriTemizle();
  const surum = await ffmpegSurum();
  console.log("YT Pipeline FFmpeg yardımcısı → http://127.0.0.1:" + PORT);
  console.log("Güvenlik: " + (bagliOrigin || "ilk chrome-extension origin'ine kilitlenecek") + " + geçici Bearer token");
  console.log("Çıktı klasörü: " + CIKTI_DIR);
  console.log(surum ? ("FFmpeg: " + surum) : "⚠️ FFmpeg BULUNAMADI — winget install Gyan.FFmpeg");
});

setInterval(eskiYuklemeleriTemizle, 60 * 60 * 1000).unref();
