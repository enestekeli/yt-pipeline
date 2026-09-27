// Bölüm 2 — gemini.google.com iç API'si (StreamGenerate) üzerinden mesajlaşma.
// Yol A: token'lar sayfadan okunur, istek SAYFA BAĞLAMINDA atılır (chrome.scripting
// world:"MAIN"). Böylece cookie + origin + CSRF token doğal olarak yerine oturur.
//
// DOĞRULAMA KAPISI: Bu adapter'ın gerçekten çalışması, "iç API yaklaşımı işliyor mu"
// sorusunun cevabıdır. İlk denemede parse tam oturmayabilir; sayfadaGonder ham cevabı
// da döndürür, ona bakıp gerekirse metin çıkarma yolunu düzeltiriz.

import * as state from "../lib/state.js";
import * as promptlar from "../lib/promptlar.js";
import * as parsers from "../lib/parsers.js";
import { formatOku } from "../lib/format.js";
import * as content from "../lib/content-intelligence.js";
import { scenePlanUret } from "../lib/sahneplan.js";

const HAZIRLIK_TIMEOUT = 12000;

export async function kontrolEt(senaryo, ctx = null, kanitBloku = "") {
  // Yayın öncesi kalite kontrolü. Prompt merkezi şablondan (promptlar.geminiKontrol) — editörden düzenlenebilir.
  const soru = promptlar.doldur(await promptlar.al("geminiKontrol", ctx), { senaryo, kanitBloku });
  const rapor = await gonder(soru);
  // Rapor beklenen biçimde mi? Orkestratör kararı ###KARAR### ve [KRİTİK]/[UYARI]/[OK]
  // işaretlerinden okuyor; hiçbiri yoksa okuduğumuz şey rapor DEĞİLDİR (yanlış DOM düğümü,
  // kesilmiş cevap, biçim değişikliği). İşaretsiz metin sessizce "DEVAM" kararına dönüşüp
  // kalite kapısını fiilen kapatıyordu — bu yüzden fail-closed.
  if (!/###\s*KARAR|\[KRİTİK\]|\[UYARI\]|\[OK\]/i.test(rapor || "")) {
    throw new Error(`gemini: kalite raporu beklenen biçimde değil (KARAR/[KRİTİK]/[UYARI]/[OK] işareti yok, ${String(rapor || "").length} karakter) — rapor okunamadı sayılıyor`);
  }
  return rapor;
}

function temizle(s) {
  return String(s || "").trim().replace(/^["'""«»\-–—*\d.)\s]+/, "").replace(/["'""«»\s]+$/, "").trim();
}

function kategoriNormalize(ham) {
  const s = String(ham || "").toUpperCase();
  if (/VIRAL|VİRAL|FOMO/.test(s)) return "viral";
  if (/FARKL|DISINDA|DIŞINDA/.test(s)) return "farkli";
  return "benzer";
}

// Prompt 15 ister ama "dolgu için zayıf fikir ekleme" de der; model bazen 14 verir.
// Tam 15'e takılmak bütün cevabı çöpe atıp yeniden istemek demekti (boşa token).
// Taban altına düşerse ise cevap gerçekten bozuktur (kesilmiş/yanlış biçim) — hata.
const KONU_TABAN = 12;

function tamSayiDogrula(liste, beklenen, ad, taban = KONU_TABAN) {
  if (!Array.isArray(liste) || liste.length < taban) {
    throw new Error(`gemini: ${ad} cevabı eksik — ${beklenen} blok istendi (en az ${taban}), ${liste ? liste.length : 0} blok ayrıştırıldı`);
  }
  return liste.slice(0, beklenen);
}

function listele(liste, limit) {
  return (liste || []).map((b) => String(b || "").trim()).filter(Boolean).slice(0, limit);
}

// Mekanizma kayitlarini tek satirlik hard-avoid maddelerine cevirir. Konu promptu
// "ayni hero mechanism + ayni payoff = yeni DEGIL" kuralini uygulayabilmek icin BASLIK
// degil MEKANIZMA gormek zorunda; bu liste o veriyi tasir.
function mekanizmaSatirlari(kayitlar) {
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

function konuKapsami(input) {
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
`Use the channel/project files as long-term context. Do not repeat those stable policies back.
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

export function fikirAyikla(metin) {
  const oneriler = [];
  const re = /###\s*FIKIR\s*###([\s\S]*?)(?=###\s*(?:BITIS|FIKIR)\s*###|$)/gi;
  let m;
  while ((m = re.exec(metin)) && oneriler.length < 24) {
    const blok = m[1];
    const al = (et) => {
      const x = blok.match(new RegExp(et + "\\s*:?\\s*(.+)", "i"));
      return x ? x[1].trim().replace(/^["'“”*\-\s]+|["'“”*\s]+$/g, "") : "";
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

export async function konuOnerileri(topicContext, _oturum = null, ctx = null) {
  const metin = await gonder(promptlar.doldur(await promptlar.al("konu", ctx), konuKapsami(topicContext)));
  const oneriler = fikirAyikla(metin);
  return { oneriler: tamSayiDogrula(oneriler, 15, "konu"), oturum: null, ham: metin };
}

export async function konuOnerisiTest(_oturum = null, ctx = null) {
  const metin = await gonder(await promptlar.al("konuTest", ctx));
  return { oneriler: fikirAyikla(metin), oturum: null, ham: metin };
}

export async function konuYenile(oncekiBasliklar, _oturum = null, ctx = null) {
  const metin = await gonder(promptlar.doldur(await promptlar.al("konuYenile", ctx), konuKapsami(oncekiBasliklar)));
  const oneriler = fikirAyikla(metin);
  return { oneriler: tamSayiDogrula(oneriler, 15, "yenilenen konu"), oturum: null, ham: metin };
}

// SRT cue'larından bölümlendirme için zaman çizelgesi üretir: "MM:SS — söz".
// Tüm cue'lar gönderilirse istek şişer; bu yüzden ~10 saniyede bir örnekleme yapılır —
// bölüm sınırı bulmak için bu çözünürlük yeterli, model gerçek zaman damgalarını görür.
export function zamanCizelgesiKur(srt, azamiSatir = 160) {
  const cueler = parsers.srtCuelerAyistir(srt);
  if (!cueler.length) return "";
  const toplam = cueler[cueler.length - 1].end;
  const adim = Math.max(10, toplam / azamiSatir);
  const bicim = (sn) => {
    const t = Math.max(0, Math.round(sn));
    const s = String(t % 60).padStart(2, "0");
    const d = Math.floor(t / 60);
    if (d < 60) return `${String(d).padStart(2, "0")}:${s}`;
    return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, "0")}:${s}`;
  };
  const satirlar = [];
  let sonrakiZaman = 0;
  for (const c of cueler) {
    if (c.start < sonrakiZaman) continue;
    const soz = c.metin.replace(/\s+/g, " ").trim().slice(0, 110);
    if (soz) satirlar.push(`${bicim(c.start)} — ${soz}`);
    sonrakiZaman = c.start + adim;
  }
  return satirlar.join("\n");
}

// Tek YouTube açıklaması + SRT'den türetilmiş bölümler. Seslendirme bittikten sonra çalışır.
// Dönen: { aciklama, bolumler } — bolumler "MM:SS Ad" satırlarından oluşan düz metin.
// Uzun videodan Shorts metinleri. Dönen: [{ baslik, kaynak, metin, kelime }]
export async function shortsYaz(senaryo, baslik, adet, ctx = null) {
  const istek = promptlar.doldur(await promptlar.al("shorts", ctx), {
    senaryo: String(senaryo || ""),
    baslik: String(baslik || ""),
    adet: String(adet)
  });
  const liste = parsers.shortsAyristir(await gonder(istek));
  if (!liste.length) throw new Error("shorts: metin ayrıştırılamadı (###SHORTS_N### bloku yok)");
  return liste;
}

// Shorts taslaklarını uzun metinle karşılaştırıp düzeltir. Dönen: shortsAyristir biçimi + karar/sorunlar.
export async function shortsDenetle(senaryo, taslaklar, ctx = null) {
  const metin = taslaklar.map((t, i) => `###SHORTS_${i + 1}###\nBASLIK: ${t.baslik || ""}\nKAYNAK: ${t.kaynak || ""}\nMETIN:\n${t.metin}`).join("\n");
  const istek = promptlar.doldur(await promptlar.al("shortsDenetim", ctx), {
    senaryo: String(senaryo || ""),
    taslaklar: metin,
    adet: String(taslaklar.length)
  });
  return parsers.shortsAyristir(await gonder(istek));
}

export async function aciklamaUret(senaryo, geminiNotu, baslik, srt, ctx = null) {
  const zamanCizelgesi = zamanCizelgesiKur(srt);
  const istek = promptlar.doldur(await promptlar.al("aciklama", ctx), {
    senaryo: String(senaryo || "").slice(0, 10000),
    geminiNotu: geminiNotu ? `\n\nEditör notu: ${geminiNotu}` : "",
    baslik: String(baslik || ""),
    zamanCizelgesi: zamanCizelgesi || "(altyazı alınamadı — bölüm üretme, sadece açıklama yaz)"
  });
  const metin = await gonder(istek);
  const { aciklama, kaynakca, bolumler } = parsers.aciklamaAyristir(metin);
  if (!aciklama) throw new Error("gemini: açıklama boş döndü");
  return { aciklama, kaynakca, bolumler };
}

// Config: ayarlardan gemini seçimlerini oku.
// gemini.modelHeader → belirli bir model için yakalanmış x-goog-ext header (opsiyonel)
// gemini.gemUrl      → belirli bir Gem/proje sayfasının URL'si (opsiyonel)
async function secim() {
  const a = await state.ayarlar();
  return (a.gemini) || {};
}

// Genel amaçlı: bir mesaj gönder, metin cevabı al.
export async function gonder(mesaj, lang = "tr") {
  const cfg = await secim();
  // Not defteri bağlamı: dev/karmaşık payload yerine DOM üzerinden gönder.
  // (Mimari kuralı: "önce API, mecbur kalırsan DOM" — not defteri bu istisna.)
  if (cfg.gemUrl && cfg.gemUrl.includes("/notebook/")) {
    return notebookGonderDom(mesaj, cfg.gemUrl);
  }
  const tabId = await geminiTabHazirla(cfg.gemUrl);
  const [enjekte] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    args: [mesaj, lang, cfg.modelHeader || null],
    func: sayfadaGonder
  });
  const r = enjekte?.result;
  if (!r) throw new Error("gemini: enjeksiyon sonucu boş");
  if (!r.ok) {
    const ipucu = r.ham ? ` | ham(ilk 300): ${r.ham.slice(0, 300)}` : "";
    throw new Error(`gemini: ${r.hata}${ipucu}`);
  }
  return r.metin;
}

// --- Faz 1: Claude'un yaptığı adımların Gemini karşılıkları ---------------------
// Aynı prompt şablonları kullanılır (lib/promptlar.js), yalnızca sağlayıcı değişir.
//
// ÖNEMLİ FARK: Gemini'de sohbet zinciri YOK. Claude adımları tek sohbette birbirine
// bağlanıyor ve "YUKARIDA yazdığın metin" diyebiliyor; burada öyle bir bağlam yok.
// Bu yüzden metne ihtiyaç duyan her adım metni AÇIKÇA gönderir.

export async function researchYap(secim, ctx = null, evidencePack = null) {
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const evidencePackJson = JSON.stringify(evidencePack || { sources: [], evidence: [] }, null, 2);
  const outputContract = `Return ONLY valid JSON with this ResearchArtifact V2 shape: {"topic":"","summary":"","keyFindings":[""],"claims":[{"id":"claim_1","claim":"","evidenceIds":["evidence_1"],"sourceIds":["source_1"],"confidence":"medium","status":"supported|partially_supported|unsupported|uncertain","tags":[""],"metadata":{"highImpact":false}}],"sources":[],"evidence":[],"uncertainties":[""],"generatedAt":"ISO-8601","metadata":{}}. Use only source/evidence IDs from EVIDENCE_PACK for supported claims. A policy/reference source explains boundaries but does not prove a factual/scientific claim. Do not invent verified sources.`;
  const metin = await gonder(promptlar.doldur(await promptlar.al("research", ctx), { konuBasi, evidencePackJson, outputContract }));
  return content.researchDogrula(content.jsonAyikla(metin, "research"), baslik, evidencePack, ctx && ctx.evidencePolicy);
}

export async function narrativeHazirla(secim, research, ctx = null) {
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const researchJson = JSON.stringify(research || {}, null, 2);
  const outputContract = `Return ONLY valid JSON with this shape: {"promise":"","angle":"","centralMechanism":"","beats":[{"order":1,"beat":"","purpose":"","claimIds":["claim_1"],"evidenceBoundaries":[""]}],"opening":"","payoff":"","exclusions":[""],"metadata":{}}`;
  const metin = await gonder(promptlar.doldur(await promptlar.al("narrative", ctx), { konuBasi, researchJson, outputContract }));
  return content.narrativeDogrula(content.jsonAyikla(metin, "narrative"), research);
}

export async function senaryoYaz(secim, _oturum = null, ctx = null, upstream = null) {
  const f = await formatOku(ctx);
  const baslik = (secim && typeof secim === "object") ? (secim.baslik || "") : String(secim || "");
  const aciklama = (secim && typeof secim === "object") ? (secim.aciklama || "") : "";
  const konuBasi = aciklama ? `"${baslik}"\n${aciklama}` : `"${baslik}"`;
  const istek = content.scriptGirdiBloku(upstream) + promptlar.doldur(await promptlar.al("senaryo", ctx), { konuBasi, dil: f.dil, kelimeMin: f.kelimeMin });
  const metin = await gonder(istek);
  const m = metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  const temiz = String(m ? m[1] : metin).trim();
  if (!temiz) throw new Error("gemini: senaryo boş döndü");
  return { metin: temiz, oturum: null };
}

export async function senaryoDevamEt(mevcutMetin, kelime, hedefKelime) {
  const eksik = Math.max(0, hedefKelime - kelime);
  const istek =
`The script below is ${kelime} words, but the minimum is ${hedefKelime} words. It is approximately ${eksik} words short. Continue from exactly where it stops and write only the missing continuation. Do not repeat existing text. Output ONLY the continuation between the markers.

###CURRENT_SCRIPT###
${String(mevcutMetin || "").slice(-12000)}
###BITIS###

###METIN###
(continuation text only)
###BITIS###`;
  const metin = await gonder(istek);
  const m = metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  const devam = temizle(m ? m[1] : metin);
  return { metin: String(mevcutMetin || "").trimEnd() + "\n\n" + devam, oturum: null };
}

export async function senaryoDuzelt(geminiNotu, _oturum, guncelSenaryo, ctx = null, upstream = null) {
  const f = await formatOku(ctx);
  const kaynak = String(guncelSenaryo || "").trim();
  if (!kaynak) throw new Error("gemini: düzeltilecek güncel senaryo verilmedi");
  const istek = content.scriptGirdiBloku(upstream) +
`Aşağıdaki senaryoyu editör raporuna göre düzelt. Düzeltmeler dışında metni değiştirme, kelime sayısını koru (minimum ${f.kelimeMin} kelime). Seslendirme karakterleri (tire, yıldız, köşeli parantez vb.) kullanma.

Editör raporu:
${geminiNotu || "(rapor yok)"}

###GUNCEL_METIN###
${kaynak}
###BITIS###

Düzeltilmiş metni AYNEN şu iki işaretin arasına yaz, dışına hiçbir şey yazma.
###METIN###
(düzeltilmiş tam metin)
###BITIS###`;
  const metin = await gonder(istek);
  const m = metin.match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  const temiz = String(m ? m[1] : metin).trim();
  if (!temiz) throw new Error("gemini: düzeltilmiş senaryo boş döndü");
  return { metin: temiz, oturum: null };
}

export async function baslikUret(geminiNotu, _oturum, guncelSenaryo, ctx = null) {
  const senaryo = String(guncelSenaryo || "").trim();
  if (!senaryo) throw new Error("gemini: başlık üretimi için senaryo verilmedi");
  const istek =
`Aşağıdaki güncel video metni için başlık ve kapak yazısı önerileri üreteceksin. Kanal/proje bağlamı ayrıca varsa onu da kullan; yoksa varsayım uydurma.

###GUNCEL_METIN###
${senaryo.slice(0, 24000)}
###BITIS###

` + promptlar.doldur(await promptlar.al("baslik", ctx), {
    geminiNotu: geminiNotu ? `

Editör notu (dikkate al): ${geminiNotu}` : ""
  });
  const metin = await gonder(istek);
  return { oneriler: parsers.baslikOnerileriAyristir(metin), oturum: null, ham: metin };
}

export async function gorselPromptYaz(senaryo, geminiNotu, adet, ctx = null) {
  const f = await formatOku(ctx);
  const kare = Number(adet) > 0 ? Number(adet) : f.gorselAdet;
  // Claude'da bu prompt sohbetteki metne yaslanıyor; Gemini'de metni başa koymak şart.
  const istek =
`Aşağıdaki video metni için görsel promptları yazacaksın.

###METIN###
${String(senaryo || "").slice(0, 24000)}
###BITIS###

` + promptlar.doldur(await promptlar.al("gorsel", ctx), {
    adet: kare,
    geminiNotu: geminiNotu ? `\n\nEditör notu (dikkate al): ${geminiNotu}` : ""
  });
  let metin = await gonder(istek);
  // DEVAM: Gemini'de sohbet zinciri yok, bu yüzden devam isteği metni ve kuralları yeniden
  // taşır; yazılmış son satırlar da bağlam olarak eklenir ki çapa sırası geriye dönmesin.
  for (let tur = 0; tur < parsers.GORSEL_DEVAM_TUR; tur++) {
    const d = parsers.gorselDevamDurumu(metin);
    if (!d.tamSatir || d.tamSatir >= kare) break;
    const sonSatirlar = metin.split("\n").filter((s) => /^\d+[.)]/.test(s.trim())).slice(0, d.tamSatir).slice(-3).join("\n");
    const devam = await gonder(istek + `\n\nYou already wrote prompts 1 to ${d.tamSatir}. The last ones were:\n${sonSatirlar}\n\n` +
      parsers.gorselDevamMesaji(d.tamSatir, kare, d.sonCapa));
    const birlesik = parsers.gorselMetinBirlestir(metin, devam);
    if (parsers.gorselDevamDurumu(birlesik).tamSatir <= d.tamSatir) break; // ilerleme yok
    metin = birlesik;
  }
  const liste = parsers.gorselPromptlariAyristir(metin, kare);
  if (!liste.length) throw new Error("gemini: görsel promptu listesi boş döndü");
  return { promptlar: liste, capalar: parsers.gorselCapalariAyristir(metin), oturum: null };
}

export async function gorselCapalariYenile(senaryo, mevcutPromptlar, ctx = null) {
  const promptListesi = (mevcutPromptlar || []).map((p, i) => `${i + 1}. ${String(p || "").trim()}`).join("\n");
  const adet = (mevcutPromptlar || []).length;
  const istek =
`Aşağıdaki video metni ve mevcut görsel promptları için SADECE zamanlama çapalarını yeniden yaz.

Amaç: Her görselin senaryoda nereye ait olduğunu bulmak. Görsel promptlarını değiştirme.

Kurallar:
- Tam ${adet} satır döndür.
- Her satır biçimi: "N. senaryodan birebir kısa alıntı"
- Alıntı video metninde aynen geçsin, 5-12 kelime arası olsun, benzersiz olsun.
- Alıntılar senaryo sırasına göre ilerlesin; geriye dönme.
- Açıklama, prompt, markdown, JSON yazma.

###VIDEO_METNI###
${String(senaryo || "").slice(0, 30000)}
###BITIS###

###MEVCUT_GORSEL_PROMPTLARI###
${promptListesi}
###BITIS###`;
  const metin = await gonder(istek);
  return { capalar: parsers.gorselCapaListesiAyristir(metin, adet), oturum: null, ham: metin };
}

// Sahne planı sağlayıcıdan bağımsız: her şeyi açıkça gönderiyor, sohbet bağlamı
// gerektirmiyor. Claude sürümüyle aynı sözleşme — { plan, onarildi, hata }.
export async function scenePlanOlustur(srtMetni, aktifPromptlar, aktifCapalar, secenekler = {}) {
  return scenePlanUret(srtMetni, aktifPromptlar, async (istek) => ({ metin: await gonder(istek), oturum: null }), aktifCapalar, secenekler);
}

// Canary: mesaj GÖNDERMEZ. gonder()'in GERÇEKTEN dayandığı şeyi doğrular — sayfadaki
// WIZ oturum token'ları.
//
// Eskiden burada kesfet() çağrılıyordu (gem/model listesi). Yanlış sinyaldi: gem ya da
// model bulunamaması Gemini'nin çalışmadığı anlamına gelmiyor. Kanal varsayılan sohbeti
// kullanıyorsa gem zaten yok ve canary durduk yere kırmızı yanıyordu — oysa aynı anda
// tanı "WIZ anahtar: 130" diyerek oturumun canlı olduğunu söylüyordu.
//
// gonder() üç token'a bakıyor: SNlM0e (CSRF), cfb2h (backend sürümü), FdrFJe (oturum).
// Biri yoksa istek zaten patlar; canary'nin kontrol etmesi gereken tam olarak bunlar.
// Not defteri hedefi ayrı: o yol DOM üzerinden gidiyor, token gerektirmiyor.
export async function saglik() {
  try {
    const cfg = await secim();
    const notDefteri = !!(cfg.gemUrl && cfg.gemUrl.includes("/notebook/"));
    const tabId = await geminiTabHazirla(cfg.gemUrl);
    const [enj] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaGeminiSaglik });
    const r = enj?.result;
    if (!r) return { ok: false, tani: "enjeksiyon sonucu boş" };
    const hedef = notDefteri ? "not defteri (DOM yolu)" : cfg.gemUrl ? "gem" : "varsayılan sohbet";
    if (notDefteri) {
      // DOM yolunda token aranmaz; sayfanın yüklenmiş olması yeterli sinyal.
      return { ok: true, tani: `hedef: ${hedef}` };
    }
    if (!r.ok) return { ok: false, tani: `${r.tani} · hedef: ${hedef}` };
    return { ok: true, tani: `oturum token'ları yerinde · hedef: ${hedef}` };
  } catch (e) {
    return { ok: false, tani: String((e && e.message) || e) };
  }
}

export function sayfadaGeminiSaglik() {
  const wgd = window.WIZ_global_data || {};
  const eksik = [];
  if (!wgd.SNlM0e) eksik.push("SNlM0e (CSRF)");
  if (!wgd.cfb2h) eksik.push("cfb2h (sürüm)");
  if (!wgd.FdrFJe) eksik.push("FdrFJe (oturum)");
  if (eksik.length) {
    const anahtar = Object.keys(wgd).length;
    return { ok: false, tani: `oturum token'ı eksik: ${eksik.join(", ")} (WIZ anahtar: ${anahtar})` +
      (anahtar === 0 ? " — giriş düşmüş olabilir" : " — sayfa yapısı değişmiş olabilir") };
  }
  return { ok: true, tani: null };
}

// Keşif: kullanıcının Gem'lerini ve modellerini sayfadan okumayı dener.
// Best-effort — bulamazsa 'tani' ile ne gördüğünü raporlar (bir sonraki adım için ipucu).
// NOT: sağlık kontrolü artık buna DAYANMIYOR (bkz. saglik) — gem yokluğu arıza değil.
export async function kesfet() {
  const cfg = await secim();
  const tabId = await geminiTabHazirla(cfg.gemUrl);
  const [enjekte] = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: sayfadaKesfet
  });
  return enjekte?.result || { gemler: [], modeller: [], tani: "sonuç yok" };
}

function sayfadaKesfet() {
  const gemler = [];
  const modeller = [];
  let tani = "";
  try {
    // Sayfadaki linklerden Gem URL'lerini topla (sidebar açıksa görünür).
    document.querySelectorAll('a[href*="/gem/"]').forEach((a) => {
      const url = a.href.split("?")[0];
      const ad = (a.textContent || "").trim() || url.split("/gem/")[1];
      if (url && !gemler.some((g) => g.url === url)) gemler.push({ ad, url });
    });
    // Model adlarını menü öğelerinden dene.
    document.querySelectorAll('[data-test-id*="model"], [aria-label*="model" i]').forEach((el) => {
      const ad = (el.textContent || el.getAttribute("aria-label") || "").trim();
      if (ad && ad.length < 60 && !modeller.includes(ad)) modeller.push(ad);
    });
    const wgd = window.WIZ_global_data || {};
    tani = `Gem link: ${gemler.length}, model ipucu: ${modeller.length}, WIZ anahtar: ${Object.keys(wgd).length}`;
  } catch (e) {
    tani = "hata: " + (e && e.message || e);
  }
  return { gemler, modeller, tani };
}

// URL'den Gem kimliği: iki sekmenin aynı Gem bağlamında olup olmadığını karşılaştırmak için.
const gemKimlik = (u) => (String(u || "").match(/\/gem\/([^/?#]+)/) || [])[1] || "";

// gemini.google.com sekmesi bul; yoksa arka planda aç ve yüklenmesini bekle.
// gemUrl verilirse (belirli bir proje/Gem sayfası) sekmenin GERÇEKTEN orada olması sağlanır.
async function geminiTabHazirla(gemUrl) {
  const mevcut = await chrome.tabs.query({ url: "https://gemini.google.com/*" });
  const hedefGem = gemKimlik(gemUrl);

  if (hedefGem) {
    // Eskiden ilk gemini sekmesi körlemesine kullanılıyordu. Kullanıcının açık bıraktığı sıradan
    // bir gemini.google.com/app sekmesi varsa istek Gem bağlamı OLMADAN koşuyordu: "projedeki
    // başlıkları analiz et" gibi promptlar boşlukta çalışıyor, üstelik sessizce.
    const uygun = mevcut.find((t) => gemKimlik(t.url) === hedefGem);
    if (uygun) return uygun.id;
    const tasinacak = mevcut.find((t) => !(t.url || "").includes("/notebook/"));
    if (tasinacak) {
      await chrome.tabs.update(tasinacak.id, { url: gemUrl });
      await tamYuklenmeyiBekle(tasinacak.id, 1200);
      return tasinacak.id;
    }
  } else if (mevcut.length) {
    return mevcut[0].id;
  }

  const yeni = await chrome.tabs.create({
    url: gemUrl || "https://gemini.google.com/app",
    active: false
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(dinle);
      reject(new Error("gemini sekmesi zamanında yüklenmedi (giriş yapılmamış olabilir)"));
    }, HAZIRLIK_TIMEOUT);
    function dinle(id, info) {
      if (id === yeni.id && info.status === "complete") {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(dinle);
        setTimeout(resolve, 800); // WIZ_global_data'nın yerleşmesi için küçük pay
      }
    }
    chrome.tabs.onUpdated.addListener(dinle);
  });
  return yeni.id;
}

// ===== NOT DEFTERİ MODU (DOM) =====

function notebookId(url) {
  return (url.match(/notebook\/([^/?#]+)/) || [])[1] || "";
}

// Not defteri sekmesini hazırla: ÖNCE o not defteri zaten açık mı bak; değilse
// bir gemini sekmesini oraya götür (ya da yeni aç). Normal sohbet sekmesini kullanmaz.
async function notebookTabHazirla(url) {
  const id = notebookId(url);
  // 1) Bu not defteri hâlihazırda açık mı?
  const nbTablar = await chrome.tabs.query({ url: "https://gemini.google.com/notebook/*" });
  let tab = nbTablar.find((t) => (t.url || "").includes(id));
  if (tab) {
    await new Promise((r) => setTimeout(r, 500));
    return tab.id;
  }
  // 2) Değilse: bir gemini sekmesini bu not defterine götür, yoksa yeni sekme aç.
  const geminiTablar = await chrome.tabs.query({ url: "https://gemini.google.com/*" });
  tab = geminiTablar[0];
  if (!tab) tab = await chrome.tabs.create({ url, active: false });
  else await chrome.tabs.update(tab.id, { url });
  await tamYuklenmeyiBekle(tab.id, 2500);
  return tab.id;
}

function tamYuklenmeyiBekle(tabId, ekMs = 1800) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(dinle);
      reject(new Error("not defteri sekmesi zamanında yüklenmedi"));
    }, 15000);
    function dinle(id, info) {
      if (id === tabId && info.status === "complete") {
        clearTimeout(t);
        chrome.tabs.onUpdated.removeListener(dinle);
        setTimeout(resolve, ekMs); // SPA'nın kutuları yerleştirmesi için pay
      }
    }
    chrome.tabs.onUpdated.addListener(dinle);
  });
}

async function notebookGonderDom(mesaj, url) {
  const tabId = await notebookTabHazirla(url);
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [mesaj, notebookId(url)],
    func: sayfadaDomGonder // ISOLATED world — DOM erişimi yeterli
  });
  const r = res?.result;
  if (!r) throw new Error("gemini notebook: enjeksiyon sonucu boş");
  if (!r.ok) throw new Error(`gemini notebook: ${r.hata}`);
  return r.metin;
}

// Sayfa DOM'unda çalışır: kutuya yaz, gönder, yanıtı oku.
function sayfadaDomGonder(mesaj, notebookId) {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    // Güvenlik: gerçekten not defteri sayfasında mıyız? Değilsek normal sohbeti kirletme.
    if (notebookId && !location.href.includes(notebookId)) {
      return { ok: false, hata: "sekme not defterinde değil (url: " + location.href + ")" };
    }
    const inputBul = () =>
      // Gemini not defterinin mesaj kutusu (başlık gibi görünür ama sohbet başlatır)
      document.querySelector('#project-name-input') ||
      document.querySelector('input.project-name-input') ||
      document.querySelector('input[aria-label="Not defterinin adı"]') ||
      // Klasik composer'lar (yedek)
      document.querySelector('rich-textarea .ql-editor') ||
      document.querySelector('.ql-editor[contenteditable="true"]') ||
      document.querySelector('[contenteditable="true"][role="textbox"]') ||
      document.querySelector('textarea');
    const gonderBtnBul = () => {
      const secs = [
        'button.send-button',
        'button[aria-label*="Gönder" i]',
        'button[aria-label*="Send" i]',
        '[data-test-id="send-button"]'
      ];
      for (const s of secs) { const el = document.querySelector(s); if (el) return el; }
      const icons = document.querySelectorAll('button mat-icon, button .material-symbols-outlined');
      for (const ic of icons) { if ((ic.textContent || '').trim() === 'send') return ic.closest('button'); }
      return null;
    };
    const yanitlar = () =>
      document.querySelectorAll('message-content, .model-response-text, .response-content');

    try {
      const input = inputBul();
      if (!input) return { ok: false, hata: 'giriş kutusu bulunamadı (selector değişmiş olabilir)' };
      input.focus();
      const oncekiSayi = yanitlar().length;

      if (input.tagName === 'INPUT' || input.tagName === 'TEXTAREA') {
        // Angular Material'in değişimi görmesi için native value setter + input eventi
        const proto = input.tagName === 'INPUT' ? window.HTMLInputElement.prototype : window.HTMLTextAreaElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        try { setter.call(input, mesaj); } catch (e) { input.value = mesaj; }
        input.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        try { document.execCommand('selectAll', false, null); document.execCommand('insertText', false, mesaj); }
        catch (e) { input.textContent = mesaj; }
        input.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: mesaj }));
      }
      await bekle(500);

      // Gönder: önce buton, yoksa Enter. (Not defteri kutusu genelde Enter ile başlatır.)
      const btn = gonderBtnBul();
      if (btn && !btn.disabled) btn.click();
      else {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
      }

      // Yeni yanıt belirip kararlı hale gelene kadar bekle: metin KARARLI_ESIK x 800 ms boyunca
      // değişmezse bitti sayılır. Eşik 3'ten (2.4 sn) 5'e (4 sn) çıkarıldı — uzun raporlarda
      // Gemini'nin düşünme duraklamaları erken "bitti" sayılabiliyordu.
      const KARARLI_ESIK = 5;
      const bitis = Date.now() + 120000;
      let sonMetin = '', kararli = 0, yeniGorundu = false;
      while (Date.now() < bitis) {
        await bekle(800);
        const yl = yanitlar();
        if (yl.length > oncekiSayi) yeniGorundu = true;
        if (yeniGorundu && yl.length) {
          const metin = (yl[yl.length - 1]?.innerText || '').trim();
          if (metin && metin === sonMetin) { if (++kararli >= KARARLI_ESIK) return { ok: true, metin }; }
          else { kararli = 0; sonMetin = metin; }
        }
      }
      // Süre doldu. Eskiden eldeki kısmi metin ok:true ile dönüyordu: hâlâ yazılmakta olan bir
      // kalite raporunun yarısı "tam rapor" sanılıyor, [KRİTİK] satırları henüz yazılmadığı için
      // DÜZELT kararı DEVAM'a dönüyordu — sessiz ve yanlış. Yarım cevap artık kabul edilmiyor;
      // Gemini web oturumu üzerinden çalıştığı için tekrar denemek kredi değil yalnızca zaman.
      if (sonMetin) {
        return { ok: false, hata: `yanıt ${Math.round(120000 / 1000)} sn içinde tamamlanmadı (kısmi: ${sonMetin.length} karakter) — yarım rapor kabul edilmedi` };
      }
      return { ok: false, hata: 'yanıt zamanında gelmedi (gönder butonu/yanıt selector değişmiş olabilir)' };
    } catch (e) {
      return { ok: false, hata: String(e && e.message || e) };
    }
  })();
}

// --- Sayfa bağlamında çalışır (MAIN world). Dış değişkene erişemez, her şey içeride. ---
function sayfadaGonder(mesaj, lang, modelHeader) {
  return (async () => {
    try {
      const wgd = window.WIZ_global_data || {};
      const at = wgd.SNlM0e;   // CSRF token
      const bl = wgd.cfb2h;    // backend sürüm etiketi
      const fsid = wgd.FdrFJe; // f.sid oturum kimliği
      if (!at) return { ok: false, hata: "oturum: Gemini girişi yok (token bulunamadı)" };

      // Legacy-uyumlu minimal yük: [[mesaj], null, [conv, resp, choice]] (yeni sohbet = boş)
      const inner = [[mesaj], null, ["", "", ""]];
      const freq = JSON.stringify([null, JSON.stringify(inner)]);

      const params = new URLSearchParams({ bl, hl: lang, _reqid: String(Math.floor(Math.random() * 900000) + 100000), rt: "c" });
      if (fsid) params.set("f.sid", fsid);
      const url = "https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?" + params;

      const body = new URLSearchParams({ "f.req": freq, at });
      const headers = { "content-type": "application/x-www-form-urlencoded;charset=UTF-8", "x-same-domain": "1" };
      // Model seçimi: config'te yakalanmış model header'ı varsa ekle (yoksa sekmenin varsayılanı).
      if (modelHeader) headers["x-goog-ext-525001261-jspb"] = modelHeader;
      const res = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers,
        body: body.toString()
      });
      const ham = await res.text();
      if (res.status === 401 || res.status === 403) return { ok: false, hata: "oturum: Gemini yetki hatası (" + res.status + ")" };
      if (!res.ok) return { ok: false, hata: `HTTP ${res.status}`, ham };

      // Cevap )]}' ile başlar; ardından uzunluk-önekli JSON chunk'lar gelir.
      const metin = cevaptanMetin(ham);
      if (metin == null) return { ok: false, hata: "metin çıkarılamadı (format değişmiş olabilir)", ham };
      return { ok: true, metin };

      function cevaptanMetin(raw) {
        const temiz = raw.replace(/^\)\]\}'/, "");
        // Cevap streaming'dir: her "wrb.fr" parçası biraz daha uzun snapshot taşır.
        // Hepsini gez, EN UZUN (yani en tam) metni döndür.
        let enIyi = null;
        for (const parca of kabaChunklar(temiz)) {
          let dis;
          try { dis = JSON.parse(parca); } catch { continue; }
          if (!Array.isArray(dis)) continue;
          for (const satir of dis) {
            if (Array.isArray(satir) && satir[0] === "wrb.fr" && typeof satir[2] === "string") {
              let ic;
              try { ic = JSON.parse(satir[2]); } catch { continue; }
              const t = derinMetinBul(ic);
              if (t && (!enIyi || t.length > enIyi.length)) enIyi = t;
            }
          }
        }
        return enIyi;
      }
      function* kabaChunklar(s) {
        // Satırlar: sayı / json / sayı / json ... Sadece '[' ile başlayanları dene.
        for (const line of s.split("\n")) {
          const l = line.trim();
          if (l.startsWith("[")) yield l;
        }
      }
      function derinMetinBul(ic) {
        // Bilinen konum: ic[4][0][1][0]. Değişmişse geniş taramayla en uzun metni al.
        try { const t = ic[4][0][1][0]; if (typeof t === "string" && t.length) return t; } catch {}
        let enUzun = "";
        (function tara(x) {
          if (typeof x === "string") { if (x.length > enUzun.length) enUzun = x; }
          else if (Array.isArray(x)) x.forEach(tara);
        })(ic);
        return enUzun || null;
      }
    } catch (e) {
      return { ok: false, hata: String(e && e.message || e) };
    }
  })();
}
