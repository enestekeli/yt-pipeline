import baselineTestleri from "./baseline.test.js";
// Tüm testleri koşar: `node test/calistir.js`
// Harici bağımlılık yok; Node 18+ yeterli.

import { ozet, test, grup } from "./yardimci.js";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import stateTestleri from "./state.test.js";
import sunucuTestleri from "./sunucu.test.js";
import ayristiriciTestleri from "./ayristirici.test.js";
import ayarlarTestleri from "./ayarlar.test.js";
import sesTestleri from "./ses.test.js";
import claudeTestleri from "./claude.test.js";
import flowTestleri from "./flow.test.js";
import sozlesmeTestleri from "./sozlesme.test.js";
import guvenlikTestleri from "./guvenlik.test.js";
import orkestraTestleri from "./orkestra.test.js";
import artifactTestleri from "./artifact.test.js";
import gorseldbTestleri from "./gorseldb.test.js";
import rewindTestleri from "./rewind.test.js";
import timingTestleri from "./timing.test.js";
import paralelTestleri from "./paralel.test.js";
import schedulerTestleri from "./scheduler.test.js";
import saglayiciTestleri from "./saglayici.test.js";
import capcutTestleri from "./capcut.test.js";
import kanalTestleri from "./kanal.test.js";
import workflowTestleri from "./workflow.test.js";
import contentIntelligenceTestleri from "./content-intelligence.test.js";
import evidenceAcquisitionTestleri from "./evidence-acquisition.test.js";
import youtubeOauthToolTestleri from "./youtube-oauth-tool.test.js";
import youtubeAnalyticsTestleri from "./youtube-analytics.test.js";
import growthAnalyticsTestleri from "./growth-analytics.test.js";
import growthRecordTestleri from "./growth-record.test.js";
import baslikKontrolTestleri from "./baslik-kontrol.test.js";
import gorselKontrolTestleri from "./gorsel-kontrol.test.js";
import kapakTestleri from "./kapak.test.js";
import kapakKalipTestleri from "./kapak-kalip.test.js";
import shortsTestleri from "./shorts.test.js";
import nativeHostTestleri from "./native-host.test.js";
import kayitListesiTestleri from "./kayit-listesi.test.js";
import sayfaIstekTestleri from "./sayfa-istek.test.js";
import diskDuzenlemeTestleri from "./disk-duzenleme.test.js";
import mcpKopruTestleri from "./mcp-kopru.test.js";
import zamanlamaTestleri from "./zamanlama.test.js";
import promptZenginlestirTestleri from "./prompt-zenginlestir.test.js";
import essesliTestleri from "./essesli.test.js";
import telaffuzTestleri from "./telaffuz.test.js";
import gecmisTestleri from "./gecmis.test.js";
import ifadeTaramaTestleri from "./ifade-tarama.test.js";
import anahtarTestleri from "./anahtarlar.test.js";
import analizTestleri from "./analiz.test.js";
// Yaşam döngüsü testleri gerçek background.js'i çalıştırır; global chrome/fetch stub'larını
// kendi kurduğu için EN SONA konur (diğer testlerin stub'larıyla sıra çakışmasın).
import yasamTestleri from "./yasam.test.js";
import { regresyonlar, gozlemciTestleri } from "./state.test.js";

const hepsi = [sozlesmeTestleri, orkestraTestleri, artifactTestleri, gorseldbTestleri, rewindTestleri, stateTestleri, regresyonlar, gozlemciTestleri, ayarlarTestleri, sesTestleri, claudeTestleri, sunucuTestleri, guvenlikTestleri, ayristiriciTestleri, timingTestleri, paralelTestleri, saglayiciTestleri, capcutTestleri, kanalTestleri, workflowTestleri, contentIntelligenceTestleri, evidenceAcquisitionTestleri, youtubeOauthToolTestleri, youtubeAnalyticsTestleri, growthAnalyticsTestleri, growthRecordTestleri, baslikKontrolTestleri, gorselKontrolTestleri, kapakTestleri, kapakKalipTestleri, shortsTestleri, nativeHostTestleri, kayitListesiTestleri, sayfaIstekTestleri, diskDuzenlemeTestleri, mcpKopruTestleri, zamanlamaTestleri, promptZenginlestirTestleri, essesliTestleri, telaffuzTestleri, gecmisTestleri, ifadeTaramaTestleri, anahtarTestleri, analizTestleri, yasamTestleri];

hepsi.splice(hepsi.indexOf(claudeTestleri) + 1, 0, flowTestleri);
hepsi.unshift(baselineTestleri,schedulerTestleri);
// Separate processes isolate the node:test suite from legacy global fetch/chrome stubs.
grup("engine fault injection and transport regression");
for (const name of ["mcp-transport.test.cjs","mcp-outbox.test.cjs","mcp-recovery.test.cjs","yerel-tts-servis.test.cjs","tts-runtime.test.cjs","storage-manager.test.cjs","engine-stress.test.cjs"]) {
  await test(name, () => {
    const r=spawnSync(process.execPath,["--test",fileURLToPath(new URL(name,import.meta.url))],
      {stdio:"inherit",timeout:60000});
    if (r.error || r.status!==0) throw new Error(name+" failed: "+(r.error?.message||r.status||r.signal));
  });
}
for (const calistir of hepsi) await calistir();

process.exit(ozet() ? 0 : 1);
