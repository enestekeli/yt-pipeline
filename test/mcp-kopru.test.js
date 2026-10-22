// Claude Code köprüsü: uzantı tarafı (lib/mcp-kopru.js), yardımcı kuyruğu (ffmpeg-helper/mcp-kopru.js)
// ve MCP sunucusu (ffmpeg-helper/mcp/sunucu.js) uçtan uca.

import http from "node:http";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";
import { kararNoktasi, isDetayi, komutCalistir, kopruKur, MCP_IZINLI_MESAJLAR } from "../yt-extension/lib/mcp-kopru.js";

const require = createRequire(import.meta.url);
// Önceki test dosyaları (sunucu/capcut/kanal) global fetch'i stub'layıp bırakıyor; MCP sunucusu
// gerçek HTTP ile sahte yardımcıya gider. Gerçek fetch import anında yakalanır, test süresince kurulur.
const fetchGercek = globalThis.fetch;
const yardimciKopru = require("../ffmpeg-helper/mcp-kopru.js");
const mcp = require("../ffmpeg-helper/mcp/sunucu.js");

export default async function calistir() {
  grup("mcp köprüsü — uzantı tarafı");

  await test("karar noktaları: onay kapıları ve CapCut export ayrı; çalışan adım null", () => {
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_KONU" }), "konu_sec");
    esit(kararNoktasi({ durum: "GEMINI_ONAY_BEKLIYOR" }), "kalite_karari");
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_PROMPT" }), "prompt_onayi");
    esit(kararNoktasi({ durum: "FLOW_URETIM" }), null);
    esit(kararNoktasi({ durum: "FFMPEG_MONTAJ", render_motoru: "ffmpeg" }), null);
    esit(kararNoktasi({ durum: "FFMPEG_MONTAJ", render_motoru: "capcut", render_asama: "export_bekliyor" }), "capcut_export");
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_VIDEO", render_asama: "export_bekliyor", capcut_is_id: "a".repeat(32) }), "capcut_export", "park edilmiş iş onay değil export bekler");
    esit(kararNoktasi({ durum: "ONAY_BEKLIYOR_VIDEO" }), "video_onayi");
    esit(kararNoktasi({ durum: "HATA" }), "hata");
  });

  await test("iş detayı: öneriler ve promptlar 1'den numaralı, konu önerileri yalnız seçim beklerken", () => {
    const d = isDetayi({ id: "j", durum: "ONAY_BEKLIYOR_KONU", konu_onerileri: ["a", { baslik: "b", heroMechanism: "m" }], gorsel_promptlar: ["p1", "p2"] });
    esit(d.konu_onerileri.map((k) => k.sira), [1, 2]);
    esit(d.konu_onerileri[1].mekanizma, "m");
    esit(d.gorsel_promptlar, ["1. p1", "2. p2"]);
    dogru(!("konu_onerileri" in isDetayi({ id: "j", durum: "SENARYO_YAZILIYOR", konu_onerileri: ["a"] })), "seçim sonrası öneriler gelmemeli");
    const yu = isDetayi({ id: "j", durum: "GORSEL_DEGISTIRME", gorsel_degistir_kuyruk: [8, 12],
      gorsel_degistir_sonuc: { istek: 5, istenen: [1, 2, 9, 13], yenilenen: [1, 2] } }).son_yeniden_uretim;
    esit(yu.sirada, [9, 13], "sürerken sıradaki kareler 1 tabanlı");
    esit(yu.yenilenen, [1, 2]);
    esit(yu.bitti, false);
  });

  await test("izinli olmayan komut işleyiciye ulaşmaz; okuma komutları köprüde cevaplanır", async () => {
    let islenen = null;
    const bag = { isle: async (m) => { islenen = m; return { ok: true }; }, tumJoblar: async () => [{ id: "j1", durum: "TAMAM", final_video: "x.mp4" }], loglar: async () => [] };
    const red = await komutCalistir({ tip: "jobIptal", id: "j1" }, bag);
    dogru(!red.ok && /izinli olmayan/.test(red.hata), red.hata);
    esit(islenen, null, "silme komutu işleyiciye gitmemeli");
    dogru(!MCP_IZINLI_MESAJLAR.includes("ayarPatch") && !MCP_IZINLI_MESAJLAR.includes("gecmisiTemizle"));
    const liste = await komutCalistir({ tip: "mcpIsler" }, bag);
    esit(liste.isler[0].karar, "tamam");
    esit(islenen, null, "okuma işleyiciye gitmemeli");
    await komutCalistir({ tip: "onayVer", id: "j1" }, bag);
    esit(islenen, { tip: "onayVer", id: "j1", kaynak: "claude" }, "akış kaydı 'Claude onayladı' diyebilsin");
  });

  await test("yoklama döngüsü: komutları işler, Claude aktifken sürer, değilken durur", async () => {
    const bildirilen = [];
    const zamanlananlar = [];
    let tur = 0;
    const kopru = kopruKur({
      al: async () => (++tur === 1 ? { komutlar: [{ id: "a", mesaj: { tip: "tik" } }], claudeAktif: true } : { komutlar: [], claudeAktif: false }),
      bildir: async (id, c) => bildirilen.push([id, c.ok]),
      calistir: async () => ({ ok: true }),
      zamanla: (fn) => { zamanlananlar.push(fn); return 1; },
    });
    await kopru.yokla();
    esit(bildirilen, [["a", true]]);
    esit(zamanlananlar.length, 1, "Claude aktifken bir sonraki yoklama kurulmalı");
    await zamanlananlar[0]();
    esit(zamanlananlar.length, 1, "Claude aktif değilken döngü durmalı (alarm devralır)");
  });

  grup("mcp köprüsü — yardımcı kuyruğu");

  await test("komut bir kez teslim edilir, sonuç bekleyen Claude isteğine döner", async () => {
    const k = yardimciKopru.kopruOlustur();
    const bekleyen = k.komutEkle({ tip: "tik" }, 5000);
    await new Promise((r) => setTimeout(r, 10));
    const ilk = k.komutlariVer("kanal-a");
    esit(ilk.komutlar.length, 1);
    esit(ilk.claudeAktif, true);
    esit(k.komutlariVer().komutlar.length, 0, "aynı komut ikinci kez teslim edilmemeli");
    k.sonucYaz(ilk.komutlar[0].id, { ok: true, x: 1 });
    const r = await bekleyen;
    dogru(r.bitti);
    esit(r.cevap, { ok: true, x: 1 });
    esit(k.durum().kanal, "kanal-a");
  });

  await test("teslim edilip sonucu gelmeyen komut kayıp sayılır, yeniden gönderilmez", async () => {
    let t = 1000;
    const k = yardimciKopru.kopruOlustur({ simdi: () => t });
    const ekle = await k.komutEkle({ tip: "konuEkle" }, 0);
    k.komutlariVer();
    t += yardimciKopru.KAYIP_MS + 1;
    esit(k.komutlariVer().komutlar.length, 0);
    const r = await k.sonuc(ekle.id, 0);
    dogru(r.bitti && r.cevap.kayip, JSON.stringify(r));
    t += yardimciKopru.CLAUDE_AKTIF_MS + 1;
    esit(k.komutlariVer().claudeAktif, false);
  });

  await test("MCP vazgeçtikten sonra teslim edilmemiş komut iptal olur, uzantı gelince çalışmaz", async () => {
    // Gerçek risk: komut() 4 dk sonra "almadı" der, rehber tekrar çağırtır; kuyrukta kalan ilk komut
    // Chrome açılınca ikinci kez çalışırdı (gorselDegistir/kapakUret/konuEkle: kredi, ikinci iş).
    let t = 1000;
    const k = yardimciKopru.kopruOlustur({ simdi: () => t });
    const ekle = await k.komutEkle({ tip: "kapakUret" }, 0, 60000);
    t += 60000 + yardimciKopru.TESLIM_PAYI_MS + 1;
    esit(k.komutlariVer("kanal-a").komutlar.length, 0, "süresi dolan komut teslim edilmemeli");
    const r = await k.sonuc(ekle.id, 0);
    dogru(r.bitti && r.cevap.suresiDoldu, JSON.stringify(r));
    // Süresi dolmamış komut yine teslim edilir.
    await k.komutEkle({ tip: "tik" }, 0, 60000);
    esit(k.komutlariVer("kanal-a").komutlar.length, 1);
  });

  grup("mcp köprüsü — MCP sunucusu uçtan uca");

  await test("MCP aracı → yardımcı → (sahte) uzantı → cevap; yetkisiz ve tarayıcı istekleri reddedilir", async () => {
    const fetchOnceki = globalThis.fetch; globalThis.fetch = fetchGercek;
    const kopru = yardimciKopru.kopruOlustur();
    const anahtar = "a".repeat(64);
    const jsonOku = (req) => new Promise((coz, red) => { let b = ""; req.on("data", (d) => b += d); req.on("end", () => { try { coz(b ? JSON.parse(b) : {}); } catch (e) { red(e); } }); });
    const cevap = (res, s, g) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(g)); };
    const sunucu = http.createServer(async (req, res) => {
      const islendi = await yardimciKopru.rota(req, res, req.url.split("?")[0], { kopru, mcpAnahtar: anahtar, jsonOku, cevap, uzantiYetkili: () => true });
      if (!islendi) cevap(res, 404, { ok: false });
    });
    await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
    const port = sunucu.address().port;
    // Sahte uzantı: kuyruğu yoklar, işleri listeler.
    const uzanti = setInterval(() => {
      for (const k of kopru.komutlariVer("deneme").komutlar) {
        kopru.sonucYaz(k.id, k.mesaj.tip === "mcpIsler" ? { ok: true, isler: [{ id: "j1", karar: "konu_sec" }] } : { ok: false, hata: "yok" });
      }
    }, 20);
    try {
      // Araçlar gerçek repodaki anahtar dosyalarından yardımcı bulur; testte çalışan gerçek
      // yardımcıya dokunmamak için komut() doğrudan sahte yardımcıya yöneltiliyor.
      const c = await mcp.komut({ port, anahtar }, { tip: "mcpIsler" }, 5000);
      esit(c.isler[0].karar, "konu_sec");
      const yetkisiz = await fetch(`http://127.0.0.1:${port}/mcp/claude/durum`);
      esit(yetkisiz.status, 401);
      const tarayici = await fetch(`http://127.0.0.1:${port}/mcp/claude/durum`, { headers: { Origin: "https://kotu.site", Authorization: "Bearer " + anahtar } });
      esit(tarayici.status, 403);
    } finally {
      clearInterval(uzanti);
      sunucu.closeAllConnections();
      await new Promise((r) => sunucu.close(r));
      // fetch'in bağlantı havuzu kapanışı işlesin: yoksa Windows'ta process.exit libuv iddiasıyla düşüyor.
      await new Promise((r) => setTimeout(r, 100));
      globalThis.fetch = fetchOnceki;
    }
  });

  // Gerçek HTTP üzerinde sahte yardımcı + sahte uzantı. `uzantiCevabi(mesaj)` uzantının cevabı.
  async function sahteOrtam(uzantiCevabi) {
    const fetchOnceki = globalThis.fetch; globalThis.fetch = fetchGercek;
    const kopru = yardimciKopru.kopruOlustur();
    const anahtar = "b".repeat(64);
    const gelen = [];
    const jsonOku = (req) => new Promise((coz, red) => { let b = ""; req.on("data", (d) => b += d); req.on("end", () => { try { coz(b ? JSON.parse(b) : {}); } catch (e) { red(e); } }); });
    const cevap = (res, s, g) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(g)); };
    const sunucu = http.createServer(async (req, res) => {
      if (!(await yardimciKopru.rota(req, res, req.url.split("?")[0], { kopru, mcpAnahtar: anahtar, jsonOku, cevap, uzantiYetkili: () => true }))) cevap(res, 404, { ok: false });
    });
    await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
    const h = { port: sunucu.address().port, anahtar };
    const uzanti = setInterval(() => {
      for (const k of kopru.komutlariVer("deneme").komutlar) { gelen.push(k.mesaj); kopru.sonucYaz(k.id, uzantiCevabi(k.mesaj)); }
    }, 15);
    mcp._seciciKur(async () => h);
    mcp._onayBeklemeAyarla(20, 2); // gerçek 5 sn × 18 tur sahte ortamda hiç değişmez; test 90 sn beklemesin
    const arac = async (ad, args) => {
      const r = await mcp.isle({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: ad, arguments: args } });
      return { hata: !!r.isError, metin: r.content[0].text, json: (() => { try { return JSON.parse(r.content[0].text); } catch (e) { return null; } })() };
    };
    const kapat = async () => {
      mcp._seciciKur(null);
      clearInterval(uzanti);
      sunucu.closeAllConnections();
      await new Promise((r) => sunucu.close(r));
      await new Promise((r) => setTimeout(r, 100));
      globalThis.fetch = fetchOnceki;
    };
    return { gelen, arac, kapat };
  }

  await test("bekle: akış duraklatılmışsa bir kez kendisi ilerletir ve karar gelince döner", async () => {
    let tik = 0;
    const o = await sahteOrtam((m) => {
      if (m.tip === "tik") { tik++; return { ok: true }; }
      if (m.tip === "mcpLoglar") return { ok: true, satirlar: [] };
      if (m.tip === "mcpIs") return tik ? { ok: true, is: { id: "j1", durum: "ONAY_BEKLIYOR_GORSEL", karar: "gorsel_onayi" } }
        : { ok: true, is: { id: "j1", durum: "FLOW_URETIM", karar: null }, duraklatildi: true };
      return { ok: false, hata: "yok" };
    });
    try {
      const r = await o.arac("bekle", { is_id: "j1", en_fazla_dk: 1 });
      dogru(!r.hata, r.metin);
      esit(r.json.karar, "gorsel_onayi");
      esit(r.json.otomatik_ilerletildi, true);
      esit(tik, 1, "yalnız bir kez ilerletilmeli");
    } finally { await o.kapat(); }
  });

  await test("görsel onayı: GenAIPro kredisi senaryoya yetmezse onay GÖNDERİLMEZ, yetince gönderilir", async () => {
    let kalan = 0;
    const is = { id: "lot", durum: "ONAY_BEKLIYOR_GORSEL", karar: "gorsel_onayi", senaryo: "x".repeat(25000) };
    const o = await sahteOrtam((m) => m.tip === "mcpIs" ? { ok: true, is } : m.tip === "kredi" ? { ok: true, kalan } : { ok: true });
    try {
      let r = await o.arac("onayla", { is_id: "lot" });
      dogru(!r.hata && r.json && r.json.onaylandi === false && /yetersiz/.test(r.json.kredi_engeli), r.metin);
      dogru(!o.gelen.some((m) => m.tip === "onayVer"), "kredi yokken onay uzantıya gitmemeli");
      kalan = 40000;
      r = await o.arac("onayla", { is_id: "lot" });
      dogru(!r.hata && /Onaylandı/.test(r.metin), r.metin);
      esit(o.gelen.filter((m) => m.tip === "onayVer").length, 1);
    } finally { await o.kapat(); }
  });

  await test("test işinde ve prompt onayında GenAIPro kredisine bakılmaz", async () => {
    const isler = { t: { id: "t", karar: "gorsel_onayi", test: true, senaryo: "x".repeat(9000) }, p: { id: "p", karar: "prompt_onayi", senaryo: "x" } };
    const o = await sahteOrtam((m) => m.tip === "mcpIs" ? { ok: true, is: isler[m.id] } : m.tip === "kredi" ? { ok: true, kalan: 0 } : { ok: true });
    try {
      dogru(!(await o.arac("onayla", { is_id: "t" })).hata);
      dogru(!(await o.arac("onayla", { is_id: "p" })).hata);
      dogru(!o.gelen.some((m) => m.tip === "kredi"), "kredi sorulmamalı");
      esit(o.gelen.filter((m) => m.tip === "onayVer").length, 2);
    } finally { await o.kapat(); }
  });

  await test("is_detay: senaryo ve promptlar varsayılan gelmez; alan ve aralıkla parça parça gelir", async () => {
    const is = { id: "j", durum: "ONAY_BEKLIYOR_PROMPT", karar: "prompt_onayi", senaryo: "s".repeat(27000), senaryo_kelime: 4400,
      gorsel_promptlar: Array.from({ length: 232 }, (_, i) => `${i + 1}. prompt ${i + 1}`), kalite_raporu: "[OK]" };
    const o = await sahteOrtam((m) => m.tip === "mcpIs" ? { ok: true, is } : { ok: true });
    try {
      let r = await o.arac("is_detay", { is_id: "j" });
      dogru(!("senaryo" in r.json) && !("gorsel_promptlar" in r.json), "büyük alanlar varsayılan gelmemeli");
      esit([r.json.gorsel_prompt_sayisi, r.json.senaryo_karakter, r.json.kalite_raporu], [232, 27000, "[OK]"]);
      dogru(r.metin.length < 3000, "özet küçük kalmalı: " + r.metin.length);
      r = await o.arac("is_detay", { is_id: "j", alanlar: ["gorsel_promptlar"], prompt_araligi: "40-42" });
      esit(r.json.gorsel_promptlar, ["40. prompt 40", "41. prompt 41", "42. prompt 42"]);
      dogru((await o.arac("is_detay", { is_id: "j", alanlar: ["gorsel_promptlar"], prompt_araligi: "230-240" })).hata, "aralık dışı reddedilmeli");
    } finally { await o.kapat(); }
  });

  await test("gorselleri_kaydet aralığı 0 tabanlı indekse çevirir; kare yolu iş klasöründen kaçamaz", async () => {
    const o = await sahteOrtam((m) => m.tip === "mcpGorselKaydet" ? { ok: true, dosyalar: m.indeksler.map((i) => ({ sira: i + 1, yol: `C:/k/isler/is/gorseller/kare-${i + 1}.jpg` })), eksik: [] } : { ok: true });
    try {
      const r = await o.arac("gorselleri_kaydet", { is_id: "j", siralar: "3-4" });
      esit(o.gelen.find((m) => m.tip === "mcpGorselKaydet").indeksler, [2, 3]);
      esit(r.json.adet, 2);
    } finally { await o.kapat(); }
    const kanal = require("../ffmpeg-helper/kanal.js");
    dogru(/gorseller[\\/]kare-012\.jpg$/.test(kanal.isGorselYolu("C:/r", "kanal-a", "2026-10-04_is", "kare-012.jpg")));
    for (const [is, ad] of [["../dis", "kare-001.jpg"], ["is", "../../x.jpg"], ["is", "kare-1.exe"]]) {
      let hata = null;
      try { kanal.isGorselYolu("C:/r", "kanal-a", is, ad); } catch (e) { hata = e; }
      dogru(hata, `${is}/${ad} reddedilmeli`);
    }
  });

  await test("kapak_uret: üretimi başlatır, tamam olunca kapakları yazdırır; sadece_kaydet üretmez", async () => {
    let durum = "uretiliyor";
    const o = await sahteOrtam((m) => m.tip === "kapakUret" ? (durum = "tamam", { ok: true, basladi: true })
      : m.tip === "mcpIs" ? { ok: true, is: { id: "j", durum: "SESLENDIRME", karar: null, kapak: { durum } } }
      : m.tip === "mcpKapakKaydet" ? { ok: true, durum, dosyalar: [{ paket: "A", yol: "x/kapak-A-1.jpg" }, { paket: "B", yol: "x/kapak-B-1.jpg" }] } : { ok: true });
    try {
      const r = await o.arac("kapak_uret", { is_id: "j" });
      dogru(!r.hata, r.metin);
      esit(r.json.uretildi, true);
      esit(r.json.dosyalar.map((d) => d.paket), ["A", "B"]);
      esit(o.gelen.filter((m) => m.tip === "kapakUret").length, 1);
      const k = await o.arac("kapak_uret", { is_id: "j", sadece_kaydet: true });
      esit(o.gelen.filter((m) => m.tip === "kapakUret").length, 1, "sadece_kaydet üretim başlatmamalı");
      esit(k.json.dosyalar.length, 2);
    } finally { await o.kapat(); }
  });

  await test("MCP çıktısında yalnız vekil kod birimleri U+FFFD olur (UTF-8'e yazılabilir)", () => {
    const bozuk = "Hebrew \u05d0 ok, lone \udc90 here, pair \ud83d\ude00 kept";
    const m = mcp._metin(bozuk);
    dogru(!m.includes("\udc90") && m.includes("\ufffd") && m.includes("\ud83d\ude00") && m.includes("\u05d0"), JSON.stringify(m));
    const j = mcp._metin({ p: bozuk });
    dogru(!j.includes("\\udc90"), "kaçış dizisi olarak yalnız vekil kalmamalı: " + j);
    const geri = JSON.parse(j).p;
    dogru(geri.includes("\ufffd") && geri.includes("\ud83d\ude00") && !geri.includes("\udc90"), "JSON geçerli ve temiz kalmalı: " + JSON.stringify(geri));
  });

  await test("isler sadece_aktif: bitmiş işler elenir, sayılar döner", async () => {
    const o = await sahteOrtam((m) => m.tip === "mcpIsler" ? { ok: true, isler: [
      { id: "a", durum: "TAMAM" }, { id: "b", durum: "FLOW_URETIM" }, { id: "c", durum: "IPTAL" }, { id: "d", durum: "HATA" }] } : { ok: true });
    try {
      const hepsi = await o.arac("isler", {});
      esit(hepsi.json.length, 4, "varsayılan tümü");
      const aktif = await o.arac("isler", { sadece_aktif: true });
      esit(aktif.json.isler.map((i) => i.id), ["b", "d"], "HATA süren iş sayılır, TAMAM/IPTAL elenir");
      esit(aktif.json.bitmis, 2);
    } finally { await o.kapat(); }
  });

  await test("baslik_sec verilen sırayı korur ve a_basligi'nı geçirir; gorsel_degistir siralar aralığını 0 tabanlı yollar", async () => {
    const o = await sahteOrtam((m) => m.tip === "mcpIs" ? { ok: true, is: { id: "j", durum: "ONAY_BEKLIYOR_GORSEL", karar: "gorsel_onayi" } } : { ok: true });
    try {
      dogru(!(await o.arac("baslik_sec", { is_id: "j", siralar: [11, 2, 6], a_basligi: "Karşı çerçeve" })).hata);
      const b = o.gelen.find((m) => m.tip === "baslikSec");
      esit(b.indeksler, [10, 1, 5], "sıra numaraya göre dizilmemeli");
      esit(b.aBasligi, "Karşı çerçeve");
      const r = await o.arac("gorsel_degistir", { is_id: "j", siralar: "17-18,40", bekle: false });
      dogru(!r.hata, r.metin);
      esit(o.gelen.filter((m) => m.tip === "gorselDegistir").length, 0, "çoklu kare tek tek gönderilmez");
      esit(o.gelen.filter((m) => m.tip === "gorselDegistirToplu").map((m) => m.indeksler), [[16, 17, 39]], "tek toplu komut, 0 tabanlı");
      esit(r.json.kuyruga_alinan, [17, 18, 40]);
    } finally { await o.kapat(); }
  });

  await test("gorsel_degistir toplu: bekler, yenilenen/kalan raporu iş detayından; ara_ver varsayılan kapalı", async () => {
    let yoklama = 0;
    const o = await sahteOrtam((m) => {
      if (m.tip === "gorselDegistirToplu") return { ok: true, istek: 77, adet: m.indeksler.length };
      if (m.tip === "mcpIs") {
        yoklama++;
        if (yoklama < 3) return { ok: true, is: { id: "j", durum: "GORSEL_DEGISTIRME", son_yeniden_uretim: { istek: 77, istenen: [3, 4, 5, 9], yenilenen: [3, 4, 5], sirada: [9] } } };
        return { ok: true, is: { id: "j", durum: "ONAY_BEKLIYOR_GORSEL", son_yeniden_uretim: { istek: 77, istenen: [3, 4, 5, 9], yenilenen: [3, 4, 5, 9], bitti: true } } };
      }
      return { ok: true };
    });
    mcp._degistirYoklamaAyarla(20);
    try {
      const t0 = Date.now();
      const r = await o.arac("gorsel_degistir", { is_id: "j", siralar: "3-5,9" });
      dogru(!r.hata, r.metin);
      esit(r.json.yenilenen, [3, 4, 5, 9]);
      esit(r.json.kalan, undefined);
      dogru(Date.now() - t0 < 5000, "ara_ver kapalıyken 20-40 sn bekleme yok");
      esit(o.gelen.filter((m) => m.tip === "gorselDegistirToplu").length, 1);
    } finally { mcp._degistirYoklamaAyarla(10000); await o.kapat(); }
  });

  await test("gorsel_degistir toplu: Flow reddi → yenilenen + kalan + prompt notu; başka isteğin raporu karışmaz", async () => {
    const o = await sahteOrtam((m) => {
      if (m.tip === "gorselDegistirToplu") return { ok: true, istek: 78 };
      if (m.tip === "mcpIs") return { ok: true, is: { id: "j", durum: "ONAY_BEKLIYOR_GORSEL",
        son_yeniden_uretim: { istek: 78, istenen: [10, 11, 12, 13], yenilenen: [10], kalan: [11, 12, 13], hata: "kare 11 reddedildi — Flow bu görseli üretmedi", bitti: true } } };
      return { ok: true };
    });
    mcp._degistirYoklamaAyarla(20);
    try {
      const r = await o.arac("gorsel_degistir", { is_id: "j", siralar: "10-13" });
      esit(r.json.yenilenen, [10]);
      esit(r.json.kalan, [11, 12, 13]);
      dogru(/reddedildi/.test(r.json.hata) && /duzenle/.test(r.json.not), r.metin);
    } finally { mcp._degistirYoklamaAyarla(10000); await o.kapat(); }
    const o2 = await sahteOrtam((m) => {
      if (m.tip === "gorselDegistirToplu") return { ok: true, istek: 80 };
      if (m.tip === "mcpIs") return { ok: true, is: { id: "j", durum: "ONAY_BEKLIYOR_GORSEL", son_yeniden_uretim: { istek: 79, yenilenen: [1, 2], bitti: true } } };
      return { ok: true };
    });
    mcp._degistirYoklamaAyarla(20);
    try {
      const r = await o2.arac("gorsel_degistir", { is_id: "j", siralar: "5-6" });
      esit(r.json.yenilenen, [], "eski isteğin raporu bu çağrıya yazılmaz");
    } finally { mcp._degistirYoklamaAyarla(10000); await o2.kapat(); }
  });

  await test("gorsel_degistir: henüz üretilmemiş kare reddi beklenmez; ara_ver: true eski tek tek yolu kullanır", async () => {
    const o = await sahteOrtam((m) => m.tip === "gorselDegistirToplu"
      ? { ok: false, hata: "bu kare henuz hazir degil veya akis su anda mesgul (henüz üretilmemiş: kare 200)" }
      : m.tip === "mcpIs" ? { ok: true, is: { id: "j", durum: "ONAY_BEKLIYOR_GORSEL" } } : { ok: true });
    try {
      const t0 = Date.now();
      const r = await o.arac("gorsel_degistir", { is_id: "j", siralar: "199-200" });
      dogru(Date.now() - t0 < 5000, "3 dk meşgul döngüsüne girmez");
      esit(r.json.kalan, [199, 200]);
      dogru(/henüz üretilmemiş/.test(r.json.hata), r.metin);
      const r2 = await o.arac("gorsel_degistir", { is_id: "j", siralar: "5-6", ara_ver: true, bekle: false });
      dogru(!r2.hata, r2.metin);
      esit(o.gelen.filter((m) => m.tip === "gorselDegistir").map((m) => m.indeks), [4], "ara_ver: true → tek tek");
    } finally { await o.kapat(); }
  });

  await test("talimat: kalite kapısında sağlayıcıya yeniden yazdırma yok, görsel onayında kareler incelenir", () => {
    dogru(/"duzelt" KULLANMA/.test(mcp.REHBER));
    dogru(/gorselleri_kaydet/.test(mcp.REHBER) && /kredi_engeli/.test(mcp.REHBER));
    dogru(/atla_karar/.test(mcp.REHBER) && /bayat_isaretleme/.test(mcp.REHBER) && /a_basligi/.test(mcp.REHBER));
    dogru(/kapak_uret/.test(mcp.REHBER), "rehber kapak üretimini anlatmalı");
    // Claude Code talimatı 2048 karakterde kesiyor: kısa talimat sığmalı ve rehberi işaret etmeli.
    dogru(mcp.TALIMAT.length < 2000, "talimat " + mcp.TALIMAT.length + " karakter");
    dogru(/rehber/.test(mcp.TALIMAT));
  });

  await test("MCP protokolü: initialize talimat verir, araç listesi şemalı, bilinmeyen yöntem hata", async () => {
    const ilk = await mcp.isle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    esit(ilk.protocolVersion, "2025-06-18");
    dogru(/TAM OTOMATİK/.test(ilk.instructions));
    const liste = await mcp.isle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const adlar = liste.tools.map((t) => t.name);
    for (const ad of ["rehber", "artifact_kurtar", "yeni_video", "bekle", "konu_sec", "baslik_sec", "onayla", "duzenle", "yeniden_dene", "gorselleri_kaydet", "kredi"]) dogru(adlar.includes(ad), ad);
    dogru(liste.tools.every((t) => t.inputSchema && t.inputSchema.type === "object"));
    esit(await mcp.isle({ jsonrpc: "2.0", method: "notifications/initialized" }), undefined);
    let hata = null;
    try { await mcp.isle({ jsonrpc: "2.0", id: 3, method: "yok/boyle" }); } catch (e) { hata = e; }
    esit(hata && hata.code, -32601);
  });
}
