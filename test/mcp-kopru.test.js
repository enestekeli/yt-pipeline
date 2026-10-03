// Claude Code köprüsü: uzantı tarafı (lib/mcp-kopru.js), yardımcı kuyruğu (ffmpeg-helper/mcp-kopru.js)
// ve MCP sunucusu (ffmpeg-helper/mcp/sunucu.js) uçtan uca.

import http from "node:http";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";
import { kararNoktasi, isDetayi, komutCalistir, kopruKur, MCP_IZINLI_MESAJLAR } from "../yt-extension/lib/mcp-kopru.js";

const require = createRequire(import.meta.url);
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
    esit(kararNoktasi({ durum: "HATA" }), "hata");
  });

  await test("iş detayı: öneriler ve promptlar 1'den numaralı, konu önerileri yalnız seçim beklerken", () => {
    const d = isDetayi({ id: "j", durum: "ONAY_BEKLIYOR_KONU", konu_onerileri: ["a", { baslik: "b", heroMechanism: "m" }], gorsel_promptlar: ["p1", "p2"] });
    esit(d.konu_onerileri.map((k) => k.sira), [1, 2]);
    esit(d.konu_onerileri[1].mekanizma, "m");
    esit(d.gorsel_promptlar, ["1. p1", "2. p2"]);
    dogru(!("konu_onerileri" in isDetayi({ id: "j", durum: "SENARYO_YAZILIYOR", konu_onerileri: ["a"] })), "seçim sonrası öneriler gelmemeli");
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
    esit(islenen, { tip: "onayVer", id: "j1" });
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

  grup("mcp köprüsü — MCP sunucusu uçtan uca");

  await test("MCP aracı → yardımcı → (sahte) uzantı → cevap; yetkisiz ve tarayıcı istekleri reddedilir", async () => {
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
    }
  });

  await test("MCP protokolü: initialize talimat verir, araç listesi şemalı, bilinmeyen yöntem hata", async () => {
    const ilk = await mcp.isle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    esit(ilk.protocolVersion, "2025-06-18");
    dogru(/TAM OTOMATİK/.test(ilk.instructions));
    const liste = await mcp.isle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const adlar = liste.tools.map((t) => t.name);
    for (const ad of ["yeni_video", "bekle", "konu_sec", "baslik_sec", "onayla", "duzenle", "yeniden_dene"]) dogru(adlar.includes(ad), ad);
    dogru(liste.tools.every((t) => t.inputSchema && t.inputSchema.type === "object"));
    esit(await mcp.isle({ jsonrpc: "2.0", method: "notifications/initialized" }), undefined);
    let hata = null;
    try { await mcp.isle({ jsonrpc: "2.0", id: 3, method: "yok/boyle" }); } catch (e) { hata = e; }
    esit(hata && hata.code, -32601);
  });
}
