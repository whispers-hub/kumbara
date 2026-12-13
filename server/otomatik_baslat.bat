@echo off
rem Esitleme sunucusunu Windows acilisinda baslatan gorevi kurar. Sag tik ^> Yonetici olarak calistir.
rem Kaldirmak icin: otomatik_baslat.bat kaldir
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0otomatik_baslat.ps1" %*
