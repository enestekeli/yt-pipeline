// Sözleşme sapması (drift) testleri.
//
// Bu turda düzeltilen hataların HEPSİ aynı sınıftandı: aynı sözleşme birden çok yerde elle
// tekrarlanıyor, biri değişince diğeri sessizce kopuyordu. Kaynak taraması, o kopukluğu
// çalıştırmadan yakalar:
//   · ekranın gönderdiği her mesaj tipini background gerçekten karşılıyor mu?
//   · orkestratörün yazdığı her durum ekranın haritalarında var mı?
//   · onay girdisi alanları durum makinesindeki koşullarla aynı mı?

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru } from "./yardimci.js";
import {
  AKIS_DURUMLARI, BITMIS_DURUMLARI, TUM_DURUMLAR, ONAY_DURUMLARI, ONAY_GIRDISI,
  MESAJ_TIPLERI, JOB_PATCH_ALANLARI, BASLIK_SECIM_ADEDI, atilBekliyor,
  MEDYA_MODLARI, MEDYA_KAYNAK_TURLERI
} from "../yt-extension/lib/sozlesme.js";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
const oku = (...p) => fs.readFileSync(path.join(kok, ...p), "utf8");

const BACKGROUND = oku("background.js");
const RENDER = oku("steps", "render-step.js");
const REGISTRY = oku("steps", "registry.js");
const LEGACY_STATE = oku("steps", "legacy-state.js");
const EKRANLAR = {
  "dashboard/dashboard.js": oku("dashboard", "dashboard.js")
};

// Kaynaktan benzersiz eşleşmeleri topla.
const yakala = (kaynak, desen) => [...new Set([...kaynak.matchAll(desen)].map((m) => m[1]))];

export default async function calistir() {

  grup("test modu — atlanan adımlar");

  // Atlama listesi BİLDİRİMSEL: background.js "eğer test ise şuraya git" diye dallanmıyor,
  // AKIS_DURUMLARI sırasında ilerleyip atlanmayan ilk duruma geçiyor. Doğruluk bu yüzden
  // listenin kendisinde; yürüyüşün gerçekten hedeflenen adımlara indiğini burada denetliyoruz.
  await test("atlanan durumların hepsi gerçek akış durumu", async () => {
    const { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR } = await import("../yt-extension/lib/sozlesme.js");
    for (const d of TEST_ATLANAN_DURUMLAR) {
      dogru(AKIS_DURUMLARI.includes(d), `${d} AKIS_DURUMLARI içinde olmalı`);
    }
  });

  await test("test modunda senaryodan sonra GÖRSEL PROMPT'a inilir", async () => {
    const { AKIS_DURUMLARI, TEST_ATLANAN_DURUMLAR } = await import("../yt-extension/lib/sozlesme.js");
    const yuru = (hedef) => {
      let i = AKIS_DURUMLARI.indexOf(hedef);
      while (i < AKIS_DURUMLARI.length && TEST_ATLANAN_DURUMLAR.includes(AKIS_DURUMLARI[i])) i++;
      return AKIS_DURUMLARI[i];
    };
    // Senaryo bitince normalde GEMINI_KONTROL'e gidilir; testte kalite raporu, düzeltme turu
    // ve başlık paketi atlanıp doğrudan üretilecek işe geçilmeli.
    esit(yuru("GEMINI_KONTROL"), "GORSEL_PROMPT");
    // Seslendirme bitince normalde açıklama yazılır; testte doğrudan render onayına.
    esit(yuru("ACIKLAMA_YAZILIYOR"), "ONAY_BEKLIYOR_VIDEO");
  });

  await test("bolum basligi dedektoru: yigilmayi yakalar, tek ozel ad esigi gecmez", async () => {
    const { bolumBasliklariBul } = await import("../yt-extension/lib/parsers.js");
    // Dedektor MUKEMMEL DEGIL: ozel ad da aday uretebiliyor ("Amerikan Dis Hekimleri").
    // Bu yuzden uyari esigi 3 — tek tuk yanlis pozitif gurultu yapmasin, YIGILMA yakalansin.
    const ozelAd = "Bir arastirma var. Amerikan Dis Hekimleri Birligi bu konuda net konusuyor.";
    dogru(bolumBasliklariBul(ozelAd).length < 3, "tek ozel ad esigin altinda kalmali");

    // Bolum basligi yigilmasi: her biri cumle bitiminden sonra, pesinde yeni cumle.
    const basliklar = [
      "Ilk bolum bitti. Rontgende Gorulen Golge Nedir diye sormustuk.",
      "Cevap net. Dis Hekimleri Neden Sessiz kaliyor anlatalim.",
      "Devam edelim. Adim Adim Eylem Plani soyle isliyor.",
    ].join(" ");
    dogru(bolumBasliklariBul(basliklar).length >= 3, "yigilma esigi gecmeli");
    esit(bolumBasliklariBul("").length, 0, "bos metin sorun cikarmamali");
  });

  await test("senaryo promptu bolum basligini ACIKCA yasaklar", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    dogru(p.includes("NO SECTION TITLES") || p.includes("BÖLÜM BAŞLIĞI YAZMA"), "yasak kurali olmali");
    // Yasak, sebebi olan REHOOK kuralindan SONRA gelmeli: model once bolumlere ayirmayi
    // okuyup sonra "ama yazma" gormeli.
    const yasakIfade = p.includes("NO SECTION TITLES") ? "NO SECTION TITLES" : "BÖLÜM BAŞLIĞI YAZMA";
    dogru(p.indexOf("REHOOK") < p.indexOf(yasakIfade), "yasak REHOOK kuralindan sonra gelmeli");
  });

  // Senaryo varsayılanı kanal kimliği taşımaz; yine de sesli anlatım için işe yarayan
  // iskelet kurallarını korur. Kanalın nişi, persona ve register ayarlardan gelir.
  await test("senaryo promptu kanal bağımsız iskeleti taşır", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    // Retention beat'leri ZORUNLU olmaktan çıkarıldı: üretilen gerçek metinde kalıp,
    // doğruluğun önüne geçiyordu (uydurulmuş vaka + desteklenmemiş mekanizma). İskelet
    // duruyor ama önceliği artık açıkça kanıt taşıyor.
    dogru(p.includes("re-engagement beat"), "cagri ritmi kanal bagimsiz secilmeli");
    dogru(p.includes("never outrank accuracy"), "retention kalibi dogrulugun onune gecmemeli");
    dogru(p.includes("If you ask them to type something"), "yorum/CTA mekanigi secime bagli durmali");
    dogru(p.includes("Median sentence 12 words"), "cumle uzunlugu hedefi durmali");
    dogru(p.includes("first 60 words"), "kanca penceresi durmali");
    // Tanitim penceresi "metnin %2-9'u" idi. Kanalin kendi kitle tutma verisi (2026-09-13,
    // 23:38'lik video: 0:30'da %54 tipik, ~4:00'te ~%12, 5. dakikadan sonra duz) kaybin
    // hook'ta degil, hook ile ilk cevap arasindaki kurulumda oldugunu gosterdi. Pencere
    // ilk cevaba ve tek cumlelik tanitima cevrildi.
    dogru(p.includes("THE FIRST ANSWER — inside the first 250 words"), "ilk cevap penceresi durmali");
    dogru(p.includes("ONE sentence, placed AFTER the first answer"), "tanitim tek cumle ve ilk cevaptan sonra olmali");
    dogru(!p.includes("between 2% and 9%"), "eski yuzde penceresi geri gelmemeli");
    dogru(p.includes("FIRST USEFUL THING — inside the first 600 words"), "ilk somut adim penceresi durmali");
    dogru(p.includes("if nothing supported can be offered, skip it rather than inventing one"), "erken adim kanit sinirina bagli olmali");
    dogru(p.includes("never a round hour"), "tuhaf saat / yuvarlak saat ayrimi durmali");
  });

  // Yasak DARALTILDI: iskele başlığını yasaklamaya devam ediyor ama seçilen format
  // listeyse sesli madde numarasına ("Number one, ...") izin veriyor.
  await test("bolum basligi yasagi sesli madde numarasini kesmiyor", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    dogru(p.includes("It does NOT forbid spoken list markers"), "istisna acikca yazilmali");
    dogru(p.includes('"Number one", "Mistake number four"'), "izin verilen ornek durmali");
    dogru(p.includes("when the chosen format is a list"), "madde numarası liste formatına bağlı olmalı");
  });

  await test("aciklama ayristirici KAYNAKCA blogunu ayirir, basligi eler", async () => {
    const { aciklamaAyristir } = await import("../yt-extension/lib/parsers.js");
    const r = aciklamaAyristir([
      "###ACIKLAMA###", "Bu videoda tirnak degisiklikleri anlatiliyor.",
      "###KAYNAKCA###",
      "Scientific References:",
      "Oe M et al. Oral hyaluronan relieves wrinkles. Clin Cosmet Investig Dermatol. 2017;10:267-273.",
      "Proksch E et al. Oral collagen peptides improve skin. Skin Pharmacol Physiol. 2014;27(1):47-55.",
      "###BOLUMLER###", "00:00 Giris", "02:10 Birinci belirti", "###BITIS###",
    ].join("\n"));
    esit(r.aciklama, "Bu videoda tirnak degisiklikleri anlatiliyor.");
    // Yil icermeyen / cok kisa satirlar elenir: model araya baslik veya yorum karistirabiliyor.
    esit(r.kaynakca.split("\n").length, 2, "iki gercek kaynak kalmali");
    dogru(!r.kaynakca.includes("Scientific References"), "baslik satiri elenmeli");
    esit(r.bolumler.split("\n").length, 2, "bolumler bozulmamali");
    // KAYNAKCA yokken eski cikti da calismali (geriye uyumluluk).
    const eski = aciklamaAyristir("###ACIKLAMA###\nMetin.\n###BOLUMLER###\n00:00 Giris\n###BITIS###");
    esit(eski.kaynakca, "", "kaynakca yoksa bos string");
    esit(eski.aciklama, "Metin.");
  });

  await test("kaynakca ve sorumluluk reddi yayin paketine bagli", async () => {
    const fs = await import("node:fs");
    const { VARSAYILAN } = await import("../yt-extension/lib/format.js");
    dogru(typeof VARSAYILAN.sorumlulukReddi === "string", "sorumluluk reddi kanal ayari olmali");
    dogru(VARSAYILAN.sorumlulukReddi === "", "din kanalinda tıbbi varsayilan disclaimer olmamali");
    const pr = fs.readFileSync("yt-extension/lib/parsers.js", "utf8");
    dogru(pr.includes("KAYNAKCA"), "kaynakca blogu ayristirici tarafinda desteklenmeli");
    const desc = fs.readFileSync("yt-extension/steps/description-step.js", "utf8");
    dogru(desc.includes("job.kaynakca = r.kaynakca"), "kaynakca ise yazilmali");
    const dashboard = fs.readFileSync("yt-extension/dashboard/dashboard.js", "utf8");
    dogru(dashboard.includes("sorumlulukReddiOku"), "kopyalanan metne sorumluluk reddi eklenmeli");
    const sz = fs.readFileSync("yt-extension/lib/sozlesme.js", "utf8");
    dogru(sz.includes('"kaynakca"'), "kaynakca duzenlenebilir alan olmali");
  });

  await test("kare sayisi METINDEN turer, sabit ayardan degil", async () => {
    const { kareSayisiHesapla, kelimeSay, KARE_ALT, KARE_UST } = await import("../yt-extension/lib/format.js");
    const f = { kelimeBasinaKare: 45, gorselAdet: 60 };
    {
      // Kanal profili tavani yukseltebilir (format.kareUst); profilde alan yoksa davranis degismez.
      const { kareUstSiniri, KARE_UST_AZAMI } = await import("../yt-extension/lib/format.js");
      const g = { kelimeBasinaKare: 22, gorselAdet: 60 };
      esit(kareUstSiniri(g), KARE_UST, "alan yoksa eski tavan");
      esit(kareSayisiHesapla(4400, g), KARE_UST, "alan yoksa 180'de kesilir");
      esit(kareSayisiHesapla(4400, { ...g, kareUst: 220 }), 200, "profil tavani 220 ise 200 kare");
      esit(kareSayisiHesapla(999999, { ...g, kareUst: 9999 }), KARE_UST_AZAMI, "azami tavan asilmaz");
      esit(kareUstSiniri({ kareUst: 3 }), KARE_ALT, "tavan tabanin altina inmez");
      esit(kareUstSiniri({ kareUst: "abc" }), KARE_UST, "gecersiz deger eski tavana duser");
    }
    // Olculen vaka: kelimeMin 3400->4200 olunca video 28 dk'dan 37 dk'ya cikti ama gorselAdet
    // 60'ta kaldi; kare basina sure 28 sn'den 37 sn'ye firladi, en uzun kare 73 saniye oldu.
    esit(kareSayisiHesapla(4231, f), 94, "37 dakikalik metin daha cok kare almali");
    esit(kareSayisiHesapla(3133, f), 70, "28 dakikalik metin daha az");
    // Oran 0 = KAPALI demek; sabit ayara donmeli (0 gecerli bir deger, eksik deger degil).
    esit(kareSayisiHesapla(4231, { kelimeBasinaKare: 0, gorselAdet: 60 }), 60, "kapaliysa sabit ayar");
    esit(kareSayisiHesapla(0, f), 60, "metin yoksa sabit ayar");
    // Ust sinir promptun TEK cevapta uretebilecegi satir sayisi; alt sinir sahne cesitliligi.
    esit(kareSayisiHesapla(999999, f), KARE_UST, "tavan uygulanmali");
    esit(kareSayisiHesapla(10, f), KARE_ALT, "taban uygulanmali");
    esit(kelimeSay("  bir  iki   uc "), 3, "kelime sayimi bosluklara dayanikli");
  });

  await test("gorsel adimi hesaplanan kare sayisini adapterlere gecirir", async () => {
    const fs = await import("node:fs");
    const step = fs.readFileSync("yt-extension/steps/visual-step.js", "utf8");
    dogru(step.includes("format.kareSayisiHesapla(kelimeSayisi, fmtGorsel)"), "hesap cagrilmali");
    dogru(step.includes("gemini.gorselPromptYaz(job.senaryo, job.gemini_notu, kareAdedi, ctx)"), "gemini'ye kare adedi ve context gecmeli");
    dogru(step.includes("claude.gorselPromptYaz(bayatGorsel, job.gemini_notu, job.claudeOturum, kareAdedi"), "claude'a gecmeli");
    // Ayristirici esigi de ayni sayiya baglanmali; sabit ayara bakarsa yanlis esikte durur.
    const cl = fs.readFileSync("yt-extension/adapters/claude.js", "utf8");
    dogru(cl.includes("gorselPromptlariAyristir(r.metin, kare)"), "ayristirici esigi hesaplanan sayiyi kullanmali");
    dogru(!cl.includes("gorselPromptlariAyristir(r.metin, f.gorselAdet)"), "sabit ayara bakan cagri kalmamali");
  });

  // Kare sayisi rakip gorsel sikligina (~10 sn) yaklasinca tek sohbet cevabi kesilebiliyor ve
  // %80 esigi butun adimi dusuruyordu. Iki adapter da AYRISTIRMADAN ONCE devam turu atmali.
  await test("gorsel adapterleri kesilen listeye ayristirmadan once devam eder", async () => {
    const fs = await import("node:fs");
    for (const [ad, cagri] of [["claude", "gorselPromptlariAyristir(r.metin, kare)"], ["gemini", "gorselPromptlariAyristir(metin, kare)"]]) {
      const src = fs.readFileSync(`yt-extension/adapters/${ad}.js`, "utf8");
      const devam = src.indexOf("parsers.gorselDevamDurumu(");
      dogru(devam > 0, ad + " devam durumunu okumali");
      dogru(src.includes("parsers.gorselMetinBirlestir("), ad + " devam cevabini birlestirmeli");
      dogru(src.includes("parsers.GORSEL_DEVAM_TUR"), ad + " devam turu sinirli olmali");
      dogru(devam < src.indexOf(cagri), ad + " devam ayristirmadan once gelmeli");
    }
    const { KARE_UST } = await import("../yt-extension/lib/format.js");
    dogru(KARE_UST >= 170, "kare tavani rakip siklik olcumunu (~140-178 gorsel) kesmemeli");
  });

  await test("gorsel promptu tipografiyi kanal ayarindan alir", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    const { VARSAYILAN } = await import("../yt-extension/lib/format.js");
    dogru(!p.includes("kalın, düzgün hizalanmış BÜYÜK HARF blok"), "font tarifi kalmamali");
    dogru(!p.includes("Bold block chalk capitals"), "Bold block ifadesi kalmamali");
    dogru(p.includes("{gorselStilBloku}"), "tipografi/stil sabit promptta degil kanal ayarinda olmali");
    dogru(VARSAYILAN.gorselStil === "", "repo varsayilaninda kanal gorsel stili olmamali");
  });

  await test("gorsel promptu tek fikir ve metin tasmasi kuralini korur", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    dogru(p.includes("GÖRSEL CÜMLEYİ TEKRARLAMAZ") || p.includes("FORBIDDEN") || p.includes("drawing a generic topic image"), "gorsel tek metin cumlesini mansetlestirmemeli");
    dogru(p.includes("her karede bir İLİŞKİ ya da bir AN görünmeli") || p.includes("RELATIONSHIP OR A MOMENT"), "tek fikir/tek an kurali olmali");
    dogru(p.includes("Uzunluğu ve biçimi sahne tipi tanımından gelir") || p.includes("Length and format come from the on-screen text rules above, or from the scene type"), "yazi metni tanimla sinirlanmali (ekran metni kurali ya da sahne tipi)");
    dogru(!/tight crop on one diagram \/ two-column layout \//.test(p),
      "ciplak two-column kadraj secenegi kalmamali");
  });

  // Dashboard'da kullanilan her sinif dashboard.css'te TANIMLI olmali. Tanimsiz sinif
  // hata vermez, sessizce hicbir sey yapmaz: bir ekran parçası dashboard'a taşınırken
  // sınıfı unutulursa checkbox'lar .settings-grid input'tan
  // width:100%/min-height:34px miras alip devasa gorunuyordu.
  await test("dashboard'daki her sinif css'te tanimli", async () => {
    const fs = await import("node:fs");
    const html = fs.readFileSync("yt-extension/dashboard/index.html", "utf8");
    const css = fs.readFileSync("yt-extension/dashboard/dashboard.css", "utf8");
    const kullanilan = new Set();
    for (const m of html.matchAll(/class="([^"]+)"/g)) {
      for (const c of m[1].split(/\s+/)) if (c) kullanilan.add(c);
    }
    const tanimli = new Set([...css.matchAll(/\.([A-Za-z][\w-]*)/g)].map((m) => m[1]));
    const eksik = [...kullanilan].filter((c) => !tanimli.has(c));
    dogru(eksik.length === 0, `css'te tanimsiz sinif: ${eksik.join(", ")}`);
  });

  // Alti kanal alani (kanalStil, gorselStil, sahneTipleri...) storage'da ve promptta
  // vardi ama dashboard'da HIC arayuzu yoktu: yalnizca konsoldan doldurulabiliyorlardi.
  // persona bunun en pahali hali oldu — kutu doluydu, personaAktif false oldugu icin
  // prompta hic girmiyordu ve acacak arayuz yoktu.
  await test("her kanal kimligi alaninin dashboard arayuzu var", async () => {
    const fs = await import("node:fs");
    const html = fs.readFileSync("yt-extension/dashboard/index.html", "utf8");
    const js = fs.readFileSync("yt-extension/dashboard/dashboard.js", "utf8");
    const alanlar = ["persona", "personaAktif", "kanalStil", "senaryoRegister", "gorselStil",
      "sahneTipleri", "sahneTipleriAktif", "kapakFormulu", "sorumlulukReddi",
      "ekranMetni", "ekranMetniAktif", "dil"];
    for (const alan of alanlar) {
      const id = "prompt" + alan[0].toUpperCase() + alan.slice(1);
      dogru(html.includes(`id="${id}"`), `${alan} icin arayuz alani olmali (${id})`);
      dogru(js.includes(`$("${id}")`), `${alan} okunup yazilmali (${id})`);
    }
  });

  await test("ekran metni kapaliyken gorsel prompta hicbir sey eklenmez", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    const { VARSAYILAN } = await import("../yt-extension/lib/format.js");
    dogru(VARSAYILAN.ekranMetniAktif === false, "repo varsayilaninda ekran metni kapali olmali");
    dogru(VARSAYILAN.ekranMetni === "", "repo varsayilaninda kanal gorunumu olmamali");
    dogru(p.includes("{ekranMetniBloku}"), "blok yer tutucusu promptta olmali");
    dogru(p.includes("{ekranMetniAlani}"), "format satiri yer tutucuyu kullanmali");
    // Konum ve uzunluk 11 referans karesinden OLCULDU (referans foto/): metin sagda
    // dikey kolon, 8-20 kelime, anlatilan cumlenin kendisi. Tepede banner YOK.
    dogru(p.includes("usually the RIGHT"), "metin kolonu yanda olmali");
    dogru(p.includes("8-20 words"), "olculen uzunluk korunmali");
    dogru(!p.includes("ROTATE THE POSITION"), "kose rotasyonu kaldirildi — karelerde yok");
    // Altyazi preseti HEPSINDE alignment 2 (alt orta). Ekran metni oraya inerse
    // ikisi ust uste biner ve ikisi de okunmaz olur.
    dogru(p.includes("KEEP THE BOTTOM STRIP EMPTY"), "alt serit altyaziya birakilmali");
    // Uretimde model vurgu kelimesini hic yazmadi; kural promptta vardi ama format satirinda yoktu.
    dogru(p.includes('with the word "{EMPHASIS WORD}"'), "format satiri vurgu kelimesini istemeli");
    dogru(p.includes("NO curly braces"), "yer tutucu parantezleri cikti satirinda yasak olmali");
    // Kisitli renk 112 karenin stil capasina girmisti.
    dogru(p.includes("NEVER goes into the style anchor"), "kisitli renk stil capasina girmemeli");
  });

  // log.ekle hiç var olmadı: kanal profili yükleme yolu önbelleği yazıp SONRA bu çağrıda patlıyordu,
  // operatör "Yüklenemedi: log.ekle is not a function" görüyordu; arşiv/analytics hata yolları da
  // kendi catch'lerinde yeniden patlıyordu. Statik tarama: çağrılan her log fonksiyonu gerçekten var.
  await test("log modülünde olmayan fonksiyon çağrılmaz", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const log = await import("../yt-extension/lib/log.js");
    const dosyalar = [];
    const gez = (d) => { for (const a of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, a.name); if (a.isDirectory()) gez(p); else if (p.endsWith(".js")) dosyalar.push(p); } };
    gez("yt-extension");
    const eksik = [];
    for (const p of dosyalar) {
      const kod = fs.readFileSync(p, "utf8");
      if (!/import \* as log from/.test(kod)) continue;
      for (const m of kod.matchAll(/\blog\.([A-Za-z_]+)\s*\(/g)) if (typeof log[m[1]] !== "function") eksik.push(p + ": log." + m[1]);
    }
    dogru(eksik.length === 0, "olmayan log fonksiyonu: " + eksik.join(", "));
  });

  await test("gorsel promptu son ceyrek icin taban koyar", async () => {
    const fs = await import("node:fs");
    const p = fs.readFileSync("yt-extension/lib/promptlar.js", "utf8");
    dogru(p.includes("SON ÇEYREK TABANI") || p.includes("LAST-QUARTER FLOOR"), "son ceyrek kurali olmali");
    dogru(p.includes("dörtte biri") || p.includes("one quarter"), "somut oran verilmeli");
  });

  await test("yerel TTS sesi DEPOYA yazar — url yazmak yetmez", async () => {
    const fs = await import("node:fs");
    const blok = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    // Montaj sesi job.ses_url'den DEGIL IndexedDB'den okuyor (gorseldb.montajMedyaSeti).
    // Yalnizca URL yazmak "capcut: ses dosyasi yok" demek — uretimde tam bu hata cikti.
    // Ses GOVDEDE geliyor, ayri bir .mp3 istegi YOK: indirme yoneticileri (IDM vb.) o istegi
    // kapiyor ve ses eklentiye hic ulasmiyordu. Uretimde tam bu oldu.
    dogru(!blok.includes("blobIndir(y.url"), "yerel ses ayrica indirilmemeli");
    const yaz = blok.indexOf("gorseldb.sesEkle(job.id, y.blob)");
    const url = blok.indexOf("job.ses_url = y.url");
    dogru(yaz > 0, "gelen blob dogrudan depoya yazilmali");
    dogru(url > yaz, "ses_url ancak blob saklandiktan sonra yazilmali");
  });

  await test("montaj ses deposu bossa kayitli URL'den onarir", async () => {
    const fs = await import("node:fs");
    const render = fs.readFileSync("yt-extension/steps/render-step.js", "utf8");
    const i = render.indexOf("export async function montajla");
    const blok = render.slice(i, i + 3000);
    // Tek anahtar okunur; bütün görsel kayıtlarını çekmek yalnız bu soru için fazlaydı.
    dogru(blok.includes("gorseldb.sesMevcutMu(job.id)"), "depoda ses var mi diye bakilmali");
    // Test isinde yeniden URETMEK bedava ve indirmeden guvenli; yayin isinde URL'den indirilir.
    dogru(blok.includes("ffmpeg.yerelSes(job.anlatim, sesAdi2)"), "test isinde yeniden uretilmeli");
    dogru(blok.includes("gorseldb.sesEkle(job.id, b)"), "yayin isinde URLden indirilip yazilmali");
  });

  await test("topic step provider boilerplate'i ProviderRuntime'tan alir", async () => {
    const fs = await import("node:fs");
    const step = fs.readFileSync("yt-extension/steps/topic-step.js", "utf8");
    const runtime = fs.readFileSync("yt-extension/lib/provider-runtime.js", "utf8");
    dogru(step.includes('import * as stepRuntime from "../lib/step-runtime.js"'), "topic step StepRuntime kullanmali");
    dogru(step.includes('runtime.saglayiciCoz("konu", job)'), "konu calistirma runtime uzerinden cozulmeli");
    dogru(!step.includes("function adapterAl"), "adapter helper kopyasi topic-step'te kalmamali");
    dogru(!step.includes("function oturumAl"), "oturum okuma helper kopyasi topic-step'te kalmamali");
    dogru(!step.includes("function oturumYaz"), "oturum yazma helper kopyasi topic-step'te kalmamali");
    dogru(runtime.includes("export async function forStep"), "ProviderRuntime forStep disa acmali");
    dogru(runtime.includes("jobContext.olustur(job)"), "ProviderRuntime job context'i merkezi cozmeli");
  });

  await test("script step senaryo yazımını background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/script-step.js", "utf8");
    dogru(REGISTRY.includes('import * as scriptStep from "./script-step.js"'), "adım kaydı script step'i tanımalı");
    dogru(LEGACY_STATE.includes("SENARYO_YAZILIYOR:    { adim: \"script\",      islem: \"uret\" }"), "SENARYO_YAZILIYOR script step'e eşlenmeli");
    dogru(!bg.includes('case "SENARYO_YAZILIYOR"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('adimiCalistir("senaryo", job, "senaryo"'), "script step senaryo sağlayıcı çalıştırmasını kapsamalı");
    dogru(step.includes("senaryoUzunlukKontrol"), "script step uzunluk kontrolünü kapsamalı");
    dogru(step.includes("senaryoSohbetDurumlariniGuncelle"), "script step sohbet tazeliğini kapsamalı");
    dogru(step.includes("artifact.senaryoRevGuncelle(job)"), "script step senaryo artifact revizyonunu yazmalı");
  });

  await test("quality step kalite kontrolünü background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/quality-step.js", "utf8");
    dogru(REGISTRY.includes('import * as qualityStep from "./quality-step.js"'), "adım kaydı quality step'i tanımalı");
    dogru(LEGACY_STATE.includes("GEMINI_KONTROL:       { adim: \"quality\",     islem: \"uret\" }"), "GEMINI_KONTROL quality step'e eşlenmeli");
    dogru(!bg.includes('case "GEMINI_KONTROL"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('adimiCalistir("kalite", job, "geminiKontrol"'), "quality step kalite sağlayıcı çalıştırmasını kapsamalı");
    dogru(step.includes("kararAyristir"), "quality step karar ayrıştırmayı kapsamalı");
    dogru(step.includes('artifact.uretildi(job, "gemini"'), "quality step kalite artifact izini yazmalı");
    dogru(step.includes('job.durum = "GEMINI_ONAY_BEKLIYOR"'), "quality step onay kapısına geçirmeli");
  });

  await test("package step başlık üretimi ve seçimi background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/package-step.js", "utf8");
    dogru(REGISTRY.includes('import * as packageStep from "./package-step.js"'), "adım kaydı package step'i tanımalı");
    dogru(LEGACY_STATE.includes("BASLIK_VE_PAKET:      { adim: \"package\",     islem: \"uret\" }"), "BASLIK_VE_PAKET package step'e eşlenmeli");
    dogru(LEGACY_STATE.includes("ONAY_BEKLIYOR_BASLIK: { adim: \"package\",     islem: \"onayla\" }"), "ONAY_BEKLIYOR_BASLIK package step'e eşlenmeli");
    dogru(!bg.includes('case "BASLIK_VE_PAKET"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('runtime.saglayiciCoz("baslik", job)'), "package step başlık provider runtime'ını kurmalı");
    dogru(step.includes("saglayiciRuntime.adapter.baslikUret"), "package step başlık adapterini çağırmalı");
    dogru(step.includes("paketleriKur"), "package step A/B/C paket kurulumunu kapsamalı");
    dogru(step.includes('artifact.uretildi(job, "baslik"'), "package step başlık artifact izini yazmalı");
    dogru(step.includes('job.durum = "ONAY_BEKLIYOR_BASLIK"'), "package step başlık seçim kapısına geçmeli");
    dogru(step.includes('job.durum = sonrakiDurum(job, "GORSEL_PROMPT")'), "package step seçimden sonra workflow-aware görsel prompt hedefine geçmeli");
  });

  await test("visual step görsel prompt hazırlığını background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/visual-step.js", "utf8");
    dogru(REGISTRY.includes('import * as visualStep from "./visual-step.js"'), "adım kaydı visual step'i tanımalı");
    dogru(LEGACY_STATE.includes("GORSEL_PROMPT:        { adim: \"visual\",      islem: \"uret\" }"), "GORSEL_PROMPT visual step'e eşlenmeli");
    dogru(!bg.includes('case "GORSEL_PROMPT"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('runtime.saglayiciCoz("gorselPrompt", job)'), "visual step görsel provider runtime'ını kurmalı");
    dogru(step.includes("runtime.saglayiciCalistir(gorselRuntime, job"), "visual step ÇÖZÜLMÜŞ runtime ile telemetry wrapper'ı çağırmalı");
    // Aynı mantıksal işlemde iki forStep = operatör ayarı değiştirirse prompt A'ya göre
    // kurulup istek B'ye gider. Çözümleme adım başına TEK olmalı.
    esit((step.match(/saglayiciCoz\(/g) || []).length, 1, "görsel adımında sağlayıcı bir kez çözülmeli");
    dogru(!step.includes("providerRuntime.forStep("), "visual step ikinci çözümleme yapmamalı");
    dogru(step.includes("format.kareSayisiHesapla"), "visual step kare sayısını metinden hesaplamalı");
    dogru(step.includes("flowPromptlariniCogalt(r.promptlar, carpan)"), "visual step prompt çoğaltmayı kapsamalı");
    dogru(step.includes('artifact.uretildi(job, "gorselPromptlar"'), "visual step görsel prompt artifact izini yazmalı");
    dogru(step.includes('job.durum = "ONAY_BEKLIYOR_PROMPT"'), "visual step prompt onay kapısına geçmeli");
  });

  await test("media step medya planı, Flow üretimi ve görsel onayını background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/media-step.js", "utf8");
    dogru(REGISTRY.includes('import * as mediaStep from "./media-step.js"'), "adım kaydı media step'i tanımalı");
    dogru(LEGACY_STATE.includes("MEDYA_PLAN:           { adim: \"media\",       islem: \"planla\" }"), "MEDYA_PLAN media step'e eşlenmeli");
    dogru(LEGACY_STATE.includes("FLOW_URETIM:          { adim: \"media\",       islem: \"uret\" }"), "FLOW_URETIM media step'e eşlenmeli");
    dogru(LEGACY_STATE.includes("ONAY_BEKLIYOR_GORSEL: { adim: \"media\",       islem: \"onayla\" }"), "ONAY_BEKLIYOR_GORSEL media step'e eşlenmeli");
    dogru(!bg.includes('case "FLOW_URETIM"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes("export async function planla(job)"), "media step planla fonksiyonunu taşımalı");
    dogru(step.includes("export async function flowUret(job"), "media step Flow üretimini taşımalı");
    dogru(step.includes("export async function gorselleriOnayla(job"), "media step görsel onay kapısını taşımalı");
    dogru(step.includes("visualStep.flowX2Uygula(job)"), "Flow kuyruğu x2 guard'ı media stepte çalışmalı");
    dogru(step.includes('await opBasla(job, "FLOW_URETIM")'), "Flow üretimi kredi koruma izini korumalı");
    dogru(step.includes("await state.kaydet(job)"), "Flow bekleyen URL'ler indirmeden önce kalıcılaşmalı");
  });

  await test("yeni görsel nesli tamamlanınca eski nesiller silinir; yarım nesilde ve ilk üretimde dokunulmaz", async () => {
    // eskiGenerasyonlariSil hiçbir yerden çağrılmıyordu: her "görselleri yeniden üret"
    // ~140 MB'lik eski nesli IndexedDB'de bırakıyordu. Silme ancak yeni neslin SON karesi de
    // depodayken güvenli — montaj yalnız aktif nesli okur, her geri sarma nesli artırır.
    const fs = await import("node:fs");
    const step = fs.readFileSync("yt-extension/steps/media-step.js", "utf8");
    const bas = step.indexOf("if (idx >= job.gorsel_promptlar.length) {");
    const tamamlanma = step.slice(bas, step.indexOf("}", bas));
    dogru(tamamlanma.includes("await eskiNesilleriTemizle(job)"), "temizlik tamamlanma dalında, onay kapısına geçmeden önce");
    const fn = step.slice(step.indexOf("async function eskiNesilleriTemizle"));
    dogru(fn.includes("if (!Number.isInteger(gen) || gen <= 0) return;"), "ilk üretimde (nesil 0/null) silinecek bir şey yok");
    dogru(fn.includes("gorseldb.eskiGenerasyonlariSil(job.id, gen)"), "yalnız aktif neslin altındakiler silinmeli");
    dogru(/catch \(e\) \{[\s\S]*log\.uyari/.test(fn), "temizlik hatası üretimi durdurmamalı");
    const db = fs.readFileSync("yt-extension/lib/gorseldb.js", "utf8");
    dogru(db.includes('r.tur !== "ses" && r.tur !== "kapak" && rgen < currentGen'), "ses ve kapak kayıtlarına dokunulmamalı");
    dogru(db.includes("return { adet, bayt };"), "silinen sayı/boyut kayda düşsün diye döndürülmeli");
  });

  await test("description step açıklama üretimini background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/description-step.js", "utf8");
    dogru(REGISTRY.includes('import * as descriptionStep from "./description-step.js"'), "adım kaydı description step'i tanımalı");
    dogru(LEGACY_STATE.includes("ACIKLAMA_YAZILIYOR:   { adim: \"description\", islem: \"uret\" }"), "ACIKLAMA_YAZILIYOR description step'e eşlenmeli");
    dogru(!bg.includes('case "ACIKLAMA_YAZILIYOR"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes('adimiCalistir("aciklama", job, "aciklama"'), "description step telemetry wrapper ile açıklama üretmeli");
    dogru(step.includes("adapterAl(s).aciklamaUret"), "description step açıklama adapter çağrısını taşımalı");
    dogru(step.includes('artifact.uretildi(job, "aciklama"'), "description step açıklama artifact izini yazmalı");
    dogru(step.includes('job.durum = sonrakiDurum(job, "ONAY_BEKLIYOR_VIDEO")'), "description step workflow-aware video onayına geçmeli");
  });

  await test("audio step seslendirmeyi background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    dogru(REGISTRY.includes('import * as audioStep from "./audio-step.js"'), "adım kaydı audio step'i tanımalı");
    dogru(LEGACY_STATE.includes("SESLENDIRME:          { adim: \"audio\",       islem: \"uret\" }"), "SESLENDIRME audio step'e eşlenmeli");
    dogru(!bg.includes('case "SESLENDIRME"'), "üretim durumu background switch'inde kalmamalı");
    dogru(step.includes("zamanlama.sesPollAralikMs"), "poll aralığı tek kaynaktan (runtime.zamanlama) okunmalı");
    dogru(step.includes("export async function seslendir(job"), "audio step seslendir fonksiyonunu taşımalı");
    dogru(step.includes("ffmpeg.yerelSes(job.anlatim, sesAdi)"), "audio step yerel TTS yolunu taşımalı");
    dogru(step.includes("await ses.kredi()"), "audio step GenAIPro kredi kontrolünü taşımalı");
    dogru(step.includes('await opBasla(job, "SESLENDIRME")'), "audio step kredi koruma izini taşımalı");
    dogru(step.includes('ses.bekle(job.ses_task_id'), "audio step task polling yolunu taşımalı");
    dogru(step.includes('artifact.uretildi(job, "ses"'), "audio step ses artifact izini yazmalı");
    dogru(step.includes('artifact.uretildi(job, "altyazi"'), "audio step altyazı artifact izini yazmalı");
  });

  await test("render step montajı background dışına taşır", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/render-step.js", "utf8");
    dogru(REGISTRY.includes('import * as renderStep from "./render-step.js"'), "adım kaydı render step'i tanımalı");
    dogru(LEGACY_STATE.includes("FFMPEG_MONTAJ:        { adim: \"render\",      islem: \"uret\" }"), "FFMPEG_MONTAJ render step'e eşlenmeli");
    dogru(LEGACY_STATE.includes("ONAY_BEKLIYOR_VIDEO:  { adim: \"render\",      islem: \"onayla\" }"), "ONAY_BEKLIYOR_VIDEO render step'e eşlenmeli");
    dogru(!bg.includes('case "FFMPEG_MONTAJ"'), "üretim durumu background switch'inde kalmamalı");
    // Motor ayrımı, timing policy ve CapCut döngüsü artık TEK modülün sorumluluğunda.
    dogru(!bg.includes("async function capcutAdimi("), "CapCut adımı background'da kalmamalı");
    dogru(!bg.includes("function timingReviewKarari("), "timing policy kararı background'da kalmamalı");
    dogru(!bg.includes("async function montajMotoru("), "motor seçimi background'da kalmamalı");
    dogru(step.includes("export function timingReviewKarari(job"), "render step timing policy kararını taşımalı");
    dogru(step.includes("async function capcutAdimi(job, scenePlan"), "render step CapCut döngüsünü taşımalı");
    dogru(step.includes("export const FFMPEG_FILTRE_REV"), "render semantiği sürümü render step'te tanımlanmalı");
    dogru(step.includes("artifact.renderGirdileriGuncelMi(job)"), "render step tazelik kapısını korumalı");
    dogru(step.includes('artifact.uretildi(job, "mp4"'), "render step mp4 artifact izini yazmalı");
  });

  await test("legacy durum adaptörü TÜM akış durumlarını kapsar — sessizce düşen durum yok", async () => {
    const registry = await import("../yt-extension/steps/registry.js");
    const legacyState = await import("../yt-extension/steps/legacy-state.js");
    const sahipsiz = [];
    const cifteSahip = [];
    for (const durum of AKIS_DURUMLARI) {
      const adim = legacyState.durumAdimi(durum);
      const orkestrator = legacyState.ORKESTRATOR_DURUMLARI.includes(durum);
      if (!adim && !orkestrator) sahipsiz.push(durum);
      if (adim && orkestrator) cifteSahip.push(durum);
    }
    esit(sahipsiz, [], "her akış durumu ya bir adıma ya orkestratöre ait olmalı");
    esit(cifteSahip, [], "bir durum hem adıma hem orkestratöre ait olamaz");

    // Bir durum yalnızca TEK legacy eşleşmesine ait olmalı; generic StepRegistry eski
    // runtime durumlarını bilmez, sadece adım/işlem kataloğunu bilir.
    const gorulen = new Map();
    for (const [durum, esleme] of Object.entries(legacyState.DURUM_ADIMLARI)) {
      dogru(!gorulen.has(durum), `${durum} iki adıma birden ait: ${gorulen.get(durum)} + ${esleme.adim}`);
      gorulen.set(durum, esleme.adim);
      dogru(registry.adimBul(esleme.adim), `${durum} generic adım kaydında var olan adıma bağlanmalı`);
      dogru(typeof registry.islemBul(esleme.adim, esleme.islem) === "function", `${durum} işleyicisi fonksiyon olmalı`);
    }
    for (const adim of Object.values(registry.ADIMLAR)) {
      esit(typeof adim.ucretliIslemBaslatabilir, "boolean", `${adim.id}: ücretli işlem bayrağı bildirilmeli`);
    }
  });

  await test("adım kaydı bilinmeyen durumu yutmaz — orkestratörün default'u korunur", async () => {
    const legacyState = await import("../yt-extension/steps/legacy-state.js");
    esit(await legacyState.durumuIlerlet({ durum: "BOYLE_BIR_DURUM_YOK" }, {}), false,
      "eşleşmeyen durum false dönmeli (background kendi switch'ine devam etsin)");
    esit(await legacyState.durumuIlerlet({}, {}), false, "durumsuz iş de false dönmeli");
    esit(legacyState.durumAdimi("FFMPEG_MONTAJ").id, "render", "eski durum adı generic adım kimliğine çevrilmeli");
  });

  await test("StepRuntime yalnızca EVRENSEL yürütme yeteneği taşır (God Object koruması)", async () => {
    const stepRuntime = await import("../yt-extension/lib/step-runtime.js");
    const izinli = [
      "state",
      "opBasla",
      "opBitir",
      "blobIndir",
      "onayKapisi",
      "sonrakiDurum",
      "zamanlama",
      "saglayiciCoz",
      "saglayiciCalistir",
      "adimiCalistir",
    ];
    // Dummy func vars to initialize stepRuntime.kur
    const noop = () => {};
    const dummyState = { ayarlar: noop, kaydet: noop };
    const runtime = stepRuntime.kur({
      state: dummyState,
      opBasla: noop,
      opBitir: noop,
      blobIndir: noop,
      onayKapisi: noop,
      sonrakiDurum: noop,
    });
    const runtimeKeys = Object.keys(runtime).sort();
    esit(runtimeKeys.join(","), izinli.sort().join(","), "StepRuntime yetenekleri (exact capabilities) değişmemeli");
    // Adım kaydı da kanal bilmez: iş sırası ve kanal yapılandırması WorkflowDefinition'ın işi.
    const registry = oku("steps", "registry.js");
    for (const yasak of ["channelSnapshot", "kanalId", "persona"]) {
      dogru(!registry.includes(yasak), `adım kaydı kanal bilgisi taşımamalı: ${yasak}`);
    }
  });

  await test("adımlar TEK yürütme nesnesi alır — elle bağımlılık torbası kalmadı", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(bg.includes('import * as stepRuntime from "./lib/step-runtime.js"'), "background StepRuntime'ı import etmeli");
    dogru(bg.includes("const adimRuntime = stepRuntime.kur({"), "yürütme nesnesi TEK yerde kurulmalı");
    // Dağıtım TEK yerden: adım kaydı aynı DEĞİŞMEZ referansı her işleyiciye geçirir.
    // Elle kurulan torba ({ state, opBasla... }) çağrı yerinde tekrarlandığı için
    // sözleşme sapmasının ana kaynağıydı.
    dogru(bg.includes("await workflowEngine.durumuIlerlet(job, adimRuntime)"), "üretim durumları workflow engine üzerinden yürütülmeli");
    dogru(!/\{ state, opBasla, opBitir, blobIndir \}/.test(bg), "elle kurulan bağımlılık torbası kalmamalı");
    dogru(!/adimRuntime\s*\)/.test(bg.slice(bg.indexOf("switch (job.durum)"))), "switch içinde doğrudan adım çağrısı kalmamalı");
  });

  await test("zamanlama bütçeleri TEK kaynaktan okunur", async () => {
    const fs = await import("node:fs");
    const runtime = fs.readFileSync("yt-extension/lib/step-runtime.js", "utf8");
    const audio = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    const render = fs.readFileSync("yt-extension/steps/render-step.js", "utf8");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    dogru(runtime.includes("export const ZAMANLAMA"), "bütçeler step-runtime'da tanımlı olmalı");
    // Aynı sabitin iki adımda ayrı varsayılanı olduğunda birini değiştiren diğerini
    // sessizce ıskalıyordu: yerel varsayılan YASAK.
    for (const [ad, kaynak] of Object.entries({ "audio-step.js": audio, "render-step.js": render })) {
      dogru(!/Number\(sesPollAralikMs\)/.test(kaynak), `${ad}: yerel poll varsayılanı kalmamalı`);
      dogru(kaynak.includes("zamanlama."), `${ad}: bütçeler runtime.zamanlama'dan okunmalı`);
    }
    dogru(bg.includes("stepRuntime.ZAMANLAMA.sesPollAralikMs"), "tik zinciri de aynı aralığı okumalı");
    dogru(!/const ALTYAZI_AZAMI_BEKLEME_MS =/.test(bg), "background'da ikinci bütçe tanımı kalmamalı");
  });

  await test("test isinde konu bulma TEK fikir ister, yasak listesi gondermez", async () => {
    const fs = await import("node:fs");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const step = fs.readFileSync("yt-extension/steps/topic-step.js", "utf8");
    const cl = fs.readFileSync("yt-extension/adapters/claude.js", "utf8");
    const registry = fs.readFileSync("yt-extension/steps/legacy-state.js", "utf8");
    dogru(registry.includes("KONU_BULMA:           { adim: \"topic\",       islem: \"uret\" }"), "KONU_BULMA adim kaydinda topic step'e eslenmeli");
    const blok = step.slice(step.indexOf("export async function calistir"));
    dogru(bg.includes("workflowEngine.durumuIlerlet(job, adimRuntime)"), "background konu adimini workflow enginee devretmeli");
    dogru(blok.includes("job.test_modu"), "test dali olmali");
    const test_ = blok.indexOf("konuOnerisiTest");
    const kanal = blok.indexOf("youtube.kanalBasliklari");
    dogru(test_ > 0, "tek fikir cagrisi olmali");
    // Test dali kanal basliklarini cekmeden ONCE donmeli: yasak listesi hazirligi hem
    // gereksiz hem de istegin girdisini sisiriyor.
    dogru(kanal < 0 || test_ < kanal, "test dali yasak listesi hazirligindan once donmeli");
    dogru(cl.includes("export async function konuOnerisiTest"), "adapter fonksiyonu olmali");
    dogru(cl.includes('promptlar.al("konuTest", ctx)'), "ayri prompt context ile kullanilmali");
  });

  await test("kare sayisi METINDEN turer, sabit ayardan degil", async () => {
    const { kareSayisiHesapla, kelimeSay, KARE_ALT, KARE_UST } = await import("../yt-extension/lib/format.js");
    const f = { kelimeBasinaKare: 45, gorselAdet: 60 };
    esit(kareSayisiHesapla(4231, f), 94, "uzun metin daha cok kare almali");
    esit(kareSayisiHesapla(3133, f), 70, "kisa metin daha az kare almali");
    esit(kareSayisiHesapla(4231, { kelimeBasinaKare: 0, gorselAdet: 60 }), 60, "kapaliysa sabit ayar");
    esit(kareSayisiHesapla(0, f), 60, "metin yoksa sabit ayar");
    esit(kareSayisiHesapla(999999, f), KARE_UST, "tavan uygulanmali");
    esit(kareSayisiHesapla(10, f), KARE_ALT, "taban uygulanmali");
    esit(kelimeSay("  bir  iki   uc "), 3, "kelime sayimi bosluklara dayanikli");
  });

  await test("gorsel adimi hesaplanan kare sayisini adapterlere gecirir", async () => {
    const fs = await import("node:fs");
    const step = fs.readFileSync("yt-extension/steps/visual-step.js", "utf8");
    dogru(step.includes("format.kareSayisiHesapla(kelimeSayisi, fmtGorsel)"), "hesap cagrilmali");
    dogru(step.includes("gemini.gorselPromptYaz(job.senaryo, job.gemini_notu, kareAdedi, ctx)"), "gemini'ye kare adedi ve context gecmeli");
    dogru(step.includes("claude.gorselPromptYaz(bayatGorsel, job.gemini_notu, job.claudeOturum, kareAdedi"), "claude'a gecmeli");
    const cl = fs.readFileSync("yt-extension/adapters/claude.js", "utf8");
    dogru(cl.includes("gorselPromptlariAyristir(r.metin, kare)"), "ayristirici esigi hesaplanan sayiyi kullanmali");
    dogru(!cl.includes("gorselPromptlariAyristir(r.metin, f.gorselAdet)"), "sabit ayara bakan cagri kalmamali");
  });

  await test("x2 carpani ayardan gelir, ise SABITLENIR, testte her zaman 1", async () => {
    const fs = await import("node:fs");
    const kaynak = fs.readFileSync("yt-extension/steps/visual-step.js", "utf8");
    const bg = fs.readFileSync("yt-extension/background.js", "utf8");
    const { VARSAYILAN } = await import("../yt-extension/lib/format.js");
    esit(VARSAYILAN.flowCarpan, 2, "varsayilan iki varyant");
    dogru(kaynak.includes("function promptCarpani(job)"), "promptCarpani visual stepte tanimli olmali");
    dogru(kaynak.includes("job.flow_prompt_carpan = carpan;"), "carpan ise sabitlenmeli");
    dogru(kaynak.includes("Number(fmtGorsel.flowCarpan)"), "carpan ayardan okunmali");
    dogru(kaynak.includes("if (job && job.test_modu) return 1;"), "test isinde her zaman 1");
    dogru(kaynak.includes("flowPromptlariniCogalt(job.gorsel_promptlar, carpan)"), "cogaltma carpani acikca gecmeli");
    dogru(bg.includes("visualStep.flowX2Uygula(job)"), "background onay/flow yolunda visual helperi kullanmali");
    dogru(kaynak.includes("flowCapalariniCogalt(job.gorsel_capalar, carpan)"), "mevcut capalar da ayni carpandan gecmeli");
    dogru(kaynak.includes("flowCapalariniCogalt(r.capalar || [], carpan)"), "yeni capalar da ayni carpandan gecmeli");
    dogru(kaynak.includes('String(c || "")'), "capa cogaltma bos capalari korumali");
    const d = fs.readFileSync("yt-extension/dashboard/dashboard.js", "utf8");
    dogru(d.includes('flowCarpan: $("promptFlowX2").checked ? 2 : 1'), "kutu carpana cevrilmeli");
  });

  await test("test isinde onay kapilari kendiliginden acilir", async () => {
    const fs = await import("node:fs");
    const kaynak = fs.readFileSync("yt-extension/background.js", "utf8");
    const medya = fs.readFileSync("yt-extension/steps/media-step.js", "utf8");
    dogru(kaynak.includes("if (job.test_modu) return true;"), "onayKapisi test modunda gecmeli");
    dogru(medya.includes("await onayKapisi(job)"), "gorsel onay kapisi da merkezi onayKapisi ile gecmeli");
  });

  await test("test isinde seslendirme YEREL — GenAIPro kredisi sorulmaz", async () => {
    const fs = await import("node:fs");
    const blok = fs.readFileSync("yt-extension/steps/audio-step.js", "utf8");
    const yerel = blok.indexOf("ffmpeg.yerelSes");
    const kredi = blok.indexOf("ses.kredi");
    dogru(yerel > 0, "yerel TTS cagrisi olmali");
    // Yerel dal GenAIPro kredi kontrolunden ONCE donmeli; yoksa test isi bosuna kredi sorgular.
    dogru(kredi < 0 || yerel < kredi, "yerel dal kredi kontrolunden once gelmeli");
  });

  await test("test modu ÜRETİLEN işi atlamıyor — senaryo, görsel, ses, montaj kalmalı", async () => {
    const { TEST_ATLANAN_DURUMLAR } = await import("../yt-extension/lib/sozlesme.js");
    // Bunlar atlanırsa test videosu zaten üretilemez; kazara listeye eklenmelerine karşı kilit.
    for (const d of ["SENARYO_YAZILIYOR", "GORSEL_PROMPT", "ONAY_BEKLIYOR_PROMPT", "FLOW_URETIM",
                     "ONAY_BEKLIYOR_GORSEL", "SESLENDIRME", "ONAY_BEKLIYOR_VIDEO", "FFMPEG_MONTAJ"]) {
      dogru(!TEST_ATLANAN_DURUMLAR.includes(d), `${d} ASLA atlanmamalı`);
    }
  });
  grup("sözleşme — mesaj kanalı");

  await test("ekranların gönderdiği her mesaj tipi sözleşmede tanımlı", () => {
    // Dashboard `{tip:"baslikSec", baslik:...}` gönderirken background `basliklar` bekliyordu:
    // her seçim reddediliyor, akış kilitleniyordu. Tip adının kendisi de aynı şekilde kayabilir.
    for (const [dosya, kaynak] of Object.entries(EKRANLAR)) {
      for (const tip of yakala(kaynak, /\btip:\s*"([a-zA-Z]+)"/g)) {
        dogru(MESAJ_TIPLERI.includes(tip), `${dosya} tanımsız mesaj tipi gönderiyor: ${tip}`);
      }
    }
  });

  await test("sözleşmedeki her mesaj tipini background gerçekten karşılıyor", () => {
    const karsilanan = yakala(BACKGROUND, /msg\.tip === "([a-zA-Z]+)"/g);
    for (const tip of MESAJ_TIPLERI) {
      dogru(karsilanan.includes(tip), `background bu tipi işlemiyor: ${tip}`);
    }
  });

  await test("background sözleşmede olmayan bir tip işlemiyor", () => {
    for (const tip of yakala(BACKGROUND, /msg\.tip === "([a-zA-Z]+)"/g)) {
      dogru(MESAJ_TIPLERI.includes(tip), `sözleşmeye eklenmemiş tip işleniyor: ${tip}`);
    }
  });

  await test("debug subtitle timing probe mesajı background'da tanınıyor", () => {
    dogru(BACKGROUND.includes('msg.tip === "_kelimeSubtitleTestYeniTask"'),
      "background _kelimeSubtitleTestYeniTask debug mesajını işlemeli");
    dogru(!Object.values(EKRANLAR).some((kaynak) => kaynak.includes("_kelimeSubtitleTestYeniTask")),
      "debug probe production UI ekranlarından çağrılmamalı");
  });

  await test("dashboard'un jobPatch ile yazdığı alanlar izinli listede", () => {
    // İzin listesinde olmayan alan sessizce yok sayılıyordu: ekran "kaydedildi" diyor,
    // hiçbir şey yazılmıyordu (Açıklama/Topluluk/Kapak kartları tam olarak böyleydi).
    const kaynak = EKRANLAR["dashboard/dashboard.js"];
    for (const alan of yakala(kaynak, /data-content-field="([a-zA-Z_]+)"/g)) {
      dogru(JOB_PATCH_ALANLARI.includes(alan), `dashboard izinsiz alan yazıyor: ${alan}`);
    }
    dogru(kaynak.includes("JOB_PATCH_ALANLARI"), "dashboard jobPatch izin listesini kullanmalı");
  });

  await test("görsel prompt düzenleme eski çapayı yanlış prompta bağlamaz", () => {
    const dashboard = EKRANLAR["dashboard/dashboard.js"];
    dogru(JOB_PATCH_ALANLARI.includes("gorsel_capalar"), "gorsel_capalar jobPatch izin listesinde olmalı");
    dogru(dashboard.includes("gorselPromptSatirlariniAyir"), "dashboard prompt satırlarını çapa ayracına göre ayırmalı");
    dogru(dashboard.includes("{ gorsel_promptlar: promptlar, gorsel_capalar: capalar }"),
      "prompt kaydı capaları da atomik yazmalı");
    dogru(BACKGROUND.includes("degisiklikler.gorsel_capalar = []"),
      "eski UI prompt yazarsa stale capalar temizlenmeli");
    dogru(BACKGROUND.includes("delete j.scene_plan;"),
      "prompt/capa değişince scene plan önbelleği düşmeli");
  });

  await test("görsel çapaları promptları sıfırlamadan yenilenebilir", () => {
    const dashboard = EKRANLAR["dashboard/dashboard.js"];
    dogru(BACKGROUND.includes('msg.tip === "gorselCapaYenile"'), "background çapa yenileme mesajını işlemeli");
    const bas = BACKGROUND.indexOf('msg.tip === "gorselCapaYenile"');
    const son = BACKGROUND.indexOf('} else if (msg.tip === "kredi")', bas);
    const blok = BACKGROUND.slice(bas, son);
    dogru(blok.includes("j.gorsel_capalar = yeniCapalar"), "çapa yenileme yalnız gorsel_capalar yazmalı");
    dogru(!blok.includes("j.gorsel_promptlar = []"), "çapa yenileme promptları sıfırlamamalı");
    dogru(dashboard.includes("data-visual-anchor-refresh"), "dashboard çapa yenileme düğmesi göstermeli");
  });

  await test("aciklama ayristirici kaynakca blogunu bolumlerden ayri tutar", async () => {
    const { aciklamaAyristir } = await import("../yt-extension/lib/parsers.js");
    const r = aciklamaAyristir(`###ACIKLAMA###
Video aciklamasi.
###KAYNAKCA###
- Smith J. Example Study, 2022, Journal of Tests
- kaynaksiz kisa satir
###BOLUMLER###
00:00 Giris
01:20 Devam
###BITIS###`);
    esit(r.aciklama, "Video aciklamasi.");
    esit(r.kaynakca, "Smith J. Example Study, 2022, Journal of Tests");
    esit(r.bolumler, "00:00 Giris\n01:20 Devam");
  });

  await test("kaynakca yayin paketinde kaydedilir ve kopyalanir", () => {
    const kaynak = EKRANLAR["dashboard/dashboard.js"];
    dogru(JOB_PATCH_ALANLARI.includes("kaynakca"), "kaynakca jobPatch izin listesinde olmali");
    dogru(kaynak.includes('data-content-field="kaynakca"'), "dashboard iceriginde kaynakca alani olmali");
    dogru(kaynak.includes("Açıklama + kaynakça + bölümler kopyala"), "toplu kopya kaynakcayi icermeli");
    dogru(kaynak.includes("sorumlulukReddiOku"), "kanal bazli sorumluluk metni opsiyonel eklenmeli");
    dogru(EKRANLAR["dashboard/dashboard.js"].includes('sorumlulukReddi: $("promptSorumlulukReddi").value.trim()'), "sorumluluk metni dashboarddan kaydedilmeli");
    dogru(oku("steps", "description-step.js").includes("job.kaynakca = r.kaynakca || \"\";"), "description step kaynakcayi ise yazmali");
  });

  await test("yayın eşleşmesi Growth Record için jobPatch ile kaydedilir", () => {
    const kaynak = EKRANLAR["dashboard/dashboard.js"];
    dogru(JOB_PATCH_ALANLARI.includes("youtube_video_id"), "youtube_video_id jobPatch izin listesinde olmali");
    dogru(JOB_PATCH_ALANLARI.includes("published_at"), "published_at jobPatch izin listesinde olmali");
    dogru(kaynak.includes('data-publish-field="youtube_video_id"'), "dashboard YouTube video ID alani gostermeli");
    dogru(kaynak.includes('data-publish-field="published_at"'), "dashboard yayin zamani alani gostermeli");
    dogru(kaynak.includes("data-publish-save"), "dashboard yayin eslesmesini kaydetmeli");
    const growth = fs.readFileSync("yt-extension/lib/growth-record.js", "utf8");
    dogru(growth.includes("youtube_video_id"), "Growth Record job youtube_video_id alanini okumali");
    dogru(growth.includes("published_at"), "Growth Record job published_at alanini okumali");
  });

  await test("dashboard YouTube Analytics'i elle tetikler ve background arşivler", () => {
    const kaynak = EKRANLAR["dashboard/dashboard.js"];
    const html = oku("dashboard", "index.html");
    dogru(MESAJ_TIPLERI.includes("analyticsCek"), "analyticsCek mesaj sozlesmesinde olmali");
    dogru(html.includes('id="openAnalytics"'), "dashboard ust kontrol seridinde analytics kisayolu olmali");
    dogru(kaynak.includes('$("openAnalytics")'), "analytics kisayolu yayin kartini acmali");
    dogru(kaynak.includes("data-analytics-fetch"), "dashboard analytics cek butonu gostermeli");
    dogru(kaynak.includes('tip: "analyticsCek"'), "dashboard analyticsCek mesaji gondermeli");
    dogru(BACKGROUND.includes('msg.tip === "analyticsCek"'), "background analyticsCek mesajini islemeli");
    dogru(BACKGROUND.includes("youtubeAnalytics.googleAnalyticsClient()"), "background canli YouTube Analytics client kurmali");
    dogru(BACKGROUND.includes("youtubeAnalytics.youtubeDataClient()"), "background video ID ve yayin zamanini otomatik cekmeli");
    dogru(BACKGROUND.includes("growthAnalyticsArsivle"), "background Growth Record arsivini guncellemeli");
  });

  grup("sözleşme — durumlar");

  await test("orkestratörün yazdığı her durum sözleşmede tanımlı", () => {
    for (const durum of yakala(BACKGROUND, /(?:job|j|guncel)\.durum = "([A-Z_]+)"/g)) {
      dogru(TUM_DURUMLAR.includes(durum), `sözleşmede olmayan durum yazılıyor: ${durum}`);
    }
  });

  await test("durum makinesinin her kolu sözleşmede tanımlı", () => {
    for (const durum of yakala(BACKGROUND, /^\s*case "([A-Z_]+)":/gm)) {
      dogru(TUM_DURUMLAR.includes(durum), `sözleşmede olmayan durum işleniyor: ${durum}`);
    }
  });

  await test("her akış durumunun dashboard'da bir karşılığı var", () => {
    // BASLIK_PAKETI haritalarda yoktu: ilerleme çubuğu o adımda 1. adıma geri sıçrıyordu.
    const d = EKRANLAR["dashboard/dashboard.js"];
    const statusBlok = d.slice(d.indexOf("const STATUS"), d.indexOf("const $ ="));
    const stepsBlok = d.slice(d.indexOf("const STEPS"), d.indexOf("const STATUS"));
    for (const durum of [...AKIS_DURUMLARI, "TAMAM", "HATA", "IPTAL"]) {
      dogru(statusBlok.includes(durum), `dashboard STATUS haritasında eksik durum: ${durum}`);
    }
    for (const durum of [...AKIS_DURUMLARI, "TAMAM"]) {
      dogru(stepsBlok.includes(durum), `dashboard STEPS haritasında eksik durum: ${durum}`);
    }
  });

  await test("eski küçük arayüz repodan kaldırıldı", () => {
    const eskiKlasor = "po" + "pup";
    dogru(!fs.existsSync(path.join(kok, eskiKlasor)), "eski küçük arayüz klasörü kalmamalı");
    for (const [dosya, kaynak] of Object.entries({ "background.js": BACKGROUND, ...EKRANLAR, "MIMARI.md": fs.readFileSync("MIMARI.md", "utf8") })) {
      dogru(!new RegExp("\\b" + eskiKlasor + "/").test(kaynak), `${dosya} hâlâ eski küçük arayüze dosya yolu ile atıf yapıyor`);
    }
  });

  grup("sözleşme — onay kapıları");

  await test("her onay durumu bir girdi yordamına sahip", () => {
    for (const durum of AKIS_DURUMLARI.filter((d) => d.includes("ONAY_BEKLIYOR"))) {
      dogru(ONAY_DURUMLARI.has(durum), `onay durumu girdi tablosunda yok: ${durum}`);
    }
  });

  await test("girdi gelmemiş iş atıl, gelmiş iş atıl değil", () => {
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_KONU" }), true);
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_KONU", secilen_konu: { baslik: "x" } }), false);
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_BASLIK", secilen_basliklar: ["a", "b"] }), true, "eksik seçim ilerletmemeli");
    esit(atilBekliyor({ durum: "ONAY_BEKLIYOR_BASLIK", secilen_basliklar: ["a", "b", "c"] }), false);
    esit(atilBekliyor({ durum: "GEMINI_ONAY_BEKLIYOR", elleOnay: true }), false);
    esit(atilBekliyor({ durum: "FLOW_URETIM" }), false, "onay kapısı olmayan durum atıl değildir");
  });

  await test("başlık seçim adedi background doğrulamasıyla aynı", () => {
    // Ekran 3 gönderip background 4 beklerse her seçim sessizce reddedilir.
    dogru(BACKGROUND.includes("BASLIK_SECIM_ADEDI"), "background sabiti sözleşmeden almalı");
    dogru(EKRANLAR["dashboard/dashboard.js"].includes("BASLIK_SECIM_ADEDI"), "dashboard sabiti sözleşmeden almalı");
    esit(BASLIK_SECIM_ADEDI, 3);
  });

  await test("emekliye ayrılan CapCut durumları hiçbir yerde kalmadı", () => {
    for (const [dosya, kaynak] of Object.entries({ "background.js": BACKGROUND, ...EKRANLAR })) {
      dogru(!/CAPCUT_(MONTAJ|EXPORT)/.test(kaynak), `${dosya} hâlâ CapCut durumuna atıf yapıyor`);
    }
    dogru(!TUM_DURUMLAR.some((d) => d.startsWith("CAPCUT")), "sözleşmede CapCut durumu kalmamalı");
  });

  await test("bitmiş durumlar akış durumlarıyla çakışmıyor", () => {
    for (const d of BITMIS_DURUMLARI) {
      dogru(!AKIS_DURUMLARI.includes(d), `durum iki listede birden: ${d}`);
    }
  });

  grup("sağlık — sağlayıcı canary sözleşmesi");

  await test("her sağlayıcı adapteri saglik() dışa açar", () => {
    for (const ad of ["claude", "gemini", "flow", "ses"]) {
      dogru(/export async function saglik\s*\(/.test(oku("adapters", ad + ".js")),
        ad + ".js saglik() dışa açmalı");
    }
  });

  await test("canary hiçbir KREDİLİ yolu DOĞRUDAN çağırmaz", () => {
    // Amaç: sağlık kontrolü para harcamamalı. Canary gövdesinde üretim/başlatma
    // fonksiyonlarının adı geçerse burada patlar.
    //
    // SINIRI AÇIK OLSUN: bu STATİK bir kontrol ve yalnızca DOĞRUDAN çağrıyı yakalar.
    // Canary bir yardımcı fonksiyon çağırır, o yardımcı da içeride uretCoklu() çağırırsa
    // bu test görmez. Yani "asla kredi harcamaz" garantisi değil, en olası regresyona
    // (birinin canary'ye doğrudan üretim eklemesi) karşı bir bariyer. Gerçek garanti için
    // adapter'ları mock'layıp çalışma zamanı testi gerekir; adapter'lar chrome API'lerine
    // bağlı olduğu için o ayrı bir iş.
    const YASAK = {
      "flow.js": ["uretTek", "uretCoklu", "batchGenerateImages"],
      "ses.js": ["baslat("],
      "claude.js": ["gonder("],
    };
    for (const [dosya, yasaklar] of Object.entries(YASAK)) {
      const src = oku("adapters", dosya);
      const bas = src.indexOf("export async function saglik");
      dogru(bas > 0, dosya + " içinde saglik() bulunamadı");
      // Gövde: saglik() başlangıcından bir sonraki üst seviye export'a kadar.
      const kalan = src.slice(bas + 30);
      const son = kalan.search(/\nexport (async )?function /);
      const govde = son < 0 ? kalan : kalan.slice(0, son);
      for (const y of yasaklar) {
        dogru(!govde.includes(y), dosya + " canary KREDİLİ yolu çağırıyor: " + y);
      }
    }
  });

  await test("saglik.js tüm sağlayıcıları kapsar", () => {
    const src = oku("lib", "saglik.js");
    for (const ad of ["claude", "gemini", "flow", "ses", "ffmpeg"]) {
      dogru(src.includes(ad + "."), "saglik.js " + ad + " sağlayıcısını içermeli");
    }
    dogru(src.includes("youtubeAnalytics."), "saglik.js YouTube Analytics sağlayıcısını içermeli");
  });

  await test("sağlık kontrolü kanal profilini ve üretim ayarlarını da gösterir", () => {
    const src = oku("lib", "saglik.js");
    dogru(src.includes("kanalProfilSaglik"), "kanal profil sağlık kontrolü bulunmalı");
    dogru(src.includes("kanalUretimAyarlariSaglik"), "kanal üretim ayarları sağlık kontrolü bulunmalı");
    dogru(src.includes("profilOku"), "disk profili yan etkisiz okunmalı");
    dogru(src.includes("referansOku"), "aktif kanal referans görseli kontrol edilmeli");
    dogru(src.includes("tumSaglayicilar"), "provider yönlendirmesi kontrol edilmeli");
    const ekran = oku("dashboard", "dashboard.js");
    dogru(ekran.includes("Kanal profili"), "dashboard bekleme durumunda kanal profilini göstermeli");
    dogru(ekran.includes("Kanal üretim ayarları"), "dashboard bekleme durumunda kanal üretim ayarlarını göstermeli");
  });

  await test("YouTube Analytics OAuth ayarlari ekranda ve manifest izinlerinde tanimli", () => {
    const ekran = oku("dashboard", "index.html") + oku("dashboard", "dashboard.js");
    for (const id of ["ytAnalyticsAccessToken", "ytAnalyticsClientId", "ytAnalyticsClientSecret", "ytAnalyticsRefreshToken"]) {
      dogru(ekran.includes(id), id + " dashboard kaydet/yukle hattinda olmali");
    }
    const manifest = oku("manifest.json");
    dogru(manifest.includes("https://oauth2.googleapis.com/*"), "OAuth token endpoint izni olmali");
    dogru(manifest.includes("https://youtubeanalytics.googleapis.com/*"), "YouTube Analytics endpoint izni olmali");
    dogru(manifest.includes("https://youtube.googleapis.com/*"), "YouTube Data API endpoint izni olmali");
  });

  await test("Claude canary org uyuşmazlığında BAŞARISIZ döner", () => {
    // v0.31.44'te gerçek bug: org listede yoksa tanı "listede YOK" diyor ama ok:true
    // dönüyordu. Üretim isteği org'u doğrudan URL'ye koyduğu için canary yeşil kalıp
    // senaryo adımı patlıyordu — canary'nin varlık sebebini çürüten bir durum.
    const src = oku("adapters", "claude.js");
    dogru(src.includes("o.uuid === org"), "org eşleşme kontrolü bulunamadı");
    // Koruma bloğunun KENDİSİNİ eşleştir. Önceki hâli "eşleşme kontrolünden sonraki 400
    // karakterde ok:false ara" diyordu ve pencere catch bloğuna taşıp oradaki ok:false'u
    // yakalıyordu — yani hatalı kodda da yeşil kalıyordu. Negatif kontrolle görüldü.
    const koruma = /if\s*\(\s*!\s*j\.some\([\s\S]{0,80}?o\.uuid === org[\s\S]{0,40}?\{\s*return\s*\{\s*ok:\s*false/;
    dogru(koruma.test(src), "org eşleşmezse doğrudan ok:false dönen koruma bloğu olmalı");
  });

  await test("sağlık sonucu SAĞLIK ile KAPASİTE'yi ayırır", () => {
    // Düşük TTS bakiyesi arıza değil: oturum ve API sağlam, yalnızca bu iş için
    // yetmeyebilir. ok:false yapmak tüm kontrolü "sorunlu" gösteriyordu.
    const src = oku("adapters", "ses.js");
    const bas = src.indexOf("export async function saglik");
    const govde = src.slice(bas, bas + 1200);
    dogru(/uyari:/.test(govde), "ses.js canary uyarı durumunu ayrı taşımalı");
    dogru(/ok:\s*true/.test(govde), "düşük bakiye ok:false yapmamalı");
    dogru(oku("lib", "saglik.js").includes("uyariVar"), "saglik.js uyarı durumunu toplamalı");
  });

  grup("sözleşme — medya stratejisi");

  await test("MEDYA_MODLARI sözleşmesi tanımlı", () => {
    esit(Array.isArray(MEDYA_MODLARI), true);
    dogru(MEDYA_MODLARI.includes("full_flow"), "full_flow bulunmalı");
    dogru(MEDYA_MODLARI.includes("flow_foto"), "flow_foto sözleşmede tanımlı olmalı");
    esit(Array.isArray(MEDYA_KAYNAK_TURLERI), true);
    dogru(MEDYA_KAYNAK_TURLERI.includes("flow"), "flow kaynağı tanımlı olmalı");
    dogru(MEDYA_KAYNAK_TURLERI.includes("real_photo"), "real_photo kaynağı tanımlı olmalı");
  });

  await test("MEDYA_PLAN full_flow: slot sözleşmesi (idx, sahneAmaci, kaynakTipi, secimNedeni, aramaSorgusu, flowPrompt, asset)", () => {
    // media-step.js MEDYA_PLAN davranışının ürettiği yapıyı kaynak taramasıyla doğrula.
    // Adapter gelince bu yapı genişlemeye hazır; buradaki test kontrat stabilitesini sağlar.
    const medyaBlok = oku("steps", "media-step.js");
    dogru(medyaBlok.includes("idx: i"), "slot.idx 0-based olmalı (idx: i)");
    dogru(medyaBlok.includes("sahneAmaci: null"), "slot.sahneAmaci başlangıçta null");
    dogru(medyaBlok.includes("kaynakTipi: \"flow\""), "full_flow slotları flow kaynağı");
    dogru(medyaBlok.includes("aramaSorgusu: null"), "slot.aramaSorgusu başlangıçta null");
    dogru(medyaBlok.includes("flowPrompt: p"), "slot.flowPrompt prompt değerini taşımalı");
    dogru(medyaBlok.includes("asset: null"), "slot.asset başlangıçta null");
    dogru(!medyaBlok.includes("sahneNo"), "sahneNo yerine idx kullanılmalı");
  });

  await test("MEDYA_PLAN flow_foto: adapter yokken sessizce FLOW_URETIM'e geçmez", () => {
    const medyaBlok = oku("steps", "media-step.js");
    dogru(medyaBlok.includes("flow_foto"), "flow_foto dalı bulunmalı");
    dogru(medyaBlok.includes("throw"), "flow_foto hata fırlatmalı — sessizce geçmemeli");
    dogru(!medyaBlok.includes("flow_foto\") job.durum = \"FLOW_URETIM\""), "flow_foto FLOW_URETIM'e yönlendirmemeli");
  });

  await test("onayVer ONAY_BEKLIYOR_PROMPT: medyaStratejisi kaydedilir, MEDYA_MODLARI ile validate edilir", () => {
    const onayBlok = BACKGROUND.slice(
      BACKGROUND.indexOf('"onayVer"'),
      BACKGROUND.indexOf('"geminiOnayla"')
    );
    dogru(onayBlok.includes("ONAY_BEKLIYOR_PROMPT"), "onay handler ONAY_BEKLIYOR_PROMPT'u tanımalı");
    dogru(onayBlok.includes("medyaStratejisi"), "medyaStratejisi mesajdan okunmalı");
    dogru(onayBlok.includes("MEDYA_MODLARI"), "mod değeri MEDYA_MODLARI ile validate edilmeli");
    dogru(onayBlok.includes("medya_stratejisi"), "job.medya_stratejisi kaydedilmeli");
  });

  await test("onayVer ONAY_BEKLIYOR_VIDEO: medyaStratejisi değiştirilmez", () => {
    // video-özel iç blok: altyazı stili seçiminden (istenenStil) j.elleOnay'a kadar
    const markerBas = 'const istenenStil = j.durum === "ONAY_BEKLIYOR_VIDEO"';
    const markerSon = "j.elleOnay = true";
    const videoOzel = BACKGROUND.slice(
      BACKGROUND.indexOf(markerBas),
      BACKGROUND.indexOf(markerSon)
    );
    dogru(videoOzel.length > 0, "video-özel blok bulunmalı");
    dogru(!videoOzel.includes("medya_stratejisi"), "video onayı özel bloğu medya_stratejisi'ni değiştirmemeli");
  });

  await test("dashboard altyazı tuşu: önce video onayına döndürür", () => {
    const dashboard = EKRANLAR["dashboard/dashboard.js"];
    const markerBas = '"remountJob").addEventListener';
    const markerSon = '"cancelJob").addEventListener';
    const blok = dashboard.slice(dashboard.indexOf(markerBas), dashboard.indexOf(markerSon));
    dogru(blok.includes('tip: "adimaDon"'), "remount doğrudan montajaDon göndermemeli");
    dogru(blok.includes('hedef: "ONAY_BEKLIYOR_VIDEO"'), "remount önce altyazı stili seçilen video onayına dönmeli");
    dogru(!blok.includes('tip: "montajaDon"'), "remount doğrudan render başlatmamalı");
    // Render sürerken aynı tuş önce montajı keser: yoksa operatör altyazıyı değiştirmek için
    // dakikalarca bitmesini beklemek zorunda kalıyordu (buton kapalı görünüyordu).
    dogru(blok.includes('tip: "renderIptal"'), "render sürerken tuş önce render'ı durdurmalı");
    dogru(blok.includes("confirm("), "render kesme onay istemeli — kazara tıklama montajı çöpe atmasın");

    const actionsBas = "function renderJobActions";
    const actionsSon = "async function action";
    const actions = dashboard.slice(dashboard.indexOf(actionsBas), dashboard.indexOf(actionsSon));
    // Render sürerken açık (kesmek için); ses/altyazı yokken kapalı — yoksa iş başlık/konu
    // aşamasından doğrudan montaj onayına atlıyordu.
    dogru(/\$\("remountJob"\)\.disabled = !\(renderSuruyor \|\| altyaziyaDonulebilir\(job\)\)/.test(actions),
      "altyazı tuşu render sürerken ve altyazı hazırken açık, öncesinde kapalı olmalı");
    dogru(actions.includes("MONTAJ_DURUMLARI"), "render sürerken tuş etiketi 'durdur'a dönmeli");
  });

  // Davranışın kendisi test/yasam.test.js'te gerçek background koşturularak sınanır (yükleme
  // sırasında iptal, render sırasında iptal, iptal sonrası kendiliğinden başlamama). Buradaki
  // tarama yalnızca sıralama sözleşmesini korur: bayrak öldürmeden ÖNCE yazılmalı.
  await test("renderIptal: hata sayılmaz, altyazı seçimine döner", () => {
    const bg = BACKGROUND;
    dogru(bg.includes("render_iptal"), "iptal bayrağı tik'in catch'inde okunmalı");
    // Bayrak kill'den ÖNCE yazılmazsa /tamamla patladığında tik bunu sıradan hata sanıp
    // render'ı baştan başlatır — iptal hiç işe yaramaz.
    const h = bg.slice(bg.indexOf('msg.tip === "renderIptal"'), bg.indexOf('msg.tip === "adimaDon"'));
    dogru(h.indexOf("render_iptal = true") < h.indexOf("ffmpeg.iptal("), "bayrak öldürmeden ÖNCE kaydedilmeli");
    dogru(h.includes("delete j.render_iptal"), "helper'a ulaşılamazsa bayrak geri alınmalı");
    // Helper'daki ffmpeg süreçlerini öldürmek zincirin SON halkası: render henüz başlamadıysa
    // (hazırlama/yükleme) öldürülecek süreç yok ama işin durması yine gerekir.
    dogru(h.indexOf("ffmpeg.iptalIsaretle(") < h.indexOf("ffmpeg.iptal("), "RAM işareti helper isteğinden ÖNCE bırakılmalı");
    dogru(h.includes("ffmpeg.iptalIsaretiniSil("), "geri alınan iptalde RAM işareti de silinmeli");
  });

  await test("FLOW_URETIM: oran limiti worker'ı bloke ederek beklemez", () => {
    // Bekleme `await setTimeout` ile yapıldığında iki zarar birden vardı: indirmede geçen süre
    // beklemeden sayılmıyor (grup başına boşa 3-8 sn) ve MV3 worker'ı bekleme boyunca meşgul
    // kalıyordu. Kural artık istekten isteğe ölçülüyor ve bekleme tik zincirine bırakılıyor.
    const blok = oku("steps", "media-step.js");
    dogru(!/setTimeout\(r, FLOW_GRUP_ARALIK_MS\)/.test(blok), "grup arası bekleme worker'ı bloke etmemeli");
    dogru(blok.includes("orkestra.beklemeKalani("), "bekleme kuralı orkestra'dan gelmeli");
    dogru(blok.includes("job.flow_son_istek = Date.now()"), "ölçü üretim isteğinin zamanından başlamalı");
    dogru(blok.indexOf("job.flow_son_istek = Date.now()") < blok.indexOf("flow.uretCoklu("), "damga istekten ÖNCE yazılmalı");
  });

  await test("FFMPEG_MONTAJ: reload izinsiz render başlatmaz", () => {
    const blok = RENDER.slice(RENDER.indexOf("export async function montajla"));
    dogru(blok.includes("!job.render_izni"), "render izni guard'ı olmalı");
    dogru(blok.includes('job.durum = "ONAY_BEKLIYOR_VIDEO"'), "izinsiz render video onayına dönmeli");
    dogru(blok.includes("render izni yok"), "log izinsiz render sebebini yazmalı");

    const onayBlok = RENDER.slice(
      RENDER.indexOf("export async function videoOnayi"),
      RENDER.indexOf("export async function montajla")
    );
    dogru(onayBlok.includes("job.render_izni = true"), "video onayı render izni üretmeli");
  });

  await test("FFMPEG_MONTAJ: scene plan reddedilirse otomatik TAMAM olmaz", () => {
    const blok = RENDER.slice(RENDER.indexOf("export async function montajla"));
    dogru(blok.includes("r.scenePlanRedSebebi"), "scene plan ret sebebi okunmalı");
    dogru(blok.includes('job.durum = timingKarari.review ? "ONAY_BEKLIYOR_VIDEO" : "TAMAM"'),
      "ret veya kanal policy review isterse video review kapısında kalmalı");
    dogru(blok.includes("video_health"), "degrade kalite bilgisi job'a yazılmalı");

    const onayBlok = RENDER.slice(
      RENDER.indexOf("export async function videoOnayi"),
      RENDER.indexOf("export async function montajla")
    );
    dogru(onayBlok.includes('job.video_health.timing === "degraded"'),
      "operatör degrade MP4'ü bilinçli kabul edebilmeli");
  });

  await test("video review ekranı timing sağlık uyarısını gösterir", () => {
    const html = fs.readFileSync(path.join(kok, "dashboard", "index.html"), "utf8");
    const js = fs.readFileSync(path.join(kok, "dashboard", "dashboard.js"), "utf8");
    dogru(html.includes('id="timingReview"'), "timing review paneli olmalı");
    dogru(js.includes('job.video_health && job.video_health.timing === "degraded"'), "panel video_health degraded alanına bakmalı");
    dogru(js.includes("MP4'ü kabul et"), "onay düğmesi uyarılı kabul anlamına gelmeli");
  });
}


