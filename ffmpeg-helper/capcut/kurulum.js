// CapCut kurulum doktoru — YENİ MAKİNEDE İLK ÇALIŞTIRILACAK ARAÇ.
//
// Sistem başka bir bilgisayara taşındığında iki şey kırılıyor ve ikisi de SESSİZ:
//
//   1. CapCut sürümü şablonunkinden farklıysa sürüm guard'ı devreye girip hattı FFmpeg'e
//      düşürüyor. Video yine biter ama 20 dakika yerine 30 dakikada — operatör "neden
//      yavaşladı" diye aramaz, fark etmez bile.
//   2. Katalogdaki efektler yeni makinede İNDİRİLMEMİŞ oluyor. Seçim listesi boş görünür;
//      operatör "animasyon seçemiyorum" der, sebebi görünmez.
//
// Bu araç ikisini de ADIYLA söyler ve ne yapılacağını yazar.
//
// Kullanım:
//   node ffmpeg-helper/capcut/kurulum.js              → durum raporu
//   node ffmpeg-helper/capcut/kurulum.js kanarya      → sınama projesi üret
//   node ffmpeg-helper/capcut/kurulum.js onayla       → "kanarya açıldı" → guard sussun
//   node ffmpeg-helper/capcut/kurulum.js onayi-kaldir → onayı geri al
"use strict";

const fs = require("fs");
const path = require("path");

const surum = require("./surum.js");
const katalog = require("./katalog.js");
const taslak = require("./taslak.js");

// Onay MAKİNEYE ÖZEL, repoya girmez: bir bilgisayarda "CapCut 9.5 sorunsuz açtı" demek,
// başka bir kurulumda da açacağı anlamına gelmiyor. .gitignore'da.
// Okuma surum.js'te (guard'ın kendisi oradan bakıyor); burada yalnızca YAZMA var.
const { onayOku, onayliMi, ONAY_DOSYASI } = surum;

function onayYaz(veri) {
  fs.writeFileSync(ONAY_DOSYASI, JSON.stringify(veri, null, 1), "utf8");
}

function rapor() {
  const u = surum.uyumDurumu();
  const onayli = u.kurulu ? onayliMi(u.kurulu) : false;

  console.log("CAPCUT SÜRÜMÜ");
  console.log("  kurulu : " + (u.kurulu || "okunamadı"));
  console.log("  şablon : " + (u.beklenen || "okunamadı"));
  if (u.ok && !u.bilinmiyor) console.log("  → uyumlu, yapılacak bir şey yok");
  else if (onayli) console.log("  → sürüm farklı AMA bu makinede sınanıp onaylanmış (kanarya açıldı)");
  else if (u.bilinmiyor) console.log("  → " + u.mesaj + " (akış durmuyor, uyumluluk garanti değil)");
  else {
    console.log("  → UYUMSUZ: hat CapCut yerine FFmpeg kullanacak (video yine biter, daha yavaş)");
    console.log("     Seçenek A — sına: `kurulum.js kanarya` ile küçük bir proje üret, CapCut'ta aç.");
    console.log("                 Sorunsuz açılıyorsa `kurulum.js onayla` de, guard sussun.");
    console.log("     Seçenek B — şablonu bu makinede yeniden çıkar (aşağıdaki tarife göre).");
    console.log("     Seçenek C — OTOMATİK: eski şemayla kurulmuş herhangi bir projeyi CapCut'ta açıp kapat;");
    console.log("                 yardımcı bir sonraki hazırlıkta şablonu kendiliğinden yamalar (capcut/sema-yama.js).");
  }

  console.log("\nEFEKT PAKETLERİ");
  const anim = katalog.tara(katalog.TURLER.metinAnimasyonu);
  const hazir = anim.filter((x) => x.diskte);
  console.log("  metin animasyonu: " + hazir.length + " kullanılabilir / " + anim.length + " katalogda");
  if (!anim.length) {
    console.log("  → CapCut kataloğu okunamadı. CapCut bu makinede hiç açılmamış olabilir.");
  } else if (!hazir.length) {
    // Beklenen durum: katalog sunucudan gelir, paket ilk kullanımda iner.
    console.log("  → Hiçbiri indirilmemiş. CapCut'ta bir altyazıya animasyon uygula (bir kez yeter),");
    console.log("     paket iner ve buradaki listeye girer. Şablondaki animasyon zaten çalışır.");
  } else {
    console.log("  → hazır: " + hazir.slice(0, 8).map((x) => x.ad).join(" · ") + (hazir.length > 8 ? " …" : ""));
  }

  const eksikler = process.argv.slice(3).filter(Boolean);
  if (eksikler.length) {
    console.log("\nİSTENEN EFEKTLER");
    for (const ad of eksikler) {
      const k = katalog.bul(katalog.TURLER.metinAnimasyonu, ad);
      console.log("  " + ad.padEnd(24) + (!k ? "katalogda YOK" : k.diskte ? "hazır" : "indirilmemiş → CapCut'ta bir kez kullan"));
    }
  }

  console.log("\nŞABLONU YENİDEN ÇIKARMA TARİFİ (yalnız gerekirse)");
  console.log("  CapCut'ta yeni proje: 3 fotoğraf (1: ölçek %100→%120, 2: %120→%100, 3: keyframesiz),");
  console.log("  1↔2 ve 2↔3 arasında geçiş, 1 ses, en az 2 altyazı. Kaydet, sonra:");
  console.log("    node ffmpeg-helper/capcut/sablon-cikar.js <proje-adi>");
}

// KANARYA: şablonun bu CapCut sürümünde açılıp açılmadığını sınayan küçük proje. Medya
// gerektirmiyor — tek renk kare üretmek yerine şablonun kendi yapısını kullanıyoruz;
// amaç görüntü değil, PROJENİN AÇILMASI.
function kanarya() {
  const gorsel = process.argv[3];
  const ses = process.argv[4];
  if (!gorsel || !ses) {
    console.log("kullanım: kurulum.js kanarya <gorsel.jpg> <ses.mp3>");
    console.log("  (CapCut projesi gerçek medya istiyor; elindeki herhangi bir görsel ve ses yeter)");
    return;
  }
  const plan = {
    canvas: { genislik: 1920, yukseklik: 1080, fps: 30 },
    sahneler: [1, 2, 3].map((i) => ({ gorsel, sure: 1, zoom: { bas: 1, son: 1.1 }, gecis: i < 3 })),
    ses: { yol: ses, sure: 3 },
    altyazilar: [{ bas: 0.1, son: 2.5, metin: "kanarya" }],
    altyaziStili: { preset: "classic", animation: "none", mode: "phrase" },
  };
  const r = taslak.projeUret({ ad: "capcut_kanarya", plan });
  console.log("kanarya projesi üretildi: " + r.proje);
  console.log("CapCut'ta AÇ. Sorunsuz açılıyor ve 3 saniyelik zaman çizelgesi görünüyorsa:");
  console.log("  node ffmpeg-helper/capcut/kurulum.js onayla");
}

function onayla() {
  const u = surum.uyumDurumu();
  if (!u.kurulu) { console.log("kurulu CapCut sürümü okunamadı — onay kaydedilemez"); return; }
  const veri = onayOku();
  if (onayliMi(u.kurulu)) { console.log(u.kurulu + " zaten onaylı"); return; }
  veri.surumler.push({ surum: u.kurulu, sablon: u.beklenen, tarih: new Date().toISOString() });
  onayYaz(veri);
  console.log("onaylandı: CapCut " + u.kurulu + " (şablon " + u.beklenen + ")");
  console.log("Sürüm guard'ı bu makinede artık bu sürüme izin verecek.");
}

function onayiKaldir() {
  const u = surum.uyumDurumu();
  const veri = onayOku();
  const once = veri.surumler.length;
  veri.surumler = veri.surumler.filter((x) => String(x.surum) !== String(u.kurulu));
  onayYaz(veri);
  console.log(once === veri.surumler.length ? "kayıtlı onay yoktu" : "onay kaldırıldı: " + u.kurulu);
}

if (require.main === module) {
  const komut = process.argv[2];
  try {
    if (komut === "kanarya") kanarya();
    else if (komut === "onayla") onayla();
    else if (komut === "onayi-kaldir") onayiKaldir();
    else rapor();
  } catch (e) {
    console.error("HATA: " + (e && e.message || e));
    process.exit(1);
  }
}

module.exports = { onayliMi, onayOku, ONAY_DOSYASI };
