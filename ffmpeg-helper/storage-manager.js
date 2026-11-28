// Own only our scratch paths; no recursive automatic deletion of project media.
const fs=require("node:fs"),path=require("node:path");
const DAY=86400000;
const ID=/^[a-f0-9]{32}$/;
const PART=/^[A-Za-z0-9_-]{4,64}$/;
const OWNED= /^(?:meta\.|(?:img_\d{4}\.jpg|ses\.mp3|\d{2}\.mp3)\.)p(\d+)\.[a-f0-9]{12}\.(?:tmp|upload)$/;
function dead(pid){
  if(!Number.isSafeInteger(pid)||pid<=0)return false;
  try{process.kill(pid,0);return false;}catch(e){return e.code==="ESRCH";}
}
function stat(p){try{return fs.lstatSync(p);}catch(_){return null;}}
function names(p){try{return fs.readdirSync(p);}catch(_){return [];}}
function dir(p){const s=stat(p);return !!s&&s.isDirectory()&&!s.isSymbolicLink();}
function regular(p){const s=stat(p);return s&&s.isFile()&&!s.isSymbolicLink()?s:null;}
function rootSafe(root){return dir(root)&&path.resolve(fs.realpathSync(root))===path.resolve(root);}
function readMeta(p){
  try{const s=regular(p);if(!s||s.size>4*1024*1024)return null;return JSON.parse(fs.readFileSync(p,"utf8"));}
  catch(_){return null;}
}
function usage(root){
  try{
    const s=fs.statfsSync(root,{bigint:true});
    return {freeBytes:Number(s.bavail*s.bsize),totalBytes:Number(s.blocks*s.bsize)};
  }catch(_){return {freeBytes:null,totalBytes:null};}
}
// A bounded pass: only dead-owner incomplete writes, never referenced media.
function sweep(root,{now=Date.now(),dryRun=false,maxFiles=128,maxScanned=10000,isDead=dead}={}){
  const result={scanned:0,candidates:0,bytes:0,removed:0,removedBytes:0,errors:0,truncated:false};
  root=path.resolve(root);
  if(!rootSafe(root))return {...result,skipped:"unsafe_root"};
  function scan(d){
    if(!dir(d))return;
    for(const name of names(d)){
      if(result.scanned>=maxScanned||result.candidates>=maxFiles){result.truncated=true;return;}
      result.scanned++;
      const m=OWNED.exec(name);if(!m||!isDead(Number(m[1])))continue;
      const p=path.join(d,name),s=regular(p);
      if(!s||s.mtimeMs>now-2*DAY)continue;
      result.candidates++;result.bytes+=s.size;
      if(dryRun)continue;
      const fresh=regular(p);
      if(!fresh||fresh.ino!==s.ino||fresh.size!==s.size||fresh.mtimeMs!==s.mtimeMs||!isDead(Number(m[1])))continue;
      try{fs.unlinkSync(p);result.removed++;result.removedBytes+=s.size;}catch(_){result.errors++;}
    }
  }
  for(const name of names(root)){
    if(result.truncated)break;
    if(ID.test(name))scan(path.join(root,name));
    if(name==="ses-parca"&&dir(path.join(root,name)))for(const id of names(path.join(root,name))){
      if(result.truncated)break;if(PART.test(id))scan(path.join(root,name,id));
    }
  }
  return result;
}
// Read-only inventory, never follow links. Limit traversal to keep the report bounded.
function inventory(root,{now=Date.now(),maxEntries=200000}={}){
  root=path.resolve(root);
  const totals={files:0,bytes:0,errors:0,truncated:false};
  const groups={capcut:{files:0,bytes:0,dirs:0},expiredCapcut:{files:0,bytes:0,dirs:0},tts:{files:0,bytes:0,dirs:0},parts:{files:0,bytes:0,dirs:0},other:{files:0,bytes:0,dirs:0}};
  let visited=0;
  function walk(p,g,depth=0){
    if(depth>32||visited++>=maxEntries){totals.truncated=true;return;}
    const s=stat(p);if(!s){totals.errors++;return;}if(s.isSymbolicLink())return;
    if(s.isFile()){totals.files++;totals.bytes+=s.size;g.files++;g.bytes+=s.size;}
    else if(s.isDirectory()){
      g.dirs++;
      for(const n of names(p)){if(totals.truncated)break;walk(path.join(p,n),g,depth+1);}
    }
  }
  if(!rootSafe(root))return {...totals,groups,...usage(root),skipped:"unsafe_root"};
  for(const name of names(root)){
    if(totals.truncated)break;
    const p=path.join(root,name);
    let group=name==="tts"?"tts":name==="ses-parca"?"parts":"other";
    if(ID.test(name)&&dir(p)){
      const m=readMeta(path.join(p,"meta.json"));
      if(m?.motor==="capcut")group=Number.isFinite(m.kiraSonu)&&m.kiraSonu>0&&m.kiraSonu<now?"expiredCapcut":"capcut";
    }
    walk(p,groups[group]);
  }
  return {...totals,groups,...usage(root)};
}
// Deliberate offline maintenance. Only known scratch types; never remove
// CapCut project directories or channel archives. Caller must stop all helpers.
function offlineScratch(root,{now=Date.now(),apply=false}={}){
  root=path.resolve(root);const result={candidates:0,bytes:0,removed:0,errors:0};
  if(!rootSafe(root))return {...result,skipped:"unsafe_root"};
  function file(p){
    const s=regular(p);if(!s||s.mtimeMs>now-7*DAY)return;
    result.candidates++;result.bytes+=s.size;
    if(apply)try{fs.unlinkSync(p);result.removed++;}catch(_){result.errors++;}
  }
  const tts=path.join(root,"tts");
  if(dir(tts))for(const n of names(tts))if(/^[a-f0-9]{32}\.(?:txt|mp3|srt)$/.test(n))file(path.join(tts,n));
  const parts=path.join(root,"ses-parca");
  if(dir(parts))for(const id of names(parts)){
    if(!PART.test(id))continue;
    const d=path.join(parts,id);if(!dir(d))continue;
    for(const n of names(d))if(/^(?:\d{2}\.mp3|birlesik\.mp3|liste\.txt|\d{2}\.mp3\.[a-f0-9]{12}\.upload)$/.test(n))file(path.join(d,n));
    if(apply)try{fs.rmdirSync(d);}catch(_){}
  }
  return result;
}
module.exports={sweep,inventory,offlineScratch,usage};
