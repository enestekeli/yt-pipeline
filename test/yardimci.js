// Minik test koşucusu ve chrome API stub'ı. Harici bağımlılık yok — `node test/calistir.js`.

let gecen = 0, kalan = 0;
const hatalar = [];

export function test(ad, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { gecen++; console.log("  ok   " + ad); })
    .catch((e) => { kalan++; hatalar.push([ad, e]); console.log("  HATA " + ad + "\n       " + ((e && e.message) || e)); });
}

export function grup(ad) {
  console.log("\n" + ad);
}

export function esit(gercek, beklenen, mesaj) {
  const a = JSON.stringify(gercek), b = JSON.stringify(beklenen);
  if (a !== b) throw new Error((mesaj ? mesaj + ": " : "") + `beklenen ${b}, gelen ${a}`);
}

export function dogru(deger, mesaj) {
  if (!deger) throw new Error(mesaj || "doğru bekleniyordu");
}

export async function patlar(fn, desen, mesaj) {
  try { await fn(); } catch (e) {
    if (desen && !desen.test(String((e && e.message) || e))) {
      throw new Error((mesaj || "hata deseni tutmadı") + ": " + String((e && e.message) || e));
    }
    return;
  }
  throw new Error(mesaj || "hata bekleniyordu ama atılmadı");
}

export function ozet() {
  console.log(`\n${gecen} geçti, ${kalan} kaldı`);
  return kalan === 0;
}

// --- chrome.storage.local stub'ı ---
// Gerçek eklenti API'sinin bu projede kullanılan yüzeyi: get(key) / set(obj).
export function chromeKur(baslangic = {}) {
  const depo = JSON.parse(JSON.stringify(baslangic));
  const api = {
    storage: {
      local: {
        async get(anahtar) {
          if (anahtar == null) return JSON.parse(JSON.stringify(depo));
          const anahtarlar = Array.isArray(anahtar) ? anahtar : [anahtar];
          const c = {};
          for (const a of anahtarlar) if (a in depo) c[a] = JSON.parse(JSON.stringify(depo[a]));
          return c;
        },
        async set(nesne) {
          for (const a of Object.keys(nesne)) depo[a] = JSON.parse(JSON.stringify(nesne[a]));
        }
      }
    },
    _depo: depo
  };
  globalThis.chrome = api;
  return api;
}
