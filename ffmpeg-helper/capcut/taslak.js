// CapCut Desktop proje (draft) üreticisi.
//
// NEDEN VAR: aynı iş (80 görsel / 5 dk / 1080p30) FFmpeg'de 238,7 sn, CapCut Desktop'ta 30 sn
// render ediliyor — ölçüldü. CapCut zoom/geçiş/metin işini kendi GPU motorunda yapıyor; biz
// yalnızca "ne yapılacağını" tarif eden projeyi yazıyoruz.
//
// YÖNTEM — ŞABLON KLONLAMA: CapCut draft şeması belgelenmemiş (tek bir video material'ında
// 59 alan, segment 7-8 ayrı yardımcı materyale bağlı, geçişler effect önbelleği yolu taşıyor)
// ve sürümle değişiyor. Bu yüzden şemayı spec'ten YAZMIYORUZ: CapCut'ın kendi ürettiği bir
// referans projeyi (sablon/) şablon alıp nesnelerini klonluyoruz. Bir segmentin bağlı olduğu
// her şey tek demet olarak serileştirilip içindeki her UUID yenileniyor; çapraz referanslar
// kendiliğinden tutarlı kalıyor. CapCut güncellenirse yapılacak tek şey şablonu yenilemek
// (bkz. sablon-cikar.js) — bu dosya değişmez.
//
// SINIRLARI (bilerek):
//   · Export otomatik DEĞİL. Proje hazırlanır, operatör CapCut'ta Export'a basar.
//   · Çıktı deterministik DEĞİL: operatör export öncesi timeline'a dokunabilir. Bu bir özellik,
//     ama FFmpeg'deki "aynı girdi → aynı MP4" garantisi CapCut yolunda YOKTUR.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const SABLON_DIZIN = path.join(__dirname, "sablon");
const KULLANICI_BELIRTECI = "%KULLANICI_KOK%";
const KAYNAK_KOPYA = "draft_content.ytp.json";   // sema-yama.js ile aynı ad
const VARSAYILAN_CAPCUT_KOK = path.join(os.homedir(), "AppData", "Local", "CapCut", "User Data", "Projects", "com.lveditor.draft");

const uuid = () => crypto.randomUUID().toUpperCase();
const UUID_DESENI = /[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;
const us = (sn) => Math.round(Number(sn) * 1_000_000);
const duzYol = (p) => String(p).replace(/\\/g, "/");

// Şablondaki taşınabilir belirteçleri bu makineye çevirir (yazı tipi ve geçiş effect önbelleği
// yolları CapCut kurulumunun içinde; kullanıcı klasörü makineden makineye değişiyor).
function belirtecCoz(metin) {
  return metin.split(KULLANICI_BELIRTECI).join(duzYol(os.homedir()));
}

let sablonOnbellek = null;
// Şablon diskte değişince (otomatik yama) çalışan yardımcı eskisini kullanmasın.
function sablonOnbellegiSifirla() { sablonOnbellek = null; }
function sablonOku() {
  if (sablonOnbellek) return sablonOnbellek;
  const icerik = path.join(SABLON_DIZIN, "draft_content.json");
  if (!fs.existsSync(icerik)) {
    throw new Error("capcut: şablon yok (" + SABLON_DIZIN + ") — ffmpeg-helper/capcut/sablon-cikar.js ile üret");
  }
  const draft = JSON.parse(belirtecCoz(fs.readFileSync(icerik, "utf8")));
  const indeks = new Map();
  for (const [kategori, liste] of Object.entries(draft.materials || {})) {
    if (!Array.isArray(liste)) continue;
    for (const nesne of liste) if (nesne && nesne.id) indeks.set(nesne.id, { kategori, nesne });
  }
  const iz = (tip) => (draft.tracks || []).find((t) => t.type === tip);
  const video = iz("video"), metin = iz("text"), ses = iz("audio");
  if (!video || video.segments.length < 3 || !metin || !metin.segments.length || !ses || !ses.segments.length) {
    throw new Error("capcut: şablon eksik — 3 görsel (2'si zoom keyframe'li, 1'i keyframesiz), 1 metin, 1 ses gerekli");
  }
  sablonOnbellek = {
    draft, indeks,
    zoomlu: video.segments[0],     // Ölçek keyframe'li + geçiş referanslı kalıp
    duz: video.segments[2],        // keyframesiz kalıp
    metin: metin.segments[0],
    altyaziPresetleri: altyaziPresetleriBul(metin, indeks),
    ses: ses.segments[0],
    izler: { video, metin, ses },
  };
  return sablonOnbellek;
}

// ANİMASYON DEĞİŞTİRME. Şablondaki giriş/çıkış animasyonu klonlanıyor; adı katalogdan gelen
// başka bir efektle değiştirilebiliyor. Şema yazmıyoruz — CapCut'ın kendi ürettiği nesnenin
// yalnızca KİMLİK alanları değişiyor, geri kalanı (type, start, duration) olduğu gibi kalıyor.
//
// Katalog G/Ç'si buraya girmiyor: çağıran kaydı çözüp veriyor. Böylece üretici saf kalıyor ve
// testler CapCut kurulumu olmadan koşabiliyor.
function animasyonKimligiYaz(nesne, kayit) {
  if (!nesne || !kayit || !kayit.effectId) return false;
  // effectId ve resourceId AYRI alanlar. Bu makinedeki 597 kaydın hepsinde aynı çıktı
  // (ölçüldü) ve şablondaki üç alan da aynı — ama katalogdan resourceId'yi okuyup hiç
  // kullanmamak, ikisi ayrıldığı gün sessizce yanlış kimlik yazmak demek olurdu.
  const kaynakKimlik = String(kayit.resourceId || kayit.effectId);
  nesne.id = String(kayit.effectId);
  nesne.resource_id = kaynakKimlik;
  nesne.third_resource_id = kaynakKimlik;
  nesne.name = String(kayit.ad || nesne.name || "");
  // Yol paket klasörünü gösteriyor; kayıt yolu taşımıyorsa mevcut yol KORUNUR — yanlış yol
  // yazmak, animasyonun sessizce boş geçmesi demek.
  if (kayit.yol) nesne.path = String(kayit.yol).replace(/\\/g, "/");
  return true;
}

function animasyonlariUygula(materyaller, secim) {
  if (!secim) return [];
  const yazilan = [];
  for (const m of materyaller) {
    if (m.kategori !== "material_animations") continue;
    for (const a of (m.nesne.animations || [])) {
      const kayit = a.type === "in" ? secim.giris : a.type === "out" ? secim.cikis : null;
      if (kayit && animasyonKimligiYaz(a, kayit)) yazilan.push(a.type + ":" + kayit.ad);
    }
  }
  return yazilan;
}

// ALTYAZI PRESET BANKASI.
//
// Preset'ler koddan ÜRETİLMİYOR: CapCut'ta elle tasarlanmış örnek altyazılar klonlanıyor.
// "box"un arka plan kutusunu, "neon"un glow'unu hangi belgelenmemiş alanların taşıdığını
// bilmek zorunda değiliz — CapCut kendisi yazıyor, biz kopyalıyoruz. Görsel ve geçiş
// tarafında zaten kullandığımız yöntemin aynısı.
//
// SÖZLEŞME: şablon projesindeki her örnek altyazının METNİ preset anahtarının kendisi
// ("classic", "youtube_bold", ...). Eşleşmeyen metinler yok sayılıyor, böylece operatör
// şablona serbest not düşebilir.
const stilModulu = require("./stil.js");
const ALTYAZI_PRESET_ANAHTARLARI = ["classic", "youtube_bold", "documentary", "impact", "box", "minimal", "neon"];

function metinIcerigiOku(segment, indeks) {
  const kayit = indeks.get(segment.material_id);
  if (!kayit || kayit.kategori !== "texts") return "";
  try { return String(JSON.parse(kayit.nesne.content).text || ""); } catch (e) { return ""; }
}

function altyaziPresetleriBul(metinIzi, indeks) {
  const banka = {};
  for (const segment of metinIzi.segments) {
    const anahtar = metinIcerigiOku(segment, indeks).trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (ALTYAZI_PRESET_ANAHTARLARI.includes(anahtar) && !banka[anahtar]) banka[anahtar] = segment;
  }
  return banka;
}

// Şablonun hangi CapCut sürümünden çıkarıldığı — uyuşmazlıkta çağıran taraf uyarabilsin.
function sablonSurumu() {
  try { return JSON.parse(fs.readFileSync(path.join(SABLON_DIZIN, "SURUM.json"), "utf8")); }
  catch (e) { return null; }
}

// Bir segmenti + bağlı olduğu TÜM materyalleri klonlar; içerideki kimlikler yenilenir.
function demetKlonla(segment, indeks) {
  const materyaller = [];
  const gorulen = new Set();
  const ekle = (id) => {
    if (!id || gorulen.has(id)) return;
    gorulen.add(id);
    const kayit = indeks.get(id);
    if (kayit) materyaller.push({ kategori: kayit.kategori, nesne: kayit.nesne });
  };
  ekle(segment.material_id);
  for (const r of segment.extra_material_refs || []) ekle(r);

  let metin = JSON.stringify({ segment, materyaller });
  for (const eski of new Set(metin.match(UUID_DESENI) || [])) metin = metin.split(eski).join(uuid());
  return JSON.parse(metin);
}

// --- Plan doğrulama ---------------------------------------------------------
// Bozuk plan CapCut'ta "proje açılıyor ama timeline boş/kaymış" olarak görünür; sebebi
// bulmak pahalıdır. Girdi burada, üretimden ÖNCE reddedilir.
function planDogrula(plan) {
  const h = [];
  if (!plan || typeof plan !== "object") return ["plan nesnesi yok"];
  const sahneler = plan.sahneler;
  if (!Array.isArray(sahneler) || !sahneler.length) h.push("en az bir sahne gerekli");
  else sahneler.forEach((s, i) => {
    if (!s || typeof s.gorsel !== "string" || !s.gorsel) h.push(`sahne ${i}: görsel yolu yok`);
    else if (!fs.existsSync(s.gorsel)) h.push(`sahne ${i}: görsel bulunamadı (${s.gorsel})`);
    if (!(Number(s && s.sure) > 0)) h.push(`sahne ${i}: süre pozitif olmalı`);
    if (s && s.zoom && !(Number(s.zoom.bas) > 0 && Number(s.zoom.son) > 0)) h.push(`sahne ${i}: zoom değerleri pozitif olmalı`);
  });
  if (!plan.ses || typeof plan.ses.yol !== "string" || !plan.ses.yol) h.push("ses yolu yok");
  else if (!fs.existsSync(plan.ses.yol)) h.push("ses bulunamadı (" + plan.ses.yol + ")");
  if (!(Number(plan.ses && plan.ses.sure) > 0)) h.push("ses süresi pozitif olmalı");
  if (plan.cikis) {
    const c = plan.cikis;
    if (typeof c.gorsel !== "string" || !c.gorsel || !fs.existsSync(c.gorsel)) h.push("çıkış görseli bulunamadı (" + String(c && c.gorsel) + ")");
    if (!(Number(c.sure) > 0)) h.push("çıkış süresi pozitif olmalı");
    if (c.ses && (typeof c.ses.yol !== "string" || !fs.existsSync(c.ses.yol) || !(Number(c.ses.sure) > 0))) h.push("çıkış sesi bulunamadı/süresiz");
  }
  for (const [i, c] of (plan.altyazilar || []).entries()) {
    if (!c || typeof c.metin !== "string" || !c.metin.trim()) h.push(`altyazı ${i}: metin boş`);
    if (!(Number(c && c.son) > Number(c && c.bas))) h.push(`altyazı ${i}: bitiş başlangıçtan büyük olmalı`);
    if (c && c.vurgu && (!Array.isArray(c.vurgu) || c.vurgu.length !== 2 || c.vurgu[0] < 0 || c.vurgu[1] > String(c.metin).length || c.vurgu[0] >= c.vurgu[1])) {
      h.push(`altyazı ${i}: vurgu aralığı metnin dışında`);
    }
  }
  return h;
}

// Proje adı doğrudan klasör adı ve export dosya adı oluyor → sıkı beyaz liste.
function adDogrula(ad) {
  if (typeof ad !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(ad)) {
    throw new Error("capcut: proje adı yalnızca harf/rakam/_/- içerebilir (en fazla 64): " + ad);
  }
  return ad;
}

// --- Draft gövdesi ----------------------------------------------------------
function draftKur(plan, sablon) {
  const { draft: sab, indeks } = sablon;
  const genislik = Number(plan.canvas && plan.canvas.genislik) || 1920;
  const yukseklik = Number(plan.canvas && plan.canvas.yukseklik) || 1080;
  const fps = Number(plan.canvas && plan.canvas.fps) || 30;

  const materials = {};
  for (const k of Object.keys(sab.materials)) materials[k] = [];
  const materyalEkle = (kategori, nesne) => { (materials[kategori] = materials[kategori] || []).push(nesne); };

  // Görseller: süreler ardışık, boşluksuz. CapCut geçişi (is_overlap) segment sınırlarını
  // kaydırmıyor; komşu kliplerden kare çekerek kesme noktasında karıştırıyor. Bu yüzden
  // FFmpeg'deki xfade offset hesabı burada YOK — süreler doğrudan toplanıyor.
  // ÇIKIŞ BÖLÜMÜ (bitiş ekranı): sahne listesinin sonuna zoomsuz bir fotoğraf klibi eklenir
  // (bulanık/karartılmış son kare ya da kanalın çıkış görseli). Son gerçek sahnenin geçişi
  // çıkışa akar (1 sn'de bulanıklaşma). Kesme (hangi sahne nerede biter) çağıranda yapıldı
  // (capcut/cikis.js); burada yalnız klip eklenir.
  const sahneListesi = plan.sahneler.map((s) => ({ ...s }));
  if (plan.cikis) {
    const son = sahneListesi[sahneListesi.length - 1];
    if (son) son.gecis = { sure: Number(plan.cikis.gecis) || 1 };
    sahneListesi.push({ gorsel: plan.cikis.gorsel, sure: Number(plan.cikis.sure), zoom: null, gecis: null, cikis: true });
  }
  const videoSegs = [];
  let imlec = 0;
  sahneListesi.forEach((sahne, i) => {
    const sonuncu = i === sahneListesi.length - 1;
    const zoomVar = !!sahne.zoom;
    // HER sahne zoom KALIBINDAN klonlanıyor, zoomsuzda keyframe'ler siliniyor. Şablonun
    // keyframesiz kalıbını kullanmak cazip ama YANLIŞ: o kalıpta geçiş referansı yok
    // (şablonda son segment olduğu için), dolayısıyla zoomsuz bir sahneden sonraki geçiş
    // sessizce kayboluyordu. Tek kalıp = tek davranış.
    const demet = demetKlonla(sablon.zoomlu, indeks);
    const seg = demet.segment;
    const sureUs = us(sahne.sure);

    for (const { kategori, nesne } of demet.materyaller) {
      if (kategori === "videos") {
        nesne.path = duzYol(sahne.gorsel);
        nesne.material_name = path.basename(sahne.gorsel);
        nesne.type = "photo";
        nesne.has_audio = false;
        nesne.width = Number(sahne.genislik) || genislik;
        nesne.height = Number(sahne.yukseklik) || yukseklik;
      }
      if (kategori === "transitions") {
        if (sonuncu) continue; // son klipten SONRA geçiş yok — materyali de ekleme
        nesne.duration = us((sahne.gecis && sahne.gecis.sure) || 0.7);
      }
      materyalEkle(kategori, nesne);
    }
    if (sonuncu) {
      const gecisIdleri = new Set(demet.materyaller.filter((m) => m.kategori === "transitions").map((m) => m.nesne.id));
      seg.extra_material_refs = (seg.extra_material_refs || []).filter((r) => !gecisIdleri.has(r));
    }

    seg.target_timerange = { start: imlec, duration: sureUs };
    seg.source_timerange = { start: 0, duration: sureUs };
    seg.render_index = 0;
    seg.track_render_index = 0;
    if (zoomVar) {
      const kf = (seg.common_keyframes || []).find((k) => k.property_type === "KFTypeScaleX");
      if (kf && Array.isArray(kf.keyframe_list) && kf.keyframe_list.length >= 2) {
        const ilk = kf.keyframe_list[0], son = kf.keyframe_list[kf.keyframe_list.length - 1];
        ilk.time_offset = 0; ilk.values = [Number(sahne.zoom.bas)];
        son.time_offset = sureUs; son.values = [Number(sahne.zoom.son)];
        // Aradaki fazla keyframe'ler şablondan gelmiş olabilir — iki uç yeterli.
        kf.keyframe_list = [ilk, son];
      }
      seg.clip.scale = { x: Number(sahne.zoom.bas), y: Number(sahne.zoom.bas) };
    } else {
      seg.common_keyframes = [];
      seg.clip.scale = { x: 1, y: 1 };
    }
    videoSegs.push(seg);
    imlec += sureUs;
  });
  const toplamUs = imlec;

  // Ses: videodan uzunsa kırpılır (fazlası zaten görünmez), kısaysa olduğu gibi kalır.
  const sesDemet = demetKlonla(sablon.ses, indeks);
  for (const { kategori, nesne } of sesDemet.materyaller) {
    if (kategori === "audios") {
      nesne.path = duzYol(plan.ses.yol);
      nesne.name = path.basename(plan.ses.yol);
      nesne.duration = us(plan.ses.sure);
    }
    materyalEkle(kategori, nesne);
  }
  const sesUs = Math.min(us(plan.ses.sure), toplamUs);
  sesDemet.segment.target_timerange = { start: 0, duration: sesUs };
  sesDemet.segment.source_timerange = { start: 0, duration: sesUs };
  // Çıkış sesi (müzik ya da ses kuyruğu): anlatımla ÇAKIŞABİLİR, o yüzden ikinci ses izinde.
  // Seviye ve fade dosyaya yardımcıda basılmıştır; burada yalnız yerleştirilir.
  let cikisSesSeg = null;
  if (plan.cikis && plan.cikis.ses) {
    const cd = demetKlonla(sablon.ses, indeks);
    for (const { kategori, nesne } of cd.materyaller) {
      if (kategori === "audios") {
        nesne.path = duzYol(plan.cikis.ses.yol);
        nesne.name = path.basename(plan.cikis.ses.yol);
        nesne.duration = us(plan.cikis.ses.sure);
      }
      materyalEkle(kategori, nesne);
    }
    const cUs = Math.min(us(plan.cikis.ses.sure), Math.max(0, toplamUs - us(plan.cikis.ses.bas)));
    cd.segment.target_timerange = { start: us(plan.cikis.ses.bas), duration: cUs };
    cd.segment.source_timerange = { start: 0, duration: cUs };
    cikisSesSeg = cd.segment;
  }

  // Altyazılar. vurgu verilirse (active_word) metnin o aralığı sarıya döner: CapCut text
  // material'ı aralık bazlı stil listesi kabul ediyor — ASS'teki {\1c&H0000FFFF&} karşılığı.
  const textSegs = [];
  let animasyonDusen = 0;
  let parlamaDusen = 0;
  let animasyonSecimi = null;
  // Preset bankada varsa onun kalıbı, yoksa şablonun ilk altyazısı. Fallback SESSİZ değil:
  // dönen `altyaziPreset` ile çağıran hangi kalıbın kullanıldığını bildiriyor — istenen
  // preset şablona henüz eklenmemişse operatör "neden başka göründü" diye aramasın.
  let stilUygulananlar = [];
  // Sözleşme YOKSA şablona dokunulmuyor (eski çağıranlar/testler için); varsa o karar verir.
  // Parıltı yalnızca AÇIKÇA istendiğinde kalır. Sözleşme yoksa da KALMAZ: animasyonda
  // "sözleşme yoksa şablona dokunma" davranışı mantıklıydı çünkü şablon nötrdü, ama artık
  // şablonda parıltı AÇIK (klonlanacak nesne var olsun diye). Aynı varsayılanı burada
  // kullanmak, sözleşme göndermeyen her çağırana neon vermek olurdu.
  const parlamaIstenir = !!(plan.altyaziStili && plan.altyaziStili.parlama);
  const animasyonIstenir = !plan.altyaziStili
    || (plan.altyaziStili.animation === "fade" && plan.altyaziStili.mode !== "active_word");
  const istenenPreset = String((plan.altyaziStili && plan.altyaziStili.preset) || "classic");
  const presetKalibi = (sablon.altyaziPresetleri || {})[istenenPreset] || null;
  const kullanilanPreset = presetKalibi ? istenenPreset : null;

  for (const cue of (plan.altyazilar || [])) {
    const demet = demetKlonla(presetKalibi || sablon.metin, indeks);
    const sureUs = Math.max(1, us(cue.son - cue.bas));

    // GİRİŞ/ÇIKIŞ ANİMASYONU. Şablondaki altyazıda sticker_animation olabilir (operatör
    // stil verirken CapCut ekliyor: 500 ms belirme + 500 ms sönme). Demet klonlama onu da
    // taşıyor — phrase modunda (4-5 sn'lik cue) istenen şey, ama active_word'de bir kelime
    // segmenti ~380 ms sürüyor ve 1000 ms'lik animasyon segmentten UZUN kalıyor.
    //
    // İKİ AYRI KURAL var ve ikisi de gerekli:
    //
    // 1) SEMANTİK: dashboard sözleşmesi. animation "fade" değilse animasyon yok. Ayrıca
    //    active_word modunda fade İSTENSE BİLE kapalı — her kelime ayrı segment olduğu için
    //    animasyon her kelimede yeniden oynar ve karaoke yerine titreyen bir cümle çıkar.
    //    FFmpeg tarafı da tam olarak bunu yapıyor (fadeTag active_word'de boş).
    //
    // 2) FİZİK: animasyon segmentten uzunsa düşürülür. Semantik kural bunu KAPSAMIYOR —
    //    100+67 = 167 ms, ortalama kelime segmenti ~350 ms, yani fizik guard'ı active_word'ü
    //    yakalamaz. İkisi ayrı sebeplerle var.
    //
    // Sözleşme TEK kaynaktan okunuyor (plan.altyaziStili). Ayrı bir altyaziAnimasyonu bayrağı
    // üretmek ikinci bir doğruluk kaynağı yaratıyordu.
    const animasyonlar = demet.materyaller.filter((m) => m.kategori === "material_animations");
    const animasyonUs = animasyonlar.reduce((t, m) =>
      t + ((m.nesne.animations || []).reduce((x, a) => x + (Number(a.duration) || 0), 0)), 0);
    const kapali = !animasyonIstenir || (animasyonUs > 0 && animasyonUs > sureUs);
    const atilan = new Set(kapali ? animasyonlar.map((m) => m.nesne.id) : []);
    if (atilan.size) animasyonDusen++;

    // PARILTI (bloom). Animasyon gibi AYRI MATERYAL: şablonda açık tutuluyor ki klonlanacak
    // nesne var olsun, istenmediğinde DÜŞÜRÜLÜYOR. Şemayı biz yazmıyoruz — CapCut'ın kendi
    // ürettiği effect materyali taşınıyor (type "bloom", resource_id + Cache/effect yolu).
    //
    // AYRI SAYILIYOR: aynı sayaca eklenirse "X altyazıda animasyon düşürüldü (segmentten
    // uzun)" telemetrisi yalan söyler — classic gibi parıltı istemeyen her preset'te sayaç
    // artardı, oysa animasyon hiç düşmemiş olur.
    if (!parlamaIstenir) {
      let bloomVar = false;
      for (const m of demet.materyaller) {
        if (m.kategori === "effects" && String(m.nesne.type) === "bloom") { atilan.add(m.nesne.id); bloomVar = true; }
      }
      if (bloomVar) parlamaDusen++;
    }
    // Animasyon kimlikleri, materyaller draft'a eklenmeden ÖNCE yazılıyor.
    if (!kapali) {
      const y = animasyonlariUygula(demet.materyaller, plan.altyaziAnimasyonlari);
      if (y.length) animasyonSecimi = y;
    }

    for (const { kategori, nesne } of demet.materyaller) {
      if (atilan.has(nesne.id)) continue;
      if (kategori === "texts") {
        // SIRA KRİTİK: önce TABAN stil, sonra aktif kelime vurgusu.
        //
        // Tersi denendi ve active_word'ü sessizce bozuyordu: metinIcerigiYaz aktif kelimeyi
        // sarıya çeviriyor, ardından gelen stilUygula TÜM aralıkların rengini preset rengine
        // eşitleyip vurguyu siliyordu. Yani "aktif kelime" modu açıkken hiçbir kelime
        // vurgulanmıyordu — video izlenmeden fark edilmeyecek bir hata.
        //
        // Bu sırada metinIcerigiYaz taban stili klonlayarak aralıkları üretiyor, dolayısıyla
        // boyut/renk/kalınlık aralıklara kendiliğinden miras kalıyor; vurgu yalnızca kendi
        // aralığının rengini değiştiriyor.
        stilUygulananlar = stilModulu.stilUygula(nesne, plan.altyaziStili);
        metinIcerigiYaz(nesne, cue);
      }
      materyalEkle(kategori, nesne);
    }
    if (atilan.size) {
      demet.segment.extra_material_refs = (demet.segment.extra_material_refs || []).filter((r) => !atilan.has(r));
    }
    demet.segment.target_timerange = { start: us(cue.bas), duration: sureUs };
    if (Number.isFinite(plan.metinKonumY) && demet.segment.clip && demet.segment.clip.transform) {
      demet.segment.clip.transform.y = plan.metinKonumY;
    }
    textSegs.push(demet.segment);
  }

  let kartSeg = null;
  // KAPANIŞ KARTI (Shorts). Altyazı kalıbından klonlanır — font ve CapCut şeması şablondan gelir,
  // biz uydurmuyoruz. Ekranın üst-ortasında, altyazıdan büyük; animasyon ve parıltı yok.
  if (plan.kapanisKarti && String(plan.kapanisKarti.metin || "").trim()) {
    const kart = plan.kapanisKarti;
    const demet = demetKlonla(presetKalibi || sablon.metin, indeks);
    const sureUs = Math.max(1, us(kart.son - kart.bas));
    const atilan = new Set(demet.materyaller
      .filter((m) => m.kategori === "material_animations" || (m.kategori === "effects" && String(m.nesne.type) === "bloom"))
      .map((m) => m.nesne.id));
    for (const { kategori, nesne } of demet.materyaller) {
      if (atilan.has(nesne.id)) continue;
      if (kategori === "texts") {
        stilModulu.stilUygula(nesne, plan.altyaziStili);
        metinIcerigiYaz(nesne, { metin: String(kart.metin).trim() });
        const icerik = JSON.parse(nesne.content);
        for (const st of icerik.styles || []) st.size = Math.round((Number(st.size) || 12) * 1.4);
        nesne.content = JSON.stringify(icerik);
        if (Number.isFinite(Number(nesne.font_size))) nesne.font_size = Math.round(Number(nesne.font_size) * 1.4);
      }
      materyalEkle(kategori, nesne);
    }
    demet.segment.extra_material_refs = (demet.segment.extra_material_refs || []).filter((r) => !atilan.has(r));
    demet.segment.target_timerange = { start: us(kart.bas), duration: sureUs };
    if (demet.segment.clip && demet.segment.clip.transform) demet.segment.clip.transform.y = 0.3;
    // AYRI İZ: altyazı cue'ları sesin sonuna kadar sürüyorsa kartla aynı izde çakışırdı;
    // CapCut tek izde üst üste iki segment beklemiyor.
    kartSeg = demet.segment;
  }

  const draft = JSON.parse(JSON.stringify(sab));
  draft.id = uuid();
  draft.name = "";
  draft.duration = toplamUs;
  draft.canvas_config = { ratio: "original", width: genislik, height: yukseklik, background: null };
  draft.fps = fps;
  draft.materials = materials;
  draft.create_time = Math.floor(Date.now() / 1000);
  draft.update_time = Math.floor(Date.now() / 1000);

  const izKur = (kaynak, segments) => {
    const t = JSON.parse(JSON.stringify(kaynak));
    t.id = uuid();
    t.segments = segments;
    return t;
  };
  draft.tracks = [izKur(sablon.izler.video, videoSegs)];
  if (textSegs.length) draft.tracks.push(izKur(sablon.izler.metin, textSegs));
  if (kartSeg) draft.tracks.push(izKur(sablon.izler.metin, [kartSeg]));
  draft.tracks.push(izKur(sablon.izler.ses, [sesDemet.segment]));
  if (cikisSesSeg) draft.tracks.push(izKur(sablon.izler.ses, [cikisSesSeg]));

  return { draft, toplamUs, videoSegs, textSegs: kartSeg ? textSegs.concat([kartSeg]) : textSegs, animasyonDusen, parlamaDusen, animasyonSecimi, istenenPreset, kullanilanPreset, stilUygulananlar };
}

function metinIcerigiYaz(nesne, cue) {
  const icerik = JSON.parse(nesne.content);
  icerik.text = cue.metin;
  const taban = Array.isArray(icerik.styles) && icerik.styles[0] ? icerik.styles[0] : null;
  if (taban && cue.vurgu) {
    const [b0, b1] = cue.vurgu;
    const stil = (aralik, vurgulu) => {
      const st = JSON.parse(JSON.stringify(taban));
      st.range = aralik;
      if (vurgulu) st.fill = { content: { render_type: "solid", solid: { color: [1, 1, 0] } } };
      return st;
    };
    icerik.styles = [];
    if (b0 > 0) icerik.styles.push(stil([0, b0], false));
    icerik.styles.push(stil([b0, b1], true));
    if (b1 < cue.metin.length) icerik.styles.push(stil([b1, cue.metin.length], false));
  } else if (Array.isArray(icerik.styles)) {
    for (const st of icerik.styles) st.range = [0, cue.metin.length];
  }
  nesne.content = JSON.stringify(icerik);
  nesne.base_content = cue.metin;
}

// --- Diske yazma ------------------------------------------------------------
function projeYaz(ad, draft, toplamUs, capcutKok) {
  const klasor = path.join(capcutKok, ad);
  const timelineId = draft.id;
  const timelineKlasor = path.join(klasor, "Timelines", timelineId);

  for (const alt of ["Resources/audioAlg", "Resources/videoAlg", "Resources/digitalHuman/audio",
                     "Resources/digitalHuman/bsinfo", "Resources/digitalHuman/video",
                     "adjust_mask", "common_attachment", "matting", "qr_upload", "smart_crop", "subdraft"]) {
    fs.mkdirSync(path.join(klasor, ...alt.split("/")), { recursive: true });
  }
  fs.mkdirSync(path.join(timelineKlasor, "attachment", "patch"), { recursive: true });
  fs.mkdirSync(path.join(timelineKlasor, "common_attachment"), { recursive: true });

  // CapCut 9.x ÇOK ZAMAN ÇİZELGELİ: asıl içerik Timelines/<id>/ altında, üst seviyedeki
  // onun kopyası. Yalnızca üst seviye yazılırsa proje listede görünür ama AÇILMAZ.
  const govde = JSON.stringify(draft);
  fs.writeFileSync(path.join(klasor, "draft_content.json"), govde, "utf8");
  fs.writeFileSync(path.join(timelineKlasor, "draft_content.json"), govde, "utf8");
  fs.writeFileSync(path.join(klasor, "template-2.tmp"), govde, "utf8");
  fs.writeFileSync(path.join(timelineKlasor, "template-2.tmp"), govde, "utf8");
  // Dokunulmamış kopya: CapCut açınca draft_content.json'u (ve template-2.tmp'yi) yeniden
  // yazıyor; sürüm atladığında "bizim hâl ↔ CapCut'ın hâli" çifti şablon yamasının kaynağı
  // (bkz. sema-yama.js). CapCut bu dosyayı tanımadığı için ona dokunmuyor.
  fs.writeFileSync(path.join(klasor, KAYNAK_KOPYA), govde, "utf8");

  const simdiUs = Date.now() * 1000;
  fs.writeFileSync(path.join(klasor, "Timelines", "project.json"), JSON.stringify({
    config: { color_space: -1, mixed_track_mode_on: false, render_index_track_mode_on: false, use_float_render: false },
    create_time: simdiUs, id: uuid(), main_timeline_id: timelineId,
    timelines: [{ create_time: simdiUs, id: timelineId, is_marked_delete: false, name: "Zaman çizelgesi 01", update_time: simdiUs }],
    update_time: simdiUs, version: 0
  }), "utf8");
  fs.writeFileSync(path.join(klasor, "timeline_layout.json"), JSON.stringify({
    dockItems: [{ dockIndex: 0, ratio: 1, timelineIds: [timelineId], timelineNames: ["Zaman çizelgesi 01"] }],
    layoutOrientation: 1
  }), "utf8");
  fs.writeFileSync(path.join(klasor, "key_value.json"), "{}", "utf8");

  for (const dosya of ["draft_agency_config.json", "draft_biz_config.json", "draft_settings",
                       "attachment_pc_common.json", "performance_opt_info.json", "draft.extra",
                       "draft_virtual_store.json", "attachment_editing.json"]) {
    const kaynak = path.join(SABLON_DIZIN, dosya);
    if (!fs.existsSync(kaynak)) continue;
    if (dosya === "draft.extra") fs.copyFileSync(kaynak, path.join(klasor, dosya));
    else fs.writeFileSync(path.join(klasor, dosya), belirtecCoz(fs.readFileSync(kaynak, "utf8")), "utf8");
  }
  const sablonTl = path.join(SABLON_DIZIN, "timeline");
  if (fs.existsSync(sablonTl)) {
    for (const dosya of fs.readdirSync(sablonTl)) {
      const kaynak = path.join(sablonTl, dosya);
      if (dosya === "draft.extra") fs.copyFileSync(kaynak, path.join(timelineKlasor, dosya));
      else fs.writeFileSync(path.join(timelineKlasor, dosya), belirtecCoz(fs.readFileSync(kaynak, "utf8")), "utf8");
    }
  }

  const draftId = uuid();
  const meta = JSON.parse(fs.readFileSync(path.join(SABLON_DIZIN, "draft_meta_info.json"), "utf8"));
  meta.draft_id = draftId;
  meta.draft_name = ad;
  meta.draft_fold_path = duzYol(klasor);
  meta.draft_root_path = capcutKok.replace(/\//g, "\\");
  meta.draft_cover = duzYol(path.join(klasor, "draft_cover.jpg"));
  meta.tm_draft_create = simdiUs;
  meta.tm_draft_modified = simdiUs;
  meta.tm_duration = toplamUs;
  meta.draft_materials = (meta.draft_materials || []).map((b) => ({ ...b, value: [] }));
  fs.writeFileSync(path.join(klasor, "draft_meta_info.json"), JSON.stringify(meta), "utf8");

  return { klasor, timelineId, draftId, simdiUs };
}

// CapCut ana ekranı projeleri root_meta_info.json'daki listeden okuyor.
function projeyiKaydet(ad, kayitBilgi, toplamUs, capcutKok) {
  const kokYol = path.join(capcutKok, "root_meta_info.json");
  let kok = { all_draft_store: [] };
  if (fs.existsSync(kokYol)) {
    try { kok = JSON.parse(fs.readFileSync(kokYol, "utf8")); } catch (e) { /* bozuksa yeniden kurulur */ }
  }
  if (!Array.isArray(kok.all_draft_store)) kok.all_draft_store = [];
  const ornek = kok.all_draft_store[0];
  const kayit = ornek ? JSON.parse(JSON.stringify(ornek)) : {};
  kayit.draft_id = kayitBilgi.draftId;
  kayit.draft_name = ad;
  kayit.draft_fold_path = kayitBilgi.klasor;
  kayit.draft_json_file = path.join(kayitBilgi.klasor, "draft_content.json");
  kayit.draft_cover = path.join(kayitBilgi.klasor, "draft_cover.jpg");
  kayit.draft_root_path = capcutKok.replace(/\//g, "\\");
  kayit.tm_draft_create = kayitBilgi.simdiUs;
  kayit.tm_draft_modified = kayitBilgi.simdiUs;
  kayit.tm_duration = toplamUs;
  kok.all_draft_store = kok.all_draft_store.filter((x) => x && x.draft_name !== ad);
  kok.all_draft_store.push(kayit);
  fs.writeFileSync(kokYol, JSON.stringify(kok), "utf8");
}

// --- Dış yüzey --------------------------------------------------------------
function projeUret({ ad, plan, capcutKok }) {
  adDogrula(ad);
  const hatalar = planDogrula(plan);
  if (hatalar.length) throw new Error("capcut: plan geçersiz — " + hatalar.join(" · "));

  const kok = capcutKok || VARSAYILAN_CAPCUT_KOK;
  fs.mkdirSync(kok, { recursive: true });

  const sablon = sablonOku();
  const { draft, toplamUs, videoSegs, textSegs, animasyonDusen, parlamaDusen, animasyonSecimi, istenenPreset, kullanilanPreset, stilUygulananlar } = draftKur(plan, sablon);
  const bilgi = projeYaz(ad, draft, toplamUs, kok);
  projeyiKaydet(ad, bilgi, toplamUs, kok);

  return {
    ad,
    klasor: bilgi.klasor,
    timelineId: bilgi.timelineId,
    toplamSn: toplamUs / 1e6,
    sahne: videoSegs.length,
    altyazi: textSegs.length,
    animasyonDusen,   // segmentten uzun olduğu için giriş/çıkış animasyonu düşürülen altyazı sayısı
    parlamaDusen,     // parıltı istenmediği için bloom materyali düşürülen altyazı sayısı (beklenen davranış)
    animasyonSecimi,  // katalogdan seçilip yazılan giriş/çıkış animasyonları (null = şablonunki)
    istenenPreset,    // dashboard'ın istediği altyazı preset'i
    kullanilanPreset, // bankada bulunan preset; null ise şablonun varsayılan altyazısına düşüldü
    stilUygulananlar, // native alanlara yazılan stil özeti (boyut/renk/kalınlık)
    draftBoyut: fs.statSync(path.join(bilgi.klasor, "draft_content.json")).size,
    sablonSurum: sablonSurumu(),
  };
}

module.exports = { projeUret, planDogrula, sablonOku, sablonSurumu, sablonOnbellegiSifirla, VARSAYILAN_CAPCUT_KOK, KAYNAK_KOPYA };
