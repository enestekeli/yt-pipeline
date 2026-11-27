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
import os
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

    # Sesi ffmpeg ile 16 kHz mono float32'ye kendimiz çeviriyoruz: faster-whisper'ın av tabanlı
    # çözücüsü yeni av sürümleriyle uyumsuz (open() metadata_errors hatası).
    import subprocess, numpy as np
    ham = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", ses_yolu, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
                         capture_output=True, check=True).stdout
    dalga = np.frombuffer(ham, dtype=np.float32)
    model = WhisperModel(model_adi, device="cpu", compute_type="int8")
    # initial_prompt VERİLMEZ (2026-11-13 ölçüm): senaryonun ilk 60 kelimesi ipucu olarak verilince
    # Whisper kısa seste kelimelerin yarısını yuttu (142 yerine 85 kelime, eşleşme %56 → ipucusuz %98).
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
                      "eslesme": round(eslesen / N, 3)}))
    return 0


sys.exit(main())
