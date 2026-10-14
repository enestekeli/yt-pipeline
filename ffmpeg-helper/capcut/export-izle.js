// CapCut export çıktısını yakala ve DOĞRULA.
//
// CapCut'ın Windows'ta headless render API'si yok; operatör Export'a basıyor. Ama çıktıyı
// PROJE ADIYLA kaydediyor — proje adını biz belirlediğimiz için dosyayı otomatik bulabiliyoruz.
// Böylece tek manuel adım gerçekten tek tuş kalıyor, UI otomasyonuna girmiyoruz.
//
// İki kırılgan nokta var, ikisi de burada karşılanıyor:
//   1. KLASÖR: export klasörünü operatör seçiyor (CapCut son seçimi hatırlıyor). Tek klasöre
//      zorlamak yerine aday klasörler taranıyor.
//   2. YAZIM SÜRESİ: dosya görünür olması bitmiş olması demek değil. Boyut iki ardışık
//      yoklamada aynı kalmadan doğrulamaya geçilmiyor.
//
// Doğrulama şart, çünkü export ayarlarını operatör seçiyor: CapCut varsayılanı 720p'ye
// düşürebiliyor ve kuyrukta birden çok iş varken YANLIŞ projeyi export etmek çok olası.
// Ad eşleşmesi tek başına yetmez — çözünürlük/fps/süre de tutmalı.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const SURE_TOLERANS_SN = 0.5;   // export edilen video planla bu kadar oynayabilir
const FPS_TOLERANS = 0.5;
// Tazelik payı. Referans dosya sistemi damgası (proje klasöründeki proje.damga dosyasının
// mtime'ı), yani aynı türden iki değer karşılaştırılıyor.
//
// PAY 2 SANİYE ve bu keyfi değil: FAT/exFAT (harici diske export edilebilir) mtime'ı 2 sn
// adımlarla tutuyor, yani TAZE bir export damgadan 2 sn'ye kadar eski görünebilir. Daha
// küçük pay o dosya sistemlerinde taze export'u bayat sayar ve iş sonsuza kadar beklemede
// kalır. Ters yöndeki risk — proje üretiminden saniyeler ÖNCE yapılmış bir export'un kabul
// edilmesi — operatörün tam o pencerede aynı adla export etmiş olmasını gerektirir.
// Takılı kalan iş, iki saniyelik pencereden daha kötü bir hatadır.
const TAZELIK_PAYI_MS = 2000;
// Boyut sabit görünse bile dosya "az önce" yazıldıysa henüz bitmemiş olabilir; çağıranın
// yoklama sıklığına güvenmemek için asgari durgunluk şartı.
const ASGARI_DURGUNLUK_MS = 1000;

// CapCut'ın varsayılan olarak kaydettiği yerler + operatörün ayarla ekleyebildikleri.
function adayKlasorler(ekKlasorler = []) {
  const ev = os.homedir();
  return [
    ...(Array.isArray(ekKlasorler) ? ekKlasorler : []),
    path.join(ev, "Desktop"),
    path.join(ev, "Masaüstü"),
    path.join(ev, "Videos"),
    path.join(ev, "Videolar"),
    path.join(ev, "Downloads"),
    path.join(ev, "İndirilenler"),
  ].filter((d) => { try { return fs.statSync(d).isDirectory(); } catch (e) { return false; } });
}

// Aynı adda dosya varsa CapCut " (1)" ekliyor → en YENİ eşleşme alınır.
//
// enErkenMtime: bu andan ESKİ dosyalar aday sayılmaz. Şart, çünkü aynı iş ikinci kez CapCut'a
// gönderildiğinde ÖNCEKİ export dosyası hâlâ diskte duruyor; adı, çözünürlüğü, fps'i ve süresi
// birebir tutar. Tazelik kontrolü olmadan watcher operatör Export'a hiç basmadan "hazır" der
// ve eski videoyu yeni işin çıktısı sanardı. CapCut yolunda "aynı girdi → aynı çıktı" garantisi
// OLMADIĞI için (operatör timeline'a dokunabiliyor) bu sessiz bir yanlış sonuçtur.
// CapCut export dosya adını KESEBİLİYOR (45 karakter — ölçüldü). Ad artık kısa üretiliyor
// ama eski/uzun adlı projeler ve ileride değişebilecek bir sınır için izleyici kesik adı da
// tanımalı: aksi halde operatör export'u alır, iş "export bekleniyor"da sonsuza kadar kalır
// ve 1 GB'lık dosya boşa gider.
//
// Yanlış eşleşme riski düşük tutuluyor: dosya adı proje adının ÖNEKİ olmalı ve en az
// ASGARI_ONEK karakter tutmalı. Üstelik eşleşen dosya ayrıca tazelik (mtime), çözünürlük,
// fps ve SÜRE denetiminden geçiyor — yanlış dosyanın hepsini birden tutturması gerekir.
const ASGARI_ONEK = 20;
// CapCut export dosya adını bu uzunlukta kesiyor (ölçüldü).
const CAPCUT_AD_SINIRI = 45;

function adEsleseniAyikla(ad, projeAdi) {
  const m = /^(.*?)(?: \((\d+)\))?\.mp4$/i.exec(ad);
  if (!m) return false;
  const govde = m[1];
  if (govde.toLowerCase() === projeAdi.toLowerCase()) return true;
  // Önek eşleşmesi YALNIZCA eski uzun adlar için. Yeni adlar 40 karakter tavanıyla
  // üretiliyor ve CapCut onları kesmiyor; orada önek kabul etmek, kazanılmış ad alanı
  // korumasını sebepsiz gevşetirdi (40 karakterlik bir adın 21 karakterlik öneki de aday
  // sayılırdı). Bu dal sadece kesilme İHTİMALİ olan adları kurtarıyor.
  if (projeAdi.length <= CAPCUT_AD_SINIRI) return false;
  return govde.length >= ASGARI_ONEK
    && govde.length < projeAdi.length
    && projeAdi.toLowerCase().startsWith(govde.toLowerCase());
}

function ciktiBul(projeAdi, ekKlasorler = [], enErkenMtime = 0) {
  let enYeni = null;
  for (const dizin of adayKlasorler(ekKlasorler)) {
    let adlar = [];
    try { adlar = fs.readdirSync(dizin); } catch (e) { continue; }
    for (const ad of adlar) {
      if (!adEsleseniAyikla(ad, projeAdi)) continue;
      const tam = path.join(dizin, ad);
      let st;
      try { st = fs.statSync(tam); } catch (e) { continue; }
      if (!st.isFile() || st.size === 0) continue;
      if (enErkenMtime && st.mtimeMs < enErkenMtime - TAZELIK_PAYI_MS) continue;   // önceki turun çıktısı
      if (!enYeni || st.mtimeMs > enYeni.mtimeMs) enYeni = { dosya: tam, boyut: st.size, mtimeMs: st.mtimeMs };
    }
  }
  return enYeni;
}

// ffprobe çıktısını beklenen değerlerle karşılaştır. Dönen liste BOŞSA çıktı kabul edilir.
function ciktiyiDenetle(bilgi, beklenen) {
  const h = [];
  const akislar = (bilgi && bilgi.streams) || [];
  const video = akislar.find((s) => s.codec_type === "video");
  const ses = akislar.find((s) => s.codec_type === "audio");
  if (!video) h.push("video akışı yok");
  if (!ses) h.push("ses akışı yok");
  if (video && beklenen.genislik && Number(video.width) !== Number(beklenen.genislik)) {
    h.push(`çözünürlük ${video.width}x${video.height}, beklenen ${beklenen.genislik}x${beklenen.yukseklik}`);
  } else if (video && beklenen.yukseklik && Number(video.height) !== Number(beklenen.yukseklik)) {
    h.push(`çözünürlük ${video.width}x${video.height}, beklenen ${beklenen.genislik}x${beklenen.yukseklik}`);
  }
  if (video && beklenen.fps) {
    const [pay, payda] = String(video.r_frame_rate || "0/1").split("/");
    const fps = Number(payda) ? Number(pay) / Number(payda) : 0;
    if (Math.abs(fps - Number(beklenen.fps)) > FPS_TOLERANS) h.push(`${fps.toFixed(2)} fps, beklenen ${beklenen.fps}`);
  }
  const sure = Number((bilgi && bilgi.format && bilgi.format.duration) || 0);
  if (beklenen.sure && Math.abs(sure - Number(beklenen.sure)) > SURE_TOLERANS_SN) {
    // Kuyrukta birden çok iş varken yanlış projeyi export etmenin tek belirtisi bu olabilir:
    // ad, çözünürlük ve fps tutar ama süre tutmaz.
    h.push(`süre ${sure.toFixed(1)} sn, beklenen ${Number(beklenen.sure).toFixed(1)} sn (±${SURE_TOLERANS_SN})`);
  }
  return h;
}

// Ad eşleşmeyen adaylar: proje kurulduktan SONRA yazılmış mp4'ler (yeniden eskiye). Operatör export'u
// başka adla kaydedebiliyor (Jacob: dosya masaüstündeydi, iş "export bekleniyor"da kaldı). Yalnız
// enErkenMtime verilmişse kullanılır ve kabul için süre + çözünürlük + fps denetimi şart; iki aday
// birden geçerse hangisinin bu işe ait olduğu bilinemez, kabul edilmez.
function adsizAdaylar(ekKlasorler, enErkenMtime) {
  if (!enErkenMtime) return [];
  const out = [];
  for (const dizin of adayKlasorler(ekKlasorler)) {
    let adlar = [];
    try { adlar = fs.readdirSync(dizin); } catch (e) { continue; }
    for (const ad of adlar) {
      if (!/\.mp4$/i.test(ad)) continue;
      const tam = path.join(dizin, ad);
      let st;
      try { st = fs.statSync(tam); } catch (e) { continue; }
      if (!st.isFile() || st.size === 0 || st.mtimeMs < enErkenMtime - TAZELIK_PAYI_MS) continue;
      out.push({ dosya: tam, boyut: st.size, mtimeMs: st.mtimeMs });
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, 6);
}

// Tek yoklama. `onceki` bir önceki yoklamanın {dosya, boyut} kaydı (çağıran saklar).
// Dönen durum: bekleniyor | yaziliyor | gecersiz | hazir
async function durumSorgula({ projeAdi, beklenen, ekKlasorler, ffprobeJson, onceki, enErkenMtime = 0, simdi = Date.now() }) {
  const bulunan = ciktiBul(projeAdi, ekKlasorler, enErkenMtime);
  if (!bulunan) {
    // Adıyla bulunamadı: adsız adaylar süre/çözünürlük/fps ile denenir (yalnız durağan dosyalar).
    if (!beklenen || !beklenen.sure) return { durum: "bekleniyor", iz: null };
    const gecenler = [];
    for (const aday of adsizAdaylar(ekKlasorler, enErkenMtime)) {
      if (simdi - aday.mtimeMs < ASGARI_DURGUNLUK_MS) continue;
      let bilgi = null;
      try { bilgi = await ffprobeJson(aday.dosya); } catch (e) { bilgi = null; }
      if (bilgi && !ciktiyiDenetle(bilgi, beklenen).length) gecenler.push(aday);
    }
    if (gecenler.length === 1) {
      const a = gecenler[0];
      return { durum: "hazir", iz: { dosya: a.dosya, boyut: a.boyut }, dosya: a.dosya, boyut: a.boyut, adEslesmedi: true };
    }
    return { durum: "bekleniyor", iz: null, ...(gecenler.length > 1 ? { belirsizAdaylar: gecenler.map((g) => g.dosya) } : {}) };
  }

  // Dosya hâlâ yazılıyor olabilir: boyut sabitlenene VE dosya bir süre durağan kalana kadar
  // doğrulama yapma. İkinci şart çağıranın yoklama sıklığına bağımlılığı kaldırıyor.
  const iz = { dosya: bulunan.dosya, boyut: bulunan.boyut };
  const durgun = simdi - bulunan.mtimeMs >= ASGARI_DURGUNLUK_MS;
  if (!onceki || onceki.dosya !== bulunan.dosya || onceki.boyut !== bulunan.boyut || !durgun) {
    return { durum: "yaziliyor", iz, dosya: bulunan.dosya, boyut: bulunan.boyut };
  }

  let bilgi = null;
  try { bilgi = await ffprobeJson(bulunan.dosya); } catch (e) { bilgi = null; }
  if (!bilgi) return { durum: "yaziliyor", iz, dosya: bulunan.dosya, boyut: bulunan.boyut };

  const hatalar = ciktiyiDenetle(bilgi, beklenen || {});
  if (hatalar.length) return { durum: "gecersiz", iz, dosya: bulunan.dosya, hatalar };
  return { durum: "hazir", iz, dosya: bulunan.dosya, boyut: bulunan.boyut };
}

module.exports = {
  adEsleseniAyikla, adayKlasorler, ciktiBul, ciktiyiDenetle, durumSorgula, adsizAdaylar, SURE_TOLERANS_SN, FPS_TOLERANS, TAZELIK_PAYI_MS, ASGARI_DURGUNLUK_MS };
