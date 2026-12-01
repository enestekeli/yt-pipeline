// Manual model transport. Each exact request is persisted independently of the MV3 worker.
// Existing adapter parsers remain the authority for output contracts.
import { istekAnahtari } from "./sayfa-istek.js";
export const PREFIX = "externalAi.request.";
export const MODE = "externalAi.enabled";
export const BEKLE = "EXTERNAL_AI_WAIT";
export const bekliyorMu = e => String(e?.message || e).includes(BEKLE);
export async function aktif() {
  return (await chrome.storage.local.get(MODE))[MODE] === true;
}
export async function istek(mesaj, oturum, opts = {}) {
  const parent = oturum?.convId?.startsWith("manual:") ? oturum.parentId : null;
  const key = PREFIX + istekAnahtari([mesaj, parent, !!opts.webArama, opts.projectContext !== false]);
  const eski = (await chrome.storage.local.get(key))[key];
  if (eski && (eski.prompt !== mesaj || eski.parent !== parent)) throw new Error("External AI request collision");
  if (eski?.answer?.trim()) {
    return { metin: eski.answer, oturum: { convId: "manual:" + (oturum?.convId?.startsWith("manual:") ? oturum.convId.slice(7) : key), parentId: key } };
  }
  if (!eski) await chrome.storage.local.set({[key]: { key, prompt: mesaj, parent, web: !!opts.webArama, createdAt: Date.now(), answer: "" }});
  throw new Error(BEKLE + ": " + key);
}
export async function liste() {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all).filter(([k]) => k.startsWith(PREFIX)).map(([,v]) => v).sort((a,b)=>b.createdAt-a.createdAt);
}
export async function cevapKaydet(key, answer) {
  if (!key.startsWith(PREFIX) || typeof answer !== "string" || !answer.trim()) throw new Error("Geçerli cevap gerekli");
  const r = (await chrome.storage.local.get(key))[key];
  if (!r) throw new Error("İstek bulunamadı");
  await chrome.storage.local.set({[key]: {...r, answer: answer.trim()}});
}
export function baglam(r, records) {
  const byKey = new Map(records.map(x=>[x.key,x]));
  const history = [], seen = new Set([r.key]);
  let key = r.parent;
  while (key && !seen.has(key)) {
    seen.add(key);
    const p = byKey.get(key);
    if (!p) break;
    history.unshift("USER:\n"+p.prompt+"\n\nASSISTANT:\n"+p.answer);
    key = p.parent;
  }
  return [...history, "USER:\n"+r.prompt].join("\n\n");
}
