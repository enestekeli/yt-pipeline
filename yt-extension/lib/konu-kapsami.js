// Konu bulma adımının SAĞLAYICIDAN BAĞIMSIZ parçaları: hard/soft avoid kapsülü ve
// ###FIKIR### blok ayrıştırıcısı.
//
// claude.js ve gemini.js bu altı fonksiyonu birebir kopya olarak taşıyordu (~130 satır).
// Kopyalar bir kez ayrışmıştı bile: açık teaser kuralı birine eklenip diğerine unutulursa
// aynı kanal iki sağlayıcıda farklı yasak listesi görür ve bunu hiçbir test yakalamaz.
// Sağlayıcıya özgü tek fark (bağlam cümlesi, hata öneki) parametre olarak geçer.

export function listele(liste, limit) {
  return (liste || []).map((b) => String(b || "").trim()).filter(Boolean).slice(0, limit);
}

// Mekanizma kayitlarini tek satirlik hard-avoid maddelerine cevirir. Konu promptu
// "ayni hero mechanism + ayni payoff = yeni DEGIL" kuralini uygulayabilmek icin BASLIK
// degil MEKANIZMA gormek zorunda; bu liste o veriyi tasir.
export function mekanizmaSatirlari(kayitlar) {
  if (!Array.isArray(kayitlar)) return [];
  const out = [];
  for (const k of kayitlar.slice(0, 40)) {
    if (!k || typeof k !== "object") continue;
    const mek = String(k.mekanizma || "").trim();
    const pay = String(k.payoff || "").trim();
    if (!mek && !pay) continue;
    const bas = String(k.baslik || "").trim();
    const parcalar = [];
    if (mek) parcalar.push("MECHANISM: " + mek);
    if (pay) parcalar.push("PAYOFF: " + pay);
    const wt = String(k.wrongTarget || "").trim();
    if (wt) parcalar.push("WRONG TARGET: " + wt);
    out.push((bas ? bas + " -> " : "") + parcalar.join(" | "));
  }
  return out;
}

// baglam: sağlayıcının uzun vadeli bağlamı nerede tuttuğu (Claude projesi / Gemini gem).
export function konuKapsami(input, baglam = "Use the channel/project files as long-term context.") {
  const obj = input && !Array.isArray(input) && typeof input === "object" ? input : { published: input || [] };
  const published = listele(obj.published, 40);
  const selectedGenerated = listele(obj.selectedGenerated, 40);
  const previouslyProposed = listele(obj.previouslyProposed, 30);
  const usedMechanisms = mekanizmaSatirlari(obj.usedMechanisms);
  // Açık teaser: izleyiciye bir önceki videoda VERİLMİŞ söz. Konu adımı bunu görmüyordu —
  // V8 "sol/sağ kol farkı" sözünü verdi, sonraki 15 fikrin hiçbiri onu kapatmadı.
  const openTeasers = (Array.isArray(obj.openTeasers) ? obj.openTeasers : [])
    .filter((t) => t && String(t.vaat || "").trim())
    .slice(0, 5)
    .map((t) => `${t.id ? "[" + t.id + "] " : ""}${String(t.vaat).trim()}${t.kaynak ? " (promised at the end of: " + t.kaynak + ")" : ""}`);
  const satirlar = (baslik, liste) => liste.length ? `${baslik}:\n${liste.map((b) => "- " + b).join("\n")}` : `${baslik}: (yok)`;
  return {
    hardAvoid: [
      "REFERENCE/PROJECT CONTENT IS NOT PUBLISHED HISTORY: Project files may contain model/reference videos. Use them for audience, format and style, but do not count them as videos this channel already published.",
      satirlar("PUBLISHED VIDEOS — HARD AVOID", published),
      satirlar("SELECTED OR GENERATED TOPICS — HARD AVOID", selectedGenerated),
      satirlar("USED HERO MECHANISM + PAYOFF PAIRS — HARD AVOID", usedMechanisms),
    ].join("\n\n"),
    softAvoid: satirlar("PREVIOUSLY PROPOSED BUT NOT SELECTED — SOFT AVOID", previouslyProposed),
    openTeasers,
    topicCapsule:
`${baglam} Do not repeat those stable policies back.
Runtime priority:
- Hard avoid means do not pitch the same title, same promise, same hero mechanism or same payoff.
- Soft avoid means avoid repeating if possible, but it is not a permanent ban.
- Different title + same HERO_MECHANISM + same PAYOFF = NOT NOVEL.
- Keep the same audience; change the angle or mechanism, not the niche.
- A mechanism pair listed under USED HERO MECHANISM + PAYOFF PAIRS is spent. A new title over a spent pair is a repeat, not a new video.
- If that list is empty, judge novelty from the titles only and do not claim mechanism history you were not given.
- Return exactly 15 ideas. Aim for 5 BENZER, 5 FARKLI, 5 VIRAL, but rebalance across categories rather than padding a category with weak ideas.
${openTeasers.length ? `
OPEN TEASERS — PROMISES THIS CHANNEL ALREADY MADE TO ITS VIEWERS (newest first):
${openTeasers.map((t) => "- " + t).join("\n")}
- The FIRST BENZER idea MUST close the newest open teaser: its central question is exactly that promise, not a loosely related topic. Write YAKIN_KAYNAK as "TEASER" plus the id.
- An open teaser is NOT a hard-avoid item: the channel has not made that video yet.` : ""}`,
  };
}

// Kategori etiketini normalize et. Model "VIRAL", "Viral (FOMO)", "3 - VIRAL" gibi varyantlar
// yazabiliyor; arayüz gruplaması sabit üç anahtardan birine ihtiyaç duyar. Tanınmayan değer
// "benzer" sayılır — fikir kaybolmaktansa yanlış grupta görünsün.
export function kategoriNormalize(ham) {
  const s = String(ham || "").toUpperCase();
  if (/VIRAL|VİRAL|FOMO/.test(s)) return "viral";
  if (/FARKL|DISINDA|DIŞINDA/.test(s)) return "farkli";
  return "benzer";
}

// Prompt 15 ister ama "dolgu için zayıf fikir ekleme" de der; model bazen 14 verir.
// Tam 15'e takılmak bütün cevabı çöpe atıp yeniden istemek demekti (boşa token).
// Taban altına düşerse ise cevap gerçekten bozuktur (kesilmiş/yanlış biçim) — hata.
export const KONU_TABAN = 12;

export function tamSayiDogrula(liste, beklenen, ad, onek, taban = KONU_TABAN) {
  if (!Array.isArray(liste) || liste.length < taban) {
    throw new Error(`${onek}: ${ad} cevabı eksik — ${beklenen} blok istendi (en az ${taban}), ${liste ? liste.length : 0} blok ayrıştırıldı`);
  }
  return liste.slice(0, beklenen);
}

// ###FIKIR### bloklarından fikir listesi çıkar.
export function fikirAyikla(metin) {
  const oneriler = [];
  const re = /###\s*FIKIR\s*###([\s\S]*?)(?=###\s*(?:BITIS|FIKIR)\s*###|$)/gi;
  let m;
  while ((m = re.exec(metin)) && oneriler.length < 24) {
    const blok = m[1];
    const al = (et) => {
      const x = blok.match(new RegExp(et + "\\s*:?\\s*(.+)", "i"));
      if (!x) return "";
      // Yalnız SARMALAYAN tırnak çifti atılır: başlığın kendi tırnağı korunur. Eskiden baştaki tırnak
      // tek başına siliniyor, "Paz" No Es… gibi başlıklar Paz" No Es… kalıyordu.
      let v = x[1].trim().replace(/^[*\-\s]+|[*\s]+$/g, "");
      for (const [ac, kapa] of [['"', '"'], ["“", "”"], ["'", "'"], ["«", "»"]]) {
        if (v.length > 2 && v.startsWith(ac) && v.endsWith(kapa)) { v = v.slice(1, -1).trim(); break; }
      }
      return v;
    };
    const baslik = al("BASLIK");
    if (baslik) oneriler.push({
      baslik,
      aciklama: al("ACIKLAMA"),
      neden: al("NEDEN"),
      kategori: kategoriNormalize(al("KATEGORI")),
      wrongTarget: al("WRONG_TARGET"),
      heroMechanism: al("HERO_MECHANISM"),
      payoff: al("PAYOFF") || al("VIEWER_PAYOFF"),
      viewerPayoff: al("PAYOFF") || al("VIEWER_PAYOFF"),
      yakinKaynak: al("YAKIN_KAYNAK") || al("CLOSEST_PRIOR"),
      closestPrior: al("YAKIN_KAYNAK") || al("CLOSEST_PRIOR"),
      novelty: al("NOVELTY"),
      kanitUygunlugu: al("KANIT_UYGUNLUGU") || al("EVIDENCE_FEASIBILITY"),
      gunlukKarar: al("GUNLUK_KARAR") || al("EVERYDAY_DECISION"),
    });
  }
  return oneriler;
}
