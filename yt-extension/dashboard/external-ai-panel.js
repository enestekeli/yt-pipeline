import * as external from "../lib/external-ai.js";
const root = document.createElement("details");
root.style.cssText = "padding:10px;max-height:65vh;overflow:auto";
const summary = document.createElement("summary"); summary.textContent = "Manuel AI / MCP"; root.append(summary);
const topic = document.createElement("input"); topic.type="text"; topic.placeholder="Konu (boşsa öneri iste)"; topic.style.width="100%"; root.append(topic);
function button(text,fn){const b=document.createElement("button");b.type="button";b.textContent=text;b.onclick=async()=>{try{await fn();}catch(e){alert(String(e?.message||e));}};root.append(b);return b;}
async function send(msg){const r=await chrome.runtime.sendMessage(msg);if(!r?.ok)throw new Error(r?.hata||"İşlem başarısız");return r;}
button("Yeni dış AI işi",async()=>{await send({tip:"konuEkle",konu:topic.value.trim(),externalAI:true});topic.value="";await render();});
const jobId=()=>document.querySelector(".job-item.active")?.dataset.job;
button("Seçili işi dış AI moduna al",async()=>{if(!jobId())throw new Error("Önce iş seç");await send({tip:"externalAiMode",id:jobId(),enabled:true});await render();});
button("Seçili işi Claude moduna al",async()=>{if(!jobId())throw new Error("Önce iş seç");await send({tip:"externalAiMode",id:jobId(),enabled:false});await render();});
button("Bekleyen istekleri yenile",render);
button("AI görev / toplu üretim dosyasını indir",async()=>{
 const data=await send({tip:"externalAiList",id:jobId()||null,master:true});
 delete data.ok;
 if(!data.requests.length)throw new Error("Henüz bekleyen AI görevi yok");
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="yt-pipeline-ai-gorevleri.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
const bulk=document.createElement("input");bulk.type="file";bulk.accept=".json";root.append(bulk);
button("AI cevap paketini içe aktar",async()=>{if(!bulk.files[0])throw new Error("JSON dosyası seç");await send({tip:"externalAiBatch",paket:JSON.parse(await bulk.files[0].text())});bulk.value="";await render();});
const list = document.createElement("div"); root.append(list);
document.querySelector("#newTestJob")?.after(root);
async function render(){
 const records = await external.liste(); list.replaceChildren();
 for(const r of records){
   const card = document.createElement("details"); card.open = !r.answer;
   const title = document.createElement("summary"); title.textContent = (r.answer ? "✓ " : "Cevap bekliyor: ")+(r.task||"AI")+" · "+r.jobId; card.append(title);
   const prompt = document.createElement("textarea"); prompt.readOnly = true; prompt.rows=6; prompt.style.width="100%"; prompt.value=external.baglam(r,records); card.append(prompt);
   const copy=document.createElement("button"); copy.textContent="Prompt ve bağlamı kopyala"; copy.onclick=()=>navigator.clipboard.writeText(prompt.value); card.append(copy);
   const answer=document.createElement("textarea"); answer.rows=8; answer.style.width="100%"; answer.placeholder="AI cevabını yapıştır"; answer.value=r.answer||""; card.append(answer);
   const file=document.createElement("input"); file.type="file"; file.accept=".txt,.md,.json"; file.onchange=async()=>{if(file.files[0])answer.value=await file.files[0].text();}; card.append(file);
   const save=document.createElement("button"); save.textContent="Cevabı kaydet ve ilerlet"; save.onclick=async()=>{try{await send({tip:"externalAiAnswer",key:r.key,answer:answer.value});await render();}catch(e){alert(e.message);}}; card.append(save); list.append(card);
 }
 if(!records.length) list.textContent="Henüz AI isteği yok. Yeni dış AI işi aç veya mevcut işi bu moda al.";
}
root.addEventListener("toggle",()=>{if(root.open)render();});
async function count(){const n=(await external.liste()).filter(r=>!r.answer).length;summary.textContent="Manuel AI / MCP ("+n+" bekleyen)";}
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&Object.keys(changes).some(k=>k.startsWith(external.PREFIX)))count();});
count();
