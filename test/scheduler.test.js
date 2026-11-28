import {test,grup,esit} from "./yardimci.js";
import {planla} from "../yt-extension/lib/scheduler.js";
export default async function(){
  grup("scheduler — ready jobs and polling");
  await test("sleeping audio yields to ready job, preserving queue order",()=>{
    const jobs=[{id:"a",durum:"SESLENDIRME",sonrakiKontrol:3000},{id:"b",durum:"SIRADA"},{id:"c",durum:"SIRADA"}];
    esit(planla(jobs,{simdi:1000}).job.id,"b");
    esit(planla(jobs,{simdi:3000}).job.id,"a");
    esit(planla(jobs.slice(0,1),{simdi:1000}),{job:null,bekleMs:2000});
  });
  await test("approval, busy, pause and cooldown gates are respected",()=>{
    const jobs=[{id:"a",durum:"ONAY_BEKLIYOR_GORSEL"},{id:"b",durum:"SENARYO_YAZILIYOR",schedulerCooldownUntil:2000},{id:"c",durum:"SIRADA"}];
    esit(planla(jobs,{simdi:1000}).job.id,"c");
    esit(planla(jobs,{simdi:1000,mesgul:j=>j.id==="c"}).bekleMs,1000);
    esit(planla(jobs,{simdi:1000,izin:()=>false}).job,null);
  });
}
