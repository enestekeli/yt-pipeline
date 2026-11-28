// Kapak kalıpları (K1–K6) — MOTOR. Saf fonksiyonlar: chrome/DOM yok.
//
// 2026-11-27: YouTube bu kanalı "tekrar eden içerik" gerekçesiyle YPP'den reddetti. Tek kapak
// şablonu (krem zemin + lacivert/amber yazı) her videoda aynı görünüyordu. 103 kapak elle yeniden
// yapıldı ve 6 yazı kalıbı oturdu. Kalıbı BAŞLIK ADIMINDA MODEL seçer (KAPAK_KALIP: 1–6); kod
// yalnız denetler ve kanal profilindeki kalıp şablonunu doldurur. Şablon metinleri kanal profilinde
// (format.kapakGorselSablonlari = { "1": "...", …, "6": "..." }); bu dosya hiçbir kanalın stilini bilmez.
//
// Yer tutucular: {UST} {ALT} {SAHNE} {ISIK} {KELIME} {OKUNUS} {ANLAM}
//   K5/K6 = kelime kalıpları (sağda/solda orijinal dil paneli). Diğerleri yalnız yazı + sahne.

export const KALIPLAR = [1, 2, 3, 4, 5, 6];
export const KELIME_KALIPLARI = new Set([5, 6]);

// İbranice harf + nikud (U+05B0–U+05C7). Kelime kalıbında nikudsuz kelime kabul edilmez:
// görsel üretici noktaları uydurur, sonra tek tek düzeltilir (2026-11-27 turunda 9 kapak).
const IBRANI_HARF = /[\u05D0-\u05EA]/;
const IBRANI_NOKTA = /[\u05B0-\u05BC\u05C1\u05C2\u05C7]/;
const YUNAN_HARF = /[\u0370-\u03FF\u1F00-\u1FFF]/;

export function kalipNo(x) {
  const n = Number(String(x == null ? "" : x).replace(/[^\d]/g, "").slice(0, 1));
  return KALIPLAR.includes(n) ? n : 0;
}

const metin = (s) => String(s == null ? "" : s).trim();

// Bir işin kapak kaydı: A paketi (yayına giden) esas alınır.
function isKapagi(j) {
  const p = Array.isArray(j && j.baslik_paketleri) ? j.baslik_paketleri[0] : null;
  if (!p) return null;
  return {
    baslik: metin(p.baslik),
    kalip: kalipNo(p.kapakKalip),
    kelime: metin(p.kapakKelime),
    yazi: [metin(p.kapakYazisi), metin(p.kapakYazisi2)].filter(Boolean).join(" / "),
    isik: metin(p.kapakIsik),
  };
}

const zaman = (t) => (typeof t === "number" ? t : Date.parse(t)) || 0;

// Kanalın son kapakları, EN YENİDEN ESKİYE. Yalnız A/B/C paketi kurulmuş işler sayılır;
// kalıbı bilinmeyen eski işler de listede kalır (kalip: 0) ki sıra bozulmasın.
export function kapakGecmisi(joblar, adet = 8, haricId = null) {
  return (joblar || [])
    .filter((j) => j && j.id !== haricId && !["IPTAL"].includes(j.durum))
    .map((j) => ({ j, k: isKapagi(j) }))
    .filter((x) => x.k && x.k.baslik)
    .sort((a, b) => zaman(b.j.olusturuldu) - zaman(a.j.olusturuldu))
    .slice(0, adet)
    .map((x) => x.k);
}

// Prompta giden blok. Geçmiş yoksa boş: bilmeden yasak uydurulmaz.
export function gecmisBloku(gecmis) {
  const liste = (gecmis || []).filter((g) => g && g.baslik);
  if (!liste.length) return "";
  const satirlar = liste.map((g, i) => {
    const k = g.kalip ? `K${g.kalip}` : "K?";
    const kel = g.kelime ? ` · kelime ${g.kelime}` : "";
    const isik = g.isik ? ` · ışık: ${g.isik}` : "";
    return `  ${i + 1}. [${k}] ${g.yazi || g.baslik}${kel}${isik}`;
  }).join("\n");
  const son = liste[0] && liste[0].kalip ? liste[0].kalip : 0;
  const kelimeler = [...new Set(liste.map((g) => g.kelime).filter(Boolean))];
  return `KAPAK GEÇMİŞİ (kanalın son kapakları, en yeniden eskiye):
${satirlar}
- ${son ? `Bir önceki video K${son}: bu videoda K${son} KULLANILMAZ.` : "Bir önceki videonun kalıbı bilinmiyor."}
- Son kapaklardaki ışık ve sahne türünü (aynı odak, aynı ışık) tekrar etme.${kelimeler.length ? `\n- Bu kelimeler kanalda zaten kapakta kullanıldı, tekrar KELİME KALIBINA konmaz: ${kelimeler.join(", ")}.` : ""}

`;
}

// Tek önerinin kalıp denetimi. Dönen: [{seviye:"yasak"|"uyari", kod, mesaj}]
// oneri: { kapakKalip, kapakKelime, kapakOkunus, kapakAnlam, kapakIsik, kapakSahne, kapakKanit, kapaklar }
export function kalipKontrol(oneri, gecmis = []) {
  const u = [];
  const o = oneri || {};
  const k = kalipNo(o.kapakKalip);
  if (!k) {
    u.push({ seviye: "uyari", kod: "kalip_yok", mesaj: "kapak kalıbı yok (KAPAK_KALIP: 1–6) — Flow kapakta eski tek şablon kullanılır" });
    return u;
  }
  const once = (gecmis || []).find((g) => g && g.baslik);
  if (once && once.kalip === k) u.push({ seviye: "yasak", kod: "kalip_tekrar", mesaj: `K${k}: bir önceki video da K${k} — art arda aynı kapak kalıbı` });
  const kelime = metin(o.kapakKelime);
  if (KELIME_KALIPLARI.has(k)) {
    if (!kelime) u.push({ seviye: "yasak", kod: "kelime_yok", mesaj: `K${k} kelime kalıbı ama KAPAK_KELIME boş` });
    else if (YUNAN_HARF.test(kelime) && !IBRANI_HARF.test(kelime)) u.push({ seviye: "yasak", kod: "kelime_yunanca", mesaj: `K${k} panel İbranice kelime içindir; "${kelime}" Yunanca — K1–K4 seç` });
    else if (IBRANI_HARF.test(kelime) && !IBRANI_NOKTA.test(kelime)) u.push({ seviye: "yasak", kod: "kelime_nikudsuz", mesaj: `"${kelime}" nikudsuz — noktalı yazılmalı` });
    if (!metin(o.kapakOkunus)) u.push({ seviye: "uyari", kod: "okunus_yok", mesaj: `K${k}: KAPAK_OKUNUS boş` });
    if (!metin(o.kapakAnlam)) u.push({ seviye: "uyari", kod: "anlam_yok", mesaj: `K${k}: KAPAK_ANLAM boş` });
    if (kelime && (gecmis || []).some((g) => g && g.kelime && g.kelime === kelime)) {
      u.push({ seviye: "uyari", kod: "kelime_tekrar", mesaj: `"${kelime}" kanalda daha önce kapak kelimesi oldu` });
    }
  } else if (kelime) {
    u.push({ seviye: "uyari", kod: "kelime_fazla", mesaj: `K${k} yazı kalıbı; KAPAK_KELIME kullanılmaz (kelime için K5/K6)` });
  }
  if (!metin(o.kapakIsik)) u.push({ seviye: "uyari", kod: "isik_yok", mesaj: "KAPAK_ISIK boş — ışık her videoda farklı olmalı" });
  else if (/golden hour|sunset|gün batımı|altın saat/i.test(o.kapakIsik)) u.push({ seviye: "uyari", kod: "isik_altin", mesaj: `ışık "${o.kapakIsik}" — altın saat/gün batımı kanalda aşırı kullanıldı` });
  if (!metin(o.kapakKanit)) u.push({ seviye: "uyari", kod: "kanit_yok", mesaj: "KAPAK_KANIT boş — kapak yazısı senaryodan bir alıntıya dayanmalı" });
  if (/\b(?:cross|crucifix|halo|blood|dome)\b/i.test(metin(o.kapakSahne))) {
    u.push({ seviye: "uyari", kod: "sahne_yasak", mesaj: "kapak sahnesinde haç/hale/kan/kubbe geçiyor" });
  }
  return u;
}

// Paketten görsel promptu. Dönen: { prompt, kalip, sablon: "kalip"|"eski" } ya da { hata }
// Kalıp şablonu yoksa (eski profil) ya da kalıp seçilmemişse eski tek şablona düşer.
export function kapakPromptuKur(format, paket, doldur) {
  const f = format || {};
  const p = paket || {};
  const k = kalipNo(p.kapakKalip);
  const sablonlar = f.kapakGorselSablonlari && typeof f.kapakGorselSablonlari === "object" ? f.kapakGorselSablonlari : null;
  const kalipSablonu = k && sablonlar ? metin(sablonlar[String(k)]) : "";
  const eski = metin(f.kapakGorselSablonu);
  if (k && KELIME_KALIPLARI.has(k) && kalipSablonu && !metin(p.kapakKelime)) {
    return { hata: `K${k} kelime kalıbı ama pakette kapak kelimesi yok` };
  }
  const sablon = kalipSablonu || eski;
  if (!sablon) return { hata: "kanal profilinde kapak görsel şablonu yok (format.kapakGorselSablonlari / kapakGorselSablonu)" };
  const degerler = {
    UST: metin(p.kapakYazisi),
    ALT: metin(p.kapakYazisi2),
    SAHNE: metin(p.kapakSahne),
    ISIK: metin(p.kapakIsik) || "Soft natural daylight, cool and clear (not golden)",
    KELIME: metin(p.kapakKelime),
    OKUNUS: metin(p.kapakOkunus).toUpperCase(),
    ANLAM: metin(p.kapakAnlam),
  };
  const doldurucu = typeof doldur === "function"
    ? doldur
    : (s, d) => String(s).replace(/\{([A-Z]+)\}/g, (m, ad) => (Object.prototype.hasOwnProperty.call(d, ad) ? d[ad] : m));
  return { prompt: doldurucu(sablon, degerler), kalip: kalipSablonu ? k : 0, sablon: kalipSablonu ? "kalip" : "eski" };
}

// İş klasörüne yazılan ChatGPT kapak dosyası (A/B/C paketi başına).
export function kapakDosyasi(format, paket, harf) {
  const r = kapakPromptuKur(format, paket);
  const p = paket || {};
  const bas = [
    `PAKET ${harf} — ${metin(p.baslik)}`,
    `Kalıp: ${r.kalip ? "K" + r.kalip : "eski tek şablon"}`,
    `Yazı: ${metin(p.kapakYazisi)} / ${metin(p.kapakYazisi2)}`,
    p.kapakKelime ? `Panel: ${metin(p.kapakKelime)} · ${metin(p.kapakOkunus)} · ${metin(p.kapakAnlam)}` : "",
    p.kapakKanit ? `Senaryo kanıtı: ${metin(p.kapakKanit)}` : "",
  ].filter(Boolean).join("\n");
  return `${bas}\n\n${r.hata ? "HATA: " + r.hata : r.prompt}\n`;
}
