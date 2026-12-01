import { test, grup, dogru, esit } from "./yardimci.js";
import * as ai from "../yt-extension/lib/external-ai.js";
import * as claude from "../yt-extension/adapters/claude.js";
import { atilBekliyor } from "../yt-extension/lib/sozlesme.js";
import { kararNoktasi } from "../yt-extension/lib/mcp-kopru.js";
export default async function calistir() {
  grup("Dış AI / MCP");
  const old = globalThis.chrome;
  const store = {};
  globalThis.chrome = { storage: { local: {
    async get(key) { if (key === null) return structuredClone(store); return Object.hasOwn(store,key) ? {[key]:structuredClone(store[key])} : {}; },
    async set(data) { Object.assign(store,structuredClone(data)); }
  } } };
  const ctx = jobId => ({jobId,externalAI:true,channelId:"demo",format:{dil:"English"},ayarlar:{},policies:{style:"A"}});
  const pending = async (p) => { try { await p; throw new Error("bekleme yok"); } catch(e) { const k=ai.bekleyenAnahtar(e); if(!k)throw e; return k; } };
  try {
    await test("aynı görev yeniden çalıştırıldığında aynı kayıt, iki işte farklı kayıt",async()=>{
      const a=await pending(ai.istek("prompt",null,{ctx:ctx("j1"),task:"script"}));
      const b=await pending(ai.istek("prompt",null,{ctx:ctx("j2"),task:"script"}));
      esit(a,await pending(ai.istek("prompt",null,{ctx:ctx("j1"),task:"script"})));
      dogru(a!==b);
      await ai.cevapKaydet(a,"birinci");
      const r=await ai.istek("prompt",null,{ctx:ctx("j1"),task:"script"});
      esit(r.metin,"birinci");
      esit(r.oturum.convId,"manual:j1");
      dogru(!(await ai.cevapHazir(b)));
      const c=await pending(ai.istek("next",r.oturum,{ctx:ctx("j1"),task:"titles"}));
      const records=await ai.liste("j1");
      dogru(ai.baglam(records.find(x=>x.key===c),records).includes("birinci"));
      dogru(!ai.baglam(records.find(x=>x.key===c),records).includes("manual:j2"));
      esit(ai.paket(records).requests.map(x=>x.key),[c]);
      await ai.paketKaydet({version:1,answers:[{key:c,answer:"next reply"}]});
      dogru(await ai.cevapHazir(c));
    });
    await test("paket yanlış kayıt içerirse hiçbir cevap yazılmaz",async()=>{
      const key=await pending(ai.istek("another",null,{ctx:ctx("j3")}));
      let failed=false;
      try{await ai.paketKaydet({version:1,answers:[{key,answer:"ok"},{key:"bad",answer:"bad"}]});}catch(e){failed=true;}
      dogru(failed);dogru(!(await ai.cevapHazir(key)));
    });
    await test("Claude adapterinin senaryo çağrısı sekme açmadan dış AI cevabını ayrıştırır",async()=>{
      const c=ctx("j4");
      const key=await pending(claude.senaryoYaz({baslik:"Test"},null,c));
      await ai.cevapKaydet(key,"###METIN###\nHello world.\n###BITIS###");
      const r=await claude.senaryoYaz({baslik:"Test"},null,c);
      esit(r.metin,"Hello world.");
      esit(r.oturum.convId,"manual:j4");
    });
    await test("bekleyen iş atıldır ve MCP karar noktasını gösterir",()=>{
      const j={id:"j",durum:"SENARYO_YAZILIYOR",external_ai_wait:"externalAi.request.x"};
      dogru(atilBekliyor(j));esit(kararNoktasi(j),"ai_cevap");
    });
  } finally { globalThis.chrome=old; }
}
