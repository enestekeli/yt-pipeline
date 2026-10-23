@echo off
cd /d "%~dp0"

rem === Guvenlik ayarlari (opsiyonel ama onerilir) ===
rem EXTENSION_ID: gerekmez. Kimlik uzanti-kimligi.js ile hesaplanir: manifest'te "key" yoksa
rem   uzanti klasorunun yolundan, varsa sabit anahtardan (mfndlhjnaofmgfodfdfleogpjklhhjce);
rem   gecis surecinde ikisi de kabul edilir. Yalniz farkli bir uzantiya baglamak icin ver.
rem set EXTENSION_ID=abcdefghijklmnopabcdefghijklmnop

rem STRICT_ORIGIN=1: oturum anahtari YALNIZCA chrome-extension origin'ine verilir.
rem   Kapaliyken Origin gondermeyen her yerel surec (curl dahil) anahtar alabilir.
rem   Once normal calistir; uzanti yardimciya baglanabildigini dogruladiktan SONRA acmayi dene.
rem   Uzanti "helper'a baglanilamadi" derse geri kapat.
rem set STRICT_ORIGIN=1

echo YT Pipeline yardimcisi baslatiliyor...
node server.js
pause
