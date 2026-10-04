// CapCut draft zamanlama denetimi ve düzeltmesi.
//
// Sorun: draft kurulurken her kare en az 4,5 sn ekranda tutuluyor ve kesimler altyazı SATIR
// başlarına oturuyor. Çapa cümlesi satırın ortasında başlayan kare geç giriyor, kısa sahneler
// sonrakileri itiyor; kayma birikiyor (Lot: 14-37 kare elle düzeltildi). Bu modül her karenin
// draft'taki başlangıcını, çapa cümlesinin seslendirmede söylendiği anla karşılaştırır ve
// sapan sınırları çapaya çeker.
//
// Kelime zamanı: SRT satırının süresi kelimelere eşit bölünür (satır içi doğrusal tahmin).
// Çapa: iş klasöründeki 04-gorsel-capalar.txt ("12. çapa cümlesi"); ilk 5 kelimesi metinde
// sırayla aranır. Draft'taki img_N, render'a giren N'inci karedir (render dışı kareler atlanır).
//
// Düzeltme draft dosyalarını yerinde yazar (draft_content.json, template-2.tmp ve
// Timelines/*/ altındaki kopyaları); her dosyanın İLK hali yanına .eski olarak bir kez saklanır.
// CapCut proje açıkken yazılırsa CapCut kendi kopyasını geri yazabilir: önce projeyi kapat.

const fs = require("fs");
const path = require("path");

const us = (sn) => Math.round(Number(sn) * 1e6);
const sn = (u) => Number(u) / 1e6;

function srtCoz(srt) {
  const cues = [];
  for (const blok of String(srt || "").split(/\r?\n\r?\n/)) {
    const m = blok.match(/(\d\d):(\d\d):(\d\d)[,.](\d+)\s*-->\s*(\d\d):(\d\d):(\d\d)[,.](\d+)/);
    if (!m) continue;
    const metin = blok.split(/\r?\n/).slice(2).join(" ");
    cues.push({ a: +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000, e: +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000, metin });
  }
  return cues;
}

const normal = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();

// Her çapanın söylendiği an (sn) ya da bulunamadıysa null. Arama sıralıdır: çapa N, çapa N-1'in
// bulunduğu yerden sonra aranır (aynı cümle metinde iki kez geçse de doğru yer seçilsin).
function capaZamanlari(srt, capalar) {
  const kelimeler = [];
  for (const c of srtCoz(srt)) {
    const w = normal(c.metin).split(" ").filter(Boolean);
    w.forEach((x, j) => kelimeler.push({ w: x, t: c.a + (c.e - c.a) * j / Math.max(1, w.length) }));
  }
  const W = kelimeler.map((x) => x.w);
  let bas = 0;
  return capalar.map((capa) => {
    const cw = normal(String(capa || "").replace(/^\s*\d+\.\s*/, "")).split(" ").filter(Boolean);
    if (!cw.length) return null;
    const n = Math.min(cw.length, 5);
    for (let p = bas; p <= W.length - n; p++) {
      let tutar = true;
      for (let q = 0; q < n; q++) if (W[p + q] !== cw[q]) { tutar = false; break; }
      if (tutar) { bas = p; return kelimeler[p].t; }
    }
    return null;
  });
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
function analiz({ draftDir, srt, capalar, aktif }) {
  const d = JSON.parse(fs.readFileSync(path.join(draftDir, "draft_content.json"), "utf8"));
  const segler = gorselSegmentleri(d);
  if (!segler.length) throw new Error("draft'ta img_ görsel segmenti yok");
  const harita = Array.isArray(aktif) && aktif.length ? aktif : capalar.map((_, i) => i);
  const zamanlar = capaZamanlari(srt, harita.map((i) => capalar[i]));
  return segler.map(({ no, seg }) => {
    const baslangic = sn(seg.target_timerange.start);
    const capa = zamanlar[no] == null ? null : zamanlar[no];
    return { img: no, kare: (harita[no] ?? no) + 1, baslangic, sure: sn(seg.target_timerange.duration),
      capa, kayma: capa == null ? null : baslangic - capa };
  });
}

// Yeni sınırlar: kayması eşiği aşan karenin başlangıcı çapaya çekilir; her kare en az minSure
// kalır (ileri ve geri geçiş). İlk karenin başı ve son karenin sonu değişmez.
function hedefSinirlar(satirlar, { esik = 2.5, minSure = 1.0 } = {}) {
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

// Sınırları her draft kopyasına yazar. Döner: değişen kare sayısı.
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

// Tek giriş: denetle, istenirse düzelt. isKlasoru: kanallar/<kanal>/isler/<iş>/
function denetle({ draftDir, isKlasoru, haric = [], esik = 2.5, minSure = 1.0, yaz = false }) {
  if (!fs.existsSync(path.join(draftDir, "draft_content.json"))) throw new Error("draft bulunamadı: " + draftDir);
  const srt = fs.readFileSync(path.join(isKlasoru, "05-altyazi.srt"), "utf8");
  const capalar = fs.readFileSync(path.join(isKlasoru, "04-gorsel-capalar.txt"), "utf8")
    .split(/\r?\n/).filter((l) => /^\s*\d+\./.test(l)).map((l) => l.replace(/^\s*\d+\.\s*/, ""));
  const haricSet = new Set(haric.map(Number));
  const aktif = capalar.map((_, i) => i).filter((i) => !haricSet.has(i));
  const satirlar = analiz({ draftDir, srt, capalar, aktif });
  const { sinirlar, son } = hedefSinirlar(satirlar, { esik, minSure });
  const degisen = satirlar.map((s, k) => ({ kare: s.kare, eski: +s.baslangic.toFixed(2), yeni: +sinirlar[k].toFixed(2), capa: s.capa == null ? null : +s.capa.toFixed(2) }))
    .filter((x) => Math.abs(x.yeni - x.eski) > 0.01);
  const kaymalar = satirlar.filter((s) => s.kayma != null).map((s) => Math.abs(s.kayma));
  const rapor = {
    kare: satirlar.length,
    capasi_bulunamayan: satirlar.filter((s) => s.capa == null).map((s) => s.kare),
    esigi_asan: satirlar.filter((s) => s.kayma != null && Math.abs(s.kayma) > esik).length,
    en_buyuk_kayma_sn: kaymalar.length ? +Math.max(...kaymalar).toFixed(2) : 0,
    degisecek_sinir: degisen.length,
    degisiklikler: degisen,
  };
  if (yaz && degisen.length) rapor.yazilan_dosya = uygula(draftDir, satirlar, sinirlar, son);
  return rapor;
}

module.exports = { srtCoz, capaZamanlari, analiz, hedefSinirlar, uygula, denetle, draftDosyalari };

// CLI: node ffmpeg-helper/capcut/zamanlama.js <draftKlasoru> <isKlasoru> [--uygula] [--esik 2.5] [--min 1] [--haric 3,7]
if (require.main === module) {
  const a = process.argv.slice(2);
  const bayrak = (ad) => { const i = a.indexOf(ad); return i >= 0 ? a[i + 1] : undefined; };
  const [draftDir, isKlasoru] = a.filter((x, i) => !x.startsWith("--") && !(i > 0 && a[i - 1].startsWith("--") && a[i - 1] !== "--uygula"));
  if (!draftDir || !isKlasoru) {
    console.error("kullanım: node zamanlama.js <draftKlasoru> <isKlasoru> [--uygula] [--esik 2.5] [--min 1] [--haric 3,7]");
    process.exit(2);
  }
  const r = denetle({ draftDir, isKlasoru, yaz: a.includes("--uygula"), esik: Number(bayrak("--esik")) || 2.5,
    minSure: Number(bayrak("--min")) || 1.0, haric: (bayrak("--haric") || "").split(",").filter(Boolean).map((x) => Number(x) - 1) });
  console.log(JSON.stringify(r, null, 1));
}
