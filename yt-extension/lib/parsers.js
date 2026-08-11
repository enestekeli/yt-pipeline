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

// Scene Planner extension-side doğrulama: yapısal + duration kontrolü.
// Server authoritative validator olarak kalır; bu retry fırsatını kullanmak için erken filtre.
// sesSn extension'da bilinmediğinden son sahne için lastCue.end kullanılır (±birkaç yüz ms kabul edilebilir).
// Döner: { gecerli: bool, hata: string|null }
export function scenePlanDogrula(arr, cueler, gorselSayisi) {
  if (!Array.isArray(cueler) || cueler.length === 0 || !Number.isInteger(gorselSayisi) || gorselSayisi < 1) {
    return { gecerli: false, hata: "invalid cues/image count" };
  }
  const cueSayisi = cueler.length;
  if (!Array.isArray(arr) || arr.length !== gorselSayisi) {
    return { gecerli: false, hata: `array length ${Array.isArray(arr) ? arr.length : "null"} !== ${gorselSayisi}` };
  }

  // PASS 1 — yapısal kontrol: pair shape, integer, bounds, coverage, contiguity.
  // Duration için sonraki pair'e erişmeden önce tüm pair'lerin geçerli olduğu garantilenir.
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    if (!Array.isArray(p) || p.length !== 2) {
      return { gecerli: false, hata: `image ${i}: not a 2-element [cueStart,cueEnd] pair` };
    }
    const cs = p[0], ce = p[1];
    if (!Number.isInteger(cs) || !Number.isInteger(ce)) {
      return { gecerli: false, hata: `image ${i}: cueStart/cueEnd must be integers (got ${cs},${ce})` };
    }
    if (cs < 0 || ce >= cueSayisi || cs > ce) {
      return { gecerli: false, hata: `image ${i}: [${cs},${ce}] out of bounds (valid: 0-${cueSayisi - 1})` };
    }
    if (i === 0 && cs !== 0) {
      return { gecerli: false, hata: `image 0 must start at cue 0 (got ${cs})` };
    }
    if (i === arr.length - 1 && ce !== cueSayisi - 1) {
      return { gecerli: false, hata: `last image must end at cue ${cueSayisi - 1} (got ${ce})` };
    }
    if (i > 0 && cs !== arr[i - 1][1] + 1) {
      return { gecerli: false, hata: `gap between image ${i - 1} (ends cue ${arr[i - 1][1]}) and image ${i} (starts cue ${cs})` };
    }
  }

  // PASS 2 — duration kontrolü: tüm pair'ler geçerli garantili; arr[i+1][0] güvenle okunur.
  const MIN_KLIP = 4.5;
  const idealSure = cueler[cueSayisi - 1].end / gorselSayisi;
  const MAX_KLIP = idealSure * 1.7;
  for (let i = 0; i < arr.length; i++) {
    const baslangic = i === 0 ? 0 : cueler[arr[i][0]].start;
    const bitis = i === arr.length - 1 ? cueler[arr[i][1]].end : cueler[arr[i + 1][0]].start;
    const sure = bitis - baslangic;
    if (sure < MIN_KLIP) {
      return { gecerli: false, hata: `image ${i}: duration ${sure.toFixed(1)}s < MIN ${MIN_KLIP}s` };
    }
    if (sure > MAX_KLIP) {
      return { gecerli: false, hata: `image ${i}: duration ${sure.toFixed(1)}s > MAX ${MAX_KLIP.toFixed(1)}s` };
    }
  }
  return { gecerli: true, hata: null };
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
