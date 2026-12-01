import * as external from "../lib/external-ai.js";
const root = document.createElement("details");
root.style.cssText = "padding:12px;max-height:65vh;overflow:auto";
const summary = document.createElement("summary"); summary.textContent = "Manuel AI / Dışarıdan içerik"; root.append(summary);
const mode = document.createElement("input"); mode.type = "checkbox";
const label = document.createElement("label"); label.append(mode, " Claude yerine dışarıdan cevap al (tüm işler)"); root.append(label);
const refresh = document.createElement("button"); refresh.textContent = "İstekleri yenile"; root.append(refresh);
const list = document.createElement("div"); root.append(list);
document.querySelector("#newTestJob")?.after(root);
mode.checked = await external.aktif();
mode.onchange = async () => { await chrome.storage.local.set({[external.MODE]:mode.checked}); await render(); };
async function render(){
 const records = await external.liste(); list.replaceChildren();
 for(const r of records){
   const card = document.createElement("details"); card.open = !r.answer;
   const title = document.createElement("summary"); title.textContent = (r.answer ? "✓ " : "Cevap bekliyor: ")+r.prompt.slice(0,100); card.append(title);
   const prompt = document.createElement("textarea"); prompt.readOnly = true; prompt.rows=6; prompt.style.width="100%"; prompt.value=external.baglam(r,records); card.append(prompt);
   const copy=document.createElement("button"); copy.textContent="Prompt ve bağlamı kopyala"; copy.onclick=()=>navigator.clipboard.writeText(prompt.value); card.append(copy);
   const answer=document.createElement("textarea"); answer.rows=8; answer.style.width="100%"; answer.placeholder="AI cevabını yapıştır"; answer.value=r.answer||""; card.append(answer);
   const file=document.createElement("input"); file.type="file"; file.accept=".txt,.md,.json"; file.onchange=async()=>{if(file.files[0])answer.value=await file.files[0].text();}; card.append(file);
   const save=document.createElement("button"); save.textContent="Cevabı kaydet"; save.onclick=async()=>{try{await external.cevapKaydet(r.key,answer.value);await render();}catch(e){alert(e.message);}}; card.append(save); list.append(card);
 }
}
refresh.onclick=render; root.addEventListener("toggle",()=>{if(root.open)render();});
