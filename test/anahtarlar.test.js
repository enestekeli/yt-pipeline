// Format hazırlığı (2026-10-22): sabit uzantı kimliği, API anahtarları diskte, maskeleme.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";

const require = createRequire(import.meta.url);
const KOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const kimlik = require(path.join(KOK, "ffmpeg-helper", "uzanti-kimligi.js"));
const kanal = require(path.join(KOK, "ffmpeg-helper", "kanal.js"));
const kopru = require(path.join(KOK, "ffmpeg-helper", "mcp-kopru.js"));
const SABIT_KIMLIK = "mfndlhjnaofmgfodfdfleogpjklhhjce";

export default async function anahtarTestleri() {
  grup("format hazırlığı — sabit uzantı kimliği");

  await test("sabit kimlik açık anahtardan hep aynı; yol kimliği Chrome'un hesabıyla birebir (geçişte ikisi de geçerli)", () => {
    esit(kimlik.sabitKimlik(KOK), SABIT_KIMLIK, "sabit-kimlik.pub değişirse native-host ve depo kopar");
    const pub = fs.readFileSync(path.join(KOK, "yt-extension", "sabit-kimlik.pub"), "utf8").trim();
    dogru(/^[A-Za-z0-9+/=]{300,}$/.test(pub), "base64 açık anahtar olmalı");
    esit(kimlik.kimlikHesapla(pub), SABIT_KIMLIK);
    esit(kimlik.kimlikHesapla("kisa"), null);
    // Ölçüm: Chrome bu klasörü key'siz yüklediğinde verdiği kimlik.
    esit(kimlik.yolKimligi(["C:", "Users", "Windows", "Desktop", "din", "yt-extension"].join("\\")), "cehheikkleonpdfhgdcanpdldfnfhelp");
    const m = JSON.parse(fs.readFileSync(path.join(KOK, "yt-extension", "manifest.json"), "utf8"));
    if (m.key) esit(kimlik.kimlikHesapla(m.key), SABIT_KIMLIK, "manifest key'i sabit-kimlik.pub ile aynı olmalı");
    const gecerli = kimlik.gecerliKimlikler(KOK);
    dogru(gecerli.includes(SABIT_KIMLIK) && gecerli.includes(kimlik.etkinKimlik(KOK)), JSON.stringify(gecerli));
  });

  await test("helper başlatıcıları ve native-host kurulumu mutlak yol / sabit eski kimlik taşımaz", () => {
    const kur = fs.readFileSync(path.join(KOK, "ffmpeg-helper", "native-host", "kur.js"), "utf8");
    dogru(/gecerliKimlikler\(/.test(kur) && !/cehheikkleonpdfhgdcanpdldfnfhelp/.test(kur), "kur.js kimliği hesaplamalı, sabit yazmamalı");
    const sunucu = fs.readFileSync(path.join(KOK, "ffmpeg-helper", "server.js"), "utf8");
    dogru(/etkinKimlik\(/.test(sunucu) && /gecerliKimlikler\(/.test(sunucu), "server.js kimliği kendi konumundan hesaplamalı");
    const start = fs.readFileSync(path.join(KOK, "ffmpeg-helper", "start.bat"), "utf8");
    dogru(/cd \/d "%~dp0"/.test(start) && !/Desktop\\din/i.test(start), "start.bat göreli olmalı");
  });

  grup("format hazırlığı — API anahtarları diskte (secrets/anahtarlar.json)");

  await test("anahtar dosyası: yalnız bilinen alanlar, boş dize siler, accessToken yazılmaz; ayarlar.json'a anahtar girmez", () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-anahtar-"));
    kanal.yaz(kok, "k1", { format: { dil: "English" }, genaipro: { apiKey: "SIZMAMALI-123456", voiceId: "v1" }, youtubeAnalytics: { accessToken: "tok-123456789" } });
    const ayar = JSON.parse(fs.readFileSync(path.join(kok, "kanallar", "k1", "ayarlar.json"), "utf8"));
    esit(ayar.genaipro, { voiceId: "v1" }, "apiKey ayarlar.json'a yazılmamalı, diğer alan kalmalı");
    dogru(!ayar.youtubeAnalytics, "yalnız anahtar taşıyan grup tamamen düşmeli");
    esit(kanal.anahtarlarOku(kok, "k1"), { var: false, anahtarlar: {} });
    kanal.anahtarlarYaz(kok, "k1", { genaipro: { apiKey: " gp-anahtar-123456 " }, youtubeAnalytics: { clientId: "cid-12345678", accessToken: "kisa-omurlu-123456" }, baska: { x: "y" } });
    esit(kanal.anahtarlarOku(kok, "k1"), { var: true, anahtarlar: { genaipro: { apiKey: "gp-anahtar-123456" }, youtubeAnalytics: { clientId: "cid-12345678" } } });
    kanal.anahtarlarYaz(kok, "k1", { youtubeAnalytics: { clientSecret: "sec-12345678" } });
    esit(kanal.anahtarlarOku(kok, "k1").anahtarlar.youtubeAnalytics, { clientId: "cid-12345678", clientSecret: "sec-12345678" }, "üstüne yazılır, silinmez");
    kanal.anahtarlarYaz(kok, "k1", { youtubeAnalytics: { clientId: "", clientSecret: "" } });
    dogru(!kanal.anahtarlarOku(kok, "k1").anahtarlar.youtubeAnalytics, "boş dize alanı siler");
    dogru(fs.existsSync(path.join(kok, "kanallar", "k1", "secrets", "anahtarlar.json")));
    dogru(!JSON.stringify(kanal.oku(kok, "k1")).includes("gp-anahtar"), "profil okuması anahtar döndürmemeli");
    esit(kanal.gizliDegerler(kok), ["gp-anahtar-123456"]);
  });

  await test("MCP köprüsü: uzantının sonucundaki anahtar değerleri maskelenir (iç içe, kaçışlı)", () => {
    const sonuc = { ok: true, is: { hata: "genaipro 403 Bearer gp-anahtar-123456 reddedildi", alt: ["x", "gp-anahtar-123456"] }, kisa: "abc" };
    const m = kopru.maskele(sonuc, ["gp-anahtar-123456", "abc"]);
    esit(m.is.hata, "genaipro 403 Bearer *** reddedildi");
    esit(m.is.alt[1], "***");
    esit(m.kisa, "abc", "8 karakterden kısa değer maskelenmez (yanlış eşleşme)");
    esit(kopru.maskele(sonuc, []), sonuc);
    esit(kopru.maskele({ a: 'tırnak"li-anahtar-123' }, ['tırnak"li-anahtar-123']).a, "***");
  });

  await test("anahtar ucu: yalnız sabit uzantı origin'i + oturum jetonu; CORS başlığı kaldırılır; değer yazılmaz", () => {
    const s = fs.readFileSync(path.join(KOK, "ffmpeg-helper", "server.js"), "utf8");
    const fn = s.slice(s.indexOf("function anahtarYetkili"), s.indexOf("function tokenGecerli"));
    dogru(/ANAHTAR_ORIGINLERI\.has\(String\(req\.headers\.origin \|\| ""\)\) && tokenGecerli\(req\)/.test(fn), fn);
    const rota = s.slice(s.indexOf("\\/anahtarlar$/"), s.indexOf("// Aktif kanalın stil referansı"));
    dogru(/removeHeader/.test(rota) && /anahtarYetkili\(req\)/.test(rota), "rota CORS'u kaldırmalı ve yetki denetlemeli");
    dogru(/req\.method !== "POST"/.test(rota), "yalnız POST: service worker GET'te Origin göndermiyor");
    const istemci = fs.readFileSync(path.join(KOK, "yt-extension", "lib", "kanal-istemci.js"), "utf8");
    dogru(!/anahtarlar", \{ method: "GET"/.test(istemci) && /islem: "oku"/.test(istemci), "uzantı anahtarı POST ile okumalı");
    dogru(/gruplar: Object\.keys\(kayit\)/.test(rota), "yazım cevabı değer döndürmemeli");
    const sunucu = fs.readFileSync(path.join(KOK, "ffmpeg-helper", "mcp", "sunucu.js"), "utf8");
    dogru(!/secrets|\/anahtarlar|anahtarlarOku|anahtarlarYaz/.test(sunucu), "MCP sunucusunda anahtar dosyasına erişen araç olmamalı");
  });

  grup("format hazırlığı — uzantı: disk tek kaynak, kayıt maskesi");

  await test("senkron mantığı: disk kazanır, yalnız dolu alanlar yazılır, gizli yama tanınır", async () => {
    chromeKur();
    const a = await import("../yt-extension/lib/anahtarlar.js");
    esit(a.ayardanCikar({ genaipro: { apiKey: " k-123456789 ", voiceId: "v" }, youtubeAnalytics: { clientId: "", refreshToken: "r-123456789", accessToken: "t" } }),
      { genaipro: { apiKey: "k-123456789" }, youtubeAnalytics: { refreshToken: "r-123456789" } });
    esit(a.diskiUygula({ genaipro: { apiKey: "eski" } }, { genaipro: { apiKey: "yeni-123456789" } }), { genaipro: { apiKey: "yeni-123456789" } });
    esit(a.diskiUygula({ genaipro: { apiKey: "ayni-123456789" } }, { genaipro: { apiKey: "ayni-123456789" } }), null);
    esit(a.diskiUygula({ genaipro: { apiKey: "yerel-123456789" } }, { genaipro: { apiKey: "" } }), null, "boş disk değeri yereli ezmez");
    esit(a.yamadaGizliVar({ genaipro: { voiceId: "v" } }), false);
    esit(a.yamadaGizliVar({ youtubeAnalytics: { clientSecret: "" } }), true);
    esit(a.gizliDegerler({ genaipro: { apiKey: "k-123456789" }, youtubeAnalytics: { accessToken: "tok-123456789", clientId: "kisa" } }), ["k-123456789", "tok-123456789"]);
  });

  await test("kayıt maskesi: anahtar değeri hiçbir log satırına yazılmaz", async () => {
    const api = chromeKur();
    const log = await import("../yt-extension/lib/log.js?maske");
    log.gizliKaydet(["gp-anahtar-123456", "kisa"]);
    await log.uyari("SESLENDIRME", "genaipro 401: Bearer gp-anahtar-123456 reddedildi", { not: "gp-anahtar-123456" });
    await new Promise((r) => setTimeout(r, 50));
    const kayit = JSON.stringify((await api.storage.local.get("loglar")).loglar || []);
    dogru(!kayit.includes("gp-anahtar-123456") && kayit.includes("Bearer ***"), kayit.slice(-200));
  });

  grup("format hazırlığı — Bağlantılar ve format kanal profilinde");

  await test("Diske kaydet birleştirir: gönderilmeyen alanlar (ad, saglayicilar, evidencePolicy, diskteki format alanı) korunur", () => {
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-profil-"));
    const d = path.join(kok, "kanallar", "k1");
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "ayarlar.json"), JSON.stringify({ ad: "Kanal", saglayicilar: { kalite: "claude" }, evidencePolicy: { a: 1 },
      format: { dil: "English", sahneTipleri: "diskte düzenlendi" } }));
    kanal.yaz(kok, "k1", { format: { dil: "English", sesHizi: 1.0 }, claude: { projectUrl: "https://claude.ai/project/x" },
      genaipro: { apiKey: "SIZMAMALI-123456", voiceId: "v1", modelId: "eleven_v4" }, ffmpeg: { port: 8766 } });
    const a = JSON.parse(fs.readFileSync(path.join(d, "ayarlar.json"), "utf8"));
    esit(a.ad, "Kanal"); esit(a.saglayicilar, { kalite: "claude" }); esit(a.evidencePolicy, { a: 1 });
    esit(a.format.sahneTipleri, "diskte düzenlendi", "gönderilmeyen format alanı korunmalı");
    esit(a.format.sesHizi, 1.0);
    esit(a.genaipro, { voiceId: "v1", modelId: "eleven_v4" }, "apiKey profile girmemeli");
    esit(a.ffmpeg, { port: 8766 }); esit(a.claude.projectUrl, "https://claude.ai/project/x");
    fs.writeFileSync(path.join(d, "ayarlar.json"), "{ bozuk");
    let hata = null; try { kanal.yaz(kok, "k1", { format: {} }); } catch (e) { hata = e.message; }
    dogru(/okunamadı/.test(hata || ""), "bozuk dosyanın üstüne sessizce yazılmamalı");
  });

  await test("uzantı: Bağlantılar bölümü profilden uygulanır, yerel API anahtarı silinmez; diske giden bölümlerde anahtar yok", async () => {
    const { kanalUygula, kanalBolumleri, KANAL_ALANLARI } = await import("../yt-extension/lib/ayarlar.js");
    for (const a of ["claude", "flow", "genaipro", "ffmpeg"]) dogru(KANAL_ALANLARI.includes(a), a);
    const yerel = { genaipro: { apiKey: "yerel-anahtar-123", voiceId: "eski" }, ffmpeg: { port: 8765 },
      kanalOnbellek: { genaipro: { voiceId: "diskteki", modelId: "eleven_v4" }, ffmpeg: { port: 8768 }, flow: { projectId: "p1" } } };
    const u = kanalUygula(yerel);
    esit(u.genaipro, { apiKey: "yerel-anahtar-123", voiceId: "diskteki", modelId: "eleven_v4" });
    esit(u.ffmpeg.port, 8768); esit(u.flow.projectId, "p1");
    const b = kanalBolumleri({ ...u, flow: { projectId: "p1", referansCache: { p1: { name: "m", iz: "x" } } }, youtubeAnalytics: { clientSecret: "s" }, aktifKanal: "k" });
    esit(b.flow, { projectId: "p1" }, "Flow referans önbelleği diske gitmemeli");
    esit(b.genaipro, { voiceId: "diskteki", modelId: "eleven_v4" }, "apiKey diske gitmemeli");
    dogru(!("youtubeAnalytics" in b) && !("aktifKanal" in b) && !("kanalOnbellek" in b), JSON.stringify(Object.keys(b)));
  });
}
