// Publish a fully written ownership record atomically via hard link (NTFS/ext4).
// Stale/invalid locks are fail-closed: the old helper may have left an orphan child.
// Manual recovery is required after confirming that no direct GPU process is alive.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
function acquire(dir,sahip) {
  const file=path.join(dir,".ytp-kilit"),token=crypto.randomBytes(16).toString("hex"),tmp=file+"."+token+".tmp";
  const owner={sahip,pid:process.pid,zaman:Date.now(),token};
  try {
    fs.writeFileSync(tmp,JSON.stringify(owner),{flag:"wx",mode:0o600});
    try{fs.linkSync(tmp,file);}
    catch(e){
      if(e.code!=="EEXIST")throw e;
      let k;try{k=JSON.parse(fs.readFileSync(file,"utf8"));}catch(_){}
      return {owner:null,busy:k||{sahip:"unknown lock owner",pid:null},file};
    }
    return {owner,busy:null,file};
  } finally {try{fs.unlinkSync(tmp);}catch(_){}}
}
function release(lock) {
  if(!lock?.owner)return false;
  let k;try{k=JSON.parse(fs.readFileSync(lock.file,"utf8"));}catch(_){return false;}
  if(k.token!==lock.owner.token)return false;
  fs.unlinkSync(lock.file);return true;
}
module.exports={acquire,release};
