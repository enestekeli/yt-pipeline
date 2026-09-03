@echo off
chcp 1254 >nul 2>&1

rem --- Yonetici kontrolu ---
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Yonetici izni isteniyor...
    powershell -NoProfile -Command "Start-Process cmd -ArgumentList '/c \"\"%~f0\"\"' -Verb RunAs"
    exit /b
)

cd /d "%~dp0"

echo.
echo ========================================================
echo   YT Pipeline FFmpeg Helper - Otomatik Kurulum
echo ========================================================
echo.

rem --- PATH'i registryden oku (admin cmd bos PATH ile acilir) ---
for /f "tokens=2*" %%A in ('reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path 2^>nul') do set "SYS_P=%%B"
for /f "tokens=2*" %%A in ('reg query "HKCU\Environment" /v Path 2^>nul') do set "USR_P=%%B"
set "PATH=%SYS_P%;%USR_P%;%SystemRoot%\system32;%SystemRoot%"

echo.
echo [1/5] Node.js kontrol ediliyor...
echo.

where node >nul 2>&1
if %errorlevel% equ 0 (
    for /f "tokens=*" %%v in ('node -v') do echo [OK] Node.js zaten kurulu: %%v
    goto nodeOK
)

echo [..] Node.js bulunamadi, indiriliyor...

set "NODE_MSI=%TEMP%\node-setup.msi"
set "NODE_URL=https://nodejs.org/dist/v22.16.0/node-v22.16.0-x64.msi"

powershell -NoProfile -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest '%NODE_URL%' -OutFile '%NODE_MSI%' -UseBasicParsing"

if not exist "%NODE_MSI%" (
    echo [X] Node.js indirilemedi. Internet baglantisini kontrol et.
    pause
    exit /b 1
)

echo [..] Node.js kuruluyor...
start /wait msiexec /i "%NODE_MSI%" /passive /norestart ADDLOCAL=ALL

rem PATH'i registryden tekrar oku (node installer PATH'e eklemis olmali)
for /f "tokens=2*" %%A in ('reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path 2^>nul') do set "SYS_P=%%B"
for /f "tokens=2*" %%A in ('reg query "HKCU\Environment" /v Path 2^>nul') do set "USR_P=%%B"
set "PATH=%SYS_P%;%USR_P%;%SystemRoot%\system32;%SystemRoot%"

where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [X] Node.js kurulumu basarisiz. Bilgisayari yeniden baslat ve tekrar dene.
    pause
    exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do echo [OK] Node.js kuruldu: %%v
del /f "%NODE_MSI%" >nul 2>&1

:nodeOK

echo.
echo [2/5] FFmpeg kontrol ediliyor...
echo.

where ffmpeg >nul 2>&1
if %errorlevel% equ 0 (
    echo [OK] FFmpeg zaten kurulu
    goto ffmpegOK
)

echo [..] FFmpeg bulunamadi, indiriliyor...
echo [..] Bu biraz surebilir, bekleyin...

set "FFZIP=C:\ffz.zip"
set "FFDIR=C:\ffx"

powershell -NoProfile -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' -OutFile 'C:\ffz.zip' -UseBasicParsing"

if not exist "%FFZIP%" (
    echo [X] FFmpeg indirilemedi. Internet baglantisini kontrol et.
    pause
    exit /b 1
)

echo [..] FFmpeg arsiv aciliyor...
if exist "%FFDIR%" rmdir /s /q "%FFDIR%"
powershell -NoProfile -Command "Expand-Archive -LiteralPath 'C:\ffz.zip' -DestinationPath 'C:\ffx' -Force"

echo [..] FFmpeg kuruluyor...

set "FFMPEG_HEDEF=%ProgramFiles%\ffmpeg"
if not exist "%FFMPEG_HEDEF%" mkdir "%FFMPEG_HEDEF%"

rem Arsiv icindeki bin klasorunu bul ve kopyala
for /f "delims=" %%f in ('dir /s /b "%FFDIR%\ffmpeg.exe" 2^>nul') do (
    copy /y "%%~dpf\ffmpeg.exe" "%FFMPEG_HEDEF%\" >nul
    copy /y "%%~dpf\ffprobe.exe" "%FFMPEG_HEDEF%\" >nul
    copy /y "%%~dpf\ffplay.exe" "%FFMPEG_HEDEF%\" >nul 2>&1
    goto ffkopyalandi
)

echo [X] Arsivde ffmpeg.exe bulunamadi.
pause
exit /b 1

:ffkopyalandi

rem Gecici dosyalari temizle
del /f "%FFZIP%" >nul 2>&1
rmdir /s /q "%FFDIR%" >nul 2>&1

rem PATH'e kalici ekle
for /f "tokens=2*" %%A in ('reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path 2^>nul') do set "MEVCUT=%%B"
echo %MEVCUT% | findstr /i /c:"ffmpeg" >nul
if %errorlevel% neq 0 (
    reg add "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v Path /t REG_EXPAND_SZ /d "%MEVCUT%;%FFMPEG_HEDEF%" /f >nul
    echo [OK] FFmpeg PATH'e eklendi
)

set "PATH=%FFMPEG_HEDEF%;%PATH%"
echo [OK] FFmpeg kuruldu

:ffmpegOK

echo.
echo [3/5] Node paketleri kuruluyor...
echo.

call npm install --omit=dev
if %errorlevel% neq 0 (
    echo [X] Node paketleri kurulamadi. Internet baglantisini ve npm kurulumunu kontrol et.
    pause
    exit /b 1
)
echo [OK] Node paketleri hazir

echo.
echo [4/5] Dosyalar kontrol ediliyor...
echo.

if not exist "%~dp0server.js" (
    echo [X] server.js bulunamadi. kur.bat dogru klasorde mi?
    pause
    exit /b 1
)
echo [OK] server.js mevcut

set "CIKTI=%USERPROFILE%\Downloads\yt-pipeline"
if not exist "%CIKTI%" mkdir "%CIKTI%"
echo [OK] Videolar: %CIKTI%

echo.
echo [5/5] Masaustune kisayol olusturuluyor...
echo.

set "LNK=%USERPROFILE%\Desktop\YT Helper Baslat.lnk"
set "HEDEF=%~dp0start.bat"
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%LNK%');$s.TargetPath='%HEDEF%';$s.WorkingDirectory='%~dp0';$s.Save()"

if exist "%LNK%" (
    echo [OK] Masaustune kisayol olusturuldu
) else (
    echo [!] Kisayol olusturulamadi - start.bat'i elle calistirabilirsin
)

echo.
echo ========================================================
echo   Kurulum tamamlandi!
echo.
echo   Baslat: Masaustundeki "YT Helper Baslat" kisayolu
echo           veya bu klasordeki start.bat
echo   Adres:  http://127.0.0.1:8765
echo   Cikti:  Downloads\yt-pipeline
echo ========================================================
echo.
echo Sunucu baslatiliyor...
echo.
node "%~dp0server.js"
pause
