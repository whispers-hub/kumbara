@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Erisim kodunu yeniler. Eski kodla baglanan telefonlar baglanamaz; ikisine de yeni kodu girmen gerekir.
set /p EVET=Erisim kodu yenilensin mi? (E/H): 
if /i not "%EVET%"=="E" exit /b
python kumbara_sync.py --yeni-kod
pause
