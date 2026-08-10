// ffmpeg-helper saf mantık testleri: ayar sınırlama ve render parmak izi.
// Bu iki fonksiyon server.js'te dosya/süreç yan etkisi olmadan çalışır; test için
// kaynaktan çıkarılıp değerlendirilir (server.js CommonJS ve dışa aktarım yapmıyor).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";

const buDosya = path.dirname(fileURLToPath(import.meta.url));
const SUNUCU = path.join(buDosya, "..", "ffmpeg-helper", "server.js");

// server.js'ten adı verilen üst seviye fonksiyonların gövdesini süslü parantez sayarak çıkarır.
// (server.js CommonJS ve dışa aktarım yapmıyor; sunucuyu ayağa kaldırmadan saf mantığı test etmek
// için tek yol bu. İsim değişirse test "bulunamadı" diye patlar — sessiz geçmez.)
function govdeCikar(kaynak, isim) {
  const bas = kaynak.indexOf("function " + isim + "(");
  if (bas < 0) throw new Error("server.js içinde bulunamadı: " + isim);
  let i = kaynak.indexOf("{", bas), derinlik = 0;
  for (; i < kaynak.length; i++) {
    if (kaynak[i] === "{") derinlik++;
    else if (kaynak[i] === "}") { derinlik--; if (derinlik === 0) return kaynak.slice(bas, i + 1); }
  }
  throw new Error("gövde ayrıştırılamadı: " + isim);
}

export default async function calistir() {
  const { createRequire } = await import("node:module");
  const req = createRequire(import.meta.url);
  const kaynak = fs.readFileSync(SUNUCU, "utf8");

  const isimler = ["sayiSinirla", "ayarlariSinirla", "kararliJson", "parmakIzi", "presetSec"];
  const parcalar = isimler.map((isim) => govdeCikar(kaynak, isim));
  // ayarlariSinirla preset kümelerine, parmakIzi ise TIMING_REV sabitine bakıyor; kaynaktan al.
  const kumeler = [
    ...(kaynak.match(/^const (?:NVENC|X264)_PRESETLERI = new Set\(\[[^\]]*\]\);$/gm) || []),
    ...(kaynak.match(/^const TIMING_REV = \d+;$/gm) || [])
  ].join("\n");
  const S = new Function("crypto", `${kumeler}\n${parcalar.join("\n")}\nreturn { ${isimler.join(", ")} };`)(req("node:crypto"));

  grup("helper — render ayarı sınırlama");

  await test("uçuk çözünürlük ve fps aralığa çekilir", () => {
    const a = S.ayarlariSinirla({ genislik: 100000, yukseklik: 99999, fps: 10000 });
    esit(a.genislik, 3840);
    esit(a.yukseklik, 2160);
    esit(a.fps, 60);
  });

  await test("negatif/eksik değerler varsayılana veya alt sınıra düşer", () => {
    const a = S.ayarlariSinirla({ crf: -5, fps: 0 });
    esit(a.crf, 0);
    esit(a.fps, 10);
    esit(S.ayarlariSinirla({}).genislik, 1920, "eksik alan varsayılana düşmeli");
  });

  await test("beyaz listede olmayan preset düşürülür", () => {
    dogru(!("preset" in S.ayarlariSinirla({ preset: "; rm -rf /" })), "zararlı preset kalmamalı");
    esit(S.ayarlariSinirla({ preset: "veryfast" }).preset, "veryfast", "geçerli preset korunmalı");
  });

  await test("preset encoder'a göre seçilir — NVENC ayarı CPU fallback'ini patlatmaz", () => {
    // "p4" yalnızca NVENC'te geçerli. NVENC render sırasında düşüp libx264'e geçilince
    // aynı preset verilirse fallback de patlıyordu.
    esit(S.presetSec(true, "p4"), "p4", "NVENC kendi presetini kullanmalı");
    esit(S.presetSec(false, "p4"), "veryfast", "libx264 geçersiz preseti varsayılana çevirmeli");
    esit(S.presetSec(true, "veryfast"), "p4", "NVENC x264 presetini kabul etmemeli");
    esit(S.presetSec(false, "slow"), "slow", "geçerli x264 preseti korunmalı");
    esit(S.presetSec(false, ""), "veryfast", "boş değer varsayılana düşmeli");
  });

  await test("altyazı stilinden tırnak ve satır sonu temizlenir", () => {
    const a = S.ayarlariSinirla({ altyaziStil: "FontName=Arial,FontSize=16'\"\n\\x" });
    dogru(!/['"\\\r\n]/.test(a.altyaziStil), "tehlikeli karakter kalmamalı");
  });

  await test("zoom ve geçiş süresi aralığa çekilir", () => {
    const a = S.ayarlariSinirla({ zoomHedef: 99, gecisSuresi: 100 });
    esit(a.zoomHedef, 2);
    esit(a.gecisSuresi, 2);
  });

  grup("helper — render parmak izi");

  await test("aynı girdi aynı izi üretir", () => {
    const a = S.parmakIzi(3, "srt", { fps: 30, genislik: 1920 });
    const b = S.parmakIzi(3, "srt", { fps: 30, genislik: 1920 });
    esit(a, b);
  });

  await test("anahtar sırası izi değiştirmez", () => {
    const a = S.parmakIzi(3, "srt", { fps: 30, genislik: 1920 });
    const b = S.parmakIzi(3, "srt", { genislik: 1920, fps: 30 });
    esit(a, b, "kararlı serileştirme şart — yoksa cache boşuna geçersiz olur");
  });

  await test("SRT değişince iz değişir", () => {
    dogru(S.parmakIzi(3, "a", {}) !== S.parmakIzi(3, "b", {}), "altyazı değişimi yakalanmalı");
  });

  await test("görsel sayısı ve ayar değişince iz değişir", () => {
    dogru(S.parmakIzi(3, "s", {}) !== S.parmakIzi(4, "s", {}));
    dogru(S.parmakIzi(3, "s", { fps: 30 }) !== S.parmakIzi(3, "s", { fps: 60 }));
  });

  await test("altyazısız ve boş-altyazılı iz aynıdır", () => {
    esit(S.parmakIzi(3, "", {}), S.parmakIzi(3, null, {}), "null ile boş string aynı sayılmalı");
  });
}
