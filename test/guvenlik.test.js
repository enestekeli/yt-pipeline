// ffmpeg-helper güvenlik katmanı: Host doğrulaması, origin kilidi, token karşılaştırması.
//
// Bu üç fonksiyon yerel makinede render başlatabilen tek kapıyı koruyor ve şimdiye dek hiç
// test edilmemişti — server.js listen()'i modül tepesinde çağırdığı ve hiçbir şey dışa
// aktarmadığı için import edilemiyordu. Artık require.main koruması var: modül require
// edildiğinde sunucu AÇILMAZ, saf mantık doğrudan çağrılabilir.

import { test, grup, esit, dogru } from "./yardimci.js";

const istek = (headers) => ({ headers: headers || {} });

export default async function calistir() {
  const { createRequire } = await import("node:module");
  const req = createRequire(import.meta.url);
  const S = req("../ffmpeg-helper/server.js");

  grup("helper — Host doğrulaması (DNS rebinding)");

  await test("loopback adları kabul edilir", () => {
    for (const h of ["127.0.0.1:8765", "localhost:8765", "127.0.0.1", "LOCALHOST", "[::1]:8765"]) {
      dogru(S.hostGecerli(istek({ host: h })), "reddedilmemeliydi: " + h);
    }
  });

  await test("saldırganın alan adı reddedilir", () => {
    // DNS rebinding: saldırgan kendi alan adını 127.0.0.1'e çözdürür. Tarayıcı isteği aynı
    // origin sayar, Origin başlığı GÖNDERİLMEZ ve cevap sayfaya okunabilir hale gelir.
    // Origin tabanlı kontroller bu senaryoda kördür; ayırt eden tek şey Host'tur.
    for (const h of ["evil.example.com", "evil.example.com:8765", "127.0.0.1.evil.com", "attacker.io"]) {
      dogru(!S.hostGecerli(istek({ host: h })), "reddedilmeliydi: " + h);
    }
  });

  await test("Host başlığı olmayan istek reddedilir", () => {
    dogru(!S.hostGecerli(istek({})));
    dogru(!S.hostGecerli(istek({ host: "" })));
  });

  grup("helper — origin kilidi");

  await test("web sayfası origin'i reddedilir", () => {
    dogru(!S.izinliOrigin(istek({ origin: "https://ornek.com" })), "web sayfası render başlatamamalı");
    dogru(!S.izinliOrigin(istek({ origin: "http://127.0.0.1:3000" })), "yerel web sunucusu da web sayfasıdır");
  });

  await test("geçerli extension origin'i kabul edilir", () => {
    const uzanti = "chrome-extension://" + "a".repeat(32);
    S._test.bagliOriginKur(null);
    esit(S.izinliOrigin(istek({ origin: uzanti })), uzanti);
  });

  await test("kilit kurulduktan sonra BAŞKA bir extension reddedilir", () => {
    const sahip = "chrome-extension://" + "a".repeat(32);
    const yabanci = "chrome-extension://" + "b".repeat(32);
    S._test.bagliOriginKur(sahip);
    esit(S.izinliOrigin(istek({ origin: sahip })), sahip);
    esit(S.izinliOrigin(istek({ origin: yabanci })), null, "makinedeki başka uzantı helper'ı sahiplenememeli");
    S._test.bagliOriginKur(null);
  });

  await test("geçersiz biçimli extension kimliği reddedilir", () => {
    // Extension kimlikleri tam 32 harf, yalnız a-p aralığında.
    for (const o of ["chrome-extension://kisa", "chrome-extension://" + "z".repeat(32), "chrome-extension://" + "a".repeat(31)]) {
      esit(S.izinliOrigin(istek({ origin: o })), null, "kabul edilmemeliydi: " + o);
    }
  });

  await test("Origin'siz istek (uzantı SW / yerel süreç) '*' döner", () => {
    // Bilinçli ödün: uzantı service worker'ının localhost fetch'inde Origin gönderip
    // göndermediği doğrulanmadı, bu yüzden varsayılan gevşek. STRICT_ORIGIN=1 ile kapatılır.
    // Asıl uzaktan risk olan DNS rebinding'i Host kontrolü zaten kapatıyor.
    esit(S.izinliOrigin(istek({})), "*");
  });

  grup("helper — oturum anahtarı");

  await test("doğru token kabul edilir", () => {
    dogru(S.tokenGecerli(istek({ authorization: "Bearer " + S._test.token() })));
  });

  await test("yanlış, eksik ve kısa token reddedilir", () => {
    const t = S._test.token();
    dogru(!S.tokenGecerli(istek({})), "başlıksız istek reddedilmeli");
    dogru(!S.tokenGecerli(istek({ authorization: "Bearer " })), "boş token reddedilmeli");
    dogru(!S.tokenGecerli(istek({ authorization: "Bearer " + t.slice(0, -1) })), "kısa token reddedilmeli");
    dogru(!S.tokenGecerli(istek({ authorization: "Bearer " + "0".repeat(t.length) })), "yanlış token reddedilmeli");
  });

  await test("token her süreçte rastgele ve yeterince uzun", () => {
    dogru(S._test.token().length >= 32, "token kısa olmamalı");
    dogru(/^[0-9a-f]+$/.test(S._test.token()), "token hex olmalı");
  });

  grup("helper — platform varsayılanları");

  await test("yükleme dizini mutlak yol", () => {
    // Göreli yol, ffmpeg'in kendi cwd'siyle ikinci kez çözülüp macOS'ta her render'ı patlatıyordu.
    const dizin = S._test.yuklemeDir();
    dogru(dizin.startsWith("/") || /^[A-Za-z]:[\\/]/.test(dizin), "mutlak olmalı: " + dizin);
    if (process.platform !== "win32") {
      dogru(!dizin.includes("\\"), "POSIX'te ters bölü kalmamalı: " + dizin);
    }
  });

  await test("donanım encoder'ı platforma göre seçilir", () => {
    esit(S._test.hwEncoder(), process.platform === "darwin" ? "h264_videotoolbox" : "h264_nvenc");
  });

  grup("helper — öğrenci kayıt Excel");

  await test("boş şablon xlsx üretilir ve doldurulan satır okunur", async () => {
    const ExcelJS = req("../ffmpeg-helper/node_modules/exceljs");
    const sablon = await S.ogrenciKayitSablonuOlustur();
    dogru(Buffer.isBuffer(sablon), "şablon Buffer dönmeli");
    dogru(sablon.length > 5000, "xlsx şablon boş olmamalı");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(sablon);
    const ws = wb.getWorksheet("Öğrenci Kayıt");
    ws.getCell("A5").value = "1001";
    ws.getCell("B5").value = "Ayşe";
    ws.getCell("C5").value = "Yılmaz";
    ws.getCell("D5").value = "5";
    ws.getCell("E5").value = "A";
    ws.getCell("I5").value = "Mehmet Yılmaz";
    ws.getCell("M5").value = "Aktif";

    const dolu = Buffer.from(await wb.xlsx.writeBuffer());
    const sonuc = await S.ogrenciKayitExcelOku(dolu);
    esit(sonuc.kayitlar.length, 1, "bir öğrenci okunmalı");
    esit(sonuc.kayitlar[0].ad, "Ayşe");
    esit(sonuc.kayitlar[0].soyad, "Yılmaz");
    esit(sonuc.kayitlar[0].sinif, "5");
  });

  await test("zorunlu alan eksikse satır içe alınmaz", async () => {
    const ExcelJS = req("../ffmpeg-helper/node_modules/exceljs");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await S.ogrenciKayitSablonuOlustur());
    const ws = wb.getWorksheet("Öğrenci Kayıt");
    ws.getCell("B5").value = "Eksik";
    ws.getCell("D5").value = "3";
    const sonuc = await S.ogrenciKayitExcelOku(Buffer.from(await wb.xlsx.writeBuffer()));
    esit(sonuc.kayitlar.length, 0, "eksik satır kayıt olmamalı");
    esit(sonuc.hatalar.length, 1, "eksik satır raporlanmalı");
    dogru(/Soyad/.test(sonuc.hatalar[0].hata), "eksik kolon adı raporda olmalı");
  });
}
