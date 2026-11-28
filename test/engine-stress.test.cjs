// Short synthetic stress in a temporary directory, never sends a real provider command.
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {kopruOlustur}=require("../ffmpeg-helper/mcp-kopru.js");
const {summarize,compare}=require("../tools/engine-benchmark.cjs");
test("durable MCP repeated batches, lost ack and restart",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-engine-stress-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const open=()=>kopruOlustur({journalDir:dir});
 let h=open(),identity=h.durum().journalId,seen=new Set();
 for(let batch=0;batch<4;batch++){
   const inputs=Array.from({length:25},(_,i)=>({id:(batch*25+i+1).toString(16).padStart(16,"0"),mesaj:{tip:"tik",synthetic:batch*25+i}}));
   await Promise.all(inputs.map(x=>h.komutEkle(x.mesaj,0,60000,x.id,identity)));
   h=open();assert.equal(h.durum().journalId,identity);
   const cmds=h.komutlariVer("synthetic").komutlar;assert.equal(cmds.length,25);
   for(const cmd of cmds){assert.ok(!seen.has(cmd.id));seen.add(cmd.id);}
   h=open();assert.equal(h.komutlariVer().komutlar.length,0);
   for(const cmd of cmds){assert.equal(h.sonucYaz(cmd.id,{ok:true},identity).kabul,true);}
   h=open();
   for(const x of inputs){
     assert.equal(h.sonucYaz(x.id,{ok:true},identity).tekrar,true);
     assert.equal((await h.komutEkle(x.mesaj,0,60000,x.id,identity)).bitti,true);
   }
 }
 assert.equal(seen.size,100);assert.equal(h.durum().bekleyen,0);
});
test("benchmark normalizes by audio duration and excludes unmatched starts",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-bench-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const ts="2026-01-01T00:00:00.000Z";
 const rows=[{event:"helper_start",asama:"engine-phase6-v1"},{event:"tts_start",id:"a"},{event:"tts_stage_end",id:"a",asama:"ses",sonuc:"ok",sureMs:2000},{event:"tts_end",id:"a",sonuc:"ok",sesSn:10,sureMs:5000,eslesme:.97},{event:"tts_end",id:"b",sonuc:"ok",sesSn:5,sureMs:1000,eslesme:.98}];
 fs.writeFileSync(path.join(dir,"helper-8765-1-abcdef.jsonl"),rows.map(e=>JSON.stringify({ts,...e})).join("\n"));
 const r=await summarize(dir,{release:"engine-phase6-v1"});
 assert.equal(r.stats.fresh_total_rtf.p50,.5);assert.equal(r.unmatched,1);
 assert.equal(compare(r,r).find(x=>x.metric==="fresh_total_rtf").delta_pct,null);
});
