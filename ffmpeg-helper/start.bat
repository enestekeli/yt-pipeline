@echo off
cd /d "%~dp0"

rem === Guvenlik ayarlari (opsiyonel ama onerilir) ===
rem EXTENSION_ID: uzantinin chrome://extensions sayfasindaki 32 harflik kimligi.
rem   Verilmezse helper ILK istek yapan Chrome uzantisina kilitlenir; makinedeki baska
rem   bir uzanti once davranirsa helper'i sahiplenebilir.
rem set EXTENSION_ID=abcdefghijklmnopabcdefghijklmnop

rem STRICT_ORIGIN=1: oturum anahtari YALNIZCA chrome-extension origin'ine verilir.
rem   Kapaliyken Origin gondermeyen her yerel surec (curl dahil) anahtar alabilir.
rem   Once normal calistir; uzanti render alabildigini dogruladiktan SONRA acmayi dene.
rem   Uzanti "helper'a baglanilamadi" derse geri kapat.
rem set STRICT_ORIGIN=1

rem MAX_RENDER: ayni anda calisacak azami ffmpeg montaji (varsayilan 1).
rem set MAX_RENDER=1

echo YT Pipeline FFmpeg yardimcisi baslatiliyor...
if not exist "%~dp0node_modules\exceljs" (
    echo Node paketleri bulunamadi, kuruluyor...
    call npm install --omit=dev
    if %errorlevel% neq 0 (
        echo Node paketleri kurulamadi. Internet baglantisini ve npm kurulumunu kontrol et.
        pause
        exit /b 1
    )
)
node server.js
pause
