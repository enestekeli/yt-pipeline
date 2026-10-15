// YT Pipeline — yerel FFmpeg montaj yardımcısı.
// Yalnızca Chrome extension origin'lerine oturum anahtarı verir. Medyalar tek büyük base64 JSON
// yerine ham dosya akışlarıyla ayrı ayrı yüklenir; montaj job başına kilitli ve idempotenttir.

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const kanal = require("./kanal.js");
const mcpKopruModul = require("./mcp-kopru.js");

// Kanal profillerinin kökü REPO KÖKÜ, çıktı klasörü değil. Sebep görünürlük: operatör
// projeyi açtığında kanal klasörünü orada görmeli (bkz. kanallar/OKUBENI.md). İçeriği
// .gitignore'da; repo boru hattıdır, kanal anlık görüntüsü değil.
const REPO_KOK = path.join(__dirname, "..");

const PORT = parseInt(process.env.PORT || "8765", 10);
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";
const TOKEN = crypto.randomBytes(32).toString("hex");
// Claude Code köprüsü (bkz. mcp-kopru.js): MCP sunucusunun anahtarı uzantınınkinden ayrı.
const MCP_ANAHTAR = crypto.randomBytes(32).toString("hex");
const mcpKopru = mcpKopruModul.kopruOlustur();
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;
const ENV_EXTENSION_ID = String(process.env.EXTENSION_ID || "").trim();
let bagliOrigin = /^[a-p]{32}$/.test(ENV_EXTENSION_ID) ? "chrome-extension://" + ENV_EXTENSION_ID : null;
// STRICT_ORIGIN=1 → yalnızca gerçek chrome-extension origin'i oturum anahtarı alabilir.
const KATI_ORIGIN = /^(1|true|evet)$/i.test(String(process.env.STRICT_ORIGIN || ""));
// Origin'siz kaç kez oturum anahtarı verildi. /health üzerinden okunuyor: STRICT_ORIGIN'i
// açmadan önce "extension Origin gönderiyor mu" sorusunun ÖLÇÜLMÜŞ cevabı gerekiyor.
let originsizOturum = 0;
const HW_ENCODER = process.platform === "darwin" ? "h264_videotoolbox" : "h264_nvenc";
const IZINLI_HOSTLAR = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const MAKS_DOSYA = 64 * 1024 * 1024;
const MAKS_JSON = 2 * 1024 * 1024;
// Timing algoritması sürümü: değişince önbellekteki eski MP4'ler geçersizleşir.
const TIMING_REV = 4;
const TIMING_SOURCE = {
  SEMANTIC_SCENE_PLAN: "semantic_scene_plan",
  SPEECH_AWARE_FALLBACK: "speech_aware_fallback",
  EQUAL_DISTRIBUTION: "equal_distribution"
};
// Saniye başına sabit zoom artışı: kısa sahnede hızlı, uzun sahnede ağır zoom — tempo tutarlı.
const ZOOM_HIZI = 0.02;
const ALTYAZI_PRESETLERI    = new Set(["classic", "youtube_bold", "documentary", "impact", "box", "minimal", "neon"]);
const ALTYAZI_ANIMASYONLARI = new Set(["none", "fade"]);
const ALTYAZI_MODLARI       = new Set(["phrase", "active_word"]);

const INDIR = path.join(os.homedir(), "Downloads");
const CIKTI_DIR = fs.existsSync(INDIR) ? path.join(INDIR, "yt-pipeline") : path.join(__dirname, "cikti");
const VARSAYILAN_YUKLEME_DIR = process.platform === "win32" ? "C:\\ytp" : path.join(os.tmpdir(), "yt-pipeline");
const YUKLEME_DIR = process.env.YUKLEME_DIR || VARSAYILAN_YUKLEME_DIR;
fs.mkdirSync(CIKTI_DIR, { recursive: true });
fs.mkdirSync(YUKLEME_DIR, { recursive: true });

const aktifRenderlar = new Map();
// isId → { kaynak, revizyon, scenePlanRedSebebi, girdiOzeti }. Zamanlamanın GERÇEKTE neye düştüğünü
// /tamamla cevabıyla uzantıya taşır; fallback zamanlamaya sessizce kayma buradan görünür olur.
const timingBilgisi = new Map();
const aktifYuklemeler = new Set();
const renderIlerlemesi = new Map(); // isId → { yuzde, sn, ts }
// İptal desteği: operatör render'ı yarıda kesip altyazı stilini değiştirmek isteyebiliyor.
// Süreçler isId başına tutulur (iki geçişli render aynı anda birden fazla ffmpeg açar).
const aktifSurecler = new Map();   // isId → Set<ChildProcess>
const iptalIstenenler = new Set(); // isId — kill'in kaza mı kasıt mı olduğunu ayırt eder

function surecKaydet(isId, p) {
  if (!isId) return;
  if (!aktifSurecler.has(isId)) aktifSurecler.set(isId, new Set());
  aktifSurecler.get(isId).add(p);
}
function surecSil(isId, p) {
  const s = isId && aktifSurecler.get(isId);
  if (!s) return;
  s.delete(p);
  if (!s.size) aktifSurecler.delete(isId);
}
// Render adımları arasında çağrılır: iptal istendiyse sıradaki ffmpeg hiç başlamasın.
function iptalKontrol(isId) {
  if (isId && iptalIstenenler.has(isId)) throw new Error("render iptal edildi");
}

// -filter_complex_script desteği: ilk çağrıda test edilir, sonuç cache'lenir.
let filterScriptCache = null;
async function filterScriptDestekliMi() {
  if (filterScriptCache !== null) return filterScriptCache;
  const testDosya = path.join(os.tmpdir(), "yt_fcs_test.txt");
  try {
    fs.writeFileSync(testDosya, "color=black:s=2x2[v]", "utf8");
    await new Promise((resolve, reject) => {
      const p = spawn(FFMPEG, [
        "-y", "-filter_complex_script", testDosya,
        "-map", "[v]", "-frames:v", "1", "-f", "null",
        process.platform === "win32" ? "NUL" : "/dev/null"
      ]);
      let err = "";
      p.stderr.on("data", (d) => (err += d));
      p.on("error", () => reject(new Error("spawn")));
      p.on("close", () => {
        // Sadece "Unrecognized option" → gerçekten desteklenmiyor.
        // Diğer hatalar (filtre sözdizimi vb.) → seçenek tanındı, destekleniyor.
        if (/Unrecognized option 'filter_complex_script'/i.test(err)) reject(new Error("desteklenmiyor"));
        else resolve();
      });
    });
    filterScriptCache = true;
  } catch (e) {
    filterScriptCache = false;
  }
  try { fs.rmSync(testDosya, { force: true }); } catch (e2) {}
  console.log("[ffmpeg] filter_complex_script: " + (filterScriptCache ? "✓ destekleniyor" : "✗ desteklenmiyor → büyük render iki geçiş kullanır"));
  return filterScriptCache;
}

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

// Dönen: { ok, sebep }. Sebep ffmpeg'in kendi stderr'ından gelir — eskiden atılıyordu ve
// "NVENC kullanılamıyor" satırı hiçbir şey açıklamıyordu. Oysa ffmpeg sebebi açıkça söylüyor:
// eski sürücü ("driver does not support the required nvenc API version"), oturum limiti,
// kartta encoder yokluğu vb. Render saatler sürdüğü için bu ayrım pahalı.
function nvencDeneme() {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFMPEG, [
        "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=black:s=256x144:d=0.1",
        "-frames:v", "1", "-c:v", "h264_nvenc", "-f", "null", "-"
      ]);
      let err = "";
      p.stderr.on("data", (d) => { err += d; if (err.length > 4000) err = err.slice(-4000); });
      p.on("error", (e) => resolve({ ok: false, sebep: "ffmpeg başlatılamadı: " + e.message }));
      p.on("close", (c) => {
        if (c === 0) { resolve({ ok: true, sebep: null }); return; }
        const satirlar = err.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        const satir = satirlar.length ? satirlar[satirlar.length - 1] : ("çıkış kodu " + c);
        resolve({ ok: false, sebep: satir });
      });
    } catch (e) { resolve({ ok: false, sebep: String((e && e.message) || e) }); }
  });
}

async function nvencVarMi() {
  if (nvencCache !== null) return nvencCache;
  if (!(await nvencListedeMi())) {
    nvencCache = false;
    console.log("[encoder] NVENC kullanılamıyor → libx264 (CPU). Sebep: bu ffmpeg derlemesinde h264_nvenc yok.");
    return nvencCache;
  }
  const deneme = await nvencDeneme();
  nvencCache = deneme.ok;
  if (!nvencCache) {
    console.log("[encoder] NVENC kullanılamıyor → libx264 (CPU). Sebep: " + deneme.sebep);
    console.log("          (h264_nvenc derlemede VAR ama açılamadı — genellikle NVIDIA sürücüsü eski.)");
  }
  return nvencCache;
}

// Python'u yalnızca test seslendirmesi için çalıştırır. Uzun-form metin 4000 kelimeye
// çıkabildiği için 10 dakika pay bırakıldı; edge-tts akış hâlinde yazıyor, bellek sorunu yok.
function pythonCalistir(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("python", args, { windowsHide: true });
    let out = "", err = "";
    const zamanlayici = setTimeout(() => { try { p.kill(); } catch (e) {} reject(new Error("tts: 10 dakikada tamamlanmadı")); }, 10 * 60 * 1000);
    p.stdout.on("data", (d) => { out += d; });
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", () => { clearTimeout(zamanlayici); reject(new Error("tts: python çalıştırılamadı — PATH'te python var mı?")); });
    p.on("close", (kod) => {
      clearTimeout(zamanlayici);
      if (kod === 0) resolve(out);
      else reject(new Error("tts: python çıkış kodu " + kod + " — " + (err || out).slice(0, 300)));
    });
  });
}

function ffmpegCalistir(args, workdir, onIlerleme, isId) {
  return new Promise((resolve, reject) => {
    let bitti = false;
    iptalKontrol(isId);
    const p = spawn(FFMPEG, args, { cwd: workdir });
    surecKaydet(isId, p);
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
      surecSil(isId, p);
      // Süreç iptal yüzünden öldüyse çıkış kodu hata gibi görünür; gerçek sebebi yaz.
      if (isId && iptalIstenenler.has(isId)) { reject(new Error("render iptal edildi")); return; }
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
      // codec_type + süre FFmpeg çıktı doğrulaması için yetiyordu; CapCut export doğrulaması
      // ayrıca çözünürlük ve fps istiyor (operatör export ayarını yanlış seçebiliyor).
      const p = spawn(FFPROBE, ["-v", "error", "-show_entries",
        "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", dosya]);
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

// --- Ses mastering (EBU R128) ---
// TTS çıktısı doğrudan AAC'ye giriyordu; hiçbir seviye işlemi yoktu. Videodan videoya
// yükseklik oynuyor ve tepe noktaları AAC kodlamasından sonra kırpabiliyor.
//
// İKİ GEÇİŞ kullanılır: önce dosya ölçülür, ölçüm ikinci geçişe verilir. Tek geçiş kör
// çalışır ve hedeften belirgin sapar; iki geçiş hedefe güvenilir biçimde yakınsar. "Tam
// tutturur" DEMEK YANLIŞ olur: ölçüm hassasiyeti, limiter ve dynamic normalizasyon yüzünden
// çıktı hedefin birkaç yüzde birinde oturur (gerçek ölçümde -14 hedefi için -13.95 LUFS).
// Süre değişmez — bu kritik,
// sum(klip süreleri) === sesSn değişmezi buna bağlı.
//
// `linear=true` bir İSTEK, garanti değil. FFmpeg yalnızca iki koşul birden sağlanırsa
// sabit kazanç uygular: kaynak LRA hedef LRA'yı aşmamalı VE gereken kazanç tepeyi hedef
// TP'nin üstüne çıkarmamalı. Sağlanmazsa sessizce DYNAMIC moda döner.
//
// Bizim materyalde linear pratikte İMKÂNSIZ: ölçülen tepe zaten -1.2 dBTP civarında,
// yani herhangi bir pozitif kazanç -1.5 hedefini aşıyor. Gerçek ölçüm (kanal sesi,
// -19.6 LUFS): mod Dynamic'e düşüyor. Etkisi ölçüldü — sabit kazanca göre sapma
// std 0.55 LU, %5-95 aralığı ~1.7 LU. TTS zaten sıkışık (LRA 4.4) olduğu için bu
// seviyede kazanç oynaması duyulmaz. Hangi modun uygulanacağı önceden hesaplanıp
// loglanır (bkz. linearMumkunMu), böylece varsayım değil ölçüm konuşur.
const SES_HEDEF_LUFS = -14;   // YouTube referans seviyesi
const SES_TEPE_DBTP = -1.5;   // AAC sonrası kırpmaya karşı pay
const SES_LRA = 11;           // konuşma için makul dinamik aralık

// Dönen: measured_* değerleri | null (ölçüm başarısızsa mastering atlanır, render sürer).
function sesOlc(dosya) {
  return new Promise((resolve) => {
    try {
      const p = spawn(FFMPEG, [
        "-hide_banner", "-i", dosya,
        "-af", `loudnorm=I=${SES_HEDEF_LUFS}:TP=${SES_TEPE_DBTP}:LRA=${SES_LRA}:print_format=json`,
        "-f", "null", "-"
      ]);
      let err = "";
      p.stderr.on("data", (d) => { err += d; if (err.length > 200000) err = err.slice(-200000); });
      p.on("error", () => resolve(null));
      p.on("close", () => {
        // JSON stderr'ın SONUNDA basılır; son süslü parantez bloğunu al.
        const bas = err.lastIndexOf("{");
        const son = err.lastIndexOf("}");
        if (bas < 0 || son <= bas) { resolve(null); return; }
        try {
          const j = JSON.parse(err.slice(bas, son + 1));
          const sayi = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
          const o = {
            I: sayi(j.input_i), TP: sayi(j.input_tp), LRA: sayi(j.input_lra),
            esik: sayi(j.input_thresh), ofset: sayi(j.target_offset)
          };
          // input_i "-inf" olabilir (tamamen sessiz dosya) — o durumda mastering anlamsız.
          resolve(Object.values(o).every((x) => x !== null) ? o : null);
        } catch (e) { resolve(null); }
      });
    } catch (e) { resolve(null); }
  });
}

// FFmpeg'in linear/dynamic kararını ÖNCEDEN verir — dokümandaki iki koşulun aynısı.
// Amaç tahmin değil görünürlük: render loguna hangi modun uygulanacağı yazılır.
function linearMumkunMu(olcum) {
  if (!olcum) return false;
  const lraUygun = olcum.LRA <= SES_LRA;
  const kazanc = SES_HEDEF_LUFS - olcum.I;         // hedefe çıkmak için gereken dB
  const tepeUygun = (olcum.TP + kazanc) <= SES_TEPE_DBTP;
  return lraUygun && tepeUygun;
}

function sesFiltresi(olcum) {
  if (!olcum) return null;
  return `loudnorm=I=${SES_HEDEF_LUFS}:TP=${SES_TEPE_DBTP}:LRA=${SES_LRA}` +
    `:measured_I=${olcum.I}:measured_TP=${olcum.TP}:measured_LRA=${olcum.LRA}` +
    `:measured_thresh=${olcum.esik}:offset=${olcum.ofset}:linear=true:print_format=summary`;
}

function altyaziYolKacis(p) {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

// ASS metin içindeki özel karakterleri kaçırır.
// libass'ta \\ literal backslash ANLAMINA GELMEZ; çiftlemek \N gibi kaçış dizilerini önlemiyor.
// MPV yaklaşımı (osd_libass.c): \ sonrasına U+2060 WORD JOINER ekle → dizi optik olarak bozulmaz
// ama libass \N/\n/\h/\{ dizilerini tanıyamaz. { } → override tag başlangıcı.
const WORD_JOINER = "⁠";
function assEscape(metin) {
  return String(metin || "")
    .replace(/\r\n|\r/g, "\n")
    .replace(/\\/g, "\\" + WORD_JOINER)  // \ + U+2060: libass \N/\n/\h kaçış dizisini kırar
    .replace(/\n/g, "\\N")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}");
}

// Saniyeyi ASS zaman formatına çevirir: H:MM:SS.cs (centisaniye, 2 hane).
function srtZamaniAss(sn) {
  // Önce MİLİSANİYEYE yuvarla: 5.42 ikili tabanda 5.4199999... ve doğrudan santisaniye
  // kırpması bunu 5.41 yapıyordu. Kayan nokta artığı kadar (10 ms) sapma, kelime vurgusu
  // gibi ince zamanlamada gerçek bir hata; değer neyse ASS'e o yazılmalı.
  const ms = Math.round(sn * 1000);
  const h  = Math.floor(ms / 3600000);
  const m  = Math.floor((ms % 3600000) / 60000);
  const s  = Math.floor((ms % 60000) / 1000);
  const cs = Math.floor((ms % 1000) / 10);
  return h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0") + "." + String(cs).padStart(2, "0");
}

// ASS stil tablosu — üst seviye sabit; test doğrudan Object.keys() ile kontrol eder.
// Renkler AABBGGRR (ASS): AA=alpha (00=opak, 80=yarı), BB=mavi, GG=yeşil, RR=kırmızı.
const ALTYAZI_STILLERI = {
  classic:      { fontName: "Arial", fontSize: 66, bold: -1, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 2, shadow: 0, alignment: 2, marginV: 150 },
  youtube_bold: { fontName: "Arial", fontSize: 56, bold: -1, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 4, shadow: 0, alignment: 2, marginV: 55 },
  documentary:  { fontName: "Arial", fontSize: 32, bold:  0, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 1, shadow: 1, alignment: 2, marginV: 40 },
  impact:       { fontName: "Arial", fontSize: 68, bold: -1, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 3, shadow: 0, alignment: 2, marginV: 55 },
  box:          { fontName: "Arial", fontSize: 44, bold:  0, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 3, outline: 0, shadow: 0, alignment: 2, marginV: 55 },
  minimal:      { fontName: "Arial", fontSize: 26, bold:  0, primaryColour: "&H00FFFFFF", outlineColour: "&H00000000", backColour: "&H80000000", borderStyle: 1, outline: 1, shadow: 1, alignment: 2, marginV: 35 },
  neon:         { fontName: "Arial", fontSize: 50, bold: -1, primaryColour: "&H0000FFFF", outlineColour: "&H00003C3C", backColour: "&H80000000", borderStyle: 1, outline: 3, shadow: 0, alignment: 2, marginV: 55 },
};

// Preset adından ASS stil parametrelerini döndürür. Bilinmeyen preset → classic.
function altyaziPresetStili(preset) {
  return ALTYAZI_STILLERI[preset] || ALTYAZI_STILLERI.classic;
}

function altyaziStilDegerleri(preset) {
  const st = altyaziPresetStili(preset);
  return {
    fontName: st.fontName,
    fontSize: st.fontSize,
    bold: st.bold,
    primaryColour: st.primaryColour,
    outlineColour: st.outlineColour,
    backColour: st.backColour,
    borderStyle: st.borderStyle,
    outline: st.outline,
    shadow: st.shadow,
    alignment: st.alignment,
    marginV: st.marginV
  };
}

// Cue metninde N. oluşumunu (olusum=0 → ilk) bulur; ASS sarı+kalın etiketleriyle sarar.
// Eşleşme: noktalama atılır, büyük/küçük harf duyarsız (Türkçe dahil).
// olusum parametresi tekrar eden kelimelerde doğru token'ı hedeflemek için şart.
function kelimeVurgula(metin, activeText, olusum) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9ğüşıöçâêî]/g, "");
  const hedef = norm(activeText);
  const n = (olusum == null) ? 0 : olusum;
  let sayac = 0;
  return metin.split(/(\s+)/).map((t) => {
    if (/^\s+$/.test(t)) return t;
    const esc = assEscape(t);
    if (norm(t) === hedef) {
      if (sayac++ === n) return "{\\1c&H0000FFFF&\\b1}" + esc + "{\\r}";
    }
    return esc;
  }).join("");
}

// active_word modu: her kelime vurgu aralığı için sıralı (örtüşmeyen) Dialogue satırları üretir.
// Cue metni ekranda sabit kalır; konuşulan kelime sarı+kalın olarak vurgulanır.
// Tekrar eden kelimelerde olusum sayacı doğru token'ın seçilmesini sağlar.
//
// ONCELEME (saniye): vurgu, kelime zamanından bu kadar ÖNCE başlar. Sıfırken vurgu sesin
// hep bir tık gerisinde kalıyor ve bunun iki birikimli sebebi var:
//   1. KARE KUANTALAMA — bir olay t anında başlasa bile ekranda ancak PTS'i t'yi GEÇEN ilk
//      karede görünür. 30 fps'te bu 0-33 ms arası, ortalama ~17 ms sistematik gecikme demek.
//   2. ALGISAL ÖNCELİK — karaoke tarzı vurguda göz, sesi duymadan hemen önce vurguyu görmek
//      ister; tam sıfır hizada "geriden geliyor" hissi verir (yayıncılıkta bilinen etki).
// Varsayılan 0,08 sn ikisini birlikte karşılar. Ayarla değiştirilebilir (kelimeOnceleme).
function activeWordDiyaloglar(cueler, kelimeZamanlari, fadeTag, onceleme = 0) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9ğüşıöçâêî]/g, "");
  const diyaloglar = [];
  for (const c of cueler) {
    const tamMetin = assEscape(c.metin);
    const cueBas   = srtZamaniAss(c.start);
    const cueSon   = srtZamaniAss(c.end);
    const cueKw    = kelimeZamanlari.filter((w) => w.end > c.start && w.start < c.end);
    if (!cueKw.length) {
      diyaloglar.push(`Dialogue: 0,${cueBas},${cueSon},Default,,0,0,0,,${fadeTag}${tamMetin}`);
      continue;
    }
    const olusumSayaci = new Map();
    let kursor = c.start;
    for (const kw of cueKw) {
      // Vurgu penceresi bir bütün olarak öne çekilir: kelimeler arası süreklilik korunur
      // (bir kelimenin bitişi sonrakinin başlangıcıdır), yalnızca hepsi birlikte kayar.
      // ms'ye yuvarla: 5.50-0.08 kayan noktada 5.4199... çıkıyor ve santisaniye kırpması
      // vurguyu bir 10 ms daha öne alıyordu — telafi miktarı ayarda ne yazıyorsa o olmalı.
      const ms = (v) => Number(v.toFixed(3));
      const kBas = Math.max(c.start, ms(kw.start - onceleme));
      const kSon = Math.min(c.end, Math.max(ms(kw.end - onceleme), ms(kw.start - onceleme) + 0.02));
      if (kBas >= kSon) continue;
      if (kursor < kBas - 0.001) {
        diyaloglar.push(`Dialogue: 0,${srtZamaniAss(kursor)},${srtZamaniAss(kBas)},Default,,0,0,0,,${fadeTag}${tamMetin}`);
      }
      const hedef = norm(kw.text);
      const olusum = olusumSayaci.get(hedef) ?? 0;
      olusumSayaci.set(hedef, olusum + 1);
      diyaloglar.push(`Dialogue: 0,${srtZamaniAss(kBas)},${srtZamaniAss(kSon)},Default,,0,0,0,,${fadeTag}${kelimeVurgula(c.metin, kw.text, olusum)}`);
      kursor = kSon;
    }
    if (kursor < c.end - 0.001) {
      diyaloglar.push(`Dialogue: 0,${srtZamaniAss(kursor)},${srtZamaniAss(c.end)},Default,,0,0,0,,${fadeTag}${tamMetin}`);
    }
  }
  return diyaloglar;
}

// SRT metnini + stil nesnesini alır, tam ASS dosyası içeriğini döndürür.
// Render sırasında türetilir; job'daki SRT asıl kaynak olarak korunur.
function srtToAss(srt, stili, genislik, yukseklik, kelimeZamanlari, kelimeOnceleme = 0) {
  const preset    = (stili && ALTYAZI_PRESETLERI.has(stili.preset)) ? stili.preset : "classic";
  const animation = (stili && stili.animation === "fade") ? "fade" : "none";
  const mode      = (stili && ALTYAZI_MODLARI.has(stili.mode)) ? stili.mode : "phrase";
  const st        = altyaziPresetStili(preset);
  // Kullanıcı override'ları: preset varsayılanının üzerine yazar.
  const fontSize      = (stili?.fontSize != null && Number.isFinite(Number(stili.fontSize))) ? Math.round(Number(stili.fontSize)) : st.fontSize;
  const primaryColour = (stili?.primaryColour && /^&H[0-9A-Fa-f]{8}$/.test(stili.primaryColour)) ? stili.primaryColour : st.primaryColour;
  // active_word'de her kelime segmenti ayrı event; kelime başına fade flicker yaratır → kapalı.
  const fadeTag   = (animation === "fade" && mode !== "active_word") ? "{\\fad(120,100)}" : "";
  const cueler    = srtParse(srt);
  if (!cueler.length) throw new Error("ASS: geçerli cue bulunamadı");

  const stilSatiri = "Style: Default," + [
    st.fontName, fontSize, primaryColour,
    "&H000000FF", st.outlineColour, st.backColour,
    st.bold, 0, 0, 0,        // Bold, Italic, Underline, StrikeOut
    100, 100, 0, 0,           // ScaleX, ScaleY, Spacing, Angle
    st.borderStyle, st.outline, st.shadow,
    st.alignment, 10, 10, st.marginV, 1  // MarginL, MarginR, MarginV, Encoding
  ].join(",");

  const satirlar = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: " + (genislik || 1920),
    "PlayResY: " + (yukseklik || 1080),
    "WrapStyle: 0",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    stilSatiri,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const kz = Array.isArray(kelimeZamanlari) && kelimeZamanlari.length ? kelimeZamanlari : null;
  const diyaloglar = (mode === "active_word" && kz)
    ? activeWordDiyaloglar(cueler, kz, fadeTag, Number(kelimeOnceleme) || 0)
    : cueler.map((c) => "Dialogue: 0," + srtZamaniAss(c.start) + "," + srtZamaniAss(c.end) + ",Default,,0,0,0,," + fadeTag + assEscape(c.metin));
  return satirlar.concat(diyaloglar).join("\n");
}

// --- CapCut motoru ------------------------------------------------------------
// İkinci render motoru. FFmpeg yolu aynen duruyor; CapCut yolu projeyi hazırlayıp operatörün
// Export'una bırakıyor (ayrıntı: capcut/taslak.js). Aynı iş 238,7 sn yerine 30 sn render
// ediliyor, karşılığında unattended çalışma kaybediliyor — seçim ayardan yapılıyor.
const evidenceDogrulayici = require("./evidence.js");
const capcutTaslak = require("./capcut/taslak.js");
const capcutExport = require("./capcut/export-izle.js");
const capcutAltyaziModulu = require("./capcut/altyazi.js");
// CapCut medyayı MUTLAK YOLLA referans veriyor ve uzantıya bakıyor: .bin yazarsak açmıyor.
// FFmpeg yolu .bin ile devam ediyor, iki motor aynı klasörü paylaşmıyor (isId farklı).
const capcutGorselYolu = (isId, i) => path.join(isKlasoru(isId), "img_" + String(i).padStart(4, "0") + ".jpg");
const capcutSesYolu = (isId) => path.join(isKlasoru(isId), "ses.mp3");
// Kimlik ve hazırlık izi hesapları HTTP katmanının dışında (capcut/kimlik.js): saf
// fonksiyonlar oldukları için doğrudan test edilebiliyorlar.
const capcutKimlik = require("./capcut/kimlik.js");
const capcutIsIdUret = capcutKimlik.isIdUret;
const capcutProjeAdi = capcutKimlik.projeAdi;
const capcutSurum = require("./capcut/surum.js");
const capcutStil = require("./capcut/stil.js");
const capcutKatalog = require("./capcut/katalog.js");
const capcutHazirlikIzi = capcutKimlik.hazirlikIzi;
// Export yoklamasının "dosya hâlâ yazılıyor" karşılaştırması için son gözlem (isId → {dosya,boyut}).
const capcutExportIzi = new Map();

// CapCut sahne zamanlaması. KRİTİK: süreleri extension'dan ALMIYORUZ, FFmpeg yolunun
// kullandığı timingPlani'den türetiyoruz. İki motorun ayrı zamanlama uygulaması olsaydı
// aynı iş iki motorda farklı sahne süreleriyle çıkardı ve scene plan'ın (kurgu zekâsı)
// yalnızca bir motorda çalışması riski doğardı. Motorlar "ne yapılacağını" ortak kaynaktan
// alıyor, yalnızca "nasıl render edileceği" farklı.
//
// FFmpeg tarafı ayrıca kare hassasiyetine yuvarlıyor (filtre grafiği kare sayısıyla
// çalışıyor); CapCut segment sınırlarını mikrosaniyeyle tuttuğu için buna gerek yok.
function capcutSahneleri(srt, gorselSayisi, sesSn, ayar, scenePlan, bilgi) {
  const a = ayar || {};
  const gecisHedef = Math.min(2, Math.max(0.1, Number(a.gecisSuresi) || 0.7));
  const gecisAcik = a.gecis !== false && gorselSayisi > 1;
  const plan = (gecisAcik && srt && srt.trim())
    ? timingPlani(srt, gorselSayisi, sesSn, gecisHedef, scenePlan || null, bilgi, a.minKlip)
    : { gecerli: false };
  // CapCut da FFmpeg ile AYNI zamanlayıcıyı kullanıyor, dolayısıyla aynı sessiz düşüş
  // riskini taşıyor: plan reddedilirse sahneler esitSure'ye kayıyor ve görseller
  // altyazıdan bağımsız yerleşiyor. Sebep çağırana taşınmazsa yalnızca konsolda kalır.
  if (bilgi && !bilgi.kaynak) bilgi.kaynak = plan.gecerli ? (plan.kaynak || TIMING_SOURCE.SPEECH_AWARE_FALLBACK) : TIMING_SOURCE.EQUAL_DISTRIBUTION;
  if (bilgi && !bilgi.revizyon) bilgi.revizyon = plan.timingRev || TIMING_REV;
  const zoomHedef = a.zoom === false ? 1 : (Number(a.zoomHedef) || 1.4);
  // zoomSon: sabit bitiş değeri varsa dinamik formülü atla (tüm karelere aynı zoom uygulanır).
  const zoomSonSabit = (a.zoom !== false && Number(a.zoomSon) > 1) ? Number(a.zoomSon) : null;
  const esitSure = sesSn / gorselSayisi;

  return Array.from({ length: gorselSayisi }, (_, i) => {
    const sure = plan.gecerli ? plan.targetOutputSureler[i] : esitSure;
    const sonGecis = plan.gecerli ? plan.gecisler[i + 1] : gecisHedef;
    return {
      sure,
      zoom: a.zoom === false ? null : { bas: 1, son: zoomSonSabit !== null ? zoomSonSabit : Math.min(zoomHedef, 1 + sure * ZOOM_HIZI) },
      gecis: (gecisAcik && i < gorselSayisi - 1) ? { sure: Number(sonGecis) || gecisHedef } : null,
    };
  });
}

// Altyazı segmentleri capcut/altyazi.js'te (saf, doğrudan test edilebilir). Burada yalnızca
// SRT ayrıştırılıp modüle veriliyor.
function capcutAltyazilari(srt, ayar) {
  const a = ayar || {};
  // Kapalıyken draft'a hiç metin parçası girmiyor; sahne zamanlaması SRT'den türemeye devam eder.
  if (a.altyaziStili && a.altyaziStili.kapali) return [];
  return capcutAltyaziModulu.altyaziSegmentleri(srtParse(srt || ""), {
    mod: (a.altyaziStili && a.altyaziStili.mode) || "phrase",
    kelimeZamanlari: a.kelimeZamanlari,
    kelimeOnceleme: a.kelimeOnceleme,
  });
}

const metaYolu = (isId) => path.join(YUKLEME_DIR, isId, "meta.json");
const isKlasoru = (isId) => path.join(YUKLEME_DIR, isId);
const gorselYolu = (isId, i) => path.join(isKlasoru(isId), "img_" + String(i).padStart(4, "0") + ".bin");
const sesYolu = (isId) => path.join(isKlasoru(isId), "ses.bin");
const isIdUret = (jobId) => crypto.createHash("sha256").update(String(jobId)).digest("hex").slice(0, 32);
const dosyaVar = (p) => { try { return fs.statSync(p).size > 0; } catch (e) { return false; } };

// MEDYA KİRASI. CapCut draft'ı görsellere/sese MUTLAK YOLLA bakıyor: yükleme klasörü
// silinirse operatörün elindeki proje sessizce bozulur (CapCut "medya bulunamadı" der,
// sebebi anlaşılmaz). FFmpeg yolunda böyle bir bağ yok — orada dosyalar render bitince
// zaten siliniyor.
//
// Bu yüzden CapCut işleri 48 saatlik genel temizlikten MUAF ve kendi kirası var. Kira her
// hazırlık ve her durum yoklamasında yenileniyor: akış işi hâlâ izliyorsa medya durur,
// operatör işi bıraktıysa kira dolar ve klasör normal şekilde temizlenir.
const CAPCUT_KIRA_MS = 7 * 24 * 60 * 60 * 1000;

// Kirayı YOKLAMA yeniler: akış işi hâlâ izliyorsa medya durmalı, operatör bıraktıysa kira
// dolup klasör temizlenmeli. Her yoklamada (15 sn) meta yazmamak için yalnızca kiranın son
// gününe girilince yazılıyor.
function kirasiniGerekirseYenile(isId, meta) {
  if (!meta || meta.motor !== "capcut") return;
  if (Number(meta.kiraSonu || 0) - Date.now() >= CAPCUT_KIRA_MS - 24 * 60 * 60 * 1000) return;
  metaYaz(isId, kirayiYenile(meta));
}

function kirayiYenile(meta) {
  if (meta && meta.motor === "capcut") meta.kiraSonu = Date.now() + CAPCUT_KIRA_MS;
  return meta;
}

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

function parmakIzi(gorselSayisi, srt, ayar, scenePlan) {
  // scenePlan'dan sadece imageIndex/cueStart/cueEnd + version hash'e girer.
  // reason/visualSubject gibi debug alanları değişince cache bozulmasın.
  let planOzet = null;
  if (scenePlan && Array.isArray(scenePlan.plan)) {
    planOzet = {
      v: scenePlan.scenePlanVersion || 1,
      p: scenePlan.plan.map((s) => (typeof s.startSec === "number" ? [s.imageIndex, s.startSec] : [s.imageIndex, s.cueStart, s.cueEnd]))
    };
  }
  return crypto.createHash("sha256").update(kararliJson({
    gorselSayisi: Number(gorselSayisi) || 0,
    srt: String(srt || ""),
    ayar: ayar || {},
    timingRev: TIMING_REV,
    scenePlan: planOzet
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

// Efekt adı serbest metin: uzunluk sınırlı, kontrol karakteri yok. Katalogda ARANIYOR,
// doğrudan dosya yoluna girmiyor — yine de sınırsız kabul edilmemeli.
function animasyonAdi(ham) {
  const s = String(ham || "").replace(/[\u0000-\u001f]/g, "").trim();
  return s.length > 0 && s.length <= 64 ? s : "";
}

function ayarlariSinirla(ham) {
  const a = Object.assign({}, ham || {});
  a.genislik = sayiSinirla(a.genislik, 256, 3840, 1920);
  a.yukseklik = sayiSinirla(a.yukseklik, 144, 2160, 1080);
  a.fps = sayiSinirla(a.fps, 10, 60, 30);
  // Shorts: dikey tuval işareti ve kapanış kartı. Metin kısa, kontrol karakteri yok; süre 1-5 sn.
  a.dikey = a.dikey === true;
  // Sahne alt süresi: eklenti planlayıcısıyla aynı değer. Aralık dışı → uzun-form varsayılanı.
  { const mk = Number(a.minKlip); a.minKlip = Number.isFinite(mk) && mk >= 1.5 && mk <= 6 ? mk : 4.5; }
  if (a.kapanisKarti && typeof a.kapanisKarti === "object") {
    const km = String(a.kapanisKarti.metin || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80);
    const ks = Number(a.kapanisKarti.sure);
    a.kapanisKarti = km ? { metin: km, sure: Number.isFinite(ks) ? Math.min(5, Math.max(1, ks)) : 2.5 } : null;
  } else {
    a.kapanisKarti = null;
  }
  a.crf = sayiSinirla(a.crf, 0, 51, 23);
  const p  = String((a.altyaziStili && a.altyaziStili.preset)    || "");
  const an = String((a.altyaziStili && a.altyaziStili.animation) || "");
  const mo = String((a.altyaziStili && a.altyaziStili.mode)      || "");
  const preset = ALTYAZI_PRESETLERI.has(p) ? p : "classic";
  // fontSize ve primaryColour KORUNUR. Buradan düşürüldüklerinde dashboard'daki boyut ve
  // renk seçicileri fiilen ölü kalıyordu — üstelik yalnızca CapCut'ta değil: srtToAss'in
  // override dalı (stili.fontSize / stili.primaryColour) da hiç çalışmıyordu, çünkü ona
  // gelen nesne buradan geçiyor. Kullanıcı seçiyor, hiçbir motor uygulamıyordu.
  const hamBoyut = Number(a.altyaziStili && a.altyaziStili.fontSize);
  const hamRenk  = String((a.altyaziStili && a.altyaziStili.primaryColour) || "");
  a.altyaziStili = {
    preset,
    animation: ALTYAZI_ANIMASYONLARI.has(an) ? an : (preset === "classic" ? "none" : "fade"),
    mode:      ALTYAZI_MODLARI.has(mo)       ? mo : "phrase",
    // Altyazıyı görsel olarak düşürür; SRT yine zamanlamayı besler.
    ...(a.altyaziStili && a.altyaziStili.kapali === true ? { kapali: true } : {}),
    // Sınırlar dashboard'ınkiyle aynı; geçersiz değer preset varsayılanına bırakılır.
    ...(Number.isFinite(hamBoyut) && hamBoyut >= 8 && hamBoyut <= 120 ? { fontSize: Math.round(hamBoyut) } : {}),
    ...(/^&H[0-9A-Fa-f]{8}$/.test(hamRenk) ? { primaryColour: hamRenk } : {}),
    // Katalogdan seçilen animasyon ADLARI. Kimlik değil ad taşınıyor: kimlikler makineye
    // ve CapCut sürümüne göre değişebilir, ad operatörün arayüzde gördüğü şey.
    ...(animasyonAdi(a.altyaziStili && a.altyaziStili.animasyonGiris) ? { animasyonGiris: animasyonAdi(a.altyaziStili.animasyonGiris) } : {}),
    ...(animasyonAdi(a.altyaziStili && a.altyaziStili.animasyonCikis) ? { animasyonCikis: animasyonAdi(a.altyaziStili.animasyonCikis) } : {}),
  };
  a.altyaziStilDegerleri = altyaziStilDegerleri(a.altyaziStili.preset);
  // kelime_zamanlari zaten ses.js kelimeDogrula'dan geçti; burada sadece tip denetimi.
  a.kelimeZamanlari = Array.isArray(a.kelimeZamanlari) ? a.kelimeZamanlari : null;
  // Aktif kelime vurgusunun öne çekilmesi (sn). Üst sınır 0,5: daha fazlası vurguyu sesten
  // gözle görülür şekilde ÖNE geçirir ki bu da en az gecikme kadar rahatsız eder.
  const ko = Number(a.kelimeOnceleme);
  a.kelimeOnceleme = Number.isFinite(ko) ? Math.min(0.5, Math.max(0, ko)) : 0.08;
  // Zoom warp'ının çalıştığı renk uzayı. "rgb" eski davranış (gbrp), "yuv" hızlı yol.
  // Parmak izine giriyor: değiştirilince eski MP4'ler kendiliğinden yeniden üretilir.
  a.zoomRenk = a.zoomRenk === "rgb" ? "rgb" : "yuv";
  const zh = Number(a.zoomHedef);
  a.zoomHedef = Number.isFinite(zh) ? Math.min(2, Math.max(1, zh)) : 1.4;
  const gs = Number(a.gecisSuresi);
  a.gecisSuresi = Number.isFinite(gs) ? Math.min(2, Math.max(0.1, gs)) : 0.7;
  // Ses mastering açık/kapalı — parmak izine girsin ki değiştirilince eski MP4 yeniden üretilsin.
  a.sesMastering = a.sesMastering !== false;
  // Preset ve altyazı stili doğrudan ffmpeg argümanına gidiyor; beyaz liste / karakter filtresi şart.
  // Preset'ler encoder'a ÖZGÜ: "p4" yalnızca NVENC'te, "veryfast" yalnızca libx264'te geçerli.
  // Tek listede toplamak, NVENC render sırasında düşüp CPU'ya geçildiğinde libx264'e "p4"
  // verilmesine ve fallback'in de patlamasına yol açıyordu. Geçerlilik encoder seçilirken
  // ayrıca kontrol edilir (bkz. presetSec); burada yalnızca tanınmayan değer atılır.
  if (!NVENC_PRESETLERI.has(String(a.preset || "")) && !X264_PRESETLERI.has(String(a.preset || ""))) delete a.preset;
  return a;
}

const KLASIK_ESKI_FORCE_STYLE = "FontName=Arial,FontSize=66,Bold=1,PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=150";

function klasikEskiRenderYoluMu(stili, kelimeZamanlari) {
  const preset    = stili && stili.preset    ? stili.preset    : "classic";
  const animation = stili && stili.animation ? stili.animation : "none";
  const mode      = stili && stili.mode      ? stili.mode      : "phrase";
  // fontSize veya primaryColour override varsa ASS yolu gerekir (force_style override desteklemez).
  const hasOverride = (stili?.fontSize != null) || (stili?.primaryColour != null);
  return preset === "classic" && animation === "none" && mode === "phrase" && !hasOverride && !(Array.isArray(kelimeZamanlari) && kelimeZamanlari.length);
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

// --- Akilli sahne zamanlama (V1: SRT-tabanli kesim noktasi tespiti) ---
// SRT cue zamanlamasindan konusma durakları ve cümle sonlarini bulur; esit-dagilim yerine
// dogal gecis noktalari secer. SRT yoksa ya da basarisizsa esit dagilima duser.

function srtParse(srt) {
  const cueler = [];
  const bloklar = String(srt || "").split(/\n[ \t]*\n/);
  const zamanRe = /(\d+):(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(\d+):(\d+):(\d+)[,.](\d{1,3})/;
  for (const blok of bloklar) {
    const satirlar = blok.trim().split(/\r?\n/);
    for (let j = 0; j < satirlar.length; j++) {
      const m = satirlar[j].match(zamanRe);
      if (!m) continue;
      const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
      const end   = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
      const metin = satirlar.slice(j + 1).join("\n").replace(/<[^>]+>/g, "").trim();
      if (end > start) cueler.push({ start, end, metin });
      break; // Her blokta bir zaman satiri
    }
  }
  return cueler;
}

function noktalamaSkoru(metin) {
  const s = String(metin || "").replace(/<[^>]+>/g, "").trimEnd();
  if (!s) return 0;
  const son = s[s.length - 1];
  if (".?!…".includes(son)) return 40; // . ? ! …
  if (";:".includes(son)) return 20;
  if (son === ",") return 5;
  return 0;
}

function kandidatKesimler(cueler) {
  const adaylar = [];
  for (let i = 0; i < cueler.length; i++) {
    const c = cueler[i];
    const gap = i + 1 < cueler.length ? cueler[i + 1].start - c.end : 0;
    let skor = noktalamaSkoru(c.metin);
    if (gap >= 1.0) skor += 100;      // Uzun sessizlik
    else if (gap >= 0.5) skor += 80;  // Belirgin sessizlik
    else if (gap >= 0.25) skor += 60; // Kisa sessizlik
    adaylar.push({ zaman: c.end, skor });
  }
  return adaylar; // cueler sirali → adaylar da sirali
}

function kelimeSay(metin) {
  return String(metin || "").trim().split(/\s+/).filter(Boolean).length;
}

// Sahne sürelerini boundary modeliyle hesaplar: görsel i, kendine atanmış ilk cue
// konuşulmaya başladığında ekrana geçer; cue aralarındaki sessizlikler bir önceki
// görselde kalır. Böylece sum(sureler) === sesSn garantisi sağlanır.
// v2 (kesin çapa planı) kalem başına startSec taşır: sınır o saniyedir, cue başı değil.
const KESIN_MIN_KLIP = 1.0;
const sahneBaslangici = (s, cues) => (typeof s.startSec === "number" ? s.startSec : cues[s.cueStart].start);
function scenePlanSureleri(plan, cues, sesSn) {
  return plan.map((s, i) => {
    const baslangic = i === 0 ? 0 : sahneBaslangici(plan[i], cues);
    const bitis = i === plan.length - 1 ? sesSn : sahneBaslangici(plan[i + 1], cues);
    return bitis - baslangic;
  });
}

// v2: kareler çapa cümlesinin söylendiği saniyede başlar (lib/parsers.js capaKesinBaslangiclari).
// Üst sınır YOK: uzun sahne senaryonun kendisi; alt sınır yalnız sınır bütünlüğü (1 sn).
function kesinPlanRedSebebi(plan, gorselSayisi, sesSn) {
  if (plan.length !== gorselSayisi) return `plan ${plan.length} sahne ama ${gorselSayisi} görsel var`;
  for (let i = 0; i < plan.length; i++) {
    const s = plan[i];
    if (s.imageIndex !== i) return `sahne ${i}: imageIndex=${s.imageIndex} (beklenen ${i})`;
    if (typeof s.startSec !== "number" || !Number.isFinite(s.startSec)) return `sahne ${i}: startSec sayı değil`;
    if (i === 0 && s.startSec !== 0) return `ilk sahne startSec=${s.startSec} (0 olmalı)`;
  }
  const sureler = scenePlanSureleri(plan, null, sesSn);
  for (let i = 0; i < sureler.length; i++) {
    if (sureler[i] < KESIN_MIN_KLIP - 1e-6) return `sahne ${i}: ${sureler[i].toFixed(2)}s — ${KESIN_MIN_KLIP}s alt sınırın altında (ya da sıra bozuk)`;
  }
  return null;
}

// scenePlan defensive validator — extension doğrulasa bile server kendi kontrol yapar.
// Hatalıysa exception değil false döner; caller speech_aware_fallback zamanlamaya düşer.
// RET SEBEBİ DÖNER, null = geçerli.
// Eskiden düz `false` dönüyordu: on ayrı ret koşulundan hangisine takıldığı hiçbir yere
// yazılmıyordu ve operatör yalnızca genel fallback satırını görüyordu.
// Sebep görünmeyince plan önbellekte kalıyor, her render aynı şekilde düşüyor ve neyin
// düzeltileceği bilinemiyor. Sebep artık log'a taşınıyor.
function scenePlanRedSebebi(scenePlan, cues, gorselSayisi, sesSn, minKlip = 4.5) {
  try {
    if (!scenePlan || !Array.isArray(scenePlan.plan)) return "plan dizisi yok";
    if (scenePlan.scenePlanVersion === 2) return kesinPlanRedSebebi(scenePlan.plan, gorselSayisi, sesSn);
    if (scenePlan.scenePlanVersion !== 1) return `scenePlanVersion=${scenePlan.scenePlanVersion} (beklenen 1 ya da 2)`;
    const plan = scenePlan.plan;
    if (plan.length !== gorselSayisi) return `plan ${plan.length} sahne ama ${gorselSayisi} görsel var`;
    const MIN_KLIP = minKlip;
    const MAX_KLIP = (sesSn / gorselSayisi) * 2.5;
    for (let i = 0; i < plan.length; i++) {
      const s = plan[i];
      if (s.imageIndex !== i) return `sahne ${i}: imageIndex=${s.imageIndex} (beklenen ${i})`;
      if (typeof s.cueStart !== "number" || typeof s.cueEnd !== "number") return `sahne ${i}: cueStart/cueEnd sayı değil`;
      if (s.cueStart >= s.cueEnd) return `sahne ${i}: cueStart(${s.cueStart}) >= cueEnd(${s.cueEnd})`;
      if (s.cueStart < 0 || s.cueEnd > cues.length) return `sahne ${i}: cue aralığı [${s.cueStart},${s.cueEnd}] altyazı sınırı dışında (${cues.length} cue)`;
      if (i === 0 && s.cueStart !== 0) return `ilk sahne cueStart=${s.cueStart} (0 olmalı)`;
      if (i === plan.length - 1 && s.cueEnd !== cues.length) return `son sahne cueEnd=${s.cueEnd} (${cues.length} olmalı)`;
      if (i > 0 && s.cueStart !== plan[i - 1].cueEnd) return `sahne ${i}: cueStart=${s.cueStart}, önceki sahnenin cueEnd'i ${plan[i - 1].cueEnd} — boşluk/çakışma`;
    }
    // Gerçek output sürelerini boundary modeliyle hesapla; cue-span değil.
    const sureler = scenePlanSureleri(plan, cues, sesSn);
    // Son klip, altyazının bittiği andan SESİN bittiği ana kadar ekranda kalır. Aradaki
    // sondaki sessizlik planlayıcının hatası değil ve hiçbir plan onu kısaltamaz; bu yüzden
    // yalnızca son klibin üst sınırına o kadar pay eklenir. Extension bu farkı bilemez
    // (sesSn'ye erişimi yok), pay olmadan geçerli planlar burada reddediliyordu.
    const sondakiSessizlik = Math.max(0, sesSn - cues[cues.length - 1].end);
    for (let i = 0; i < plan.length; i++) {
      const ustSinir = i === plan.length - 1 ? MAX_KLIP + sondakiSessizlik : MAX_KLIP;
      if (sureler[i] < MIN_KLIP)
        return `sahne ${i}: ${sureler[i].toFixed(1)}s — ${MIN_KLIP}s alt sınırın altında (görsel sayısı sese göre fazla)`;
      if (sureler[i] > ustSinir)
        return `sahne ${i}: ${sureler[i].toFixed(1)}s — ${ustSinir.toFixed(1)}s üst sınırın üstünde (görsel sayısı sese göre az)`;
    }
    return null;
  } catch (e) { return "beklenmedik hata: " + (e && e.message || String(e)); }
}

// Geriye dönük ad: dışarıya boolean sözleşmesiyle açılmıştı.
function scenePlanGecerli(scenePlan, cues, gorselSayisi, sesSn, minKlip = 4.5) {
  return scenePlanRedSebebi(scenePlan, cues, gorselSayisi, sesSn, minKlip) === null;
}

// scenePlan geçerliyse SRT cue zamanlarından timing üret.
// Süreler boundary modeliyle: sum(targetOutputSureler) === sesSn.
// gecisler: komşu kliplerin min süresinin %12'si (speech_aware_fallback mantığıyla aynı).
function srtSceneTiming(scenePlan, cues, sesSn, gecisHedefSn) {
  const plan = scenePlan.plan;
  const targetOutputSureler = scenePlanSureleri(plan, cues, sesSn);
  const gecisler = [0];
  for (let i = 1; i < plan.length; i++) {
    const g = Math.min(gecisHedefSn, Math.min(targetOutputSureler[i - 1], targetOutputSureler[i]) * 0.12);
    gecisler.push(Math.max(0.1, g));
  }
  return { gecerli: true, kaynak: TIMING_SOURCE.SEMANTIC_SCENE_PLAN, timingRev: TIMING_REV, targetOutputSureler, gecisler };
}

// `bilgi` verilirse ret sebebi ve kullanılan zamanlama kaynağı oraya yazılır.
// Sebep eskiden YALNIZCA helper konsoluna düşüyordu; uzantı planın reddedildiğini hiç
// öğrenmiyor, iş TAMAM görünüyor ve senkronsuz video sessizce yayına hazır sayılıyordu.
// Sessiz düşüş, bozuk çıktıdan daha pahalı: kimse aramadığı hatayı bulamaz.
function timingPlani(srt, gorselSayisi, sesSn, gecisHedefSn, scenePlan, bilgi, minKlip = 4.5) {
  // Basarili: { gecerli: true, targetOutputSureler: number[], gecisler: number[] }
  // Basarisiz: { gecerli: false }
  try {
    if (!srt || !srt.trim()) return { gecerli: false };
    const cueler = srtParse(srt);
    // V2.0 Scene Plan: extension'dan gelen cue mapping geçerliyse direkt kullan.
    if (scenePlan) {
      const redSebebi = scenePlanRedSebebi(scenePlan, cueler, gorselSayisi, sesSn, minKlip);
      if (redSebebi === null) {
        console.log("[timing] scene plan gecerli — SRT cue mapping kullaniliyor (v" + (scenePlan.scenePlanVersion || 1) + ")");
        if (bilgi) { bilgi.kaynak = TIMING_SOURCE.SEMANTIC_SCENE_PLAN; bilgi.revizyon = TIMING_REV; }
        return srtSceneTiming(scenePlan, cueler, sesSn, gecisHedefSn);
      }
      const girdiOzeti = gorselSayisi + " gorsel · " + cueler.length + " cue · ses " + sesSn.toFixed(1) + "s · ortalama " + (sesSn / gorselSayisi).toFixed(1) + "s/gorsel";
      console.log("[timing] scene plan REDDEDILDI → speech_aware_fallback deneniyor. Sebep: " + redSebebi);
      console.log("[timing]   girdi: " + girdiOzeti);
      if (bilgi) { bilgi.scenePlanRedSebebi = redSebebi; bilgi.girdiOzeti = girdiOzeti; }
    }
    const idealSure = sesSn / gorselSayisi;
    if (idealSure < minKlip || cueler.length < gorselSayisi) return { gecerli: false };
    // SRT coverage: son cue'nun sesi ne kadar kapsamasi gerekiyor?
    // Kelime-oranli idealT, SRT'nin otesine cikamaz; gap > %8 veya > 5s ise fallback.
    const eksikSon = sesSn - cueler[cueler.length - 1].end;
    if (eksikSon > Math.min(10, sesSn * 0.08)) return { gecerli: false };
    const MIN_KLIP = minKlip;
    const MAX_KLIP = idealSure * 1.7; // tek klibin maksimum suresi
    const PENCERE = idealSure * 0.35;
    const UZAKLIK = 8; // skor/saniye uzaklik cezasi
    const adaylar = kandidatKesimler(cueler);

    // Kelime-oranli idealT: k/N kadar kelime konusuldugunda gecis yapilmali.
    // Ham zaman yerine icerik miktari kullanilir — konusma hizi bolumlere gore degisiyorsa
    // zamansal esit-dagilim kayar, kelime-oranli hizalama gorsel siralamasiyla uyumlu kalir.
    const kumKelime = [];
    let toplamKelime = 0;
    for (const c of cueler) { toplamKelime += kelimeSay(c.metin); kumKelime.push(toplamKelime); }
    const kelimeIdealT = (k) => {
      if (toplamKelime === 0) return k * idealSure; // fallback: zaman-tabanli
      const hedef = (k / gorselSayisi) * toplamKelime;
      for (let i = 0; i < cueler.length; i++) { if (kumKelime[i] >= hedef) return cueler[i].end; }
      return cueler[cueler.length - 1].end;
    };

    // N-1 kesim noktasi sec — strictly increasing, her klip en az MIN_KLIP.
    // minT: onceki sinirdan MIN_KLIP sonrasi; maxT: kalan klipler icin yeterli alan.
    // Ayni aday iki ardisik sinir icin secilmesini ve MIN_KLIP ihlaline engeller.
    const sinirlar = [0];
    for (let k = 1; k < gorselSayisi; k++) {
      const idealT = kelimeIdealT(k);
      const kalanKlip = gorselSayisi - k;
      const minT = Math.max(sinirlar[k - 1] + MIN_KLIP, sesSn - kalanKlip * MAX_KLIP);
      const maxT = Math.min(sinirlar[k - 1] + MAX_KLIP, sesSn - kalanKlip * MIN_KLIP);
      // idealT, MAX_KLIP kistasi nedeniyle feasible bolgeden cikabilir.
      // Uzaklik cezasini her zaman gercekten ulasabilecegimiz en iyi noktaya gore hesapla.
      const merkezT = Math.min(maxT, Math.max(minT, idealT));
      let enIyi = null;
      for (const a of adaylar) {
        if (a.zaman < minT || a.zaman > maxT) continue;
        const uzak = Math.abs(a.zaman - merkezT);
        if (uzak > PENCERE) continue;
        const net = a.skor - uzak * UZAKLIK;
        if (!enIyi || net > enIyi.net) enIyi = { zaman: a.zaman, net };
      }
      sinirlar.push(enIyi ? enIyi.zaman : merkezT);
    }
    sinirlar.push(sesSn);

    // Sinirlar 0'dan sesSn'ye kadar → toplam otomatik sesSn, scaling gereksiz.
    const targetOutputSureler = [];
    for (let i = 0; i < gorselSayisi; i++) {
      targetOutputSureler.push(sinirlar[i + 1] - sinirlar[i]);
    }

    // Per-boundary gecis sureleri: gecisler[0] = 0 (ilk klip oncesi gecis yok)
    const gecisler = [0];
    for (let i = 1; i < gorselSayisi; i++) {
      const g = Math.min(gecisHedefSn, Math.min(targetOutputSureler[i - 1], targetOutputSureler[i]) * 0.12);
      gecisler.push(Math.max(0.1, g));
    }
    return { gecerli: true, kaynak: TIMING_SOURCE.SPEECH_AWARE_FALLBACK, timingRev: TIMING_REV, targetOutputSureler, gecisler };
  } catch (e) {
    console.log("[timing] SRT analizi basarisiz → esit dagilima donuluyor:", String(e.message || e));
    return { gecerli: false };
  }
}

async function montajYap(isId, meta, geciciCikti) {
  const workdir = isKlasoru(isId);
  const ayar = meta.ayar || {};
  // ayarlariSinirla bunları her zaman doldurur; yedekler onun varsayılanlarıyla aynı
  // tutuluyor ki iki yerde iki farklı "varsayılan" yaşamasın.
  const W = Number(ayar.genislik) || 1920;
  const H = Number(ayar.yukseklik) || 1080;
  const F = Number(ayar.fps) || 30;
  const zoomHedef = ayar.zoom === false ? 1.0 : (Number(ayar.zoomHedef) || 1.4);
  const sesP = sesYolu(isId);
  const sesSn = await sesSuresiOlc(sesP);
  if (!sesSn) throw new Error("ses süresi ölçülemedi");

  const gorselSayisi = meta.gorselSayisi;
  const gecisAcik = ayar.gecis !== false && gorselSayisi > 1;
  const istenenGecisSn = Math.min(2, Math.max(0.1, Number(ayar.gecisSuresi) || 0.7));
  // Esit dagilim sabitleri: akilli timing basarisizsa fallback olarak kullanilir.
  const sesKare = Math.max(gorselSayisi * 2, Math.ceil(sesSn * F));
  const azamiGecisKare = Math.max(1, Math.floor((sesKare / gorselSayisi) * 0.4));
  const gecisKare = gecisAcik ? Math.min(Math.max(1, Math.round(istenenGecisSn * F)), azamiGecisKare) : 0;
  const gecisSn = gecisKare / F;
  const toplamKlipKare = sesKare + gecisKare * (gorselSayisi - 1);
  const tabanKare = Math.floor(toplamKlipKare / gorselSayisi);
  const fazlaKare = toplamKlipKare % gorselSayisi;

  // SRT'den akilli sahne zamanlama: her gecis noktasini konusmadan cikar.
  // plan.gecerli = false ise asagidaki esit dagilim fallback'i calisir.
  const timingBilgi = { kaynak: null, revizyon: TIMING_REV, scenePlanRedSebebi: null, girdiOzeti: null };
  const plan = gecisAcik && meta.srt && meta.srt.trim()
    ? timingPlani(meta.srt, gorselSayisi, sesSn, istenenGecisSn, meta.scenePlan || null, timingBilgi, ayar.minKlip)
    : { gecerli: false };
  // Uzantı bu bilgiyi /tamamla cevabında okuyup işe yazacak (bkz. timingBilgisi map).
  if (!timingBilgi.kaynak) timingBilgi.kaynak = plan.gecerli ? (plan.kaynak || TIMING_SOURCE.SPEECH_AWARE_FALLBACK) : TIMING_SOURCE.EQUAL_DISTRIBUTION;
  if (!timingBilgi.revizyon) timingBilgi.revizyon = plan.timingRev || TIMING_REV;
  if (meta.scenePlan && timingBilgi.kaynak !== TIMING_SOURCE.SEMANTIC_SCENE_PLAN && !timingBilgi.scenePlanRedSebebi) {
    timingBilgi.scenePlanRedSebebi = "scene plan gönderildi ama zamanlama ona düşmedi (geçiş kapalı ya da SRT yok)";
  }
  timingBilgisi.set(isId, timingBilgi);
  if (plan.gecerli) {
    const minS = Math.min(...plan.targetOutputSureler).toFixed(1);
    const maxS = Math.max(...plan.targetOutputSureler).toFixed(1);
    console.log("[render] akilli sahne zamanlama (" + plan.kaynak + "): min=" + minS + "s max=" + maxS + "s ort=" + (sesSn / gorselSayisi).toFixed(1) + "s");
  }

  // Her görsel için süre ve zoom vf'ini önceden hesapla (her iki render yolu da kullanır).
  const sureler = []; // Klip GİRİŞ süreleri — xfade örtüşme dahil
  const vfStr = [];   // Per-clip vf string (filter_complex label'siz)
  for (let i = 0; i < gorselSayisi; i++) {
    // clipOutSn: izleyicinin gördüğü süre. klipSn: ffmpeg'e verilen giriş süresi.
    // Akıllı timing: klipSn = clipOutSn + sonraki geçiş (xfade bu alanı kullanır).
    let clipOutSn, klipSn;
    if (plan.gecerli) {
      clipOutSn = plan.targetOutputSureler[i];
      klipSn = clipOutSn + (i < gorselSayisi - 1 ? plan.gecisler[i + 1] : 0);
    } else {
      const eqD = tabanKare + (i < fazlaKare ? 1 : 0);
      klipSn = eqD / F;
      clipOutSn = klipSn;
    }
    sureler.push(klipSn);

    const hedefZoom = ayar.zoom === false ? 1.0 : Math.min(zoomHedef, 1 + clipOutSn * ZOOM_HIZI);
    const artisI = Math.max(0, hedefZoom - 1).toFixed(8);
    const kareD = Math.max(1, Math.round(klipSn * F));
    const kareBoleni = Math.max(1, kareD - 1);
    const z = "(1+" + artisI + "*min(on/" + kareBoleni + "\\,1))";
    const sol = "'(W-W/" + z + ")/2'", sag = "'(W+W/" + z + ")/2'";
    const ust = "'(H-H/" + z + ")/2'", alt = "'(H+H/" + z + ")/2'";
    // ZOOM: `perspective` kayan noktalı köşe koordinatlarıyla alt piksel hareket verir.
    // zoompan DENENDİ VE ELENDİ (v0.21.4): crop koordinatlarını tam piksele yuvarlıyor,
    // kamera 2-3 kare durup 1 piksel sıçrıyor. Supersample zinciri azaltıyor ama bitirmiyor.
    // Titreşim ölçümü ardışık kare PSNR'ının YAYILIMIYLA yapılır, tek karede görünmez.
    //
    // interpolation cubic → linear (v0.31.38). Gerçek kanal karesiyle ölçüldü:
    //   render süresi   10.45 sn → 6.67 sn  (1.57x)
    //   detay enerjisi  2.387   → 2.141     (kaynak 2.547; kayıp %6 → %16)
    //   iki yol arası SSIM 0.987
    // Titreşim RİSKİ YOK: kayan noktalı köşeler ve eval=frame aynen duruyor, değişen yalnızca
    // resampler. Operatör yan yana izleyip kabul etti — hız kaliteden önemli görüldü.
    // ZOOM RENK UZAYI. gbrp yolu her karede ÜÇ tam çözünürlüklü düzlem warp eder; yuv420p
    // yarısı kadar örnek demek. Ölçüm — gerçek /montaj akışı, 1080p30, NVENC:
    //   80 görsel / 5 dk video: 593.6 sn → 238.7 sn (kare çoğaltmayla birlikte 2.49x)
    //   detay enerjisi 1.9336 → 1.9326 (%0,05 — ölçülebilir keskinlik kaybı YOK)
    //   SSIM 0.981 · en kötü kare 0.929: fark alt-piksel faz kayması, gözle ayırt edilmiyor.
    // Eski görüntüye dönmek için ffmpeg ayarına `zoomRenk: "rgb"` yazmak yeterli.
    const zoomRenkFmt = ayar.zoomRenk === "rgb" ? "gbrp" : "yuv420p";
    const zoomFiltre = ayar.zoom === false ? "" :
      ",format=" + zoomRenkFmt + ",perspective=" +
      "x0=" + sol + ":y0=" + ust + ":" +
      "x1=" + sag + ":y1=" + ust + ":" +
      "x2=" + sol + ":y2=" + alt + ":" +
      "x3=" + sag + ":y3=" + alt +
      ":sense=source:eval=frame:interpolation=linear";
    // KARE ÇOĞALTMA: görsel BİR KEZ decode edilip BİR KEZ ölçeklenir, sonra `loop` filtresi
    // aynı kareyi kareD kez tekrarlar. Eskiden girdi `-loop 1 -t X` ile besleniyordu: aynı JPEG
    // her kare için yeniden decode ediliyor ve lanczos ölçek her kare tekrar çalışıyordu
    // (5 sn'lik bir sahne için 150 kez). Çıktı bit düzeyinde AYNI — ölçümde SSIM 1.000000.
    vfStr.push(
      "scale=" + W + ":" + H + ":force_original_aspect_ratio=increase:flags=lanczos," +
      "crop=" + W + ":" + H + ":x=(iw-ow)/2:y=(ih-oh)/2" +
      ",loop=loop=" + (kareD - 1) + ":size=1:start=0" +
      zoomFiltre +
      ",trim=end_frame=" + kareD + ",fps=" + F +
      ",setsar=1,format=yuv420p"
    );
  }

  // Altyazı: classic/none/phrase eski SRT force_style yoludur; diğer modlar ASS derlenir.
  let assP = null;
  let srtP = null;
  const altyaziKapali = !!(ayar.altyaziStili && ayar.altyaziStili.kapali);
  if (meta.srt && meta.srt.trim() && !altyaziKapali) {
    if (klasikEskiRenderYoluMu(ayar.altyaziStili, ayar.kelimeZamanlari)) {
      srtP = path.join(workdir, "altyazi.srt");
      fs.writeFileSync(srtP, meta.srt, "utf8");
    } else {
      try {
        const assMetni = srtToAss(meta.srt, ayar.altyaziStili, ayar.genislik, ayar.yukseklik, ayar.kelimeZamanlari, ayar.kelimeOnceleme);
        assP = path.join(workdir, "altyazi.ass");
        fs.writeFileSync(assP, assMetni, "utf8");
      } catch (e) {
        srtP = path.join(workdir, "altyazi.srt");
        fs.writeFileSync(srtP, meta.srt, "utf8");
        console.error("[altyazi] ASS derleme hatası — SRT fallback kullanılıyor:", e.message);
      }
    }
  }

  // xfade + altyazı filtre zinciri — her iki render yolu aynı mantığı kullanır.
  // inLabels: [i:v] (iki geçiş için dosya indeksleri) veya vi (tek geçiş için etiketler).
  function xfadeFiltreler(inLabels) {
    const f = [];
    if (plan.gecerli) {
      let onceki = inLabels[0];
      let offsetBiriken = 0;
      for (let i = 1; i < gorselSayisi; i++) {
        const etiket = i === gorselSayisi - 1 ? "vcat" : "xf" + i;
        offsetBiriken += plan.targetOutputSureler[i - 1];
        const gecis = plan.gecisler[i];
        f.push("[" + onceki + "][" + inLabels[i] + "]xfade=transition=fade:duration=" + gecis.toFixed(6) + ":offset=" + Math.max(0, offsetBiriken).toFixed(6) + "[" + etiket + "]");
        onceki = etiket;
      }
    } else if (gecisKare > 0) {
      let onceki = inLabels[0];
      let birikenSn = sureler[0];
      for (let i = 1; i < gorselSayisi; i++) {
        const etiket = i === gorselSayisi - 1 ? "vcat" : "xf" + i;
        const offset = Math.max(0, birikenSn - gecisSn * i);
        f.push("[" + onceki + "][" + inLabels[i] + "]xfade=transition=fade:duration=" + gecisSn.toFixed(6) + ":offset=" + offset.toFixed(6) + "[" + etiket + "]");
        onceki = etiket;
        birikenSn += sureler[i];
      }
    } else if (gorselSayisi === 1) {
      f.push("[" + inLabels[0] + "]null[vcat]");
    } else {
      f.push(inLabels.map((l) => "[" + l + "]").join("") + "concat=n=" + gorselSayisi + ":v=1:a=0[vcat]");
    }
    if (assP) {
      f.push("[vcat]ass='" + altyaziYolKacis(assP) + "'[vout]");
    } else if (srtP) {
      // SRT fallback: classic preset sabit stiliyle
      f.push("[vcat]subtitles='" + altyaziYolKacis(srtP) + "':force_style='" + KLASIK_ESKI_FORCE_STYLE + "'[vout]");
    } else {
      f.push("[vcat]null[vout]");
    }
    return f;
  }

  // Ses mastering ölçümü. Ayardan kapatılabilir; ölçüm başarısızsa sessizce atlanır —
  // seviye işlemi için render bloklanmaz. Ölçüm yalnızca ses akışını okur, hızlıdır.
  let sesFiltre = null;
  if (ayar.sesMastering !== false) {
    const olcum = await sesOlc(sesP);
    sesFiltre = sesFiltresi(olcum);
    if (sesFiltre) {
      // Mod bilgisi kasıtlı olarak loglanıyor: linear=true bir istek, garanti değil.
      // Hangisinin uygulandığını bilmeden "sabit kazanç var" varsayımı yapılamaz.
      const mod = linearMumkunMu(olcum) ? "linear (sabit kazanç)" : "dynamic (linear koşulları sağlanmıyor)";
      console.log(`[ses] mastering: ${olcum.I.toFixed(1)} LUFS → ${SES_HEDEF_LUFS} LUFS, tepe ${olcum.TP.toFixed(1)} → ${SES_TEPE_DBTP} dBTP · mod: ${mod}`);
    } else {
      console.log("[ses] ölçüm alınamadı → mastering atlandı, ses olduğu gibi geçiyor");
    }
  }
  // Ses zinciri filtre grafiğine eklenir ve [aout] olarak map'lenir; mastering yoksa
  // doğrudan girdi akışı map'lenir (fazladan filtre yok).
  const sesMap = (idx) => (sesFiltre ? "[aout]" : idx + ":a");
  const sesZinciri = (idx) => (sesFiltre ? [`[${idx}:a]${sesFiltre}[aout]`] : []);

  const nvenc = ayar.hwEncoderKapali === true ? false : await nvencVarMi();
  const encoderArgs = (hw) => (hw
    ? ["-c:v", "h264_nvenc", "-preset", presetSec(true, ayar.preset), "-tune", "hq", "-rc", "vbr", "-cq", String(ayar.crf || 22), "-b:v", "0"]
    : ["-c:v", "libx264", "-preset", presetSec(false, ayar.preset), "-crf", String(ayar.crf || 23)]);
  const ilerlemeCb = sesSn > 0 ? (gelenSn) => {
    const yuzde = Math.min(99, Math.round(gelenSn / sesSn * 100));
    renderIlerlemesi.set(isId, { yuzde, sn: gelenSn, ts: Date.now() });
  } : null;

  const t0 = Date.now();

  // Büyük görsel sayısında tek filter_complex Windows 32KB komut satırı limitini (ENAMETOOLONG) aşar.
  // Çözüm önceliği: ① filter_complex_script (tek geçiş, hızlı) → ② iki geçiş (yavaş ama garantili).
  const TWO_PASS_LIMIT = 20;

  if (gorselSayisi > TWO_PASS_LIMIT) {
    // Tam filter'ı dosyaya yaz (her iki yol da kullanabilir)
    const inputArgs = [];
    const filtreler = [];
    for (let i = 0; i < gorselSayisi; i++) {
      // Tek kare okunur; süreyi `loop` filtresi üretir (bkz. vfStr — kare başına decode yok).
      inputArgs.push("-framerate", String(F), "-i", gorselYolu(isId, i));
      filtreler.push("[" + i + ":v]" + vfStr[i] + ",settb=AVTB,setpts=PTS-STARTPTS,fps=" + F + "[v" + i + "]");
    }
    const sesIdx = gorselSayisi;
    inputArgs.push("-i", sesP);
    filtreler.push(...xfadeFiltreler(Array.from({ length: gorselSayisi }, (_, i) => "v" + i)));
    filtreler.push(...sesZinciri(sesIdx));
    const filtreIcerik = filtreler.join(";\n");
    const filtreDosya = path.join(workdir, "filtre.txt");
    fs.writeFileSync(filtreDosya, filtreIcerik, "utf8");
    console.log("[render] filtre.txt: " + filtreIcerik.length + " karakter, " + gorselSayisi + " görsel");

    const scriptDest = await filterScriptDestekliMi();
    if (scriptDest) {
      // ① filter_complex_script: tek geçiş, orijinal hız
      console.log("[render] büyük render: filter_complex_script (tek geçiş)");
      const filtreDosyaFfmpeg = filtreDosya.replace(/\\/g, "/");
      const argsUret = (hw) => [
        "-y", ...inputArgs,
        "-filter_complex_script", filtreDosyaFfmpeg,
        "-map", "[vout]", "-map", sesMap(sesIdx),
        ...encoderArgs(hw),
        "-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-r", String(F), "-shortest",
        geciciCikti
      ];
      try {
        await ffmpegCalistir(argsUret(nvenc), workdir, ilerlemeCb, isId);
      } catch (e) {
        if (!nvenc) throw e;
        nvencCache = false;
        console.log("[encoder] NVENC başarısız → libx264: " + String((e && e.message) || e));
        try { fs.rmSync(geciciCikti, { force: true }); } catch (e2) {}
        renderIlerlemesi.delete(isId);
        await ffmpegCalistir(argsUret(false), workdir, ilerlemeCb, isId);
      }
    } else {
      // ② İki geçiş: filter_complex_script desteklenmiyor, PASS1 klip + PASS2 concat
      console.log("[render] büyük render: iki geçiş (filter_complex_script yok)");
      const klipDosyalari = Array(gorselSayisi);
      const BATCH = Math.min(4, os.cpus().length || 2);
      for (let bas = 0; bas < gorselSayisi; bas += BATCH) {
        const son = Math.min(bas + BATCH, gorselSayisi);
        await Promise.all(Array.from({ length: son - bas }, async (_, j) => {
          const i = bas + j;
          const klipDosya = path.join(workdir, "klip_" + String(i).padStart(4, "0") + ".mp4");
          klipDosyalari[i] = klipDosya;
          await ffmpegCalistir([
            "-y", "-framerate", String(F),
            "-i", gorselYolu(isId, i),
            "-vf", vfStr[i],
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "10",
            "-pix_fmt", "yuv420p", "-r", String(F), "-an", klipDosya
          ], workdir, null, isId);
        }));
        console.log("[render] PASS1: " + son + "/" + gorselSayisi + " klip hazır");
      }
      const p2InputArgs = klipDosyalari.flatMap((f) => ["-i", f]);
      const sesIdx2 = gorselSayisi;
      p2InputArgs.push("-i", sesP);
      const p2FiltreIcerik = xfadeFiltreler(Array.from({ length: gorselSayisi }, (_, i) => i + ":v"))
        .concat(sesZinciri(sesIdx2)).join(";\n");
      console.log("[render] PASS2 filtre: " + p2FiltreIcerik.length + " karakter");
      const p2ArgsUret = (hw) => [
        "-y", ...p2InputArgs,
        "-filter_complex", p2FiltreIcerik,
        "-map", "[vout]", "-map", sesMap(sesIdx2),
        ...encoderArgs(hw),
        "-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-r", String(F), "-shortest",
        geciciCikti
      ];
      try {
        await ffmpegCalistir(p2ArgsUret(nvenc), workdir, ilerlemeCb, isId);
      } catch (e) {
        if (!nvenc) throw e;
        nvencCache = false;
        console.log("[encoder] NVENC PASS2'de başarısız → libx264: " + String((e && e.message) || e));
        try { fs.rmSync(geciciCikti, { force: true }); } catch (e2) {}
        renderIlerlemesi.delete(isId);
        await ffmpegCalistir(p2ArgsUret(false), workdir, ilerlemeCb, isId);
      }
      for (const f of klipDosyalari) { try { fs.rmSync(f, { force: true }); } catch (e2) {} }
    }
  } else {
    // ─── TEK GEÇİŞ (≤20 görsel) ───────────────────────────────────────────────
    const inputArgs = [];
    const filtreler = [];
    for (let i = 0; i < gorselSayisi; i++) {
      // Tek kare okunur; süreyi `loop` filtresi üretir (bkz. vfStr — kare başına decode yok).
      inputArgs.push("-framerate", String(F), "-i", gorselYolu(isId, i));
      filtreler.push("[" + i + ":v]" + vfStr[i] + ",settb=AVTB,setpts=PTS-STARTPTS,fps=" + F + "[v" + i + "]");
    }
    const sesIdx = gorselSayisi;
    inputArgs.push("-i", sesP);
    // Tek geçişte girdi etiketleri filter_complex çıktı etiketleri: "v0", "v1", ...
    const inLabels = Array.from({ length: gorselSayisi }, (_, i) => "v" + i);
    filtreler.push(...xfadeFiltreler(inLabels));
    filtreler.push(...sesZinciri(sesIdx));

    const filtreIcerik = filtreler.join(";\n");
    const filtreDosya = path.join(workdir, "filtre.txt");
    fs.writeFileSync(filtreDosya, filtreIcerik, "utf8");
    console.log("[render] tek geçiş filtre.txt: " + filtreIcerik.length + " karakter");

    const argsUret = (hw) => [
      "-y", ...inputArgs,
      "-filter_complex", filtreIcerik,
      "-map", "[vout]", "-map", sesMap(sesIdx),
      ...encoderArgs(hw),
      "-c:a", "aac", "-b:a", "192k", "-pix_fmt", "yuv420p", "-r", String(F), "-shortest",
      geciciCikti
    ];
    try {
      await ffmpegCalistir(argsUret(nvenc), workdir, ilerlemeCb, isId);
    } catch (e) {
      if (!nvenc) throw e;
      nvencCache = false;
      console.log("[encoder] NVENC render sırasında başarısız → libx264: " + String((e && e.message) || e));
      try { fs.rmSync(geciciCikti, { force: true }); } catch (e2) {}
      renderIlerlemesi.delete(isId);
      await ffmpegCalistir(argsUret(false), workdir, ilerlemeCb, isId);
    }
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
    const izi = parmakIzi(meta.gorselSayisi, meta.srt, meta.ayar, meta.scenePlan);
    // Yalnızca parmak izi TUTUYORSA yeniden kullan. İzi bilinmeyen eski çıktılar yeniden render edilir.
    const oncekiCiktiMeta = ciktiMetaOku(isId);
    if (oncekiCiktiMeta && oncekiCiktiMeta.izi === izi && (await ciktiDogrula(cikti))) {
      return {
        dosya: cikti,
        sure_ms: 0,
        yenidenKullanildi: true,
        timingKaynak: oncekiCiktiMeta.timingKaynak || null,
        timingRev: oncekiCiktiMeta.timingRev || null,
        scenePlanRedSebebi: oncekiCiktiMeta.scenePlanRedSebebi || null,
        timingGirdi: oncekiCiktiMeta.timingGirdi || null
      };
    }

    const geciciCikti = cikti + "." + isId.slice(0, 8) + ".part.mp4";
    try { fs.rmSync(geciciCikti, { force: true }); } catch (e) {}
    // Global kuyruk: sıra gelene kadar bekle, ffmpeg süreçleri üst üste binmesin.
    await renderSirasiAl();
    let sure;
    try {
      sure = await montajYap(isId, meta, geciciCikti);
    } catch (e) {
      // İptal edilen render yarım .part dosyası bırakmasın; mevcut MP4 (varsa) korunur.
      if (iptalIstenenler.has(isId)) { try { fs.rmSync(geciciCikti, { force: true }); } catch (e2) {} }
      throw e;
    } finally {
      renderSirasiBirak();
    }
    if (!(await ciktiDogrula(geciciCikti))) throw new Error("ffmpeg çıktı doğrulaması başarısız (video+ses bulunamadı)");
    try { fs.rmSync(cikti, { force: true }); } catch (e) {}
    fs.renameSync(geciciCikti, cikti); // doğrulanmış dosyayı tek atomik adımla görünür yap
    // Parmak izini MP4 görünür olduktan SONRA yaz — yarıda kalan render "geçerli" sayılmasın.
    const tb = timingBilgisi.get(isId) || {};
    const timingMeta = {
      timingKaynak: tb.kaynak || null,
      timingRev: tb.revizyon || TIMING_REV,
      scenePlanRedSebebi: tb.scenePlanRedSebebi || null,
      timingGirdi: tb.girdiOzeti || null
    };
    ciktiMetaYaz(isId, { izi, jobId: meta.jobId, dosyaAdi: meta.dosyaAdi, uretildi: Date.now(), ...timingMeta });
    try { fs.rmSync(isKlasoru(isId), { recursive: true, force: true }); } catch (e) {}
    return { dosya: cikti, sure_ms: sure, yenidenKullanildi: false,
             ...timingMeta };
  })();
  aktifRenderlar.set(isId, islem);
  try { return await islem; }
  finally {
    aktifRenderlar.delete(isId);
    renderIlerlemesi.delete(isId);
    iptalIstenenler.delete(isId);
    aktifSurecler.delete(isId);
    timingBilgisi.delete(isId);
  }
}

function vtKalite(crf) {
  const c = sayiSinirla(crf, 0, 51, 23);
  return Math.min(100, Math.max(30, Math.round(100 - c * 1.4)));
}

function hostGecerli(req) {
  const ham = String(req.headers.host || "");
  if (!ham) return false;
  const ad = ham.replace(/:\d+$/, "").toLowerCase();
  return IZINLI_HOSTLAR.has(ad);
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
      try {
        if (fs.statSync(p).mtimeMs >= sinir) continue;
        // Kirası süren CapCut işi: operatörün açık bir draft'ı bu dosyalara bakıyor olabilir.
        const m = metaOku(ad);
        if (m && m.motor === "capcut" && Number(m.kiraSonu || 0) > Date.now()) continue;
        if (m && m.motor === "capcut") {
          // Sessizce silmek, sonradan "CapCut medyayı bulamıyor" gizemine dönüşüyor.
          console.log("[capcut] medya kirası doldu → " + (m.projeAdi || ad) + " medyası siliniyor;"
            + " projeyi yeniden kurmak gerekecek");
        }
        fs.rmSync(p, { recursive: true, force: true });
      } catch (e) {}
    }
  } catch (e) {}
}

const sunucu = http.createServer(async (req, res) => {
  if (!hostGecerli(req)) {
    cevap(res, 403, { ok: false, hata: "geçersiz Host — bu servise yalnızca 127.0.0.1 üzerinden erişilir" });
    return;
  }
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
      // Origin TANISI. STRICT_ORIGIN=1'i körlemesine açmak riskli: extension service
      // worker'ının localhost fetch'inde Origin gönderip göndermediği doğrulanmadan
      // açılırsa boru hattı komple kırılır. "Eklenti çalışıyor" da kanıt DEĞİL — Origin
      // yoksa sunucu `*` dönüyor ve tarayıcı bunu kabul ediyor. Bu alanlar ölçüm sağlar:
      // bagliOrigin doluysa extension gerçekten Origin gönderiyor demektir.
      cevap(res, 200, { ok: true, ffmpeg: !!surum, surum, ciktiDir: CIKTI_DIR,
        origin: { kati: KATI_ORIGIN, bagli: bagliOrigin || null, originsizOturum } });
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
        originsizOturum++;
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
    if (url.startsWith("/montaj/") || url.startsWith("/capcut/") || url.startsWith("/tts") || url.startsWith("/ses/")) {
      if (req.headers.origin && !origin) { cevap(res, 403, { ok: false, hata: "origin reddedildi" }); return; }
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
    }

    // --- Parçalı seslendirme (eleven_v4: istek başına 10.000 karakter) -------------
    // Parçalar ayrı ayrı yüklenir, ffmpeg concat ile tek mp3 yapılır; her parçanın ffprobe
    // SÜRESİ döner ki altyazı ve kelime zamanları tam ofsetle kaydırılsın (VTT'nin son cue'su
    // sesin sonu değildir; kuyruk sessizliği parça başına 0,2–0,5 sn kayma yapardı).
    if (req.method === "POST" && url.split("?")[0] === "/ses/parca") {
      const q = new URL(req.url, "http://x").searchParams;
      const id = String(q.get("id") || ""), sira = Number(q.get("sira"));
      if (!/^[A-Za-z0-9_-]{4,64}$/.test(id) || !Number.isInteger(sira) || sira < 0 || sira > 99) throw new Error("ses parça: id/sıra geçersiz");
      const dizin = path.join(YUKLEME_DIR, "ses-parca", id);
      fs.mkdirSync(dizin, { recursive: true });
      const boyut = await akisiDosyayaYaz(req, path.join(dizin, String(sira).padStart(2, "0") + ".mp3"));
      cevap(res, 200, { ok: true, boyut });
      return;
    }
    if (req.method === "POST" && url === "/ses/birlestir") {
      const veri = await jsonOku(req);
      const id = String(veri.id || ""), adet = Number(veri.adet);
      if (!/^[A-Za-z0-9_-]{4,64}$/.test(id) || !Number.isInteger(adet) || adet < 1 || adet > 100) throw new Error("ses birleştir: id/adet geçersiz");
      const dizin = path.join(YUKLEME_DIR, "ses-parca", id);
      const parcalar = Array.from({ length: adet }, (_, i) => path.join(dizin, String(i).padStart(2, "0") + ".mp3"));
      const eksik = parcalar.filter((p) => !fs.existsSync(p));
      if (eksik.length) throw new Error("ses birleştir: eksik parça " + eksik.map((p) => path.basename(p)).join(", "));
      const sureler = [];
      for (const p of parcalar) {
        const j = await ffprobeJson(p);
        const d = Number(j && j.format && j.format.duration);
        if (!(d > 0)) throw new Error("ses birleştir: süre okunamadı " + path.basename(p));
        sureler.push(d);
      }
      const liste = path.join(dizin, "liste.txt");
      fs.writeFileSync(liste, parcalar.map((p) => "file '" + p.replace(/\\/g, "/").replace(/'/g, "'\\''") + "'").join("\n") + "\n", "utf8");
      const cikti = path.join(dizin, "birlesik.mp3");
      await new Promise((resolve, reject) => {
        const c = spawn(FFMPEG, ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", liste, "-c", "copy", cikti]);
        let err = "";
        c.stderr.on("data", (d) => (err += d));
        c.on("error", reject);
        c.on("close", (code) => (code === 0 ? resolve() : reject(new Error("ffmpeg concat " + code + ": " + err.slice(0, 200)))));
      });
      const toplam = await ffprobeJson(cikti);
      cevap(res, 200, { ok: true, sesB64: fs.readFileSync(cikti).toString("base64"), sureler, toplam: Number(toplam && toplam.format && toplam.format.duration) || null });
      try { fs.rmSync(dizin, { recursive: true, force: true }); } catch (e) {}
      return;
    }

    // --- Yerel test seslendirmesi ---------------------------------------
    //
    // YALNIZCA test işleri için. GenAIPro uzun-formda video başına ~25 bin karakter yiyor;
    // senkron denemelerinde bu maliyet üretime hiç dönüşmüyor. edge-tts ücretsiz ve
    // KELİME DÜZEYİ zaman veriyor — GenAIPro'nun mikro-SRT'siyle aynı şekil, yani
    // pipeline'ın ayrıştırıcıları (kelimeZamanlariSrtden / mikroSrtToNormalSrt) değişmeden
    // çalışıyor ve active_word altyazı modu da test edilebiliyor.
    if (req.method === "POST" && url === "/tts") {
      const veri = await jsonOku(req);
      const metin = String(veri.metin || "").trim();
      const sesAdi = String(veri.ses || "tr-TR-AhmetNeural").trim();
      if (!metin) throw new Error("tts: metin boş");
      if (!/^[a-zA-Z]{2}-[a-zA-Z]{2,3}-[A-Za-z]+$/.test(sesAdi)) throw new Error("tts: ses adı geçersiz");
      const id = crypto.randomBytes(16).toString("hex");
      const dizin = path.join(YUKLEME_DIR, "tts");
      fs.mkdirSync(dizin, { recursive: true });
      const metinYolu = path.join(dizin, id + ".txt");
      const sesYolu = path.join(dizin, id + ".mp3");
      const srtYolu = path.join(dizin, id + ".srt");
      fs.writeFileSync(metinYolu, metin, "utf8");
      const cikti = await pythonCalistir([path.join(__dirname, "tts_yerel.py"), metinYolu, sesYolu, srtYolu, sesAdi]);
      let ozet;
      // Script tek satirlik JSON basiyor; kacis dizisi kullanmadan son { isaretinden
      // itibaren okumak hem basit hem de olasi uyari satirlarina dayanikli.
      const ham = String(cikti).trim();
      try { ozet = JSON.parse(ham.slice(ham.lastIndexOf("{"))); }
      catch (e) { throw new Error("tts: script çıktısı okunamadı — " + String(cikti).slice(0, 200)); }
      if (!ozet.ok) throw new Error("tts: " + (ozet.hata || "bilinmeyen hata"));
      try { fs.unlinkSync(metinYolu); } catch (e) {}
      // Ses GÖVDEDE base64 olarak dönüyor, ayrı bir .mp3 URL'i olarak DEĞİL. Sebebi somut:
      // indirme yöneticileri (IDM vb.) tarayıcının .mp3 isteklerini kapıyor ve eklentinin
      // fetch'i sesi hiç alamıyor — üretimde tam bu oldu. Gövdede taşımak o katmanı
      // tamamen aradan çıkarıyor. URL ucu yine duruyor (elle dinlemek/onarım için).
      cevap(res, 200, {
        ok: true,
        url: "http://127.0.0.1:" + PORT + "/tts/" + id + ".mp3",
        sesB64: fs.readFileSync(sesYolu).toString("base64"),
        srt: fs.readFileSync(srtYolu, "utf8"),
        sure: ozet.sure,
        kelime: ozet.kelime,
      });
      return;
    }
    // Ses dosyası ayrı uçtan servis ediliyor: eklenti onu mevcut blobIndir yoluyla çekip
    // IndexedDB'ye yazıyor, yani montaj tarafında hiçbir şey değişmiyor.
    {
      const t = url.match(/^\/tts\/([a-f0-9]{32})\.mp3$/);
      if (req.method === "GET" && t) {
        const yol = path.join(YUKLEME_DIR, "tts", t[1] + ".mp3");
        if (!fs.existsSync(yol)) { cevap(res, 404, { ok: false, hata: "ses bulunamadı" }); return; }
        res.writeHead(200, { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" });
        fs.createReadStream(yol).pipe(res);
        return;
      }
    }

    // --- Kanıt doğrulama ---------------------------------------------------
    // Modelin BULDUĞU aday kaynakların gerçekten var olup olmadığını burada belirliyoruz.
    // URL'ler model üretimi olduğu için evidence.js SSRF denetimini her hop'ta uyguluyor;
    // bu uç o denetimi ASLA atlamamalı (bkz. ffmpeg-helper/evidence.js tehdit modeli).
    if (req.method === "POST" && url === "/evidence/dogrula") {
      const veri = await jsonOku(req);
      const adaylar = Array.isArray(veri.adaylar) ? veri.adaylar : [];
      if (!adaylar.length) throw new Error("doğrulanacak aday yok");
      if (adaylar.length > 25) throw new Error("aday sayısı sınırı aşıldı (en çok 25)");
      const sonuclar = await evidenceDogrulayici.hepsiniDogrula(adaylar);
      const gecen = sonuclar.filter((s) => s.ok).length;
      console.log("[evidence] " + gecen + "/" + sonuclar.length + " aday doğrulandı");
      cevap(res, 200, { ok: true, sonuclar });
      return;
    }

    // --- CapCut uçları ---------------------------------------------------
    if (req.method === "POST" && url === "/capcut/hazirla") {
      const veri = await jsonOku(req);
      const jobId = String(veri.jobId || "").trim();
      const gorselSayisi = Number(veri.gorselSayisi);
      if (!jobId || !Number.isInteger(gorselSayisi) || gorselSayisi < 1 || gorselSayisi > 400) {
        throw new Error("jobId/görsel sayısı geçersiz");
      }
      const isId = capcutIsIdUret(jobId);
      const ayar = ayarlariSinirla(veri.ayar);
      // Girdiler FFmpeg yolundakiyle AYNI: sahne süreleri ve altyazı segmentleri burada,
      // ortak zamanlama kaynağından türetiliyor (bkz. capcutSahneleri/capcutAltyazilari).
      const yeni = {
        motor: "capcut", jobId, gorselSayisi,
        projeAdi: capcutProjeAdi(isId, veri.baslik),
        srt: String(veri.srt || ""),
        scenePlan: veri.scenePlan || null,
        ayar,
      };
      yeni.iz = capcutHazirlikIzi(yeni);
      // medyaIzi çağırandan gelir (görsel generation + prompt hash'leri). Kimlik değiştiyse
      // diskteki dosyalar BAYAT: adı aynı olduğu için "yüklenmiş" görünürler ve operatörün
      // değiştirdiği kare eski hâliyle render'a girerdi.
      yeni.medyaIzi = veri.medyaIzi != null ? String(veri.medyaIzi) : null;

      fs.mkdirSync(isKlasoru(isId), { recursive: true });
      const eski = metaOku(isId);
      const karar = capcutKimlik.hazirlikKarari(eski, yeni);
      if (yeni.medyaIzi == null) {
        // Sözleşme gereği çağıran göndermeli; gönderilmezse bayat medya koruması çalışamaz
        // (proje her hazırlıkta yeniden üretilir, en azından yanlış sonuç üretmez).
        console.log("[capcut] UYARI: medyaIzi gönderilmedi — bayat medya koruması devre dışı");
      }
      const meta = karar.devam
        // Devam: üretilmiş proje bilgisi KORUNUR. Aksi halde worker ölüp hazırlık tekrarlanınca
        // beklenen çözünürlük/fps/süre kaybolur ve /durum doğrulaması "video var mı" seviyesine
        // düşerdi — 720p export'u kabul etmenin tam yolu.
        // projeAdi ESKİDEN alınır: başlık sonradan değişse bile diskteki klasör ve operatörün
        // CapCut'ta açtığı proje aynı adla duruyor. Yeni adı yazmak klasörü öksüz bırakır,
        // /durum "proje_yok" der ve operatörün düzenlediği draft çöpe giderdi.
        ? Object.assign({}, eski, yeni, { projeAdi: eski.projeAdi || yeni.projeAdi })
        // Sıfırdan: projeUretildi/beklenen/projeKlasor DÜŞER. Böylece /durum "proje_yok" der ve
        // önceki turun export'u tazelik filtresinden geçip kabul edilemez.
        : yeni;
      if (!karar.devam && eski) {
        console.log("[capcut] " + (!karar.ayniKurgu ? "hazırlık girdileri değişti"
          : karar.medyaBilinmiyor ? "medya kimliği bilinmiyor" : "medya kimliği değişti")
          + " → üretilmiş proje bilgisi geçersizleşti");
        capcutExportIzi.delete(isId);
      }
      // Medya kimliği değiştiyse diskteki görseller/ses silinir; yeniden yüklenecekler.
      const medyaBayat = karar.medyaBayat;
      if (medyaBayat) {
        for (let i = 0; i < Math.max(Number(eski.gorselSayisi) || 0, gorselSayisi); i++) {
          try { fs.rmSync(capcutGorselYolu(isId, i), { force: true }); } catch (e) {}
        }
        try { fs.rmSync(capcutSesYolu(isId), { force: true }); } catch (e) {}
        console.log("[capcut] medya kimliği değişti → yüklü medya temizlendi");
      }
      // Sahne sayısı azaldıysa fazla dosyalar kalmasın (indeksler kayar, yanlış kare render'a girer).
      for (let i = gorselSayisi; i < Math.max(Number(eski && eski.gorselSayisi) || 0, gorselSayisi); i++) {
        try { fs.rmSync(capcutGorselYolu(isId, i), { force: true }); } catch (e) {}
      }
      meta.guncellendi = Date.now();
      metaYaz(isId, kirayiYenile(meta));
      // Yüklenmiş medya listesi: yarıda kalan yükleme yeniden gönderilsin, tamamı gönderilmesin.
      //
      // MEDYA KİMLİĞİ BİLİNMİYORSA diskteki dosyalar "yüklü" SAYILMAZ. Dosyalar silinmiyor
      // (kanıt yokken 80 görseli sildirmek pahalı), ama yüklü bildirilirse çağıran yüklemeyi
      // atlar ve yeni draft ESKİ medyayla kurulur — eski meta'da kimlik yokken yeni istekte
      // varsa (alan sonradan eklendi) tam olarak bu olur. Yüklü saymayınca dosyalar yeni
      // medyayla üzerine yazılıyor.
      const medyaGuvenilir = !karar.medyaBilinmiyor;
      const gorseller = Array.from({ length: gorselSayisi }, (_, i) => medyaGuvenilir && dosyaVar(capcutGorselYolu(isId, i)));
      // Uyum HAZIRLIĞIN BAŞINDA bildiriliyor: çağıran medyayı yüklemeden önce FFmpeg'e
      // düşebilsin. Sonradan öğrenmek, açılmayan bir draft için tüm medyayı taşımak demek.
      const uyum = capcutSurum.uyumDurumu();
      if (!uyum.ok) console.log("[capcut] SÜRÜM UYUMSUZ — " + uyum.mesaj);
      cevap(res, 200, { ok: true, isId, projeAdi: meta.projeAdi, uyum, gorseller, ses: medyaGuvenilir && dosyaVar(capcutSesYolu(isId)),
        devam: karar.devam, projeHazir: !!meta.projeUretildi });
      return;
    }

    let cc = url.match(/^\/capcut\/([a-f0-9]{32})\/gorsel\/(\d{1,3})$/);
    if (req.method === "POST" && cc) {
      const isId = cc[1], indeks = Number(cc[2]), meta = metaOku(isId);
      if (!meta || meta.motor !== "capcut" || indeks < 0 || indeks >= meta.gorselSayisi) throw new Error("capcut işi/görsel indeksi geçersiz");
      const hedef = capcutGorselYolu(isId, indeks);
      if (aktifYuklemeler.has(hedef)) { cevap(res, 409, { ok: false, hata: "yükleme zaten sürüyor" }); return; }
      aktifYuklemeler.add(hedef);
      try { const boyut = await akisiDosyayaYaz(req, hedef); cevap(res, 200, { ok: true, boyut }); }
      finally { aktifYuklemeler.delete(hedef); }
      return;
    }

    cc = url.match(/^\/capcut\/([a-f0-9]{32})\/ses$/);
    if (req.method === "POST" && cc) {
      const isId = cc[1], meta = metaOku(isId);
      if (!meta || meta.motor !== "capcut") throw new Error("capcut işi bulunamadı");
      const hedef = capcutSesYolu(isId);
      if (aktifYuklemeler.has(hedef)) { cevap(res, 409, { ok: false, hata: "yükleme zaten sürüyor" }); return; }
      aktifYuklemeler.add(hedef);
      try { const boyut = await akisiDosyayaYaz(req, hedef); cevap(res, 200, { ok: true, boyut }); }
      finally { aktifYuklemeler.delete(hedef); }
      return;
    }

    cc = url.match(/^\/capcut\/([a-f0-9]{32})\/olustur$/);
    if (req.method === "POST" && cc) {
      const isId = cc[1], meta = metaOku(isId);
      if (!meta || meta.motor !== "capcut") throw new Error("capcut işi bulunamadı");
      const eksik = Array.from({ length: meta.gorselSayisi }, (_, i) => i).filter((i) => !dosyaVar(capcutGorselYolu(isId, i)));
      if (eksik.length) throw new Error("eksik görsel: " + eksik.slice(0, 8).join(", "));
      const sesYol = capcutSesYolu(isId);
      if (!dosyaVar(sesYol)) throw new Error("ses yüklenmemiş");

      // Süre SESTEN ölçülüyor (FFmpeg yolunda da öyle): extension'ın bildirdiği değere
      // güvenmek, ses dosyası değiştiğinde sessizce yanlış zamanlama demek.
      const sesSn = await sesSuresiOlc(sesYol);
      if (!sesSn) throw new Error("ses süresi ölçülemedi");
      const timingBilgi = { kaynak: null, revizyon: TIMING_REV, scenePlanRedSebebi: null, girdiOzeti: null };
      const sahneler = capcutSahneleri(meta.srt, meta.gorselSayisi, sesSn, meta.ayar, meta.scenePlan, timingBilgi);
      const altyazilar = capcutAltyazilari(meta.srt, meta.ayar);

      const plan = {
        canvas: { genislik: meta.ayar.genislik, yukseklik: meta.ayar.yukseklik, fps: meta.ayar.fps },
        // Dikeyde şablonun alt altyazı konumu (y≈-0.72) Shorts arayüzünün altında kalır.
        ...(meta.ayar.dikey ? { metinKonumY: -0.38 } : {}),
        ...(meta.ayar.kapanisKarti ? { kapanisKarti: {
          metin: meta.ayar.kapanisKarti.metin,
          bas: Math.max(0, sesSn - meta.ayar.kapanisKarti.sure),
          son: sesSn,
        } } : {}),
        sahneler: sahneler.map((x, i) => ({ gorsel: capcutGorselYolu(isId, i), sure: x.sure, zoom: x.zoom, gecis: x.gecis })),
        ses: { yol: sesYol, sure: sesSn },
        altyazilar,
        // Stil sözleşmesi + preset'in FFmpeg varsayılanı birlikte gidiyor: boyut CapCut'a
        // birebir değil, "preset varsayılanına göre oran" olarak çevriliyor (birimler farklı).
        altyaziStili: meta.ayar.altyaziStili
          ? Object.assign({}, meta.ayar.altyaziStili, {
              presetFontSize: (meta.ayar.altyaziStilDegerleri || {}).fontSize,
              outline: (meta.ayar.altyaziStilDegerleri || {}).outline,
              outlineColour: (meta.ayar.altyaziStilDegerleri || {}).outlineColour,
              // ASS'te borderStyle 3 = opak kutu (box preset'i). CapCut karşılığı arka plan.
              arkaPlan: (meta.ayar.altyaziStilDegerleri || {}).borderStyle === 3,
              arkaPlanRengi: (meta.ayar.altyaziStilDegerleri || {}).backColour,
              arkaPlanSaydamlik: capcutStil.assSaydamlik((meta.ayar.altyaziStilDegerleri || {}).backColour),
              // ASS'te shadow, gölge derinliği (0 = yok). documentary ve minimal 1 kullanıyor.
              golge: Number((meta.ayar.altyaziStilDegerleri || {}).shadow) > 0,
              // Parıltı ASS'te karşılığı olmayan tek özellik: neon preset'inin kimliği.
              parlama: meta.ayar.altyaziStili.preset === "neon",
              bold: (meta.ayar.altyaziStilDegerleri || {}).bold ? true : false,
              primaryColour: meta.ayar.altyaziStili.primaryColour
                || (meta.ayar.altyaziStilDegerleri || {}).primaryColour,
            })
          : null,
      };
      // Animasyon adları KAYDA çevriliyor. Yalnızca diskte PAKETİ OLAN efekt kabul ediliyor:
      // katalogda 597 animasyon var ama indirilmiş olanı 8 (ölçüldü). İndirilmemiş bir efekte
      // referans vermek, operatörün projeyi açtığında boş/eksik animasyon görmesi demek.
      const animSec = {};
      const animUyari = [];
      for (const [alan, hedef] of [["animasyonGiris", "giris"], ["animasyonCikis", "cikis"]]) {
        const ad = (meta.ayar.altyaziStili || {})[alan];
        if (!ad) continue;
        const kayit = capcutKatalog.bul(capcutKatalog.TURLER.metinAnimasyonu, ad);
        if (kayit && kayit.diskte) animSec[hedef] = kayit;
        else {
          // Konsola yazmak yetmiyor: operatör helper penceresine bakmıyor. Cevaba konuyor
          // ki akış kaydına düşsün — özellikle BAŞKA MAKİNEDE önemli, çünkü orada efekt
          // paketleri indirilmemiş olur ve seçim sessizce yok sayılırdı.
          animUyari.push("'" + ad + "' " + (kayit ? "bu makinede indirilmemiş" : "katalogda yok"));
          console.log("[capcut] UYARI: " + ad + " animasyonu kullanılamıyor → şablondaki kullanılıyor");
        }
      }
      if (animSec.giris || animSec.cikis) plan.altyaziAnimasyonlari = animSec;

      // CAPCUT_KOK: testlerin operatörün gerçek proje listesine yazmaması için.
      const r = capcutTaslak.projeUret({ ad: meta.projeAdi, plan, capcutKok: process.env.CAPCUT_KOK || undefined });
      // Beklenen çıktı imzası: export doğrulaması bunun üstünden yapılıyor.
      meta.beklenen = { genislik: meta.ayar.genislik, yukseklik: meta.ayar.yukseklik, fps: meta.ayar.fps, sure: r.toplamSn };
      meta.projeKlasor = r.klasor;
      // Tazelik karşılaştırması dosya sistemi damgalarıyla yapılsın diye referans da bir
      // DOSYANIN mtime'ı: Date.now() ile mtime'ı karşılaştırmak farklı kaynakları kıyaslamak
      // olurdu ve toleransı gereğinden cömert tutmayı zorunlu kılardı.
      const damga = path.join(isKlasoru(isId), "proje.damga");
      fs.writeFileSync(damga, new Date().toISOString(), "utf8");
      meta.projeUretildi = fs.statSync(damga).mtimeMs;
      metaYaz(isId, kirayiYenile(meta));
      capcutExportIzi.delete(isId);
      if (r.kullanilanPreset === null && r.istenenPreset && r.istenenPreset !== "classic") {
        console.log("[capcut] UYARI: '" + r.istenenPreset + "' preset'i şablonda yok → varsayılan altyazı kalıbı kullanıldı."
          + " CapCut'ta şablona bu adla bir örnek altyazı ekleyip sablon-cikar.js çalıştır.");
      }
      console.log("[capcut] proje hazır: " + meta.projeAdi + " · " + r.sahne + " sahne · " + r.altyazi + " altyazı · " + r.toplamSn.toFixed(1) + " sn"
        + (r.animasyonDusen ? " · " + r.animasyonDusen + " altyazıda animasyon düşürüldü (segmentten uzun)" : ""));
      cevap(res, 200, { ok: true, proje: meta.projeAdi, klasor: r.klasor, sahne: r.sahne, altyazi: r.altyazi, sure: r.toplamSn,
        animasyonDusen: r.animasyonDusen, animasyonUyari: animUyari,
        timingKaynak: timingBilgi.kaynak || null,
        timingRev: timingBilgi.revizyon || TIMING_REV,
        scenePlanRedSebebi: timingBilgi.scenePlanRedSebebi || null,
        timingGirdi: timingBilgi.girdiOzeti || null });
      return;
    }

    if (req.method === "GET" && url === "/capcut/katalog") {
      // Dashboard yalnızca KULLANILABİLİR efektleri göstermeli: listede görünüp seçilince
      // çalışmayan bir efekt, hatayı operatörün üstüne yıkmak olur.
      const anim = capcutKatalog.kullanilabilirler(capcutKatalog.TURLER.metinAnimasyonu)
        .map((x) => ({ ad: x.ad }));
      cevap(res, 200, { ok: true, metinAnimasyonu: anim });
      return;
    }
    cc = url.match(/^\/capcut\/([a-f0-9]{32})\/durum$/);
    if (req.method === "GET" && cc) {
      const isId = cc[1], meta = metaOku(isId);
      if (!meta || meta.motor !== "capcut") throw new Error("capcut işi bulunamadı");
      kirasiniGerekirseYenile(isId, meta);
      // Bu girdiler için PROJE ÜRETİLMEMİŞ (hiç üretilmedi ya da girdiler değişip geçersizleşti):
      // beklenecek bir çıktı yok. Bu dalı atlamak, tazelik filtresini de (projeUretildi'ye
      // dayanıyor) devre dışı bırakır ve önceki turun export'u yeni işin çıktısı sanılırdı.
      if (!meta.projeUretildi) {
        capcutExportIzi.delete(isId);
        cevap(res, 200, { ok: true, proje: meta.projeAdi, durum: "proje_yok" });
        return;
      }
      // Ek export klasörleri uzaktan geliyor: yalnızca MUTLAK yol, en fazla 5 tane.
      // (Yalnızca dizin listeleniyor, yine de sınırsız kabul edilmemeli.)
      const ekKlasorler = (Array.isArray(meta.ayar && meta.ayar.exportKlasorleri) ? meta.ayar.exportKlasorleri : [])
        .filter((x) => typeof x === "string" && path.isAbsolute(x)).slice(0, 5);
      const sonuc = await capcutExport.durumSorgula({
        projeAdi: meta.projeAdi,
        beklenen: meta.beklenen || {},
        ekKlasorler,
        ffprobeJson,
        onceki: capcutExportIzi.get(isId) || null,
        // TAZELİK: yalnızca bu proje üretildikten SONRA yazılmış dosyalar aday. Önceki turun
        // export'u adı/çözünürlüğü/süresi birebir tuttuğu için aksi halde kabul edilirdi.
        enErkenMtime: Number(meta.projeUretildi) || 0,
      });
      if (sonuc.iz) capcutExportIzi.set(isId, sonuc.iz); else capcutExportIzi.delete(isId);
      cevap(res, 200, { ok: true, proje: meta.projeAdi, ...sonuc, iz: undefined });
      return;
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
        const yeniIz = parmakIzi(gorselSayisi, veri.srt, veri.ayar, veri.scenePlan || null);
        const ciktiMeta = ciktiMetaOku(isId);
        if (ciktiMeta && ciktiMeta.izi === yeniIz) {
          cevap(res, 200, { ok: true, tamam: true, dosya: cikti, sure_ms: 0, yenidenKullanildi: true,
            timingKaynak: ciktiMeta.timingKaynak || null,
            timingRev: ciktiMeta.timingRev || null,
            scenePlanRedSebebi: ciktiMeta.scenePlanRedSebebi || null,
            timingGirdi: ciktiMeta.timingGirdi || null });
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
        srt: String(veri.srt || ""), ayar: veri.ayar || {}, guncellendi: Date.now(),
        ...(veri.scenePlan ? { scenePlan: veri.scenePlan } : { scenePlan: null })
      });
      metaYaz(isId, kirayiYenile(meta));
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

    // --- Kanal profilleri ---
    // Ayarların ASIL KAYNAĞI disk; chrome.storage yalnızca son başarılı okumanın önbelleği.
    // Bu uçlar olmadan uzantı önbellekle çalışmaya devam eder (ayarsız kalmaz), o turda
    // iş arşivine kayıt düşmez.
    if (req.method === "GET" && url === "/kanal") {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      cevap(res, 200, { ok: true, kanallar: kanal.liste(REPO_KOK), kok: kanal.kok(REPO_KOK) });
      return;
    }

    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      // Okuma hatası (elle düzenlenmiş bozuk JSON) SESSİZCE boş ayar dönmemeli: uzantı
      // bunu "ayarlarım silinmiş" sanıp önbelleği ezerdi. 422 ile hata metnini geçiriyoruz.
      let ayarlar;
      try { ayarlar = kanal.oku(REPO_KOK, m[1]); }
      catch (e) { cevap(res, 422, { ok: false, hata: "kanal profili okunamadı: " + e.message }); return; }
      cevap(res, 200, { ok: true, kanal: m[1], ayarlar, dizin: kanal.kanalDizin(REPO_KOK, m[1]) });
      return;
    }

    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      kanal.yaz(REPO_KOK, m[1], veri.ayarlar || {});
      cevap(res, 200, { ok: true, dizin: kanal.kanalDizin(REPO_KOK, m[1]) });
      return;
    }

    // İş arşivi: "hangi kanaldan ne girdi ne çıktı". Aşama sırasını bilen taraf uzantı
    // olduğu için dosya adını o veriyor (01-konu.json, 02-senaryo.txt ...).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      const yol = kanal.isYaz(REPO_KOK, m[1], veri.is, veri.dosya, veri.icerik);
      cevap(res, 200, { ok: true, yol });
      return;
    }

    // Görsel onayı için kareler iş klasörüne (Claude Code görsün diye; bkz. kanal.isGorselYolu).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is-gorsel$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const q = new URL(req.url, "http://x").searchParams;
      const hedef = kanal.isGorselYolu(REPO_KOK, m[1], q.get("is"), q.get("ad"));
      fs.mkdirSync(path.dirname(hedef), { recursive: true });
      await akisiDosyayaYaz(req, hedef);
      cevap(res, 200, { ok: true, yol: hedef });
      return;
    }

    // Konu seçilince geçici "<tarih>_is" klasörü sabit ada taşınır (bkz. kanal.isKlasoruTasi).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/is-tasi$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      cevap(res, 200, { ok: true, ...kanal.isKlasoruTasi(REPO_KOK, m[1], veri.eski, veri.yeni) });
      return;
    }

    // Claude Code'un iş klasörlerine bıraktığı düzenleme dosyaları (bkz. kanal.js).
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/duzenlemeler$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      cevap(res, 200, { ok: true, duzenlemeler: kanal.duzenlemeleriListele(REPO_KOK, m[1]) });
      return;
    }
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/duzenleme-sonuc$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const veri = await jsonOku(req);
      const ad = kanal.duzenlemeSonucuYaz(REPO_KOK, m[1], veri.is, veri.durum, veri.mesaj, veri.mtimeMs);
      cevap(res, 200, { ok: true, ad });
      return;
    }

    // Aktif kanalın stil referansı. Görsel kanal varlığı extension içine gömülmez; kanal
    // değişince promptlar ve referans görsel aynı klasörden gelir.
    m = url.match(/^\/kanal\/([a-z0-9][a-z0-9._-]{0,64})\/referans\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,80})$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const ref = kanal.referansOku(REPO_KOK, m[1], m[2]);
      if (!ref) { cevap(res, 200, { ok: true, var: false }); return; }
      cevap(res, 200, { ok: true, var: true, ...ref });
      return;
    }

    m = url.match(/^\/montaj\/([a-f0-9]{32})\/ilerleme$/);
    if (req.method === "GET" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const prog = renderIlerlemesi.get(m[1]);
      cevap(res, 200, { ok: true, aktif: !!prog, yuzde: prog ? prog.yuzde : null, sn: prog ? prog.sn : null });
      return;
    }

    m = url.match(/^\/montaj\/([a-f0-9]{32})\/iptal$/);
    if (req.method === "POST" && m) {
      if (!tokenGecerli(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return; }
      const isId = m[1];
      if (!aktifRenderlar.has(isId)) { cevap(res, 200, { ok: true, aktifDegildi: true }); return; }
      // Önce bayrak, sonra kill: ffmpegCalistir kill'i iptal olarak yorumlayabilsin.
      iptalIstenenler.add(isId);
      const surecler = aktifSurecler.get(isId);
      let oldurulen = 0;
      if (surecler) for (const p of surecler) { try { p.kill("SIGKILL"); oldurulen++; } catch (e) {} }
      console.log("[iptal] render durduruldu: " + isId + " (" + oldurulen + " ffmpeg süreci)");
      cevap(res, 200, { ok: true, oldurulen });
      return;
    }

    m = url.match(/^\/montaj\/([a-f0-9]{32})\/tamamla$/);
    if (req.method === "POST" && m) {
      const sonuc = await renderla(m[1]);
      cevap(res, 200, { ok: true, ...sonuc });
      return;
    }

    if (await mcpKopruModul.rota(req, res, url, {
      kopru: mcpKopru, mcpAnahtar: MCP_ANAHTAR, jsonOku, cevap,
      uzantiYetkili: (q) => !(q.headers.origin && !origin) && tokenGecerli(q),
    })) return;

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

if (require.main === module) {
  sunucu.listen(PORT, "127.0.0.1", async () => {
    eskiYuklemeleriTemizle();
    const surum = await ffmpegSurum();
    console.log("YT Pipeline FFmpeg yardımcısı → http://127.0.0.1:" + PORT);
    console.log("Güvenlik: " + (bagliOrigin || "ilk chrome-extension origin'ine kilitlenecek") + " + geçici Bearer token");
    console.log("Çıktı klasörü: " + CIKTI_DIR);
    console.log(surum ? ("FFmpeg: " + surum) : "⚠️ FFmpeg BULUNAMADI — winget install Gyan.FFmpeg");
    try {
      const dosya = mcpKopruModul.anahtarDosyasiYaz(REPO_KOK, PORT, MCP_ANAHTAR);
      console.log("Claude Code köprüsü hazır → " + dosya);
    } catch (e) { console.log("⚠️ Claude Code köprü anahtarı yazılamadı: " + e.message); }
  });

  setInterval(eskiYuklemeleriTemizle, 60 * 60 * 1000).unref();
}

module.exports = {
  sayiSinirla, ayarlariSinirla, kararliJson, parmakIzi, presetSec, vtKalite,
  altyaziStilDegerleri,
  izinliOrigin, tokenGecerli, hostGecerli,
  _test: {
    token: () => TOKEN,
    bagliOriginAl: () => bagliOrigin,
    bagliOriginKur: (v) => { bagliOrigin = v; },
    katiOrigin: () => KATI_ORIGIN,
    yuklemeDir: () => YUKLEME_DIR,
    eskiYuklemeleriTemizle,
    kiraMs: () => CAPCUT_KIRA_MS,
    hwEncoder: () => HW_ENCODER,
    srtParse,
    sesFiltresi,
    linearMumkunMu,
    SES_HEDEF_LUFS,
    SES_TEPE_DBTP,
    SES_LRA,
    noktalamaSkoru,
    kandidatKesimler,
    kelimeSay,
    timingPlani,
    scenePlanSureleri,
    scenePlanGecerli,
    scenePlanRedSebebi,
    TIMING_SOURCE,
    srtSceneTiming,
    TIMING_REV
  }
};
