// GenAIPro durum sorgusunun hata sınıflandırması.
//
// Burada ayırt edilen şey kritik: GEÇİCİ hata (sunucu 500, iş hâlâ üretiliyor) sorgulanmaya
// devam edilmeli; KALICI hata (task yok / failed) ise otomatik tekrarla asla düzelmez. İkisi
// karışınca iş, aynı ölü task'ı saatlerce sorgulayan kurtarılamaz bir döngüye giriyordu:
// ↻ yeniden dene de task izini temizlemediği için operatörün elinde çıkış yolu kalmıyordu.

import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";
import { sayfadaSesBekle, sayfadaSadecAltyazi, subtitleProbeOzeti, kelimeSubtitleTestYeniTask, sayfadaSesBaslat } from "../yt-extension/adapters/ses.js";

// GenAIPro uçlarını taklit eden minik fetch stub'ı.
function fetchKur(yanitlar) {
  globalThis.fetch = async (url) => {
    for (const [desen, yanit] of yanitlar) {
      if (String(url).includes(desen)) return yanit;
    }
    throw new Error("beklenmeyen istek: " + url);
  };
}

const yanit = (status, govde, metin) => ({
  ok: status >= 200 && status < 300,
  status,
  async json() { return govde; },
  async text() { return metin ?? ""; }
});

export default async function calistir() {
  grup("ses — task durumu sınıflandırması");

  await test("404 kalıcı işaretlenir (task yok → yeni seslendirme gerekli)", async () => {
    fetchKur([["/task/", yanit(404, {})]]);
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.ok, false, "başarısız sayılmalı");
    dogru(/SES_TASK_GECERSIZ/.test(r.hata), "kalıcı işareti taşımalı: " + r.hata);
  });

  await test("status=failed kalıcı işaretlenir", async () => {
    fetchKur([["/task/", yanit(200, { status: "failed" })]]);
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.ok, false);
    dogru(/SES_TASK_GECERSIZ/.test(r.hata), "kalıcı işareti taşımalı: " + r.hata);
  });

  await test("500 GEÇİCİ sayılır — sorgulamaya devam edilir", async () => {
    // Sunucu hatası task'ı geçersiz kılmaz; burada kalıcı demek, üretilmiş sesi çöpe atmaktı.
    fetchKur([["/task/", yanit(500, {})]]);
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.ok, true, "geçici hata akışı durdurmamalı");
    esit(r.hazir, false);
  });

  await test("henüz tamamlanmamış task bekleme döndürür", async () => {
    fetchKur([["/task/", yanit(200, { status: "processing" })]]);
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.ok, true);
    esit(r.hazir, false);
  });

  await test("tamamlanan task ses ve altyazı metnini döndürür", async () => {
    fetchKur([
      ["/task/subtitle/", yanit(200, {})],
      ["altyazi.vtt", yanit(200, {}, "WEBVTT\n\n00:00.000 --> 00:02.000\nmerhaba")],
      ["/task/", yanit(200, { status: "completed", result: "https://cdn/ses.mp3", subtitle: "https://cdn/altyazi.vtt" })]
    ]);
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.ok, true);
    esit(r.hazir, true);
    esit(r.url, "https://cdn/ses.mp3");
    dogru(/merhaba/.test(r.vttMetin || ""), "VTT içeriği sayfa bağlamında çekilmeli");
  });

  await test("altyazı yoksa üretimi parametreli tetiklenir, ikinci kez tetiklenmez", async () => {
    let tetik = 0;
    let govde = null;
    globalThis.fetch = async (url, secenek = {}) => {
      if (String(url).includes("/task/subtitle/")) {
        tetik++;
        govde = JSON.parse(secenek.body || "{}");
        return yanit(200, {});
      }
      return yanit(200, { status: "completed", result: "https://cdn/ses.mp3" });
    };
    const ilk = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(ilk.altyaziIstendi, true, "ilk sorgu altyazıyı tetiklemeli");
    esit(tetik, 1);
    esit(govde.max_seconds_per_cue, 7, "GenAIPro subtitle POST'u boş body almamalı (spec varsayılanı)");
    esit(govde.max_lines_per_cue, 2);
    await sayfadaSesBekle("task_abcdef123456", "key", true);
    esit(tetik, 1, "istendi bayrağı geldiyse tekrar tetiklenmemeli");
    // Tek seferlik bayrak ölümcüldü: POST sessizce başarısız olunca altyazı bir daha HİÇ
    // tetiklenmiyor, iş 12 tur boşuna sorgulayıp duruyordu. 4 turda bir yeniden denenir.
    await sayfadaSesBekle("task_abcdef123456", "key", true, 4);
    esit(tetik, 2, "4. turda export yeniden tetiklenmeli");
  });

  await test("seslendirme 403: WAF (HTML) sekme yoluna düşürür, API 403 gövdesiyle görünür, 401 oturum", async () => {
    // 2026-10-21: kredi GET aynı anahtarla geçerken POST 403 alıyordu ve her 403 "anahtar geçersiz"
    // yazılıyordu; görev oluşmadığı hâlde teşhis yanlıştı, gövde kaydedilmiyordu.
    globalThis.fetch = async () => ({ ok: false, status: 403, headers: { get: () => "text/html" }, async text() { return "<!DOCTYPE html><title>Just a moment...</title>"; }, async json() { return {}; } });
    const waf = await sayfadaSesBaslat("m", "key", "v", "eleven_v4", {}, "https://genaipro.io");
    dogru(!waf.ok && waf.waf && /HTML\/WAF/.test(waf.hata) && !/SES_BELIRSIZ/.test(waf.hata), JSON.stringify(waf));
    // 2026-10-20'den beri gerçek cevap: boş gövdeli 403. Görev oluşmadı → belirsiz DEĞİL.
    globalThis.fetch = async () => ({ ok: false, status: 403, headers: { get: () => "" }, async text() { return ""; }, async json() { return {}; } });
    const bos = await sayfadaSesBaslat("m", "key", "v", "eleven_v4", {});
    dogru(!bos.ok && bos.waf && /boş gövde/.test(bos.hata) && !/SES_BELIRSIZ|^oturum:/.test(bos.hata), JSON.stringify(bos));
    globalThis.fetch = async () => ({ ok: false, status: 403, headers: { get: () => "application/json" }, async text() { return JSON.stringify({ detail: "model not allowed" }); }, async json() { return {}; } });
    const izin = await sayfadaSesBaslat("m", "key", "v", "eleven_v4", {});
    dogru(!izin.ok && !izin.waf && /model not allowed/.test(izin.hata) && !/oturum/.test(izin.hata), JSON.stringify(izin));
    globalThis.fetch = async () => ({ ok: false, status: 401, headers: { get: () => "application/json" }, async text() { return "{}"; }, async json() { return {}; } });
    const anahtar = await sayfadaSesBaslat("m", "key", "v", "eleven_v4", {});
    dogru(!anahtar.ok && /^oturum:/.test(anahtar.hata), JSON.stringify(anahtar));
  });

  await test("active_word seçilirse mikro-SRT parametreleri kullanılır", async () => {
    let govde = null;
    globalThis.fetch = async (url, secenek = {}) => {
      if (String(url).includes("/task/subtitle/")) {
        govde = JSON.parse(secenek.body || "{}");
        return yanit(200, {});
      }
      return yanit(200, { status: "completed", result: "https://cdn/ses.mp3" });
    };
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false, false, "active_word");
    esit(r.altyaziIstendi, true);
    esit(govde.max_characters_per_line, 10);
    esit(govde.max_lines_per_cue, 1);
    esit(govde.max_seconds_per_cue, 1);
  });

  await test("export POST'u reddedilirse istendi işaretlenmez", async () => {
    globalThis.fetch = async (url) => {
      if (String(url).includes("/task/subtitle/")) return yanit(422, {}, "gecersiz parametre");
      return yanit(200, { status: "completed", result: "https://cdn/ses.mp3" });
    };
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.altyaziIstendi, false, "başarısız POST 'istendi' sayılmamalı — sonraki tur tekrar dener");
    dogru(/422/.test(r.tani || ""), "tanı reddedilme sebebini göstermeli");
  });

  await test("export sonucu POST cevabında gelirse kullanılır", async () => {
    // GenAIPro export'u sonucu doğrudan cevapta döndürebiliyor; gövdeyi atmak
    // hazır altyazıyı görmezden gelip tur saymaya devam etmek demekti.
    globalThis.fetch = async (url) => {
      if (String(url).includes("/task/subtitle/")) return yanit(200, {}, "WEBVTT\n\n00:00.000 --> 00:02.000\nselam");
      return yanit(200, { status: "completed", result: "https://cdn/ses.mp3" });
    };
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    dogru(/selam/.test(r.vttMetin || ""), "POST cevabındaki ham VTT kullanılmalı");
  });

  await test("POST cevabındaki URL indirilir", async () => {
    globalThis.fetch = async (url) => {
      if (String(url).includes("/task/subtitle/")) return yanit(200, {}, JSON.stringify({ subtitle: "https://cdn/a.vtt" }));
      if (String(url).includes("a.vtt")) return yanit(200, {}, "WEBVTT\n\n00:00.000 --> 00:01.000\nurl");
      return yanit(200, { status: "completed", result: "https://cdn/ses.mp3" });
    };
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    dogru(/url/.test(r.vttMetin || ""), "POST cevabındaki URL'nin içeriği çekilmeli");
  });

  await test("alternatif altyazı URL alanları yakalanır", async () => {
    fetchKur([
      ["altyazi.vtt", yanit(200, {}, "WEBVTT\n\n00:00.000 --> 00:02.000\nmerhaba")],
      ["/task/", yanit(200, { status: "completed", result: "https://cdn/ses.mp3", subtitle_url: "https://cdn/altyazi.vtt" })]
    ]);
    const r = await sayfadaSesBekle("task_abcdef123456", "key", false);
    esit(r.altyaziUrl, "https://cdn/altyazi.vtt");
    dogru(/merhaba/.test(r.vttMetin || ""), "alternatif URL alanındaki VTT çekilmeli");
  });

  await test("sadece altyazı kurtarma endpoint'i alternatif URL alanlarını okur", async () => {
    fetchKur([
      ["altyazi.vtt", yanit(200, {}, "WEBVTT\n\n00:00.000 --> 00:02.000\nkurtarıldı")],
      ["/task/", yanit(200, { status: "completed", result: "https://cdn/ses.mp3", result_meta: {}, result_url: "x", result_obj: {}, subtitles: { url: "https://cdn/altyazi.vtt" } })]
    ]);
    const r = await sayfadaSadecAltyazi("task_abcdef123456", "key");
    esit(r.altyaziUrl, "https://cdn/altyazi.vtt");
    dogru(/kurtarıldı/.test(r.vttMetin || ""), "kurtarma VTT içeriğini çekmeli");
  });

  grup("ses — alignment probe (kelime_zamanlari)");

  // ElevenLabs character-level alignment fixture.
  function charAlignFixture(overrides) {
    return Object.assign({
      characters:                    ["C","I","A"," ","b","u"],
      character_start_times_seconds: [5.00, 5.10, 5.20, 5.31, 5.32, 5.40],
      character_end_times_seconds:   [5.10, 5.20, 5.31, 5.32, 5.40, 5.47],
    }, overrides);
  }

  function taskTamamlandi(overrides) {
    return yanit(200, Object.assign({ status: "completed", result: "https://cdn/ses.mp3" }, overrides));
  }

  await test("normalized_alignment fixture → kelime_zamanlari üretir", async () => {
    fetchKur([["/task/", taskTamamlandi({ normalized_alignment: charAlignFixture() })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    dogru(Array.isArray(r.kelimeZamanlari), "kelimeZamanlari dizi olmalı");
    esit(r.kelimeZamanlari.length, 2, "CIA ve bu");
    esit(r.kelimeZamanlari[0].text, "CIA");
    esit(r.kelimeZamanlari[1].text, "bu");
    dogru(r.kelimeZamanlari[0].start >= 0, "start pozitif");
    dogru(r.kelimeZamanlari[0].end > r.kelimeZamanlari[0].start, "end > start");
    esit(r.alignmentTani && r.alignmentTani.secilen, "normalized_alignment", "doğru aday seçilmeli");
  });

  await test("root-level alignment alanı kabul edilir (result string URL iken)", async () => {
    // Gerçek GenAIPro: result=string URL; alignment root-level veya result objede değil.
    fetchKur([["/task/", taskTamamlandi({ alignment: charAlignFixture() })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    dogru(r.hazir, "ses hazır olmalı (result string URL)");
    esit(r.alignmentTani && r.alignmentTani.adaylar && r.alignmentTani.adaylar.alignment, true,
      "root-level alignment aday olarak görülmeli");
    dogru(Array.isArray(r.kelimeZamanlari), "alignment bulundu ise kelimeZamanlari dolu olmalı");
  });

  await test("result obje ama url alanı var → hazır, sesUrl objeden çekilir", async () => {
    // sesUrlBul: result.url → string URL çıkarır.
    const alignFixture = charAlignFixture();
    fetchKur([["/task/", yanit(200, {
      status: "completed",
      result: { url: "https://cdn/ses.mp3", alignment: alignFixture },
    })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.hazir, true, "result.url string ise hazır sayılmalı");
    esit(r.url, "https://cdn/ses.mp3");
    dogru(Array.isArray(r.kelimeZamanlari), "result.alignment da probe edilmeli");
  });

  await test("result obje ama URL yok → hazır değil (sahte URL üretmez)", async () => {
    fetchKur([["/task/", yanit(200, { status: "completed", result: { alignment: charAlignFixture() } })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.hazir, false, "result obje ve URL alanı yok → hâlâ bekleniyor");
  });

  await test("words[] fixture → doğrudan kelime listesi kabul edilir", async () => {
    const words = [
      { word: "CIA",        start: 5.00, end: 5.31 },
      { word: "operasyonu", start: 5.32, end: 6.13 },
    ];
    fetchKur([["/task/", taskTamamlandi({ words })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    dogru(Array.isArray(r.kelimeZamanlari), "words[] fixture çalışmalı");
    esit(r.kelimeZamanlari[0].text, "CIA");
    esit(r.kelimeZamanlari[1].text, "operasyonu");
    esit(r.alignmentTani && r.alignmentTani.secilen, "words");
  });

  await test("words[] — timestamp eksikse (undefined → NaN) validator reddeder", async () => {
    // start YOK → Number(undefined) = NaN → kelimeDogrula false → null
    const words = [{ word: "CIA", end: 0.4 }];
    fetchKur([["/task/", taskTamamlandi({ words })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.kelimeZamanlari, null, "eksik timestamp → null, || 0 ile sahte geçerli sayılmamalı");
  });

  await test("end <= start → validator reddeder → null", async () => {
    const words = [{ word: "CIA", start: 5.0, end: 5.0 }];
    fetchKur([["/task/", taskTamamlandi({ words })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.kelimeZamanlari, null, "end===start geçersiz");
  });

  await test("alignment yok → null + tani adaylar hepsi false", async () => {
    fetchKur([["/task/", taskTamamlandi()]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.kelimeZamanlari, null);
    dogru(r.alignmentTani !== null, "tani null olmamalı");
    dogru(!r.alignmentTani.adaylar.words,                "words aday değil");
    dogru(!r.alignmentTani.adaylar.normalized_alignment, "normalized_alignment aday değil");
    dogru(!r.alignmentTani.adaylar.alignment,            "alignment aday değil");
  });

  await test("characters ve starts farklı uzunlukta → null değil, bir sonraki aday denenir", async () => {
    // normalized_alignment bozuk → cascade → alignment sağlam → kelimeZamanlari üretilir.
    const bozuk  = charAlignFixture({ character_start_times_seconds: [5.0, 5.1] });
    const sagLam = charAlignFixture();
    fetchKur([["/task/", taskTamamlandi({ normalized_alignment: bozuk, alignment: sagLam })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    dogru(Array.isArray(r.kelimeZamanlari), "sağlam fallback aday sonuç üretmeli");
    esit(r.alignmentTani.secilen, "alignment", "fallback alignment seçilmeli");
  });

  await test("words[] başarısız olursa character fallback denenir", async () => {
    // words timestamp eksik → validator reddi → cascade → normalized_alignment kullanılır.
    const words = [{ word: "CIA" }]; // start/end yok → NaN → validator reddeder
    fetchKur([["/task/", taskTamamlandi({ words, normalized_alignment: charAlignFixture() })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    dogru(Array.isArray(r.kelimeZamanlari), "words reddi → character fallback sonuç üretmeli");
    esit(r.alignmentTani.secilen, "normalized_alignment", "fallback aday seçilmeli");
  });

  await test("ends dizisi eksikse aday geçilir (sahte timing üretilmez)", async () => {
    // ends YOK → starts fallback kaldırıldı → bu aday atlanır.
    const endsiz = { characters: ["C","I","A"], character_start_times_seconds: [5.0, 5.1, 5.2] };
    fetchKur([["/task/", taskTamamlandi({ normalized_alignment: endsiz })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.kelimeZamanlari, null, "ends eksik → aday geçilir → null");
  });

  await test("ends ve starts uzunluk mismatch → aday geçilir", async () => {
    const bozuk = charAlignFixture({ character_end_times_seconds: [5.10, 5.20] }); // 2, olması gereken 6
    fetchKur([["/task/", taskTamamlandi({ normalized_alignment: bozuk })]]);
    const r = await sayfadaSesBekle("t", "k", false);
    esit(r.kelimeZamanlari, null, "ends uzunluk mismatch → null");
  });

  grup("ses — GenAIPro subtitle timing probe");

  await test("raw JSON response topLevelKeys çıkarılıyor", () => {
    const r = subtitleProbeOzeti(JSON.stringify({ result: { subtitle: "x" }, meta: {} }), 200);
    esit(r.ok, true);
    esit(r.rawType, "json");
    esit(r.topLevelKeys, ["result", "meta"]);
  });

  await test("nested alignment bulunuyor", () => {
    const r = subtitleProbeOzeti(JSON.stringify({ result: { alignment: charAlignFixture() } }), 200);
    esit(r.deepTimingCandidates.alignment[0].path, "result.alignment");
    dogru(r.deepTimingCandidates.character_start_times_seconds.some((x) => x.path === "result.alignment.character_start_times_seconds"));
  });

  await test("nested normalized_alignment bulunuyor", () => {
    const r = subtitleProbeOzeti(JSON.stringify({ data: { result: { normalized_alignment: charAlignFixture() } } }), 200);
    esit(r.deepTimingCandidates.normalized_alignment[0].path, "data.result.normalized_alignment");
  });

  await test("nested words bulunuyor", () => {
    const r = subtitleProbeOzeti(JSON.stringify({ payload: { words: [{ word: "Merhaba", start: 0, end: 0.4 }] } }), 200);
    esit(r.deepTimingCandidates.words[0].path, "payload.words");
    dogru(r.deepTimingCandidates.start.some((x) => x.path === "payload.words[0].start"), "word.start path'i yakalanmalı");
    dogru(r.deepTimingCandidates.end.some((x) => x.path === "payload.words[0].end"), "word.end path'i yakalanmalı");
  });

  await test("plain text/VTT response güvenli işleniyor", () => {
    const r = subtitleProbeOzeti("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nMerhaba", 200);
    esit(r.ok, true);
    esit(r.rawType, "text");
    esit(r.topLevelKeys, null);
    dogru(/WEBVTT/.test(r.rawPreview));
  });

  await test("Task already has subtitle hata olarak dönüyor", () => {
    const r = subtitleProbeOzeti(JSON.stringify({ code: 400, error: "Task already has subtitle" }), 400);
    esit(r.ok, false);
    dogru(/Task already has subtitle/.test(r.hata));
  });

  await test("API key response'a sızmıyor", async () => {
    const apiKey = "secret-genaipro-key";
    const chromeApi = chromeKur({ ayarlar: { genaipro: { apiKey, voiceId: "voice_1" } } });
    chromeApi.tabs = { async query() { return [{ id: 7, url: "https://genaipro.io/labs" }]; } };
    chromeApi.scripting = {
      async executeScript() {
        return [{ result: { ok: false, hata: "hata içinde " + apiKey, rawPreview: "body " + apiKey } }];
      }
    };
    const r = await kelimeSubtitleTestYeniTask();
    const s = JSON.stringify(r);
    dogru(!s.includes(apiKey), "API key dönen objede görünmemeli: " + s);
    dogru(s.includes("[REDACTED_API_KEY]"), "sızıntı redakte edilmeli");
  });
}
