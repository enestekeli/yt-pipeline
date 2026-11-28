// Claude Code köprüsü (yardımcı tarafı): MCP sunucusu ile uzantı arasındaki komut kuyruğu.
//
//   Claude Code ⇄ mcp/sunucu.js ──POST /mcp/claude/komut──▶ [kuyruk] ◀──POST /mcp/uzanti/komutlar── uzantı
//                                ◀─────── cevap ──────────  [kuyruk] ◀──POST /mcp/uzanti/sonuc──────
//
// İki ayrı anahtar: uzantı mevcut oturum anahtarıyla (TOKEN) gelir; MCP sunucusu Chrome
// dışında bir süreç olduğu için o anahtarı alamaz, ona ayrı bir anahtar dosyaya yazılır
// (<repo>/.mcp/helper-<port>.json, .gitignore'da). Dosyayı okuyabilen yerel süreç zaten
// kullanıcının kendisi; /session'ın Origin'siz isteğe verdiği anahtarla aynı tehdit modeli.
//
// Durable journal is optional for isolated unit tests; the listening helper enables it.
// Komut uzantıya BİR KEZ teslim edilir, tekrar gönderilmez: "yeni iş aç" gibi bir komutun iki
// kez çalışması, hiç çalışmamasından kötü. Sonucu gelmeyen teslim edilmiş komut "kayıp"
// sayılır; Claude durumu iş detayından kontrol eder.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { isDeepStrictEqual } = require("node:util");
const baseline = require("./baseline.js");
const { journalAc } = require("./mcp-journal.js");

const CLAUDE_AKTIF_MS = 15 * 60 * 1000; // bu süre içinde Claude geldiyse uzantı sık yoklar
const KAYIP_MS = 20 * 60 * 1000;        // teslim edilip sonucu gelmeyen komut (en uzun araç bütçesi 15 dk'dan büyük)
const TESLIM_PAYI_MS = 30 * 1000;       // MCP vazgeçtikten sonra teslimin hâlâ sayılacağı pay
const SAKLAMA_MS = 60 * 60 * 1000;      // biten komut kaydı
const MAKS_BEKLEME_MS = 120 * 1000;
// Uzantının uzun yoklaması: istek, komut gelene kadar en çok bu kadar açık tutulur. MV3 worker'ı
// 30 sn boşta kalınca kapanıyor; her tur depo okuduğu için 25 sn'nin altında kalınır.
const UZANTI_BEKLEME_MS = 25 * 1000;

function kopruOlustur({ simdi = () => Date.now(), journalDir = null } = {}) {
  const journal = journalDir ? journalAc(journalDir) : null;
  const komutlar = journal ? journal.records : new Map();
  function kaydet(k) { if (journal) journal.put(k); komutlar.set(k.id,k); }
  function sil(id) { if (journal) journal.remove(id); komutlar.delete(id); }
  function mesajHash(m) { return crypto.createHash("sha256").update(JSON.stringify(m)).digest("hex"); } // id → { id, mesaj, durum: bekliyor|alindi|bitti, cevap, olusma, alinma }
  const bekleyenler = new Map(); // id → Set<resolve>
  const uzantiBekleyenler = new Set(); // komut gelince uyandırılacak uzun yoklamalar
  let sonClaude = 0;
  let sonUzanti = 0;
  let uzantiKanal = "";

  function temizle() {
    const t = simdi();
    for (const [id, k] of komutlar) {
      if (k.durum === "alindi" && t - k.alinma > KAYIP_MS) {
        bitir(id, { ok: false, kayip: true, hata: "uzantı komutu aldı ama sonuç bildirmedi (worker yeniden başlamış olabilir) — işin durumunu kontrol et, körlemesine tekrarlama" });
      }
      if (k.durum === "bitti" && t - k.bitis > SAKLAMA_MS) sil(id);
      // MCP tarafı (sunucu.js komut) enFazlaMs sonra "almadı" diye vazgeçiyor ve rehber tekrar
      // çağırtıyor; komut kuyrukta kalırsa Chrome açılınca İKİ kez çalışırdı (gorselDegistir,
      // kapakUret, konuEkle: kredi/ikinci iş). Süresi dolan teslim edilmez, kapanır.
      if (k.durum === "bekliyor" && k.sonGecerlilik && t >= k.sonGecerlilik) {
        bitir(id, { ok: false, suresiDoldu: true, hata: "komut teslim edilmeden süresi doldu; uzantı gelince tekrar çağır" });
      }
      if (k.durum === "bekliyor" && t - k.olusma > SAKLAMA_MS) bitir(id, { ok:false, suresiDoldu:true, hata:"MCP command expired" });
    }
  }

  function bitir(id, cevap) {
    const k = komutlar.get(id);
    if (!k || k.durum === "bitti") return false;
    const done = { ...k, durum:"bitti", cevap, bitis:simdi() };
    delete done.mesaj;
    kaydet(done);
    baseline.yaz("mcp_end", { id, sonuc: cevap.kayip ? "kayip" : cevap.suresiDoldu ? "suresi_doldu" : cevap.ok ? "ok" : "hata", sureMs: done.bitis - done.olusma, ...(done.alinma != null ? { islemMs: done.bitis - done.alinma } : {}) });
    for (const coz of bekleyenler.get(id) || []) coz();
    bekleyenler.delete(id);
    return true;
  }

  function sonucBekle(id, ms) {
    const k = komutlar.get(id);
    if (!k || k.durum === "bitti" || ms <= 0) return Promise.resolve();
    return new Promise((coz) => {
      const set = bekleyenler.get(id) || new Set();
      bekleyenler.set(id, set);
      const uyandir = () => {
        clearTimeout(zaman);
        set.delete(uyandir);
        if (!set.size && bekleyenler.get(id) === set) bekleyenler.delete(id);
        coz();
      };
      const zaman = setTimeout(uyandir, Math.min(ms, MAKS_BEKLEME_MS));
      set.add(uyandir);
    });
  }

  function sonucGorunumu(id) {
    const k = komutlar.get(id);
    if (!k) return { ok: false, hata: "komut bulunamadı (yardımcı yeniden başlamış olabilir)" };
    if (k.durum === "bitti") return { ok: true, id, bitti: true, cevap: k.cevap };
    return { ok: true, id, bitti: false, teslim: k.durum === "alindi",
      not: k.durum === "bekliyor"
        ? "uzantı komutu henüz almadı — Chrome açık mı? Worker uyuyorsa en geç ~1 dk içinde alır"
        : "uzantı komutu aldı, işliyor" };
  }

  return {
    // --- MCP sunucusu (Claude) ---
    async komutEkle(mesaj, bekleMs, enFazlaMs, istekId, journalId) {
      sonClaude = simdi();
      temizle();
      if (!mesaj || typeof mesaj !== "object" || typeof mesaj.tip !== "string") {
        return { ok: false, hata: "mesaj.tip gerekli" };
      }
      if (istekId != null && (!journal || journalId !== journal.journalId || !/^[a-f0-9]{16}$/.test(istekId)))
        return { ok:false, hata:"MCP journal identity or request ID mismatch" };
      const id = istekId || crypto.randomBytes(8).toString("hex");
      const mh = mesajHash(mesaj);
      const existing = komutlar.get(id);
      if (existing) {
        if (existing.mesajHash !== mh) return { ok:false, hata:"MCP request ID reused with different payload" };
        await sonucBekle(id, Number(bekleMs)||0);
        return sonucGorunumu(id);
      }
      const toplam = Number(enFazlaMs) > 0 ? Math.min(Number(enFazlaMs), 30*60*1000) : 4 * 60 * 1000;
      kaydet({ id, mesaj, mesajHash:mh, durum:"bekliyor", olusma:simdi(), sonGecerlilik:simdi()+toplam+(istekId?0:TESLIM_PAYI_MS) });
      baseline.yaz("mcp_enqueue", { id, bekleyen: [...komutlar.values()].filter(k => k.durum === "bekliyor").length });
      for (const uyandir of uzantiBekleyenler) uyandir();
      uzantiBekleyenler.clear();
      await sonucBekle(id, Number(bekleMs) || 0);
      return sonucGorunumu(id);
    },
    async sonuc(id, bekleMs) {
      sonClaude = simdi();
      temizle();
      await sonucBekle(id, Number(bekleMs) || 0);
      return sonucGorunumu(id);
    },
    durum() {
      sonClaude = simdi();
      temizle();
      return { ok: true, ...(journal ? {journalId:journal.journalId}:{}), kanal: uzantiKanal || null, uzanti_son_gorulme_sn: sonUzanti ? Math.round((simdi() - sonUzanti) / 1000) : null,
        bekleyen: [...komutlar.values()].filter((k) => k.durum !== "bitti").length };
    },
    // --- Uzantı ---
    // Uzun yoklama: bekleyen komut yoksa yenisi gelene kadar (en çok UZANTI_BEKLEME_MS) bekler.
    // Teslim burada YAPILMAZ: bağlantı bu arada koptuysa komut "alındı" sayılıp kaybolmasın diye
    // rota bağlantıyı kontrol edip komutlariVer'i ayrıca çağırır.
    komutBekle(ms) {
      sonUzanti = simdi();
      const sure = Math.min(Number(ms) || 0, UZANTI_BEKLEME_MS);
      if (sure <= 0 || [...komutlar.values()].some((k) => k.durum === "bekliyor")) return Promise.resolve();
      return new Promise((coz) => {
        const zaman = setTimeout(() => { uzantiBekleyenler.delete(uyandir); coz(); }, sure);
        const uyandir = () => { clearTimeout(zaman); coz(); };
        uzantiBekleyenler.add(uyandir);
      });
    },
    komutlariVer(kanal) {
      sonUzanti = simdi();
      if (typeof kanal === "string") uzantiKanal = kanal;
      temizle();
      const verilecek = [...komutlar.values()].filter((k) => k.durum === "bekliyor");
      const teslim = [];
      for (const k of verilecek) {
        const next = {...k, durum:"alindi", alinma:simdi()};
        delete next.mesaj;
        try { kaydet(next); } catch (e) { if (!teslim.length) throw e; break; }
        teslim.push({id:k.id, mesaj:k.mesaj});
        baseline.yaz("mcp_deliver", {id:k.id,kuyrukMs:next.alinma-k.olusma});
      }
      return { ok:true, ...(journal?{journalId:journal.journalId}:{}), komutlar:teslim,
        claudeAktif: simdi() - sonClaude < CLAUDE_AKTIF_MS, uzunYoklama: true };
    },
    sonucYaz(id, cevap, journalId) {
      sonUzanti = simdi();
      if (journalId != null && journalId !== journal?.journalId) return {ok:true,kabul:false};
      const kimlik = String(id || "");
      const k = komutlar.get(kimlik);
      const sonuc = cevap && typeof cevap === "object" ? cevap : { ok: false, hata: "boş cevap" };
      if (k && k.durum === "bitti" && isDeepStrictEqual(k.cevap, sonuc)) {
        return { ok: true, kabul: false, tekrar: true };
      }
      if (!k || k.durum !== "alindi") return {ok:true,kabul:false};
      return { ok: true, kabul: bitir(kimlik, sonuc) };
    },
  };
}

// MCP sunucusunun bu yardımcıyı bulacağı anahtar dosyası.
function anahtarDosyasiYaz(repoKok, port, anahtar) {
  const dizin = path.join(repoKok, ".mcp");
  fs.mkdirSync(dizin, { recursive: true });
  const dosya = path.join(dizin, `helper-${port}.json`);
  fs.writeFileSync(dosya, JSON.stringify({ port, anahtar, pid: process.pid, baslangic: new Date().toISOString() }, null, 2), { mode: 0o600 });
  return dosya;
}

function anahtarGecerli(req, anahtar) {
  const gelen = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (gelen.length !== anahtar.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(gelen), Buffer.from(anahtar)); } catch (e) { return false; }
}

// Değer içindeki gizli dizgeleri "***" yapar (derin; JSON üzerinden). Anahtarlar kayda, akış
// kaydına ya da Claude'a giden çıktıya düşmesin diye uzantının her sonucu buradan geçer.
function maskele(deger, gizliler) {
  const liste = (gizliler || []).filter((g) => typeof g === "string" && g.length >= 8);
  if (!liste.length || deger == null) return deger;
  let metin = JSON.stringify(deger);
  let degisti = false;
  for (const g of liste) {
    const kacisli = JSON.stringify(g).slice(1, -1);
    if (metin.includes(kacisli)) { metin = metin.split(kacisli).join("***"); degisti = true; }
  }
  return degisti ? JSON.parse(metin) : deger;
}

// /mcp/* uçları. İşlendiyse true döner. `uzantiYetkili` uzantının oturum anahtarını denetler.
async function rota(req, res, url, { kopru, mcpAnahtar, uzantiYetkili, jsonOku, cevap, gizliler = () => [] }) {
  if (!url.startsWith("/mcp/")) return false;
  const sorgu = new URL(req.url, "http://x").searchParams;

  if (url.startsWith("/mcp/uzanti/")) {
    if (!uzantiYetkili(req)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return true; }
    if (req.method === "POST" && url === "/mcp/uzanti/komutlar") {
      const veri = await jsonOku(req).catch(() => ({}));
      if (veri && Number(veri.bekleMs) > 0) {
        await kopru.komutBekle(Number(veri.bekleMs));
        // Uzantı beklerken gittiyse (worker kapandı) komut teslim edilmez; sonraki yoklamada alır.
        if (res.destroyed || res.writableEnded || (req.socket && req.socket.destroyed)) return true;
      }
      cevap(res, 200, kopru.komutlariVer(veri && veri.kanal));
      return true;
    }
    if (req.method === "POST" && url === "/mcp/uzanti/sonuc") {
      const veri = await jsonOku(req);
      cevap(res, 200, kopru.sonucYaz(veri.id, maskele(veri.cevap, gizliler()), veri.journalId));
      return true;
    }
  }

  if (url.startsWith("/mcp/claude/")) {
    // Tarayıcıdan gelen istek (Origin başlığı olan) reddedilir: bu uçlar yalnız yerel MCP süreci için.
    if (req.headers.origin) { cevap(res, 403, { ok: false, hata: "tarayıcıdan erişilemez" }); return true; }
    if (!anahtarGecerli(req, mcpAnahtar)) { cevap(res, 401, { ok: false, hata: "yetkisiz" }); return true; }
    if (req.method === "GET" && url === "/mcp/claude/durum") { cevap(res, 200, kopru.durum()); return true; }
    if (req.method === "POST" && url === "/mcp/claude/komut") {
      const veri = await jsonOku(req);
      cevap(res, 200, await kopru.komutEkle(veri.mesaj, veri.bekleMs, veri.enFazlaMs, veri.istekId, veri.journalId));
      return true;
    }
    const m = url.match(/^\/mcp\/claude\/sonuc\/([a-f0-9]{16})$/);
    if (req.method === "GET" && m) {
      if (sorgu.has("journal") && sorgu.get("journal") !== kopru.durum().journalId) { cevap(res,409,{ok:false,hata:"MCP journal identity mismatch"}); return true; }
      cevap(res, 200, await kopru.sonuc(m[1], Number(sorgu.get("bekle")) || 0));
      return true;
    }
  }

  cevap(res, 404, { ok: false, hata: "bilinmeyen köprü ucu" });
  return true;
}

module.exports = { maskele, kopruOlustur, anahtarDosyasiYaz, anahtarGecerli, rota, CLAUDE_AKTIF_MS, KAYIP_MS, TESLIM_PAYI_MS, UZANTI_BEKLEME_MS };
