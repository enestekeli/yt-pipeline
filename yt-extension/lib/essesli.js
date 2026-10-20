// Eşsesli (heteronym) kelime taraması — seslendirme öncesi uyarı.
//
// Ölçüm (2026-10-20): izleyiciler aynı videoda "bow" kelimesinin üç farklı okunuşunu (okçu yayı,
// geminin pruvası, eğilmek) şikâyet etti. TTS bağlamdan okunuşu her zaman çıkaramıyor; metin
// yazılırken bağlam kelimesi ("an archer's bow") eklenirse sorun kaynağında biter. Bu modül
// senaryoda böyle kelimelerin geçtiği cümleleri işaretler; kalite raporunun yanına ve is_detay'a
// düşer, iş durmaz. Liste yalnız yazılışı aynı, okunuşu farklı İngilizce kelimeler: sık geçip
// de TTS'in vurguyla doğru çözdüğü isim/fiil çiftleri (present, record, object) bilerek dışarıda,
// her metinde yanlış alarm üretiyordu.
// SAF: metin girer, liste çıkar.

const INGILIZCE = ["bow", "bows", "bowed", "lead", "tear", "tears", "wind", "winds", "wound", "wounds", "read", "live", "lives",
  "close", "minute", "sow", "sows", "dove", "row", "rows", "bass", "desert", "polish", "resume", "console", "entrance", "invalid", "refuse", "produce"];

function ingilizceMi(dil) {
  const d = String(dil || "").toLowerCase();
  return !d || /english|ingilizce|^en\b/.test(d);
}

function cumleler(metin) {
  return String(metin || "").replace(/\r\n/g, "\n").split(/(?<=[.!?…]["”')\]]?)\s+|\n+/)
    .map((c) => c.trim()).filter((c) => c.length >= 3);
}

export function essesliTara(senaryo, dil = "", enFazla = 12) {
  if (!ingilizceMi(dil)) return [];
  const desen = new RegExp("\\b(" + INGILIZCE.join("|") + ")\\b", "i");
  const out = [];
  const gorulen = new Set();
  for (const c of cumleler(senaryo)) {
    const m = c.match(desen);
    if (!m) continue;
    const anahtar = c.toLowerCase();
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    out.push({ kelime: m[1].toLowerCase(), cumle: c.length > 160 ? c.slice(0, 157) + "…" : c });
    if (out.length >= enFazla) break;
  }
  return out;
}

export function essesliOzeti(liste) {
  return (liste || []).map((x) => `"${x.kelime}": ${x.cumle}`);
}
