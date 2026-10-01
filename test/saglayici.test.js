// Adım → sağlayıcı yönlendirmesi (Faz 1) ve telemetri.
// Kritik olan üç şey: varsayılanlar mevcut davranışı BOZMAMALI, kilitli adımlar
// zorlanamamalı, telemetri hiçbir koşulda üretimi düşürmemeli.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru, patlar } from "./yardimci.js";

const kok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");
const oku = (...p) => fs.readFileSync(path.join(kok, ...p), "utf8");

// chrome.storage stub — adapter'lar yüklenmeden saf modülleri test edebilmek için.
//
// DİKKAT: stub MODÜL SEVİYESİNDE kurulmamalı. Diğer test dosyaları da globalThis.chrome
// yazıyor ve koşu sırasında son yazan kazanıyor; modül seviyesinde kurunca benim
// yazdıklarım başka bir testin deposuna gidiyor ve testler sessizce yanlış sonuç veriyordu
// (iki test bu yüzden kırmızıydı, oysa kod doğruydu). Her test kendi deposunu kurar.
let depo = {};
function stubKur() {
  depo = {};
  globalThis.chrome = {
    storage: {
      local: {
        get: async (k) => (typeof k === "string" ? { [k]: depo[k] } : { ...depo }),
        set: async (o) => { Object.assign(depo, o); },
      },
    },
  };
}

const saglayici = await import("../yt-extension/lib/saglayici.js");
const telemetri = await import("../yt-extension/lib/telemetri.js");

export default async function calistir() {
  stubKur();
  grup("saglayici — varsayılanlar ve çözümleme");

  await test("ayar yokken varsayılanlar MEVCUT davranışı korur", async () => {
    stubKur();
    esit(await saglayici.saglayiciAl("senaryo"), "claude");
    esit(await saglayici.saglayiciAl("kalite"), "gemini");
    esit(await saglayici.saglayiciAl("gorselPrompt"), "claude");
    esit(await saglayici.saglayiciAl("scenePlan"), "claude");
    esit(await saglayici.saglayiciAl("aciklama"), "gemini");
  });

  await test("geçerli seçim uygulanır", async () => {
    stubKur(); depo.ayarlar = { saglayicilar: { senaryo: "gemini", kalite: "claude" } };
    esit(await saglayici.saglayiciAl("senaryo"), "gemini");
    esit(await saglayici.saglayiciAl("kalite"), "claude");
    esit(await saglayici.saglayiciAl("aciklama"), "gemini", "dokunulmayan adım varsayılanda kalır");
  });

  await test("konu başlık ve scene plan Gemini'ye alınabilir", async () => {
    stubKur(); depo.ayarlar = { saglayicilar: { konu: "gemini", baslik: "gemini", scenePlan: "gemini" } };
    esit(await saglayici.saglayiciAl("konu"), "gemini");
    esit(await saglayici.saglayiciAl("baslik"), "gemini");
    esit(await saglayici.saglayiciAl("scenePlan"), "gemini");
  });

  await test("tanınmayan sağlayıcı varsayılana düşer (bozuk ayar akışı kilitlemesin)", async () => {
    stubKur(); depo.ayarlar = { saglayicilar: { senaryo: "bozuk", kalite: "" } };
    esit(await saglayici.saglayiciAl("senaryo"), "claude");
    esit(await saglayici.saglayiciAl("kalite"), "gemini");
  });

  await test("kilitli adımlar SEBEBİYLE birlikte tanımlı", () => {
    for (const [ad, k] of Object.entries(saglayici.KILITLI_ADIMLAR)) {
      dogru(k.sebep && k.sebep.length > 10, ad + " için sebep yazılmalı (arayüzde gösteriliyor)");
      dogru(saglayici.SAGLAYICILAR.includes(k.saglayici), ad + " geçerli sağlayıcıya kilitli olmalı");
    }
  });

  await test("bilinmeyen adım hata verir", async () => {
    let hata = null;
    try { await saglayici.saglayiciAl("olmayanAdim"); } catch (e) { hata = e; }
    dogru(hata, "bilinmeyen adım sessizce varsayılana düşmemeli");
  });

  grup("saglayici — kalite kontrolü uyarısı");

  await test("aynı sağlayıcı hem yazar hem denetlerse uyarır", () => {
    const u = saglayici.kaliteUyarisi({ senaryo: "claude", kalite: "claude" });
    dogru(u && /kalite/i.test(u), "uyarı metni gelmeli");
  });

  await test("farklı sağlayıcıda uyarı yok", () => {
    esit(saglayici.kaliteUyarisi({ senaryo: "claude", kalite: "gemini" }), null);
    esit(saglayici.kaliteUyarisi({ senaryo: "gemini", kalite: "claude" }), null);
  });

  grup("telemetri — sessiz kayıt");

  await test("üretim kaydedilir ama ÇIKTININ KENDİSİ saklanmaz", async () => {
    stubKur();
    const uzunMetin = "x".repeat(5000);
    await telemetri.yaz({ adim: "senaryo", saglayici: "claude", promptSurum: "abc12345" }, uzunMetin);
    const kayitlar = await telemetri.oku();
    esit(kayitlar.length, 1);
    const k = kayitlar[0];
    esit(k.uzunluk, 5000, "uzunluk ölçülmeli");
    dogru(k.ciktiHash, "hash tutulmalı");
    dogru(k.onizleme.length <= 120, "yalnızca kısa önizleme");
    dogru(!JSON.stringify(k).includes("x".repeat(200)), "tam metin SAKLANMAMALI (storage şişer)");
  });

  await test("hata da kaydedilir — hangi konfigürasyon patlıyor sorusu için", async () => {
    stubKur();
    let firlatti = false;
    try {
      await telemetri.olc({ adim: "kalite", saglayici: "gemini" }, async () => { throw new Error("patladi"); });
    } catch (e) { firlatti = true; }
    dogru(firlatti, "olc hatayı YUTMAMALI, çağırana iletmeli");
    const k = (await telemetri.oku())[0];
    dogru(k && /patladi/.test(k.hata), "hata kaydedilmeli");
  });

  await test("telemetri yazılamazsa üretim ETKİLENMEZ", async () => {
    const eskiSet = chrome.storage.local.set;
    chrome.storage.local.set = async () => { throw new Error("storage dolu"); };
    let sonuc = null, hata = null;
    try {
      sonuc = await telemetri.olc({ adim: "senaryo" }, async () => "üretim başarılı");
    } catch (e) { hata = e; }
    chrome.storage.local.set = eskiSet;
    esit(hata, null, "telemetri hatası üretimi düşürmemeli");
    esit(sonuc, "üretim başarılı");
  });

  await test("prompt sürümü metinden türer — prompt değişince sürüm de değişir", () => {
    const a = telemetri.promptSurumu("prompt v1");
    const b = telemetri.promptSurumu("prompt v2");
    esit(telemetri.promptSurumu("prompt v1"), a, "aynı metin aynı sürüm");
    dogru(a !== b, "farklı metin farklı sürüm");
  });

  grup("çapraz sağlayıcı — bağlam sözleşmesi");

  // Bu grup, dış incelemenin yakaladığı sınıfı korur: 271 test geçerken "Gemini senaryo →
  // Claude düzeltme" bug'ı içeri girmişti, çünkü testler resolver'ı kontrol ediyordu,
  // sağlayıcılar arası BAĞLAM AKIŞINI değil.

  await test("senaryoDuzelt güncel metni parametre olarak KABUL EDER", () => {
    const src = oku("adapters", "claude.js");
    dogru(/export async function senaryoDuzelt\([^)]*guncelSenaryo/.test(src),
      "senaryoDuzelt guncelSenaryo parametresi almalı — Gemini yazdığında sohbette metin yok");
    const bas = src.indexOf("export async function senaryoDuzelt");
    const govde = src.slice(bas, bas + 1400);
    dogru(/GUNCEL_METIN/.test(govde), "metin bloğu prompta eklenmeli");
  });

  await test("düzeltme adımı seçilen sağlayıcı için güncel metni GEÇİRİR", () => {
    const bg = oku("background.js");
    const src = oku("steps", "script-step.js");
    const bas = src.indexOf("export async function duzelt");
    const govde = src.slice(bas, bas + 1800);
    dogru(oku("steps", "legacy-state.js").includes("SENARYO_DUZELTILIYOR: { adim: \"script\",      islem: \"duzelt\" }"),
      "düzeltme adım kaydında script step'e eşlenmeli");
    dogru(govde.includes('runtime.saglayiciCoz("senaryo", job)'), "düzeltme sağlayıcısı StepRuntime ile çözülmeli");
    dogru(govde.includes("saglayiciRuntime.adapter.senaryoDuzelt"), "düzeltme adapteri runtime üzerinden gelmeli");
    dogru(govde.includes("saglayiciRuntime.oturum"), "düzeltme seçilen sağlayıcının oturumunu kullanmalı");
    dogru(govde.includes("saglayiciIcinGuncelSenaryo(job, duzeltSaglayici)"),
      "script step senaryoDuzelt'e seçilen sağlayıcının güncel metnini geçirmeli");
  });

  await test("saglayiciCalistir sağlayıcıyı sonuçla birlikte döndürür (yarış koşulu)", () => {
    // Üretim sürerken operatör ayarı değiştirirse ikinci okuma farklı değer verir ve
    // Gemini sonucu Claude'a atfedilir; job.claudeOturum = null yazılıp sohbet silinir.
    const src = oku("lib", "step-runtime.js");
    dogru(/return \{ sonuc, saglayici: secilenSaglayici, runtime: saglayiciRuntime \}/.test(src),
      "saglayiciCalistir sağlayıcıyı VE çözülmüş runtime'ı sonuçla birlikte döndürmeli");
    // Çözümlemeyi bu fonksiyon YAPMAZ: çözülmüş runtime'ı alır, ikinci okuma imkânsızlaşır.
    const bas = src.indexOf("export async function saglayiciCalistir");
    const govde = src.slice(bas, src.indexOf("export function kur"));
    dogru(!govde.includes("providerRuntime.forStep("), "ölçüm sarmalayıcısı sağlayıcıyı yeniden çözmemeli");
  });

  await test("adimiCalistir ProviderRuntime'a dışarıdaki job referansını geçirir", () => {
    const bg = oku("lib", "step-runtime.js");
    const script = oku("steps", "script-step.js");
    const quality = oku("steps", "quality-step.js");
    const visual = oku("steps", "visual-step.js");
    const description = oku("steps", "description-step.js");
    const bas = bg.indexOf("async adimiCalistir");
    const govde = bg.slice(bas, bas + 900);
    dogru(/async adimiCalistir\(adim, is,/.test(govde),
      "adimiCalistir jobId yerine mevcut job nesnesini almalı");
    dogru(!govde.includes("state.bul("),
      "adimiCalistir içeride ikinci job nesnesi çekmemeli");
    dogru(govde.includes("providerRuntime.forStep(adim, is)"),
      "ProviderRuntime aynı job referansıyla kurulmalı");
    dogru(script.includes('adimiCalistir("senaryo", job,'),
      "senaryo: script step dışarıdaki job referansını geçmeli");
    dogru(quality.includes('adimiCalistir("kalite", job,'),
      "kalite: quality step dışarıdaki job referansını geçmeli");
    dogru(visual.includes("saglayiciCalistir(gorselRuntime, job,"),
      "gorselPrompt: visual step dışarıdaki job referansını geçmeli");
    dogru(description.includes('adimiCalistir("aciklama", job,'),
      "aciklama: description step dışarıdaki job referansını geçmeli");
    const render = oku("steps", "render-step.js");
    for (const adim of ["scenePlan"]) {
      dogru(render.includes(`adimiCalistir("${adim}", job,`),
        `${adim}: çağrı dışarıdaki job referansını geçmeli`);
    }
  });

  await test("konu bulma iki sağlayıcıda da tabanın altındaki listeyi kabul etmez", () => {
    for (const dosya of ["claude.js", "gemini.js"]) {
      const src = oku("adapters", dosya);
      dogru(src.includes('tamSayiDogrula(oneriler, 15, "konu")'), dosya + ": ilk konu önerisi tam 15 blok istemeli");
      dogru(src.includes('tamSayiDogrula(oneriler, 15, "yenilenen konu")'), dosya + ": yenileme de tam 15 blok istemeli");
      dogru(src.includes(`tamSayiDogrulaOrtak(liste, beklenen, ad, "${dosya.replace(".js", "")}")`),
        dosya + ": eksik cevap sağlayıcı adıyla açık hata vermeli");
    }
    // Doğrulayıcı iki sağlayıcıda ortak: lib/konu-kapsami.js
    const ortak = oku("lib", "konu-kapsami.js");
    dogru(/\$\{onek\}: \$\{ad\} cevabı eksik/.test(ortak), "ortak doğrulayıcı eksik cevapta açık hata vermeli");
    dogru(ortak.includes("export const KONU_TABAN = 12;") && ortak.includes("liste.length < taban"),
      "15'in bir iki eksiği yeniden deneme yaktırmamalı, taban altı hata vermeli");
  });

  await test("konu fikir parserı BITIS olmayan ardışık blokları tüketmeden ayırır", async () => {
    const blok = (i, bitis = false) => [
      "###FIKIR###",
      `KATEGORI: ${i <= 5 ? "BENZER" : i <= 10 ? "FARKLI" : "VIRAL"}`,
      `BASLIK: Başlık ${i}`,
      `ACIKLAMA: Açıklama ${i}`,
      `WRONG_TARGET: Yanlış odak ${i}`,
      `HERO_MECHANISM: Mekanizma ${i}`,
      `PAYOFF: Kazanım ${i}`,
      "NOVELTY: HIGH",
      "YAKIN_KAYNAK: YOK",
      `NEDEN: Neden ${i}`,
      ...(bitis ? ["###BITIS###"] : []),
    ].join("\n");
    const ardisik = Array.from({ length: 15 }, (_, i) => blok(i + 1, false)).join("\n");
    const bitisli = Array.from({ length: 15 }, (_, i) => blok(i + 1, true)).join("\n");
    const claude = await import("../yt-extension/adapters/claude.js?fikir-parser");
    const gemini = await import("../yt-extension/adapters/gemini.js?fikir-parser");
    for (const [ad, adapter] of [["claude", claude], ["gemini", gemini]]) {
      const a = adapter.fikirAyikla(ardisik);
      const b = adapter.fikirAyikla(bitisli);
      esit(a.length, 15, ad + ": ardışık FIKIR blokları tam parse edilmeli");
      esit(b.length, 15, ad + ": FIKIR + BITIS blokları tam parse edilmeli");
      esit(a[0].baslik, "Başlık 1", ad + ": ilk blok korunmalı");
      esit(a[14].baslik, "Başlık 15", ad + ": son blok korunmalı");
    }
  });

  await test("konu promptları kompakt runtime contract kullanır", () => {
    const src = oku("lib", "promptlar.js");
    const meta = 'yerTutucular: ["{topicCapsule}", "{hardAvoid}", "{softAvoid}", "{dil}"]';
    dogru(src.includes(meta), "konu prompt editöründe kısa runtime kapsülü ve hard/soft avoid görünmeli");
    dogru(src.indexOf(meta) !== src.lastIndexOf(meta), "konu yenileme de aynı kompakt contract'ı kullanmalı");
    dogru(!src.includes('yerTutucular: ["{yasak}"'), "tek yasak listesi contract'ı geri gelmemeli");
    dogru(!src.includes('yerTutucular: ["{liste}"'), "yenilemede tek liste contract'ı geri gelmemeli");
  });

  await test("konu fikirleri yeni alanları taşır ve eski alanları parse etmeye devam eder", () => {
    const prompt = oku("lib", "promptlar.js");
    for (const alan of ["KATEGORI", "BASLIK", "ACIKLAMA", "WRONG_TARGET", "HERO_MECHANISM", "PAYOFF", "NOVELTY", "YAKIN_KAYNAK", "NEDEN"]) {
      dogru(prompt.includes(alan), "konu promptu " + alan + " alanını istemeli");
    }
    dogru(/different title \+ same HERO_MECHANISM \+ same PAYOFF = NOT NOVEL/i.test(prompt), "konu promptu ana novelty kuralını taşımalı");
    // Ayrıştırıcı iki sağlayıcıda ortak: lib/konu-kapsami.js
    const src = oku("lib", "konu-kapsami.js");
    for (const alan of ["KATEGORI", "BASLIK", "ACIKLAMA", "WRONG_TARGET", "HERO_MECHANISM", "PAYOFF", "YAKIN_KAYNAK", "NEDEN", "NOVELTY"]) {
      dogru(src.includes(`al("${alan}")`), "ortak ayrıştırıcı " + alan + " alanını parse etmeli");
    }
    dogru(src.includes('al("PAYOFF") || al("VIEWER_PAYOFF")'), "eski VIEWER_PAYOFF çıktısı kabul edilmeli");
    dogru(src.includes('al("YAKIN_KAYNAK") || al("CLOSEST_PRIOR")'), "eski CLOSEST_PRIOR çıktısı kabul edilmeli");
    for (const dosya of ["claude.js", "gemini.js"]) {
      dogru(oku("adapters", dosya).includes("export const fikirAyikla = fikirAyiklaOrtak"), dosya + " ortak ayrıştırıcıyı dışa açmalı");
    }
  });

  await test("konu üretimi hard ve soft avoid listelerini ayırır", () => {
    const topic = oku("steps", "topic-step.js");
    const kapsul = oku("lib", "konu-kapsami.js");
    dogru(topic.includes("selectedGenerated") && topic.includes("previouslyProposed"), "topic-step hard/soft context alanlarını taşımalı");
    dogru(topic.includes("selectedGenerated = [...new Set(uretilenler.concat(oncekiOneriler)"), "published dışındaki seçilmiş/üretilmiş geçmiş hard avoid olmalı");
    dogru(topic.includes("previouslyProposed: gosterilen"), "yalnız ekranda gösterilip seçilmeyen fikirler soft avoid olmalı");
    dogru(kapsul.includes("PUBLISHED VIDEOS — HARD AVOID"), "published hard avoid olarak etiketlenmeli");
    dogru(kapsul.includes("SELECTED OR GENERATED TOPICS — HARD AVOID"), "seçilmiş/üretilmiş başlıklar hard avoid olmalı");
    dogru(kapsul.includes("PREVIOUSLY PROPOSED BUT NOT SELECTED — SOFT AVOID"), "seçilmeyen öneriler soft avoid olmalı");
  });

  await test("konu promptu uzun history ve policy metinlerini tekrar basmaz", () => {
    {
      const src = oku("lib", "konu-kapsami.js");
      dogru(src.includes("listele(obj.published, 40)"), "published history kompakt tutulmalı");
      dogru(src.includes("listele(obj.selectedGenerated, 40)"), "seçilmiş/üretilmiş history kompakt tutulmalı");
      dogru(src.includes("listele(obj.previouslyProposed, 30)"), "soft öneri history kompakt tutulmalı");
      dogru(!src.includes("slice(-300)"), "yüzlerce başlığı prompta taşımamalı");
    }
    const prompt = oku("lib", "promptlar.js");
    const konuBas = prompt.indexOf("  konu: {");
    const konuSon = prompt.indexOf("  konuTest:", konuBas);
    const konuBloku = prompt.slice(konuBas, konuSon);
    dogru(!konuBloku.includes("{contentTrackerPolicyBloku}"), "topic promptu full content-tracker policy'sini tekrar basmamalı");
    dogru(konuBloku.includes("Do not restate long channel policies"), "Project/stable context ayrımı açık olmalı");
  });

  await test("konu promptu 5/5/5 dağılımını ve reference ayrımını korur", () => {
    const prompt = oku("lib", "promptlar.js");
    const kapsul = oku("lib", "konu-kapsami.js");
    dogru(prompt.includes("KATEGORI 1 — BENZER (5") && prompt.includes("KATEGORI 2 — FARKLI (5") && prompt.includes("KATEGORI 3 — VIRAL (5"), "5/5/5 dağılımı promptta açık olmalı");
    // 5/5/5 HEDEF, kota degil. Eski sozlesme "her kategoride TAM OLARAK 5" diyordu; bu
    // promptun kendi "Do not output filler merely to reach 15" ve "Reject weak ideas
    // before outputting them" talimatlariyla celisiyordu: kategori kotasi katiyken zayif
    // fikri reddetmek imkansizdir, model dolgu yapmak zorunda kalir. Toplam 15 KORUNUR
    // (operatorun secenegi ve tamSayiDogrula sozlesmesi ona bagli); esneyen yalnizca
    // kategoriler arasi dagilimdir.
    dogru(prompt.includes("5/5/5 dağılımı HEDEF, kota değil"), "kategori dağılımı kota değil hedef olmalı");
    dogru(prompt.includes("Her kategoride en az 2 fikir kalsın"), "her kategori için taban korunmalı");
    dogru(prompt.includes("Toplam TAM OLARAK 15 olmalı"), "toplam 15 sözleşmesi korunmalı");
    dogru(prompt.includes("5'e ulaşmak için zayıf fikir EKLEME"), "dolgu yasağı açık olmalı");
    dogru(prompt.includes("Reference material is NOT the same thing as published channel history")
      && prompt.includes("Never present a reference video as if the channel published it"),
      "reference içerikler yayınlanmış video sayılmamalı");
    dogru(kapsul.includes("REFERENCE/PROJECT CONTENT IS NOT PUBLISHED HISTORY"), "runtime hard-rule reference ayrımını taşımalı (iki sağlayıcı da ortak kapsülü kullanır)");
  });

  await test("mekanizma geçmişi konu promptuna VERİ olarak taşınır", async () => {
    // Konu promptu "different title + same HERO_MECHANISM + same PAYOFF = NOT NOVEL"
    // kuralini bastan beri soyluyordu, ama runtime yalnizca BASLIK listesi veriyordu:
    // model mekanizmayi baslitan tahmin etmek zorundaydi. Secilen fikir job uzerinde
    // secilen_konu.heroMechanism + payoff ile duruyor; veri depoda hazirdi, okunmuyordu.
    const topic = oku("steps", "topic-step.js");
    dogru(/function mekanizmaGecmisi\(/.test(topic), "topic-step mekanizma geçmişini toplamalı");
    dogru(topic.includes("j.secilen_konu"), "geçmiş seçilen konudan okunmalı (depodaki gerçek veri)");
    dogru(topic.includes("usedMechanisms"), "mekanizma geçmişi topicContext'e girmeli");
    esit((topic.match(/usedMechanisms,/g) || []).length, 2,
      "ilk üretim ve ↻ yenileme aynı geçmişi almalı");

    // Kapsül TEK yerde (lib/konu-kapsami.js); iki adapter de oradan alır. Kopya tutulduğu
    // dönemde bir kural birine eklenip diğerine unutulabiliyordu.
    const ortak = oku("lib", "konu-kapsami.js");
    dogru(/export function mekanizmaSatirlari\(/.test(ortak), "ortak modül mekanizma satırlarını üretmeli");
    dogru(ortak.includes("USED HERO MECHANISM + PAYOFF PAIRS — HARD AVOID"), "mekanizma çiftleri hard avoid bloğunda olmalı");
    dogru(ortak.includes("kayitlar.slice(0, 40)"), "mekanizma listesi kompakt kalmalı");
    dogru(ortak.includes("If that list is empty, judge novelty from the titles only"),
      "liste boşken uydurma mekanizma geçmişi iddia edilmemeli");
    for (const dosya of ["claude.js", "gemini.js"]) {
      const src = oku("adapters", dosya);
      dogru(src.includes('from "../lib/konu-kapsami.js"'), dosya + " kapsülü ortak modülden almalı");
      dogru(!/function mekanizmaSatirlari\(/.test(src), dosya + " kendi kopyasını tutmamalı");
    }
  });

  await test("kanıt uygunluğu konu seçiminde sorulur ve parse edilir", async () => {
    // Kanit uygunlugu gorulmezse EN SON patlar: fikir diger sekiz kriteri gecer, sonra
    // Evidence Pack asamasinda oluru ve arastirma butcesi zaten harcanmis olur.
    const prompt = oku("lib", "promptlar.js");
    dogru(prompt.includes("EVIDENCE FEASIBILITY"), "konu promptunda kanıt uygunluğu kriteri olmalı");
    dogru(prompt.includes("KANIT_UYGUNLUGU: GUCLU | ORTA | ZAYIF"), "çıktı sözleşmesinde alan olmalı");
    dogru(prompt.includes("Do NOT research anything here and do NOT cite sources"),
      "konu adımı araştırma yapmamalı — kaynak uydurmanın kapısı budur");

    const blok = [
      "###FIKIR###",
      "KATEGORI: BENZER",
      "BASLIK: Test başlık",
      "ACIKLAMA: Açıklama",
      "WRONG_TARGET: Yanlış hedef",
      "HERO_MECHANISM: Mekanizma",
      "PAYOFF: Kazanım",
      "NOVELTY: HIGH",
      "KANIT_UYGUNLUGU: ORTA — kılavuz var ama doğrudan outcome verisi zayıf",
      "YAKIN_KAYNAK: YOK",
      "NEDEN: Neden",
      "###BITIS###",
    ].join("\n");
    for (const dosya of ["claude.js", "gemini.js"]) {
      const adapter = await import("../yt-extension/adapters/" + dosya + "?kanit-uygunluk");
      const [fikir] = adapter.fikirAyikla(blok);
      dogru(fikir.kanitUygunlugu.startsWith("ORTA"), dosya + ": kanıt uygunluğu parse edilmeli");
      esit(fikir.heroMechanism, "Mekanizma", dosya + ": mevcut alanlar bozulmamalı");
    }
  });

  await test("günlük karar kriteri konu seçiminde sorulur, zorlanmaz ve parse edilir", async () => {
    // Rakip kanallarda (48 olgun video) izleyicinin her gün verdiği bir karara dayanan
    // başlıkların medyan izlenmesi ~5 kat yüksekti (korelasyon). Kanalın "yanlış hedef ->
    // mekanizma" yapısı ise bilerek anlama konularına itiyordu. Kriter mekanizmayı
    // değiştirmez, kararı başlığa ve vaade taşır.
    const prompt = oku("lib", "promptlar.js");
    const konuBas = prompt.indexOf("  konu: {");
    const konuSon = prompt.indexOf("  konuTest:", konuBas);
    const konuBloku = prompt.slice(konuBas, konuSon);
    const yenileBas = prompt.indexOf("  konuYenile: {");
    const yenileBloku = prompt.slice(yenileBas, prompt.indexOf("\n  },", yenileBas));

    dogru(konuBloku.includes("EVERYDAY DECISION"), "konu promptunda kriter olmali");
    dogru(konuBloku.includes("FRAME, DO NOT REPLACE"), "mekanizma motor olarak kalmali");
    dogru(konuBloku.includes("Never force one"), "karar zorlanmamali — kota degil yon");
    dogru(konuBloku.includes("GUNLUK_KARAR: (izleyicinin"), "konu cikti sozlesmesinde alan olmali");
    dogru(konuBloku.includes("18. Do roughly half of the ideas carry a real everyday decision"), "oz kontrolde olmali");
    dogru(yenileBloku.includes("GUNLUK KARAR:") && yenileBloku.includes("GUNLUK_KARAR: ("), "yenileme promptu da ayni kriteri tasimali");
    dogru(yenileBloku.includes("asla zorlama"), "yenilemede de zorlama yasagi olmali");

    // Konu varsayilani kanal kimligi tasimaz: kriter genel ornekle yazilir.
    const kriter = konuBloku.slice(konuBloku.indexOf("EVERYDAY DECISION"), konuBloku.indexOf("DEPTH", konuBloku.indexOf("EVERYDAY DECISION")));
    for (const kelime of ["doctor", "patient", "symptom", "medication", "senior", "heart", "bladder"]) {
      dogru(!kriter.toLowerCase().includes(kelime), "kriter alan kelimesi tasimamali: " + kelime);
    }

    const blok = ["###FIKIR###", "KATEGORI: BENZER", "BASLIK: Test", "ACIKLAMA: A", "WRONG_TARGET: W", "HERO_MECHANISM: M",
      "PAYOFF: P", "NOVELTY: HIGH", "KANIT_UYGUNLUGU: ORTA — gerekce", "GUNLUK_KARAR: Suyu aksam ne zaman birakmali", "YAKIN_KAYNAK: YOK", "NEDEN: N", "###BITIS###"].join("\n");
    for (const dosya of ["claude.js", "gemini.js"]) {
      const adapter = await import("../yt-extension/adapters/" + dosya + "?gunluk-karar");
      const [fikir] = adapter.fikirAyikla(blok);
      esit(fikir.gunlukKarar, "Suyu aksam ne zaman birakmali", dosya + ": gunluk karar parse edilmeli");
      esit(fikir.kanitUygunlugu.slice(0, 4), "ORTA", dosya + ": onceki alanlar bozulmamali");
    }
    dogru(oku("dashboard", "dashboard.js").includes("idea.gunlukKarar"), "panel gunluk karari gostermeli");
  });

  await test("seçilmeyen konu önerileri kalıcı hard-ban listesine yazılmaz", () => {
    const topic = oku("steps", "topic-step.js");
    const background = oku("background.js");
    dogru(!/state\.onerileriEkle/.test(topic), "topic-step önerilen 15 fikri kalıcı geçmişe yazmamalı");
    dogru(/state\.onerileriEkle\(\[j\.secilen_konu\.baslik \|\| j\.secilen_konu\]/.test(background),
      "yalnız operatörün seçtiği konu kalıcı geçmişe eklenmeli");
  });

  await test("scene plan düzeltme turu GÖREVİN TAMAMINI tekrar gönderir", () => {
    // Gemini'de sohbet zinciri yok: yalnızca "bunu düzelt" demek, kuralları görmeden
    // düzeltme yazdırmak demekti.
    const src = oku("lib", "sahneplan.js");
    dogru(/\$\{anaIstek\}\s*\n\s*\n---\s*\nYOUR PREVIOUS OUTPUT WAS INVALID/.test(src),
      "düzeltme isteği anaIstek'i yeniden içermeli");
  });

  await test("sahne planına giden görsel özeti kalıbı atıp DİYAGRAMI tutar", async () => {
    // Eski hal ham promptu 80 karaktere kırpıyordu; o 80 karakterin çoğu her promptta AYNI
    // olan iskeletti ("Worn dark chalkboard, <kadraj>."), yani model eşleştirmeyi neredeyse
    // yalnızca etikete bakarak yapıyordu. Senkronu asıl sınırlayan yerlerden biri buydu.
    const { gorselOzeti } = await import("../yt-extension/lib/sahneplan.js");
    const ham = "[retina kesiti] Worn dark chalkboard, full-frame close-up of the board. "
      + "Cross-section of the human eye in white chalk, the macula highlighted in light blue. "
      + 'Bold block chalk capitals read "THE PART THAT FAILS FIRST". '
      + "Three chalk colours only, clean confident linework, even classroom light, slight vignette.";
    const ozet = gorselOzeti(ham);
    dogru(ozet.startsWith("[retina kesiti]"), "etiket korunmalı");
    dogru(ozet.includes("macula"), "diyagramın kendisi özete girmeli");
    dogru(!/three chalk colours/i.test(ozet), "sabit kuyruk atılmalı");
    dogru(!/worn dark chalkboard/i.test(ozet), "her promptta aynı olan zemin cümlesi atılmalı");
    // Yeni prompt sürümünün kuyruğu farklı; ikisi de tanınmalı yoksa özet yine kalıpla dolar.
    const yeni = "[mide kesiti] (B) Worn dark chalkboard, tight crop on one diagram. Labelled "
      + "cross-section of the stomach wall, the inflamed lining marked in light blue. "
      + 'Bold block chalk capitals read "THIS IS WHERE IT STARTS". '
      + "White and light-blue chalk, clean confident linework with engraving-like hatching, even classroom light.";
    const ozet2 = gorselOzeti(yeni);
    dogru(ozet2.includes("stomach"), "yeni kalıpta da diyagram korunmalı");
    dogru(!/white and light-blue chalk/i.test(ozet2), "yeni sabit kuyruk da atılmalı");
    // Kalıp tutmazsa (operatör promptu değiştirmiş olabilir) hiçbir şey silinmez.
    const yabanci = "x".repeat(400);
    dogru(gorselOzeti(yabanci).length <= 201, "tanınmayan prompt yalnızca uzunluktan kırpılmalı");
  });

  await test("çapa ve LLM yolu AYNI plan biçimini döndürür", async () => {
    // Gerçek hata: çapa yolu düz [[bas,son]] dizisi döndürüyordu. Helper scenePlanGecerli()
    // içinde scenePlan.plan'ın dizi olmasına ve her kalemde imageIndex bulunmasına bakıyor;
    // düz dizide .plan yok → plan SESSİZCE reddedilip V2a'ya düşüyordu. Çapa doğru
    // hesaplanıyor ama hiç uygulanmıyordu ve hiçbir yerde hata görünmüyordu.
    const { scenePlanUret } = await import("../yt-extension/lib/sahneplan.js");
    const srt = Array.from({ length: 12 }, (_, i) => {
      const z = (s) => new Date(s * 1000).toISOString().substr(11, 12).replace(".", ",");
      return `${i + 1}\n${z(i * 8)} --> ${z(i * 8 + 7)}\nbolum ${i} burada anlatiliyor\n`;
    }).join("\n");
    const promptlar = Array.from({ length: 4 }, (_, i) => `[s${i}] (B) Worn dark chalkboard, close-up. ${"d".repeat(40)}.`);
    const capalar = ["bolum 0 burada anlatiliyor", "bolum 3 burada anlatiliyor", "bolum 6 burada anlatiliyor", "bolum 9 burada anlatiliyor"];

    const bicimDogrula = (r, etiket) => {
      dogru(!!r.plan, `${etiket}: plan üretilmeli`);
      esit(r.plan.scenePlanVersion, 1, `${etiket}: scenePlanVersion 1 olmalı`);
      dogru(Array.isArray(r.plan.plan), `${etiket}: plan.plan dizi olmalı`);
      esit(r.plan.plan.length, 4, `${etiket}: dört kalem`);
      r.plan.plan.forEach((p, i) => {
        esit(p.imageIndex, i, `${etiket}: imageIndex ${i}`);
        dogru(Number.isInteger(p.cueStart) && Number.isInteger(p.cueEnd), `${etiket}: cueStart/cueEnd tamsayı`);
      });
    };

    const capaSonuc = await scenePlanUret(srt, promptlar, async () => { throw new Error("çapa varken LLM'e sorulmamalı"); }, capalar);
    esit(capaSonuc.kaynak, "capa", "çapa yolu kullanılmalı");
    bicimDogrula(capaSonuc, "çapa");
    esit(capaSonuc.plan.plan[1].cueStart, 3, "çapa gösterdiği cue'ya oturmalı");

    const llmSonuc = await scenePlanUret(srt, promptlar, async () => ({ metin: "[[0,3],[3,6],[6,9],[9,12]]", oturum: null }));
    esit(llmSonuc.kaynak, "llm", "çapa yokken LLM yoluna düşmeli");
    bicimDogrula(llmSonuc, "llm");
  });

  await test("çapa yolu plan kuramazsa LLM hatasında bile kaç çapa çözüldüğü döner", async () => {
    const { scenePlanUret } = await import("../yt-extension/lib/sahneplan.js");
    const srt = Array.from({ length: 20 }, (_, i) => {
      const z = (s) => new Date(s * 1000).toISOString().substr(11, 12).replace(".", ",");
      return `${i + 1}\n${z(i * 6)} --> ${z(i * 6 + 5)}\nbolum ${i} burada anlatiliyor\n`;
    }).join("\n");
    const promptlar = Array.from({ length: 4 }, (_, i) => `[s${i}] ${"gorsel ".repeat(20)}`);
    const capalar = ["bolum 0 burada anlatiliyor", "hic yok bir", "hic yok iki", "hic yok uc"];
    const r = await scenePlanUret(srt, promptlar, async () => { throw new Error("claude: HTTP 404"); }, capalar);
    esit(r.plan, null, "LLM de patlayınca plan null kalmalı");
    dogru(/\(1\/4\)/.test(r.capaNeden || ""), "çözülen çapa sayısı kaybolmamalı: " + r.capaNeden);
    dogru(/HTTP 404/.test(r.hata), "asıl LLM hatası korunmalı");
  });

  await test("sahne planı zaman aşımı planlayıcının içinde: süre dolunca ikinci deneme açılmaz, adapter kalan süreyi alır", async () => {
    const { scenePlanUret } = await import("../yt-extension/lib/sahneplan.js");
    const srt = Array.from({ length: 12 }, (_, i) => {
      const z = (s) => new Date(s * 1000).toISOString().substr(11, 12).replace(".", ",");
      return `${i + 1}\n${z(i * 6)} --> ${z(i * 6 + 5)}\nbolum ${i} burada anlatiliyor\n`;
    }).join("\n");
    const promptlar = Array.from({ length: 2 }, (_, i) => `[s${i}] ${"gorsel ".repeat(20)}`);
    const cagrilar = [];
    const t0 = Date.now();
    const r = await scenePlanUret(srt, promptlar, (_istek, _oturum, ek) => {
      cagrilar.push(ek);
      return new Promise(() => {}); // hiç cevap gelmiyor
    }, null, { zamanAsimiMs: 120 });
    dogru(Date.now() - t0 < 2000, "süre dolunca beklemeden dönmeli");
    esit(r.plan, null);
    dogru(/zaman aşımı/.test(r.hata), "sebep zaman aşımı olmalı: " + r.hata);
    esit(cagrilar.length, 1, "süre dolduktan sonra ikinci deneme açılmamalı");
    dogru(cagrilar[0] && Number(cagrilar[0].timeoutMs) > 0 && cagrilar[0].timeoutMs <= 120, "adapter kalan süreyi almalı (isteği kendisi iptal etsin)");
    // Zaman aşımı verilmezse eski davranış: sınırsız, üçüncü argüman boş.
    const hizli = await scenePlanUret(srt, promptlar, async (_i, _o, ek) => { cagrilar.push(ek); return { metin: "[[0,6],[6,12]]", oturum: null }; }, null);
    esit(hizli.kaynak, "llm");
    esit(cagrilar[1], {}, "bütçesiz çağrıda timeoutMs gönderilmemeli");
  });

  await test("render adımı sahne planı bütçesini planlayıcıya verir; kendi Promise.race'i kalmadı", () => {
    const render = oku("steps", "render-step.js");
    dogru(!render.includes("Promise.race(["), "kaybeden isteği arkada bırakan yarış kalmamalı");
    dogru(render.includes("zamanAsimiMs: SAHNE_PLANI_ZAMAN_ASIMI_MS"), "bütçe planlayıcıya seçenek olarak gitmeli");
    for (const dosya of ["claude.js", "gemini.js"]) {
      const src = oku("adapters", dosya);
      dogru(/scenePlanUret\([\s\S]*?ek && ek\.timeoutMs/.test(src), dosya + ": sahne planı çağrısı kalan süreyi gonder'e taşımalı");
      dogru(src.includes("new AbortController()") && src.includes("signal: denetleyici.signal"), dosya + ": süre dolunca sayfadaki istek gerçekten iptal edilmeli");
    }
  });

  await test("research artifact'ı TEK yerde doğrulanır: adımda, adapterda değil", () => {
    for (const dosya of ["claude.js", "gemini.js"]) {
      const src = oku("adapters", dosya);
      const bas = src.indexOf("export async function researchYap");
      const blok = src.slice(bas, src.indexOf("\n}", bas));
      dogru(bas > 0 && !blok.includes("researchDogrula"), dosya + ": researchYap doğrulamayı tekrar etmemeli");
      dogru(blok.includes('jsonAyikla(') && blok.includes('"research"'), dosya + ": researchYap ham JSON'u ayrıştırıp döndürmeli");
    }
    const adim = oku("steps", "research-step.js");
    dogru(adim.includes("calistir: async (_s, _ctx, sr) => content.researchDogrula(") && adim.includes("job.research = sonuc;"),
      "doğrulama research-step'te, ÖLÇÜLEN çağrının içinde olmalı (hatası telemetriye düşsün)");
  });

  await test("prompt hedefi yönlendirmeden okunur, statik metadata'dan değil", () => {
    dogru(!/hedef:\s*"(Claude|Gemini)"/.test(oku("lib", "promptlar.js")),
      "prompt şablonlarında statik hedef kalmamalı");
    dogru(oku("dashboard", "dashboard.js").includes("promptHedefi"),
      "Prompt Merkezi gerçek yönlendirmeyi göstermeli");
  });

  await test("format tek kaynaktan okunur", () => {
    const c = oku("adapters", "claude.js");
    dogru(c.includes('from "../lib/format.js"'), "claude.js ortak format modülünü kullanmalı");
    dogru(!/^const VARSAYILAN = \{[\s\S]*?kelimeMin/m.test(c), "claude.js kendi format kopyasını tutmamalı");
  });

  await test("görsel promptları sağlayıcıdan seçilebilir — referans kanal klasöründen gelir", async () => {
    // Stil referansı artık claude.ai projesinde varsayılmıyor; aktif kanal klasöründen Flow'a
    // gidiyor. Bu yüzden görsel prompt adımı Claude'a kilitlenirse kanal taşınabilirliğini
    // korumak yerine gereksiz sağlayıcı bağı oluşturur.
    stubKur(); depo.ayarlar = { saglayicilar: { gorselPrompt: "gemini" } };
    esit(await saglayici.saglayiciAl("gorselPrompt"), "gemini", "ayar görünür biçimde uygulanmalı");
    dogru(saglayici.ADIMLAR.gorselPrompt, "değiştirilebilir listede olmalı");
    dogru(!saglayici.KILITLI_ADIMLAR.gorselPrompt, "kilitli listede olmamalı");
  });

  await test("kilitli adımlar varsa gerekçesiyle tanımlanır", () => {
    for (const [adim, tanim] of Object.entries(saglayici.KILITLI_ADIMLAR)) {
      dogru(tanim.saglayici, adim + " kilitli sağlayıcı tanımlamalı");
      dogru(tanim.sebep, adim + " kilit sebebi tanımlamalı");
    }
  });

  await test("telemetri imzası sağlayıcı sarmalayıcısını da içerir", () => {
    // Sarmalayıcı Prompt Merkezi şablonunda GÖRÜNMEZ ama isteğe girer. İmzaya girmezse
    // biri sarmalayıcıyı değiştirdiğinde "aynı sürüm" görünür, çıktı farklı olur.
    dogru(saglayici.sarmalayiciImzasi("gemini", "gorselPrompt"), "bilinen sarmalayıcı imza döndürmeli");
    esit(saglayici.sarmalayiciImzasi("claude", "senaryo"), "", "sarmalayıcısı olmayan boş döner");
  });

  await test("model telemetriye giriyor — deney birimi provider+model+prompt", async () => {
    stubKur(); depo.ayarlar = { claude: { model: "claude-opus-5" } };
    esit(await saglayici.modelAl("claude"), "claude-opus-5");
    stubKur();
    esit(await saglayici.modelAl("claude"), "claude-sonnet-5", "ayar yoksa varsayılan model");
    dogru((await saglayici.modelAl("gemini")).length > 0, "gemini için de bir değer dönmeli");
    dogru(oku("lib", "step-runtime.js").includes("model,"), "saglayiciCalistir modeli telemetriye geçirmeli");
  });

  await test("StepRuntime eksik bağımlılıkla kurulmaz, kurulduktan sonra değişmez", async () => {
    const stepRuntime = await import("../yt-extension/lib/step-runtime.js");
    const temel = {
      state: { ayarlar: async () => ({}), kaydet: async () => {} },
      opBasla: async () => {}, opBitir: async () => {},
      blobIndir: async () => {}, onayKapisi: async () => true, sonrakiDurum: (j, h) => h,
    };
    await patlar(async () => stepRuntime.kur({ ...temel, state: null }), /state eksik/, "state zorunlu");
    await patlar(async () => stepRuntime.kur({ ...temel, opBasla: null }), /opBasla eksik/, "ücretli işlem izi zorunlu");

    const rt = stepRuntime.kur(temel);
    esit(rt.zamanlama.sesPollAralikMs, stepRuntime.ZAMANLAMA.sesPollAralikMs, "bütçe tek kaynaktan gelmeli");
    // Adımlar aynı referansı paylaşıyor: biri nesneyi değiştirirse diğerleri etkilenir.
    try { rt.state = null; } catch (e) { /* strict modda atar */ }
    dogru(rt.state !== null, "yürütme nesnesi değişmez olmalı");

    // Eksik alan çağrı yerinde değil ADIMIN içinde patlamalı.
    patlar(() => stepRuntime.gerekli(null, ["state"]), /step runtime eksik/, "boş runtime reddedilmeli");
    patlar(() => stepRuntime.gerekli({}, ["blobIndir"]), /blobIndir eksik/, "eksik alan adı söylenmeli");
  });

  await test("kalite durumu metni sağlayıcıya göre değişir", () => {
    const src = oku("dashboard", "dashboard.js");
    dogru(src.includes("{saglayici} editör incelemesinde"), "metin yer tutucu kullanmalı");
    dogru(/replace\("\{saglayici\}"/.test(src), "yer tutucu çalışma anında doldurulmalı");
  });

  await test("scene plan telemetride prompt sürümü TAŞIR", () => {
    dogru(oku("lib", "sahneplan.js").includes("PROMPT_IMZASI"),
      "koda gömülü prompt imza dışa açmalı");
    dogru(oku("steps", "render-step.js").includes("PROMPT_IMZASI"),
      "scene plan çağrısı imzayı telemetriye geçirmeli");
  });

  await test("kayıt sayısı sınırlı — storage sınırsız büyümez", async () => {
    stubKur();
    for (let i = 0; i < 520; i++) await telemetri.yaz({ adim: "t" + i }, "x");
    const kayitlar = await telemetri.oku();
    dogru(kayitlar.length <= 500, "üst sınır uygulanmalı, bulundu: " + kayitlar.length);
    esit(kayitlar[kayitlar.length - 1].adim, "t519", "en yeni kayıt korunmalı");
  });

  grup("konu — açık teaser");

  // V8 izleyiciye "sol/sağ kol farkı" sözü verdi; sonraki 15 fikrin hiçbiri onu kapatmadı çünkü
  // konu adımı teaser ledger'ını hiç görmüyordu.
  await test("açık teaser konu kapsülüne girer, ilk BENZER fikir onu kapatır", async () => {
    const fs = await import("node:fs");
    const { acikTeaserlar } = await import("../yt-extension/steps/topic-step.js");
    const format = JSON.parse(fs.readFileSync("kanallar/dr-ernest-clyde/ayarlar.json", "utf8")).format;
    const acik = acikTeaserlar({ format });
    dogru(acik.some((t) => t.id === "T13"), "en yeni teaser (T13) profilde açık");
    dogru(!acik.some((t) => t.id === "T12"), "üretimdeki teaser (T12) konu önerisine yeniden girmez");
    dogru(!acikTeaserlar({ format: { acikTeaserlar: [{ id: "X", vaat: "v", durum: "CLOSED" }] } }).length, "kapanan teaser girmez");
    const kod = fs.readFileSync("yt-extension/lib/konu-kapsami.js", "utf8");
    dogru(kod.includes("OPEN TEASERS — PROMISES THIS CHANNEL ALREADY MADE") && kod.includes("The FIRST BENZER idea MUST close the newest open teaser"), "ortak konu kapsülü açık teaser bloğunu taşımalı");
    const adim = fs.readFileSync("yt-extension/steps/topic-step.js", "utf8");
    esit((adim.match(/openTeasers: acikTeaserlar\(ctx\)/g) || []).length, 2, "konu bulma + yenile");
  });

  await test("fikir açıklaması format değil konu anlatır", async () => {
    const { VARSAYILAN } = await import("../yt-extension/lib/promptlar.js");
    dogru(VARSAYILAN.konu.metin.includes("format ya da video türü yazma"));
  });
}

