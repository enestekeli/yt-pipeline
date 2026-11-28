// Own only the spawned child. Never taskkill /T or terminate a shared service.
const {spawn}=require("node:child_process");
const {StringDecoder}=require("node:string_decoder");
const path=require("node:path");
function runChild(exe,args,cwd,{spawnFn=spawn,timeoutMs=60000,onLine,onTimeout=()=>{}}={}) {
  return new Promise((resolve,reject)=>{
    const p=spawnFn(exe,args,{cwd,windowsHide:true,env:{...process.env,PYTHONIOENCODING:"utf-8"}});
    let failure=null, settled=false, stdout="",stderr="";
    let timer;
    const finish=(err,value)=>{
      if(settled)return;
      settled=true;clearTimeout(timer);
      if(err)reject(err);else resolve(value);
    };
    const stop=(err)=>{
      if(failure)return;
      failure=err;
      failure.terminationRequested=true;
      try {if(p.kill("SIGKILL")===false)onTimeout("kill_failed",err);}catch(e){try{onTimeout("kill_failed",e);}catch(_){}}
      // No resolve/reject before close: the direct child still owns its work.
    };
    const stream=(pipe,isStdout)=>{
      const decoder=new StringDecoder("utf8");let line="";
      const take=s=>{
        if(isStdout)stdout=(stdout+s).slice(-65536);else stderr=(stderr+s).slice(-4096);
        if(!onLine)return;
        const parts=(line+s).split(/\r\n|\r|\n/);line=parts.pop().slice(-8192);
        try{for(const l of parts)if(l.trim())onLine(l);}catch(e){stop(e);}
      };
      pipe.on("data",d=>take(typeof d==="string"?d:decoder.write(d)));
      pipe.on("end",()=>{take(decoder.end());if(onLine&&line.trim())try{onLine(line);}catch(e){stop(e);}});
    };
    stream(p.stdout,true);stream(p.stderr,false);
    p.on("error",e=>{
      // Failed spawn has no child. Other errors wait for close.
      if(!p.pid)finish(e);else stop(e);
    });
    p.on("close",(code,signal)=>{
      if(failure)return finish(failure);
      if(code===0)return finish(null,stdout);
      const err=new Error(path.basename(args[1]||exe)+" exit "+(code??signal)+" — "+(stderr||stdout).slice(-800));
      if(signal)err.terminationRequested=true;
      finish(err);
    });
    timer=setTimeout(()=>{
      const e=new Error("YEREL_TTS_PROCESS_TIMEOUT: "+path.basename(exe)+" after "+timeoutMs+" ms");
      e.code="YTP_PROCESS_TIMEOUT";
      try{onTimeout("timeout",e);}catch(_){}
      stop(e);
    },timeoutMs);
    if(settled)clearTimeout(timer);
  });
}
module.exports={runChild};
