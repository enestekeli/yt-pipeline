@echo off
rem Dashboard'daki "Yardimciyi baslat" dugmesi icin BIR KEZ calistirilir.
rem Baska bir eklentiye de izin vermek icin kimligini arguman olarak ver:
rem   kur-native-host.bat cehheikkleonpdfhgdcanpdldfnfhelp <diger-kimlik>
node "%~dp0kur.js" %*
pause
