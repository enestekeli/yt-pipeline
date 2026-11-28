// Per-helper durable command records. One writer: the process owning the listening port.
// A record is committed before command delivery or acknowledgement. No silent RAM fallback.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ID = /^[a-f0-9]{16}$/;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_RECORDS = 512;
function atomic(file, value) {
  const tmp = file + "." + crypto.randomBytes(8).toString("hex") + ".tmp";
  let fd;
  try {
    fd = fs.openSync(tmp, "wx", 0o600);
    fs.writeFileSync(fd, value, "utf8");
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = undefined;
    fs.renameSync(tmp, file);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(tmp); } catch (e) { if (e.code !== "ENOENT") throw e; }
  }
}
function journalAc(dizin) {
  fs.mkdirSync(dizin, { recursive: true, mode: 0o700 });
  const meta = path.join(dizin, "identity");
  let names = fs.readdirSync(dizin);
  if (!fs.existsSync(meta)) {
    if (names.some(n => /^[a-f0-9]{16}\.json$/.test(n))) throw Error("MCP journal identity missing");
    atomic(meta, crypto.randomBytes(16).toString("hex"));
  }
  const journalId = fs.readFileSync(meta, "utf8");
  if (!/^[a-f0-9]{32}$/.test(journalId)) throw Error("MCP journal identity invalid");
  const sizes = new Map(), records = new Map();
  let bytes = 0;
  for (const n of names) {
    if (n.endsWith(".tmp")) { try { fs.unlinkSync(path.join(dizin,n)); } catch (_) {} }
    if (!/^[a-f0-9]{16}\.json$/.test(n)) continue;
    const raw = fs.readFileSync(path.join(dizin,n),"utf8"), r = JSON.parse(raw);
    if (r.id !== n.slice(0,-5) || !ID.test(r.id) || !["bekliyor","alindi","bitti"].includes(r.durum)
        || !Number.isFinite(r.olusma) || !Number.isFinite(r.sonGecerlilik)
        || !/^[a-f0-9]{64}$/.test(r.mesajHash)
        || (r.durum === "bekliyor" && typeof r.mesaj?.tip !== "string")
        || (r.durum === "alindi" && !Number.isFinite(r.alinma))
        || (r.durum === "bitti" && (!Number.isFinite(r.bitis) || !r.cevap)))
      throw Error("MCP journal invalid record: " + n);
    const size = Buffer.byteLength(raw);
    bytes += size; sizes.set(r.id,size); records.set(r.id,r);
  }
  if (bytes > MAX_BYTES || sizes.size > MAX_RECORDS) throw Error("MCP journal capacity exceeded");
  return { journalId, records,
    put(r) {
      if (!ID.test(r.id)) throw Error("MCP journal invalid id");
      const raw=JSON.stringify(r), size=Buffer.byteLength(raw), old=sizes.get(r.id)||0;
      if ((!sizes.has(r.id) && sizes.size >= MAX_RECORDS) || bytes-old+size > MAX_BYTES)
        throw Error("MCP journal full; wait for retention cleanup");
      atomic(path.join(dizin,r.id+".json"),raw);
      sizes.set(r.id,size); bytes += size-old;
    },
    remove(id) {
      if (!ID.test(id)) throw Error("MCP journal invalid id");
      fs.unlinkSync(path.join(dizin,id+".json"));
      bytes -= sizes.get(id)||0; sizes.delete(id);
    }
  };
}
module.exports = { journalAc };
