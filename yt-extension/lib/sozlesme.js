// Durum makinesi ve mesaj kanalının TEK KAYNAĞI.
//
// Neden var: aynı sözleşme (durum adları, onay girdisi alan adları, mesaj şekilleri) üç ayrı
// yerde elle tekrarlanıyordu — orkestratör, durum katmanı ve ekranlar. Zamanla birbirinden
// koptular ve bu sessiz kopukluklar gerçek hatalara dönüştü:
//   · atilBekliyor var olmayan `secilen_baslik` alanına bakıyordu (başlığı seçilen iş atlanıyordu)
//   · dashboard tek başlık gönderiyordu, background 3'lü dizi bekliyordu (akış kilitleniyordu)
//   · BASLIK_PAKETI durumu ekranın haritalarında yoktu (ilerleme çubuğu başa sarıyordu)
//
// Kural: yeni bir durum ya da mesaj eklenirken ÖNCE burası güncellenir. test/sozlesme.test.js
// kaynakları tarayıp sapmayı yakalar, böylece kopukluk sessiz kalamaz.

// --- Durumlar ---------------------------------------------------------------

// Akışın sırası: ekranlar ilerleme çubuğunu buradan türetebilir.
export const AKIS_DURUMLARI = [
  "SIRADA",
  "KONU_BULMA",
  "ONAY_BEKLIYOR_KONU",
  "ARASTIRMA_YAPILIYOR",
  "ANLATI_HAZIRLANIYOR",
  "SENARYO_YAZILIYOR",
  "GEMINI_KONTROL",
  "GEMINI_ONAY_BEKLIYOR",
  "SENARYO_DUZELTILIYOR",
  "BASLIK_VE_PAKET",
  "ONAY_BEKLIYOR_BASLIK",
  "GORSEL_PROMPT",
  "ONAY_BEKLIYOR_PROMPT",
  "MEDYA_PLAN",
  "FLOW_URETIM",
  "ONAY_BEKLIYOR_GORSEL",
  "SESLENDIRME",
  // Açıklama + bölümlendirme SRT'ye dayanır; bu yüzden seslendirmeden ÖNCE üretilemez.
  // Eski BASLIK_PAKETI adımı (4b) buraya taşındı ve tek açıklamaya indi.
  "ACIKLAMA_YAZILIYOR",
  "ONAY_BEKLIYOR_VIDEO",
  "FFMPEG_MONTAJ"
];

// TEST MODU — yayınlanmayacak deneme videoları için atlanan adımlar.
//
// Senkron/görsel denemelerinde asıl maliyet üretimin kendisi değil, YAYIN için gereken
// adımlar: 20 başlık önerisi, açıklama + bölümlendirme, kalite raporu. Hiçbiri deneme
// videosunda kullanılmıyor ama her turda token yakıyor.
//
// Atlanmayanlar bilinçli: senaryo (her şeyin girdisi), görsel promptları (test edilen şey),
// Flow üretimi (senkron gözle ancak görselle doğrulanır) ve montaj.
export const TEST_ATLANAN_DURUMLAR = [
  "GEMINI_KONTROL", "GEMINI_ONAY_BEKLIYOR", "SENARYO_DUZELTILIYOR",
  "BASLIK_VE_PAKET", "ONAY_BEKLIYOR_BASLIK",
  "ACIKLAMA_YAZILIYOR",
];

// İşin artık ilerlemediği durumlar.
export const BITMIS_DURUMLARI = ["TAMAM", "IPTAL", "HATA"];

// "Biteni temizle" yalnızca bunları siler — HATA hariç.
// HATA: kredi harcanmış medya içerebilir; explicit sil + confirm gerekir.
export const SONLANDIRILMIS_DURUMLARI = ["TAMAM", "IPTAL"];

// Ana akış dışı durmlar: operatör tarafından tetiklenen, kısa ömürlü işlem durumları.
// AKIS_DURUMLARI'nda değiller — ilerleme çubuğu sırası yoktur — ama TUM_DURUMLAR'a dahiller.
export const YAN_DURUMLAR = [
  "GORSEL_DEGISTIRME", // operatör tek bir kareyi yeniden ürettiriyor (Flow kredisi harcar)
  "EK_GORSEL_YAZILIYOR", // operatör storyboard'a ek sahne ekliyor (Claude)
];

export const TUM_DURUMLAR = [...AKIS_DURUMLARI, ...BITMIS_DURUMLARI, ...YAN_DURUMLAR];

// Montaj sürerken storyboard dondurulur: render'a giren medya altından değişmemeli.
export const MONTAJ_DURUMLARI = ["FFMPEG_MONTAJ"];

// --- Render motorları -------------------------------------------------------
//
// İki motor, iki farklı çalışma modu:
//   ffmpeg → tamamen otomatik, deterministik, iptal edilebilir, worker ölümüne dayanıklı.
//            Gece kuyruğu ve toplu üretim bu yolda.
//   capcut → aynı iş ~8 kat hızlı (5 dk video: 238,7 sn → 30 sn, ölçüldü) ve zengin kurgu
//            dili açıyor; karşılığında operatör Export'a basmak zorunda, yani UNATTENDED
//            DEĞİL. Çıktı da deterministik değil: operatör timeline'a dokunabilir.
//
// Durum adı (FFMPEG_MONTAJ) BİLEREK değişmiyor: şema göçü riski almadan motor ayrımı job
// alanlarıyla yapılıyor. İleride büyük durum temizliğinde VIDEO_MONTAJ'a geçilir.
export const MONTAJ_MOTORLARI = ["ffmpeg", "capcut"];
export const VARSAYILAN_MONTAJ_MOTORU = "ffmpeg";

// render_asama: UI etiketi DEĞİL, restart sonrası karar veren gerçek lifecycle durumu.
// Worker ölüp iş yeniden ele alındığında "neredeydik" sorusunu bu alan cevaplıyor.
// Yalnızca GERÇEKTEN kalıcılaşan aşamalar listede. "proje_hazir" ve "dogrulaniyor" gibi
// ara adımlar tek tik içinde geçiliyor ve hiç yazılmıyor — listede durmaları, restart
// sonrası karşılaşılabilecek bir durum varmış izlenimi verirdi.
export const RENDER_ASAMALARI = {
  ffmpeg: ["render", "tamam"],
  // capcut: proje kurulduktan sonra top operatörde — export_bekliyor uzun sürebilir.
  capcut: ["hazirlik", "medya_yukleniyor", "export_bekliyor", "cikti_yaziliyor", "tamam"],
};

export function renderAsamasiGecerliMi(motor, asama) {
  const liste = RENDER_ASAMALARI[motor];
  return Array.isArray(liste) && liste.includes(asama);
}

// --- Onay kapıları ----------------------------------------------------------

// A/B testi için seçilecek başlık sayısı. Hem background doğrulaması hem dashboard UI'ı
// buradan okur; ikisi ayrı sabit tuttuğu sürece biri değişince diğeri sessizce reddediyordu.
export const BASLIK_SECIM_ADEDI = 3;

// Onay bekleyen her durum → "operatör girdisi GELDİ mi?" yordamı.
//
// Bu tablo iki soruyu birden cevaplar ve bu yüzden tek olmak zorundadır:
//   1. Orkestratör: bu durumda hızlı zincirleme yapma, operatörü bekle (anahtar kümesi).
//   2. Kuyruk seçimi: girdisi gelmemiş iş "atıl"dır, arkasındaki kuyruğu kilitlemesin (yordam).
// Ayrı ayrı yazıldıklarında biri `secilen_basliklar`, diğeri `secilen_baslik` diyordu.
export const ONAY_GIRDISI = {
  ONAY_BEKLIYOR_KONU: (job) => !!job.secilen_konu,
  ONAY_BEKLIYOR_BASLIK: (job) => Array.isArray(job.secilen_basliklar) && job.secilen_basliklar.length >= BASLIK_SECIM_ADEDI,
  GEMINI_ONAY_BEKLIYOR: (job) => !!job.elleOnay,
  ONAY_BEKLIYOR_PROMPT: (job) => !!job.elleOnay,
  ONAY_BEKLIYOR_GORSEL: (job) => !!job.elleOnay,
  ONAY_BEKLIYOR_VIDEO: (job) => !!job.elleOnay
};

export const ONAY_DURUMLARI = new Set(Object.keys(ONAY_GIRDISI));

// Operatör girdisi bekleyen ve o girdiyi HENÜZ ALMAMIŞ iş "atıl"dır: tik ne yaparsa yapsın
// ilerlemez, dolayısıyla kuyrukta atlanmalıdır. Girdi geldiği anda yeniden işlenebilir olur.
export function atilBekliyor(job) {
  // CapCut export beklemesi de operatörde: top onda, akış bu işte ilerleyemez. Sıradaki işler
  // bu yüzden beklemesin (export yoklaması tik'te ayrıca yapılır, bkz. background exportKuyruguYokla).
  if (job && job.durum === "FFMPEG_MONTAJ" && job.render_asama === "export_bekliyor") return true;
  const girdiVarMi = ONAY_GIRDISI[job && job.durum];
  return girdiVarMi ? !girdiVarMi(job) : false;
}

// --- Mesaj kanalı -----------------------------------------------------------

// Ekranların background'a gönderebileceği mesaj tipleri. Ekran, burada olmayan bir tip
// gönderirse background "bilinmeyen mesaj tipi" der ve kullanıcı sebebini göremez.
export const MESAJ_TIPLERI = [
  "konuEkle",
  "mcpDuzenle", // yalnız Claude köprüsü (lib/mcp-kopru.js): duzenle.json biçimiyle anında düzenleme
  "mcpGorselKaydet", // yalnız Claude köprüsü: görsel onayında kareleri iş klasörüne yazar
  "mcpKapakKaydet", // yalnız Claude köprüsü: üretilmiş kapakları iş klasörüne yazar (kapak-A-1.jpg)
  "jobBitir", // operatör işi bitmemiş olsa da TAMAM sayar (kalan adımlar atlanır, medya korunur)
  "tik",
  "saglikKontrol",
  "gecmisiTemizle",
  "flowKurtarmaAdayi",
  "yenidenDene",
  "sesTaskAta",
  "kapakUret",
  "shortsYaz",
  "shortsIsAc",
  "konuSec",
  "konuYenile",
  "baslikSec",
  "montajaDon",
  "onayVer",
  "geminiOnayla",
  "geminiDuzelt",
  "gorselKullanimi",
  "gorselDegistir",
  "gorselPromptEkle",
  "gorselCapaYenile",
  "kredi",
  "analyticsCek",
  "jobIptal",
  "jobPatch",
  "ayarPatch",
  "capcutKatalog",
  "onerileriTemizle",
  "artifactYenile",
  "artifactKurtar",
  "adimaDon",
  "renderIptal",
  "kanalListe",
  "kanalYukle",
  "kanalKaydet"
];

// Pipeline'ı İLERLETEN operatör mesajları. Bu tiplerin hepsi background.js'te `ilerlet()`
// üzerinden geçer: önce duraklatma bayrağı kaldırılır (lib/yasam.js), sonra tik tetiklenir.
//
// Neden liste: eskiden freni yalnızca "tik" mesajı ("Devam ettir" düğmesi) bırakıyordu.
// Uzantı yeniden yüklendikten sonra operatör konu seçse, onay verse, başlık seçse bile iş
// duruma geçiyor ama alarm duraklatılmış olduğu için hiç işlenmiyordu — akış sessizce ölüyordu.
// Burada olmayan tipler bilinçli olarak dışarıda: renderIptal/jobIptal DURDURUR, konuYenile ve
// gorselKullanimi aynı kapıda kalır, kredi/ayarPatch/jobPatch/saglikKontrol akışa dokunmaz.
export const ILERLETEN_MESAJLAR = [
  "konuEkle",
  "tik",
  "yenidenDene",
  "konuSec",
  "baslikSec",
  "montajaDon",
  "onayVer",
  "geminiOnayla",
  "geminiDuzelt",
  "gorselDegistir",
  "gorselPromptEkle",
  "artifactYenile",
  "artifactKurtar",
  "adimaDon",
  "sesTaskAta",
  "shortsIsAc"
];

// jobPatch ile ekranlardan yazılabilen alanlar. Buraya eklenmeyen bir alan sessizce
// yok sayılır — ekranda "kaydedildi" görünüp hiçbir şey yazılmaması bu yüzden oluyordu.
// altyazi_stili BURADA YOK: onayVer mesajıyla atomik yönetiliyor (background.js).
// montaj_revizyon ve final_video da yok: sistem invariant'ı, UI doğrudan yazamaz.
export const JOB_PATCH_ALANLARI = ["senaryo", "baslik", "gemini_notu", "gorsel_promptlar", "gorsel_capalar", "baslik_paketleri", "aciklama", "kaynakca", "bolumler", "youtube_video_id", "published_at"];

// Altyazı preset, animasyon ve mod listesi — TEK KAYNAK.
// background.js (onayVer validasyonu) ve dashboard.js (kart UI) buradan okur.
// ffmpeg-helper/server.js kendi ALTYAZI_PRESETLERI/ANIMASYONLARI sabitlerini tutar;
// test/sunucu.test.js her iki listenin aynı olduğunu doğrular.
export const ALTYAZI_PRESETLERI    = ["classic", "youtube_bold", "documentary", "impact", "box", "minimal", "neon"];
export const ALTYAZI_ANIMASYONLARI = ["none", "fade"];
// altyazi_stili.mode — cue render modu:
//   phrase      → tüm cue tek seferde görünür (mevcut davranış)
//   active_word → konuşulan kelime vurgulanır (kelime_zamanlari gerektirir)
export const ALTYAZI_MODLARI = ["phrase", "active_word"];
// altyazi_stili.kapali — altyazıyı görsel olarak tamamen düşürür (her iki motorda da).
// Moda değil AYRI bir bayrağa bağlı, çünkü SRT yine ŞART: sahne kesimleri, geçiş noktaları
// ve süreler SRT cue zamanlarından türüyor. Kapatılan yalnızca ekrandaki metin.

// Medya üretim stratejisi — TEK KAYNAK.
//   full_flow  → tüm sahneler Flow'dan üretilir (mevcut davranış)
//   flow_foto  → LLM sahne başına Wikimedia/Pexels/Flow kararı verir (adapter bekleniyor)
export const MEDYA_MODLARI = ["full_flow", "flow_foto"];
export const MEDYA_KAYNAK_TURLERI = ["flow", "real_photo"];

// --- Artifact bağımlılık sistemi — v0.23 -------------------------------------

// Artifact bağımlılık DAG'ı — SADECE doğrudan kenarlar.
// artifact.invalidate() BFS ile tüm torunları stale yapar; geçişlilik burada yazılmaz.
//
// Anahtarlar iki türlü:
//   1. Job alan adları (senaryo, gemini_notu) — jobPatch'ten tetiklenirken kullanılır.
//   2. Artifact adları (gemini, gorselPromptlar, images, ses, altyazi) — BFS traversal sırasında
//      bir artifact stale olunca onun torunlarına ulaşmak için kullanılır.
//
// Kural: görsel değişimi sesi etkilemez — ses senaryodan üretilir; bu bağlantı yoktur.
export const INVALIDASYON_DAG = {
  // --- Job alanı → doğrudan etkilenen artifact'lar ---
  source:           ["research"],
  evidence:         ["research"],
  evidencePack:     ["research"],
  research:         ["narrative", "senaryo"],
  narrative:        ["senaryo"],
  senaryo:          ["gemini", "gorselPromptlar", "ses"],   // doğrudan; baslik/images/mp4 BFS ile
  gemini_notu:      ["baslik", "gorselPromptlar"],           // ses/altyazı etkilenmez

  // --- Artifact → doğrudan downstream artifact'lar ---
  gemini:           ["baslik", "gorselPromptlar"],
  gorselPromptlar:  ["images", "mp4"],                       // images: tüm üretilmiş kareler
  images:           ["mp4"],
  ses:              ["altyazi", "mp4"],
  altyazi:          ["mp4", "aciklama"],                     // bölümlendirme SRT'den türer

  // Terminaller (downstream yok)
  baslik:           [],
  baslik_paketleri: [],
  aciklama:         [],
  mp4:              [],
};

// "Buradan yeniden üret" → artifact adı : başlatılacak durum.
// images ve altyazi özel akışla işlenir (background.js'de).
export const ARTIFACT_YENILE_DURUM = {
  source:          "ARASTIRMA_YAPILIYOR",
  evidence:        "ARASTIRMA_YAPILIYOR",
  evidencePack:    "ARASTIRMA_YAPILIYOR",
  research:        "ARASTIRMA_YAPILIYOR",
  narrative:       "ANLATI_HAZIRLANIYOR",
  gemini:          "GEMINI_KONTROL",
  baslik:          "BASLIK_VE_PAKET",
  gorselPromptlar: "GORSEL_PROMPT",
  ses:             "SESLENDIRME",
  aciklama:        "ACIKLAMA_YAZILIYOR",
  mp4:             "ONAY_BEKLIYOR_VIDEO",
};
