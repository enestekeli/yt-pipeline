const { test } = require('node:test');
const assert = require('node:assert/strict');
const open = () => import('../yt-extension/lib/mcp-outbox.js');
const ID = '0123456789abcdef';
const TARGET = {port:8768};
function memory() {
  const data = new Map();
  return {
    async getKeys() {return [...data.keys()];},
    async get(keys) {return Object.fromEntries((Array.isArray(keys)?keys:[keys]).filter(k=>data.has(k)).map(k=>[k,structuredClone(data.get(k))]));},
    async set(obj) {for(const [k,v] of Object.entries(obj)) data.set(k,structuredClone(v));},
    async remove(keys) {for(const k of Array.isArray(keys)?keys:[keys]) data.delete(k);}
  };
}
test('outbox survives recreation; only result is delivered to original port', async()=>{
  const {outboxOlustur}=await open(); const storage=memory();
  await outboxOlustur({storage}).put(ID,{ok:true,x:1},TARGET);
  const box=outboxOlustur({storage});
  assert.deepEqual(await box.flush(async(id,c,h)=>{
    assert.equal(id,ID);assert.deepEqual(c,{ok:true,x:1});assert.deepEqual(h,TARGET);return {kabul:true};
  }),{acked:1,rejected:0,deferred:0});
  assert.deepEqual(await box.list(),[]);
});
test('offline retry survives recreation with backoff, duplicate ack removes',async()=>{
  const {outboxOlustur}=await open();const storage=memory();let t=1000;
  let box=outboxOlustur({storage,simdi:()=>t});await box.put(ID,{ok:true},TARGET);
  assert.equal((await box.flush(async()=>{throw Error('offline');})).deferred,1);
  box=outboxOlustur({storage,simdi:()=>t});
  assert.equal((await box.flush(async()=>{assert.fail('too early');})).acked,0);
  t+=1000;assert.equal((await box.flush(async()=>({kabul:false,tekrar:true}))).acked,1);
  assert.equal((await box.list()).length,0);
});
test('unknown command is retained for diagnosis, not resent',async()=>{
  const {outboxOlustur}=await open();const box=outboxOlustur({storage:memory()});
  await box.put(ID,{ok:true},TARGET);
  assert.equal((await box.flush(async()=>({kabul:false}))).rejected,1);
  await box.flush(async()=>{assert.fail('must not replay rejected result');});
  assert.equal((await box.list())[0].state,'rejected');
});
test('first result preserved, expired entries pruned, capacity fails explicitly',async()=>{
  const {outboxOlustur}=await open();let t=0;
  const box=outboxOlustur({storage:memory(),simdi:()=>t,ttlMs:10,maxRecords:1});
  await box.put(ID,{x:1},TARGET);await box.put(ID,{x:2},TARGET);
  assert.deepEqual((await box.list())[0].cevap,{x:1});
  await assert.rejects(box.put('a'.repeat(16),{},TARGET),/capacity/);
  t=10;assert.deepEqual(await box.list(),[]);
  await box.put('a'.repeat(16),{},TARGET);
  assert.equal((await box.list()).length,1);
});
test('parallel flushes share one delivery; other ports still work when one is offline',async()=>{
  const {outboxOlustur}=await open();const box=outboxOlustur({storage:memory()});
  await box.put(ID,{ok:true},TARGET);await box.put(ID,{ok:true},{port:8766});
  let calls=0;const deliver=async(id,c,h)=>{calls++;if(h.port===8768)throw Error('offline');return {kabul:true};};
  const a=box.flush(deliver),b=box.flush(deliver);assert.equal(a,b);
  assert.deepEqual(await a,{acked:1,rejected:0,deferred:1});assert.equal(calls,2);
});
