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
      + `(Okunan şablon: ${SURUM_DOSYASI} — yardımcı bu klasörden çalışıyor.)`,
  };
}

module.exports = { kuruluSurum, sablonSurumu, uyumDurumu, onayOku, onayliMi, ONAY_DOSYASI };
