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
        if (args.includes('-I')) {
          assert.equal(fs.existsSync(path.join(tts, '.ytp-kilit')), false);
          guardStates.push([
            'whisper',
            context.module.exports.uretimSuruyorMu(job),
            context.module.exports.uretimSuruyorMu(job + '-other')
          ]);
          checked = true;
          p.stdout.emit('data', JSON.stringify({ ok: true, sure: 1, eslesme: 1 }));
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
      require(name) { if (name === './baseline.js') return { yaz() {} }; return name === 'child_process' ? { spawn } : name === 'os' ? { homedir: () => home } : require(name); } };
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
