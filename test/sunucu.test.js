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

  // animasyonAdi: ayarlariSinirla ona bağımlı. Bu koşum fonksiyon gövdelerini kaynaktan ADA
  // GÖRE çıkarıp izole kapsamda değerlendiriyor; bağımlılık listeye eklenmezse "not defined".
  const isimler = ["sayiSinirla", "altyaziPresetStili", "altyaziStilDegerleri", "animasyonAdi", "ayarlariSinirla"];
  const parcalar = isimler.map((isim) => govdeCikar(kaynak, isim));
  // ayarlariSinirla preset kümelerine bakıyor; kaynaktan al.
  const kumeler = [
    sabitObjeCikar(kaynak, "ALTYAZI_STILLERI"),
    ...(kaynak.match(/^const (?:NVENC|X264)_PRESETLERI = new Set\(\[[^\]]*\]\);$/gm) || []),
    ...(kaynak.match(/^const ALTYAZI_(?:PRESETLERI|ANIMASYONLARI|MODLARI)\s+= new Set\(\[[^\]]*\]\);$/gm) || [])
  ].join("\n");
  const S = new Function(`${kumeler}\n${parcalar.join("\n")}\nreturn { ${isimler.join(", ")} };`)();

  // Altyazı stil tablosu ve SRT ayrıştırıcı — ayrı kapsamda kurulur (CapCut segmentleri srtParse ister).
  const assIsimler = ["srtParse", "altyaziPresetStili"];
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

  await test("altyaziStili — kapatma bayrağı taşınır", () => {
    // Kapalıyken SRT hâlâ gönderiliyor (sahne kesimleri ondan türüyor), dolayısıyla ayrım
    // YALNIZCA bu bayrakta.
    const kapali = S.ayarlariSinirla({ altyaziStili: { preset: "classic", kapali: true } });
    esit(kapali.altyaziStili.kapali, true, "bayrak korunmalı");
    dogru(S.ayarlariSinirla({ altyaziStili: { preset: "classic" } }).altyaziStili.kapali === undefined,
      "istenmeyince bayrak uydurulmamalı");
    dogru(S.ayarlariSinirla({ altyaziStili: { preset: "classic", kapali: "evet" } }).altyaziStili.kapali === undefined,
      "yalnızca gerçek true kabul edilmeli");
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

  await test("kanal profili rotaları server.js'te duruyor (2026-10-15: FFmpeg temizliği sessizce silmişti)", () => {
    for (const rota of ['url === "/kanal"', 'url.match(/^\\/kanal\\/([a-z0-9][a-z0-9._-]{0,64})$/)', '/is$/)', '/is-gorsel$/)', '/is-tasi$/)', '/duzenlemeler$/)', '/duzenleme-sonuc$/)', 'referans\\/([a-zA-Z0-9]']) {
      dogru(kaynak.includes(rota), "kanal rotası yok: " + rota);
    }
  });

  grup("helper — altyazı stili varsayılanları");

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

  grup("helper — altyazı stil tablosu");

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
    dogru(kaynak.includes("timingPlani(srt, gorselSayisi, sesSn, gecisHedef, scenePlan || null, bilgi, a.minKlip)"), "CapCut yolu ayardaki alt sınırı geçirmeli");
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

  grup("helper — kelime vurgusu ayarı");

  await test("kelimeOnceleme ayarı: varsayılan 0,08 sn ve aralığa çekilir", () => {
    esit(S.ayarlariSinirla({}).kelimeOnceleme, 0.08, "varsayılan telafi açık olmalı");
    esit(S.ayarlariSinirla({ kelimeOnceleme: 0 }).kelimeOnceleme, 0, "sıfırlanabilmeli (eski davranış)");
    esit(S.ayarlariSinirla({ kelimeOnceleme: 9 }).kelimeOnceleme, 0.5, "üst sınır");
    esit(S.ayarlariSinirla({ kelimeOnceleme: -3 }).kelimeOnceleme, 0, "negatif değer vurguyu geciktirmemeli");
    esit(S.ayarlariSinirla({ kelimeOnceleme: "abc" }).kelimeOnceleme, 0.08, "geçersiz değer varsayılana düşer");
  });

}
