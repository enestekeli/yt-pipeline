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

// Komutu kuyruğa bırakır ve sonucu bekler. Worker uyuyorsa teslim ~1 dk sürebilir.
async function komut(h, mesaj, enFazlaMs = 4 * 60 * 1000) {
  const bitis = Date.now() + enFazlaMs;
  let r = await istek(h, "/mcp/claude/komut", { method: "POST", body: JSON.stringify({ mesaj, bekleMs: Math.min(60000, enFazlaMs) }) });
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
    description: "Kanaldaki tüm video işlerinin özeti: durum, 'karar' (işin şu an beklediği karar: konu_sec, kalite_karari, baslik_sec, prompt_onayi, gorsel_onayi, video_onayi, hata, capcut_export, tamam; null = akış kendisi ilerliyor), görsel ilerlemesi.",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpIsler" }), "isler").isler;
    },
  },
  {
    name: "is_detay",
    description: "Bir işin karar için gereken tüm içeriği: konu önerileri, başlık önerileri, senaryo, kalite raporu, görsel promptları (numaralı), prompt kontrol sonucu, hata.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "is_detay").is;
    },
  },
  {
    name: "akis_kaydi",
    description: "Uzantının akış kaydının son satırları (isteğe bağlı tek iş için). Hata teşhisinde kullan.",
    inputSchema: { type: "object", properties: { ...IS, adet: { type: "integer", description: "Satır sayısı (varsayılan 40, en fazla 200)." }, ...KANAL } },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpLoglar", id: a.is_id || null, adet: a.adet }), "akis_kaydi").satirlar.join("\n");
    },
  },
  {
    name: "bekle",
    description: "İş bir karar noktasına (konu_sec, kalite_karari, baslik_sec, prompt_onayi, gorsel_onayi, video_onayi, hata, capcut_export, tamam) gelene kadar bekler. Akış saatler sürebilir: zaman aşımında 'karar: null' döner, tekrar çağır.",
    inputSchema: { type: "object", properties: { ...IS, en_fazla_dk: { type: "number", description: "En fazla bekleme (dk, varsayılan 8, en fazla 25)." }, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const bitis = Date.now() + Math.min(25, Math.max(0.5, Number(a.en_fazla_dk) || 8)) * 60000;
      let is = null;
      let duraklatildi = false;
      for (;;) {
        const c = cevapOk(await komut(h, { tip: "mcpIs", id: a.is_id }), "bekle");
        is = c.is; duraklatildi = !!c.duraklatildi;
        if (is.karar || duraklatildi) break;
        if (Date.now() + 20000 > bitis) break;
        await uyu(20000);
      }
      const kayit = cevapOk(await komut(h, { tip: "mcpLoglar", id: a.is_id, adet: 8 }), "bekle").satirlar;
      const { id, baslik, durum, karar, hata, gorsel, render, final_video } = is;
      const not = karar ? undefined
        : duraklatildi ? "Akış DURAKLATILMIŞ (Chrome/uzantı yeniden açılmış). ilerlet çağır, sonra bekle."
        : "Henüz karar noktası yok; akış çalışıyor. bekle'yi tekrar çağır.";
      return { id, baslik, durum, karar, duraklatildi: duraklatildi || undefined, hata, gorsel, render, final_video, not, son_kayitlar: kayit };
    },
  },
  {
    name: "yeni_video",
    description: "Yeni video işi açar (dashboard'daki 'Yeni yayın'). Konu verilmezse uzantı 15 konu önerisi üretir ve iş konu_sec kararında durur.",
    inputSchema: { type: "object", properties: {
      konu: { type: "string", description: "İsteğe bağlı sabit konu. Boş = öneri üretilsin." },
      test: { type: "boolean", description: "Test işi: başlık paketi, açıklama ve kalite raporu atlanır (yayınlanmayacak deneme)." },
      ...KANAL } },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const c = cevapOk(await komut(h, { tip: "konuEkle", konu: String(a.konu || ""), testModu: !!a.test }), "yeni_video");
      return { is_id: c.id, kanal: h.kanal, not: "İş açıldı. bekle ile ilk karar noktasını bekle." };
    },
  },
  {
    name: "konu_sec",
    description: "15 konu önerisinden birini seçer (sira 1-15, is_detay'daki konu_onerileri). Senaryo üretimi başlar.",
    inputSchema: { type: "object", properties: { ...IS, sira: { type: "integer" }, ...KANAL }, required: ["is_id", "sira"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      cevapOk(await komut(h, { tip: "konuSec", id: a.is_id, indeks: sira(a.sira) }), "konu_sec");
      return "Konu seçildi; araştırma ve senaryo başladı.";
    },
  },
  {
    name: "konu_yenile",
    description: "Konu önerilerini beğenmediysen 15 yeni öneri ürettirir.",
    inputSchema: { type: "object", properties: { ...IS, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      cevapOk(await komut(h, { tip: "konuYenile", id: a.is_id }, 10 * 60 * 1000), "konu_yenile");
      return "Yeni öneriler hazır; is_detay ile oku.";
    },
  },
  {
    name: "kalite_karari",
    description: "Kalite raporu kapısı: 'devam' raporu kabul eder; 'duzelt' bulguları senaryo sağlayıcısına gönderip senaryoyu yeniden yazdırır.",
    inputSchema: { type: "object", properties: { ...IS, karar: { type: "string", enum: ["devam", "duzelt"] }, ...KANAL }, required: ["is_id", "karar"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const tip = a.karar === "duzelt" ? "geminiDuzelt" : "geminiOnayla";
      cevapOk(await komut(h, { tip, id: a.is_id }), "kalite_karari");
      return a.karar === "duzelt" ? "Senaryo düzeltmeye gönderildi." : "Rapor kabul edildi; akış devam ediyor.";
    },
  },
  {
    name: "baslik_sec",
    description: "Başlık önerilerinden TAM 3 tanesini A/B/C için seçer (siralar: 1'den başlayan numaralar, is_detay'daki baslik_onerileri).",
    inputSchema: { type: "object", properties: { ...IS, siralar: { type: "array", items: { type: "integer" }, minItems: 3, maxItems: 3 }, ...KANAL }, required: ["is_id", "siralar"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const indeksler = (a.siralar || []).map((n) => sira(n, "siralar"));
      cevapOk(await komut(h, { tip: "baslikSec", id: a.is_id, indeksler }), "baslik_sec");
      return "Başlıklar seçildi; görsel promptlarına geçiliyor.";
    },
  },
  {
    name: "duzenle",
    description: "İş içeriğini değiştirir (duzenle.json ile aynı biçim ve kurallar, sonuç anında döner). Örnek: {\"gorsel_promptlar\": {\"12\": \"yeni prompt\"}}, {\"degistir\": [{\"alan\": \"senaryo\", \"eski\": \"tam bir kez geçen parça\", \"yeni\": \"...\"}]}, {\"baslik\": \"...\"}, {\"aciklama\": \"...\"}, \"not\": \"neden\". Ayrıntı: kanallar/OKUBENI.md 'Claude ile düzenleme'.",
    inputSchema: { type: "object", properties: { ...IS, degisiklikler: { type: "object", description: "duzenle.json içeriği." }, ...KANAL }, required: ["is_id", "degisiklikler"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      return cevapOk(await komut(h, { tip: "mcpDuzenle", id: a.is_id, icerik: a.degisiklikler }), "duzenle");
    },
  },
  {
    name: "onayla",
    description: "Onay kapısını geçer: prompt_onayi (Flow görsel üretimi başlar — KREDİ), gorsel_onayi (seslendirme başlar — KREDİ), video_onayi (render başlar). Prompt kontrolü 'yasak' bulduysa reddeder; düzeltemiyorsan kontrol_ragmen: true ile geç.",
    inputSchema: { type: "object", properties: { ...IS,
      kontrol_ragmen: { type: "boolean", description: "Prompt kontrolü engeline rağmen onayla." },
      altyazi_stili: { type: "object", description: "Yalnız video_onayi: {preset, animation, mode, fontSize, primaryColour, kapali}. Verilmezse işin mevcut stili kullanılır." },
      ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const mesaj = { tip: "onayVer", id: a.is_id, medyaStratejisi: { mod: "full_flow" } };
      if (a.kontrol_ragmen) mesaj.kontrolRagmen = true;
      if (a.altyazi_stili && typeof a.altyazi_stili === "object") mesaj.altyaziStili = a.altyazi_stili;
      const c = await komut(h, mesaj);
      if (c && !c.ok && c.kontrolEngel) {
        return { onaylandi: false, kontrol_engeli: c.hata, not: "Sorunlu promptları duzenle ile düzelt ve tekrar onayla; düzeltilemiyorsa kontrol_ragmen: true." };
      }
      cevapOk(c, "onayla");
      return c.yenidenSes ? "Aktif kelime altyazısı için altyazı yeniden çekiliyor (kredi harcanmaz)." : "Onaylandı; akış devam ediyor.";
    },
  },
  {
    name: "yeniden_dene",
    description: "HATA'daki işi kaldığı yerden yeniden dener. Flow sonucu belirsizse (flow_belirsiz) flow_uretimi_yok_onayi gerekir — bekleyen prompt yeniden gönderilir, bir kare fazladan kredi harcanabilir.",
    inputSchema: { type: "object", properties: { ...IS, flow_uretimi_yok_onayi: { type: "boolean" }, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const mesaj = { tip: "yenidenDene", id: a.is_id };
      if (a.flow_uretimi_yok_onayi) mesaj.flowUretimiYokOnayi = true;
      cevapOk(await komut(h, mesaj), "yeniden_dene");
      return "Yeniden deneniyor.";
    },
  },
  {
    name: "gorsel_degistir",
    description: "Tek bir görseli aynı promptla Flow'da yeniden üretir (KREDİ). sira 1'den başlar.",
    inputSchema: { type: "object", properties: { ...IS, sira: { type: "integer" }, ...KANAL }, required: ["is_id", "sira"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      cevapOk(await komut(h, { tip: "gorselDegistir", id: a.is_id, indeks: sira(a.sira) }), "gorsel_degistir");
      return "Görsel yeniden üretim kuyruğunda.";
    },
  },
  {
    name: "gorsel_render_disi",
    description: "Bir kareyi render dışında bırakır ya da (kullan: true) geri alır. sira 1'den başlar.",
    inputSchema: { type: "object", properties: { ...IS, sira: { type: "integer" }, kullan: { type: "boolean" }, ...KANAL }, required: ["is_id", "sira"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      cevapOk(await komut(h, { tip: "gorselKullanimi", id: a.is_id, indeks: sira(a.sira), kullan: !!a.kullan }), "gorsel_render_disi");
      return a.kullan ? "Kare render'a geri alındı." : "Kare render dışında bırakıldı.";
    },
  },
  {
    name: "sahne_ekle",
    description: "Görseller üretildikten sonra senaryoya uygun yeni sahneler ekletir (KREDİ). adet 1-20.",
    inputSchema: { type: "object", properties: { ...IS, adet: { type: "integer" }, ...KANAL }, required: ["is_id"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      cevapOk(await komut(h, { tip: "gorselPromptEkle", id: a.is_id, adet: Number(a.adet) || 10 }), "sahne_ekle");
      return "Ek sahneler kuyruğa alındı.";
    },
  },
  {
    name: "adima_don",
    description: "İşi önceki bir adıma döndürür. Hedefler: ONAY_BEKLIYOR_KONU, SENARYO_YAZILIYOR, GEMINI_KONTROL, BASLIK_VE_PAKET, GORSEL_PROMPT, FLOW_URETIM (KREDİ), SESLENDIRME (KREDİ), ONAY_BEKLIYOR_VIDEO (altyazı seç + yeniden render), FFMPEG_MONTAJ.",
    inputSchema: { type: "object", properties: { ...IS, hedef: { type: "string" }, ...KANAL }, required: ["is_id", "hedef"] },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const c = cevapOk(await komut(h, { tip: "adimaDon", id: a.is_id, hedef: String(a.hedef) }), "adima_don");
      return `İş ${a.hedef} adımına döndü (maliyet: ${c.maliyet || "?"}).`;
    },
  },
  {
    name: "ilerlet",
    description: "Akışı hemen ilerletir (dashboard'daki 'Akışı şimdi ilerlet'; duraklatılmış akışı da sürdürür).",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      cevapOk(await komut(h, { tip: "tik" }), "ilerlet");
      return "Akış ilerletildi.";
    },
  },
  {
    name: "saglik_kontrol",
    description: "Sağlayıcıları (Claude, Gemini, Flow, GenAIPro, FFmpeg yardımcısı) kredi harcamadan kontrol eder. Yeni videoya başlamadan önce çalıştırmak iyi olur.",
    inputSchema: { type: "object", properties: { ...KANAL } },
    async calistir(a) {
      const h = await yardimciSec(a.kanal);
      const c = cevapOk(await komut(h, { tip: "saglikKontrol" }, 6 * 60 * 1000), "saglik_kontrol");
      return { tumu_hazir: !!c.tumu, sonuclar: (c.sonuclar || []).map((s) => `${s.ok ? (s.uyari ? "⚠" : "✓") : "✕"} ${s.ad}: ${s.tani || ""}`) };
    },
  },
];

const TALIMAT = `YT Pipeline: Chrome uzantısının video üretim akışını yönetir (konu → araştırma → senaryo → kalite → başlık paketi → görsel promptları → Flow görselleri → ses → montaj).

"Yeni video oluştur" gibi bir istekte TAM OTOMATİK çalış, kullanıcıya soru sorma:
1. Gerekirse kanallar ile kanalı belirle (tek kanal açıksa gerekmez). İstersen önce saglik_kontrol.
2. yeni_video → is_id al. Sonra döngü: bekle(is_id) → gelen "karar"a göre davran → tekrar bekle. 'karar: null' dönerse yeniden bekle çağır.
3. Kararlar:
   - konu_sec: is_detay ile 15 öneriyi oku. Kanalın profiline (kanallar/<kanal>/ klasöründeki ayarlar.json'daki kanalStil, analiz/strateji dosyaları) ve geçmiş videolara en uygun, en güçlü vaadi olanı seç → konu_sec. Hiçbiri uygun değilse bir kez konu_yenile.
   - kalite_karari: is_detay'daki kalite_raporu'nu oku. Gerçek bir [KRİTİK] sorun varsa 'duzelt' (bir iş için en fazla 2 kez), yoksa 'devam'.
   - baslik_sec: başlık önerilerinden birbirinden farklı açılar taşıyan en güçlü 3 tanesini seç; 'yasak' uyarılı başlıkları seçme.
   - prompt_onayi: gorsel_promptlar ve gorsel_kontrol'ü incele; bozuk/eksik/kurala aykırı promptları duzenle ile düzelt (x2 çarpanında çiftlerin ikisini de), sonra onayla. Kontrol engeli kalırsa ve düzeltemiyorsan kontrol_ragmen: true.
   - gorsel_onayi: onayla (görselleri göremezsin; sorun akış kaydında görünürse gorsel_degistir).
   - video_onayi: onayla (altyazı stili verme; işin mevcut stili kullanılır).
   - hata: is_detay + akis_kaydi ile sebebi anla. Geçici hatada (zaman aşımı, oturum, meşgul) yeniden_dene; flow_belirsiz ise yeniden_dene'yi flow_uretimi_yok_onayi: true ile çağır. Aynı hata 3 kez tekrarlarsa dur ve kullanıcıya sebebiyle bildir.
   - capcut_export: Claude bunu yapamaz — kullanıcıya CapCut'ta projeyi açıp Export'a basmasını söyle, beklemeye devam et.
   - tamam: final_video yolunu ve seçtiğin konu/başlıkları kısaca raporla.
4. Her kararda kullanıcıya tek satırla ne seçtiğini ve neden seçtiğini yaz.
Uzantı uyuyorsa komutların ulaşması ~1 dk sürebilir; bu normal. bekle "duraklatildi" derse ilerlet çağır.`;

// --- JSON-RPC (stdio) ------------------------------------------------------------------------

function yaz(mesaj) { process.stdout.write(JSON.stringify(mesaj) + "\n"); }

function metin(deger) {
  return typeof deger === "string" ? deger : JSON.stringify(deger, null, 1);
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
    return { tools: ARACLAR.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
  }
  if (method === "tools/call") {
    const arac = ARACLAR.find((a) => a.name === (params && params.name));
    if (!arac) { const e = new Error("bilinmeyen araç: " + (params && params.name)); e.code = -32602; throw e; }
    try {
      const sonuc = await arac.calistir((params && params.arguments) || {});
      return { content: [{ type: "text", text: metin(sonuc) }] };
    } catch (e) {
      return { content: [{ type: "text", text: String((e && e.message) || e) }], isError: true };
    }
  }
  if (id === undefined) return undefined; // bildirim (notifications/initialized vb.)
  const e = new Error("desteklenmeyen yöntem: " + method); e.code = -32601; throw e;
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
    const sonuc = await isle(m);
    if (m.id !== undefined && sonuc !== undefined) yaz({ jsonrpc: "2.0", id: m.id, result: sonuc });
  } catch (e) {
    if (m.id !== undefined) yaz({ jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: String(e.message || e) } });
  }
}

module.exports = { ARACLAR, isle, TALIMAT, yardimciSec, komut };
