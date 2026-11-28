// Orkestratörün KARAR ÇEKİRDEĞİ: bir adım patladığında ne yapılacağı.
//
// Bu mantık tik() içinde iç içe if/else olarak yaşıyordu ve test edilemiyordu — oysa projenin
// en pahalı hatası tam buradan çıkar: sonucu bilinmeyen bir isteği "sıradan hata" sayıp
// otomatik tekrar etmek, aynı işi ikinci kez ücretlendirir. Saf fonksiyonlara ayrılınca her
// dal doğrudan sınanabilir hale gelir (bkz. test/orkestra.test.js).
//
// Adaptörler hata TÜRÜNÜ mesaj metnine gömülü işaretlerle bildirir (FLOW_BELIRSIZ,
// SES_TASK_GECERSIZ...). Bu, tarayıcı uzantısı sınırları arasında (sayfa bağlamı →
// executeScript → worker) tip bilgisini taşımanın en dayanıklı yolu: araya giren her katman
// Error nesnesini düzleştiriyor, mesaj metni ise korunuyor.

export const SINIF = {
  // İstek sağlayıcıya ULAŞMIŞ olabilir ama sonucu bilinmiyor. Otomatik tekrar KREDİYİ İKİNCİ
  // KEZ harcayabilir → dur, operatörü çağır. Yarıda kalan işlem izi (op) KORUNUR.
  BELIRSIZ: "belirsiz",
  // Seslendirme görevi kalıcı olarak kullanılamaz (sunucuda yok / failed), makul sürede bitmedi
  // ya da zorunlu altyazı üretilemedi. Otomatik ilerleme/render durur.
  SES_DURDUR: "ses_durdur",
  ENGEL: "engel",
  // Oturum düşmüş. Ölümcül değil: sayaç ilerletmeden bekle, operatör giriş yapınca devam eder.
  OTURUM: "oturum",
  // Sağlayıcı kotası dolmuş. Hızlı tekrar faydasız; soğuma turu say.
  KOTA: "kota",
  // Sıradan hata: iki kademeli otomatik tekrar (hızlı denemeler → soğumalı turlar).
  GENEL: "genel"
};

// SIRA ÖNEMLİ: bir mesaj birden çok desene uyabilir. Örneğin oturum düşmesi metninde "quota"
// geçebilir; en spesifik ve en pahalı sonucu olan sınıf önce gelir.
const DESENLER = [
  // FLOW_EN_BOY: dikey istenip yatay geldi. Kredi harcandı; otomatik tekrar aynı sonucu yeniden
  // ücretlendirir → belirsizle aynı yol: dur, operatörü çağır.
  [SINIF.BELIRSIZ, /FLOW_BELIRSIZ|SES_BELIRSIZ|FLOW_EN_BOY/i],
  // CAPCUT_ENGEL: sürüm uyumsuzluğu gibi tekrar denemenin değiştirmeyeceği montaj engeli; hemen durur.
  [SINIF.ENGEL, /FLOW_ENGEL|CAPCUT_ENGEL/i],
  [SINIF.SES_DURDUR, /SES_TASK_GECERSIZ|SES_ZAMAN_ASIMI|SES_ALTYAZI_YOK|YEREL_TTS_DURDU/i],
  [SINIF.OTURUM, /oturum/i],
  [SINIF.KOTA, /quota|exhausted|resource has been exhausted|rate.?limit/i]
];

export function hataSinifla(mesaj) {
  // «…» içindeki model alıntısı sınıflamaya girmez: modelin yazdığı "oturum"/"quota" kelimesi
  // gerçek bir oturum ya da kota hatası değildir.
  const m = String(mesaj || "").replace(/«[^»]*»/g, "");
  for (const [sinif, desen] of DESENLER) if (desen.test(m)) return sinif;
  return SINIF.GENEL;
}

// Belirsiz sonuçta hangi sağlayıcının kredisi risk altında? (İş üzerine bayrak yazmak için.)
export const sesMi = (mesaj) => /SES_BELIRSIZ/i.test(String(mesaj || ""));

// Seslendirme durdurma nedeni: task KANITLI olarak kullanılamaz mı, yoksa yalnızca gecikti mi?
// İlkinde task izi hemen temizlenir (yeniden denemek boşuna); ikincisinde iz korunur ki
// operatör sağlayıcıda kontrol edip karar verebilsin.
export const sesTaskiOlduMu = (mesaj) => /SES_TASK_GECERSIZ/i.test(String(mesaj || ""));

// İşaretleri kullanıcıya gösterilecek metinden temizle — operatör "SES_TASK_GECERSIZ:" görmemeli.
export function hataMetni(mesaj) {
  return String(mesaj || "")
    .replace(/^Error:\s*/i, "")
    .replace(/(?:flow:\s*)?(?:FLOW|SES)_BELIRSIZ:\s*/i, "")
    .replace(/FLOW_EN_BOY:\s*/i, "")
    .replace(/(?:flow:\s*)?FLOW_ENGEL:\s*/i, "")
    .replace(/(?:capcut:\s*)?CAPCUT_ENGEL:\s*/i, "")
    .replace(/SES_(?:TASK_GECERSIZ|ZAMAN_ASIMI|ALTYAZI_YOK):\s*/i, "")
    .replace(/YEREL_TTS_DURDU:\s*/i,"")
    .trim();
}

// --- Tekrar politikası ------------------------------------------------------

// İki kademeli: aynı adımda MAX_DENEME hızlı deneme, sonra soğumalı tur (her tur alarmı bekler).
// MAX_BUYUK tur da dolarsa iş durur ve operatör çağrılır.
//
// Dönen karar:
//   deneme / buyukDeneme → yeni sayaç değerleri
//   durdur               → iş HATA'ya düşsün mü
//   bekle                → hızlı zincirleme kapatılsın mı (alarmı bekle)
export function tekrarKarari({ deneme = 0, buyukDeneme = 0, maxDeneme, maxBuyuk }) {
  const yeniDeneme = Number(deneme) + 1;
  if (yeniDeneme < maxDeneme) {
    return { deneme: yeniDeneme, buyukDeneme: Number(buyukDeneme), durdur: false, bekle: false };
  }
  // Hızlı denemeler tükendi: soğuma turu.
  const yeniBuyuk = Number(buyukDeneme) + 1;
  return { deneme: 0, buyukDeneme: yeniBuyuk, durdur: yeniBuyuk >= maxBuyuk, bekle: yeniBuyuk < maxBuyuk };
}

// Kota dalı hızlı deneme yapmaz: doğrudan soğuma turu sayar.
export function kotaKarari({ buyukDeneme = 0, maxBuyuk }) {
  const yeniBuyuk = Number(buyukDeneme) + 1;
  return { deneme: 0, buyukDeneme: yeniBuyuk, durdur: yeniBuyuk >= maxBuyuk, bekle: true };
}

// --- Yarıda kalan işlem izi (op-lease) --------------------------------------

// Worker, kredi harcayan isteği gönderdikten SONRA ama sonucu yazmadan ÖNCE ölmüş olabilir.
// Tik başında duran bir iz bunu gösterir. Sonucun yine de kaydedildiğine dair KANIT varsa iz
// sessizce temizlenir; kanıt yoksa otomatik tekrar durdurulur (kredi korunur).
export function opTamamlandiMi(job) {
  const op = job && job.op;
  if (!op) return false;
  if (op.adim === "SESLENDIRME") return !!job.ses_task_id;
  if (op.adim === "FLOW_URETIM") {
    const b = job.flow_bekleyen;
    return !!(b && Array.isArray(b.urller) && b.urller.length);
  }
  if (op.adim === "GORSEL_DEGISTIRME") {
    // Grup kaydı {idxler, urller}; eski tek kare kaydı {idx, url} da okunur.
    const b = job.gorsel_degistir_bekleyen;
    if (b && Array.isArray(b.idxler)) {
      return Array.isArray(b.urller) && b.urller.length > 0 && Number(b.idxler[0]) === Number(job.gorsel_degistir_idx);
    }
    return !!(b && b.url && Number(b.idx) === Number(job.gorsel_degistir_idx));
  }
  return false;
}

// --- Sağlayıcı oran limiti: istekler arası asgari aralık ---------------------

// Flow üretim istekleri arasında en az `aralikMs` bırakılır. Ölçü İSTEKTEN İSTEĞE'dir:
// aradaki indirme/işleme süresi de beklemeden sayılır.
//
// Eskiden bekleme, grup indirildikten SONRA sabit 10 sn uygulanıyordu. İki ayrı zararı vardı:
//   · indirmede geçen 3-8 sn beklemeden sayılmıyordu → grup başına o kadar boş bekleme
//     (80 karelik bir işte ~27 grup, yani dakikalarca),
//   · bekleme worker'ı bloke ediyordu; MV3 worker'ı o sırada ölürse bekleme boşa gidiyordu.
// Kalan süreyi döndürmek ikisini de çözer: çağıran tarafta bekleme tik zincirine bırakılır.
export function beklemeKalani(sonIstekTs, aralikMs, simdi = Date.now()) {
  const son = Number(sonIstekTs || 0);
  if (!son) return 0; // ilk istek: bekleme yok
  const gecen = simdi - son;
  if (!Number.isFinite(gecen) || gecen < 0) return 0; // saat geri gitti → bekletme
  return gecen >= aralikMs ? 0 : aralikMs - gecen;
}
