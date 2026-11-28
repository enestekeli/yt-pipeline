const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http");
const {kopruOlustur,rota,KAYIP_MS}=require("../ffmpeg-helper/mcp-kopru.js");
const {komut}=require("../ffmpeg-helper/mcp/sunucu.js");
const ID="0123456789abcdef";
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-journal-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test("queued and completed records survive restart; delivered never replayed",async t=>{
  const dir=fixture(t);let now=1000;
  const open=()=>kopruOlustur({journalDir:dir,simdi:()=>now});
  let h=open(),j=h.durum().journalId;
  const a=await h.komutEkle({tip:"konuEkle"},0,60000,ID,j);
  h=open();assert.equal(h.durum().journalId,j);
  assert.equal(h.komutlariVer().komutlar[0].id,a.id);
  h=open();assert.equal(h.komutlariVer().komutlar.length,0);
  assert.equal((await h.sonuc(ID,0)).teslim,true);
  assert.equal(h.sonucYaz(ID,{ok:true},j).kabul,true);
  h=open();assert.deepEqual((await h.sonuc(ID,0)).cevap,{ok:true});
  assert.equal(h.sonucYaz(ID,{ok:true},j).tekrar,true);
  assert.equal((await h.komutEkle({tip:"konuEkle"},0,60000,ID,j)).bitti,true);
  assert.equal((await h.komutEkle({tip:"different"},0,60000,ID,j)).ok,false);
});
test("expired queued commands and uncertain delivered commands never replay",async t=>{
  const dir=fixture(t);let now=1000;const open=()=>kopruOlustur({journalDir:dir,simdi:()=>now});
  let h=open(),j=h.durum().journalId;
  await h.komutEkle({tip:"kapakUret"},0,100,ID,j);now+=101;
  h=open();assert.equal(h.komutlariVer().komutlar.length,0);
  assert.equal((await h.sonuc(ID,0)).cevap.suresiDoldu,true);
  const r=await h.komutEkle({tip:"tik"},0,1000);h.komutlariVer();now+=KAYIP_MS+1;
  h=open();assert.equal(h.komutlariVer().komutlar.length,0);
  assert.equal((await h.sonuc(r.id,0)).cevap.kayip,true);
  assert.equal(h.sonucYaz(r.id,{ok:true}).kabul,false);
});
test("foreign journal and premature result cannot change command",async t=>{
  const h=kopruOlustur({journalDir:fixture(t)}),j=h.durum().journalId;
  assert.equal((await h.komutEkle({tip:"tik"},0,1000,ID,"foreign")).ok,false);
  await h.komutEkle({tip:"tik"},0,1000,ID,j);
  assert.equal(h.sonucYaz(ID,{ok:true},j).kabul,false);
  h.komutlariVer();
  assert.equal(h.sonucYaz(ID,{ok:true},"foreign").kabul,false);
  assert.equal(h.sonucYaz(ID,{ok:true},j).kabul,true);
});
test("journal corruption fails closed instead of silently forgetting commands",async t=>{
  const dir=fixture(t),h=kopruOlustur({journalDir:dir});
  const r=await h.komutEkle({tip:"tik"},0);
  fs.writeFileSync(path.join(dir,r.id+".json"),"{broken");
  assert.throws(()=>kopruOlustur({journalDir:dir}));
});
test("MCP lost POST acknowledgement and helper restart recover original command once",async t=>{
  const dir=fixture(t);let h=kopruOlustur({journalDir:dir}),key="a".repeat(64),lost=false,executed=0;
  const journalId=h.durum().journalId;
  const server=http.createServer(async(req,res)=>{
    const jsonOku=async req=>{let body="";for await(const x of req)body+=x;return JSON.parse(body||"{}");};
    const cevap=(res,status,body)=>{
      if(!lost && req.url==="/mcp/claude/komut" && status===200){
        lost=true;h=kopruOlustur({journalDir:dir});key="b".repeat(64);res.destroy();return;
      }
      res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(body));
    };
    try {await rota(req,res,req.url.split("?")[0],{kopru:h,mcpAnahtar:key,uzantiYetkili:()=>true,jsonOku,cevap});}
    catch(e){if(!res.destroyed)cevap(res,500,{ok:false,hata:e.message});}
  });
  await new Promise(r=>server.listen(0,"127.0.0.1",r));const port=server.address().port;
  const timer=setInterval(()=>{if(lost)for(const k of h.komutlariVer().komutlar){executed++;h.sonucYaz(k.id,{ok:true,value:42});}},10);
  t.after(async()=>{clearInterval(timer);server.closeAllConnections();await new Promise(r=>server.close(r));});
  const c=await komut({port,anahtar:key,journalId,anahtarYenile:async()=>({port,anahtar:key})},{tip:"konuEkle"},5000);
  assert.equal(c.value,42);assert.equal(executed,1);assert.equal(lost,true);
});
test("extension persistent result survives worker recreation without command replay",async()=>{
  const {kopruKur}=await import("../yt-extension/lib/mcp-kopru.js");
  const {outboxOlustur}=await import("../yt-extension/lib/mcp-outbox.js");
  const m=new Map(),storage={getKeys:async()=>[...m.keys()],get:async k=>Object.fromEntries((Array.isArray(k)?k:[k]).filter(x=>m.has(x)).map(x=>[x,structuredClone(m.get(x))])),set:async obj=>{for(const [k,v] of Object.entries(obj))m.set(k,structuredClone(v));},remove:async k=>{for(const x of Array.isArray(k)?k:[k])m.delete(x);}};
  let now=1000,runs=0;const box=()=>outboxOlustur({storage,simdi:()=>now});
  let o=box();const tick=()=>new Promise(r=>setImmediate(r));
  const k=kopruKur({outbox:o,al:async()=>({komutlar:[{id:ID,mesaj:{tip:"tik"}}],hedef:{port:8768,journalId:"j"}}),calistir:async()=>{runs++;return {ok:true};},bildir:async()=>{throw Error("offline");}});
  await k.yokla();for(let i=0;i<20;i++)await tick();
  assert.equal((await o.list()).length,1);now+=60000;
  o=box();const k2=kopruKur({outbox:o,al:async()=>({komutlar:[]}),calistir:async()=>{runs++;},bildir:async(id,c,h)=>{assert.equal(h.port,8768);assert.equal(h.journalId,"j");return {kabul:true};}});
  await k2.yokla();for(let i=0;i<20;i++)await tick();
  assert.equal((await o.list()).length,0);assert.equal(runs,1);
});

test("abrupt process exit after delivery preserves uncertainty, not replay",async t=>{
  const dir=fixture(t);
  const modulePath=path.resolve(__dirname,"../ffmpeg-helper/mcp-kopru.js");
  const child=require("node:child_process").spawnSync(process.execPath,["-e",`
    const {kopruOlustur}=require(process.argv[1]);
    (async()=>{const h=kopruOlustur({journalDir:process.argv[2]});
      await h.komutEkle({tip:"konuEkle"},0,60000,"0123456789abcdef",h.durum().journalId);
      h.komutlariVer();process.exit(77);
    })().catch(()=>process.exit(1));`,modulePath,dir],{timeout:10000});
  assert.equal(child.status,77,child.stderr?.toString());
  const h=kopruOlustur({journalDir:dir});
  assert.equal(h.komutlariVer().komutlar.length,0);
  assert.equal((await h.sonuc(ID,0)).teslim,true);
});
