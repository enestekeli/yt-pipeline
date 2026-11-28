// Publish a fully written ownership record atomically via hard link (NTFS/ext4).
// Stale/invalid locks are fail-closed: the old helper may have left an orphan child.
// Manual recovery is required after confirming that no direct GPU process is alive.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
function acquire(dir,sahip,name=".ytp-kilit") {
  const file=path.join(dir,name),token=crypto.randomBytes(16).toString("hex"),tmp=file+"."+token+".tmp";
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
function definitelyDead(pid) {
  if(!Number.isInteger(pid)||pid<=0)return false;
  try{process.kill(pid,0);return false;}catch(e){return e.code==="ESRCH";}
}
function jobAcquire(dir) {
  let lock=acquire(dir,dir,".ytp-job-lock");
  if(lock.owner||!lock.busy?.token||!definitelyDead(lock.busy.pid))return lock;
  // Serialize reclamation; re-read ownership under the reclamation lock.
  // The GPU lock is deliberately never reclaimed this way.
  const guard=acquire(dir,dir,".ytp-job-lock.reclaim");
  if(!guard.owner)return lock;
  try {
    let current;
    try{current=JSON.parse(fs.readFileSync(lock.file,"utf8"));}
    catch(e){if(e.code!=="ENOENT")return lock;}
    if(current&&current.token&&definitelyDead(current.pid))fs.unlinkSync(lock.file);
    return acquire(dir,dir,".ytp-job-lock");
  }finally{release(guard);}
}
function quarantine(lock,reason) {
  if(!lock?.owner)return false;
  const current=JSON.parse(fs.readFileSync(lock.file,"utf8"));
  if(current.token!==lock.owner.token)return false;
  const temp=lock.file+"."+lock.owner.token+".tmp";
  try{fs.writeFileSync(temp,JSON.stringify({...current,blocked:true,reason}),{flag:"wx",mode:0o600});fs.renameSync(temp,lock.file);return true;}
  finally{try{fs.unlinkSync(temp);}catch(_){}}
}
module.exports={acquire,release,jobAcquire,definitelyDead,quarantine};
