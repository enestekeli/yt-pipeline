// Senaryodaki kanal ifadesi kurallarının deterministik taraması (2026-10-21).
//
// Kurallar kanalın KENDİ senaryo promptundan okunur; ayrı bir liste tutulmaz, prompt değişince
// tarama da değişir:
//   · NO BRIDGE SENTENCE satırı: "Banned anywhere in the first 3 minutes: "…", "…"" → bu ifadeler
//     ilk ~450 kelimede (3. dakika) geçemez. "…" ile biten ifade önek sayılır ("Let us start with...").
//   · Recurring channel phrases satırı: "allowed once each per video: "…", "…"" → videoda en çok
//     bir kez; ardından gelen '"X." only after minute 3' → X ilk ~450 kelimede geçemez.
// Model kuralı her zaman tutmuyor (2026-10-21: ES işinde kanal imzası seslendirmeye kadar kaldı);
// tarama kalite adımında ve seslendirmeden hemen önce çalışır, uyarı verir, işi durdurmaz.
// SAF: metin girer, liste çıkar.

const tirnaklar = (metin) => [...String(metin || "").matchAll(/["“]([^"”]{2,120})["”]/g)].map((m) => m[1].trim());
const sade = (s) => String(s || "").toLowerCase().replace(/[“”"]/g, "").replace(/[.!?…]+$/, "").replace(/\s+/g, " ").trim();

export function kurallariAyikla(senaryoPromptu) {
  const metin = String(senaryoPromptu || "");
  const kelimeSiniri = Number((metin.match(/about word (\d{2,4})/i) || [])[1]) || 450;
  const kopru = [];
  const kopruSatiri = metin.split("\n").find((l) => /NO BRIDGE SENTENCE/.test(l));
  if (kopruSatiri) {
    const i = kopruSatiri.search(/Banned anywhere in the first 3 minutes:/i);
    if (i >= 0) {
      // Liste "Measured on this channel …" cümlesine kadar.
      const parca = kopruSatiri.slice(i).split(/\bMeasured\b/)[0];
      for (const t of tirnaklar(parca)) kopru.push({ ifade: t.replace(/(\.\.\.|…)$/, "").trim(), onek: /(\.\.\.|…)$/.test(t) });
    }
  }
  const imza = [];
  const imzaSatiri = metin.split("\n").find((l) => /Recurring channel phrases are allowed once each per video/i.test(l));
  if (imzaSatiri) {
    const sonra3 = new Set([...imzaSatiri.matchAll(/["“]([^"”]{2,120})["”]\s+only after minute 3/gi)].map((m) => sade(m[1])));
    const liste = imzaSatiri.slice(imzaSatiri.indexOf(":") + 1);
    const gorulen = new Set();
    for (const t of tirnaklar(liste)) {
      const k = sade(t);
      if (gorulen.has(k)) continue;
      gorulen.add(k);
      imza.push({ ifade: t.replace(/[.!?…]+$/, "").trim(), sadeceSonra3: sonra3.has(k) });
    }
  }
  // BANNED TEMPLATE LINES (2026-11-13, YPP "tekrar eden içerik" reddi): eski videolarda her seferinde
  // aynı geçen kalıp cümleler. Videonun HİÇBİR yerinde geçemez. "…" ile biten ifade önektir.
  const sablon = [];
  const sablonSatiri = metin.split("\n").find((l) => /BANNED TEMPLATE LINES/.test(l));
  if (sablonSatiri) {
    const i = sablonSatiri.indexOf(":");
    for (const t of tirnaklar(i >= 0 ? sablonSatiri.slice(i + 1) : sablonSatiri)) {
      sablon.push({ ifade: t.replace(/(\.\.\.|…)$/, "").replace(/[.!?]+$/, "").trim() });
    }
  }
  return { kopru, imza, kelimeSiniri, sablon };
}

// Metindeki her geçişin kelime konumu (0 tabanlı). Büyük/küçük harf duyarsız; önekse kelime sınırı
// yalnız başta aranır.
function konumlar(senaryo, ifade) {
  const metin = String(senaryo || "");
  const kacis = ifade.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("(^|[^\\p{L}])" + kacis, "giu");
  const out = [];
  for (const m of metin.matchAll(re)) {
    const bas = m.index + m[1].length;
    out.push(metin.slice(0, bas).split(/\s+/).filter(Boolean).length);
  }
  return out;
}

export function senaryoTara(senaryo, kurallar) {
  const k = kurallar || {};
  const sinir = Number(k.kelimeSiniri) || 450;
  const bulgular = [];
  const kopruYerleri = new Set();
  // Uzun ifadeler önce: "Empecemos por el principio" bulunduysa aynı yerdeki "Empecemos por…" öneki sayılmaz.
  for (const { ifade } of [...(k.kopru || [])].sort((a, b) => b.ifade.length - a.ifade.length)) {
    for (const kelime of konumlar(senaryo, ifade)) {
      if (kelime >= sinir || kopruYerleri.has(kelime)) continue;
      kopruYerleri.add(kelime);
      bulgular.push({ tur: "kopru", ifade, kelime, mesaj: `"${ifade}" — ilk 3 dakikada yasak köprü cümlesi (${kelime}. kelime)` });
    }
  }
  for (const { ifade, sadeceSonra3 } of k.imza || []) {
    const yerler = konumlar(senaryo, ifade);
    if (yerler.length > 1) bulgular.push({ tur: "imza_tekrar", ifade, kelime: yerler[1], mesaj: `"${ifade}" ${yerler.length} kez (kanal imzası, videoda en çok 1; kelime ${yerler.join(", ")})` });
    if (sadeceSonra3 && yerler.length && yerler[0] < sinir) bulgular.push({ tur: "imza_erken", ifade, kelime: yerler[0], mesaj: `"${ifade}" ${yerler[0]}. kelimede (yalnız 3. dakikadan, ~${sinir}. kelimeden sonra)` });
  }
  for (const { ifade } of k.sablon || []) {
    if (!ifade) continue;
    const yerler = konumlar(senaryo, ifade);
    if (yerler.length) bulgular.push({ tur: "sablon", ifade, kelime: yerler[0], mesaj: `"${ifade}" — yasak şablon cümle (eski videolarda hep aynıydı; YPP tekrar eden içerik), kelime ${yerler.join(", ")}: kendi sözlerinle, konuya özgü yaz` });
  }
  return bulgular.sort((a, b) => a.kelime - b.kelime);
}

// Adımlardan çağrılır: bulguları işe yazar (is_detay: ifade_uyarisi), değiştiyse akış kaydına
// uyarı düşer. Senaryo promptu yoksa ya da tarama patlarsa sessizce geçer (uyarı isteğe bağlı).
export async function ifadeUyarisiYaz(job, ctx, asama, log) {
  try {
    const kurallar = kurallariAyikla(ctx && ctx.promptlar && ctx.promptlar.senaryo);
    const bulgular = senaryoTara(job.anlatim || job.senaryo, kurallar).map((b) => b.mesaj);
    const once = JSON.stringify(job.ifade_uyarisi || []);
    if (bulgular.length) job.ifade_uyarisi = bulgular; else delete job.ifade_uyarisi;
    if (bulgular.length && JSON.stringify(bulgular) !== once && log) {
      await log.uyari(asama, `kanal ifade kuralı ${bulgular.length} yerde çiğneniyor — seslendirmeden önce duzenle ile senaryoyu düzelt: ` + bulgular.slice(0, 3).join(" | "), { jobId: job.id });
    }
    return bulgular;
  } catch (e) {
    return [];
  }
}
