// WorkflowDefinition: bir kanalın hangi adımları hangi sırayla çalıştırdığı.
//
// TANIM VERİ, YÜRÜTME DEĞİL. Bu dosyada motor yok: henüz akışı eski durum makinesi
// sürüyor ve tanım onun yanında doğrulanabilir bir sözleşme olarak duruyor. Motor
// (WorkflowEngine) geldiğinde adım sırasını buradan okuyacak.
//
// KURAL: tanım ESKİ DURUM ADI İÇEREMEZ. `["topic", "script", ...]` yazılır,
// `["KONU_BULMA", "SENARYO_YAZILIYOR", ...]` yazılmaz. Aksi hâlde yeni mimarinin
// içine eski durum makinesini yeniden gömmüş oluruz; migration borcu tek dosyada
// (steps/legacy-state.js) kalmalı.
//
// KURAL: tanım KANALA ÖZGÜ İÇERİK taşımaz. Burada yalnızca hangi yeteneğin açık
// olduğu ve sırası var; o yeteneğin nasıl davranacağı (persona, kanıt politikası,
// thumbnail kuralları) kanal paketinin işi.
import * as registry from "../steps/registry.js";

// Bugünkü üretim hattının adım sırası. Kanal paketleri kendi workflow.json'ını
// getirene kadar varsayılan bu; sözleşme testi sıranın gerçek akışla aynı olduğunu
// doğrular (yani bu liste "temenni" değil, kodun bugünkü davranışı).
export const VARSAYILAN_URETIM = Object.freeze({
  id: "default-production",
  adimlar: Object.freeze([
    "topic",
    "script",
    "quality",
    "package",
    "visual",
    "media",
    "audio",
    "description",
    "render",
  ]),
});


export const KANONIK_ADIM_SIRASI = Object.freeze([
  "topic",
  "research",
  "narrative",
  "script",
  "quality",
  "package",
  "visual",
  "media",
  "audio",
  "description",
  "render",
]);

// Tanımı doğrula. Bulunan TÜM sorunları döndürür (ilkinde durmaz): bir kanal
// workflow'u yüklenirken operatöre eksiklerin hepsi birden gösterilebilsin.
export function dogrula(tanim) {
  const hatalar = [];
  if (!tanim || typeof tanim !== "object") return ["workflow tanımı yok"];
  if (!tanim.id || typeof tanim.id !== "string") hatalar.push("workflow id'si yok");
  const adimlar = Array.isArray(tanim.adimlar) ? tanim.adimlar : null;
  if (!adimlar || !adimlar.length) {
    hatalar.push("workflow adım listesi boş");
    return hatalar;
  }
  const gorulen = new Set();
  let sonSira = -1;
  for (const id of adimlar) {
    if (typeof id !== "string" || !id) { hatalar.push(`geçersiz adım kimliği: ${String(id)}`); continue; }
    // Eski durum adları BÜYÜK_HARF_ALT_ÇİZGİ; adım kimlikleri küçük harf. Yanlışlıkla
    // durum adı yazılırsa tanım reddedilir — migration borcu buraya sızmasın.
    if (/^[A-Z0-9_]+$/.test(id)) {
      hatalar.push(`workflow eski durum adı içeremez: ${id} (adım kimliği bekleniyor)`);
      continue;
    }
    if (!registry.adimBul(id)) { hatalar.push(`adım kaydında yok: ${id}`); continue; }
    if (gorulen.has(id)) { hatalar.push(`adım iki kez geçiyor: ${id}`); continue; }
    gorulen.add(id);
    const sira = KANONIK_ADIM_SIRASI.indexOf(id);
    if (sira < sonSira) hatalar.push(`workflow adım sırası ters: ${id}`);
    else sonSira = sira;
  }
  return hatalar;
}

export function gecerliMi(tanim) {
  return dogrula(tanim).length === 0;
}

// Tanımdaki adım tanımlayıcıları (descriptor). Motor geldiğinde ihtiyacı olan
// metadata — ücretli işlem ihtimali, sağlayıcı yeteneği — buradan okunacak.
export function adimlar(tanim) {
  const hatalar = dogrula(tanim);
  if (hatalar.length) throw new Error("geçersiz workflow: " + hatalar.join(" · "));
  return tanim.adimlar.map((id) => registry.adimBul(id));
}
