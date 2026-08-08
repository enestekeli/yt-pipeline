// Tüm testleri koşar: `node test/calistir.js`
// Harici bağımlılık yok; Node 18+ yeterli.

import { ozet } from "./yardimci.js";
import stateTestleri from "./state.test.js";
import sunucuTestleri from "./sunucu.test.js";
import ayristiriciTestleri from "./ayristirici.test.js";
import ayarlarTestleri from "./ayarlar.test.js";
import sesTestleri from "./ses.test.js";
import claudeTestleri from "./claude.test.js";
import sozlesmeTestleri from "./sozlesme.test.js";
import { regresyonlar } from "./state.test.js";

const hepsi = [sozlesmeTestleri, stateTestleri, regresyonlar, ayarlarTestleri, sesTestleri, claudeTestleri, sunucuTestleri, ayristiriciTestleri];

for (const calistir of hepsi) await calistir();

process.exit(ozet() ? 0 : 1);
