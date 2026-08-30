#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""Yerel test seslendirmesi — edge-tts ile ses + KELİME DÜZEYİ SRT.

Neden kelime düzeyi: üretimde GenAIPro mikro-SRT (kelime başına bir cue) döndürüyor ve
pipeline onu kelime zamanlarına + doğal gruplu SRT'ye çeviriyor (parsers.kelimeZamanlariSrtden,
mikroSrtToNormalSrt). Aynı şekli üretmezsek test gerçek akışı denemez ve active_word altyazı
modu hiç test edilemez.

Kullanım:  python tts_yerel.py <metin.txt> <cikti.mp3> <cikti.srt> <ses-adi>
Çıktı (stdout, JSON): {"ok":true,"sure":123.4,"kelime":842}
"""
import asyncio, json, sys

def srt_zaman(sn):
    ms = max(0, int(round(sn * 1000)))
    return "%02d:%02d:%02d,%03d" % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)

async def main():
    if len(sys.argv) < 5:
        print(json.dumps({"ok": False, "hata": "kullanım: tts_yerel.py metin.txt ses.mp3 altyazi.srt ses-adi"}))
        return 2
    metin_yolu, ses_yolu, srt_yolu, ses_adi = sys.argv[1:5]
    try:
        import edge_tts
    except ImportError:
        print(json.dumps({"ok": False, "hata": "edge-tts kurulu değil — pip install edge-tts"}))
        return 3

    with open(metin_yolu, encoding="utf-8") as f:
        metin = f.read().strip()
    if not metin:
        print(json.dumps({"ok": False, "hata": "metin boş"}))
        return 4

    # boundary="WordBoundary" ŞART: varsayılan SentenceBoundary'dir ve kelime zamanı vermez.
    c = edge_tts.Communicate(metin, ses_adi, boundary="WordBoundary")
    kelimeler = []
    with open(ses_yolu, "wb") as ses:
        async for ch in c.stream():
            if ch["type"] == "audio":
                ses.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                bas = ch["offset"] / 1e7
                kelimeler.append((bas, bas + ch["duration"] / 1e7, ch["text"]))

    if not kelimeler:
        print(json.dumps({"ok": False, "hata": "kelime sınırı alınamadı — SRT üretilemez"}))
        return 5

    # NOKTALAMAYI GERİ EKLE. WordBoundary çıplak kelime döndürüyor; noktalama olmayınca
    # mikroSrtToNormalSrt cümle sonlarını göremiyor ve gruplama yalnızca karakter/süre
    # sınırına düşüyor. Orijinal metinde kelimeleri sırayla tüketip peşlerindeki noktalamayı
    # geri yapıştırıyoruz. Eşleşme kaybolursa (kısaltma, sayı biçimi) kelime olduğu gibi kalır.
    imlec = 0
    for i, (bas, son, kelime) in enumerate(kelimeler):
        yer = metin.find(kelime, imlec)
        if yer < 0:
            continue
        j = yer + len(kelime)
        k = j
        while k < len(metin) and metin[k] in ".,!?;:…\"')":
            k += 1
        if k > j:
            kelimeler[i] = (bas, son, kelime + metin[j:k])
        imlec = k

    # Bitişik kelimelerin çakışmasını engelle: sonraki kelime öncekinden erken başlayamaz.
    with open(srt_yolu, "w", encoding="utf-8") as f:
        for i, (bas, son, kelime) in enumerate(kelimeler):
            if i + 1 < len(kelimeler):
                son = min(son, kelimeler[i + 1][0])
            if son <= bas:
                son = bas + 0.05
            f.write("%d\n%s --> %s\n%s\n\n" % (i + 1, srt_zaman(bas), srt_zaman(son), kelime))

    print(json.dumps({"ok": True, "sure": round(kelimeler[-1][1], 3), "kelime": len(kelimeler)}))
    return 0

sys.exit(asyncio.run(main()))
