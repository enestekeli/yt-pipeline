// Shared per-user admission slots across helper ports and worktrees.
 // Python service still owns the actual FIFO/model execution; no shared worker is killed.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const lock=require("./tts-lock.js");
const mib=1024*1024;
function limit(name,def,max){const n=Number(process.env[name]);return process.env[name]!==undefined&&Number.isFinite(n)?Math.max(0,Math.min(max,Math.floor(n))):def;}
function manager({root=path.join(os.homedir(),".ytp-resource-v1"),free=()=>os.freemem(),total=()=>os.totalmem(),
  minFreeMiB=limit("YTP_MIN_FREE_RAM_MIB",768,65536),ttsSlots=limit("YTP_SHARED_TTS_SLOTS",1,4),
  whisperSlots=limit("YTP_SHARED_WHISPER_SLOTS",1,4)}={}){
  const slots={tts:ttsSlots,whisper:whisperSlots};
  function admit(kind,{shared=true,checkMemory=true}={}){
    if(checkMemory&&minFreeMiB&&free()<minFreeMiB*mib)return {ok:false,reason:"low_ram"};
    if(!shared||!slots[kind])return {ok:true,release:()=>{}};
    for(let i=0;i<slots[kind];i++){
      const dir=path.join(root,kind+"-"+i);
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      const lease=lock.jobAcquire(dir);
      if(lease.owner){
        let released=false;
        return {ok:true,release:()=>{if(!released){released=true;lock.release(lease);}}};
      }
    }
    return {ok:false,reason:kind+"_queue"};
  }
  function snapshot(){
    const active={};
    for(const kind of Object.keys(slots)){
      active[kind]=0;
      for(let i=0;i<slots[kind];i++)if(fs.existsSync(path.join(root,kind+"-"+i,".ytp-job-lock")))active[kind]++;
    }
    return {freeRamMiB:Math.floor(free()/mib),totalRamMiB:Math.floor(total()/mib),minFreeMiB,slots:{...slots},occupied:active};
  }
  return {admit,snapshot};
}
module.exports={manager};
