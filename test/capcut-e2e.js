// CapCut helper'ı uçtan uca: gerçek sunucu ayağa kaldırılır, /capcut/* zinciri koşturulur.
//
// NEDEN AYRI: birim testleri (npm test) hiçbir şeye bağlı değil ve saniyeler sürüyor. Bu
// betik gerçek bir HTTP sunucusu açıyor, dosya sistemine yazıyor ve export doğrulaması için
// ffmpeg/ffprobe istiyor. `npm test` içine koymak suite'i kırılgan yapardı.
//
// NEDEN VAR: bu senaryolar üç gerçek lifecycle hatasını yakaladı — bayat export'un yeni
// çıktı sanılması, girdi değişince tazelik filtresinin kendini kapatması ve kimliği bilinmeyen
// medyanın "yüklü" sayılması. Hiçbiri birim testiyle görünmüyordu.
//
// Kullanım:  npm run capcut-e2e
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 8813);
const TABAN = "http://127.0.0.1:" + PORT;
const IZOLE = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-capcut-e2e-"));
const CAPCUT_KOK = path.join(IZOLE, "projeler");
const EXPORT_DIR = path.join(IZOLE, "export");
const YUKLEME = path.join(IZOLE, "yukleme");
for (const d of [CAPCUT_KOK, EXPORT_DIR, YUKLEME]) fs.mkdirSync(d, { recursive: true });

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const ffmpegVar = spawnSync(FFMPEG, ["-version"], { stdio: "ignore" }).status === 0;

let gecen = 0, kalan = 0;
const kontrol = (ad, kosul, ek = "") => {
  if (kosul) { gecen++; console.log("  ok   " + ad + (ek ? " · " + ek : "")); }
  else { kalan++; console.log("  HATA " + ad + (ek ? " · " + ek : "")); }
};
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

const N = 4, SES_SN = 16;   // SES_GERCEK ölçümünün fallbackı — ondan ÖNCE tanımlı olmalı.

// Görselin içeriğine bakılmıyor (yalnızca varlığı + CapCut açarken kullanır), ama SES GERÇEK
// olmalı: helper sahne sürelerini sesin ffprobe ile ölçülen uzunluğundan türetiyor —
// çağıranın bildirdiği süreye güvenmiyor.
const GORSEL = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const SES_YOL = path.join(IZOLE, "ses.mp3");
if (ffmpegVar) {
  spawnSync(FFMPEG, ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=16",
    "-c:a", "libmp3lame", SES_YOL], { stdio: "ignore" });
}
const SES = ffmpegVar ? fs.readFileSync(SES_YOL) : Buffer.alloc(0);

// MP3'ün GERÇEK uzunluğu 16,000 sn değil: encoder gapless padding ekliyor ve miktarı
// lame sürümüne göre değişiyor (Windows'ta 16.000, ubuntu runner'da 16.039). Beklenen
// süreyi nominal 16'ya sabitlemek testi platforma bağlı kılıyordu. Sınanan şey "mp3 tam
// 16 sn mi" değil, "proje süresi sesin ÖLÇÜLEN uzunluğunu izliyor mu".
const SES_GERCEK = ffmpegVar ? (() => {
  const r = spawnSync(process.env.FFPROBE || "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", SES_YOL], { encoding: "utf8" });
  return Number(String(r.stdout || "").trim()) || SES_SN;
})() : SES_SN;

// Sahne süreleri ve altyazı segmentleri artık YARDIMCIDA türetiliyor (FFmpeg ile aynı
// zamanlama kaynağı); istek yalnızca girdileri taşıyor.
const zaman = (sn) => "00:00:" + String(Math.floor(sn)).padStart(2, "0") + ",000";
const srtUret = (adet) => Array.from({ length: adet }, (_, i) =>
  (i + 1) + "\n" + zaman(i * 4) + " --> " + zaman(i * 4 + 3) + "\nAltyazi satiri " + (i + 1) + "\n").join("\n");
const ayar = { genislik: 1920, yukseklik: 1080, fps: 30, exportKlasorleri: [EXPORT_DIR] };

async function main() {
  if (!ffmpegVar) {
    // Sahne süreleri sesin gerçek uzunluğundan türetildiği için ffmpeg olmadan anlamlı bir
    // koşu yapılamaz. Sessizce yanlış sonuç vermektense açıkça atlanıyor.
    console.log("ffmpeg bulunamadı — CapCut e2e atlandı (npm test etkilenmez)");
    process.exit(0);
  }
  const srv = spawn(process.execPath, [path.join(KOK, "ffmpeg-helper", "server.js")], {
    env: { ...process.env, PORT: String(PORT), YUKLEME_DIR: YUKLEME, CIKTI_DIR: path.join(IZOLE, "cikti"), CAPCUT_KOK },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  srv.stdout.on("data", (d) => { log += d; });
  srv.stderr.on("data", (d) => { log += d; });

  try {
    let token = null;
    for (let i = 0; i < 60 && !token; i++) {
      await bekle(200);
      try { const j = await (await fetch(TABAN + "/session")).json(); if (j.token) token = j.token; } catch (e) {}
    }
    if (!token) throw new Error("helper açılmadı:\n" + log);
    const H = { Authorization: "Bearer " + token };
    const jget = async (u) => (await fetch(TABAN + u, { headers: H })).json();
    const jpost = async (u, g) => (await fetch(TABAN + u, {
      method: "POST", headers: { ...H, ...(g ? { "Content-Type": "application/json" } : {}) },
      body: g ? JSON.stringify(g) : undefined,
    })).json();
    const hazirla = (jobId, ek = {}) => jpost("/capcut/hazirla", {
      jobId, gorselSayisi: N, srt: srtUret(ek.cue || 4), ayar,
      ...(ek.medyaIzi !== undefined ? { medyaIzi: ek.medyaIzi } : {}),
    });
    const medyaYukle = async (isId) => {
      for (let i = 0; i < N; i++) {
        await fetch(`${TABAN}/capcut/${isId}/gorsel/${i}`, { method: "POST", headers: { ...H, "Content-Type": "image/jpeg" }, body: GORSEL });
      }
      await fetch(`${TABAN}/capcut/${isId}/ses`, { method: "POST", headers: { ...H, "Content-Type": "audio/mpeg" }, body: SES });
    };

    // --- kimlik ad alanı ---------------------------------------------------
    const JOB = "e2e_job";
    let r = await hazirla(JOB, { medyaIzi: "gen0" });
    const isId = r.isId;
    kontrol("iki motor ayrı iş klasörü kullanır",
      isId === crypto.createHash("sha256").update("capcut:" + JOB).digest("hex").slice(0, 32) &&
      isId !== crypto.createHash("sha256").update(JOB).digest("hex").slice(0, 32));

    await medyaYukle(isId);
    let o = await jpost(`/capcut/${isId}/olustur`);
    kontrol("proje üretiliyor", o.ok && o.sahne === N && Math.abs(o.sure - SES_GERCEK) < 0.01, o.ok ? o.sure + " sn" : JSON.stringify(o));

    // --- devam (idempotens) ------------------------------------------------
    r = await hazirla(JOB, { medyaIzi: "gen0" });
    kontrol("aynı girdi + aynı medya → devam, proje ve medya korunur",
      r.devam === true && r.projeHazir === true && r.gorseller.every(Boolean) && r.ses);

    // --- export yakalama ---------------------------------------------------
    {
      const uretim = Date.now();
      const dosya = path.join(EXPORT_DIR, o.proje + ".mp4");
      const mp4 = (genislik, yukseklik, sure) => spawnSync(FFMPEG, ["-y", "-v", "error",
        "-f", "lavfi", "-i", `testsrc2=size=${genislik}x${yukseklik}:rate=30:duration=${sure}`,
        "-f", "lavfi", "-i", `sine=frequency=440:duration=${sure}`,
        "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-shortest", dosya], { stdio: "ignore" });

      // MEDYA KİRASI: yoklama kirayı uzatmalı. Uzatmazsa AKTİF OLARAK İZLENEN iş bile 7 gün
      // sonra medyasını kaybeder ve operatörün açık draft'ı sessizce bozulur. (Yenileme bir
      // ara /ses route'una düşmüştü; testi olmadığı için fark edilmedi.)
      {
        const metaYolu = path.join(YUKLEME, isId, "meta.json");
        const m = JSON.parse(fs.readFileSync(metaYolu, "utf8"));
        m.kiraSonu = Date.now() + 12 * 60 * 60 * 1000;   // kiranın son gününe çekildi
        fs.writeFileSync(metaYolu, JSON.stringify(m));
        await jget(`/capcut/${isId}/durum`);
        const yeni = JSON.parse(fs.readFileSync(metaYolu, "utf8"));
        const kalanGun = (Number(yeni.kiraSonu) - Date.now()) / 86400000;
        kontrol("durum yoklaması medya kirasını uzatır", kalanGun > 6, kalanGun.toFixed(2) + " gün");
      }

      mp4(1920, 1080, SES_SN);
      const eski = new Date(uretim - 60 * 60 * 1000);
      fs.utimesSync(dosya, eski, eski);
      await jget(`/capcut/${isId}/durum`);
      let d = await jget(`/capcut/${isId}/durum`);
      kontrol("proje üretiminden ÖNCEKİ export kabul edilmez", d.durum === "bekleniyor", d.durum);

      fs.utimesSync(dosya, new Date(), new Date());
      await bekle(1200);
      await jget(`/capcut/${isId}/durum`);
      d = await jget(`/capcut/${isId}/durum`);
      kontrol("taze export kabul edilir", d.durum === "hazir", d.durum);

      mp4(1280, 720, SES_SN);
      await bekle(1200);
      await jget(`/capcut/${isId}/durum`);
      d = await jget(`/capcut/${isId}/durum`);
      kontrol("720p export reddedilir", d.durum === "gecersiz", (d.hatalar || []).join(" | "));

      mp4(1920, 1080, SES_SN + 5);
      await bekle(1200);
      await jget(`/capcut/${isId}/durum`);
      d = await jget(`/capcut/${isId}/durum`);
      kontrol("süresi tutmayan export reddedilir (yanlış projeyi export etme)", d.durum === "gecersiz", (d.hatalar || []).join(" | "));

      mp4(1920, 1080, SES_SN);
      await bekle(1200);
      await jget(`/capcut/${isId}/durum`);
      await jget(`/capcut/${isId}/durum`);
    }

    // --- medya değişimi ----------------------------------------------------
    r = await hazirla(JOB, { medyaIzi: "gen1" });
    kontrol("medya değişti → proje geçersiz, medya silinir",
      r.devam === false && r.projeHazir === false && r.gorseller.every((x) => !x) && !r.ses);
    let d2 = await jget(`/capcut/${isId}/durum`);
    kontrol("proje yeniden üretilmeden eski export kabul edilmez", d2.durum === "proje_yok", d2.durum);

    // --- kurgu değişimi ----------------------------------------------------
    await medyaYukle(isId);
    await jpost(`/capcut/${isId}/olustur`);
    r = await hazirla(JOB, { cue: 3, medyaIzi: "gen1" });
    kontrol("kurgu değişti → proje geçersiz ama medya korunur",
      r.devam === false && r.projeHazir === false && r.gorseller.every(Boolean) && r.ses);

    // --- medya kimliği matrisi ---------------------------------------------
    const JOB2 = "e2e_goc";
    let g = await hazirla(JOB2);                      // medyaIzi YOK
    const isId2 = g.isId;
    await medyaYukle(isId2);
    g = await hazirla(JOB2);                          // null → null
    kontrol("kimlik yok → dosyalar diskte ama 'yüklü' sayılmaz",
      g.gorseller.every((x) => !x) && !g.ses && fs.existsSync(path.join(YUKLEME, isId2, "img_0000.jpg")));

    g = await hazirla(JOB2, { medyaIzi: "gen1" });     // null → bilinen (göç)
    kontrol("null → bilinen: tam yeniden yükleme zorlanır",
      g.devam === false && g.gorseller.every((x) => !x) && !g.ses);

    await medyaYukle(isId2);
    g = await hazirla(JOB2, { medyaIzi: "gen1" });     // bilinen → bilinen
    kontrol("kimlik oturunca normal devam", g.devam === true && g.gorseller.every(Boolean) && g.ses);

    g = await hazirla(JOB2);                          // bilinen → null
    kontrol("bilinen → null: tam yeniden yükleme zorlanır",
      g.devam === false && g.gorseller.every((x) => !x) && !g.ses);

    // --- girdi doğrulama ---------------------------------------------------
    const bozuk = await jpost("/capcut/hazirla", { jobId: "x", gorselSayisi: 0, srt: "", ayar });
    kontrol("geçersiz görsel sayısı reddedilir", bozuk.ok === false);
  } finally {
    // Sunucu ölürken uçuşta bir istek kalmış olabilir; klasörü hemen silmek o isteğin
    // "dosya okunamadı" hatasını stderr'e düşürüyordu. Sabit uyku yerine ÇIKIŞ OLAYI
    // bekleniyor — yavaş makinede sabit süre yetmeyip test yine gürültü üretirdi.
    const oldu = new Promise((r) => srv.once("exit", r));
    srv.kill();
    await Promise.race([oldu, bekle(2000)]);
    try { fs.rmSync(IZOLE, { recursive: true, force: true }); } catch (e) {}
  }

  console.log("\n" + gecen + " geçti, " + kalan + " kaldı");
  process.exit(kalan === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
