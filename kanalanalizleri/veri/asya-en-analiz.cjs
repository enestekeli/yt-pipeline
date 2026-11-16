// Asya T1 sistemlerinin EN rakip haritası — nis-tara çıktılarını özetler.
// Kullanım: node asya-en-analiz.cjs  (veri klasöründen)
const fs = require('fs');
const ADLAR = ['yukseklik', 'simulasyon', 'istatistik', 'emekli', 'karar', 'marka', 'turistik'];
const NOW = Date.now();
const med = (a) => {
  const s = a.filter((x) => typeof x === 'number').sort((x, y) => x - y);
  if (s.length === 0) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const K = (n) => (n == null ? '?' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.round(n / 1000) + 'K');
const NONEN = /[぀-ヿ一-鿿가-힯Ѐ-ӿ؀-ۿऀ-෿]|[ñáéíóúãõçàèâêôäöüß¿¡]/i;

const ozet = [];
for (const ad of ADLAR) {
  const f = `asya-en-${ad}-2026-11-15.json`;
  if (!fs.existsSync(f)) { console.log(`-- ${ad}: dosya yok`); continue; }
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const cfg = JSON.parse(fs.readFileSync(`asya-en-${ad}-config.json`, 'utf8'));
  const SIKI = {
    yukseklik: /\b(elevation|terrain|topograph\w*|sea level|drain(ed|ing)?|below sea|flattest|no (hills|mountains)|why (is|are|does) [\w ]{2,30} (so )?(flat|high|low))\b/i,
    istatistik: /(statistic|by age|census|never marr|average (american|net worth|retirement|savings)|data (shows|says|on)|luckiest (generation|birth)|paycheck|wages since)/i,
  };
  const GURULTU = /flat earth|earth (is|was|actually) flat|official (audio|video)|lyrics/i;
  const nis0 = SIKI[ad] ?? new RegExp(cfg.nisDeseni, 'i');
  const nis = { test: (t) => nis0.test(t) && !GURULTU.test(t) };
  const vids = (j.videolar ?? []).map((h) => h.card).filter((c) => !NONEN.test(c.title ?? ''));
  const nisV = vids.filter((c) => nis.test(c.title ?? ''));
  const v100 = nisV.filter((c) => (c.viewsApprox ?? 0) >= 1e5).length;
  const v1m = nisV.filter((c) => (c.viewsApprox ?? 0) >= 1e6).length;
  const kanallar = (j.kanallar ?? []).map((k) => {
    const up = (k.yuklemeler ?? []).filter((u) => u.tur !== 'short' && !NONEN.test(u.baslik ?? ''));
    const uzun = up.filter((u) => (u.sureSn ?? 0) >= 480);
    const son10 = uzun.slice(0, 10).map((u) => u.izlenme);
    const pay = up.length ? up.filter((u) => nis.test(u.baslik ?? '')).length / up.length : 0;
    const yas = k.kurulus ? Math.round((NOW - k.kurulus) / 864e5) : null;
    const enIyi = uzun.slice().sort((a, b) => (b.izlenme ?? 0) - (a.izlenme ?? 0))[0];
    return { ad: k.ad, id: k.id, abone: k.abone, yas, uzun: uzun.length, medyan: med(son10), pay, enIyi, ulke: k.ulke, nonen: up.length === 0 };
  }).filter((k) => !k.nonen);
  const adanmis = kanallar.filter((k) => k.pay >= 0.4);
  const genc = adanmis.filter((k) => k.yas !== null && k.yas <= 365);
  const gencBasarili = genc.filter((k) => (k.medyan ?? 0) >= 20000);
  const dev = adanmis.filter((k) => (k.abone ?? 0) >= 1e6);
  let sinif;
  if (gencBasarili.length >= 3) sinif = 'KALABALIK-AMA-AÇIK (yeni girenler kazanıyor)';
  else if (gencBasarili.length >= 1) sinif = 'AÇIK (az sayıda genç rakip tutuyor)';
  else if (adanmis.length >= 4 && dev.length >= 2) sinif = 'DOLU (devler var, genç kazanan yok)';
  else if (v100 >= 5) sinif = 'BOŞ-TALEPLİ (izlenme var, adanmış kanal az)';
  else sinif = 'ZAYIF (talep kanıtı az)';
  ozet.push({ ad, sinif, video: vids.length, nisV: nisV.length, v100, v1m, adanmis: adanmis.length, genc: genc.length, gencBasarili: gencBasarili.length, dev: dev.length });
  console.log(`\n=== ${ad} — ${sinif}`);
  console.log(`arama: ${vids.length} EN video, nişte ${nisV.length}, ≥100K ${v100}, ≥1M ${v1m} | açılan kanal ${kanallar.length}, adanmış ${adanmis.length} (dev ${dev.length}, ≤1 yıl ${genc.length}, ≤1 yıl & medyan≥20K ${gencBasarili.length})`);
  const top = nisV.slice().sort((a, b) => (b.viewsApprox ?? 0) - (a.viewsApprox ?? 0)).slice(0, 6);
  for (const c of top) console.log(`  vid ${K(c.viewsApprox)} | ${c.channelName} | ${(c.title ?? '').slice(0, 80)}`);
  for (const k of adanmis.sort((a, b) => (a.yas ?? 9e9) - (b.yas ?? 9e9)).slice(0, 14)) {
    console.log(`  kanal ${k.yas ?? '?'}g | ${K(k.abone)} abone | medyan ${K(k.medyan)} | uzun ${k.uzun} | pay ${Math.round(k.pay * 100)}% | ${k.ad} | en iyi: ${(k.enIyi?.baslik ?? '').slice(0, 60)} (${K(k.enIyi?.izlenme)})`);
  }
}
fs.writeFileSync('asya-en-ozet-2026-11-15.json', JSON.stringify(ozet, null, 1));
console.log('\n' + ozet.map((o) => `${o.ad}: ${o.sinif}`).join('\n'));
