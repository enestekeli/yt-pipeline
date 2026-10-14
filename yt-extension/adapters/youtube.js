// Kanal videolarının başlıklarını okur. Amaç: Claude yeni konu önerirken kanalda ZATEN
// YAYINLANMIŞ videoları bilsin ve TEKRAR üretmesin.
//
// Dikkat: bu liste KANALIN kendi arşividir; claude.ai projesindeki referans videolarla
// aynı şey değildir. Yeni bir kanalda bu liste boştur ve boş olması normaldir.
//
// Geçmiş: Önce arka plan sekmesinde (active:false) DOM kazıyorduk → document.hidden
// olunca YouTube video ızgarasını hiç render etmiyordu (0 sonuç). Sonra bunu arka
// plan (service worker) fetch'iyle ytInitialData okumaya çevirdik → ilk sayfa (~30
// video) geldi ama youtubei/v1/browse devam (continuation) isteği service worker'dan
// atılınca sonuç vermiyordu — GenAIPro adaptöründeki (ses.js) AYNI sorun: YouTube'un
// iç API'leri arka plan bağlamından atılan isteklere sessizce boş/hatalı dönüyor.
// Çözüm de aynı: isteği gerçek bir youtube.com sekmesinin SAYFA bağlamından (MAIN
// world) atıyoruz.

import * as state from "../lib/state.js";
import * as log from "../lib/log.js";

const ONBELLEK_SURE = 12 * 60 * 60 * 1000; // 12 saat
const HAZIRLIK_TIMEOUT = 20000;
const MAX_DEVAM_ADIMI = 20; // her adım ~30 video getirir; 100+ videolu kanalları tek seferde kapsasın

// Kanaldaki video başlıkları. Önbellek tazeyse VE aynı kanala aitse ağa çıkmaz.
// Not: alan adı "V3" ile bitiyor — önceki (DOM tabanlı / service-worker-fetch tabanlı,
// ikisi de eksik sonuç veren) önbellekler otomatik geçersiz sayılsın diye versiyonlandı.
// Dönüş tipi: {id: string|null, title: string}[]
// id: analytics eşleşmesi için; eski önbellekten yüklenen kayıtlarda null olabilir.
export async function kanalBasliklari(zorla = false, ctx = null) {
  if (zorla && typeof zorla === "object") { ctx = zorla; zorla = false; }
  const a = ctx && ctx.ayarlar ? ctx.ayarlar : await state.ayarlar();
  // Kanal URL'si AYARDAN gelir; kodda gömülü varsayılan yok. Başka bir kanala geçildiğinde
  // ayar boşsa sessizce ESKİ kanalın videolarını taramak, yeni kanalın konu önerilerini
  // yanlış geçmişe göre üretmek demekti.
  const kanal = (a.youtube && a.youtube.kanalUrl) || "";
  if (!kanal) throw new Error("kanal URL'si ayarlanmamış — Ayarlar ekranından kanal adresini gir");
  const onbellek = (a.youtube && a.youtube.videolarV3) || null;
  const zaman = (a.youtube && a.youtube.basliklarZamanV3) || 0;
  const onbellekKanal = (a.youtube && a.youtube.basliklarKanalV3) || null;
  if (!zorla && onbellek && onbellek.length && onbellekKanal === kanal && Date.now() - zaman < ONBELLEK_SURE) return onbellek;

  // Eski önbellek formatı (string[]) varsa {id:null, title} listesine çevir — soğuk başlangıçta
  // yeni tarama yapılana kadar background.js'in başlık listesine erişimi kesilmesin.
  const eskiOnbellek = (a.youtube && a.youtube.basliklarV3) || null;
  const eskiYedek = (onbellekKanal === kanal && eskiOnbellek && !onbellek)
    ? eskiOnbellek.map((t) => ({ id: null, title: t }))
    : null;

  const url = kanal.replace(/\/+$/, "") + "/videos";
  let videolar = [];
  let taramaHatasi = null;
  // BOŞ KANAL ≠ BAŞARISIZ TARAMA. İkisi de boş liste döndürdüğü sürece henüz hiç video
  // yayınlamamış bir kanalda her turda "tarama başarısız, konu tekrarı olabilir" uyarısı
  // düşüyordu — hem yalan, hem operatörü uyarı körü yapan cinsten. Sayfa katmanı artık
  // {ok, videolar} döndürüyor: başarı ama sıfır video, gerçek bir durum.
  let taramaBasarili = false;
  try {
    const sonuc = await tabDaTumBasliklariGetir(url);
    taramaBasarili = !!(sonuc && sonuc.ok);
    videolar = (sonuc && sonuc.videolar) || [];
    if (!taramaBasarili) taramaHatasi = (sonuc && sonuc.hata) || "bilinmeyen sebep";
  } catch (e) { taramaHatasi = String((e && e.message) || e); }

  if (videolar.length) {
    const yeni = Object.assign({}, a.youtube || {}, {
      kanalUrl: kanal,
      videolarV3: videolar,
      basliklarV3: videolar.map((v) => v.title), // geriye dönük uyumluluk
      basliklarZamanV3: Date.now(),
      basliklarKanalV3: kanal,
    });
    if (!ctx || !ctx.channelId) await state.ayarPatch({ youtube: yeni });
    return videolar;
  }

  // TARAMA BAŞARILI AMA KANAL BOŞ. Yeni kanalda beklenen durum: yasaklanacak geçmiş yok.
  // Uyarı değil bilgi, çünkü bir şey bozulmadı. Boş sonuç ÖNBELLEĞE ALINMAZ: ilk video
  // yüklendiğinde 12 saat boyunca görülmemesi, tam da bu listenin önlemek için var olduğu
  // konu tekrarına kapı açardı.
  if (taramaBasarili) {
    await log.bilgi("KONU_BULMA", "kanalda henüz yayınlanmış video yok — tekrar yasağı listesi boş (yeni kanalda beklenen durum)");
    return [];
  }

  // Tarama başarısız. Eskiden hata tamamen yutuluyordu: Claude kanal geçmişini görmeden
  // tekrar eden fikir üretiyor, operatör sebebini anlamıyordu. Artık akış kaydına düşer.
  const yedek = onbellekKanal === kanal ? (onbellek || eskiYedek || []) : [];
  const saat = zaman ? Math.round((Date.now() - zaman) / 3600000) : null;
  // İKİNCİ AĞ: RSS. Sayfa taraması çerez duvarına, arayüz değişikliğine ya da izin eksiğine
  // takılabiliyor; RSS beslemesi izin istemez ve yönlenmez, ama yalnız SON 15 videoyu verir.
  // Önbellekle birleştirilir; zaman damgası yazılmaz ki sonraki turda tam tarama yine denensin.
  const rss = await rssBasliklari(kanal, a, ctx);
  if (rss.videolar.length) {
    const gorulen = new Set(yedek.map((v) => v.id || v.title));
    const birlesik = yedek.concat(rss.videolar.filter((v) => !gorulen.has(v.id) && !gorulen.has(v.title)));
    if (!ctx || !ctx.channelId) {
      await state.ayarPatch({ youtube: Object.assign({}, a.youtube || {}, {
        kanalUrl: kanal, videolarV3: birlesik, basliklarV3: birlesik.map((v) => v.title), basliklarKanalV3: kanal }) });
    }
    await log.uyari("KONU_BULMA", `YouTube taraması başarısız${taramaHatasi ? " (" + taramaHatasi + ")" : ""} — RSS yedeği: son ${rss.videolar.length} video`
      + (yedek.length ? ` + ${saat != null ? saat + " saatlik " : ""}önbellek (${yedek.length})` : " (daha eski videolar görünmüyor)"));
    return birlesik;
  }
  if (rss.hata) taramaHatasi = (taramaHatasi ? taramaHatasi + "; " : "") + "RSS: " + rss.hata;
  if (yedek.length) {
    await log.uyari("KONU_BULMA", `YouTube taraması başarısız${taramaHatasi ? " (" + taramaHatasi + ")" : ""} — ${saat != null ? saat + " saatlik " : ""}önbellek kullanılıyor (${yedek.length} başlık)`);
  } else {
    await log.uyari("KONU_BULMA", `YouTube taraması başarısız ve önbellek yok${taramaHatasi ? " (" + taramaHatasi + ")" : ""} — Claude kanal geçmişini GÖRMEDEN fikir üretecek, konu tekrarı olabilir`);
  }
  return yedek;
}

// RSS beslemesi kanal KİMLİĞİ (UC…) ister; adres @tanıtıcı ise kimlik kanal sayfasının HTML'inden
// okunur ve ayara yazılır (bir kez). Çerez duvarı HTML isteğini de yönlendirebilir; o zaman
// kimlik bulunamaz ve operatöre /channel/UC… adresi girmesi söylenir.
export function kanalIdCoz(kanalUrl, html) {
  const u = String(kanalUrl || "").match(/\/channel\/(UC[\w-]{22})/);
  if (u) return u[1];
  const h = String(html || "");
  const m = h.match(/"externalId":"(UC[\w-]{22})"/) || h.match(/channel_id=(UC[\w-]{22})/) || h.match(/"channelId":"(UC[\w-]{22})"/);
  return m ? m[1] : null;
}

// Service worker'da DOMParser yok; feed düzenli olduğu için <entry> blokları regex ile okunur.
export function rssAyristir(xml) {
  const videolar = [];
  for (const blok of String(xml || "").split("<entry>").slice(1)) {
    const id = (blok.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    const ham = (blok.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
    if (!ham) continue;
    const title = ham.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    if (title) videolar.push({ id: id || null, title });
  }
  return videolar;
}

async function rssBasliklari(kanal, a, ctx) {
  try {
    let id = kanalIdCoz(kanal) || ((a.youtube && a.youtube.kanalIdV1 && a.youtube.kanalIdKanalV1 === kanal) ? a.youtube.kanalIdV1 : null);
    if (!id) {
      const r = await fetch(kanal, { credentials: "include", redirect: "follow" });
      id = kanalIdCoz(kanal, await r.text());
      if (!id) return { videolar: [], hata: "kanal kimliği bulunamadı — ayara https://www.youtube.com/channel/UC… biçiminde adres gir" };
      if (!ctx || !ctx.channelId) await state.ayarPatch({ youtube: Object.assign({}, a.youtube || {}, { kanalIdV1: id, kanalIdKanalV1: kanal }) });
    }
    const r = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + id, { credentials: "omit" });
    if (!r.ok) return { videolar: [], hata: "RSS HTTP " + r.status };
    return { videolar: rssAyristir(await r.text()), hata: null };
  } catch (e) {
    return { videolar: [], hata: String((e && e.message) || e) };
  }
}

// Avrupa'dan açılan YouTube, çerez tercihi seçilmemişse kanal sayfasını consent.youtube.com'a
// yönlendiriyor (ölçüldü 2026-10-14, gl=AT). Orada script çalıştırmak için manifest'te host izni
// gerekiyordu; izin olmayınca tarama "Cannot access contents of url" ile düşüyor, Claude kanal
// geçmişini görmeden konu öneriyordu. Çerez duvarında "tümünü reddet" seçilir (yoksa "kabul"),
// YouTube continue adresine geri döner, tarama oradan sürer. Tercih çerezde kalır; bir kez olur.
const CONSENT_URL = /^https:\/\/consent\.youtube\.com\//;

async function cerezDuvariniGec(tabId) {
  const yukleme = sekmeYuklenmeyiBekle(tabId); // dinleyici TIKLAMADAN ÖNCE kurulsun
  let secim = null;
  try {
    const [enj] = await chrome.scripting.executeScript({ target: { tabId }, world: "MAIN", func: sayfadaCerezTercihiSec });
    secim = enj && enj.result;
  } catch (e) {
    return { ok: false, hata: "çerez sayfasında script çalışmadı: " + String((e && e.message) || e) };
  }
  if (!secim || !secim.ok) return { ok: false, hata: (secim && secim.hata) || "çerez düğmesi bulunamadı" };
  await yukleme;
  return { ok: true, secim: secim.secim };
}

// Sayfa bağlamı: önce "tümünü reddet", yoksa "tümünü kabul" düğmesine basar.
function sayfadaCerezTercihiSec() {
  const dugmeler = Array.from(document.querySelectorAll("button, input[type=submit]"));
  const metin = (b) => String(b.textContent || b.value || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().toLowerCase();
  const reddet = dugmeler.find((b) => /reject all|t[üu]m[üu]n[üu] reddet|alle ablehnen|rechazar todo|tout refuser|rifiuta tutto/.test(metin(b)));
  const kabul = dugmeler.find((b) => /accept all|t[üu]m[üu]n[üu] kabul|alle akzeptieren|aceptar todo|tout accepter|accetta tutto/.test(metin(b)));
  const hedef = reddet || kabul;
  if (!hedef) return { ok: false, hata: "çerez düğmesi bulunamadı (" + dugmeler.length + " düğme)" };
  hedef.click();
  return { ok: true, secim: reddet ? "reddet" : "kabul" };
}

async function tabDaTumBasliklariGetir(url) {
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await sekmeYuklenmeyiBekle(tab.id);
    // tabs.get testte stub'lanmıyor; yoksa çerez duvarı kontrolü atlanır (davranış eskisi gibi).
    const sekmeOku = () => (chrome.tabs && typeof chrome.tabs.get === "function" ? chrome.tabs.get(tab.id).catch(() => null) : Promise.resolve(null));
    let acik = await sekmeOku();
    if (acik && CONSENT_URL.test(acik.url || "")) {
      await log.bilgi("KONU_BULMA", "YouTube çerez onayı sayfası çıktı — tercih seçilip tarama sürdürülüyor");
      const g = await cerezDuvariniGec(tab.id);
      acik = await sekmeOku();
      if (!g.ok || !acik || CONSENT_URL.test(acik.url || "")) {
        return { ok: false, hata: "YouTube çerez onayı sayfası geçilemedi" + (g.hata ? " (" + g.hata + ")" : "") + " — Chrome'da youtube.com'u açıp çerez tercihini bir kez seç", videolar: [] };
      }
    }
    const [enj] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, world: "MAIN", args: [MAX_DEVAM_ADIMI], func: sayfadaTumBasliklariGetir
    });
    // Enjeksiyon hiç sonuç döndürmediyse bu bir BAŞARISIZLIK; boş kanalla karıştırılmamalı.
    return (enj && enj.result) || { ok: false, hata: "sayfa bağlamından sonuç dönmedi", videolar: [] };
  } finally {
    try { await chrome.tabs.remove(tab.id); } catch (e) {}
  }
}

function sekmeYuklenmeyiBekle(tabId) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { try { chrome.tabs.onUpdated.removeListener(d); } catch (e) {} resolve(); }, HAZIRLIK_TIMEOUT);
    function d(id, info) {
      if (id === tabId && info.status === "complete") { clearTimeout(t); chrome.tabs.onUpdated.removeListener(d); resolve(); }
    }
    chrome.tabs.onUpdated.addListener(d);
  });
}

// --- Sayfa bağlamında (MAIN world) çalışır. YouTube'un kendi origin'inden atıldığı
// için youtubei/v1/browse isteği (service worker'ın aksine) düzgün cevap verir. ---
function sayfadaTumBasliklariGetir(maxAdim) {
  return (async () => {
    function videoEkle(videolar, id, title) {
      if (!title) return;
      const anahtar = id || title;
      // Aynı video hem lockupViewModel hem videoRenderer'da görünebilir; biri null-ID
      // döndürürse ve diğeri gerçek ID döndürürse iki ayrı entry oluşur. Gerçek ID
      // varsa title-key'li null-ID girişi silinir.
      if (id) {
        const eskiTitleKey = videolar.get(title);
        if (eskiTitleKey && eskiTitleKey.id === null) videolar.delete(title);
      }
      if (!videolar.has(anahtar)) videolar.set(anahtar, { id, title });
    }
    function gezVeTopla(o, videolar, derinlik) {
      derinlik = derinlik || 0;
      if (!o || typeof o !== "object" || derinlik > 25) return;
      // Modern YouTube formatı: lockupViewModel.contentId + metadata.lockupMetadataViewModel.title
      const lockup = o.lockupViewModel;
      if (lockup && lockup.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
        const id = lockup.contentId || null;
        const lm = lockup.metadata && lockup.metadata.lockupMetadataViewModel;
        const title = lm && lm.title && String(lm.title.content || "").trim();
        videoEkle(videolar, id, title);
      }
      // Eski/alternatif format: videoRenderer.videoId + title.runs
      const vr = o.videoRenderer;
      if (vr && vr.title && Array.isArray(vr.title.runs)) {
        const title = vr.title.runs.map((r) => r.text).join("").trim();
        videoEkle(videolar, vr.videoId || null, title);
      }
      for (const k in o) { if (o[k] && typeof o[k] === "object") gezVeTopla(o[k], videolar, derinlik + 1); }
    }
    function devamTokeniBul(o, derinlik) {
      derinlik = derinlik || 0;
      if (!o || typeof o !== "object" || derinlik > 25) return null;
      const cir = o.continuationItemRenderer;
      if (cir) {
        const t = cir.continuationEndpoint && cir.continuationEndpoint.continuationCommand && cir.continuationEndpoint.continuationCommand.token;
        if (t) return t;
      }
      for (const k in o) {
        if (o[k] && typeof o[k] === "object") {
          const r = devamTokeniBul(o[k], derinlik + 1);
          if (r) return r;
        }
      }
      return null;
    }

    try {
      const videolar = new Map(); // id → title (id yoksa title → title)
      const ilkVeri = (window.ytInitialData) || null;
      // ytInitialData YOKSA sayfa yüklenmemiş ya da YouTube yapısı değişmiş demektir —
      // "kanalda video yok" DEĞİL. Bu ayrım çağıranda uyarı ile bilgi arasındaki farkı
      // belirliyor, o yüzden burada net dönülüyor.
      if (!ilkVeri) return { ok: false, hata: "ytInitialData yok — sayfa yüklenmedi ya da YouTube yapısı değişti", videolar: [] };
      gezVeTopla(ilkVeri, videolar);

      const apiKey = window.ytcfg && window.ytcfg.get && window.ytcfg.get("INNERTUBE_API_KEY");
      const clientVersion = window.ytcfg && window.ytcfg.get && window.ytcfg.get("INNERTUBE_CLIENT_VERSION");
      let token = devamTokeniBul(ilkVeri);

      if (apiKey && clientVersion) {
        for (let i = 0; i < maxAdim && token; i++) {
          const oncekiBoyut = videolar.size;
          let veri;
          try {
            const r = await fetch("https://www.youtube.com/youtubei/v1/browse?key=" + apiKey, {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ context: { client: { clientName: "WEB", clientVersion } }, continuation: token })
            });
            veri = await r.json();
          } catch (e) { break; }
          gezVeTopla(veri, videolar);
          token = devamTokeniBul(veri);
          if (videolar.size === oncekiBoyut) break; // yeni video gelmiyorsa dur
        }
      }

      return { ok: true, videolar: [...videolar.values()].filter((v) => v.title.length > 3) };
    } catch (e) {
      return { ok: false, hata: String((e && e.message) || e), videolar: [] };
    }
  })();
}
