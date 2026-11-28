const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawn}=require("node:child_process");
const {runChild}=require("../ffmpeg-helper/process-watchdog.js");
const {acquire,release,jobAcquire,quarantine}=require("../ffmpeg-helper/tts-lock.js");
test("watchdog success, output separation and split UTF8 lines",async()=>{
  const lines=[];
  const out=await runChild(process.execPath,["-e","process.stderr.write('diagnostic\\n');process.stdout.write('one');setTimeout(()=>process.stdout.write(' two\\n'),10)"],__dirname,{timeoutMs:5000,onLine:x=>lines.push(x)});
  assert.equal(out,"one two\n");assert.ok(lines.includes("one two"));assert.ok(lines.includes("diagnostic"));
});
test("watchdog kills only its child and waits for close",async()=>{
  let child,closed=false;const events=[];
  await assert.rejects(runChild(process.execPath,["-e","setInterval(()=>{},1000)"],__dirname,{timeoutMs:150,spawnFn:(...args)=>{child=spawn(...args);child.on("close",()=>closed=true);return child;},onTimeout:x=>events.push(x)}),e=>e.code==="YTP_PROCESS_TIMEOUT");
  assert.equal(closed,true);assert.deepEqual(events,["timeout"]);assert.ok(child.exitCode!==null||child.signalCode!==null);
});
test("spawn error and nonzero exit settle",async()=>{
  await assert.rejects(runChild(path.join(os.tmpdir(),"no-ytp-exe-"+process.pid),[],__dirname,{timeoutMs:1000}));
  await assert.rejects(runChild(process.execPath,["-e","process.exit(7)"],__dirname,{timeoutMs:5000}),/exit 7/);
});
test("atomic lock contenders cannot overwrite or release another owner",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-gpu-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const first=acquire(dir,"a"),second=acquire(dir,"b");
  assert.ok(first.owner);assert.equal(second.busy.sahip,"a");assert.equal(release(second),false);
  assert.equal(release(first),true);
  const third=acquire(dir,"c");assert.ok(third.owner);assert.equal(release(first),false);assert.equal(release(third),true);
  fs.writeFileSync(path.join(dir,".ytp-kilit"),"{bad");
  assert.equal(acquire(dir,"d").busy.sahip,"unknown lock owner");
});
test("two independent processes race for one GPU lock",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-gpu-race-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const mod=path.resolve(__dirname,"../ffmpeg-helper/tts-lock.js");
  const code="const {acquire}=require(process.argv[1]);const l=acquire(process.argv[2],String(process.pid));console.log(l.owner?'winner':'busy');";
  const launch=()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,["-e",code,mod,dir]);let out="";p.stdout.on("data",d=>out+=d);p.on("error",reject);p.on("close",c=>c===0?resolve(out.trim()):reject(Error("exit "+c)));});
  assert.deepEqual((await Promise.all([launch(),launch()])).sort(),["busy","winner"]);
});

test("job lock survives owner crash and can be recovered, GPU lock stays blocked",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-job-recovery-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const mod=path.resolve(__dirname,"../ffmpeg-helper/tts-lock.js");
  const r=require("node:child_process").spawnSync(process.execPath,["-e",
    "const l=require(process.argv[1]);if(!l.jobAcquire(process.argv[2]).owner||!l.acquire(process.argv[2],'gpu').owner)process.exit(2);process.exit(77);",mod,dir],{timeout:5000});
  assert.equal(r.status,77);
  const next=jobAcquire(dir);assert.ok(next.owner);
  assert.ok(jobAcquire(dir).busy);assert.equal(release(next),true);
  assert.ok(acquire(dir,"other").busy);
});
test("quarantined GPU ownership stays visible; no second owner",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-quarantine-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const lock=acquire(dir,"job");assert.equal(quarantine(lock,"uncertain"),true);
  const other=acquire(dir,"other");assert.equal(other.busy.blocked,true);assert.equal(other.owner,null);
});

test("machine admission shares slots but CPU and GPU lanes are independent",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"ytp-resources-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const {manager}=require("../ffmpeg-helper/resource-manager.js");
  const options={root:dir,free:()=>1024*1024*1024,minFreeMiB:512,ttsSlots:1,whisperSlots:1};
  const a=manager(options),b=manager(options);
  const gpu=a.admit("tts"),cpu=b.admit("whisper");
  assert.ok(gpu.ok&&cpu.ok);assert.equal(b.admit("tts").reason,"tts_queue");assert.equal(a.admit("whisper").reason,"whisper_queue");
  gpu.release();const next=b.admit("tts");assert.ok(next.ok);next.release();cpu.release();
  assert.equal(manager({...options,free:()=>0}).admit("tts").reason,"low_ram");
});
