// Claude Code köprüsü (uzantı tarafı).
//
// Claude Code bir MCP sunucusu (ffmpeg-helper/mcp/sunucu.js) başlatır; o sunucu uzantıya
// doğrudan ulaşamaz, komutu yerel yardımcının kuyruğuna bırakır. Uzantı kuyruğu buradan
// yoklar, komutu dashboard düğmelerinin kullandığı AYNI mesaj işleyicisinden geçirir ve
// sonucu geri yazar. Böylece Claude'un yapabildiği her şey operatörün yapabildiğiyle aynı
// kurallardan (durum kapıları, kredi korumaları, meşguliyet) geçer — ayrı bir yol yok.
//
// Uyanıklık: MV3 service worker boşta ~30 sn'de uyur. Claude son 15 dk içinde köprüyü
// kullandıysa (yardımcı `claudeAktif` der) yoklama 1,5 sn'de bir sürer ve her turdaki
// chrome.storage okuması worker'ı uyanık tutar. Claude yokken döngü durur; dakikalık alarm
// köprüyü yeniden yoklar — en kötü gecikme ~1 dk.

// Claude'un gönderebileceği mesajlar. Bilerek DIŞARIDA kalanlar: iş/geçmiş silme, ayar ve
// kanal profili yazma, konu geçmişini sıfırlama, test/probe mesajları — bunlar operatörün.
export const MCP_IZINLI_MESAJLAR = Object.freeze([
  "mcpGorselKaydet", "konuEkle", "tik", "konuSec", "konuYenile", "baslikSec", "onayVer", "geminiOnayla", "geminiDuzelt",
  "mcpDuzenle", "gorselDegistir", "gorselDegistirToplu", "gorselKullanimi", "gorselPromptEkle", "gorselCapaYenile",
  "yenidenDene", "adimaDon", "renderIptal", "artifactYenile", "artifactKurtar", "saglikKontrol", "kredi",
  "flowKurtarmaAdayi", "kapakUret", "mcpKapakKaydet", "shortsYaz", "mcpProfilYenile", "mcpAnaliz", "mcpKisiKarti",
]);

// İş şu an Claude'dan (ya da operatörden) ne bekliyor. null = akış kendi ilerliyor.
export function kararNoktasi(job) {
  if (!job) return null;
  switch (job.durum) {
    case "ONAY_BEKLIYOR_KONU": return "konu_sec";
    case "ONAY_BEKLIYOR_BASLIK": return "baslik_sec";
    case "GEMINI_ONAY_BEKLIYOR": return "kalite_karari";
    case "ONAY_BEKLIYOR_PROMPT": return "prompt_onayi";
    case "ONAY_BEKLIYOR_GORSEL": return "gorsel_onayi";
    case "ONAY_BEKLIYOR_VIDEO":
      // Kuyruk açmak için park edilmiş iş (proje kurulu, export bekleniyor): karar video onayı
      // DEĞİL; onayla çağrılırsa stil farkında proje yeniden kurulur, bekleyen export çöpe gider.
      if (job.render_asama === "export_bekliyor" && job.capcut_is_id) return "capcut_export";
      return "video_onayi";
    case "HATA": return "hata";
    case "TAMAM": return "tamam";
    case "IPTAL": return "iptal";
    case "FFMPEG_MONTAJ":
      // CapCut yolunda Export'a bir İNSAN basmalı; Claude bunu yapamaz.
      return job.render_motoru === "capcut" && job.render_asama === "export_bekliyor" ? "capcut_export" : null;
    default: return null;
  }
}

const kisalt = (s, n) => { const t = String(s ?? ""); return t.length > n ? t.slice(0, n) + "…" : t; };

export function isOzeti(job) {
  const promptlar = Array.isArray(job.gorsel_promptlar) ? job.gorsel_promptlar.length : 0;
  return {
    id: job.id,
    baslik: job.baslik || (job.secilen_konu && job.secilen_konu.baslik) || job.konu || null,
    durum: job.durum,
    karar: kararNoktasi(job),
    hata: job.hata || null,
    hata_durum: job.durum === "HATA" ? job.hata_durum || null : undefined,
    // Flow'un reddettiği kare ve sebebi: duzenle ile promptu yumuşatıp yeniden_dene.
    flow_red: job.flow_red ? { kare: job.flow_red.kare, sebep: job.flow_red.sebep } : undefined,
    ses_model: job.ses_model || undefined,
    test: job.test_modu ? true : undefined,
    gorsel: promptlar ? `${Math.min(Number(job.flow_index) || 0, promptlar)}/${promptlar}` : undefined,
    render: job.render_motoru ? `${job.render_motoru}${job.render_asama ? ":" + job.render_asama : ""}` : undefined,
    final_video: job.final_video || undefined,
    guncellendi: job.guncellendi || null,
  };
}

// Karar vermek için gereken içerik. Senaryo ve promptlar tam gelir: Claude onları okuyup
// düzeltebilsin diye. Numaralar 1'den başlar (duzenle'deki numaralarla aynı).
export function isDetayi(job) {
  const d = { ...isOzeti(job) };
  if (job.durum === "ONAY_BEKLIYOR_KONU" && Array.isArray(job.konu_onerileri)) {
    d.konu_onerileri = job.konu_onerileri.map((k, i) => (typeof k === "string" ? { sira: i + 1, baslik: k } : {
      sira: i + 1, baslik: k.baslik, aciklama: k.aciklama, kategori: k.kategori,
      mekanizma: k.heroMechanism, kazanim: k.viewerPayoff, yanlis_hedef: k.wrongTarget,
      yakin_referans: k.closestPrior, yenilik: k.novelty, kanit: k.kanitUygunlugu, gunluk_karar: k.gunlukKarar,
    }));
  }
  if (job.secilen_konu) d.secilen_konu = typeof job.secilen_konu === "string" ? job.secilen_konu : { baslik: job.secilen_konu.baslik, aciklama: job.secilen_konu.aciklama };
  if (job.durum === "ONAY_BEKLIYOR_BASLIK" && Array.isArray(job.baslik_onerileri)) {
    d.baslik_onerileri = job.baslik_onerileri.map((b, i) => (typeof b === "string" ? { sira: i + 1, baslik: b } : {
      sira: i + 1, baslik: b.baslikDe, baslik_en: b.baslikEn, kaynak: b.kaynak,
      kapaklar: (b.kapaklar || []).map((k) => k.de + (k.en ? ` (${k.en})` : "")),
      kontrol: b.kontrol ? { kalip: b.kontrol.kalip, uyarilar: (b.kontrol.uyarilar || []).map((u) => `${u.seviye}: ${u.mesaj}`) } : undefined,
    }));
  }
  if (Array.isArray(job.baslik_paketleri) && job.baslik_paketleri.length) {
    d.baslik_paketleri = job.baslik_paketleri.map((p) => ({ baslik: p.baslik, kapak1: p.kapakYazisi, kapak2: p.kapakYazisi2 }));
  }
  if (job.senaryo) { d.senaryo = job.senaryo; d.senaryo_kelime = String(job.senaryo).trim().split(/\s+/).length; }
  if (job.gemini_notu) { d.kalite_raporu = job.gemini_notu; d.kalite_karari = job.gemini_karar || null; }
  if (Array.isArray(job.gorsel_promptlar) && job.gorsel_promptlar.length) {
    d.gorsel_promptlar = job.gorsel_promptlar.map((p, i) => `${i + 1}. ${p}`);
    d.gorsel_carpan = Number(job.flow_prompt_carpan) || 1;
  }
  if (job.gorsel_kontrol) {
    const k = job.gorsel_kontrol;
    d.gorsel_kontrol = { sorunlu: k.sorunlu, toplam: k.toplam, engel: !!k.engel,
      ozet: Object.values(k.ozet || {}).map((x) => `${x.seviye}: ${x.mesaj} (${x.adet})`),
      kareler: (k.kareler || []).slice(0, 30) };
  }
  if (Array.isArray(job.gorsel_haric) && job.gorsel_haric.length) d.render_disi_kareler = job.gorsel_haric.map((i) => Number(i) + 1);
  if (job.aciklama) d.aciklama = job.aciklama;
  if (job.aciklama_uyarisi) d.aciklama_uyarisi = job.aciklama_uyarisi;
  if (Array.isArray(job.essesli_uyarisi) && job.essesli_uyarisi.length) d.essesli_uyarisi = job.essesli_uyarisi;
  if (Array.isArray(job.ifade_uyarisi) && job.ifade_uyarisi.length) d.ifade_uyarisi = job.ifade_uyarisi;
  if (job.kapak_uretim && job.kapak_uretim.durum) d.kapak = { durum: job.kapak_uretim.durum, uretim: job.kapak_uretim.uretimNo || null, hata: job.kapak_uretim.hata || undefined };
  if (job.altyazi_stili) d.altyazi_stili = job.altyazi_stili;
  if (job.video_health) d.video_health = job.video_health;
  if (job.flow_belirsiz) d.flow_belirsiz = true;
  if (job.gorsel_degistir_hatasi) d.son_kare_yenileme_hatasi = job.gorsel_degistir_hatasi;
  // Toplu yenileme: istenen/yenilenen/kalan (1 tabanlı). Sürerken "sirada" kalan kuyruğu gösterir.
  if (job.gorsel_degistir_sonuc) {
    const s = job.gorsel_degistir_sonuc;
    d.son_yeniden_uretim = { istek: s.istek, istenen: s.istenen, yenilenen: s.yenilenen || [], kalan: s.kalan, hata: s.hata, bitti: !!s.bitti };
    if (job.durum === "GORSEL_DEGISTIRME" && Array.isArray(job.gorsel_degistir_kuyruk)) d.son_yeniden_uretim.sirada = job.gorsel_degistir_kuyruk.map((i) => Number(i) + 1);
  }
  if (job.capcut_proje) d.capcut_proje = job.capcut_proje;
  return d;
}

export function logSatirlari(loglar, { jobId = null, adet = 40 } = {}) {
  const n = Math.max(1, Math.min(200, Number(adet) || 40));
  return (loglar || [])
    .filter((k) => !jobId || !k.jobId || k.jobId === jobId)
    .slice(-n)
    .map((k) => {
      const d = new Date(k.zaman || 0);
      const saat = isNaN(d) ? "" : d.toISOString().slice(11, 19);
      return `${saat} ${k.seviye || "bilgi"} [${k.asama || ""}] ${kisalt(k.mesaj, 400)}`;
    });
}

// Kareyi Claude'un okuyacağı boyuta indirir (JPEG). Tam boy Flow karesi 1-2 MB; 232 kare
// hem diski hem Claude'un bağlamını boğardı. Küçültme olmazsa (API yok/bozuk görsel) asıl
// blob döner — kare yine de yazılır.
export async function kareyiKucult(blob, genislik = 1024) {
  try {
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return blob;
    const bmp = await createImageBitmap(blob);
    const oran = Math.min(1, genislik / bmp.width);
    const w = Math.max(1, Math.round(bmp.width * oran)), h = Math.max(1, Math.round(bmp.height * oran));
    const tuval = new OffscreenCanvas(w, h);
    tuval.getContext("2d").drawImage(bmp, 0, 0, w, h);
    bmp.close && bmp.close();
    return await tuval.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  } catch (e) {
    return blob;
  }
}

export function kareDosyaAdi(idx, blob) {
  const uzanti = /png/.test(blob.type || "") ? "png" : /webp/.test(blob.type || "") ? "webp" : "jpg";
  return `kare-${String(idx + 1).padStart(3, "0")}.${uzanti}`;
}

// Tek komut. `isle` mesaj işleyicisidir (background mesajIsle'nin Promise sarmalı).
// bul: tek iş (MCP bekle 10 sn'de bir mcpIs soruyor; bitmiş işleri de okuyan tumJoblar her
// seferinde ~15 MB taşıyordu). Verilmezse tumJoblar'dan aranır.
// takilma: iş akışta takılmışsa { sebep, dk } (bkz. background takilmaDurumu); isler/is_detay "takildi".
export async function komutCalistir(mesaj, { isle, tumJoblar, bul = null, loglar, duraklatildi = async () => false, ekBilgi = async () => ({}), takilma = null }) {
  const tip = mesaj && mesaj.tip;
  if (tip === "mcpIsler") {
    const isler = [];
    for (const j of await tumJoblar()) {
      const o = isOzeti(j);
      const t = takilma ? await takilma(j) : null;
      if (t) o.takildi = t;
      isler.push(o);
    }
    return { ok: true, isler, duraklatildi: await duraklatildi() };
  }
  if (tip === "mcpIs") {
    const j = bul ? await bul(mesaj.id) : (await tumJoblar()).find((x) => x.id === mesaj.id);
    // Fren çekiliyken (Chrome yeniden açıldı) akış ilerlemez: bekleyen taraf bunu bilmeli.
    // ekBilgi: iş klasörü ve kanal (draft zamanlama aracı diskteki dosyaları bunlarla bulur).
    if (!j) return { ok: false, hata: "iş bulunamadı: " + mesaj.id };
    const t = takilma ? await takilma(j) : null;
    return { ok: true, is: { ...isDetayi(j), ...(await ekBilgi(j)), ...(t ? { takildi: t } : {}) }, duraklatildi: await duraklatildi() };
  }
  if (tip === "mcpLoglar") {
    return { ok: true, satirlar: logSatirlari(await loglar(), { jobId: mesaj.id, adet: mesaj.adet }) };
  }
  if (!MCP_IZINLI_MESAJLAR.includes(tip)) {
    return { ok: false, hata: `Claude köprüsünden izinli olmayan komut: ${tip}` };
  }
  // Kaynak işareti: akış kaydı "Claude onayladı" desin, "operatör" ile karışmasın.
  return isle({ ...mesaj, kaynak: "claude" });
}

// Yoklama döngüsü. Bağımlılıklar dışarıdan: test edilebilsin, background'a gömülmesin.
//   al(bekleMs)     → { komutlar: [{id, mesaj}], claudeAktif, uzunYoklama }
//   bildir(id, c)   → sonucu yardımcıya yazar
//   calistir(mesaj) → komutCalistir sarmalı
//
// Uzun yoklama (yardımcı uzunYoklama: true derse): istek komut gelene kadar açık kalır, komut
// gelince hemen döner; döngü beklemeden yeniden bağlanır. Ölçüldü (2026-10-22): eski 1,5 sn'lik
// yoklamada komut başı 1,2-3 sn; Claude 15 dk sessiz kaldıysa döngü duruyor, ilk komut dakikalık
// alarmı bekliyordu (46 sn). Eski yardımcı uzunYoklama demez: o zaman eski aralıkla yoklanır.
// Komutlar birbirini BEKLEMEZ: kareleri diske yazmak gibi dakikalar süren bir komut sürerken
// iş durumu okumaları da cevaplanır (mesajIsle zaten panelden eşzamanlı mesaj alıyor).
export function kopruKur({ al, bildir, calistir, outbox = null, aralikMs = 1500, uzunYoklamaMs = 20000, zamanla = setTimeout, bekle = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let calisiyor = false;
  let zamanlayici = null;
  let uzunYoklama = false;
  const running = new Set();
  const flush = () => { if(outbox) outbox.flush(bildir).catch(e=>console.warn("[mcp] Outbox flush failed:", e.message)); };
  async function komutuIsle(k, hedef) {
    const key = String(hedef?.port || "") + ":" + k.id;
    if(running.has(key)) return;
    running.add(key);
    try {
    if(outbox) {
      try { if((await outbox.list()).some(r=>r.id===k.id && r.port===Number(hedef?.port))) { flush(); return; } }
      catch(e) { console.warn("[mcp] Outbox read failed:",e.message); }
    }
    let cevap;
    try { cevap = await calistir(k.mesaj); }
    catch (e) { cevap = { ok: false, hata: String((e && e.message) || e) }; }
    if(outbox) {
      try { await outbox.put(k.id, cevap, hedef); flush(); return; }
      catch(e) { console.warn("[mcp] Result could not be persisted; bounded direct delivery:", e.message); }
    }
    // Retry only the result, never the command. Keep the original helper target.
    for (let deneme = 0; deneme < 3; deneme++) {
      try {
        const onay = await bildir(k.id, cevap, hedef);
        if (onay && onay.kabul === false && !onay.tekrar) {
          console.warn("[mcp] Result rejected or unknown command:", k.id);
        }
        return;
      } catch (e) {
        if (deneme === 2) {
          console.warn("[mcp] Result delivery failed after 3 attempts:", k.id);
          return;
        }
        await bekle(deneme === 0 ? 1000 : 3000);
      }
    }
    } catch(e) { console.warn("[mcp] Command processing stopped:", k.id, e.message); }
    finally { running.delete(key); }
  }
  async function yokla() {
    if (calisiyor) return;
    flush();
    calisiyor = true;
    let devam = false;
    try {
      const r = await al(uzunYoklama ? uzunYoklamaMs : 0);
      for (const k of (r && r.komutlar) || []) komutuIsle(k, r.hedef);
      uzunYoklama = !!(r && r.uzunYoklama);
      devam = !!(r && (r.claudeAktif || r.uzunYoklama));
    } catch (e) {
      devam = false; // yardımcı kapalı ya da köprü yok: alarm yeniden dener
      uzunYoklama = false;
    } finally {
      calisiyor = false;
    }
    if (devam && !zamanlayici) zamanlayici = zamanla(() => { zamanlayici = null; yokla(); }, uzunYoklama ? 0 : aralikMs);
  }
  return { yokla };
}
