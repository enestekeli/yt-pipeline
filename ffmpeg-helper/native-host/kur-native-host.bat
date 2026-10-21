@echo off
rem Dashboard'daki "Yardimciyi baslat" dugmesi icin calistirilir: ilk kurulumda, format sonrasi
rem ve proje klasoru tasindiginda / adi degistiginde. JSON'u bu klasorun O ANKI yolundan yeniden
rem yazar ve HKCU kaydini ona yonlendirir. Uzanti kimligi manifest'teki sabit "key"den hesaplanir.
rem Ek bir eklenti kimligine de izin vermek icin arguman olarak ver:
rem   kur-native-host.bat <diger-kimlik>
node "%~dp0kur.js" %*
pause
