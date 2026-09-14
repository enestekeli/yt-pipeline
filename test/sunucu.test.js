// ffmpeg-helper saf mantık testleri: ayar sınırlama ve render parmak izi.
// Bu iki fonksiyon server.js'te dosya/süreç yan etkisi olmadan çalışır; test için
// kaynaktan çıkarılıp değerlendirilir (server.js CommonJS ve dışa aktarım yapmıyor).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";
import { ALTYAZI_PRESETLERI, ALTYAZI_ANIMASYONLARI, ALTYAZI_MODLARI } from "../yt-extension/lib/sozlesme.js";
import { SCENE_MIN_KLIP, SCENE_MAX_KAT } from "../yt-extension/lib/parsers.js";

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
  const KAYNAK = kaynak;

  // animasyonAdi: ayarlariSinirla ona bağımlı. Bu koşum fonksiyon gövdelerini kaynaktan ADA
  // GÖRE çıkarıp izole kapsamda değerlendiriyor; bağımlılık listeye eklenmezse "not defined".
  const isimler = ["sayiSinirla", "altyaziPresetStili", "altyaziStilDegerleri", "animasyonAdi", "ayarlariSinirla", "kararliJson", "parmakIzi", "presetSec"];
  const parcalar = isimler.map((isim) => govdeCikar(kaynak, isim));
  // ayarlariSinirla preset kümelerine, parmakIzi ise TIMING_REV sabitine bakıyor; kaynaktan al.
  const kumeler = [
    sabitObjeCikar(kaynak, "ALTYAZI_STILLERI"),
    ...(kaynak.match(/^const (?:NVENC|X264)_PRESETLERI = new Set\(\[[^\]]*\]\);$/gm) || []),
    ...(kaynak.match(/^const TIMING_REV = \d+;$/gm) || []),
    ...(kaynak.match(/^const ALTYAZI_(?:PRESETLERI|ANIMASYONLARI|MODLARI)\s+= new Set\(\[[^\]]*\]\);$/gm) || [])
  ].join("\n");
  const S = new Function("crypto", `${kumeler}\n${parcalar.join("\n")}\nreturn { ${isimler.join(", ")} };`)(req("node:crypto"));

  // ASS compiler fonksiyonları — ayrı kapsamda kurulur (srtToAss → srtParse bağımlılığı dahil).
  const assIsimler = ["srtParse", "assEscape", "srtZamaniAss", "altyaziPresetStili", "kelimeVurgula", "activeWordDiyaloglar", "srtToAss"];
  const assParcalar = assIsimler.map((isim) => govdeCikar(kaynak, isim));

  // Çok satırlı sabit objeyi kaynaktan çıkarır: "const NAME = {" satırından eşleşen "};" satırına dek.
  function sabitObjeCikar(kaynak, isim) {
    const bas = kaynak.indexOf("const " + isim + " = {");
    if (bas < 0) throw new Error("server.js içinde sabit bulunamadı: " + isim);
    let i = kaynak.indexOf("{", bas), derinlik = 0;
    for (; i < kaynak.length; i++) {
      if (kaynak[i] === "{") derinlik++;
      else if (kaynak[i] === "}") { derinlik--; if (derinlik === 0) return kaynak.slice(bas, i + 2); }
    }
    throw new Error("sabit gövdesi ayrıştırılamadı: " + isim);
  }

  const assKumeler = [
    ...(kaynak.match(/^const ALTYAZI_(?:PRESETLERI|ANIMASYONLARI|MODLARI)\s+= new Set\(\[[^\]]*\]\);$/gm) || []),
    ...(kaynak.match(/^const WORD_JOINER = [^\n]+$/gm) || []),
    sabitObjeCikar(kaynak, "ALTYAZI_STILLERI"),
  ].join("\n");
  const A = new Function(`${assKumeler}\n${assParcalar.join("\n")}\nreturn { ${assIsimler.join(", ")}, ALTYAZI_STILLERI };`)();

  // CapCut segment üretimi: srtParse ve saf altyazı modülü enjekte edilir.
  const C = new Function("srtParse", "capcutAltyaziModulu",
    `${govdeCikar(kaynak, "capcutAltyazilari")}\nreturn { capcutAltyazilari };`
  )(A.srtParse, req(path.join(buDosya, "..", "ffmpeg-helper", "capcut", "altyazi.js")));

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

  await test("altyaziStili — katalog animasyon adları korunur ve sınırlanır", () => {
    // Kimlik değil AD taşınıyor: kimlikler makineye ve CapCut sürümüne göre değişebilir,
    // ad operatörün arayüzde gördüğü şey. Helper adı katalogda arayıp kimliğe çeviriyor.
    const a = S.ayarlariSinirla({ altyaziStili: { preset: "classic", animasyonGiris: "Katlanma", animasyonCikis: "  Yan Pop  " } });
    esit(a.altyaziStili.animasyonGiris, "Katlanma");
    esit(a.altyaziStili.animasyonCikis, "Yan Pop", "baştaki/sondaki boşluk kırpılmalı");
    // Serbest metin: katalogda aranıyor ama sınırsız kabul edilmemeli.
    const b = S.ayarlariSinirla({ altyaziStili: { preset: "classic", animasyonGiris: "x".repeat(200) } });
    dogru(b.altyaziStili.animasyonGiris === undefined, "aşırı uzun ad düşmeli");
    const c = S.ayarlariSinirla({ altyaziStili: { preset: "classic", animasyonGiris: "kötüad" } });
    esit(c.altyaziStili.animasyonGiris, "kötüad", "kontrol karakteri temizlenmeli");
  });

  await test("altyaziStili — kullanıcının boyut ve rengi KORUNUR", () => {
    // Gerçek kopukluk buradaydı: ayarlariSinirla altyaziStili'ni yeniden kurarken fontSize
    // ve primaryColour'ı düşürüyordu. Dashboard'daki iki seçici HİÇBİR motorda çalışmıyordu
    // — srtToAss'in override dalı da (stili.fontSize / stili.primaryColour) ölü koddu,
    // çünkü ona gelen nesne buradan geçiyor.
    const a = S.ayarlariSinirla({ altyaziStili: { preset: "classic", mode: "phrase", fontSize: 80, primaryColour: "&H000080FF" } });
    esit(a.altyaziStili.fontSize, 80, "boyut korunmalı");
    esit(a.altyaziStili.primaryColour, "&H000080FF", "renk korunmalı");
    // Geçersiz değerler preset varsayılanına BIRAKILIR (alan hiç yazılmaz), uydurulmaz.
    // Sunucu sınırı dashboard kaydırıcısıyla AYNI olmalı (8-120). Sunucu 10-200 derken
    // kullanıcı 8pt seçebiliyor ama helper onu atıp preset varsayılanına dönüyordu.
    esit(S.ayarlariSinirla({ altyaziStili: { preset: "classic", fontSize: 8 } }).altyaziStili.fontSize, 8,
      "kaydırıcının alt ucu kabul edilmeli");
    esit(S.ayarlariSinirla({ altyaziStili: { preset: "classic", fontSize: 120 } }).altyaziStili.fontSize, 120,
      "kaydırıcının üst ucu kabul edilmeli");
    const b = S.ayarlariSinirla({ altyaziStili: { preset: "classic", fontSize: 99999, primaryColour: "javascript:alert(1)" } });
    dogru(b.altyaziStili.fontSize === undefined, "sınır dışı boyut düşmeli");
    dogru(b.altyaziStili.primaryColour === undefined, "geçersiz renk düşmeli");
  });

  await test("altyaziStili — kapatma bayrağı taşınır ve parmak izini değiştirir", () => {
    // Kapalıyken SRT hâlâ gönderiliyor (sahne kesimleri ondan türüyor), dolayısıyla ayrım
    // YALNIZCA bu bayrakta. Parmak izine girmezse operatör altyazıyı kapatır, iş "aynı girdi"
    // sayılır ve altyazılı ESKİ MP4 yeniden kullanılırdı.
    const kapali = S.ayarlariSinirla({ altyaziStili: { preset: "classic", kapali: true } });
    esit(kapali.altyaziStili.kapali, true, "bayrak korunmalı");
    dogru(S.ayarlariSinirla({ altyaziStili: { preset: "classic" } }).altyaziStili.kapali === undefined,
      "istenmeyince bayrak uydurulmamalı");
    dogru(S.ayarlariSinirla({ altyaziStili: { preset: "classic", kapali: "evet" } }).altyaziStili.kapali === undefined,
      "yalnızca gerçek true kabul edilmeli");
    dogru(S.parmakIzi(3, "s", kapali) !== S.parmakIzi(3, "s", S.ayarlariSinirla({ altyaziStili: { preset: "classic" } })),
      "kapatma parmak izini değiştirmeli");
  });

  await test("altyazı kapalıyken CapCut draft'ına metin segmenti girmez", () => {
    const srt = "1\n00:00:00,000 --> 00:00:02,000\nilk cümle\n\n2\n00:00:02,000 --> 00:00:04,000\nikinci cümle\n";
    esit(C.capcutAltyazilari(srt, { altyaziStili: { mode: "phrase" } }).length, 2, "açıkken cue'lar geçmeli");
    esit(C.capcutAltyazilari(srt, { altyaziStili: { mode: "phrase", kapali: true } }).length, 0,
      "kapalıyken hiç segment üretilmemeli");
  });

  await test("altyaziStili — bilinmeyen preset ve animation güvenli varsayılana düşer", () => {
    const a = S.ayarlariSinirla({ altyaziStili: { preset: "'; DROP TABLE--", animation: "XSS<script>" } });
    esit(a.altyaziStili.preset,    "classic", "zararlı preset kalmamalı");
    esit(a.altyaziStili.animation, "none",    "zararlı animation kalmamalı");
  });

  await test("altyaziStili — montaj ayarı çözümlenmiş font değerlerini taşır", () => {
    const a = S.ayarlariSinirla({ altyaziStili: { preset: "classic", animation: "fade" } });
    esit(a.altyaziStilDegerleri.fontName, "Arial", "font adı montaj ayarında görünmeli");
    esit(a.altyaziStilDegerleri.fontSize, 66, "font boyutu montaj ayarında görünmeli");
    esit(a.altyaziStilDegerleri.bold, -1, "kalınlık montaj ayarında görünmeli");
    esit(a.altyaziStilDegerleri.marginV, 150, "alt boşluk montaj ayarında görünmeli");
  });

  await test("zoom ve geçiş süresi aralığa çekilir", () => {
    const a = S.ayarlariSinirla({ zoomHedef: 99, gecisSuresi: 100 });
    esit(a.zoomHedef, 2);
    esit(a.gecisSuresi, 2);
  });

  await test("zoomRenk — geçersiz değer hızlı yola düşer, 'rgb' korunur", () => {
    // Zoom warp'ının renk uzayı: "yuv" (varsayılan, hızlı) / "rgb" (eski gbrp yolu).
    esit(S.ayarlariSinirla({}).zoomRenk, "yuv", "varsayılan hızlı yol olmalı");
    esit(S.ayarlariSinirla({ zoomRenk: "rgb" }).zoomRenk, "rgb", "eski yola dönüş korunmalı");
    esit(S.ayarlariSinirla({ zoomRenk: "; rm -rf /" }).zoomRenk, "yuv", "beyaz liste dışı değer düşmeli");
  });

  await test("zoomRenk parmak izine girer — değişince eski MP4 yeniden üretilir", () => {
    // Çıktı gerçekten farklı (alt-piksel); iz aynı kalsaydı ayarı değiştiren operatör
    // önbellekteki eski videoyu geri alır ve değişikliği hiç göremezdi.
    const yuv = S.parmakIzi(3, "s", S.ayarlariSinirla({ zoomRenk: "yuv" }));
    const rgb = S.parmakIzi(3, "s", S.ayarlariSinirla({ zoomRenk: "rgb" }));
    dogru(yuv !== rgb, "renk uzayı değişimi izde görünmeli");
  });

  await test("render zinciri görseli KARE BAŞINA yeniden decode etmez", () => {
    // Eskiden her girdi `-loop 1 -t X` ile besleniyordu: aynı JPEG her kare için yeniden
    // decode ediliyor ve lanczos ölçek her kare tekrar çalışıyordu. Artık tek kare okunup
    // `loop` filtresiyle çoğaltılıyor — çıktı bit düzeyinde aynı, render ~1.9x hızlı.
    const govde = KAYNAK.slice(KAYNAK.indexOf("async function montajYap"), KAYNAK.indexOf("async function renderla"));
    dogru(/loop=loop=/.test(govde), "kare çoğaltma loop filtresiyle yapılmalı");
    dogru(!/"-loop", "1"/.test(govde), "girdi tarafında -loop 1 kalmamalı (kare başına decode)");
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

  await test("altyaziStili — geçersiz preset classic'e düşer", () => {
    esit(S.ayarlariSinirla({ altyaziStili: { preset: "yok", animation: "fade" } }).altyaziStili.preset, "classic");
    esit(S.ayarlariSinirla({ altyaziStili: { preset: "box" } }).altyaziStili.preset, "box");
  });

  await test("altyaziStili — geçersiz animation none'a düşer", () => {
    esit(S.ayarlariSinirla({ altyaziStili: { animation: "karaoke" } }).altyaziStili.animation, "none");
    esit(S.ayarlariSinirla({ altyaziStili: { animation: "none" } }).altyaziStili.animation, "none");
  });

  await test("altyaziStili — alan yoksa (eski job) classic/none varsayılanı gelir", () => {
    const a = S.ayarlariSinirla({});
    esit(a.altyaziStili.preset, "classic", "eski job — preset varsayılanı");
    esit(a.altyaziStili.animation, "none",  "eski job — animation varsayılanı");
  });

  grup("helper — ASS compiler");

  const ornekSrt = [
    "1", "00:00:05,000 --> 00:00:08,200", "CIA bu operasyonu gizledi.",
    "", "2", "00:00:09,000 --> 00:00:11,500", "Tam yirmi yıl."
  ].join("\n");

  await test("beş preset geçerli ASS üretir", () => {
    for (const preset of ["classic", "youtube_bold", "documentary", "impact", "box"]) {
      const ass = A.srtToAss(ornekSrt, { preset, animation: "fade" }, 1920, 1080);
      dogru(ass.includes("[Script Info]"),     preset + ": Script Info eksik");
      dogru(ass.includes("[V4+ Styles]"),      preset + ": Styles eksik");
      dogru(ass.includes("[Events]"),          preset + ": Events eksik");
      dogru(ass.includes("Dialogue:"),         preset + ": Dialogue satırı eksik");
      dogru(ass.includes("Style: Default,"),   preset + ": Style satırı eksik");
    }
  });

  await test("fade seçilince her Dialogue'da \\fad(120,100) var", () => {
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "fade" }, 1920, 1080);
    const satirlar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    dogru(satirlar.length >= 2, "en az 2 Dialogue satırı olmalı");
    for (const s of satirlar) dogru(s.includes("{\\fad(120,100)}"), "fade tag eksik: " + s);
  });

  await test("animation=none seçilince \\fad yok", () => {
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "none" }, 1920, 1080);
    dogru(!ass.includes("{\\fad"), "fade tag olmamalı");
  });

  await test("Türkçe/Almanca ve { \\ karakterleri ASS'i bozmaz", () => {
    const ozelSrt = "1\n00:00:01,000 --> 00:00:03,000\nŞüpheci {gizli} karar — çok önemli \\ ağır";
    const ass = A.srtToAss(ozelSrt, { preset: "classic", animation: "none" }, 1920, 1080);
    const d = ass.split("\n").find((l) => l.startsWith("Dialogue:")) || "";
    dogru(d.includes("\\{gizli\\}"),         "küme parantezi escape edilmeli");
    dogru(!d.match(/(?<!\\)\{(?!\\fad)/),    "escape edilmemiş ASS tag açılışı olmamalı");
    dogru(d.includes("Şüpheci"),             "Türkçe karakter korunmalı");
    dogru(d.includes("çok önemli"),          "Türkçe karakter 2 korunmalı");
  });

  await test("ters eğik çizgi (\\) libass \\N dizisini tetiklemez (WORD JOINER yaklaşımı)", () => {
    const WJ = "⁠"; // U+2060 WORD JOINER
    const backslashSrt = "1\n00:00:01,000 --> 00:00:03,000\nC:\\TEST\\NEW klasörü";
    const ass = A.srtToAss(backslashSrt, { preset: "classic", animation: "none" }, 1920, 1080);
    const d = ass.split("\n").find((l) => l.startsWith("Dialogue:")) || "";
    // \ + WJ kombinasyonu → libass \N dizisini algılayamaz
    dogru(d.includes("\\" + WJ + "TEST"), "backslash + WORD JOINER korunmalı");
    dogru(d.includes("\\" + WJ + "NEW"),  "\\NEW dizisi kırılmalı (libass satır sonu görmemeli)");
    // Gerçek satır sonu (cue içi \n) hâlâ \N olmalı — bu dokunulmadı
    const ikiSatirSrt = "1\n00:00:01,000 --> 00:00:03,000\nBirinci satır\nİkinci satır";
    const ass2 = A.srtToAss(ikiSatirSrt, { preset: "classic", animation: "none" }, 1920, 1080);
    const d2 = ass2.split("\n").find((l) => l.startsWith("Dialogue:")) || "";
    dogru(d2.includes("\\N"), "gerçek satır sonu hâlâ \\N olmalı");
  });

  await test("altyaziStili değişince parmak izi değişir (cache geçersiz olur)", () => {
    const iz1 = S.parmakIzi(3, ornekSrt, { altyaziStili: { preset: "classic",      animation: "fade" } });
    const iz2 = S.parmakIzi(3, ornekSrt, { altyaziStili: { preset: "youtube_bold", animation: "fade" } });
    const iz3 = S.parmakIzi(3, ornekSrt, { altyaziStili: { preset: "classic",      animation: "none" } });
    dogru(iz1 !== iz2, "preset farkı izi değiştirmeli");
    dogru(iz1 !== iz3, "animation farkı izi değiştirmeli");
  });

  await test("box preset BorderStyle=3 kullanır (kutu efekti)", () => {
    const stil = A.altyaziPresetStili("box");
    esit(stil.borderStyle, 3, "box için BorderStyle=3 şart (ASS opaque box)");
  });

  await test("classic preset eski orijinal force_style değerlerini korur", () => {
    const stil = A.altyaziPresetStili("classic");
    esit(stil.fontName, "Arial", "classic font Arial kalmalı");
    esit(stil.fontSize, 66, "classic FontSize=66 olmalı");
    esit(stil.bold, -1, "ASS bold=true değeri -1 olmalı");
    esit(stil.outline, 2, "classic eski orijinal Outline=2 olmalı");
    esit(stil.shadow, 0, "classic eski orijinal Shadow=0 olmalı");
    esit(stil.alignment, 2, "classic eski orijinal Alignment=2 olmalı");
    esit(stil.marginV, 150, "classic eski orijinal MarginV=150 olmalı");
    dogru(kaynak.includes("KLASIK_ESKI_FORCE_STYLE"), "classic eski force_style sabiti korunmalı");
    dogru(kaynak.includes("FontName=Arial,FontSize=66,Bold=1,PrimaryColour=&H00FFFFFF&,OutlineColour=&H00000000&,BorderStyle=1,Outline=2,Shadow=0,Alignment=2,MarginV=150"), "classic SRT force_style birebir kalmalı");
    dogru(kaynak.includes("klasikEskiRenderYoluMu"), "classic/none/phrase eski SRT render yolunu seçmeli");
  });

  await test("sahne suresi sabitleri helper ile senkron — tek tarafi degistirmek sessiz V2a demek", () => {
    // parsers.js (eklenti) ve server.js (helper) AYNI kurali ayri ayri yaziyor. Eklenti plani
    // kabul edip helper reddederse plan sessizce V2a'ya duser: video yine uretilir, yalnizca
    // gorseller anlatimla eslesmez. Bugun tam bu sinifa iki hata cikti (plan bicimi, onbellek).
    // Alt sınır artık işe göre parametre (Shorts daha kısa); senkron olması gereken şey
    // VARSAYILAN değer ve iki tarafın aynı parametreyi kullanması.
    const minler = [...kaynak.matchAll(/function (?:scenePlanRedSebebi|timingPlani)\([^)]*minKlip = ([0-9.]+)\)/g)].map((m) => Number(m[1]));
    dogru(minler.length >= 2, "helper'da MIN_KLIP tanimlari bulunamadi");
    dogru(/const MIN_KLIP = minKlip;[\s\S]*const MIN_KLIP = minKlip;/.test(kaynak), "iki helper yolu da parametreyi kullanmalı");
    dogru(kaynak.includes("timingPlani(meta.srt, gorselSayisi, sesSn, istenenGecisSn, meta.scenePlan || null, timingBilgi, ayar.minKlip)")
      && kaynak.includes("timingPlani(srt, gorselSayisi, sesSn, gecisHedef, scenePlan || null, bilgi, a.minKlip)"), "FFmpeg ve CapCut yolu ayardaki alt sınırı geçirmeli");
    for (const m of minler) {
      esit(m, SCENE_MIN_KLIP, "helper MIN_KLIP ile parsers.SCENE_MIN_KLIP ayni olmali");
    }
    // Capa/LLM plan yolunun ust siniri: helper (sesSn / gorselSayisi) * KAT kullaniyor.
    const katSatiri = kaynak.match(/const MAX_KLIP = \(sesSn \/ gorselSayisi\) \* ([0-9.]+);/);
    dogru(!!katSatiri, "helper'da scene plan MAX_KLIP kati bulunamadi");
    esit(Number(katSatiri[1]), SCENE_MAX_KAT, "helper MAX kati ile parsers.SCENE_MAX_KAT ayni olmali");
  });

  await test("sozlesme.js preset listesi helper ile senkron — yeni preset her iki yere de eklenmeli", () => {
    // Helper'daki ALTYAZI_PRESETLERI Set'ini kaynaktan çıkar
    const helperPresetSatiri = kaynak.match(/^const ALTYAZI_PRESETLERI\s+= new Set\(\[([^\]]*)\]\);$/m);
    dogru(!!helperPresetSatiri, "helper'da ALTYAZI_PRESETLERI sabiti bulunamadı");
    const helperPresetler = (helperPresetSatiri[1].match(/"([^"]+)"/g) || []).map((s) => s.replace(/"/g, ""));
    const sozlesmePresetler = ALTYAZI_PRESETLERI;
    esit(JSON.stringify([...sozlesmePresetler].sort()), JSON.stringify([...helperPresetler].sort()),
      "sozlesme.js ve helper preset listeleri farklı — yeni preset her iki yere eklenmeli");

    const helperAnimSatiri = kaynak.match(/^const ALTYAZI_ANIMASYONLARI\s+= new Set\(\[([^\]]*)\]\);$/m);
    dogru(!!helperAnimSatiri, "helper'da ALTYAZI_ANIMASYONLARI sabiti bulunamadı");
    const helperAnimler = (helperAnimSatiri[1].match(/"([^"]+)"/g) || []).map((s) => s.replace(/"/g, ""));
    const sozlesmeAnimler = ALTYAZI_ANIMASYONLARI;
    esit(JSON.stringify([...sozlesmeAnimler].sort()), JSON.stringify([...helperAnimler].sort()),
      "sozlesme.js ve helper animasyon listeleri farklı");
  });

  await test("ALTYAZI_STILLERI anahtarları sozlesme.js preset listesiyle birebir eşleşmeli", () => {
    const stilAnahtarlari = Object.keys(A.ALTYAZI_STILLERI).sort();
    const presetler = [...ALTYAZI_PRESETLERI].sort();
    esit(JSON.stringify(stilAnahtarlari), JSON.stringify(presetler),
      "preset listesi ile explicit ASS stil tablosu farklı — yeni preset her iki yere de eklenmeli");
  });

  grup("helper — altyazi_stili mode validasyonu");

  await test("geçersiz mode phrase'e düşer", () => {
    esit(S.ayarlariSinirla({ altyaziStili: { mode: "karaoke" } }).altyaziStili.mode, "phrase");
    esit(S.ayarlariSinirla({ altyaziStili: { mode: "active_word" } }).altyaziStili.mode, "active_word");
    esit(S.ayarlariSinirla({ altyaziStili: {} }).altyaziStili.mode, "phrase", "mode eksikse phrase varsayılanı");
  });

  await test("ALTYAZI_MODLARI sozlesme.js ile helper senkron", () => {
    const helperSatiri = kaynak.match(/^const ALTYAZI_MODLARI\s+= new Set\(\[([^\]]*)\]\);$/m);
    dogru(!!helperSatiri, "helper'da ALTYAZI_MODLARI sabiti bulunamadı");
    const helperModlar = (helperSatiri[1].match(/"([^"]+)"/g) || []).map((s) => s.replace(/"/g, ""));
    esit(JSON.stringify([...ALTYAZI_MODLARI].sort()), JSON.stringify(helperModlar.sort()),
      "sozlesme.js ve helper mod listeleri farklı");
  });

  grup("helper — kelime_zamanlari sözleşmesi");

  // kelimeDogrula ve karakterdenKelime ses.js sayfa bağlamında çalışıyor;
  // burada sözleşmenin kendisini (yapısal kuralları) doğrulayan testler yazıyoruz.
  await test("geçerli kelime listesi yapısı", () => {
    const liste = [
      { text: "CIA", start: 5.00, end: 5.31 },
      { text: "bu",  start: 5.32, end: 5.47 },
    ];
    // Yapısal kurallar: text string, start>=0, end>start, monoton
    for (const kz of liste) {
      dogru(typeof kz.text === "string" && kz.text.trim().length > 0, "text string ve dolu olmalı");
      dogru(Number.isFinite(kz.start) && kz.start >= 0, "start geçerli ve pozitif olmalı");
      dogru(Number.isFinite(kz.end) && kz.end > kz.start, "end start'tan büyük olmalı");
    }
    dogru(liste[1].start >= liste[0].start, "zamanlar monoton olmalı");
  });

  await test("sözleşme ihlalleri: end<=start, negatif, NaN", () => {
    const ihlaller = [
      { text: "test", start: 5.0, end: 5.0 },  // end === start
      { text: "test", start: -1,  end: 0.5  },  // negatif start
      { text: "test", start: NaN, end: 1.0  },  // NaN start
      { text: "",     start: 0,   end: 0.5  },  // boş text
    ];
    for (const kz of ihlaller) {
      const gecersiz =
        kz.end <= kz.start ||
        kz.start < 0 ||
        !Number.isFinite(kz.start) ||
        !Number.isFinite(kz.end) ||
        !kz.text.trim();
      dogru(gecersiz, "ihlal tespit edilmeli: " + JSON.stringify(kz));
    }
  });

  grup("helper — active_word ASS compiler");

  await test("mode=phrase → kelimeZamanlari verilse bile phrase davranışı", () => {
    const kz = [{ text: "CIA", start: 5.00, end: 5.31 }];
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "none", mode: "phrase" }, 1920, 1080, kz);
    const diyaloglar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    esit(diyaloglar.length, 2, "phrase modda cue başına 1 Dialogue (2 cue = 2 satır)");
    dogru(!ass.includes("0000FFFF"), "phrase modda vurgu rengi olmamalı");
  });

  await test("mode=active_word + kelimeZamanlari boş → phrase fallback", () => {
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "none", mode: "active_word" }, 1920, 1080, []);
    const diyaloglar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    esit(diyaloglar.length, 2, "boş kelimeZamanlari → phrase fallback, 2 Dialogue");
    dogru(!ass.includes("0000FFFF"), "boş kelimeZamanlari → vurgu yok");
  });

  await test("active_word: her kelime için vurgulu Dialogue satırı üretilir", () => {
    const kz = [
      { text: "CIA",       start: 5.00, end: 5.31 },
      { text: "bu",        start: 5.32, end: 5.47 },
      { text: "operasyonu",start: 5.48, end: 5.80 },
      { text: "gizledi",   start: 5.81, end: 6.20 },
    ];
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "none", mode: "active_word" }, 1920, 1080, kz);
    const diyaloglar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    dogru(diyaloglar.length > 2, "active_word modda birden fazla Dialogue satırı olmalı");
    const vurgulu = diyaloglar.filter((d) => d.includes("0000FFFF"));
    dogru(vurgulu.length >= 4, "her kelime için en az 1 vurgulu satır olmalı");
    dogru(vurgulu.some((d) => d.includes("CIA")),        "CIA vurgulu satırda görünmeli");
    dogru(vurgulu.some((d) => d.includes("operasyonu")), "operasyonu vurgulu satırda görünmeli");
  });

  await test("active_word: kelimeler arası boşlukta düz cue satırı çıkar", () => {
    // 5.31–5.32 arasında gap var → tam metin, vurgusuz bir Dialogue satırı beklenir
    const kz = [
      { text: "CIA", start: 5.00, end: 5.31 },
      { text: "bu",  start: 5.32, end: 5.47 },
    ];
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "none", mode: "active_word" }, 1920, 1080, kz);
    const diyaloglar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    // CIA vurgulu, gap satırı (düz), bu vurgulu, son kısım (düz) = en az 4
    dogru(diyaloglar.length >= 4, "gap döneminde ek düz satır oluşmalı");
  });

  await test("active_word: vurgu ses zamanından ÖNCE başlar (gecikme telafisi)", () => {
    // 30 fps'te bir olay ancak PTS'i başlangıcı GEÇEN karede görünür: sıfır öncelemede vurgu
    // sistematik olarak 0-33 ms geriden gelir, üstüne algısal gecikme biner. Öndeki pencere
    // bunu telafi eder; kelimeler arası süreklilik (birinin bitişi diğerinin başlangıcı) korunur.
    const kz = [
      { text: "CIA",        start: 5.50, end: 5.80 },
      { text: "bu",         start: 5.80, end: 6.00 },
    ];
    const cueler = [{ start: 5.00, end: 6.50, metin: "CIA bu operasyonu gizledi." }];
    const sifir = A.activeWordDiyaloglar(cueler, kz, "", 0);
    const onceli = A.activeWordDiyaloglar(cueler, kz, "", 0.08);
    const ilkVurgu = (liste) => liste.find((d) => d.includes("0000FFFF")).split(",")[1];
    esit(ilkVurgu(sifir), "0:00:05.50", "öncelemesiz vurgu tam kelime zamanında başlar");
    esit(ilkVurgu(onceli), "0:00:05.42", "önceleme kadar erken başlamalı");
    // Süreklilik: ikinci vurgu birincinin bittiği anda başlar (arada boşluk/çakışma yok).
    const vurgular = onceli.filter((d) => d.includes("0000FFFF"));
    const bitis = vurgular[0].split(",")[2];
    esit(vurgular[1].split(",")[1], bitis, "kelimeler arası süreklilik korunmalı");
  });

  await test("active_word: önceleme cue başlangıcının GERİSİNE taşmaz", () => {
    // İlk kelime cue'nun hemen başındaysa vurgu, metin ekrana gelmeden başlayamaz.
    const kz = [{ text: "CIA", start: 5.02, end: 5.40 }];
    const cueler = [{ start: 5.00, end: 6.00, metin: "CIA bu operasyonu gizledi." }];
    const d = A.activeWordDiyaloglar(cueler, kz, "", 0.30);
    const vurgu = d.find((x) => x.includes("0000FFFF"));
    esit(vurgu.split(",")[1], "0:00:05.00", "cue başlangıcına kırpılmalı");
  });

  await test("kelimeOnceleme ayarı: varsayılan 0,08 sn ve aralığa çekilir", () => {
    esit(S.ayarlariSinirla({}).kelimeOnceleme, 0.08, "varsayılan telafi açık olmalı");
    esit(S.ayarlariSinirla({ kelimeOnceleme: 0 }).kelimeOnceleme, 0, "sıfırlanabilmeli (eski davranış)");
    esit(S.ayarlariSinirla({ kelimeOnceleme: 9 }).kelimeOnceleme, 0.5, "üst sınır");
    esit(S.ayarlariSinirla({ kelimeOnceleme: -3 }).kelimeOnceleme, 0, "negatif değer vurguyu geciktirmemeli");
    esit(S.ayarlariSinirla({ kelimeOnceleme: "abc" }).kelimeOnceleme, 0.08, "geçersiz değer varsayılana düşer");
  });

  await test("kelimeOnceleme parmak izine girer — değişince MP4 yeniden üretilir", () => {
    const a = S.parmakIzi(3, "s", S.ayarlariSinirla({ kelimeOnceleme: 0.08 }));
    const b = S.parmakIzi(3, "s", S.ayarlariSinirla({ kelimeOnceleme: 0.15 }));
    dogru(a !== b, "telafi değişimi önbelleği geçersiz kılmalı");
  });

  await test("kelimeVurgula: eşleşen kelime sarı+kalın tag'larıyla sarılır", () => {
    const sonuc = A.kelimeVurgula("CIA bu operasyonu gizledi.", "bu", 0);
    dogru(sonuc.includes("{\\1c&H0000FFFF&\\b1}bu{\\r}"), "aktif kelime vurgu etiketleriyle sarılmalı");
    dogru(!sonuc.includes("{\\1c&H0000FFFF&\\b1}CIA"),        "CIA sarılmamalı");
    dogru(!sonuc.includes("{\\1c&H0000FFFF&\\b1}operasyonu"), "operasyonu sarılmamalı");
  });

  await test("kelimeVurgula: kelime bulunamazsa tüm metin düz çıkar", () => {
    const sonuc = A.kelimeVurgula("CIA bu operasyonu gizledi.", "yokkelime", 0);
    dogru(!sonuc.includes("0000FFFF"), "bilinmeyen kelime vurgu tag'i içermemeli");
    dogru(sonuc.includes("CIA"), "metin korunmalı");
  });

  await test("kelimeVurgula: noktalama işareti eşleşmeyi engellemez", () => {
    // "gizledi." ← nokta var, activeText "gizledi" (noktasız)
    const sonuc = A.kelimeVurgula("CIA bu operasyonu gizledi.", "gizledi", 0);
    dogru(sonuc.includes("{\\1c&H0000FFFF&\\b1}gizledi.{\\r}"), "sondaki nokta eşleşmeyi engellememeli");
  });

  await test("kelimeVurgula: tekrar eden kelimede olusum=1 → ikinci token vurgulanır", () => {
    const metin = "bu iş bu kadar kolay değil";
    // olusum=0 → ilk 'bu' vurgulanır
    const ilk = A.kelimeVurgula(metin, "bu", 0);
    dogru(ilk.startsWith("{\\1c&H0000FFFF&\\b1}bu{\\r}"), "olusum=0: ilk 'bu' vurgulanmalı");
    dogru(!ilk.includes("iş {\\1c"), "ilk oluşumda ikinci 'bu' sarılmamalı");
    // olusum=1 → ikinci 'bu' vurgulanır
    const ikinci = A.kelimeVurgula(metin, "bu", 1);
    dogru(!ikinci.startsWith("{\\1c"), "olusum=1: ilk 'bu' sarılmamalı");
    dogru(ikinci.includes("iş {\\1c&H0000FFFF&\\b1}bu{\\r} kadar"), "olusum=1: ikinci 'bu' vurgulanmalı");
  });

  await test("active_word + fade: her Dialogue satırında \\fad tag'i olmamalı (flicker önlemi)", () => {
    const kz = [
      { text: "CIA", start: 5.00, end: 5.31 },
      { text: "bu",  start: 5.32, end: 5.47 },
    ];
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "fade", mode: "active_word" }, 1920, 1080, kz);
    const diyaloglar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    dogru(diyaloglar.length > 0, "Dialogue satırı üretilmeli");
    for (const d of diyaloglar) dogru(!d.includes("{\\fad"), "active_word+fade: fad tag olmamalı: " + d);
  });

  await test("phrase + fade: fad tag korunur (active_word fix phrase'i etkilememeli)", () => {
    const ass = A.srtToAss(ornekSrt, { preset: "classic", animation: "fade", mode: "phrase" }, 1920, 1080);
    const diyaloglar = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    for (const d of diyaloglar) dogru(d.includes("{\\fad"), "phrase+fade: her satırda fad olmalı: " + d);
  });

  await test("kelimeZamanlari parmak izine girer — değişince cache geçersiz olur", () => {
    const kzA = [{ text: "CIA", start: 5.0, end: 5.31 }];
    const kzB = [{ text: "CIA", start: 5.0, end: 5.50 }];
    const izA = S.parmakIzi(3, ornekSrt, { altyaziStili: { mode: "active_word" }, kelimeZamanlari: kzA });
    const izB = S.parmakIzi(3, ornekSrt, { altyaziStili: { mode: "active_word" }, kelimeZamanlari: kzB });
    dogru(izA !== izB, "farklı kelimeZamanlari farklı parmak izi vermeli");
  });
}
