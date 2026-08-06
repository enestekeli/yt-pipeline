@echo off
chcp 65001 >nul 2>&1

rem ═══════════════════════════════════════════
rem  Yonetici olarak calistigindan emin ol
rem  (Node MSI ve PATH yazimi icin sart)
rem ═══════════════════════════════════════════
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo  Yonetici izni isteniyor...
    powershell -NoProfile -Command "Start-Process cmd -ArgumentList '/c \"\"%~f0\"\"' -Verb RunAs"
    exit /b
)

setlocal enabledelayedexpansion
cd /d "%~dp0"

echo.
echo  ========================================================
echo    YT Pipeline FFmpeg Helper — Otomatik Kurulum
echo  ========================================================
echo.

set GECICI=%TEMP%\yt-pipeline-kurulum
if not exist "%GECICI%" mkdir "%GECICI%"

rem ═══════════════════════════════════════════
rem  1. NODE.JS
rem ═══════════════════════════════════════════

rem Tam yolu da dene (MSI varsayilan yere kurar)
set "PATH=%ProgramFiles%\nodejs;%PATH%"

where node >nul 2>&1
if %errorlevel% equ 0 (
    for /f "tokens=*" %%v in ('node -v') do echo  [OK] Node.js zaten kurulu: %%v
    goto :nodeOK
)

echo  [..] Node.js bulunamadi, indiriliyor...

set NODE_MSI=%GECICI%\node-setup.msi
set NODE_VER=v22.16.0
set NODE_URL=https://nodejs.org/dist/%NODE_VER%/node-%NODE_VER%-x64.msi

echo  [..] Node.js %NODE_VER% indiriliyor...
powershell -NoProfile -Command ^
  "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest '%NODE_URL%' -OutFile '%NODE_MSI%' -UseBasicParsing"

if not exist "%NODE_MSI%" (
    echo  [X] Node.js indirilemedi. Internet baglantisini kontrol et.
    pause
    exit /b 1
)

echo  [..] Node.js kuruluyor...
start /wait msiexec /i "%NODE_MSI%" /passive /norestart ADDLOCAL=ALL
if %errorlevel% neq 0 (
    echo  [!] Kurulum kodu: %errorlevel% — devam ediliyor...
)

rem PATH'i registryden tazele (yeni kurulan node gorunsun)
for /f "tokens=2*" %%A in ('reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path 2^>nul') do set "SYS_PATH=%%B"
for /f "tokens=2*" %%A in ('reg query "HKCU\Environment" /v Path 2^>nul') do set "USR_PATH=%%B"
set "PATH=%SYS_PATH%;%USR_PATH%"

where node >nul 2>&1
if %errorlevel% neq 0 (
    rem Son care: varsayilan kurulum yolunu dene
    if exist "%ProgramFiles%\nodejs\node.exe" (
        set "PATH=%ProgramFiles%\nodejs;%PATH%"
    ) else (
        echo  [X] Node.js kurulumu tamamlanamadi.
        echo      kur.bat'i tekrar calistir veya bilgisayari yeniden baslat.
        pause
        exit /b 1
    )
)
for /f "tokens=*" %%v in ('node -v') do echo  [OK] Node.js kuruldu: %%v

:nodeOK

rem ═══════════════════════════════════════════
rem  2. FFMPEG + FFPROBE
rem ═══════════════════════════════════════════

set "FFMPEG_HEDEF=%ProgramFiles%\ffmpeg"
set "PATH=%FFMPEG_HEDEF%;%PATH%"

where ffmpeg >nul 2>&1
if %errorlevel% equ 0 (
    where ffprobe >nul 2>&1
    if %errorlevel% equ 0 (
        for /f "tokens=3" %%v in ('ffmpeg -version 2^>nul ^| findstr /b "ffmpeg version"') do echo  [OK] FFmpeg zaten kurulu: %%v
        goto :ffmpegOK
    )
)

echo  [..] FFmpeg bulunamadi, indiriliyor...

set FFMPEG_ZIP=C:\ffz.zip
set FFMPEG_ACILAN=C:\ffx

echo  [..] FFmpeg indiriliyor (buyuk dosya, biraz surebilir)...
powershell -NoProfile -Command ^
  "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' -OutFile '%FFMPEG_ZIP%' -UseBasicParsing"

if not exist "%FFMPEG_ZIP%" (
    echo  [X] FFmpeg indirilemedi. Internet baglantisini kontrol et.
    pause
    exit /b 1
)

echo  [..] FFmpeg arsiv aciliyor...
if exist "%FFMPEG_ACILAN%" rmdir /s /q "%FFMPEG_ACILAN%"
powershell -NoProfile -Command "Expand-Archive -LiteralPath '%FFMPEG_ZIP%' -DestinationPath '%FFMPEG_ACILAN%' -Force"

rem Arsiv icindeki alt klasoru bul (ffmpeg-X.X-essentials_build gibi)
set FFMPEG_BIN=
for /d %%d in ("%FFMPEG_ACILAN%\ffmpeg-*") do (
    if exist "%%d\bin\ffmpeg.exe" set "FFMPEG_BIN=%%d\bin"
)

if not defined FFMPEG_BIN (
    echo  [X] Arsivde ffmpeg.exe bulunamadi.
    pause
    exit /b 1
)

echo  [..] FFmpeg kuruluyor: %FFMPEG_HEDEF%
if not exist "%FFMPEG_HEDEF%" mkdir "%FFMPEG_HEDEF%"
copy /y "!FFMPEG_BIN!\ffmpeg.exe" "%FFMPEG_HEDEF%\" >nul
copy /y "!FFMPEG_BIN!\ffprobe.exe" "%FFMPEG_HEDEF%\" >nul
copy /y "!FFMPEG_BIN!\ffplay.exe" "%FFMPEG_HEDEF%\" >nul 2>&1

rem Gecici zip ve klasoru temizle
del /f "%FFMPEG_ZIP%" >nul 2>&1
rmdir /s /q "%FFMPEG_ACILAN%" >nul 2>&1

rem PATH'e kalici ekle (sistem degiskeni)
echo  [..] FFmpeg PATH'e ekleniyor...
for /f "tokens=2*" %%A in ('reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path 2^>nul') do set "MEVCUT_PATH=%%B"
echo !MEVCUT_PATH! | findstr /i /c:"ffmpeg" >nul
if %errorlevel% neq 0 (
    reg add "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path /t REG_EXPAND_SZ /d "!MEVCUT_PATH!;%FFMPEG_HEDEF%" /f >nul
    echo  [OK] PATH'e eklendi
) else (
    echo  [OK] PATH zaten iceriyor
)

set "PATH=%FFMPEG_HEDEF%;%PATH%"

where ffmpeg >nul 2>&1
if %errorlevel% neq 0 (
    if exist "%FFMPEG_HEDEF%\ffmpeg.exe" (
        echo  [OK] FFmpeg kuruldu: %FFMPEG_HEDEF%
    ) else (
        echo  [X] FFmpeg kurulumu tamamlanamadi.
        pause
        exit /b 1
    )
) else (
    for /f "tokens=3" %%v in ('ffmpeg -version 2^>nul ^| findstr /b "ffmpeg version"') do echo  [OK] FFmpeg kuruldu: %%v
)

:ffmpegOK

rem ═══════════════════════════════════════════
rem  3. DOSYA KONTROLU
rem ═══════════════════════════════════════════

if not exist "server.js" (
    echo  [X] server.js bulunamadi! kur.bat'i ffmpeg-helper klasorunde calistir.
    pause
    exit /b 1
)
echo  [OK] server.js mevcut

rem ═══════════════════════════════════════════
rem  4. CIKTI KLASORU
rem ═══════════════════════════════════════════

set CIKTI=%USERPROFILE%\Downloads\yt-pipeline
if not exist "%CIKTI%" mkdir "%CIKTI%"
echo  [OK] Videolar buraya kaydedilecek: %CIKTI%

rem ═══════════════════════════════════════════
rem  5. GECICI DOSYALARI TEMIZLE
rem ═══════════════════════════════════════════

if exist "%GECICI%" rmdir /s /q "%GECICI%" >nul 2>&1

rem ═══════════════════════════════════════════
rem  6. MASAUSTUNE KISAYOL
rem ═══════════════════════════════════════════

set "BASLAT_YOL=%~dp0start.bat"
set "KISAYOL=%USERPROFILE%\Desktop\YT Helper Baslat.lnk"

powershell -NoProfile -Command ^
  "$ws=New-Object -ComObject WScript.Shell; $s=$ws.CreateShortcut('%KISAYOL%'); $s.TargetPath='%BASLAT_YOL%'; $s.WorkingDirectory='%~dp0'; $s.Description='YT Pipeline FFmpeg Helper'; $s.Save()"
if exist "%KISAYOL%" (
    echo  [OK] Masaustune kisayol olusturuldu
) else (
    echo  [!] Kisayol olusturulamadi, start.bat'i elle calistirabilirsin
)

rem ═══════════════════════════════════════════
rem  TAMAM
rem ═══════════════════════════════════════════

echo.
echo  ========================================================
echo    Kurulum tamamlandi!
echo  --------------------------------------------------------
echo    Baslat:  Masaustundeki "YT Helper Baslat" kisayolu
echo             veya bu klasordeki start.bat
echo    Adres:   http://127.0.0.1:8765
echo    Cikti:   Downloads\yt-pipeline
echo  ========================================================
echo.

echo  Sunucu baslatiliyor...
echo.
node server.js
pause
