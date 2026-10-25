// Ayrıştırıcı testleri — ÜRETİM KODUNU import eder (lib/parsers.js).
// Önceden mantık buraya kopyalanmıştı; üretim kodu değişince testler yeşil kalabiliyordu.

import { test, grup, esit, dogru, patlar } from "./yardimci.js";
import {
  gorselPromptlariAyristir,
  flowSonuclariniEslestir,
  vttToSrt,
  srtCueSayisi,
  srtCuelerAyistir,
  kelimeZamanlariSrtden,
  mikroSrtToNormalSrt,
  yapisikKelimeleriAyir,
  aciklamaTutarlilik,
  bolumleriOtur,
  metniParcala,
  srtBirlestir,
  kelimeZamanlariKaydir,
  baslikOnerileriAyristir,
  gorselCapaListesiAyristir,
  scenePlanDogrula,
  scenePlanOnar,
  scenePlanDuzelt,
  SCENE_MIN_KLIP,
  SCENE_MAX_KAT
} from "../yt-extension/lib/parsers.js";

const uzun = (n) => "sahne aciklamasi metni ornegi " + n;

export default async function calistir() {
  grup("başlık etiketleri — kanal dili bağımsızlığı");

  // "_DE" bir DİL değil ALAN ADI: "kanalın dilindeki başlık". Kanal Almanca dışına
  // çıkınca etiket yanıltıcı oluyordu. Promptlar artık _KANAL kullanıyor ama operatörün
  // Prompt Merkezi'nde kayıtlı ESKİ şablonları hâlâ _DE yazıyor olabilir; ikisi de
  // ayrıştırılmazsa başlık önerileri sessizce boş gelir.
  await test("_KANAL ve _DE etiketlerinin ikisi de ayrıştırılır", () => {
    const blok = (etiket) => `### ONERI_1 ###
KAYNAK: test
BASLIK_${etiket}: Kanal dilindeki başlık
BASLIK_EN: English title
KAPAK1_${etiket}: Kapak bir
KAPAK1_EN: Cover one
### BITIS ###`;
    for (const etiket of ["KANAL", "DE"]) {
      const r = baslikOnerileriAyristir(blok(etiket));
      dogru(r.length === 1, etiket + ": tek öneri çıkmalı, çıkan " + r.length);
      esit(r[0].baslikDe, "Kanal dilindeki başlık", etiket + ": başlık");
      esit(r[0].baslikEn, "English title", etiket + ": İngilizce başlık");
      esit(r[0].kapaklar[0].de, "Kapak bir", etiket + ": kapak");
    }
  });

  grup("claude — görsel prompt ayrıştırma (fail-closed)");

  await test("numaralı satırlar ayrıştırılır", () => {
    const metin = Array.from({ length: 10 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    esit(gorselPromptlariAyristir(metin, 10).length, 10);
  });

  // Üretimde 112 karenin hepsi "Label {wide establishing shot, high angle}." biçiminde geldi;
  // parantezler Flow'a gidince kareye yazı olarak basılabilir.
  await test("şablon parantezleri Flow promptuna gitmez, ekran metni korunur", () => {
    const metin = `1. Exam room shot {wide establishing shot, high angle}. An older adult sits in a chair. lettering reads "IT IS {9:14} NOW" placed right. ‖ It is 9:14`;
    const [p] = gorselPromptlariAyristir(metin, 1);
    esit(p, `Exam room shot, wide establishing shot, high angle. An older adult sits in a chair. lettering reads "IT IS {9:14} NOW" placed right.`);
    const [q] = gorselPromptlariAyristir(`1. [cuff close] (C) tight close-up {}. ${"x".repeat(30)}`, 1);
    dogru(!/[[\]]/.test(q) && !q.includes("{}"), "köşeli ve boş parantez kalmamalı: " + q);
    const [r] = gorselPromptlariAyristir(`1. Correct posture {hyper-detailed illustration, full figure}. An older adult sits with back supported.`, 1);
    // Stil kelimesi temizliği parser işi DEĞİL (kanala özel, gorselKurallari yakalar): yalnız işaret kalkar.
    esit(r, "Correct posture, hyper-detailed illustration, full figure. An older adult sits with back supported.");
  });

  await test("çapa prompttan AYRILIR — Flow'a gitmez, hizalama korunur", async () => {
    const { gorselCapalariAyristir, capayiCueyeEsle, capaPlaniKur } = await import("../yt-extension/lib/parsers.js");
    const metin = [
      `1. [acilis] (H) Worn dark chalkboard, wide shot. ${"x".repeat(40)}. ‖ Saat sabahın yedisi`,
      `2. [grafik] (E) Worn dark chalkboard, close-up. ${"y".repeat(40)}. ‖ efor gerektiren anlarda daha fazla`,
      `3. [walter] (F) Worn dark chalkboard, tight crop. ${"z".repeat(40)}. ‖ Hastam Walterı hatırlıyorum`,
    ].join("\n");
    const p = gorselPromptlariAyristir(metin, 3);
    esit(p.length, 3, "üç prompt");
    dogru(!p.some((x) => x.includes("‖")), "çapa ayracı prompt metninde kalmamalı");
    dogru(!p[2].includes("Hastam"), "çapa metni Flow promptuna sızmamalı");
    const c = gorselCapalariAyristir(metin);
    esit(c.length, 3, "çapa listesi prompt listesiyle aynı uzunlukta olmalı");
    esit(c[2], "Hastam Walterı hatırlıyorum");

    // Çapası olmayan satır listeyi KISALTMAMALI, yoksa sonraki her görsel bir kayar.
    const eksik = `1. [a] (H) ${"q".repeat(40)}\n2. [b] (E) ${"w".repeat(40)}. ‖ ikinci cümle burada`;
    const ce = gorselCapalariAyristir(eksik);
    esit(ce.length, 2, "çapasız satır da yerini korumalı");
    esit(ce[0], "", "çapasız satır boş string olmalı");
  });

  await test("çapa çoğaltma boş çapayı korur — indeks hizası kaymaz", async () => {
    const { flowCapalariniCogalt } = await import("../yt-extension/steps/visual-step.js");
    const sonuc = flowCapalariniCogalt(["ilk alıntı", "", "son alıntı"], 2);
    esit(sonuc.length, 6, "x2 sonrası çapa listesi prompt listesiyle aynı uzunlukta kalmalı");
    esit(sonuc[2], "", "boş çapa filtrelenmemeli");
    esit(sonuc[3], "", "boş çapanın ikinci kopyası da korunmalı");
    esit(sonuc[4], "son alıntı", "sonraki çapa bir önceki boşluk yüzünden kaymamalı");
  });

  await test("yalnız çapa listesi promptları değiştirmeden ayrıştırılır", () => {
    const sade = gorselCapaListesiAyristir("1. ilk doğru alıntı burada\n2. ikinci doğru alıntı burada", 2);
    esit(sade.join("|"), "ilk doğru alıntı burada|ikinci doğru alıntı burada");
    const eskiFormat = gorselCapaListesiAyristir("1. prompt metni ‖ gerçek çapa burada\n2. başka prompt ‖ ikinci gerçek çapa", 2);
    esit(eskiFormat.join("|"), "gerçek çapa burada|ikinci gerçek çapa");
    patlar(() => gorselCapaListesiAyristir("1. tek alıntı", 2), /eksik/);
  });

  await test("çapa cue sınırını aşsa da bulunur, plan LLM'siz kurulur", async () => {
    const { capayiCueyeEsle, capaPlaniKur } = await import("../yt-extension/lib/parsers.js");
    // 12 cue, her biri 6 sn → 72 sn. Çapa 2. ve 3. cue'ya BÖLÜNMÜŞ bir cümle.
    const cueler = Array.from({ length: 12 }, (_, i) => ({ start: i * 6, end: i * 6 + 5.5, metin: `cumle ${i} devam ediyor` }));
    cueler[4].metin = "Hastam Walterı";
    cueler[5].metin = "hatırlıyorum, altmış dört yaşındaydı";
    esit(capayiCueyeEsle("Hastam Walterı hatırlıyorum altmış dört", cueler), 4,
      "cue sınırını aşan alıntı ilk cue'ya bağlanmalı");
    esit(capayiCueyeEsle("burada olmayan bir cümle tamamen", cueler), -1, "bulunmayan çapa -1 dönmeli");

    // Çapalar en az 3 kelime olmalı: daha kısası metinde birden çok yerde geçip yanlış
    // kareyi yanlış cümleye bağlar. Prompt zaten 5-8 kelime istiyor.
    esit(capayiCueyeEsle("cumle 3", cueler), -1, "iki kelimelik çapa kabul edilmemeli");
    const capalar = ["cumle 0 devam ediyor", "cumle 3 devam ediyor", "Hastam Walterı hatırlıyorum", "cumle 8 devam ediyor"];
    const r = capaPlaniKur(capalar, cueler, 4);
    dogru(!!r, "çapa planı kurulmalı");
    esit(r.plan[0][0], 0, "ilk görsel cue 0'dan başlar");
    esit(r.plan[2][0], 4, "Walter karesi çapanın gösterdiği cue'ya oturmalı");
    esit(r.plan[3][1], 12, "son görsel son cue'da bitmeli");
  });

  await test("süreyi tutmayan çapalar planı LLM'e düşürmez — en az kaymayla sığdırılır", async () => {
    const { capaPlaniKur, scenePlanDogrula } = await import("../yt-extension/lib/parsers.js");
    // 928 sn, 400 cue (~2.3 sn). 97 kare. Çapalar eşit değil: kancada 2 cue arayla sıkışık
    // (MIN 4.5 sn altı), ortada bir yerde 12 cue'luk (~28 sn, MAX üstü) boşluk.
    const C = 400, N = 97, adim = 928 / C;
    const cueler = Array.from({ length: C }, (_, i) => ({ start: i * adim, end: (i + 1) * adim - 0.1, metin: `kelime${i} ifade${i} cumle${i} burada` }));
    const hedef = [];
    let c = 0;
    for (let k = 0; k < N; k++) { hedef.push(c); c += k < 10 ? 1 : k === 50 ? 12 : 4; }
    const capalar = hedef.map((i) => `kelime${i} ifade${i} cumle${i}`);
    const bas = Date.now();
    const r = capaPlaniKur(capalar, cueler, N);
    dogru(Date.now() - bas < 2000, "97 kare / 400 cue hızlı çözülmeli");
    dogru(!!r, "çapa planı kurulmalı: " + capaPlaniKur.sonHata);
    dogru(scenePlanDogrula(r.plan, cueler, N).gecerli, "plan süre kurallarını tutmalı");
    const yerinde = r.plan.filter((p, k) => p[0] === hedef[k]).length;
    dogru(yerinde >= 60, `karelerin çoğu çapasında kalmalı (${yerinde}/${N})`);
  });

  await test("çapa yolu tutmazsa nedeni ayrı ayrı söylenir", async () => {
    const { capaTeshis } = await import("../yt-extension/lib/parsers.js");
    const cueler = Array.from({ length: 10 }, (_, i) => ({ start: i * 6, end: i * 6 + 5.5, metin: `bolum ${i} anlatiliyor burada` }));
    dogru(capaTeshis([], cueler, 3).startsWith("çapa kaydı yok"), "boş liste");
    dogru(capaTeshis(["a b c", "d e f"], cueler, 3).startsWith("çapa sayısı"), "sayı uyuşmazlığı");
    dogru(capaTeshis(["", "", "bolum 1 anlatiliyor"], cueler, 3).startsWith("çapaların çoğu boş"), "boş çapalar");
    dogru(capaTeshis(["eski metinden bir cumle", "baska eski bir cumle", "ucuncu eski cumle burada"], cueler, 3).startsWith("çapalar seslendirmede bulunamadı"), "metin değişmiş");
  });

  await test("çapa sırası bozuksa RAPORLANIR — sessizce düzeltilmez", async () => {
    const { capaSiralamaKontrol } = await import("../yt-extension/lib/parsers.js");
    const cueler = Array.from({ length: 10 }, (_, i) => ({ start: i * 6, end: i * 6 + 5.5, metin: `bolum ${i} anlatiliyor` }));
    // 2. görselin çapası metinde 1. görselinkinden ÖNCE geçiyor → prompt sırası bozuk.
    const r = capaSiralamaKontrol(["bolum 0 anlatiliyor", "bolum 6 anlatiliyor", "bolum 3 anlatiliyor"], cueler);
    esit(r.cozulen, 3, "üç çapa da çözülmeli");
    esit(r.bozuk.length, 1, "geriye atıfta bulunan tek kare bildirilmeli");
    esit(r.bozuk[0], 2, "bozuk olan 2. indeksteki kare");
  });

  await test("senaryoda tekrar eden cümle geriye atıf SAYILMAZ, gerçek geriye atıf yine yakalanır", async () => {
    const { capaSiralamaKontrol } = await import("../yt-extension/lib/parsers.js");
    // Ölçülen vaka: "y ella ató el cordón" ayet alıntısında (cue 2) ve vurgu olarak (cue 5) geçiyor.
    const metinler = ["es de noche en jerico", "y ella ato el cordon de grana", "lee eso despacio los despidio",
      "se fueron", "entonces lo repite", "y ella ato el cordon de grana", "no espero a ver el ejercito", "cayeron los muros"];
    const cueler = metinler.map((metin, i) => ({ start: i * 6, end: i * 6 + 5.5, metin }));
    const r = capaSiralamaKontrol(["es de noche en jerico", "lee eso despacio los despidio", "y ella ato el cordon de grana", "no espero a ver el ejercito"], cueler);
    esit(r.bozuk.length, 0, "ikinci geçişe oturan tekrar cümlesi uyarı vermemeli");
    // Aynı cümle ileride HİÇ geçmiyorsa gerçekten geriye gitmiştir.
    const r2 = capaSiralamaKontrol(["es de noche en jerico", "no espero a ver el ejercito", "lee eso despacio los despidio"], cueler);
    esit(r2.bozuk.length, 1, "ileride geçmeyen alıntı yine bildirilmeli");
    esit(r2.bozuk[0], 2);
  });

  await test("uzun-formda tekrar eden kalıp kareyi geriye bağlamaz (ileri-arama)", async () => {
    const { capaPlaniKur } = await import("../yt-extension/lib/parsers.js");
    // 24 dakikalık metinde "ikinci bulgu nabız gücüdür" gibi kalıplar defalarca geçiyor.
    // Çapa tam tutmazsa kod kelime atarak kısaltıyor; kısıtsız indexOf İLK eşleşmeyi
    // döndürür ve kare metnin çok gerisine bağlanır. Yerleştirme bu yüzden ileri arar.
    const cues = Array.from({ length: 40 }, (_, i) => ({
      start: i * 6, end: i * 6 + 5.5,
      metin: (i === 3 || i === 27) ? "ikinci bulgu nabiz gucudur" : `bolum ${i} icin ozgun anlatim`,
    }));
    // 4. görselin çapası GEÇ geçen kopyayı (cue 27) kastediyor; erken kopya cue 3'te.
    const capalar = ["bolum 0 icin ozgun", "bolum 12 icin ozgun", "bolum 20 icin ozgun", "ikinci bulgu nabiz gucudur", "bolum 33 icin ozgun"];
    const r = capaPlaniKur(capalar, cues, 5);
    dogru(!!r, "plan kurulmalı");
    esit(r.plan[3][0], 27, "tekrar eden kalıp, önceki çapadan SONRAKİ kopyaya bağlanmalı");
  });

  await test("çözülemeyen çapalar komşular arasına EŞİT serpiştirilir", async () => {
    const { capaPlaniKur } = await import("../yt-extension/lib/parsers.js");
    // Eskiden çözümsüz kare bir öncekinin yanına (prev+1) sıkıştırılıyordu; uzun-formda
    // arka arkaya minik klipler doğurup TÜM planı süre kapısından reddettirirdi.
    const cues = Array.from({ length: 60 }, (_, i) => ({ start: i * 5, end: i * 5 + 4.5, metin: `bolum ${i} icin ozgun anlatim` }));
    // 10 kareden 2'si çözümsüz (%80 çözüldü, eşiğin üstünde). Çözümsüzler cue 12 ile 30
    // arasına düşüyor; eşit serpiştirme onları ~18 ve ~24'e koymalı.
    const capalar = ["bolum 0 icin ozgun", "bolum 6 icin ozgun", "bolum 12 icin ozgun",
      "yok boyle bir cumle", "yok soyle bir cumle",
      "bolum 30 icin ozgun", "bolum 36 icin ozgun", "bolum 42 icin ozgun", "bolum 48 icin ozgun", "bolum 54 icin ozgun"];
    const r = capaPlaniKur(capalar, cues, 10);
    dogru(!!r, "plan kurulmalı");
    const b = r.plan.map((p) => p[0]);
    esit(b[2], 12, "çözülen komşu yerinde kalmalı");
    esit(b[5], 30, "diğer çözülen komşu da yerinde");
    dogru(b[3] >= 16 && b[3] <= 20, `ilk çözümsüz ~18'e düşmeli, düştüğü ${b[3]}`);
    dogru(b[4] >= 22 && b[4] <= 26, `ikinci çözümsüz ~24'e düşmeli, düştüğü ${b[4]}`);
  });

  await test("yoğun çapa planı süre kurallarına global onarımla sığdırılır", async () => {
    const { capaPlaniKur, scenePlanDogrula } = await import("../yt-extension/lib/parsers.js");
    const N = 30;
    const cueler = Array.from({ length: 120 }, (_, i) => ({
      start: i * 2,
      end: i * 2 + 1.8,
      metin: `bolum ${i} burada anlatiliyor`
    }));
    // İlk 30 çapa metinde art arda geliyor. Ham çapa sınırları 2 saniyelik klipler
    // doğurur; min 4.5s yüzünden reddedilmemeli, sınırlar global onarımla açılmalı.
    const capalar = Array.from({ length: N }, (_, i) => `bolum ${i} burada anlatiliyor`);
    const r = capaPlaniKur(capalar, cueler, N);
    dogru(!!r, "yoğun çapa planı LLM'e düşmeden kurulmalı");
    dogru(r.onarildi, "süre onarımı çalışmalı");
    dogru(scenePlanDogrula(r.plan, cueler, N).gecerli, "onarılmış çapa planı geçerli olmalı");
    esit(r.cozulen, N, "tüm çapalar çözülmüş olmalı");
  });

  await test("çapaların çoğu çözülemezse çapa yolu KULLANILMAZ", async () => {
    const { capaPlaniKur } = await import("../yt-extension/lib/parsers.js");
    const cueler = Array.from({ length: 10 }, (_, i) => ({ start: i * 6, end: i * 6 + 5.5, metin: `bolum ${i} anlatiliyor` }));
    // Yarısı tahminle dolan bir plan, LLM'in bütünü görerek kurduğundan daha kötü olurdu.
    esit(capaPlaniKur(["bolum 0 anlatiliyor", "hic yok boyle", "hic yok soyle", "hic yok oyle"], cueler, 4), null);
  });

  await test("numaralı satır yoksa hata verir (eskiden tüm cevap tek prompt sayılıyordu)", async () => {
    await patlar(() => gorselPromptlariAyristir("Tabii, işte görsel promptları:", 10), /ayrıştırılamadı/);
  });

  await test("yarım kalan cevap reddedilir", async () => {
    const metin = Array.from({ length: 3 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    await patlar(() => gorselPromptlariAyristir(metin, 10), /yalnızca 3/);
  });

  await test("beklenenin %80'i kabul edilir", () => {
    const metin = Array.from({ length: 8 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    esit(gorselPromptlariAyristir(metin, 10).length, 8);
  });

  await test("çok kısa numaralı satırlar prompt sayılmaz", async () => {
    const metin = Array.from({ length: 10 }, (_, i) => `${i + 1}. kısa`).join("\n");
    await patlar(() => gorselPromptlariAyristir(metin, 10), /ayrıştırılamadı/);
  });

  await test("giriş cümlesi araya karışsa da promptlar bulunur", () => {
    const metin = "İşte promptlar:\n\n" + Array.from({ length: 10 }, (_, i) => `${i + 1}) ${uzun(i)}`).join("\n");
    esit(gorselPromptlariAyristir(metin, 10).length, 10);
  });

  grup("görsel promptları — kesilen cevaba devam");

  const { gorselDevamDurumu, gorselMetinBirlestir, gorselDevamMesaji, gorselCapalariAyristir: capalar } =
    await import("../yt-extension/lib/parsers.js");
  const capali = (i) => `${i}. ${uzun(i)} ‖ capa cumlesi numara ${i}`;

  await test("kesik son satır (çapasız) tam sayılmaz ve birleştirmede atılır", () => {
    const kesik = [1, 2, 3].map(capali).join("\n") + "\n4. sahne aciklamasi yarim kaldi ve bur";
    const d = gorselDevamDurumu(kesik);
    esit(d.tamSatir, 3);
    esit(d.sonNumara, 3);
    dogru(d.kesikSon, "son satir kesik isaretlenmeli");
    esit(d.sonCapa, "capa cumlesi numara 3");
    const birlesik = gorselMetinBirlestir(kesik, [4, 5].map(capali).join("\n"));
    esit(gorselPromptlariAyristir(birlesik, 5).length, 5);
    dogru(!birlesik.includes("yarim kaldi"), "yarim prompt Flow'a gitmemeli");
  });

  await test("devam tekrar eden ve 1'den baslayan satirlari almaz — kopya kare yok", () => {
    const ilk = [1, 2, 3].map(capali).join("\n");
    const devam = [2, 3, 4, 5].map(capali).join("\n") + "\n1. " + uzun(99) + " ‖ bastan yazilmis";
    const birlesik = gorselMetinBirlestir(ilk, devam);
    const c = capalar(birlesik);
    esit(c.length, 5);
    esit(c.join("|"), [1, 2, 3, 4, 5].map((i) => "capa cumlesi numara " + i).join("|"), "sira ve capa hizasi korunmali");
  });

  await test("çapa kullanmayan listede son satır kesik sayılmaz", () => {
    const capasiz = Array.from({ length: 10 }, (_, i) => `${i + 1}. ${uzun(i)}`).join("\n");
    const d = gorselDevamDurumu(capasiz);
    esit(d.tamSatir, 10);
    dogru(!d.kesikSon, "capasiz format kesiklik sayilmamali");
  });

  await test("devam mesajı doğru numaradan başlatır ve çapa sırasını hatırlatır", () => {
    const m = gorselDevamMesaji(87, 140, "and that is where the pressure builds");
    dogru(m.includes('Start at "88."'), "88'den baslamali");
    dogru(m.includes("prompts 88 to 140"), "aralik acik olmali");
    dogru(m.includes("LATER in the script"), "capa geri donmemeli");
    dogru(m.includes("final sentence of the script"), "son kare kapanisi kapsamali");
  });

  grup("flow — sonuç eşleştirme (fail-closed)");

  await test("prompt echo'su varsa karışık sıra düzeltilir", () => {
    const s = flowSonuclariniEslestir(["p1", "p2", "p3"], [
      { url: "u3", prompt: "p3" },
      { url: "u1", prompt: "p1" },
      { url: "u2", prompt: "p2" }
    ]);
    esit(s.urller, ["u1", "u2", "u3"], "URL'ler prompt sırasına dizilmeli");
    esit(s.eslesme, "prompt");
  });

  await test("prompt echo'su yoksa sıraya güvenilir", () => {
    const s = flowSonuclariniEslestir(["p1", "p2"], [{ url: "u1", prompt: null }, { url: "u2", prompt: null }]);
    esit(s.urller, ["u1", "u2"]);
    esit(s.eslesme, "sira");
  });

  await test("x2 ile aynı prompt iki kez istenirse ikisi de eşleşir", () => {
    const s = flowSonuclariniEslestir(["p1", "p1"], [{ url: "a", prompt: "p1" }, { url: "b", prompt: "p1" }]);
    esit(s.urller.length, 2);
    esit(s.eslesme, "prompt");
    dogru(s.urller.includes("a") && s.urller.includes("b"));
  });

  await test("echo VAR ama eşleşmiyorsa hata verir — sıraya düşmez", async () => {
    // Kritik: elimizde daha iyi bilgi varken sessizce sıraya güvenmek, yanlış görseli
    // yanlış sahneye bağlama riskini kabul etmek olurdu.
    await patlar(
      () => flowSonuclariniEslestir(["p1", "p2"], [{ url: "u1", prompt: "baska" }, { url: "u2", prompt: "yine baska" }]),
      /eşleşmedi/
    );
  });

  await test("echo kısmen varsa sıraya düşer (hepsi dolu değilse eşleştirme denenmez)", () => {
    const s = flowSonuclariniEslestir(["p1", "p2"], [{ url: "u1", prompt: "p1" }, { url: "u2", prompt: null }]);
    esit(s.eslesme, "sira");
  });

  grup("vtt → srt dönüşümü");

  await test("nokta ayraçlı zaman virgüle çevrilir", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nMerhaba\n");
    dogru(srt.includes("00:00:01,000 --> 00:00:02,000"), "SRT virgül kullanmalı");
    dogru(srt.startsWith("1\n"), "cue numarası olmalı");
  });

  await test("hizalama ekleri temizlenir", () => {
    dogru(!vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start position:10%\nMetin\n").includes("align"));
  });

  await test("metinsiz cue atlanır, numaralar sıralı kalır", () => {
    const srt = vttToSrt("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n\n\n00:00:03.000 --> 00:00:04.000\nVar\n");
    esit(srtCueSayisi(srt), 1, "yalnızca dolu cue sayılmalı");
  });

  await test("boş VTT boş string döner (yanlışlıkla 'geçerli' sayılmasın)", () => {
    esit(vttToSrt("WEBVTT\n\n"), "");
    esit(vttToSrt(""), "");
    esit(srtCueSayisi(""), 0);
  });

  await test("SRT input passthrough normalize edilir", () => {
    const srt = vttToSrt("1\n00:00:00.000 --> 00:00:00.476\nMerhaba\n\n2\n00:00:00.476 --> 00:00:01.115\ndünya.\n\n");
    esit(srtCueSayisi(srt), 2);
    dogru(srt.includes("00:00:00,476"), "noktalı SRT virgüle normalize edilmeli");
  });

  await test("mikro-SRT kelime_zamanlari üretir", () => {
    const srt = "1\n00:00:00,000 --> 00:00:00,476\nMerhaba\n\n2\n00:00:00,476 --> 00:00:01,115\ndünya.\n\n";
    const kz = kelimeZamanlariSrtden(srt);
    esit(kz.length, 2);
    esit(kz[0].text, "Merhaba");
    esit(kz[0].start, 0);
    esit(kz[0].end, 0.476);
    esit(kz[1].text, "dünya.");
  });

  await test("mikro-SRT'de yapışık kelimeler senaryoya göre ayrılır; senaryoda ardışık geçmeyen bölünme yapılmaz", () => {
    // GenAIPro 2026-10-15: "them.And", "Judahhas" tek cue'da geldi; çapa eşleşmesi kaçıyordu.
    const srt = "1\n00:00:00,000 --> 00:00:01,000\nrecognized\n\n2\n00:00:01,000 --> 00:00:02,000\nthem.And\n\n3\n00:00:02,000 --> 00:00:03,000\nJudahhas\n\n4\n00:00:03,000 --> 00:00:04,000\nanother\n\n";
    const r = yapisikKelimeleriAyir(srt, "He recognized them. And then Judah has another goat.");
    esit(r.ayrilan, 2);
    const c = srtCuelerAyistir(r.srt);
    esit(c.map((x) => x.metin), ["recognized", "them.", "And", "Judah", "has", "another"]);
    esit(c[1].end, c[2].start, "bölünen cue zamanı boşluksuz devredilmeli");
    dogru(c[3].end > 2 && c[3].end < 3, "süre harf oranına göre paylaşılmalı: " + c[3].end);
    // "another" senaryoda tek kelime olarak var → dokunulmaz; "a"+"nother" uydurulmaz.
    esit(yapisikKelimeleriAyir(srt, "another thing").ayrilan, 0);
    esit(yapisikKelimeleriAyir(srt, "").srt, srt, "senaryo yoksa SRT olduğu gibi kalır");
  });

  await test("açıklama ↔ senaryo: senaryoda geçmeyen sayı ve ayet yakalanır, ayet rakamları sayı sayılmaz", () => {
    const senaryo = "In Hebrew, know now is just 2 words. Genesis 37:26 and 27. Twenty years of silence.";
    const r = aciklamaTutarlilik("four words are carried home. Genesis 37:26. See 2 Corinthians 1:22 and twenty years.", senaryo);
    esit(r.sayilar, [4], "'four' senaryoda yok; 2, 20 ve 37 var");
    esit(r.ayetler, ["1:22"]);
    esit(aciklamaTutarlilik("Two words. Genesis 37:26.", senaryo), { sayilar: [], ayetler: [] });
    // Senaryo ayeti yazıyla söyler ("chapter 13, verse 5"); açıklama "13:5" yazar → uyarı YOK (2026-10-18 yanlış alarm).
    const sozlu = "Open your Bible to Judges, chapter 13, verse 5. Then verse 24. Genesis chapter 6 verses 5 to 8. Lucas, capítulo 15, versículo 22.";
    esit(aciklamaTutarlilik("See Judges 13:5, Genesis 6:5 and 6:8, Luke 15:22.", sozlu).ayetler, []);
    esit(aciklamaTutarlilik("See Judges 13:7.", sozlu).ayetler, ["13:7"], "söylenmeyen ayet yine yakalanmalı");
    // Sayı kelimeleri kanal diline göre: İngilizce "once" (bir kez) İspanyolca 11 değildir.
    esit(aciklamaTutarlilik("He said it once.", senaryo, "English").sayilar, []);
    esit(aciklamaTutarlilik("Lo dijo once veces.", "Lo dijo dos veces.", "Spanish (neutral Latin American)").sayilar, [11]);
    // 2026-10-22: yazıyla söylenen ayet ("chapter one, verse ten", "the sixth chapter … verse 5") ve
    // açıklamadaki çeviri/telif satırı (Reina-Valera 1960, © 1988) yanlış alarm veriyordu.
    esit(aciklamaTutarlilik("See Hebrews 1:10.", "Hebrews chapter one, verse ten says it.", "English").ayetler, []);
    esit(aciklamaTutarlilik("Genesis 6:5", "In the sixth chapter of Genesis, at verse 5, the text says.", "English").ayetler, []);
    esit(aciklamaTutarlilik("Todas las citas son de la Reina-Valera 1960.\nRenovado © Sociedades Bíblicas Unidas, 1988.", "Jonás oró.", "Spanish").sayilar, []);
    esit(aciklamaTutarlilik("See Judges 13:7.", "Judges chapter 13, verse 5.", "English").ayetler, ["13:7"], "söylenmeyen ayet yine yakalanır");
    // 2026-10-26 ES: senaryo 8:20'yi anıp 21. ayeti okumaya devam ediyor; bölüm ayetsiz de anılıyor;
    // aralığın ortası da senaryoda.
    const es = "Génesis capítulo 8, versículo 20 dice que lo primero que hace Noé es un altar. Génesis capítulo 9 la escuchaba con todo ese peso.";
    esit(aciklamaTutarlilik("Génesis 8:21 y Génesis 9:16.", es, "Spanish").ayetler, [], "komşu ayet ve ayetsiz bölüm");
    esit(aciklamaTutarlilik("Génesis 8:23.", es, "Spanish").ayetler, ["8:23"], "iki ayet öte yine yakalanır");
    esit(aciklamaTutarlilik("Genesis 6:6.", "Genesis chapter 6 verses 5 to 8.", "English").ayetler, [], "aralığın ortası");
  });

  await test("bölüm zamanı damganın düştüğü paragrafın başına GERİ çekilir; geçiş paragrafı öncelikli, kanal çağrısı atlanır, sıra korunur", () => {
    // 2026-10-21 ölçümü: ilk sürüm damgayı ileri, bir sonraki paragrafa atlatıyordu (12 bölümün 6'sı).
    const senaryo = [
      "Mark tells the storm on the lake. Jesus sleeps in the stern of the boat.",   // 0.0 sn
      "If this detail is new to you, send it to someone today.",                     // 7.5 sn (kanal çağrısı)
      "Now come back to Joppa. Jonah ran down to the port.",                         // 13.5 sn (geçiş)
      "He boarded a ship bound for Tarshish and paid the fare.",                     // 19.0 sn
      "The lesson is simple and old.",                                               // 24.5 sn
    ].join("\n\n");
    const kz = senaryo.replace(/\n+/g, " ").split(/\s+/).map((w, i) => ({ text: w, start: i * 0.5, end: i * 0.5 + 0.45 }));
    // Damga 00:21 (Tarshish paragrafının içinde) → 15 sn içindeki geçiş paragrafı 00:13.
    // Damga 00:26: geçiş paragrafını önceki bölüm aldı → kendi paragrafı 00:24.
    const r = bolumleriOtur("00:00 The storm\n00:21 Jonah's ship\n00:26 The lesson", senaryo, [], kz);
    esit(r.bolumler, "00:00 The storm\n00:13 Jonah's ship\n00:24 The lesson");
    esit(r.kaydirmalar.map((k) => k.neden), ["geçiş", "paragraf"]);
    // Doğru damga yerinde kalır (paragraf 13.5'te, damga 00:13).
    esit(bolumleriOtur("00:00 A\n00:13 B", senaryo, [], kz).duzeltme, 0);
    // Kanal çağrısı paragrafı bölüm başı olmaz.
    dogru(!/00:07/.test(bolumleriOtur("00:00 A\n00:09 B", senaryo, [], kz).bolumler), "kanal çağrısı paragrafına oturmamalı");
    // Uzakta aday yoksa ya da veri yoksa dokunulmaz.
    esit(bolumleriOtur("00:00 A\n01:30 B", senaryo, [], kz).bolumler, "00:00 A\n01:30 B");
    esit(bolumleriOtur("00:00 A", senaryo, [], kz).duzeltme, 0);
    esit(bolumleriOtur("00:00 A\n00:21 B", "", [], kz).duzeltme, 0);
    esit(aciklamaTutarlilik("Elf Jünger.", "Zwölf Jünger.", "Almanca").sayilar, [11]);
    esit(aciklamaTutarlilik("", senaryo), { sayilar: [], ayetler: [] });
  });

  await test("metniParcala: paragraf sınırından ≤ azami parçalar; dev paragraf cümleden bölünür; metin kaybolmaz", () => {
    const p = Array.from({ length: 12 }, (_, i) => (`Paragraf ${i + 1}. ` + "Kelime kelime kelime. ".repeat(30)).trim()).join("\n\n");
    const parcalar = metniParcala(p, 2000);
    dogru(parcalar.length >= 4, "parça sayısı: " + parcalar.length);
    dogru(parcalar.every((x) => x.length <= 2000), "hiçbir parça sınırı aşmamalı");
    esit(parcalar.join("\n\n"), p, "birleşince metin aynı olmalı");
    dogru(parcalar.every((x) => /^Paragraf \d+\./.test(x)), "parçalar paragraf başından başlamalı");
    const dev = "Cümle bir. ".repeat(400).trim();
    const d = metniParcala(dev, 1000);
    dogru(d.length > 1 && d.every((x) => x.length <= 1000 && /\.$/.test(x)), "dev paragraf cümle sınırından bölünmeli");
    esit(d.join(" "), dev);
    esit(metniParcala("kısa", 9000), ["kısa"]);
    esit(metniParcala("", 9000), []);
  });

  await test("srtBirlestir ve kelimeZamanlariKaydir: ofsetle kaydırır, yeniden numaralar", () => {
    const a = "1\n00:00:00,000 --> 00:00:01,000\nbir\n\n2\n00:00:01,000 --> 00:00:02,500\niki\n\n";
    const b = "1\n00:00:00,000 --> 00:00:00,800\nüç\n\n";
    const c = srtCuelerAyistir(srtBirlestir([{ srt: a, offset: 0 }, { srt: b, offset: 2.731 }]));
    esit(c.length, 3);
    esit(c[2].metin, "üç");
    esit(c[2].start, 2.731);
    esit(c[2].end, 3.531);
    dogru(srtBirlestir([{ srt: a }, { srt: b, offset: 2.731 }]).startsWith("1\n00:00:00,000"), "numaralar 1'den");
    esit(kelimeZamanlariKaydir([{ text: "x", start: 0.5, end: 0.9 }], 10), [{ text: "x", start: 10.5, end: 10.9 }]);
  });

  await test("mikro-SRT normal phrase SRT'ye birleştirilir", () => {
    const mikro = "1\n00:00:00,000 --> 00:00:00,476\nMerhaba\n\n2\n00:00:00,476 --> 00:00:01,115\ndünya.\n\n";
    const normal = mikroSrtToNormalSrt(mikro);
    esit(srtCueSayisi(normal), 1);
    const cueler = srtCuelerAyistir(normal);
    esit(cueler[0].metin, "Merhaba dünya.");
    esit(cueler[0].start, 0);
    esit(cueler[0].end, 1.115);
  });

  grup("scene planner — srtCuelerAyistir");

  const ornek3Srt =
    "1\n00:00:00,000 --> 00:00:10,000\nBirinci cümle.\n\n" +
    "2\n00:00:10,500 --> 00:00:25,000\nİkinci cümle.\n\n" +
    "3\n00:00:25,500 --> 00:00:45,000\nÜçüncü cümle.\n";

  await test("zaman ve metin doğru ayrıştırılır", () => {
    const cueler = srtCuelerAyistir(ornek3Srt);
    esit(cueler.length, 3, "3 cue olmalı");
    dogru(Math.abs(cueler[0].start - 0) < 0.01, "cue0.start = 0");
    dogru(Math.abs(cueler[0].end - 10) < 0.01, "cue0.end = 10");
    esit(cueler[0].metin, "Birinci cümle.", "metin doğru olmalı");
    dogru(Math.abs(cueler[2].end - 45) < 0.01, "cue2.end = 45");
  });

  await test("boş SRT boş dizi döner", () => {
    esit(srtCuelerAyistir("").length, 0);
    esit(srtCuelerAyistir(null).length, 0);
  });

  await test("HTML etiketleri metinden temizlenir", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\n<i>İtalik</i> metin\n";
    esit(srtCuelerAyistir(srt)[0].metin, "İtalik metin");
  });

  grup("başlık önerileri — baslikOnerileriAyristir");

  const oneriBlok = (n, kaynak) =>
`###ONERI_${n}###
KAYNAK: ${kaynak}
BASLIK_DE: Almanca baslik ${n}
BASLIK_EN: English title ${n}
KAPAK1_DE: Kapak bir ${n}
KAPAK1_EN: Cover one ${n}
KAPAK2_DE: Kapak iki ${n}
KAPAK2_EN: Cover two ${n}`;

  await test("20 öneri tam olarak ayrıştırılır", () => {
    const metin = Array.from({ length: 20 }, (_, i) => oneriBlok(i + 1, i < 10 ? "PROJE" : "OZGUN")).join("\n") + "\n###BITIS###";
    const o = baslikOnerileriAyristir(metin);
    esit(o.length, 20, "20 oneri cikmali");
    esit(o[0].baslikDe, "Almanca baslik 1");
    esit(o[0].baslikEn, "English title 1");
    esit(o[0].kapaklar.length, 2, "iki kapak olmali");
    esit(o[0].kapaklar[1].de, "Kapak iki 1");
    esit(o[0].kapaklar[1].en, "Cover two 1");
  });

  await test("KAYNAK alanı proje/ozgun olarak normalize edilir", () => {
    const metin = [oneriBlok(1, "PROJE"), oneriBlok(2, "OZGUN"), oneriBlok(3, "ÖZGÜN")].join("\n") + "\n###BITIS###";
    const o = baslikOnerileriAyristir(metin);
    esit(o[0].kaynak, "proje");
    esit(o[1].kaynak, "ozgun");
    esit(o[2].kaynak, "ozgun", "Turkce karakterli OZGUN de tanınmali");
  });

  await test("tek kapak verilmişse ikincisi düşer, patlamaz", () => {
    const metin = `###ONERI_1###
KAYNAK: PROJE
BASLIK_DE: Tek kapakli baslik
BASLIK_EN: Single cover title
KAPAK1_DE: Sadece bir
KAPAK1_EN: Only one
###BITIS###`;
    const o = baslikOnerileriAyristir(metin);
    esit(o.length, 1);
    esit(o[0].kapaklar.length, 1, "bos kapak elenmeli");
  });

  await test("BASLIK_DE yoksa blok atlanır", () => {
    const metin = `###ONERI_1###
KAYNAK: PROJE
BASLIK_EN: only english
###ONERI_2###
KAYNAK: PROJE
BASLIK_DE: Gecerli baslik
###BITIS###`;
    const o = baslikOnerileriAyristir(metin);
    esit(o.length, 1, "basliksiz blok atlanmali");
    esit(o[0].baslikDe, "Gecerli baslik");
  });

  await test("başlığın kendi tırnağı ve baştaki sayı korunur, yalnız sargı atılır", () => {
    const tek = (baslik, kapak = "KAPAK") => baslikOnerileriAyristir(`###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: ${baslik}
KAPAK1_KANAL: ${kapak}
###BITIS###`)[0];
    esit(tek('"Fe" No Es "Creer" — La Palabra Hebrea que lo Cambia Todo').baslikDe, '"Fe" No Es "Creer" — La Palabra Hebrea que lo Cambia Todo');
    esit(tek('"Tu Esperanza No Será Cortada": Por Qué la Biblia Habla de una Cuerda').baslikDe, '"Tu Esperanza No Será Cortada": Por Qué la Biblia Habla de una Cuerda');
    esit(tek('Lo Que Significa "Los Que Esperan a Jehová"').baslikDe, 'Lo Que Significa "Los Que Esperan a Jehová"');
    esit(tek("40 Años en el Desierto. ¿Por Qué?").baslikDe, "40 Años en el Desierto. ¿Por Qué?");
    esit(tek("Baslik", "13 CARTAS DE PABLO").kapaklar[0].de, "13 CARTAS DE PABLO");
    esit(tek('"Why Did Aaron\'s Rod Grow ALMONDS?"').baslikDe, "Why Did Aaron's Rod Grow ALMONDS?", "saran tırnak atılmalı");
    esit(tek("“Why a ROOSTER?”").baslikDe, "Why a ROOSTER?", "tipografik sargı atılmalı");
    esit(tek("1. Numarali baslik").baslikDe, "Numarali baslik", "liste numarası atılmalı");
    esit(tek("- Madde imli baslik").baslikDe, "Madde imli baslik");
  });

  await test("biçim tutmazsa düz satırlardan kurtarma yapılır", () => {
    const metin = ["1. Bu yeterince uzun bir baslik satiri", "2. Ikinci yeterince uzun baslik satiri", "kisa"].join("\n");
    const o = baslikOnerileriAyristir(metin);
    dogru(o.length >= 2, "yedek yoldan baslik kurtarilmali, bulundu: " + o.length);
    dogru(o.every((x) => !/^\d+\./.test(x.baslikDe)), "numara onekleri temizlenmeli");
    dogru(o.every((x) => x.kapaklar.length === 0), "yedek yolda kapak gelmez");
  });

  await test("tamamen alakasız metin → boş dizi (çağıran hata fırlatır)", () => {
    esit(baslikOnerileriAyristir("kisa").length, 0);
    esit(baslikOnerileriAyristir("").length, 0);
  });

  grup("scene planner — scenePlanDogrula");

  // 3 cue: 0→10, 10.5→25, 25.5→45. boundary süreler: 10.5, 15, 19.5. idealSure=15, MAX=25.5
  const cue3 = [
    { start: 0, end: 10, metin: "" },
    { start: 10.5, end: 25, metin: "" },
    { start: 25.5, end: 45, metin: "" }
  ];
  const G = 3;

  // NOT: aralıklar YARI AÇIK — [cueStart, cueEnd) ve cueEnd === sonraki görselin cueStart'ı.
  // Son görselin cueEnd'i cue SAYISINA eşittir (son indekse değil). Claude doğal olarak bu
  // biçimi ürettiği için inclusive kuraldan buna geçildi.
  await test("geçerli plan → gecerli:true", () => {
    const { gecerli } = scenePlanDogrula([[0,1],[1,2],[2,3]], cue3, G);
    dogru(gecerli, "gecerli olmali");
  });

  await test("yanlış array uzunluğu → false", () => {
    const { gecerli } = scenePlanDogrula([[0,1],[1,3]], cue3, G);
    dogru(!gecerli, "uzunluk hatasi");
  });

  await test("null giriş → false", () => {
    const { gecerli } = scenePlanDogrula(null, cue3, G);
    dogru(!gecerli);
  });

  await test("null element içeren array → false, throw değil", () => {
    const sonuc = scenePlanDogrula([[0,1], null, [2,3]], cue3, G);
    dogru(!sonuc.gecerli, "null pair reddedilmeli");
    dogru(typeof sonuc.hata === "string", "hata mesaji olmali, exception degil");
  });

  await test("boş cueler → false (guard)", () => {
    const { gecerli } = scenePlanDogrula([[0,1]], [], 1);
    dogru(!gecerli, "bos cueler reddedilmeli");
  });

  await test("cue gap → false + hata mesajında 'gap'", () => {
    // [[0,1],[2,3]] → image1 cue 2'den başlıyor ama image0 cue 1'de bitmiş: cue 1 atlanmış
    const sonuc = scenePlanDogrula([[0,1],[2,3]], cue3, 2);
    dogru(!sonuc.gecerli, "gap tespit edilmeli");
    dogru(sonuc.hata.includes("gap"), "hata mesajinda 'gap' olmali: " + sonuc.hata);
  });

  await test("cue overlap → false", () => {
    // [[0,2],[1,3]] → image1 cue 1'den başlıyor, image0 cue 2'ye kadar sürüyor → örtüşme
    const sonuc = scenePlanDogrula([[0,2],[1,3]], cue3, 2);
    dogru(!sonuc.gecerli, "overlap tespit edilmeli");
  });

  await test("ilk cue 0 değil → false", () => {
    const { gecerli, hata } = scenePlanDogrula([[1,2],[2,3]], cue3, 2);
    dogru(!gecerli, "ilk cue 0 olmali");
    dogru(hata.includes("cue 0"), "hata mesaji cue 0'dan bahsetmeli");
  });

  await test("son cueEnd cue sayısına eşit değil → false", () => {
    // 3 cue varken son cueEnd 2 → 3 olmalıydı (yarı açık aralık)
    const { gecerli } = scenePlanDogrula([[0,1],[1,2]], cue3, 2);
    dogru(!gecerli, "son cue son olmali");
  });

  await test("boş aralık (cueStart === cueEnd) → false", () => {
    const { gecerli } = scenePlanDogrula([[0,0],[0,3]], cue3, 2);
    dogru(!gecerli, "bos aralik reddedilmeli");
  });

  await test("float index → false (integer zorunlu)", () => {
    const { gecerli } = scenePlanDogrula([[0,0.5],[0.5,3]], cue3, 2);
    dogru(!gecerli, "float cue indexi reddedilmeli");
  });

  await test("3-element pair → false (length !== 2)", () => {
    const { gecerli } = scenePlanDogrula([[0,1,999],[1,2,999],[2,3,999]], cue3, G);
    dogru(!gecerli, "3-element pair reddedilmeli");
  });

  await test("duration MIN_KLIP altında → false + hata mesajında MIN", () => {
    // cue0: 0→2, cue1: 2.5→30 → image0 boundary: 0→2.5 = 2.5s < 4.5
    const kisaCue = [{ start: 0, end: 2, metin: "" }, { start: 2.5, end: 30, metin: "" }];
    const { gecerli, hata } = scenePlanDogrula([[0,1],[1,2]], kisaCue, 2);
    dogru(!gecerli, "kisa sahne yakalanmali");
    dogru(hata.includes("MIN"), "hata mesajinda MIN olmali: " + hata);
  });

  await test("duration MAX_KLIP üstünde → false + hata mesajında MAX", () => {
    // 3 cue, 3 görsel: toplam 100s → idealSure=33.3s, MAX=33.3*2.5=83.3s
    // image0 boundary: 0→cue1.start=90.5 = 90.5s > MAX → fail
    // (2 görselle MAX aşılamaz: tek klip toplamın en fazla %100'ünü alır, sınır ise %125.)
    const uzunCue = [
      { start: 0, end: 90, metin: "" },
      { start: 90.5, end: 95, metin: "" },
      { start: 95.5, end: 100, metin: "" }
    ];
    const { gecerli, hata } = scenePlanDogrula([[0,1],[1,2],[2,3]], uzunCue, 3);
    dogru(!gecerli, "cok uzun sahne yakalanmali");
    dogru(hata.includes("MAX"), "hata mesajinda MAX olmali: " + hata);
  });

  await test("gorsel_haric: aktif 3 görsel için 6 cue'luk plan geçerli", () => {
    // 6 cue × 10s = 60s, 3 görsel: idealSure≈19.8s, MAX≈49.6s
    const altiCue = Array.from({ length: 6 }, (_, i) => ({ start: i * 10, end: (i + 1) * 10 - 0.5, metin: "" }));
    // boundaries: [0,cue2.start=20,cue4.start=40,cue5.end=59.5] → 20,20,19.5 ✓
    const { gecerli } = scenePlanDogrula([[0,2],[2,4],[4,6]], altiCue, 3);
    dogru(gecerli, "aktif gorsel sayisiyla plan gecerli olmali");
  });

  await test("hata türü ayırt edilir: yapısal vs süre", () => {
    const { tur: t1 } = scenePlanDogrula([[0,1],[2,3]], cue3, 2);
    esit(t1, "yapisal", "gap yapisal olmali");
    const kisaCue = [{ start: 0, end: 2, metin: "" }, { start: 2.5, end: 30, metin: "" }];
    const { tur: t2 } = scenePlanDogrula([[0,1],[1,2]], kisaCue, 2);
    esit(t2, "sure", "kisa klip sure hatasi olmali");
  });

  grup("scene planner — scenePlanOnar / scenePlanDuzelt");

  // 20 cue × 5s = 100s. 5 görsel → ideal 20s, onarım MAX = 20*2.3 = 46s, MIN 4.5s.
  const yirmiCue = Array.from({ length: 20 }, (_, i) => ({ start: i * 5, end: (i + 1) * 5 - 0.2, metin: "c" + i }));
  const sureler = (plan, cueler) => plan.map(([cs], i) => {
    const bas = i === 0 ? 0 : cueler[cs].start;
    const bit = i === plan.length - 1 ? cueler[cueler.length - 1].end : cueler[plan[i + 1][0]].start;
    return bit - bas;
  });

  await test("çok uzun sahne onarılır — tüm süreler sınırlar içine çekilir", () => {
    // Claude sahne 0'a 16 cue veriyor (80s), kalan 4 sahne 1'er cue → hem MAX hem MIN ihlali.
    const bozuk = [[0,16],[16,17],[17,18],[18,19],[19,20]];
    const onarilmis = scenePlanOnar(bozuk, yirmiCue, 5);
    dogru(onarilmis, "onarim basarili olmali");
    const s = sureler(onarilmis, yirmiCue);
    const maxIzin = (yirmiCue[yirmiCue.length - 1].end / 5) * SCENE_MAX_KAT;
    for (const x of s) {
      dogru(x >= SCENE_MIN_KLIP, "her klip MIN uzerinde olmali, bulundu: " + x.toFixed(1));
      dogru(x <= maxIzin, "her klip MAX altinda olmali, bulundu: " + x.toFixed(1));
    }
  });

  await test("çok kısa sahne onarılır", () => {
    // Sahne 0'a tek cue (5s), sahne 1'e 1 cue, kalan hepsi son sahnede → son sahne çok uzun.
    const bozuk = [[0,1],[1,2],[2,3],[3,4],[4,20]];
    const onarilmis = scenePlanOnar(bozuk, yirmiCue, 5);
    dogru(onarilmis, "onarim basarili olmali");
    const s = sureler(onarilmis, yirmiCue);
    for (const x of s) dogru(x >= SCENE_MIN_KLIP, "MIN ihlali kalmamali: " + x.toFixed(1));
  });

  await test("onarım Claude'un niyetine yakın kalır", () => {
    // Zaten geçerli bir plan onarıma girerse aynen çıkmalı (sınırlar kaymamalı).
    const gecerliPlan = [[0,4],[4,8],[8,12],[12,16],[16,20]];
    const sonuc = scenePlanDuzelt(gecerliPlan, yirmiCue, 5);
    dogru(sonuc.plan, "gecerli plan kabul edilmeli");
    dogru(!sonuc.onarildi, "gecerli plan onarilmamali");
    esit(JSON.stringify(sonuc.plan), JSON.stringify(gecerliPlan), "plan degismemeli");
  });

  await test("scenePlanDuzelt: süre ihlalini onarır ve onarildi:true döner", () => {
    const bozuk = [[0,16],[16,17],[17,18],[18,19],[19,20]];
    const sonuc = scenePlanDuzelt(bozuk, yirmiCue, 5);
    dogru(sonuc.plan, "plan onarilmis olarak donmeli");
    dogru(sonuc.onarildi, "onarildi bayragi true olmali");
    dogru(!sonuc.hata, "hata olmamali");
    dogru(scenePlanDogrula(sonuc.plan, yirmiCue, 5).gecerli, "onarilmis plan dogrulamayi gecmeli");
  });

  await test("scenePlanDuzelt: yapısal bozukluk ONARILMAZ (Claude'a düzeltme turu gerekir)", () => {
    const gapli = [[0,4],[8,12],[12,16],[16,18],[18,20]]; // cue 4-7 atlanmış
    const sonuc = scenePlanDuzelt(gapli, yirmiCue, 5);
    dogru(!sonuc.plan, "yapisal bozukluk onarilmamali");
    dogru(/gap|overlap/i.test(sonuc.hata), "hata gap'ten bahsetmeli: " + sonuc.hata);
  });

  await test("scenePlanOnar: matematiksel olarak imkânsızsa null", () => {
    // 10s toplam, 5 görsel → her birine 2s düşer, MIN 4.5s sağlanamaz.
    const kisaCueler = Array.from({ length: 5 }, (_, i) => ({ start: i * 2, end: (i + 1) * 2 - 0.1, metin: "" }));
    esit(scenePlanOnar([[0,1],[1,2],[2,3],[3,4],[4,5]], kisaCueler, 5), null, "imkansiz onarim null donmeli");
  });

  grup("ayrıştırıcı — kesin çapa planı (v2)");
  const parsers = await import("../yt-extension/lib/parsers.js");

  await test("kare çapanın satır İÇİNDEKİ konumunda başlar, satır başına yapışmaz", () => {
    const cueler = [{ start: 0, end: 2, metin: "the city wakes up" }, { start: 2, end: 9, metin: "two men pull the family out of town" },
      { start: 9, end: 12, metin: "she turns her head" }, { start: 12, end: 18, metin: "and becomes a pillar of salt" }];
    const r = parsers.capaKesinBaslangiclari(["the city wakes up", "pull the family out", "she turns her head", "a pillar of salt"], cueler, 4);
    esit(r.baslangiclar.map((t) => +t.toFixed(1)), [0, 3.6, 9, 14.6]);
    esit(r.cozulen, 4);
  });

  await test("çözülemeyen çapa komşular arasına serpiştirilir; her kare en az 1 sn; çoğunluk yoksa null", () => {
    const cueler = Array.from({ length: 10 }, (_, i) => ({ start: i * 3, end: i * 3 + 3, metin: `cumle numara ${i} burada` }));
    const capalar = ["cumle numara 0", "bulunmayan bir alinti burada", "cumle numara 4", "cumle numara 4 burada", "cumle numara 9"];
    const r = parsers.capaKesinBaslangiclari(capalar, cueler, 5);
    dogru(r, "plan kurulmalı");
    esit(r.baslangiclar[1], 6, "0 ile 12 arasına serpiştirilmeli");
    dogru(r.baslangiclar[3] - r.baslangiclar[2] >= 1, "aynı yere düşen iki kare en az 1 sn ayrılmalı");
    esit(parsers.capaKesinBaslangiclari(["yok bir", "yok iki", "yok uc", "cumle numara 1", "yok dort"], cueler, 5), null);
  });
}
