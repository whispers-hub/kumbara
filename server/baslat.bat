@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Esitleme sunucusunu bu pencerede calistirir. Kapanir ya da cokerse 10 sn sonra yeniden acilir. Durdurmak icin Ctrl+C.
rem Ilk calistirmada erisim kodu bu pencereye ve data\erisim_kodu.txt dosyasina yazilir.
python kumbara_sync.py --keep-alive %*
pause
