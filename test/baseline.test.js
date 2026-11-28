import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { test, grup, esit, dogru } from "./yardimci.js";
const { olustur, satir } = createRequire(import.meta.url)("../ffmpeg-helper/baseline.js");
export default async function baselineTestleri() {
  grup("Faz 0 — opt-in telemetri");
  await test("hassas alanlar ve keyfi metinler kaydedilmez", () => {
    const r = JSON.parse(satir("tts_end", { id:"abc123", sureMs:42, metin:"secret", token:"secret", sonuc:"gizli cümle" }));
    esit(r.id,"abc123"); esit(r.sureMs,42); dogru(!("metin" in r) && !("token" in r) && !("sonuc" in r));
  });
  await test("kapali telemetri dosya yaratmaz", async () => {
    const d=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-baseline-"));
    try { const f=path.join(d,"a.jsonl"), t=olustur({dosya:f}); t.yaz("x",{}); await t.flush(); dogru(!fs.existsSync(f)); }
    finally { fs.rmSync(d,{recursive:true,force:true}); }
  });
  await test("etkin telemetri sirali ve boyut sinirli", async () => {
    const d=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-baseline-"));
    try { const f=path.join(d,"a.jsonl"), t=olustur({etkin:true,dosya:f,maxBytes:350}); for(let i=0;i<20;i++)t.yaz("x",{sureMs:i}); await t.flush();
      const raw=fs.readFileSync(f,"utf8"), a=raw.trim().split("\n").map(JSON.parse); dogru(Buffer.byteLength(raw)<=350); dogru(t.durum().kapali); esit(a.map(x=>x.sureMs),a.map((_,i)=>i)); }
    finally { fs.rmSync(d,{recursive:true,force:true}); }
  });
  await test("disk hatasi uretime firlatilmaz", async () => {
    const d=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-baseline-"));
    try { const f=path.join(d,"engel"); fs.writeFileSync(f,"x"); const t=olustur({etkin:true,dosya:path.join(f,"a.jsonl")}); t.yaz("x",{}); await t.flush(); dogru(t.durum().kapali); }
    finally { fs.rmSync(d,{recursive:true,force:true}); }
  });
}
