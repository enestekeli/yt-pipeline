#!/usr/bin/env node
// Otomatik semver bumper — conventional commit prefix'lerine bakarak sürüm hesaplar.
// feat: → minor bump, fix:/perf:/refactor: → patch bump, BREAKING CHANGE → major bump
// 3 dosyayı günceller: package.json, ffmpeg-helper/package.json, yt-extension/manifest.json
// Ardından git commit + tag atar.
//
// Kullanım:
//   node surum.js          → son tag'den bu yana commit'leri analiz et, oto bump
//   node surum.js --dry    → neyin çıkacağını göster, dosyaya dokunma
//   node surum.js --patch  → zorla patch
//   node surum.js --minor  → zorla minor
//   node surum.js --major  → zorla major

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const KOK = __dirname;
const DOSYALAR = [
  path.join(KOK, "package.json"),
  path.join(KOK, "ffmpeg-helper", "package.json"),
];
const MANIFEST = path.join(KOK, "yt-extension", "manifest.json");

const args = process.argv.slice(2);
const kuru = args.includes("--dry");
const zorlaMinor = args.includes("--minor");
const zorlaPatch = args.includes("--patch");
const zorlaMajor = args.includes("--major");

function git(cmd) {
  try {
    return execSync("git " + cmd, { cwd: KOK, encoding: "utf8" }).trim();
  } catch (e) {
    return "";
  }
}

function mevcutSurum() {
  const pkg = JSON.parse(fs.readFileSync(DOSYALAR[0], "utf8"));
  return pkg.version;
}

function sonTag() {
  // git describe Windows'ta stderr yönlendirmesi olmadan catch'e düşebilir.
  // Bunun yerine tag listesini versiyon sırasına göre sıralayıp en büyüğünü al.
  const liste = git("tag -l --sort=-v:refname");
  if (!liste) return null;
  const ilk = liste.split(/\r?\n/).find((t) => /^v\d/.test(t.trim()));
  return ilk ? ilk.trim() : null;
}

function commitAnaliz(baslangic) {
  const aralik = baslangic ? baslangic + "..HEAD" : "HEAD";
  const log = git("log " + aralik + " --pretty=format:%s");
  if (!log) return { major: 0, minor: 0, patch: 0, satirlar: [] };

  const satirlar = log.split("\n").filter(Boolean);
  let major = 0, minor = 0, patch = 0;

  for (const s of satirlar) {
    if (/BREAKING CHANGE|!:/.test(s)) { major++; continue; }
    if (/^feat(\(.+\))?:/.test(s)) { minor++; continue; }
    if (/^(fix|perf|refactor)(\(.+\))?:/.test(s)) { patch++; continue; }
  }
  return { major, minor, patch, satirlar };
}

function bump(versiyon, tip) {
  const [maj, min, pat] = versiyon.split(".").map(Number);
  if (tip === "major") return [maj + 1, 0, 0].join(".");
  if (tip === "minor") return [maj, min + 1, 0].join(".");
  return [maj, min, pat + 1].join(".");
}

function jsonGuncelle(dosya, yeniSurum) {
  const icerik = fs.readFileSync(dosya, "utf8");
  const obj = JSON.parse(icerik);
  obj.version = yeniSurum;
  // Orijinal formatı koru (boşluk sayısını tespit et)
  const girinti = icerik.match(/^(\s+)"/m)?.[1]?.length || 2;
  fs.writeFileSync(dosya, JSON.stringify(obj, null, girinti) + "\n", "utf8");
}

function manifestGuncelle(dosya, yeniSurum) {
  const icerik = fs.readFileSync(dosya, "utf8");
  // manifest.json'daki "version" satırını güncelle (manifest_version'a dokunma)
  const guncellendi = icerik.replace(
    /("version"\s*:\s*)"[^"]*"/,
    `$1"${yeniSurum}"`
  );
  if (guncellendi === icerik) {
    console.warn("[uyarı] manifest.json'da version alanı bulunamadı, atlandı.");
    return;
  }
  fs.writeFileSync(dosya, guncellendi, "utf8");
}

// Ana akış
const mevcut = mevcutSurum();
const tag = sonTag();
const analiz = commitAnaliz(tag);

let tip;
if (zorlaMajor) tip = "major";
else if (zorlaMinor) tip = "minor";
else if (zorlaPatch) tip = "patch";
else if (analiz.major > 0) tip = "major";
else if (analiz.minor > 0) tip = "minor";
else if (analiz.patch > 0) tip = "patch";
else {
  console.log("[surum] Son tag'den bu yana bump edilecek commit yok.");
  console.log("        --patch / --minor / --major ile zorla bump yapabilirsin.");
  process.exit(0);
}

const yeni = bump(mevcut, tip);

console.log("[surum] Son tag:", tag || "(yok — tüm geçmiş tarandı)");
console.log("[surum] Commit özeti:", analiz.satirlar.length, "commit");
console.log("        feat:", analiz.minor, "| fix/perf:", analiz.patch, "| BREAKING:", analiz.major);
console.log("[surum] Tip:", tip, "→", mevcut, "→", yeni);

if (kuru) {
  console.log("[surum] --dry modu: dosyalara dokunulmadı.");
  process.exit(0);
}

// Dosyaları güncelle
for (const d of DOSYALAR) jsonGuncelle(d, yeni);
manifestGuncelle(MANIFEST, yeni);

// Git commit + tag
const degistirildi = [
  "package.json",
  "ffmpeg-helper/package.json",
  "yt-extension/manifest.json",
].join(" ");

try {
  execSync("git add " + degistirildi, { cwd: KOK });
  execSync(`git commit -m "chore: surum ${yeni}"`, { cwd: KOK });
  execSync(`git tag v${yeni}`, { cwd: KOK });
  console.log("[surum] ✓ v" + yeni + " commit + tag oluşturuldu.");
  console.log("        Push için: git push && git push --tags");
} catch (e) {
  console.error("[surum] git işlemi başarısız:", e.message);
  process.exit(1);
}
