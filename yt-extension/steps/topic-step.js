// Konu bulma adımı.
//
// Bu modül mevcut statik state machine'i değiştirmez; yalnızca KONU_BULMA ve
// "farklı fikirler" işinin üretim mantığını background.js dışına taşır. Core/channel
// ayrımında ilk güvenli adım budur: background orkestrasyonu sürdürür, konu adımı kendi
// provider seçimini, yasak listesini ve job mutasyonunu kapsüller.

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";
import * as saglayici from "../lib/saglayici.js";
import * as jobContext from "../lib/job-context.js";
import * as claude from "../adapters/claude.js";
import * as gemini from "../adapters/gemini.js";
import * as youtube from "../adapters/youtube.js";

function adapterAl(saglayiciAdi) {
  if (saglayiciAdi === "claude") return claude;
  if (saglayiciAdi === "gemini") return gemini;
  throw new Error("bilinmeyen sağlayıcı: " + saglayiciAdi);
}

function oturumAl(job, saglayiciAdi) {
  if (saglayiciAdi === "claude") return job.claudeOturum;
  return null;
}

function oturumYaz(job, saglayiciAdi, oturum) {
  if (saglayiciAdi === "claude") job.claudeOturum = oturum;
}

async function yasakListesiTopla(job, ctx) {
  let mevcut = [];
  try { mevcut = await youtube.kanalBasliklari(false, ctx); }
  catch (e) { await log.yaz("youtube", job.id, String(e)); }

  const mevcutBasliklar = mevcut.map((v) => v.title);
  const uretilenler = (await state.tumJoblar())
    .filter((j) => j.id !== job.id && state.ayniKanal(j, job) && (j.baslik || j.konu))
    .map((j) => j.baslik || j.konu);
  const oncekiOneriler = await state.onerilmisKonular(state.jobKanalId(job));

  // Önceki öneriler ÖNCE — adapterlerde liste sınırı olduğundan en kritik liste
  // (daha önce gösterilen fikirler) başta olsun, kanal videoları sonda.
  const yasakli = [...oncekiOneriler, ...uretilenler, ...mevcutBasliklar].filter(Boolean);
  return { mevcut, uretilenler, oncekiOneriler, yasakli };
}

// KONU_BULMA. Job nesnesini yerinde değiştirir; state.kaydet() çağıran orkestratörde kalır.
export async function calistir(job) {
  const ctx = await jobContext.olustur(job);
  const konuSaglayici = await saglayici.saglayiciAl("konu");
  const konuAdapter = adapterAl(konuSaglayici);

  // TEST İŞİ: tek fikir, yasak listesi yok. Yayın yolundaki hazırlık (kanal başlıklarını
  // çekmek, tüm işleri taramak, 400 başlıklık tekrar yasağı) deneme turunda hem gereksiz
  // hem de isteğin girdisini şişiriyor. Fikir ONAY_BEKLIYOR_KONU'da kendiliğinden seçilir.
  if (job.test_modu) {
    const rt = await konuAdapter.konuOnerisiTest(oturumAl(job, konuSaglayici), ctx);
    if (!rt.oneriler || !rt.oneriler.length) throw new Error(`${konuSaglayici}: test fikri boş döndü`);
    job.konu_onerileri = rt.oneriler.slice(0, 1);
    oturumYaz(job, konuSaglayici, rt.oturum);
    await log.basari("KONU_BULMA", "TEST — tek fikir: " + String(job.konu_onerileri[0].baslik).slice(0, 80), { jobId: job.id });
    job.onayIstendi = false;
    job.durum = "ONAY_BEKLIYOR_KONU";
    return;
  }

  // Merkezi konu promptu seçili sağlayıcıda 15 video fikri önerir (3 kategori).
  // Zaten yapılmış videoları tekrar önermesin diye kanal başlıklarını + önceki işleri yasakla.
  const { mevcut, uretilenler, oncekiOneriler, yasakli } = await yasakListesiTopla(job, ctx);
  await log.bilgi("KONU_BULMA", `${saglayici.saglayiciEtiketi(konuSaglayici)}'den 15 fikir isteniyor (${mevcut.length} kanal videosu + ${uretilenler.length} üretilmiş iş + ${oncekiOneriler.length} önceki öneri hariç; toplam yasak ${yasakli.length})`, { jobId: job.id });

  const r = await konuAdapter.konuOnerileri(yasakli, oturumAl(job, konuSaglayici), ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error(`${konuSaglayici}: fikir önerisi boş döndü (kanal/proje bağlamı ve sağlayıcı ayarı doğru mu?)`);
  await state.onerileriEkle(r.oneriler.map((o) => o.baslik), state.jobKanalId(job));
  job.konu_onerileri = r.oneriler;
  job.gosterilen_konular = yasakli;
  oturumYaz(job, konuSaglayici, r.oturum);
  await log.basari("KONU_BULMA", `${r.oneriler.length} fikir önerildi → seçim bekleniyor`, { jobId: job.id });
  job.onayIstendi = false;
  job.durum = "ONAY_BEKLIYOR_KONU";
}

// "↻ Farklı fikirler": önce gösterilenleri ve kalıcı öneri listesini dışlayarak yeni liste üretir.
// Burada state.kaydet() bilerek modül içinde: bu adım doğrudan mesaj handler'ından çağrılır.
export async function yenile(jobId) {
  const j = await state.bul(jobId);
  if (!j || !j.konu_onerileri) throw new Error("iş bulunamadı");

  const ctx = await jobContext.olustur(j);
  const kanalOnerileri = await state.onerilmisKonular(state.jobKanalId(j));
  const gosterilen = [...new Set((j.gosterilen_konular || []).concat(j.konu_onerileri.map((o) => o.baslik)).concat(kanalOnerileri))];
  const konuSaglayici = await saglayici.saglayiciAl("konu");
  const konuAdapter = adapterAl(konuSaglayici);
  const r = await konuAdapter.konuYenile(gosterilen, oturumAl(j, konuSaglayici), ctx);
  if (!r.oneriler || !r.oneriler.length) throw new Error("yeni fikir boş döndü");

  await state.onerileriEkle(r.oneriler.map((o) => o.baslik), state.jobKanalId(j));
  j.gosterilen_konular = gosterilen;
  j.konu_onerileri = r.oneriler;
  j.secilen_konu = null;
  oturumYaz(j, konuSaglayici, r.oturum);
  await state.kaydet(j);
  await log.basari("ONAY_BEKLIYOR_KONU", `${r.oneriler.length} farklı fikir üretildi`, { jobId: j.id });
  return r.oneriler;
}
