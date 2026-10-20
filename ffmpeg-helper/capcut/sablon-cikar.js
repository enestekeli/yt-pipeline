// Şablon çıkarıcı — GELİŞTİRME ARACI, üretimde çalışmaz.
//
// CapCut draft şeması belgelenmemiş ve sürümle değişiyor. Bu yüzden draft'ı spec'ten
// üretmiyoruz: CapCut'ın KENDİ oluşturduğu küçük bir projeyi şablon alıp nesnelerini
// klonluyoruz (bkz. taslak.js). Bu betik o şablonu CapCut'ın klasöründen alıp repoya
// taşınabilir ve KİŞİSEL VERİDEN ARINDIRILMIŞ hale getirir.
//
// CapCut güncellenip şema değişirse yapılacak tek şey: aşağıdaki gibi yeni bir referans
// proje kurup bu betiği yeniden koşturmak. Kod değişmez.
//
// Referans projenin içermesi gerekenler (hepsi ayrı bir kalıp için lazım):
//   · 3 fotoğraf: 1) Ölçek %100→%120  2) Ölçek %120→%100  3) keyframesiz
//   · 1→2 ve 2→3 arasında Karıştır (Mix) geçişi
//   · 1 ses
//   · 2 ayrı metin (altyazı)
//
// Kullanım:  node ffmpeg-helper/capcut/sablon-cikar.js [proje-adi]
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const PROJE = process.argv[2] || "sablon";
const CAPCUT_KOK = path.join(os.homedir(), "AppData", "Local", "CapCut", "User Data", "Projects", "com.lveditor.draft");
const KAYNAK = path.join(CAPCUT_KOK, PROJE);
const HEDEF = path.join(__dirname, "sablon");

// Şablon sürüm kontrolüne giriyor: makineye özgü kimlikler ve kişisel dosya yolları KALMAMALI.
//
// Ama şablondaki bazı yollar İŞLEVSEL: yazı tipi (CapCut kurulumundaki en.ttf) ve geçişin
// effect önbelleği. Bunlar silinemez, taşınabilir hale getirilmeli → kullanıcı klasörü
// %KULLANICI_KOK% belirtecine çevriliyor, taslak.js üretim anında yerele geri koyuyor.
const KULLANICI_BELIRTECI = "%KULLANICI_KOK%";

// device_id/hard_disk_id birden fazla yerde geçiyor (platform + last_modified_platform);
// tek tek adreslemek yerine ağacın tamamı geziliyor.
function kimlikleriTemizle(nesne) {
  if (!nesne || typeof nesne !== "object") return;
  if (Array.isArray(nesne)) { for (const x of nesne) kimlikleriTemizle(x); return; }
  for (const [k, v] of Object.entries(nesne)) {
    if ((k === "device_id" || k === "hard_disk_id") && typeof v === "string") nesne[k] = "0".repeat(32);
    else if (k === "mac_address" && typeof v === "string") nesne[k] = "";
    else kimlikleriTemizle(v);
  }
}

function kisiselVeriyiTemizle(draft) {
  kimlikleriTemizle(draft);
  const yolTemizle = (nesne, alan, yeni) => { if (nesne && typeof nesne[alan] === "string") nesne[alan] = yeni; };
  for (const [kategori, liste] of Object.entries(draft.materials || {})) {
    if (!Array.isArray(liste)) continue;
    for (const m of liste) {
      // Medya yolları üretimde zaten değiştiriliyor; şablonda tutmanın sebebi yok.
      if (kategori === "videos") { yolTemizle(m, "path", "SABLON_GORSEL"); yolTemizle(m, "material_name", "sablon.jpg"); }
      if (kategori === "audios") { yolTemizle(m, "path", "SABLON_SES"); yolTemizle(m, "name", "sablon.mp3"); }
    }
  }
  return draft;
}

// Kullanıcı klasörünü belirtece çevir (ters bölü / düz bölü ve JSON içine kaçışlanmış hâlleri).
function yollariBelirtecle(metin) {
  const ev = os.homedir();
  return metin
    .split(ev.replace(/\\/g, "/")).join(KULLANICI_BELIRTECI)
    .split(ev.replace(/\\/g, "\\\\")).join(KULLANICI_BELIRTECI)
    .split(ev).join(KULLANICI_BELIRTECI);
}

// Proje kabuğunun yan dosyaları. İçerikleri projeye özgü değil; CapCut'ın açılışta beklediği
// dosyalar. draft_cover.jpg ve key_value.json BİLEREK alınmıyor: biri kullanıcının görseli,
// diğeri kullanılan materyallerin adlarını taşıyor.
// template-2.tmp BİLEREK yok: draft_content.json'un birebir kopyası, üretimde oluşturuluyor.
// sema-yama.js de kullanıyor: CapCut'ın yeniden yazdığı projeden yan dosyaları aynı kurallarla alır.
const YAN_DOSYALAR = ["draft_agency_config.json", "draft_biz_config.json", "draft_settings",
                      "attachment_pc_common.json", "performance_opt_info.json", "draft.extra",
                      "draft_virtual_store.json", "attachment_editing.json"];
const TIMELINE_YAN_DOSYALAR = ["attachment_pc_common.json", "attachment_editing.json", "draft.extra"];

function yanDosyalariAktar(KAYNAK, HEDEF) {
  const alinan = [];
  fs.mkdirSync(HEDEF, { recursive: true });
  for (const d of YAN_DOSYALAR) {
    const kaynak = path.join(KAYNAK, d);
    if (!fs.existsSync(kaynak)) continue;
    if (d === "draft_agency_config.json") {
      // Bu dosya kullanıcının kaynak fotoğraflarının yollarını listeliyor → boşalt.
      const cfg = JSON.parse(fs.readFileSync(kaynak, "utf8"));
      cfg.marterials = [];
      fs.writeFileSync(path.join(HEDEF, d), JSON.stringify(cfg), "utf8");
    } else if (d === "draft.extra") {
      fs.copyFileSync(kaynak, path.join(HEDEF, d)); // ikili, yol içermiyor
    } else {
      fs.writeFileSync(path.join(HEDEF, d), yollariBelirtecle(fs.readFileSync(kaynak, "utf8")), "utf8");
    }
    alinan.push(d);
  }

  // Zaman çizelgesi klasörünün yan dosyaları (CapCut 9.x çok çizelgeli yapı).
  const kaynakTl = path.join(KAYNAK, "Timelines");
  const tlId = fs.existsSync(kaynakTl) ? fs.readdirSync(kaynakTl).find((x) => fs.statSync(path.join(kaynakTl, x)).isDirectory()) : null;
  if (tlId) {
    const hedefTl = path.join(HEDEF, "timeline");
    fs.mkdirSync(hedefTl, { recursive: true });
    for (const d of TIMELINE_YAN_DOSYALAR) {
      const kaynak = path.join(kaynakTl, tlId, d);
      if (!fs.existsSync(kaynak)) continue;
      if (d === "draft.extra") fs.copyFileSync(kaynak, path.join(hedefTl, d));
      else fs.writeFileSync(path.join(hedefTl, d), yollariBelirtecle(fs.readFileSync(kaynak, "utf8")), "utf8");
    }
  }
  return alinan;
}

// draft_meta_info iskeleti: kimlik/yol/zaman alanları boş, materyal listeleri boş.
function metaIskeleti(meta) {
  const m = JSON.parse(JSON.stringify(meta));
  m.draft_id = "";
  m.draft_name = "";
  m.draft_fold_path = "";
  m.draft_root_path = "";
  m.draft_cover = "";
  m.tm_draft_create = 0;
  m.tm_draft_modified = 0;
  m.tm_duration = 0;
  m.draft_materials = (m.draft_materials || []).map((b) => ({ ...b, value: [] }));
  return m;
}

function klasoruBosalt(dizin) {
  if (!fs.existsSync(dizin)) return;
  for (const ad of fs.readdirSync(dizin)) {
    const tam = path.join(dizin, ad);
    try {
      if (fs.statSync(tam).isDirectory()) { klasoruBosalt(tam); fs.rmdirSync(tam); }
      else fs.unlinkSync(tam);
    } catch (e) { /* kilitliyse üzerine yazılacak */ }
  }
}

function main() {
  if (!fs.existsSync(path.join(KAYNAK, "draft_content.json"))) {
    console.error("Şablon projesi bulunamadı: " + KAYNAK);
    console.error("CapCut'ta yukarıdaki içerikle bir proje kurup adını '" + PROJE + "' koy, CapCut'ı kapat, tekrar dene.");
    process.exit(1);
  }

  const draft = JSON.parse(fs.readFileSync(path.join(KAYNAK, "draft_content.json"), "utf8"));
  // ŞEMAYI SON YAZAN SÜRÜM BELİRLER, oluşturan değil.
  // `platform.app_version` projeyi İLK kuran sürümde donuyor; proje daha yeni bir CapCut'ta
  // açılıp kaydedildiğinde şema göç ediyor ama bu alan değişmiyor. Ölçülen vaka: draft
  // 9.3.0'da kurulmuş, 9.4.0'da kaydedilmiş, new_version 183 → 185 olmuş; bu alan hâlâ
  // 9.3.0 diyordu. Şablon 9.4 şemasıyla çıkarılıp SURUM.json'a 9.3.0 yazılınca
  // surum.js kurulu 9.4 ile karşılaştırıp sonsuza kadar uyumsuz raporlardı — yani
  // operatör doğru işi yapmasına rağmen guard susmazdı.
  const platform = draft.last_modified_platform || draft.platform || {};
  const surum = platform.app_version || (draft.platform && draft.platform.app_version) || "?";

  // Kalıpların gerçekten var olduğunu DOĞRULA. Eksik kalıpla çıkarılan şablon, üretimde
  // "proje açılıyor ama zoom yok" gibi sessiz hatalara dönüşür.
  const video = (draft.tracks || []).find((t) => t.type === "video");
  const text = (draft.tracks || []).find((t) => t.type === "text");
  const ses = (draft.tracks || []).find((t) => t.type === "audio");
  const sorunlar = [];
  if (!video || video.segments.length < 3) sorunlar.push("en az 3 görsel segmenti gerekli");
  else {
    const kf = video.segments.map((s) => (s.common_keyframes || []).some((k) => k.property_type === "KFTypeScaleX"));
    if (!kf[0] || !kf[1]) sorunlar.push("ilk iki görselde Ölçek (zoom) keyframe'i gerekli");
    if (kf[2]) sorunlar.push("üçüncü görsel KEYFRAMESİZ olmalı (sabit kalıp)");
  }
  if (!(draft.materials.transitions || []).length) sorunlar.push("en az bir geçiş (Karıştır) gerekli");
  if (!text || text.segments.length < 1) sorunlar.push("en az bir metin segmenti gerekli");
  if (!ses || ses.segments.length < 1) sorunlar.push("bir ses segmenti gerekli");
  if (sorunlar.length) {
    console.error("Şablon eksik:\n  - " + sorunlar.join("\n  - "));
    process.exit(1);
  }

  // Windows'ta klasörün KENDİSİ (dizin dinleyicisi / indeksleyici) kilitli olabiliyor ve
  // rmSync EPERM veriyor. Klasörü silmek yerine içini boşaltmak yeterli.
  klasoruBosalt(HEDEF);
  fs.mkdirSync(HEDEF, { recursive: true });
  fs.writeFileSync(path.join(HEDEF, "draft_content.json"),
    yollariBelirtecle(JSON.stringify(kisiselVeriyiTemizle(draft), null, 1)), "utf8");

  const alinan = yanDosyalariAktar(KAYNAK, HEDEF);

  // draft_meta_info: kimlik/yol/zaman alanları üretimde yeniden yazılıyor; burada iskelet olarak
  // saklanıyor ki CapCut'ın beklediği alan kümesi elde kalsın.
  const meta = JSON.parse(fs.readFileSync(path.join(KAYNAK, "draft_meta_info.json"), "utf8"));
  fs.writeFileSync(path.join(HEDEF, "draft_meta_info.json"), JSON.stringify(metaIskeleti(meta), null, 1), "utf8");

  fs.writeFileSync(path.join(HEDEF, "SURUM.json"), JSON.stringify({
    capcut_surum: surum,
    draft_version: draft.version,
    draft_new_version: draft.new_version,
    cikarildi: new Date().toISOString(),
    kaynak_proje: PROJE
  }, null, 1), "utf8");

  console.log("Şablon çıkarıldı → " + HEDEF);
  console.log("  CapCut sürümü: " + surum + " · draft version " + draft.version + " / " + draft.new_version);
  console.log("  görsel segmenti: " + video.segments.length + " · metin: " + text.segments.length + " · geçiş: " + draft.materials.transitions.length);
  console.log("  yan dosyalar: " + alinan.join(", "));
  // Son güvenlik: şablonda kullanıcı klasörü kalmışsa çıkarma başarısız sayılır.
  const kalinti = [];
  const tara = (dizin) => {
    for (const ad of fs.readdirSync(dizin)) {
      const tam = path.join(dizin, ad);
      if (fs.statSync(tam).isDirectory()) { tara(tam); continue; }
      if (ad === "draft.extra") continue; // ikili
      if (fs.readFileSync(tam, "utf8").includes(os.homedir().replace(/\\/g, "/")) ||
          fs.readFileSync(tam, "utf8").includes(os.homedir())) kalinti.push(path.relative(HEDEF, tam));
    }
  };
  tara(HEDEF);
  if (kalinti.length) {
    console.error("HATA: şablonda kullanıcı klasörü kaldı → " + kalinti.join(", "));
    process.exit(1);
  }
  console.log("  kişisel veri denetimi: temiz");
}

// Modül olarak da kullanılıyor (sema-yama.js); doğrudan çalıştırılınca şablonu çıkarır.
if (require.main === module) main();

module.exports = { kisiselVeriyiTemizle, yollariBelirtecle, yanDosyalariAktar, metaIskeleti, KULLANICI_BELIRTECI };
