// Preserve one foreground provider action per worker. A sleeping job does not
// own the foreground lane. Dashboard active-job selection remains unchanged.
import {BITMIS_DURUMLARI,atilBekliyor} from "./sozlesme.js";
const POLL_STATES=new Set(["SESLENDIRME","FLOW_URETIM","GORSEL_DEGISTIRME","FFMPEG_MONTAJ","ACIKLAMA_YAZILIYOR"]);
export function planla(liste,{simdi=Date.now(),izin=()=>true,mesgul=()=>false}={}){
  let next=Infinity;
  const open=(liste||[]).filter(j=>j&&!BITMIS_DURUMLARI.includes(j.durum)&&izin(j)&&!mesgul(j));
  for(const j of open){
    // Test-mode gates may auto-advance; retain the old fallback for them.
    if(atilBekliyor(j)&&!j.test_modu&&!j.render_iptal&&!j.bitir_istendi)continue;
    if(j.durum==="FFMPEG_MONTAJ"&&j.render_asama==="export_bekliyor")continue;
    const due=Math.max(Number(j.schedulerCooldownUntil)||0,POLL_STATES.has(j.durum)?Number(j.sonrakiKontrol)||0:0);
    if(Number.isFinite(due)&&due>simdi&&!j.op&&!j.render_iptal&&!j.bitir_istendi){
      next=Math.min(next,due);continue;
    }
    return {job:j,bekleMs:0};
  }
  return {job:null,bekleMs:Number.isFinite(next)?Math.max(50,next-simdi):null};
}
