#!/usr/bin/env node
// YT Pipeline — Claude Code MCP sunucusu (stdio).
//
// Claude Code bu süreci başlatır (repo kökündeki .mcp.json). Süreç uzantıya doğrudan
// ulaşamaz: komutu yerel yardımcının köprü kuyruğuna bırakır (../mcp-kopru.js), uzantı
// kuyruğu yoklar, dashboard düğmeleriyle AYNI işleyiciden geçirip sonucu yazar.
// Harici bağımlılık yok: MCP'nin stdio JSON-RPC'si elle konuşuluyor. stdout YALNIZ protokol
// içindir; her tanı mesajı stderr'e gider.

const fs = require("fs");
const path = require("path");
const readline = require("readline");

const REPO_KOK = path.join(__dirname, "..", "..");
const zamanlama = require("../capcut/zamanlama.js");
const { VARSAYILAN_CAPCUT_KOK } = require("../capcut/taslak.js");
const CAPCUT_KOK = process.env.CAPCUT_KOK || VARSAYILAN_CAPCUT_KOK;
const ANAHTAR_DIZIN = path.join(REPO_KOK, ".mcp");
const SURUM = "1.0.0";

const log = (...a) => process.stderr.write("[yt-pipeline-mcp] " + a.join(" ") + "\n");
const uyu = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Yardımcıyı bulma ----------------------------------------------------------------------

async function istek(h, yol, secenekler = {}, timeoutMs = 150000) {
  const ac = new AbortController();
  const zaman = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(`http://127.0.0.1:${h.port}${yol}`, {
      ...secenekler, signal: ac.signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + h.anahtar, ...(secenekler.headers || {}) },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.hata || "HTTP " + r.status);
    return j;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error(`yardımcı (port ${h.port}) cevap vermedi`);
    if (e && /fetch failed|ECONNREFUSED/i.test(String(e.message || e.cause))) throw new Error(`yardımcı (port ${h.port}) kapalı — start.bat açık mı?`);
    throw e;
  } finally { clearTimeout(zaman); }
}

async function yardimcilar() {
  let dosyalar = [];
  try { dosyalar = fs.readdirSync(ANAHTAR_DIZIN).filter((d) => /^helper-\d+\.json$/.test(d)); } catch (e) {}
  const sonuc = [];
  await Promise.all(dosyalar.map(async (d) => {
    let k;
    try { k = JSON.parse(fs.readFileSync(path.join(ANAHTAR_DIZIN, d), "utf8")); } catch (e) { return; }
    const h = { port: Number(k.port), anahtar: String(k.anahtar || "") };
    try {
      const durum = await istek(h, "/mcp/claude/durum", { method: "GET" }, 3000);
      sonuc.push({ ...h, kanal: durum.kanal, uzanti_son_gorulme_sn: durum.uzanti_son_gorulme_sn });
    } catch (e) { /* kapalı ya da eski anahtar: yok say */ }
  }));
  return sonuc.sort((a, b) => a.port - b.port);
}

async function yardimciSec(kanal) {
  const liste = await yardimcilar();
  if (!liste.length) {
    throw new Error("Çalışan YT Pipeline yardımcısı bulunamadı. Kanalın start.bat'ını aç (yardımcı açılınca .mcp/helper-<port>.json yazar), Chrome'da uzantı açık olsun.");
  }
  if (kanal) {
    const k = String(kanal).trim();
    const h = liste.find((x) => x.kanal === k || String(x.port) === k);
    if (!h) throw new Error(`"${k}" kanalı/portu için çalışan yardımcı yok. Açık olanlar: ${liste.map((x) => `${x.kanal || "?"} (port ${x.port})`).join(", ")}`);
    return h;
  }
  if (liste.length > 1) {
    throw new Error(`Birden fazla kanal açık; kanal parametresi ver: ${liste.map((x) => `${x.kanal || "?"} (port ${x.port})`).join(", ")}`);
  }
  return liste[0];
}

// Testler sahte yardımcıya yönlendirebilsin diye araçlar seçiciyi buradan çağırır.
let secici = yardimciSec;
// onayla sonrası durum değişimi beklemesi (test kancası: _onayBeklemeAyarla).
let onayBekleme = { aralikMs: 5000, tur: 18 };

// Komutu kuyruğa bırakır ve sonucu bekler. Worker uyuyorsa teslim ~1 dk sürebilir.
async function komut(h, mesaj, enFazlaMs = 4 * 60 * 1000) {
  const bitis = Date.now() + enFazlaMs;
  let r = await istek(h, "/mcp/claude/komut", { method: "POST", body: JSON.stringify({ mesaj, bekleMs: Math.min(60000, enFazlaMs), enFazlaMs }) });
  while (!r.bitti && Date.now() < bitis) {
    r = await istek(h, `/mcp/claude/sonuc/${r.id}?bekle=${Math.min(60000, Math.max(1000, bitis - Date.now()))}`, { method: "GET" });
  }
  if (!r.bitti) {
    throw new Error(`uzantı komutu ${Math.round(enFazlaMs / 1000)} sn içinde ${r.teslim ? "bitirmedi (işliyor olabilir — işin durumunu kontrol et, körlemesine tekrarlama)" : "almadı — Chrome ve uzantı açık mı?"}`);
  }
  return r.cevap;
}

// Uzantı cevabı ok:false ise anlamlı hata metni.
function cevapOk(c, ne) {
  if (c && c.ok) return c;
  const e = new Error(`${ne}: ${(c && c.hata) || "bilinmeyen hata"}`);
  e.cevap = c;
  throw e;
}

const sira = (n, ad = "sira") => {
  const v = Number(n);
  if (!Number.isInteger(v) || v < 1) throw new Error(`${ad} 1'den başlayan tam sayı olmalı`);
  return v - 1;
};

// "1-40,55" → [0..39, 54] (0 tabanlı, sıralı, tekrarsız). toplam verilirse dışı reddedilir.
// Toplu kare yenileme: tek gorselDegistirToplu komutu; uzantı kareleri 3'erli gruplarla üretir.
// Bitişi iş durumundan izler (GORSEL_DEGISTIRME'den çıkınca) ve son_yeniden_uretim raporunu döner.
let degistirYoklamaMs = 10000; // test kancası: _degistirYoklamaAyarla

// İşi okur; akış freni çekiliyse BİR KEZ bırakır (bekle ile aynı kural). Uzantı yeniden yüklenince
// (Chrome açılışı, sürüm güncellemesi) fren çekili gelir: yarıda kalan kare yenilemesi ilerlemez,
// yeni istek "meşgul" alır ve eskiden 3 dk sonra pes ediliyordu (2026-10-22: iş GORSEL_DEGISTIRME'de
// takıldı, toplu yenileme "çalışmıyor" göründü).
async function degistirIsOku(h, isId, fren) {
  const c = cevapOk(await komut(h, { tip: "mcpIs", id: isId }), "gorsel_degistir");
  fren.duraklatildi = !!c.duraklatildi;
  if (c.duraklatildi && !fren.birakildi) {
    fren.birakildi = true;
    try { cevapOk(await komut(h, { tip: "tik" }), "ilerlet"); } catch (e) { /* bekleme sürer; sonuçta raporlanır */ }
  }
  return c.is;
}

// Yenileme isteğini kuyruğa alır. Süren adım bitene kadar uzantı "meşgul" der: normalde 3 dk,
// önceki bir kare yenilemesi sürüyorsa (grup başı ~6 dk) 15 dk beklenir. Kesin ret beklenmez.
async function degistirKuyrugaAl(h, isId, mesaj, fren) {
  let son = Date.now() + 3 * 60 * 1000, uzatildi = false;
  for (;;) {
    const c = await komut(h, mesaj);
    if (c && c.ok) return { kabul: c };
    const hata = String((c && c.hata) || "kuyruğa alınamadı");
    if (!/mesgul|meşgul|hazir degil|hazır değil|GORSEL_DEGISTIRME/i.test(hata) || /henüz üretilmemiş/.test(hata)) return { hata };
    const is = await degistirIsOku(h, isId, fren);
    if (!uzatildi && is && is.durum === "GORSEL_DEGISTIRME") { son = Date.now() + 15 * 60 * 1000; uzatildi = true; }
    if (Date.now() >= son) {
      return { hata: (uzatildi ? "önceki kare yenilemesi 15 dk içinde bitmedi" : "akış 3 dk boyunca meşgul kaldı")
        + (fren.duraklatildi ? " (akış DURAKLATILMIŞ; otomatik ilerletme işe yaramadı — Chrome/uzantıyı kontrol et)" : "") };
    }
    await uyu(degistirYoklamaMs);
  }
}

// İş GORSEL_DEGISTIRME'den çıkana kadar bekler (en fazla sonMs). Döner: son okunan iş.
async function degistirBitisiBekle(h, isId, sonMs, fren) {
  const son = Date.now() + sonMs;
  let is = null;
  while (Date.now() < son) {
    await uyu(degistirYoklamaMs);
    is = await degistirIsOku(h, isId, fren);
    if (is.durum !== "GORSEL_DEGISTIRME") break;
  }
  return is;
}

async function topluYenile(h, isId, indeksler, bekle) {
  const tum = indeksler.map((i) => i + 1);
  const fren = { birakildi: false, duraklatildi: false };
  const { kabul, hata } = await degistirKuyrugaAl(h, isId, { tip: "gorselDegistirToplu", id: isId, indeksler }, fren);
  const ilerletildi = fren.birakildi || undefined;
  if (!kabul) return { yenilenen: [], kalan: tum, hata, otomatik_ilerletildi: ilerletildi, not: "Hiçbir kare gönderilmedi; sebebi giderip tekrar çağır." };
  if (!bekle) return { kuyruga_alinan: tum, otomatik_ilerletildi: ilerletildi, not: "Kareler 3'erli gruplarla üretiliyor; ilerleme için is_detay → son_yeniden_uretim (sirada / yenilenen)." };
  // Grup başı en fazla ~6 dk (üretim + indirme) + pay.
  const is = await degistirBitisiBekle(h, isId, (Math.ceil(indeksler.length / 3) * 6 + 3) * 60 * 1000, fren);
  const r = (is && is.son_yeniden_uretim && is.son_yeniden_uretim.istek === kabul.istek) ? is.son_yeniden_uretim : null;
  const yenilenen = r ? r.yenilenen : [];
  if (!is || is.durum === "GORSEL_DEGISTIRME") {
    return { yenilenen, kalan: r && r.sirada ? r.sirada : tum.filter((x) => !yenilenen.includes(x)),
      hata: "süre doldu, iş hâlâ GORSEL_DEGISTIRME'de" + (fren.duraklatildi ? " (akış DURAKLATILMIŞ)" : ""),
      not: fren.duraklatildi ? "Akış duraklatılmış: ilerlet çağır, sonra is_detay (son_yeniden_uretim) ile izle." : "Akış sürüyor; bekle ya da is_detay (son_yeniden_uretim) ile izle, tekrar çağırma." };
  }
  if (is.durum === "HATA") {
    return { yenilenen, kalan: tum.filter((x) => !yenilenen.includes(x)), hata: is.hata || "iş HATA'ya düştü", otomatik_ilerletildi: fren.birakildi || undefined,
      not: is.flow_belirsiz ? "Flow sonucu belirsiz: ÖNCE flow_kurtar, sonra yeniden_dene; kalan kareleri ondan sonra tekrar çağır." : "Sebebi giderip kalanlar için tekrar çağır." };
  }
  if (r && r.hata) {
    return { yenilenen, kalan: r.kalan, hata: r.hata, otomatik_ilerletildi: fren.birakildi || undefined,
      not: /olağan|unusual|UNUSUAL/i.test(r.hata) ? "Flow 'olağan dışı etkinlik' reddi: ~5 dk bekle, kalan kareleri tekrar çağır."
        : /reddedildi|üretmedi|FLOW_RED/i.test(r.hata) ? "Flow promptu reddetti: o karenin promptunu duzenle ile yumuşat, kalanları tekrar çağır." : "Kalanlar için sebebi giderip tekrar çağır." };
  }
  return { yenilenen, otomatik_ilerletildi: fren.birakildi || undefined, not: "Hepsi yenilendi; gorselleri_kaydet ile kontrol et." };
}

function araligiCoz(metin, toplam = Infinity) {
  if (Array.isArray(metin)) metin = metin.join(",");
  const out = new Set();
  for (const parca of String(metin || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const m = parca.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error(`aralık anlaşılamadı: "${parca}" (örnek: "1-40,55")`);
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    if (a < 1 || b < a || b > toplam) throw new Error(`aralık geçersiz: "${parca}" (1-${toplam})`);
    // Üst sınır bilinmiyorken "1-9999999999" senkron döngüyle stdio sunucusunu kilitliyordu.
    if (b - a > 2000) throw new Error(`aralık çok geniş: "${parca}" (en fazla 2000 kare)`);
    for (let i = a; i <= b; i++) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

// is_detay alanları. Senaryo (~27 bin) ve promptlar (~77 bin karakter) yalnız istenince gelir:
// hepsi birden tek cevapta araç sınırını aşıyordu.
const DETAY_ALANLARI = {
  konu_onerileri: ["konu_onerileri"],
  baslik_onerileri: ["baslik_onerileri"],
  baslik_paketleri: ["baslik_paketleri"],
  senaryo: ["senaryo"],
  kalite_raporu: ["kalite_raporu", "kalite_karari"],
  gorsel_promptlar: ["gorsel_promptlar"],
  gorsel_kontrol: ["gorsel_kontrol", "render_disi_kareler"],
  aciklama: ["aciklama"],
  video: ["altyazi_stili", "video_health"],
};
const OZET_ALANLARI = ["external_ai", "external_ai_wait", "id", "baslik", "durum", "karar", "hata", "hata_durum", "test", "gorsel", "render", "final_video", "guncellendi", "secilen_konu", "flow_belirsiz", "gorsel_carpan", "shorts_hata", "shorts_taslaklari"];

function detaySuz(is, alanlar, promptAraligi) {
  const out = {};
  for (const k of OZET_ALANLARI) if (is[k] !== undefined) out[k] = is[k];
  out.senaryo_kelime = is.senaryo_kelime;
  out.senaryo_karakter = is.senaryo ? String(is.senaryo).length : 0;
  out.gorsel_prompt_sayisi = (is.gorsel_promptlar || []).length;
  const secilen = alanlar && alanlar.length ? alanlar
    : Object.keys(DETAY_ALANLARI).filter((a) => a !== "senaryo" && a !== "gorsel_promptlar");
  for (const ad of secilen) {
    const karsilik = DETAY_ALANLARI[ad];
    if (!karsilik) throw new Error(`bilinmeyen alan: ${ad} — geçerli: ${Object.keys(DETAY_ALANLARI).join(", ")}`);
    for (const k of karsilik) if (is[k] !== undefined) out[k] = is[k];
  }
  if (out.gorsel_promptlar && promptAraligi) {
    const idx = araligiCoz(promptAraligi, out.gorsel_promptlar.length);
    out.gorsel_promptlar = idx.map((i) => is.gorsel_promptlar[i]);
  }
  if (!alanlar || !alanlar.length) out.not = "senaryo ve gorsel_promptlar varsayılan olarak gelmez; alanlar: [\"senaryo\"] / [\"gorsel_promptlar\"] (+ prompt_araligi: \"1-40\") ile iste.";
  return out;
}

// Ayet kontrolü: senaryodaki alıntıları kanalın kendi İncil metniyle (kanallar/<kanal>/kaynak/
// ayet-kontrol.json) karşılaştırır — kalite raporu yapay zekânın bilgisinden çalıştığı için bu
// adım gerçek metne dayanan ikinci denetim. Rapor iş klasörüne 02e-ayet-kontrol.txt olarak yazılır.
function ayetKontrolu(is) {
  if (!is || !is.kanal || !is.senaryo) return null;
  const kanalKaynak = path.join(REPO_KOK, "kanallar", is.kanal, "kaynak", "ayet-kontrol.json");
  if (!fs.existsSync(kanalKaynak)) return null;
  const { execFileSync } = require("child_process");
  const gecici = path.join(require("os").tmpdir(), `ayet-kontrol-${process.pid}-${Date.now()}.txt`);
  const isKlasoru = is.is_klasoru ? path.join(REPO_KOK, "kanallar", is.kanal, "isler", is.is_klasoru) : null;
  try {
    fs.writeFileSync(gecici, String(is.senaryo), "utf8");
    const arg = ["-I", path.join(REPO_KOK, "kanallar", "araclar", "ayet-kontrol.py"), gecici, "--kanal", is.kanal];
    if (isKlasoru && fs.existsSync(isKlasoru)) arg.push("--rapor", path.join(isKlasoru, "02e-ayet-kontrol.txt"));
    const cikti = execFileSync("python", arg, { encoding: "utf8", timeout: 60000, windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    const satirlar = cikti.split(/\r?\n/);
    return {
      ozet: (satirlar.find((s) => s.startsWith("Özet:")) || "").trim(),
      sorunlar: satirlar.filter((s) => /^\[(KRİTİK|UYARI)\]/.test(s)).slice(0, 40),
      not: "Gerçek metne karşı denetim. KRİTİK satırları kalite raporuyla birlikte duzenle 'degistir' ile düzelt; UYARI'ları göz at.",
    };
  } catch (e) {
    return { hata: String(e.message || e).slice(0, 300) };
  } finally {
    try { fs.unlinkSync(gecici); } catch {}
  }
}

// GenAIPro kredisi yetiyor mu. Seslendirme senaryonun karakter sayısı kadar kredi harcıyor
// (Lot: ~25 bin). Test işleri yerel TTS kullanır, kredi harcamaz.
// Kanal yerel TTS kullanıyorsa (ayarlar.json yerelTts.aktif) GenAIPro kredisi gerekmez.
function yerelTtsAktif(kanalAd) {
  try {
    if (!kanalAd || !/^[a-z0-9][a-z0-9._-]{0,64}$/.test(String(kanalAd))) return false;
    const a = JSON.parse(fs.readFileSync(path.join(REPO_KOK, "kanallar", kanalAd, "ayarlar.json"), "utf8"));
    return !!(a && a.yerelTts && a.yerelTts.aktif);
  } catch (e) { return false; }
}

async function sesKredisiYeterMi(h, is) {
  if (is.test) return { yeter: true };
  if (yerelTtsAktif(is.kanal)) return { yeter: true, yerel: true };
  const ihtiyac = Math.ceil((Number(is.senaryo_karakter) || 0) * 1.05);
  const c = await komut(h, { tip: "kredi" }, 3 * 60 * 1000);
  // Okunamadı ≠ yetersiz: uyuyan sekme / geçici ağ hatası onayı "kredi yükle" talimatıyla durdurmamalı.
  if (!c || !c.ok) return { yeter: false, okunamadi: true, sebep: `GenAIPro kredisi okunamadı (${(c && c.hata) || "cevap yok"})`, ihtiyac };
  const kalan = Number(c.kalan) || 0;
  return { yeter: kalan >= ihtiyac, kalan, ihtiyac, sebep: kalan >= ihtiyac ? undefined : `GenAIPro kredisi yetersiz: kalan ${kalan}, gereken ~${ihtiyac}` };
}

// --- Araçlar ---------------------------------------------------------------------------------

const KANAL = { kanal: { type: "string", description: "Kanal klasör adı ya da yardımcı portu. Tek kanal açıksa gerekmez." } };
const IS = { is_id: { type: "string", description: "İşin kimliği (isler aracından)." } };

const ARACLAR = [
  {
    name: "kanallar",
    description: "Açık YT Pipeline kanallarını (yerel yardımcıları) ve uzantının en son ne zaman bağlandığını listeler.",
    inputSchema: { type: "object", properties: {} },
    async calistir() {
      const liste = await yardimcilar();
      if (!liste.length) return "Çalışan yardımcı yok. Kanalın start.bat'ını aç.";
      return liste.map(({ anahtar, ...x }) => x);
    },
  },
  {
    name: "isler",
    description: "Kanaldaki video işlerinin özeti: durum, 'karar' (işin şu an beklediği karar: konu_sec, kalite_karari, baslik_sec, prompt_onayi, gorsel_onayi, video_onayi, hata, capcut_export, tamam; null = akış kendisi ilerliyor), görsel ilerlemesi. Takip ederken sadece_aktif: true kullan; bitmiş (TAMAM/IPTAL) işler gelmez.",
    inputSchema: { type: "object", properties: { ...KANAL,
      sadece_aktif: { type: "boolean", description: "true: yalnız süren ve karar bekleyen işler (TAMAM/IPTAL dışarıda). Varsayılan false: tümü." } } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const isler = cevapOk(await komut(h, { tip: "mcpIsler" }), "isler").isler;
      if (!a.sadece_aktif) return isler;
      const aktif = isler.filter((i) => !["TAMAM", "IPTAL"].includes(i.durum));
      return { adet: aktif.length, bitmis: isler.length - aktif.length, isler: aktif };
    },
  },
  {
    name: "is_detay",
    description: "Bir işin karar için gereken içeriği. Varsayılan: özet + konu/başlık önerileri, paketler, kalite raporu, prompt kontrolü, açıklama. Senaryo ve görsel promptları BÜYÜK; yalnız alanlar ile istenince gelir (promptlar için prompt_araligi ile parça parça).",
    inputSchema: { type: "object", properties: { ...IS,
      alanlar: { type: "array", items: { type: "string", enum: ["konu_onerileri", "baslik_onerileri", "baslik_paketleri", "senaryo", "kalite_raporu", "gorsel_promptlar", "gorsel_kontrol", "aciklama", "video"] },
        description: "Yalnız bu alanlar (özet her zaman gelir)." },
      prompt_araligi: { type: "string", description: "gorsel_promptlar için 1'den başlayan aralık, örn. \"1-40\" ya da \"12,40-45\"." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "is_detay").is;
      const out = detaySuz(is, a.alanlar, a.prompt_araligi);
      if (!(a.alanlar && a.alanlar.length) || a.alanlar.includes("kalite_raporu")) {
        const ak = ayetKontrolu(is);
        if (ak) out.ayet_kontrolu = ak;
      }
      return out;
    },
  },
  {
    name: "akis_kaydi",
    description: "Uzantının akış kaydının son satırları (isteğe bağlı tek iş için). Hata teşhisinde kullan.",
    inputSchema: { type: "object", properties: { ...IS, adet: { type: "integer", description: "Satır sayısı (varsayılan 40, en fazla 200)." }, ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpLoglar", id: a.is_id || null, adet: a.adet }), "akis_kaydi").satirlar.join("\n");
    },
  },
  {
    name: "bekle",
    description: "İş bir karar noktasına (konu_sec, kalite_karari, baslik_sec, prompt_onayi, gorsel_onayi, video_onayi, hata, capcut_export, tamam) gelene kadar bekler. Akış saatler sürebilir: zaman aşımında 'karar: null' döner, tekrar çağır.",
    inputSchema: { type: "object", properties: { ...IS,
      en_fazla_dk: { type: "number", description: "En fazla bekleme (dk, varsayılan 8, en fazla 25)." },
      atla_karar: { type: "string", description: "Az önce geçilen karar noktası (ör. gorsel_onayi): depo henüz güncellenmediyse ilk 2 dk bu karar yok sayılır." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const bitis = Date.now() + Math.min(25, Math.max(0.5, Number(a.en_fazla_dk) || 8)) * 60000;
      const atlaBitis = Date.now() + 2 * 60000;
      let is = null;
      let duraklatildi = false;
      let otomatikIlerletildi = false;
      for (;;) {
        const c = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "bekle");
        is = c.is; duraklatildi = !!c.duraklatildi;
        const bayatKarar = a.atla_karar && is.karar === a.atla_karar && Date.now() < atlaBitis;
        if (is.karar && !bayatKarar) break;
        // Chrome yeniden açılınca uzantı akışı duraklatıyor (yasam.duraklat); her seferinde Claude'un
        // ilerlet çağırması gerekiyordu. Bir kez kendimiz ilerletip beklemeye devam ediyoruz.
        if (duraklatildi && !otomatikIlerletildi) {
          otomatikIlerletildi = true;
          try { cevapOk(await komut(h, { tip: "tik" }), "bekle/ilerlet"); } catch (e) { break; }
          await uyu(5000);
          continue;
        }
        if (duraklatildi) break;
        // Akış bu işe dokunmuyorsa (takildi) beklemek boşuna: sebebiyle dön.
        if (is.takildi) break;
        if (Date.now() + 20000 > bitis) break;
        await uyu(20000);
      }
      const kayit = cevapOk(await komut(h, { tip: "mcpLoglar", id: a.is_id, adet: 8 }), "bekle").satirlar;
      const { id, baslik, durum, karar, hata, gorsel, render, final_video } = is;
      const not = karar ? undefined
        : is.takildi && !duraklatildi ? "İş TAKILDI: " + is.takildi.sebep + ". akis_kaydi ile bak; ilerlet çağır, op izi varsa iş HATA'ya düşer → flow_kurtar / yeniden_dene."
        : duraklatildi ? (otomatikIlerletildi ? "Akış DURAKLATILMIŞ; bir kez otomatik ilerletildi ama hâlâ duraklatılmış. Chrome/uzantıyı kontrol et, sonra ilerlet." : "Akış DURAKLATILMIŞ (Chrome/uzantı yeniden açılmış). ilerlet çağır, sonra bekle.")
        : "Henüz karar noktası yok; akış çalışıyor. bekle'yi tekrar çağır.";
      return { id, baslik, durum, karar, duraklatildi: duraklatildi || undefined, otomatik_ilerletildi: otomatikIlerletildi || undefined, takildi: is.takildi || undefined,
        hata, gorsel, render, final_video, not, son_kayitlar: kayit };
    },
  },
  {
    name: "gorselleri_kaydet",
    description: "Üretilmiş kareleri iş klasörüne JPEG olarak yazar ve yollarını döndürür (kanallar/<kanal>/isler/<iş>/gorseller/kare-012.jpg). Görsel onayında kareleri Read ile açıp incele: yanlış yazı/dil, yazım hatası, yanlış sembol, bozuk anatomi. Sorunlu kareyi duzenle (prompt) + gorsel_degistir ile sesten ÖNCE yenilet.",
    inputSchema: { type: "object", properties: { ...IS,
      siralar: { type: "string", description: "1'den başlayan aralık, örn. \"1-40\". Boş = tüm kareler." },
      genislik: { type: "integer", description: "Piksel genişliği (varsayılan 1024; yazı okumak için yeterli)." },
      liste: { type: "boolean", description: "Her dosyanın tam yolunu da döndür (varsayılan hayır; ad kalıbı yeter)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const indeksler = a.siralar ? araligiCoz(a.siralar) : [];
      const c = cevapOk(await komut(h, { tip: "mcpGorselKaydet", id: a.is_id, indeksler, genislik: a.genislik }, 15 * 60 * 1000), "gorselleri_kaydet");
      const dosyalar = c.dosyalar || [];
      const siralar = dosyalar.map((d) => d.sira).sort((x, y) => x - y);
      // 236-269 yolun hepsini listelemek her çağrıda binlerce token yakıyordu: klasör + ad kalıbı yeter.
      return { adet: dosyalar.length, klasor: dosyalar.length ? path.dirname(dosyalar[0].yol) : null,
        ad_kalibi: dosyalar.length ? path.basename(dosyalar[0].yol).replace(/\d{3,4}(?=\.\w+$)/, "NNN") : null,
        siralar: siralar.length ? `${siralar[0]}-${siralar[siralar.length - 1]}` : null,
        ...(a.liste ? { dosyalar: dosyalar.map((d) => d.yol) } : {}),
        eksik_kareler: (c.eksik || []).length ? c.eksik : undefined, hatalar: (c.hatalar || []).length ? c.hatalar : undefined,
        not: dosyalar.length ? "Dosya adı: <klasor>/kare-<3 haneli sıra>.jpg (ör. kare-012.jpg). Tek tek Read ile aç." : undefined };
    },
  },
  {
    name: "yeni_video",
    description: "Yeni video işi açar (dashboard'daki 'Yeni yayın'). Konu verilmezse uzantı 15 konu önerisi üretir ve iş konu_sec kararında durur.",
    inputSchema: { type: "object", properties: {
      konu: { type: "string", description: "İsteğe bağlı sabit konu. Boş = öneri üretilsin." },
      external_ai: { type: "boolean", description: "Claude aboneliği olmadan bütün AI görevlerini MCP veya dosya üzerinden yanıtla." },
      test: { type: "boolean", description: "Test işi: başlık paketi, açıklama ve kalite raporu atlanır (yayınlanmayacak deneme)." },
      ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "konuEkle", konu: String(a.konu || ""), testModu: !!a.test, externalAI: !!a.external_ai }), "yeni_video");
      return { is_id: c.id, kanal: h.kanal, not: "İş açıldı. bekle ile ilk karar noktasını bekle." };
    },
  },
  {
    name: "ai_istekleri",
    description: "Dış AI işlerinin bekleyen gerçek promptlarını, kanal kurallarını ve önceki sohbet bağlamını getirir. Bir işte Claude yerine sen içerik üret. ai_cevap ile gönder. Çıktı biçimini aynen koru.",
    inputSchema: {type:"object",properties:{...IS,...KANAL}},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"externalAiList",id:a.is_id}),"ai_istekleri"); }
  },
  {
    name: "ai_cevap",
    description: "Bekleyen AI isteğine ham model cevabını gönderir ve üretimi devam ettirir. JSON/marker/numaralı satırlar istekteki biçimde olmalı. Yeni görev çıkarsa ai_istekleri ile oku.",
    inputSchema: {type:"object",properties:{key:{type:"string"},answer:{type:"string"},...KANAL},required:["key","answer"]},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"externalAiAnswer",key:a.key,answer:a.answer}),"ai_cevap"); }
  },
  {
    name: "ai_paket",
    description: "Birden çok AI isteğinin cevaplarını tek JSON paketiyle ekle. {version:1,answers:[{key,answer}]}",
    inputSchema:{type:"object",properties:{paket:{type:"object"},...KANAL},required:["paket"]},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"externalAiBatch",paket:a.paket}),"ai_paket"); }
  },
  {
    name: "ai_modu",
    description: "Meşgul olmayan mevcut işte dış AI modunu aç/kapat. Açınca Claude yerine ai_istekleri ve ai_cevap kullanılır.",
    inputSchema:{type:"object",properties:{...IS,enabled:{type:"boolean"},...KANAL},required:["is_id","enabled"]},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"externalAiMode",id:a.is_id,enabled:a.enabled}),"ai_modu"); }
  },
  {
    name: "shorts_yaz",
    description: "Tamamlanmış uzun videodan Shorts taslakları ister. Dış AI modunda ai_istekleri ile taslak ve denetim isteklerini yanıtla; her yanıttan sonra shorts_yaz aracını tekrar çağır. Ardından shorts_is_ac ile alt iş aç.",
    inputSchema: {type:"object",properties:{...IS,adet:{type:"integer"},...KANAL},required:["is_id"]},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"shortsYaz",id:a.is_id,adet:a.adet}),"shorts_yaz"); }
  },
  {
    name: "shorts_is_ac",
    description: "Hazır Shorts taslağından dikey video işi açar; sıra 1'den başlar.",
    inputSchema: {type:"object",properties:{...IS,sira:{type:"integer",minimum:1},...KANAL},required:["is_id","sira"]},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"shortsIsAc",id:a.is_id,sira:Number(a.sira)-1}),"shorts_is_ac"); }
  },
  {
    name: "capa_yenile",
    description: "Mevcut karelerin senaryodan zamanlama çapalarını yeniler. Dış AI modunda istek çıkarsa ai_cevap sonrası bu aracı tekrar çağır.",
    inputSchema: {type:"object",properties:{...IS,...KANAL},required:["is_id"]},
    async calistir(a) { const h=await secici(a.kanal); return cevapOk(await komut(h,{tip:"gorselCapaYenile",id:a.is_id}),"capa_yenile"); }
  },
  {
    name: "konu_sec",
    description: "15 konu önerisinden birini seçer (sira 1-15, is_detay'daki konu_onerileri). Senaryo üretimi başlar.",
    inputSchema: { type: "object", properties: { ...IS, sira: { type: "integer" }, ...KANAL }, required: ["is_id", "sira"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "konuSec", id: a.is_id, indeks: sira(a.sira) }), "konu_sec");
      return "Konu seçildi; araştırma ve senaryo başladı.";
    },
  },
  {
    name: "konu_yenile",
    description: "Konu önerilerini beğenmediysen 15 yeni öneri ürettirir.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "konuYenile", id: a.is_id }, 10 * 60 * 1000), "konu_yenile");
      return "Yeni öneriler hazır; is_detay ile oku.";
    },
  },
  {
    name: "kalite_karari",
    description: "Kalite raporu kapısı: 'devam' raporu kabul eder; 'duzelt' bulguları senaryo sağlayıcısına gönderip senaryoyu yeniden yazdırır.",
    inputSchema: { type: "object", properties: { ...IS, karar: { type: "string", enum: ["devam", "duzelt"] }, ...KANAL }, required: ["is_id", "karar"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const tip = a.karar === "duzelt" ? "geminiDuzelt" : "geminiOnayla";
      cevapOk(await komut(h, { tip, id: a.is_id }), "kalite_karari");
      return a.karar === "duzelt" ? "Senaryo düzeltmeye gönderildi." : "Rapor kabul edildi; akış devam ediyor.";
    },
  },
  {
    name: "baslik_sec",
    description: "Başlık önerilerinden TAM 3 tanesini seçer; VERİLEN SIRA korunur: siralar[0] = A, [1] = B, [2] = C (1'den başlayan numaralar, is_detay'daki baslik_onerileri). a_basligi verilirse A başlığı olarak bu serbest metin kullanılır (öneri yerine kendi karşı-çerçeveli başlığın).",
    inputSchema: { type: "object", properties: { ...IS,
      siralar: { type: "array", items: { type: "integer" }, minItems: 3, maxItems: 3, description: "[A, B, C] sırasıyla öneri numaraları." },
      a_basligi: { type: "string", description: "İsteğe bağlı: A başlığının metni (siralar[0] yerine geçer). Kapak yazılarını da değiştirmek için a_kapak1 / a_kapak2." },
      a_kapak1: { type: "string", description: "İsteğe bağlı: A paketinin 1. kapak yazısı (verilmezse siralar[0] önerisinden kalır)." },
      a_kapak2: { type: "string", description: "İsteğe bağlı: A paketinin 2. kapak yazısı." },
      ...KANAL }, required: ["is_id", "siralar"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const indeksler = (a.siralar || []).map((n) => sira(n, "siralar"));
      const mesaj = { tip: "baslikSec", id: a.is_id, indeksler };
      if (String(a.a_basligi || "").trim()) mesaj.aBasligi = String(a.a_basligi).trim();
      if (String(a.a_kapak1 || "").trim()) mesaj.aKapak1 = String(a.a_kapak1).trim();
      if (String(a.a_kapak2 || "").trim()) mesaj.aKapak2 = String(a.a_kapak2).trim();
      cevapOk(await komut(h, mesaj), "baslik_sec");
      const ek = [mesaj.aBasligi ? "serbest başlık" : "", mesaj.aKapak1 || mesaj.aKapak2 ? "serbest kapak yazısı" : ""].filter(Boolean).join(" + ");
      return `Başlıklar seçildi (A=${indeksler[0] + 1}${ek ? " → " + ek : ""}, B=${indeksler[1] + 1}, C=${indeksler[2] + 1}); görsel promptlarına geçiliyor.`;
    },
  },
  {
    name: "duzenle",
    description: "İş içeriğini değiştirir (duzenle.json ile aynı biçim ve kurallar, sonuç anında döner). Örnek: {\"gorsel_promptlar\": {\"12\": \"yeni prompt\"}}, {\"degistir\": [{\"alan\": \"senaryo\", \"eski\": \"tam bir kez geçen parça\", \"yeni\": \"...\"}]}, {\"baslik\": \"...\"}, {\"aciklama\": \"...\"}, \"not\": \"neden\". Prompt değiştirilen kare varsayılan olarak BAYAT olur (yeniden üretilmesi gerekir); kareyi eski hâliyle tutacaksan \"bayat_isaretleme\": false ekle. Ayrıntı: kanallar/OKUBENI.md 'Claude ile düzenleme'.",
    inputSchema: { type: "object", properties: { ...IS, degisiklikler: { type: "object", description: "duzenle.json içeriği." }, ...KANAL }, required: ["is_id", "degisiklikler"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpDuzenle", id: a.is_id, icerik: a.degisiklikler }), "duzenle");
    },
  },
  {
    name: "artifact_kurtar",
    description: "Bayat (stale) işaretli ama IndexedDB'de kaydı duran kareleri KREDİSİZ onarır: kare mevcut promptun ürünü sayılır, render 'images[i] stale' engelinden kurtulur. Promptu düzeltip kareyi eski hâliyle bırakmaya karar verince kullan.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = await komut(h, { tip: "artifactKurtar", id: a.is_id }, 3 * 60 * 1000);
      if (c && c.ok) return { onarilan: (c.onarilanlar || []).length, not: "Render artık engellenmez." };
      return { onarilan: (c && c.onarilanlar || []).length, eksik_kareler: (c && c.eksikler || []).map((i) => i + 1), hata: (c && c.hata) || "onarılamadı" };
    },
  },
  {
    name: "onayla",
    description: "Onay kapısını geçer: prompt_onayi (Flow görsel üretimi başlar — KREDİ), gorsel_onayi (seslendirme başlar — GenAIPro KREDİSİ), video_onayi (render başlar). gorsel_onayi'nda GenAIPro kredisi senaryoya yetmiyorsa onaylamaz. Prompt kontrolü 'yasak' bulduysa reddeder; düzeltemiyorsan kontrol_ragmen: true ile geç.",
    inputSchema: { type: "object", properties: { ...IS,
      kontrol_ragmen: { type: "boolean", description: "Prompt kontrolü engeline rağmen onayla." },
      kredi_ragmen: { type: "boolean", description: "Kredi kontrolünü atla. YALNIZ kullanıcı açıkça isterse." },
      altyazi_stili: { type: "object", description: "Yalnız video_onayi: {preset, animation, mode, fontSize, primaryColour, kapali}. Verilmezse işin mevcut stili kullanılır." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      // Ses kapısı: kredi yetmezse seslendirme yarıda kalır ve kredi boşa gider — önce bak.
      const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "onayla").is;
      if (is.karar === "gorsel_onayi" && !a.kredi_ragmen) {
        const k = await sesKredisiYeterMi(h, { ...is, senaryo_karakter: is.senaryo ? String(is.senaryo).length : 0 });
        if (!k.yeter && k.okunamadi) {
          return { onaylandi: false, kredi_uyarisi: k.sebep, gereken: k.ihtiyac,
            not: "Kredi okunamadı (geçici olabilir). kredi aracıyla tekrar dene; okunursa onayla'yı tekrar çağır, hâlâ okunamıyorsa kredi_ragmen: true ile onayla." };
        }
        if (!k.yeter) {
          return { onaylandi: false, kredi_engeli: k.sebep, kalan: k.kalan, gereken: k.ihtiyac,
            not: "Onaylama. Kullanıcıya GenAIPro kredisi yüklemesini söyle; yüklenince onayla'yı tekrar çağır." };
        }
      }
      const mesaj = { tip: "onayVer", id: a.is_id, medyaStratejisi: { mod: "full_flow" } };
      if (a.kontrol_ragmen) mesaj.kontrolRagmen = true;
      if (a.altyazi_stili && typeof a.altyazi_stili === "object") mesaj.altyaziStili = a.altyazi_stili;
      const c = await komut(h, mesaj);
      if (c && !c.ok && c.kontrolEngel) {
        return { onaylandi: false, kontrol_engeli: c.hata, not: "Sorunlu promptları duzenle ile düzelt ve tekrar onayla; düzeltilemiyorsa kontrol_ragmen: true." };
      }
      cevapOk(c, "onayla");
      // Onaydan hemen sonra depo hâlâ eski durumu gösteriyor (geçiş sonraki tikte): hemen çağrılan
      // bekle aynı karar noktasını geri veriyordu. Durum değişene kadar (≤90 sn) burada beklenir.
      const oncekiKarar = is.karar;
      let yeni = null;
      for (let d = 0; d < onayBekleme.tur; d++) {
        await uyu(onayBekleme.aralikMs);
        const s = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "onayla").is;
        if (s.karar !== oncekiKarar || s.durum !== is.durum) { yeni = s; break; }
      }
      const gecis = yeni ? ` Durum: ${yeni.durum}${yeni.karar ? ` (karar: ${yeni.karar})` : ""}.` : " Durum henüz değişmedi; bekle(atla_karar: \"" + oncekiKarar + "\") ile izle.";
      return (c.yenidenSes ? "Aktif kelime altyazısı için altyazı yeniden çekiliyor (kredi harcanmaz)." : "Onaylandı; akış devam ediyor.") + gecis;
    },
  },
  {
    name: "yeniden_dene",
    description: "HATA'daki işi kaldığı yerden yeniden dener. Flow sonucu belirsizse (flow_belirsiz) ÖNCE flow_kurtar çağır: aday bulunursa flow_uretilen_media_id ile bağla (kredisiz); bulunmazsa flow_uretimi_yok_onayi: true — bekleyen prompt yeniden gönderilir, bir kare fazladan kredi harcanabilir.",
    inputSchema: { type: "object", properties: { ...IS, flow_uretimi_yok_onayi: { type: "boolean" },
      flow_uretilen_media_id: { type: "string", description: "flow_kurtar'ın döndürdüğü mediaId: üretilmiş kare krediye gitmeden bağlanır." }, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const mesaj = { tip: "yenidenDene", id: a.is_id };
      if (a.flow_uretilen_media_id) { mesaj.flowUretilenMediaId = String(a.flow_uretilen_media_id); mesaj.flowUretilenOnayi = true; }
      else if (a.flow_uretimi_yok_onayi) mesaj.flowUretimiYokOnayi = true;
      cevapOk(await komut(h, mesaj), "yeniden_dene");
      return "Yeniden deneniyor.";
    },
  },
  {
    name: "aciklama_yenile",
    description: "YouTube açıklamasını ve bölümleri yeniden üretir (Claude, kredisiz); ses, altyazı ve montaj projesine dokunmaz. Açıklama üretilemeyip iş açıklamasız ONAY_BEKLIYOR_VIDEO'ya geçtiyse ya da açıklama beğenilmediyse. Ses ve altyazı hazır olmalı; iş bitince ONAY_BEKLIYOR_VIDEO'ya döner.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "artifactYenile", id: a.is_id, dan: "aciklama" }), "aciklama_yenile");
      return "Açıklama yeniden üretiliyor; bekle ile izle (ONAY_BEKLIYOR_VIDEO'ya döner).";
    },
  },
  {
    name: "flow_kurtar",
    description: "flow_belirsiz HATA'sında Flow projesinde bu denemeye ait üretilmiş kare var mı bakar (kredisiz). Bulursa mediaId döner: yeniden_dene'ye flow_uretilen_media_id olarak ver. Bulamazsa yeniden_dene'yi flow_uretimi_yok_onayi: true ile çağır.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = await komut(h, { tip: "flowKurtarmaAdayi", id: a.is_id });
      if (!c || !c.ok) return { bulundu: false, sebep: (c && c.hata) || "cevap yok" };
      return { bulundu: true, mediaId: c.mediaId, caption: c.caption, projectId: c.projectId, adet: c.adet };
    },
  },
  {
    name: "gorsel_degistir",
    description: "Kareleri (mevcut promptlarıyla) Flow'da yeniden üretir — KREDİ. Tek kare: sira; birden çok: siralar \"17-36,40\". Birden çok kare TEK komutla kuyruğa girer ve ana üretim gibi 3'erli gruplarla, gruplar arası beklemeden üretilir. Varsayılan bekle: true — hepsi bitene kadar beklenir; Flow reddi ya da hata gelince akış durur, yenilenen ve kalan kareler raporlanır (reddedilen kareden önce üretilenler uygulanır). ara_ver: true eski yolu açar (kareler tek tek, aralarında 20–40 sn, her grup_boyu karede 60–100 sn).",
    inputSchema: { type: "object", properties: { ...IS,
      sira: { type: "integer", description: "Tek kare (1'den başlar)." },
      siralar: { type: "string", description: "Birden çok kare, aralık: \"17-36,40\"." },
      bekle: { type: "boolean", description: "Bitene kadar bekle (varsayılan true). false: kareler kuyruğa alınır ve hemen döner; ilerleme is_detay → son_yeniden_uretim." },
      ara_ver: { type: "boolean", description: "Varsayılan false (kullanıcı kararı, iki kanalda kapalı). true: kareler tek tek, aralarında rastgele bekleme ile gider (eski yol)." },
      grup_boyu: { type: "integer", description: "Yalnız ara_ver: true ile: kaç karede bir uzun ara verilir (varsayılan 4)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const indeksler = a.siralar ? araligiCoz(a.siralar) : (a.sira != null ? [sira(a.sira)] : []);
      if (!indeksler.length) throw new Error("sira ya da siralar gerekli");
      const bekle = a.bekle !== false;
      const araVer = a.ara_ver === true && indeksler.length > 1;
      if (indeksler.length > 1 && !araVer) return topluYenile(h, a.is_id, indeksler, bekle);
      const grupBoyu = Math.max(1, Math.min(20, Number(a.grup_boyu) || 4));
      const rastgele = (alt, ust) => Math.round((alt + Math.random() * (ust - alt)) * 1000);
      const yenilenen = [], kalan = [];
      let hata = null, toplamAra = 0;
      const fren = { birakildi: false, duraklatildi: false };
      for (let k = 0; k < indeksler.length; k++) {
        const idx = indeksler[k];
        // Ara: önceki kare bittikten sonra, sıradaki gönderilmeden önce. Her grupBoyu karede uzun ara.
        if (araVer && k > 0) {
          const ms = k % grupBoyu === 0 ? rastgele(60, 100) : rastgele(20, 40);
          toplamAra += ms;
          await uyu(ms);
        }
        // Kuyruğa alma: önceki kare bitene kadar uzantı "meşgul" der (fren çekiliyse bir kez bırakılır).
        const alim = await degistirKuyrugaAl(h, a.is_id, { tip: "gorselDegistir", id: a.is_id, indeks: idx }, fren);
        if (!alim.kabul) { hata = `kare ${idx + 1}: ${alim.hata}`; kalan.push(...indeksler.slice(k).map((i) => i + 1)); break; }
        if (!bekle) { yenilenen.push(idx + 1); kalan.push(...indeksler.slice(k + 1).map((i) => i + 1)); return { kuyruga_alinan: idx + 1, kalan: kalan.length ? kalan : undefined, not: "bekle: false — sonrakiler için tekrar çağır." }; }
        // Bitişi bekle: durum GORSEL_DEGISTIRME'den çıkana kadar (en fazla 6 dk).
        const okunan = await degistirBitisiBekle(h, a.is_id, 6 * 60 * 1000, fren);
        const sonuc = okunan && okunan.durum !== "GORSEL_DEGISTIRME" ? okunan : null;
        if (!sonuc) { hata = `kare ${idx + 1}: 6 dakikada bitmedi`; kalan.push(...indeksler.slice(k).map((i) => i + 1)); break; }
        if (sonuc.durum === "HATA" || (sonuc.son_kare_yenileme_hatasi && sonuc.son_kare_yenileme_hatasi.kare === idx + 1)) {
          hata = `kare ${idx + 1}: ${sonuc.hata || (sonuc.son_kare_yenileme_hatasi && sonuc.son_kare_yenileme_hatasi.mesaj) || "yenileme başarısız"}`;
          kalan.push(...indeksler.slice(k).map((i) => i + 1));
          break;
        }
        yenilenen.push(idx + 1);
      }
      return { yenilenen, kalan: kalan.length ? kalan : undefined, hata: hata || undefined,
        ara_sn: araVer ? Math.round(toplamAra / 1000) : undefined, otomatik_ilerletildi: fren.birakildi || undefined,
        not: hata ? (/olağan|unusual|UNUSUAL|reddet/i.test(hata) ? "Flow reddi: hesap/limit sorunu — kalan kareleri daha sonra tekrar dene, kullanıcıya söyle." : "Kalanlar için sebebi giderip tekrar çağır.")
          : "Hepsi yenilendi; gorselleri_kaydet ile kontrol et." };
    },
  },
  {
    name: "gorsel_render_disi",
    description: "Bir kareyi render dışında bırakır ya da (kullan: true) geri alır. sira 1'den başlar.",
    inputSchema: { type: "object", properties: { ...IS, sira: { type: "integer" }, kullan: { type: "boolean" }, ...KANAL }, required: ["is_id", "sira"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "gorselKullanimi", id: a.is_id, indeks: sira(a.sira), kullan: !!a.kullan }), "gorsel_render_disi");
      return a.kullan ? "Kare render'a geri alındı." : "Kare render dışında bırakıldı.";
    },
  },
  {
    name: "kisi_karti",
    description: "Videoya özel GEÇİCİ kişi kartı: kanalın karakterler.json'unda olmayan, bu videoya özgü kişi (John 9'daki kör adam, Müsrif Oğul, Naaman…). Kart o kişinin geçtiği her kişi karesine (A/B/C/E/F) 'X is …' cümlesi olarak eklenir; kişinin olmadığını söyleyen karelere eklenmez. Kart: yaş + saç/sakal RENGİ + ayırt edici kıyafet (ör. 'a thin man of about thirty with short black hair, a short black beard and a torn brown tunic'). Prompt onayında çağır: üretilmemiş karelere hemen uygulanır. Üretilmiş karelere yalnız uretilmislere_de: true ile (o kareler bayat olur → gorsel_degistir ile yenile). Sonraki sahne_ekle'de de kullanılır.",
    inputSchema: { type: "object", properties: { ...IS,
      kisiler: { type: "object", description: "Ad (promptta geçtiği gibi İngilizce: 'the blind man', 'Naaman') → { kart, eslesme?: aynı kişinin öteki anılışları ['the man born blind', 'the beggar'] }." },
      sil: { type: "array", items: { type: "string" }, description: "Kaldırılacak geçici kişi adları." },
      uretilmislere_de: { type: "boolean", description: "Üretilmiş karelerin promptlarına da uygula (bayat işaretlenir)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "mcpKisiKarti", id: a.is_id, kisiler: a.kisiler && typeof a.kisiler === "object" ? a.kisiler : {},
        sil: Array.isArray(a.sil) ? a.sil.map(String) : [], uretilmislereDe: !!a.uretilmislere_de }), "kisi_karti");
      return { kisiler: c.kisiler, uygulanan_kare: c.uygulanan_kare, uretilmis_kareler: c.uretilmis_kareler.length ? c.uretilmis_kareler : undefined,
        not: c.uretilmis_kareler.length ? "Bu kişi üretilmiş karelerde de geçiyor: istersen uretilmislere_de: true ile tekrar çağır, sonra gorsel_degistir ile o kareleri yenile." : undefined };
    },
  },
  {
    name: "sahne_ekle",
    description: "Görseller üretildikten sonra senaryoya uygun yeni sahneler ekletir (KREDİ). adet 1-20.",
    inputSchema: { type: "object", properties: { ...IS, adet: { type: "integer" }, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "gorselPromptEkle", id: a.is_id, adet: Number(a.adet) || 10 }), "sahne_ekle");
      return "Ek sahneler kuyruğa alındı.";
    },
  },
  {
    name: "adima_don",
    description: "İşi önceki bir adıma döndürür. Hedefler: ONAY_BEKLIYOR_KONU, SENARYO_YAZILIYOR, GEMINI_KONTROL, BASLIK_VE_PAKET, GORSEL_PROMPT, FLOW_URETIM (KREDİ), SESLENDIRME (KREDİ), ONAY_BEKLIYOR_VIDEO (altyazı seç + yeniden render), FFMPEG_MONTAJ.",
    inputSchema: { type: "object", properties: { ...IS, hedef: { type: "string" }, ...KANAL }, required: ["is_id", "hedef"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "adimaDon", id: a.is_id, hedef: String(a.hedef) }), "adima_don");
      return `İş ${a.hedef} adımına döndü (maliyet: ${c.maliyet || "?"}).`;
    },
  },
  {
    name: "ilerlet",
    description: "Akışı hemen ilerletir (dashboard'daki 'Akışı şimdi ilerlet'; duraklatılmış akışı da sürdürür).",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      cevapOk(await komut(h, { tip: "tik" }), "ilerlet");
      return "Akış ilerletildi.";
    },
  },
  {
    name: "analiz",
    description: "Kanalın YouTube verisi (YouTube Analytics/Data/Reporting API, yalnız okuma; anahtar dönmez). tur: videolar (videolar: görüntüleme, izlenme, ort. izlenme, abone, gösterim, CTR) · video (tek video özeti) · tutma (100 noktalık eğri, 0:30/1:00/%25/%50/%75'te kalan, en dik 5 düşüş — işin kelime zamanlarıyla cümleye eşlenir) · trafik (kaynaklar; video_id ile öneren videolar ve aramalar) · gunluk (gün gün) · kitle (yaş, cinsiyet, cihaz, ülke, abone payı). Gösterim/CTR Reporting API'den 1-2 gün geriden gelir; A/B testi, Studio'nun 'normalden %X' karşılaştırması ve ilk saatlerin canlı verisi API'de YOK (Studio). Aynı sorgu 10 dk önbellekte (taze: true ile atlanır).",
    inputSchema: { type: "object", properties: {
      tur: { type: "string", enum: ["videolar", "video", "tutma", "trafik", "gunluk", "kitle"] },
      video_id: { type: "string", description: "YouTube video kimliği (11 karakter). video ve tutma için şart; trafik/gunluk/kitle'de verilirse o videoyla sınırlanır." },
      pencere: { type: "string", description: "Son N gün: '7d', '28d' (varsayılan), '90d', '365d'. tutma pencereyi yok sayar (videonun ömrü)." },
      taze: { type: "boolean", description: "Önbelleği atla." },
      ...KANAL }, required: ["tur"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = await komut(h, { tip: "mcpAnaliz", tur: String(a.tur || ""), videoId: a.video_id ? String(a.video_id) : undefined,
        pencere: a.pencere ? String(a.pencere) : undefined, taze: !!a.taze }, 4 * 60 * 1000);
      return cevapOk(c, "analiz").sonuc;
    },
  },
  {
    name: "profil_yenile",
    description: "Diskteki kanal profilini (promptlar/*.txt, ayarlar.json, policies/*.md) uzantıya yeniden yükler; yeni işler bunu kullanır. is_id verilirse o işin sabitlenmiş profili de güncellenir: SONRAKİ adımlar yeni kuralları kullanır, bitmiş adımlar yeniden çalışmaz. İş o an bir adım çalıştırıyorsa reddedilir (bekle, tekrar dene). Shorts işlerinde iş profili güncellenmez.",
    inputSchema: { type: "object", properties: { is_id: { type: "string", description: "İsteğe bağlı: profili güncellenecek iş." }, ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const mesaj = { tip: "mcpProfilYenile" };
      if (a.is_id) mesaj.id = String(a.is_id);
      return cevapOk(await komut(h, mesaj), "profil_yenile");
    },
  },
  {
    name: "draft_zamanlama",
    description: "CapCut draft'ında her karenin başlangıcını, çapa cümlesinin seslendirmede söylendiği anla karşılaştırır (4,5 sn alt sınır ve satır başına yapışma kaymaları). uygula: false = yalnız rapor; uygula: true = bulunan her çapanın karesini tam söylendiği saniyeye çeker (varsayılan eşik 0; draft dosyalarının ilk hali .eski olarak saklanır). Yazmadan önce proje CapCut'ta AÇIK OLMAMALI.",
    inputSchema: { type: "object", properties: { ...IS,
      uygula: { type: "boolean", description: "Düzeltmeyi draft'a yaz (varsayılan: hayır, yalnız rapor)." },
      esik: { type: "number", description: "Yalnız bu kadar saniyeden fazla kayan sınırlar düzeltilsin (varsayılan 0 = hepsi)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const is = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "draft_zamanlama").is;
      if (!is.capcut_proje) throw new Error("bu işin CapCut projesi yok (montaj motoru CapCut değil ya da draft henüz kurulmadı)");
      if (!is.kanal || !is.is_klasoru) throw new Error("işin kanal/iş klasörü bilinmiyor");
      const draftDir = path.join(CAPCUT_KOK, is.capcut_proje);
      const isKlasoru = path.join(REPO_KOK, "kanallar", is.kanal, "isler", is.is_klasoru);
      const rapor = zamanlama.denetle({ draftDir, isKlasoru, haric: is.render_disi_indeksler || [],
        esik: Number.isFinite(Number(a.esik)) && a.esik != null ? Math.max(0, Number(a.esik)) : 0, yaz: !!a.uygula });
      const liste = rapor.degisiklikler;
      const dz = rapor.duzeltilemeyen || [];
      const dzNot = dz.length ? ` Eşiği aşan ${dz.length} sınır kıpırdatılamıyor: ` + dz.slice(0, 5).map((x) => `kare ${x.kare} (${x.kayma_sn > 0 ? "+" : ""}${x.kayma_sn} sn, ${x.sebep})`).join("; ") + "." : "";
      const cikisNot = (rapor.cikista_kalan_kareler || []).length ? ` Çıkışta kalan kareler (bitiş ekranının arkasında, draft'ta yok): ${rapor.cikista_kalan_kareler.join(", ")}.` : "";
      return { ...rapor, degisiklikler: liste.slice(0, 40), kisaltildi: liste.length > 40 ? liste.length - 40 : undefined,
        draft: draftDir, uygulandi: !!a.uygula && liste.length > 0,
        not: (a.uygula ? (liste.length ? "Draft yazıldı. Kullanıcı projeyi CapCut'ta açıp (açıksa kapatıp yeniden açıp) kontrol etmeli." : "Düzeltilecek sınır yok.")
          : (liste.length ? "Yalnız rapor. Düzeltmek için uygula: true (proje CapCut'ta kapalıyken)."
            : (rapor.esigi_asan ? "Düzeltilebilecek sınır yok." : "Kayma eşiğin altında; düzeltme gerekmez."))) + dzNot + cikisNot };
    },
  },
  {
    name: "kapak_uret",
    description: "Seçili A/B/C başlık paketleri için kapak görsellerini Flow'da üretir (Flow KREDİSİ harcar), bitince iş klasörüne kapak-A-1.jpg / kapak-B-1.jpg / kapak-C-1.jpg yazar ve yolları döner. Flow kare üretirken çalışmaz (ses/montaj sırasında ya da görsel onayından sonra çağır). Üretilmiş kapakları yeniden üretmeden diske yazmak için sadece_kaydet: true. Kapak kötüyse zorla: true ile yeni set.",
    inputSchema: { type: "object", properties: { ...IS,
      sadece_kaydet: { type: "boolean", description: "Üretme; var olan kapakları iş klasörüne yaz." },
      zorla: { type: "boolean", description: "Önceki üretim belirsiz/tamam olsa da yeni set üret (kredi harcar)." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await secici(a.kanal);
      const kaydet = async () => {
        const c = cevapOk(await komut(h, { tip: "mcpKapakKaydet", id: a.is_id }, 5 * 60 * 1000), "kapak_uret");
        return { durum: c.durum, dosyalar: (c.dosyalar || []).map((d) => ({ paket: d.paket, yol: d.yol })), hatalar: (c.hatalar || []).length ? c.hatalar : undefined,
          not: "Her kapağı Read ile aç: yazı doğru ve okunaklı mı, sahne paketin kapak sahnesine uyuyor mu. Kötüyse zorla: true ile yeniden üret." };
      };
      if (a.sadece_kaydet) return kaydet();
      const b = await komut(h, { tip: "kapakUret", id: a.is_id, zorla: !!a.zorla });
      if (!b || !b.ok) {
        if (b && b.belirsiz) return { uretildi: false, belirsiz: true, hata: b.hata, not: "Flow projesine bakılmalı; yine de üretmek için zorla: true." };
        throw new Error("kapak_uret: " + ((b && b.hata) || "kapak üretimi başlatılamadı"));
      }
      // Üretim + indirme arka planda; durum tamam/hata olana kadar beklenir (≤4 dk).
      let son = null;
      for (let d = 0; d < 48; d++) {
        await uyu(5000);
        const s = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "kapak_uret").is;
        son = s.kapak || null;
        if (son && (son.durum === "tamam" || son.durum === "hata")) break;
      }
      if (!son || son.durum !== "tamam") {
        return { uretildi: son ? son.durum !== "hata" : false, durum: son ? son.durum : null, hata: son && son.hata ? son.hata : undefined,
          not: son && son.durum === "hata" ? "Üretim başarısız; akış kaydına bak, zorla: true ile tekrar." : "Henüz bitmedi; biraz sonra sadece_kaydet: true ile yazdır." };
      }
      return { uretildi: true, ...(await kaydet()) };
    },
  },
  {
    name: "kredi",
    description: "GenAIPro'da kalan seslendirme kredisini sorar (doğrudan API; sekme gerekmez). Seslendirme senaryonun karakter sayısı kadar harcar.",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      return { genaipro_kalan: cevapOk(await komut(h, { tip: "kredi" }, 3 * 60 * 1000), "kredi").kalan };
    },
  },
  {
    name: "saglik_kontrol",
    description: "Sağlayıcıları (Claude, Flow, GenAIPro, yerel yardımcı) kredi harcamadan kontrol eder. Yeni videoya başlamadan önce çalıştırmak iyi olur.",
    inputSchema: { type: "object", properties: { external_ai: { type: "boolean", description: "Dış AI modunda Claude girişini kontrol etme." }, ...KANAL } },
    async calistir(a) {
      const h = await secici(a.kanal);
      const c = cevapOk(await komut(h, { tip: "saglikKontrol", externalAI: !!a.external_ai }, 6 * 60 * 1000), "saglik_kontrol");
      return { tumu_hazir: !!c.tumu, sonuclar: (c.sonuclar || []).map((s) => `${s.ok ? (s.uyari ? "⚠" : "✓") : "✕"} ${s.ad}: ${s.tani || ""}`) };
    },
  },
];

const REHBER = `YT Pipeline: Chrome uzantısının video üretim akışını yönetir (konu → araştırma → senaryo → kalite → başlık paketi → görsel promptları → Flow görselleri → ses → montaj).

"Yeni video oluştur" gibi bir istekte TAM OTOMATİK çalış, kullanıcıya soru sorma:
1. Gerekirse kanallar ile kanalı belirle (tek kanal açıksa gerekmez). Başlamadan saglik_kontrol ve kredi: GenAIPro kredisi bir senaryoya (~25-30 bin) yetmiyorsa kullanıcıya baştan söyle.
2. Claude aboneliği yoksa yeni_video(external_ai:true) kullan. karar ai_cevap olduğunda ai_istekleri(is_id) ile görev ve kanal bağlamını al, cevabı kendin üret, ai_cevap(key,answer) ile teslim et. Sonra bekle döngüsüne dön.\n   yeni_video → is_id al. Sonra döngü: bekle(is_id) → gelen "karar"a göre davran → tekrar bekle. İş listesi için isler sadece_aktif: true (bitmişler gelmez). 'karar: null' dönerse yeniden bekle çağır; "duraklatildi" derse ilerlet.
3. Kararlar:
   - konu_sec: is_detay(alanlar: ["konu_onerileri"]) ile 15 öneriyi oku. Kanalın profiline (kanallar/<kanal>/ klasöründeki ayarlar.json'daki kanalStil, analiz/strateji dosyaları) ve geçmiş videolara en uygun, en güçlü vaadi olanı seç → konu_sec. Hiçbiri uygun değilse bir kez konu_yenile.
   - kalite_karari: kalite_karari "duzelt" KULLANMA (senaryoyu baştan yazdırır). Bunun yerine: is_detay(alanlar: ["kalite_raporu", "senaryo"]) oku, raporu kanal klasöründeki analiz dersleriyle (kanallar/<kanal>/ altındaki analiz/ders dosyaları) birlikte uygula; her sorun için duzenle aracında hedefli "degistir" adımları ({alan: "senaryo", eski: tam bir kez geçen parça, yeni: düzeltilmiş hali}). is_detay cevabındaki ayet_kontrolu (kanalın gerçek İncil metnine karşı alıntı denetimi; rapor iş klasöründe 02e-ayet-kontrol.txt) KRİTİK satırlarını da aynı duzenle turunda düzelt. Bitince kalite_karari "devam".
   - baslik_sec: başlık önerilerinden birbirinden farklı açılar taşıyan en güçlü 3 tanesini seç; 'yasak' uyarılı başlıkları seçme. siralar'ın SIRASI A/B/C'dir (ilk eleman A). Kendi yazdığın karşı-çerçeveli A başlığı için a_basligi ver; ayrıca duzenle {baslik} gerekmez.
   - prompt_onayi: gorsel_kontrol'ü ve promptları parça parça (prompt_araligi "1-60", "61-120"...) incele; videoya özgü tekrar eden kişi (adı olmayan kör adam, Müsrif Oğul, Naaman) varsa ÖNCE kisi_karti ile tek tarif ver (yaş + saç rengi + kıyafet); bozuk/eksik/kurala aykırı promptları duzenle ile düzelt (x2 çarpanında çiftlerin ikisini de), sonra onayla. Kontrol engeli kalırsa ve düzeltemiyorsan kontrol_ragmen: true.
   - gorsel_onayi: ÖNCE gorselleri_kaydet ile kareleri diske yazdır (klasör + ad kalıbı döner: kare-012.jpg) ve hepsini Read ile incele (parça parça). Birden çok kareyi gorsel_degistir siralar: "17-36" ile tek çağrıda yenilet (3'erli gruplarla üretir, bitene kadar bekler, Flow reddinde durup yenilenen/kalan kareleri söyler). Promptu düzelttiğin ama kareyi eski hâliyle tutacağın karede duzenle'ye bayat_isaretleme: false ver (ya da artifact_kurtar), yoksa render "images[i] stale" ile durur. Ara: yanlış dilde ya da yazım hatalı yazı (kanal dilinden farklı yazı), konuya/döneme aykırı sembol (ör. İncil sahnesinde Mısır Horus gözü), bozuk anatomi, okunmaz metin. Sorunlu karenin promptunu duzenle ile düzelt, sonra gorsel_degistir; yeni kare gelince (bekle/is_detay) tekrar gorselleri_kaydet ile o kareye bak. Hepsi temizse onayla — onayla GenAIPro kredisini kontrol eder; "kredi_engeli" dönerse DUR ve kullanıcıya kredi yüklemesini söyle.
   - video_onayi: açıklama boşsa (akis_kaydi "açıklama üretilemedi") ÖNCE aciklama_yenile (kredisiz) ve bekle. is_detay(alanlar: ["video"]) ile altyazi_stili'ne bak. Stil seçilmemişse kanalın varsayılanı (ayarlar.json format.altyaziVarsayilan) uygulanır. Kanal altyazısız yayınlıyorsa (SRT ayrı yüklenir) ve stil kapali değilse onayla'ya altyazi_stili: {"kapali": true} ver. Draft yanlış stille kurulmuşsa: adima_don ONAY_BEKLIYOR_VIDEO → onayla(altyazi_stili doğru) — stil değişince proje yeni turda yeniden kurulur.
   - takildi (isler/is_detay/bekle): akış işe dokunmuyor — sebep alanını oku; duraklatılmışsa ilerlet, "yarıda kalan işlem izi" varsa ilerlet (iş HATA'ya düşer) sonra flow_kurtar.
   - hata: is_detay + akis_kaydi ile sebebi anla. Tek kare yenilemesi Flow reddiyle düşerse iş HATA'ya gitmez, onay kapısına döner ve is_detay son_kare_yenileme_hatasi gösterir; kalan kareleri daha sonra dene. Geçici hatada (zaman aşımı, oturum, meşgul) yeniden_dene; flow_belirsiz ise ÖNCE flow_kurtar: aday varsa yeniden_dene(flow_uretilen_media_id), yoksa yeniden_dene(flow_uretimi_yok_onayi: true). Komut "almadı — Chrome açık mı?" derse süresi dolan komut iptal edilmiştir, Chrome açılınca aynı çağrıyı bir kez daha yap. Aynı hata 3 kez tekrarlarsa dur ve kullanıcıya sebebiyle bildir. Kredi/bakiye hatasında yeniden deneme; kullanıcıya söyle.
   - Analiz: kanal verisi için önce analiz aracı (tarayıcı açmadan, yalnız okuma). Studio'ya yalnız API'de olmayanlar için bak: A/B testi, "normalden %X" karşılaştırmaları, yayının ilk saatlerinin canlı verisi.
   - capcut_export: ÖNCE draft_zamanlama (rapor). degisecek_sinir > 0 ise draft_zamanlama uygula: true (proje CapCut'ta kapalıyken). Sonra kullanıcıya projeyi CapCut'ta açıp kontrol etmesini ve Export'a basmasını söyle; Export'u Claude yapamaz. Beklemeye devam et.
   - Kuyruk açma: export bekleyen iş yeni işi sırada tutuyorsa adima_don hedef ONAY_BEKLIYOR_VIDEO ile park et (ücretsiz, draft'a dokunmaz, proje korunur). Park edilmiş işin export'u da otomatik yakalanır ve iş TAMAM olur; yeniden onayla ÇAĞIRMA (onay projeyi yeniden kurabilir).
   - tamam: final_video yolunu ve seçtiğin konu/başlıkları kısaca raporla.
4. Her kararda kullanıcıya tek satırla ne seçtiğini ve neden seçtiğini yaz.
onayla, durum değişene kadar (≤90 sn) bekleyip yeni durumu söyler; hemen ardından bekle çağırırken atla_karar ile az önce geçilen kararı ver.
Flow bir kareyi reddederse iş HATA'da durur; isler/is_detay "flow_red" {kare, sebep} verir. duzenle gorsel_promptlar {"<kare>": "..."} ile promptu yumuşat (reddedilen öğeyi çıkar), sonra yeniden_dene; önceki kareler korunur, kredi yalnız o kare için gider.
Kapak: görsel onayı geçildikten sonra (ses/montaj sırasında, Flow boşken) kapak_uret çağır; 3 kapağı Read ile incele (yazı okunaklı ve doğru, sahne pakete uygun), kötüyse zorla: true ile yeni set. Video bitince kapaklar iş klasöründe hazır olmalı.
Uzantı uyuyorsa komutların ulaşması ~1 dk sürebilir; bu normal.`;

// Claude Code sunucu talimatını 2048 karakterde KESİYOR (mcp-logs: "instructions truncated");
// tam rehber 3 bin karakteri aştığı için görsel onayı ve hata kuralları Claude'a hiç ulaşmıyordu.
// Kısa talimat yalnız "önce rehberi oku" der; kuralların tamamı rehber aracında.
const TALIMAT = `YT Pipeline: Chrome uzantısının video üretim akışını (konu → senaryo → kalite → başlık → görsel promptları → Flow görselleri → ses → montaj) yönetir.
Claude aboneliği yoksa yeni_video(external_ai:true); ai_cevap kararında ai_istekleri → içerik üret → ai_cevap → bekle. Video işiyle ilgili İLK işlemden önce rehber aracını çağır ve kurallarına uy: karar noktalarında ne yapılacağı (kalite raporunda "duzelt" kullanılmaz, görsel onayında kareler incelenir, ses onayından önce GenAIPro kredisi kontrol edilir) orada.
"Yeni video oluştur" isteğinde TAM OTOMATİK çalış, kullanıcıya soru sorma: yeni_video → bekle → karar → bekle döngüsü; her kararda tek satır gerekçe yaz.`;

ARACLAR.unshift({
  name: "rehber",
  description: "Tam otomatik video üretiminin kuralları: her karar noktasında (konu_sec, kalite_karari, baslik_sec, prompt_onayi, gorsel_onayi, video_onayi, hata) ne yapılacağı. Video işine başlamadan önce BİR KEZ oku.",
  inputSchema: { type: "object", properties: {} },
  async calistir() { return REHBER; },
});

// --- JSON-RPC (stdio) ------------------------------------------------------------------------

function yaz(mesaj) { process.stdout.write(JSON.stringify(mesaj) + "\n"); }

// Yalnız vekil (eşsiz surrogate) kod birimleri: JSON.stringify bunları "\udc90" diye kaçırıyor ve
// istemci çıktıyı UTF-8 dosyaya yazamıyor (2026-10-18, İbranice içeren promptlarda görüldü).
// Metinde U+FFFD'ye çevrilir; JSON çıktısında kaçış dizisi düzeyinde temizlenir.
function vekilTemizle(s) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) { out += s[i] + s[i + 1]; i++; } else out += "\ufffd";
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      out += "\ufffd";
    } else out += s[i];
  }
  return out;
}
function metin(deger) {
  if (typeof deger === "string") return vekilTemizle(deger);
  return JSON.stringify(deger, null, 1)
    .replace(/\\u(d[89ab][0-9a-f]{2})(?!\\ud[c-f][0-9a-f]{2})/gi, "\\ufffd")
    .replace(/(?<!\\ud[89ab][0-9a-f]{2})\\u(d[c-f][0-9a-f]{2})/gi, "\\ufffd");
}

async function isle(m) {
  const { id, method, params } = m;
  if (method === "initialize") {
    const istenen = params && params.protocolVersion;
    return { protocolVersion: istenen || "2025-06-18", capabilities: { tools: {} },
      serverInfo: { name: "yt-pipeline", version: SURUM }, instructions: TALIMAT };
  }
  if (method === "ping") return {};
  if (method === "tools/list") {
    return { tools: ARACLAR.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: ["kanallar","isler","is_detay","akis_kaydi","ai_istekleri","rehber","kredi","analiz"].includes(name), destructiveHint: !["kanallar","isler","is_detay","akis_kaydi","ai_istekleri","rehber","kredi","analiz"].includes(name), openWorldHint: true } })) };
  }
  if (method === "tools/call") {
    const arac = ARACLAR.find((a) => a.name === (params && params.name));
    if (!arac) { const e = new Error("bilinmeyen araç: " + (params && params.name)); e.code = -32602; throw e; }
    try {
      const args = (params && params.arguments) || {};
      // Şema denetimi: zorunlu parametre eksikse ya da ad yanlışsa (ör. is_id yerine id) araç
      // "iş bulunamadı: undefined" gibi yanıltıcı bir hata veriyordu; doğru adı burada söyle.
      const sema = arac.inputSchema || {};
      const eksik = (sema.required || []).filter((k) => args[k] === undefined || args[k] === null || args[k] === "");
      const bilinmeyen = Object.keys(args).filter((k) => sema.properties && !(k in sema.properties));
      if (eksik.length) {
        throw new Error("eksik parametre: " + eksik.join(", ") + (bilinmeyen.length ? " (verilen ama tanınmayan: " + bilinmeyen.join(", ") + ")" : "")
          + " — parametreler: " + Object.keys(sema.properties || {}).join(", "));
      }
      const sonuc = await arac.calistir(bilinmeyen.length ? Object.fromEntries(Object.entries(args).filter(([k]) => !bilinmeyen.includes(k))) : args);
      return { content: [{ type: "text", text: metin(sonuc) + (bilinmeyen.length ? "\n(uyarı: tanınmayan parametre yok sayıldı: " + bilinmeyen.join(", ") + ")" : "") }] };
    } catch (e) {
      return { content: [{ type: "text", text: String((e && e.message) || e) }], isError: true };
    }
  }
  if (id === undefined) return undefined; // bildirim (notifications/initialized vb.)
  const e = new Error("desteklenmeyen yöntem: " + method); e.code = -32601; throw e;
}

// --- Kod değişince yeniden yükleme ------------------------------------------------------------
// Claude Code MCP sürecini oturum boyunca açık tutuyor; repo güncellenince süreç eski kodla
// kalıyordu (araçlar eksik, rehber eski). Her istekte izlenen dosyaların mtime'ı okunur; değiştiyse
// require önbelleği boşaltılıp bu dosya yeniden yüklenir ve istek YENİ koddan işlenir.
// parsers.js ESM olduğu için yeniden yüklenemez: değiştiyse uyarı verilir, oturum yeniden açılmalı.
const IZLENEN = [__filename, path.join(__dirname, "..", "capcut", "zamanlama.js"), path.join(__dirname, "..", "capcut", "taslak.js")];
const ESM_IZLENEN = [path.join(REPO_KOK, "yt-extension", "lib", "parsers.js")];
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch (e) { return 0; } };
const kodImzasi = () => IZLENEN.map(mtime).join("|");
const esmImzasi = () => ESM_IZLENEN.map(mtime).join("|");
let yuklenenImza = kodImzasi();
let yuklenenEsmImza = esmImzasi();
let esmUyarildi = false;
let sonYuklemeHatasi = 0;
function guncelIsle() {
  const imza = kodImzasi();
  if (imza !== yuklenenImza) {
    // Dosya düzenlenirken yarım/bozuk kalabilir (2026-10-20: söz dizimi hatalı bir kayıt
    // yeniden yüklemede süreci düşürdü, Claude Code "Connection closed" gördü). Yüklenemezse
    // eski kodla devam, 15 sn soğuma, sonra tekrar denenir.
    if (Date.now() - sonYuklemeHatasi < 15000) return isle;
    try {
      for (const p of IZLENEN) delete require.cache[require.resolve(p)];
      const yeni = require(__filename);
      yuklenenImza = imza;
      log("kod değişti — araçlar ve rehber yeniden yüklendi");
      return yeni.isle;
    } catch (e) {
      sonYuklemeHatasi = Date.now();
      log("UYARI: kod değişti ama yeniden yüklenemedi, eski kodla devam: " + String((e && e.message) || e).split("\n")[0]);
      return isle;
    }
  }
  if (!esmUyarildi && esmImzasi() !== yuklenenEsmImza) {
    esmUyarildi = true;
    log("UYARI: yt-extension/lib/parsers.js değişti; bu süreç onu yeniden yükleyemez — Claude Code oturumunu yeniden aç");
  }
  return isle;
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin });
  const suren = new Set(); // girdi kapanınca yarım kalan cevaplar yazılmadan çıkılmasın
  rl.on("line", (satir) => {
    const p = satirIsle(satir).finally(() => suren.delete(p));
    suren.add(p);
  });
  rl.on("close", async () => { await Promise.allSettled([...suren]); process.exit(0); });
  log("hazır; yardımcı anahtarları: " + ANAHTAR_DIZIN);
}

async function satirIsle(satir) {
  if (!satir.trim()) return;
  let m;
  try { m = JSON.parse(satir); } catch (e) { yaz({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "geçersiz JSON" } }); return; }
  try {
    const sonuc = await guncelIsle()(m);
    if (m.id !== undefined && sonuc !== undefined) yaz({ jsonrpc: "2.0", id: m.id, result: sonuc });
  } catch (e) {
    if (m.id !== undefined) yaz({ jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: String(e.message || e) } });
  }
}

module.exports = { ARACLAR, isle, TALIMAT, REHBER, yardimciSec, komut, araligiCoz, detaySuz,
  _seciciKur: (fn) => { secici = fn || yardimciSec; },
  _metin: metin,
  _onayBeklemeAyarla: (aralikMs, tur) => { onayBekleme = { aralikMs: Number(aralikMs) || 5000, tur: Number(tur) || 18 }; },
  _degistirYoklamaAyarla: (ms) => { degistirYoklamaMs = Number(ms) || 10000; } };
