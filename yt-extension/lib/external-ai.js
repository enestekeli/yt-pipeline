// Persistent external model inbox; manual UI and MCP share the exact same contract.
import { istekAnahtari } from "./sayfa-istek.js";
export const PREFIX = "externalAi.request.";
const PREFILL = "externalAi.prefill.";
const FUTURE_TASKS = ["quality", "titles", "visual"];
const prefillKey = (jobId, revision) => PREFILL + jobId + "." + revision;
export function scriptText(raw) {
  const m = String(raw || "").match(/###\s*METIN\s*###([\s\S]*?)(?:###\s*BITIS\s*###|$)/i);
  return String(m ? m[1] : raw || "")
    .replace(/^\s*[\*\-–—•#]+\s*/gm, "")
    .replace(/[*_#`]/g, "")
    .replace(/[–—]/g, " ")
    .replace(/\n{3,}/g, "\n\n").trim();
}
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
  const record = eski || { key, jobId, revision: ctx.externalRevision || 0, channelHash: ctx.channelConfigHash || null, task: opts.task || "", prompt: mesaj, parent, context, web: !!opts.webArama, createdAt: Date.now(), answer: "" };
  // Prefill is scoped to the actual final narration and QC report. A rewrite or rewind invalidates it.
  if (FUTURE_TASKS.includes(opts.task)) {
    const pk = prefillKey(jobId, ctx.externalRevision || 0);
    const p = (await chrome.storage.local.get(pk))[pk];
    const entry = p?.answers?.[opts.task];
    if (entry && (!entry.used || entry.used === key) && p.channelHash === (ctx.channelConfigHash || null)
      && p.script === ctx.externalScript && (opts.task === "quality" || p.quality === ctx.externalQuality)) {
      record.answer = entry.answer;
      p.answers[opts.task] = {...entry, used:key};
      await chrome.storage.local.set({[key]:record,[pk]:p});
      return {metin:record.answer,oturum:{convId:"manual:"+jobId,parentId:key}};
    }
  }
  if (!eski) await chrome.storage.local.set({[key]:record});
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
  const count = Object.keys(updates).length;
  if (p.futureAnswers !== undefined) {
    if (!Array.isArray(p.futureAnswers)) throw new Error("futureAnswers dizi olmalı");
    const groups = new Map();
    for (const x of p.futureAnswers) {
      const r = updates[x.scriptKey];
      if (!r || r.task !== "script" || !FUTURE_TASKS.includes(x.task) || typeof x.answer !== "string" || !x.answer.trim()) throw new Error("Gelecek görev, aynı paketteki senaryo isteğine bağlı olmalı");
      const pk = prefillKey(r.jobId, r.revision || 0);
      if (!groups.has(pk)) groups.set(pk,{script:scriptText(r.answer),channelHash:r.channelHash || null,answers:{}});
      const g=groups.get(pk);
      if (g.answers[x.task]) throw new Error("Tekrarlı gelecek görev");
      g.answers[x.task]={answer:x.answer.trim()};
    }
    for (const [pk,g] of groups) {
      g.quality=g.answers.quality?.answer || "";
      if (!g.script || !/###KARAR:\s*DEVAM###/i.test(g.quality) || /\[KRİTİK\]/i.test(g.quality)) throw new Error("Toplu üretim paketi final senaryo ve temiz DEVAM kalite raporu içermeli; önce senaryoyu düzelt");
      updates[pk]=g;
    }
  }
  await chrome.storage.local.set(updates);
  return count;
}
