// Gerçek arka plan servisini (yt-extension/background.js) Node içinde ayağa kaldıran koşum takımı.
//
// Neden var: mevcut testlerin önemli bir kısmı KAYNAK METNİ tarıyor — "şu satır şu satırdan önce
// mi geliyor" gibi. Bu, bir kere yakaladığı hatayı bir daha yakalamaz: kod yeniden düzenlenince
// test ya sessizce anlamsızlaşır ya da davranış aynıyken kırılır. Yaşam döngüsü hataları
// (duraklatma/devam, iptal, worker ölümü) tam olarak DAVRANIŞ hatalarıydı; bu yüzden burada
// gerçek modül, gerçek durum makinesi ve gerçek adaptör kodu çalıştırılır. Sahte olan yalnızca
// tarayıcı sınırı: chrome.*, fetch ve IndexedDB.
//
// background.js bir singleton (MV3 service worker'ı gibi): süreç başına BİR KEZ import edilir.
// Senaryolar arası izolasyon depoyu sıfırlayarak sağlanır — zaten sistemin tüm durumu orada.

import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "yt-extension");

export const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// Bir koşul gerçekleşene kadar bekler. Zaman aşımında koşulun ne olduğunu söyleyerek patlar —
// "test 2 saniye sonra durdu" demek hata ayıklanamaz bir mesajdır.
export async function kosulBekle(ad, kosul, azamiMs = 4000) {
  const bitis = Date.now() + azamiMs;
  for (;;) {
    if (await kosul()) return true;
    if (Date.now() > bitis) throw new Error("koşul zaman aşımına uğradı: " + ad);
    await bekle(10);
  }
}

// --- Sahte IndexedDB ---------------------------------------------------------
// gorseldb.js'in kullandığı yüzey kadarı: open/createObjectStore/createIndex, transaction,
// put, index("jobId").getAll(IDBKeyRange.only(...)), openCursor + cursor.delete/continue.
function sahteIndexedDBKur() {
  const kayitlar = new Map(); // id → kayıt
  const sonra = (fn) => setTimeout(fn, 0);

  function objectStoreYap(tx) {
    const indeks = {
      getAll(aralik) {
        const req = { result: null, onsuccess: null, onerror: null };
        tx.bekleyen++;
        sonra(() => {
          req.result = [...kayitlar.values()].filter((r) => r.jobId === aralik.deger);
          if (req.onsuccess) req.onsuccess();
          tx.bitir();
        });
        return req;
      },
      openCursor(aralik) {
        const req = { result: null, onsuccess: null, onerror: null };
        tx.bekleyen++;
        const sira = [...kayitlar.values()].filter((r) => r.jobId === aralik.deger);
        let i = 0;
        const ilerle = () => {
          if (i >= sira.length) { req.result = null; if (req.onsuccess) req.onsuccess(); tx.bitir(); return; }
          const deger = sira[i++];
          req.result = {
            value: deger,
            delete: () => kayitlar.delete(deger.id),
            continue: () => sonra(ilerle)
          };
          if (req.onsuccess) req.onsuccess();
        };
        sonra(ilerle);
        return req;
      }
    };
    return {
      put(kayit) { kayitlar.set(kayit.id, kayit); },
      index() { return indeks; }
    };
  }

  const IDBKeyRange = { only: (deger) => ({ deger }) };
  const indexedDB = {
    open() {
      const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, error: null };
      sonra(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({ createIndex: () => {} }),
          close() {},
          transaction() {
            const tx = {
              bekleyen: 0, tamamlandi: false, oncomplete: null, onerror: null, error: null,
              bitir() {
                if (--tx.bekleyen > 0 || tx.tamamlandi) return;
                tx.tamamlandi = true;
                sonra(() => { if (tx.oncomplete) tx.oncomplete(); });
              }
            };
            tx.objectStore = () => objectStoreYap(tx);
            // put() gibi istek döndürmeyen çağrılar için: iş bittiğinde tx kapanmalı.
            tx.bekleyen++;
            sonra(() => tx.bitir());
            return tx;
          }
        };
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
  return { kayitlar, globaller: { indexedDB, IDBKeyRange } };
}

// --- Sahte chrome + fetch ----------------------------------------------------
function sahteChromeKur() {
  const depo = new Map();
  const dinleyiciler = { mesaj: [], alarm: [], kurulum: [], baslangic: [] };
  const alarmlar = [];
  const bildirimler = [];

  const kopya = (v) => (v === undefined ? undefined : structuredClone(v));

  const chromeApi = {
    runtime: {
      id: "test",
      getManifest: () => ({ version: "test" }),
      getURL: (yol) => "chrome-extension://test/" + yol,
      onMessage: { addListener: (f) => dinleyiciler.mesaj.push(f) },
      onInstalled: { addListener: (f) => dinleyiciler.kurulum.push(f) },
      onStartup: { addListener: (f) => dinleyiciler.baslangic.push(f) }
    },
    alarms: {
      create: (ad, secenek) => alarmlar.push({ ad, ...secenek }),
      onAlarm: { addListener: (f) => dinleyiciler.alarm.push(f) }
    },
    storage: {
      local: {
        async get(anahtar) {
          if (anahtar == null) return Object.fromEntries([...depo].map(([k, v]) => [k, kopya(v)]));
          const anahtarlar = Array.isArray(anahtar) ? anahtar : [anahtar];
          const c = {};
          for (const a of anahtarlar) if (depo.has(a)) c[a] = kopya(depo.get(a));
          return c;
        },
        async set(nesne) { for (const a of Object.keys(nesne)) depo.set(a, kopya(nesne[a])); },
        async remove(anahtar) {
          for (const a of (Array.isArray(anahtar) ? anahtar : [anahtar])) depo.delete(a);
        }
      }
    },
    tabs: {
      async query() { return []; },
      async create() { return { id: 1 }; },
      async update() { return { id: 1 }; },
      async get() { return { id: 1, status: "complete" }; },
      async remove() {},
      onUpdated: { addListener() {}, removeListener() {} }
    },
    windows: { async update() {} },
    action: { onClicked: { addListener() {} }, async setBadgeText() {}, async setBadgeBackgroundColor() {}, async setTitle() {} },
    notifications: { async create(id, o) { bildirimler.push({ id, ...o }); } },
    scripting: { async executeScript() { return [{ result: null }] } }
  };

  return { depo, dinleyiciler, alarmlar, bildirimler, globaller: { chrome: chromeApi } };
}

// Ağ: her istek kaydedilir, cevabı test belirler. Elle karşılanmayan istek SESSİZCE
// geçilmez — testin farkında olmadığı bir dış çağrı, testin yalan söylemesi demektir.
function sahteAgKur() {
  const ag = {
    istekler: [],
    yollar: [],           // {desen, cevap(fn|nesne)}
    varsayilan: null,
    yolla(desen, cevap) { ag.yollar.push({ desen, cevap }); return ag; },
    temizle() { ag.istekler = []; ag.yollar = []; ag.varsayilan = null; },
    sayi(desen) { return ag.istekler.filter((u) => desen.test(u)).length }
  };

  const cevapNesnesi = (govde) => ({
    ok: govde.httpOk !== false,
    status: govde.httpOk === false ? 500 : 200,
    async json() { return govde; },
    async text() { return JSON.stringify(govde); },
    // İkili indirme (ses/kare): govde.bayt verilirse o, yoksa JSON gövdesi blob olur.
    async blob() { return new Blob([govde.bayt || JSON.stringify(govde)], { type: govde.tip || "application/octet-stream" }); },
  });

  const fetch = async (url, secenekler) => {
    const u = String(url);
    ag.istekler.push(u);
    for (const { desen, cevap } of ag.yollar) {
      if (desen.test(u)) {
        const govde = typeof cevap === "function" ? await cevap(u, secenekler) : cevap;
        return cevapNesnesi(govde || { ok: true });
      }
    }
    if (ag.varsayilan) return cevapNesnesi(await ag.varsayilan(u, secenekler));
    throw new Error("test: beklenmeyen ağ isteği — " + u);
  };
  ag.globaller = { fetch };
  return ag;
}

let kurulmus = null;

// Koşum takımını kurar ve GERÇEK background.js'i bir kez yükler.
//
// Global'ler her çağrıda YENİDEN kurulur: diğer test dosyaları (yardimci.chromeKur) kendi
// chrome stub'larını global'e yazıyor ve sırayla koştuğumuz için birbirimizin altını
// oyabiliyoruz. Modül tekil, global'ler ise geri alınabilir.
export async function eklenti() {
  if (kurulmus) { kurulmus._globalleriKur(); return kurulmus; }
  const chromeStub = sahteChromeKur();
  const idbStub = sahteIndexedDBKur();
  const ag = sahteAgKur();
  const idb = idbStub.kayitlar;
  const globalleriKur = () => {
    Object.assign(globalThis, chromeStub.globaller, idbStub.globaller, ag.globaller);
  };
  globalleriKur();
  await import(pathToFileURL(path.join(KOK, "background.js")).href);

  const { dinleyiciler, depo, alarmlar, bildirimler } = chromeStub;

  const api = {
    depo, ag, idb, alarmlar, bildirimler,
    _globalleriKur: globalleriKur,

    // Ekranların gönderdiği mesajın aynısı; cevabı bekler.
    mesaj(msg) {
      return new Promise((resolve, reject) => {
        const dinleyici = dinleyiciler.mesaj[0];
        if (!dinleyici) return reject(new Error("background mesaj dinleyicisi yok"));
        dinleyici(msg, {}, resolve);
      });
    },

    // chrome.alarms'ın 1 dakikalık "tik" alarmı ateşlendi.
    async alarmAtes() { for (const f of dinleyiciler.alarm) await f({ name: "tik" }); },
    async kurulumOlayi() { for (const f of dinleyiciler.kurulum) await f(); },
    async baslangicOlayi() { for (const f of dinleyiciler.baslangic) await f(); },

    async oku(anahtar) { return (await chrome.storage.local.get(anahtar))[anahtar]; },
    async job(id) { return ((await api.oku("jobs")) || []).find((j) => j.id === id) || null; },
    async durum(id) { const j = await api.job(id); return j && j.durum; },

    async jobYaz(job) { await chrome.storage.local.set({ jobs: [job] }); },

    // Senaryolar arası izolasyon: önce fren çekilir (süren zincir bir sonraki uyanışında
    // kendini durdurur), zincir penceresi kadar beklenir, sonra depo boşaltılır.
    async sifirla(baslangic = {}) {
      await chrome.storage.local.set({ duraksatildi: true });
      await bekle(400);
      depo.clear();
      idb.clear();
      ag.temizle();
      alarmlar.length = 0;
      bildirimler.length = 0;
      for (const [k, v] of Object.entries(baslangic)) await chrome.storage.local.set({ [k]: v });
    }
  };

  kurulmus = api;
  return api;
}
