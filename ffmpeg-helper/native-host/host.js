// Chrome yerel mesajlaşma (native messaging) sunucusu. Dashboard'daki "Yardımcıyı başlat"
// düğmesi buraya gelir.
//
// Yalnız İKİ şey yapar: istenen portta yardımcı açık mı bakar; kapalıysa o portun başlatıcısını
// yeni bir konsol penceresinde açar. Başlatıcı yalnızca repo içindeki sabit adlı dosyalardan
// seçilir (kanallar/*/baslat-helper.bat, 8765 için ffmpeg-helper/start.bat); istekten gelen tek
// değer bir port SAYISI. Keyfi komut, yol ya da argüman kabul edilmez.
"use strict";

const fs = require("fs");
const path = require("path");
const net = require("net");
const { spawn } = require("child_process");

const REPO = path.resolve(__dirname, "..", "..");
const VARSAYILAN_PORT = 8765;

function portOku(batMetni) {
  const m = String(batMetni || "").match(/^\s*set\s+PORT=(\d{4,5})\s*$/im);
  return m ? Number(m[1]) : null;
}

function baslaticiBul(port, repo = REPO) {
  const kanallar = path.join(repo, "kanallar");
  let dizinler = [];
  try {
    dizinler = fs.readdirSync(kanallar, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch (e) { dizinler = []; }
  for (const d of dizinler) {
    const bat = path.join(kanallar, d.name, "baslat-helper.bat");
    try { if (portOku(fs.readFileSync(bat, "utf8")) === port) return bat; } catch (e) { /* dosya yok */ }
  }
  if (port === VARSAYILAN_PORT) {
    const bat = path.join(repo, "ffmpeg-helper", "start.bat");
    if (fs.existsSync(bat)) return bat;
  }
  return null;
}

function portAcikMi(port, zamanAsimiMs = 800) {
  return new Promise((resolve) => {
    const s = net.connect({ host: "127.0.0.1", port });
    const bitir = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(zamanAsimiMs, () => bitir(false));
    s.once("connect", () => bitir(true));
    s.once("error", () => bitir(false));
  });
}

// Görünür konsol penceresi: operatör yardımcının günlüğünü görür ve istediğinde kapatır.
function konsoldaAc(bat, port) {
  const c = spawn("cmd.exe", ["/c", "start", `YT Pipeline yardimci ${port}`, "/d", path.dirname(bat), bat], {
    detached: true, stdio: "ignore", windowsHide: true,
  });
  c.unref();
}

async function isle(mesaj, { repo = REPO, ac = konsoldaAc, bekleMs = 15000, aralikMs = 500 } = {}) {
  const port = Number(mesaj && mesaj.port);
  if (!mesaj || mesaj.istek !== "baslat" || !Number.isInteger(port) || port < 1024 || port > 65535) {
    return { ok: false, hata: "geçersiz istek" };
  }
  if (await portAcikMi(port)) return { ok: true, zatenAcik: true, port };
  const bat = baslaticiBul(port, repo);
  if (!bat) {
    return { ok: false, hata: `port ${port} için başlatıcı yok: kanallar/*/baslat-helper.bat içinde "set PORT=${port}" bulunamadı` };
  }
  ac(bat, port);
  const son = Date.now() + bekleMs;
  while (Date.now() < son) {
    await new Promise((r) => setTimeout(r, aralikMs));
    if (await portAcikMi(port)) return { ok: true, baslatildi: true, port, bat: path.relative(repo, bat) };
  }
  return {
    ok: false, bat: path.relative(repo, bat),
    hata: `başlatıcı açıldı ama yardımcı ${Math.round(bekleMs / 1000)} sn içinde cevap vermedi; açılan konsol penceresine bak`,
  };
}

// Chrome protokolü: 4 bayt (little-endian) uzunluk + UTF-8 JSON, iki yönde de.
function mesajOku(akis) {
  return new Promise((resolve, reject) => {
    let tampon = Buffer.alloc(0);
    akis.on("data", (parca) => {
      tampon = Buffer.concat([tampon, parca]);
      if (tampon.length < 4) return;
      const uzunluk = tampon.readUInt32LE(0);
      if (tampon.length < 4 + uzunluk) return;
      try { resolve(JSON.parse(tampon.subarray(4, 4 + uzunluk).toString("utf8"))); } catch (e) { reject(e); }
    });
    akis.on("end", () => reject(new Error("mesaj gelmedi")));
  });
}

function mesajKodla(nesne) {
  const govde = Buffer.from(JSON.stringify(nesne), "utf8");
  const bas = Buffer.alloc(4);
  bas.writeUInt32LE(govde.length, 0);
  return Buffer.concat([bas, govde]);
}

async function ana() {
  let cevap;
  try { cevap = await isle(await mesajOku(process.stdin)); } catch (e) { cevap = { ok: false, hata: String((e && e.message) || e) }; }
  process.stdout.write(mesajKodla(cevap), () => process.exit(0));
}

if (require.main === module) ana();

module.exports = { portOku, baslaticiBul, portAcikMi, isle, mesajKodla, VARSAYILAN_PORT };
