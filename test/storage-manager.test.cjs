const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {sweep,inventory,offlineScratch}=require("../ffmpeg-helper/storage-manager.js");
test("storage sweep removes only old dead-owner temporary writes",t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"ytp-storage-")));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const job=path.join(root,"a".repeat(32));fs.mkdirSync(job);
 const write=(n,old=true)=>{const p=path.join(job,n);fs.writeFileSync(p,"asset");if(old)fs.utimesSync(p,1,1);return p;};
 const orphan=write("ses.mp3.p101.abcdef123456.upload"),live=write("ses.mp3.p102.abcdef123456.upload");
 const recent=write("meta.p101.abcdef123456.tmp",false),media=write("ses.mp3"),unknown=write("old.upload");
 fs.writeFileSync(path.join(job,"meta.json"),JSON.stringify({motor:"capcut",kiraSonu:1}));
 const options={isDead:pid=>pid===101};
 assert.equal(sweep(root,{...options,dryRun:true}).candidates,1);assert.ok(fs.existsSync(orphan));
 assert.equal(sweep(root,options).removed,1);assert.ok(!fs.existsSync(orphan));
 for(const p of [live,recent,media,unknown])assert.ok(fs.existsSync(p));
 assert.ok(inventory(root).groups.expiredCapcut.bytes>0);
});
test("offline scratch is explicit and preserves project media and unrecognized files",t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"ytp-storage-")));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const d=path.join(root,"tts");fs.mkdirSync(d);
 const audio=path.join(d,"a".repeat(32)+".mp3"),keep=path.join(d,"operator.mp3");
 for(const p of [audio,keep]){fs.writeFileSync(p,"x");fs.utimesSync(p,1,1);}
 assert.equal(offlineScratch(root).candidates,1);assert.ok(fs.existsSync(audio));
 assert.equal(offlineScratch(root,{apply:true}).removed,1);assert.ok(fs.existsSync(keep));
});
