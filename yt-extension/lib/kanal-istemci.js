// Kanal profilinin DİSKTEN tazelenmesi ve iş arşivi yazımı.
//
// Bu modül ayarların ÜSTÜNDE değil YANINDA duruyor: state.ayarlar() buraya hiç bakmaz,
// önbellekten okur. Sebep bir döngü ve bir dayanıklılık kaygısı:
//   - Döngü: helper-istemci.js sunucu portunu state.ayarlar()'dan okuyor. Ayarlar da
//     helper'dan gelseydi, port'u okumak için port'a ihtiyaç olurdu.
//   - Dayanıklılık: ayarlar() boru hattının en sıcak çağrısı. Her çağrıda helper'a gitmek
//     her adımı yerel bir HTTP isteğine bağlardı; helper kapanınca pipeline komple dururdu.
//
// Bölüşüm: MAKİNE ayarı (ffmpeg.port, aktifKanal) chrome.storage'da kalır; KANAL ayarı
// (format, promptlar) diskte yaşar ve buradan önbelleğe çekilir.

import * as state from "./state.js";
import * as log from "./log.js";
import { growthRecordJobdanAnalyticsGuncelle } from "./growth-analytics.js";
import { growthRecordOlustur } from "./growth-record.js";
import { cfg, api } from "../adapters/helper-istemci.js";

const istek = (c, yol, secenekler, timeoutMs = 15000) => api(c, yol, secenekler, timeoutMs, "kanal");

// Hangi kanal klasörü aktif. Makine ayarı — kanal değiştirmek klasör değiştirmektir,
// ama HANGİ klasörde olduğun bu makineye özgüdür ve diske yazılmaz.
export async function aktifKanal() {
  const a = await state.ayarlar();
  return String((a.aktifKanal || "")).trim();
}

export async function aktifKanalSec(ad) {
  await state.ayarPatch({ aktifKanal: String(ad || "").trim() });
}

export async function listele() {
  const c = await cfg();
  const j = await istek(c, "/kanal", { method: "GET" });
  return Array.isArray(j.kanallar) ? j.kanallar : [];
}

// Disk profilini yalnızca OKUR. profilYenile() gibi chrome.storage önbelleğini değiştirmez.
// Sağlık kontrolü bunu kullanır: operatöre "diskte ne var" bilgisini gösterirken
// mevcut çalışma ayarlarını yan etkisiz bırakmak gerekir.
export async function profilOku(ad) {
  const kanalAd = String(ad || (await aktifKanal())).trim();
  if (!kanalAd) throw new Error("kanal seçilmedi");
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanalAd), { method: "GET" });
  return {
    kanal: j.kanal || kanalAd,
    dizin: j.dizin || "",
    ayarlar: j.ayarlar && typeof j.ayarlar === "object" ? j.ayarlar : {}
  };
}

// Diskten oku → önbelleğe yaz. Uzantı açılışında, dashboard açılışında ve "Yükle"
// butonunda çağrılır; boru hattının içinden ÇAĞRILMAZ.
//
// Hata YUKARI FIRLAR. Sessizce yutup eski önbellekle devam etmek, operatörün diskte
// yaptığı düzenlemenin neden etki etmediğini görünmez kılardı — çağıran hatayı gösterir
// ve önbellek olduğu gibi kalır (uzantı ayarsız kalmaz).
export async function profilYenile(ad) {
  const kanalAd = String(ad || (await aktifKanal())).trim();
  if (!kanalAd) throw new Error("kanal seçilmedi");
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanalAd), { method: "GET" });
  const profil = j.ayarlar && typeof j.ayarlar === "object" ? j.ayarlar : {};
  // Önbellek TAM DEĞİŞİM: birleştirme yapılırsa diskten SİLİNEN bir prompt override'ı
  // önbellekte yaşamaya devam eder ve "dosyayı sil = varsayılana dön" sözü tutulmaz.
  // Tek kilitli yazım: "önce sil, sonra yaz" iki yamayken arada okuyan profili boş görüyordu.
  await state.ayarDegistir((a) => ({ ...a, aktifKanal: kanalAd, kanalOnbellek: profil }));
  await log.basari("KANAL", "kanal profili yüklendi: " + kanalAd + " (" + (j.dizin || "") + ")");
  return profil;
}

// API anahtarları (kanallar/<kanal>/secrets/anahtarlar.json). Uç yalnız sabit uzantı kimliği +
// oturum jetonuna cevap verir. Dönen değerler KAYDA yazılmaz (bkz. lib/anahtarlar.js).
export async function anahtarlariAl(kanal) {
  const c = await cfg();
  // POST: service worker GET'te Origin göndermiyor, uç Origin şartı koyuyor (bkz. server.js).
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanal) + "/anahtarlar", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "oku" })
  });
  return { var: !!j.var, anahtarlar: j.anahtarlar && typeof j.anahtarlar === "object" ? j.anahtarlar : {} };
}

export async function anahtarlariYaz(kanal, anahtarlar) {
  const c = await cfg();
  return istek(c, "/kanal/" + encodeURIComponent(kanal) + "/anahtarlar", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ islem: "yaz", anahtarlar })
  });
}

// Önbellekteki profili diske geri yazar. Dashboard'daki "Kaydet" bunu çağırır; disk asıl
// kaynak olduğu için tarayıcıda yapılan düzenleme ancak buradan geçince kalıcı olur.
export async function profilKaydet(ad, ayarlar) {
  const kanalAd = String(ad || (await aktifKanal())).trim();
  if (!kanalAd) throw new Error("kanal seçilmedi");
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanalAd), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ayarlar: ayarlar || {} })
  });
  // Önbellek DİSKTEN tazelenir, istek gövdesinden değil: dashboard yalnız format/promptlar/
  // videoQuality/youtube gönderiyor; workflow.json, policies/ ve evidence/ diskte duruyor.
  // Gövdeyle değiştirmek bunları bir sonraki yüklemeye kadar önbellekten düşürüyordu.
  await profilYenile(kanalAd);
  return j.dizin || "";
}

export async function referansOku(dosya = "stil-referansi.png", kanal = null) {
  const kanalAd = String(kanal || (await aktifKanal()) || "").trim();
  if (!kanalAd) return null;
  const dosyaAd = String(dosya || "").trim();
  if (!dosyaAd) return null;
  const c = await cfg();
  const j = await istek(c,
    "/kanal/" + encodeURIComponent(kanalAd) + "/referans/" + encodeURIComponent(dosyaAd),
    { method: "GET" }, 30000);
  return j && j.var ? j : null;
}

// --- Diskten düzenleme (Claude Code → uzantı) ---
// İş klasörlerinde bekleyen duzenle.json dosyaları. Hata YUKARI fırlar (helper kapalı):
// çağıran sessizce geçer, dosya diskte bekler.
// İş GEÇMİŞİ diskten (2026-10-24, bkz. ffmpeg-helper/kanal.js gecmisOku). Uzantının deposu yalnız
// çalışan işleri tutmalı; "Biten işleri temizle" sonrası konu tekrar kontrolü ve başlık kalıbı
// sınırı geçmişi buradan okur. 10 dk bellekte (konu ve başlık adımı aynı işte ardışık çağırıyor).
const GECMIS_ONBELLEK_MS = 10 * 60 * 1000;
const gecmisOnbellek = new Map(); // kanal → { ts, isler }

export async function gecmisAl(kanal) {
  const o = gecmisOnbellek.get(kanal);
  if (o && Date.now() - o.ts < GECMIS_ONBELLEK_MS) return o.isler;
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanal) + "/gecmis", { method: "GET" });
  const isler = Array.isArray(j.isler) ? j.isler : [];
  gecmisOnbellek.set(kanal, { ts: Date.now(), isler });
  return isler;
}

export async function isKelimeZamanlariAl(kanal, klasor) {
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanal) + "/is-kelime?is=" + encodeURIComponent(klasor), { method: "GET" });
  return Array.isArray(j.kelimeZamanlari) ? j.kelimeZamanlari : null;
}

// Konu/başlık adımlarının geçmişi: depodaki aynı kanal işleri + diskteki arşivde olup depoda
// olmayanlar (aynı iş iki yerdeyse depodaki kazanır, daha güncel). Helper kapalıysa yalnız depo.
export async function gecmisliJoblar(job) {
  const depo = (await state.tumJoblar()).filter((j) => j.id !== job.id && state.ayniKanal(j, job));
  const kanal = state.jobKanalId(job);
  if (!kanal) return depo;
  let disk;
  try { disk = await gecmisAl(kanal); }
  catch (e) {
    await log.uyari("KANAL", "iş geçmişi diskten okunamadı (yalnız uzantıdaki işler kullanılıyor): " + String((e && e.message) || e), { jobId: job.id });
    return depo;
  }
  const idler = new Set(depo.map((j) => j.id));
  const klasorler = new Set(depo.map((j) => j.arsiv_klasor).filter(Boolean));
  const ek = disk.filter((d) => !(d.id && (idler.has(d.id) || d.id === job.id))
      && !klasorler.has(d.arsiv_klasor) && d.arsiv_klasor !== job.arsiv_klasor)
    .map((d) => ({ ...d, channelId: kanal }));
  return [...depo, ...ek];
}

export async function duzenlemeleriAl(kanal) {
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanal) + "/duzenlemeler", { method: "GET" });
  return Array.isArray(j.duzenlemeler) ? j.duzenlemeler : [];
}

// İş klasörünün ice-aktar/ alt klasöründen tek görsel → Blob. hedef: { no } (dosya adının
// başındaki kare numarası) ya da { ad }.
export async function iceAktarOku(kanal, is, hedef) {
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanal) + "/ice-aktar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is, ...hedef }),
  }, 60000);
  const ikili = atob(String(j.base64 || ""));
  const bayt = new Uint8Array(ikili.length);
  for (let i = 0; i < ikili.length; i++) bayt[i] = ikili.charCodeAt(i);
  return { ad: j.ad, blob: new Blob([bayt], { type: j.mime || "image/jpeg" }) };
}

// Dışarıdan alınan seslendirme: iş klasöründe harici-ses.* varsa helper onu senaryoya hizalar
// (kelime düzeyi SRT) ve sesi döndürür. Dosya yoksa null. Hizalama uzun sürebilir (≤40 dk).
export async function hariciSesCevabi(r) {
  if(!String(r.headers?.get?.("Content-Type")||"").toLowerCase().startsWith("application/vnd.ytp.audio-v1"))
    return r.json();
  const body=await r.blob();
  if(body.size<5)throw Error("harici ses: truncated binary response");
  const n=new DataView(await body.slice(0,4).arrayBuffer()).getUint32(0,false);
  if(n<2||n>8*1024*1024||4+n>=body.size)throw Error("harici ses: invalid binary metadata");
  const j=JSON.parse(await body.slice(4,4+n).text());
  return {...j,blob:body.slice(4+n,body.size,"audio/mpeg")};
}

export async function hariciSesAl(kanal, is, metin, dil, yerelTts=null) {
  const c = await cfg();
  const j = await api(c, "/kanal/" + encodeURIComponent(kanal) + "/harici-ses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is, metin, dil, binary:1, ...(yerelTts?{yerelTts}:{}) }),
  }, 45 * 60 * 1000,"kanal",hariciSesCevabi);
  if (j.yok) return null;
  let blob=j.blob;
  if(!blob){
    const ikili=atob(String(j.sesB64||""));
    const bayt=new Uint8Array(ikili.length);
    for(let i=0;i<ikili.length;i++)bayt[i]=ikili.charCodeAt(i);
    blob=new Blob([bayt],{type:"audio/mpeg"});
  }
  if (!blob.size || !j.srt) throw new Error("harici ses: helper boş döndü");
  return { blob, srt: j.srt, sure: j.sure, kelime: j.kelime, eslesme: j.eslesme, dosya: j.dosya };
}

// Yerel TTS (Masaüstü\tts): üretimi başlatır ya da durumunu döndürür (idempotent).
// Dönen durum.asama: sirada | ses | hizalama | bitti | hata.
export async function yerelTts(kanal, is, girdi) {
  const c = await cfg();
  const j = await istek(c, "/kanal/" + encodeURIComponent(kanal) + "/yerel-tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is, ...girdi }),
  }, 30000);
  return j.durum || {};
}

export async function duzenlemeSonucu(kanal, is, durum, mesaj, mtimeMs) {
  const c = await cfg();
  return istek(c, "/kanal/" + encodeURIComponent(kanal) + "/duzenleme-sonuc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is, durum, mesaj: String(mesaj || "").slice(0, 4000), mtimeMs }),
  });
}

// --- İş arşivi ---
//
// "Hangi kanaldan ne girdi ne çıktı" sorusunun cevabı. ASLA yukarı hata fırlatmaz:
// arşiv kaydının düşmemesi bir videonun üretimini durdurmak için sebep değil. Helper
// kapalıyken o turun kaydı düşmez, akış kaydına bir satır girer ve üretim devam eder.
export async function isKaydet(isKlasoru, dosya, icerik, kanal = null) {
  try {
    const kanalAd = String(kanal || (await aktifKanal()) || "").trim();
    if (!kanalAd) return null;
    const c = await cfg();
    const j = await istek(c, "/kanal/" + encodeURIComponent(kanalAd) + "/is", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is: isKlasoru, dosya, icerik: String(icerik == null ? "" : icerik) })
    });
    return j.yol || null;
  } catch (e) {
    await log.uyari("KANAL", "iş arşivine yazılamadı (" + dosya + "): " + (e && e.message ? e.message : e));
    return null;
  }
}

// --- Arşiv gözlemcisi ---
//
// state.kaydet() değişen alanları bildiriyor; burada yalnızca ARŞİVLİK olanlar diske
// düşüyor. Alan listesi bilerek dar: her job alanı (durum, deneme, guncellendi...) her
// tikte değişiyor ve hepsini yazmak klasörü gürültüye boğardı. Arşivin sorusu
// "ne girdi ne çıktı", "makine ne yaptı" değil.
const json = (v) => JSON.stringify(v, null, 2);
const metin = (v) => String(v || "");
const satirlar = (v) => (Array.isArray(v) ? v.map((x, i) => `${i + 1}. ${String(x || "").trim()}`).join("\n") : metin(v));
const jsonKompakt = (v) => JSON.stringify(v); // 4-5 bin kelimelik liste; girintili yazmak dosyayı üçe katlıyor
// Fikir listesi okunur metin: Claude projesine/insan gözüne JSON'dan daha kullanışlı.
const fikirler = (v) => (Array.isArray(v) ? v : []).map((f, i) => [
  `${i + 1}. [${String(f.kategori || "").toUpperCase()}] ${f.baslik || ""}`,
  f.aciklama ? `   açıklama: ${f.aciklama}` : "",
  f.heroMechanism ? `   mekanizma: ${f.heroMechanism}` : "",
  f.payoff ? `   kazanım: ${f.payoff}` : "",
  f.wrongTarget ? `   yanlış hedef: ${f.wrongTarget}` : "",
  f.yakinKaynak ? `   yakın kaynak: ${f.yakinKaynak}` : "",
  f.novelty ? `   yenilik: ${f.novelty}` : "",
  f.kanitUygunlugu ? `   kanıt uygunluğu: ${f.kanitUygunlugu}` : "",
  f.gunlukKarar ? `   günlük karar: ${f.gunlukKarar}` : "",
  f.neden ? `   neden: ${f.neden}` : "",
].filter(Boolean).join("\n")).join("\n\n");
const ARSIV = {
  konu: { dosya: "01-konu.txt", bicim: metin },
  // Operatörün gördüğü 15 fikir ve seçtiği fikrin mekanizma/kazanım bilgisi: sonraki
  // konu turunda "bunlar zaten önerildi/seçildi" diyebilmek için dosyada dursun.
  konu_onerileri: { dosya: "01a-konu-onerileri.txt", bicim: fikirler },
  secilen_konu: { dosya: "01b-secilen-konu.json", bicim: json },
  evidencePack: { dosya: "02a-evidence-pack.json", bicim: json },
  research: { dosya: "02b-research.json", bicim: json },
  narrative: { dosya: "02c-narrative.json", bicim: json },
  senaryo: { dosya: "02-senaryo.txt", bicim: metin },
  gemini_notu: { dosya: "02d-kalite-raporu.txt", bicim: metin },
  baslik_onerileri: { dosya: "03-baslik-onerileri.json", bicim: json },
  baslik_paketleri: { dosya: "03-secilen-basliklar.json", bicim: json },
  gorsel_promptlar: { dosya: "04-gorsel-promptlar.txt", bicim: satirlar },
  gorsel_capalar: { dosya: "04-gorsel-capalar.txt", bicim: satirlar },
  altyazi_srt: { dosya: "05-altyazi.srt", bicim: metin },
  // Kelime düzeyi zamanlar: draft zamanlama denetimi (capcut/zamanlama.js) kareyi tam kelimeye oturtsun.
  kelime_zamanlari: { dosya: "05-kelime-zamanlari.json", bicim: jsonKompakt },
  aciklama: { dosya: "05-aciklama.txt", bicim: metin },
  kaynakca: { dosya: "05-kaynakca.txt", bicim: metin },
  bolumler: { dosya: "05-bolumler.txt", bicim: metin },
  final_video: { dosya: "06-final-video.txt", bicim: metin },
  shorts_taslaklari: { dosya: "08-shorts-taslaklari.json", bicim: json },
};

// Görsel onayı: kareyi iş klasörüne yazar (Claude Code görsün diye). Mutlak yolu döndürür.
// isKaydet'in aksine hata YUKARI çıkar: çağıran (Claude köprüsü) eksik kareyi bilmeli.
export async function isGorseliYaz(kanal, isKlasoru, ad, blob) {
  const c = await cfg();
  const yol = "/kanal/" + encodeURIComponent(kanal) + "/is-gorsel?is=" + encodeURIComponent(isKlasoru) + "&ad=" + encodeURIComponent(ad);
  const j = await api(c, yol, { method: "POST", headers: { "Content-Type": blob.type || "application/octet-stream" }, body: blob }, 60000, "kanal");
  return j.yol;
}

// Konu seçilmeden yazılan dosyalar "<tarih>_is" klasöründeydi; ad sabitlenince oraya taşınır.
// Hata arşivi durdurmaz: taşınamazsa yetim klasör kalır, tam döküm yine yeni klasöre yazılır.
export async function isKlasoruTasi(eski, yeni, kanal = null) {
  try {
    const kanalAd = String(kanal || (await aktifKanal()) || "").trim();
    if (!kanalAd || eski === yeni) return null;
    const c = await cfg();
    return await istek(c, "/kanal/" + encodeURIComponent(kanalAd) + "/is-tasi", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eski, yeni }) });
  } catch (e) {
    await log.uyari("ARSIV", `geçici iş klasörü taşınamadı (${eski} → ${yeni}): ${(e && e.message) || e}`);
    return null;
  }
}

// state.degisimGozle(arsivle) ile bağlanır. Bağlantı background.js'te kurulur çünkü
// state.js bu modülü import EDEMEZ (helper-istemci üzerinden döngü oluşurdu).
export async function arsivle(kayit, degisenler) {
  if (!kayit || !Array.isArray(degisenler)) return;
  const bosMu = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);
  // Klasör yeni sabitlendiyse (konu belirlendi) o ana kadar birikmiş her şey yeni klasöre
  // TOPLUCA yazılır: fikir listesi konu seçiminden ÖNCE üretildiği için aksi halde geçici
  // bir klasörde kalırdı.
  const tamDokum = degisenler.includes("arsiv_klasor");
  const yazilacak = (tamDokum ? Object.keys(ARSIV) : degisenler).filter((a) => ARSIV[a] && !bosMu(kayit[a]));
  const growthAlanlari = ["final_video", "durum", "youtube_video_id", "published_at"];
  const growthYaz = kayit.durum === "TAMAM"
    && kayit.final_video
    && growthAlanlari.some((alan) => degisenler.includes(alan));
  if (!yazilacak.length && !growthYaz) return;
  const klasor = isKlasorAdi(kayit);
  if (tamDokum && kayit.olusturuldu) {
    const gecici = isKlasorAdi({ olusturuldu: kayit.olusturuldu }); // "<tarih>_is"
    if (gecici !== klasor) await isKlasoruTasi(gecici, klasor, kayit.channelId || null);
  }
  for (const alan of yazilacak) {
    const { dosya, bicim } = ARSIV[alan];
    await isKaydet(klasor, dosya, bicim(kayit[alan]), kayit.channelId || null);
  }
  if (growthYaz) {
    await isKaydet(klasor, "07-growth-record.json", JSON.stringify(growthRecordOlustur(kayit), null, 2), kayit.channelId || null);
  }
  // meta.json her yazımda tazelenir: klasöre bakan kişi işin hangi aşamada olduğunu
  // dosya listesinden değil buradan okusun.
  await isKaydet(klasor, "meta.json", JSON.stringify({
    id: kayit.id, channelId: kayit.channelId || null,
    channelRevision: kayit.channelRevision || null,
    channelConfigHash: kayit.channelConfigHash || null,
    baslik: kayit.baslik || null, konu: kayit.konu || null,
    durum: kayit.durum, test_modu: !!kayit.test_modu,
    olusturuldu: kayit.olusturuldu, guncellendi: kayit.guncellendi
  }, null, 2), kayit.channelId || null);
}

export async function growthAnalyticsArsivle(kayit, youtubeAnalyticsClient, secenekler = {}) {
  try {
    if (!kayit || kayit.durum !== "TAMAM" || !kayit.final_video) return null;
    const sonuc = await growthRecordJobdanAnalyticsGuncelle(kayit, youtubeAnalyticsClient, secenekler);
    if (!sonuc.changed && !secenekler.forceWrite) return sonuc;
    const klasor = isKlasorAdi(kayit);
    await isKaydet(klasor, "07-growth-record.json", JSON.stringify(sonuc.record, null, 2), kayit.channelId || null);
    return sonuc;
  } catch (e) {
    await log.uyari("ANALYTICS", "Growth analytics arşivine yazılamadı: " + (e && e.message ? e.message : e));
    return null;
  }
}

// İş klasörü adı: tarih + KONU. Tarih önde çünkü klasör listesi kronolojik sıralanmalı —
// operatör "geçen hafta ne ürettim" diye bakarken sıralama işin yarısını yapıyor.
// Konu, başlıktan ÖNCE geliyor: eskiden başlık seçilince (konu → başlık) klasör adı
// değişiyor ve aynı iş iki klasöre bölünüyordu (01-konu/02-senaryo bir yerde, başlıklar ve
// sonrası öbür yerde). Konu, ilk arşiv yazımından itibaren sabit.
// Ad işe SABİTLENİR (job.arsiv_klasor): orkestratör konu belirlenince bir kez yazar, sonra
// başlık değişse de klasör aynı kalır. Sabitlenmemiş (eski/bitmiş) işler için geçmişteki
// formül (başlık > konu) korunur ki tamamlanmış işlerin mevcut klasörleri bölünmesin.
const KLASOR_ADI = /^[a-z0-9][a-z0-9._-]{0,64}$/;
export function isKlasorAdi(job) {
  const sabit = String((job && job.arsiv_klasor) || "");
  if (KLASOR_ADI.test(sabit) && !sabit.includes("..")) return sabit;
  const t = new Date(job && job.olusturuldu ? job.olusturuldu : Date.now());
  const gun = [t.getFullYear(), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0")].join("-");
  const ham = String((job && (job.baslik || job.konu)) || "is");
  const slug = ham
    .replace(/[İIı]/g, "i")
    .toLowerCase()
    .replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "is";
  return gun + "_" + slug;
}
