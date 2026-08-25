// CapCut yerel kaynak katalogu — SALT OKUNUR.
//
// CapCut indirdiği her efekti kendi SQLite kataloğunda tutuyor:
//   %LOCALAPPDATA%/CapCut/User Data/Cache/ressdk_db/<hane>/rp.db
// İçinde efektin adı (arayüzdeki Türkçe adıyla), effect_id/resource_id ve türü var. Yani
// "Daktilo animasyonunu kullan" demek için kimliği elle yazmak gerekmiyor — operatör o
// efekti CapCut'ta bir kez indirmişse katalogda duruyor.
//
// KIRMIZI ÇİZGİ: bu veritabanına ASLA YAZILMAZ. CapCut'ın kendi durumu; bozarsak
// kullanıcının kurulumunu bozarız. Salt okunur açılıyor, kilitliyse kopyası okunuyor.
//
// TÜR KODLARI TAHMİN DEĞİL: şablonumuz Rosetta taşı olarak kullanıldı — içindeki ÇALIŞAN
// kimlikler katalogda arandı ve türleri okundu:
//   6724916044072227332 "Aydınlatma"  → tip 18   (metin animasyonu)
//   6724919382104871427 "Karartma"    → tip 18
//   7194814295517958657 "parlak neon" → tip 29   (metin parıltısı)
// Doğrulanmamış türler numarasıyla duruyor; ileride aynı yöntemle çapalanır.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const KOK = process.env.CAPCUT_RESSDK
  || path.join(os.homedir(), "AppData", "Local", "CapCut", "User Data", "Cache", "ressdk_db");

// KATALOG ≠ KULLANILABİLİR. Ölçüldü: katalogda 597 metin animasyonu var ama diskte YALNIZCA
// 8'i. CapCut katalogu sunucudan alıyor, paketi ise efekt ilk kez kullanıldığında indiriyor.
// Draft'ta indirilmemiş bir efekte referans vermek, operatörün projeyi açtığında eksik/boş
// efekt görmesi demek — üstelik bunu ancak CapCut'ı açınca fark eder.
//
// Paket yolu: Cache/effect/<resource_id>/<md5>. md5 katalogdan geliyor ve ölçümde klasör
// adıyla birebir eşleşti.
const EFEKT_CACHE = process.env.CAPCUT_EFEKT_CACHE
  || path.join(os.homedir(), "AppData", "Local", "CapCut", "User Data", "Cache", "effect");

function paketYolu(kayit, cacheDizin) {
  if (!kayit || !kayit.resourceId || !kayit.md5) return null;
  const yol = path.join(cacheDizin || EFEKT_CACHE, String(kayit.resourceId), String(kayit.md5));
  try { return fs.statSync(yol).isDirectory() ? yol : null; } catch (e) { return null; }
}

// Şablondan çapalanmış türler. Anahtar = bizim sözleşmemizdeki ad.
const TURLER = {
  metinAnimasyonu: 18,
  metinParlamasi: 29,
};

function veritabanlari(kok) {
  const dizin = kok || KOK;
  let adlar = [];
  try { adlar = fs.readdirSync(dizin); } catch (e) { return []; }
  return adlar
    .map((ad) => path.join(dizin, ad, "rp.db"))
    .filter((yol) => { try { return fs.statSync(yol).isFile(); } catch (e) { return false; } });
}

// CapCut açıkken dosya kilitli olabiliyor. Kopyalayıp okumak, kullanıcının uygulamasını
// kapatmasını beklemekten iyi — ve yazma riski sıfır kalıyor.
function acKopyalayarak(yol) {
  const { DatabaseSync } = require("node:sqlite");
  try { return { db: new DatabaseSync(yol, { readOnly: true }), gecici: null }; }
  catch (e) {
    const gecici = path.join(os.tmpdir(), "capcut-katalog-" + process.pid + "-" + path.basename(path.dirname(yol)) + ".db");
    fs.copyFileSync(yol, gecici);
    return { db: new DatabaseSync(gecici, { readOnly: true }), gecici };
  }
}

// Tek tür için kayıtlar. Aynı ad birden çok veritabanında olabiliyor (CapCut sürüm sürüm
// katalog tutuyor); ad bazında TEKİLLEŞTİRİLİYOR, ilk bulunan kalıyor.
function tara(tip, secenekler = {}) {
  const bulunan = new Map();
  for (const yol of veritabanlari(secenekler.kok)) {
    let acik = null;
    try {
      acik = acKopyalayarak(yol);
      const satirlar = acik.db.prepare(
        "select title, cast(effect_id as text) eid, cast(resource_id as text) rid, md5 from effect where effect_type = ? and title is not null"
      ).all(Number(tip));
      for (const r of satirlar) {
        const ad = String(r.title || "").trim();
        if (!ad || bulunan.has(ad)) continue;
        const kayit = { ad, effectId: r.eid, resourceId: r.rid || r.eid, md5: r.md5 || "" };
        kayit.yol = paketYolu(kayit, secenekler.cacheDizin);
        kayit.diskte = !!kayit.yol;
        bulunan.set(ad, kayit);
      }
    } catch (e) {
      // Tek bir veritabanının okunamaması tüm taramayı düşürmemeli.
    } finally {
      if (acik && acik.db) { try { acik.db.close(); } catch (e) {} }
      if (acik && acik.gecici) { try { fs.rmSync(acik.gecici, { force: true }); } catch (e) {} }
    }
  }
  return [...bulunan.values()].sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
}

// Ada göre tek kayıt. Eşleşme Türkçe duyarsız: operatör dashboard'a "daktilo" yazınca
// katalogdaki "Daktilo" bulunmalı.
const norm = (s) => String(s || "").toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();

function bul(tip, ad, secenekler = {}) {
  const hedef = norm(ad);
  return tara(tip, secenekler).find((x) => norm(x.ad) === hedef) || null;
}

// Üretimde KULLANILABİLİR olanlar. Dashboard yalnızca bunları göstermeli: listede görünüp
// seçilince çalışmayan bir efekt, hatayı operatörün üstüne yıkmak olur.
function kullanilabilirler(tip, secenekler = {}) {
  return tara(tip, secenekler).filter((x) => x.diskte);
}

function katalogUret(secenekler = {}) {
  const cikti = { uretildi: new Date().toISOString(), turler: {} };
  for (const [isim, tip] of Object.entries(TURLER)) {
    const hepsi = tara(tip, secenekler);
    cikti.turler[isim] = { tip, toplam: hepsi.length, kayitlar: hepsi.filter((x) => x.diskte) };
  }
  return cikti;
}

if (require.main === module) {
  const k = katalogUret();
  for (const [isim, veri] of Object.entries(k.turler)) {
    console.log(isim + " (tip " + veri.tip + "): " + veri.kayitlar.length + " kullanılabilir / " + veri.toplam + " katalogda");
    console.log("  örnek: " + veri.kayitlar.slice(0, 6).map((x) => x.ad).join(" · "));
  }
  const hedef = process.argv[2];
  if (hedef) { fs.writeFileSync(hedef, JSON.stringify(k, null, 1)); console.log("\nyazıldı → " + hedef); }
}

module.exports = { TURLER, tara, bul, kullanilabilirler, katalogUret, veritabanlari, paketYolu, EFEKT_CACHE };
