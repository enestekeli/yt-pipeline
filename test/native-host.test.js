// Yardımcı başlatıcısı (Chrome yerel mesajlaşma sunucusu): yalnız sabit adlı başlatıcıları açar,
// istekten gelen tek değer port sayısıdır.

import fs from "node:fs";
import os from "node:os";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";

const require = createRequire(import.meta.url);
const host = require("../ffmpeg-helper/native-host/host.js");

function sahteRepo() {
  const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-host-"));
  fs.mkdirSync(path.join(kok, "kanallar", "bible-study"), { recursive: true });
  fs.mkdirSync(path.join(kok, "kanallar", "bos-kanal"), { recursive: true });
  fs.mkdirSync(path.join(kok, "ffmpeg-helper"), { recursive: true });
  fs.writeFileSync(path.join(kok, "kanallar", "bible-study", "baslat-helper.bat"), "@echo off\r\nset PORT=8766\r\nnode server.js\r\n");
  fs.writeFileSync(path.join(kok, "ffmpeg-helper", "start.bat"), "@echo off\r\nnode server.js\r\n");
  return kok;
}

function bosPort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

export default async function nativeHostTestleri() {
  grup("Yardımcı başlatıcısı (native host)");

  await test("başlatıcı porta göre seçilir; 8765 için ffmpeg-helper/start.bat", () => {
    const kok = sahteRepo();
    esit(host.portOku("@echo off\nset PORT=8766\n"), 8766);
    esit(host.portOku("rem set PORT=9999 yok\n"), null);
    esit(path.relative(kok, host.baslaticiBul(8766, kok)), path.join("kanallar", "bible-study", "baslat-helper.bat"));
    esit(path.relative(kok, host.baslaticiBul(8765, kok)), path.join("ffmpeg-helper", "start.bat"));
    esit(host.baslaticiBul(8799, kok), null);
  });

  await test("geçersiz istek hiçbir şey açmaz", async () => {
    let acilan = 0;
    const ac = () => { acilan++; };
    for (const m of [null, { istek: "calistir", port: 8766 }, { istek: "baslat", port: "8766; del *" }, { istek: "baslat", port: 80 }, { tip: "baslat", port: 8766 }]) {
      const r = await host.isle(m, { repo: sahteRepo(), ac, bekleMs: 10 });
      esit(r.ok, false);
    }
    esit(acilan, 0);
  });

  await test("port zaten açıksa başlatıcı açılmaz", async () => {
    const s = net.createServer().listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    let acilan = 0;
    const r = await host.isle({ istek: "baslat", port: s.address().port }, { repo: sahteRepo(), ac: () => { acilan++; }, bekleMs: 10 });
    s.close();
    esit(r.ok, true); esit(r.zatenAcik, true); esit(acilan, 0);
  });

  await test("kapalı port: başlatıcı açılır, port açılınca başarı döner", async () => {
    const port = await bosPort();
    const kok = sahteRepo();
    fs.writeFileSync(path.join(kok, "kanallar", "bible-study", "baslat-helper.bat"), `set PORT=${port}\r\n`);
    let sunucu = null;
    const ac = (bat, p) => { esit(p, port); dogru(bat.endsWith("baslat-helper.bat")); sunucu = net.createServer().listen(port, "127.0.0.1"); };
    const r = await host.isle({ istek: "baslat", port }, { repo: kok, ac, bekleMs: 3000, aralikMs: 50 });
    if (sunucu) sunucu.close();
    esit(r.ok, true); esit(r.baslatildi, true);
  });

  await test("mesaj çerçevesi: 4 bayt uzunluk + JSON", () => {
    const b = host.mesajKodla({ ok: true });
    esit(b.readUInt32LE(0), b.length - 4);
    esit(JSON.parse(b.subarray(4).toString("utf8")).ok, true);
  });
}
