// lib/ayarlar.js testleri. Bu birleştirme, Ayarlar sekmesindeki "Kaydet"in Prompt Merkezi'nde
// düzenlenmiş şablonları silmesini engelleyen tek savunma — geri dönüşü olmayan bir veri kaybıydı.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";
import { birlestir } from "../yt-extension/lib/ayarlar.js";
import * as promptlar from "../yt-extension/lib/promptlar.js";
// Varsayılan dili testte SABİT yazmak, kanal değiştiğinde testi kırar ve "tek kaynak"
// ilkesinin kendisini deler. Test, format.js neyse onu doğrular.
import { VARSAYILAN as FORMAT_VARSAYILAN } from "../yt-extension/lib/format.js";

export default async function calistir() {
  grup("promptlar — kanal düzeyi yer tutucular");

  // TAŞINABİLİRLİK: başka bir kanala/dile geçerken 13 ayrı prompt'u elle düzenlemek
  // hataya açıktı. Dil kanalın kimliği; merkezden dolduruluyor.
  await test("dil ayarı promptlara MERKEZDEN geçer", async () => {
    chromeKur({ ayarlar: { format: { dil: "İspanyolca" } } });
    const p = await promptlar.al("aciklama");
    dogru(!p.includes("Almanca"), "sabit dil kalmamalı");
    dogru(p.includes("İspanyolca"), "ayardaki dil geçmeli");
  });

  await test("dil ayarı yoksa varsayılan format.js'ten gelir", async () => {
    chromeKur({ ayarlar: {} });
    const p = await promptlar.al("aciklama");
    dogru(p.includes(FORMAT_VARSAYILAN.dil), "varsayılan dil uygulanmalı");
    dogru(!p.includes("{dil}"), "yer tutucu doldurulmamış kalmamalı");
  });

  // PERSONA SIZINTISI: senaryo promptu anlatıcıya kendini tanıtmasını istemiyordu, ama
  // Claude proje bağlamındaki referans kanalların örnek isimlerinden birini ödünç alıp
  // "doctor Aries Smith" diye tanıttı kendini — gerçek, model alınan bir kanalın kendi
  // kimliğiydi bu, taklit riski taşıyordu. Persona merkezden zorunlu kılınıyor.
  //
  // Persona artık AÇILIP KAPANABİLİR (personaAktif). Bazı nişlerde adlandırılmış bir
  // anlatıcı güven değil mesafe yaratıyor. Kapalıyken prompta HİÇBİR isim girmemeli:
  // yarım bırakılan bir talimat ("kendini şu adla tanıt" cümlesi kalıp adın silinmesi)
  // sızıntının ta kendisini geri getirirdi.
  await test("persona AÇIKKEN ayardaki isim senaryo promptuna MERKEZDEN geçer", async () => {
    chromeKur({ ayarlar: { format: { personaAktif: true, persona: "Dr. Test Kişi" } } });
    const p = await promptlar.al("senaryo");
    dogru(p.includes("Dr. Test Kişi"), "ayardaki persona geçmeli");
    dogru(!p.includes("{personaBloku}"), "yer tutucu doldurulmamış kalmamalı");
  });

  await test("persona AÇIK ama isim yoksa prompta kimlik girmez", async () => {
    chromeKur({ ayarlar: { format: { personaAktif: true } } });
    const p = await promptlar.al("senaryo");
    dogru(!p.includes("ANLATICI KİMLİĞİ"), "boş persona talimat üretmemeli");
  });

  await test("persona KAPALIYKEN prompta hiçbir anlatıcı kimliği girmez", async () => {
    chromeKur({ ayarlar: { format: { personaAktif: false, persona: "Dr. Test Kişi" } } });
    const p = await promptlar.al("senaryo");
    dogru(!p.includes("Dr. Test Kişi"), "kapalıyken isim geçmemeli");
    dogru(!p.includes("ANLATICI KİMLİĞİ"), "kapalıyken talimat bloğu da geçmemeli");
    dogru(!p.includes("{personaBloku}"), "yer tutucu doldurulmamış kalmamalı");
  });

  // KANAL KİMLİĞİ AYARLARDAN: niş, görsel stil, sahne tipleri ve kapak formülü prompt
  // şablonlarının İÇİNDE sabit yazılıydı. Kanal değiştirmek, aynı promptta duran ölçülmüş
  // mekanikleri (çapa, sıralama, dağıtım) da elden geçirmek demekti ve o kazanımlar
  // sessizce kayboluyordu. Ayrım artık şu: şablon MEKANİĞİ tutar, ayarlar KİMLİĞİ.
  const KIMLIK = {
    kanalStil: "NIS_IMZASI",
    gorselStil: "GORSEL_IMZASI",
    sahneTipleriAktif: true,
    sahneTipleri: "SAHNE_IMZASI",
    kapakFormulu: "KAPAK_IMZASI"
  };

  await test("kanal kimliği alanları ilgili promptlara MERKEZDEN geçer", async () => {
    chromeKur({ ayarlar: { format: KIMLIK } });
    const gorsel = await promptlar.al("gorsel");
    dogru(gorsel.includes("NIS_IMZASI"), "niş görsel promptuna geçmeli");
    dogru(gorsel.includes("GORSEL_IMZASI"), "görsel stil görsel promptuna geçmeli");
    dogru(gorsel.includes("SAHNE_IMZASI"), "sahne tipleri görsel promptuna geçmeli");
    dogru((await promptlar.al("baslik")).includes("KAPAK_IMZASI"), "kapak formülü başlık promptuna geçmeli");
    dogru((await promptlar.al("senaryo")).includes("NIS_IMZASI"), "niş senaryo promptuna geçmeli");
  });

  // Boş alan = "bu kanalda böyle bir tarif yok". Yarım kalan bir başlık ("GÖRSEL STİL:"
  // altında hiçbir şey) modele boş bölüm doldurtuyordu; şablonun geri kalanı da artık
  // var olmayan bir bölüme atıf yapmamalı.
  await test("kanal kimliği alanları BOŞKEN prompt bozulmaz", async () => {
    chromeKur({ ayarlar: { format: { kanalStil: "", gorselStil: "", sahneTipleri: "", kapakFormulu: "" } } });
    for (const ad of ["gorsel", "baslik", "senaryo", "konu"]) {
      const p = await promptlar.al(ad);
      dogru(!/\{\w+Bloku\}/.test(p), ad + ": doldurulmamış yer tutucu kalmamalı");
      dogru(!/^(GÖRSEL STİL|SAHNE TİPLERİ|KANAL NİŞİ|KAPAK YAZISI)[^\n]*:\s*$/m.test(p),
        ad + ": içeriksiz başlık kalmamalı");
    }
    // Ölçülmüş mekanikler kanal kimliğinden bağımsız: boş ayarda da durmalı.
    const g = await promptlar.al("gorsel");
    dogru(g.includes("‖"), "çapa mekaniği kanal ayarından bağımsız durmalı");
    dogru(g.includes("SON ÇEYREK TABANI") || g.includes("LAST-QUARTER FLOOR"), "dağıtım kuralı kanal ayarından bağımsız durmalı");
  });

  await test("sahne harf sistemi kapalıyken prompta tip bloğu girmez", async () => {
    chromeKur({ ayarlar: { format: { sahneTipleriAktif: false, sahneTipleri: "A: HOOK_IMZASI" } } });
    const g = await promptlar.al("gorsel");
    dogru(!g.includes("HOOK_IMZASI"), "kapalıyken sahne tipleri prompta geçmemeli");
    dogru(!g.includes("(TİP) tek harf"), "kapalıyken tip harfi zorunluluğu olmamalı");
    dogru(g.includes("Sahne harfi yazma"), "kapalı durum modele açık anlatılmalı");
  });

  await test("sahne harf sistemi açıkken prompta tip bloğu girer", async () => {
    chromeKur({ ayarlar: { format: { sahneTipleriAktif: true, sahneTipleri: "A: HOOK_IMZASI" } } });
    const g = await promptlar.al("gorsel");
    dogru(g.includes("HOOK_IMZASI"), "açıkken sahne tipleri prompta geçmeli");
    dogru(g.includes("(TİP) tek harf"), "açıkken tip harfi kuralı olmalı");
  });

  await test("repo varsayilanlari kanal kimligi tasimaz", async () => {
    esit(FORMAT_VARSAYILAN.persona, "", "varsayilan persona bos olmali");
    esit(FORMAT_VARSAYILAN.kanalStil, "", "varsayilan kanal stili bos olmali");
    esit(FORMAT_VARSAYILAN.gorselStil, "", "varsayilan gorsel stili bos olmali");
    esit(FORMAT_VARSAYILAN.sahneTipleriAktif, false, "varsayilan sahne harf sistemi kapali olmali");
    esit(FORMAT_VARSAYILAN.sahneTipleri, "", "varsayilan sahne tipleri bos olmali");
    esit(FORMAT_VARSAYILAN.kapakFormulu, "", "varsayilan kapak formulu bos olmali");
    esit(FORMAT_VARSAYILAN.sorumlulukReddi, "", "varsayilan sorumluluk metni bos olmali");
  });

  await test("kanal varliklari repoya degil yerel klasore aittir", async () => {
    const gitignore = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".gitignore"), "utf8");
    for (const satir of ["Video metinleri/", "referans foto/", "referans flow/", "Banner.png", "Logo.png", "Logovideo.png", "yt-extension/referans/stil-referansi.png"]) {
      dogru(gitignore.includes(satir), satir + " .gitignore icinde olmali");
    }
  });

  // TAŞINABİLİRLİK SAPMASI: kanal kimliği koddan çıkarıldı (v0.51.x) ama popup.js ayar
  // boşken hâlâ eski kanalın adresine düşüyordu. Zararı SESSİZ: yeni kanalda eski kanalın
  // videoları taranır, konu önerileri yanlış geçmişe göre üretilir ve hiçbir yerde hata
  // görünmez. adapters/youtube.js boş ayarda açık hata veriyor; buradaki fallback tam o
  // korumayı deliyordu. Aynı kolaylık bir daha eklenmesin.
  await test("hiçbir ekran kanal URL'si için kodda gömülü varsayılana düşmez", async () => {
    const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
    for (const dosya of [["popup", "popup.js"], ["dashboard", "dashboard.js"]]) {
      const kaynak = fs.readFileSync(path.join(kok, ...dosya), "utf8");
      // Yorumlar hariç: gömülü kanal adresi yalnızca kod satırında zararlı.
      const kod = kaynak.split("\n").filter((s) => !/^\s*(\/\/|\*)/.test(s)).join("\n");
      dogru(!/youtube\.com\/@[A-Za-z0-9]/.test(kod),
        dosya.join("/") + " içinde gömülü kanal adresi var — ayar boşken eski kanala düşer");
    }
  });

  // Gömülü stil referansının adı ÜÇ yerde geçiyor: flow.js (dosyayı okuyan kod) ve iki
  // ekranın operatöre "boş bırakırsan şu kullanılır" diyen yardım metni. Eski kanalın
  // dosya adı (A1A.png) tam olarak böyle üç yere yayılmıştı; kanal değişince üçü birden
  // yalan söyledi. Ad tek yerde tanımlı, ekranlar onu anlatıyor mu — burada denetleniyor.
  await test("gömülü stil referansının adı kod ve ekranlarda tutarlı", async () => {
    const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
    const flow = fs.readFileSync(path.join(kok, "adapters", "flow.js"), "utf8");
    const m = flow.match(/const REFERANS_DOSYA_ADI = "([^"]+)"/);
    dogru(m, "flow.js REFERANS_DOSYA_ADI sabitini tanımlamalı");
    const ad = m[1];
    dogru(!/A1A/i.test(flow), "flow.js'te eski kanalın dosya adı kalmamalı");
    for (const ekran of [["dashboard", "index.html"], ["popup", "popup.html"]]) {
      const kaynak = fs.readFileSync(path.join(kok, ...ekran), "utf8");
      dogru(kaynak.includes(ad),
        ekran.join("/") + " operatöre gömülü referansı anlatıyor ama adı güncel değil (" + ad + " bekleniyordu)");
      dogru(!/A1A/i.test(kaynak), ekran.join("/") + " içinde eski kanalın dosya adı kalmış");
    }
  });

  await test("operatörün kendi şablonu da doldurulur", async () => {
    // Override'da {dil} kullanan operatör aynı davranışı görmeli; sabit dil yazarsa o kalır.
    chromeKur({ ayarlar: { format: { dil: "Fransızca" }, promptlar: { aciklama: "Yaz: {dil} olsun" } } });
    esit(await promptlar.al("aciklama"), "Yaz: Fransızca olsun");
    chromeKur({ ayarlar: { format: { dil: "Fransızca" }, promptlar: { aciklama: "Sabit: Almanca" } } });
    esit(await promptlar.al("aciklama"), "Sabit: Almanca", "operatör sabit yazdıysa ona dokunulmaz");
  });

  await test("editör HAM şablonu gösterir — yer tutucu görünür kalmalı", async () => {
    // hepsi() doldurmuyor: operatör {dil}'i görmeli ki isterse sabitlesin.
    chromeKur({ ayarlar: { format: { dil: "İspanyolca" } } });
    const h = await promptlar.hepsi();
    dogru(String(h.aciklama.varsayilan).includes("{dil}"), "varsayılan şablonda yer tutucu durmalı");
  });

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
