@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Telegram hatirlatmalarini kapatir (bot anahtari silinir). Yeniden acmak icin telegram_kur.bat.
python kumbara_sync.py --telegram-kapat
pause
