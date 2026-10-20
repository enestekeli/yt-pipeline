// CapCut draft zamanlama denetimi ve düzeltmesi.
//
// Sorun (tarihsel): draft kurulurken her kare en az 4,5 sn ekranda tutuluyor ve kesimler altyazı
// SATIR başlarına oturuyordu; kayma birikiyordu (Lot: 37 kare elle düzeltildi). Sahne planı v2
// ile kareler artık çapa cümlesinin söylendiği saniyede başlıyor; bu modül eski draft'ları
// düzeltmek ve yeni draft'ları doğrulamak için duruyor: her karenin draft'taki başlangıcını
// çapanın söylendiği anla karşılaştırır, sapanları çapaya çeker (varsayılan eşik 0: bulunan her
// çapa tam yerine — operatör "draft'ta kayma olmasın" dedi, 2026-10-10).
//
// Çapa eşleştirme ve kelime zamanı EKLENTİYLE AYNI koddan (yt-extension/lib/parsers.js,
// capaSoylenmeZamanlari): iki ayrı eşleştirici olunca biri çapayı buluyor öteki bulamıyordu.
// İş klasöründe 05-kelime-zamanlari.json varsa (GenAIPro kelime zamanları) kare tam kelimeye
// oturur; yoksa satır içi oranla tahmin edilir.
// Draft'taki img_N, render'a giren N'inci karedir (render dışı kareler atlanır).
//
// Düzeltme draft dosyalarını yerinde yazar (draft_content.json, template-2.tmp ve
// Timelines/*/ altındaki kopyaları); her dosyanın İLK hali yanına .eski olarak bir kez saklanır.
// CapCut proje açıkken yazılırsa CapCut kendi kopyasını geri yazabilir: önce projeyi kapat.

const fs = require("fs");
const path = require("path");
// ESM modülü CJS'den: Node 22.12+ require(esm) destekler (yardımcı Node 24 ile çalışıyor).
const parsers = require("../../yt-extension/lib/parsers.js");

const us = (sn) => Math.round(Number(sn) * 1e6);
const sn = (u) => Number(u) / 1e6;

// Geriye dönük: {a, e, metin} biçimi.
function srtCoz(srt) {
  return parsers.srtCuelerAyistir(srt).map((c) => ({ a: c.start, e: c.end, metin: c.metin }));
}

// Her çapanın söylendiği an (sn) ya da bulunamadıysa null.
function capaZamanlari(srt, capalar, kelimeZamanlari = null) {
  const cueler = parsers.srtCuelerAyistir(srt);
  return parsers.capaSoylenmeZamanlari(capalar.map((c) => String(c || "").replace(/^\s*\d+\.\s*/, "")), cueler, kelimeZamanlari).zamanlar;
}

function draftDosyalari(draftDir) {
  const out = [path.join(draftDir, "draft_content.json"), path.join(draftDir, "template-2.tmp")];
  const tl = path.join(draftDir, "Timelines");
  if (fs.existsSync(tl)) {
    for (const g of fs.readdirSync(tl)) {
      for (const f of ["draft_content.json", "template-2.tmp"]) {
        const p = path.join(tl, g, f);
        if (fs.existsSync(p)) out.push(p);
      }
    }
  }
  return out.filter((p) => fs.existsSync(p));
}

// draft nesnesinden görsel segmentleri: [{ no (img_N), seg }] başlangıca göre sıralı.
function gorselSegmentleri(d) {
  const yollar = {};
  for (const v of (d.materials && d.materials.videos) || []) yollar[v.id] = v.path || v.material_name || "";
  const out = [];
  for (const t of d.tracks || []) {
    if (t.type !== "video") continue;
    for (const s of t.segments || []) {
      const m = String(yollar[s.material_id] || "").match(/img_(\d+)/);
      if (m) out.push({ no: +m[1], seg: s });
    }
  }
  return out.sort((a, b) => a.seg.target_timerange.start - b.seg.target_timerange.start);
}

// aktif: render'a giren karelerin 0 tabanlı asıl indeksleri (img_N → aktif[N]).
function analiz({ draftDir, srt, capalar, aktif, kelimeZamanlari = null }) {
  const d = JSON.parse(fs.readFileSync(path.join(draftDir, "draft_content.json"), "utf8"));
  const segler = gorselSegmentleri(d);
  if (!segler.length) throw new Error("draft'ta img_ görsel segmenti yok");
  const harita = Array.isArray(aktif) && aktif.length ? aktif : capalar.map((_, i) => i);
  const zamanlar = capaZamanlari(srt, harita.map((i) => capalar[i]), kelimeZamanlari);
  return segler.map(({ no, seg }) => {
    const baslangic = sn(seg.target_timerange.start);
    const capa = zamanlar[no] == null ? null : zamanlar[no];
    return { img: no, kare: (harita[no] ?? no) + 1, baslangic, sure: sn(seg.target_timerange.duration),
      capa, kayma: capa == null ? null : baslangic - capa };
  });
}

// Yeni sınırlar: kayması eşiği aşan karenin başlangıcı çapaya çekilir; her kare en az minSure
// kalır (ileri ve geri geçiş). İlk karenin başı ve son karenin sonu değişmez.
function hedefSinirlar(satirlar, { esik = 0, minSure = 1.0 } = {}) {
  const n = satirlar.length;
  const son = satirlar[n - 1].baslangic + satirlar[n - 1].sure;
  const b = satirlar.map((s, k) => (k > 0 && s.capa != null && Math.abs(s.kayma) > esik ? s.capa : s.baslangic));
  b[0] = satirlar[0].baslangic;
  for (let k = 1; k < n; k++) b[k] = Math.max(b[k], b[k - 1] + minSure);
  let ust = son;
  for (let k = n - 1; k >= 1; k--) { b[k] = Math.min(b[k], ust - minSure); ust = b[k]; }
  for (let k = 1; k < n; k++) if (b[k] < b[k - 1] + minSure - 1e-6) throw new Error("kareler bu sürelere sığmıyor (minSure çok büyük)");
  return { sinirlar: b, son };
}

function anahtarKareleriOlcekle(seg, eski, yeni) {
  if (!eski || eski === yeni) return;
  for (const k of seg.common_keyframes || []) {
    for (const x of k.keyframe_list || []) x.time_offset = Math.round(x.time_offset * yeni / eski);
  }
}

// Sınırları her draft kopyasına yazar. Döner: yazılan dosya sayısı.
function uygula(draftDir, satirlar, sinirlar, son) {
  const hedef = new Map(satirlar.map((s, k) => [s.img, { bas: us(sinirlar[k]), bit: us(k + 1 < sinirlar.length ? sinirlar[k + 1] : son) }]));
  const dosyalar = draftDosyalari(draftDir);
  for (const p of dosyalar) {
    if (!fs.existsSync(p + ".eski")) fs.copyFileSync(p, p + ".eski");
    const d = JSON.parse(fs.readFileSync(p, "utf8"));
    for (const { no, seg } of gorselSegmentleri(d)) {
      const h = hedef.get(no);
      if (!h) continue;
      const eskiSure = seg.target_timerange.duration;
      const yeniSure = h.bit - h.bas;
      seg.target_timerange.start = h.bas;
      seg.target_timerange.duration = yeniSure;
      if (seg.source_timerange) seg.source_timerange.duration = yeniSure;
      anahtarKareleriOlcekle(seg, eskiSure, yeniSure);
    }
    const gecici = p + ".yaziliyor";
    fs.writeFileSync(gecici, JSON.stringify(d));
    fs.renameSync(gecici, p);
  }
  return dosyalar.length;
}

// İş klasöründeki kelime zamanları (05-kelime-zamanlari.json); yoksa/bozuksa null.
function kelimeZamanlariOku(isKlasoru) {
  const p = path.join(isKlasoru, "05-kelime-zamanlari.json");
  if (!fs.existsSync(p)) return null;
  try {
    const liste = JSON.parse(fs.readFileSync(p, "utf8"));
    return Array.isArray(liste) && liste.length ? liste : null;
  } catch (e) { return null; }
}

// Tek giriş: denetle, istenirse düzelt. isKlasoru: kanallar/<kanal>/isler/<iş>/
function denetle({ draftDir, isKlasoru, haric = [], esik = 0, minSure = 1.0, yaz = false }) {
  if (!fs.existsSync(path.join(draftDir, "draft_content.json"))) throw new Error("draft bulunamadı: " + draftDir);
  const srt = fs.readFileSync(path.join(isKlasoru, "05-altyazi.srt"), "utf8");
  const capalar = fs.readFileSync(path.join(isKlasoru, "04-gorsel-capalar.txt"), "utf8")
    .split(/\r?\n/).filter((l) => /^\s*\d+\./.test(l)).map((l) => l.replace(/^\s*\d+\.\s*/, ""));
  const kelimeZamanlari = kelimeZamanlariOku(isKlasoru);
  const haricSet = new Set(haric.map(Number));
  const aktif = capalar.map((_, i) => i).filter((i) => !haricSet.has(i));
  const satirlar = analiz({ draftDir, srt, capalar, aktif, kelimeZamanlari });
  const { sinirlar, son } = hedefSinirlar(satirlar, { esik, minSure });
  const degisen = satirlar.map((s, k) => ({ kare: s.kare, eski: +s.baslangic.toFixed(2), yeni: +sinirlar[k].toFixed(2), capa: s.capa == null ? null : +s.capa.toFixed(2) }))
    .filter((x) => Math.abs(x.yeni - x.eski) > 0.01);
  const kaymalar = satirlar.filter((s) => s.kayma != null).map((s) => Math.abs(s.kayma));
  // Eşiği aşıp DÜZELTİLEMEYEN sınırlar sebebiyle: rapor "1 sınır eşiği aşıyor, değişecek 0" diyip
  // "düzeltme gerekmez" notu veriyordu (2026-10-21, ES alma). İlk karenin başı 0'da sabit; diğerleri
  // komşu karelere en az minSure bırakmak zorunda.
  const duzeltilemeyen = [];
  satirlar.forEach((s, k) => {
    if (s.capa == null || Math.abs(s.kayma) <= esik) return;
    if (k === 0) { duzeltilemeyen.push({ kare: s.kare, kayma_sn: +s.kayma.toFixed(2), sebep: "ilk kare: başlangıcı videonun başında sabit" }); return; }
    if (Math.abs(sinirlar[k] - s.capa) > 0.01) {
      duzeltilemeyen.push({ kare: s.kare, kayma_sn: +s.kayma.toFixed(2), yeni_kayma_sn: +(sinirlar[k] - s.capa).toFixed(2),
        sebep: `komşu karelere en az ${minSure} sn kalmalı; çapaya tam oturamadı` });
    }
  });
  // Çıkışta kalan kareler: render'a giren ama draft'ta segmenti olmayan kareler (bitiş ekranı çıkışı
  // son sahneleri keser; 2026-10-21 ES Higuera: 175 kare, draft 173 sahne).
  const draftaGiren = new Set(satirlar.map((s) => s.img));
  const cikistaKalan = aktif.map((asil, img) => ({ asil, img })).filter((x) => !draftaGiren.has(x.img)).map((x) => x.asil + 1);
  const rapor = {
    kare: satirlar.length,
    zaman_kaynagi: kelimeZamanlari ? "kelime" : "cue",
    capasi_bulunamayan: satirlar.filter((s) => s.capa == null).map((s) => s.kare),
    esigi_asan: satirlar.filter((s) => s.kayma != null && Math.abs(s.kayma) > esik).length,
    en_buyuk_kayma_sn: kaymalar.length ? +Math.max(...kaymalar).toFixed(2) : 0,
    degisecek_sinir: degisen.length,
    duzeltilemeyen,
    cikista_kalan_kareler: cikistaKalan,
    degisiklikler: degisen,
  };
  if (yaz && degisen.length) rapor.yazilan_dosya = uygula(draftDir, satirlar, sinirlar, son);
  return rapor;
}

module.exports = { srtCoz, capaZamanlari, analiz, hedefSinirlar, uygula, denetle, draftDosyalari, kelimeZamanlariOku };

// CLI: node ffmpeg-helper/capcut/zamanlama.js <draftKlasoru> <isKlasoru> [--uygula] [--esik 0] [--min 1] [--haric 3,7]
if (require.main === module) {
  const a = process.argv.slice(2);
  const bayrak = (ad) => { const i = a.indexOf(ad); return i >= 0 ? a[i + 1] : undefined; };
  const [draftDir, isKlasoru] = a.filter((x, i) => !x.startsWith("--") && !(i > 0 && a[i - 1].startsWith("--") && a[i - 1] !== "--uygula"));
  if (!draftDir || !isKlasoru) {
    console.error("kullanım: node zamanlama.js <draftKlasoru> <isKlasoru> [--uygula] [--esik 0] [--min 1] [--haric 3,7]");
    process.exit(2);
  }
  const esik = bayrak("--esik");
  const r = denetle({ draftDir, isKlasoru, yaz: a.includes("--uygula"), esik: esik != null ? Math.max(0, Number(esik) || 0) : 0,
    minSure: Number(bayrak("--min")) || 1.0, haric: (bayrak("--haric") || "").split(",").filter(Boolean).map((x) => Number(x) - 1) });
  console.log(JSON.stringify(r, null, 1));
}
