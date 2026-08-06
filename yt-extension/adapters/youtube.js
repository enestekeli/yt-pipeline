// Kanal videolarının başlıklarını okur. Amaç: Claude yeni konu önerirken mevcut
// videoları bilsin ve TEKRAR üretmesin (kanalda 100+ video var).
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
export async function kanalBasliklari(zorla = false) {
  const a = await state.ayarlar();
  const kanal = (a.youtube && a.youtube.kanalUrl) || "https://www.youtube.com/@ZwischendenLeben";
  const onbellek = (a.youtube && a.youtube.basliklarV3) || null;
  const zaman = (a.youtube && a.youtube.basliklarZamanV3) || 0;
  const onbellekKanal = (a.youtube && a.youtube.basliklarKanalV3) || null;
  if (!zorla && onbellek && onbellek.length && onbellekKanal === kanal && Date.now() - zaman < ONBELLEK_SURE) return onbellek;

  const url = kanal.replace(/\/+$/, "") + "/videos";
  let basliklar = [];
  let taramaHatasi = null;
  try {
    basliklar = await tabDaTumBasliklariGetir(url);
  } catch (e) { taramaHatasi = String((e && e.message) || e); }

  if (basliklar.length) {
    const yeni = Object.assign({}, a.youtube || {}, { kanalUrl: kanal, basliklarV3: basliklar, basliklarZamanV3: Date.now(), basliklarKanalV3: kanal });
    await chrome.storage.local.set({ ayarlar: Object.assign({}, a, { youtube: yeni }) });
    return basliklar;
  }

  // Tarama başarısız. Eskiden hata tamamen yutuluyordu: Claude kanal geçmişini görmeden
  // tekrar eden fikir üretiyor, operatör sebebini anlamıyordu. Artık akış kaydına düşer.
  const yedek = onbellekKanal === kanal ? (onbellek || []) : [];
  const saat = zaman ? Math.round((Date.now() - zaman) / 3600000) : null;
  if (yedek.length) {
    await log.uyari("KONU_BULMA", `YouTube taraması başarısız${taramaHatasi ? " (" + taramaHatasi + ")" : ""} — ${saat != null ? saat + " saatlik " : ""}önbellek kullanılıyor (${yedek.length} başlık)`);
  } else {
    await log.uyari("KONU_BULMA", `YouTube taraması başarısız ve önbellek yok${taramaHatasi ? " (" + taramaHatasi + ")" : ""} — Claude kanal geçmişini GÖRMEDEN fikir üretecek, konu tekrarı olabilir`);
  }
  return yedek;
}

async function tabDaTumBasliklariGetir(url) {
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await sekmeYuklenmeyiBekle(tab.id);
    const [enj] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, world: "MAIN", args: [MAX_DEVAM_ADIMI], func: sayfadaTumBasliklariGetir
    });
    return (enj && enj.result) || [];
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
    function gezVeTopla(o, basliklar, derinlik) {
      derinlik = derinlik || 0;
      if (!o || typeof o !== "object" || derinlik > 25) return;
      const lm = o.lockupMetadataViewModel;
      if (lm && lm.title && lm.title.content) basliklar.add(String(lm.title.content).trim());
      const vr = o.videoRenderer;
      if (vr && vr.title && Array.isArray(vr.title.runs)) {
        const t = vr.title.runs.map((r) => r.text).join("").trim();
        if (t) basliklar.add(t);
      }
      for (const k in o) { if (o[k] && typeof o[k] === "object") gezVeTopla(o[k], basliklar, derinlik + 1); }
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
      const basliklar = new Set();
      const ilkVeri = (window.ytInitialData) || null;
      gezVeTopla(ilkVeri, basliklar);

      const apiKey = window.ytcfg && window.ytcfg.get && window.ytcfg.get("INNERTUBE_API_KEY");
      const clientVersion = window.ytcfg && window.ytcfg.get && window.ytcfg.get("INNERTUBE_CLIENT_VERSION");
      let token = devamTokeniBul(ilkVeri);

      if (apiKey && clientVersion) {
        for (let i = 0; i < maxAdim && token; i++) {
          const oncekiBoyut = basliklar.size;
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
          gezVeTopla(veri, basliklar);
          token = devamTokeniBul(veri);
          if (basliklar.size === oncekiBoyut) break; // yeni video gelmiyorsa dur
        }
      }

      return [...basliklar].filter((t) => t.length > 3);
    } catch (e) {
      return [];
    }
  })();
}
