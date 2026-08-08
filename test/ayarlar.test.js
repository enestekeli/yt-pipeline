// lib/ayarlar.js testleri. Bu birleştirme, Ayarlar sekmesindeki "Kaydet"in Prompt Merkezi'nde
// düzenlenmiş şablonları silmesini engelleyen tek savunma — geri dönüşü olmayan bir veri kaybıydı.

import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";
import { birlestir } from "../yt-extension/lib/ayarlar.js";

export default async function calistir() {
  grup("ayarlar — birleştirme");

  await test("ekranın tanımadığı üst seviye anahtarlar korunur (prompt kaybı regresyonu)", () => {
    const eski = {
      promptlar: { senaryo: "operatörün özenle yazdığı şablon" },
      ffmpeg: { port: 8765 },
      montajYolu: "ffmpeg"
    };
    const sonuc = birlestir(eski, { montajYolu: "ffmpeg", altyaziBoyut: 24 });
    esit(sonuc.promptlar, { senaryo: "operatörün özenle yazdığı şablon" }, "promptlar silinmemeliydi");
    esit(sonuc.ffmpeg, { port: 8765 }, "ffmpeg ayarı silinmemeliydi");
    esit(sonuc.altyaziBoyut, 24, "yeni alan yazılmalı");
  });

  await test("iç içe nesnelerde dokunulmayan alanlar korunur", () => {
    // gemListesi'ni Gemini keşfi yazıyor; Ayarlar sekmesi onu bilmiyor ve göndermiyor.
    const eski = { gemini: { gemListesi: ["a", "b"], gemUrl: "eski-url" } };
    const sonuc = birlestir(eski, { gemini: { gemUrl: "yeni-url", modelHeader: "" } });
    esit(sonuc.gemini.gemListesi, ["a", "b"], "keşif sonucu korunmalı");
    esit(sonuc.gemini.gemUrl, "yeni-url", "gönderilen alan güncellenmeli");
    esit(sonuc.gemini.modelHeader, "", "boş string geçerli bir değerdir, atlanmamalı");
  });

  await test("diziler birleştirilmez, değiştirilir", () => {
    const sonuc = birlestir({ liste: [1, 2, 3] }, { liste: [9] });
    esit(sonuc.liste, [9], "yarı güncellenmiş dizi anlamsız olurdu");
  });

  await test("undefined 'dokunma' demektir", () => {
    const sonuc = birlestir({ a: 1, b: 2 }, { a: undefined, b: 5 });
    esit(sonuc.a, 1, "undefined mevcut değeri silmemeli");
    esit(sonuc.b, 5);
  });

  await test("null ve 0 gibi değerler yazılabilir", () => {
    const sonuc = birlestir({ a: 1, b: 1, c: 1 }, { a: null, b: 0, c: "" });
    esit(sonuc.a, null); esit(sonuc.b, 0); esit(sonuc.c, "");
  });

  await test("kaynak nesneler değiştirilmez (yan etkisiz)", () => {
    const eski = { gemini: { gemUrl: "x" } };
    const sonuc = birlestir(eski, { gemini: { gemUrl: "y" } });
    esit(eski.gemini.gemUrl, "x", "girdi mutasyona uğramamalı");
    esit(sonuc.gemini.gemUrl, "y");
    dogru(sonuc.gemini !== eski.gemini, "iç nesne kopyalanmalı");
  });

  await test("eski ayar yoksa yeni değerler aynen kurulur", () => {
    esit(birlestir(undefined, { a: 1 }), { a: 1 });
    esit(birlestir({}, {}), {});
  });

  grup("ayarlar — state.ayarPatch (kilitli yazma)");

  await test("eşzamanlı iki yama birbirini ezmez", async () => {
    // Ayarları beş ayrı yer yazıyor (ekranlar, prompt merkezi, Flow referans önbelleği,
    // YouTube başlık önbelleği). Hepsi kilitsiz oku-değiştir-yaz yaptığı sürece son yazan
    // diğerinin alanlarını siliyordu.
    chromeKur({ ayarlar: { promptlar: { senaryo: "özel şablon" } } });
    const state = await import("../yt-extension/lib/state.js?a1");
    await Promise.all([
      state.ayarPatch({ flow: { referansCache: { p1: "media-1" } } }),
      state.ayarPatch({ youtube: { basliklarV3: ["a", "b"] } }),
      state.ayarPatch({ genaipro: { voiceId: "v1" } })
    ]);
    const son = await state.ayarlar();
    esit(son.flow.referansCache, { p1: "media-1" }, "Flow önbelleği korunmalı");
    esit(son.youtube.basliklarV3, ["a", "b"], "YouTube önbelleği korunmalı");
    esit(son.genaipro.voiceId, "v1", "ekran ayarı korunmalı");
    esit(son.promptlar, { senaryo: "özel şablon" }, "dokunulmayan promptlar korunmalı");
  });

  await test("null yazmak prompt override'ını varsayılana döndürür", async () => {
    chromeKur({ ayarlar: { promptlar: { senaryo: "özel", baslik: "diğer" } } });
    const state = await import("../yt-extension/lib/state.js?a2");
    await state.ayarPatch({ promptlar: { senaryo: null } });
    const son = await state.ayarlar();
    esit(son.promptlar.senaryo, null, "override düşürülmeli");
    esit(son.promptlar.baslik, "diğer", "diğer şablonlar korunmalı");
  });
}
