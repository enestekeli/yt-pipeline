// CapCut sürüm uyum denetimi.
//
// Draft şeması BELGELENMEMİŞ ve CapCut sürümle birlikte değiştiriyor. Üretimimiz şemayı
// spec'ten kurmuyor, CapCut'ın kendi ürettiği `sablon` projesini klonluyor — yani şablon
// hangi CapCut sürümünde çıkarıldıysa o sürüme bağlı.
//
// CapCut kendini SESSİZCE güncelliyor. Şema değişirse üretilen draft ya hiç açılmaz ya da
// daha kötüsü yanlış açılır ve bunu ancak tüm kredi harcandıktan, görseller ve ses
// üretildikten SONRA, projeyi elle açtığında görürsün. Bu yüzden uyum hazırlığın en
// başında, hiçbir medya yüklenmeden kontrol ediliyor.
//
// Denetim MAJOR.MINOR.PATCH üzerinden, BUILD yok sayılıyor.
//
// "Patch şema değiştirmez" bizim doğruladığımız bir CapCut sözleşmesi DEĞİL — format zaten
// belgelenmemiş, 9.3.0 → 9.3.1 arasında da değişebilir. Belgelenmemiş bir formatta
// varsayılan temkinli olmalı: yanlış alarmın bedeli bir turu FFmpeg'de geçirmek, kaçırılan
// alarmın bedeli tüm kredi harcandıktan sonra açılmayan bir draft.
//
// Build numarası (9.3.0.3970'teki 3970) yok sayılıyor: şablon sürümü üç parçalı yazılıyor
// ve build aynı sürümün paketleme farkı.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const VARSAYILAN_APPS = path.join(os.homedir(), "AppData", "Local", "CapCut", "Apps");
const SURUM_DOSYASI = path.join(__dirname, "sablon", "SURUM.json");

const RE_SURUM = /^\d+(?:\.\d+)+$/;

function parcala(surum) {
  const p = String(surum || "").split(".").map((x) => Number(x) || 0);
  return [p[0] || 0, p[1] || 0, p[2] || 0];
}

// CapCut eski sürümlerin klasörlerini SİLMİYOR: Apps/ altında 5.8, 6.1, ... 9.3 bir arada
// duruyor. Çalışan sürüm en yükseği olduğu için sayısal karşılaştırmayla seçiliyor
// (sözlük sırası "9.3" > "10.1" derdi).
function kuruluSurum(appsDizin) {
  if (process.env.CAPCUT_SURUM) return String(process.env.CAPCUT_SURUM);
  const dizin = appsDizin || process.env.CAPCUT_APPS || VARSAYILAN_APPS;
  let adlar = [];
  try { adlar = fs.readdirSync(dizin); } catch (e) { return null; }
  const surumler = adlar.filter((a) => RE_SURUM.test(a));
  if (!surumler.length) return null;
  return surumler.sort((a, b) => {
    const x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const f = (x[i] || 0) - (y[i] || 0);
      if (f) return f;
    }
    return 0;
  }).pop();
}

// HANGİ EXE ÇALIŞIYOR? Apps/ altındaki en yüksek klasör "kurulu sürüm"dür ama masaüstü
// kısayolu belirli bir sürüm klasörünü (Apps\9.5.0.4050\CapCut.exe) gösterebiliyor; o zaman
// şablon o eski sürümle kaydediliyor ve guard "uyumsuz" demeye devam ediyor (2026-10-15'te
// yaşandı). Uyumsuzlukta kısayol hedefleri ve çalışan CapCut sürecinin yolu da okunur; farklı
// bir sürüm klasörü görülürse mesaja eklenir. Yalnız Windows; okunamazsa sessizce boş.
const RE_APPS_SURUM = /[\\/]CapCut[\\/]Apps[\\/](\d+(?:\.\d+)+)[\\/]CapCut\.exe$/i;

function powershell(komut) {
  if (process.platform !== "win32") return "";
  try {
    return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", komut],
      { encoding: "utf8", timeout: 8000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  } catch (e) { return ""; }
}

// Masaüstü ve Başlat menüsündeki CapCut kısayollarının hedefleri: [{kisayol, hedef, surum}]
function kisayolHedefleri() {
  // Recurse YOK: Başlat menüsünde özyinelemeli tarama bu makinede 20 sn'de bitmedi (2026-10-15).
  // Üst klasör + varsa "CapCut" alt klasörü yeter.
  const cikti = powershell(
    "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $s = New-Object -ComObject WScript.Shell; " +
    "$yerler = @((Join-Path $env:USERPROFILE 'Desktop'), (Join-Path $env:PUBLIC 'Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'), (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs')); " +
    "$yerler = $yerler + ($yerler | ForEach-Object { Join-Path $_ 'CapCut' }); " +
    "foreach ($y in $yerler) { if (Test-Path -LiteralPath $y) { Get-ChildItem -LiteralPath $y -Filter *.lnk -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'CapCut' } | ForEach-Object { try { $k = $s.CreateShortcut($_.FullName); Write-Output ($_.FullName + '|' + $k.TargetPath) } catch {} } } }; exit 0");
  return cikti.split(/\r?\n/).filter(Boolean).map((satir) => {
    const i = satir.lastIndexOf("|");
    const kisayol = satir.slice(0, i), hedef = satir.slice(i + 1);
    const m = hedef.match(RE_APPS_SURUM);
    return { kisayol, hedef, surum: m ? m[1] : null };
  });
}

// Çalışan CapCut.exe'nin yolu (varsa): sürüm klasörü buradan okunur.
function calisanSurum() {
  const yol = powershell("[Console]::OutputEncoding = [Text.Encoding]::UTF8; $p = Get-Process -Name CapCut -ErrorAction SilentlyContinue | Select-Object -First 1; if ($p) { $p.Path }; exit 0").trim();
  const m = yol.match(RE_APPS_SURUM);
  return m ? { yol, surum: m[1] } : (yol ? { yol, surum: null } : null);
}

// Uyumsuzluk mesajına eklenecek ipucu: kısayol/çalışan süreç kurulu sürümden farklı bir
// klasörü gösteriyorsa onu söyler. Build yok sayılır (9.5.0.4050 → 9.5.0).
function yanlisExeIpucu(kurulu) {
  const ucParca = (s) => parcala(s).join(".");
  const ipuclari = [];
  try {
    const calisan = calisanSurum();
    if (calisan && calisan.surum && ucParca(calisan.surum) !== ucParca(kurulu)) {
      ipuclari.push(`çalışan CapCut ${calisan.surum} sürüm klasöründen açılmış (${calisan.yol})`);
    }
    for (const k of kisayolHedefleri()) {
      if (k.surum && ucParca(k.surum) !== ucParca(kurulu)) ipuclari.push(`kısayol ${k.kisayol} → ${k.hedef} (${k.surum})`);
    }
  } catch (e) { /* ipucu isteğe bağlı */ }
  if (!ipuclari.length) return "";
  return " DİKKAT: masaüstü kısayolu ya da çalışan süreç ESKİ bir sürüm klasörünü gösteriyor, şablonu o sürümle kaydedersen guard yine uyumsuz der: "
    + ipuclari.join("; ") + ". Kısayolu Apps\\CapCut.exe başlatıcısına çevir ya da güncel sürüm klasöründen aç.";
}

// OPERATÖR ONAYI. Sürüm farklı ama operatör kanarya projesini açıp "çalışıyor" dediyse
// guard susuyor. Onay MAKİNEYE ÖZEL (.gitignore'da): bir bilgisayarda 9.5'in sorunsuz
// açması, başka kurulumda da açacağı anlamına gelmiyor.
//
// Bunu okumak surum.js'te; YAZMAK kurulum.js'te. Tersi olsaydı iki dosya birbirini
// import edip döngü kurardı.
const ONAY_DOSYASI = path.join(__dirname, ".onay.json");

function onayOku() {
  try {
    const v = JSON.parse(fs.readFileSync(ONAY_DOSYASI, "utf8"));
    return Array.isArray(v && v.surumler) ? v : { surumler: [] };
  } catch (e) { return { surumler: [] }; }
}

function onayliMi(kurulu) {
  const k = String(kurulu || "");
  return !!k && onayOku().surumler.some((x) => String(x.surum) === k);
}

function sablonSurumu() {
  try { return JSON.parse(fs.readFileSync(SURUM_DOSYASI, "utf8")); } catch (e) { return null; }
}

// Dönen `ok`, CapCut motorunun kullanılabilir olup olmadığını söyler. Kararsız kalınan
// durumda (sürüm okunamadı) ok=true: kurulum yolunu okuyamamak, şemanın bozulduğu anlamına
// gelmiyor ve hattı sırf bunun için FFmpeg'e düşürmek daha büyük zarar olurdu. Ama sessiz
// de kalmıyor — bilinmiyor bilgisi çağırana taşınıyor.
function uyumDurumu(secenekler = {}) {
  const sablon = secenekler.sablon || sablonSurumu();
  const kurulu = secenekler.kurulu !== undefined ? secenekler.kurulu : kuruluSurum(secenekler.appsDizin);
  const beklenen = sablon && sablon.capcut_surum ? String(sablon.capcut_surum) : null;

  if (!beklenen) return { ok: true, bilinmiyor: true, kurulu, beklenen: null, mesaj: "şablon sürümü okunamadı" };
  if (!kurulu) return { ok: true, bilinmiyor: true, kurulu: null, beklenen, mesaj: "kurulu CapCut sürümü okunamadı" };

  const k = parcala(kurulu), b = parcala(beklenen);
  if (k[0] === b[0] && k[1] === b[1] && k[2] === b[2]) {
    return { ok: true, bilinmiyor: false, onayli: false, kurulu, beklenen, mesaj: "uyumlu" };
  }
  // Sürüm tutmuyor ama operatör bu makinede sınayıp onayladıysa hattı FFmpeg'e düşürmek
  // gereksiz yavaşlama olurdu. Onay kanaryayla alınıyor: küçük bir proje üretilip CapCut'ta
  // AÇILIYOR — yani "muhtemelen çalışır" değil, "açıldığı görüldü".
  if (secenekler.onayliMi !== false && onayliMi(kurulu)) {
    return { ok: true, bilinmiyor: false, onayli: true, kurulu, beklenen,
      mesaj: `CapCut ${kurulu} şablonla (${beklenen}) aynı sürüm değil ama bu makinede sınanıp onaylandı` };
  }
  // Kısayol/süreç ipucu yalnız GERÇEK kurulumda (sürüm enjekte edilmediyse): testler ve
  // CAPCUT_SURUM ile sabitlenmiş ortamlar PowerShell'e çıkmasın.
  const ipucu = secenekler.kurulu === undefined && !process.env.CAPCUT_SURUM && secenekler.ipucu !== false ? yanlisExeIpucu(kurulu) : "";
  return {
    ok: false,
    bilinmiyor: false,
    kurulu,
    beklenen,
    mesaj: `CapCut ${kurulu} kurulu ama şablon ${beklenen} sürümünden çıkarıldı. Draft şeması sürümle değişiyor: `
      + `üretilen proje açılmayabilir. CapCut'ta şablon projesini açıp kaydet, sonra `
      + `\`node ffmpeg-helper/capcut/sablon-cikar.js\` çalıştır. `
      // Yol şart: aynı makinede projenin eski kopyaları var; yardımcı yanlış klasörden
      // başlatılınca şablon yenilenmiş olsa bile eski SURUM.json okunuyordu.
      + `(Okunan şablon: ${SURUM_DOSYASI} — yardımcı bu klasörden çalışıyor.)` + ipucu,
  };
}

module.exports = { kuruluSurum, sablonSurumu, uyumDurumu, onayOku, onayliMi, ONAY_DOSYASI, kisayolHedefleri, calisanSurum, yanlisExeIpucu };
