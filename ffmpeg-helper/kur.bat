@echo off
chcp 65001 >nul 2>&1
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo.
echo  ╔══════════════════════════════════════════════╗
echo  ║  YT Pipeline FFmpeg Helper — Otomatik Kurulum  ║
echo  ╚══════════════════════════════════════════════╝
echo.

set GECICI=%TEMP%\yt-pipeline-kurulum
if not exist "%GECICI%" mkdir "%GECICI%"

rem ═══════════════════════════════════════════
rem  1. NODE.JS
rem ═══════════════════════════════════════════

where node >nul 2>&1
if %errorlevel% equ 0 (
    for /f "tokens=*" %%v in ('node -v') do echo  [OK] Node.js zaten kurulu: %%v
    goto :nodeOK
)

echo  [..] Node.js bulunamadi, indiriliyor...

set NODE_MSI=%GECICI%\node-setup.msi
powershell -NoProfile -Command ^
  "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $p=(Invoke-RestMethod 'https://nodejs.org/dist/index.json')[0].version; Write-Host \"  [..] Node.js $p indiriliyor...\"; Invoke-WebRequest \"https://nodejs.org/dist/$p/node-$p-x64.msi\" -OutFile '%NODE_MSI%'"

if not exist "%NODE_MSI%" (
    echo  [X] Node.js indirilemedi. Internet baglantisini kontrol et.
    pause
    exit /b 1
)

echo  [..] Node.js kuruluyor (yonetici izni isteyebilir)...
msiexec /i "%NODE_MSI%" /qn /norestart
if %errorlevel% neq 0 (
    echo  [..] Sessiz kurulum basarisiz, pencereli kurulum deneniyor...
    msiexec /i "%NODE_MSI%" /passive /norestart
)

rem PATH guncelle (mevcut oturum icin)
set "PATH=%ProgramFiles%\nodejs;%PATH%"

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo  [X] Node.js kurulumu tamamlanamadi.
    echo      Bilgisayari yeniden baslat ve kur.bat'i tekrar calistir.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do echo  [OK] Node.js kuruldu: %%v

:nodeOK

rem ═══════════════════════════════════════════
rem  2. FFMPEG + FFPROBE
rem ═══════════════════════════════════════════

set FFMPEG_HEDEF=%ProgramFiles%\ffmpeg

where ffmpeg >nul 2>&1
if %errorlevel% equ 0 (
    where ffprobe >nul 2>&1
    if %errorlevel% equ 0 (
        for /f "tokens=3" %%v in ('ffmpeg -version 2^>nul ^| findstr /b "ffmpeg version"') do echo  [OK] FFmpeg zaten kurulu: %%v
        goto :ffmpegOK
    )
)

echo  [..] FFmpeg bulunamadi, indiriliyor...

set FFMPEG_ZIP=%GECICI%\ffmpeg.zip
set FFMPEG_ACILAN=%GECICI%\ffmpeg-acilan

powershell -NoProfile -Command ^
  "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Write-Host '  [..] FFmpeg indiriliyor (bu biraz surebilir)...'; Invoke-WebRequest 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' -OutFile '%FFMPEG_ZIP%'"

if not exist "%FFMPEG_ZIP%" (
    echo  [X] FFmpeg indirilemedi. Internet baglantisini kontrol et.
    pause
    exit /b 1
)

echo  [..] FFmpeg arsiv aciliyor...
if exist "%FFMPEG_ACILAN%" rmdir /s /q "%FFMPEG_ACILAN%"
powershell -NoProfile -Command "Expand-Archive -Path '%FFMPEG_ZIP%' -DestinationPath '%FFMPEG_ACILAN%' -Force"

rem Arsiv icindeki alt klasoru bul (ffmpeg-X.X-essentials_build gibi)
set FFMPEG_BIN=
for /d %%d in ("%FFMPEG_ACILAN%\ffmpeg-*") do (
    if exist "%%d\bin\ffmpeg.exe" set FFMPEG_BIN=%%d\bin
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

rem PATH'e ekle (kalici — sistem degiskeni)
echo  [..] FFmpeg PATH'e ekleniyor...
powershell -NoProfile -Command ^
  "$p=[Environment]::GetEnvironmentVariable('Path','Machine'); if($p -notlike '*ffmpeg*'){[Environment]::SetEnvironmentVariable('Path',\"$p;%FFMPEG_HEDEF%\",'Machine'); Write-Host '  [OK] PATH guncellendi'} else {Write-Host '  [OK] PATH zaten iceriyor'}"

rem Mevcut oturum icin de ekle
set "PATH=%FFMPEG_HEDEF%;%PATH%"

where ffmpeg >nul 2>&1
if %errorlevel% neq 0 (
    echo  [X] FFmpeg kurulumu tamamlanamadi.
    pause
    exit /b 1
)
for /f "tokens=3" %%v in ('ffmpeg -version 2^>nul ^| findstr /b "ffmpeg version"') do echo  [OK] FFmpeg kuruldu: %%v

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
rem  6. BASLATMA KISAYOLU OLUSTUR (masaustune)
rem ═══════════════════════════════════════════

set KISAYOL=%USERPROFILE%\Desktop\YT Helper Baslat.bat
if not exist "%KISAYOL%" (
    echo @echo off> "%KISAYOL%"
    echo cd /d "%~dp0">> "%KISAYOL%"
    echo echo YT Pipeline FFmpeg Helper baslatiliyor...>> "%KISAYOL%"
    echo node server.js>> "%KISAYOL%"
    echo pause>> "%KISAYOL%"
    echo  [OK] Masaustune kisayol olusturuldu: YT Helper Baslat.bat
)

rem ═══════════════════════════════════════════
rem  TAMAM
rem ═══════════════════════════════════════════

echo.
echo  ╔══════════════════════════════════════════════╗
echo  ║           Kurulum tamamlandi!                  ║
echo  ╠══════════════════════════════════════════════╣
echo  ║  Baslat: start.bat veya masaustu kisayolu    ║
echo  ║  Adres:  http://127.0.0.1:8765               ║
echo  ║  Cikti:  Downloads\yt-pipeline               ║
echo  ╚══════════════════════════════════════════════╝
echo.

echo  [..] Sunucu baslatiliyor...
echo.
node server.js
pause
