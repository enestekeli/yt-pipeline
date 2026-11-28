// Durable MCP result outbox. This module does not execute commands.
// Only a helper acknowledgement removes a pending result. Rejected results
// stay available for inspection until their retention window expires.
const PREFIX = "ytp.mcp.outbox.v1:";
export const OUTBOX_TTL_MS = 60 * 60 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_RECORDS = 128;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const byteSize = v => new TextEncoder().encode(JSON.stringify(v)).length;
const keyOf = (port, id) => PREFIX + port + ":" + id;

export function outboxOlustur({ storage, simdi = Date.now, ttlMs = OUTBOX_TTL_MS, maxRecords = MAX_RECORDS } = {}) {
  if (!storage || typeof storage.getKeys !== "function") throw new Error("MCP outbox storage.getKeys required");
  let writing = Promise.resolve(), flushing = null;
  function exclusive(fn) {
    const p = writing.then(fn);
    writing = p.catch(() => {});
    return p;
  }
  async function records() {
    const keys = (await storage.getKeys()).filter(k => k.startsWith(PREFIX));
    return keys.length ? Object.entries(await storage.get(keys)) : [];
  }
  async function cleanup() {
    const now = simdi();
    const all = await records();
    const expired = all.filter(([, r]) => !r || !Number.isFinite(r.expiresAt) || r.expiresAt <= now).map(([k]) => k);
    if (expired.length) await storage.remove(expired);
    const gone = new Set(expired);
    return all.filter(([k]) => !gone.has(k));
  }
  async function put(id, cevap, hedef) {
    const port = Number(hedef?.port);
    if (!/^[a-f0-9]{16}$/.test(id) || !Number.isInteger(port) || port < 1024 || port > 65535)
      throw new Error("Invalid MCP outbox identity");
    const key = keyOf(port, id);
    const serialized = JSON.stringify(cevap);
    if (typeof serialized !== "string" || new TextEncoder().encode(serialized).length > MAX_BYTES)
      throw new Error("MCP result exceeds outbox limit");
    return exclusive(async () => {
      const all = await cleanup();
      const existing = all.find(([k]) => k === key);
      if (existing) return existing[1];
      if (all.length >= maxRecords || all.reduce((n,[,r])=>n+byteSize(r),0)+byteSize(cevap)+512 > MAX_TOTAL_BYTES)
        throw new Error("MCP outbox capacity reached");
      const now = simdi();
      const record = { id, port, ...(hedef.journalId?{journalId:hedef.journalId}:{}), cevap: JSON.parse(serialized), createdAt: now,
        expiresAt: now + ttlMs, nextAt: now, attempts: 0, state: "pending" };
      await storage.set({ [key]: record });
      return record;
    });
  }
  async function settle(key, record, ack, failed) {
    return exclusive(async () => {
      const current = (await storage.get(key))[key];
      if (!current || current.createdAt !== record.createdAt || current.attempts !== record.attempts) return;
      if (!failed && (ack?.kabul === true || ack?.tekrar === true)) {
        await storage.remove(key);
        return "acked";
      }
      if (!failed && ack?.kabul === false) {
        await storage.set({ [key]: { ...current, state: "rejected" } });
        return "rejected";
      }
      const attempts = current.attempts + 1;
      const delay = Math.min(60000, 1000 * 2 ** Math.min(attempts - 1, 6));
      await storage.set({ [key]: { ...current, attempts, nextAt: simdi() + delay } });
      return "deferred";
    });
  }
  function flush(bildir, limit = 8) {
    if (flushing) return flushing;
    flushing = (async () => {
      const all = await exclusive(cleanup);
      const now = simdi();
      const ready = all.filter(([, r]) => r.state === "pending" && r.nextAt <= now)
        .sort((a, b) => a[1].createdAt - b[1].createdAt);
      const stats = { acked: 0, rejected: 0, deferred: 0 };
      const offline = new Set();
      let count = 0;
      for (const [key, record] of ready) {
        if (count >= Math.min(32, Math.max(1, Number(limit) || 8))) break;
        if (offline.has(record.port)) continue;
        if (record.expiresAt <= simdi()) continue;
        count++;
        let ack, failed = false;
        try { ack = await bildir(record.id, record.cevap, { port: record.port, ...(record.journalId?{journalId:record.journalId}:{}) }); }
        catch (_) { failed = true; offline.add(record.port); }
        const outcome = await settle(key, record, ack, failed);
        if (outcome) stats[outcome]++;
      }
      return stats;
    })().finally(() => { flushing = null; });
    return flushing;
  }
  return { put, flush, list: () => exclusive(async () => (await cleanup()).map(([, r]) => r)) };
}
