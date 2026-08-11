// Saf ayrıştırma fonksiyonları. Hiçbir chrome/DOM API'sine dokunmaz — hem eklenti hem
// testler BURAYI import eder. (Önceden mantık test dosyasına kopyalanmıştı; üretim kodu
// değişince testler yeşil kalabiliyordu.)

// --- Claude: görsel promptları ---------------------------------------------
// Numaralı satırları çıkarır. Ayrıştırma başarısızsa HATA verir; eskiden tüm cevap tek
// prompt sayılıp Flow'a anlamsız metin gidiyor ve kredi harcanıyordu.
export function gorselPromptlariAyristir(metin, beklenenAdet) {
  const satirlar = String(metin || "")
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => /^\d+[.)]/.test(s))
    .map((s) => s.replace(/^\d+[.)]\s*/, ""))
    .filter((s) => s.length >= 20); // tek kelimelik/boş satır prompt değildir
  if (!satirlar.length) {
    throw new Error("claude: görsel promptları ayrıştırılamadı (numaralı satır bulunamadı)");
  }
  const altSinir = Math.ceil(Number(beklenenAdet || 0) * 0.8);
  if (beklenenAdet && satirlar.length < altSinir) {
    throw new Error(`claude: beklenen ${beklenenAdet} görsel promptundan yalnızca ${satirlar.length} tanesi geldi — cevap yarım kalmış olabilir`);
  }
  return satirlar;
}

// --- Flow: sonuçları isteğe eşleştirme -------------------------------------
// Orkestratör dönen URL'leri sırayla sahne indekslerine yazar. Flow sonuçları farklı sırada
// dönerse yanlış görsel yanlış sahneye bağlanır.
//
// Kural:
//   prompt echo'su hiç yok  → sıraya güvenilir (başka seçenek yok), "sira" bildirilir
//   echo var ve eşleşiyor   → gerçek eşleştirme, "prompt" bildirilir
//   echo var ama EŞLEŞMİYOR → HATA. Sıraya düşmek, elimizde daha iyi bilgi varken
//                             yanlış eşleme riskini sessizce kabul etmek olurdu.
export function flowSonuclariniEslestir(istenenPromptlar, kalemler) {
  const liste = istenenPromptlar || [];
  const gelen = kalemler || [];
  const echoVar = gelen.length > 0 && gelen.every((k) => typeof k.prompt === "string" && k.prompt.trim());
  if (!echoVar) {
    return { urller: gelen.map((k) => k.url), eslesme: "sira" };
  }
  const havuz = new Map();
  for (const k of gelen) {
    const anahtar = k.prompt.trim();
    if (!havuz.has(anahtar)) havuz.set(anahtar, []);
    havuz.get(anahtar).push(k.url);
  }
  const sirali = [];
  for (const p of liste) {
    // Aynı prompt x2 ile iki kez istenmiş olabilir; kuyruktan sırayla tüketilir.
    const kuyruk = havuz.get(String(p).trim());
    if (!kuyruk || !kuyruk.length) {
      throw new Error("flow: cevaptaki promptlar istekle eşleşmedi — görsel/sahne karışmasın diye durduruldu");
    }
    sirali.push(kuyruk.shift());
  }
  return { urller: sirali, eslesme: "prompt" };
}

// --- Altyazı: WebVTT → SRT -------------------------------------------------
// Hiç geçerli cue yoksa BOŞ string döner; çağıran "altyazı var" sanmasın.
export function vttToSrt(vtt) {
  const s = String(vtt || "").replace(/\r/g, "");
  const bloklar = s.split(/\n\n+/).filter((b) => b.includes("-->"));
  const parcalar = [];
  for (const b of bloklar) {
    const satirlar = b.split("\n").filter((l) => l.trim() !== "");
    const zi = satirlar.findIndex((l) => l.includes("-->"));
    if (zi < 0) continue;
    const zamanSatir = satirlar[zi]
      .replace(/\./g, ",")
      .replace(/\s+(align|position|line|size|vertical)[:=].*/i, "")
      .trim();
    const metin = satirlar.slice(zi + 1).join("\n").trim();
    if (!metin) continue;
    parcalar.push(zamanSatir + "\n" + metin);
  }
  if (!parcalar.length) return "";
  return parcalar.map((p, i) => (i + 1) + "\n" + p).join("\n\n") + "\n";
}

// SRT içindeki cue sayısı — "altyazı gerçekten üretildi mi" kontrolü için.
export function srtCueSayisi(srt) {
  return (String(srt || "").match(/^\d+$/gm) || []).length;
}

// SRT cue'larını [{start, end, metin}] olarak ayrıştır.
// Scene Planner pre-check ve prompt oluşturma için kullanılır.
export function srtCuelerAyistir(srt) {
  const cueler = [];
  const bloklar = String(srt || "").split(/\n[ \t]*\n/);
  const zamanRe = /(\d+):(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(\d+):(\d+):(\d+)[,.](\d{1,3})/;
  for (const blok of bloklar) {
    const satirlar = blok.trim().split(/\r?\n/);
    for (let j = 0; j < satirlar.length; j++) {
      const m = satirlar[j].match(zamanRe);
      if (!m) continue;
      const start = +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000;
      const end   = +m[5] * 3600 + +m[6] * 60 + +m[7] + +m[8] / 1000;
      const metin = satirlar.slice(j + 1).join(" ").replace(/<[^>]+>/g, "").trim();
      if (end > start) cueler.push({ start, end, metin });
      break;
    }
  }
  return cueler;
}
