// Tüm testleri koşar: `node test/calistir.js`
// Harici bağımlılık yok; Node 18+ yeterli.

import { ozet } from "./yardimci.js";
import stateTestleri from "./state.test.js";
import sunucuTestleri from "./sunucu.test.js";
import ayristiriciTestleri from "./ayristirici.test.js";

const hepsi = [stateTestleri, sunucuTestleri, ayristiriciTestleri];

for (const calistir of hepsi) await calistir();

process.exit(ozet() ? 0 : 1);
