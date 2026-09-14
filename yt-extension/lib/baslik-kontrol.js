// Başlık ve kapak önerilerinin kural kontrolü. Saf fonksiyonlar: chrome/DOM yok.
//
// Neden kodda: kurallar dokümanda (kanalmd/Konu ve Teaser Takibi.md §7.3, persona §5.1,
// thumbnail-style) ve promptta yazıyordu, ama seçim ekranı hiçbirini denetlemiyordu. 2026-09-14
// üretiminde 20 önerinin içinden seçilen üç başlıktan biri o video için kapalı olan A2 kalıbıydı,
// üç kapak yazısının üçü de 3 kelimelik yarım cümleydi ("YOUR CUFF IS"). Model kuralı atlayınca
// operatör elle yakalamak zorunda kalıyordu.

// Kalıp kodları (§7.3):
//   A1 — tekil uzmanlık unvanı ("Cardiologist Warns:")          → YASAK
//   A2 — tekil "Doctor" ("Doctor Explains:", "— Doctor Explains Why") → üst sınırlı
//   B  — çoğul / üçüncü şahıs ("Doctors Warn:")                 → izinli
//   -  — otorite çerçevesi yok
const OTORITE_FIIL = "(?:warns?|reveals?|explains?|says|shares?|urges?|answers?)";
const UZMANLIK = "(?:[a-z]+ologists?|surgeons?|pharmacists?|nurses?|physicians?|internists?|geriatricians?|dietitians?|nutritionists?|chiropractors?|physiotherapists?|podiatrists?|urologists?)";
const RE_A1 = new RegExp(`\\b${UZMANLIK}\\s+${OTORITE_FIIL}\\b`, "i");
const RE_A1_UNVAN = new RegExp(`^\\s*${UZMANLIK}\\s*[:—-]`, "i");
const RE_A2 = new RegExp(`\\bdoctor\\s+${OTORITE_FIIL}\\b`, "i");
const RE_B = new RegExp(`\\b(?:doctors|experts|physicians|researchers|scientists)\\s+(?:warn|reveal|explain|say|share|urge)\\b`, "i");

export function kalipKodu(baslik) {
  const s = String(baslik || "");
  // "Doctor" kelimesi -ologist regex'ine düşmez; önce uzmanlık, sonra tekil doktor.
  if (RE_A1.test(s) || RE_A1_UNVAN.test(s)) return "A1";
  if (RE_A2.test(s)) return "A2";
  if (RE_B.test(s)) return "B";
  return "-";
}

// Bir videonun kodu: varyantlardan biri A1 ise A1, biri A2 ise A2 (§7.3 düzeltmesi:
// "bir videonun herhangi bir varyantı A2 ise o video A2 sayılır").
export function videoKodu(varyantlar) {
  const kodlar = (varyantlar || []).map(kalipKodu);
  if (kodlar.includes("A1")) return "A1";
  if (kodlar.includes("A2")) return "A2";
  if (kodlar.includes("B")) return "B";
  return "-";
}

const zaman = (t) => (typeof t === "number" ? t : Date.parse(t)) || 0;
const normalize = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Son yayınlanan videoların varyant listesi, EN YENİDEN ESKİYE.
// yayinlanan: kanal sayfasından taranan başlıklar (yeniden eskiye; sayfa o sırayla listeliyor).
// joblar: aynı kanalın işleri; yayın paketi A/B/C varyantlarını taşır (Test & Compare).
// Kanal sayfası tek varyant gösterir; eşleşen iş varsa tüm varyantlar ondan alınır.
// Henüz taranmamış (önbellekteki listede olmayan) tamamlanmış işler en yeni sayılır.
export function sonVideolar(yayinlanan, joblar, adet = 4) {
  const paketBasliklari = (j) => (Array.isArray(j && j.baslik_paketleri) ? j.baslik_paketleri : [])
    .map((p) => p && p.baslik).filter(Boolean);
  const isler = (joblar || []).filter((j) => paketBasliklari(j).length);
  const eslesen = new Set();
  const videolar = [];
  for (const baslik of (yayinlanan || []).filter(Boolean)) {
    const n = normalize(baslik);
    const is = isler.find((j) => paketBasliklari(j).some((b) => normalize(b) === n));
    if (is) eslesen.add(is.id);
    videolar.push({ baslik, varyantlar: is ? paketBasliklari(is) : [baslik] });
  }
  const taranmamis = isler
    .filter((j) => !eslesen.has(j.id) && j.durum === "TAMAM")
    // olusturuldu ISO metin (state.jobEkle); eski kayıtlarda sayı olabilir.
    .sort((a, b) => zaman(b.olusturuldu) - zaman(a.olusturuldu))
    .map((j) => ({ baslik: paketBasliklari(j)[0], varyantlar: paketBasliklari(j) }));
  return [...taranmamis, ...videolar].slice(0, adet).map((v) => ({ ...v, kod: videoKodu(v.varyantlar) }));
}

// §7.3 üst sınır: önceki video A2 ise ya da son dört videonun biri veya fazlası A2 ise kapalı.
export function a2Durumu(son) {
  const liste = son || [];
  const a2Sayisi = liste.filter((v) => v.kod === "A2").length;
  const oncekiA2 = !!(liste[0] && liste[0].kod === "A2");
  const kapali = oncekiA2 || a2Sayisi >= 1;
  const sebep = !liste.length
    ? "yayın geçmişi okunamadı"
    : kapali
      ? (oncekiA2 ? "önceki video A2" : `son ${liste.length} videonun ${a2Sayisi} tanesi A2`)
      : `son ${liste.length} videoda A2 yok`;
  return { kapali, bilinmiyor: !liste.length, a2Sayisi, sebep, son: liste };
}

// Kapakta ASLA olmayacak ifadeler (thumbnail-style Yasaklar + kapak formülü madde 6).
const KAPAK_YASAK = [
  [/\b[a-z]+ologists?\b|\bsurgeons?\b/i, "uzmanlık unvanı"],
  [/\b(?:you will die|kills? you|deadly|death)\b/i, "ölüm/kesin zarar tehdidi"],
  [/\b(?:cures?|reverses?|repairs?|heals?)\b/i, "tedavi vaadi"],
  [/\bovernight\b/i, "kesinlik vaadi"],
];
// Yarım cümle işareti: blok bu kelimeyle bitiyorsa cümle tamamlanmamış demektir ("YOUR CUFF IS").
const YARIM_BITIS = /\b(?:is|are|was|the|a|an|you|your|of|to|and|or|that|this|with|for|in|on|at|my|its|their)\s*$/i;

const kelimeSayisi = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;

// Tek öneriyi denetler. Dönen: { kalip, kapakKelime, uyarilar: [{seviye:"yasak"|"uyari", mesaj}] }
// secenekler: { a2Kapali, kapakKelimeMin, kapakKelimeMax, baslikMax }
export function oneriKontrol(oneri, secenekler = {}) {
  const uyarilar = [];
  const baslik = String((oneri && (oneri.baslikDe || oneri.baslik)) || "");
  const kalip = kalipKodu(baslik);
  if (kalip === "A1") uyarilar.push({ seviye: "yasak", mesaj: "A1: uzmanlık unvanı yasak" });
  if (kalip === "A2" && secenekler.a2Kapali) uyarilar.push({ seviye: "yasak", mesaj: "A2 bu videoda kapalı" + (secenekler.a2Sebep ? ` (${secenekler.a2Sebep})` : "") });
  const baslikMax = Number(secenekler.baslikMax) || 100;
  if (baslik.length > baslikMax) uyarilar.push({ seviye: "uyari", mesaj: `başlık ${baslik.length} karakter (en fazla ${baslikMax})` });

  const kapaklar = ((oneri && oneri.kapaklar) || []).map((k) => String((k && k.de) || "").trim()).filter(Boolean);
  const kapakKelime = kapaklar.reduce((t, k) => t + kelimeSayisi(k), 0);
  const min = Number(secenekler.kapakKelimeMin) || 0;
  const max = Number(secenekler.kapakKelimeMax) || 0;
  if (kapaklar.length < 2) uyarilar.push({ seviye: "uyari", mesaj: "kapakta iki blok yok" });
  if (min && kapakKelime < min) uyarilar.push({ seviye: "uyari", mesaj: `kapak ${kapakKelime} kelime (en az ${min})` });
  if (max && kapakKelime > max) uyarilar.push({ seviye: "uyari", mesaj: `kapak ${kapakKelime} kelime (en fazla ${max})` });
  const son = kapaklar[kapaklar.length - 1];
  if (son && YARIM_BITIS.test(son)) uyarilar.push({ seviye: "uyari", mesaj: "kapak yarım cümle ile bitiyor" });
  const kapakMetni = kapaklar.join(" ");
  for (const [re, ad] of KAPAK_YASAK) {
    if (re.test(kapakMetni)) uyarilar.push({ seviye: "yasak", mesaj: `kapakta ${ad}` });
  }
  return { kalip, kapakKelime, uyarilar };
}

// Prompta giden blok: model A2'nin kapalı olduğunu ÜRETİMDEN ÖNCE bilsin. Kontrol yine de
// üretimden sonra yapılır; prompt kuralı tek başına yetmedi.
export function otoriteBloku(durum) {
  if (!durum || durum.bilinmiyor) return "";
  const satirlar = (durum.son || []).map((v, i) => `  ${i + 1}. [${v.kod}] ${v.baslik}`).join("\n");
  const karar = durum.kapali
    ? `A2 BU VİDEODA KAPALI (${durum.sebep}). "Doctor Explains/Reveals/Warns" gibi TEKİL "Doctor" çerçevesi hiçbir başlıkta, başlığın başında ya da sonunda KULLANILMAZ — GRUP 1 (kanal kalıbı) dahil. Otorite gerekiyorsa çerçevesiz yaz.`
    : `A2 bu videoda açık (${durum.sebep}); yine de 20 başlığın en fazla 3'ü A2 olsun.`;
  return `BAŞLIK OTORİTE DURUMU (yayın geçmişinden hesaplandı):
${satirlar}
- A1 (tekil uzmanlık unvanı: "Cardiologist Warns", "Neurologist Reveals"…) HER ZAMAN YASAK.
- ${karar}

`;
}
