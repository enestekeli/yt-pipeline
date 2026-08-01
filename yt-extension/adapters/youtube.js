// Kanal videolarının başlıklarını okur. Amaç: Claude yeni konu önerirken mevcut
// videoları bilsin ve TEKRAR üretmesin (kanalda 100+ video var).
// DOM okuma (YouTube iç API'sine dokunmuyoruz); sonuç ayarlarda önbelleklenir.

import * as state from "../lib/state.js";

const HAZIRLIK_TIMEOUT = 25000;
const ONBELLEK_SURE = 12 * 60 * 60 * 1000; // 12 saat
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// Kanaldaki video başlıkları. Önbellek tazeyse ağa çıkmaz.
export async function kanalBasliklari(zorla = false) {
  const a = await state.ayarlar();
  const kanal = (a.youtube && a.youtube.kanalUrl) || "https://www.youtube.com/@ZwischendenLeben";
  const onbellek = (a.youtube && a.youtube.basliklar) || null;
  const zaman = (a.youtube && a.youtube.basliklarZaman) || 0;
  if (!zorla && onbellek && onbellek.length && Date.now() - zaman < ONBELLEK_SURE) return onbellek;

  const url = kanal.replace(/\/+$/, "") + "/videos";
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await sekmeYuklenmeyiBekle(tab.id);
    await bekle(2500);
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: "MAIN", func: sayfadaBasliklar });
    const basliklar = (r && r.result) || [];
    if (basliklar.length) {
      const yeni = Object.assign({}, a.youtube || {}, { kanalUrl: kanal, basliklar, basliklarZaman: Date.now() });
      await chrome.storage.local.set({ ayarlar: Object.assign({}, a, { youtube: yeni }) });
    }
    return basliklar.length ? basliklar : (onbellek || []);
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

// Sayfa bağlamı: listeyi kaydırarak başlıkları topla (YouTube tembel yükler).
function sayfadaBasliklar() {
  return (async () => {
    const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
    const topla = () => {
      const set = new Set();
      document.querySelectorAll("a#video-title-link, a#video-title, ytd-rich-grid-media h3 a").forEach((a) => {
        const t = (a.getAttribute("title") || a.textContent || "").trim();
        if (t && t.length > 8) set.add(t);
      });
      return set;
    };
    let hepsi = topla();
    for (let i = 0; i < 12; i++) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await bekle(700);
      const yeni = topla();
      const oncekiBoyut = hepsi.size;
      yeni.forEach((t) => hepsi.add(t));
      if (hepsi.size === oncekiBoyut && i > 2) break; // yeni gelmiyorsa dur
      if (hepsi.size > 150) break;
    }
    return [...hepsi];
  })();
}
