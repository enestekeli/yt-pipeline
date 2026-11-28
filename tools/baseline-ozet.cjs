// node tools/baseline-ozet.cjs [dizin] — yalnızca yerel ölçüm dosyalarını okur.
const fs = require("fs");
const path = require("path");
const dir = process.argv[2] || path.join(__dirname, "..", ".mcp", "baseline");
if (!fs.existsSync(dir)) { console.error("Ölçüm yok: " + dir); process.exit(1); }
const groups = new Map(), open = new Map();
let malformed = 0, samples = 0, waits = 0, dropped = 0;
function add(k, value) { if (!Number.isFinite(value)) return; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(value); }
for (const file of fs.readdirSync(dir).filter(x => /^helper-.*\.jsonl$/.test(x))) {
  for (const line of fs.readFileSync(path.join(dir,file), "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let e; try { e = JSON.parse(line); } catch (_) { malformed++; continue; }
    if (!e || typeof e !== "object") { malformed++; continue; }
    dropped += Number(e.dropped) || 0;
    if (e.event === "mcp_enqueue" || e.event === "tts_start") open.set(file + ":" + e.id, e.event);
    if (e.event === "mcp_end" || e.event === "tts_end") open.delete(file + ":" + e.id);
    if (e.event === "tts_gpu_wait") waits++;
    if (e.event === "mcp_deliver") add("MCP kuyruk ms", e.kuyrukMs);
    if (e.event === "mcp_end") { add("MCP toplam ms / "+e.sonuc, e.sureMs); add("MCP islem ms / "+e.sonuc, e.islemMs); }
    if (e.event === "tts_stage_end" || e.event === "tts_end" || e.event === "http_end") add(e.event+" / "+(e.asama||"toplam")+" / "+e.sonuc+" ms",e.sureMs);
    if (e.event === "tts_end" && e.sonuc === "ok") { add("Whisper eslesme %",e.eslesme*100); if(e.sesSn>0)add("TTS+Whisper real-time factor",e.sureMs/1000/e.sesSn); }
    if(e.event==="whisper_performance") {
      add("Whisper decode ms / "+e.sonuc,e.decodeMs);
      add("Whisper inference ms / "+e.sonuc,e.inferenceMs);
      add("Whisper align ms / "+e.sonuc,e.alignMs);
    }
    if(e.event==="audio_transfer") { add("Audio transfer ms / "+e.sonuc,e.sureMs);add("Audio transfer MiB",e.audioBytes/1048576); }
    if (e.event === "helper_sample") { samples++; add("Helper RSS MiB", e.rss/1048576); add("Bos sistem RAM MiB",e.bosRam/1048576); add("Helper CPU % (tek cekirdek)",e.cpuMs/e.aralikMs*100); add("Event loop p95 ms", e.eventLoopP95Ms); }
  }
}
const p = (a,q) => Number(a[Math.max(0,Math.ceil(a.length*q)-1)].toFixed(2));
const rows = [...groups].map(([metrik,a])=>{a.sort((x,y)=>x-y);return {metrik,n:a.length,p50:p(a,.5),p95:p(a,.95),max:p(a,1)};});
console.table(rows);
console.log(JSON.stringify({samples,gpuBeklemeYoklamalari:waits,sonucKaydiGorulmeyen:[...open.values()].reduce((o,k)=>(o[k]=(o[k]||0)+1,o),{}),malformed,dropped},null,2));
console.log("Sonuç kaydı görülmeyen iş, hâlâ çalışıyor olabilir; tek başına hata kanıtı değildir.");
