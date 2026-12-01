// Persistent external model inbox; manual UI and MCP share the exact same contract.
import { istekAnahtari } from "./sayfa-istek.js";
export const PREFIX = "externalAi.request.";
export const BEKLE = "EXTERNAL_AI_WAIT";
export const bekliyorMu = e => String(e?.message || e).includes(BEKLE);
export const bekleyenAnahtar = e => String(e?.message || e).match(/EXTERNAL_AI_WAIT:\s*(externalAi\.request\.[a-z0-9_]+)/i)?.[1] || null;
export async function istek(mesaj, oturum, opts = {}) {
  const ctx = opts.ctx || {};
  const jobId = ctx.jobId;
  if (!jobId) throw new Error("External AI: iş kimliği eksik");
  const parent = oturum?.convId?.startsWith("manual:") ? oturum.parentId : null;
  const context = { channelId: ctx.channelId, format: ctx.format, policies: ctx.policies, evidencePolicy: ctx.evidencePolicy, evidenceSources: ctx.evidenceSources, karakterler: ctx.karakterler };
  const key = PREFIX + istekAnahtari([jobId, ctx.externalRevision || 0, opts.task || "", mesaj, parent, !!opts.webArama]);
  const eski = (await chrome.storage.local.get(key))[key];
  if (eski && (eski.prompt !== mesaj || eski.parent !== parent || eski.jobId !== jobId)) throw new Error("External AI request collision");
  if (eski?.answer?.trim()) return { metin: eski.answer, oturum: { convId: "manual:" + jobId, parentId: key } };
  if (!eski) await chrome.storage.local.set({[key]: { key, jobId, task: opts.task || "", prompt: mesaj, parent, context, web: !!opts.webArama, createdAt: Date.now(), answer: "" }});
  throw new Error(BEKLE + ": " + key);
}
export async function liste(jobId = null) {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all).filter(([k,v]) => k.startsWith(PREFIX) && (!jobId || v.jobId === jobId)).map(([,v]) => v).sort((a,b)=>b.createdAt-a.createdAt);
}
export async function cevapKaydet(key, answer) {
  if (typeof key !== "string" || !key.startsWith(PREFIX) || typeof answer !== "string" || !answer.trim()) throw new Error("Geçerli cevap gerekli");
  const r = (await chrome.storage.local.get(key))[key];
  if (!r) throw new Error("İstek bulunamadı");
  await chrome.storage.local.set({[key]: {...r, answer: answer.trim()}});
  return r.jobId;
}
export async function cevapHazir(key) {
  return !!(key && (await chrome.storage.local.get(key))[key]?.answer?.trim());
}
export function baglam(r, records) {
  const byKey = new Map(records.map(x=>[x.key,x]));
  const history = [], seen = new Set([r.key]);
  let key = r.parent;
  while (key && !seen.has(key)) {
    seen.add(key);
    const p = byKey.get(key);
    if (!p || p.jobId !== r.jobId) break;
    history.unshift("USER:\n"+p.prompt+"\n\nASSISTANT:\n"+p.answer);
    key = p.parent;
  }
  return ["Follow the current task and its exact output format. Channel context:\n"+JSON.stringify(r.context || {},null,2), ...history, "CURRENT TASK:\n"+r.prompt].join("\n\n");
}
export function paket(records) {
  return { version: 1, instructions: "Answer each request in its exact required format. Return JSON {version:1,answers:[{key,answer}]} with raw answer strings. Preserve keys. Do not invent sources or timestamps.", requests: records.filter(r=>!r.answer).map(r=>({key:r.key,jobId:r.jobId,task:r.task,prompt:baglam(r,records)})) };
}
export async function paketKaydet(p) {
  if (p?.version !== 1 || !Array.isArray(p.answers) || !p.answers.length) throw new Error("Geçersiz cevap paketi");
  const updates = {};
  for (const x of p.answers) {
    if (typeof x.key !== "string" || !x.key.startsWith(PREFIX) || typeof x.answer !== "string" || !x.answer.trim() || updates[x.key]) throw new Error("Geçersiz/tekrarlı cevap");
    const r = (await chrome.storage.local.get(x.key))[x.key];
    if (!r) throw new Error("Bilinmeyen istek: "+x.key);
    updates[x.key] = {...r, answer:x.answer.trim()};
  }
  await chrome.storage.local.set(updates);
  return Object.keys(updates).length;
}
