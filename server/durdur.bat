@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Calisan esitleme sunucusunu (pencereli ya da Windows acilis gorevi) kapatir. Gorev, Windows yeniden acilinca yine baslar.
python kumbara_sync.py --durdur
pause
