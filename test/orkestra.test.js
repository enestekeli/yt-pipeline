// Orkestratörün karar çekirdeği: hata sınıflandırması, tekrar politikası, op-lease kanıtı.
//
// Bu mantık projenin en pahalı hatasının bulunduğu yer: sonucu BİLİNMEYEN bir isteği "sıradan
// hata" sayıp otomatik tekrar etmek, aynı ücretli işi ikinci kez çalıştırır. tik() içinde iç içe
// if/else olarak yaşadığı sürece hiç test edilememişti.

import { test, grup, esit, dogru } from "./yardimci.js";
import {
  SINIF, hataSinifla, sesMi, sesTaskiOlduMu, hataMetni,
  tekrarKarari, kotaKarari, opTamamlandiMi
, beklemeKalani } from "../yt-extension/lib/orkestra.js";

const MAX_DENEME = 3, MAX_BUYUK = 6;

export default async function calistir() {
  grup("orkestra — hata sınıflandırması");

  await test("belirsiz sonuç kredi sınıfına düşer (otomatik tekrar YOK)", () => {
    esit(hataSinifla("flow: FLOW_BELIRSIZ: üretim isteği sırasında sekme kayboldu"), SINIF.BELIRSIZ);
    esit(hataSinifla("SES_BELIRSIZ: cevap alınamadı"), SINIF.BELIRSIZ);
  });

  await test("Flow güvenlik engeli otomatik tekrarı durdurur", () => {
    esit(hataSinifla("flow: FLOW_ENGEL: reCAPTCHA kapalı"), SINIF.ENGEL);
    esit(hataMetni("flow: FLOW_ENGEL: reCAPTCHA kapalı"), "reCAPTCHA kapalı");
  });

  await test("kullanılamaz ses görevi durdurma sınıfına düşer", () => {
    esit(hataSinifla("SES_TASK_GECERSIZ: ses görevi bulunamadı"), SINIF.SES_DURDUR);
    esit(hataSinifla("SES_ZAMAN_ASIMI: ses üretimi tamamlanmadı"), SINIF.SES_DURDUR);
    // Canlı vaka: modelin düz metin cevabı "Bu oturumda…" diye başladı ve iş oturum beklemeye düştü.
    esit(hataSinifla("evidenceAcquisition: model JSON yerine düz metin döndürdü — «Bu oturumda web araması yapamıyorum»"), SINIF.GENEL);
    esit(hataSinifla("evidenceAcquisition: JSON ayrıştırılamadı — «Unexpected token 'B', \"Bu oturumd\"... quota»"), SINIF.GENEL);
    esit(hataSinifla("oturum: Flow girişi düşmüş"), SINIF.OTURUM, "gerçek oturum hatası aynı kalır");
    esit(hataSinifla("SES_ALTYAZI_YOK: altyazı alınamadı"), SINIF.SES_DURDUR);
  });

  await test("local TTS quarantine and watchdog stop automatic retries",()=>{
    esit(hataSinifla("YEREL_TTS_DURDU: YEREL_TTS_LOCK_UNCERTAIN"),SINIF.SES_DURDUR);
    esit(hataMetni("YEREL_TTS_DURDU: timeout"),"timeout");
  });

  await test("oturum hatası sayaç ilerletmeyen sınıfa düşer", () => {
    esit(hataSinifla("oturum: Claude yetki hatası (403)"), SINIF.OTURUM);
    esit(hataSinifla("gemini sekmesi zamanında yüklenmedi (giriş yapılmamış olabilir)"), SINIF.GENEL);
  });

  await test("kota hataları soğuma sınıfına düşer", () => {
    for (const m of ["Resource has been exhausted", "quota exceeded", "429 rate limit", "RATE_LIMIT"]) {
      esit(hataSinifla(m), SINIF.KOTA, "kota sayılmalıydı: " + m);
    }
  });

  await test("tanınmayan hata genel sınıfa düşer", () => {
    esit(hataSinifla("HTTP 500"), SINIF.GENEL);
    esit(hataSinifla(""), SINIF.GENEL);
    esit(hataSinifla(undefined), SINIF.GENEL);
  });

  await test("SIRA: belirsizlik oturum/kota kelimelerinden ÖNCE gelir", () => {
    // Bir belirsizlik mesajında "rate limit" ya da "oturum" geçebilir. Yanlış sıralama,
    // kredi harcamış olabilecek bir isteği otomatik tekrara sokardı.
    esit(hataSinifla("FLOW_BELIRSIZ: rate limit sırasında bağlantı koptu"), SINIF.BELIRSIZ);
    esit(hataSinifla("SES_BELIRSIZ: oturum düşmüş olabilir"), SINIF.BELIRSIZ);
    esit(hataSinifla("SES_TASK_GECERSIZ: quota"), SINIF.SES_DURDUR);
  });

  await test("belirsizlikte hangi sağlayıcının kredisi riskte ayırt edilir", () => {
    dogru(sesMi("SES_BELIRSIZ: x"), "ses bayrağı");
    dogru(!sesMi("FLOW_BELIRSIZ: x"), "flow belirsizliği ses sayılmamalı");
  });

  await test("ses durdurmada task izinin silinip silinmeyeceği ayırt edilir", () => {
    // Task KANITLI olarak yoksa iz silinir (yeniden denemek boşuna). Yalnızca geciktiyse
    // korunur: operatör sağlayıcıda kontrol edip karar verebilsin, boşuna kredi harcanmasın.
    dogru(sesTaskiOlduMu("SES_TASK_GECERSIZ: bulunamadı"), "kanıtlı ölü task");
    dogru(!sesTaskiOlduMu("SES_ZAMAN_ASIMI: tamamlanmadı"), "gecikme task'ı geçersiz kılmaz");
    dogru(!sesTaskiOlduMu("SES_ALTYAZI_YOK: altyazı alınamadı"), "altyazı eksikliği task'ı geçersiz kılmaz");
  });

  await test("hata metni operatöre işaretsiz gösterilir", () => {
    esit(hataMetni("Error: SES_TASK_GECERSIZ: ses görevi bulunamadı"), "ses görevi bulunamadı");
    esit(hataMetni("flow: FLOW_BELIRSIZ: sekme kayboldu"), "sekme kayboldu");
    esit(hataMetni("SES_ZAMAN_ASIMI: tamamlanmadı"), "tamamlanmadı");
    esit(hataMetni("SES_ALTYAZI_YOK: altyazı alınamadı"), "altyazı alınamadı");
    esit(hataMetni("HTTP 500"), "HTTP 500", "işaretsiz mesaj olduğu gibi kalmalı");
  });

  grup("orkestra — tekrar politikası");

  await test("hızlı denemeler sırayla ilerler, zincirleme açık kalır", () => {
    let d = 0, b = 0;
    for (let i = 1; i < MAX_DENEME; i++) {
      const k = tekrarKarari({ deneme: d, buyukDeneme: b, maxDeneme: MAX_DENEME, maxBuyuk: MAX_BUYUK });
      d = k.deneme; b = k.buyukDeneme;
      esit(k.durdur, false);
      esit(k.bekle, false, "hızlı denemeler arasında alarm beklenmemeli");
    }
    esit(d, MAX_DENEME - 1);
  });

  await test("hızlı denemeler tükenince soğuma turuna geçilir", () => {
    const k = tekrarKarari({ deneme: MAX_DENEME - 1, buyukDeneme: 0, maxDeneme: MAX_DENEME, maxBuyuk: MAX_BUYUK });
    esit(k.deneme, 0, "hızlı sayaç sıfırlanmalı");
    esit(k.buyukDeneme, 1, "soğuma turu sayılmalı");
    esit(k.durdur, false);
    esit(k.bekle, true, "alarm beklenmeli — 250 ms'lik zincirleme kapanmalı");
  });

  await test("son soğuma turunda iş durur", () => {
    const k = tekrarKarari({ deneme: MAX_DENEME - 1, buyukDeneme: MAX_BUYUK - 1, maxDeneme: MAX_DENEME, maxBuyuk: MAX_BUYUK });
    esit(k.durdur, true, "MAX_BUYUK dolunca iş HATA'ya düşmeli");
    esit(k.bekle, false, "duran iş için beklemeye gerek yok");
  });

  await test("kota dalı hızlı deneme yapmadan soğuma turu sayar", () => {
    const k = kotaKarari({ buyukDeneme: 0, maxBuyuk: MAX_BUYUK });
    esit(k.deneme, 0, "kotada hızlı tekrar faydasız");
    esit(k.buyukDeneme, 1);
    esit(k.bekle, true);
    esit(k.durdur, false);
    esit(kotaKarari({ buyukDeneme: MAX_BUYUK - 1, maxBuyuk: MAX_BUYUK }).durdur, true);
  });

  await test("eksik sayaçlar sıfırdan başlar", () => {
    const k = tekrarKarari({ maxDeneme: MAX_DENEME, maxBuyuk: MAX_BUYUK });
    esit(k.deneme, 1);
    esit(k.buyukDeneme, 0);
  });

  grup("orkestra — yarıda kalan işlem izi (kredi koruması)");

  await test("izi olmayan iş temiz sayılır", () => {
    esit(opTamamlandiMi({}), false);
    esit(opTamamlandiMi({ op: null }), false);
  });

  await test("SESLENDIRME: task id yazılmışsa sonuç kaydedilmiş demektir", () => {
    // Worker isteği attı, task_id'yi yazdı, sonra öldü → iz duruyor ama kredi zaten harcandı
    // ve sonucu elimizde. İşi durdurmaya gerek yok, aynı task beklenir.
    esit(opTamamlandiMi({ op: { adim: "SESLENDIRME" }, ses_task_id: "t1" }), true);
    esit(opTamamlandiMi({ op: { adim: "SESLENDIRME" } }), false, "kanıt yoksa DURMALI");
  });

  await test("FLOW_URETIM: üretilen URL'ler yazılmışsa sonuç kaydedilmiş demektir", () => {
    esit(opTamamlandiMi({ op: { adim: "FLOW_URETIM" }, flow_bekleyen: { idx: 0, urller: ["u1"] } }), true);
    esit(opTamamlandiMi({ op: { adim: "FLOW_URETIM" }, flow_bekleyen: { idx: 0, urller: [] } }), false, "boş URL listesi kanıt değildir");
    esit(opTamamlandiMi({ op: { adim: "FLOW_URETIM" }, flow_bekleyen: null }), false);
    esit(opTamamlandiMi({ op: { adim: "FLOW_URETIM" } }), false, "kanıt yoksa DURMALI");
  });

  await test("GORSEL_DEGISTIRME: bekleyen.url yazılmışsa sonuç kaydedilmiş demektir", () => {
    // Faz 1 tamamlandı (URL alındı, persist edildi) ama Faz 2 (indirme) henüz bitmedi.
    // Worker ölünce iz duruyor; kanıt: bekleyen.url VAR ve bekleyen.idx === gorsel_degistir_idx.
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, gorsel_degistir_idx: 3, gorsel_degistir_bekleyen: { idx: 3, url: "https://cdn.flow/abc" } }), true, "bekleyen.url var + idx eşleşir → tamamlandı");
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, gorsel_degistir_idx: 3, gorsel_degistir_bekleyen: { idx: 3, url: "" } }),  false, "boş URL kanıt değildir");
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" } }), false, "bekleyen yoksa DURMALI");
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, gorsel_degistir_bekleyen: null }), false, "null bekleyen kanıt değildir");
  });

  await test("GORSEL_DEGISTIRME: grup kaydı {idxler, urller} — ilk kare sıradaki kareyse kanıt", () => {
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, gorsel_degistir_idx: 4, gorsel_degistir_bekleyen: { idxler: [4, 7, 9], urller: ["a", "b", "c"] } }), true);
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, gorsel_degistir_idx: 4, gorsel_degistir_bekleyen: { idxler: [4, 7], urller: [] } }), false, "boş liste kanıt değil");
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, gorsel_degistir_idx: 10, gorsel_degistir_bekleyen: { idxler: [4, 7], urller: ["a", "b"] } }), false, "başka grubun kaydı");
  });

  await test("GORSEL_DEGISTIRME: eski video_urller[idx] kanıt sayılmaz", () => {
    // Görsel değiştirme başlamadan önce o indekste eski URL zaten vardı.
    // Faz 1 hiç çalışmadan worker ölürse, eski URL yanlış pozitif olmamalı.
    esit(opTamamlandiMi({ op: { adim: "GORSEL_DEGISTIRME" }, video_urller: ["old_url_0", "old_url_1"] }), false, "eski video_urller kanıt değil, sadece bekleyen geçerli");
  });

  await test("GORSEL_DEGISTIRME: bekleyen idx ≠ istenen idx → kanıtsız (farklı replacement)", () => {
    // idx=8 replace isteniyor; ama pending idx=3 (önceki terk edilmiş replacement).
    // Yanlış blob idx=8'e yazılmamalı; kanıtsız → worker dur sinyali.
    esit(opTamamlandiMi({
      op: { adim: "GORSEL_DEGISTIRME" },
      gorsel_degistir_idx: 8,
      gorsel_degistir_bekleyen: { idx: 3, url: "https://cdn.flow/old" }
    }), false, "bekleyen.idx !== gorsel_degistir_idx → kanıtsız");
    esit(opTamamlandiMi({
      op: { adim: "GORSEL_DEGISTIRME" },
      gorsel_degistir_idx: 3,
      gorsel_degistir_bekleyen: { idx: 3, url: "https://cdn.flow/abc" }
    }), true, "idx eşleşirse kanıtlı");
  });

  await test("tanınmayan adım kanıtsız sayılır (fail-closed)", () => {
    // Yeni bir kredi harcayan adım eklenip buraya kaydı unutulursa, güvenli taraf DURMAKTIR.
    esit(opTamamlandiMi({ op: { adim: "YENI_ADIM" }, ses_task_id: "t1" }), false);
  });

  grup("orkestra — sağlayıcı oran limiti (istekten isteğe)");

  await test("ilk istekte bekleme yok", () => {
    esit(beklemeKalani(0, 10000, 1_000_000), 0, "hiç istek atılmamışken beklenmez");
    esit(beklemeKalani(null, 10000, 1_000_000), 0);
  });

  await test("aradaki iş süresi beklemeden SAYILIR", () => {
    // Asıl kazanç bu: indirme 7 sn sürdüyse geriye 3 sn kalır, tekrar 10 sn beklenmez.
    esit(beklemeKalani(1_000_000, 10000, 1_007_000), 3000, "geçen süre düşülmeli");
    esit(beklemeKalani(1_000_000, 10000, 1_010_000), 0, "pencere dolduysa bekleme kalmaz");
    esit(beklemeKalani(1_000_000, 10000, 1_060_000), 0, "üretim uzun sürdüyse hiç beklenmez");
  });

  await test("pencere dolmadıysa kalan süre kadar beklenir", () => {
    esit(beklemeKalani(1_000_000, 10000, 1_000_000), 10000, "hemen ardından tam pencere");
    esit(beklemeKalani(1_000_000, 10000, 1_002_500), 7500);
  });

  await test("saat geri giderse bekletmez (kilitlenme yok)", () => {
    // Sistem saati geri alınırsa negatif geçen süre sonsuz beklemeye dönüşmemeli.
    esit(beklemeKalani(2_000_000, 10000, 1_000_000), 0);
  });
}
