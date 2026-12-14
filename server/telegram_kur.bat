@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Telegram hatirlatma botunu kurar. Once Telegram'da @BotFather ile bot olustur (/newbot), verdigi anahtari burada yapistir.
rem Anahtar yalnizca data\telegram.json dosyasinda durur.
python kumbara_sync.py --telegram
pause
