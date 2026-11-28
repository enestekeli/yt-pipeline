const { test } = require('node:test');
const assert = require('node:assert/strict');
const { kopruOlustur } = require('../ffmpeg-helper/mcp-kopru.js');
const tick = () => new Promise(r => setImmediate(r));
const extension = () => import('../yt-extension/lib/mcp-kopru.js');

test('expired wait does not prevent later result', async () => {
  const h = kopruOlustur();
  const r = await h.komutEkle({tip:'tik'}, 1);
  assert.equal(r.bitti, false);
  const pending = h.sonuc(r.id, 1000);
  assert.equal(h.komutlariVer().komutlar.length, 1);
  h.sonucYaz(r.id, {ok:true});
  assert.equal((await pending).bitti, true);
});

test('duplicate acknowledgement preserves first result', async () => {
  const h = kopruOlustur();
  const r = await h.komutEkle({tip:'tik'}, 0);
  h.komutlariVer();
  assert.equal(h.sonucYaz(r.id, {ok:true,x:1}).kabul, true);
  assert.deepEqual(h.sonucYaz(r.id, {x:1,ok:true}), {ok:true,kabul:false,tekrar:true});
  assert.deepEqual(h.sonucYaz(r.id, {ok:true,x:2}), {ok:true,kabul:false});
  assert.deepEqual(h.sonucYaz('missing', {ok:true}), {ok:true,kabul:false});
  assert.deepEqual((await h.sonuc(r.id,0)).cevap, {ok:true,x:1});
  assert.equal(h.komutlariVer().komutlar.length, 0);
});

test('lost HTTP acknowledgement: retry result once, no command replay, same target', async () => {
  const { kopruKur } = await extension();
  const h = kopruOlustur();
  const r = await h.komutEkle({tip:'tik'},0);
  let ran = 0, sent = 0;
  const delays = [], targets = [];
  const k = kopruKur({
    al: async () => ({...h.komutlariVer(), claudeAktif:false, uzunYoklama:false, hedef:{port:8768}}),
    calistir: async () => {ran++;return {ok:true,x:1};},
    bildir: async (id,c,target) => {
      sent++; targets.push(target.port);
      const ack = h.sonucYaz(id,c);
      if (sent === 1) throw new Error('simulated lost acknowledgement');
      return ack;
    },
    bekle: async ms => {delays.push(ms);}
  });
  await k.yokla(); await tick();
  assert.equal(ran,1); assert.equal(sent,2);
  assert.deepEqual(delays,[1000]); assert.deepEqual(targets,[8768,8768]);
  assert.deepEqual((await h.sonuc(r.id,0)).cevap,{ok:true,x:1});
});

test('offline transport has a bounded retry budget', async () => {
  const { kopruKur } = await extension();
  let ran=0, sent=0; const delays=[];
  const k=kopruKur({
    al:async()=>({komutlar:[{id:'test',mesaj:{tip:'tik'}}]}),
    calistir:async()=>{ran++;return {ok:true};},
    bildir:async()=>{sent++;throw new Error('offline');},
    bekle:async ms=>{delays.push(ms);}
  });
  await k.yokla(); await tick();
  assert.equal(ran,1);assert.equal(sent,3);assert.deepEqual(delays,[1000,3000]);
});

test('unknown result is terminal, not replayed', async () => {
  const { kopruKur } = await extension();
  let ran=0,sent=0;
  const k=kopruKur({
    al:async()=>({komutlar:[{id:'unknown',mesaj:{tip:'tik'}}]}),
    calistir:async()=>{ran++;return {ok:true};},
    bildir:async()=>{sent++;return {ok:true,kabul:false};},
    bekle:async()=>{throw new Error('must not retry rejection');}
  });
  await k.yokla(); await tick();
  assert.equal(ran,1);assert.equal(sent,1);
});
