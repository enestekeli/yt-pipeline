// Başlık ve kapak önerilerinin kural kontrolü — MOTOR. Saf fonksiyonlar: chrome/DOM yok.
//
// Kurallar KANAL PROFİLİNDEN gelir (ayarlar.json → format.baslikKurallari). Bu dosyada hiçbir
// kanalın dili, personası ya da kalıbı yazmaz: başka bir kanalda "Doctor Warns" diye bir kalıp
// yoktur, kapak dili İngilizce olmayabilir. Profilde kural yoksa motor hiçbir şey işaretlemez.
//
// Neden kodda: kurallar dokümanda ve promptta yazıyordu ama seçim ekranı hiçbirini denetlemiyordu.
// 2026-09-14 üretiminde seçilen üç başlıktan biri o video için kapalı bir kalıptı, üç kapak yazısının
// üçü de yarım cümleydi. Model kuralı atlayınca operatör elle yakalamak zorunda kalıyordu.
//
// format.baslikKurallari şeması:
// {
//   otoriteKaliplari: [{ kod, desen, durum: "yasak"|"sinirli"|"serbest", aciklama, ornek }],
//     desen: büyük/küçük harf duyarsız RegExp kaynağı. Sıra önemli: ilk eşleşen kod kazanır.
//   sinirliPencere: 4,     // son kaç video sayılır
//   sinirliEnFazla: 0,     // pencerede izin verilen "sinirli" video sayısı (0 = pencerede hiç yoksa açık)
//   oncekiVideoYasak: true // önceki video aynı sınırlı kalıpsa kapalı
//   kapakYasaklari: [{ desen, ad }],
//   yarimBitis: [kelime…], // kapağın son bloğu bu kelimelerden biriyle bitiyorsa yarım cümle
//   baslikMax: 100
// }

const SERBEST = "-";

import { kalipKontrol } from "./kapak-kalip.js";

function derle(desen) {
  try { return desen ? new RegExp(desen, "i") : null; } catch (e) { return null; }
}

export function kurallariHazirla(ham) {
  const k = ham && typeof ham === "object" ? ham : {};
  const kaliplar = (Array.isArray(k.otoriteKaliplari) ? k.otoriteKaliplari : [])
    .map((x) => ({ kod: String(x.kod || ""), re: derle(x.desen), durum: x.durum || "serbest", aciklama: x.aciklama || "", ornek: x.ornek || "" }))
    .filter((x) => x.kod && x.re);
  const yarim = (Array.isArray(k.yarimBitis) ? k.yarimBitis : []).map((w) => String(w).trim()).filter(Boolean);
  const kacis = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    kaliplar,
    pencere: Math.max(1, Number(k.sinirliPencere) || 4),
    enFazla: Math.max(0, Number(k.sinirliEnFazla) || 0),
    oncekiVideoYasak: k.oncekiVideoYasak !== false,
    kapakYasaklari: (Array.isArray(k.kapakYasaklari) ? k.kapakYasaklari : [])
      .map((x) => ({ re: derle(x.desen), ad: x.ad || "yasak ifade" })).filter((x) => x.re),
    yarimBitis: yarim.length ? new RegExp(`(?:^|\\s)(?:${yarim.map(kacis).join("|")})\\s*$`, "i") : null,
    baslikMax: Number(k.baslikMax) || 100,
    bos: !kaliplar.length && !yarim.length && !(Array.isArray(k.kapakYasaklari) && k.kapakYasaklari.length),
  };
}

export function kalipKodu(baslik, kurallar) {
  const s = String(baslik || "");
  const bulunan = (kurallar && kurallar.kaliplar || []).find((k) => k.re.test(s));
  return bulunan ? bulunan.kod : SERBEST;
}

// Bir videonun kodu: varyantlardan en kısıtlayıcı olan (yasak > sinirli > serbest). Test & Compare
// varyantlarından biri sınırlı kalıptaysa video o kalıpta sayılır.
export function videoKodu(varyantlar, kurallar) {
  const kodlar = (varyantlar || []).map((v) => kalipKodu(v, kurallar));
  const durum = (kod) => ((kurallar && kurallar.kaliplar || []).find((k) => k.kod === kod) || {}).durum;
  return kodlar.find((k) => durum(k) === "yasak")
    || kodlar.find((k) => durum(k) === "sinirli")
    || kodlar.find((k) => k !== SERBEST)
    || SERBEST;
}

const zaman = (t) => (typeof t === "number" ? t : Date.parse(t)) || 0;
const normalize = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Son yayınlanan videoların varyant listesi, EN YENİDEN ESKİYE.
// yayinlanan: kanal sayfasından taranan başlıklar (sayfa yeniden eskiye listeliyor).
// joblar: aynı kanalın işleri; yayın paketi A/B/C varyantlarını taşır.
// Henüz taranmamış tamamlanmış işler en yeni sayılır.
export function sonVideolar(yayinlanan, joblar, kurallar, adet) {
  const n = adet || (kurallar && kurallar.pencere) || 4;
  const paketBasliklari = (j) => (Array.isArray(j && j.baslik_paketleri) ? j.baslik_paketleri : [])
    .map((p) => p && p.baslik).filter(Boolean);
  const isler = (joblar || []).filter((j) => paketBasliklari(j).length);
  const eslesen = new Set();
  const videolar = [];
  for (const baslik of (yayinlanan || []).filter(Boolean)) {
    const nb = normalize(baslik);
    const is = isler.find((j) => paketBasliklari(j).some((b) => normalize(b) === nb));
    if (is) eslesen.add(is.id);
    videolar.push({ baslik, varyantlar: is ? paketBasliklari(is) : [baslik] });
  }
  const taranmamis = isler
    // olusturuldu ISO metin (state.jobEkle); eski kayıtlarda sayı olabilir.
    .filter((j) => !eslesen.has(j.id) && j.durum === "TAMAM")
    .sort((a, b) => zaman(b.olusturuldu) - zaman(a.olusturuldu))
    .map((j) => ({ baslik: paketBasliklari(j)[0], varyantlar: paketBasliklari(j) }));
  return [...taranmamis, ...videolar].slice(0, n).map((v) => ({ ...v, kod: videoKodu(v.varyantlar, kurallar) }));
}

// Her "sinirli" kalıbın bu video için açık/kapalı durumu.
export function sinirliDurum(son, kurallar) {
  const liste = son || [];
  const k = kurallar || kurallariHazirla(null);
  const kapaliKodlar = {};
  for (const kalip of k.kaliplar.filter((x) => x.durum === "sinirli")) {
    const sayi = liste.filter((v) => v.kod === kalip.kod).length;
    const onceki = !!(liste[0] && liste[0].kod === kalip.kod);
    if (k.oncekiVideoYasak && onceki) kapaliKodlar[kalip.kod] = `önceki video ${kalip.kod}`;
    else if (sayi > k.enFazla) kapaliKodlar[kalip.kod] = `son ${liste.length} videonun ${sayi} tanesi ${kalip.kod}`;
  }
  return { bilinmiyor: !liste.length, kapaliKodlar, son: liste };
}

const kelimeSayisi = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

// Tek öneriyi denetler. Dönen: { kalip, kapakKelime, uyarilar: [{seviye:"yasak"|"uyari", mesaj}] }
// secenekler: { kurallar, durum, kapakKelimeMin, kapakKelimeMax }
export function oneriKontrol(oneri, secenekler = {}) {
  const k = secenekler.kurallar || kurallariHazirla(null);
  const durum = secenekler.durum || { kapaliKodlar: {} };
  const uyarilar = [];
  const baslik = String((oneri && (oneri.baslikDe || oneri.baslik)) || "");
  const kalip = kalipKodu(baslik, k);
  const tanim = k.kaliplar.find((x) => x.kod === kalip);
  if (tanim && tanim.durum === "yasak") uyarilar.push({ seviye: "yasak", mesaj: `${kalip}: ${tanim.aciklama || "yasak kalıp"}` });
  if (durum.kapaliKodlar && durum.kapaliKodlar[kalip]) uyarilar.push({ seviye: "yasak", mesaj: `${kalip} bu videoda kapalı (${durum.kapaliKodlar[kalip]})` });
  if (baslik.length > k.baslikMax) uyarilar.push({ seviye: "uyari", mesaj: `başlık ${baslik.length} karakter (en fazla ${k.baslikMax})` });

  const kapaklar = ((oneri && oneri.kapaklar) || []).map((x) => String((x && x.de) || "").trim()).filter(Boolean);
  const kapakKelime = kapaklar.reduce((t, x) => t + kelimeSayisi(x), 0);
  const min = Number(secenekler.kapakKelimeMin) || 0;
  const max = Number(secenekler.kapakKelimeMax) || 0;
  if (min && kapakKelime < min) uyarilar.push({ seviye: "uyari", mesaj: `kapak ${kapakKelime} kelime (en az ${min})` });
  if (max && kapakKelime > max) uyarilar.push({ seviye: "uyari", mesaj: `kapak ${kapakKelime} kelime (en fazla ${max})` });
  const son = kapaklar[kapaklar.length - 1];
  if (son && k.yarimBitis && k.yarimBitis.test(son)) uyarilar.push({ seviye: "uyari", mesaj: "kapak yarım cümle ile bitiyor" });
  const kapakMetni = kapaklar.join(" ");
  for (const y of k.kapakYasaklari) {
    if (y.re.test(kapakMetni)) uyarilar.push({ seviye: "yasak", mesaj: `kapakta ${y.ad}` });
  }
  for (const u of kapakCevapKontrol(baslik, kapaklar)) uyarilar.push(u);
  // Kapak kalıbı (K1–K6) — yalnız kanal profilinde kalıp şablonları varsa (bkz. lib/kapak-kalip.js).
  if (secenekler.kalipAktif) {
    for (const u of kalipKontrol(oneri, secenekler.kapakGecmis || [])) uyarilar.push(u);
  }
  return { kalip, kapakKelime, uyarilar };
}

// ATLAMA TESTİ (kapak formülü "THE SKIP TEST", ölçüm 2026-10-15: "HE NEVER OWNED IT / EXCEPT ONE
// GRAVE" kapağı videonun cevabını verdi; abone tıklaması %4,3, normal %7,2–8,2). Kapak bloğu
// başlıktaki BÜYÜK HARFLİ vurgu kelimesini ya da "X means Y / X significa Y" cevabını SORU DEĞİL
// CÜMLE olarak tekrar ediyorsa uyarı. Soru bloğu ("WHY A GOAT?") serbest: tuhaflığı adlandırır,
// cevabı vermez. Uyarı seviyesinde kalır: kararı operatör/Claude verir.
const VURGU_DISI = new Set(["THE", "AND", "FOR", "NOT", "WHY", "WHAT", "HOW", "WHO", "WHEN", "WHERE", "WHICH", "YOU", "YOUR", "THIS", "THAT",
  "KJV", "NIV", "ESV", "NKJV", "GOD", "BIBLE", "PART", "DIOS", "QUE", "POR", "CON", "DEL", "LOS", "LAS", "UNA", "UNO", "ESTO", "ESTE", "ESTA"]);
const kapakNormal = (s) => " " + String(s || "").toUpperCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
const soruMu = (s) => /[?¿]/.test(s) || /^(?:WHY|WHAT|HOW|WHO|WHEN|WHERE|WHICH|DID|DOES|IS|WAS|WERE|POR QUÉ|QUÉ|CÓMO|QUIÉN|CUÁNDO|DÓNDE|CUÁL)\b/i.test(String(s || "").trim());
export function kapakCevapKontrol(baslik, kapaklar) {
  const uyarilar = [];
  const vurgu = (String(baslik || "").match(/\b[A-ZÁÉÍÓÚÑÜ]{3,}\b/g) || []).filter((w) => !VURGU_DISI.has(w));
  const cevap = String(baslik || "").match(/\b(?:really means|means|significa|is the same word as|es la misma palabra que)\s+["“]?([^"”.:!?,]{2,40})/i);
  const cevapNorm = cevap ? kapakNormal(cevap[1]) : null;
  for (const kapak of kapaklar || []) {
    if (!kapak || soruMu(kapak)) continue;
    const norm = kapakNormal(kapak);
    const vuran = vurgu.find((w) => norm.includes(" " + w + " "));
    if (vuran) {
      uyarilar.push({ seviye: "uyari", kod: "kapak_cevap", mesaj: `kapak_cevap: "${kapak}" başlığın vurgu kelimesini (${vuran}) soru değil cümle olarak veriyor — atlama testi: izlemeyecek biri cevabı öğreniyor mu?` });
    } else if (cevapNorm && cevapNorm.trim() && norm.includes(cevapNorm)) {
      uyarilar.push({ seviye: "uyari", kod: "kapak_cevap", mesaj: `kapak_cevap: "${kapak}" başlıktaki cevabı ("${cevap[1].trim()}") tekrar ediyor — atlama testi` });
    }
  }
  return uyarilar;
}

// Prompta giden blok — içeriği tamamen profilden kurulur. Geçmiş bilinmiyorsa ya da profilde
// kalıp tanımı yoksa boş: bilinmeyen durumda yasak uydurulmaz.
export function otoriteBloku(durum, kurallar) {
  const k = kurallar || kurallariHazirla(null);
  if (!durum || durum.bilinmiyor || !k.kaliplar.length) return "";
  const satirlar = (durum.son || []).map((v, i) => `  ${i + 1}. [${v.kod}] ${v.baslik}`).join("\n");
  const kural = k.kaliplar
    .filter((x) => x.durum !== "serbest")
    .map((x) => {
      const ornek = x.ornek ? ` (ör. ${x.ornek})` : "";
      if (x.durum === "yasak") return `- ${x.kod} — ${x.aciklama}${ornek}: HER ZAMAN YASAK.`;
      const kapali = durum.kapaliKodlar && durum.kapaliKodlar[x.kod];
      return kapali
        ? `- ${x.kod} — ${x.aciklama}${ornek}: BU VİDEODA KAPALI (${kapali}). Hiçbir başlıkta, başında ya da sonunda KULLANILMAZ — GRUP 1 (kanal kalıbı) dahil.`
        : `- ${x.kod} — ${x.aciklama}${ornek}: bu videoda açık, ama 20 başlığın en fazla 3'ü.`;
    }).join("\n");
  return `BAŞLIK OTORİTE DURUMU (yayın geçmişinden hesaplandı):
${satirlar}
${kural}

`;
}
