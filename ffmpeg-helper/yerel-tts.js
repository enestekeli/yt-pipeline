// Yerel TTS (2026-11-13): GenAIPro yerine kullanıcının Masaüstü\tts klasöründeki Chatterbox motoru.
//
// Akış ARKA PLANDA, iş klasöründe dosyalarla yürür (uzantı her 30 sn durum sorar):
//   1) speak.py  → yerel-tts.mp3            (tts\.venv; Turbo EN / Multilingual diğer diller)
//   2) yerel-tts.mp3 → harici-ses.mp3       (dış ses yolunun dosya adı; montaj aynı)
//   3) ses_hizala.py (Whisper) → harici-ses.srt/.ozet.json/.metin.txt  (kelime zamanları)
//   4) harici-ses.kaynak.json {kaynak:"yerel-tts", metinHash}
// Bitince seslendirme adımının mevcut "dış ses" dalı dosyaları önbellekten anında alır.
// Durum: yerel-tts.durum.json {asama: sirada|ses|hizalama|bitti|hata, ...}.
// GPU tek: aynı anda tek üretim; kilit dosyası tts klasöründe (.ytp-kilit), iki kanal yardımcısı da görür.
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { Buffer } = require("node:buffer");
const { spawn } = require("child_process");
const baseline = require("./baseline.js");
const {runChild}=require("./process-watchdog.js");
const gpuLock=require("./tts-lock.js");
const resources=require("./resource-manager.js").manager({root:path.join(os.homedir(),".ytp-resource-v1")});

const VARSAYILAN_DIZIN = path.join(os.homedir(), "Desktop", "tts");
const WHISPER_PY = path.join(os.homedir(), ".ytp-whisper", "Scripts", "python.exe");
// Shared service has its own active-job watchdog; allow FIFO queue time here.
const budget=(name,minutes)=>{const v=Number(process.env[name]);return Number.isFinite(v)&&v>0?Math.min(v,720)*60000:minutes*60000;};
const DIRECT_TTS_MS=budget("YTP_TTS_DIRECT_MINUTES",90);
const DIRECT_WHISPER_MS=budget("YTP_WHISPER_DIRECT_MINUTES",60);
const SHARED_CLIENT_MS=budget("YTP_SHARED_CLIENT_MINUTES",360);

const hash = (s) => crypto.createHash("sha1").update(String(s).trim()).digest("hex").slice(0, 16);
const jsonOku = (y) => { try { return JSON.parse(fs.readFileSync(y, "utf8")); } catch (e) { return null; } };
// Job state and checkpoint commits use same-directory atomic rename.
function atomikYaz(y, v) {
  const tmp = y + '.tmp-' + crypto.randomBytes(8).toString('hex');
  let fd;
  try {
    fd=fs.openSync(tmp,"wx",0o600);fs.writeFileSync(fd,JSON.stringify(v,null,2),"utf8");
    fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,y);
  }finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch(e){} }
}
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
function uretimKimligi(girdi, dizin) {
  const a = girdi.ayar || {};
  return sha256(JSON.stringify([1, String(girdi.metin).trim(), String(girdi.ttsMetin || girdi.metin),
    girdi.dil || 'en', girdi.ses || null, path.resolve(dizin),
    ...['temperature', 'exaggeration', 'cfg'].map(k => Number.isFinite(Number(a[k])) ? String(a[k]) : null)]));
}
function sesImzasi(y) {
  const st = fs.statSync(y);
  if (!st.isFile() || st.size <= 0) throw new Error('YEREL_TTS: empty audio');
  const h=crypto.createHash("sha256"), fd=fs.openSync(y,"r"), buf=Buffer.allocUnsafe(1024*1024);
  try{for(let n;(n=fs.readSync(fd,buf,0,buf.length,null))>0;)h.update(buf.subarray(0,n));}
  finally{fs.closeSync(fd);}
  const after=fs.statSync(y);
  if(after.size!==st.size || after.mtimeMs!==st.mtimeMs || after.ctimeMs!==st.ctimeMs)throw Error("YEREL_TTS: audio changed while hashing");
  return {boyut:st.size,sha256:h.digest("hex")};
}
function checkpointOku(klasor, kimlik) {
  const c = jsonOku(path.join(klasor, 'yerel-tts.checkpoint.json'));
  if (!c || c.v !== 1 || c.kimlik !== kimlik || !/^yerel-tts\.[a-f0-9]{16}\.mp3$/.test(c.dosya)) return null;
  try {
    const s = sesImzasi(path.join(klasor, c.dosya));
    return s.boyut === c.boyut && s.sha256 === c.sha256 ? c : null;
  } catch (e) { return null; }
}
function cleanupCheckpoint(klasor,kimlik) {
  const c=checkpointOku(klasor,kimlik);
  if(!c)return;
  // A validated final publication already exists and the job lease is held.
  for(const n of ["yerel-tts.checkpoint.json",c.dosya,c.dosya.replace(/\.mp3$/,".metin.txt")])
    try{fs.unlinkSync(path.join(klasor,n));}catch(_){}
}
const canli = pid => Number.isInteger(pid)&&pid>0&&!gpuLock.definitelyDead(pid);
function lockRelease(lock) {try{gpuLock.release(lock);}catch(e){baseline.yaz("tts_lock_release_failed",{});}}

function calistir(exe,args,cwd,satir,timeoutMs=60000) {
  return runChild(exe,args,cwd,{spawnFn:spawn,onLine:satir,timeoutMs,onTimeout:(type)=>{
    baseline.yaz("tts_process_watchdog",{type,exe:path.basename(exe)});
  }});
}

// Validate final local artifacts before returning completed state or external audio.
// Cache only successful validation against file metadata; bound memory across jobs.
const finalCache=new Map();
const FINAL_FILES=["harici-ses.mp3","harici-ses.srt","harici-ses.metin.txt","harici-ses.ozet.json","harici-ses.kaynak.json"];
function finalGecerli(klasor,d) {
  try {
    const files=FINAL_FILES.map(n=>path.join(klasor,n));
    const sig=JSON.stringify([d.uretimKimligi,d.metinHash,d.finalImza,...files.map(y=>{
      const st=fs.statSync(y);if(!st.isFile()||!st.size)throw Error("missing artifact");
      return [st.size,st.mtimeMs,st.ctimeMs];
    })]);
    if(finalCache.get(klasor)===sig)return true;
    const source=jsonOku(files[4]), summary=jsonOku(files[3]);
    if(source?.kaynak!=="yerel-tts"||source.metinHash!==d.metinHash||
      (d.uretimKimligi&&source.uretimKimligi!==d.uretimKimligi)||
      !summary?.ok||!Number.isFinite(summary.sure)||summary.sure<=0||
      !Number.isInteger(summary.kelime)||summary.kelime<=0||
      !Number.isFinite(summary.eslesme)||summary.eslesme<0||summary.eslesme>1||
      hash(fs.readFileSync(files[2],"utf8"))!==d.metinHash||
      !/\d{2}:\d{2}:\d{2},\d{3}\s+-->/.test(fs.readFileSync(files[1],"utf8"))||
      fs.statSync(files[1]).mtimeMs<=fs.statSync(files[0]).mtimeMs)return false;
    if(d.finalImza){
      const audio=sesImzasi(files[0]);
      if(audio.sha256!==d.finalImza.audio||sha256(fs.readFileSync(files[1]))!==d.finalImza.srt||
        sha256(fs.readFileSync(files[3]))!==d.finalImza.ozet)return false;
    }
    finalCache.set(klasor,sig);if(finalCache.size>128)finalCache.delete(finalCache.keys().next().value);
    return true;
  } catch(e){return false;}
}
function finalSestenCheckpoint(klasor,d,kimlik) {
  if(d?.uretimKimligi!==kimlik||!d.finalImza?.audio)return null;
  const source=path.join(klasor,"harici-ses.mp3");
  let target;
  try {
    const signature=sesImzasi(source);
    if(signature.sha256!==d.finalImza.audio)return null;
    const dosya="yerel-tts."+crypto.randomBytes(8).toString("hex")+".mp3";
    target=path.join(klasor,dosya);fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
    if(sesImzasi(target).sha256!==signature.sha256)throw Error("audio copy mismatch");
    const c={v:1,kimlik,dosya,...signature,ttsDuvarSn:d.ttsDuvarSn};
    atomikYaz(path.join(klasor,"yerel-tts.checkpoint.json"),c);return c;
  }catch(e){if(target)try{fs.unlinkSync(target);}catch(_){}return null;}
}

// Çalışan üretimler (bu yardımcı süreci içinde). Yardımcı yeniden başlarsa durum dosyası
// "ses/hizalama" kalır ama süreç yoktur → pid kontrolüyle yeniden başlatılır.
const calisan = new Map();

function durumOku(klasor) {
  return jsonOku(path.join(klasor, "yerel-tts.durum.json"));
}

// Başlat ya da durumu döndür (idempotent). girdi: {klasor, metin, ttsMetin, dil, ses, dizin, ayar}
function basla(girdi) {
  const klasor=fs.realpathSync(girdi.klasor);
  if(calisan.has(klasor))return durumOku(klasor)||{asama:"ses"};
  const jobLock=gpuLock.jobAcquire(klasor);
  if(!jobLock.owner){
    const d=durumOku(klasor),k=jobLock.busy;
    if(!k?.token||!canli(k.pid))return {asama:"hata",hata:"YEREL_TTS_LOCK_UNCERTAIN: job lock owner cannot be safely recovered"};
    return d&&["ses","hizalama"].includes(d.asama)?d:{asama:"sirada",bekledigi:"job owner"};
  }
  try{return baslaKilitli(girdi,klasor,jobLock);}
  finally{if(!calisan.has(klasor))lockRelease(jobLock);}
}
function baslaKilitli(girdi,klasor,jobLock) {
  const dizin = girdi.dizin || VARSAYILAN_DIZIN;
  const py = path.join(dizin, ".venv", "Scripts", "python.exe");
  if (!fs.existsSync(path.join(dizin, "speak.py")) || !fs.existsSync(py)) throw new Error("yerel tts: " + dizin + " içinde speak.py / .venv yok");
  if (!fs.existsSync(WHISPER_PY)) throw new Error("yerel tts: Whisper ortamı yok (" + WHISPER_PY + ")");
  const metinHash = hash(girdi.metin);
  const durumYolu = path.join(klasor, "yerel-tts.durum.json");
  const d = jsonOku(durumYolu);
  const kimlik = uretimKimligi(girdi, dizin);
  if (calisan.has(klasor) || (d && ['ses', 'hizalama'].includes(d.asama) && d.pid !== process.pid && canli(d.pid))) return d || { asama: 'ses' };
  if (d && (d.uretimKimligi ? d.uretimKimligi === kimlik : d.metinHash === metinHash)) {
    if (d.asama === "bitti" && finalGecerli(klasor,d)) {cleanupCheckpoint(klasor,kimlik);return d;}
    if(d.yayinBekliyor && d.finalImza && d.uretimKimligi===kimlik && finalGecerli(klasor,d)){
      const done={...d,asama:"bitti",yayinBekliyor:false,bitti:Date.now(),zaman:Date.now()};
      atomikYaz(durumYolu,done);
      cleanupCheckpoint(klasor,kimlik);
      baseline.yaz("tts_publication_recovered",{});
      return done;
    }
    if (d.asama === "hata" && !girdi.yeniden) return d;
  }
  const checkpoint = checkpointOku(klasor, kimlik) || (d?.asama==="bitti" ? finalSestenCheckpoint(klasor,d,kimlik):null);
  const sharedTts=fs.existsSync(path.join(dizin,"local_service.py"));
  const sharedWhisper=fs.existsSync(path.join(VARSAYILAN_DIZIN,"local_service.py"));
  const admission=checkpoint?null:resources.admit("tts",{shared:sharedTts});
  if(admission&&!admission.ok){
    const s={asama:"sirada",metinHash,uretimKimligi:kimlik,bekledigi:admission.reason,zaman:Date.now(),retryAfterMs:5000};
    atomikYaz(durumYolu,s);baseline.yaz("resource_wait",{asama:"ses",sonuc:admission.reason});return s;
  }
  const releaseAdmission=()=>{if(admission?.ok)try{admission.release();}catch(e){baseline.yaz("resource_release_failed",{});}};
  let lock;
  try{lock=!checkpoint&&!sharedTts?gpuLock.acquire(dizin,klasor):null;}catch(e){releaseAdmission();throw e;}
  let gpuReleased=false,gpuUncertain=false;
  const gpuBirak=()=>{if(!gpuReleased&&!gpuUncertain&&lock?.owner){gpuReleased=true;lockRelease(lock);}};
  if(lock?.busy) {
    releaseAdmission();
    const kilit=lock.busy;
    const alive=canli(kilit.pid)&&!kilit.blocked;
    const s = { asama: alive?"sirada":"hata", metinHash, uretimKimligi: kimlik, bekledigi: path.basename(String(kilit.sahip||"unknown")), zaman: Date.now(),
      ...(!alive?{hata:"YEREL_TTS_LOCK_UNCERTAIN: verify no direct TTS process is running before removing .ytp-kilit"}:{}) };
    atomikYaz(durumYolu, s);
    baseline.yaz("tts_gpu_wait", { sonuc:s.asama });
    return s;
  }
  const durum = { asama: checkpoint ? "hizalama" : "ses", metinHash, uretimKimligi: kimlik, dil: girdi.dil, ses: girdi.ses, pid: process.pid, basladi: Date.now(), ilerleme: null };
  try { atomikYaz(durumYolu, durum); } catch (e) { gpuBirak(); releaseAdmission(); throw e; }
  const guncelle = (ek) => {
    const next={...durum,...ek,zaman:Date.now()};
    atomikYaz(durumYolu,next);Object.assign(durum,next);
  };
  const olcumId = crypto.randomBytes(8).toString("hex");
  const baslangic = Date.now();
  let asama = durum.asama, asamaBaslangic = baslangic;
  baseline.yaz("tts_start", { id: olcumId, karakter: String(girdi.metin).length });
  const is = (async () => {
    const checkpointYolu = path.join(klasor, 'yerel-tts.checkpoint.json');
    const mp3 = path.join(klasor, checkpoint ? checkpoint.dosya : 'yerel-tts.' + olcumId + '.mp3');
    if (!checkpoint) {
    const ttsYolu = path.join(klasor, 'yerel-tts.' + olcumId + '.metin.txt');
    fs.writeFileSync(ttsYolu, girdi.ttsMetin || girdi.metin, "utf8");
    const a = girdi.ayar || {};
    const args = [path.join(dizin, "speak.py"), "-f", ttsYolu, "-o", mp3, "--lang", girdi.dil || "en"];
    if (girdi.ses) args.push("--voice", girdi.ses);
    for (const [k, bayrak] of [["temperature", "--temperature"], ["exaggeration", "--exaggeration"], ["cfg", "--cfg"]]) {
      if (Number.isFinite(Number(a[k]))) args.push(bayrak, String(a[k]));
    }
    let sonYaz = 0;
    try {await calistir(py, args, dizin, (l) => {
      const m = l.match(/^\s*\[(\d+)\/(\d+)\]/);
      if (m && Date.now() - sonYaz > 5000) { sonYaz = Date.now(); guncelle({ ilerleme: `${m[1]}/${m[2]}` }); baseline.yaz("tts_progress", { id: olcumId, ilerleme: Number(m[1]), toplam: Number(m[2]) }); }
    },sharedTts?SHARED_CLIENT_MS:DIRECT_TTS_MS);}
    catch(e){
      // A Windows venv launcher may leave descendants after termination.
      // Do not hand the GPU to another direct job until an operator verifies it.
      if(lock?.owner&&e.terminationRequested){
        gpuUncertain=true;
        try{gpuLock.quarantine(lock,"direct child termination; descendants unverified");}catch(_){}
        throw Error("YEREL_TTS_LOCK_UNCERTAIN: "+e.message);
      }
      throw e;
    }
    releaseAdmission();
    const imza = sesImzasi(mp3);
    // Check the audio container and stream before committing a reusable checkpoint.
    const probe = JSON.parse(await calistir('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name:format=duration', '-of', 'json', mp3], __dirname));
    if (!probe.streams?.some(s => s.codec_name === 'mp3') || !Number.isFinite(Number(probe.format?.duration)) || Number(probe.format.duration) <= 0) throw new Error('YEREL_TTS: invalid MP3');
    const ttsDuvarSn = Math.round((Date.now() - durum.basladi) / 100) / 10;
    atomikYaz(checkpointYolu, { v: 1, kimlik, dosya: path.basename(mp3), ...imza, ttsDuvarSn });
    baseline.yaz('tts_stage_end', { id: olcumId, asama, sonuc: 'ok', sureMs: Date.now() - asamaBaslangic });
    guncelle({ asama: 'hizalama', ilerleme: null, ttsDuvarSn });
    } else {
      guncelle({ ttsDuvarSn: checkpoint.ttsDuvarSn });
      baseline.yaz('tts_checkpoint_resume', { id: olcumId, asama: 'hizalama' });
    }
    gpuBirak();
    const hizalamaBasladi = Date.now();
    asama = 'hizalama'; asamaBaslangic = hizalamaBasladi;
    baseline.yaz('tts_stage_start', { id: olcumId, asama });
    const orijinal = String(girdi.metin).trim();
    const metinYolu = path.join(klasor, 'yerel-hizalama.' + olcumId + '.txt');
    fs.writeFileSync(metinYolu, orijinal, "utf8");
    const srt = path.join(klasor, 'yerel-hizalama.' + olcumId + '.srt');
    let cpuAdmission;
    const queueStarted=Date.now();
    // Completed audio is already checkpointed. Never wait for free RAM here:
    // a warm idle model may itself hold memory. The service serializes CPU work.
    for(;;){
      cpuAdmission=resources.admit("whisper",{shared:sharedWhisper,checkMemory:false});
      if(cpuAdmission.ok)break;
      if(durum.bekledigi!==cpuAdmission.reason)guncelle({bekledigi:cpuAdmission.reason});
      if(Date.now()-queueStarted>SHARED_CLIENT_MS)throw Error("YEREL_TTS: Whisper admission timeout");
      await new Promise(r=>setTimeout(r,2000));
    }
    baseline.yaz("resource_queue",{id:olcumId,asama:"hizalama",sureMs:Date.now()-queueStarted});
    if(durum.bekledigi)guncelle({bekledigi:null});
    let cikti;
    try{cikti=await calistir(WHISPER_PY, ["-I", path.join(__dirname, "ses_hizala.py"), mp3, metinYolu, srt, girdi.dil || "en", "small"], __dirname,undefined,sharedWhisper?SHARED_CLIENT_MS:DIRECT_WHISPER_MS);}
    finally{try{cpuAdmission.release();}catch(e){baseline.yaz("resource_release_failed",{});}}
    const ozet = JSON.parse(String(cikti).trim().split(/\r?\n/).filter((x) => x.trim().startsWith("{")).pop());
    if(typeof ozet.whisper_cache==="boolean")baseline.yaz("whisper_performance",{
      id:olcumId,sonuc:ozet.whisper_cache?"cache":"inference",decodeMs:ozet.decode_ms,
      inferenceMs:ozet.inference_ms,alignMs:ozet.align_ms
    });
    if (!ozet.ok) throw new Error("yerel tts: hizalama — " + (ozet.hata || "başarısız"));
    if (!Number.isFinite(ozet.sure) || ozet.sure <= 0 || !Number.isFinite(ozet.eslesme) || ozet.eslesme < 0 || ozet.eslesme > 1 || !Number.isInteger(ozet.kelime) || ozet.kelime <= 0 || !/\d{2}:\d{2}:\d{2},\d{3}\s+-->/.test(fs.readFileSync(srt, 'utf8'))) throw new Error('YEREL_TTS: invalid alignment artifacts');
    // Keep the verified private audio intact until final publication is committed.
    // An incomplete job is fenced off by hariciSesHazirDegilMi.
    const finalImza={audio:sesImzasi(mp3).sha256,srt:sha256(fs.readFileSync(srt)),ozet:sha256(JSON.stringify(ozet,null,2))};
    // Durable intent: a crash after all final renames but before completed state
    // can be recovered without rerunning either model.
    guncelle({yayinBekliyor:true,finalImza,sure:ozet.sure,eslesme:ozet.eslesme});
    const hedef = path.join(klasor, 'harici-ses.mp3');
    const yayin = path.join(klasor, 'yerel-yayin.' + olcumId + '.mp3');
    fs.copyFileSync(mp3, yayin);
    if(sesImzasi(yayin).sha256!==finalImza.audio)throw Error("YEREL_TTS: publication copy mismatch");
    for (const ad of fs.readdirSync(klasor)) {
      if (/^harici-ses\.(mp3|mpeg|wav|m4a)$/i.test(ad)) fs.renameSync(path.join(klasor, ad), path.join(klasor, ad + '.eski-' + olcumId));
    }
    fs.renameSync(yayin, hedef);
    // Preserve the audio's original generation mtime for the external cache freshness test.
    const st = fs.statSync(mp3);
    fs.utimesSync(hedef, st.atime, new Date(Math.min(st.mtimeMs, fs.statSync(srt).mtimeMs - 1000)));
    fs.renameSync(metinYolu, path.join(klasor, 'harici-ses.metin.txt'));
    fs.renameSync(srt, path.join(klasor, 'harici-ses.srt'));
    atomikYaz(path.join(klasor, 'harici-ses.ozet.json'), ozet);
    atomikYaz(path.join(klasor, 'harici-ses.kaynak.json'), { kaynak: 'yerel-tts', metinHash, uretimKimligi: kimlik, ses: girdi.ses, dil: girdi.dil, zaman: Date.now() });
    const bitti = Date.now();
    if(!finalGecerli(klasor,durum))throw Error("YEREL_TTS: publication validation failed");
    guncelle({ asama: "bitti", yayinBekliyor:false, finalImza, bitti, sure: ozet.sure, eslesme: ozet.eslesme, hizalamaSn: Math.round((bitti - hizalamaBasladi) / 100) / 10, toplamSn: Math.round((bitti - durum.basladi) / 100) / 10 });
    // Cleanup only after the durable completed state has been published.
    // Only the inputs associated with this successful, verified attempt.
    const inputForAudio=mp3.replace(/\.mp3$/,".metin.txt");
    for (const y of [checkpointYolu,mp3,inputForAudio,path.join(klasor,'yerel-tts.'+olcumId+'.metin.txt')]) {try{fs.unlinkSync(y);}catch(e){} }
    baseline.yaz("tts_stage_end", { id: olcumId, asama, sonuc: "ok", sureMs: Date.now() - asamaBaslangic });
    baseline.yaz("tts_end", { id: olcumId, sonuc: "ok", sureMs: Date.now() - baslangic, sesSn: ozet.sure, eslesme: ozet.eslesme });
  })().catch((e) => {
    baseline.yaz("tts_stage_end", { id: olcumId, asama, sonuc: "hata", sureMs: Date.now() - asamaBaslangic });
    baseline.yaz("tts_end", { id: olcumId, sonuc: "hata", sureMs: Date.now() - baslangic });
    try{guncelle({ asama: "hata", hata: String((e && e.message) || e).slice(0, 800) });}
    catch(writeError){baseline.yaz("tts_state_write_failed",{});}
  })
    .finally(() => { releaseAdmission(); gpuBirak(); lockRelease(jobLock); calisan.delete(klasor); });
  calisan.set(klasor, is);
  return durum;
}

// Dış ses yolu için: dosya yerel TTS'ten geldiyse ve metin değiştiyse eski sesi kullanma.
function uretimSuruyorMu(klasor) {
  try{return calisan.has(fs.realpathSync(klasor));}catch(e){return false;}
}

function hariciSesHazirDegilMi(klasor) {
  if (uretimSuruyorMu(klasor)||fs.existsSync(path.join(klasor,".ytp-job-lock")))return true;
  const d = durumOku(klasor);
  if(!d)return fs.existsSync(path.join(klasor,"yerel-tts.checkpoint.json"))||
    jsonOku(path.join(klasor,"harici-ses.kaynak.json"))?.kaynak==="yerel-tts";
  if(d.uretimKimligi && d.asama!=="bitti")return true;
  return d.asama==="bitti" && !!d.uretimKimligi && !finalGecerli(klasor,d);
}

function yerelTtsEskiMi(klasor, metin, beklenen=null) {
  const k = jsonOku(path.join(klasor, "harici-ses.kaynak.json"));
  if(k?.kaynak!=="yerel-tts")return false;
  if(k.metinHash!==hash(metin))return true;
  // Only compare a full identity when both sides have one. Preserve legacy
  // recordings and manual external audio without guessing their voice settings.
  if(!beklenen||!k.uretimKimligi)return false;
  return k.uretimKimligi!==uretimKimligi({...beklenen,metin},beklenen.dizin||VARSAYILAN_DIZIN);
}

module.exports = { resourceSnapshot:()=>({...resources.snapshot(),localJobs:calisan.size}), hariciSesHazirDegilMi, uretimSuruyorMu, basla, durumOku, yerelTtsEskiMi, VARSAYILAN_DIZIN };
