// CapCut şema yaması — şablonu YENİ CapCut sürümüne UI'sız taşır.
//
// Draft şeması belgelenmemiş ve CapCut sürümle değiştiriyor; şablon CapCut'ın kendi yazdığı
// bir projeden klonlanıyor (bkz. sablon-cikar.js). Sürüm atlayınca şablonu yenilemenin tek
// yolu "CapCut'ta aç, kaydet" idi: operatör adımı, güncelleme anında en çok unutulan iş.
//
// ÖLÇÜM (2026-10-19, 9.4 → 9.5 → 9.6 çiftleri): CapCut eski şemalı bir draft'ı açınca onu
// yeni şemayla YENİDEN YAZIYOR ve açarken eski hâlini draft_content.json.bak'a alıyor. Geçiş
// hep aynı biçimde: var olan nesnelere yeni alanlar (sabit varsayılanlarla) ekleniyor, sürüm
// numaraları yazılıyor. Değer değişiklikleri kullanıcı düzenlemesi ya da CapCut'ın her
// kayıtta yeniden ürettiği kimlikler (loudnesses / vocal_separations) — şema değil.
//
// Buradan çıkan yöntem: aynı projenin "bizim yazdığımız" ve "CapCut'ın yeniden yazdığı"
// hâlleri karşılaştırılır; yalnız EKLENEN/SİLİNEN ANAHTAR kuralları alınır (değer sabitse
// sabit, uuid ise yeni uuid). Başka her şey (değişen değerler) yok sayılır; sabit olmayan ve
// uuid olmayan eklemeler GÜVENSİZ sayılır ve otomatik yama yapılmaz — eski elle yol kalır.
// Kural şablona uygulanır, SURUM.json yeni sürümü yazar, guard susar.
//
// Doğrulama CapCut'ın kendisiyle: yamalı şablondan kurulan ilk proje operatörce açılınca
// CapCut onu yeniden yazar; yeniden yazılan hâl bizimkine anahtar anahtar eşitse yama
// "doğrulandı" olur, yeni alan çıkarsa ikinci tur aynı makineyle uygulanır.
//
// SAF kısım: yamaTuret / yamaUygula / anahtarKumesi (dosya okumaz).
// IO kısım: kaynakCiftleri / sablonuYamala / otomatikBakim.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const cikar = require("./sablon-cikar.js");

const SABLON_DIZIN = path.join(__dirname, "sablon");
const YEDEK_DIZIN = path.join(__dirname, ".sablon-yedek");   // .gitignore'da
const VARSAYILAN_CAPCUT_KOK = path.join(os.homedir(), "AppData", "Local", "CapCut", "User Data", "Projects", "com.lveditor.draft");

const UUID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
// Bizim yazdığımız draft'ın dokunulmamış kopyası (taslak.js projeYaz yazar). CapCut açarken
// .bak alıyor ama ikinci açılışta .bak da yeni şemalı olur; bu kopya her zaman "bizim hâl".
const KAYNAK_KOPYA = "draft_content.ytp.json";
// Sürüm damgası taşıyan ama şema sayılmayan alanlar: makineye özel kimlikler.
const KIMLIK_ALANLARI = new Set(["device_id", "hard_disk_id", "mac_address"]);

const ucParca = (s) => String(s || "").split(".").slice(0, 3).map((x) => Number(x) || 0).join(".");
const uuid = () => crypto.randomUUID().toUpperCase();
const klon = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const nesneMi = (v) => v && typeof v === "object" && !Array.isArray(v);

// --- Saf: kural türetme ------------------------------------------------------

// eski: bizim yazdığımız draft, yeni: CapCut'ın aynı projeyi yeniden yazdığı hâl.
// Yol gösterimi: "materials.videos[]" (dizin indeksleri [] ile daraltılır).
function yamaTuret(eski, yeni) {
  const yollar = new Map();   // yol → { sayi, ekle: Map(k → [deger]), sil: Map(k → sayi) }
  const kayit = (yol) => {
    if (!yollar.has(yol)) yollar.set(yol, { sayi: 0, ekle: new Map(), sil: new Map() });
    return yollar.get(yol);
  };
  const gez = (x, y, yol) => {
    if (Array.isArray(x) && Array.isArray(y)) {
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i++) gez(x[i], y[i], yol + "[]");
      return;
    }
    if (!nesneMi(x) || !nesneMi(y)) return;
    const k = kayit(yol);
    k.sayi++;
    for (const a of Object.keys(y)) {
      if (!(a in x)) { if (!k.ekle.has(a)) k.ekle.set(a, []); k.ekle.get(a).push(y[a]); }
    }
    for (const a of Object.keys(x)) {
      if (!(a in y)) k.sil.set(a, (k.sil.get(a) || 0) + 1);
      else gez(x[a], y[a], yol ? yol + "." + a : a);
    }
  };
  gez(eski, yeni, "");

  const kurallar = [], guvensiz = [], atlanan = [];
  for (const [yol, k] of yollar) {
    const ekle = {}, sil = [];
    for (const [alan, degerler] of k.ekle) {
      if (degerler.length < k.sayi) { atlanan.push({ yol, alan, sebep: "kısmi: " + degerler.length + "/" + k.sayi + " nesnede eklendi" }); continue; }
      const ayrik = new Set(degerler.map((v) => JSON.stringify(v)));
      // ÖNCE uuid: tek nesneli yolda (kök, tek sesli materials.audios[]) her değer "sabit"
      // görünür; kimlik olan bir alan sabit diye şablona gömülürse her projede tekrarlanırdı.
      if (degerler.every((v) => typeof v === "string" && UUID.test(v))) ekle[alan] = { uuid: true };
      else if (ayrik.size === 1) ekle[alan] = { sabit: klon(degerler[0]) };
      else guvensiz.push({ yol, alan, sebep: "sabit değil, uuid değil (" + ayrik.size + " farklı değer)" });
    }
    for (const [alan, sayi] of k.sil) {
      if (sayi < k.sayi) { atlanan.push({ yol, alan, sebep: "kısmi silme: " + sayi + "/" + k.sayi }); continue; }
      sil.push(alan);
    }
    if (Object.keys(ekle).length || sil.length) kurallar.push({ yol, ekle, sil });
  }
  // Sürüm damgası: yalnız bu alanlar değer olarak taşınır. Kimlik alanları makineye özel.
  const lmp = nesneMi(yeni.last_modified_platform) ? yeni.last_modified_platform : {};
  const surum = { new_version: yeni.new_version, version: yeni.version, app_version: lmp.app_version };
  const platformDegisen = {};
  for (const [a, v] of Object.entries(lmp)) {
    if (KIMLIK_ALANLARI.has(a) || nesneMi(v) || Array.isArray(v)) continue;
    const eskiV = nesneMi(eski.last_modified_platform) ? eski.last_modified_platform[a] : undefined;
    if (JSON.stringify(eskiV) !== JSON.stringify(v)) platformDegisen[a] = v;
  }
  return { kurallar, surum, platform: platformDegisen, guvensiz, atlanan, gezilen: [...yollar.keys()] };
}

// "a.b[].c" → draft içinde eşleşen tüm nesneler.
function yolBul(kok, yol) {
  let dugumler = [kok];
  if (!yol) return dugumler.filter(nesneMi);
  for (const parca of yol.split(".")) {
    const m = /^([^[\]]*)((?:\[\])*)$/.exec(parca);
    if (!m) return [];
    const ad = m[1], derinlik = (m[2].length / 2) | 0;
    let sonraki = [];
    for (const d of dugumler) {
      if (!nesneMi(d) || !(ad in d)) continue;
      let katman = [d[ad]];
      for (let i = 0; i < derinlik; i++) katman = katman.flatMap((x) => (Array.isArray(x) ? x : []));
      sonraki = sonraki.concat(katman);
    }
    dugumler = sonraki;
  }
  return dugumler.filter(nesneMi);
}

// Kuralları şablona uygular. Var olan anahtara DOKUNMAZ (şablonun bilinçli değerleri korunur).
function yamaUygula(draft, yama) {
  const d = klon(draft);
  let uygulanan = 0;
  const eslesmeyen = [];
  for (const kural of yama.kurallar || []) {
    const dugumler = yolBul(d, kural.yol);
    if (!dugumler.length) { eslesmeyen.push(kural.yol); continue; }
    for (const n of dugumler) {
      for (const [alan, tarif] of Object.entries(kural.ekle || {})) {
        if (alan in n) continue;
        n[alan] = tarif.uuid ? uuid() : klon(tarif.sabit);
        uygulanan++;
      }
      for (const alan of kural.sil || []) {
        if (!(alan in n)) continue;
        delete n[alan];
        uygulanan++;
      }
    }
  }
  const s = yama.surum || {};
  let surumDegisti = false;
  if (s.new_version !== undefined && d.new_version !== s.new_version) { d.new_version = s.new_version; surumDegisti = true; }
  if (s.version !== undefined && d.version !== s.version) { d.version = s.version; surumDegisti = true; }
  if (!nesneMi(d.last_modified_platform)) d.last_modified_platform = {};
  if (s.app_version !== undefined && d.last_modified_platform.app_version !== s.app_version) { d.last_modified_platform.app_version = s.app_version; surumDegisti = true; }
  for (const [a, v] of Object.entries(yama.platform || {})) {
    if (JSON.stringify(d.last_modified_platform[a]) !== JSON.stringify(v)) { d.last_modified_platform[a] = klon(v); surumDegisti = true; }
  }
  return { draft: d, uygulanan, surumDegisti, eslesmeyen };
}

// Yapısal anahtar kümesi: "yol.alan" dizgileri. Değerlerden bağımsız; iki draft'ın aynı
// şemada olup olmadığını söyler (doğrulama bununla).
function anahtarKumesi(draft) {
  const kume = new Set();
  const gez = (x, yol) => {
    if (Array.isArray(x)) { for (const e of x) gez(e, yol + "[]"); return; }
    if (!nesneMi(x)) return;
    for (const [k, v] of Object.entries(x)) { kume.add((yol ? yol + "." : "") + k); gez(v, yol ? yol + "." + k : k); }
  };
  gez(draft, "");
  return kume;
}

// --- IO: kaynak çift bulma ---------------------------------------------------

function jsonOku(yol) {
  try { return JSON.parse(fs.readFileSync(yol, "utf8")); } catch (e) { return null; }
}
const lmpSurum = (d) => (d && nesneMi(d.last_modified_platform) ? ucParca(d.last_modified_platform.app_version) : "");

// CapCut klasöründe "bizim yazdığımız (eskiSurum) → CapCut'ın yeniden yazdığı (yeniSurum)"
// çiftleri; en yeni önce. Orijinal adayları .bak (CapCut'ın açılıştaki kopyası) ve bizim
// kopyamız; İKİSİ DE sürümle sınanır: ikinci açılışta .bak de yeni şemalı olur, o zaman
// bizim kopya kurtarır. Yalnız CapCut'ın orijinalden SONRA yazdığı dosyalar aday.
// `enFazla`: çağıran yalnız ilkini kullanıyorsa 1 — HTTP handler içinde çalışıyor, her aday
// 1–2 MB JSON; hepsini parse etmek event loop'u boşuna tutuyordu.
function kaynakCiftleri(capcutKok, { eskiSurum, yeniSurum, enFazla = Infinity }) {
  const kok = capcutKok || VARSAYILAN_CAPCUT_KOK;
  let adlar = [];
  try { adlar = fs.readdirSync(kok); } catch (e) { return []; }
  const adaylar = [];
  for (const ad of adlar) {
    const klasor = path.join(kok, ad);
    const guncelYol = path.join(klasor, "draft_content.json");
    let guncelSt;
    try { guncelSt = fs.statSync(guncelYol); } catch (e) { continue; }
    const orijinaller = [];
    for (const kaynakAd of ["draft_content.json.bak", KAYNAK_KOPYA]) {
      const orijinalYol = path.join(klasor, kaynakAd);
      let st;
      try { st = fs.statSync(orijinalYol); } catch (e) { continue; }
      if (guncelSt.mtimeMs <= st.mtimeMs) continue;   // CapCut henüz yeniden yazmamış
      orijinaller.push(orijinalYol);
    }
    if (orijinaller.length) adaylar.push({ ad, klasor, orijinaller, guncelYol, mtimeMs: guncelSt.mtimeMs });
  }
  adaylar.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const ciftler = [];
  for (const a of adaylar) {
    if (ciftler.length >= enFazla) break;
    const guncel = jsonOku(a.guncelYol);
    if (!guncel || lmpSurum(guncel) !== ucParca(yeniSurum)) continue;
    for (const orijinalYol of a.orijinaller) {
      const orijinal = jsonOku(orijinalYol);
      if (!orijinal || lmpSurum(orijinal) !== ucParca(eskiSurum)) continue;
      ciftler.push({ ad: a.ad, klasor: a.klasor, orijinalYol, guncelYol: a.guncelYol, mtimeMs: a.mtimeMs, orijinal, guncel });
      break;
    }
  }
  return ciftler;
}

// --- IO: şablonu yamala ------------------------------------------------------

function surumOku(sablonDizin) {
  return jsonOku(path.join(sablonDizin, "SURUM.json"));
}

// Kullanıcı klasörü kalıntısı: şablon repoya giriyor, kişisel yol KALMAMALI.
function kalintiTara(dizin) {
  const kalinti = [];
  const ev = os.homedir(), evDuz = ev.replace(/\\/g, "/");
  const tara = (d) => {
    for (const ad of fs.readdirSync(d)) {
      const tam = path.join(d, ad);
      if (fs.statSync(tam).isDirectory()) { tara(tam); continue; }
      if (ad === "draft.extra") continue;
      const m = fs.readFileSync(tam, "utf8");
      if (m.includes(ev) || m.includes(evDuz)) kalinti.push(path.relative(dizin, tam));
    }
  };
  tara(dizin);
  return kalinti;
}

function kopyala(kaynak, hedef) {
  fs.mkdirSync(hedef, { recursive: true });
  for (const ad of fs.readdirSync(kaynak)) {
    const k = path.join(kaynak, ad), h = path.join(hedef, ad);
    if (fs.statSync(k).isDirectory()) kopyala(k, h); else fs.copyFileSync(k, h);
  }
}

// tur: "goc" (şablon eski sürümde, kurulu yeni) ya da "dogrulama" (şablon kurulu sürümde ama
// yama henüz CapCut'ça doğrulanmadı). İkisi de aynı makine: çift bul → kural türet → uygula.
function sablonuYamala({ capcutKok, sablonDizin = SABLON_DIZIN, yedekDizin = YEDEK_DIZIN, kurulu, simdi = () => new Date() } = {}) {
  const surum = surumOku(sablonDizin);
  if (!surum || !surum.capcut_surum) return { ok: false, sebep: "şablon sürümü okunamadı" };
  if (!kurulu) return { ok: false, sebep: "kurulu sürüm bilinmiyor" };
  const tur = ucParca(kurulu) === ucParca(surum.capcut_surum) ? "dogrulama" : "goc";
  const eskiSurum = tur === "goc" ? surum.capcut_surum : kurulu;

  const ciftler = kaynakCiftleri(capcutKok, { eskiSurum, yeniSurum: kurulu, enFazla: 1 });
  if (!ciftler.length) {
    return { ok: false, tur, sebep: "kaynak çift yok: CapCut " + ucParca(kurulu) + " tarafından yeniden yazılmış, "
      + ucParca(eskiSurum) + " şemasıyla kurulmuş bir proje bulunamadı" };
  }
  const cift = ciftler[0];
  const yama = yamaTuret(cift.orijinal, cift.guncel);
  if (yama.guvensiz.length) {
    return { ok: false, tur, kaynak: cift.ad, sebep: "yama güvensiz: " + yama.guvensiz.map((g) => g.yol + "." + g.alan + " (" + g.sebep + ")").join("; ") };
  }

  const sablonYol = path.join(sablonDizin, "draft_content.json");
  const sablonDraft = jsonOku(sablonYol);
  if (!sablonDraft) return { ok: false, tur, sebep: "şablon draft_content.json okunamadı" };
  const sonuc = yamaUygula(sablonDraft, yama);
  // Şablonda olup kaynak projede hiç görülmeyen nesne yolları: kural üretilemedi, bilgi.
  const kapsanmayan = [...new Set([...anahtarKumesi(sablonDraft)].map((k) => k.replace(/\.[^.]+$/, "")))]
    .filter((y) => y && !yama.gezilen.includes(y) && !yolBul(cift.guncel, y).length);

  if (tur === "dogrulama" && !sonuc.uygulanan && !sonuc.surumDegisti) {
    surum.yama = { ...(surum.yama || {}), dogrulandi: true, dogrulayan: cift.ad, dogrulama_tarihi: simdi().toISOString() };
    fs.writeFileSync(path.join(sablonDizin, "SURUM.json"), JSON.stringify(surum, null, 1), "utf8");
    return { ok: true, tur, degisiklik: false, dogrulandi: true, kaynak: cift.ad, kural: yama.kurallar.length, atlanan: yama.atlanan };
  }

  // Her şey bellekte hazırlanır, kalıntı denetimi geçerse diske yazılır.
  const gecici = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-sablon-yama-"));
  try {
    kopyala(sablonDizin, gecici);
    const temiz = cikar.kisiselVeriyiTemizle(sonuc.draft);
    fs.writeFileSync(path.join(gecici, "draft_content.json"), cikar.yollariBelirtecle(JSON.stringify(temiz, null, 1)), "utf8");
    // Yan dosyalar ve meta iskeleti CapCut'ın yeniden yazdığı projeden: şema oralarda da değişiyor
    // (9.6'da attachment_editing.json'a alanlar eklendi).
    cikar.yanDosyalariAktar(cift.klasor, gecici);
    const meta = jsonOku(path.join(cift.klasor, "draft_meta_info.json"));
    if (meta) fs.writeFileSync(path.join(gecici, "draft_meta_info.json"), JSON.stringify(cikar.metaIskeleti(meta), null, 1), "utf8");
    const yeniSurum = {
      capcut_surum: (cift.guncel.last_modified_platform && cift.guncel.last_modified_platform.app_version) || ucParca(kurulu),
      draft_version: sonuc.draft.version,
      draft_new_version: sonuc.draft.new_version,
      cikarildi: simdi().toISOString(),
      kaynak_proje: cift.ad,
      yama: { tur, eski_surum: surum.capcut_surum, kaynak: cift.ad, kural: yama.kurallar.length, uygulanan: sonuc.uygulanan,
        atlanan: yama.atlanan, kapsanmayan, dogrulandi: false, tarih: simdi().toISOString() },
    };
    fs.writeFileSync(path.join(gecici, "SURUM.json"), JSON.stringify(yeniSurum, null, 1), "utf8");
    const kalinti = kalintiTara(gecici);
    if (kalinti.length) return { ok: false, tur, kaynak: cift.ad, sebep: "kişisel veri kalıntısı: " + kalinti.join(", ") };

    const yedek = path.join(yedekDizin, String(surum.capcut_surum) + "_" + simdi().toISOString().replace(/[:.]/g, "-"));
    kopyala(sablonDizin, yedek);
    kopyala(gecici, sablonDizin);
    return { ok: true, tur, degisiklik: true, dogrulandi: false, kaynak: cift.ad, eskiSurum: surum.capcut_surum,
      yeniSurum: yeniSurum.capcut_surum, kural: yama.kurallar.length, uygulanan: sonuc.uygulanan,
      atlanan: yama.atlanan, kapsanmayan, yedek };
  } finally {
    try { fs.rmSync(gecici, { recursive: true, force: true }); } catch (e) { /* geçici */ }
  }
}

// Hazırlık başında çağrılır. uyum: surum.uyumDurumu() sonucu.
//   · uyumsuz → göç dener. Başarısızsa ipucu döner (mesaja eklenir).
//   · uyumlu ama yama doğrulanmamış → doğrulama dener (sessiz).
// Hiçbir hata dışarı çıkmaz: bakım iş akışını durdurmamalı.
const IPUCU = " OTOMATİK YAMA: CapCut'ta ESKİ sürümle kurulmuş bir projeyi (ör. export bekleyen) açıp kapat;"
  + " CapCut draft'ı yeni şemayla yeniden yazar, yardımcı bir sonraki denemede (yeniden_dene) şablonu kendiliğinden yamalar.";

function otomatikBakim({ uyum, capcutKok, sablonDizin, yedekDizin } = {}) {
  if (!uyum || uyum.bilinmiyor || !uyum.kurulu) return { yapildi: false };
  const surum = surumOku(sablonDizin || SABLON_DIZIN);
  const dogrulamaGerek = uyum.ok && surum && surum.yama && !surum.yama.dogrulandi;
  if (uyum.ok && !dogrulamaGerek) return { yapildi: false };
  try {
    const r = sablonuYamala({ capcutKok, sablonDizin, yedekDizin, kurulu: uyum.kurulu });
    if (!r.ok) return { yapildi: false, sebep: r.sebep, ipucu: uyum.ok ? "" : IPUCU };
    return { yapildi: r.degisiklik, dogrulandi: r.dogrulandi, sonuc: r };
  } catch (e) {
    return { yapildi: false, sebep: String((e && e.message) || e), ipucu: uyum.ok ? "" : IPUCU };
  }
}

module.exports = { yamaTuret, yamaUygula, yolBul, anahtarKumesi, kaynakCiftleri, sablonuYamala, otomatikBakim,
  KAYNAK_KOPYA, SABLON_DIZIN, YEDEK_DIZIN, IPUCU, ucParca };
