const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');

for (const service of [false, true]) {
  test(`GPU lock is free during Whisper (shared service=${service})`, async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ytp-lock-test-'));
    const tts = path.join(home, 'Desktop', 'tts');
    const job = path.join(home, 'job');
    fs.mkdirSync(path.join(tts, '.venv', 'Scripts'), { recursive: true });
    fs.mkdirSync(path.join(home, '.ytp-whisper', 'Scripts'), { recursive: true });
    fs.mkdirSync(job);
    for (const f of [path.join(tts, 'speak.py'), path.join(tts, '.venv', 'Scripts', 'python.exe'),
      path.join(home, '.ytp-whisper', 'Scripts', 'python.exe')]) fs.writeFileSync(f, '');
    if (service) fs.writeFileSync(path.join(tts, 'local_service.py'), '');
    let checked = false;
    const guardStates = [];
    const spawn = (_exe, args) => {
      const p = new EventEmitter();
      p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
      setImmediate(() => {
        if (_exe === 'ffprobe') {
          p.stdout.emit('data', JSON.stringify({ streams: [{codec_name: 'mp3'}], format: {duration: '1'} }));
        } else if (args.includes('-I')) {
          assert.equal(fs.existsSync(path.join(tts, '.ytp-kilit')), false);
          guardStates.push([
            'whisper',
            context.module.exports.uretimSuruyorMu(job),
            context.module.exports.uretimSuruyorMu(job + '-other')
          ]);
          checked = true;
          fs.writeFileSync(args[4], '1\n00:00:00,000 --> 00:00:01,000\nA\n');
          p.stdout.emit('data', JSON.stringify({ ok: true, sure: 1, eslesme: 1, kelime: 1 }));
        } else {
          assert.equal(fs.existsSync(path.join(tts, '.ytp-kilit')), !service);
          guardStates.push([
            'tts',
            context.module.exports.uretimSuruyorMu(job),
            context.module.exports.uretimSuruyorMu(job + '-other')
          ]);
          fs.writeFileSync(args[args.indexOf('-o') + 1], 'audio');
        }
        p.emit('close', 0);
      });
      return p;
    };
    const context = { module: { exports: {} }, __dirname: path.resolve(__dirname, '../ffmpeg-helper'), process,
      require(name) { if (name === './baseline.js') return { yaz() {} }; if(name==='./process-watchdog.js'||name==='./tts-lock.js'||name==='./resource-manager.js')return require('../ffmpeg-helper/'+name.slice(2)); return name === 'child_process' ? { spawn } : name === 'os' ? { homedir: () => home } : require(name); } };
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../ffmpeg-helper/yerel-tts.js'), 'utf8'), context);
    try {
      const api = context.module.exports;
      assert.equal(api.uretimSuruyorMu(job), false);
      api.basla({ klasor: job, metin: 'A test.', dizin: tts });
      assert.equal(api.uretimSuruyorMu(job), true);
      for (let i = 0; i < 100 && api.durumOku(job)?.asama !== 'bitti'; i++) await new Promise(r => setTimeout(r, 10));
      assert.equal(api.durumOku(job).asama, 'bitti');
      assert.equal(checked, true);
      assert.deepEqual(guardStates, [
        ['tts', true, false],
        ['whisper', true, false]
      ]);
      assert.equal(api.uretimSuruyorMu(job), false);
    } finally {
      assert.ok(path.resolve(home).startsWith(path.resolve(os.tmpdir()) + path.sep));
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
}


for (const mode of ['resume', 'corrupt', 'missing', 'settings', 'text', 'restart', 'final-srt', 'final-audio', 'publish-restart', 'missing-state', 'publish-write-failure', 'voice-cache']) {
  test('Checkpoint recovery: ' + mode, async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ytp-checkpoint-'));
    const tts = path.join(home, 'Desktop', 'tts');
    const job = path.join(home, 'job');
    fs.mkdirSync(path.join(tts, '.venv', 'Scripts'), {recursive: true});
    fs.mkdirSync(path.join(home, '.ytp-whisper', 'Scripts'), {recursive: true});
    fs.mkdirSync(job);
    for (const f of [path.join(tts, 'speak.py'), path.join(tts, '.venv', 'Scripts', 'python.exe'), path.join(home, '.ytp-whisper', 'Scripts', 'python.exe')]) fs.writeFileSync(f, '');
    let ses = 0, whisper = 0, failPublication=mode==='publish-write-failure';
    const testFs={...fs,renameSync(from,to){
      if(failPublication&&path.basename(to)==='yerel-tts.durum.json'&&JSON.parse(fs.readFileSync(from,'utf8')).asama==='bitti'){
        failPublication=false;throw Error('simulated completed-state write failure');
      }
      return fs.renameSync(from,to);
    }};
    const spawn = (exe, args) => {
      const p = new EventEmitter();
      p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
      setImmediate(() => {
        if (exe === 'ffprobe') {
          p.stdout.emit('data', JSON.stringify({streams:[{codec_name:'mp3'}], format:{duration:'1'}}));
        } else if (args.includes('-I')) {
          whisper++;
          if (whisper === 1) { p.emit('close', 1); return; }
          fs.writeFileSync(args[4], '1\n00:00:00,000 --> 00:00:01,000\nA\n');
          p.stdout.emit('data', JSON.stringify({ok:true, sure:1, eslesme:1, kelime:1}));
        } else { ses++; fs.writeFileSync(args[args.indexOf('-o')+1], 'audio-' + ses); }
        p.emit('close', 0);
      });
      return p;
    };
    const load = () => {
      const context = {module:{exports:{}}, __dirname:path.resolve(__dirname,'../ffmpeg-helper'), process,
        require(name) { if(name==='fs')return testFs; if (name === './baseline.js') return {yaz(){}}; if(name==='./process-watchdog.js'||name==='./tts-lock.js'||name==='./resource-manager.js')return require('../ffmpeg-helper/'+name.slice(2)); return name === 'child_process' ? {spawn} : name === 'os' ? {homedir:()=>home} : require(name); }};
      vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../ffmpeg-helper/yerel-tts.js'),'utf8'),context);
      return context.module.exports;
    };
    let api = load();
    const g = {klasor:job, metin:'A test.', dizin:tts, ayar:{temperature:0.5}};
    const wait = async stage => {
      for(let i=0;i<200 && (api.durumOku(job)?.asama !== stage || api.uretimSuruyorMu(job));i++) await new Promise(r=>setTimeout(r,5));
      assert.equal(api.durumOku(job)?.asama,stage);
      assert.equal(api.uretimSuruyorMu(job),false);
    };
    try {
      api.basla(g); await wait('hata');
      assert.equal(ses,1); assert.equal(whisper,1);
      assert.equal(api.hariciSesHazirDegilMi(job),true);
      assert.equal(fs.existsSync(path.join(job,'harici-ses.mp3')),false);
      const c = JSON.parse(fs.readFileSync(path.join(job,'yerel-tts.checkpoint.json'),'utf8'));
      if(mode === 'corrupt') fs.writeFileSync(path.join(job,c.dosya),'corrupt');
      if(mode === 'missing') fs.unlinkSync(path.join(job,c.dosya));
      if(mode === 'settings') g.ayar.temperature = 0.7;
      if(mode === 'text') g.ttsMetin = 'Changed pronunciation.';
      if(mode === 'restart') {
        // Simulate a stale in-progress disk state and a fresh module (no RAM map).
        const d = api.durumOku(job); d.asama='hizalama';
        fs.writeFileSync(path.join(job,'yerel-tts.durum.json'), JSON.stringify(d));
        api = load();
      }
      api.basla({...g, yeniden:true});
      if(mode==='publish-write-failure'){
        await wait('hata');assert.equal(api.durumOku(job).yayinBekliyor,true);
        assert.equal(api.hariciSesHazirDegilMi(job),true);
        api=load();assert.equal(api.basla(g).asama,'bitti');
      }
      await wait('bitti');
      assert.equal(ses,['corrupt','missing','settings','text'].includes(mode)?2:1);
      assert.equal(whisper,2);
      assert.equal(api.hariciSesHazirDegilMi(job),false);
      assert.equal(fs.existsSync(path.join(job,'yerel-tts.checkpoint.json')),false);
      assert.equal(fs.existsSync(path.join(job,'harici-ses.mp3')),true);
      assert.ok(fs.statSync(path.join(job,'harici-ses.srt')).mtimeMs > fs.statSync(path.join(job,'harici-ses.mp3')).mtimeMs);
      if(mode==='publish-restart'){
        const d=api.durumOku(job);d.asama="hizalama";d.yayinBekliyor=true;
        fs.writeFileSync(path.join(job,"yerel-tts.durum.json"),JSON.stringify(d));
        api=load();assert.equal(api.basla(g).asama,"bitti");
        assert.equal(ses,1);assert.equal(whisper,2);
      }
      if(mode==='voice-cache'){
        assert.equal(api.yerelTtsEskiMi(job,g.metin,g),false);
        assert.equal(api.yerelTtsEskiMi(job,g.metin,{...g,ses:'different'}),true);
        assert.equal(api.yerelTtsEskiMi(job,g.metin,{...g,ayar:{temperature:0.7}}),true);
      }
      if(mode==='missing-state'){
        fs.unlinkSync(path.join(job,"yerel-tts.durum.json"));
        assert.equal(api.hariciSesHazirDegilMi(job),true);
      }
      if(mode.startsWith('final-')){
        fs.writeFileSync(path.join(job,mode==='final-srt'?'harici-ses.srt':'harici-ses.mp3'),'corrupt-final');
        assert.equal(api.hariciSesHazirDegilMi(job),true);
        api.basla(g);await wait('bitti');
        assert.equal(ses,mode==='final-srt'?1:2);
        assert.equal(whisper,3);
        assert.equal(api.hariciSesHazirDegilMi(job),false);
      }
    } finally { fs.rmSync(home,{recursive:true,force:true}); }
  });
}
