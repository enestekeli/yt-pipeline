#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Dışarıdan alınan seslendirmeyi senaryoya KELİME DÜZEYİNDE hizalar.

GenAIPro mikro-SRT'si (kelime başına bir cue) ile aynı şekli üretir; pipeline'ın ayrıştırıcıları
(kelimeZamanlariSrtden / mikroSrtToNormalSrt) ve sahne çapaları değişmeden çalışır.
Cue metni SENARYONUN kelimesidir (Whisper'ın duyduğu değil): çapa araması senaryo metniyle yapılıyor.

Yöntem: faster-whisper kelime zamanları → senaryo ve Whisper kelimeleri normalize edilip difflib ile
eşlenir → eşleşen senaryo kelimesi Whisper zamanını alır, eşleşmeyenler komşu eşleşmeler arasına
karakter uzunluğuyla orantılı dağıtılır.

Kullanım:  ses_hizala.py <ses> <metin.txt> <cikti.srt> <dil:es|en|tr> [model]
Çıktı (stdout, son satır JSON): {"ok":true,"sure":..,"kelime":..,"eslesme":0.93}
Çalıştırma ortamı: C:\\Users\\<kullanıcı>\\.ytp-whisper (Python 3.12; 3.15'te ctranslate2 yok).
"""
import difflib, json, re, sys, unicodedata
import os, hashlib, tempfile, math, time
from importlib import metadata
from pathlib import Path
_service_root = Path.home() / "Desktop" / "tts"
if (_service_root / "local_service.py").is_file():
    sys.path.insert(0, str(_service_root))
    if __name__ == "__main__" and os.environ.get("YTP_SERVICE_WORKER") != "whisper":
        from local_service import dispatch_script
        raise SystemExit(dispatch_script("whisper", __file__, sys.argv[1:]))


def srt_zaman(sn):
    ms = max(0, int(round(sn * 1000)))
    return "%02d:%02d:%02d,%03d" % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)


def norm(k):
    k = unicodedata.normalize("NFKD", k.lower())
    k = "".join(c for c in k if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", k)


# One reusable transcription per job, separate from script-to-word alignment.
# Cache only local inference output for identical audio/configuration. Never
# interpolate or change the Whisper model/decoding parameters to gain speed.
def audio_key(ses_yolu, model_adi, dil):
    try:
        h = hashlib.sha256()
        with open(ses_yolu, "rb") as f:
            before = os.fstat(f.fileno())
            for block in iter(lambda: f.read(1024 * 1024), b""):
                h.update(block)
            after = os.fstat(f.fileno())
        if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
            return None
        return {"v": 1, "audio": h.hexdigest(), "model": model_adi,
                "language": dil, "device": "cpu", "compute": "int8",
                "word_timestamps": True, "vad_filter": False,
                "faster_whisper": metadata.version("faster-whisper"),
                "ctranslate2": metadata.version("ctranslate2"),
                "shared": os.environ.get("YTP_SERVICE_WORKER") == "whisper"}
    except (OSError, metadata.PackageNotFoundError):
        return None


def cache_read(file, key):
    if key is None:
        return None
    try:
        if file.stat().st_size > 16 * 1024 * 1024:
            return None
        with file.open(encoding="utf-8") as f:
            record = json.load(f)
        if record.get("key") != key:
            return None
        payload = record["payload"]
        digest = hashlib.sha256(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()
        if digest != record.get("sha256"):
            return None
        duration, words = payload["duration"], payload["words"]
        if not isinstance(duration, (int, float)) or not math.isfinite(duration) or duration <= 0:
            return None
        if not isinstance(words, list) or not words:
            return None
        for w in words:
            if not isinstance(w, list) or len(w) != 3 or not isinstance(w[0], str) or not w[0]:
                return None
            if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in w[1:]):
                return None
        return float(duration), words
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return None


def cache_write(file, key, duration, words):
    if key is None:
        return
    temp = None
    try:
        payload = {"duration": duration, "words": words}
        canonical = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        if len(canonical.encode("utf-8")) > 15 * 1024 * 1024:
            return
        record = {"key": key, "payload": payload,
                  "sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest()}
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=file.parent,
                                         prefix=".whisper-cache-", suffix=".tmp", delete=False) as f:
            temp = f.name
            json.dump(record, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, file)
    except (OSError, ValueError, TypeError):
        pass  # optimization only; successful inference must not fail on cache I/O
    finally:
        if temp:
            try:
                os.unlink(temp)
            except OSError:
                pass


def main():
    if len(sys.argv) < 5:
        print(json.dumps({"ok": False, "hata": "kullanım: ses_hizala.py ses metin.txt cikti.srt dil [model]"}))
        return 2
    ses_yolu, metin_yolu, srt_yolu, dil = sys.argv[1:5]
    model_adi = sys.argv[5] if len(sys.argv) > 5 else "small"
    try:
        if os.environ.get("YTP_SERVICE_WORKER") == "whisper":
            from local_service import whisper_model as WhisperModel
        else:
            from faster_whisper import WhisperModel
    except ImportError as e:
        print(json.dumps({"ok": False, "hata": "faster-whisper yok (" + str(e) + ") — .ytp-whisper ortamıyla çalıştır"}))
        return 3
    with open(metin_yolu, encoding="utf-8") as f:
        metin = f.read()
    senaryo = metin.split()
    if not senaryo:
        print(json.dumps({"ok": False, "hata": "metin boş"}))
        return 4

    cache_file = Path(srt_yolu).resolve().parent / ".whisper-words-cache.json"
    # Cache is scoped to one job; YTP_WHISPER_CACHE=0 disables it in the
    # worker environment (restart the shared worker after changing env).
    key = audio_key(ses_yolu, model_adi, dil) if os.environ.get("YTP_WHISPER_CACHE", "1") != "0" else None
    cached = cache_read(cache_file, key)
    decode_ms = inference_ms = 0
    start = time.perf_counter()
    if cached is not None:
        sure, duyulan = cached
    else:
        # Same exact PCM decoding and model options as before.
        import subprocess, numpy as np
        ham = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", ses_yolu, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                             capture_output=True, check=True).stdout
        dalga = np.frombuffer(ham, dtype=np.float32)
        decode_ms = round((time.perf_counter() - start) * 1000)
        infer_start = time.perf_counter()
        model = WhisperModel(model_adi, device="cpu", compute_type="int8")
        parcalar, bilgi = model.transcribe(dalga, language=dil, word_timestamps=True, vad_filter=False)
        duyulan = []
        for p in parcalar:
            if os.environ.get("YTP_SERVICE_WORKER") == "whisper":
                print("HIZALAMA %.1f" % p.end, flush=True)
            for w in (p.words or []):
                n = norm(w.word)
                if n:
                    duyulan.append((n, float(w.start), float(w.end)))
        if not duyulan:
            print(json.dumps({"ok": False, "hata": "Whisper hiç kelime çıkarmadı"}))
            return 5
        sure = float(bilgi.duration)
        inference_ms = round((time.perf_counter() - infer_start) * 1000)
        del dalga, ham, parcalar, bilgi
        # A changed source cannot poison the original audio's cache key.
        if key is not None and audio_key(ses_yolu, model_adi, dil) == key:
            cache_write(cache_file, key, sure, duyulan)

    align_start = time.perf_counter()
    s_norm = [norm(k) for k in senaryo]
    zaman = [None] * len(senaryo)
    sm = difflib.SequenceMatcher(None, s_norm, [d[0] for d in duyulan], autojunk=False)
    eslesen = 0
    for a, b, n in sm.get_matching_blocks():
        for i in range(n):
            zaman[a + i] = (duyulan[b + i][1], duyulan[b + i][2])
            eslesen += 1

    # Eşleşmeyenleri komşu eşleşmeler arasına karakter uzunluğuyla dağıt.
    i = 0
    N = len(senaryo)
    while i < N:
        if zaman[i] is not None:
            i += 1
            continue
        j = i
        while j < N and zaman[j] is None:
            j += 1
        bas = zaman[i - 1][1] if i > 0 else 0.0
        son = zaman[j][0] if j < N else sure
        if son < bas:
            son = bas
        uz = [max(1, len(s_norm[k])) for k in range(i, j)]
        top = float(sum(uz))
        t = bas
        for k, u in zip(range(i, j), uz):
            d = (son - bas) * u / top
            zaman[k] = (t, t + d)
            t += d
        i = j

    with open(srt_yolu, "w", encoding="utf-8") as f:
        for i, (k, (b, s)) in enumerate(zip(senaryo, zaman)):
            if i + 1 < N:
                s = min(s, zaman[i + 1][0])
            if s <= b:
                s = b + 0.05
            f.write("%d\n%s --> %s\n%s\n\n" % (i + 1, srt_zaman(b), srt_zaman(s), k))

    print(json.dumps({"ok": True, "sure": round(sure, 3), "kelime": N, "duyulan": len(duyulan),
                      "eslesme": round(eslesen / N, 3),
                      "whisper_cache": cached is not None, "decode_ms": decode_ms,
                      "inference_ms": inference_ms,
                      "align_ms": round((time.perf_counter() - align_start) * 1000)}))
    return 0


sys.exit(main())
