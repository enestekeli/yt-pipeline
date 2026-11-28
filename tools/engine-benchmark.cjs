// Offline comparison. No production API calls, no job content, no modifications.
const fs=require("node:fs"),path=require("node:path"),readline=require("node:readline");
const round=v=>Number.isFinite(v)?Number(v.toFixed(3)):null;
const quant=(a,q)=>a.length?round([...a].sort((x,y)=>x-y)[Math.max(0,Math.ceil(q*a.length)-1)]):null;
const finite=v=>typeof v==="number"&&Number.isFinite(v);
async function summarize(dir,{from=-Infinity,to=Infinity,port=null,release=null}={}){
 const metrics=new Map(),outcomes={},open=new Map(),jobs=new Map(),versions=new Set();
 let files=0,malformed=0,dropped=0,cache=0,inference=0,unmatched=0;
 function add(key,v){if(!finite(v)||v<0)return;if(!metrics.has(key))metrics.set(key,[]);metrics.get(key).push(v);}
 function count(k){outcomes[k]=(outcomes[k]||0)+1;}
 for(const name of fs.readdirSync(dir).filter(n=>/^helper-\d+-\d+-[a-f0-9]+\.jsonl$/.test(n))){
   if(port!==null&&name.split("-")[1]!==String(port))continue;
   const file=path.join(dir,name);
   if(!fs.lstatSync(file).isFile())continue;
   let version="untagged",included=false;
   const reader=readline.createInterface({input:fs.createReadStream(file),crlfDelay:Infinity});
   for await(const line of reader){
     if(!line.trim())continue;
     let e;try{e=JSON.parse(line);}catch(_){malformed++;continue;}
     if(!e||typeof e!=="object"){malformed++;continue;}
     if(e.event==="helper_start")version=e.asama||"untagged";
     if(release&&version!==release)continue;
     const t=Date.parse(e.ts);if(!finite(t)||t<from||t>=to)continue;
     included=true;versions.add(version);dropped+=Number(e.dropped)||0;
     const id=name+":"+e.id;
     if(e.event==="tts_start"||e.event==="mcp_enqueue"){
       open.set(id,e.event);if(e.event==="tts_start")jobs.set(id,{stages:{},resume:false});
     }
     if(e.event==="tts_checkpoint_resume"&&jobs.has(id))jobs.get(id).resume=true;
     if(e.event==="tts_stage_end"&&e.sonuc==="ok"&&jobs.has(id))jobs.get(id).stages[e.asama]=e.sureMs;
     if(e.event==="mcp_end"){
       if(!open.delete(id))unmatched++;
       count("mcp_"+e.sonuc);
       if(e.sonuc==="ok")add("mcp_success_ms",e.sureMs);
     }
     if(e.event==="tts_end"){
       if(!open.delete(id))unmatched++;
       count("tts_"+e.sonuc);
       const j=jobs.get(id);jobs.delete(id);
       if(e.sonuc==="ok"&&e.sesSn>0){
         add("audio_minutes",e.sesSn/60);add("whisper_match_pct",e.eslesme*100);
         if(j){
           add(j.resume?"resumed_total_rtf":"fresh_total_rtf",e.sureMs/1000/e.sesSn);
           if(!j.resume)add("synthesis_rtf",j.stages.ses/1000/e.sesSn);
           add("alignment_rtf",j.stages.hizalama/1000/e.sesSn);
         }
       }
     }
     if(e.event==="helper_sample"){
       add("helper_rss_mib",e.rss/1048576);add("system_free_mib",e.bosRam/1048576);
       add("helper_cpu_one_core_pct",e.cpuMs/e.aralikMs*100);add("event_loop_p95_ms",e.eventLoopP95Ms);
     }
     if(e.event==="whisper_performance"){
       if(e.sonuc==="cache")cache++;else if(e.sonuc==="inference")inference++;
       add("whisper_inference_ms_"+e.sonuc,e.inferenceMs);add("whisper_alignment_ms_"+e.sonuc,e.alignMs);
     }
     if(e.event==="resource_queue")add("whisper_admission_wait_ms",e.sureMs);
     if(e.event==="audio_transfer"&&e.audioBytes>0)add("audio_transfer_ms_per_mib_"+e.sonuc,e.sureMs/(e.audioBytes/1048576));
   }
   if(included)files++;
 }
 const stats=Object.fromEntries([...metrics].map(([k,a])=>[k,{n:a.length,p50:quant(a,.5),p95:quant(a,.95),max:quant(a,1)}]));
 return {files,versions:[...versions],outcomes,open:open.size,unmatched,malformed,dropped,whisper:{cache,inference},stats};
}
function compare(a,b){
 const keys=new Set([...Object.keys(a.stats),...Object.keys(b.stats)]);
 return [...keys].map(metric=>{
   const old=a.stats[metric],next=b.stats[metric];
   const comparable=old?.n>=3&&next?.n>=3&&old.p50>0;
   return {metric,old_n:old?.n||0,new_n:next?.n||0,old_p50:old?.p50??null,new_p50:next?.p50??null,
     delta_pct:comparable?round((next.p50/old.p50-1)*100):null};
 });
}
function date(v){const n=Date.parse(v);if(!finite(n))throw Error("Invalid ISO date: "+v);return n;}
async function main(){
 const args=process.argv.slice(2);
 if(args.length<2||args.includes("--help")){
   console.log("node tools/engine-benchmark.cjs OLD_LOG_DIR NEW_LOG_DIR [--old-to ISO] [--new-from ISO] [--port 8765] [--json]");
   return;
 }
 const [oldDir,newDir]=args;
 const opt=(n)=>{const i=args.indexOf(n);return i<0?null:args[i+1];};
 const oldTo=opt("--old-to"),newFrom=opt("--new-from"),port=opt("--port");
 if(path.resolve(oldDir)===path.resolve(newDir)&&(!oldTo||!newFrom||date(oldTo)>date(newFrom)))throw Error("Same directory requires explicit nonoverlapping --old-to and --new-from windows");
 const old=await summarize(oldDir,{to:oldTo?date(oldTo):Infinity,port});
 const next=await summarize(newDir,{from:newFrom?date(newFrom):-Infinity,port,release:"engine-phase6-v1"});
 const rows=compare(old,next);
 if(args.includes("--json"))console.log(JSON.stringify({old,next,rows},null,2));
 else{
   console.table(rows);
   console.log(JSON.stringify({old:{...old,stats:undefined},next:{...next,stats:undefined}},null,2));
   console.log("RTF = processing seconds / audio seconds; lower is faster. Positive match percentage change is higher alignment score, not listening quality.");
   console.log("Descriptive comparison only: mixed machines, voices, workloads and warm/cache conditions can bias results. Fewer than three observations: no percentage.");
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={summarize,compare};
